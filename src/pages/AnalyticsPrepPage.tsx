import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Building2, ClipboardCheck, Compass, MessageSquarePlus, TrendingUp, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PlacementGuidancePage } from './PlacementGuidancePage.tsx';
import { usePlatform } from '../contexts/PlatformContext.tsx';
import {
  DIFFICULTY_LEVELS,
  createInterviewExperienceSchema,
  type CompanyFunnelMetric,
  type DifficultyLevel,
  type InterviewExperienceRecord,
  type PastAnalyticsSummary,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import { formatInr, formatLpa } from '../lib/format-inr.ts';
import {
  AreaLineTrendChart,
  ChartTableCard,
  DataTable,
  FilterToolbar,
  FunnelFlowChart,
  HubTabBar,
  KpiMetricTile,
  ModalDialog,
  RangeDumbbellChart,
  useToast,
  type DataColumn,
} from '../components/composites/index.ts';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Heading,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
  Text,
  Textarea,
} from '../components/primitives/index.ts';
import { HiringSkyline3D } from '../components/spatial/index.ts';
import { PageHeader } from '../components/templates/index.ts';

type AnalyticsTab = 'overview' | 'funnel' | 'alumni' | 'mentor';

export function AnalyticsPrepPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuth();
  const { config } = usePlatform();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const showMentorTab = !embedded && user?.role === 'student' && config.enableGuidanceBot;
  const tabParamName = embedded ? 'section' : 'tab';
  const rawTab = searchParams.get(tabParamName);
  const activeTab: AnalyticsTab =
    rawTab === 'funnel'
      ? 'funnel'
      : rawTab === 'alumni'
        ? 'alumni'
        : showMentorTab && rawTab === 'mentor'
          ? 'mentor'
          : 'overview';

  const handleTabChange = (tab: AnalyticsTab) => {
    const next = new URLSearchParams(searchParams);
    next.set(tabParamName, tab);
    setSearchParams(next, { replace: true });
  };

  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [companyFilter, setCompanyFilter] = useState(() => searchParams.get('company') ?? 'all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'selected' | 'rejected'>('all');

  useEffect(() => {
    const urlSearch = searchParams.get('search');
    const urlCompany = searchParams.get('company');
    if (urlSearch !== null) setSearch(urlSearch);
    if (urlCompany !== null) setCompanyFilter(urlCompany);
  }, [searchParams]);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [expForm, setExpForm] = useState({
    companyId: '',
    alumniName: user?.fullName ?? '',
    graduationYear: '2026',
    roleTitle: '',
    difficulty: 'medium' as DifficultyLevel,
    outcome: 'Selected',
    roundsSummary: '',
    questionsAsked: '',
    prepTips: '',
  });

  const analyticsQuery = useQuery({
    queryKey: ['analytics', 'past'],
    queryFn: () => apiRequest<PastAnalyticsSummary>('/api/analytics/past'),
  });

  const createExpMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<InterviewExperienceRecord>('/api/interview-experiences', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['analytics', 'past'] });
      await queryClient.invalidateQueries({ queryKey: ['drive-dossier'] });
      setModalOpen(false);
      setFormError(null);
      pushToast({
        tone: 'success',
        title: 'Interview Experience Published',
        description: `Shared ${created.companyName} insights for upcoming batches.`,
      });
    },
    onError: (err: unknown) => {
      setFormError(err instanceof Error ? err.message : 'Unable to share interview experience');
    },
  });

  const filteredExperiences = useMemo(() => {
    const list = analyticsQuery.data?.interviewExperiences ?? [];
    const needle = search.trim().toLowerCase();
    return list.filter((exp) => {
      const matchCompany =
        companyFilter === 'all' || String(exp.companyId) === companyFilter;
      const lowerOutcome = exp.outcome.toLowerCase();
      const isRejectedOutcome =
        lowerOutcome.includes('rejected') || lowerOutcome.includes('not selected');
      const matchOutcome =
        outcomeFilter === 'all' ||
        (outcomeFilter === 'rejected' ? isRejectedOutcome : !isRejectedOutcome);
      const matchSearch =
        needle.length === 0 ||
        exp.companyName.toLowerCase().includes(needle) ||
        exp.roleTitle.toLowerCase().includes(needle) ||
        exp.alumniName.toLowerCase().includes(needle) ||
        exp.questionsAsked.some((q) => q.toLowerCase().includes(needle));
      return matchCompany && matchOutcome && matchSearch;
    });
  }, [analyticsQuery.data, search, companyFilter, outcomeFilter]);

  if (analyticsQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-20" />
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (analyticsQuery.isError || !analyticsQuery.data) {
    return (
      <ErrorState
        message={
          analyticsQuery.error instanceof Error
            ? analyticsQuery.error.message
            : 'Unable to load historical placement analytics'
        }
        onRetry={() => void analyticsQuery.refetch()}
      />
    );
  }

  const data = analyticsQuery.data;
  const totalHistoricalHires = data.yearlyTrends.reduce((acc, y) => acc + y.totalHires, 0);
  const latestPublishedYear =
    [...data.yearlyTrends].reverse().find((y) => y.avgCtcInr > 0) ??
    data.yearlyTrends[data.yearlyTrends.length - 1];
  const peakCtc = Math.max(0, ...data.yearlyTrends.map((y) => y.highestCtcInr));
  const isStudent = user?.role === 'student';

  const cohortFunnelTotals = (data.companySelectionFunnel ?? []).reduce(
    (acc, row) => ({
      applicants: acc.applicants + row.applicants,
      shortlisted: acc.shortlisted + row.shortlisted,
      interviewing: acc.interviewing + row.interviewing,
      offersExtended: acc.offersExtended + row.offersExtended,
      offersAccepted: acc.offersAccepted + row.offersAccepted,
    }),
    { applicants: 0, shortlisted: 0, interviewing: 0, offersExtended: 0, offersAccepted: 0 },
  );

  const skylineItems = [
    { id: 'applicants', label: 'Applicants', count: cohortFunnelTotals.applicants, hue: 217 },
    { id: 'shortlisted', label: 'Shortlisted', count: cohortFunnelTotals.shortlisted, hue: 204 },
    { id: 'interviewing', label: 'Interviewing', count: cohortFunnelTotals.interviewing, hue: 224 },
    { id: 'offersExtended', label: 'Offers', count: cohortFunnelTotals.offersExtended, hue: 198 },
    { id: 'offersAccepted', label: 'Accepted', count: cohortFunnelTotals.offersAccepted, hue: 212 },
  ];

  const yearlyColumns: DataColumn<PastAnalyticsSummary['yearlyTrends'][number]>[] = [
    {
      key: 'year',
      header: 'Batch Year',
      sortable: true,
      sortValue: (row) => row.academicYear,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold">Batch {row.academicYear}</span>,
    },
    {
      key: 'hires',
      header: 'Total Hires',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.totalHires,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold tabular-nums">{row.totalHires}</span>,
    },
    {
      key: 'avgCtc',
      header: 'Avg CTC',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.avgCtcInr,
      mobilePriority: 'primary',
      render: (row) => (
        <span className="font-mono tabular-nums">
          {row.avgCtcInr > 0 ? formatLpa(row.avgCtcInr) : 'Unpublished'}
        </span>
      ),
    },
    {
      key: 'peakCtc',
      header: 'Peak CTC',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.highestCtcInr,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono tabular-nums">
          {row.highestCtcInr > 0 ? formatLpa(row.highestCtcInr) : 'Unpublished'}
        </span>
      ),
    },
    {
      key: 'companies',
      header: 'Recruiters',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.companiesVisited,
      mobilePriority: 'secondary',
      render: (row) => <span className="font-mono tabular-nums">{row.companiesVisited}</span>,
    },
  ];

  const deptOutcomeColumns: DataColumn<PastAnalyticsSummary['departmentOutcomes'][number]>[] = [
    {
      key: 'department',
      header: 'Department',
      sortable: true,
      sortValue: (row) => row.department,
      mobilePriority: 'primary',
      render: (row) => <span className="font-semibold">{row.department}</span>,
    },
    {
      key: 'totalHires',
      header: 'Hires',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.totalHires,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold tabular-nums">{row.totalHires}</span>,
    },
    {
      key: 'avgCtc',
      header: 'Avg CTC',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.avgCtcInr,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono tabular-nums">
          {row.avgCtcInr > 0 ? formatLpa(row.avgCtcInr) : 'Unpublished'}
        </span>
      ),
    },
  ];

  const companyColumns: DataColumn<PastAnalyticsSummary['companyRankings'][number]>[] = [
    {
      key: 'companyName',
      header: 'Employer',
      sortable: true,
      sortValue: (row) => row.companyName,
      mobilePriority: 'primary',
      render: (row) => (
        <div>
          <p className="font-semibold text-[var(--foreground)]">{row.companyName}</p>
          <p className="text-xs text-[var(--muted-foreground)]">
            {row.industry} · {row.tier}
          </p>
        </div>
      ),
    },
    {
      key: 'totalHires',
      header: 'Campus Hires',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.totalHires,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold">{row.totalHires}</span>,
    },
    {
      key: 'avgCtcInr',
      header: 'Avg CTC',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.avgCtcInr,
      mobilePriority: 'primary',
      render: (row) => (
        <div>
          <p className="font-mono font-semibold">
            {row.avgCtcInr > 0 ? formatLpa(row.avgCtcInr) : 'Unpublished'}
          </p>
          {row.avgCtcInr > 0 && (
            <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
              {formatInr(row.avgCtcInr)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'highestCtcInr',
      header: 'Peak CTC',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.highestCtcInr,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono">
          {row.highestCtcInr > 0 ? formatLpa(row.highestCtcInr) : 'Unpublished'}
        </span>
      ),
    },
    {
      key: 'minCgpaCutoff',
      header: 'Typical Cutoff',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.minCgpaCutoff,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono">
          {row.minCgpaCutoff > 0 ? `${row.minCgpaCutoff.toFixed(2)} CGPA` : 'Unpublished'}
        </span>
      ),
    },
  ];

  const funnelColumns: DataColumn<CompanyFunnelMetric>[] = [
    {
      key: 'companyName',
      header: 'Company & Industry',
      sortable: true,
      sortValue: (row) => row.companyName,
      mobilePriority: 'primary',
      render: (row) => (
        <div>
          <p className="font-semibold text-[var(--foreground)]">{row.companyName}</p>
          <p className="text-xs text-[var(--muted-foreground)]">
            {row.industry} · {row.drivesCount} {row.drivesCount === 1 ? 'drive' : 'drives'}
          </p>
        </div>
      ),
    },
    {
      key: 'applicants',
      header: 'Applicants',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.applicants,
      mobilePriority: 'primary',
      render: (row) => <span className="font-mono font-semibold tabular-nums">{row.applicants}</span>,
    },
    {
      key: 'pipeline',
      header: 'Shortlisted / Intv.',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.shortlisted + row.interviewing,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums">
          {row.shortlisted + row.interviewing} ({row.interviewing} intv)
        </span>
      ),
    },
    {
      key: 'offers',
      header: 'Offers (Accepted)',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.offersExtended,
      mobilePriority: 'primary',
      render: (row) => (
        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--success)]">
          {row.offersExtended} ({row.offersAccepted} acc)
        </span>
      ),
    },
    {
      key: 'rejected',
      header: 'Rejected',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.rejected,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
          {row.rejected}
        </span>
      ),
    },
    {
      key: 'conversion',
      header: 'Conversion %',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.conversionRatePercent,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs font-semibold tabular-nums">
          {row.conversionRatePercent}%
        </span>
      ),
    },
    {
      key: 'avgOfferedCtc',
      header: 'Avg Offered CTC',
      align: 'right',
      sortable: true,
      sortValue: (row) => row.avgOfferedCtcInr,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums">
          {row.avgOfferedCtcInr > 0 ? formatLpa(row.avgOfferedCtcInr) : '—'}
        </span>
      ),
    },
  ];

  const handlePublishExperience = (): void => {
    const parsed = createInterviewExperienceSchema.safeParse({
      companyId: Number(expForm.companyId || data.companies[0]?.id),
      alumniName: expForm.alumniName.trim(),
      graduationYear: Number(expForm.graduationYear),
      roleTitle: expForm.roleTitle.trim(),
      difficulty: expForm.difficulty,
      outcome: expForm.outcome.trim(),
      roundsSummary: expForm.roundsSummary.trim(),
      questionsAsked: expForm.questionsAsked
        .split('\n')
        .map((q) => q.trim())
        .filter(Boolean),
      prepTips: expForm.prepTips.trim(),
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Review interview report fields');
      return;
    }
    createExpMutation.mutate(parsed.data);
  };

  const analyticsTabs = [
    { id: 'overview' as const, label: 'Trends & Skyline' },
    {
      id: 'funnel' as const,
      label: 'Company Funnel & CTC',
      count: data.companyRankings.length,
    },
    {
      id: 'alumni' as const,
      label: 'Alumni Prep Guides',
      count: data.interviewExperiences.length,
    },
    ...(showMentorTab
      ? [
          {
            id: 'mentor' as const,
            label: 'AI Mentor Bot',
            icon: <Compass className="h-3.5 w-3.5" aria-hidden="true" />,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {!embedded ? (
        <PageHeader
          eyebrow={
            isStudent
              ? 'KLE Tech · Preparation & Benchmarks'
              : 'KLE Technological University · Institutional Outcomes'
          }
          title={
            isStudent ? (
              <>
                Interview Prep &amp; <span className="grad">Hiring Trends</span>
              </>
            ) : (
              <>
                Multi-Year <span className="grad">Hiring Analytics</span>
              </>
            )
          }
          subtitle={
            isStudent
              ? 'KLE Tech historical company compensation cutoffs, school hiring trends, alumni prep guides, and optional mentor guidance.'
              : 'Executive multi-year KLE Tech Hubballi placement trajectories, INR CTC benchmarks, and corporate partner rankings.'
          }
          action={
            activeTab !== 'mentor' ? (
              isStudent ? (
                <Button
                  variant="primary"
                  leftIcon={<MessageSquarePlus className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => {
                    setExpForm((prev) => ({
                      ...prev,
                      companyId: prev.companyId || String(data.companies[0]?.id ?? ''),
                    }));
                    setFormError(null);
                    setModalOpen(true);
                  }}
                >
                  Share Interview Experience
                </Button>
              ) : (
                <Button
                  variant="outline"
                  leftIcon={<ClipboardCheck className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => navigate('/roster')}
                >
                  Student Roster
                </Button>
              )
            ) : undefined
          }
          tabs={
            <HubTabBar
              ariaLabel="Analytics and preparation sections"
              activeId={activeTab}
              onChange={handleTabChange}
              tabs={analyticsTabs}
            />
          }
        />
      ) : (
        <HubTabBar
          ariaLabel="Cohort analytics sections"
          activeId={activeTab}
          onChange={handleTabChange}
          tabs={analyticsTabs}
        />
      )}

      {activeTab === 'mentor' ? (
        <PlacementGuidancePage embedded />
      ) : (
        <>
          {/* High-Level Historical KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiMetricTile
              tilt
              staggerMs={0}
              label="Historical Offers Tracked"
              value={totalHistoricalHires}
              context="Across 2019–2027 campus graduating batches"
              icon={<Users className="h-4 w-4" aria-hidden="true" />}
              onClick={() => handleTabChange('overview')}
            />
            <KpiMetricTile
              tilt
              staggerMs={70}
              label="Latest Published Avg CTC"
              value={
                latestPublishedYear && latestPublishedYear.avgCtcInr > 0
                  ? formatLpa(latestPublishedYear.avgCtcInr)
                  : 'Unpublished'
              }
              context={
                latestPublishedYear && latestPublishedYear.avgCtcInr > 0
                  ? `Batch ${latestPublishedYear.academicYear} · ${formatInr(latestPublishedYear.avgCtcInr)}`
                  : 'Awaiting published packages'
              }
              icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
              onClick={() => handleTabChange('funnel')}
            />
            <KpiMetricTile
              tilt
              staggerMs={140}
              label="All-Time Peak Package"
              value={peakCtc > 0 ? formatLpa(peakCtc) : 'Unpublished'}
              context={peakCtc > 0 ? `${formatInr(peakCtc)} published domestic CTC` : ''}
              icon={<Award className="h-4 w-4" aria-hidden="true" />}
              onClick={() => handleTabChange('funnel')}
            />
            <KpiMetricTile
              tilt
              staggerMs={210}
              label="Partner Recruiters"
              value={data.companies.length}
              context={`${data.interviewExperiences.length} interview prep reports logged`}
              icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
              onClick={() => handleTabChange('alumni')}
            />
          </div>

          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* 3D Extruded Cohort Selection Skyline */}
              <SurfaceCard variant="panel" staggerMs={90} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Heading level={2}>Batch 2027 Cohort Conversion Skyline</Heading>
                    <Text muted size="xs">
                      Live 3D extruded prism view aggregating applicants, shortlists, interviews, offers, and acceptances across Batch 2027 campus drives.
                    </Text>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => handleTabChange('funnel')}>
                    Company Funnel →
                  </Button>
                </div>
                <HiringSkyline3D
                  ariaLabel="Batch 2027 Cohort Conversion 3D Skyline"
                  items={skylineItems}
                />
              </SurfaceCard>

              {/* Yearly Trends + Department Outcomes (Chart <-> Table) */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
                <div className="lg:col-span-7">
                  <ChartTableCard
                    title="Year-over-Year Hiring & CTC Trajectory"
                    subtitle="Sweep the crosshair across graduating batches to inspect Avg vs Peak CTC trajectories and hiring volume."
                    rows={data.yearlyTrends}
                    columns={yearlyColumns}
                    getRowKey={(row) => row.academicYear}
                    onRowClick={() =>
                      navigate(isStudent ? '/?tab=history' : '/drives?cycle=historical')
                    }
                    tableCaption="Year-over-year hiring trends"
                    renderChart={() => (
                      <AreaLineTrendChart
                        ariaLabel="Year-over-year average vs peak CTC in LPA"
                        primaryLabel="Avg CTC (LPA)"
                        secondaryLabel="Peak CTC (LPA)"
                        formatValue={(val) => `₹${val}L`}
                        points={data.yearlyTrends.map((yr) => ({
                          id: String(yr.academicYear),
                          label: `Batch ${yr.academicYear}`,
                          shortLabel: `${yr.academicYear}`,
                          primaryValue: Number((yr.avgCtcInr / 100_000).toFixed(1)),
                          secondaryValue: Number((yr.highestCtcInr / 100_000).toFixed(1)),
                          primaryLabel: formatLpa(yr.avgCtcInr),
                          secondaryLabel: formatLpa(yr.highestCtcInr),
                          meta: `${yr.totalHires} hires`,
                          detail: `${yr.companiesVisited} partner companies visited campus`,
                        }))}
                      />
                    )}
                  />
                </div>

                <div className="lg:col-span-5">
                  <SurfaceCard className="space-y-4">
                    <div>
                      <Heading level={3}>School &amp; Department Outcomes</Heading>
                      <Text muted size="xs" className="mt-1">
                        Multi-year KLE Tech Hubballi hires and average CTC across academic schools.
                      </Text>
                    </div>
                    <DataTable
                      caption="Department multi-year outcomes"
                      rows={data.departmentOutcomes}
                      columns={deptOutcomeColumns}
                      getRowKey={(row) => row.department}
                      onRowClick={(row) =>
                        navigate(
                          isStudent
                            ? `/drives?department=${encodeURIComponent(row.department)}`
                            : `/roster?department=${encodeURIComponent(row.department)}`,
                        )
                      }
                      emptyTitle="No department outcomes recorded yet"
                      emptyDescription="Multi-year outcomes will appear once historical hires are logged."
                    />
                  </SurfaceCard>
                </div>
              </div>

              {((data.nirfBenchmarks?.length ?? 0) > 0 || (data.knownConflicts?.length ?? 0) > 0) && (
                <SurfaceCard className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Heading level={2}>NIRF UG-4 Benchmarks &amp; Public Provenance</Heading>
                      <Text muted size="xs">
                        {data.institutionInfo
                          ? `${data.institutionInfo.name} (${data.institutionInfo.formerName}) · ${data.institutionInfo.address}`
                          : 'Official NIRF UG-4 median benchmarks and source provenance notes.'}
                      </Text>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => handleTabChange('funnel')}>
                      Inspect Benchmarks →
                    </Button>
                  </div>
                  {(data.nirfBenchmarks?.length ?? 0) > 0 && (
                    <DataTable
                      caption="NIRF UG-4 official placement benchmarks"
                      rows={data.nirfBenchmarks ?? []}
                      getRowKey={(r) => r.ay}
                      columns={[
                        {
                          key: 'ay',
                          header: 'Academic Year',
                          mobilePriority: 'primary',
                          render: (r) => <span className="font-mono font-semibold">AY {r.ay}</span>,
                        },
                        {
                          key: 'graduated',
                          header: 'Graduated',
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
                  )}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs text-[var(--muted-foreground)]">
                    {(data.knownConflicts?.length ?? 0) > 0 && (
                      <div className="space-y-1">
                        <p className="font-semibold text-[var(--foreground)]">Source Count Conflicts</p>
                        <ul className="list-disc pl-4 space-y-1">
                          {data.knownConflicts?.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {(data.notPublished?.length ?? 0) > 0 && (
                      <div className="space-y-1">
                        <p className="font-semibold text-[var(--foreground)]">Unpublished Institutional Fields</p>
                        <ul className="list-disc pl-4 space-y-1">
                          {data.notPublished?.map((n, i) => (
                            <li key={i}>{n}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </SurfaceCard>
              )}
            </div>
          )}

          {activeTab === 'funnel' && (
            <div className="space-y-6">
              {/* Live 2027 Cohort Company Selection Funnel (Chart <-> Table) */}
              <ChartTableCard
                title="Live 2027 Cohort Company Selection Funnel"
                subtitle="Inspect applicant progression across Shortlisted/Interviewing, Offers Extended, and conversion % per employer, or click a company to inspect drives."
                rows={data.companySelectionFunnel ?? []}
                columns={funnelColumns}
                getRowKey={(row) => row.companyName}
                onRowClick={(row) => navigate(`/drives?search=${encodeURIComponent(row.companyName)}&cycle=all`)}
                tableCaption="Live 2027 cohort company selection funnel"
                emptyTitle="No active 2027 selection funnel data yet"
                emptyDescription="Company-level applicant and offer conversion metrics appear as drives receive submissions."
                renderChart={() => (
                  <FunnelFlowChart
                    ariaLabel="Applicants versus shortlisted and offers per company in 2027 cohort"
                    rows={(data.companySelectionFunnel ?? []).slice(0, 10).map((f) => ({
                      id: f.companyName,
                      label: f.companyName,
                      applicants: f.applicants,
                      inProgress: f.shortlisted + f.interviewing,
                      offers: f.offersExtended,
                      accepted: f.offersAccepted,
                      rejected: f.rejected,
                      conversionRatePercent: f.conversionRatePercent,
                      detail:
                        f.avgOfferedCtcInr > 0
                          ? `${f.shortlisted + f.interviewing} active · ${f.rejected} rejected · Avg ${formatLpa(f.avgOfferedCtcInr)}`
                          : `${f.shortlisted + f.interviewing} shortlisted/intv · ${f.rejected} rejected`,
                    }))}
                  />
                )}
              />

              {/* Company Rankings (Chart <-> Table) */}
              <ChartTableCard
                title="Company Hiring & Compensation Benchmarks"
                subtitle="Compare partner recruiters with published CTC ranges visually, or click any employer row to inspect campus drives."
                rows={data.companyRankings}
                columns={companyColumns}
                getRowKey={(row) => row.companyId}
                onRowClick={(row) => navigate(`/drives?search=${encodeURIComponent(row.companyName)}&cycle=all`)}
                tableCaption="Company hiring benchmarks"
                renderChart={() => (
                  <RangeDumbbellChart
                    ariaLabel="Company average to peak CTC spread comparison in LPA"
                    minSeriesLabel="Avg CTC"
                    maxSeriesLabel="Peak CTC"
                    formatValue={(val) => `₹${val}L`}
                    items={data.companyRankings
                      .filter((c) => c.highestCtcInr > 0)
                      .slice(0, 10)
                      .map((c) => ({
                        id: String(c.companyId),
                        label: c.companyName,
                        minValue: Number((c.avgCtcInr / 100_000).toFixed(1)),
                        maxValue: Number((c.highestCtcInr / 100_000).toFixed(1)),
                        minLabel: formatLpa(c.avgCtcInr),
                        maxLabel: formatLpa(c.highestCtcInr),
                        meta:
                          c.minCgpaCutoff > 0
                            ? `${c.totalHires} hires · Min ${c.minCgpaCutoff.toFixed(2)} CGPA`
                            : `${c.totalHires} hires · Cutoff unpublished`,
                      }))}
                  />
                )}
              />
            </div>
          )}

          {activeTab === 'alumni' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <Heading level={2}>Interview Experiences &amp; Prep Guides</Heading>
                  <Text muted size="sm">
                    Actual coding prompts, rejection post-mortems, and preparation advice from selected and rejected KLE Tech candidates.
                  </Text>
                </div>
                <HubTabBar
                  ariaLabel="Filter interview reports by outcome"
                  size="sm"
                  activeId={outcomeFilter}
                  onChange={setOutcomeFilter}
                  tabs={[
                    { id: 'all', label: 'All Reports' },
                    { id: 'selected', label: 'Selected' },
                    { id: 'rejected', label: 'Rejected & Lessons' },
                  ]}
                />
              </div>

              <FilterToolbar
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search by company, role, topic, or question..."
                statusFilter={companyFilter}
                onStatusFilterChange={setCompanyFilter}
                statusOptions={[
                  { value: 'all', label: 'All Companies' },
                  ...data.companies.map((c) => ({ value: String(c.id), label: c.name })),
                ]}
                extraActions={
                  search.trim() || companyFilter !== 'all' || outcomeFilter !== 'all' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setSearch('');
                        setCompanyFilter('all');
                        setOutcomeFilter('all');
                      }}
                    >
                      Reset Filters
                    </Button>
                  ) : undefined
                }
              />

              {filteredExperiences.length === 0 ? (
                <EmptyState
                  title="No matching interview experiences"
                  description="Adjust the search, company, or outcome filter to inspect other verified interview write-ups."
                />
              ) : (
                <div aria-live="polite" className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {filteredExperiences.map((exp, idx) => {
                    const lowerOutcome = exp.outcome.toLowerCase();
                    const isRejectedOutcome =
                      lowerOutcome.includes('rejected') || lowerOutcome.includes('not selected');
                    return (
                    <SurfaceCard
                      key={exp.id}
                      tilt
                      staggerMs={40 + Math.min(idx, 6) * 45}
                      className="space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/drives?search=${encodeURIComponent(exp.companyName)}&cycle=all`)
                              }
                              className="font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                            >
                              {exp.companyName}
                            </button>
                            <span aria-hidden="true">·</span>
                            <span>Batch {exp.graduationYear}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                isRejectedOutcome
                                  ? 'font-medium text-[var(--error)]'
                                  : 'font-medium text-[var(--success)]'
                              }
                            >
                              {exp.outcome}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-[var(--foreground)]">
                              {exp.roleTitle}
                            </h3>
                            {exp.isSyntheticEstimate && (
                              <span className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--muted-foreground)]">
                                Synthetic Estimate
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            Shared by {exp.alumniName}
                          </p>
                        </div>
                        <Badge
                          tone={
                            exp.difficulty === 'hard'
                              ? 'error'
                              : exp.difficulty === 'medium'
                                ? 'warning'
                                : 'success'
                          }
                          label={exp.difficulty}
                        />
                      </div>

                      <p className="text-xs text-[var(--muted-foreground)]">{exp.roundsSummary}</p>

                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[var(--foreground)]">Questions Asked</p>
                        <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--foreground)]">
                          {exp.questionsAsked.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
                        <span className="font-semibold text-[var(--foreground)]">Prep Advice:</span>{' '}
                        {exp.prepTips}
                      </div>
                    </SurfaceCard>
                    );
                  })}
                </div>
              )}
            </section>
          )}

      {/* Share Interview Experience Modal */}
      <ModalDialog
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Share Alumni Interview Experience"
        description="Help upcoming graduating students prepare with transparent round details."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={createExpMutation.isPending}
              onClick={handlePublishExperience}
            >
              Publish Report
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Company"
            value={expForm.companyId}
            onChange={(e) => setExpForm((p) => ({ ...p, companyId: e.target.value }))}
            options={data.companies.map((c) => ({ value: String(c.id), label: c.name }))}
          />
          <Input
            label="Role Title"
            required
            value={expForm.roleTitle}
            onChange={(e) => setExpForm((p) => ({ ...p, roleTitle: e.target.value }))}
            placeholder="Backend Platform Engineer"
          />
          <Input
            label="Alumni / Candidate Name"
            required
            value={expForm.alumniName}
            onChange={(e) => setExpForm((p) => ({ ...p, alumniName: e.target.value }))}
          />
          <Input
            label="Graduation Batch Year"
            type="number"
            required
            value={expForm.graduationYear}
            onChange={(e) => setExpForm((p) => ({ ...p, graduationYear: e.target.value }))}
          />
          <Select
            label="Interview Difficulty"
            value={expForm.difficulty}
            onChange={(e) =>
              setExpForm((p) => ({ ...p, difficulty: e.target.value as DifficultyLevel }))
            }
            options={DIFFICULTY_LEVELS.map((d) => ({
              value: d,
              label: d.charAt(0).toUpperCase() + d.slice(1),
            }))}
          />
          <Input
            label="Outcome Summary"
            required
            value={expForm.outcome}
            onChange={(e) => setExpForm((p) => ({ ...p, outcome: e.target.value }))}
            placeholder="Selected (₹21.50 LPA)"
          />
          <div className="sm:col-span-2">
            <Input
              label="Rounds Summary"
              required
              value={expForm.roundsSummary}
              onChange={(e) => setExpForm((p) => ({ ...p, roundsSummary: e.target.value }))}
              placeholder="3 rounds: HackerRank OA -> Machine Coding -> EM Interview"
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Questions Asked (one per line)"
              required
              value={expForm.questionsAsked}
              onChange={(e) => setExpForm((p) => ({ ...p, questionsAsked: e.target.value }))}
              placeholder="Design an idempotent ledger API&#10;Explain PostgreSQL row locking"
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Preparation Tips"
              required
              value={expForm.prepTips}
              onChange={(e) => setExpForm((p) => ({ ...p, prepTips: e.target.value }))}
              error={formError ?? undefined}
            />
          </div>
        </div>
      </ModalDialog>
        </>
      )}
    </div>
  );
}
