import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  LayoutList,
  MapPin,
  Plus,
  RefreshCw,
  Star,
  Video,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  SCORECARD_RECOMMENDATIONS,
  createFeedbackAppealSchema,
  createInterviewSchema,
  createInterviewScorecardSchema,
  isCampusPlacementOfficer,
  releaseInterviewFeedbackSchema,
  resolveFeedbackAppealSchema,
  updateInterviewStatusSchema,
  type ApplicationRecord,
  type InterviewConflictDetail,
  type InterviewMode,
  type InterviewRecord,
  type InterviewStatus,
  type PaginatedResponse,
  type ScorecardRecommendation,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import {
  ApiClientError,
  apiRequest,
  createFeedbackAppeal,
  releaseInterviewFeedback,
  resolveFeedbackAppeal,
} from '../lib/api-client.ts';
import {
  ModalDialog,
  SearchInput,
  StatusBadge,
  useToast,
} from '../components/composites/index.ts';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
  Switch,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

function modeLabel(mode: InterviewMode): string {
  if (mode === 'virtual') return 'Virtual Video Panel';
  if (mode === 'in_person') return 'On-Campus Room';
  return 'Phone Screening';
}

function formatIcsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function downloadInterviewIcs(iv: InterviewRecord): void {
  const start = new Date(iv.scheduledAt);
  const end = new Date(start.getTime() + iv.durationMinutes * 60_000);
  const summary = `${iv.companyName} — Round ${iv.roundNumber}: ${iv.roundTitle}`;
  const description = [
    `Role: ${iv.roleTitle}`,
    `Candidate: ${iv.studentName} (${iv.studentDepartment})`,
    `Panel: ${iv.interviewerName}`,
    iv.notes ? `Instructions: ${iv.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Placify//Campus Placement Schedule//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:placify-interview-${iv.id}@demo.placify.local`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(iv.locationOrLink)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `interview-${iv.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-round-${iv.roundNumber}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function InterviewsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, can } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'list' | 'timeline'>('list');

  useEffect(() => {
    const searchParam = searchParams.get('search');
    if (searchParam !== null) {
      setSearch(searchParam);
    }
    const statusParam = searchParams.get('status');
    if (
      statusParam === 'all' ||
      (statusParam && (INTERVIEW_STATUSES as readonly string[]).includes(statusParam))
    ) {
      setStatusFilter(statusParam);
    }
  }, [searchParams]);

  const [rescheduleTarget, setRescheduleTarget] = useState<InterviewRecord | null>(null);
  const [rescheduleReason, setRescheduleReason] = useState('');

  // Staff / Recruiter slot assignment modal for resolving reschedules or updating timing
  const [assignSlotTarget, setAssignSlotTarget] = useState<InterviewRecord | null>(null);
  const [assignForm, setAssignForm] = useState({
    scheduledAt: '',
    durationMinutes: '60',
    mode: 'virtual' as InterviewMode,
    locationOrLink: '',
    interviewerName: '',
    notes: '',
    allowConflictOverride: false,
  });
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignConflicts, setAssignConflicts] = useState<InterviewConflictDetail[]>([]);

  // Evaluation Scorecard modal
  const [scorecardTarget, setScorecardTarget] = useState<InterviewRecord | null>(null);
  const [scorecardForm, setScorecardForm] = useState({
    technicalScore: '4',
    problemSolvingScore: '4',
    communicationScore: '4',
    overallRecommendation: 'hire' as ScorecardRecommendation,
    feedbackSummary: '',
    markCompleted: true,
  });
  const [scorecardError, setScorecardError] = useState<string | null>(null);

  // Release student-visible prep feedback modal (staff / recruiter)
  const [releaseTarget, setReleaseTarget] = useState<InterviewRecord | null>(null);
  const [releaseTagsInput, setReleaseTagsInput] = useState('');
  const [releaseSummaryInput, setReleaseSummaryInput] = useState('');
  const [releaseError, setReleaseError] = useState<string | null>(null);

  // Student feedback appeal modal
  const [appealTarget, setAppealTarget] = useState<InterviewRecord | null>(null);
  const [appealReason, setAppealReason] = useState('');
  const [appealError, setAppealError] = useState<string | null>(null);

  // Officer appeal resolution modal
  const [resolveAppealTarget, setResolveAppealTarget] = useState<InterviewRecord | null>(null);
  const [resolveAppealStatus, setResolveAppealStatus] = useState<
    'resolved_accepted' | 'resolved_dismissed'
  >('resolved_accepted');
  const [resolveAppealNote, setResolveAppealNote] = useState('');
  const [resolveAppealError, setResolveAppealError] = useState<string | null>(null);

  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleConflicts, setScheduleConflicts] = useState<InterviewConflictDetail[]>([]);
  const [scheduleForm, setScheduleForm] = useState({
    applicationId: '',
    roundNumber: '2',
    roundTitle: 'Technical System Design & Coding',
    scheduledAt: '2027-02-15T11:00',
    durationMinutes: '60',
    mode: 'virtual' as InterviewMode,
    locationOrLink: 'https://meet.placify.edu.in/panel-room-2',
    interviewerName: 'Senior Engineering Panel',
    notes: '',
    allowConflictOverride: false,
  });

  const interviewsQuery = useQuery({
    queryKey: ['interviews', user?.uid],
    queryFn: () => apiRequest<{ items: InterviewRecord[] }>('/api/interviews'),
  });

  const appsQuery = useQuery({
    queryKey: ['applications-for-interview', user?.uid],
    queryFn: () =>
      apiRequest<PaginatedResponse<ApplicationRecord>>('/api/applications?page=1&pageSize=100'),
    enabled: can('interview:manage'),
  });

  const activeApplications = useMemo(() => {
    return (appsQuery.data?.items ?? []).filter(
      (a) => a.status !== 'rejected' && a.status !== 'withdrawn' && a.status !== 'accepted',
    );
  }, [appsQuery.data]);

  const updateStatusMutation = useMutation({
    mutationFn: (payload: {
      id: number;
      status: InterviewStatus;
      notes?: string;
      scheduledAt?: string;
      durationMinutes?: number;
      mode?: InterviewMode;
      locationOrLink?: string;
      interviewerName?: string;
      allowConflictOverride?: boolean;
    }) => {
      const { id, ...body } = payload;
      return apiRequest<InterviewRecord>(`/api/interviews/${id}`, {
        method: 'PATCH',
        body,
      });
    },
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setRescheduleTarget(null);
      setRescheduleReason('');
      setAssignSlotTarget(null);
      setAssignError(null);
      setAssignConflicts([]);
      announce(`Interview round ${updated.roundNumber} updated to ${updated.status}`);
      pushToast({
        tone: 'success',
        title: 'Interview Updated',
        description: `${updated.companyName} Round ${updated.roundNumber} marked ${updated.status.replace(/_/g, ' ')}.`,
      });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        const list = Array.isArray(err.details?.conflicts)
          ? (err.details?.conflicts as InterviewConflictDetail[])
          : [];
        setAssignConflicts(list);
        setAssignError(err.message);
      } else {
        setAssignError(err instanceof Error ? err.message : 'Unable to update interview slot');
      }
      pushToast({
        tone: 'error',
        title: 'Update Failed',
        description: err instanceof Error ? err.message : 'Unable to update interview status',
      });
    },
  });

  const createInterviewMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<InterviewRecord>('/api/interviews', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['applications'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setScheduleModalOpen(false);
      setScheduleError(null);
      setScheduleConflicts([]);
      announce(`Scheduled interview for ${created.studentName}`);
      pushToast({
        tone: 'success',
        title: 'Interview Scheduled',
        description: `${created.companyName} Round ${created.roundNumber} scheduled for ${created.studentName}.`,
      });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        const list = Array.isArray(err.details?.conflicts)
          ? (err.details?.conflicts as InterviewConflictDetail[])
          : [];
        setScheduleConflicts(list);
      }
      setScheduleError(err instanceof Error ? err.message : 'Unable to schedule interview');
    },
  });

  const saveScorecardMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: unknown }) =>
      apiRequest(`/api/interviews/${id}/scorecard`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['applications'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setScorecardTarget(null);
      setScorecardError(null);
      pushToast({
        tone: 'success',
        title: 'Interview Scorecard Saved',
        description: 'Structured candidate evaluation feedback has been recorded.',
      });
    },
    onError: (err: unknown) => {
      setScorecardError(err instanceof Error ? err.message : 'Unable to save scorecard');
    },
  });

  const releaseFeedbackMutation = useMutation({
    mutationFn: ({
      id,
      releasedTags,
      studentVisibleSummary,
    }: {
      id: number;
      releasedTags: string[];
      studentVisibleSummary: string;
    }) => releaseInterviewFeedback(id, { releasedTags, studentVisibleSummary }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      await queryClient.invalidateQueries({ queryKey: ['student-roadmap'] });
      setReleaseTarget(null);
      setReleaseError(null);
      pushToast({
        tone: 'success',
        title: 'Prep Feedback Released',
        description: 'Skill tags and constructive summary are now visible to the student.',
      });
    },
    onError: (err: unknown) => {
      setReleaseError(err instanceof Error ? err.message : 'Unable to release prep feedback');
    },
  });

  const createAppealMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      createFeedbackAppeal(id, { reason }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setAppealTarget(null);
      setAppealReason('');
      setAppealError(null);
      pushToast({
        tone: 'success',
        title: 'Feedback Appeal Submitted',
        description: 'Placement cell officers have been notified to review your appeal.',
      });
    },
    onError: (err: unknown) => {
      setAppealError(err instanceof Error ? err.message : 'Unable to submit feedback appeal');
    },
  });

  const resolveAppealMutation = useMutation({
    mutationFn: ({
      appealId,
      status,
      officerNote,
    }: {
      appealId: number;
      status: 'resolved_accepted' | 'resolved_dismissed';
      officerNote: string;
    }) => resolveFeedbackAppeal(appealId, { status, officerNote }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      await queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      setResolveAppealTarget(null);
      setResolveAppealNote('');
      setResolveAppealError(null);
      pushToast({
        tone: 'success',
        title: 'Appeal Resolved',
        description: 'Resolution outcome recorded and student notified.',
      });
    },
    onError: (err: unknown) => {
      setResolveAppealError(err instanceof Error ? err.message : 'Unable to resolve appeal');
    },
  });

  const filteredInterviews = useMemo(() => {
    const items = interviewsQuery.data?.items ?? [];
    const q = search.trim().toLowerCase();
    return items.filter((iv) => {
      if (statusFilter !== 'all' && iv.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        iv.companyName.toLowerCase().includes(q) ||
        iv.roleTitle.toLowerCase().includes(q) ||
        iv.roundTitle.toLowerCase().includes(q) ||
        iv.studentName.toLowerCase().includes(q) ||
        iv.interviewerName.toLowerCase().includes(q)
      );
    });
  }, [interviewsQuery.data, search, statusFilter]);

  const timelineGroups = useMemo(() => {
    const sorted = [...filteredInterviews].sort(
      (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
    );
    const groups = new Map<string, { dayLabel: string; items: InterviewRecord[] }>();
    for (const iv of sorted) {
      const dateObj = new Date(iv.scheduledAt);
      const key = format(dateObj, 'yyyy-MM-dd');
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(iv);
      } else {
        groups.set(key, {
          dayLabel: format(dateObj, 'EEEE, dd MMM yyyy'),
          items: [iv],
        });
      }
    }
    return Array.from(groups.values());
  }, [filteredInterviews]);

  const handleCreateInterview = (): void => {
    setScheduleError(null);
    const appId = Number(scheduleForm.applicationId || activeApplications[0]?.id || 0);
    const parsed = createInterviewSchema.safeParse({
      applicationId: appId,
      roundNumber: Number(scheduleForm.roundNumber),
      roundTitle: scheduleForm.roundTitle.trim(),
      scheduledAt: new Date(scheduleForm.scheduledAt).toISOString(),
      durationMinutes: Number(scheduleForm.durationMinutes),
      mode: scheduleForm.mode,
      locationOrLink: scheduleForm.locationOrLink.trim(),
      interviewerName: scheduleForm.interviewerName.trim(),
      notes: scheduleForm.notes.trim() || undefined,
      allowConflictOverride: scheduleForm.allowConflictOverride,
    });
    if (!parsed.success) {
      setScheduleError(parsed.error.issues[0]?.message ?? 'Please check all interview fields');
      return;
    }
    createInterviewMutation.mutate(parsed.data);
  };

  const openAssignSlotModal = (iv: InterviewRecord): void => {
    setAssignSlotTarget(iv);
    setAssignError(null);
    setAssignConflicts([]);
    const localDt = format(new Date(iv.scheduledAt), "yyyy-MM-dd'T'HH:mm");
    setAssignForm({
      scheduledAt: localDt,
      durationMinutes: String(iv.durationMinutes),
      mode: iv.mode,
      locationOrLink: iv.locationOrLink,
      interviewerName: iv.interviewerName,
      notes: iv.notes ?? '',
      allowConflictOverride: false,
    });
  };

  const handleAssignSlotSubmit = (): void => {
    if (!assignSlotTarget) return;
    setAssignError(null);
    const parsed = updateInterviewStatusSchema.safeParse({
      status: 'scheduled',
      scheduledAt: new Date(assignForm.scheduledAt).toISOString(),
      durationMinutes: Number(assignForm.durationMinutes),
      mode: assignForm.mode,
      locationOrLink: assignForm.locationOrLink.trim(),
      interviewerName: assignForm.interviewerName.trim(),
      notes: assignForm.notes.trim() || undefined,
      allowConflictOverride: assignForm.allowConflictOverride,
    });
    if (!parsed.success) {
      setAssignError(parsed.error.issues[0]?.message ?? 'Review slot details');
      return;
    }
    updateStatusMutation.mutate({ id: assignSlotTarget.id, ...parsed.data });
  };

  const openScorecardModal = (iv: InterviewRecord): void => {
    setScorecardTarget(iv);
    setScorecardError(null);
    setScorecardForm({
      technicalScore: String(iv.scorecard?.technicalScore ?? 4),
      problemSolvingScore: String(iv.scorecard?.problemSolvingScore ?? 4),
      communicationScore: String(iv.scorecard?.communicationScore ?? 4),
      overallRecommendation: iv.scorecard?.overallRecommendation ?? 'hire',
      feedbackSummary: iv.scorecard?.feedbackSummary ?? '',
      markCompleted: iv.status !== 'completed',
    });
  };

  const handleScorecardSubmit = (): void => {
    if (!scorecardTarget) return;
    setScorecardError(null);
    const parsed = createInterviewScorecardSchema.safeParse({
      technicalScore: Number(scorecardForm.technicalScore),
      problemSolvingScore: Number(scorecardForm.problemSolvingScore),
      communicationScore: Number(scorecardForm.communicationScore),
      overallRecommendation: scorecardForm.overallRecommendation,
      feedbackSummary: scorecardForm.feedbackSummary,
      markCompleted: scorecardForm.markCompleted,
    });
    if (!parsed.success) {
      setScorecardError(parsed.error.issues[0]?.message ?? 'Review scorecard evaluation fields');
      return;
    }
    saveScorecardMutation.mutate({ id: scorecardTarget.id, payload: parsed.data });
  };

  const openReleaseFeedbackModal = (iv: InterviewRecord): void => {
    setReleaseTarget(iv);
    setReleaseError(null);
    setReleaseTagsInput(
      iv.releasedFeedback?.releasedTags.join(', ') || 'System Design, Problem Solving',
    );
    setReleaseSummaryInput(iv.releasedFeedback?.studentVisibleSummary ?? '');
  };

  const handleReleaseFeedbackSubmit = (): void => {
    if (!releaseTarget) return;
    setReleaseError(null);
    const tags = releaseTagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const parsed = releaseInterviewFeedbackSchema.safeParse({
      releasedTags: tags,
      studentVisibleSummary: releaseSummaryInput,
    });
    if (!parsed.success) {
      setReleaseError(parsed.error.issues[0]?.message ?? 'Enter valid skill tags and summary.');
      return;
    }
    releaseFeedbackMutation.mutate({
      id: releaseTarget.id,
      releasedTags: parsed.data.releasedTags,
      studentVisibleSummary: parsed.data.studentVisibleSummary,
    });
  };

  const handleAppealSubmit = (): void => {
    if (!appealTarget) return;
    setAppealError(null);
    const parsed = createFeedbackAppealSchema.safeParse({ reason: appealReason });
    if (!parsed.success) {
      setAppealError(parsed.error.issues[0]?.message ?? 'Provide a clear explanation.');
      return;
    }
    createAppealMutation.mutate({ id: appealTarget.id, reason: parsed.data.reason });
  };

  const handleResolveAppealSubmit = (): void => {
    if (!resolveAppealTarget?.appeal) return;
    setResolveAppealError(null);
    const parsed = resolveFeedbackAppealSchema.safeParse({
      status: resolveAppealStatus,
      officerNote: resolveAppealNote,
    });
    if (!parsed.success) {
      setResolveAppealError(parsed.error.issues[0]?.message ?? 'Enter a valid resolution note.');
      return;
    }
    resolveAppealMutation.mutate({
      appealId: resolveAppealTarget.appeal.id,
      status: parsed.data.status,
      officerNote: parsed.data.officerNote,
    });
  };

  return (
    <div className="space-y-6">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Interview view mode"
            className="seg"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className="inline-flex items-center gap-1.5"
            >
              <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agenda List</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'timeline'}
              onClick={() => setViewMode('timeline')}
              className="inline-flex items-center gap-1.5"
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Date Timeline</span>
            </button>
          </div>
          {can('interview:manage') && (
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setScheduleError(null);
                setScheduleConflicts([]);
                setScheduleForm((prev) => ({
                  ...prev,
                  allowConflictOverride: false,
                  applicationId: prev.applicationId || String(activeApplications[0]?.id ?? ''),
                }));
                setScheduleModalOpen(true);
              }}
            >
              Schedule Round
            </Button>
          )}
        </div>
      ) : (
        <PageHeader
          title="Interview Schedule"
          subtitle={
            user?.role === 'student'
              ? 'Confirm upcoming round slots, review panel instructions, and join virtual meeting rooms.'
              : 'Coordinate candidate interview slots, manage reschedule requests, and record completion.'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Interview view mode"
                className="seg"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === 'list'}
                  onClick={() => setViewMode('list')}
                  className="inline-flex items-center gap-1.5"
                >
                  <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Agenda List</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'timeline'}
                  onClick={() => setViewMode('timeline')}
                  className="inline-flex items-center gap-1.5"
                >
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Date Timeline</span>
                </button>
              </div>
              {can('interview:manage') && (
                <Button
                  variant="primary"
                  leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    setScheduleError(null);
                    setScheduleConflicts([]);
                    setScheduleForm((prev) => ({
                      ...prev,
                      allowConflictOverride: false,
                      applicationId: prev.applicationId || String(activeApplications[0]?.id ?? ''),
                    }));
                    setScheduleModalOpen(true);
                  }}
                >
                  Schedule Round
                </Button>
              )}
            </div>
          }
        />
      )}

      <SurfaceCard padding="sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
          <div className="md:col-span-8">
            <SearchInput
              value={search}
              onChange={setSearch}
              label="Search interviews"
              placeholder="Search company, candidate, round title, or interviewer..."
            />
          </div>
          <div className="md:col-span-4">
            <Select
              label="Round Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Interviews' },
                { value: 'scheduled', label: 'Scheduled' },
                { value: 'confirmed', label: 'Confirmed' },
                { value: 'reschedule_requested', label: 'Reschedule Requested' },
                { value: 'completed', label: 'Completed' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
            />
          </div>
        </div>
        {(search || statusFilter !== 'all') && (
          <div className="mt-3 flex items-center justify-end border-t border-[var(--border)] pt-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                const next = new URLSearchParams(searchParams);
                next.delete('search');
                next.delete('status');
                setSearchParams(next, { replace: true });
              }}
            >
              Reset Filters
            </Button>
          </div>
        )}
      </SurfaceCard>

      {interviewsQuery.isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      ) : interviewsQuery.isError ? (
        <ErrorState
          message={
            interviewsQuery.error instanceof Error
              ? interviewsQuery.error.message
              : 'Unable to load interview schedule'
          }
          onRetry={() => void interviewsQuery.refetch()}
        />
      ) : filteredInterviews.length === 0 ? (
        <EmptyState
          title="No interviews scheduled"
          description={
            user?.role === 'student'
              ? 'Once you are shortlisted by a campus recruiter or the placement cell, your interview slots will appear here.'
              : 'Schedule an interview round for an active applicant to coordinate logistics.'
          }
        />
      ) : viewMode === 'timeline' ? (
        <div className="space-y-6" aria-live="polite">
          {timelineGroups.map((group, idx) => (
            <SurfaceCard key={group.dayLabel} staggerMs={Math.min(idx * 60, 300)} className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">{group.dayLabel}</h2>
                </div>
                <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                  {group.items.length} round(s)
                </span>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {group.items.map((iv) => {
                  const start = new Date(iv.scheduledAt);
                  const end = new Date(start.getTime() + iv.durationMinutes * 60_000);
                  return (
                    <div
                      key={iv.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-28 shrink-0 font-mono text-xs tabular-nums">
                          <p className="font-semibold text-[var(--foreground)]">
                            {format(start, 'HH:mm')} – {format(end, 'HH:mm')}
                          </p>
                          <p className="text-[var(--muted-foreground)]">{iv.durationMinutes} min</p>
                        </div>
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-sm font-semibold text-[var(--foreground)]">
                            {iv.companyName} · Round {iv.roundNumber}: {iv.roundTitle}
                          </p>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {iv.studentName} ({iv.studentDepartment}) · Panel: {iv.interviewerName} ·{' '}
                            {modeLabel(iv.mode)}
                          </p>
                          {user?.role !== 'student' && iv.scorecard && (
                            <p className="font-mono text-[11px] text-[var(--primary)] tabular-nums">
                              Scorecard: Tech {iv.scorecard.technicalScore}/5 · PS{' '}
                              {iv.scorecard.problemSolvingScore}/5 · Comm{' '}
                              {iv.scorecard.communicationScore}/5 ·{' '}
                              {iv.scorecard.overallRecommendation.replace('_', ' ').toUpperCase()}
                            </p>
                          )}
                          {iv.releasedFeedback && (
                            <p className="text-[11px] text-[var(--muted-foreground)]">
                              Prep Focus: {iv.releasedFeedback.releasedTags.join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <StatusBadge status={iv.status} kind="interview" />
                        {can('interview:manage') && iv.status !== 'cancelled' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openAssignSlotModal(iv)}
                            >
                              {iv.status === 'reschedule_requested' ? 'Assign New Slot' : 'Reschedule'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              leftIcon={<ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() => openScorecardModal(iv)}
                            >
                              {iv.scorecard ? 'Edit Scorecard' : 'Scorecard'}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </SurfaceCard>
          ))}
        </div>
      ) : (
        <div className="space-y-4" aria-live="polite">
          {filteredInterviews.map((iv, idx) => {
            const isUrl = iv.locationOrLink.startsWith('http');
            return (
              <SurfaceCard
                key={iv.id}
                tilt
                staggerMs={Math.min(idx * 50, 350)}
                className="space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">
                        Round {iv.roundNumber}
                      </span>
                      <span aria-hidden="true" className="text-[var(--muted-foreground)]">
                        ·
                      </span>
                      <h2 className="text-base font-semibold text-[var(--foreground)]">
                        {iv.companyName} — {iv.roundTitle}
                      </h2>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {iv.roleTitle}
                      {user?.role !== 'student' && (
                        <>
                          {' '}
                          · Candidate:{' '}
                          <span className="font-medium text-[var(--foreground)]">
                            {iv.studentName}
                          </span>{' '}
                          ({iv.studentDepartment})
                        </>
                      )}
                    </p>
                  </div>
                  <StatusBadge status={iv.status} kind="interview" />
                </div>

                <div className="grid grid-cols-1 gap-3 border-y border-[var(--border)] py-3 text-xs sm:grid-cols-4">
                  <div className="flex items-center gap-2 text-[var(--foreground)]">
                    <CalendarClock className="h-4 w-4 text-[var(--muted-foreground)] shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums font-medium">
                      {format(new Date(iv.scheduledAt), 'dd MMM yyyy · HH:mm')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--muted-foreground)]">
                    <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums">{iv.durationMinutes} mins</span>
                  </div>
                  <div className="flex items-center gap-2 text-[var(--muted-foreground)]">
                    {iv.mode === 'virtual' ? (
                      <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{modeLabel(iv.mode)}</span>
                  </div>
                  <div className="text-[var(--muted-foreground)] truncate">
                    Panel: <span className="text-[var(--foreground)] font-medium">{iv.interviewerName}</span>
                  </div>
                </div>

                {user?.role !== 'student' && iv.scorecard && (
                  <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                        <Star className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                        Panel Evaluation Scorecard (Internal) ·{' '}
                        <span className="font-mono uppercase text-[var(--primary)]">
                          {iv.scorecard.overallRecommendation.replace('_', ' ')}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[var(--foreground)]">
                        Tech {iv.scorecard.technicalScore}/5 · PS {iv.scorecard.problemSolvingScore}/5 · Comm{' '}
                        {iv.scorecard.communicationScore}/5
                      </span>
                    </div>
                    <p className="text-[var(--muted-foreground)]">
                      {iv.scorecard.feedbackSummary}{' '}
                      <span className="text-[var(--foreground)] font-medium">
                        — {iv.scorecard.evaluatorName}
                      </span>
                    </p>
                  </div>
                )}

                {iv.releasedFeedback && (
                  <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--foreground)]">
                        Released Preparation Feedback
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                        Released {format(new Date(iv.releasedFeedback.releasedAt), 'dd MMM yyyy')}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[var(--primary)]">
                      Focus Areas: {iv.releasedFeedback.releasedTags.join(' · ')}
                    </p>
                    {iv.releasedFeedback.studentVisibleSummary && (
                      <p className="text-[var(--muted-foreground)]">
                        {iv.releasedFeedback.studentVisibleSummary}
                      </p>
                    )}
                  </div>
                )}

                {iv.appeal && (
                  <div className="rounded-[var(--radius-md)] border border-[var(--border)] px-4 py-3 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--foreground)]">
                        Feedback Review Appeal
                      </span>
                      <Badge
                        tone={
                          iv.appeal.status === 'pending'
                            ? 'warning'
                            : iv.appeal.status === 'resolved_accepted'
                              ? 'success'
                              : 'neutral'
                        }
                        label={iv.appeal.status.replace(/_/g, ' ')}
                      />
                    </div>
                    <p className="text-[var(--muted-foreground)]">Student reason: {iv.appeal.reason}</p>
                    {iv.appeal.officerNote && (
                      <p className="text-[var(--foreground)]">
                        Placement Cell Resolution ({iv.appeal.resolvedByName ?? 'Officer'}):{' '}
                        {iv.appeal.officerNote}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1 text-xs">
                    <div>
                      <span className="text-[var(--muted-foreground)]">Location / Room: </span>
                      {isUrl ? (
                        <a
                          href={iv.locationOrLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[var(--primary)] hover:underline"
                        >
                          {iv.locationOrLink}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="font-medium text-[var(--foreground)]">{iv.locationOrLink}</span>
                      )}
                    </div>
                    {iv.notes && (
                      <p className="text-[var(--muted-foreground)]">Note: {iv.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {iv.status !== 'cancelled' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => downloadInterviewIcs(iv)}
                      >
                        Download .ics
                      </Button>
                    )}
                    {user?.role === 'student' && iv.status === 'scheduled' && (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          isLoading={updateStatusMutation.isPending}
                          leftIcon={<CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() =>
                            updateStatusMutation.mutate({ id: iv.id, status: 'confirmed' })
                          }
                        >
                          Confirm Slot
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={(iv.rescheduleCount ?? 0) >= 1}
                          disabledReason="Reschedule limit used (max 1 request per round)"
                          leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => {
                            setRescheduleTarget(iv);
                            setRescheduleReason('');
                          }}
                        >
                          {(iv.rescheduleCount ?? 0) >= 1
                            ? 'Reschedule Limit Used'
                            : 'Request Reschedule'}
                        </Button>
                        <span className="text-[11px] text-[var(--muted-foreground)]">
                          Max 1 reschedule · &ge; 24h notice
                        </span>
                      </>
                    )}

                    {user?.role === 'student' && iv.releasedFeedback && !iv.appeal && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setAppealTarget(iv);
                          setAppealReason('');
                          setAppealError(null);
                        }}
                      >
                        Appeal Feedback
                      </Button>
                    )}

                    {can('interview:manage') && iv.status !== 'cancelled' && (
                      <>
                        {iv.status !== 'completed' && (
                          <Button
                            variant={iv.status === 'reschedule_requested' ? 'primary' : 'outline'}
                            size="sm"
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => openAssignSlotModal(iv)}
                          >
                            {iv.status === 'reschedule_requested'
                              ? 'Assign New Slot'
                              : 'Reschedule Slot'}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => openScorecardModal(iv)}
                        >
                          {iv.scorecard ? 'Edit Scorecard' : 'Evaluate / Scorecard'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openReleaseFeedbackModal(iv)}
                        >
                          {iv.releasedFeedback ? 'Update Prep Feedback' : 'Release Prep Feedback'}
                        </Button>
                        {isCampusPlacementOfficer(user) && iv.appeal?.status === 'pending' && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setResolveAppealTarget(iv);
                              setResolveAppealStatus('resolved_accepted');
                              setResolveAppealNote('');
                              setResolveAppealError(null);
                            }}
                          >
                            Resolve Appeal
                          </Button>
                        )}
                        {iv.status !== 'completed' && (
                          <>
                            <Button
                              variant="primary"
                              size="sm"
                              isLoading={updateStatusMutation.isPending}
                              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() =>
                                updateStatusMutation.mutate({ id: iv.id, status: 'completed' })
                              }
                            >
                              Mark Completed
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              isLoading={updateStatusMutation.isPending}
                              leftIcon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() =>
                                updateStatusMutation.mutate({ id: iv.id, status: 'cancelled' })
                              }
                            >
                              Cancel
                            </Button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      {/* Reschedule Reason Modal */}
      <ModalDialog
        isOpen={rescheduleTarget !== null}
        onClose={() => setRescheduleTarget(null)}
        title="Request Interview Reschedule"
        description={
          rescheduleTarget
            ? `${rescheduleTarget.companyName} — Round ${rescheduleTarget.roundNumber}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={updateStatusMutation.isPending}
              onClick={() => {
                if (!rescheduleTarget) return;
                updateStatusMutation.mutate({
                  id: rescheduleTarget.id,
                  status: 'reschedule_requested',
                  notes:
                    rescheduleReason.trim() || 'Student requested alternate interview slot',
                });
              }}
            >
              Submit Request
            </Button>
          </>
        }
      >
        <Textarea
          label="Reason & Preferred Time Window"
          required
          value={rescheduleReason}
          onChange={(e) => setRescheduleReason(e.target.value)}
          placeholder="Example: Conflict with university mid-term lab exam; available after 2:30 PM IST."
        />
      </ModalDialog>

      {/* Schedule New Interview Modal */}
      <ModalDialog
        isOpen={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title="Schedule Interview Round"
        description="Assign round timing, panelist details, and campus room or video meeting link."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setScheduleModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={createInterviewMutation.isPending}
              disabled={activeApplications.length === 0}
              onClick={handleCreateInterview}
            >
              Schedule Round
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {scheduleError && (
            <Alert tone="error" title="Schedule Error" description={scheduleError} />
          )}
          {scheduleConflicts.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[var(--warning)] bg-[var(--warning)]/10 p-3 space-y-2 text-xs">
              <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                <AlertTriangle className="h-4 w-4 text-[var(--warning)]" aria-hidden="true" />
                Overlapping Interview Slot Detected
              </p>
              <ul className="space-y-1 text-[var(--muted-foreground)]">
                {scheduleConflicts.map((c) => (
                  <li key={`${c.interviewId}-${c.conflictType}`}>
                    {c.conflictType === 'student' ? 'Candidate' : 'Panelist'} conflict:{' '}
                    {c.companyName} ({c.studentName} · {c.interviewerName}) at{' '}
                    <span className="font-mono">
                      {format(new Date(c.scheduledAt), 'dd MMM, HH:mm')}
                    </span>
                  </li>
                ))}
              </ul>
              <Checkbox
                label="Override overlap conflict and schedule anyway"
                checked={scheduleForm.allowConflictOverride}
                onChange={(checked) =>
                  setScheduleForm((p) => ({ ...p, allowConflictOverride: checked }))
                }
              />
            </div>
          )}
          {activeApplications.length === 0 ? (
            <Alert
              tone="warning"
              title="No active applications available"
              description="There are currently no open candidate applications eligible for scheduling."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Select
                  label="Candidate Application"
                  value={scheduleForm.applicationId || String(activeApplications[0]?.id ?? '')}
                  onChange={(e) =>
                    setScheduleForm((p) => ({ ...p, applicationId: e.target.value }))
                  }
                  options={activeApplications.map((app) => ({
                    value: String(app.id),
                    label: `${app.studentName} — ${app.companyName} (${app.roleTitle}) [${app.status}]`,
                  }))}
                />
              </div>
              <Input
                label="Round Number"
                type="number"
                min="1"
                required
                value={scheduleForm.roundNumber}
                onChange={(e) => setScheduleForm((p) => ({ ...p, roundNumber: e.target.value }))}
              />
              <Input
                label="Round Title"
                required
                value={scheduleForm.roundTitle}
                onChange={(e) => setScheduleForm((p) => ({ ...p, roundTitle: e.target.value }))}
              />
              <Input
                label="Date & Time"
                type="datetime-local"
                required
                value={scheduleForm.scheduledAt}
                onChange={(e) => setScheduleForm((p) => ({ ...p, scheduledAt: e.target.value }))}
              />
              <Input
                label="Duration (Minutes)"
                type="number"
                min="15"
                required
                value={scheduleForm.durationMinutes}
                onChange={(e) =>
                  setScheduleForm((p) => ({ ...p, durationMinutes: e.target.value }))
                }
              />
              <Select
                label="Interview Mode"
                value={scheduleForm.mode}
                onChange={(e) =>
                  setScheduleForm((p) => ({ ...p, mode: e.target.value as InterviewMode }))
                }
                options={INTERVIEW_MODES.map((m) => ({
                  value: m,
                  label: modeLabel(m),
                }))}
              />
              <Input
                label="Interviewer / Panel"
                required
                value={scheduleForm.interviewerName}
                onChange={(e) =>
                  setScheduleForm((p) => ({ ...p, interviewerName: e.target.value }))
                }
              />
              <div className="sm:col-span-2">
                <Input
                  label="Campus Room or Meeting URL"
                  required
                  value={scheduleForm.locationOrLink}
                  onChange={(e) =>
                    setScheduleForm((p) => ({ ...p, locationOrLink: e.target.value }))
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <Textarea
                  label="Instructions for Candidate"
                  value={scheduleForm.notes}
                  onChange={(e) => setScheduleForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Carry institute ID card or join 10 minutes early with shared coding pad ready."
                />
              </div>
            </div>
          )}
        </div>
      </ModalDialog>

      {/* Assign New Slot / Resolve Reschedule Modal */}
      <ModalDialog
        isOpen={assignSlotTarget !== null}
        onClose={() => setAssignSlotTarget(null)}
        title={
          assignSlotTarget?.status === 'reschedule_requested'
            ? 'Assign New Interview Slot'
            : 'Update Interview Slot Timing'
        }
        description={
          assignSlotTarget
            ? `${assignSlotTarget.companyName} — Round ${assignSlotTarget.roundNumber} (${assignSlotTarget.studentName})`
            : undefined
        }
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setAssignSlotTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={updateStatusMutation.isPending}
              onClick={handleAssignSlotSubmit}
            >
              Confirm &amp; Notify Candidate
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {assignError && <Alert tone="error" title="Slot Assignment Error" description={assignError} />}
          {assignConflicts.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[var(--warning)] bg-[var(--warning)]/10 p-3 space-y-2 text-xs">
              <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                <AlertTriangle className="h-4 w-4 text-[var(--warning)]" aria-hidden="true" />
                Overlapping Slot Detected
              </p>
              <ul className="space-y-1 text-[var(--muted-foreground)]">
                {assignConflicts.map((c) => (
                  <li key={`${c.interviewId}-${c.conflictType}`}>
                    {c.conflictType === 'student' ? 'Candidate' : 'Panelist'} conflict:{' '}
                    {c.companyName} ({c.studentName} · {c.interviewerName}) at{' '}
                    <span className="font-mono">
                      {format(new Date(c.scheduledAt), 'dd MMM, HH:mm')}
                    </span>
                  </li>
                ))}
              </ul>
              <Checkbox
                label="Override overlap conflict and assign this slot anyway"
                checked={assignForm.allowConflictOverride}
                onChange={(checked) =>
                  setAssignForm((p) => ({ ...p, allowConflictOverride: checked }))
                }
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="New Date & Time"
              type="datetime-local"
              required
              value={assignForm.scheduledAt}
              onChange={(e) => setAssignForm((p) => ({ ...p, scheduledAt: e.target.value }))}
            />
            <Input
              label="Duration (Minutes)"
              type="number"
              min="15"
              required
              value={assignForm.durationMinutes}
              onChange={(e) => setAssignForm((p) => ({ ...p, durationMinutes: e.target.value }))}
            />
            <Select
              label="Interview Mode"
              value={assignForm.mode}
              onChange={(e) =>
                setAssignForm((p) => ({ ...p, mode: e.target.value as InterviewMode }))
              }
              options={INTERVIEW_MODES.map((m) => ({
                value: m,
                label: modeLabel(m),
              }))}
            />
            <Input
              label="Interviewer / Panel"
              required
              value={assignForm.interviewerName}
              onChange={(e) => setAssignForm((p) => ({ ...p, interviewerName: e.target.value }))}
            />
            <div className="sm:col-span-2">
              <Input
                label="Campus Room or Meeting URL"
                required
                value={assignForm.locationOrLink}
                onChange={(e) => setAssignForm((p) => ({ ...p, locationOrLink: e.target.value }))}
              />
            </div>
            <div className="sm:col-span-2">
              <Textarea
                label="Coordinator / Panel Notes"
                value={assignForm.notes}
                onChange={(e) => setAssignForm((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Structured Evaluation Scorecard Modal */}
      <ModalDialog
        isOpen={scorecardTarget !== null}
        onClose={() => setScorecardTarget(null)}
        title="Interview Evaluation Scorecard"
        description={
          scorecardTarget
            ? `${scorecardTarget.studentName} · ${scorecardTarget.companyName} (Round ${scorecardTarget.roundNumber})`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setScorecardTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={saveScorecardMutation.isPending}
              onClick={handleScorecardSubmit}
            >
              Save Evaluation
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {scorecardError && (
            <Alert tone="error" title="Scorecard Error" description={scorecardError} />
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select
              label="Technical (1–5)"
              value={scorecardForm.technicalScore}
              onChange={(e) =>
                setScorecardForm((p) => ({ ...p, technicalScore: e.target.value }))
              }
              options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} / 5` }))}
            />
            <Select
              label="Problem Solving (1–5)"
              value={scorecardForm.problemSolvingScore}
              onChange={(e) =>
                setScorecardForm((p) => ({ ...p, problemSolvingScore: e.target.value }))
              }
              options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} / 5` }))}
            />
            <Select
              label="Communication (1–5)"
              value={scorecardForm.communicationScore}
              onChange={(e) =>
                setScorecardForm((p) => ({ ...p, communicationScore: e.target.value }))
              }
              options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} / 5` }))}
            />
          </div>
          <Select
            label="Overall Recommendation"
            value={scorecardForm.overallRecommendation}
            onChange={(e) =>
              setScorecardForm((p) => ({
                ...p,
                overallRecommendation: e.target.value as ScorecardRecommendation,
              }))
            }
            options={SCORECARD_RECOMMENDATIONS.map((r) => ({
              value: r,
              label: r.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            }))}
          />
          <Textarea
            label="Structured Evaluation Summary"
            required
            rows={4}
            value={scorecardForm.feedbackSummary}
            onChange={(e) =>
              setScorecardForm((p) => ({ ...p, feedbackSummary: e.target.value }))
            }
            placeholder="Summarize coding depth, system design tradeoffs, edge-case rigor, and communication clarity..."
          />
          <Switch
            label="Mark interview round as Completed"
            checked={scorecardForm.markCompleted}
            onChange={(checked) =>
              setScorecardForm((p) => ({ ...p, markCompleted: checked }))
            }
          />
        </div>
      </ModalDialog>

      {/* Release Student-Visible Prep Feedback Modal */}
      <ModalDialog
        isOpen={releaseTarget !== null}
        onClose={() => setReleaseTarget(null)}
        title="Release Student Preparation Feedback"
        description={
          releaseTarget
            ? `${releaseTarget.studentName} · ${releaseTarget.companyName} (Round ${releaseTarget.roundNumber})`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setReleaseTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={releaseFeedbackMutation.isPending}
              onClick={handleReleaseFeedbackSubmit}
            >
              Release to Student &amp; Roadmap
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {releaseError && (
            <Alert tone="error" title="Feedback Validation Error" description={releaseError} />
          )}
          <Input
            label="Skill Focus Tags (comma-separated)"
            required
            value={releaseTagsInput}
            onChange={(e) => setReleaseTagsInput(e.target.value)}
            placeholder="System Design, SQL Indexing, Dynamic Programming"
            hint="These tags feed directly into the student's Placement Roadmap gap analyzer without exposing panel scores."
          />
          <Textarea
            label="Student-Visible Preparation Summary"
            required
            rows={4}
            value={releaseSummaryInput}
            onChange={(e) => setReleaseSummaryInput(e.target.value)}
            placeholder="Constructive guidance on areas to strengthen for upcoming rounds..."
          />
        </div>
      </ModalDialog>

      {/* Student Feedback Appeal Modal */}
      <ModalDialog
        isOpen={appealTarget !== null}
        onClose={() => setAppealTarget(null)}
        title="Appeal Released Interview Feedback"
        description={
          appealTarget
            ? `${appealTarget.companyName} — Round ${appealTarget.roundNumber}`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setAppealTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={createAppealMutation.isPending}
              onClick={handleAppealSubmit}
            >
              Submit Appeal
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {appealError && (
            <Alert tone="error" title="Appeal Error" description={appealError} />
          )}
          <Textarea
            label="Reason for Placement Cell Review"
            required
            rows={4}
            value={appealReason}
            onChange={(e) => setAppealReason(e.target.value)}
            placeholder="Describe which technical topic or round clarification should be reviewed by the Placement Cell..."
          />
        </div>
      </ModalDialog>

      {/* Officer Resolve Appeal Modal */}
      <ModalDialog
        isOpen={resolveAppealTarget !== null}
        onClose={() => setResolveAppealTarget(null)}
        title="Resolve Feedback Appeal"
        description={
          resolveAppealTarget
            ? `${resolveAppealTarget.studentName} · ${resolveAppealTarget.companyName} (Round ${resolveAppealTarget.roundNumber})`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setResolveAppealTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={resolveAppealMutation.isPending}
              onClick={handleResolveAppealSubmit}
            >
              Record Resolution
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {resolveAppealError && (
            <Alert tone="error" title="Resolution Error" description={resolveAppealError} />
          )}
          {resolveAppealTarget?.appeal && (
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--foreground)]">
              <span className="font-semibold">Student Appeal: </span>
              {resolveAppealTarget.appeal.reason}
            </div>
          )}
          <Select
            label="Resolution Decision"
            value={resolveAppealStatus}
            onChange={(e) =>
              setResolveAppealStatus(
                e.target.value as 'resolved_accepted' | 'resolved_dismissed',
              )
            }
            options={[
              { value: 'resolved_accepted', label: 'Accept Appeal & Update Guidance' },
              { value: 'resolved_dismissed', label: 'Dismiss Appeal (Feedback Stands)' },
            ]}
          />
          <Textarea
            label="Placement Cell Resolution Note"
            required
            rows={3}
            value={resolveAppealNote}
            onChange={(e) => setResolveAppealNote(e.target.value)}
            placeholder="Summarize review with interviewer/panel and outcome for student..."
          />
        </div>
      </ModalDialog>
    </div>
  );
}
