import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  ExternalLink,
  GitCompareArrows,
  History,
  Layers,
  ListTodo,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  MILESTONE_EVIDENCE_KINDS,
  MILESTONE_PHASES,
  PRACTICE_LEVELS,
  PRACTICE_LEVEL_LABELS,
  TARGET_ROLES,
  TARGET_ROLE_LABELS,
  type GenerateRoadmapDiffResponse,
  type GenerateRoadmapResponse,
  type GetRoadmapResponse,
  type MilestoneEvidenceKind,
  type MilestoneEvidenceRecord,
  type MilestoneEvidenceTrust,
  type MilestonePhase,
  type MilestoneRecord,
  type MilestoneStatus,
  type NextUpTaskItem,
  type PlacementDrive,
  type PracticeLevel,
  type PrivacyConsent,
  type RefreshMilestoneVideosResponse,
  type StudentAchievementRecord,
  type StudentProfile,
  type StudentProjectRecord,
  type TargetRole,
} from '../contracts/index.ts';
import {
  HubTabBar,
  ModalDialog,
  useToast,
} from '../components/composites/index.ts';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Divider,
  EmptyState,
  ErrorState,
  Heading,
  Input,
  MonoMetric,
  ProgressBar,
  Select,
  Skeleton,
  SurfaceCard,
  Text,
  Textarea,
  type SemanticTone,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import { cn } from '../lib/cn.ts';

type RoadmapTab = 'overview' | 'phases' | 'activity';
type PhaseFilter = 'all' | MilestonePhase;

interface PortfolioPayload {
  profile: StudentProfile;
  projects: StudentProjectRecord[];
  achievements: StudentAchievementRecord[];
}

interface DrivesPayload {
  items: PlacementDrive[];
}

interface HealthPayload {
  ai?: {
    geminiConfigured?: boolean;
  };
}

interface ExtractedResourceLink {
  url: string;
  label: string;
  verifiedDomain: boolean;
  trust?: MilestoneEvidenceTrust;
}

const PHASE_LABELS: Readonly<Record<MilestonePhase, string>> = {
  foundations: 'Foundations',
  build: 'Build',
  prove: 'Prove',
  apply: 'Apply',
};

const PHASE_DESCRIPTIONS: Readonly<Record<MilestonePhase, string>> = {
  foundations: 'Close core skill gaps required by your target campus drives.',
  build: 'Turn target skills into demonstrable projects and engineering artifacts.',
  prove: 'Validate readiness through proofs, portfolio verification, and practice.',
  apply: 'Finalize resume, eligibility checks, and upcoming drive submissions.',
};

const STATUS_OPTIONS: readonly { value: MilestoneStatus; label: string }[] = [
  { value: 'not_started', label: 'Not started' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'skipped', label: 'Skipped' },
];

const EVIDENCE_KIND_OPTIONS: readonly { value: MilestoneEvidenceKind; label: string }[] = [
  { value: 'link', label: 'Project or Resource Link' },
  { value: 'certificate', label: 'Certificate URL or Credential ID' },
  { value: 'note', label: 'Reflection or Completion Note' },
];

const ALLOWED_RESOURCE_DOMAINS: readonly string[] = [
  'developer.mozilla.org',
  'react.dev',
  'typescriptlang.org',
  'nodejs.org',
  'postgresql.org',
  'docs.python.org',
  'docker.com',
  'docs.docker.com',
  'kubernetes.io',
  'redis.io',
  'kafka.apache.org',
  'spring.io',
  'go.dev',
  'rust-lang.org',
  'learn.microsoft.com',
  'aws.amazon.com',
  'docs.aws.amazon.com',
  'cloud.google.com',
  'github.com',
  'docs.github.com',
  'leetcode.com',
  'neetcode.io',
  'sqlbolt.com',
  'roadmap.sh',
  'martinfowler.com',
  'web.dev',
  'placify.edu.in',
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
];

function isAllowlistedDomain(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return ALLOWED_RESOURCE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function parseSafeHttpUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function extractMilestoneLinks(milestone: MilestoneRecord): ExtractedResourceLink[] {
  const seen = new Set<string>();
  const links: ExtractedResourceLink[] = [];

  for (const task of milestone.tasks) {
    const matches = task.text.match(/https?:\/\/[^\s)]+/gi) ?? [];
    for (const rawUrl of matches) {
      const cleaned = rawUrl.replace(/[.,;!?]+$/, '');
      const parsed = parseSafeHttpUrl(cleaned);
      if (!parsed || seen.has(parsed.href)) continue;
      seen.add(parsed.href);
      links.push({
        url: parsed.href,
        label: parsed.hostname.replace(/^www\./, ''),
        verifiedDomain: isAllowlistedDomain(parsed.hostname),
      });
    }
  }

  for (const item of milestone.evidence) {
    if (item.kind !== 'link' && item.kind !== 'certificate') continue;
    const parsed = parseSafeHttpUrl(item.urlOrText);
    if (!parsed || seen.has(parsed.href)) continue;
    seen.add(parsed.href);
    links.push({
      url: parsed.href,
      label: parsed.hostname.replace(/^www\./, ''),
      verifiedDomain: item.trust !== 'unverified' && isAllowlistedDomain(parsed.hostname),
      trust: item.trust,
    });
  }

  return links;
}

function getTrustBadgeMeta(trust: MilestoneEvidenceTrust): {
  label: string;
  tone: SemanticTone;
} {
  switch (trust) {
    case 'verified':
      return { label: 'Verified', tone: 'success' };
    case 'pending_verification':
      return { label: 'Pending verification', tone: 'warning' };
    case 'unverified':
      return { label: 'Unverified link', tone: 'warning' };
    case 'self_claimed':
    default:
      return { label: 'Self-claimed', tone: 'info' };
  }
}

function getStatusTone(status: MilestoneStatus): SemanticTone {
  switch (status) {
    case 'done':
      return 'success';
    case 'in_progress':
      return 'primary';
    case 'blocked':
      return 'error';
    case 'skipped':
      return 'neutral';
    case 'not_started':
    default:
      return 'info';
  }
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return 'TBD';
  }
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatShortDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return 'Recorded';
  }
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatDueCountdown(iso: string): string {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) {
    return 'Schedule TBD';
  }
  const diffDays = Math.ceil((target.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  if (diffDays < 0) return `${Math.abs(diffDays)}d overdue`;
  if (diffDays === 0) return 'Due today';
  if (diffDays === 1) return 'Due tomorrow';
  return `In ${diffDays}d`;
}

function buildBecauseLine(milestone: MilestoneRecord): string {
  if (!milestone.sources.length) {
    return 'Aligned with your active placement preparation sequence';
  }
  return milestone.sources.map((src) => src.label).join(' · ');
}

function isIncomplete(milestone: MilestoneRecord): boolean {
  return milestone.status !== 'done' && milestone.status !== 'skipped';
}

export function RoadmapPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [targetLabelInput, setTargetLabelInput] = useState('Campus Placement Readiness');
  const [targetRole, setTargetRole] = useState<TargetRole>('full_stack');
  const [practiceLevel, setPracticeLevel] = useState<PracticeLevel>('intermediate');
  const [hoursInput, setHoursInput] = useState('10');
  const [selectedDriveId, setSelectedDriveId] = useState<string>('');
  const [pendingDiff, setPendingDiff] = useState<GenerateRoadmapDiffResponse | null>(null);
  const [refreshingVideosId, setRefreshingVideosId] = useState<number | null>(null);

  const [isEditPlanOpen, setIsEditPlanOpen] = useState(false);
  const rawTab = searchParams.get('tab');
  const activeTab: RoadmapTab =
    rawTab === 'phases' || rawTab === 'activity' ? rawTab : 'overview';

  const rawPhase = searchParams.get('phase');
  const selectedPhase: PhaseFilter =
    rawPhase === 'foundations' || rawPhase === 'build' || rawPhase === 'prove' || rawPhase === 'apply'
      ? rawPhase
      : 'all';

  const setSelectedPhase = (nextPhase: PhaseFilter) => {
    const next = new URLSearchParams(searchParams);
    if (nextPhase === 'all') {
      next.delete('phase');
    } else {
      next.set('phase', nextPhase);
    }
    setSearchParams(next, { replace: true });
  };

  const [expandedDetailsMap, setExpandedDetailsMap] = useState<Record<number, boolean>>({});

  const [proofMilestone, setProofMilestone] = useState<MilestoneRecord | null>(null);
  const [proofKind, setProofKind] = useState<MilestoneEvidenceKind>('link');
  const [proofValue, setProofValue] = useState('');
  const [proofError, setProofError] = useState<string | null>(null);

  const handleTabChange = (nextTab: RoadmapTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const jumpToPhase = (phase: PhaseFilter) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'phases');
    if (phase === 'all') {
      next.delete('phase');
    } else {
      next.set('phase', phase);
    }
    setSearchParams(next, { replace: true });
  };

  const roadmapQuery = useQuery({
    queryKey: ['student-roadmap', user?.uid],
    queryFn: () => apiRequest<GetRoadmapResponse>('/api/roadmap'),
    enabled: user?.role === 'student',
  });

  const portfolioQuery = useQuery({
    queryKey: ['student-portfolio', user?.uid],
    queryFn: () => apiRequest<PortfolioPayload>('/api/students/me/portfolio'),
    enabled: user?.role === 'student',
  });

  const drivesQuery = useQuery({
    queryKey: ['student-roadmap-drives'],
    queryFn: () => apiRequest<DrivesPayload>('/api/drives'),
    enabled: user?.role === 'student',
  });

  const healthQuery = useQuery({
    queryKey: ['platform-health'],
    queryFn: () => apiRequest<HealthPayload>('/api/health'),
    enabled: user?.role === 'student',
    staleTime: 5 * 60_000,
  });

  const consentQuery = useQuery<PrivacyConsent>({
    queryKey: ['privacy', 'consent', user?.uid],
    queryFn: () => apiRequest<PrivacyConsent>('/api/privacy/consent'),
    enabled: user?.role === 'student',
  });

  const aiOptedOut = user?.role === 'student' && consentQuery.data?.aiProcessingOptIn === false;

  useEffect(() => {
    const rm = roadmapQuery.data?.roadmap;
    if (rm) {
      setTargetLabelInput(rm.targetLabel);
      setHoursInput(String(rm.hoursPerWeek));
      setSelectedDriveId(rm.targetDriveId ? String(rm.targetDriveId) : '');
      if (rm.targetRole) {
        setTargetRole(rm.targetRole);
      }
      if (rm.practiceLevel) {
        setPracticeLevel(rm.practiceLevel);
      }
    }
  }, [roadmapQuery.data?.roadmap]);

  const generateMutation = useMutation({
    mutationFn: () => {
      const parsedHours = Number.parseInt(hoursInput, 10);
      const safeHours = Number.isFinite(parsedHours) ? Math.min(60, Math.max(1, parsedHours)) : 10;
      const trimmedTarget = targetLabelInput.trim();
      const parsedDriveId =
        selectedDriveId && Number.isFinite(Number.parseInt(selectedDriveId, 10))
          ? Number.parseInt(selectedDriveId, 10)
          : null;

      return apiRequest<GenerateRoadmapResponse>('/api/roadmap/generate', {
        method: 'POST',
        body: {
          ...(trimmedTarget.length >= 2 ? { targetLabel: trimmedTarget } : {}),
          ...(parsedDriveId ? { targetDriveId: parsedDriveId } : { targetDriveId: null }),
          targetRole,
          practiceLevel,
          hoursPerWeek: safeHours,
          useAi: !aiOptedOut,
        },
      });
    },
    onSuccess: async (result) => {
      setIsEditPlanOpen(false);
      if (result.mode === 'created') {
        await queryClient.invalidateQueries({ queryKey: ['student-roadmap'] });
        pushToast({
          tone: 'success',
          title: 'Placement roadmap created',
          description: `Version ${result.currentVersion.version} is ready with ${result.milestones.length} milestones.`,
        });
      } else {
        setPendingDiff(result);
      }
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Unable to generate roadmap',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    },
  });

  const acceptDiffMutation = useMutation({
    mutationFn: (diffPayload: GenerateRoadmapDiffResponse) =>
      apiRequest(`/api/roadmap/${diffPayload.roadmapId}/accept`, {
        method: 'POST',
        body: {
          proposalToken: diffPayload.proposalToken,
          proposedPlan: diffPayload.proposedPlan,
        },
      }),
    onSuccess: async () => {
      setPendingDiff(null);
      await queryClient.invalidateQueries({ queryKey: ['student-roadmap'] });
      pushToast({
        tone: 'success',
        title: 'Roadmap updated',
        description: 'Accepted the replan changes into your active timeline.',
      });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Could not apply roadmap diff',
        description: err instanceof Error ? err.message : 'Please generate a fresh plan and retry.',
      });
    },
  });

  const patchMilestoneMutation = useMutation({
    mutationFn: ({
      milestoneId,
      payload,
    }: {
      milestoneId: number;
      payload: {
        status?: MilestoneStatus;
        dueDate?: string;
        tasks?: Array<{ id: number; done: boolean }>;
      };
    }) =>
      apiRequest<MilestoneRecord>(`/api/roadmap/milestones/${milestoneId}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (updatedMilestone) => {
      queryClient.setQueryData<GetRoadmapResponse | undefined>(
        ['student-roadmap', user?.uid],
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            milestones: prev.milestones.map((m) =>
              m.id === updatedMilestone.id ? updatedMilestone : m,
            ),
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: ['student-roadmap'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Failed to update milestone',
        description: err instanceof Error ? err.message : 'Please retry.',
      });
    },
  });

  const addEvidenceMutation = useMutation({
    mutationFn: ({
      milestoneId,
      kind,
      urlOrText,
    }: {
      milestoneId: number;
      kind: MilestoneEvidenceKind;
      urlOrText: string;
    }) =>
      apiRequest<MilestoneEvidenceRecord>(`/api/roadmap/milestones/${milestoneId}/evidence`, {
        method: 'POST',
        body: { kind, urlOrText },
      }),
    onSuccess: (newEvidence) => {
      queryClient.setQueryData<GetRoadmapResponse | undefined>(
        ['student-roadmap', user?.uid],
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            milestones: prev.milestones.map((m) =>
              m.id === newEvidence.milestoneId
                ? { ...m, evidence: [newEvidence, ...m.evidence] }
                : m,
            ),
          };
        },
      );
      setExpandedDetailsMap((prev) => ({ ...prev, [newEvidence.milestoneId]: true }));
      void queryClient.invalidateQueries({ queryKey: ['student-roadmap'] });
      setProofMilestone(null);
      setProofValue('');
      setProofError(null);
      pushToast({
        tone: 'success',
        title: 'Proof attached',
        description:
          newEvidence.trust === 'unverified'
            ? 'Saved as unverified link (outside trusted documentation domains).'
            : 'Saved with self-claimed trust status.',
      });
    },
    onError: (err) => {
      setProofError(err instanceof Error ? err.message : 'Could not save proof item.');
    },
  });

  const refreshVideosMutation = useMutation({
    mutationFn: ({ milestoneId, topicHint }: { milestoneId: number; topicHint?: string }) => {
      setRefreshingVideosId(milestoneId);
      return apiRequest<RefreshMilestoneVideosResponse>(
        `/api/roadmap/milestones/${milestoneId}/videos`,
        {
          method: 'POST',
          body: topicHint ? { topicHint } : {},
        },
      );
    },
    onSuccess: (result) => {
      queryClient.setQueryData<GetRoadmapResponse | undefined>(
        ['student-roadmap', user?.uid],
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            milestones: prev.milestones.map((m) =>
              m.id === result.milestoneId ? { ...m, resources: result.resources } : m,
            ),
          };
        },
      );
      setExpandedDetailsMap((prev) => ({ ...prev, [result.milestoneId]: true }));
      void queryClient.invalidateQueries({ queryKey: ['student-roadmap'] });
      pushToast({
        tone: 'success',
        title: result.groundedWithSearch ? 'Fresh YouTube courses added' : 'Curated video resources ready',
        description: result.groundedWithSearch
          ? 'Attached Search-grounded video courses based on learner reviews.'
          : 'Loaded top-reviewed YouTube channels matched to this milestone.',
      });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Could not refresh video links',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    },
    onSettled: () => {
      setRefreshingVideosId(null);
    },
  });

  const milestones = roadmapQuery.data?.milestones ?? [];
  const roadmap = roadmapQuery.data?.roadmap ?? null;
  const currentVersion = roadmapQuery.data?.currentVersion ?? null;
  const profileSignals = roadmapQuery.data?.profileSignals ?? null;

  const groupedByPhase = useMemo(() => {
    const map: Record<MilestonePhase, MilestoneRecord[]> = {
      foundations: [],
      build: [],
      prove: [],
      apply: [],
    };
    const sorted = [...milestones].sort((a, b) => a.position - b.position);
    for (const item of sorted) {
      map[item.phase].push(item);
    }
    return map;
  }, [milestones]);

  const readinessStats = useMemo(() => {
    const total = milestones.length;
    const done = milestones.filter((m) => m.status === 'done').length;
    const inProgress = milestones.filter((m) => m.status === 'in_progress').length;
    const plannedHours = milestones.reduce((acc, m) => acc + m.effortHours, 0);
    const completedHours = milestones
      .filter((m) => m.status === 'done')
      .reduce((acc, m) => acc + m.effortHours, 0);
    const completionPct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, inProgress, plannedHours, completedHours, completionPct };
  }, [milestones]);

  const nextBestAction = useMemo(() => {
    return (
      [...milestones]
        .filter(isIncomplete)
        .sort((a, b) => a.position - b.position)[0] ?? null
    );
  }, [milestones]);

  const upcomingDeadlines = useMemo(() => {
    return [...milestones]
      .filter(isIncomplete)
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
      .slice(0, 6);
  }, [milestones]);

  const nextUpTasks = useMemo<NextUpTaskItem[]>(() => {
    if (roadmapQuery.data?.nextUpTasks && roadmapQuery.data.nextUpTasks.length > 0) {
      return roadmapQuery.data.nextUpTasks;
    }
    const items: NextUpTaskItem[] = [];
    const sorted = [...milestones]
      .filter(isIncomplete)
      .sort((a, b) => a.position - b.position);
    for (const milestone of sorted) {
      for (const task of milestone.tasks) {
        if (!task.done) {
          items.push({
            milestoneId: milestone.id,
            milestoneTitle: milestone.title,
            phase: milestone.phase,
            dueDate: milestone.dueDate,
            effortHours: milestone.effortHours,
            taskId: task.id,
            taskText: task.text,
          });
          if (items.length >= 5) return items;
        }
      }
    }
    return items;
  }, [milestones, roadmapQuery.data?.nextUpTasks]);

  const completedActivityEntries = useMemo(() => {
    const serverLogs = roadmapQuery.data?.activityLogs ?? [];
    if (serverLogs.length > 0) {
      return serverLogs.slice(0, 8).map((entry) => ({
        id: `log-${entry.id}`,
        title: entry.milestoneTitle,
        summary: entry.summary,
        timestamp: entry.createdAt,
      }));
    }
    const derived: Array<{ id: string; title: string; summary: string; timestamp: string }> = [];
    for (const m of milestones) {
      if (m.status === 'done') {
        derived.push({
          id: `ms-${m.id}`,
          title: m.title,
          summary: `Completed milestone: ${m.title}`,
          timestamp: m.completedAt ?? currentVersion?.createdAt ?? m.dueDate,
        });
      }
      for (const t of m.tasks) {
        if (t.done) {
          derived.push({
            id: `task-${t.id}`,
            title: m.title,
            summary: `Completed task: ${t.text}`,
            timestamp: t.completedAt ?? currentVersion?.createdAt ?? m.dueDate,
          });
        }
      }
    }
    return derived.slice(0, 8);
  }, [currentVersion?.createdAt, milestones, roadmapQuery.data?.activityLogs]);

  const roleOptions = useMemo(
    () =>
      TARGET_ROLES.map((r) => ({
        value: r,
        label: TARGET_ROLE_LABELS[r],
      })),
    [],
  );

  const practiceOptions = useMemo(
    () =>
      PRACTICE_LEVELS.map((l) => ({
        value: l,
        label: PRACTICE_LEVEL_LABELS[l],
      })),
    [],
  );

  const profileBaselineLine = useMemo(() => {
    if (profileSignals) {
      return `${profileSignals.department} (${profileSignals.graduationYear}) · CGPA ${profileSignals.cgpa.toFixed(2)} · ${profileSignals.activeBacklogs} backlogs · ${profileSignals.academicVerificationStatus} academics · ${profileSignals.verifiedProjectsCount} verified projects · ${profileSignals.totalAchievementsCount} achievements · ${profileSignals.completedInterviewsCount} interviews`;
    }
    const portfolio = portfolioQuery.data;
    if (portfolio) {
      const verifiedProjectsCount = portfolio.projects.filter(
        (p) => p.verificationStatus === 'verified',
      ).length;
      return `${portfolio.profile.department} (${portfolio.profile.graduationYear}) · CGPA ${portfolio.profile.cgpa.toFixed(2)} · ${portfolio.profile.activeBacklogs} backlogs · ${portfolio.profile.academicVerificationStatus} academics · ${verifiedProjectsCount} verified projects · ${portfolio.achievements.length} achievements`;
    }
    return null;
  }, [portfolioQuery.data, profileSignals]);

  const skillsMatrix = useMemo(() => {
    const verifiedSet = new Set<string>();
    const verifiedSkills: string[] = [];
    const selfClaimedSet = new Set<string>();
    const selfClaimedSkills: string[] = [];

    const portfolio = portfolioQuery.data;
    if (portfolio) {
      for (const project of portfolio.projects) {
        if (project.verificationStatus === 'verified') {
          for (const skill of project.techStack) {
            const key = skill.trim().toLowerCase();
            if (key && !verifiedSet.has(key)) {
              verifiedSet.add(key);
              verifiedSkills.push(skill.trim());
            }
          }
        }
      }

      for (const skill of portfolio.profile.skills) {
        const key = skill.trim().toLowerCase();
        if (key && !verifiedSet.has(key) && !selfClaimedSet.has(key)) {
          selfClaimedSet.add(key);
          selfClaimedSkills.push(skill.trim());
        }
      }

      for (const project of portfolio.projects) {
        if (project.verificationStatus !== 'verified') {
          for (const skill of project.techStack) {
            const key = skill.trim().toLowerCase();
            if (key && !verifiedSet.has(key) && !selfClaimedSet.has(key)) {
              selfClaimedSet.add(key);
              selfClaimedSkills.push(skill.trim());
            }
          }
        }
      }
    }

    return { verifiedSkills, selfClaimedSkills };
  }, [portfolioQuery.data]);

  const driveOptions = useMemo(() => {
    const items = drivesQuery.data?.items ?? [];
    return [
      { value: '', label: 'All target & bookmarked drives' },
      ...items.map((drive) => ({
        value: String(drive.id),
        label: `${drive.companyName} — ${drive.roleTitle}`,
      })),
    ];
  }, [drivesQuery.data?.items]);

  const showRuleBasedNotice =
    Boolean(currentVersion && currentVersion.generatedBy === 'rules') ||
    healthQuery.data?.ai?.geminiConfigured === false;

  const visiblePhases = useMemo(() => {
    if (selectedPhase === 'all') {
      return MILESTONE_PHASES.filter((phase) => groupedByPhase[phase].length > 0);
    }
    return groupedByPhase[selectedPhase].length > 0 ? [selectedPhase] : [];
  }, [groupedByPhase, selectedPhase]);

  const phaseFilterTabs = useMemo(() => {
    const items: Array<{ id: PhaseFilter; label: string; count: number }> = [
      { id: 'all', label: 'All Phases', count: milestones.length },
    ];
    for (const phase of MILESTONE_PHASES) {
      const count = groupedByPhase[phase].length;
      if (count > 0) {
        items.push({ id: phase, label: PHASE_LABELS[phase], count });
      }
    }
    return items;
  }, [groupedByPhase, milestones.length]);

  const isMilestoneDetailsExpanded = (milestone: MilestoneRecord): boolean => {
    if (expandedDetailsMap[milestone.id] !== undefined) {
      return Boolean(expandedDetailsMap[milestone.id]);
    }
    return selectedPhase !== 'all' || nextBestAction?.id === milestone.id;
  };

  const toggleMilestoneDetails = (milestoneId: number, currentValue: boolean) => {
    setExpandedDetailsMap((prev) => ({
      ...prev,
      [milestoneId]: !currentValue,
    }));
  };

  const openProofDialog = (milestone: MilestoneRecord) => {
    setProofMilestone(milestone);
    setProofKind('link');
    setProofValue('');
    setProofError(null);
  };

  const handleSubmitProof = (event: FormEvent) => {
    event.preventDefault();
    if (!proofMilestone) return;
    const trimmed = proofValue.trim();
    if (trimmed.length < 2) {
      setProofError('Enter a valid URL, credential reference, or completion note.');
      return;
    }
    if (proofKind === 'link' && !parseSafeHttpUrl(trimmed)) {
      setProofError('Enter a valid http:// or https:// URL.');
      return;
    }
    setProofError(null);
    addEvidenceMutation.mutate({
      milestoneId: proofMilestone.id,
      kind: proofKind,
      urlOrText: trimmed,
    });
  };

  if (user && user.role !== 'student') {
    return (
      <ErrorState
        title="Student Roadmap Restricted"
        message="This personal preparation roadmap is scoped exclusively to student accounts."
      />
    );
  }

  if (roadmapQuery.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading roadmap">
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      </div>
    );
  }

  if (roadmapQuery.isError) {
    return (
      <ErrorState
        title="Unable to load placement roadmap"
        message={
          roadmapQuery.error instanceof Error
            ? roadmapQuery.error.message
            : 'Could not reach the roadmap service.'
        }
        onRetry={() => void roadmapQuery.refetch()}
      />
    );
  }

  const isEmpty = !roadmap || !currentVersion || milestones.length === 0;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Student Preparation"
        title="Placement Roadmap"
        subtitle="A milestone timeline tailored to your skill gaps, target campus drives, and weekly study bandwidth."
        action={
          !isEmpty ? (
            <Button
              variant="primary"
              size="md"
              leftIcon={<GitCompareArrows className="h-4 w-4" aria-hidden="true" />}
              isLoading={generateMutation.isPending}
              onClick={() => generateMutation.mutate()}
            >
              Replan
            </Button>
          ) : undefined
        }
        tabs={
          !isEmpty ? (
            <HubTabBar<RoadmapTab>
              ariaLabel="Roadmap sections"
              activeId={activeTab}
              onChange={handleTabChange}
              tabs={[
                {
                  id: 'overview',
                  label: 'Overview',
                  icon: <Compass className="h-3.5 w-3.5" aria-hidden="true" />,
                },
                {
                  id: 'phases',
                  label: 'Phases',
                  count: `${readinessStats.done}/${readinessStats.total}`,
                  icon: <Layers className="h-3.5 w-3.5" aria-hidden="true" />,
                },
                {
                  id: 'activity',
                  label: 'Activity',
                  count: upcomingDeadlines.length + completedActivityEntries.length,
                  icon: <History className="h-3.5 w-3.5" aria-hidden="true" />,
                },
              ]}
            />
          ) : undefined
        }
      />

      {aiOptedOut ? (
        <Alert
          tone="warning"
          title="AI Roadmap Refinement & Search Grounding Paused (DPDP Consent)"
          description="Rule-based milestones and curated YouTube channels remain active. Enable AI-Assisted Preparation in Privacy & Data to unlock Gemini replanning and Search-grounded course discovery."
          action={
            <Link
              to="/privacy"
              className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)] whitespace-nowrap"
            >
              Manage AI Consent
            </Link>
          }
        />
      ) : (
        showRuleBasedNotice && (
          <Alert
            tone="info"
            title="AI unavailable, showing rule-based plan"
            description="Your milestones are prioritized deterministically from your verified skill gaps, target drive deadlines, and weekly hours budget."
          />
        )
      )}

      {isEmpty ? (
        <div className="space-y-5">
          <SurfaceCard className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Input
                label="Target label"
                value={targetLabelInput}
                onChange={(e) => setTargetLabelInput(e.target.value)}
                placeholder="e.g. Backend SWE Drives"
                hint="Describe your primary placement goal."
              />
              <Select
                label="Targeted role"
                options={roleOptions}
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value as TargetRole)}
              />
              <Select
                label="Practice level"
                options={practiceOptions}
                value={practiceLevel}
                onChange={(e) => setPracticeLevel(e.target.value as PracticeLevel)}
              />
              <Input
                label="Hours per week"
                type="number"
                min={1}
                max={60}
                value={hoursInput}
                onChange={(e) => setHoursInput(e.target.value)}
                hint="Used to cap active milestone scope (1–60 hrs)."
              />
              <Select
                label="Target drive focus"
                options={driveOptions}
                value={selectedDriveId}
                onChange={(e) => setSelectedDriveId(e.target.value)}
              />
            </div>
            {profileBaselineLine && (
              <p className="border-t border-[var(--border)] pt-3 text-xs text-[var(--muted-foreground)] font-mono tabular-nums">
                Tailored to your profile: {profileBaselineLine}
              </p>
            )}
          </SurfaceCard>

          <EmptyState
            icon={<Compass className="h-5 w-5" aria-hidden="true" />}
            title="Build your personal placement roadmap"
            description="Compare your academics, verified projects, achievements, and skills against upcoming drive requirements, then organize weekly milestones with top-reviewed video courses."
            actionLabel={generateMutation.isPending ? 'Generating roadmap...' : 'Generate my roadmap'}
            onAction={() => {
              if (!generateMutation.isPending) {
                generateMutation.mutate();
              }
            }}
          />
        </div>
      ) : (
        <>
          {/* Compact Readiness Strip */}
          <SurfaceCard padding="sm" className="space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
                    {roadmap.targetLabel}
                  </h2>
                  <span className="text-xs text-[var(--muted-foreground)] font-mono tabular-nums">
                    {currentVersion.generatedBy === 'ai'
                      ? `v${currentVersion.version} · AI-refined`
                      : `v${currentVersion.version} · Rule-based`}
                    {' · '}
                    {TARGET_ROLE_LABELS[targetRole]}
                    {' · '}
                    {PRACTICE_LEVEL_LABELS[practiceLevel]}
                    {' · '}
                    {roadmap.hoursPerWeek}h/week
                  </span>
                </div>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {currentVersion.summary}
                </p>
                {profileBaselineLine && (
                  <p className="truncate text-[11px] text-[var(--muted-foreground)] font-mono tabular-nums">
                    Tailored to your profile: {profileBaselineLine}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center shrink-0">
                <div className="w-full sm:w-56">
                  <ProgressBar
                    value={readinessStats.done}
                    max={Math.max(1, readinessStats.total)}
                    label={`${readinessStats.done}/${readinessStats.total} milestones (${readinessStats.completedHours}/${readinessStats.plannedHours}h)`}
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setIsEditPlanOpen(true)}
                >
                  Edit Plan
                </Button>
              </div>
            </div>
          </SurfaceCard>

          {/* Subtab 1: Overview (Balanced 2-Column Executive View) */}
          {activeTab === 'overview' && (
            <div
              role="tabpanel"
              aria-label="Roadmap overview"
              className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start"
            >
              <div className="min-w-0 space-y-5 lg:col-span-6">
                <SurfaceCard padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Target className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                      <Heading level={3}>Next best action</Heading>
                    </div>
                    {nextBestAction && (
                      <Button
                        variant="ghost"
                        size="sm"
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => jumpToPhase(nextBestAction.phase)}
                      >
                        Open in Phases
                      </Button>
                    )}
                  </div>

                  {nextBestAction ? (
                    <div className="space-y-3 border-t border-[var(--border)] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--primary)]">
                          {PHASE_LABELS[nextBestAction.phase]}
                        </span>
                        <MonoMetric
                          value={`${nextBestAction.effortHours}h · ${formatDueCountdown(nextBestAction.dueDate)}`}
                          className="text-xs text-[var(--muted-foreground)]"
                        />
                      </div>
                      <p className="text-sm font-semibold text-[var(--foreground)]">
                        {nextBestAction.title}
                      </p>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        Because: {buildBecauseLine(nextBestAction)}
                      </p>
                      {nextBestAction.status === 'not_started' && (
                        <Button
                          variant="primary"
                          size="sm"
                          rightIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                          isLoading={patchMilestoneMutation.isPending}
                          onClick={() =>
                            patchMilestoneMutation.mutate({
                              milestoneId: nextBestAction.id,
                              payload: { status: 'in_progress' },
                            })
                          }
                        >
                          Start milestone
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 border-t border-[var(--border)] pt-3 text-xs text-[var(--success)]">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>All active milestones in this version are finished or skipped.</span>
                    </div>
                  )}
                </SurfaceCard>

                <SurfaceCard padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ListTodo className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                      <Heading level={3}>Next-up task queue</Heading>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                      {nextUpTasks.length} pending
                    </span>
                  </div>

                  {nextUpTasks.length === 0 ? (
                    <Text size="xs" muted className="border-t border-[var(--border)] pt-3">
                      All action checklist tasks across your active milestones are completed.
                    </Text>
                  ) : (
                    <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                      {nextUpTasks.map((task) => (
                        <li
                          key={`${task.milestoneId}-${task.taskId}`}
                          className="flex items-start justify-between gap-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-medium text-[var(--foreground)]">{task.taskText}</p>
                            <p className="text-[var(--muted-foreground)]">
                              {task.milestoneTitle} · {PHASE_LABELS[task.phase]}
                            </p>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            className="whitespace-nowrap shrink-0"
                            disabled={patchMilestoneMutation.isPending}
                            onClick={() =>
                              patchMilestoneMutation.mutate({
                                milestoneId: task.milestoneId,
                                payload: { tasks: [{ id: task.taskId, done: true }] },
                              })
                            }
                          >
                            Mark done
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </SurfaceCard>
              </div>

              <div className="min-w-0 space-y-5 lg:col-span-6">
                <SurfaceCard padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                      <Heading level={3}>Phase progress</Heading>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      rightIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => jumpToPhase('all')}
                    >
                      View all phases
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-2">
                    {MILESTONE_PHASES.map((phase) => {
                      const items = groupedByPhase[phase];
                      const doneCount = items.filter((m) => m.status === 'done').length;
                      const hours = items.reduce((sum, m) => sum + m.effortHours, 0);
                      return (
                        <button
                          key={phase}
                          type="button"
                          disabled={items.length === 0}
                          onClick={() => jumpToPhase(phase)}
                          className={cn(
                            'flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition-colors',
                            items.length > 0
                              ? 'hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)] cursor-pointer'
                              : 'opacity-55 cursor-not-allowed',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--foreground)]">
                              {PHASE_LABELS[phase]}
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                              {doneCount}/{items.length} · {hours}h
                            </span>
                          </div>
                          <ProgressBar
                            value={doneCount}
                            max={Math.max(1, items.length)}
                            label={`${PHASE_LABELS[phase]} completion`}
                            showValue={false}
                          />
                        </button>
                      );
                    })}
                  </div>
                </SurfaceCard>

                <SurfaceCard padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                      <Heading level={3}>Skills matrix</Heading>
                    </div>
                    <Link
                      to="/profile?tab=portfolio"
                      className="text-xs font-medium text-[var(--primary)] hover:underline"
                    >
                      Manage in Dossier →
                    </Link>
                  </div>

                  {portfolioQuery.isLoading ? (
                    <Skeleton className="h-24 w-full" />
                  ) : portfolioQuery.isError ? (
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted-foreground)]">
                      <span>Could not load skills matrix.</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<RefreshCw className="h-3 w-3" aria-hidden="true" />}
                        onClick={() => void portfolioQuery.refetch()}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3 border-t border-[var(--border)] pt-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Verified ({skillsMatrix.verifiedSkills.length})</span>
                        </div>
                        {skillsMatrix.verifiedSkills.length === 0 ? (
                          <Text size="xs" muted>
                            Verify portfolio projects in My Dossier to promote skills to Verified.
                          </Text>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {skillsMatrix.verifiedSkills.map((skill) => (
                              <Badge key={skill} tone="success" label={skill} />
                            ))}
                          </div>
                        )}
                      </div>

                      <Divider className="my-2" />

                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--info)]">
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Self-claimed ({skillsMatrix.selfClaimedSkills.length})</span>
                        </div>
                        {skillsMatrix.selfClaimedSkills.length === 0 ? (
                          <Text size="xs" muted>
                            No unverified self-claimed skills listed.
                          </Text>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {skillsMatrix.selfClaimedSkills.map((skill) => (
                              <Badge key={skill} tone="info" label={skill} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </SurfaceCard>
              </div>
            </div>
          )}

          {/* Subtab 2: Phases (Focused Milestone Execution) */}
          {activeTab === 'phases' && (
            <div role="tabpanel" aria-label="Roadmap phases" className="space-y-4">
              <HubTabBar<PhaseFilter>
                ariaLabel="Filter milestones by phase"
                size="sm"
                activeId={selectedPhase}
                onChange={setSelectedPhase}
                tabs={phaseFilterTabs}
              />

              {visiblePhases.length === 0 ? (
                <EmptyState
                  title="No milestones in this phase"
                  description="Try switching to All Phases or replanning your weekly bandwidth."
                  actionLabel="Show all phases"
                  onAction={() => setSelectedPhase('all')}
                />
              ) : (
                <div className="space-y-5">
                  {visiblePhases.map((phase) => {
                    const phaseMilestones = groupedByPhase[phase];
                    const phaseDone = phaseMilestones.filter((m) => m.status === 'done').length;

                    return (
                      <section
                        key={phase}
                        aria-labelledby={`phase-heading-${phase}`}
                        className="space-y-3"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <Layers
                                className="h-4 w-4 text-[var(--primary)]"
                                aria-hidden="true"
                              />
                              <h2
                                id={`phase-heading-${phase}`}
                                className="text-base font-semibold tracking-tight text-[var(--foreground)]"
                              >
                                {PHASE_LABELS[phase]}
                              </h2>
                              <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                                {phaseDone}/{phaseMilestones.length} done
                              </span>
                            </div>
                            <Text size="xs" muted className="mt-0.5">
                              {PHASE_DESCRIPTIONS[phase]}
                            </Text>
                          </div>
                        </div>

                        <div className="space-y-3">
                          {phaseMilestones.map((milestone) => {
                            const resourceLinks = extractMilestoneLinks(milestone);
                            const completedTasks = milestone.tasks.filter((t) => t.done).length;
                            const videoCount = (milestone.resources ?? []).length;
                            const detailsOpen = isMilestoneDetailsExpanded(milestone);

                            return (
                              <SurfaceCard
                                key={milestone.id}
                                padding="md"
                                className="space-y-3.5"
                              >
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                      <Badge
                                        tone={getStatusTone(milestone.status)}
                                        label={
                                          STATUS_OPTIONS.find((s) => s.value === milestone.status)
                                            ?.label ?? milestone.status
                                        }
                                      />
                                      <span className="font-mono tabular-nums text-[var(--muted-foreground)]">
                                        {milestone.effortHours}h effort · Due{' '}
                                        {formatShortDate(milestone.dueDate)}
                                      </span>
                                      {milestone.completedAt && (
                                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--success)]">
                                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                          Done {formatShortDateTime(milestone.completedAt)}
                                        </span>
                                      )}
                                    </div>
                                    <Heading level={3}>{milestone.title}</Heading>
                                    <p className="text-xs font-medium text-[var(--primary)]">
                                      Because: {buildBecauseLine(milestone)}
                                    </p>
                                  </div>

                                  <div className="w-full sm:w-44 shrink-0">
                                    <Select
                                      label="Status"
                                      aria-label={`Status for ${milestone.title}`}
                                      options={STATUS_OPTIONS}
                                      value={milestone.status}
                                      disabled={patchMilestoneMutation.isPending}
                                      onChange={(e) =>
                                        patchMilestoneMutation.mutate({
                                          milestoneId: milestone.id,
                                          payload: { status: e.target.value as MilestoneStatus },
                                        })
                                      }
                                    />
                                  </div>
                                </div>

                                <Text size="sm" muted>
                                  {milestone.description}
                                </Text>

                                <div className="border-t border-[var(--border)] pt-3 space-y-1.5">
                                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--foreground)]">
                                    <span>Action checklist</span>
                                    <MonoMetric
                                      value={`${completedTasks}/${milestone.tasks.length}`}
                                      className="text-xs text-[var(--muted-foreground)]"
                                    />
                                  </div>
                                  <div className="divide-y divide-[var(--border)]">
                                    {milestone.tasks.map((task) => (
                                      <div
                                        key={task.id}
                                        className="flex flex-col gap-1 py-1.5 sm:flex-row sm:items-center sm:justify-between"
                                      >
                                        <Checkbox
                                          label={task.text}
                                          checked={task.done}
                                          disabled={patchMilestoneMutation.isPending}
                                          onChange={(checked) =>
                                            patchMilestoneMutation.mutate({
                                              milestoneId: milestone.id,
                                              payload: { tasks: [{ id: task.id, done: checked }] },
                                            })
                                          }
                                        />
                                        {task.done && task.completedAt && (
                                          <span className="shrink-0 pl-6 text-[11px] font-mono tabular-nums text-[var(--muted-foreground)] sm:pl-2">
                                            Done {formatShortDateTime(task.completedAt)}
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                                  <button
                                    type="button"
                                    aria-expanded={detailsOpen}
                                    onClick={() =>
                                      toggleMilestoneDetails(milestone.id, detailsOpen)
                                    }
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)] hover:text-[var(--primary)] cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    <ChevronDown
                                      className={cn(
                                        'h-3.5 w-3.5 transition-transform duration-150',
                                        detailsOpen && 'rotate-180',
                                      )}
                                      aria-hidden="true"
                                    />
                                    <span>
                                      Resources &amp; Proof ({videoCount} videos ·{' '}
                                      {milestone.evidence.length} proofs
                                      {resourceLinks.length > 0
                                        ? ` · ${resourceLinks.length} links`
                                        : ''}
                                      )
                                    </span>
                                  </button>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      leftIcon={<RefreshCw className="h-3 w-3" aria-hidden="true" />}
                                      isLoading={refreshingVideosId === milestone.id}
                                      onClick={() =>
                                        refreshVideosMutation.mutate({
                                          milestoneId: milestone.id,
                                          topicHint: milestone.title,
                                        })
                                      }
                                    >
                                      Find fresh videos
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                                      onClick={() => openProofDialog(milestone)}
                                    >
                                      Add proof
                                    </Button>
                                  </div>
                                </div>

                                {detailsOpen && (
                                  <div className="space-y-3 border-t border-[var(--border)] pt-3">
                                    <div className="space-y-2">
                                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted-foreground)]">
                                        <PlayCircle
                                          className="h-3.5 w-3.5 text-[var(--primary)]"
                                          aria-hidden="true"
                                        />
                                        <span>Video courses &amp; top channels</span>
                                      </p>
                                      {videoCount === 0 ? (
                                        <Text size="xs" muted>
                                          Click Find fresh videos to discover positively reviewed
                                          YouTube channels for this milestone.
                                        </Text>
                                      ) : (
                                        <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                          {(milestone.resources ?? []).map((video) => (
                                            <li
                                              key={video.id ?? video.url}
                                              className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                                            >
                                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                <a
                                                  href={video.url}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                                                >
                                                  <span>{video.title}</span>
                                                  <ExternalLink
                                                    className="h-3 w-3 shrink-0"
                                                    aria-hidden="true"
                                                  />
                                                </a>
                                              </div>
                                              <p className="mt-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                                                {video.channelName} ·{' '}
                                                {video.origin === 'search_grounded'
                                                  ? 'Search Grounded'
                                                  : 'Curated Top Review'}
                                              </p>
                                              <p className="mt-1 text-[var(--muted-foreground)]">
                                                {video.reviewHighlight}
                                              </p>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>

                                    {resourceLinks.length > 0 && (
                                      <div className="space-y-1.5">
                                        <p className="text-xs font-semibold text-[var(--muted-foreground)]">
                                          Resource links
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                          {resourceLinks.map((res) => (
                                            <div
                                              key={res.url}
                                              className="inline-flex flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs"
                                            >
                                              <a
                                                href={res.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
                                              >
                                                <span>{res.label}</span>
                                                <ExternalLink
                                                  className="h-3 w-3"
                                                  aria-hidden="true"
                                                />
                                              </a>
                                              {!res.verifiedDomain && (
                                                <Badge tone="warning" label="Unverified" />
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    <div className="space-y-1.5">
                                      <p className="text-xs font-semibold text-[var(--muted-foreground)]">
                                        Proof &amp; Evidence ({milestone.evidence.length})
                                      </p>
                                      {milestone.evidence.length === 0 ? (
                                        <Text size="xs" muted>
                                          Attach a repo link, certificate reference, or completion
                                          note when ready.
                                        </Text>
                                      ) : (
                                        <ul className="space-y-1.5">
                                          {milestone.evidence.map((ev) => {
                                            const trustMeta = getTrustBadgeMeta(ev.trust);
                                            const safeLink =
                                              ev.kind === 'link' || ev.kind === 'certificate'
                                                ? parseSafeHttpUrl(ev.urlOrText)
                                                : null;
                                            return (
                                              <li
                                                key={ev.id}
                                                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
                                              >
                                                <div className="min-w-0 flex-1">
                                                  <span className="mr-2 font-semibold uppercase text-[var(--muted-foreground)]">
                                                    {ev.kind}:
                                                  </span>
                                                  {safeLink ? (
                                                    <a
                                                      href={safeLink.href}
                                                      target="_blank"
                                                      rel="noopener noreferrer"
                                                      className="break-all font-medium text-[var(--primary)] hover:underline"
                                                    >
                                                      {ev.urlOrText}
                                                    </a>
                                                  ) : (
                                                    <span className="break-words text-[var(--foreground)]">
                                                      {ev.urlOrText}
                                                    </span>
                                                  )}
                                                </div>
                                                <Badge
                                                  tone={trustMeta.tone}
                                                  label={trustMeta.label}
                                                />
                                              </li>
                                            );
                                          })}
                                        </ul>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </SurfaceCard>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Subtab 3: Activity (Balanced Deadlines & Completed History) */}
          {activeTab === 'activity' && (
            <div
              role="tabpanel"
              aria-label="Roadmap activity and deadlines"
              className="grid grid-cols-1 gap-5 lg:grid-cols-2 items-start"
            >
              <SurfaceCard padding="md" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                    <Heading level={3}>Upcoming deadlines</Heading>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                    {upcomingDeadlines.length} active
                  </span>
                </div>

                {upcomingDeadlines.length === 0 ? (
                  <Text size="xs" muted className="border-t border-[var(--border)] pt-3">
                    No pending deadlines remain on this roadmap.
                  </Text>
                ) : (
                  <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                    {upcomingDeadlines.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => jumpToPhase(item.phase)}
                            className="truncate font-semibold text-[var(--foreground)] hover:text-[var(--primary)] hover:underline cursor-pointer text-left block max-w-full"
                          >
                            {item.title}
                          </button>
                          <p className="text-[var(--muted-foreground)]">
                            {PHASE_LABELS[item.phase]} · {item.effortHours}h
                          </p>
                        </div>
                        <div className="shrink-0 text-right font-mono tabular-nums">
                          <p className="font-semibold text-[var(--foreground)]">
                            {formatShortDate(item.dueDate)}
                          </p>
                          <p className="text-[var(--muted-foreground)]">
                            {formatDueCountdown(item.dueDate)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>

              <SurfaceCard padding="md" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                    <Heading level={3}>Completed &amp; activity log</Heading>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                    {completedActivityEntries.length} recorded
                  </span>
                </div>

                {completedActivityEntries.length === 0 ? (
                  <Text size="xs" muted className="border-t border-[var(--border)] pt-3">
                    Completed milestones, checklist tasks, and uploaded proofs will be recorded here
                    with timestamps.
                  </Text>
                ) : (
                  <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                    {completedActivityEntries.map((entry) => {
                      const matchedMs = milestones.find((m) => m.title === entry.title);
                      return (
                        <li key={entry.id} className="py-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => jumpToPhase(matchedMs?.phase ?? 'all')}
                            className="w-full rounded-[var(--radius-sm)] px-2 py-1.5 -mx-2 text-left transition-colors hover:bg-[var(--surface-muted)] cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-medium text-[var(--foreground)]">
                                {entry.summary}
                              </span>
                              <span className="shrink-0 font-mono tabular-nums text-[11px] text-[var(--muted-foreground)]">
                                {formatShortDateTime(entry.timestamp)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[var(--primary)]">
                              {entry.title} →
                            </p>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SurfaceCard>
            </div>
          )}
        </>
      )}

      {/* Edit Plan Modal */}
      <ModalDialog
        isOpen={isEditPlanOpen}
        onClose={() => {
          if (!generateMutation.isPending) {
            setIsEditPlanOpen(false);
          }
        }}
        title="Edit placement plan"
        description="Update your target role, practice level, weekly study hours, or target drive focus, then preview the replan diff."
        size="lg"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={generateMutation.isPending}
              onClick={() => setIsEditPlanOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />}
              isLoading={generateMutation.isPending}
              onClick={() => generateMutation.mutate()}
            >
              Preview Replan
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Target label"
              value={targetLabelInput}
              onChange={(e) => setTargetLabelInput(e.target.value)}
              placeholder="e.g. Full-Stack & Backend Drives"
            />
            <Select
              label="Targeted role"
              options={roleOptions}
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value as TargetRole)}
            />
            <Select
              label="Practice level"
              options={practiceOptions}
              value={practiceLevel}
              onChange={(e) => setPracticeLevel(e.target.value as PracticeLevel)}
            />
            <Input
              label="Hours per week"
              type="number"
              min={1}
              max={60}
              value={hoursInput}
              onChange={(e) => setHoursInput(e.target.value)}
              hint={roadmap ? `Current saved budget: ${roadmap.hoursPerWeek} hrs/week` : undefined}
            />
            <div className="sm:col-span-2">
              <Select
                label="Target drive focus"
                options={driveOptions}
                value={selectedDriveId}
                onChange={(e) => setSelectedDriveId(e.target.value)}
              />
            </div>
          </div>
          {profileBaselineLine && (
            <p className="border-t border-[var(--border)] pt-3 text-xs text-[var(--muted-foreground)] font-mono tabular-nums">
              Tailored to your profile: {profileBaselineLine}
            </p>
          )}
        </div>
      </ModalDialog>

      <ModalDialog
        isOpen={Boolean(pendingDiff)}
        onClose={() => {
          if (!acceptDiffMutation.isPending) {
            setPendingDiff(null);
          }
        }}
        title="Review proposed roadmap changes"
        description="Nothing in your saved roadmap changes until you accept this diff."
        size="lg"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={acceptDiffMutation.isPending}
              onClick={() => setPendingDiff(null)}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={acceptDiffMutation.isPending}
              onClick={() => {
                if (pendingDiff) {
                  acceptDiffMutation.mutate(pendingDiff);
                }
              }}
            >
              Accept
            </Button>
          </>
        }
      >
        {pendingDiff && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={pendingDiff.generatedBy === 'ai' ? 'primary' : 'info'}
                label={
                  pendingDiff.generatedBy === 'ai' ? 'AI-refined proposal' : 'Rule-based proposal'
                }
              />
              <Badge tone="neutral" label={`${pendingDiff.hoursPerWeek} hrs/week`} />
              <Badge tone="neutral" label={`${pendingDiff.diff.unchangedCount} unchanged`} />
            </div>

            <Text size="sm" muted>
              {pendingDiff.summary}
            </Text>

            {pendingDiff.diff.added.length === 0 &&
            pendingDiff.diff.updated.length === 0 &&
            pendingDiff.diff.removed.length === 0 ? (
              <Alert
                tone="info"
                title="No milestone changes detected"
                description="Your current plan already matches your target goal, skill gaps, and weekly hours."
              />
            ) : (
              <div className="space-y-4">
                {pendingDiff.diff.added.length > 0 && (
                  <div className="space-y-2">
                    <Heading level={4}>Added milestones ({pendingDiff.diff.added.length})</Heading>
                    <ul className="space-y-2">
                      {pendingDiff.diff.added.map((item) => (
                        <li
                          key={`added-${item.title}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--success-border)] bg-[var(--success-surface)] px-3 py-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[var(--foreground)]">{item.title}</p>
                            <p className="text-[var(--muted-foreground)]">
                              {PHASE_LABELS[item.phase]} · {item.effortHours}h · Due{' '}
                              {formatShortDate(item.dueDate)}
                            </p>
                          </div>
                          <Badge tone="success" label="Added" />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {pendingDiff.diff.updated.length > 0 && (
                  <div className="space-y-2">
                    <Heading level={4}>Changed milestones ({pendingDiff.diff.updated.length})</Heading>
                    <ul className="space-y-2">
                      {pendingDiff.diff.updated.map((item) => (
                        <li
                          key={`updated-${item.title}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--warning-border)] bg-[var(--warning-surface)] px-3 py-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[var(--foreground)]">{item.title}</p>
                            <p className="text-[var(--muted-foreground)]">
                              Effort {item.previousEffortHours}h → {item.newEffortHours}h · Due{' '}
                              {formatShortDate(item.previousDueDate)} →{' '}
                              {formatShortDate(item.newDueDate)}
                            </p>
                          </div>
                          <Badge tone="warning" label="Changed" />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {pendingDiff.diff.removed.length > 0 && (
                  <div className="space-y-2">
                    <Heading level={4}>Removed milestones ({pendingDiff.diff.removed.length})</Heading>
                    <ul className="space-y-2">
                      {pendingDiff.diff.removed.map((item) => (
                        <li
                          key={`removed-${item.title}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--error-border)] bg-[var(--error-surface)] px-3 py-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[var(--foreground)]">{item.title}</p>
                            <p className="text-[var(--muted-foreground)]">
                              {PHASE_LABELS[item.phase]} · {item.effortHours}h
                            </p>
                          </div>
                          <Badge tone="error" label="Removed" />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        isOpen={Boolean(proofMilestone)}
        onClose={() => {
          if (!addEvidenceMutation.isPending) {
            setProofMilestone(null);
          }
        }}
        title={proofMilestone ? `Add proof: ${proofMilestone.title}` : 'Add proof'}
        description="Submitted proof starts as self-claimed. Links outside allowlisted technical documentation domains are marked Unverified."
        size="md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={addEvidenceMutation.isPending}
              onClick={() => setProofMilestone(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="add-proof-form"
              variant="primary"
              size="sm"
              isLoading={addEvidenceMutation.isPending}
            >
              Save proof
            </Button>
          </>
        }
      >
        <form id="add-proof-form" onSubmit={handleSubmitProof} className="space-y-4">
          <Select
            label="Proof type"
            options={EVIDENCE_KIND_OPTIONS.filter((o) =>
              MILESTONE_EVIDENCE_KINDS.includes(o.value),
            )}
            value={proofKind}
            onChange={(e) => setProofKind(e.target.value as MilestoneEvidenceKind)}
          />
          {proofKind === 'note' ? (
            <Textarea
              label="Completion note"
              required
              value={proofValue}
              onChange={(e) => setProofValue(e.target.value)}
              placeholder="Summarize what you built, test results, or key takeaways..."
              error={proofError ?? undefined}
            />
          ) : (
            <Input
              label={proofKind === 'link' ? 'Proof URL' : 'Certificate URL or credential reference'}
              required
              value={proofValue}
              onChange={(e) => setProofValue(e.target.value)}
              placeholder={
                proofKind === 'link'
                  ? 'https://github.com/your-handle/project'
                  : 'https://learn.microsoft.com/... or credential ID'
              }
              error={proofError ?? undefined}
            />
          )}
        </form>
      </ModalDialog>
    </div>
  );
}
