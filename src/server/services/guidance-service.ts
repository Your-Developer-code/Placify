import { asc, desc, eq, inArray } from 'drizzle-orm';
import {
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentResponse,
} from '@google/genai';
import type {
  DriveDossier,
  GuidanceChatRequest,
  GuidanceChatResponse,
  GuidanceContextPayload,
  GuidanceDriveOption,
  GuidanceFocusMode,
  GuidanceModel,
  GuidanceSessionDetail,
  GuidanceSessionMessageRecord,
  GuidanceSessionRecord,
  GuidanceStudentSnapshot,
  PlacementDrive,
  StudentAchievementRecord,
  StudentProfile,
  StudentProjectRecord,
  UserSummary,
} from '../../contracts/index.ts';
import { db } from '../../db/index.ts';
import { guidanceMessages, guidanceSessions } from '../../db/schema.ts';
import { formatLpaRange } from '../../lib/format-inr.ts';
import { AppError, ForbiddenError, NotFoundError } from '../errors.ts';
import { logger } from '../logger.ts';
import { evaluateStudentDriveEligibility } from '../repositories/operations-repository.ts';
import {
  getDriveDossierRecord,
  getPrivacyConsentRecord,
  getStudentPortfolioByStudentId,
  getStudentProfileByUserId,
  listDrives,
  listVerifiedTalentDossiers,
} from '../repositories/placement-repository.ts';
import { getPublicPlatformConfig } from '../repositories/platform-repository.ts';

async function ensureGuidanceBotEnabled(): Promise<void> {
  const cfg = await getPublicPlatformConfig();
  if (!cfg.enableGuidanceBot) {
    throw new ForbiddenError(
      'AI Placement Mentor is currently disabled in Platform Studio settings.',
    );
  }
}

async function ensureStudentAiProcessingConsent(studentUserId: number): Promise<void> {
  const consent = await getPrivacyConsentRecord(studentUserId);
  if (!consent.aiProcessingOptIn) {
    throw new ForbiddenError(
      'AI Placement Mentor requires DPDP AI Processing opt-in consent. Enable "AI-Assisted Preparation & Document OCR" in Privacy & DPDP (/privacy).',
    );
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

function getGeminiApiKey(): string {
  const raw = process.env.GEMINI_API_KEY?.trim() ?? '';
  if (!raw || raw === 'MY_GEMINI_API_KEY' || raw === 'YOUR_GEMINI_API_KEY') {
    throw new AppError(
      503,
      'Service Unavailable',
      'Gemini API key is not configured. Open Settings > Secrets to add GEMINI_API_KEY and enable the Placement Guidance Bot.',
    );
  }
  return raw;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

function resolveStaffDepartmentScope(actor: UserSummary): string | null {
  if (actor.role === 'staff' && actor.assignedDepartment) {
    return actor.assignedDepartment;
  }
  return null;
}

async function resolveStudentDossierForGuidance(
  actor: UserSummary,
  requestedStudentId?: number,
): Promise<{
  snapshot: GuidanceStudentSnapshot;
  profile: StudentProfile;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
  cohortStudents: GuidanceContextPayload['cohortStudents'];
}> {
  if (actor.role === 'student') {
    if (requestedStudentId !== undefined) {
      const own = await getStudentProfileByUserId(actor.id);
      if (!own || own.id !== requestedStudentId) {
        throw new ForbiddenError('Students can only request placement guidance for their own dossier.');
      }
    }
    const profile = await getStudentProfileByUserId(actor.id);
    if (!profile) {
      throw new NotFoundError('No student profile associated with the active account');
    }
    const portfolio = await getStudentPortfolioByStudentId(profile.id);
    const verifiedProjectCount = portfolio.projects.filter(
      (p) => p.verificationStatus === 'verified',
    ).length;
    const verifiedAchievementCount = portfolio.achievements.filter(
      (a) => a.verificationStatus === 'verified',
    ).length;

    return {
      profile,
      projects: portfolio.projects,
      achievements: portfolio.achievements,
      cohortStudents: [],
      snapshot: {
        id: profile.id,
        fullName: profile.fullName,
        rollNumber: profile.rollNumber,
        department: profile.department,
        graduationYear: profile.graduationYear,
        cgpa: profile.cgpa,
        activeBacklogs: profile.activeBacklogs,
        skills: profile.skills,
        bio: profile.bio,
        resumeUrl: profile.resumeUrl,
        verifiedProjectCount,
        verifiedAchievementCount,
        projects: portfolio.projects,
        achievements: portfolio.achievements,
      },
    };
  }

  if (actor.role === 'staff') {
    const deptScope = resolveStaffDepartmentScope(actor);
    const dossiers = await listVerifiedTalentDossiers({
      respectEmployerConsent: false,
      verifiedOnly: false,
      department: deptScope ?? undefined,
    });
    if (dossiers.length === 0) {
      throw new NotFoundError('No student records available within your placement cell scope');
    }

    const selected =
      (requestedStudentId !== undefined
        ? dossiers.find((d) => d.profile.id === requestedStudentId)
        : dossiers[0]) ?? null;

    if (!selected) {
      throw new ForbiddenError(
        deptScope
          ? `Selected student is outside your ${deptScope} placement coordinator scope.`
          : 'Selected student profile was not found.',
      );
    }

    return {
      profile: selected.profile,
      projects: selected.projects,
      achievements: selected.achievements,
      cohortStudents: dossiers.map((d) => ({
        id: d.profile.id,
        fullName: d.profile.fullName,
        rollNumber: d.profile.rollNumber,
        department: d.profile.department,
        cgpa: d.profile.cgpa,
      })),
      snapshot: {
        id: selected.profile.id,
        fullName: selected.profile.fullName,
        rollNumber: selected.profile.rollNumber,
        department: selected.profile.department,
        graduationYear: selected.profile.graduationYear,
        cgpa: selected.profile.cgpa,
        activeBacklogs: selected.profile.activeBacklogs,
        skills: selected.profile.skills,
        bio: selected.profile.bio,
        resumeUrl: selected.profile.resumeUrl,
        verifiedProjectCount: selected.verifiedProjectCount,
        verifiedAchievementCount: selected.verifiedAchievementCount,
        projects: selected.projects,
        achievements: selected.achievements,
      },
    };
  }

  throw new ForbiddenError('Placement Guidance Bot is available only for Students and Placement Staff.');
}

function buildCombinedSkillPool(
  profile: StudentProfile,
  projects: readonly StudentProjectRecord[],
): string[] {
  const seen = new Set<string>();
  const combined: string[] = [];
  for (const s of profile.skills) {
    const key = s.trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      combined.push(s);
    }
  }
  for (const proj of projects) {
    for (const tech of proj.techStack) {
      const key = tech.trim().toLowerCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        combined.push(tech);
      }
    }
  }
  return combined;
}

function toGuidanceDriveOption(
  drive: PlacementDrive,
  profile: StudentProfile,
  projects: readonly StudentProjectRecord[],
): GuidanceDriveOption {
  const verifiedProjectCount = projects.filter((p) => p.verificationStatus === 'verified').length;
  const evaluation = evaluateStudentDriveEligibility({
    profile,
    studentSkillsAndStack: buildCombinedSkillPool(profile, projects),
    verifiedProjectsCount: verifiedProjectCount,
    drive,
  });

  return {
    id: drive.id,
    companyName: drive.companyName,
    roleTitle: drive.roleTitle,
    location: drive.location,
    workMode: drive.workMode,
    packageMin: drive.packageMin,
    packageMax: drive.packageMax,
    minCgpa: drive.minCgpa,
    status: drive.status,
    requiredSkills: drive.requiredSkills,
    preferredSkills: drive.preferredSkills,
    description: drive.description,
    eligibilityPassed: evaluation.eligible,
    eligibilityFailures: evaluation.failedRules,
  };
}

export async function getGuidanceContextService(
  actor: UserSummary,
  requestedStudentId?: number,
): Promise<GuidanceContextPayload> {
  await ensureGuidanceBotEnabled();
  const { snapshot, profile, projects, cohortStudents } = await resolveStudentDossierForGuidance(
    actor,
    requestedStudentId,
  );
  const allDrives = await listDrives();
  const activeDrives = allDrives.filter((d) => d.status !== 'archived');

  return {
    student: snapshot,
    drives: activeDrives.map((d) => toGuidanceDriveOption(d, profile, projects)),
    cohortStudents,
  };
}

const FOCUS_ROLE_INSTRUCTIONS: Readonly<Record<GuidanceFocusMode, string>> = {
  gap_analysis:
    'ROLE FOCUS — SKILL GAP & JD ALIGNMENT ADVISOR: Compare the student skillset, project tech stacks, and verified achievements directly against the target company job description. Highlight strong matches, pinpoint missing required/preferred skills, and give a realistic 14-day action plan.',
  interview_prep:
    'ROLE FOCUS — TECHNICAL & BEHAVIORAL INTERVIEW COACH: Map the company selection rounds, technical topics, and role expectations to concrete talking points from the student projects and achievements, plus 3-5 targeted practice questions with brief answering frameworks.',
  resume_pitch:
    'ROLE FOCUS — PORTFOLIO & RESUME POSITIONING MENTOR: Help the student frame their verified projects, impact metrics, and achievements into concise STAR-format bullets and a crisp 60-second pitch tailored to the company JD.',
  eligibility_check:
    'ROLE FOCUS — ELIGIBILITY & VERIFICATION AUDITOR: Audit academic criteria (CGPA, department, graduation year, active backlogs), portfolio verification status (pending vs verified items), and drive rules honestly so the student avoids surprises before applying.',
};

function buildSystemInstruction(params: {
  actorRole: UserSummary['role'];
  focusMode: GuidanceFocusMode;
  profile: StudentProfile;
  projects: readonly StudentProjectRecord[];
  achievements: readonly StudentAchievementRecord[];
  selectedDriveDossier: DriveDossier | null;
  allDrives: readonly GuidanceDriveOption[];
  customJobDescription?: string;
}): string {
  const {
    actorRole,
    focusMode,
    profile,
    projects,
    achievements,
    selectedDriveDossier,
    allDrives,
    customJobDescription,
  } = params;

  const projectLines =
    projects.length > 0
      ? projects
          .map(
            (p) =>
              `- "${p.title}" [${p.verificationStatus.toUpperCase()}] | Role: ${p.role} | Stack: ${p.techStack.join(', ')} | Impact: ${p.impactMetric ?? 'Not specified'} | Summary: ${p.summary}`,
          )
          .join('\n')
      : '- No projects logged yet.';

  const achievementLines =
    achievements.length > 0
      ? achievements
          .map(
            (a) =>
              `- "${a.title}" [${a.verificationStatus.toUpperCase()}] | Category: ${a.category} | Issuer: ${a.issuer} (${a.achievedDate}) | Details: ${a.description}`,
          )
          .join('\n')
      : '- No achievements logged yet.';

  let driveContextSection = '';
  if (selectedDriveDossier) {
    const { drive, company, historicalHires, interviewExperiences } = selectedDriveDossier;
    const evaluation = evaluateStudentDriveEligibility({
      profile,
      studentSkillsAndStack: buildCombinedSkillPool(profile, projects),
      verifiedProjectsCount: projects.filter((p) => p.verificationStatus === 'verified').length,
      drive,
    });
    const roundsSummary = drive.selectionRounds
      .map(
        (r) =>
          `  Round ${r.roundNumber}: ${r.title} (${r.format}, ${r.durationMinutes} min) — Topics: ${r.topics.join(', ')}`,
      )
      .join('\n');
    const expSummary =
      interviewExperiences.length > 0
        ? interviewExperiences
            .slice(0, 3)
            .map(
              (e) =>
                `  * ${e.roleTitle} (Batch ${e.graduationYear}, ${e.difficulty}): ${e.roundsSummary}`,
            )
            .join('\n')
        : '  * No past campus interview logs recorded yet.';

    driveContextSection = `TARGET CAMPUS DRIVE & COMPANY JOB DESCRIPTION:
- Company: ${drive.companyName}${company ? ` (${company.industry}, HQ: ${company.headquarters}, Tier: ${company.tier})` : ''}
- Role: ${drive.roleTitle} | Location: ${drive.location} (${drive.workMode}) | CTC: ${formatLpaRange(drive.packageMin, drive.packageMax)}
- Job Description: ${drive.description}
- Required Skills: ${drive.requiredSkills.join(', ') || 'None specified'}
- Preferred Skills: ${drive.preferredSkills.join(', ') || 'None specified'}
- Academic Cutoffs: Min CGPA ${drive.minCgpa.toFixed(1)}, Departments: ${drive.eligibleDepartments.join(', ')}, Backlog Policy: ${drive.backlogPolicy ?? 'Zero active backlogs'}
- Deterministic Eligibility Check for Candidate (${profile.department}): ${evaluation.eligible ? `ELIGIBLE (Skill Match ${evaluation.matchScore}%)` : `NOT YET ELIGIBLE (${evaluation.failedRules.join('; ')})`}
- Matched Skills: ${evaluation.matchedSkills.join(', ') || 'None'}
- Missing Required Skills: ${evaluation.missingSkills.join(', ') || 'None'}
- Selection Rounds:\n${roundsSummary}
${company ? `- Engineering Culture: ${company.engineeringCulture}` : ''}
- Past Campus Hire Records: ${historicalHires.length}
- Senior Campus Interview Insights:\n${expSummary}`;
  } else {
    const activeSummary = allDrives
      .slice(0, 8)
      .map(
        (d) =>
          `- ${d.companyName} — ${d.roleTitle} (${formatLpaRange(d.packageMin, d.packageMax)}, Min CGPA ${d.minCgpa.toFixed(1)}, Required: ${d.requiredSkills.join(', ')}) => ${d.eligibilityPassed ? 'ELIGIBLE' : `Blocked: ${d.eligibilityFailures.join('; ')}`}`,
      )
      .join('\n');
    driveContextSection = `ACTIVE CAMPUS DRIVES OVERVIEW:\n${activeSummary || '- No active drives currently listed.'}`;
  }

  const customJdSection = customJobDescription?.trim()
    ? `\nPASTED EXTERNAL COMPANY JOB DESCRIPTION:\n${customJobDescription.trim()}`
    : '';

  return [
    'You are the Placify Placement Guidance Bot — a candid, practical, encouraging university Training & Placement mentor advising Indian engineering students and placement staff.',
    FOCUS_ROLE_INSTRUCTIONS[focusMode],
    actorRole === 'staff'
      ? `SESSION PARTICIPANT: You are speaking with a Placify Placement Staff mentor advising a ${profile.department} (Class of ${profile.graduationYear}) candidate. Tailor recommendations so the placement officer can coach the student effectively.`
      : `SESSION PARTICIPANT: You are speaking directly with a ${profile.department} (Class of ${profile.graduationYear}) student candidate. Address them directly in second person ("you") using crisp, actionable guidance.`,
    `ANONYMIZED STUDENT PROFILE & SKILLSET:
- Department: ${profile.department} | Class of ${profile.graduationYear}
- CGPA: ${profile.cgpa.toFixed(2)} / 10.0 | Active Backlogs: ${profile.activeBacklogs}
- Declared Technical Skills: ${profile.skills.join(', ') || 'None listed'}
- Resume Attached: ${profile.resumeUrl ? 'Yes' : 'Not yet attached'}
- Summary Note: ${profile.bio ?? 'Not specified'}`,
    `PROJECTS (${projects.filter((p) => p.verificationStatus === 'verified').length} verified of ${projects.length} total):\n${projectLines}`,
    `ACHIEVEMENTS & CREDENTIALS (${achievements.filter((a) => a.verificationStatus === 'verified').length} verified of ${achievements.length} total):\n${achievementLines}`,
    driveContextSection,
    customJdSection,
    `RESPONSE GUIDELINES:
1. Ground every recommendation strictly in the student's actual skills, projects, achievements, academic standing, and the provided company job description(s). Do NOT invent skills, projects, achievements, or CTC numbers not present above.
2. When referencing projects or achievements, mention their exact title and note if an item is still pending verification so the student remembers to submit it for faculty verification.
3. Structure replies cleanly with short headings and concise bullet points (aim for ~180-320 words unless the user explicitly requests a deep breakdown).`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function mapGeminiError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err;
  }

  const rawMessage = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (
    status === 400 ||
    status === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(rawMessage)
  ) {
    return new AppError(
      status === 403 ? 403 : 400,
      'Gemini API Error',
      'Gemini rejected the request due to an invalid or unauthorized API key. Please check GEMINI_API_KEY in Settings > Secrets.',
      { cause: err },
    );
  }

  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMessage)) {
    return new AppError(
      429,
      'Rate Limit Exceeded',
      'Gemini API quota or rate limit exceeded. Wait a moment and retry, or select a billing-enabled API key in Settings > Secrets.',
      { cause: err },
    );
  }

  if (status === 404 || /NOT_FOUND/i.test(rawMessage)) {
    return new AppError(
      502,
      'Model Unavailable',
      'The requested Gemini model was not found. Please switch to Standard (gemini-4-hydrogen) or Fast (gemini-3.1-flash-lite).',
      { cause: err },
    );
  }

  if (status === 503 || /UNAVAILABLE|high demand/i.test(rawMessage)) {
    return new AppError(
      503,
      'Service Temporarily Busy',
      'The selected Gemini model is experiencing temporary high demand. Please retry in a few seconds or switch to Fast mode.',
      { cause: err },
    );
  }

  return new AppError(
    502,
    'Bad Gateway',
    `Placement Guidance service could not reach Gemini right now: ${rawMessage}`,
    { cause: err },
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /503|500|429|ECONNRESET|ETIMEDOUT|temporarily unavailable/i.test(msg);
      if (!isTransient || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }
  throw lastError;
}

function toGuidanceSessionRecord(
  row: typeof guidanceSessions.$inferSelect,
  messageCount: number,
): GuidanceSessionRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    studentId: row.studentId,
    driveId: row.driveId,
    title: row.title,
    focusMode: row.focusMode as GuidanceFocusMode,
    model: row.model as GuidanceModel,
    messageCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toGuidanceSessionMessageRecord(
  row: typeof guidanceMessages.$inferSelect,
): GuidanceSessionMessageRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    role: row.role === 'model' ? 'model' : 'user',
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  };
}

function buildSessionTitle(message: string, companyName?: string | null): string {
  const clean = message.replace(/\s+/g, ' ').trim();
  const snippet = clean.length > 44 ? `${clean.slice(0, 44).trimEnd()}...` : clean;
  return companyName ? `${companyName}: ${snippet}` : snippet;
}

export async function listGuidanceSessionsService(
  actor: UserSummary,
): Promise<GuidanceSessionRecord[]> {
  if (actor.role !== 'student' && actor.role !== 'staff') {
    throw new ForbiddenError('Placement Guidance sessions are available only for Students and Placement Staff.');
  }

  const sessionRows = await db
    .select()
    .from(guidanceSessions)
    .where(eq(guidanceSessions.ownerUserId, actor.id))
    .orderBy(desc(guidanceSessions.updatedAt))
    .limit(30);

  if (sessionRows.length === 0) {
    return [];
  }

  const msgRows = await db
    .select({ sessionId: guidanceMessages.sessionId })
    .from(guidanceMessages)
    .where(inArray(guidanceMessages.sessionId, sessionRows.map((s) => s.id)));

  const countMap = new Map<number, number>();
  for (const m of msgRows) {
    countMap.set(m.sessionId, (countMap.get(m.sessionId) ?? 0) + 1);
  }

  return sessionRows.map((row) => toGuidanceSessionRecord(row, countMap.get(row.id) ?? 0));
}

export async function getGuidanceSessionService(
  actor: UserSummary,
  sessionId: number,
): Promise<GuidanceSessionDetail> {
  const sessionRows = await db
    .select()
    .from(guidanceSessions)
    .where(eq(guidanceSessions.id, sessionId))
    .limit(1);
  const sessionRow = sessionRows[0];
  if (!sessionRow) {
    throw new NotFoundError('Guidance session not found');
  }
  if (sessionRow.ownerUserId !== actor.id) {
    throw new ForbiddenError('You can only inspect your own guidance sessions');
  }

  const messageRows = await db
    .select()
    .from(guidanceMessages)
    .where(eq(guidanceMessages.sessionId, sessionId))
    .orderBy(asc(guidanceMessages.createdAt), asc(guidanceMessages.id));

  return {
    session: toGuidanceSessionRecord(sessionRow, messageRows.length),
    messages: messageRows.map(toGuidanceSessionMessageRecord),
  };
}

export async function deleteGuidanceSessionService(
  actor: UserSummary,
  sessionId: number,
): Promise<void> {
  const sessionRows = await db
    .select()
    .from(guidanceSessions)
    .where(eq(guidanceSessions.id, sessionId))
    .limit(1);
  const sessionRow = sessionRows[0];
  if (!sessionRow) {
    throw new NotFoundError('Guidance session not found');
  }
  if (sessionRow.ownerUserId !== actor.id) {
    throw new ForbiddenError('You can only delete your own guidance sessions');
  }

  await db.delete(guidanceSessions).where(eq(guidanceSessions.id, sessionId));
}

async function persistGuidanceTurn(params: {
  actor: UserSummary;
  studentId: number;
  input: GuidanceChatRequest;
  reply: string;
  companyName?: string | null;
}): Promise<{ id: number; title: string }> {
  const now = new Date();
  let sessionId = params.input.sessionId ?? null;
  let sessionTitle = buildSessionTitle(params.input.message, params.companyName);

  if (sessionId !== null) {
    const existing = await db
      .select()
      .from(guidanceSessions)
      .where(eq(guidanceSessions.id, sessionId))
      .limit(1);
    const row = existing[0];
    if (!row) {
      throw new NotFoundError('Guidance session not found');
    }
    if (row.ownerUserId !== params.actor.id) {
      throw new ForbiddenError('You can only continue your own guidance sessions');
    }
    sessionTitle = row.title;
    await db
      .update(guidanceSessions)
      .set({
        focusMode: params.input.focusMode,
        model: params.input.model,
        driveId: params.input.driveId ?? row.driveId,
        updatedAt: now,
      })
      .where(eq(guidanceSessions.id, sessionId));
  } else {
    const inserted = await db
      .insert(guidanceSessions)
      .values({
        ownerUserId: params.actor.id,
        studentId: params.studentId,
        driveId: params.input.driveId ?? null,
        title: sessionTitle,
        focusMode: params.input.focusMode,
        model: params.input.model,
        updatedAt: now,
      })
      .returning();
    const row = inserted[0];
    if (!row) {
      throw new AppError(500, 'Internal Server Error', 'Failed to create guidance session');
    }
    sessionId = row.id;
    sessionTitle = row.title;
  }

  await db.insert(guidanceMessages).values([
    {
      sessionId,
      role: 'user',
      content: params.input.message,
      createdAt: now,
    },
    {
      sessionId,
      role: 'model',
      content: params.reply,
      createdAt: new Date(now.getTime() + 1),
    },
  ]);

  return { id: sessionId, title: sessionTitle };
}

async function prepareChatExecution(actor: UserSummary, input: GuidanceChatRequest) {
  const { profile, projects, achievements } = await resolveStudentDossierForGuidance(
    actor,
    input.studentId,
  );
  await ensureStudentAiProcessingConsent(profile.userId);

  let hydratedHistory = input.history;
  if (input.sessionId) {
    const detail = await getGuidanceSessionService(actor, input.sessionId);
    if (hydratedHistory.length === 0 && detail.messages.length > 0) {
      hydratedHistory = detail.messages.map((m) => ({
        role: m.role,
        text: m.content,
      }));
    }
  }

  const [allDrives, selectedDriveDossier] = await Promise.all([
    listDrives(),
    input.driveId ? getDriveDossierRecord(input.driveId) : Promise.resolve(null),
  ]);

  if (input.driveId && !selectedDriveDossier) {
    throw new NotFoundError(`Placement drive #${input.driveId} was not found`);
  }

  const activeDriveOptions = allDrives
    .filter((d) => d.status !== 'archived')
    .map((d) => toGuidanceDriveOption(d, profile, projects));

  const systemInstruction = buildSystemInstruction({
    actorRole: actor.role,
    focusMode: input.focusMode,
    profile,
    projects,
    achievements,
    selectedDriveDossier,
    allDrives: activeDriveOptions,
    customJobDescription: input.customJobDescription,
  });

  const history: Content[] = hydratedHistory.map((msg) => ({
    role: msg.role,
    parts: [{ text: msg.text }],
  }));

  const ai = getGeminiClient();
  const chat = ai.chats.create({
    model: input.model,
    history,
    config: {
      systemInstruction,
      ...(input.model === 'gemini-4-hydrogen'
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } }
        : {}),
    },
  });

  const driveLabel = selectedDriveDossier
    ? `${selectedDriveDossier.drive.companyName} — ${selectedDriveDossier.drive.roleTitle}`
    : input.customJobDescription?.trim()
      ? 'Custom Job Description'
      : null;

  return {
    chat,
    profile,
    driveLabel,
    companyName: selectedDriveDossier?.drive.companyName ?? null,
  };
}

export async function sendGuidanceChatService(
  actor: UserSummary,
  input: GuidanceChatRequest,
): Promise<GuidanceChatResponse> {
  try {
    await ensureGuidanceBotEnabled();
    const { chat, profile, driveLabel, companyName } = await prepareChatExecution(actor, input);
    const response: GenerateContentResponse = await withRetry(() =>
      chat.sendMessage({ message: input.message }),
    );
    const reply = response.text?.trim() ?? '';
    if (!reply) {
      throw new AppError(
        502,
        'Empty Response',
        'Gemini returned an empty response. Please rephrase your question and try again.',
      );
    }

    const savedSession = await persistGuidanceTurn({
      actor,
      studentId: profile.id,
      input,
      reply,
      companyName,
    });

    return {
      reply,
      model: input.model,
      focusMode: input.focusMode,
      timestamp: new Date().toISOString(),
      studentName: profile.fullName,
      driveLabel,
      sessionId: savedSession.id,
      sessionTitle: savedSession.title,
    };
  } catch (err: unknown) {
    const mapped = mapGeminiError(err);
    logger.error({ err: mapped, model: input.model }, 'Placement guidance chat failed');
    throw mapped;
  }
}

export async function streamGuidanceChatService(params: {
  actor: UserSummary;
  input: GuidanceChatRequest;
  onChunk: (text: string) => void;
}): Promise<GuidanceChatResponse> {
  try {
    await ensureGuidanceBotEnabled();
    const { chat, profile, driveLabel, companyName } = await prepareChatExecution(
      params.actor,
      params.input,
    );
    const stream = await withRetry(() =>
      chat.sendMessageStream({ message: params.input.message }),
    );

    let fullReply = '';
    for await (const chunk of stream) {
      const piece = (chunk as GenerateContentResponse).text;
      if (piece) {
        fullReply += piece;
        params.onChunk(piece);
      }
    }

    const trimmed = fullReply.trim();
    if (!trimmed) {
      throw new AppError(
        502,
        'Empty Response',
        'Gemini returned an empty response. Please rephrase your question and try again.',
      );
    }

    const savedSession = await persistGuidanceTurn({
      actor: params.actor,
      studentId: profile.id,
      input: params.input,
      reply: trimmed,
      companyName,
    });

    return {
      reply: trimmed,
      model: params.input.model,
      focusMode: params.input.focusMode,
      timestamp: new Date().toISOString(),
      studentName: profile.fullName,
      driveLabel,
      sessionId: savedSession.id,
      sessionTitle: savedSession.title,
    };
  } catch (err: unknown) {
    const mapped = mapGeminiError(err);
    logger.error({ err: mapped, model: params.input.model }, 'Placement guidance stream failed');
    throw mapped;
  }
}

