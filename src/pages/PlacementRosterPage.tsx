import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  AlertTriangle,
  Award,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  GraduationCap,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnalyticsPrepPage } from './AnalyticsPrepPage.tsx';
import { OffersPage } from './OffersPage.tsx';
import {
  STUDENT_PLACEMENT_OUTCOMES,
  isCampusPlacementOfficer,
  type OfficerCohortReadinessSummary,
  type PlacementRosterResponse,
  type StudentPlacementOutcome,
  type StudentPlacementRosterItem,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.ts';
import {
  apiRequest,
  getInMemoryAuthToken,
  getOfficerCohortReadiness,
} from '../lib/api-client.ts';
import { formatInr, formatLpa, formatLpaRange } from '../lib/format-inr.ts';
import { formatCleanNotes } from '../lib/format-provenance.ts';
import {
  DataTable,
  FilterToolbar,
  HubTabBar,
  KpiMetricTile,
  SlideOverDrawer,
  StatusBadge,
  useToast,
  type DataColumn,
} from '../components/composites/index.ts';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Divider,
  ErrorState,
  Heading,
  Select,
  Skeleton,
  SurfaceCard,
  Text,
  type SemanticTone,
} from '../components/primitives/index.ts';
import { DataTableDirectoryTemplate, PageHeader } from '../components/templates/index.ts';

const OUTCOME_META: Readonly<
  Record<StudentPlacementOutcome, { label: string; tone: SemanticTone }>
> = {
  placed: { label: 'Placed', tone: 'success' },
  offer_pending: { label: 'Offer Pending', tone: 'warning' },
  interviewing: { label: 'Interviewing', tone: 'info' },
  in_review: { label: 'In Review', tone: 'primary' },
  unplaced: { label: 'Awaiting Shortlist', tone: 'neutral' },
};

const OUTCOME_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'all', label: 'All Outcomes' },
  { value: 'placed', label: 'Placed' },
  { value: 'offer_pending', label: 'Offer Pending' },
  { value: 'interviewing', label: 'Interviewing' },
  { value: 'in_review', label: 'In Review' },
  { value: 'unplaced', label: 'Unplaced' },
];

type RosterTab = 'roster' | 'readiness' | 'offers' | 'analytics';

export function PlacementRosterPage() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const isAdminHub = isCampusPlacementOfficer(user);
  const canVerifyRoadmap = can('roadmap:verify');
  const showHubTabs = isAdminHub || canVerifyRoadmap;
  const rawTab = searchParams.get('tab');
  const activeTab: RosterTab =
    isAdminHub && rawTab === 'offers'
      ? 'offers'
      : isAdminHub && rawTab === 'analytics'
        ? 'analytics'
        : canVerifyRoadmap && rawTab === 'readiness'
          ? 'readiness'
          : 'roster';

  const handleTabChange = (nextTab: RosterTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const debouncedSearch = useDebouncedValue(search, 220);
  const [outcomeFilter, setOutcomeFilter] = useState<string>(() => {
    const raw = searchParams.get('outcome');
    return raw && STUDENT_PLACEMENT_OUTCOMES.includes(raw as StudentPlacementOutcome) ? raw : 'all';
  });
  const [departmentFilter, setDepartmentFilter] = useState<string>(
    () => searchParams.get('department') ?? 'all',
  );
  const [companyFilter, setCompanyFilter] = useState<string>(
    () => searchParams.get('company') ?? 'all',
  );
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentPlacementRosterItem | null>(null);
  const [cachedFilterOptions, setCachedFilterOptions] = useState<{
    departments: string[];
    companies: string[];
  } | null>(null);

  useEffect(() => {
    const urlDept = searchParams.get('department');
    const urlOutcome = searchParams.get('outcome');
    const urlCompany = searchParams.get('company');
    const urlSearch = searchParams.get('search');
    if (urlDept !== null) setDepartmentFilter(urlDept);
    if (urlOutcome !== null) {
      setOutcomeFilter(
        STUDENT_PLACEMENT_OUTCOMES.includes(urlOutcome as StudentPlacementOutcome)
          ? urlOutcome
          : 'all',
      );
    }
    if (urlCompany !== null) setCompanyFilter(urlCompany);
    if (urlSearch !== null) setSearch(urlSearch);
  }, [searchParams]);

  const queryParams = new URLSearchParams();
  if (outcomeFilter !== 'all' && STUDENT_PLACEMENT_OUTCOMES.includes(outcomeFilter as StudentPlacementOutcome)) {
    queryParams.set('outcome', outcomeFilter);
  }
  if (departmentFilter !== 'all') {
    queryParams.set('department', departmentFilter);
  }
  if (companyFilter !== 'all') {
    queryParams.set('company', companyFilter);
  }
  if (debouncedSearch.trim().length > 0) {
    queryParams.set('search', debouncedSearch.trim());
  }

  const rosterQuery = useQuery({
    queryKey: [
      'roster',
      'placements',
      outcomeFilter,
      departmentFilter,
      companyFilter,
      debouncedSearch,
      user?.uid,
    ],
    queryFn: () => {
      const qs = queryParams.toString();
      return apiRequest<PlacementRosterResponse>(
        qs ? `/api/roster/placements?${qs}` : '/api/roster/placements',
      );
    },
    placeholderData: keepPreviousData,
  });

  const cohortReadinessQuery = useQuery<OfficerCohortReadinessSummary>({
    queryKey: ['officer-cohort-readiness', user?.uid],
    queryFn: getOfficerCohortReadiness,
    enabled: can('roadmap:verify'),
  });

  const isUnfiltered =
    outcomeFilter === 'all' &&
    departmentFilter === 'all' &&
    companyFilter === 'all' &&
    debouncedSearch.trim().length === 0;

  useEffect(() => {
    if (!isUnfiltered || !rosterQuery.data?.items) return;
    const depts = new Set<string>();
    const companies = new Set<string>();
    for (const item of rosterQuery.data.items) {
      depts.add(item.department);
      for (const app of item.applications) {
        companies.add(app.companyName);
      }
      for (const offer of item.offers) {
        companies.add(offer.companyName);
      }
    }
    setCachedFilterOptions({
      departments: [...depts].sort((a, b) => a.localeCompare(b)),
      companies: [...companies].sort((a, b) => a.localeCompare(b)),
    });
  }, [isUnfiltered, rosterQuery.data]);

  const filterLists = useMemo(() => {
    if (cachedFilterOptions) {
      return cachedFilterOptions;
    }
    const items = rosterQuery.data?.items ?? [];
    const depts = new Set<string>();
    const companies = new Set<string>();
    for (const item of items) {
      depts.add(item.department);
      for (const app of item.applications) {
        companies.add(app.companyName);
      }
      for (const offer of item.offers) {
        companies.add(offer.companyName);
      }
    }
    return {
      departments: [...depts].sort((a, b) => a.localeCompare(b)),
      companies: [...companies].sort((a, b) => a.localeCompare(b)),
    };
  }, [cachedFilterOptions, rosterQuery.data]);

  const handleExportCsv = async (): Promise<void> => {
    setIsExportingCsv(true);
    try {
      const exportParams = new URLSearchParams();
      if (outcomeFilter !== 'all') exportParams.set('outcome', outcomeFilter);
      if (departmentFilter !== 'all') exportParams.set('department', departmentFilter);
      if (companyFilter !== 'all') exportParams.set('company', companyFilter);
      if (search.trim().length > 0) exportParams.set('search', search.trim());

      const token = getInMemoryAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const qs = exportParams.toString();
      const res = await fetch(
        qs ? `/api/roster/placements/export?${qs}` : '/api/roster/placements/export',
        {
          credentials: 'include',
          headers,
        },
      );
      if (!res.ok) {
        throw new Error('Failed to export placement roster CSV');
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'placify-placement-roster.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      pushToast({
        tone: 'success',
        title: 'Roster Export Ready',
        description: 'Downloaded student-wise placement roster CSV.',
      });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Export Failed',
        description: err instanceof Error ? err.message : 'Unable to export roster CSV',
      });
    } finally {
      setIsExportingCsv(false);
    }
  };

  const columns: DataColumn<StudentPlacementRosterItem>[] = [
    {
      key: 'student',
      header: 'Student & USN',
      sortable: true,
      sortValue: (row) => row.fullName,
      mobilePriority: 'primary',
      render: (row) => (
        <div className="flex items-center gap-2.5 min-w-[220px]">
          <Avatar name={row.fullName} src={row.avatarUrl ?? null} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate font-semibold text-[var(--foreground)]">{row.fullName}</p>
              {(row.openDiscrepancyCount ?? 0) > 0 && (
                <span
                  title={`${row.openDiscrepancyCount} unresolved college-ledger mismatch`}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--warning)] whitespace-nowrap"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{row.openDiscrepancyCount}</span>
                </span>
              )}
            </div>
            <p className="truncate font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
              {row.rollNumber} · {row.email}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'academics',
      header: 'Department & CGPA',
      sortable: true,
      sortValue: (row) => row.cgpa,
      mobilePriority: 'secondary',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-[var(--foreground)]">{row.department}</p>
          <p className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            CGPA {row.cgpa.toFixed(2)}
            {row.activeBacklogs > 0 ? ` · ${row.activeBacklogs} backlog` : ' · 0 backlogs'}
          </p>
        </div>
      ),
    },
    {
      key: 'outcome',
      header: 'Outcome',
      sortable: true,
      sortValue: (row) => row.outcome,
      mobilePriority: 'primary',
      render: (row) => {
        const meta = OUTCOME_META[row.outcome];
        return <Badge tone={meta.tone} label={meta.label} />;
      },
    },
    {
      key: 'placement',
      header: 'Placed Job / Active Pipeline',
      sortable: true,
      sortValue: (row) => row.placedPackageInr ?? row.applicationsCount,
      mobilePriority: 'primary',
      render: (row) => {
        if (row.placedCompanyName) {
          return (
            <div>
              <p className="font-semibold text-[var(--foreground)]">
                {row.placedCompanyName} ·{' '}
                <span className="font-mono tabular-nums text-[var(--success)]">
                  {row.placedPackageInr ? formatLpa(row.placedPackageInr) : ''}
                </span>
              </p>
              <p className="text-xs text-[var(--muted-foreground)]">{row.placedRoleTitle}</p>
            </div>
          );
        }
        const activeCompanies = row.applications
          .filter((a) => a.status !== 'rejected' && a.status !== 'withdrawn')
          .map((a) => a.companyName);
        return (
          <div>
            <p className="text-xs font-medium text-[var(--foreground)]">
              {activeCompanies.length > 0
                ? activeCompanies.slice(0, 2).join(', ') +
                  (activeCompanies.length > 2 ? ` +${activeCompanies.length - 2}` : '')
                : row.applicationsCount > 0
                  ? 'All applications closed'
                  : 'No applications submitted'}
            </p>
            <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
              {row.applicationsCount} apps · {row.activeInterviewsCount} active rounds
            </p>
          </div>
        );
      },
    },
    {
      key: 'applicationsCount',
      header: 'Apps',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.applicationsCount,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs font-semibold tabular-nums">
          {row.applicationsCount}
        </span>
      ),
    },
    {
      key: 'interviewsCount',
      header: 'Rounds',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.interviews.length,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
          {row.interviews.length}
        </span>
      ),
    },
  ];

  const summary = rosterQuery.data?.summary;
  const scopedDept = rosterQuery.data?.assignedDepartment ?? user?.assignedDepartment ?? null;

  const rosterExportAction = can('roster:read') ? (
    <Button
      variant="outline"
      isLoading={isExportingCsv}
      leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
      onClick={() => void handleExportCsv()}
    >
      Export Roster CSV
    </Button>
  ) : undefined;

  const hasActiveFilters =
    outcomeFilter !== 'all' ||
    departmentFilter !== 'all' ||
    companyFilter !== 'all' ||
    search.trim().length > 0;

  const resetAllFilters = () => {
    setOutcomeFilter('all');
    setDepartmentFilter('all');
    setCompanyFilter('all');
    setSearch('');
    const next = new URLSearchParams(searchParams);
    next.delete('department');
    next.delete('outcome');
    next.delete('company');
    next.delete('search');
    setSearchParams(next, { replace: true });
  };

  return (
    <>
      {showHubTabs && (
        <PageHeader
          eyebrow="Cohort Outcome Ledger"
          title={
            isAdminHub ? (
              <>
                Batch &amp; <span className="grad">Placement Outcomes</span>
              </>
            ) : (
              'Student-Wise Placement Roster'
            )
          }
          subtitle={
            isAdminHub
              ? 'Monitor every graduating student’s placement status, cohort readiness clusters, issued INR offers, and multi-year hiring analytics.'
              : scopedDept
                ? `Scoped to ${scopedDept} · Inspect per-student placement outcomes and anonymized cohort skill-gap readiness.`
                : 'Inspect per-student applications, interview trails, and cohort skill-gap readiness.'
          }
          action={activeTab === 'roster' ? rosterExportAction : undefined}
          tabs={
            <HubTabBar
              ariaLabel="Batch and outcome views"
              activeId={activeTab}
              onChange={handleTabChange}
              tabs={[
                {
                  id: 'roster',
                  label: 'Student Roster',
                  count: summary?.totalStudents,
                },
                ...(canVerifyRoadmap
                  ? [
                      {
                        id: 'readiness' as const,
                        label: 'Cohort Readiness',
                        count: cohortReadinessQuery.data?.topSkillGaps.length,
                      },
                    ]
                  : []),
                ...(isAdminHub
                  ? [
                      { id: 'offers' as const, label: 'Placement Offers' },
                      { id: 'analytics' as const, label: 'Cohort Analytics' },
                    ]
                  : []),
              ]}
            />
          }
        />
      )}

      {isAdminHub && activeTab === 'offers' ? (
        <OffersPage embedded />
      ) : isAdminHub && activeTab === 'analytics' ? (
        <AnalyticsPrepPage embedded />
      ) : canVerifyRoadmap && activeTab === 'readiness' ? (
        <div className="space-y-6">
          {cohortReadinessQuery.isLoading ? (
            <Skeleton className="h-72" />
          ) : cohortReadinessQuery.data ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <KpiMetricTile
                  staggerMs={0}
                  label="Students With Active Roadmaps"
                  value={`${cohortReadinessQuery.data.studentsWithActiveRoadmap} / ${cohortReadinessQuery.data.totalStudentsInScope}`}
                  context="Anonymized preparation telemetry"
                  icon={<Users className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => handleTabChange('roster')}
                />
                <KpiMetricTile
                  staggerMs={70}
                  label="Verified Roadmap Proofs"
                  value={cohortReadinessQuery.data.verifiedEvidenceCount}
                  context="Faculty-authenticated milestone evidence"
                  icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                  to="/verifications?tab=roadmap"
                />
                <KpiMetricTile
                  staggerMs={140}
                  label="Pending Proof Reviews"
                  value={cohortReadinessQuery.data.pendingEvidenceCount}
                  context="Click to authenticate queued evidence"
                  icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
                  to="/verifications?tab=roadmap"
                />
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
                <SurfaceCard staggerMs={80} className="space-y-3">
                  <div>
                    <Heading level={3}>Top Cohort Skill Gaps</Heading>
                    <Text muted size="xs">
                      Click any skill cluster to review matching roadmap proofs in Verify &amp; Ledger.
                    </Text>
                  </div>
                  {cohortReadinessQuery.data.topSkillGaps.length === 0 ? (
                    <p className="text-xs text-[var(--muted-foreground)]">
                      No active skill-gap clusters recorded yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--border)] text-xs">
                      {cohortReadinessQuery.data.topSkillGaps.map((gap) => (
                        <li key={gap.skill} className="py-1 first:pt-0 last:pb-0">
                          <Link
                            to={`/verifications?tab=roadmap&search=${encodeURIComponent(gap.skill)}`}
                            className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 transition-colors hover:bg-[var(--surface-muted)]"
                          >
                            <span className="font-semibold text-[var(--foreground)]">
                              {gap.skill}
                            </span>
                            <span className="font-mono tabular-nums text-[var(--primary)]">
                              {gap.studentCount} students ({gap.percentOfCohortWithRoadmap}%)
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </SurfaceCard>

                <SurfaceCard staggerMs={120} className="space-y-3">
                  <div>
                    <Heading level={3}>Department Roadmap Coverage</Heading>
                    <Text muted size="xs">
                      Click any department to filter the Student Roster directly.
                    </Text>
                  </div>
                  {cohortReadinessQuery.data.departmentReadiness.length === 0 ? (
                    <p className="text-xs text-[var(--muted-foreground)]">
                      No department breakdown available.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--border)] text-xs">
                      {cohortReadinessQuery.data.departmentReadiness.map((dept) => (
                        <li key={dept.department} className="py-1 first:pt-0 last:pb-0">
                          <button
                            type="button"
                            onClick={() => {
                              setDepartmentFilter(dept.department);
                              handleTabChange('roster');
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-2 -mx-2 text-left transition-colors hover:bg-[var(--surface-muted)] cursor-pointer"
                          >
                            <span className="font-semibold text-[var(--foreground)]">
                              {dept.department}
                            </span>
                            <span className="font-mono tabular-nums text-[var(--muted-foreground)]">
                              {dept.activeRoadmaps}/{dept.totalStudents} roadmaps ·{' '}
                              {dept.verifiedProofs} verified proofs
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </SurfaceCard>
              </div>
            </>
          ) : (
            <ErrorState
              message="Cohort readiness summary is currently unavailable."
              onRetry={() => void cohortReadinessQuery.refetch()}
            />
          )}
        </div>
      ) : (
        <DataTableDirectoryTemplate
          hideHeader={showHubTabs}
          eyebrow="Cohort Outcome Ledger"
          title="Student-Wise Placement Roster"
          subtitle={
            scopedDept
              ? `Scoped to ${scopedDept} · Inspect per-student applications, multi-round interviews, and final INR placement outcomes.`
              : 'Complete 2027 graduating cohort tracker showing every student’s applications, interview rounds, offers, and placement outcomes.'
          }
          headerAction={rosterExportAction}
          toolbar={
          <div className="space-y-4">
            {scopedDept && (
              <Alert
                tone="info"
                title={`Department Scope Active: ${scopedDept}`}
                description="Faculty coordinator view displays only students enrolled in your assigned academic department."
              />
            )}

            {rosterQuery.isLoading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-28" />
                ))}
              </div>
            ) : summary ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiMetricTile
                  tilt
                  staggerMs={0}
                  label="Cohort Students"
                  value={summary.totalStudents}
                  context={`${summary.totalApplications} total drive applications logged`}
                  icon={<Users className="h-4 w-4" aria-hidden="true" />}
                  onClick={resetAllFilters}
                />
                <KpiMetricTile
                  tilt
                  staggerMs={70}
                  label="Placed Students"
                  value={`${summary.placedCount} (${summary.placementRatePercent}%)`}
                  context={`${summary.offerPendingCount} formal offers awaiting response`}
                  icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => setOutcomeFilter(outcomeFilter === 'placed' ? 'all' : 'placed')}
                />
                <KpiMetricTile
                  tilt
                  staggerMs={140}
                  label="Active Pipeline"
                  value={summary.interviewingCount}
                  context={`${summary.inReviewCount} shortlisted / review · ${summary.unplacedCount} awaiting`}
                  icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    setOutcomeFilter(outcomeFilter === 'interviewing' ? 'all' : 'interviewing')
                  }
                />
                <KpiMetricTile
                  tilt
                  staggerMs={210}
                  label="Avg / Peak Accepted CTC"
                  value={
                    summary.averageAcceptedCtcInr > 0
                      ? formatLpa(summary.averageAcceptedCtcInr)
                      : '—'
                  }
                  context={
                    summary.highestAcceptedCtcInr > 0
                      ? `Peak ${formatLpa(summary.highestAcceptedCtcInr)} (${formatInr(summary.highestAcceptedCtcInr)})`
                      : 'Awaiting accepted offers'
                  }
                  icon={<Award className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    handleTabChange(isAdminHub ? 'offers' : 'readiness')
                  }
                />
              </div>
            ) : null}

            <div className="space-y-3">
              <FilterToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search student name, USN (SYN27...), email, or company..."
                statusFilter={outcomeFilter}
                onStatusFilterChange={setOutcomeFilter}
                statusOptions={OUTCOME_OPTIONS}
                extraActions={
                  hasActiveFilters ? (
                    <Button size="sm" variant="ghost" onClick={resetAllFilters}>
                      Reset Filters
                    </Button>
                  ) : undefined
                }
              />

              <SurfaceCard staggerMs={90} padding="sm">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {!scopedDept && (
                    <Select
                      label="Filter by Department"
                      value={departmentFilter}
                      onChange={(e) => setDepartmentFilter(e.target.value)}
                      options={[
                        { value: 'all', label: 'All Departments' },
                        ...filterLists.departments.map((dept) => ({
                          value: dept,
                          label: dept,
                        })),
                      ]}
                    />
                  )}
                  <Select
                    label="Filter by Partner Company"
                    value={companyFilter}
                    onChange={(e) => setCompanyFilter(e.target.value)}
                    options={[
                      { value: 'all', label: 'All Companies' },
                      ...filterLists.companies.map((comp) => ({
                        value: comp,
                        label: comp,
                      })),
                    ]}
                  />
                </div>
              </SurfaceCard>
            </div>
          </div>
        }
        table={
          rosterQuery.isError ? (
            <ErrorState
              message={
                rosterQuery.error instanceof Error
                  ? rosterQuery.error.message
                  : 'Unable to load placement roster'
              }
              onRetry={() => void rosterQuery.refetch()}
            />
          ) : (
            <DataTable
              caption="Student-wise placement cohort roster"
              rows={rosterQuery.data?.items ?? []}
              columns={columns}
              getRowKey={(row) => row.studentId}
              isLoading={rosterQuery.isLoading}
              onRowClick={setSelectedStudent}
              emptyTitle="No students match these filters"
              emptyDescription="Try clearing the company, department, or placement outcome filters."
            />
          )
        }
        />
      )}

      {/* Per-Student Placement Trail SlideOverDrawer */}
      <SlideOverDrawer
        isOpen={selectedStudent !== null}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent ? selectedStudent.fullName : 'Student Dossier'}
        subtitle={
          selectedStudent
            ? `${selectedStudent.rollNumber} · ${selectedStudent.department}`
            : undefined
        }
      >
        {selectedStudent && (
          <div className="space-y-5">
            {/* Academic & Outcome Header */}
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={selectedStudent.fullName}
                    src={selectedStudent.avatarUrl ?? null}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                      {selectedStudent.fullName}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                      <GraduationCap className="h-3.5 w-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                      <span className="font-mono tabular-nums">
                        Batch of {selectedStudent.graduationYear}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{selectedStudent.email}</span>
                    </div>
                  </div>
                </div>
                <Badge
                  tone={OUTCOME_META[selectedStudent.outcome].tone}
                  label={OUTCOME_META[selectedStudent.outcome].label}
                />
              </div>

              {(selectedStudent.openDiscrepancyCount ?? 0) > 0 && (
                <Alert
                  tone="warning"
                  title={`${selectedStudent.openDiscrepancyCount} College Ledger Mismatch(es)`}
                  description="New placement applications are blocked until the discrepancy in Verify & Ledger is resolved."
                  action={
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        const roll = selectedStudent.rollNumber;
                        setSelectedStudent(null);
                        navigate(
                          `/verifications?tab=ledger&search=${encodeURIComponent(roll)}`,
                        );
                      }}
                    >
                      Resolve in Verify &amp; Ledger →
                    </Button>
                  }
                />
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums text-[var(--foreground)]">
                <span>CGPA {selectedStudent.cgpa.toFixed(2)}</span>
                <span aria-hidden="true" className="text-[var(--muted-foreground)]">
                  ·
                </span>
                <span>{selectedStudent.activeBacklogs} Active Backlogs</span>
                <span aria-hidden="true" className="text-[var(--muted-foreground)]">
                  ·
                </span>
                <span>{selectedStudent.verifiedProjectsCount} Verified Projects</span>
                <span aria-hidden="true" className="text-[var(--muted-foreground)]">
                  ·
                </span>
                <span>{selectedStudent.verifiedAchievementsCount} Verified Awards</span>
              </div>
            </div>

            {/* Offers Section */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  Offers ({selectedStudent.offers.length})
                </h3>
              </div>

              {selectedStudent.offers.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  No formal placement offers issued to this student yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {selectedStudent.offers.map((offer) => (
                    <li
                      key={offer.offerId}
                      className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[var(--foreground)]">
                            {offer.companyName} — {offer.roleTitle}
                          </p>
                          <p className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                            {offer.packageAmount > 0
                              ? `${formatLpa(offer.packageAmount)} (${formatInr(offer.packageAmount)})`
                              : 'CTC Unpublished (Internship / Undisclosed)'}{' '}
                            · {offer.location}
                          </p>
                        </div>
                        <StatusBadge status={offer.status} kind="offer" />
                      </div>
                      <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                        Joining {format(new Date(offer.joiningDate), 'dd MMM yyyy')}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Divider />

            {/* Interview Rounds Timeline */}
            <section className="space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                Interview Rounds ({selectedStudent.interviews.length})
              </h3>

              {selectedStudent.interviews.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  No scheduled or completed interview rounds recorded.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
                  {selectedStudent.interviews.map((iv) => (
                    <li key={iv.interviewId} className="p-3 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[var(--foreground)]">
                            {iv.companyName} · Round {iv.roundNumber}: {iv.roundTitle}
                          </p>
                          <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                            {format(new Date(iv.scheduledAt), 'dd MMM yyyy · HH:mm')} ·{' '}
                            {iv.mode.replace('_', ' ')}
                          </p>
                        </div>
                        <StatusBadge status={iv.status} kind="interview" />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Divider />

            {/* Applications List */}
            <section className="space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                Applications ({selectedStudent.applications.length})
              </h3>

              {selectedStudent.applications.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  Student has not applied to any campus drives yet.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {selectedStudent.applications.map((app) => (
                    <li
                      key={app.applicationId}
                      className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--foreground)]">
                            <Building2 className="h-3.5 w-3.5 text-[var(--muted-foreground)] shrink-0" aria-hidden="true" />
                            <span className="truncate">{app.companyName}</span>
                          </p>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {app.roleTitle} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatLpaRange(app.packageMin, app.packageMax)}
                            </span>
                          </p>
                        </div>
                        <StatusBadge status={app.status} />
                      </div>
                      <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                        Applied {format(new Date(app.appliedAt), 'dd MMM yyyy')}
                      </p>
                      {app.staffNotes && formatCleanNotes(app.staffNotes) && (
                        <p className="text-xs text-[var(--muted-foreground)] border-t border-[var(--border)] pt-1.5">
                          {formatCleanNotes(app.staffNotes)}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </SlideOverDrawer>
    </>
  );
}
