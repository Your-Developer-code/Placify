import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Award, CalendarClock, Download, Layers, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  APPLICATION_STATUSES,
  CAMPUS_DEPARTMENTS,
  INTERVIEW_MODES,
  bulkIssueOffersSchema,
  bulkScheduleInterviewsSchema,
  bulkUpdateApplicationsSchema,
  createInterviewSchema,
  createOfferSchema,
  type ApplicationRecord,
  type ApplicationStatus,
  type BulkOperationResult,
  type InterviewMode,
  type InterviewRecord,
  type OfferRecord,
  type PaginatedResponse,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.ts';
import { ApiClientError, apiRequest, getInMemoryAuthToken } from '../lib/api-client.ts';
import { formatLpa } from '../lib/format-inr.ts';
import { formatCleanNotes } from '../lib/format-provenance.ts';
import {
  ConfirmationModal,
  DataTable,
  DriveHrRosterModal,
  FloatingSelectionDock,
  ModalDialog,
  PaginationBar,
  SlideOverDrawer,
  StatusBadge,
  Stepper,
  TimelineFeed,
  useToast,
  type DataColumn,
} from '../components/composites/index.ts';
import {
  Alert,
  Button,
  Divider,
  ErrorState,
  Input,
  Select,
  SurfaceCard,
  Text,
  Textarea,
} from '../components/primitives/index.ts';
import { DataTableDirectoryTemplate } from '../components/templates/index.ts';

const STAGE_STEPS = [
  { id: 'submitted', label: 'Submitted' },
  { id: 'under_review', label: 'Review' },
  { id: 'shortlisted', label: 'Shortlisted' },
  { id: 'interviewing', label: 'Interviewing' },
  { id: 'offer_extended', label: 'Offer' },
  { id: 'accepted', label: 'Accepted' },
];

function getStageStepIndex(status: ApplicationStatus): number {
  const idx = STAGE_STEPS.findIndex((s) => s.id === status);
  return idx >= 0 ? idx : 0;
}

export function ApplicationsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();
  const queryClient = useQueryClient();

  const initialDriveId = searchParams.get('driveId') ?? '';
  const [driveIdFilter, setDriveIdFilter] = useState(initialDriveId);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 220);
  const [statusFilter, setStatusFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const driveParam = searchParams.get('driveId');
    if (driveParam !== null) {
      setDriveIdFilter(driveParam);
      setPage(1);
    }
    const statusParam = searchParams.get('status');
    if (
      statusParam === 'all' ||
      (statusParam && (APPLICATION_STATUSES as readonly string[]).includes(statusParam))
    ) {
      setStatusFilter(statusParam);
      setPage(1);
    }
    const deptParam = searchParams.get('department');
    if (deptParam !== null) {
      setDepartmentFilter(deptParam);
      setPage(1);
    }
    const searchParam = searchParams.get('search');
    if (searchParam !== null) {
      setSearch(searchParam);
      setPage(1);
    }
  }, [searchParams]);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [hrRosterDriveId, setHrRosterDriveId] = useState<number | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());
  const [batchResult, setBatchResult] = useState<BulkOperationResult | null>(null);

  const [bulkStageModalOpen, setBulkStageModalOpen] = useState(false);
  const [bulkNextStatus, setBulkNextStatus] = useState<ApplicationStatus>('shortlisted');
  const [bulkStageNotes, setBulkStageNotes] = useState('');
  const [bulkOverrideNote, setBulkOverrideNote] = useState('');
  const [bulkStageError, setBulkStageError] = useState<string | null>(null);

  const [bulkInterviewModalOpen, setBulkInterviewModalOpen] = useState(false);
  const [bulkInterviewForm, setBulkInterviewForm] = useState({
    roundNumber: '2',
    roundTitle: 'Technical & System Design Panel',
    firstSlotAt: '2027-02-16T10:00',
    durationMinutes: '45',
    gapMinutes: '15',
    mode: 'virtual' as InterviewMode,
    locationOrLink: 'https://meet.placify.edu.in/campus-panel',
    interviewerName: 'Campus Hiring Panel',
    notes: '',
  });
  const [bulkInterviewError, setBulkInterviewError] = useState<string | null>(null);

  const [bulkOfferModalOpen, setBulkOfferModalOpen] = useState(false);
  const [bulkOfferPackage, setBulkOfferPackage] = useState('1600000');
  const [bulkOfferLocation, setBulkOfferLocation] = useState('Bengaluru, Karnataka');
  const [bulkOfferDate, setBulkOfferDate] = useState('2027-07-01');
  const [bulkOfferError, setBulkOfferError] = useState<string | null>(null);

  const [selectedApp, setSelectedApp] = useState<ApplicationRecord | null>(null);
  const [nextStatus, setNextStatus] = useState<ApplicationStatus>('shortlisted');
  const [staffNotes, setStaffNotes] = useState('');
  const [withdrawTarget, setWithdrawTarget] = useState<ApplicationRecord | null>(null);

  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [offerPackage, setOfferPackage] = useState('1800000');
  const [offerLocation, setOfferLocation] = useState('Bengaluru, Karnataka');
  const [offerDate, setOfferDate] = useState('2027-07-01');
  const [offerError, setOfferError] = useState<string | null>(null);

  const [interviewModalOpen, setInterviewModalOpen] = useState(false);
  const [interviewForm, setInterviewForm] = useState({
    roundNumber: '2',
    roundTitle: 'Technical & System Design Panel',
    scheduledAt: '2027-02-14T10:30',
    durationMinutes: '60',
    mode: 'virtual' as InterviewMode,
    locationOrLink: 'https://meet.placify.edu.in/panel-room-1',
    interviewerName: 'Campus Hiring Panel',
    notes: '',
    allowConflictOverride: false,
  });
  const [interviewError, setInterviewError] = useState<string | null>(null);
  const [interviewConflictPrompt, setInterviewConflictPrompt] = useState(false);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: '8',
  });
  if (statusFilter !== 'all') {
    queryParams.set('status', statusFilter);
  }
  if (departmentFilter !== 'all') {
    queryParams.set('department', departmentFilter);
  }
  if (driveIdFilter && Number(driveIdFilter) > 0) {
    queryParams.set('driveId', driveIdFilter);
  }
  if (debouncedSearch.trim().length > 0) {
    queryParams.set('search', debouncedSearch.trim());
  }

  const appsQuery = useQuery({
    queryKey: [
      'applications',
      page,
      statusFilter,
      departmentFilter,
      driveIdFilter,
      debouncedSearch,
      user?.uid,
    ],
    queryFn: () =>
      apiRequest<PaginatedResponse<ApplicationRecord>>(`/api/applications?${queryParams.toString()}`),
    placeholderData: keepPreviousData,
  });

  const appInterviewsQuery = useQuery({
    queryKey: ['application-interviews', selectedApp?.id, user?.uid],
    queryFn: () =>
      apiRequest<{ items: InterviewRecord[] }>(
        `/api/interviews?applicationId=${selectedApp!.id}`,
      ),
    enabled: selectedApp !== null,
  });

  const canBulkManage = can('application:bulk_manage');
  const canBulkOffer = can('offer:bulk_issue');

  const selectedNumericIds = useMemo(
    () => Array.from(selectedIds).map((id) => Number(id)).filter((n) => Number.isInteger(n) && n > 0),
    [selectedIds],
  );

  const selectedRowsPreview = useMemo(() => {
    const items = appsQuery.data?.items ?? [];
    const map = new Map(items.map((item) => [item.id, item]));
    return selectedNumericIds.map((id) => map.get(id)).filter((x): x is ApplicationRecord => Boolean(x));
  }, [appsQuery.data?.items, selectedNumericIds]);

  const staggeredSlotPreview = useMemo(() => {
    const base = new Date(bulkInterviewForm.firstSlotAt);
    if (Number.isNaN(base.getTime())) return [];
    const duration = Math.max(15, Number(bulkInterviewForm.durationMinutes) || 45);
    const gap = Math.max(0, Number(bulkInterviewForm.gapMinutes) || 0);
    const stepMs = (duration + gap) * 60_000;
    return selectedNumericIds.slice(0, 6).map((id, index) => {
      const row = selectedRowsPreview.find((r) => r.id === id);
      const slot = new Date(base.getTime() + index * stepMs);
      return {
        id,
        label: row ? `${row.studentName} (${row.companyName})` : `Application #${id}`,
        slotLabel: format(slot, 'dd MMM · hh:mm a'),
      };
    });
  }, [
    bulkInterviewForm.firstSlotAt,
    bulkInterviewForm.durationMinutes,
    bulkInterviewForm.gapMinutes,
    selectedNumericIds,
    selectedRowsPreview,
  ]);

  const invalidateAfterBatch = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['applications'] }),
      queryClient.invalidateQueries({ queryKey: ['interviews'] }),
      queryClient.invalidateQueries({ queryKey: ['offers'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
    ]);
  };

  const updateStatusMutation = useMutation({
    mutationFn: (payload: { id: number; status: ApplicationStatus; staffNotes?: string }) =>
      apiRequest<ApplicationRecord>(`/api/applications/${payload.id}`, {
        method: 'PATCH',
        body: { status: payload.status, staffNotes: payload.staffNotes },
      }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['applications'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setSelectedApp(updated);
      announce(`Updated application for ${updated.studentName} to ${updated.status}`);
      pushToast({
        tone: 'success',
        title: 'Application Stage Updated',
        description: `${updated.studentName} moved to ${updated.status.replace(/_/g, ' ')}.`,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Update Failed',
        description: err instanceof Error ? err.message : 'Unable to update application status',
      });
    },
  });

  const bulkStatusMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<BulkOperationResult>('/api/applications/bulk-status', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (res) => {
      setBulkStageModalOpen(false);
      setBulkStageError(null);
      setSelectedIds(new Set());
      setBatchResult(res);
      await invalidateAfterBatch();
      announce(res.summary);
      pushToast({
        tone: res.succeededCount > 0 ? 'success' : 'warning',
        title: 'Batch Stage Transition Complete',
        description: res.summary,
      });
    },
    onError: (err: unknown) => {
      setBulkStageError(err instanceof Error ? err.message : 'Bulk status update failed');
    },
  });

  const bulkInterviewMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<BulkOperationResult>('/api/interviews/bulk-schedule', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (res) => {
      setBulkInterviewModalOpen(false);
      setBulkInterviewError(null);
      setSelectedIds(new Set());
      setBatchResult(res);
      await invalidateAfterBatch();
      announce(res.summary);
      pushToast({
        tone: res.succeededCount > 0 ? 'success' : 'warning',
        title: 'Staggered Interviews Scheduled',
        description: res.summary,
      });
    },
    onError: (err: unknown) => {
      setBulkInterviewError(err instanceof Error ? err.message : 'Bulk interview scheduling failed');
    },
  });

  const bulkOfferMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<BulkOperationResult>('/api/offers/bulk-issue', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (res) => {
      setBulkOfferModalOpen(false);
      setBulkOfferError(null);
      setSelectedIds(new Set());
      setBatchResult(res);
      await invalidateAfterBatch();
      announce(res.summary);
      pushToast({
        tone: res.succeededCount > 0 ? 'success' : 'warning',
        title: 'Batch Offers Processed',
        description: res.summary,
      });
    },
    onError: (err: unknown) => {
      setBulkOfferError(err instanceof Error ? err.message : 'Bulk offer issuance failed');
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest<{ withdrawn: boolean; id: number }>(`/api/applications/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['applications'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setWithdrawTarget(null);
      setSelectedApp(null);
      announce('Application withdrawn');
      pushToast({
        tone: 'info',
        title: 'Application Withdrawn',
        description: 'Your application has been withdrawn from the placement drive.',
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Withdrawal Failed',
        description: err instanceof Error ? err.message : 'Unable to withdraw application',
      });
    },
  });

  const issueOfferMutation = useMutation({
    mutationFn: (payload: {
      applicationId: number;
      packageAmount: number;
      joiningDate: string;
      location: string;
    }) =>
      apiRequest<OfferRecord>('/api/offers', {
        method: 'POST',
        body: { ...payload, currency: 'INR' },
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['applications'] });
      await queryClient.invalidateQueries({ queryKey: ['offers'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setOfferModalOpen(false);
      setSelectedApp(null);
      setOfferError(null);
      announce(`Offer issued to ${created.studentName}`);
      pushToast({
        tone: 'success',
        title: 'Formal Offer Issued',
        description: `${created.companyName} offer sent to ${created.studentName}.`,
      });
    },
    onError: (err: unknown) => {
      setOfferError(err instanceof Error ? err.message : 'Unable to issue offer');
    },
  });

  const scheduleInterviewMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<InterviewRecord>('/api/interviews', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['applications'] });
      await queryClient.invalidateQueries({ queryKey: ['application-interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['interviews'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setInterviewModalOpen(false);
      setInterviewError(null);
      setInterviewConflictPrompt(false);
      pushToast({
        tone: 'success',
        title: 'Interview Round Scheduled',
        description: `Round ${created.roundNumber} booked for ${created.studentName}.`,
      });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        setInterviewConflictPrompt(true);
      }
      setInterviewError(err instanceof Error ? err.message : 'Unable to schedule interview');
    },
  });

  const handleExportCsv = async (onlySelectedIds?: number[]): Promise<void> => {
    setIsExportingCsv(true);
    try {
      const exportParams = new URLSearchParams();
      if (onlySelectedIds && onlySelectedIds.length > 0) {
        exportParams.set('ids', onlySelectedIds.join(','));
      } else {
        if (statusFilter !== 'all') exportParams.set('status', statusFilter);
        if (departmentFilter !== 'all') exportParams.set('department', departmentFilter);
      }
      const token = getInMemoryAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`/api/applications/export.csv?${exportParams.toString()}`, {
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        throw new Error('Failed to export CSV');
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download =
        onlySelectedIds && onlySelectedIds.length > 0
          ? 'placify-selected-applications.csv'
          : 'placify-applications.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      pushToast({
        tone: 'success',
        title: 'CSV Export Ready',
        description:
          onlySelectedIds && onlySelectedIds.length > 0
            ? `Exported ${onlySelectedIds.length} selected application(s).`
            : 'Downloaded filtered applications dataset.',
      });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Export Failed',
        description: err instanceof Error ? err.message : 'Unable to export CSV',
      });
    } finally {
      setIsExportingCsv(false);
    }
  };

  const columns: DataColumn<ApplicationRecord>[] = [
    ...(user?.role !== 'student'
      ? [
          {
            key: 'studentName',
            header: 'Candidate',
            sortable: true,
            sortValue: (row: ApplicationRecord) => row.studentName,
            mobilePriority: 'primary' as const,
            render: (row: ApplicationRecord) => (
              <div>
                <p className="font-semibold text-[var(--foreground)]">{row.studentName}</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {row.studentDepartment} · CGPA {row.studentCgpa.toFixed(2)}
                </p>
              </div>
            ),
          },
        ]
      : []),
    {
      key: 'companyName',
      header: 'Employer & Role',
      sortable: true,
      sortValue: (row) => row.companyName,
      mobilePriority: 'primary',
      render: (row) => (
        <div>
          <p className="font-semibold text-[var(--foreground)]">{row.companyName}</p>
          <p className="text-xs text-[var(--muted-foreground)]">{row.roleTitle}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (row) => row.status,
      mobilePriority: 'primary',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'appliedAt',
      header: 'Applied On',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.appliedAt,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
          {format(new Date(row.appliedAt), 'dd MMM yyyy')}
        </span>
      ),
    },
  ];

  const handleOpenDrawer = (row: ApplicationRecord): void => {
    setSelectedApp(row);
    setNextStatus(row.status);
    setStaffNotes(row.staffNotes ?? '');
  };

  const handleIssueOffer = (): void => {
    if (!selectedApp) return;
    const parsed = createOfferSchema.safeParse({
      applicationId: selectedApp.id,
      packageAmount: Number(offerPackage),
      currency: 'INR',
      joiningDate: new Date(offerDate).toISOString(),
      location: offerLocation.trim(),
    });
    if (!parsed.success) {
      setOfferError(parsed.error.issues[0]?.message ?? 'Invalid offer details');
      return;
    }
    issueOfferMutation.mutate(parsed.data);
  };

  const handleScheduleInterview = (): void => {
    if (!selectedApp) return;
    const parsed = createInterviewSchema.safeParse({
      applicationId: selectedApp.id,
      roundNumber: Number(interviewForm.roundNumber),
      roundTitle: interviewForm.roundTitle.trim(),
      scheduledAt: new Date(interviewForm.scheduledAt).toISOString(),
      durationMinutes: Number(interviewForm.durationMinutes),
      mode: interviewForm.mode,
      locationOrLink: interviewForm.locationOrLink.trim(),
      interviewerName: interviewForm.interviewerName.trim(),
      notes: interviewForm.notes.trim() || undefined,
      allowConflictOverride: interviewForm.allowConflictOverride,
    });
    if (!parsed.success) {
      setInterviewError(parsed.error.issues[0]?.message ?? 'Review interview details');
      return;
    }
    scheduleInterviewMutation.mutate(parsed.data);
  };

  const handleBulkStageSubmit = (targetStatus?: ApplicationStatus): void => {
    const parsed = bulkUpdateApplicationsSchema.safeParse({
      applicationIds: selectedNumericIds,
      status: targetStatus ?? bulkNextStatus,
      staffNotes: bulkStageNotes.trim() || undefined,
      overrideNote: bulkOverrideNote.trim() || undefined,
    });
    if (!parsed.success) {
      setBulkStageError(parsed.error.issues[0]?.message ?? 'Review batch stage inputs');
      return;
    }
    bulkStatusMutation.mutate(parsed.data);
  };

  const handleBulkInterviewSubmit = (): void => {
    const parsed = bulkScheduleInterviewsSchema.safeParse({
      applicationIds: selectedNumericIds,
      roundNumber: Number(bulkInterviewForm.roundNumber),
      roundTitle: bulkInterviewForm.roundTitle.trim(),
      firstSlotAt: new Date(bulkInterviewForm.firstSlotAt).toISOString(),
      durationMinutes: Number(bulkInterviewForm.durationMinutes),
      gapMinutes: Number(bulkInterviewForm.gapMinutes),
      mode: bulkInterviewForm.mode,
      locationOrLink: bulkInterviewForm.locationOrLink.trim(),
      interviewerName: bulkInterviewForm.interviewerName.trim(),
      notes: bulkInterviewForm.notes.trim() || undefined,
    });
    if (!parsed.success) {
      setBulkInterviewError(parsed.error.issues[0]?.message ?? 'Review staggered schedule inputs');
      return;
    }
    bulkInterviewMutation.mutate(parsed.data);
  };

  const handleBulkOfferSubmit = (): void => {
    const parsed = bulkIssueOffersSchema.safeParse({
      applicationIds: selectedNumericIds,
      packageAmount: Number(bulkOfferPackage),
      currency: 'INR',
      joiningDate: new Date(bulkOfferDate).toISOString(),
      location: bulkOfferLocation.trim(),
    });
    if (!parsed.success) {
      setBulkOfferError(parsed.error.issues[0]?.message ?? 'Review batch offer inputs');
      return;
    }
    bulkOfferMutation.mutate(parsed.data);
  };

  return (
    <>
      <DataTableDirectoryTemplate
        hideHeader={embedded}
        eyebrow="Pipeline Tracker"
        title="Placement Applications"
        subtitle={
          user?.role === 'student'
            ? 'Track application progress stages, reviewer notes, and manage active submissions.'
            : user?.assignedDepartment
              ? `Scoped to ${user.assignedDepartment} candidates · Review stages, run bulk actions, or export CSV.`
              : 'Filter candidate submissions by department and stage, run batch actions, and extend INR offers.'
        }
        headerAction={
          <div className="flex flex-wrap gap-2">
            {can('csv:export') && (
              <Button
                variant="outline"
                isLoading={isExportingCsv}
                leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void handleExportCsv()}
              >
                Export CSV
              </Button>
            )}
            {user?.role === 'student' && (
              <Button variant="primary" onClick={() => navigate('/drives')}>
                Apply to New Drive
              </Button>
            )}
          </div>
        }
        toolbar={
          <div className="space-y-3">
            {driveIdFilter && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2 text-xs">
                <span className="font-medium text-[var(--foreground)]">
                  Showing applicants for Placement Drive <span className="font-mono">#{driveIdFilter}</span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {can('roster:signoff') && Number(driveIdFilter) > 0 && (
                    <Button
                      size="sm"
                      variant="primary"
                      leftIcon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => setHrRosterDriveId(Number(driveIdFilter))}
                    >
                      HR Roster Sign-Off &amp; Export
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setDriveIdFilter('');
                      setPage(1);
                      const next = new URLSearchParams(searchParams);
                      next.delete('driveId');
                      setSearchParams(next);
                    }}
                  >
                    Clear Drive Filter
                  </Button>
                </div>
              </div>
            )}
            <SurfaceCard staggerMs={40}>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div
                  className={
                    user?.role !== 'student' && !user?.assignedDepartment
                      ? 'md:col-span-6'
                      : 'md:col-span-8'
                  }
                >
                  <Input
                    label="Search Applications"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Candidate name, employer, or role title..."
                  />
                </div>
                <div
                  className={
                    user?.role !== 'student' && !user?.assignedDepartment
                      ? 'md:col-span-3'
                      : 'md:col-span-4'
                  }
                >
                  <Select
                    label="Stage"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(1);
                    }}
                    options={[
                      { value: 'all', label: 'All Stages' },
                      { value: 'submitted', label: 'Submitted' },
                      { value: 'under_review', label: 'Under Review' },
                      { value: 'shortlisted', label: 'Shortlisted' },
                      { value: 'interviewing', label: 'Interviewing' },
                      { value: 'offer_extended', label: 'Offer Extended' },
                      { value: 'accepted', label: 'Accepted' },
                    ]}
                  />
                </div>
                {user?.role !== 'student' && !user?.assignedDepartment && (
                  <div className="md:col-span-3">
                    <Select
                      label="Department"
                      value={departmentFilter}
                      onChange={(e) => {
                        setDepartmentFilter(e.target.value);
                        setPage(1);
                      }}
                      options={[
                        { value: 'all', label: 'All Departments' },
                        ...CAMPUS_DEPARTMENTS.map((dept) => ({ value: dept, label: dept })),
                        ...(departmentFilter !== 'all' &&
                        !(CAMPUS_DEPARTMENTS as readonly string[]).includes(departmentFilter)
                          ? [{ value: departmentFilter, label: departmentFilter }]
                          : []),
                      ]}
                    />
                  </div>
                )}
              </div>
              {(search || statusFilter !== 'all' || departmentFilter !== 'all' || driveIdFilter) && (
                <div className="mt-3 flex items-center justify-end border-t border-[var(--border)] pt-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearch('');
                      setStatusFilter('all');
                      setDepartmentFilter('all');
                      setDriveIdFilter('');
                      setPage(1);
                      const next = new URLSearchParams(searchParams);
                      for (const key of ['search', 'status', 'department', 'driveId']) {
                        next.delete(key);
                      }
                      setSearchParams(next, { replace: true });
                    }}
                  >
                    Reset Filters
                  </Button>
                </div>
              )}
            </SurfaceCard>
          </div>
        }
        table={
          appsQuery.isError ? (
            <ErrorState
              message={
                appsQuery.error instanceof Error
                  ? appsQuery.error.message
                  : 'Unable to fetch applications'
              }
              onRetry={() => void appsQuery.refetch()}
            />
          ) : (
            <DataTable
              caption="Placement applications directory"
              rows={appsQuery.data?.items ?? []}
              columns={columns}
              getRowKey={(row) => row.id}
              selectable={canBulkManage}
              selectedKeys={selectedIds}
              onSelectionChange={setSelectedIds}
              isRowSelectable={(row) => row.status !== 'withdrawn'}
              isLoading={appsQuery.isLoading}
              onRowClick={handleOpenDrawer}
              emptyTitle="No applications match this filter"
              emptyDescription="Applications submitted to campus drives will appear here."
              emptyActionLabel={user?.role === 'student' ? 'Explore Open Drives' : undefined}
              onEmptyAction={user?.role === 'student' ? () => navigate('/drives') : undefined}
            />
          )
        }
        pagination={
          appsQuery.data ? (
            <PaginationBar
              page={appsQuery.data.page}
              totalPages={appsQuery.data.totalPages}
              totalItems={appsQuery.data.total}
              onPageChange={setPage}
            />
          ) : undefined
        }
      />

      {canBulkManage && (
        <FloatingSelectionDock
          selectedCount={selectedNumericIds.length}
          itemLabel="application(s)"
          onClear={() => setSelectedIds(new Set())}
          actions={
            <>
              {user?.role === 'recruiter' ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={bulkStatusMutation.isPending}
                    onClick={() => handleBulkStageSubmit('shortlisted')}
                  >
                    Shortlist Selected
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={bulkStatusMutation.isPending}
                    onClick={() => handleBulkStageSubmit('rejected')}
                  >
                    Mark Not Selected
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Layers className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => {
                    setBulkStageError(null);
                    setBulkStageModalOpen(true);
                  }}
                >
                  Bulk Transition Stage
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                leftIcon={<CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  setBulkInterviewError(null);
                  setBulkInterviewModalOpen(true);
                }}
              >
                Schedule Staggered Interviews
              </Button>

              {canBulkOffer && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Award className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => {
                    setBulkOfferError(null);
                    setBulkOfferModalOpen(true);
                  }}
                >
                  Bulk Issue Offers
                </Button>
              )}

              {can('csv:export') && (
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={isExportingCsv}
                  leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => void handleExportCsv(selectedNumericIds)}
                >
                  Export Selected CSV
                </Button>
              )}
            </>
          }
        />
      )}

      {/* Detail SlideOverDrawer */}
      <SlideOverDrawer
        isOpen={selectedApp !== null}
        onClose={() => setSelectedApp(null)}
        title={selectedApp ? `${selectedApp.companyName} — ${selectedApp.roleTitle}` : 'Application'}
        subtitle={
          selectedApp ? `${selectedApp.studentName} (${selectedApp.studentDepartment})` : undefined
        }
        footer={
          selectedApp ? (
            <>
              {can('application:withdraw') && selectedApp.status !== 'accepted' && (
                <Button
                  variant="danger"
                  size="sm"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => setWithdrawTarget(selectedApp)}
                >
                  Withdraw
                </Button>
              )}
              {can('interview:manage') &&
                selectedApp.status !== 'rejected' &&
                selectedApp.status !== 'withdrawn' && (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => {
                      setInterviewError(null);
                      setInterviewModalOpen(true);
                    }}
                  >
                    Schedule Round
                  </Button>
                )}
              {can('offer:issue') &&
                selectedApp.status !== 'offer_extended' &&
                selectedApp.status !== 'accepted' && (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Award className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => {
                      setOfferLocation(selectedApp.location);
                      setOfferError(null);
                      setOfferModalOpen(true);
                    }}
                  >
                    Issue Offer
                  </Button>
                )}
              {can('application:update_status') && (
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={updateStatusMutation.isPending}
                  onClick={() =>
                    updateStatusMutation.mutate({
                      id: selectedApp.id,
                      status: nextStatus,
                      staffNotes: staffNotes.trim() || undefined,
                    })
                  }
                >
                  Save Stage
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {selectedApp && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <StatusBadge status={selectedApp.status} />
              <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                CGPA {selectedApp.studentCgpa.toFixed(2)}
              </span>
            </div>

            {selectedApp.status === 'rejected' || selectedApp.status === 'withdrawn' ? (
              <Alert
                tone={selectedApp.status === 'rejected' ? 'error' : 'info'}
                title={
                  selectedApp.status === 'rejected' ? 'Application Closed' : 'Application Withdrawn'
                }
                description={formatCleanNotes(
                  selectedApp.staffNotes,
                  'No further stage transitions for this submission.',
                )}
              />
            ) : (
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Recruitment Stage Progress
                </p>
                <Stepper
                  steps={STAGE_STEPS}
                  activeStepIndex={getStageStepIndex(selectedApp.status)}
                />
              </div>
            )}

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Candidate Statement
              </h3>
              <Text className="mt-1.5">
                {formatCleanNotes(selectedApp.coverNote, 'No cover note provided.')}
              </Text>
            </div>

            <Divider />

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)] mb-3">
                Audit Timeline
              </h3>
              <TimelineFeed
                events={[
                  {
                    id: 'submitted',
                    title: 'Application Submitted',
                    timestamp: format(new Date(selectedApp.appliedAt), 'dd MMM yyyy HH:mm'),
                    detail: `Submitted for ${selectedApp.roleTitle} (${selectedApp.location})`,
                  },
                  {
                    id: 'updated',
                    title: `Current Stage: ${selectedApp.status.replace(/_/g, ' ')}`,
                    timestamp: format(new Date(selectedApp.updatedAt), 'dd MMM yyyy HH:mm'),
                    detail: formatCleanNotes(
                      selectedApp.staffNotes,
                      'Awaiting next reviewer update.',
                    ),
                  },
                ]}
              />
            </div>

            {(appInterviewsQuery.data?.items ?? []).length > 0 && (
              <>
                <Divider />
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                    Interview Rounds &amp; Scorecards
                  </h3>
                  <div className="space-y-2.5">
                    {(appInterviewsQuery.data?.items ?? []).map((iv) => (
                      <div
                        key={iv.id}
                        className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--foreground)]">
                            Round {iv.roundNumber}: {iv.roundTitle}
                          </span>
                          <StatusBadge kind="interview" status={iv.status} />
                        </div>
                        <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                          {format(new Date(iv.scheduledAt), 'dd MMM yyyy · HH:mm')} · {iv.interviewerName}
                        </p>
                        {iv.scorecard && (
                          <div className="border-t border-[var(--border)] pt-1.5 space-y-1">
                            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--primary)] tabular-nums">
                              <Star className="h-3 w-3" aria-hidden="true" />
                              Tech {iv.scorecard.technicalScore}/5 · PS {iv.scorecard.problemSolvingScore}/5 · Comm{' '}
                              {iv.scorecard.communicationScore}/5 (
                              {iv.scorecard.overallRecommendation.replace('_', ' ').toUpperCase()})
                            </p>
                            <p className="text-[var(--foreground)]">{iv.scorecard.feedbackSummary}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {can('application:update_status') && (
              <>
                <Divider />
                <div className="space-y-4">
                  <Select
                    label="Transition Pipeline Stage"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as ApplicationStatus)}
                    options={APPLICATION_STATUSES.filter((s) => s !== 'withdrawn').map((s) => ({
                      value: s,
                      label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
                    }))}
                  />
                  <Textarea
                    label="Placement Officer Notes"
                    value={staffNotes}
                    onChange={(e) => setStaffNotes(e.target.value)}
                    placeholder="Add interview feedback or verification notes..."
                  />
                </div>
              </>
            )}
          </div>
        )}
      </SlideOverDrawer>

      {/* Bulk Stage Transition Modal (Staff) */}
      <ModalDialog
        isOpen={bulkStageModalOpen}
        onClose={() => setBulkStageModalOpen(false)}
        title="Bulk Transition Application Stages"
        description={`Updating ${selectedNumericIds.length} selected application(s) with audited notifications.`}
        footer={
          <>
            <Button variant="outline" onClick={() => setBulkStageModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={bulkStatusMutation.isPending}
              onClick={() => handleBulkStageSubmit()}
            >
              Apply Batch Stage
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Target Pipeline Stage"
            value={bulkNextStatus}
            onChange={(e) => setBulkNextStatus(e.target.value as ApplicationStatus)}
            options={APPLICATION_STATUSES.filter((s) => s !== 'withdrawn').map((s) => ({
              value: s,
              label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            }))}
          />
          <Textarea
            label="Reviewer Feedback Notes (Optional)"
            value={bulkStageNotes}
            onChange={(e) => setBulkStageNotes(e.target.value)}
            placeholder="Shared notes recorded for every updated candidate..."
          />
          <Input
            label="Policy Override Note (Optional)"
            value={bulkOverrideNote}
            onChange={(e) => setBulkOverrideNote(e.target.value)}
            placeholder="e.g. Approved exception by Dean for Dream slot upgrade"
            error={bulkStageError ?? undefined}
          />
        </div>
      </ModalDialog>

      {/* Bulk Staggered Interview Scheduler Modal */}
      <ModalDialog
        isOpen={bulkInterviewModalOpen}
        onClose={() => setBulkInterviewModalOpen(false)}
        title="Schedule Staggered Candidate Interviews"
        description={`Automatically assigns consecutive time slots for ${selectedNumericIds.length} selected candidate(s).`}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setBulkInterviewModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={bulkInterviewMutation.isPending}
              onClick={handleBulkInterviewSubmit}
            >
              Schedule {selectedNumericIds.length} Slot(s)
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Round Number"
              type="number"
              min="1"
              required
              value={bulkInterviewForm.roundNumber}
              onChange={(e) => setBulkInterviewForm((p) => ({ ...p, roundNumber: e.target.value }))}
            />
            <Input
              label="Round Title"
              required
              value={bulkInterviewForm.roundTitle}
              onChange={(e) => setBulkInterviewForm((p) => ({ ...p, roundTitle: e.target.value }))}
            />
            <Input
              label="First Slot Date & Time"
              type="datetime-local"
              required
              value={bulkInterviewForm.firstSlotAt}
              onChange={(e) => setBulkInterviewForm((p) => ({ ...p, firstSlotAt: e.target.value }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Duration (Min)"
                type="number"
                min="15"
                required
                value={bulkInterviewForm.durationMinutes}
                onChange={(e) =>
                  setBulkInterviewForm((p) => ({ ...p, durationMinutes: e.target.value }))
                }
              />
              <Input
                label="Gap (Min)"
                type="number"
                min="0"
                required
                value={bulkInterviewForm.gapMinutes}
                onChange={(e) => setBulkInterviewForm((p) => ({ ...p, gapMinutes: e.target.value }))}
              />
            </div>
            <Select
              label="Interview Mode"
              value={bulkInterviewForm.mode}
              onChange={(e) =>
                setBulkInterviewForm((p) => ({ ...p, mode: e.target.value as InterviewMode }))
              }
              options={INTERVIEW_MODES.map((m) => ({
                value: m,
                label: m.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
              }))}
            />
            <Input
              label="Interviewer / Panel"
              required
              value={bulkInterviewForm.interviewerName}
              onChange={(e) =>
                setBulkInterviewForm((p) => ({ ...p, interviewerName: e.target.value }))
              }
            />
            <div className="sm:col-span-2">
              <Input
                label="Meeting Link or Campus Room"
                required
                value={bulkInterviewForm.locationOrLink}
                onChange={(e) =>
                  setBulkInterviewForm((p) => ({ ...p, locationOrLink: e.target.value }))
                }
              />
            </div>
          </div>

          {staggeredSlotPreview.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Calculated Slot Sequence Preview
              </p>
              <ul className="divide-y divide-[var(--border)] text-xs">
                {staggeredSlotPreview.map((slot) => (
                  <li key={slot.id} className="flex items-center justify-between py-1.5">
                    <span className="font-medium text-[var(--foreground)]">{slot.label}</span>
                    <span className="font-mono tabular-nums text-[var(--primary)]">
                      {slot.slotLabel}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Textarea
            label="Candidate Prep Instructions (Optional)"
            value={bulkInterviewForm.notes}
            onChange={(e) => setBulkInterviewForm((p) => ({ ...p, notes: e.target.value }))}
            error={bulkInterviewError ?? undefined}
          />
        </div>
      </ModalDialog>

      {/* Bulk Issue Offers Modal (Staff) */}
      <ModalDialog
        isOpen={bulkOfferModalOpen}
        onClose={() => setBulkOfferModalOpen(false)}
        title="Bulk Issue Placement Offers"
        description={`Extending formal INR offers across ${selectedNumericIds.length} selected application(s).`}
        footer={
          <>
            <Button variant="outline" onClick={() => setBulkOfferModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={bulkOfferMutation.isPending}
              onClick={handleBulkOfferSubmit}
            >
              Issue Batch Offers
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Annual CTC (INR)"
            type="number"
            required
            value={bulkOfferPackage}
            onChange={(e) => setBulkOfferPackage(e.target.value)}
            hint={
              Number(bulkOfferPackage) > 0
                ? `${formatLpa(Number(bulkOfferPackage))} annual CTC`
                : 'Example: 1600000 for ₹16.00 LPA'
            }
          />
          <Input
            label="Work Location"
            required
            value={bulkOfferLocation}
            onChange={(e) => setBulkOfferLocation(e.target.value)}
          />
          <Input
            label="Joining Date"
            type="date"
            required
            value={bulkOfferDate}
            onChange={(e) => setBulkOfferDate(e.target.value)}
            error={bulkOfferError ?? undefined}
          />
        </div>
      </ModalDialog>

      {/* Batch Operation Summary Modal */}
      <ModalDialog
        isOpen={batchResult !== null}
        onClose={() => setBatchResult(null)}
        title="Batch Operation Outcome"
        description={batchResult?.summary}
        footer={
          <Button variant="primary" onClick={() => setBatchResult(null)}>
            Done
          </Button>
        }
      >
        {batchResult && (
          <div className="space-y-4">
            <Alert
              tone={batchResult.skippedCount === 0 ? 'success' : 'warning'}
              title={`Processed ${batchResult.succeededCount} of ${batchResult.totalRequested} request(s)`}
              description={batchResult.summary}
            />
            {batchResult.skipped.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  Skipped Rows ({batchResult.skipped.length})
                </p>
                <ul className="max-h-48 overflow-y-auto divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)] text-xs">
                  {batchResult.skipped.map((item) => (
                    <li key={item.id} className="px-3 py-2 space-y-0.5">
                      <p className="font-semibold text-[var(--foreground)]">{item.label}</p>
                      <p className="text-[var(--error)]">{item.reason}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      <ConfirmationModal
        isOpen={withdrawTarget !== null}
        onClose={() => setWithdrawTarget(null)}
        onConfirm={() => {
          if (withdrawTarget) {
            withdrawMutation.mutate(withdrawTarget.id);
          }
        }}
        title="Withdraw Application"
        message={
          withdrawTarget
            ? `Are you sure you want to withdraw your application from ${withdrawTarget.companyName} (${withdrawTarget.roleTitle})? This action removes you from the current interview round.`
            : ''
        }
        confirmLabel="Withdraw Application"
        tone="danger"
        isConfirming={withdrawMutation.isPending}
      />

      <ModalDialog
        isOpen={offerModalOpen}
        onClose={() => setOfferModalOpen(false)}
        title="Extend Formal Placement Offer"
        description={
          selectedApp
            ? `Issuing offer to ${selectedApp.studentName} for ${selectedApp.companyName}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setOfferModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={issueOfferMutation.isPending}
              onClick={handleIssueOffer}
            >
              Issue Offer
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Annual CTC (INR)"
            type="number"
            required
            value={offerPackage}
            onChange={(e) => setOfferPackage(e.target.value)}
            hint="Example: 1800000 for ₹18.00 LPA"
          />
          <Input
            label="Work Location"
            required
            value={offerLocation}
            onChange={(e) => setOfferLocation(e.target.value)}
          />
          <Input
            label="Joining Date"
            type="date"
            required
            value={offerDate}
            onChange={(e) => setOfferDate(e.target.value)}
            error={offerError ?? undefined}
          />
        </div>
      </ModalDialog>

      <ModalDialog
        isOpen={interviewModalOpen}
        onClose={() => setInterviewModalOpen(false)}
        title="Schedule Candidate Interview"
        description={
          selectedApp
            ? `${selectedApp.studentName} · ${selectedApp.companyName} (${selectedApp.roleTitle})`
            : undefined
        }
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setInterviewModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={scheduleInterviewMutation.isPending}
              onClick={handleScheduleInterview}
            >
              Confirm Schedule
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Round Number"
            type="number"
            min="1"
            required
            value={interviewForm.roundNumber}
            onChange={(e) => setInterviewForm((p) => ({ ...p, roundNumber: e.target.value }))}
          />
          <Input
            label="Round Title"
            required
            value={interviewForm.roundTitle}
            onChange={(e) => setInterviewForm((p) => ({ ...p, roundTitle: e.target.value }))}
          />
          <Input
            label="Date & Time"
            type="datetime-local"
            required
            value={interviewForm.scheduledAt}
            onChange={(e) => setInterviewForm((p) => ({ ...p, scheduledAt: e.target.value }))}
          />
          <Input
            label="Duration (Minutes)"
            type="number"
            min="15"
            required
            value={interviewForm.durationMinutes}
            onChange={(e) => setInterviewForm((p) => ({ ...p, durationMinutes: e.target.value }))}
          />
          <Select
            label="Interview Mode"
            value={interviewForm.mode}
            onChange={(e) =>
              setInterviewForm((p) => ({ ...p, mode: e.target.value as InterviewMode }))
            }
            options={INTERVIEW_MODES.map((m) => ({
              value: m,
              label: m.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            }))}
          />
          <Input
            label="Interviewer / Panel"
            required
            value={interviewForm.interviewerName}
            onChange={(e) => setInterviewForm((p) => ({ ...p, interviewerName: e.target.value }))}
          />
          <div className="sm:col-span-2">
            <Input
              label="Meeting Link or Campus Room"
              required
              value={interviewForm.locationOrLink}
              onChange={(e) => setInterviewForm((p) => ({ ...p, locationOrLink: e.target.value }))}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Preparation Instructions (Optional)"
              value={interviewForm.notes}
              onChange={(e) => setInterviewForm((p) => ({ ...p, notes: e.target.value }))}
              error={interviewError ?? undefined}
            />
          </div>
          {interviewConflictPrompt && (
            <div className="sm:col-span-2 rounded-[var(--radius-md)] border border-[var(--warning)] bg-[var(--warning)]/10 p-3 text-xs space-y-1.5">
              <p className="font-semibold text-[var(--foreground)]">
                Scheduling overlap detected for this candidate or interviewer.
              </p>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--foreground)]">
                <input
                  type="checkbox"
                  checked={interviewForm.allowConflictOverride}
                  onChange={(e) =>
                    setInterviewForm((p) => ({ ...p, allowConflictOverride: e.target.checked }))
                  }
                />
                <span>Override overlap conflict and schedule anyway</span>
              </label>
            </div>
          )}
        </div>
      </ModalDialog>

      <DriveHrRosterModal
        driveId={hrRosterDriveId}
        onClose={() => setHrRosterDriveId(null)}
      />
    </>
  );
}

