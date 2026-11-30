import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/composites/index.ts';
import type {
  GenerateRoadmapDiffResponse,
  GetRoadmapResponse,
  MilestoneEvidenceRecord,
  MilestoneRecord,
} from '../src/contracts/index.ts';
import { RoadmapPage } from '../src/pages/RoadmapPage.tsx';

const mockApiRequest = vi.fn();

vi.mock('../src/contexts/AuthContext.tsx', () => ({
  useAuth: () => ({
    user: {
      uid: 'stu-test-1',
      id: 101,
      role: 'student',
      email: 'arjun@placify.edu.in',
      fullName: 'Arjun Nair',
      isCampusPlacementOfficer: false,
      permissions: [],
    },
    isLoading: false,
    isSubmitting: false,
    logout: vi.fn(),
  }),
}));

vi.mock('../src/lib/api-client.ts', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

const BASE_PORTFOLIO = {
  profile: {
    id: 1,
    userId: 101,
    fullName: 'Arjun Nair',
    email: 'arjun@placify.edu.in',
    avatarUrl: null,
    rollNumber: '22CS001',
    department: 'CSE',
    graduationYear: 2026,
    cgpa: 8.6,
    tenthPercentage: 92,
    twelfthPercentage: 90,
    activeBacklogs: 0,
    skills: ['TypeScript', 'PostgreSQL', 'Docker'],
    resumeUrl: null,
    isEligible: true,
    phone: null,
    bio: null,
    academicVerificationStatus: 'verified',
    openDiscrepancyCount: 0,
    verificationSource: 'ledger',
    updatedAt: '2026-10-01T10:00:00.000Z',
  },
  projects: [
    {
      id: 11,
      studentId: 1,
      title: 'Distributed Task Queue',
      role: 'Backend Lead',
      techStack: ['TypeScript', 'Redis'],
      summary: 'Built durable job scheduler',
      impactMetric: null,
      repoUrl: 'https://github.com/arjun/queue',
      liveUrl: null,
      verificationStatus: 'verified',
      verifiedByName: 'Prof. Patil',
      verificationNote: 'Reviewed',
      verifiedAt: '2026-10-02T10:00:00.000Z',
      createdAt: '2026-09-20T10:00:00.000Z',
      updatedAt: '2026-10-02T10:00:00.000Z',
    },
  ],
  achievements: [],
};

const BASE_DRIVES = {
  items: [
    {
      id: 501,
      companyName: 'Razorpay',
      roleTitle: 'Backend SDE',
      applicationDeadline: '2026-12-20T18:00:00.000Z',
    },
  ],
};

function makeMilestone(overrides: Partial<MilestoneRecord> = {}): MilestoneRecord {
  return {
    id: 1,
    roadmapVersionId: 10,
    phase: 'foundations',
    title: 'Master Kubernetes fundamentals',
    description: 'Practice container orchestration patterns via https://kubernetes.io/docs and https://random-blog.example/k8s',
    effortHours: 6,
    dueDate: '2026-12-10T12:00:00.000Z',
    status: 'not_started',
    position: 1,
    tasks: [
      {
        id: 101,
        milestoneId: 1,
        text: 'Read pod scheduling guide at https://kubernetes.io/docs/concepts/ and compare notes on https://untrusted-site.example/notes',
        done: false,
      },
      {
        id: 102,
        milestoneId: 1,
        text: 'Deploy a local deployment manifest',
        done: false,
      },
    ],
    sources: [
      {
        id: 201,
        milestoneId: 1,
        sourceType: 'drive_requirement',
        sourceRef: 'drive:501',
        label: 'Missing skill for Razorpay Backend SDE',
      },
    ],
    evidence: [
      {
        id: 301,
        milestoneId: 1,
        kind: 'link',
        urlOrText: 'https://external-forum.example/k8s-thread',
        trust: 'unverified',
        createdAt: '2026-11-01T09:00:00.000Z',
      },
    ],
    resources: [
      {
        id: 401,
        milestoneId: 1,
        title: 'Docker & Kubernetes Zero-to-Production',
        channelName: 'TechWorld with Nana',
        url: 'https://www.youtube.com/@TechWorldwithNana',
        resourceType: 'youtube_channel',
        reviewHighlight: 'Gold-standard DevOps channel praised for visual container orchestration walkthroughs.',
        origin: 'curated',
        createdAt: '2026-11-01T09:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

function makeLoadedRoadmap(): GetRoadmapResponse {
  return {
    roadmap: {
      id: 7,
      studentId: 1,
      targetLabel: 'Backend SWE Drives',
      targetDriveId: 501,
      hoursPerWeek: 12,
      status: 'active',
      createdAt: '2026-11-01T08:00:00.000Z',
    },
    currentVersion: {
      id: 10,
      roadmapId: 7,
      version: 1,
      generatedBy: 'rules',
      createdAt: '2026-11-01T08:00:00.000Z',
      summary: 'Deterministic 4-milestone roadmap scoped to 12h/week.',
    },
    milestones: [
      makeMilestone(),
      makeMilestone({
        id: 2,
        phase: 'build',
        title: 'Build Go microservice prototype',
        effortHours: 8,
        dueDate: '2026-12-14T12:00:00.000Z',
        status: 'in_progress',
        position: 2,
        tasks: [
          {
            id: 103,
            milestoneId: 2,
            text: 'Scaffold REST handlers with go.dev conventions',
            done: true,
          },
        ],
        sources: [
          {
            id: 202,
            milestoneId: 2,
            sourceType: 'skill_gap',
            sourceRef: 'skill:go',
            label: 'Skill gap: Go',
          },
        ],
        evidence: [],
      }),
      makeMilestone({
        id: 3,
        phase: 'prove',
        title: 'Verify system design portfolio',
        effortHours: 4,
        dueDate: '2026-12-16T12:00:00.000Z',
        status: 'done',
        position: 3,
        tasks: [
          {
            id: 104,
            milestoneId: 3,
            text: 'Publish architecture README',
            done: true,
          },
        ],
        sources: [
          {
            id: 203,
            milestoneId: 3,
            sourceType: 'event',
            sourceRef: 'portfolio',
            label: 'Portfolio readiness proof',
          },
        ],
        evidence: [
          {
            id: 302,
            milestoneId: 3,
            kind: 'certificate',
            urlOrText: 'https://learn.microsoft.com/cert-123',
            trust: 'verified',
            createdAt: '2026-11-02T09:00:00.000Z',
          },
        ],
      }),
      makeMilestone({
        id: 4,
        phase: 'apply',
        title: 'Submit Razorpay Backend SDE application',
        effortHours: 2,
        dueDate: '2026-12-19T12:00:00.000Z',
        status: 'not_started',
        position: 4,
        tasks: [
          {
            id: 105,
            milestoneId: 4,
            text: 'Confirm eligibility & upload updated resume',
            done: false,
          },
        ],
        sources: [
          {
            id: 204,
            milestoneId: 4,
            sourceType: 'drive_requirement',
            sourceRef: 'drive:501',
            label: 'Upcoming deadline for Razorpay Backend SDE',
          },
        ],
        evidence: [],
      }),
    ],
    versions: [
      {
        id: 10,
        roadmapId: 7,
        version: 1,
        generatedBy: 'rules',
        createdAt: '2026-11-01T08:00:00.000Z',
        summary: 'Deterministic 4-milestone roadmap scoped to 12h/week.',
      },
    ],
    activityLogs: [
      {
        id: 901,
        roadmapId: 7,
        milestoneId: 3,
        milestoneTitle: 'Verify system design portfolio',
        taskId: 104,
        eventType: 'task_completed',
        summary: 'Completed task: Publish architecture README',
        createdAt: '2026-11-02T09:30:00.000Z',
      },
    ],
    nextUpTasks: [
      {
        milestoneId: 1,
        milestoneTitle: 'Master Kubernetes fundamentals',
        phase: 'foundations',
        dueDate: '2026-12-10T12:00:00.000Z',
        effortHours: 6,
        taskId: 101,
        taskText:
          'Read pod scheduling guide at https://kubernetes.io/docs/concepts/ and compare notes on https://untrusted-site.example/notes',
      },
    ],
  };
}

function renderRoadmapPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ToastProvider>
          <RoadmapPage />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Student Roadmap Page UI', () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
  });

  it('renders loading skeletons and then error state with retry recovery', async () => {
    let failRoadmap = true;
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path === '/api/roadmap') {
        if (failRoadmap) {
          throw new Error('Roadmap service offline');
        }
        return {
          roadmap: null,
          currentVersion: null,
          milestones: [],
          versions: [],
        } satisfies GetRoadmapResponse;
      }
      if (path === '/api/students/me/portfolio') return BASE_PORTFOLIO;
      if (path === '/api/drives') return BASE_DRIVES;
      if (path === '/api/health') return { ai: { geminiConfigured: false } };
      if (path === '/api/privacy/consent') {
        return {
          analyticsOptIn: true,
          employerSharingOptIn: true,
          communicationsOptIn: true,
          aiProcessingOptIn: true,
          policyVersion: '2027.1',
          updatedAt: '2026-11-01T08:00:00.000Z',
        };
      }
      return {};
    });

    renderRoadmapPage();

    expect(screen.getByLabelText('Loading roadmap')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Unable to load placement roadmap')).toBeInTheDocument();
    });
    expect(screen.getByText('Roadmap service offline')).toBeInTheDocument();

    failRoadmap = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));

    await waitFor(() => {
      expect(screen.getByText('Build your personal placement roadmap')).toBeInTheDocument();
    });
  });

  it('renders empty state and generates a roadmap via Generate my roadmap button', async () => {
    let created = false;
    mockApiRequest.mockImplementation(async (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/api/roadmap') {
        return created
          ? makeLoadedRoadmap()
          : ({
              roadmap: null,
              currentVersion: null,
              milestones: [],
              versions: [],
            } satisfies GetRoadmapResponse);
      }
      if (path === '/api/roadmap/generate' && opts?.method === 'POST') {
        created = true;
        return {
          mode: 'created',
          ...makeLoadedRoadmap(),
          gaps: [],
        };
      }
      if (path === '/api/students/me/portfolio') return BASE_PORTFOLIO;
      if (path === '/api/drives') return BASE_DRIVES;
      if (path === '/api/health') return { ai: { geminiConfigured: false } };
      if (path === '/api/privacy/consent') {
        return {
          analyticsOptIn: true,
          employerSharingOptIn: true,
          communicationsOptIn: true,
          aiProcessingOptIn: true,
          policyVersion: '2027.1',
          updatedAt: '2026-11-01T08:00:00.000Z',
        };
      }
      return {};
    });

    renderRoadmapPage();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Generate my roadmap' })).toBeInTheDocument();
    });

    expect(screen.getByText('AI unavailable, showing rule-based plan')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Target label/i), {
      target: { value: 'Backend SWE Drives' },
    });
    fireEvent.change(screen.getByLabelText(/Targeted role/i), {
      target: { value: 'backend_swe' },
    });
    fireEvent.change(screen.getByLabelText(/Practice level/i), {
      target: { value: 'interview_ready' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Generate my roadmap' }));

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Overview' })).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: 'Next best action' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Phase progress' })).toBeInTheDocument();

    expect(mockApiRequest).toHaveBeenCalledWith(
      '/api/roadmap/generate',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          targetLabel: 'Backend SWE Drives',
          targetRole: 'backend_swe',
          practiceLevel: 'interview_ready',
          hoursPerWeek: 10,
        }),
      }),
    );
  });

  it('renders Overview, Phases, Activity subtabs, Edit Plan modal, Because lines, checklist updates, proof upload, and unverified links without peer ranking', async () => {
    const state = makeLoadedRoadmap();

    mockApiRequest.mockImplementation(async (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/api/roadmap') return structuredClone(state);
      if (path === '/api/students/me/portfolio') return BASE_PORTFOLIO;
      if (path === '/api/drives') return BASE_DRIVES;
      if (path === '/api/health') return { ai: { geminiConfigured: false } };
      if (path === '/api/privacy/consent') {
        return {
          analyticsOptIn: true,
          employerSharingOptIn: true,
          communicationsOptIn: true,
          aiProcessingOptIn: true,
          policyVersion: '2027.1',
          updatedAt: '2026-11-01T08:00:00.000Z',
        };
      }

      if (path === '/api/roadmap/milestones/1' && opts?.method === 'PATCH') {
        const current = state.milestones[0]!;
        const body = opts.body as {
          status?: MilestoneRecord['status'];
          tasks?: Array<{ id: number; done: boolean }>;
        };
        const updated: MilestoneRecord = {
          ...current,
          status: body.status ?? current.status,
          tasks: body.tasks
            ? current.tasks.map((t) => {
                const match = body.tasks?.find((u) => u.id === t.id);
                return match ? { ...t, done: match.done } : t;
              })
            : current.tasks,
        };
        state.milestones[0] = structuredClone(updated);
        return structuredClone(updated);
      }

      if (path === '/api/roadmap/milestones/1/evidence' && opts?.method === 'POST') {
        const body = opts.body as { kind: MilestoneEvidenceRecord['kind']; urlOrText: string };
        const newEvidence: MilestoneEvidenceRecord = {
          id: 999,
          milestoneId: 1,
          kind: body.kind,
          urlOrText: body.urlOrText,
          trust: 'self_claimed',
          createdAt: '2026-11-10T10:00:00.000Z',
        };
        state.milestones[0]!.evidence.unshift(newEvidence);
        return structuredClone(newEvidence);
      }

      if (path === '/api/roadmap/milestones/1/videos' && opts?.method === 'POST') {
        const refreshed = [
          ...(state.milestones[0]!.resources ?? []),
          {
            id: 499,
            milestoneId: 1,
            title: 'Kubernetes Crash Course for Beginners',
            channelName: 'YouTube (Search Grounded)',
            url: 'https://www.youtube.com/watch?v=s_o8dwzRlu4',
            resourceType: 'youtube_course' as const,
            reviewHighlight: 'Top student feedback for crisp pod, deployment, and service demos.',
            origin: 'search_grounded' as const,
            createdAt: '2026-11-10T10:05:00.000Z',
          },
        ];
        state.milestones[0]!.resources = refreshed;
        return {
          milestoneId: 1,
          groundedWithSearch: true,
          resources: refreshed,
        };
      }

      return {};
    });

    renderRoadmapPage();

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Overview' })).toBeInTheDocument();
    });

    // AI unavailable notice & compact readiness strip
    expect(screen.getByText('AI unavailable, showing rule-based plan')).toBeInTheDocument();
    expect(screen.getByText(/Tailored to your profile: CSE \(2026\) · CGPA 8\.60/i)).toBeInTheDocument();

    // Overview tab: Next best action, Next-up task queue, Phase progress, Skills matrix
    const overviewPanel = screen.getByRole('tabpanel', { name: 'Roadmap overview' });
    expect(within(overviewPanel).getByText('Next best action')).toBeInTheDocument();
    expect(within(overviewPanel).getByText('Next-up task queue')).toBeInTheDocument();
    expect(within(overviewPanel).getByText('Phase progress')).toBeInTheDocument();
    expect(within(overviewPanel).getByText('Skills matrix')).toBeInTheDocument();
    expect(within(overviewPanel).getByText('Redis')).toBeInTheDocument(); // verified project techStack
    expect(within(overviewPanel).getByText('PostgreSQL')).toBeInTheDocument(); // self-claimed profile skill

    // Edit Plan modal opens and displays settings controls
    fireEvent.click(screen.getByRole('button', { name: 'Edit Plan' }));
    const editDialog = await screen.findByRole('dialog');
    expect(within(editDialog).getByText('Edit placement plan')).toBeInTheDocument();
    expect(within(editDialog).getByLabelText(/Target label/i)).toBeInTheDocument();
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Activity tab: Upcoming deadlines & Completed & activity log
    fireEvent.click(screen.getByRole('tab', { name: /Activity/ }));
    const activityPanel = screen.getByRole('tabpanel', { name: 'Roadmap activity and deadlines' });
    expect(within(activityPanel).getByText('Upcoming deadlines')).toBeInTheDocument();
    expect(within(activityPanel).getByText('Completed & activity log')).toBeInTheDocument();
    expect(within(activityPanel).getByText('Completed task: Publish architecture README')).toBeInTheDocument();

    // Switch to Phases tab
    fireEvent.click(screen.getByRole('tab', { name: /Phases/ }));
    expect(screen.getByRole('heading', { name: 'Foundations' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Build' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Prove' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Apply' })).toBeInTheDocument();

    // Because line
    expect(screen.getAllByText(/Because: Missing skill for Razorpay Backend SDE/).length).toBeGreaterThan(0);

    // Curated YouTube video courses & channels (first incomplete milestone auto-expanded)
    expect(screen.getAllByText('Docker & Kubernetes Zero-to-Production').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/TechWorld with Nana · Curated Top Review/).length).toBeGreaterThan(0);

    // Unverified resource / evidence labeling; expand Prove phase to check Verified certificate badge
    expect(screen.getAllByText('Unverified').length).toBeGreaterThan(0);
    expect(screen.getByText('Unverified link')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /^Prove/ }));
    expect(screen.getAllByText('Verified').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('tab', { name: /^All Phases/ }));

    // Ensure no peer comparison / ranking anywhere
    expect(document.body.textContent).not.toMatch(/\b(percentile|leaderboard|peer rank|ranked #)\b/i);

    // Trigger Find fresh videos -> POST /api/roadmap/milestones/1/videos
    const findVideosButtons = screen.getAllByRole('button', { name: 'Find fresh videos' });
    fireEvent.click(findVideosButtons[0]!);

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        '/api/roadmap/milestones/1/videos',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    await waitFor(() => {
      expect(screen.getByText('Kubernetes Crash Course for Beginners')).toBeInTheDocument();
    });

    // Toggle task checkbox -> PATCH /api/roadmap/milestones/1
    const firstTaskCheckbox = screen.getByRole('checkbox', {
      name: /Read pod scheduling guide/i,
    });
    fireEvent.click(firstTaskCheckbox);

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        '/api/roadmap/milestones/1',
        expect.objectContaining({
          method: 'PATCH',
          body: { tasks: [{ id: 101, done: true }] },
        }),
      );
    });

    // Add proof modal -> POST /api/roadmap/milestones/1/evidence
    const addProofButtons = screen.getAllByRole('button', { name: 'Add proof' });
    fireEvent.click(addProofButtons[0]!);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Add proof: Master Kubernetes fundamentals/)).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/Proof URL/i), {
      target: { value: 'https://github.com/arjun/k8s-lab' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save proof' }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        '/api/roadmap/milestones/1/evidence',
        expect.objectContaining({
          method: 'POST',
          body: { kind: 'link', urlOrText: 'https://github.com/arjun/k8s-lab' },
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText('Self-claimed')).toBeInTheDocument();
    });
  });

  it('opens replan diff modal, supports Discard without mutating, and commits on Accept', async () => {
    const state = makeLoadedRoadmap();
    let accepted = false;

    const diffPayload: GenerateRoadmapDiffResponse = {
      mode: 'diff',
      roadmapId: 7,
      baseVersion: 1,
      targetLabel: 'Cloud & Backend Drives',
      targetDriveId: 501,
      hoursPerWeek: 15,
      generatedBy: 'rules',
      summary: 'Replanned roadmap with Go & GraphQL focus at 15h/week.',
      diff: {
        baseVersion: 1,
        added: [
          {
            title: 'Master GraphQL schema design',
            phase: 'foundations',
            effortHours: 5,
            dueDate: '2026-12-12T12:00:00.000Z',
          },
        ],
        updated: [
          {
            title: 'Build Go microservice prototype',
            previousEffortHours: 8,
            newEffortHours: 10,
            previousDueDate: '2026-12-14T12:00:00.000Z',
            newDueDate: '2026-12-15T12:00:00.000Z',
            previousPhase: 'build',
            newPhase: 'build',
          },
        ],
        removed: [
          {
            title: 'Legacy warm-up task',
            phase: 'foundations',
            effortHours: 2,
            dueDate: '2026-12-08T12:00:00.000Z',
          },
        ],
        unchangedCount: 2,
      },
      proposedPlan: {
        targetLabel: 'Cloud & Backend Drives',
        targetDriveId: 501,
        hoursPerWeek: 15,
        generatedBy: 'rules',
        summary: 'Replanned roadmap with Go & GraphQL focus at 15h/week.',
        milestones: [
          {
            phase: 'foundations',
            title: 'Master GraphQL schema design',
            description: 'Design typed GraphQL APIs',
            effortHours: 5,
            dueDate: '2026-12-12T12:00:00.000Z',
            position: 1,
            tasks: [{ text: 'Define schema types', done: false }],
            sources: [
              {
                sourceType: 'skill_gap',
                sourceRef: 'skill:graphql',
                label: 'Missing skill: GraphQL',
              },
            ],
            resources: [],
          },
        ],
      },
      proposalToken: 'rmp1.signed-proposal-token-value',
      gaps: [],
    };

    mockApiRequest.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === '/api/roadmap') {
        if (!accepted) return state;
        return {
          ...state,
          roadmap: { ...state.roadmap!, targetLabel: 'Cloud & Backend Drives', hoursPerWeek: 15 },
          currentVersion: { ...state.currentVersion!, version: 2 },
          milestones: [
            makeMilestone({
              id: 99,
              title: 'Master GraphQL schema design',
              effortHours: 5,
              sources: [
                {
                  id: 500,
                  milestoneId: 99,
                  sourceType: 'skill_gap',
                  sourceRef: 'skill:graphql',
                  label: 'Missing skill: GraphQL',
                },
              ],
            }),
          ],
        } satisfies GetRoadmapResponse;
      }
      if (path === '/api/roadmap/generate' && opts?.method === 'POST') {
        return diffPayload;
      }
      if (path === '/api/roadmap/7/accept' && opts?.method === 'POST') {
        accepted = true;
        return {
          mode: 'accepted',
          roadmap: state.roadmap,
          currentVersion: { ...state.currentVersion!, version: 2 },
          milestones: [],
        };
      }
      if (path === '/api/students/me/portfolio') return BASE_PORTFOLIO;
      if (path === '/api/drives') return BASE_DRIVES;
      if (path === '/api/health') return { ai: { geminiConfigured: false } };
      if (path === '/api/privacy/consent') {
        return {
          analyticsOptIn: true,
          employerSharingOptIn: true,
          communicationsOptIn: true,
          aiProcessingOptIn: true,
          policyVersion: '2027.1',
          updatedAt: '2026-11-01T08:00:00.000Z',
        };
      }
      return {};
    });

    renderRoadmapPage();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Replan' })).toBeInTheDocument();
    });

    // Switch to Phases tab so we can verify milestone replacement on Accept
    fireEvent.click(screen.getByRole('tab', { name: /Phases/ }));

    // Click Replan -> opens diff modal
    fireEvent.click(screen.getByRole('button', { name: 'Replan' }));

    const diffDialog = await screen.findByRole('dialog');
    expect(within(diffDialog).getByText('Review proposed roadmap changes')).toBeInTheDocument();
    expect(within(diffDialog).getByText('Master GraphQL schema design')).toBeInTheDocument();
    expect(within(diffDialog).getByText('Build Go microservice prototype')).toBeInTheDocument();
    expect(within(diffDialog).getByText('Legacy warm-up task')).toBeInTheDocument();

    // Discard should NOT call accept
    fireEvent.click(within(diffDialog).getByRole('button', { name: 'Discard' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mockApiRequest).not.toHaveBeenCalledWith(
      '/api/roadmap/7/accept',
      expect.anything(),
    );
    expect(
      screen.getByRole('heading', { level: 3, name: 'Master Kubernetes fundamentals' }),
    ).toBeInTheDocument();

    // Replan again and click Accept
    fireEvent.click(screen.getByRole('button', { name: 'Replan' }));
    const secondDialog = await screen.findByRole('dialog');
    fireEvent.click(within(secondDialog).getByRole('button', { name: 'Accept' }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        '/api/roadmap/7/accept',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 3, name: 'Master GraphQL schema design' }),
      ).toBeInTheDocument();
    });
  });

  it('shows DPDP AI consent pause notice linking to /privacy when aiProcessingOptIn is false', async () => {
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path === '/api/roadmap') return makeLoadedRoadmap();
      if (path === '/api/students/me/portfolio') return BASE_PORTFOLIO;
      if (path === '/api/drives') return BASE_DRIVES;
      if (path === '/api/health') return { ai: { geminiConfigured: true } };
      if (path === '/api/privacy/consent') {
        return {
          analyticsOptIn: false,
          employerSharingOptIn: false,
          communicationsOptIn: false,
          aiProcessingOptIn: false,
          policyVersion: '2027.1',
          updatedAt: '2026-11-01T08:00:00.000Z',
        };
      }
      return {};
    });

    renderRoadmapPage();

    await waitFor(() => {
      expect(
        screen.getByText('AI Roadmap Refinement & Search Grounding Paused (DPDP Consent)'),
      ).toBeInTheDocument();
    });
    const consentLink = screen.getByRole('link', { name: 'Manage AI Consent' });
    expect(consentLink).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('tab', { name: 'Overview' })).toBeInTheDocument();
  });
});
