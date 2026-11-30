import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Award,
  BarChart3,
  Bookmark,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  FileText,
  FolderGit2,
  GraduationCap,
  Layers,
  Megaphone,
  Send,
  ShieldCheck,
  Terminal,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type {
  AdminDashboardSummary,
  ApplicationStatus,
  CompanyOutreachRecord,
  OfferStatus,
  RecruiterDashboardSummary,
  StaffDashboardSummary,
  StudentCampusRecruitmentRow,
  StudentCampusTrendYear,
  StudentDashboardSummary,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest, listCompanyOutreach } from '../lib/api-client.ts';
import {
  formatDriveCompensation,
  formatInr,
  formatLpa,
  formatMonthlyStipend,
  formatOfferCompensation,
} from '../lib/format-inr.ts';
import {
  formatCleanCompanyOverview,
  formatCleanDesignation,
  formatCleanNotes,
} from '../lib/format-provenance.ts';
import {
  AreaLineTrendChart,
  ChartTableCard,
  CompensationTierBadge,
  DataTable,
  DonutBreakdownChart,
  FunnelFlowChart,
  HubTabBar,
  KpiMetricTile,
  ReadinessRingGraphic,
  StatusBadge,
  TrendSparkline,
  VerificationBadge,
  VerticalBarChart,
  type DataColumn,
} from '../components/composites/index.ts';
import {
  Alert,
  Badge,
  Button,
  ErrorState,
  Heading,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  SurfaceCard,
  Text,
} from '../components/primitives/index.ts';
import { CareerCore3D, HiringSkyline3D } from '../components/spatial/index.ts';
import { DashboardOverviewTemplate } from '../components/templates/index.ts';

function shortenDepartment(dept: string): string {
  const lower = dept.trim().toLowerCase();
  if (lower === 'cse' || (lower.includes('computer science') && !lower.includes('ai'))) return 'CSE';
  if (lower === 'cse (ai)' || lower.includes('(ai)') || lower.includes('data science')) return 'CSE (AI)';
  if (lower === 'ece' || lower.includes('electronics')) return 'ECE';
  if (lower === 'eee' || lower.includes('electrical')) return 'EEE';
  if (lower === 'mechanical engineering' || lower.includes('mechanical')) return 'Mech';
  if (lower === 'civil engineering' || lower.includes('civil')) return 'Civil';
  if (lower.includes('automation')) return 'A&R';
  if (lower.includes('biotech')) return 'Biotech';
  if (lower.includes('chemical')) return 'Chem';
  if (lower.includes('vlsi')) return 'VLSI';
  return dept.length > 14 ? `${dept.slice(0, 12)}…` : dept;
}

function formatStageLabel(status: string): string {
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatRoleTitle(title: string): string {
  return title === 'UNPUBLISHED' ? 'Role unpublished' : title;
}

function formatRecruitmentCompensation(row: StudentCampusRecruitmentRow): string {
  if (row.type === 'internship') {
    return row.stipendInrPerMonth && row.stipendInrPerMonth > 0
      ? `Intern · ${formatMonthlyStipend(row.stipendInrPerMonth)}`
      : 'Intern · Stipend unpublished';
  }
  if (row.packageLpa !== null && row.packageLpa > 0) {
    return `₹${row.packageLpa.toFixed(2)} LPA`;
  }
  const rolePkgs = row.roles
    .map((r) => r.packageLpa)
    .filter((v): v is number => v !== null && v > 0);
  if (rolePkgs.length > 0) {
    const min = Math.min(...rolePkgs);
    const max = Math.max(...rolePkgs);
    return min === max
      ? `₹${max.toFixed(2)} LPA`
      : `₹${min.toFixed(2)}–${max.toFixed(2)} LPA`;
  }
  return 'Unpublished';
}

function resolveChecklistRoute(itemId: string): string {
  const lower = itemId.toLowerCase();
  if (lower.includes('resume') || lower.includes('transcript') || lower.includes('doc')) {
    return '/profile?tab=documents';
  }
  if (lower.includes('project') || lower.includes('achievement') || lower.includes('award')) {
    return '/profile?tab=portfolio';
  }
  if (lower.includes('consent') || lower.includes('privacy')) {
    return '/profile?tab=privacy';
  }
  return '/profile?tab=overview&open=edit';
}

type StudentTab = 'overview' | 'trends' | 'history';
type RecruiterTab = 'overview' | 'analytics';
type StaffTab = 'overview' | 'coverage';
type AdminTab = 'overview' | 'outcomes';

function StudentDashboardView() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [recruitmentSearch, setRecruitmentSearch] = useState('');
  const [recruitmentBatch, setRecruitmentBatch] = useState('all');
  const [recruitmentType, setRecruitmentType] = useState('all');

  const rawTab = searchParams.get('tab');
  const activeTab: StudentTab =
    rawTab === 'trends' || rawTab === 'history' ? rawTab : 'overview';

  const setTab = (next: StudentTab) => {
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      if (next === 'overview') {
        updated.delete('tab');
      } else {
        updated.set('tab', next);
      }
      return updated;
    });
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'student'],
    queryFn: () => apiRequest<StudentDashboardSummary>('/api/dashboard/student'),
  });

  const campusTrends = data?.campusTrends;
  const batchFilterOptions = useMemo(() => {
    const years = Array.from(
      new Set((campusTrends?.previousRecruitments ?? []).map((r) => r.batch)),
    ).sort((a, b) => b - a);
    return [
      { value: 'all', label: 'All Batches (2019–2027)' },
      ...years.map((y) => ({ value: String(y), label: `Batch ${y}` })),
    ];
  }, [campusTrends]);

  const filteredRecruitments = useMemo(() => {
    const rows = campusTrends?.previousRecruitments ?? [];
    const needle = recruitmentSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (recruitmentBatch !== 'all' && String(row.batch) !== recruitmentBatch) return false;
      if (recruitmentType !== 'all' && row.type !== recruitmentType) return false;
      if (!needle) return true;
      const roleMatch = row.roles.some((r) => r.role.toLowerCase().includes(needle));
      const deptMatch = row.departmentsPublished.some((d) => d.toLowerCase().includes(needle));
      const srcMatch = row.sources.some((s) => s.toLowerCase().includes(needle));
      return (
        row.company.toLowerCase().includes(needle) ||
        row.driveId.toLowerCase().includes(needle) ||
        roleMatch ||
        deptMatch ||
        srcMatch
      );
    });
  }, [campusTrends, recruitmentSearch, recruitmentBatch, recruitmentType]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Could not load student dashboard'}
        onRetry={() => void refetch()}
      />
    );
  }

  const eligibleDriveColumns: DataColumn<StudentDashboardSummary['upcomingDrives'][number]>[] = [
    {
      key: 'company',
      header: 'Employer & Role',
      sortable: true,
      sortValue: (row) => row.companyName,
      mobilePriority: 'primary',
      render: (row) => (
        <div>
          <p className="font-semibold text-[var(--foreground)]">{row.companyName}</p>
          <p className="text-xs text-[var(--muted-foreground)]">{formatRoleTitle(row.roleTitle)}</p>
        </div>
      ),
    },
    {
      key: 'package',
      header: 'CTC / Stipend',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.packageMax,
      mobilePriority: 'primary',
      render: (row) => (
        <span className="font-mono text-xs font-semibold tabular-nums">
          {formatDriveCompensation(row)}
        </span>
      ),
    },
    {
      key: 'match',
      header: 'Match',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.studentEvaluation?.matchScore ?? 0,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--primary)]">
          {row.studentEvaluation ? `${row.studentEvaluation.matchScore}%` : '—'}
        </span>
      ),
    },
    {
      key: 'deadline',
      header: 'Deadline',
      align: 'right',
      sortable: true,
      sortValue: (row) => new Date(row.deadline).getTime(),
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
          {format(new Date(row.deadline), 'dd MMM')}
        </span>
      ),
    },
  ];

  const readiness = data.profileCompletion.percentage;
  const readinessTrend = [
    Math.max(25, readiness - 24),
    Math.max(30, readiness - 19),
    Math.max(35, readiness - 14),
    Math.max(40, readiness - 9),
    Math.max(45, readiness - 4),
    readiness,
  ];

  const bestUpcomingCtc = Math.max(0, ...data.upcomingDrives.map((d) => d.packageMax));
  const tierLabel = data.policySnapshot
    ? formatStageLabel(data.policySnapshot.currentTier)
    : `Cap ${data.metrics.eligibleDrives}`;

  const studentTabs = [
    { id: 'overview' as const, label: 'Action Center', count: data.upcomingDrives.length },
    ...(campusTrends
      ? [
          { id: 'trends' as const, label: 'Campus Trends' },
          {
            id: 'history' as const,
            label: 'Recruitment Archive',
            count: campusTrends.previousRecruitments.length,
          },
        ]
      : []),
  ];

  const effectiveTab: StudentTab =
    !campusTrends && (activeTab === 'trends' || activeTab === 'history')
      ? 'overview'
      : activeTab;

  return (
    <DashboardOverviewTemplate
      heroSlot={
        <section className="panel hero rise" aria-label="Student placement career core">
          <div className="space-y-4">
            <div>
              <p className="eyebrow">
                Placement season {data.profile.graduationYear - 1}–{String(data.profile.graduationYear).slice(-2)}
              </p>
              <Heading level={1}>
                Welcome back, <span className="grad">{data.profile.fullName}</span>
              </Heading>
              <p className="mt-2 max-w-[44ch] text-sm text-[var(--muted-foreground)]">
                You’re {readiness}% placement-ready in {data.profile.department} ({data.profile.rollNumber} · CGPA{' '}
                <span className="font-mono tabular-nums">{data.profile.cgpa.toFixed(2)}</span>).{' '}
                {data.metrics.pendingOffers > 0
                  ? 'You have a formal offer awaiting your response.'
                  : `${data.metrics.eligibleDrives} eligible drives are currently open for your profile.`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Button variant="primary" onClick={() => navigate('/drives')}>
                Browse Drives
              </Button>
              <Button
                variant="outline"
                leftIcon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
                onClick={() => navigate('/analytics')}
              >
                Prep &amp; Trends
              </Button>
            </div>
          </div>

          <CareerCore3D
            mode="career"
            readinessPercent={readiness}
            centerLabel={data.profile.rollNumber}
            chips={[
              {
                text: `CGPA ${data.profile.cgpa.toFixed(2)}`,
                left: '-4%',
                top: '-2%',
                z: 105,
                delaySec: 0,
              },
              {
                text: `Verified ×${data.metrics.verifiedProjects}`,
                left: '64%',
                top: '2%',
                z: 118,
                delaySec: -1.1,
              },
              {
                text:
                  bestUpcomingCtc > 0
                    ? `Top ${formatLpa(bestUpcomingCtc)}`
                    : `${data.metrics.eligibleDrives} Eligible`,
                left: '-2%',
                top: '70%',
                z: 96,
                delaySec: -2.2,
              },
              {
                text: data.policySnapshot
                  ? `${tierLabel} · ${data.policySnapshot.activeApplicationsCount}/${data.policySnapshot.effectiveApplicationCap}`
                  : tierLabel,
                left: '56%',
                top: '72%',
                z: 110,
                delaySec: -3.1,
              },
            ]}
          />
        </section>
      }
      kpiGrid={
        <>
          <KpiMetricTile
            label="Open Opportunities"
            value={data.metrics.openDrives}
            context="Active campus drives this cycle"
            icon={<Briefcase className="h-4 w-4" aria-hidden="true" />}
            to="/drives?cycle=batch2027"
            staggerMs={0}
          />
          <KpiMetricTile
            label="Eligible Roles"
            value={data.metrics.eligibleDrives}
            context="Passing CGPA, backlog & dept rules"
            icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            to="/drives?eligible=1"
            staggerMs={70}
          />
          <KpiMetricTile
            label="Active Applications"
            value={data.metrics.activeApplications}
            context={`${data.metrics.shortlistedOrInterviewing} shortlisted or interviewing`}
            icon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
            to="/pipeline?tab=applications"
            staggerMs={140}
          />
          <KpiMetricTile
            label="Upcoming Interviews"
            value={data.metrics.upcomingInterviews}
            context={
              data.metrics.pendingOffers > 0
                ? `${data.metrics.pendingOffers} pending offer awaiting response`
                : `${data.metrics.verifiedProjects} verified project(s)`
            }
            icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
            to={data.metrics.pendingOffers > 0 ? '/pipeline?tab=offers' : '/pipeline?tab=interviews'}
            staggerMs={210}
          />
        </>
      }
      tabs={
        <HubTabBar
          ariaLabel="Student dashboard sections"
          tabs={studentTabs}
          activeId={effectiveTab}
          onChange={setTab}
        />
      }
      primarySection={
        effectiveTab === 'overview' ? (
          <>
            {data.metrics.pendingOffers > 0 && (
              <Alert
                tone="success"
                title="You have a formal placement offer awaiting decision"
                description="Inspect INR CTC package details, joining location, and respond before the employer deadline."
                action={
                  <Button size="sm" variant="primary" onClick={() => navigate('/pipeline?tab=offers')}>
                    Review Offer
                  </Button>
                }
              />
            )}

            {(data.pendingInvites?.length ?? 0) > 0 && (
              <Alert
                tone="info"
                title={`${data.pendingInvites?.length} direct drive invitation(s) from recruiting teams`}
                description={`Invited by ${data.pendingInvites
                  ?.slice(0, 2)
                  .map((i) => `${i.companyName} (${i.driveRoleTitle})`)
                  .join(', ')}. Review details and apply directly.`}
                action={
                  <Button size="sm" variant="primary" onClick={() => navigate('/drives')}>
                    Review Invites
                  </Button>
                }
              />
            )}

            {data.policySnapshot && (
              <SurfaceCard tilt staggerMs={90} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                    <Heading level={3}>Campus Placement Policy & Upgrade Status</Heading>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CompensationTierBadge tier={data.policySnapshot.currentTier} />
                    <Link
                      to="/pipeline?tab=applications"
                      className="font-mono text-xs font-semibold tabular-nums text-[var(--foreground)] hover:text-[var(--primary)] hover:underline"
                    >
                      Active Apps: {data.policySnapshot.activeApplicationsCount}/
                      {data.policySnapshot.effectiveApplicationCap}
                    </Link>
                  </div>
                </div>
                <Text muted size="xs">
                  {data.policySnapshot.policySummaryText}
                </Text>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[var(--muted-foreground)]">Eligible Target Tiers:</span>
                    {data.policySnapshot.eligibleTargetTiers.length === 0 ? (
                      <span className="font-medium text-[var(--foreground)]">
                        None (Campus Applications Concluded)
                      </span>
                    ) : (
                      data.policySnapshot.eligibleTargetTiers.map((tier) => (
                        <Link
                          key={tier}
                          to={`/drives?eligible=1&tier=${tier}`}
                          className="inline-flex items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                          title={`Filter eligible ${formatStageLabel(tier)} drives`}
                        >
                          <CompensationTierBadge tier={tier} />
                        </Link>
                      ))
                    )}
                  </div>
                  <Link
                    to="/drives?eligible=1"
                    className="font-semibold text-[var(--primary)] hover:underline whitespace-nowrap"
                  >
                    Explore Eligible Drives →
                  </Link>
                </div>
              </SurfaceCard>
            )}

            <SurfaceCard>
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <Heading level={2}>Top Eligible Drives</Heading>
                  <Text muted size="xs">
                    Open KLE Tech campus roles passing your CGPA, backlog, and school rules. Click any role to inspect its dossier.
                  </Text>
                </div>
                <Link to="/drives?eligible=1" className="text-xs font-medium text-[var(--primary)] hover:underline whitespace-nowrap">
                  All eligible →
                </Link>
              </div>
              <DataTable
                caption="Top eligible placement drives"
                rows={data.upcomingDrives}
                columns={eligibleDriveColumns}
                getRowKey={(row) => row.id}
                onRowClick={(row) => navigate(`/drives?driveId=${row.id}`)}
                emptyTitle="No open drives matching your eligibility rules yet"
                emptyDescription="Complete your skills & verified projects to unlock additional campus roles."
              />
            </SurfaceCard>

            <SurfaceCard>
              <div className="mb-4 flex items-center justify-between gap-3">
                <Heading level={2}>Recent Applications</Heading>
                <Link to="/pipeline?tab=applications" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  View all
                </Link>
              </div>
              <DataTable
                caption="Student recent applications"
                rows={data.recentApplications}
                getRowKey={(row) => row.id}
                onRowClick={(row) => navigate(`/pipeline?tab=applications&status=${row.status}`)}
                emptyTitle="No active applications yet"
                emptyDescription="Explore eligible placement drives and submit your first application."
                columns={[
                  {
                    key: 'company',
                    header: 'Employer',
                    mobilePriority: 'primary',
                    render: (row) => (
                      <div>
                        <p className="font-semibold text-[var(--foreground)]">{row.companyName}</p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {formatRoleTitle(row.roleTitle)}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'status',
                    header: 'Stage',
                    mobilePriority: 'primary',
                    render: (row) => <StatusBadge status={row.status} />,
                  },
                  {
                    key: 'appliedAt',
                    header: 'Submitted',
                    align: 'right',
                    mobilePriority: 'secondary',
                    render: (row) => (
                      <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                        {format(new Date(row.appliedAt), 'dd MMM yyyy')}
                      </span>
                    ),
                  },
                ]}
              />
            </SurfaceCard>

            <SurfaceCard>
              <div className="mb-4 flex items-center justify-between gap-3">
                <Heading level={2}>Scheduled Interview Rounds</Heading>
                <Link to="/pipeline?tab=interviews" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  Manage schedule
                </Link>
              </div>
              {data.upcomingInterviewList.length === 0 ? (
                <Text muted size="sm">
                  No upcoming interview rounds scheduled. Confirmed shortlists will appear here automatically.
                </Text>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {data.upcomingInterviewList.map((iv) => (
                    <li key={iv.id} className="py-1.5 first:pt-0 last:pb-0">
                      <Link
                        to={`/pipeline?tab=interviews&search=${encodeURIComponent(iv.companyName)}`}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--foreground)]">
                            {iv.companyName} — Round {iv.roundNumber}: {iv.roundTitle}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                            {format(new Date(iv.scheduledAt), 'dd MMM yyyy, hh:mm a')} · {iv.durationMinutes} min · {iv.mode.replace('_', ' ')}
                          </p>
                        </div>
                        <StatusBadge status={iv.status} kind="interview" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </>
        ) : effectiveTab === 'trends' && campusTrends ? (
          <section className="space-y-6" aria-label="KLE Tech Campus Placement Trends and Recruitments">
            <SurfaceCard className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
                    Public Campus Placement Records (2019–2027)
                  </p>
                  <Heading level={2}>
                    {campusTrends.institutionName} · Placement Trends &amp; Recruitments
                  </Heading>
                  <Text muted size="xs" className="mt-1">
                    {campusTrends.formerName} (Est. {campusTrends.established}) · {campusTrends.address}
                  </Text>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    className="text-xs font-medium text-[var(--primary)] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Browse {campusTrends.totalDrivesTracked} drives →
                  </button>
                  <Link
                    to="/analytics"
                    className="text-xs font-medium text-[var(--primary)] hover:underline whitespace-nowrap"
                  >
                    Full Analytics →
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setTab('history')}
                  className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--primary)]/50 cursor-pointer"
                >
                  <p className="text-[11px] text-[var(--muted-foreground)]">Verified Offers (2019–2027)</p>
                  <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--foreground)]">
                    {campusTrends.totalTrackedOffers.toLocaleString('en-IN')}
                  </p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    {campusTrends.totalDrivesTracked} drives tracked
                  </p>
                </button>
                <Link
                  to="/drives?cycle=all"
                  className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--primary)]/50"
                >
                  <p className="text-[11px] text-[var(--muted-foreground)]">Distinct Recruiters</p>
                  <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--foreground)]">
                    {campusTrends.distinctRecruitersCount}
                  </p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    2027 cycle: {campusTrends.batch2027OffersSoFar} offers / {campusTrends.batch2027DrivesCount} drives
                  </p>
                </Link>
                <Link
                  to="/analytics?tab=funnel"
                  className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--primary)]/50"
                >
                  <p className="text-[11px] text-[var(--muted-foreground)]">Published Peak CTC</p>
                  <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--primary)]">
                    {campusTrends.publishedPeakLpa !== null
                      ? `₹${campusTrends.publishedPeakLpa.toFixed(2)} LPA`
                      : 'Unpublished'}
                  </p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    Across published campus offers
                  </p>
                </Link>
                <Link
                  to="/analytics"
                  className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--primary)]/50"
                >
                  <p className="text-[11px] text-[var(--muted-foreground)]">NIRF UG-4 Median</p>
                  <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--success)]">
                    {campusTrends.latestMedianLpa !== null
                      ? `₹${campusTrends.latestMedianLpa.toFixed(2)} LPA`
                      : 'Unpublished'}
                  </p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    Official AY 2023–24 filing
                  </p>
                </Link>
              </div>

              <div className="border-t border-[var(--border)] pt-2.5 text-xs text-[var(--muted-foreground)] space-y-1.5">
                <Link
                  to="/roadmap"
                  className="block rounded-[var(--radius-sm)] px-2 py-1.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
                >
                  <span className="font-semibold text-[var(--foreground)]">Vikas Training →</span>{' '}
                  {campusTrends.trainingVikas}
                </Link>
                <Link
                  to="/profile?tab=portfolio"
                  className="block rounded-[var(--radius-sm)] px-2 py-1.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
                >
                  <span className="font-semibold text-[var(--foreground)]">Project Ladder →</span>{' '}
                  {campusTrends.projectLadder}
                </Link>
              </div>
            </SurfaceCard>

            <ChartTableCard<StudentCampusTrendYear>
              title="Previous Batches Trajectory (2019–2027)"
              subtitle="Published Batch Avg vs Peak CTC (drives with null compensation are marked Unpublished and never guessed)."
              rows={campusTrends.yearlyTrends}
              getRowKey={(row) => row.academicYear}
              onRowClick={(row) => {
                setRecruitmentBatch(String(row.academicYear));
                setTab('history');
              }}
              tableCaption="KLE Tech batch-wise campus placement summary 2019 to 2027"
              columns={[
                {
                  key: 'academicYear',
                  header: 'Batch',
                  sortable: true,
                  sortValue: (r) => r.academicYear,
                  mobilePriority: 'primary',
                  render: (r) => <span className="font-mono font-semibold">Batch {r.academicYear}</span>,
                },
                {
                  key: 'drivesCount',
                  header: 'Drives',
                  align: 'right',
                  sortable: true,
                  sortValue: (r) => r.drivesCount,
                  mobilePriority: 'secondary',
                  render: (r) => <span className="font-mono tabular-nums">{r.drivesCount}</span>,
                },
                {
                  key: 'totalSelections',
                  header: 'Selections',
                  align: 'right',
                  sortable: true,
                  sortValue: (r) => r.totalSelections,
                  mobilePriority: 'primary',
                  render: (r) => (
                    <span className="font-mono font-semibold tabular-nums">{r.totalSelections}</span>
                  ),
                },
                {
                  key: 'companiesVisited',
                  header: 'Recruiters',
                  align: 'right',
                  sortable: true,
                  sortValue: (r) => r.companiesVisited,
                  mobilePriority: 'secondary',
                  render: (r) => <span className="font-mono tabular-nums">{r.companiesVisited}</span>,
                },
                {
                  key: 'publishedAvgLpa',
                  header: 'Published Avg CTC',
                  align: 'right',
                  sortable: true,
                  sortValue: (r) => r.publishedAvgLpa ?? -1,
                  mobilePriority: 'secondary',
                  render: (r) => (
                    <span className="font-mono tabular-nums">
                      {r.publishedAvgLpa !== null ? `₹${r.publishedAvgLpa.toFixed(2)} LPA` : 'Unpublished'}
                    </span>
                  ),
                },
                {
                  key: 'publishedPeakLpa',
                  header: 'Published Peak CTC',
                  align: 'right',
                  sortable: true,
                  sortValue: (r) => r.publishedPeakLpa ?? -1,
                  mobilePriority: 'primary',
                  render: (r) => (
                    <span className="font-mono font-semibold tabular-nums text-[var(--primary)]">
                      {r.publishedPeakLpa !== null ? `₹${r.publishedPeakLpa.toFixed(2)} LPA` : 'Unpublished'}
                    </span>
                  ),
                },
              ]}
              renderChart={() => (
                <AreaLineTrendChart
                  ariaLabel="KLE Tech batch-wise published average and peak CTC 2019 to 2027"
                  primaryLabel="Published Avg (LPA)"
                  secondaryLabel="Published Peak (LPA)"
                  formatValue={(val) => (val > 0 ? `₹${val}L` : 'Unpublished')}
                  points={campusTrends.yearlyTrends.map((yr) => ({
                    id: String(yr.academicYear),
                    label: `Batch ${yr.academicYear}`,
                    shortLabel: String(yr.academicYear),
                    primaryValue: yr.publishedAvgLpa ?? 0,
                    secondaryValue: yr.publishedPeakLpa ?? 0,
                    primaryLabel:
                      yr.publishedAvgLpa !== null ? `₹${yr.publishedAvgLpa.toFixed(2)}L` : 'Unpublished',
                    secondaryLabel:
                      yr.publishedPeakLpa !== null ? `₹${yr.publishedPeakLpa.toFixed(2)}L` : 'Unpublished',
                    meta: `${yr.totalSelections} offers`,
                    detail: `${yr.drivesCount} drives · ${yr.companiesVisited} companies${
                      yr.hasUnpublishedPackages ? ' · includes unpublished CTC drives' : ''
                    }`,
                  }))}
                />
              )}
            />

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
              <SurfaceCard className="space-y-3">
                <div>
                  <Heading level={3}>Official NIRF UG-4 Placement Benchmarks</Heading>
                  <Text muted size="xs">
                    Academic year median compensation &amp; placement counts from NIRF filings.
                  </Text>
                </div>
                <DataTable
                  caption="NIRF UG-4 institutional benchmarks"
                  rows={campusTrends.nirfBenchmarks}
                  getRowKey={(row) => row.ay}
                  columns={[
                    {
                      key: 'ay',
                      header: 'Academic Year',
                      mobilePriority: 'primary',
                      render: (r) => <span className="font-mono font-semibold">AY {r.ay}</span>,
                    },
                    {
                      key: 'graduated',
                      header: 'UG-4 Graduated',
                      align: 'right',
                      mobilePriority: 'secondary',
                      render: (r) => (
                        <span className="font-mono tabular-nums">
                          {r.graduated !== null ? r.graduated.toLocaleString('en-IN') : '—'}
                        </span>
                      ),
                    },
                    {
                      key: 'placed',
                      header: 'Placed',
                      align: 'right',
                      mobilePriority: 'primary',
                      render: (r) => (
                        <span className="font-mono font-semibold tabular-nums">
                          {r.placed.toLocaleString('en-IN')}
                        </span>
                      ),
                    },
                    {
                      key: 'medianLpa',
                      header: 'Median Salary',
                      align: 'right',
                      mobilePriority: 'primary',
                      render: (r) => (
                        <span className="font-mono font-semibold tabular-nums text-[var(--success)]">
                          ₹{r.medianLpa.toFixed(2)} LPA
                        </span>
                      ),
                    },
                  ]}
                />
              </SurfaceCard>

              <SurfaceCard className="space-y-3">
                <Heading level={3}>Provenance &amp; Disclosure Notes</Heading>
                <div className="space-y-4 text-xs text-[var(--muted-foreground)]">
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--foreground)]">Source Count Conflicts</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {campusTrends.knownConflicts.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
                    <p className="font-semibold text-[var(--foreground)]">Unpublished Institutional Fields</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {campusTrends.notPublished.map((n, idx) => (
                        <li key={idx}>{n}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </SurfaceCard>
            </div>
          </section>
        ) : campusTrends ? (
          <SurfaceCard className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Heading level={2}>
                  Previous &amp; Active Campus Recruitments ({filteredRecruitments.length} of{' '}
                  {campusTrends.previousRecruitments.length} drives)
                </Heading>
                <Text muted size="xs">
                  Filter historical and active KLE Tech campus drives by recruiter, batch year, or role type. Click any row to inspect matching drives.
                </Text>
              </div>
              {(recruitmentSearch || recruitmentBatch !== 'all' || recruitmentType !== 'all') && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setRecruitmentSearch('');
                    setRecruitmentBatch('all');
                    setRecruitmentType('all');
                  }}
                >
                  Reset Filters
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <Input
                  label="Search Recruiters, Roles, or Departments"
                  value={recruitmentSearch}
                  onChange={(e) => setRecruitmentSearch(e.target.value)}
                  placeholder="e.g. Infosys, Mercedes, Lam Research, CSE..."
                />
              </div>
              <div className="sm:col-span-3">
                <Select
                  label="Batch"
                  value={recruitmentBatch}
                  onChange={(e) => setRecruitmentBatch(e.target.value)}
                  options={batchFilterOptions}
                />
              </div>
              <div className="sm:col-span-3">
                <Select
                  label="Engagement Type"
                  value={recruitmentType}
                  onChange={(e) => setRecruitmentType(e.target.value)}
                  options={[
                    { value: 'all', label: 'All Types' },
                    { value: 'full_time', label: 'Full-Time' },
                    { value: 'internship', label: 'Internship' },
                  ]}
                />
              </div>
            </div>

            <DataTable
              caption="KLE Tech previous and current campus recruitments"
              rows={filteredRecruitments}
              getRowKey={(row) => row.driveId}
              onRowClick={(row) => navigate(`/drives?search=${encodeURIComponent(row.company)}&cycle=all`)}
              emptyTitle="No matching campus recruitment records"
              emptyDescription="Clear search keywords or switch the batch filter to inspect all campus drives."
              columns={[
                {
                  key: 'company',
                  header: 'Employer & Roles',
                  sortable: true,
                  sortValue: (r) => r.company,
                  mobilePriority: 'primary',
                  render: (r) => (
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[var(--foreground)]">{r.company}</p>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        {r.roles.length > 0
                          ? r.roles
                              .map(
                                (role) =>
                                  `${role.role}${
                                    role.packageLpa ? ` (₹${role.packageLpa}L)` : ''
                                  }${role.students ? ` · ${role.students}` : ''}`,
                              )
                              .join(' | ')
                          : 'Role details unpublished'}
                      </p>
                      {r.linkedinPostedRelative && (
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          Update: {r.linkedinPostedRelative}
                        </p>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'batch',
                  header: 'Batch & Type',
                  sortable: true,
                  sortValue: (r) => r.batch,
                  mobilePriority: 'secondary',
                  render: (r) => (
                    <div className="flex flex-col items-start gap-1">
                      <span className="font-mono text-xs font-semibold tabular-nums">
                        Batch {r.batch}
                      </span>
                      <Badge
                        tone={r.type === 'internship' ? 'info' : 'neutral'}
                        label={r.type === 'internship' ? 'Internship' : 'Full-Time'}
                      />
                    </div>
                  ),
                },
                {
                  key: 'compensation',
                  header: 'CTC / Stipend',
                  align: 'right',
                  sortable: true,
                  sortValue: (r) => r.packageLpa ?? r.stipendInrPerMonth ?? -1,
                  mobilePriority: 'primary',
                  render: (r) => (
                    <span className="font-mono text-xs font-semibold tabular-nums">
                      {formatRecruitmentCompensation(r)}
                    </span>
                  ),
                },
                {
                  key: 'departments',
                  header: 'Departments',
                  mobilePriority: 'secondary',
                  render: (r) => (
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {r.departmentsPublished.length > 0
                        ? r.departmentsPublished.join(', ')
                        : 'Not Published'}
                    </span>
                  ),
                },
                {
                  key: 'selections',
                  header: 'Selections',
                  align: 'right',
                  sortable: true,
                  sortValue: (r) => r.selectionsCount,
                  mobilePriority: 'primary',
                  render: (r) => (
                    <span className="font-mono text-xs font-semibold tabular-nums text-[var(--primary)]">
                      {r.selectionsCount}
                    </span>
                  ),
                },
                {
                  key: 'sources',
                  header: 'Sources',
                  mobilePriority: 'secondary',
                  render: (r) => (
                    <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                      {r.sources.join(', ')}
                    </span>
                  ),
                },
              ]}
            />
          </SurfaceCard>
        ) : null
      }
      secondarySection={
        effectiveTab === 'overview' ? (
          <>
            <SurfaceCard tilt staggerMs={120} className="space-y-4">
              <div className="flex items-center justify-between">
                <Heading level={3}>Placement Readiness</Heading>
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--primary)]">
                  {data.profileCompletion.completedCount}/{data.profileCompletion.totalCount} checks
                </span>
              </div>
              <ReadinessRingGraphic
                value={readiness}
                ariaLabel={`Placement readiness score ${readiness} out of 100`}
              />
              <TrendSparkline
                points={readinessTrend}
                ariaLabel={`Readiness progression reaching ${readiness} percent`}
              />
              <p className="text-center text-xs text-[var(--muted-foreground)]">
                Cohort readiness trajectory
              </p>
              <ProgressBar
                label={`${data.profileCompletion.completedCount} of ${data.profileCompletion.totalCount} dossier checks passed`}
                value={readiness}
                max={100}
              />
              <ul className="space-y-1 border-t border-[var(--border)] pt-3">
                {data.profileCompletion.checklist.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={resolveChecklistRoute(item.id)}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 -mx-2 text-xs transition-colors hover:bg-[var(--surface-muted)]"
                    >
                      <span className="flex items-start gap-2 min-w-0">
                        <CheckCircle2
                          className={
                            item.completed
                              ? 'mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]'
                              : 'mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]/40'
                          }
                          aria-hidden="true"
                        />
                        <span
                          className={
                            item.completed ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'
                          }
                        >
                          {item.label}
                        </span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--muted-foreground)]/70" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                <span className="text-xs text-[var(--muted-foreground)]">
                  Next: {data.profileCompletion.nextStep}
                </span>
                <Button variant="outline" size="sm" onClick={() => navigate('/profile?open=edit')}>
                  Update Profile
                </Button>
              </div>
            </SurfaceCard>

            {(data.bookmarkedDrives?.length ?? 0) > 0 && (
              <SurfaceCard className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bookmark className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                    <Heading level={3}>Saved Drives Shortlist</Heading>
                  </div>
                  <Link to="/drives?saved=1" className="text-xs font-medium text-[var(--primary)] hover:underline">
                    Manage
                  </Link>
                </div>
                <ul className="divide-y divide-[var(--border)]">
                  {data.bookmarkedDrives?.map((drive) => (
                    <li key={drive.id} className="py-1 first:pt-0 last:pb-0">
                      <Link
                        to={`/drives?driveId=${drive.id}`}
                        className="flex items-start justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                            {drive.companyName}
                          </p>
                          <p className="truncate text-xs text-[var(--muted-foreground)]">
                            {formatRoleTitle(drive.roleTitle)} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatDriveCompensation(drive)}
                            </span>
                          </p>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)] shrink-0">
                          Due {format(new Date(drive.deadline), 'dd MMM')}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </SurfaceCard>
            )}

            <SurfaceCard className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Heading level={3}>Application Pipeline Strip</Heading>
                <Link to="/pipeline?tab=applications" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  Track all →
                </Link>
              </div>
              {data.applicationStageBreakdown.length === 0 ? (
                <Text muted size="xs">
                  No applications submitted yet. Browse eligible drives to start your pipeline.
                </Text>
              ) : (
                <div className="divide-y divide-[var(--border)] text-xs">
                  {data.applicationStageBreakdown.map((stage) => (
                    <Link
                      key={stage.status}
                      to={`/pipeline?tab=applications&status=${encodeURIComponent(stage.status)}`}
                      className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                    >
                      <span className="font-medium text-[var(--foreground)]">
                        {formatStageLabel(stage.status)}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--primary)]">
                        {stage.count}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </SurfaceCard>

            <SurfaceCard className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  <Heading level={3}>Campus Announcements</Heading>
                </div>
                <Link to="/notifications?tab=announcements" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  View all →
                </Link>
              </div>
              {(data.recentAnnouncements?.length ?? 0) === 0 ? (
                <Text muted size="xs">No active placement notices at the moment.</Text>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {data.recentAnnouncements?.slice(0, 3).map((ann) => (
                    <li key={ann.id} className="py-1 first:pt-0 last:pb-0">
                      <Link
                        to={ann.actionUrl ?? '/notifications?tab=announcements'}
                        className="block space-y-1 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                            {ann.title}
                          </p>
                          <Badge
                            tone={
                              ann.priority === 'urgent'
                                ? 'error'
                                : ann.priority === 'important'
                                  ? 'warning'
                                  : 'neutral'
                            }
                            label={ann.priority}
                          />
                        </div>
                        <p className="line-clamp-2 text-xs text-[var(--muted-foreground)]">
                          {formatCleanNotes(ann.message)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </>
        ) : undefined
      }
    />
  );
}

function RecruiterDashboardView() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: RecruiterTab = rawTab === 'analytics' ? 'analytics' : 'overview';

  const setTab = (next: RecruiterTab) => {
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      if (next === 'overview') {
        updated.delete('tab');
      } else {
        updated.set('tab', next);
      }
      return updated;
    });
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'recruiter'],
    queryFn: () => apiRequest<RecruiterDashboardSummary>('/api/dashboard/recruiter'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Could not load recruiter dashboard'}
        onRetry={() => void refetch()}
      />
    );
  }

  const deptColumns: DataColumn<RecruiterDashboardSummary['departmentBreakdown'][number]>[] = [
    {
      key: 'department',
      header: 'Department',
      sortable: true,
      sortValue: (row) => row.department,
      mobilePriority: 'primary',
      render: (row) => <span className="font-semibold">{row.department}</span>,
    },
    {
      key: 'count',
      header: 'Applicants',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.count,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold tabular-nums">{row.count}</span>,
    },
    {
      key: 'avgCgpa',
      header: 'Avg CGPA',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.avgCgpa,
      mobilePriority: 'secondary',
      render: (row) => <span className="font-mono tabular-nums">{row.avgCgpa.toFixed(2)}</span>,
    },
  ];

  const pipelineColumns: DataColumn<RecruiterDashboardSummary['pipelineBreakdown'][number]>[] = [
    {
      key: 'status',
      header: 'Pipeline Stage',
      sortable: true,
      sortValue: (row) => row.status,
      mobilePriority: 'primary',
      render: (row) => <span className="font-medium">{formatStageLabel(row.status)}</span>,
    },
    {
      key: 'count',
      header: 'Candidates',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.count,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold tabular-nums">{row.count}</span>,
    },
  ];

  return (
    <DashboardOverviewTemplate
      eyebrow="Recruiter Workspace"
      title={
        <>
          {data.companyName} <span className="grad">Hiring Portal</span>
        </>
      }
      subtitle={`${formatCleanDesignation(data.designation, data.companyName)} · Inspect college-verified student portfolios, schedule rounds, and manage applicants.`}
      headerAction={
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            leftIcon={<Award className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/pipeline?tab=offers')}
          >
            Offers ({data.metrics.companyOffersCount ?? 0})
          </Button>
          <Button
            variant="outline"
            leftIcon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/pipeline?tab=interviews')}
          >
            Interviews
          </Button>
          <Button
            variant="primary"
            leftIcon={<Users className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/talent')}
          >
            Verified Talent
          </Button>
        </div>
      }
      kpiGrid={
        <>
          <KpiMetricTile
            label="Active Campus Drives"
            value={data.metrics.activeDrives}
            context={`Open roles for ${data.companyName}`}
            icon={<Briefcase className="h-4 w-4" aria-hidden="true" />}
            to="/drives"
            staggerMs={0}
          />
          <KpiMetricTile
            label="Drive Applicants"
            value={data.metrics.totalApplicants}
            context="Scoped to your company drives"
            icon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
            to="/pipeline?tab=applications"
            staggerMs={70}
          />
          <KpiMetricTile
            label="Upcoming Interviews"
            value={data.metrics.upcomingInterviews}
            context={`${data.metrics.shortlistedOrInterviewing} candidates in review`}
            icon={<Clock className="h-4 w-4" aria-hidden="true" />}
            to="/pipeline?tab=interviews"
            staggerMs={140}
          />
          <KpiMetricTile
            label="Verified Student Dossiers"
            value={data.metrics.verifiedTalentPool}
            context="Opted-in candidates with college stamps"
            icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            to="/talent"
            staggerMs={210}
          />
        </>
      }
      tabs={
        <HubTabBar
          ariaLabel="Recruiter dashboard sections"
          activeId={activeTab}
          onChange={setTab}
          tabs={[
            { id: 'overview', label: 'Hiring Desk', count: data.recentApplications.length },
            { id: 'analytics', label: 'Funnel & Candidates', count: data.topVerifiedCandidates.length },
          ]}
        />
      }
      balancedGrid={activeTab === 'analytics'}
      primarySection={
        activeTab === 'overview' ? (
          <SurfaceCard>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <Heading level={2}>{data.companyName} Applicant Pipeline</Heading>
                <Text muted size="xs">
                  Click any candidate row to jump straight to their application dossier.
                </Text>
              </div>
              <Link to="/pipeline?tab=applications" className="text-xs font-medium text-[var(--primary)] hover:underline">
                Manage candidates
              </Link>
            </div>
            <DataTable
              caption="Company applicant pipeline"
              rows={data.recentApplications}
              getRowKey={(row) => row.id}
              onRowClick={(row) =>
                navigate(`/pipeline?tab=applications&search=${encodeURIComponent(row.studentName)}`)
              }
              emptyTitle={`No active applications for ${data.companyName} yet`}
              emptyDescription="Eligible students applying to your campus roles will appear here."
              columns={[
                {
                  key: 'studentName',
                  header: 'Candidate',
                  mobilePriority: 'primary',
                  render: (row) => (
                    <div>
                      <p className="font-semibold text-[var(--foreground)]">{row.studentName}</p>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        {row.studentDepartment} · CGPA {row.studentCgpa.toFixed(2)}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'roleTitle',
                  header: 'Role',
                  mobilePriority: 'secondary',
                  render: (row) => <span className="text-sm text-[var(--foreground)]">{row.roleTitle}</span>,
                },
                {
                  key: 'status',
                  header: 'Stage',
                  mobilePriority: 'primary',
                  render: (row) => <StatusBadge status={row.status} />,
                },
              ]}
            />
          </SurfaceCard>
        ) : (
          <>
            <ChartTableCard
              title="Applicants by Department"
              subtitle={`Distribution and academic standing of applicants for ${data.companyName} roles.`}
              rows={data.departmentBreakdown}
              columns={deptColumns}
              getRowKey={(row) => row.department}
              onRowClick={(row) =>
                navigate(`/pipeline?tab=applications&department=${encodeURIComponent(row.department)}`)
              }
              tableCaption="Company applicants by department"
              emptyTitle="No applicants segmented yet"
              emptyDescription="Department representation appears once students apply to your drives."
              renderChart={() => (
                <VerticalBarChart
                  ariaLabel={`${data.companyName} applicants by department`}
                  primaryLabel="Applicants"
                  items={data.departmentBreakdown.map((d) => ({
                    id: d.department,
                    label: d.department,
                    shortLabel: shortenDepartment(d.department),
                    value: d.count,
                    valueLabel: String(d.count),
                    detail: `Avg CGPA ${d.avgCgpa.toFixed(2)}`,
                  }))}
                />
              )}
            />

            <ChartTableCard
              title="Pipeline Stage Funnel"
              subtitle="Step-to-step candidate retention across your company hiring stages."
              rows={data.pipelineBreakdown}
              columns={pipelineColumns}
              getRowKey={(row) => row.status}
              tableCaption="Recruiter pipeline stages"
              onRowClick={(row) =>
                navigate(`/pipeline?tab=applications&status=${encodeURIComponent(row.status)}`)
              }
              renderChart={() => (
                <FunnelFlowChart
                  ariaLabel={`${data.companyName} pipeline stage funnel`}
                  steps={data.pipelineBreakdown.map((item) => ({
                    id: item.status,
                    label: formatStageLabel(item.status),
                    count: item.count,
                  }))}
                />
              )}
            />
          </>
        )
      }
      secondarySection={
        activeTab === 'overview' ? (
          <>
            {data.talentPolicyBreakdown && (
              <SurfaceCard className="space-y-3">
                <div className="flex items-center justify-between">
                  <Heading level={3}>Talent Pool Availability</Heading>
                  <Link to="/talent" className="text-xs font-medium text-[var(--primary)] hover:underline">
                    Filter pool
                  </Link>
                </div>
                <div className="divide-y divide-[var(--border)] text-xs">
                  <Link
                    to="/talent?eligibility=unplaced"
                    className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <span className="text-[var(--muted-foreground)]">Unplaced &amp; Open</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--success)]">
                      {data.talentPolicyBreakdown.unplacedCount}
                    </span>
                  </Link>
                  <Link
                    to="/talent?eligibility=upgrade_eligible"
                    className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <span className="text-[var(--muted-foreground)]">Upgrade Eligible</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--primary)]">
                      {data.talentPolicyBreakdown.upgradeEligibleCount}
                    </span>
                  </Link>
                  <Link
                    to="/talent"
                    className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <span className="text-[var(--muted-foreground)]">Total Consenting Pool</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                      {data.talentPolicyBreakdown.totalConsenting}
                    </span>
                  </Link>
                </div>
              </SurfaceCard>
            )}

            <SurfaceCard className="space-y-3">
              <div className="flex items-center justify-between">
                <Heading level={3}>Recruiter Funnel Actions</Heading>
                <Link to="/pipeline?tab=offers" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  Offers &amp; Pipeline →
                </Link>
              </div>
              <div className="divide-y divide-[var(--border)] text-xs">
                <Link
                  to="/talent?shortlisted=1"
                  className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                >
                  <span className="inline-flex items-center gap-1.5 text-[var(--muted-foreground)]">
                    <Bookmark className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                    Shortlisted Candidates
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                    {data.metrics.shortlistedCount ?? 0}
                  </span>
                </Link>
                <Link
                  to="/talent"
                  className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                >
                  <span className="inline-flex items-center gap-1.5 text-[var(--muted-foreground)]">
                    <Send className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                    Direct Invites Sent
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                    {data.metrics.invitesSentCount ?? 0}
                  </span>
                </Link>
                <Link
                  to="/pipeline?tab=offers"
                  className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                >
                  <span className="inline-flex items-center gap-1.5 text-[var(--muted-foreground)]">
                    <Award className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                    Company Offers Extended
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--success)]">
                    {data.metrics.companyOffersCount ?? 0}
                  </span>
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => navigate('/drives')}>
                  Company Drives
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigate('/talent')}>
                  Shortlist &amp; Invite
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigate('/analytics')}>
                  Hiring Analytics
                </Button>
              </div>
            </SurfaceCard>

            {data.pipelineBreakdown.length > 0 && (
              <SurfaceCard className="space-y-3">
                <div className="flex items-center justify-between">
                  <Heading level={3}>Stage Quick Filter</Heading>
                  <button
                    type="button"
                    onClick={() => setTab('analytics')}
                    className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    Funnel view →
                  </button>
                </div>
                <div className="divide-y divide-[var(--border)] text-xs">
                  {data.pipelineBreakdown.map((stage) => (
                    <Link
                      key={stage.status}
                      to={`/pipeline?tab=applications&status=${encodeURIComponent(stage.status)}`}
                      className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                    >
                      <StatusBadge status={stage.status as ApplicationStatus} />
                      <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                        {stage.count} candidates
                      </span>
                    </Link>
                  ))}
                </div>
              </SurfaceCard>
            )}

            {data.companyProfile && (
              <SurfaceCard className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
                  <span className="inline-flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                    {data.companyProfile.industry}
                  </span>
                  <Link to="/drives?tab=companies" className="font-medium text-[var(--primary)] hover:underline">
                    Edit Profile
                  </Link>
                </div>
                <Heading level={3}>{data.companyProfile.name}</Heading>
                <Text muted size="xs">
                  {formatCleanCompanyOverview(data.companyProfile.overview, data.companyProfile)}
                </Text>
                <p className="text-xs font-medium text-[var(--foreground)]">
                  HQ: {data.companyProfile.headquarters} · {data.companyProfile.tier}
                </p>
              </SurfaceCard>
            )}
          </>
        ) : (
          <SurfaceCard className="space-y-3">
            <div className="flex items-center justify-between">
              <Heading level={3}>Top Verified Candidates</Heading>
              <Link to="/talent" className="text-xs font-medium text-[var(--primary)] hover:underline">
                Full directory
              </Link>
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {data.topVerifiedCandidates.map((candidate) => (
                <li key={candidate.profile.id} className="py-1.5 first:pt-0 last:pb-0">
                  <Link
                    to={`/talent?search=${encodeURIComponent(candidate.profile.fullName)}`}
                    className="block space-y-1.5 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[var(--foreground)]">
                        {candidate.profile.fullName}
                      </p>
                      <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                        {candidate.profile.cgpa.toFixed(2)} CGPA
                      </span>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {candidate.profile.department} · {candidate.verifiedProjectCount} verified projects ·{' '}
                      {candidate.verifiedAchievementCount} verified awards
                    </p>
                    <VerificationBadge status="verified" />
                  </Link>
                </li>
              ))}
            </ul>
          </SurfaceCard>
        )
      }
    />
  );
}

function StaffDashboardView() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: StaffTab = rawTab === 'coverage' ? 'coverage' : 'overview';

  const setTab = (next: StaffTab) => {
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      if (next === 'overview') {
        updated.delete('tab');
      } else {
        updated.set('tab', next);
      }
      return updated;
    });
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'staff'],
    queryFn: () => apiRequest<StaffDashboardSummary>('/api/dashboard/staff'),
  });

  const isCampusOfficer = Boolean(data && !data.assignedDepartment);
  const outreachQuery = useQuery<{ items: CompanyOutreachRecord[] }>({
    queryKey: ['outreach', 'dashboard'],
    queryFn: listCompanyOutreach,
    enabled: isCampusOfficer,
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Could not load placement staff dashboard'}
        onRetry={() => void refetch()}
      />
    );
  }

  const deptColumns: DataColumn<StaffDashboardSummary['departmentBreakdown'][number]>[] = [
    {
      key: 'department',
      header: 'Department',
      sortable: true,
      sortValue: (row) => row.department,
      mobilePriority: 'primary',
      render: (row) => <span className="font-semibold">{row.department}</span>,
    },
    {
      key: 'applications',
      header: 'Applications',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.applications,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold tabular-nums">{row.applications}</span>,
    },
    {
      key: 'verifiedItems',
      header: 'Verified Items',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.verifiedItems,
      mobilePriority: 'secondary',
      render: (row) => <span className="font-mono tabular-nums text-[var(--success)]">{row.verifiedItems}</span>,
    },
  ];

  const pendingDocuments = data.metrics.pendingDocuments ?? 0;
  const pendingAcademicClaims = data.metrics.pendingAcademicClaims ?? 0;
  const verifiedStudentsCount = data.metrics.verifiedStudentsCount ?? 0;
  const totalDepartmentStudents = data.metrics.totalDepartmentStudents ?? 0;
  const outreachLeads = outreachQuery.data?.items ?? [];
  const activeOutreachCount = outreachLeads.filter(
    (lead) => lead.stage !== 'deferred' && lead.stage !== 'onboarded',
  ).length;

  return (
    <DashboardOverviewTemplate
      eyebrow={
        isCampusOfficer
          ? 'KLE Tech Placement & Corporate Relations · Placement Officer'
          : 'Faculty Academic & Claim Authenticator'
      }
      title={
        data.assignedDepartment ? (
          <>
            {data.assignedDepartment} <span className="grad">Verification Desk</span>
          </>
        ) : (
          <>
            Campus Placement <span className="grad">Officer Desk</span>
          </>
        )
      }
      subtitle={
        data.assignedDepartment
          ? `Focused faculty verifier workspace for ${data.assignedDepartment}. Authenticate student PDF resumes, transcripts, CGPA/10th/12th marks, projects, and awards.`
          : 'Coordinate corporate outreach to bring recruiters on campus, manage end-to-end hiring drives & HR sign-offs, and oversee batch verification readiness.'
      }
      headerAction={
        isCampusOfficer ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              leftIcon={<Briefcase className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/drives?tab=outreach')}
            >
              Corporate Outreach
            </Button>
            <Button
              variant="outline"
              leftIcon={<Layers className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/pipeline')}
            >
              Hiring Pipeline
            </Button>
            <Button
              variant="primary"
              leftIcon={<FolderGit2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/verifications')}
            >
              Verify Ledger ({data.metrics.pendingVerifications})
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              leftIcon={<ClipboardCheck className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/roster')}
            >
              Dept Roster
            </Button>
            <Button
              variant="primary"
              leftIcon={<FolderGit2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/verifications')}
            >
              Verify Claims ({data.metrics.pendingVerifications})
            </Button>
          </div>
        )
      }
      kpiGrid={
        isCampusOfficer ? (
          <>
            <KpiMetricTile
              label="Active Outreach Leads"
              value={activeOutreachCount}
              context={`${outreachLeads.length} total corporate contacts tracked`}
              icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
              to="/drives?tab=outreach"
              staggerMs={0}
            />
            <KpiMetricTile
              label="Open Campus Drives"
              value={data.metrics.openDrives}
              context={`${data.metrics.totalApplications} total applications in pipeline`}
              icon={<Briefcase className="h-4 w-4" aria-hidden="true" />}
              to="/drives"
              staggerMs={70}
            />
            <KpiMetricTile
              label="Interviews & Offers"
              value={`${data.metrics.interviewsScheduled} / ${data.metrics.offersIssued}`}
              context="Scheduled interviews vs formal offers issued"
              icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
              to="/pipeline?tab=interviews"
              staggerMs={140}
            />
            <KpiMetricTile
              label="Cohort Verified Readiness"
              value={`${verifiedStudentsCount}/${totalDepartmentStudents}`}
              context={`${data.metrics.pendingVerifications} pending verification claims`}
              icon={<UserCheck className="h-4 w-4" aria-hidden="true" />}
              to="/roster?tab=readiness"
              staggerMs={210}
            />
          </>
        ) : (
          <>
            <KpiMetricTile
              label="Pending Claims"
              value={data.metrics.pendingVerifications}
              context="Total projects, awards, PDFs & marks queued"
              icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
              to="/verifications?tab=claims"
              staggerMs={0}
            />
            <KpiMetricTile
              label="PDF Docs Pending"
              value={pendingDocuments}
              context="Uploaded resume & transcript PDFs to review"
              icon={<FileText className="h-4 w-4" aria-hidden="true" />}
              to="/verifications?tab=claims&category=document"
              staggerMs={70}
            />
            <KpiMetricTile
              label="Academic Marks Pending"
              value={pendingAcademicClaims}
              context="CGPA, 10th & 12th score attestations"
              icon={<GraduationCap className="h-4 w-4" aria-hidden="true" />}
              to="/verifications?tab=claims&category=academic"
              staggerMs={140}
            />
            <KpiMetricTile
              label="Verified Dept Students"
              value={`${verifiedStudentsCount}/${totalDepartmentStudents}`}
              context="Students with faculty-attested academic records"
              icon={<UserCheck className="h-4 w-4" aria-hidden="true" />}
              to="/roster"
              staggerMs={210}
            />
          </>
        )
      }
      tabs={
        <HubTabBar
          ariaLabel="Placement staff dashboard sections"
          activeId={activeTab}
          onChange={setTab}
          tabs={[
            {
              id: 'overview',
              label: isCampusOfficer ? 'Operations Desk' : 'Verification Desk',
              count: data.metrics.pendingVerifications,
            },
            {
              id: 'coverage',
              label: 'Department Coverage',
              count: data.departmentBreakdown.length,
            },
          ]}
        />
      }
      balancedGrid={activeTab === 'overview'}
      primarySection={
        activeTab === 'overview' ? (
          <>
            {data.metrics.pendingVerifications > 0 ? (
              <Alert
                tone="warning"
                title={`${data.metrics.pendingVerifications} student dossier claim(s) awaiting ${
                  isCampusOfficer ? 'ledger / officer' : 'faculty'
                } authentication`}
                description="Inspect PDF resumes & transcripts alongside academic CGPA/marks, KLE Tech certifications, and project repos."
                action={
                  <Button size="sm" variant="primary" onClick={() => navigate('/verifications')}>
                    Open Verify Desk
                  </Button>
                }
              />
            ) : (
              <Alert
                tone="success"
                title="All student verification claims in scope are clear"
                description="New student PDF uploads, CGPA edits, and portfolio claims will automatically route here."
                action={
                  <Button size="sm" variant="outline" onClick={() => navigate('/roster')}>
                    View Cohort Roster
                  </Button>
                }
              />
            )}

            {data.policyConfig && (
              <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">
                    Active Campus Policy Rules (Reference)
                  </p>
                  <p className="font-mono tabular-nums text-[var(--muted-foreground)]">
                    Dream ≥ {formatLpa(data.policyConfig.dreamMinInr)} · Super-Dream ≥{' '}
                    {formatLpa(data.policyConfig.superDreamMinInr)} · Max{' '}
                    {data.policyConfig.maxActiveApplications} active apps ·{' '}
                    {data.policyConfig.upgradeMultiplier.toFixed(2)}x upgrade rule
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(isCampusOfficer ? '/pipeline' : '/verifications')}
                  >
                    {isCampusOfficer ? 'Manage Pipeline' : 'Batch Verify'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => navigate('/roster')}>
                    Export Roster
                  </Button>
                </div>
              </SurfaceCard>
            )}

            {isCampusOfficer && (
              <SurfaceCard className="space-y-3">
                <div className="flex items-center justify-between">
                  <Heading level={3}>Corporate Outreach Pipeline</Heading>
                  <Link
                    to="/drives?tab=outreach"
                    className="text-xs font-medium text-[var(--primary)] hover:underline"
                  >
                    Open tracker →
                  </Link>
                </div>
                {outreachLeads.length === 0 ? (
                  <Text muted size="xs">No corporate outreach leads logged yet.</Text>
                ) : (
                  <ul className="divide-y divide-[var(--border)]">
                    {outreachLeads.slice(0, 4).map((lead) => (
                      <li key={lead.id} className="py-1 first:pt-0 last:pb-0">
                        <Link
                          to={`/drives?tab=outreach&search=${encodeURIComponent(lead.companyName)}`}
                          className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                              {lead.companyName}
                            </p>
                            <p className="truncate text-xs text-[var(--muted-foreground)]">
                              {lead.hrContactName} · {lead.targetRoles[0] ?? lead.industry}
                            </p>
                          </div>
                          <Badge
                            tone={
                              lead.stage === 'drive_scheduled' || lead.stage === 'onboarded'
                                ? 'success'
                                : lead.stage === 'jd_received'
                                  ? 'info'
                                  : 'warning'
                            }
                            label={lead.stage.replace(/_/g, ' ')}
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </SurfaceCard>
            )}
          </>
        ) : (
          <ChartTableCard
            title={
              isCampusOfficer ? 'Campus-Wide Department Coverage' : 'Department Verified Coverage'
            }
            subtitle="Student activity and faculty-verified dossier coverage across departments in scope. Click any row to open that department roster."
            rows={data.departmentBreakdown}
            columns={deptColumns}
            getRowKey={(row) => row.department}
            tableCaption="Department applications and verified items"
            onRowClick={(row) => navigate(`/roster?department=${encodeURIComponent(row.department)}`)}
            renderChart={() => (
              <VerticalBarChart
                ariaLabel="Department verified portfolios and applications"
                primaryLabel="Applications"
                secondaryLabel="Verified Items"
                items={data.departmentBreakdown.map((d) => ({
                  id: d.department,
                  label: d.department,
                  shortLabel: shortenDepartment(d.department),
                  value: d.applications,
                  secondaryValue: d.verifiedItems,
                }))}
              />
            )}
          />
        )
      }
      secondarySection={
        activeTab === 'overview' ? (
          <>
            <SurfaceCard className="space-y-3">
              <div className="flex items-center justify-between">
                <Heading level={3}>Active Campus Drives</Heading>
                <Link to="/drives" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  View drives →
                </Link>
              </div>
              {data.activeDrives.length === 0 ? (
                <Text muted size="xs">No open campus drives currently scheduled.</Text>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {data.activeDrives.map((drive) => (
                    <li key={drive.id} className="py-1 first:pt-0 last:pb-0">
                      <Link
                        to={`/drives?driveId=${drive.id}`}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                            {drive.companyName}
                          </p>
                          <p className="truncate text-xs text-[var(--muted-foreground)]">
                            {formatRoleTitle(drive.roleTitle)} ·{' '}
                            {drive.minCgpa > 0 ? `Min ${drive.minCgpa.toFixed(2)} CGPA` : 'CGPA Unpublished'}
                          </p>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)] shrink-0">
                          {formatDriveCompensation(drive)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>

            <SurfaceCard className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  <Heading level={3}>{isCampusOfficer ? 'Campus Notices' : 'Department Notices'}</Heading>
                </div>
                <Link to="/notifications" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  Broadcast →
                </Link>
              </div>
              {(data.recentAnnouncements?.length ?? 0) === 0 ? (
                <Text muted size="xs">No recent announcements published.</Text>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {data.recentAnnouncements?.slice(0, 3).map((ann) => (
                    <li key={ann.id} className="py-1 first:pt-0 last:pb-0">
                      <Link
                        to={ann.actionUrl ?? '/notifications?tab=announcements'}
                        className="block space-y-1 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                            {ann.title}
                          </p>
                          <Badge
                            tone={
                              ann.priority === 'urgent'
                                ? 'error'
                                : ann.priority === 'important'
                                  ? 'warning'
                                  : 'neutral'
                            }
                            label={ann.priority}
                          />
                        </div>
                        <p className="line-clamp-2 text-xs text-[var(--muted-foreground)]">
                          {formatCleanNotes(ann.message)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </>
        ) : undefined
      }
    />
  );
}

function AdminDashboardView() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: AdminTab = rawTab === 'outcomes' ? 'outcomes' : 'overview';

  const setTab = (next: AdminTab) => {
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      if (next === 'overview') {
        updated.delete('tab');
      } else {
        updated.set('tab', next);
      }
      return updated;
    });
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: () => apiRequest<AdminDashboardSummary>('/api/dashboard/admin/summary'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Could not load executive summary'}
        onRetry={() => void refetch()}
      />
    );
  }

  const deptColumns: DataColumn<AdminDashboardSummary['departmentBreakdown'][number]>[] = [
    {
      key: 'department',
      header: 'Department',
      sortable: true,
      sortValue: (row) => row.department,
      mobilePriority: 'primary',
      render: (row) => <span className="font-semibold">{row.department}</span>,
    },
    {
      key: 'students',
      header: 'Cohort Size',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.totalStudents,
      mobilePriority: 'secondary',
      render: (row) => <span className="font-mono tabular-nums">{row.totalStudents}</span>,
    },
    {
      key: 'placed',
      header: 'Placed',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.placedCount,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono tabular-nums">{row.placedCount}</span>,
    },
    {
      key: 'avgPkg',
      header: 'Avg CTC (INR)',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.averagePackage,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono tabular-nums">
          {row.averagePackage > 0 ? formatLpa(row.averagePackage) : '—'}
        </span>
      ),
    },
  ];

  const offerColumns: DataColumn<AdminDashboardSummary['offerStatusBreakdown'][number]>[] = [
    {
      key: 'status',
      header: 'Offer Decision',
      sortable: true,
      sortValue: (row) => row.status,
      mobilePriority: 'primary',
      render: (row) => <StatusBadge status={row.status as OfferStatus} kind="offer" />,
    },
    {
      key: 'count',
      header: 'Offers',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.count,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold tabular-nums">{row.count}</span>,
    },
    {
      key: 'avgPackage',
      header: 'Avg CTC',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.avgPackage,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums">
          {row.avgPackage > 0 ? formatLpa(row.avgPackage) : '—'}
        </span>
      ),
    },
  ];

  const totalOffersCount = data.offerStatusBreakdown.reduce((sum, s) => sum + s.count, 0);

  return (
    <DashboardOverviewTemplate
      eyebrow="KLE Tech Batch 2026–27 · Institutional Governance"
      title={
        <>
          Executive Placement <span className="grad">Governance</span>
        </>
      }
      subtitle="KLE Technological University cohort conversion outcomes, verified credentials, INR CTC benchmarks, and compliance audit activity."
      headerAction={
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            leftIcon={<UserCheck className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/governance?tab=users&status=pending_approval')}
          >
            Governance ({data.metrics.pendingUserApprovals ?? 0})
          </Button>
          <Button
            variant="outline"
            leftIcon={<ClipboardCheck className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/roster')}
          >
            Batch Roster
          </Button>
          <Button
            variant="outline"
            leftIcon={<Terminal className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/platform')}
          >
            Platform Studio
          </Button>
          <Button variant="primary" onClick={() => navigate('/roster?tab=analytics')}>
            Cohort Analytics
          </Button>
        </div>
      }
      kpiGrid={
        <>
          <KpiMetricTile
            label="Cohort Placement Rate"
            value={`${data.metrics.placementRatePercent}%`}
            context={`${data.metrics.placedStudents} of ${data.metrics.totalStudents} eligible students`}
            icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
            to="/roster"
            staggerMs={0}
          />
          <KpiMetricTile
            label="Median Accepted CTC"
            value={
              data.metrics.medianPackageInr > 0
                ? formatLpa(data.metrics.medianPackageInr)
                : '—'
            }
            context={
              data.metrics.medianPackageInr > 0
                ? `${formatInr(data.metrics.medianPackageInr)} annual CTC`
                : 'Awaiting accepted offers'
            }
            icon={<Award className="h-4 w-4" aria-hidden="true" />}
            to="/roster?tab=offers"
            staggerMs={70}
          />
          <KpiMetricTile
            label="Verified Portfolio Items"
            value={data.metrics.verifiedPortfolioItems}
            context={`${data.metrics.totalOffersAccepted} accepted offers across campus`}
            icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
            to="/verifications?tab=claims&status=verified"
            staggerMs={140}
          />
          <KpiMetricTile
            label="Compliance Audit Events"
            value={data.metrics.auditEventsCount}
            context={`${data.metrics.pendingDeletionRequests} pending privacy erasure · ${data.metrics.pendingUserApprovals ?? 0} pending approvals`}
            icon={<ClipboardList className="h-4 w-4" aria-hidden="true" />}
            to="/governance?tab=audit"
            staggerMs={210}
          />
        </>
      }
      tabs={
        <HubTabBar
          ariaLabel="Executive governance sections"
          activeId={activeTab}
          onChange={setTab}
          tabs={[
            {
              id: 'overview',
              label: 'Executive Pulse',
              count: (data.metrics.pendingUserApprovals ?? 0) + data.metrics.pendingDeletionRequests,
            },
            {
              id: 'outcomes',
              label: 'Cohort & Tiers',
              count: data.departmentBreakdown.length,
            },
          ]}
        />
      }
      balancedGrid={activeTab === 'outcomes'}
      primarySection={
        activeTab === 'overview' ? (
          <>
            {(data.metrics.pendingUserApprovals ?? 0) > 0 && (
              <Alert
                tone="warning"
                title={`${data.metrics.pendingUserApprovals} faculty / recruiter signup request(s) awaiting Dean approval`}
                description="Review new faculty verifier and company recruiter registrations before granting portal access."
                action={
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => navigate('/governance?tab=users&status=pending_approval')}
                  >
                    Review User Queue
                  </Button>
                }
              />
            )}

            <SurfaceCard variant="panel" staggerMs={90} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Heading level={2}>Offer Conversion 3D Skyline</Heading>
                <Link to="/roster?tab=offers" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  Inspect offers
                </Link>
              </div>
              <HiringSkyline3D
                ariaLabel="Executive offer status 3D skyline"
                items={data.offerStatusBreakdown.map((o) => ({
                  id: o.status,
                  label: formatStageLabel(o.status),
                  count: o.count,
                  detail: o.avgPackage > 0 ? `Avg ${formatLpa(o.avgPackage)}` : undefined,
                }))}
              />
            </SurfaceCard>

            <SurfaceCard className="space-y-3">
              <div className="flex items-center justify-between">
                <Heading level={3}>Recent Offer Decisions</Heading>
                <Link to="/roster?tab=offers" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  All offers
                </Link>
              </div>
              <ul className="divide-y divide-[var(--border)]">
                {data.recentOffers.map((offer) => (
                  <li key={offer.id} className="py-1 first:pt-0 last:pb-0">
                    <Link
                      to={`/roster?tab=offers&search=${encodeURIComponent(offer.studentName)}`}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                          {offer.studentName}
                        </p>
                        <p className="truncate text-xs text-[var(--muted-foreground)]">
                          {offer.companyName} · {formatOfferCompensation(offer)}
                        </p>
                      </div>
                      <StatusBadge status={offer.status} kind="offer" />
                    </Link>
                  </li>
                ))}
              </ul>
            </SurfaceCard>
          </>
        ) : (
          <ChartTableCard
            title="Department Placement Outcomes"
            subtitle="Compare total cohort size vs placed students visually or click any row to inspect that department roster."
            rows={data.departmentBreakdown}
            columns={deptColumns}
            getRowKey={(row) => row.department}
            tableCaption="Department placement metrics"
            onRowClick={(row) => navigate(`/roster?department=${encodeURIComponent(row.department)}`)}
            renderChart={() => (
              <VerticalBarChart
                ariaLabel="Department cohort size versus placed students"
                primaryLabel="Cohort Size"
                secondaryLabel="Placed Students"
                items={data.departmentBreakdown.map((d) => ({
                  id: d.department,
                  label: d.department,
                  shortLabel: shortenDepartment(d.department),
                  value: d.totalStudents,
                  secondaryValue: d.placedCount,
                  detail: d.averagePackage > 0 ? `Avg ${formatLpa(d.averagePackage)}` : 'No offers yet',
                }))}
              />
            )}
          />
        )
      }
      secondarySection={
        activeTab === 'overview' ? (
          <>
            {data.tierDistribution && (
              <SurfaceCard className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Heading level={3}>Accepted Offers by Tier</Heading>
                  <Link to="/governance?tab=policy" className="text-xs font-medium text-[var(--primary)] hover:underline">
                    Policy &amp; Waivers →
                  </Link>
                </div>
                <div className="divide-y divide-[var(--border)] text-xs">
                  <Link
                    to="/roster?tab=offers&tier=standard"
                    className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <CompensationTierBadge tier="standard" />
                    <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                      {data.tierDistribution.standard} accepted
                    </span>
                  </Link>
                  <Link
                    to="/roster?tab=offers&tier=dream"
                    className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <CompensationTierBadge tier="dream" />
                    <span className="font-mono font-semibold tabular-nums text-[var(--primary)]">
                      {data.tierDistribution.dream} accepted
                    </span>
                  </Link>
                  <Link
                    to="/roster?tab=offers&tier=super_dream"
                    className="flex items-center justify-between rounded-[var(--radius-sm)] px-2 py-2.5 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                  >
                    <CompensationTierBadge tier="super_dream" />
                    <span className="font-mono font-semibold tabular-nums text-[var(--success)]">
                      {data.tierDistribution.superDream} accepted
                    </span>
                  </Link>
                </div>
                {data.policyConfig && (
                  <Link
                    to="/governance?tab=policy"
                    className="block font-mono text-[11px] tabular-nums text-[var(--primary)] hover:underline"
                  >
                    Cap {data.policyConfig.maxActiveApplications} apps · Upgrade ≥{' '}
                    {data.policyConfig.upgradeMultiplier.toFixed(2)}x CTC →
                  </Link>
                )}
              </SurfaceCard>
            )}

            <SurfaceCard className="space-y-3">
              <div className="flex items-center justify-between">
                <Heading level={3}>Privacy Deletion Queue</Heading>
                <Link to="/governance?tab=deletions" className="text-xs font-medium text-[var(--primary)] hover:underline">
                  Review
                </Link>
              </div>
              {data.deletionRequests.length === 0 ? (
                <Text muted size="xs">No active deletion requests.</Text>
              ) : (
                <ul className="space-y-2.5">
                  {data.deletionRequests.map((req) => (
                    <li key={req.id}>
                      <Link
                        to="/governance?tab=deletions"
                        className="block rounded-[var(--radius-md)] border border-[var(--border)] p-3 transition-colors hover:border-[var(--primary)]/50 hover:bg-[var(--surface-muted)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--foreground)]">
                            {req.userEmail}
                          </span>
                          <Badge
                            tone={
                              req.status === 'completed'
                                ? 'success'
                                : req.status === 'cancelled'
                                  ? 'error'
                                  : 'warning'
                            }
                            label={req.status}
                          />
                        </div>
                        <p className="mt-1 text-xs text-[var(--muted-foreground)]">{req.reason}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SurfaceCard>
          </>
        ) : (
          <ChartTableCard
            title="Offer Decisions Breakdown"
            subtitle="Distribution of formal campus offers across response statuses."
            rows={data.offerStatusBreakdown}
            columns={offerColumns}
            getRowKey={(row) => row.status}
            tableCaption="Offer status distribution"
            onRowClick={(row) => navigate(`/roster?tab=offers&status=${encodeURIComponent(row.status)}`)}
            renderChart={() => (
              <DonutBreakdownChart
                ariaLabel="Campus offer status breakdown"
                centerLabel="Offers"
                centerValue={totalOffersCount}
                slices={data.offerStatusBreakdown.map((o) => ({
                  id: o.status,
                  label: formatStageLabel(o.status),
                  value: o.count,
                  color:
                    o.status === 'accepted'
                      ? 'var(--success)'
                      : o.status === 'declined'
                        ? 'var(--error)'
                        : 'var(--warning)',
                  detail: o.avgPackage > 0 ? `Avg ${formatLpa(o.avgPackage)}` : undefined,
                }))}
              />
            )}
          />
        )
      }
    />
  );
}

export function DashboardPage() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <ErrorState
        title="Sign in required"
        message="Sign in with your institutional or recruiter email and password to access Placify."
        onRetry={() => navigate('/login')}
      />
    );
  }

  if (user.role === 'admin') {
    return <AdminDashboardView />;
  }
  if (user.role === 'staff') {
    return <StaffDashboardView />;
  }
  if (user.role === 'recruiter') {
    return <RecruiterDashboardView />;
  }
  return <StudentDashboardView />;
}
