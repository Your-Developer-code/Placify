import { eq, inArray, sql } from 'drizzle-orm';
import type { UserSummary } from '../contracts/index.ts';
import { KLE_TECH_AFFILIATION_BODIES } from '../contracts/enums.ts';
import { db } from './index.ts';
import { hashPassword } from '../server/password.ts';
import {
  applications,
  auditLogs,
  companies,
  companyOutreach,
  deletionRequests,
  drives,
  guidanceMessages,
  guidanceSessions,
  interviewExperiences,
  interviews,
  interviewScorecards,
  milestoneEvidence,
  milestoneResources,
  milestones,
  milestoneSources,
  milestoneTasks,
  recruiterProfiles,
  roadmapActivityLogs,
  roadmaps,
  roadmapVersions,
  studentAchievements,
  studentPolicyWaivers,
  students,
  users,
  uxFeedback,
  verificationSyncRuns,
} from './schema.ts';
import { runCollegeLedgerSyncService } from '../server/services/verification-ledger-service.ts';
import { resolveCuratedYoutubeResourcesForTopic } from '../server/services/roadmap-videos.ts';

export const OFFICER_AVATARS: Readonly<Record<string, string>> = {
  'arvind.deshpande@demo.placify.local': '/src/assets/images/avatar_dean_kerure_1795767681979.jpg',
  'kavita.hegde@demo.placify.local': '/src/assets/images/avatar_tpo_officer_1795767681353.jpg',
  'suresh.kamath@demo.placify.local': '/src/assets/images/avatar_faculty_patil_1795781837099.jpg',
  'pramod.bhat@demo.placify.local': '/src/assets/images/avatar_officer_tejas_1795781837359.jpg',
  'neha.sharma@demo.placify.local': '/src/assets/images/avatar_recruiter_lead_1795767683511.jpg',
  'vikram.nair@demo.placify.local': '/src/assets/images/avatar_recruiter_male_1795781838296.jpg',
};

export const MALE_STUDENT_PORTRAITS = [
  '/src/assets/images/avatar_student_cse_1795767683040.jpg',
  '/src/assets/images/avatar_student_male_alt_1795781838215.jpg',
] as const;

export const FEMALE_STUDENT_PORTRAITS = [
  '/src/assets/images/avatar_student_ece_1795767683033.jpg',
  '/src/assets/images/avatar_student_maya_1794849431488.jpg',
  '/src/assets/images/avatar_student_female_alt_1795781838734.jpg',
] as const;

export const FEMALE_FIRST_NAMES: ReadonlySet<string> = new Set([
  'aditi',
  'aishwarya',
  'akanksha',
  'ananya',
  'anjali',
  'anushka',
  'bhavana',
  'devika',
  'divya',
  'diya',
  'harshita',
  'ishita',
  'janaki',
  'kavya',
  'keerthi',
  'komal',
  'kritika',
  'krutika',
  'lakshmi',
  'manasi',
  'meera',
  'meghana',
  'namrata',
  'nandini',
  'niharika',
  'nikita',
  'nisha',
  'pallavi',
  'pooja',
  'poojitha',
  'pratiksha',
  'priya',
  'priyanka',
  'rachana',
  'radhika',
  'rakshita',
  'rashmi',
  'rhea',
  'riya',
  'roshni',
  'sahana',
  'sanjana',
  'sanya',
  'shreya',
  'shruti',
  'simran',
  'sneha',
  'spoorthi',
  'supriya',
  'swati',
  'tanisha',
  'tanvi',
  'vaishali',
  'vaishnavi',
  'vidya',
]);

const MALE_PORTRAIT_SET: ReadonlySet<string> = new Set(MALE_STUDENT_PORTRAITS);
const FEMALE_PORTRAIT_SET: ReadonlySet<string> = new Set(FEMALE_STUDENT_PORTRAITS);

export function inferGenderFromName(fullName: string): 'female' | 'male' {
  const tokens = fullName
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z]/g, ''))
    .filter((t) => t.length > 0 && !['dr', 'prof', 'mr', 'ms', 'mrs', 'shri', 'smt'].includes(t));
  const first = tokens[0] ?? '';
  return FEMALE_FIRST_NAMES.has(first) ? 'female' : 'male';
}

export function resolveGenderPortraitForName(fullName: string, index: number): string {
  const gender = inferGenderFromName(fullName);
  if (gender === 'female') {
    return FEMALE_STUDENT_PORTRAITS[Math.abs(index) % FEMALE_STUDENT_PORTRAITS.length]!;
  }
  return MALE_STUDENT_PORTRAITS[Math.abs(index) % MALE_STUDENT_PORTRAITS.length]!;
}

interface CompanyEnrichmentMeta {
  industry: string;
  hq: string;
  tier: string;
  website: string;
  culture: string;
  benefits: string;
}

const KNOWN_COMPANY_META: Record<string, CompanyEnrichmentMeta> = {
  Infosys: {
    industry: 'Enterprise IT & Digital Engineering',
    hq: 'Bengaluru / Hubballi SEZ, Karnataka',
    tier: 'Core Volume & Specialist Partner',
    website: 'https://www.infosys.com',
    culture: 'Structured Global Education Center onboarding in Mysuru with specialist engineering tracks.',
    benefits: 'Health cover, Mysuru residential training, certification sponsorship, and hybrid engineering pods.',
  },
  Bosch: {
    industry: 'Automotive Mobility & Embedded Systems',
    hq: 'Bengaluru / Adugodi, Karnataka',
    tier: 'Dream Engineering Partner',
    website: 'https://www.bosch.in',
    culture: 'German R&D engineering rigor focused on AUTOSAR, ADAS, and industrial IoT hardware-software integration.',
    benefits: 'Relocation grant, patent incentives, medical cover, and German engineering exchange pathways.',
  },
  'Mercedes-Benz R&D India': {
    industry: 'Automotive R&D & Connected Vehicles',
    hq: 'Bengaluru, Karnataka',
    tier: 'Dream R&D Partner',
    website: 'https://mbrdi.co.in',
    culture: 'Vehicle architecture simulation, embedded telemetry, and next-gen cockpit software innovation.',
    benefits: 'Comprehensive health insurance, flexible hybrid labs, and EV R&D mentorship.',
  },
  'Texas Instruments': {
    industry: 'Semiconductors & Analog VLSI',
    hq: 'Bengaluru, Karnataka',
    tier: 'Super Dream Core Partner',
    website: 'https://www.ti.com',
    culture: 'Deep silicon design, layout verification, and embedded microcontroller engineering mentorship.',
    benefits: 'Competitive stipend/CTC, ESPP equity participation, housing allowance, and patent awards.',
  },
  TCS: {
    industry: 'IT Services & Enterprise Consulting',
    hq: 'Mumbai / Bengaluru',
    tier: 'Core National Partner',
    website: 'https://www.tcs.com',
    culture: 'Digital & Prime engineering tracks delivering banking, telecom, and cloud transformation programs.',
    benefits: 'Medical insurance, higher-education sabbatical support, and national mobility.',
  },
  Deloitte: {
    industry: 'Technology Consulting & Risk Advisory',
    hq: 'Hyderabad / Bengaluru',
    tier: 'Dream Consulting Partner',
    website: 'https://www2.deloitte.com/in',
    culture: 'Client-facing solution architecture across SAP, cloud security, and enterprise data engineering.',
    benefits: 'Hybrid consulting stipends, certification reimbursement, and performance bonuses.',
  },
  Cognizant: {
    industry: 'Digital Engineering & IT Services',
    hq: 'Chennai / Bengaluru',
    tier: 'Core Campus Partner',
    website: 'https://www.cognizant.com',
    culture: 'GenC Next full-stack pods and cloud modernization delivery teams.',
    benefits: 'Group insurance, technical academy bootcamps, and relocation support.',
  },
  Amazon: {
    industry: 'Cloud Infrastructure & E-Commerce',
    hq: 'Bengaluru / Hyderabad',
    tier: 'Super Dream Product Partner',
    website: 'https://www.amazon.jobs',
    culture: 'High-ownership distributed systems teams guided by customer-obsession leadership principles.',
    benefits: 'RSU equity vesting, relocation package, commuter benefits, and wellness coverage.',
  },
  Akamai: {
    industry: 'Edge Cloud & Cybersecurity',
    hq: 'Bengaluru, Karnataka',
    tier: 'Super Dream Product Partner',
    website: 'https://www.akamai.com',
    culture: 'Low-latency global CDN routing, Zero-Trust security, and Linux kernel optimization.',
    benefits: 'ESPP + RSUs, wellness allowance, and conference sponsorship.',
  },
  Continental: {
    industry: 'Automotive Electronics & ADAS',
    hq: 'Bengaluru, Karnataka',
    tier: 'Dream Core Partner',
    website: 'https://www.continental.com',
    culture: 'Cross-functional embedded C, radar firmware, and brake-control software engineering.',
    benefits: 'Lab hardware grants, flexible work weeks, and comprehensive family medical insurance.',
  },
  Siemens: {
    industry: 'Industrial Automation & Digital Twins',
    hq: 'Bengaluru / Pune',
    tier: 'Dream Engineering Partner',
    website: 'https://www.siemens.com',
    culture: 'Industrial edge computing, CAD/PLM software, and smart grid control engineering.',
    benefits: 'Global R&D exposure, insurance coverage, and higher-studies support.',
  },
};

function buildFallbackCompanyMeta(companyName: string): CompanyEnrichmentMeta {
  const lower = companyName.toLowerCase();
  if (lower.includes('motor') || lower.includes('auto') || lower.includes('volvo') || lower.includes('tata') || lower.includes('mahindra')) {
    return {
      industry: 'Automotive & Industrial Engineering',
      hq: 'Bengaluru / Pune, India',
      tier: 'Core Engineering Partner',
      website: `https://demo.placify.local/partners/${lower.replace(/[^a-z0-9]+/g, '-')}`,
      culture: 'Hands-on mechanical, EV powertrain, and embedded control systems development.',
      benefits: 'On-campus R&D immersion, medical insurance, and field relocation allowance.',
    };
  }
  if (lower.includes('semi') || lower.includes('chip') || lower.includes('micro') || lower.includes('synopsys') || lower.includes('cadence') || lower.includes('qualcomm')) {
    return {
      industry: 'Semiconductors & Embedded Hardware',
      hq: 'Bengaluru / Hyderabad, India',
      tier: 'Super Dream Core Partner',
      website: `https://demo.placify.local/partners/${lower.replace(/[^a-z0-9]+/g, '-')}`,
      culture: 'RTL design, physical verification, and SoC validation workflows.',
      benefits: 'Patent bonuses, RSU equity grants, and lab relocation assistance.',
    };
  }
  return {
    industry: 'Enterprise Software & Technology Solutions',
    hq: 'Bengaluru, Karnataka',
    tier: 'Campus Recruiting Partner',
    website: `https://demo.placify.local/partners/${lower.replace(/[^a-z0-9]+/g, '-')}`,
    culture: 'Agile product engineering squads with structured campus graduate onboarding.',
    benefits: 'Group medical insurance, technical certification budget, and hybrid flexibility.',
  };
}

function buildMinimalCertificatePdfBase64(title: string, usn: string, credId: string): string {
  const safeTitle = title.replace(/[()\\]/g, '');
  const streamText = `BT /F1 12 Tf 48 720 Td (KLE TECHNOLOGICAL UNIVERSITY - CREDENTIAL VERIFICATION RECORD) Tj 0 -24 Td (${safeTitle}) Tj 0 -20 Td (USN: ${usn} | Credential ID: ${credId}) Tj ET`;
  const pdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj\n4 0 obj << /Length ${streamText.length} >> stream\n${streamText}\nendstream endobj\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

export async function ensureSyntheticKletechEnrichment(): Promise<void> {
  // 1. Repair and populate gender-accurate Indian portraits for all officers, recruiters, and students
  const officerEmails = Object.keys(OFFICER_AVATARS);
  const existingOfficers = await db
    .select({ id: users.id, email: users.email, avatarUrl: users.avatarUrl })
    .from(users)
    .where(inArray(users.email, officerEmails));

  for (const officer of existingOfficers) {
    const targetAvatar = OFFICER_AVATARS[officer.email];
    if (targetAvatar && officer.avatarUrl !== targetAvatar) {
      await db
        .update(users)
        .set({ avatarUrl: targetAvatar })
        .where(eq(users.id, officer.id));
    }
  }

  const allStudents = await db
    .select({
      studentId: students.id,
      userId: students.userId,
      rollNumber: students.rollNumber,
      department: students.department,
      graduationYear: students.graduationYear,
      cgpa: students.cgpa,
      fullName: users.fullName,
      avatarUrl: users.avatarUrl,
    })
    .from(students)
    .innerJoin(users, eq(students.userId, users.id));

  const batch2027Students = allStudents.filter((s) => s.graduationYear === 2027);

  const updatesByAvatar = new Map<string, number[]>();
  for (let i = 0; i < allStudents.length; i += 1) {
    const s = allStudents[i]!;
    const gender = inferGenderFromName(s.fullName);
    const currentAvatar = s.avatarUrl;
    const isManagedLocalAsset =
      !currentAvatar || currentAvatar.startsWith('/src/assets/images/');
    if (!isManagedLocalAsset) continue;

    const alreadyValidMale =
      gender === 'male' && currentAvatar !== null && MALE_PORTRAIT_SET.has(currentAvatar);
    const alreadyValidFemale =
      gender === 'female' && currentAvatar !== null && FEMALE_PORTRAIT_SET.has(currentAvatar);

    if (alreadyValidMale || alreadyValidFemale) continue;

    const assignedAvatar = resolveGenderPortraitForName(s.fullName, i);

    const list = updatesByAvatar.get(assignedAvatar) ?? [];
    list.push(s.userId);
    updatesByAvatar.set(assignedAvatar, list);
  }

  for (const [avatarUrl, userIds] of updatesByAvatar.entries()) {
    for (let offset = 0; offset < userIds.length; offset += 500) {
      const chunk = userIds.slice(offset, offset + 500);
      await db
        .update(users)
        .set({ avatarUrl })
        .where(inArray(users.id, chunk));
    }
  }

  // 2. Fill UNPUBLISHED partner company details with synthetic KLE Tech corporate metadata
  const companyRows = await db.select().from(companies);
  const companyIdByName = new Map<string, number>();
  for (const c of companyRows) {
    companyIdByName.set(c.name, c.id);
    if (c.industry === 'UNPUBLISHED' || c.headquarters === 'UNPUBLISHED') {
      const meta = KNOWN_COMPANY_META[c.name] ?? buildFallbackCompanyMeta(c.name);
      const slug = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '');
      await db
        .update(companies)
        .set({
          industry: c.industry === 'UNPUBLISHED' ? meta.industry : c.industry,
          headquarters: c.headquarters === 'UNPUBLISHED' ? meta.hq : c.headquarters,
          website: c.website ?? meta.website,
          tier: c.tier === 'UNPUBLISHED' ? meta.tier : c.tier,
          engineeringCulture:
            c.engineeringCulture === 'UNPUBLISHED' ? meta.culture : c.engineeringCulture,
          benefitsSummary:
            c.benefitsSummary === 'UNPUBLISHED' ? meta.benefits : c.benefitsSummary,
          contactName: c.contactName ?? `${c.name} University Relations Desk`,
          contactEmail: c.contactEmail ?? `campus.${slug}@demo.placify.local`,
          contactPhone: c.contactPhone ?? '+91-80-4100-2027',
          isSyntheticEstimate: true,
        })
        .where(eq(companies.id, c.id));
    }
  }

  // 3. Fill UNPUBLISHED fields on open Batch 2027 drives (preserving drive.description metadata!)
  const open2027Drives = await db
    .select()
    .from(drives)
    .where(eq(drives.status, 'open'));

  for (const d of open2027Drives) {
    if (d.location !== 'UNPUBLISHED' && d.backlogPolicy !== 'UNPUBLISHED') {
      continue;
    }
    const isCoreHardware =
      d.companyName.toLowerCase().includes('texas') ||
      d.companyName.toLowerCase().includes('bosch') ||
      d.companyName.toLowerCase().includes('mercedes') ||
      d.companyName.toLowerCase().includes('continental') ||
      d.companyName.toLowerCase().includes('siemens');
    const reqSkills =
      d.requiredSkills && d.requiredSkills.length > 0
        ? d.requiredSkills
        : isCoreHardware
          ? ['Embedded C', 'MATLAB', 'Digital Electronics']
          : ['Data Structures', 'SQL', 'Object-Oriented Programming'];
    const prefSkills =
      d.preferredSkills && d.preferredSkills.length > 0
        ? d.preferredSkills
        : isCoreHardware
          ? ['Python', 'RTOS', 'CAN Protocol']
          : ['TypeScript', 'Cloud Fundamentals', 'Git'];
    const rounds =
      d.selectionRounds && d.selectionRounds.length > 0
        ? d.selectionRounds
        : [
            {
              roundNumber: 1,
              title: 'Online Technical & Aptitude Assessment',
              format: 'Proctored Campus Assessment',
              durationMinutes: 75,
              topics: reqSkills,
              eliminationNote: 'Top 35% advance to technical panels',
            },
            {
              roundNumber: 2,
              title: 'Core Technical Panel',
              format: 'In-Person at KLE Tech Placement Block',
              durationMinutes: 45,
              topics: ['Core Domain Fundamentals', 'Capstone Project Deep-Dive'],
            },
            {
              roundNumber: 3,
              title: 'Managerial & HR Calibration',
              format: 'Hybrid Panel',
              durationMinutes: 30,
              topics: ['Communication', 'Role Fit', 'Joining Readiness'],
            },
          ];

    await db
      .update(drives)
      .set({
        location:
          d.location === 'UNPUBLISHED' ? 'Bengaluru / Hubballi Campus Drive' : d.location,
        workMode: isCoreHardware ? 'onsite' : 'hybrid',
        minCgpa: Number(d.minCgpa) === 0 ? '6.50' : d.minCgpa,
        requiredSkills: reqSkills,
        preferredSkills: prefSkills,
        selectionRounds: rounds,
        backlogPolicy:
          d.backlogPolicy === 'UNPUBLISHED'
            ? 'No active backlogs at onboarding'
            : d.backlogPolicy,
        bondDetails:
          d.bondDetails === 'UNPUBLISHED' ? 'No service bond (standard probation)' : d.bondDetails,
        eligibilityRules: d.eligibilityRules
          ? {
              ...d.eligibilityRules,
              minCgpa: d.eligibilityRules.minCgpa === 0 ? 6.5 : d.eligibilityRules.minCgpa,
              minTenthPercent: d.eligibilityRules.minTenthPercent || 60,
              minTwelfthPercent: d.eligibilityRules.minTwelfthPercent || 60,
              maxBacklogs: 0,
              requiredSkills: reqSkills,
            }
          : null,
        isSyntheticEstimate: true,
      })
      .where(eq(drives.id, d.id));
  }

  // 4. Seed Batch 2027 active non-offer applications + interviews + scorecards if none exist
  const existingPipelineAppsRes = await db.execute<{ cnt: number }>(sql`
    SELECT count(*)::int AS cnt
    FROM applications a
    INNER JOIN students s ON a.student_id = s.id
    WHERE s.graduation_year = 2027 AND a.status <> 'accepted'
  `);
  const existingPipelineCount = Number(existingPipelineAppsRes.rows[0]?.cnt ?? 0);

  const officerUsers = await db
    .select()
    .from(users)
    .where(sql`${users.email} IN ('arvind.deshpande@demo.placify.local', 'kavita.hegde@demo.placify.local', 'pramod.bhat@demo.placify.local')`);
  const adminUser = officerUsers.find((u) => u.email === 'arvind.deshpande@demo.placify.local') ?? officerUsers[0];
  const officerUser = officerUsers.find((u) => u.email === 'kavita.hegde@demo.placify.local') ?? officerUsers[0];
  const mcaOfficerUser = officerUsers.find((u) => u.email === 'pramod.bhat@demo.placify.local') ?? officerUsers[0];

  if (existingPipelineCount === 0 && open2027Drives.length > 0 && officerUser) {
    const reservedRolls = new Set(['SYN27CSE001', 'SYN27ECE002', 'SYN27MEC003']);
    const pool = batch2027Students.filter(
      (s) => !reservedRolls.has(s.rollNumber) && Number(s.cgpa) >= 7.0,
    );
    const pipelineStatuses = [
      'submitted',
      'under_review',
      'shortlisted',
      'interviewing',
      'rejected',
    ] as const;

    const targetApps = Math.min(35, pool.length);
    for (let idx = 0; idx < targetApps; idx += 1) {
      const student = pool[idx]!;
      const drive = open2027Drives[idx % open2027Drives.length]!;
      const status = pipelineStatuses[idx % pipelineStatuses.length]!;
      const notes =
        status === 'rejected'
          ? 'source=synthetic_pipeline; Eliminated after Round 2 technical evaluation (needs deeper system/DSA prep).'
          : `source=synthetic_pipeline; Active Batch 2027 ${status.replace(/_/g, ' ')} stage.`;

      const insertedApps = await db
        .insert(applications)
        .values({
          studentId: student.studentId,
          driveId: drive.id,
          status,
          coverNote: `Applying for ${drive.roleTitle} with ${student.department} coursework and verified capstone work.`,
          staffNotes: notes,
          appliedAt: new Date(Date.UTC(2026, 10, 12 + (idx % 10), 9, 30)),
          updatedAt: new Date(Date.UTC(2026, 10, 18 + (idx % 7), 14, 0)),
        })
        .returning({ id: applications.id });

      const appId = insertedApps[0]?.id;
      if (!appId) continue;

      if (status === 'interviewing' || status === 'rejected' || status === 'shortlisted') {
        const interviewStatus =
          status === 'rejected'
            ? 'completed'
            : idx % 2 === 0
              ? 'confirmed'
              : 'scheduled';
        const scheduledAt =
          status === 'rejected'
            ? new Date(Date.UTC(2026, 10, 19, 10 + (idx % 5), 0))
            : new Date(Date.UTC(2026, 11, 4 + (idx % 8), 10 + (idx % 5), 0));

        const insertedIv = await db
          .insert(interviews)
          .values({
            applicationId: appId,
            studentId: student.studentId,
            driveId: drive.id,
            roundNumber: status === 'rejected' ? 2 : 1,
            roundTitle: status === 'rejected' ? 'Round 2 Core Technical Evaluation' : 'Round 1 Technical Screening',
            scheduledAt,
            durationMinutes: 45,
            mode: idx % 3 === 0 ? 'in_person' : 'virtual',
            locationOrLink:
              idx % 3 === 0
                ? 'KLE Tech Placement Seminar Hall B, Vidyanagar'
                : `https://demo.placify.local/meet/kletech-${drive.id}-${appId}`,
            interviewerName: `${drive.companyName} Technical Panel`,
            status: interviewStatus,
            notes: 'Synthetic Batch 2027 scheduling record for realistic placement pipeline depth.',
            createdByUserId: officerUser.id,
          })
          .returning({ id: interviews.id });

        const ivId = insertedIv[0]?.id;
        if (ivId && status === 'rejected') {
          await db.insert(interviewScorecards).values({
            interviewId: ivId,
            evaluatorUserId: officerUser.id,
            evaluatorName: `${drive.companyName} Panelist`,
            technicalScore: 2,
            problemSolvingScore: 2,
            communicationScore: 4,
            overallRecommendation: 'no_hire',
            feedbackSummary:
              'Good communication and foundational project clarity, but struggled on edge-case complexity analysis and SQL indexing follow-ups during Round 2.',
          });
        }
      }
    }
  }

  // 5. Run initial Mock ERP college ledger sync if no sync run exists yet
  const syncCountRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(verificationSyncRuns);
  if ((syncCountRes[0]?.cnt ?? 0) === 0 && officerUser) {
    const actorSummary: UserSummary = {
      id: officerUser.id,
      uid: officerUser.uid,
      email: officerUser.email,
      fullName: officerUser.fullName,
      role: officerUser.role,
      accountStatus: officerUser.accountStatus,
      assignedDepartment: officerUser.assignedDepartment,
      staffTitle: officerUser.staffTitle,
      avatarUrl: officerUser.avatarUrl,
    };
    await runCollegeLedgerSyncService(actorSummary, {
      adapter: 'mock_erp',
      batchYear: 2027,
      dryRun: false,
    });
  }

  // 6. Seed Interview Experiences (both Selected & Rejected interview takeaways) if empty
  const expCountRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(interviewExperiences);
  if ((expCountRes[0]?.cnt ?? 0) === 0) {
    const expSeed: Array<{
      companyName: string;
      alumniName: string;
      graduationYear: number;
      roleTitle: string;
      difficulty: 'easy' | 'medium' | 'hard';
      outcome: string;
      roundsSummary: string;
      questionsAsked: string[];
      prepTips: string;
    }> = [
      {
        companyName: 'Infosys',
        alumniName: 'Pranav Deshpande (CSE)',
        graduationYear: 2026,
        roleTitle: 'Specialist Programmer - L1',
        difficulty: 'medium',
        outcome: 'Selected',
        roundsSummary: 'Round 1: 3 DSA coding problems (2h). Round 2: Technical + System Design + HR.',
        questionsAsked: [
          'Minimum number of platforms needed at a railway station',
          'Design URL shortener schema & collision handling',
          'Difference between B-Tree and Hash index in PostgreSQL',
        ],
        prepTips: 'Focus on greedy intervals, sliding window patterns, and cleanly walking through SQL query plans.',
      },
      {
        companyName: 'Infosys',
        alumniName: 'Sneha Kulkarni (ECE)',
        graduationYear: 2026,
        roleTitle: 'Digital Engineer Specialist',
        difficulty: 'medium',
        outcome: 'Not Selected (Rejected in Round 2 Technical)',
        roundsSummary: 'Cleared OA (2/3 coding), eliminated in Technical Panel on OOP design & concurrency.',
        questionsAsked: [
          'Explain deadlock prevention with a mutex locking example',
          'Write SQL query for second highest salary per department using DENSE_RANK()',
          'REST API idempotency vs safe HTTP methods',
        ],
        prepTips: 'Do not skip OS concurrency and SQL window functions when preparing for SP/DSE interviews even if your branch is ECE.',
      },
      {
        companyName: 'Bosch',
        alumniName: 'Karthik Patil (ECE)',
        graduationYear: 2026,
        roleTitle: 'Associate Embedded Software Engineer',
        difficulty: 'medium',
        outcome: 'Selected',
        roundsSummary: 'Round 1: C pointers & aptitude MCQs. Round 2: Embedded firmware + RTOS. Round 3: HR.',
        questionsAsked: [
          'Volatile vs const pointers in memory-mapped I/O registers',
          'SPI vs I2C vs CAN bus arbitration and frame structure',
          'Interrupt latency mitigation in FreeRTOS tasks',
        ],
        prepTips: 'Revise bitwise manipulation, volatile keyword semantics, and your KLE Tech lab microcontroller projects thoroughly.',
      },
      {
        companyName: 'Bosch',
        alumniName: 'Ananya Nadkarni (Mechanical)',
        graduationYear: 2026,
        roleTitle: 'Graduate Engineer Trainee — Mobility',
        difficulty: 'hard',
        outcome: 'Not Selected (Rejected in Round 2 Core Panel)',
        roundsSummary: 'Cleared initial test; struggled with thermodynamics cycle trade-offs & GD&T tolerance stack.',
        questionsAsked: [
          'Explain Rankine vs Brayton cycle efficiency improvements',
          'Tolerance stack-up calculation for mating shaft and bearing housing',
          'EV regenerative braking energy recovery constraints',
        ],
        prepTips: 'Carry concise block diagrams of your capstone assembly and practice tolerance stack-up numericals aloud.',
      },
      {
        companyName: 'Texas Instruments',
        alumniName: 'Shreya Joshi (ECE)',
        graduationYear: 2027,
        roleTitle: 'Layout & Analog Intern',
        difficulty: 'hard',
        outcome: 'Selected',
        roundsSummary: 'Round 1: Analog & Digital circuits test. Round 2: Op-Amp stability & CMOS layout.',
        questionsAsked: [
          'RC delay and Elmore timing estimation across cascaded inverters',
          'Common-centroid matching techniques to reduce threshold mismatch',
          'Setup and hold violation fixing via buffer insertion vs skew',
        ],
        prepTips: 'Draw clean small-signal models and memorize CMOS stick diagrams before the TI interview.',
      },
      {
        companyName: 'Texas Instruments',
        alumniName: 'Rohan Angadi (EEE)',
        graduationYear: 2026,
        roleTitle: 'Embedded Systems Engineer',
        difficulty: 'hard',
        outcome: 'Not Selected (Rejected in Round 3 Panel)',
        roundsSummary: 'Strong Round 1 & 2 circuits, eliminated in Round 3 firmware debugging & state machine test.',
        questionsAsked: [
          'Design a glitch-free clock multiplexer in Verilog',
          'Debug a ring buffer race condition between DMA ISR and main loop',
          'Buck converter inductor current ripple formula derivation',
        ],
        prepTips: 'Practice bare-metal C ring buffers and CDC (Clock Domain Crossing) 2-FF synchronizer questions.',
      },
      {
        companyName: 'Mercedes-Benz R&D India',
        alumniName: 'Darshan Shetty (CSE)',
        graduationYear: 2026,
        roleTitle: 'Graduate Engineer Trainee',
        difficulty: 'medium',
        outcome: 'Selected',
        roundsSummary: 'Round 1: Coding + CS fundamentals. Round 2: Spring Boot & Cloud Telemetry. Round 3: HR.',
        questionsAsked: [
          'How would you ingest 50k vehicle telemetry events/sec reliably?',
          'Explain virtual memory paging and TLB miss overhead',
          'Write clean unit tests for an asynchronous queue consumer',
        ],
        prepTips: 'Connect every project answer to latency, fault tolerance, and observability metrics.',
      },
      {
        companyName: 'Deloitte',
        alumniName: 'Meghana Hegde (CSE AI)',
        graduationYear: 2026,
        roleTitle: 'Analyst — Technology Consulting',
        difficulty: 'easy',
        outcome: 'Selected',
        roundsSummary: 'Round 1: Quant + SQL. Round 2: Case study + Resume walkthrough.',
        questionsAsked: [
          'Normalize an unnormalized hospital billing table to 3NF',
          'Walk through an end-to-end ML pipeline deployment risk analysis',
          'Prioritize features for a campus ERP outage scenario',
        ],
        prepTips: 'Be crisp with structured communication — always clarify business constraints before proposing tech.',
      },
      {
        companyName: 'Amazon',
        alumniName: 'Aditya Kulkarni (CSE)',
        graduationYear: 2026,
        roleTitle: 'Software Development Engineer I',
        difficulty: 'hard',
        outcome: 'Not Selected (Rejected in Round 3 Bar Raiser)',
        roundsSummary: 'Cleared OA and 2 DSA rounds; fell short on Leadership Principles ownership depth & HLD caching.',
        questionsAsked: [
          'LRU Cache + TTL eviction thread-safe implementation',
          'Course Schedule cycle detection with topological sort',
          'Tell me about a time you disagreed with a teammate using data',
        ],
        prepTips: 'Prepare 5 concrete STAR stories from KLE Tech hackathons and capstones — Amazon scores Leadership Principles heavily.',
      },
      {
        companyName: 'Cognizant',
        alumniName: 'Nikhil Bhasme (CSE)',
        graduationYear: 2026,
        roleTitle: 'Programmer Analyst (GenC Next)',
        difficulty: 'medium',
        outcome: 'Not Selected (Rejected in Round 2 Live Coding)',
        roundsSummary: 'Cleared online aptitude & SQL; timed out refactoring nested callback logic during live coding.',
        questionsAsked: [
          'Convert recursive tree traversal to iterative stack solution',
          'Write GROUP BY + HAVING query filtering orders above ₹10,000',
          'Difference between inner join, left join, and cross join',
        ],
        prepTips: 'Practice coding in plain editors without autocomplete and vocalize edge cases before typing.',
      },
    ];

    const expInserts = expSeed
      .map((e) => {
        const companyId = companyIdByName.get(e.companyName);
        if (!companyId) return null;
        return {
          companyId,
          alumniName: e.alumniName,
          graduationYear: e.graduationYear,
          roleTitle: e.roleTitle,
          difficulty: e.difficulty,
          outcome: e.outcome,
          roundsSummary: e.roundsSummary,
          questionsAsked: e.questionsAsked,
          prepTips: e.prepTips,
          isSyntheticEstimate: true,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (expInserts.length > 0) {
      await db.insert(interviewExperiences).values(expInserts);
    }
  }

  // 7. Seed KLE Tech-Affiliated Student Achievements & Certificate Proofs if none exist
  const affiliatedCountRes = await db.execute<{ cnt: number }>(sql`
    SELECT count(*)::int AS cnt
    FROM student_achievements
    WHERE issuer_affiliation = 'kle_tech_affiliated'
  `);
  if (Number(affiliatedCountRes.rows[0]?.cnt ?? 0) === 0 && batch2027Students.length > 0) {
    const pickStudent = (roll: string, fallbackIdx: number) =>
      batch2027Students.find((s) => s.rollNumber === roll) ??
      batch2027Students[fallbackIdx % batch2027Students.length]!;

    const cseDemo = pickStudent('SYN27CSE001', 0);
    const eceDemo = pickStudent('SYN27ECE002', 1);
    const mecDemo = pickStudent('SYN27MEC003', 2);
    const csePeer1 = batch2027Students.find((s) => s.department === 'CSE' && s.rollNumber !== 'SYN27CSE001') ?? cseDemo;
    const csePeer2 = batch2027Students.find((s) => s.department === 'CSE (AI)') ?? cseDemo;
    const eeePeer = batch2027Students.find((s) => s.department === 'EEE') ?? eceDemo;

    const affSeeds = [
      {
        student: cseDemo,
        title: 'CTIE Product Design & Venture Hackathon — Runner Up',
        category: 'hackathon' as const,
        issuer: 'KLE Technological University — CTIE',
        affiliationBody: KLE_TECH_AFFILIATION_BODIES[1],
        credentialId: 'KLETU-CTIE-2026-0418',
        achievedDate: 'Sep 2026',
        description:
          'Built a campus energy telemetry prototype validated under CTIE faculty mentors during the 36-hour KLE Tech Innovation Sprint.',
        verificationStatus: 'verified' as const,
      },
      {
        student: cseDemo,
        title: 'VIKAS Full-Stack & Cloud Readiness Honors Track',
        category: 'certification' as const,
        issuer: 'VIKAS Training Cell, KLE Tech',
        affiliationBody: KLE_TECH_AFFILIATION_BODIES[0],
        credentialId: 'KLETU-VIKAS-2027-1102',
        achievedDate: 'Oct 2026',
        description:
          'Completed 120-hour pre-placement training track in TypeScript, Distributed SQL, and System Design; submitted for faculty verification.',
        verificationStatus: 'pending' as const,
      },
      {
        student: csePeer1,
        title: 'NPTEL Cloud Computing — Elite + Silver (KLE Tech Chapter)',
        category: 'certification' as const,
        issuer: 'NPTEL KLE Tech Local Chapter',
        affiliationBody: KLE_TECH_AFFILIATION_BODIES[3],
        credentialId: 'NPTEL26CS81-KLETU-089',
        achievedDate: 'Oct 2026',
        description:
          'Ranked in top 5% nationally across KLE Tech NPTEL Local Chapter examination center.',
        verificationStatus: 'pending' as const,
      },
      {
        student: csePeer2,
        title: 'KLE Tech Minor in Applied AI & Edge Robotics',
        category: 'certification' as const,
        issuer: 'Center for Applied AI & Robotics (KLE Tech)',
        affiliationBody: KLE_TECH_AFFILIATION_BODIES[5],
        credentialId: 'KLETU-CAAIR-2026-0214',
        achievedDate: 'Aug 2026',
        description:
          'Completed 18-credit KLE Tech interdisciplinary Minor coursework in Computer Vision & ROS2 simulation.',
        verificationStatus: 'verified' as const,
      },
      {
        student: eceDemo,
        title: 'IEEE KLE Tech Embedded Systems & VLSI Workshop Lead',
        category: 'leadership' as const,
        issuer: 'IEEE KLE Tech Student Chapter',
        affiliationBody: KLE_TECH_AFFILIATION_BODIES[2],
        credentialId: 'IEEE-KLETU-SB-2026-077',
        achievedDate: 'Sep 2026',
        description:
          'Led 3-day hands-on Verilog timing & FPGA synthesis bootcamp for 85 second-year ECE students.',
        verificationStatus: 'pending' as const,
      },
      {
        student: mecDemo,
        title: 'SAE BAJA & KLE Tech Automotive Innovation Merit Certificate',
        category: 'competition' as const,
        issuer: 'KLE Tech School of Mechanical Engineering',
        affiliationBody: KLE_TECH_AFFILIATION_BODIES[4],
        credentialId: 'KLETU-MECH-2026-0309',
        achievedDate: 'Jul 2026',
        description:
          'Designed suspension kinematics assembly and FEA load validation under KLE Tech SAE faculty chapter.',
        verificationStatus: 'pending' as const,
      },
      {
        student: eeePeer,
        title: 'KLE Tech Smart Microgrid Simulation Research Colloquium',
        category: 'publication' as const,
        issuer: 'School of Computer Science & Engineering Society',
        affiliationBody: KLE_TECH_AFFILIATION_BODIES[6],
        credentialId: 'KLETU-RCOLL-2026-019',
        achievedDate: 'Oct 2026',
        description:
          'Presented IEEE-formatted paper on solar inverter MPPT efficiency at KLE Tech Vidyanagar symposium.',
        verificationStatus: 'pending' as const,
      },
    ];

    await db.insert(studentAchievements).values(
      affSeeds.map((item) => ({
        studentId: item.student.studentId,
        title: item.title,
        category: item.category,
        issuer: item.issuer,
        issuerAffiliation: 'kle_tech_affiliated' as const,
        affiliationBody: item.affiliationBody,
        credentialId: item.credentialId,
        achievedDate: item.achievedDate,
        credentialUrl: `https://demo.placify.local/credentials/${item.credentialId.toLowerCase()}`,
        proofFileName: `${item.student.rollNumber}_${item.credentialId}.pdf`,
        proofMimeType: 'application/pdf',
        proofBase64: buildMinimalCertificatePdfBase64(
          item.title,
          item.student.rollNumber,
          item.credentialId,
        ),
        description: item.description,
        verificationStatus: item.verificationStatus,
        verifiedByUserId: item.verificationStatus === 'verified' ? (officerUser?.id ?? null) : null,
        verifiedByName: item.verificationStatus === 'verified' ? (officerUser?.fullName ?? null) : null,
        verificationNote:
          item.verificationStatus === 'verified'
            ? 'Verified against KLE Technological University local chapter register.'
            : null,
        verifiedAt: item.verificationStatus === 'verified' ? new Date('2026-11-12T10:00:00Z') : null,
      })),
    );
  }

  // 8. Seed Corporate Outreach Tracker (Placement Officer Pipeline) if empty
  const outreachCountRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(companyOutreach);
  if ((outreachCountRes[0]?.cnt ?? 0) === 0 && officerUser) {
    const tpoMain = officerUser;
    const tpoDean = adminUser ?? officerUser;
    const tpoMca = mcaOfficerUser ?? officerUser;

    const outreachSeed = [
      {
        companyName: 'Razorpay',
        industry: 'FinTech & Payments Infrastructure',
        hrContactName: 'Aditi Rao (University Talent Lead)',
        hrEmail: 'campus.razorpay@demo.placify.local',
        hrPhone: '+91-80-6110-2027',
        stage: 'jd_received' as const,
        targetRoles: ['Backend Engineer - Payments', 'Frontend Engineer'],
        expectedCtcMinInr: 1800000,
        expectedCtcMaxInr: 2200000,
        assignedOfficerUserId: tpoMain.id,
        assignedOfficerName: tpoMain.fullName,
        nextFollowUpDate: '2026-12-03',
        notes: 'JD confirmed for CSE & CSE (AI) Batch 2027; awaiting final campus slot date from Bengaluru team.',
      },
      {
        companyName: 'Ather Energy',
        industry: 'Electric Vehicles & Connected Mobility',
        hrContactName: 'Vikram Menon (Engineering Hiring)',
        hrEmail: 'campus.ather@demo.placify.local',
        hrPhone: '+91-80-4880-2027',
        stage: 'contacted' as const,
        targetRoles: ['Embedded Firmware Engineer', 'Vehicle Controls Intern'],
        expectedCtcMinInr: 1100000,
        expectedCtcMaxInr: 1450000,
        assignedOfficerUserId: tpoDean.id,
        assignedOfficerName: tpoDean.fullName,
        nextFollowUpDate: '2026-12-06',
        notes: 'Shared KLE Tech ECE/EEE/Robotics batch profile deck; HR requested shortlist criteria for BMS lab track.',
      },
      {
        companyName: 'Schneider Electric',
        industry: 'Energy Management & Industrial Automation',
        hrContactName: 'Meera Nair (Early Careers India)',
        hrEmail: 'campus.schneider@demo.placify.local',
        hrPhone: '+91-80-4990-2027',
        stage: 'jd_received' as const,
        targetRoles: ['Graduate Engineer Trainee - Smart Grid', 'Embedded SW Engineer'],
        expectedCtcMinInr: 850000,
        expectedCtcMaxInr: 1100000,
        assignedOfficerUserId: tpoMain.id,
        assignedOfficerName: tpoMain.fullName,
        nextFollowUpDate: '2026-12-02',
        notes: 'Ready to convert to open drive for EEE, ECE, Mechanical, and Automation & Robotics.',
      },
      {
        companyName: 'SAP Labs India',
        industry: 'Enterprise Cloud & ERP Platforms',
        hrContactName: 'Raghavendra Bhat (Campus Relations)',
        hrEmail: 'campus.sap@demo.placify.local',
        hrPhone: '+91-80-4139-2027',
        stage: 'drive_scheduled' as const,
        targetRoles: ['Scholar@SAP Intern', 'Associate Developer'],
        expectedCtcMinInr: 1400000,
        expectedCtcMaxInr: 1650000,
        assignedOfficerUserId: tpoMca.id,
        assignedOfficerName: tpoMca.fullName,
        nextFollowUpDate: '2026-12-10',
        notes: 'Online assessment window tentatively blocked for Week 2 December in Vidyanagar CSE labs.',
      },
      {
        companyName: 'PhonePe',
        industry: 'FinTech & Distributed Systems',
        hrContactName: 'Niharika Sharma (Talent Partner)',
        hrEmail: 'campus.phonepe@demo.placify.local',
        hrPhone: '+91-80-6872-2027',
        stage: 'prospecting' as const,
        targetRoles: ['Software Engineer — Platform', 'Data Engineer'],
        expectedCtcMinInr: 2000000,
        expectedCtcMaxInr: 2600000,
        assignedOfficerUserId: tpoDean.id,
        assignedOfficerName: tpoDean.fullName,
        nextFollowUpDate: '2026-12-12',
        notes: 'Alumni referral initiated through Batch 2023 KLE Tech engineers; inviting for Super-Dream slot.',
      },
      {
        companyName: 'L&T Technology Services',
        industry: 'ER&D & Engineering Consulting',
        hrContactName: 'Suresh Iyer (Campus Hiring Head)',
        hrEmail: 'campus.ltts@demo.placify.local',
        hrPhone: '+91-80-4210-2027',
        stage: 'onboarded' as const,
        targetRoles: ['Mechanical Design Engineer', 'Embedded Systems Trainee'],
        expectedCtcMinInr: 550000,
        expectedCtcMaxInr: 750000,
        assignedOfficerUserId: tpoMain.id,
        assignedOfficerName: tpoMain.fullName,
        nextFollowUpDate: '2026-12-18',
        notes: 'Partner MOU signed for Mechanical, Automation & Robotics, ECE, and Civil branches.',
      },
      {
        companyName: 'Lam Research',
        industry: 'Semiconductor Manufacturing Equipment',
        hrContactName: 'Priya Subramanian (University Recruiting)',
        hrEmail: 'campus.lam@demo.placify.local',
        hrPhone: '+91-80-4450-2027',
        stage: 'contacted' as const,
        targetRoles: ['Mechanical Systems Engineer', 'Control Software Engineer'],
        expectedCtcMinInr: 1350000,
        expectedCtcMaxInr: 1700000,
        assignedOfficerUserId: tpoDean.id,
        assignedOfficerName: tpoDean.fullName,
        nextFollowUpDate: '2026-12-08',
        notes: 'Following up on Bengaluru R&D panel visit to KLE Tech Robotics & Mechatronics center.',
      },
      {
        companyName: 'Infosys',
        industry: 'Enterprise IT & Digital Engineering',
        hrContactName: 'Campus Relations South Desk',
        hrEmail: 'campus.infosys@demo.placify.local',
        hrPhone: '+91-80-2852-2027',
        stage: 'onboarded' as const,
        targetRoles: ['System Engineer', 'Digital Engineer Specialist', 'Specialist Programmer - L1'],
        expectedCtcMinInr: 360000,
        expectedCtcMaxInr: 1100000,
        assignedOfficerUserId: tpoMain.id,
        assignedOfficerName: tpoMain.fullName,
        nextFollowUpDate: '2026-12-15',
        notes: 'Primary campus partner active across 2027 placement drives; 186 early-cycle offers recorded.',
      },
    ];

    await db.insert(companyOutreach).values(
      outreachSeed.map((o) => ({
        companyId: companyIdByName.get(o.companyName) ?? null,
        companyName: o.companyName,
        industry: o.industry,
        hrContactName: o.hrContactName,
        hrEmail: o.hrEmail,
        hrPhone: o.hrPhone,
        stage: o.stage,
        targetRoles: o.targetRoles,
        expectedCtcMinInr: o.expectedCtcMinInr,
        expectedCtcMaxInr: o.expectedCtcMaxInr,
        assignedOfficerUserId: o.assignedOfficerUserId,
        assignedOfficerName: o.assignedOfficerName,
        nextFollowUpDate: o.nextFollowUpDate,
        notes: o.notes,
        isSyntheticEstimate: true,
      })),
    );
  }

  // 9. Heal any legacy notification action URLs pointing to /dashboard
  await db.execute(sql`
    UPDATE notifications
    SET action_url = '/?tab=trends'
    WHERE action_url = '/dashboard'
  `);

  const cseDemoStudent = batch2027Students.find((s) => s.rollNumber === 'SYN27CSE001');
  const eceDemoStudent = batch2027Students.find((s) => s.rollNumber === 'SYN27ECE002');
  const mecDemoStudent = batch2027Students.find((s) => s.rollNumber === 'SYN27MEC003');

  const drive2027InfosysSp = open2027Drives.find((d) =>
    d.description.includes('drive_id=2027-infosys-2'),
  );
  const drive2027Applied = open2027Drives.find((d) =>
    d.description.includes('drive_id=2027-applied-materials'),
  );
  const drive2027Ti = open2027Drives.find((d) =>
    d.description.includes('drive_id=2027-texas-instruments'),
  );

  // 10. Demo pipeline depth for Aarav (SYN27CSE001) & Meera (SYN27ECE002)
  // Keeps active applications <= 1/5 and preserves Infosys 2027-infosys pending invite & Rohan's ledger block
  if (cseDemoStudent && officerUser) {
    const aaravAppsRes = await db.execute<{ cnt: number }>(sql`
      SELECT count(*)::int AS cnt FROM applications WHERE student_id = ${cseDemoStudent.studentId}
    `);
    if (Number(aaravAppsRes.rows[0]?.cnt ?? 0) === 0 && drive2027InfosysSp) {
      const [activeApp] = await db
        .insert(applications)
        .values({
          studentId: cseDemoStudent.studentId,
          driveId: drive2027InfosysSp.id,
          status: 'interviewing',
          coverNote:
            'Specialist Programmer track candidate with verified CTIE hackathon prototype and distributed SQL project.',
          staffNotes: 'source=synthetic_demo; Cleared OA (3/3 problems) and shortlisted for Round 2 Technical Panel.',
          appliedAt: new Date(Date.UTC(2026, 10, 14, 9, 30)),
          updatedAt: new Date(Date.UTC(2026, 10, 21, 11, 15)),
        })
        .returning({ id: applications.id });

      if (activeApp) {
        await db.insert(interviews).values({
          applicationId: activeApp.id,
          studentId: cseDemoStudent.studentId,
          driveId: drive2027InfosysSp.id,
          roundNumber: 2,
          roundTitle: 'Specialist Programmer Technical Panel',
          scheduledAt: new Date(Date.UTC(2026, 11, 8, 10, 30)),
          durationMinutes: 60,
          mode: 'virtual',
          locationOrLink: `https://demo.placify.local/meet/kletech-sp-${activeApp.id}`,
          interviewerName: 'Neha Sharma (Infosys SP Panel)',
          status: 'confirmed',
          notes: 'Topics: Graph DP, PostgreSQL B-Tree indexing, and REST API concurrency.',
          createdByUserId: officerUser.id,
        });
      }

      if (drive2027Applied) {
        const [pastApp] = await db
          .insert(applications)
          .values({
            studentId: cseDemoStudent.studentId,
            driveId: drive2027Applied.id,
            status: 'rejected',
            coverNote:
              'Applying for Software & Systems Engineer role with TypeScript and telemetry service experience.',
            staffNotes: 'source=synthetic_demo; Eliminated after Round 2 technical depth check.',
            appliedAt: new Date(Date.UTC(2026, 10, 8, 10, 0)),
            updatedAt: new Date(Date.UTC(2026, 10, 22, 16, 0)),
          })
          .returning({ id: applications.id });

        if (pastApp) {
          const [pastIv] = await db
            .insert(interviews)
            .values({
              applicationId: pastApp.id,
              studentId: cseDemoStudent.studentId,
              driveId: drive2027Applied.id,
              roundNumber: 2,
              roundTitle: 'Round 2 Core Architecture & SQL Panel',
              scheduledAt: new Date(Date.UTC(2026, 10, 20, 11, 0)),
              durationMinutes: 45,
              mode: 'virtual',
              locationOrLink: `https://demo.placify.local/meet/kletech-amat-${pastApp.id}`,
              interviewerName: 'Applied Materials Engineering Panel',
              status: 'completed',
              notes: 'Completed technical evaluation with released student prep tags.',
              createdByUserId: officerUser.id,
            })
            .returning({ id: interviews.id });

          if (pastIv) {
            await db.insert(interviewScorecards).values({
              interviewId: pastIv.id,
              evaluatorUserId: officerUser.id,
              evaluatorName: 'Applied Materials Panelist',
              technicalScore: 3,
              problemSolvingScore: 3,
              communicationScore: 4,
              overallRecommendation: 'hold',
              feedbackSummary:
                'Strong TypeScript architecture and calm walkthrough, but needs tighter distributed caching trade-offs and composite SQL index justification.',
              releasedFeedbackTags: ['System Design', 'SQL Indexing'],
              studentVisibleSummary:
                'Strong code structure and communication. Strengthen Redis caching invalidation trade-offs and composite PostgreSQL indexing for Round 2 panels.',
              feedbackReleaseStatus: 'released',
              feedbackReleasedAt: new Date(Date.UTC(2026, 10, 22, 16, 15)),
            });
          }
        }
      }
    }
  }

  if (eceDemoStudent && officerUser && drive2027Ti) {
    const meeraAppsRes = await db.execute<{ cnt: number }>(sql`
      SELECT count(*)::int AS cnt FROM applications WHERE student_id = ${eceDemoStudent.studentId}
    `);
    if (Number(meeraAppsRes.rows[0]?.cnt ?? 0) === 0) {
      const [meeraApp] = await db
        .insert(applications)
        .values({
          studentId: eceDemoStudent.studentId,
          driveId: drive2027Ti.id,
          status: 'shortlisted',
          coverNote:
            'ECE candidate with verified VLSI Timing Analyzer Lab project and Verilog static timing proficiency.',
          staffNotes: 'source=synthetic_demo; Shortlisted for Texas Instruments Layout Intern Round 1.',
          appliedAt: new Date(Date.UTC(2026, 10, 15, 11, 0)),
          updatedAt: new Date(Date.UTC(2026, 10, 21, 15, 0)),
        })
        .returning({ id: applications.id });

      if (meeraApp) {
        await db.insert(interviews).values({
          applicationId: meeraApp.id,
          studentId: eceDemoStudent.studentId,
          driveId: drive2027Ti.id,
          roundNumber: 1,
          roundTitle: 'Analog & CMOS Layout Fundamentals',
          scheduledAt: new Date(Date.UTC(2026, 11, 10, 14, 0)),
          durationMinutes: 45,
          mode: 'virtual',
          locationOrLink: `https://demo.placify.local/meet/kletech-ti-${meeraApp.id}`,
          interviewerName: 'Vikram Nair (TI Analog & Layout Panel)',
          status: 'scheduled',
          notes: 'Focus on Elmore delay, setup/hold slack recovery, and common-centroid layout matching.',
          createdByUserId: officerUser.id,
        });
      }
    }
  }

  // 11. Active 4-phase Placement Roadmaps per demo student (skipped in Vitest so roadmap generation tests start clean)
  const isTestRuntime = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
  if (!isTestRuntime && cseDemoStudent && officerUser) {
    const hasStudentRoadmap = async (studentId: number): Promise<boolean> => {
      const res = await db.execute<{ cnt: number }>(sql`
        SELECT count(*)::int AS cnt FROM roadmaps WHERE student_id = ${studentId}
      `);
      return Number(res.rows[0]?.cnt ?? 0) > 0;
    };
      const seedDemoRoadmap = async (spec: {
        studentId: number;
        targetLabel: string;
        targetRole: 'backend_swe' | 'embedded_core';
        practiceLevel: 'beginner' | 'intermediate' | 'interview_ready';
        hoursPerWeek: number;
        targetDriveId: number | null;
        profileSnapshotSummary: string;
        summary: string;
        milestones: Array<{
          phase: 'foundations' | 'build' | 'prove' | 'apply';
          title: string;
          description: string;
          effortHours: number;
          daysFromNow: number;
          status: 'not_started' | 'in_progress' | 'done' | 'blocked';
          topic: string;
          sourceType: 'skill_gap' | 'drive_requirement' | 'feedback_tag' | 'event';
          sourceLabel: string;
          tasks: Array<{ text: string; done: boolean }>;
          evidence?: {
            kind: 'link' | 'certificate' | 'note';
            urlOrText: string;
            trust: 'self_claimed' | 'pending_verification' | 'verified';
            note?: string;
          };
        }>;
      }) => {
        const [rm] = await db
          .insert(roadmaps)
          .values({
            studentId: spec.studentId,
            targetLabel: spec.targetLabel,
            targetRole: spec.targetRole,
            practiceLevel: spec.practiceLevel,
            profileSnapshotSummary: spec.profileSnapshotSummary,
            targetDriveId: spec.targetDriveId,
            hoursPerWeek: spec.hoursPerWeek,
            status: 'active',
          })
          .returning();
        if (!rm) return;

        const [ver] = await db
          .insert(roadmapVersions)
          .values({
            roadmapId: rm.id,
            version: 1,
            generatedBy: 'rules',
            summary: spec.summary,
          })
          .returning();
        if (!ver) return;

        for (let idx = 0; idx < spec.milestones.length; idx += 1) {
          const m = spec.milestones[idx]!;
          const dueDate = new Date(Date.now() + m.daysFromNow * 24 * 60 * 60 * 1000);
          const [insertedMs] = await db
            .insert(milestones)
            .values({
              roadmapVersionId: ver.id,
              phase: m.phase,
              title: m.title,
              description: m.description,
              effortHours: m.effortHours,
              dueDate,
              status: m.status,
              completedAt: m.status === 'done' ? new Date(Date.UTC(2026, 10, 18, 12, 0)) : null,
              position: idx + 1,
            })
            .returning();
          if (!insertedMs) continue;

          await db.insert(milestoneTasks).values(
            m.tasks.map((t) => ({
              milestoneId: insertedMs.id,
              text: t.text,
              done: t.done,
              completedAt: t.done ? new Date(Date.UTC(2026, 10, 17, 15, 0)) : null,
            })),
          );

          await db.insert(milestoneSources).values({
            milestoneId: insertedMs.id,
            sourceType: m.sourceType,
            sourceRef: `demo:${m.phase}:${idx + 1}`,
            label: m.sourceLabel,
          });

          const resources = resolveCuratedYoutubeResourcesForTopic({
            topic: m.topic,
            targetRole: spec.targetRole,
            practiceLevel: spec.practiceLevel,
            maxResults: 2,
          });
          if (resources.length > 0) {
            await db.insert(milestoneResources).values(
              resources.map((r) => ({
                milestoneId: insertedMs.id,
                title: r.title,
                channelName: r.channelName,
                url: r.url,
                resourceType: r.resourceType,
                reviewHighlight: r.reviewHighlight,
                origin: r.origin,
              })),
            );
          }

          if (m.evidence) {
            await db.insert(milestoneEvidence).values({
              milestoneId: insertedMs.id,
              kind: m.evidence.kind,
              urlOrText: m.evidence.urlOrText,
              trust: m.evidence.trust,
              verifiedByUserId: m.evidence.trust === 'verified' ? officerUser.id : null,
              verifiedByName: m.evidence.trust === 'verified' ? officerUser.fullName : null,
              verificationNote: m.evidence.note ?? null,
              verifiedAt:
                m.evidence.trust === 'verified' ? new Date(Date.UTC(2026, 10, 18, 14, 0)) : null,
            });
          }

          if (m.status === 'done' || m.evidence) {
            await db.insert(roadmapActivityLogs).values({
              roadmapId: rm.id,
              milestoneId: insertedMs.id,
              milestoneTitle: insertedMs.title,
              eventType: m.evidence ? 'proof_added' : 'milestone_completed',
              summary: m.evidence
                ? `Submitted ${m.evidence.kind} proof for "${insertedMs.title}" (${m.evidence.trust.replace(/_/g, ' ')}).`
                : `Completed milestone "${insertedMs.title}".`,
            });
          }
        }
      };

      if (!(await hasStudentRoadmap(cseDemoStudent.studentId))) {
        await seedDemoRoadmap({
          studentId: cseDemoStudent.studentId,
          targetLabel: 'Infosys Specialist Programmer - L1',
        targetRole: 'backend_swe',
        practiceLevel: 'interview_ready',
        hoursPerWeek: 12,
        targetDriveId: drive2027InfosysSp?.id ?? null,
        profileSnapshotSummary: 'CSE · 8.85 CGPA · 0 Backlogs · Released Feedback: System Design, SQL Indexing',
        summary:
          '4-phase prep timeline aligned to Infosys SP Round 2 and released Applied Materials feedback tags.',
        milestones: [
          {
            phase: 'foundations',
            title: 'Master DSA Graph & Dynamic Programming Patterns',
            description:
              'Lock down sliding window, topological sort, and DAG DP recurrences required for Specialist Programmer timed coding.',
            effortHours: 14,
            daysFromNow: 7,
            status: 'done',
            topic: 'dsa algorithms problem solving',
            sourceType: 'drive_requirement',
            sourceLabel: 'Infosys SP Round 1 & 2 Coding Rubric',
            tasks: [
              { text: 'Solve 12 timed graph & topological sort problems', done: true },
              { text: 'Document time/space trade-off notes for DP patterns', done: true },
            ],
            evidence: {
              kind: 'link',
              urlOrText: 'https://demo.placify.local/proofs/syn27cse001-dsa-sheet',
              trust: 'verified',
              note: 'Verified against KLE Tech VIKAS timed coding leaderboard.',
            },
          },
          {
            phase: 'build',
            title: 'Close SQL Indexing & EXPLAIN ANALYZE Gap',
            description:
              'Turn Applied Materials Round 2 feedback into fluent PostgreSQL B-Tree, composite index, and query plan explanations.',
            effortHours: 10,
            daysFromNow: 12,
            status: 'in_progress',
            topic: 'postgresql sql dbms database indexing',
            sourceType: 'feedback_tag',
            sourceLabel: 'Feedback Tag · SQL Indexing',
            tasks: [
              { text: 'Benchmark composite vs single-column B-Tree indexes on 100k rows', done: true },
              { text: 'Write MVCC isolation anomaly cheat-sheet', done: false },
            ],
            evidence: {
              kind: 'link',
              urlOrText: 'https://demo.placify.local/proofs/syn27cse001-pg-explain-notes',
              trust: 'pending_verification',
            },
          },
          {
            phase: 'prove',
            title: 'System Design HLD — Distributed Caching & Telemetry',
            description:
              'Complete architecture ADR for rate limiting, Redis cache invalidation, and telemetry ingestion from capstone project.',
            effortHours: 12,
            daysFromNow: 18,
            status: 'in_progress',
            topic: 'system design distributed systems redis caching',
            sourceType: 'feedback_tag',
            sourceLabel: 'Feedback Tag · System Design',
            tasks: [
              { text: 'Draft cache-aside vs write-through failure recovery diagram', done: false },
              { text: 'Record 10-minute architecture walkthrough with faculty mentor', done: false },
            ],
          },
          {
            phase: 'apply',
            title: 'Infosys SP Round 2 Mock & Behavioral Readiness',
            description:
              'Run two timed 60-minute panels covering STAR project stories, SQL query plans, and clean API concurrency.',
            effortHours: 6,
            daysFromNow: 22,
            status: 'not_started',
            topic: 'interview behavioral resume mock',
            sourceType: 'event',
            sourceLabel: 'Confirmed Interview · Infosys SP Round 2',
              tasks: [
                { text: 'Refine 4 STAR impact stories from CTIE hackathon', done: false },
                { text: 'Complete mock Round 2 interview before Dec 8 slot', done: false },
              ],
            },
          ],
        });
      }

      if (eceDemoStudent && !(await hasStudentRoadmap(eceDemoStudent.studentId))) {
        await seedDemoRoadmap({
          studentId: eceDemoStudent.studentId,
          targetLabel: 'Texas Instruments — Layout & Analog Intern',
          targetRole: 'embedded_core',
          practiceLevel: 'intermediate',
          hoursPerWeek: 10,
          targetDriveId: drive2027Ti?.id ?? null,
          profileSnapshotSummary: 'ECE · 8.42 CGPA · 0 Backlogs · Verified VLSI Timing Analyzer Lab',
          summary: 'Silicon layout verification, CMOS matching, and bare-metal C preparation for ECE core drives.',
          milestones: [
            {
              phase: 'foundations',
              title: 'CMOS Stick Diagrams & Common-Centroid Matching',
              description: 'Revise parasitic capacitance, DRC/LVS intuition, and analog matching rules for TI Layout panels.',
              effortHours: 12,
              daysFromNow: 8,
              status: 'done',
              topic: 'embedded operating systems computer networks',
              sourceType: 'drive_requirement',
              sourceLabel: 'Texas Instruments Layout Intern',
              tasks: [
                { text: 'Practice 8 standard cell & differential pair layout sketches', done: true },
                { text: 'Solve Elmore RC delay numericals', done: true },
              ],
              evidence: {
                kind: 'certificate',
                urlOrText: 'IEEE-KLETU-SB-2026-077 Verilog & VLSI Bootcamp Lead Certificate',
                trust: 'pending_verification',
              },
            },
            {
              phase: 'build',
              title: 'Static Timing Analysis & Setup/Hold Fixing',
              description: 'Document clock skew trade-offs, buffer insertion, and 2-FF CDC synchronizers.',
              effortHours: 10,
              daysFromNow: 15,
              status: 'in_progress',
              topic: 'c++ embedded operating systems',
              sourceType: 'skill_gap',
              sourceLabel: 'Skill Gap · STA Verification',
              tasks: [
                { text: 'Verify slack equations under OCV derating', done: false },
              ],
            },
            {
              phase: 'prove',
              title: 'Publish VLSI Timing Analyzer Benchmark Brief',
              description: 'Attach waveform screenshots and synthesis report to KLE Tech portfolio.',
              effortHours: 6,
              daysFromNow: 20,
              status: 'not_started',
              topic: 'interview resume behavioral',
              sourceType: 'event',
              sourceLabel: 'Scheduled TI Round 1 Panel',
              tasks: [
                { text: 'Prepare 3-minute project schematic walkthrough', done: false },
              ],
            },
          ],
        });
      }

      if (mecDemoStudent && !(await hasStudentRoadmap(mecDemoStudent.studentId))) {
        await seedDemoRoadmap({
          studentId: mecDemoStudent.studentId,
          targetLabel: 'Core Mechanical & Automotive Mobility Readiness',
          targetRole: 'embedded_core',
          practiceLevel: 'beginner',
          hoursPerWeek: 8,
          targetDriveId: null,
          profileSnapshotSummary: 'Mechanical · 7.55 CGPA · 1 Active Backlog · Ledger Verification Pending',
          summary: 'Backlog clearance, registrar ledger reconciliation, and core CAD/FEA interview preparation.',
          milestones: [
            {
              phase: 'foundations',
              title: 'Clear Active Backlog & Resolve Academic Ledger Discrepancy',
              description:
                'Upload 6th-semester provisional grade card in Dossier and reconcile ERP backlog discrepancy with Mechanical coordinator.',
              effortHours: 12,
              daysFromNow: 6,
              status: 'blocked',
              topic: 'operating systems academic backlog fundamentals',
              sourceType: 'event',
              sourceLabel: 'Open ERP Discrepancy · 1 Active Backlog',
              tasks: [
                { text: 'Review discrepancy notice in Academic Dossier', done: true },
                { text: 'Upload signed supplementary exam marksheet', done: false },
              ],
            },
            {
              phase: 'build',
              title: 'GD&T Stack-Up & SAE BAJA Assembly Walkthrough',
              description: 'Consolidate suspension kinematics CAD drawings and FEA boundary conditions for Bosch/TIEI panels.',
              effortHours: 10,
              daysFromNow: 16,
              status: 'in_progress',
              topic: 'c++ embedded systems',
              sourceType: 'skill_gap',
              sourceLabel: 'Core Mobility Interview Prep',
              tasks: [
                { text: 'Solve 10 tolerance stack-up problems', done: false },
              ],
            },
          ],
        });
      }
  }

  // 12. Starter Mentor session & Governance/Studio showcase queues (only when tables are empty)
  if (cseDemoStudent) {
    const guidanceCountRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(guidanceSessions);
    if ((guidanceCountRes[0]?.cnt ?? 0) === 0) {
      const [session] = await db
        .insert(guidanceSessions)
        .values({
          ownerUserId: cseDemoStudent.userId,
          studentId: cseDemoStudent.studentId,
          driveId: drive2027InfosysSp?.id ?? null,
          title: 'Infosys SP Round 2 & SQL Indexing Prep Plan',
          focusMode: 'gap_analysis',
          model: 'gemini-4-hydrogen',
        })
        .returning({ id: guidanceSessions.id });

      if (session) {
        await db.insert(guidanceMessages).values([
          {
            sessionId: session.id,
            role: 'user',
            content:
              'I cleared the online assessment for Infosys Specialist Programmer and received feedback tags on System Design and SQL Indexing from Applied Materials. How should I focus my next 7 days?',
          },
          {
            sessionId: session.id,
            role: 'assistant',
            content:
              'With 8.85 CGPA and a verified CTIE prototype, prioritize three high-leverage drills: (1) PostgreSQL composite B-Tree index ordering and EXPLAIN ANALYZE buffers, (2) Redis cache-aside vs TTL invalidation around your Distributed Telemetry Collector project, and (3) two timed 45-minute Graph DP + Greedy interval walkthroughs.',
          },
        ]);
      }
    }
  }

  // Governance queues: pending faculty/recruiter approval, non-colliding waiver, privacy erasure request, UX feedback, and audit log starter
  const pendingApprovalRes = await db.execute<{ cnt: number }>(sql`
    SELECT count(*)::int AS cnt FROM users WHERE account_status = 'pending_approval'
  `);
  if (Number(pendingApprovalRes.rows[0]?.cnt ?? 0) === 0) {
    const pendingPassHash = await hashPassword('PendingDemo@2027');
    const [pendingFaculty] = await db
      .insert(users)
      .values({
        uid: 'placify-demo-pending-faculty',
        email: 'deepak.patil@demo.placify.local',
        fullName: 'Dr. Deepak Patil',
        passwordHash: pendingPassHash,
        role: 'staff',
        accountStatus: 'pending_approval',
        assignedDepartment: 'ECE',
        staffTitle: 'ECE Faculty Placement Coordinator (Pending)',
        avatarUrl: '/src/assets/images/avatar_officer_tejas_1795781837359.jpg',
      })
      .returning({ id: users.id });

    const [pendingRecruiter] = await db
      .insert(users)
      .values({
        uid: 'placify-demo-pending-recruiter',
        email: 'anjali.verma@demo.placify.local',
        fullName: 'Anjali Verma',
        passwordHash: pendingPassHash,
        role: 'recruiter',
        accountStatus: 'pending_approval',
        staffTitle: 'University Talent Partner — Bosch',
        avatarUrl: '/src/assets/images/avatar_recruiter_lead_1795767683511.jpg',
      })
      .returning({ id: users.id });

    if (pendingRecruiter) {
      await db.insert(recruiterProfiles).values({
        userId: pendingRecruiter.id,
        companyId: companyIdByName.get('Bosch') ?? null,
        companyName: 'Bosch',
        designation: 'Early Careers Talent Partner',
        phone: '+91-80-6752-2027',
      });
    }

    void pendingFaculty;
  }

  const reservedRolls = new Set(['SYN27CSE001', 'SYN27ECE002', 'SYN27MEC003']);
  const waiverCountRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(studentPolicyWaivers);
  if ((waiverCountRes[0]?.cnt ?? 0) === 0 && adminUser) {
    const nonReserved2027 = batch2027Students.filter((s) => !reservedRolls.has(s.rollNumber));
    const waiverCandidate = nonReserved2027[5] ?? nonReserved2027[1];
    if (waiverCandidate) {
      await db.insert(studentPolicyWaivers).values({
        studentId: waiverCandidate.studentId,
        extraApplicationsAllowed: 2,
        allowUpgradeBypass: false,
        reason: 'National hackathon finalist granted +2 parallel drive slots under KLE Tech T&P discretionary clause.',
        grantedByUserId: adminUser.id,
        grantedByName: adminUser.fullName,
        isActive: true,
      });
    }
  }

  const deletionCountRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(deletionRequests);
  if ((deletionCountRes[0]?.cnt ?? 0) === 0) {
    const alumniCandidate =
      allStudents.find((s) => s.graduationYear <= 2024 && !reservedRolls.has(s.rollNumber)) ??
      allStudents.find((s) => !reservedRolls.has(s.rollNumber));
    if (alumniCandidate) {
      await db.insert(deletionRequests).values({
        userId: alumniCandidate.userId,
        reason:
          'Completed full-time onboarding post-graduation; requesting personal mobile & portfolio attachment purge under DPDP Act.',
        status: 'pending',
      });
    }
  }

  const feedbackCountRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(uxFeedback);
  if ((feedbackCountRes[0]?.cnt ?? 0) === 0 && cseDemoStudent && officerUser) {
    const nehaRecruiter = await db
      .select({ id: users.id, fullName: users.fullName })
      .from(users)
      .where(eq(users.email, 'neha.sharma@demo.placify.local'))
      .limit(1);

    await db.insert(uxFeedback).values([
      {
        userId: cseDemoStudent.userId,
        userName: cseDemoStudent.fullName,
        userRole: 'student',
        routePath: '/roadmap',
        category: 'feature_request',
        message: 'Direct click-through from released interview feedback tags into the matching Build phase milestone saves manual searching.',
        status: 'shipped',
        adminNotes: 'Implemented deep-linking between released scorecard tags and Roadmap phase filters.',
      },
      {
        userId: nehaRecruiter[0]?.id ?? officerUser.id,
        userName: nehaRecruiter[0]?.fullName ?? officerUser.fullName,
        userRole: nehaRecruiter[0] ? 'recruiter' : 'staff',
        routePath: '/talent',
        category: 'ux_improvement',
        message: 'Adding one-click unplaced and upgrade-eligible badge toggles directly in the Talent Directory speeds up campus shortlisting.',
        status: 'planned',
        adminNotes: 'Included in Q4 recruiter shortlisting ergonomics sprint.',
      },
      {
        userId: officerUser.id,
        userName: officerUser.fullName,
        userRole: 'staff',
        routePath: '/verifications',
        category: 'ux_improvement',
        message: 'Quick cross-navigation between Cohort Readiness gaps and Milestone Proofs helps coordinators clear verification queues before HR sign-off.',
        status: 'open',
      },
    ]);
  }

  const auditCountRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(auditLogs);
  if (((auditCountRes[0]?.cnt ?? 0) === 0 || (!isTestRuntime && (auditCountRes[0]?.cnt ?? 0) < 3)) && adminUser && officerUser) {
    await db.insert(auditLogs).values([
      {
        actorUserId: adminUser.id,
        actorName: adminUser.fullName,
        actorEmail: adminUser.email,
        actorRole: 'admin',
        actorDepartment: adminUser.assignedDepartment,
        action: 'PLACEMENT_POLICY_INITIALIZED',
        entityType: 'placement_policy',
        entityId: '1',
        summary: 'Configured KLE Tech Batch 2027 tiers: Standard <= ₹9.99L, Dream >= ₹10.00L, Super Dream >= ₹20.00L, max 5 active applications.',
      },
      {
        actorUserId: officerUser.id,
        actorName: officerUser.fullName,
        actorEmail: officerUser.email,
        actorRole: 'staff',
        actorDepartment: officerUser.assignedDepartment,
        action: 'COLLEGE_LEDGER_SYNCED',
        entityType: 'verification_sync_run',
        entityId: '1',
        summary: 'Completed Batch 2027 Mock ERP institutional ledger sync against KLE Technological University academic records.',
      },
      {
        actorUserId: adminUser.id,
        actorName: adminUser.fullName,
        actorEmail: adminUser.email,
        actorRole: 'admin',
        actorDepartment: adminUser.assignedDepartment,
        action: 'ANNOUNCEMENT_PUBLISHED',
        entityType: 'announcement',
        entityId: '1',
        summary: 'Published Batch 2027 Infosys & Texas Instruments campus drive notices to eligible student cohorts.',
      },
    ]);
  }
}
