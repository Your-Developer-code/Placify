import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Award,
  CheckCircle2,
  Layers,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  createStudentWaiverSchema,
  updatePlacementPolicySchema,
  type AdminPolicyOverviewResponse,
  type PlacementPolicyConfig,
  type StudentPolicyWaiverRecord,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import { formatLpa } from '../lib/format-inr.ts';
import {
  CompensationTierBadge,
  ConfirmationModal,
  DataTable,
  KpiMetricTile,
  ModalDialog,
  useToast,
  type DataColumn,
} from '../components/composites/index.ts';
import {
  Alert,
  Badge,
  Button,
  Divider,
  ErrorState,
  Heading,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
  Switch,
  Text,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

export function PolicyStudioPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();

  const overviewQuery = useQuery({
    queryKey: ['policy-admin'],
    queryFn: () => apiRequest<AdminPolicyOverviewResponse>('/api/policy/admin'),
    enabled: can('policy:manage'),
  });

  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [formState, setFormState] = useState({
    standardMaxInr: '999999',
    dreamMinInr: '1000000',
    superDreamMinInr: '2000000',
    maxActiveApplications: '5',
    upgradeMultiplier: '1.4',
    allowDreamUpgradeFromStandard: true,
    allowSuperDreamUpgradeFromDream: true,
    lockOnSuperDream: true,
  });
  const [policyError, setPolicyError] = useState<string | null>(null);

  const [waiverModalOpen, setWaiverModalOpen] = useState(false);
  const [waiverStudentId, setWaiverStudentId] = useState('');
  const [waiverExtraSlots, setWaiverExtraSlots] = useState('2');
  const [waiverAllowBypass, setWaiverAllowBypass] = useState(false);
  const [waiverReason, setWaiverReason] = useState('');
  const [waiverError, setWaiverError] = useState<string | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<StudentPolicyWaiverRecord | null>(null);

  useEffect(() => {
    if (searchParams.get('open') === 'edit') {
      setPolicyError(null);
      setPolicyModalOpen(true);
    }
  }, [searchParams]);

  const closePolicyModal = (): void => {
    setPolicyModalOpen(false);
    if (searchParams.get('open') === 'edit') {
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    }
  };

  useEffect(() => {
    const policy = overviewQuery.data?.policy;
    if (!policy) return;
    setFormState({
      standardMaxInr: String(policy.standardMaxInr),
      dreamMinInr: String(policy.dreamMinInr),
      superDreamMinInr: String(policy.superDreamMinInr),
      maxActiveApplications: String(policy.maxActiveApplications),
      upgradeMultiplier: String(policy.upgradeMultiplier),
      allowDreamUpgradeFromStandard: policy.allowDreamUpgradeFromStandard,
      allowSuperDreamUpgradeFromDream: policy.allowSuperDreamUpgradeFromDream,
      lockOnSuperDream: policy.lockOnSuperDream,
    });
  }, [overviewQuery.data?.policy]);

  const invalidatePolicyDependentQueries = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['policy-admin'] }),
      queryClient.invalidateQueries({ queryKey: ['drives'] }),
      queryClient.invalidateQueries({ queryKey: ['offers'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['talent'] }),
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
    ]);
  };

  const updatePolicyMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<PlacementPolicyConfig>('/api/policy', {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: async () => {
      setPolicyError(null);
      closePolicyModal();
      await invalidatePolicyDependentQueries();
      announce('Campus placement policy updated');
      pushToast({
        tone: 'success',
        title: 'Placement Policy Saved',
        description: 'Tier cutoffs, active application cap, and upgrade rules are now live across campus.',
      });
    },
    onError: (err: unknown) => {
      setPolicyError(err instanceof Error ? err.message : 'Unable to save placement policy');
    },
  });

  const grantWaiverMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<StudentPolicyWaiverRecord>('/api/policy/waivers', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (created) => {
      setWaiverModalOpen(false);
      setWaiverReason('');
      setWaiverError(null);
      await invalidatePolicyDependentQueries();
      announce(`Granted policy waiver to ${created.studentName}`);
      pushToast({
        tone: 'success',
        title: 'Student Policy Waiver Granted',
        description: `${created.studentName} (${created.studentRollNumber}) notified of updated eligibility.`,
      });
    },
    onError: (err: unknown) => {
      setWaiverError(err instanceof Error ? err.message : 'Unable to grant student waiver');
    },
  });

  const revokeWaiverMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest<StudentPolicyWaiverRecord>(`/api/policy/waivers/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: async (revoked) => {
      setRevokeTarget(null);
      await invalidatePolicyDependentQueries();
      announce(`Revoked waiver for ${revoked.studentName}`);
      pushToast({
        tone: 'info',
        title: 'Policy Waiver Revoked',
        description: `Standard campus policy rules now apply to ${revoked.studentName}.`,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Revoke Failed',
        description: err instanceof Error ? err.message : 'Unable to revoke waiver',
      });
    },
  });

  if (!can('policy:manage')) {
    return (
      <ErrorState
        title="University Administrator Access Required"
        message="Only Placement Cell Deans and University Administrators can modify campus policy caps and student waivers."
      />
    );
  }

  if (overviewQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-80" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-80" />
      </div>
    );
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <ErrorState
        message={
          overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : 'Unable to load placement policy studio'
        }
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const overview = overviewQuery.data;
  const { impactStats, waivers, students, policy } = overview;

  const handleSavePolicy = (): void => {
    const parsed = updatePlacementPolicySchema.safeParse({
      standardMaxInr: Number(formState.standardMaxInr),
      dreamMinInr: Number(formState.dreamMinInr),
      superDreamMinInr: Number(formState.superDreamMinInr),
      maxActiveApplications: Number(formState.maxActiveApplications),
      upgradeMultiplier: Number(formState.upgradeMultiplier),
      allowDreamUpgradeFromStandard: formState.allowDreamUpgradeFromStandard,
      allowSuperDreamUpgradeFromDream: formState.allowSuperDreamUpgradeFromDream,
      lockOnSuperDream: formState.lockOnSuperDream,
    });
    if (!parsed.success) {
      setPolicyError(parsed.error.issues[0]?.message ?? 'Review policy cutoffs and caps');
      return;
    }
    updatePolicyMutation.mutate(parsed.data);
  };

  const handleOpenGrantModal = (): void => {
    setWaiverError(null);
    setWaiverStudentId(students[0] ? String(students[0].id) : '');
    setWaiverExtraSlots('2');
    setWaiverAllowBypass(false);
    setWaiverReason('');
    setWaiverModalOpen(true);
  };

  const handleGrantWaiver = (): void => {
    const parsed = createStudentWaiverSchema.safeParse({
      studentId: Number(waiverStudentId),
      extraApplicationsAllowed: Number(waiverExtraSlots),
      allowUpgradeBypass: waiverAllowBypass,
      reason: waiverReason.trim(),
    });
    if (!parsed.success) {
      setWaiverError(parsed.error.issues[0]?.message ?? 'Review student waiver fields');
      return;
    }
    grantWaiverMutation.mutate(parsed.data);
  };

  const waiverColumns: DataColumn<StudentPolicyWaiverRecord>[] = [
    {
      key: 'studentName',
      header: 'Student',
      sortable: true,
      sortValue: (row) => row.studentName,
      mobilePriority: 'primary',
      render: (row) => (
        <div>
          <p className="font-semibold text-[var(--foreground)]">{row.studentName}</p>
          <p className="font-mono text-xs text-[var(--muted-foreground)]">
            {row.studentRollNumber} · {row.studentDepartment}
          </p>
        </div>
      ),
    },
    {
      key: 'scope',
      header: 'Exception Scope',
      mobilePriority: 'primary',
      render: (row) => (
        <div className="space-y-0.5 text-xs">
          <p className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
            +{row.extraApplicationsAllowed} active slot(s)
          </p>
          <p className="text-[var(--muted-foreground)]">
            {row.allowUpgradeBypass ? 'Tier & multiplier bypass active' : 'Standard tier rules apply'}
          </p>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Justification',
      mobilePriority: 'secondary',
      render: (row) => (
        <p className="max-w-md text-xs text-[var(--muted-foreground)] leading-snug">{row.reason}</p>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (row) => (row.isActive ? 'active' : 'revoked'),
      mobilePriority: 'primary',
      render: (row) => (
        <Badge
          tone={row.isActive ? 'success' : 'neutral'}
          label={row.isActive ? 'Active' : 'Revoked'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Governance',
      align: 'right',
      mobilePriority: 'secondary',
      render: (row) =>
        row.isActive ? (
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setRevokeTarget(row)}
          >
            Revoke
          </Button>
        ) : (
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {row.revokedAt ? `Closed ${format(new Date(row.revokedAt), 'dd MMM')}` : 'Closed'}
          </span>
        ),
    },
  ];

  const standardMaxDisplay = Number(formState.standardMaxInr) || 0;
  const dreamMinDisplay = Number(formState.dreamMinInr) || 0;
  const superDreamMinDisplay = Number(formState.superDreamMinInr) || 0;

  return (
    <div className="space-y-6">
      {embedded ? (
        <div className="flex justify-end">
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={handleOpenGrantModal}
          >
            Grant Student Waiver
          </Button>
        </div>
      ) : (
        <PageHeader
          eyebrow="Campus Policy Engine"
          title="Placement Policy Studio"
          subtitle="Configure Dream & Super-Dream CTC thresholds, concurrent application caps, upgrade multipliers, and auditable student waivers."
          action={
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={handleOpenGrantModal}
            >
              Grant Student Waiver
            </Button>
          }
        />
      )}

      {/* Policy Impact KPI Preview */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiMetricTile
          tilt
          staggerMs={0}
          label="Unplaced Cohort"
          value={impactStats.unplacedCount}
          context={`Of ${impactStats.totalStudents} eligible students`}
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
          to="/talent?eligibility=unplaced"
        />
        <KpiMetricTile
          tilt
          staggerMs={70}
          label="Tiered Placements"
          value={`${impactStats.standardPlacedCount} / ${impactStats.dreamPlacedCount} / ${impactStats.superDreamPlacedCount}`}
          context="Standard / Dream / Super-Dream accepted"
          icon={<Layers className="h-4 w-4" aria-hidden="true" />}
          to="/roster?tab=offers&status=accepted"
        />
        <KpiMetricTile
          tilt
          staggerMs={140}
          label="Upgrade Eligible"
          value={impactStats.upgradeEligibleCount}
          context="Placed students eligible for higher tiers"
          icon={<Award className="h-4 w-4" aria-hidden="true" />}
          to="/talent?eligibility=upgrade_eligible"
        />
        <KpiMetricTile
          tilt
          staggerMs={210}
          label="At Application Cap"
          value={impactStats.applicationCappedCount}
          context={`${impactStats.activeWaiversCount} active student waiver(s)`}
          icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
          onClick={handleOpenGrantModal}
        />
      </div>

      {/* Active Policy Summary + Live Impact Preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <SurfaceCard staggerMs={60} className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                <Heading level={2}>Active Campus Policy Rules</Heading>
              </div>
              <Text muted size="xs" className="mt-1">
                Last updated by {policy.updatedByName ?? 'Training & Placement Cell'} on{' '}
                {format(new Date(policy.updatedAt), 'dd MMM yyyy · HH:mm')}
              </Text>
            </div>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => {
                setPolicyError(null);
                setPolicyModalOpen(true);
              }}
            >
              Edit Policy Rules
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-1">
              <CompensationTierBadge tier="standard" />
              <p className="font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
                Up to {formatLpa(policy.standardMaxInr)}
              </p>
              <p className="text-[11px] text-[var(--muted-foreground)]">Base entry tier</p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-1">
              <CompensationTierBadge tier="dream" />
              <p className="font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
                {formatLpa(policy.dreamMinInr)}+
              </p>
              <p className="text-[11px] text-[var(--muted-foreground)]">Mid-tier upgrade floor</p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 space-y-1">
              <CompensationTierBadge tier="super_dream" />
              <p className="font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
                {formatLpa(policy.superDreamMinInr)}+
              </p>
              <p className="text-[11px] text-[var(--muted-foreground)]">Apex tier boundary</p>
            </div>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)] text-xs">
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[var(--muted-foreground)]">Max Concurrent Active Applications</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                {policy.maxActiveApplications} active slots
              </span>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[var(--muted-foreground)]">Upgrade CTC Multiplier</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                {policy.upgradeMultiplier.toFixed(2)}x accepted CTC
              </span>
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[var(--muted-foreground)]">Standard → Dream / Super-Dream</span>
              <Badge
                tone={policy.allowDreamUpgradeFromStandard ? 'success' : 'neutral'}
                label={policy.allowDreamUpgradeFromStandard ? 'Allowed' : 'Locked'}
              />
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[var(--muted-foreground)]">Dream → Super-Dream</span>
              <Badge
                tone={policy.allowSuperDreamUpgradeFromDream ? 'success' : 'neutral'}
                label={policy.allowSuperDreamUpgradeFromDream ? 'Allowed' : 'Locked'}
              />
            </div>
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <span className="text-[var(--muted-foreground)]">Lock After Super-Dream Acceptance</span>
              <Badge
                tone={policy.lockOnSuperDream ? 'info' : 'neutral'}
                label={policy.lockOnSuperDream ? 'Enforced' : 'Open'}
              />
            </div>
          </div>
        </SurfaceCard>

        {/* Live Cohort Impact Summary Card */}
        <SurfaceCard staggerMs={90} className="lg:col-span-5 space-y-4">
          <Heading level={3}>Policy Impact Preview</Heading>
          <Text muted size="xs">
            Select any bucket below to inspect affected students or accepted offers directly.
          </Text>

          <div className="rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)] text-xs">
            <button
              type="button"
              onClick={() => navigate('/talent?eligibility=unplaced')}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
            >
              <span className="text-[var(--muted-foreground)]">Unplaced (Full Access)</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                {impactStats.unplacedCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/roster?tab=offers&status=accepted&tier=standard')}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
            >
              <span className="text-[var(--muted-foreground)]">Standard Offer Accepted</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                {impactStats.standardPlacedCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/roster?tab=offers&status=accepted&tier=dream')}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
            >
              <span className="text-[var(--muted-foreground)]">Dream Offer Accepted</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--primary)]">
                {impactStats.dreamPlacedCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/roster?tab=offers&status=accepted&tier=super_dream')}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
            >
              <span className="text-[var(--muted-foreground)]">Super-Dream Accepted</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--success)]">
                {impactStats.superDreamPlacedCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/talent?eligibility=upgrade_eligible')}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
            >
              <span className="text-[var(--muted-foreground)]">Eligible for Upgrade</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                {impactStats.upgradeEligibleCount}
              </span>
            </button>
            <button
              type="button"
              onClick={handleOpenGrantModal}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
            >
              <span className="text-[var(--muted-foreground)]">At Application Slot Cap</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--warning)]">
                {impactStats.applicationCappedCount}
              </span>
            </button>
          </div>

          <Alert
            tone="info"
            title="Server-Authoritative Enforcement"
            description="Drive eligibility badges, new submissions, and offer acceptances validate against these saved rules in PostgreSQL."
          />
        </SurfaceCard>
      </div>

      {/* Student Policy Waivers Table */}
      <SurfaceCard staggerMs={120} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Heading level={2}>Student Policy Waivers & Exceptions</Heading>
            <Text muted size="xs" className="mt-0.5">
              Audited exception grants for extra application slots or tier upgrade bypasses. Every grant and revocation is logged.
            </Text>
          </div>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={handleOpenGrantModal}
          >
            Add Waiver
          </Button>
        </div>

        <DataTable
          caption="Student placement policy waivers"
          rows={waivers}
          columns={waiverColumns}
          getRowKey={(row) => row.id}
          emptyTitle="No policy waivers issued yet"
          emptyDescription="Grant targeted slot extensions or tier upgrade exceptions when approved by the Training & Placement Dean."
          emptyActionLabel="Grant Student Waiver"
          onEmptyAction={handleOpenGrantModal}
        />
      </SurfaceCard>

      {/* Grant Student Waiver Modal */}
      <ModalDialog
        isOpen={waiverModalOpen}
        onClose={() => setWaiverModalOpen(false)}
        title="Grant Student Policy Waiver"
        description="Issue an audited application slot extension or tier upgrade bypass for a specific student."
        footer={
          <>
            <Button variant="outline" onClick={() => setWaiverModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={grantWaiverMutation.isPending}
              onClick={handleGrantWaiver}
            >
              Grant Waiver
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Select Student"
            value={waiverStudentId}
            onChange={(e) => setWaiverStudentId(e.target.value)}
            options={students.map((s) => ({
              value: String(s.id),
              label: `${s.rollNumber} — ${s.fullName} (${s.activeApplicationsCount} active · ${s.currentTier})`,
            }))}
          />
          <Input
            label="Extra Active Application Slots"
            type="number"
            min="0"
            max="10"
            value={waiverExtraSlots}
            onChange={(e) => setWaiverExtraSlots(e.target.value)}
            hint={`Added on top of base cap (${policy.maxActiveApplications} slots)`}
          />
          <Switch
            label="Bypass Tier & Upgrade Multiplier Lock"
            description="Permits applying to drives or accepting upgrades across locked tiers."
            checked={waiverAllowBypass}
            onChange={setWaiverAllowBypass}
          />
          <Textarea
            label="Placement Cell Justification"
            required
            value={waiverReason}
            onChange={(e) => setWaiverReason(e.target.value)}
            placeholder="Example: Approved internship-to-FTE conversion waitlisted; +2 extra slots granted by Dean."
            error={waiverError ?? undefined}
          />
        </div>
      </ModalDialog>

      {/* Edit Campus Policy Rules Modal */}
      <ModalDialog
        isOpen={policyModalOpen}
        onClose={closePolicyModal}
        title="Edit Tier Cutoffs & Application Rules"
        description="Configure Standard, Dream, and Super-Dream CTC thresholds, active slot limits, and upgrade rules."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={closePolicyModal}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={updatePolicyMutation.isPending}
              leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
              onClick={handleSavePolicy}
            >
              Publish Policy Rules
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {policyError && <Alert tone="error" title="Policy Validation Error" description={policyError} />}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Standard Tier Max CTC (INR)"
              type="number"
              min="100000"
              value={formState.standardMaxInr}
              onChange={(e) => setFormState((p) => ({ ...p, standardMaxInr: e.target.value }))}
              hint={
                standardMaxDisplay > 0 ? `Up to ${formatLpa(standardMaxDisplay)}` : 'Enter INR CTC'
              }
            />
            <Input
              label="Dream Tier Min CTC (INR)"
              type="number"
              min="200000"
              value={formState.dreamMinInr}
              onChange={(e) => setFormState((p) => ({ ...p, dreamMinInr: e.target.value }))}
              hint={dreamMinDisplay > 0 ? `Starts at ${formatLpa(dreamMinDisplay)}` : 'Enter INR CTC'}
            />
            <Input
              label="Super-Dream Min CTC (INR)"
              type="number"
              min="500000"
              value={formState.superDreamMinInr}
              onChange={(e) => setFormState((p) => ({ ...p, superDreamMinInr: e.target.value }))}
              hint={
                superDreamMinDisplay > 0
                  ? `Starts at ${formatLpa(superDreamMinDisplay)}`
                  : 'Enter INR CTC'
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Max Concurrent Active Applications"
              type="number"
              min="1"
              max="25"
              value={formState.maxActiveApplications}
              onChange={(e) =>
                setFormState((p) => ({ ...p, maxActiveApplications: e.target.value }))
              }
              hint="Excludes rejected and withdrawn submissions"
            />
            <Input
              label="Upgrade CTC Multiplier"
              type="number"
              step="0.05"
              min="1.0"
              max="3.0"
              value={formState.upgradeMultiplier}
              onChange={(e) => setFormState((p) => ({ ...p, upgradeMultiplier: e.target.value }))}
              hint="e.g., 1.40 requires +40% CTC jump over accepted offer"
            />
          </div>

          <Divider />

          <div className="divide-y divide-[var(--border)]">
            <div className="py-2.5">
              <Switch
                label="Allow Standard -> Dream / Super-Dream Upgrades"
                description="Students who accept a Standard offer may continue applying to Dream or Super-Dream drives meeting the CTC multiplier."
                checked={formState.allowDreamUpgradeFromStandard}
                onChange={(checked) =>
                  setFormState((p) => ({ ...p, allowDreamUpgradeFromStandard: checked }))
                }
              />
            </div>
            <div className="py-2.5">
              <Switch
                label="Allow Dream -> Super-Dream Upgrades"
                description="Students holding a Dream offer remain eligible solely for Super-Dream drives that satisfy the upgrade floor."
                checked={formState.allowSuperDreamUpgradeFromDream}
                onChange={(checked) =>
                  setFormState((p) => ({ ...p, allowSuperDreamUpgradeFromDream: checked }))
                }
              />
            </div>
            <div className="py-2.5">
              <Switch
                label="Lock Campus Applications After Super-Dream Acceptance"
                description="Automatically closes further drive applications once a student accepts a Super-Dream offer (unless waived)."
                checked={formState.lockOnSuperDream}
                onChange={(checked) => setFormState((p) => ({ ...p, lockOnSuperDream: checked }))}
              />
            </div>
          </div>
        </div>
      </ModalDialog>

      <ConfirmationModal
        isOpen={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        onConfirm={() => {
          if (revokeTarget) {
            revokeWaiverMutation.mutate(revokeTarget.id);
          }
        }}
        title="Revoke Student Policy Waiver"
        message={
          revokeTarget
            ? `Revoke the active waiver for ${revokeTarget.studentName} (${revokeTarget.studentRollNumber})? Standard campus tier and slot caps will take effect immediately.`
            : ''
        }
        confirmLabel="Revoke Waiver"
        tone="danger"
        isConfirming={revokeWaiverMutation.isPending}
      />
    </div>
  );
}
