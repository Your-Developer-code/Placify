import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Activity,
  Briefcase,
  Cpu,
  MessageSquare,
  Save,
  Sliders,
  Sparkles,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  UX_FEEDBACK_STATUSES,
  updatePlatformSettingsSchema,
  updateUxFeedbackSchema,
  type PlatformStudioOverviewResponse,
  type UpdatePlatformSettingsInput,
  type UxFeedbackCategory,
  type UxFeedbackRecord,
  type UxFeedbackStatus,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import {
  HubTabBar,
  KpiMetricTile,
  ModalDialog,
  UserRoleBadge,
  useToast,
} from '../components/composites/index.ts';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Heading,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
  Switch,
  Text,
  Textarea,
  type SemanticTone,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

const FEEDBACK_STATUS_TONES: Readonly<Record<UxFeedbackStatus, SemanticTone>> = {
  open: 'warning',
  planned: 'info',
  shipped: 'success',
  closed: 'neutral',
};

const CATEGORY_LABELS: Readonly<Record<UxFeedbackCategory, string>> = {
  bug: 'Bug Report',
  ux_improvement: 'UX Clarity',
  feature_request: 'Feature Idea',
};

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function PlatformStudioPage() {
  const { user, can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();

  const rawTab = searchParams.get('tab');
  const activeTab: 'config' | 'feedback' | 'diagnostics' =
    rawTab === 'feedback' || rawTab === 'diagnostics' ? rawTab : 'config';
  const handleTabChange = (
    nextTab: 'config' | 'feedback' | 'diagnostics',
    feedbackStatus?: 'all' | UxFeedbackStatus,
  ): void => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    if (feedbackStatus) {
      next.set('feedbackStatus', feedbackStatus);
    }
    setSearchParams(next, { replace: true });
  };

  const [bannerDraft, setBannerDraft] = useState('');
  const [rescheduleCutoffDraft, setRescheduleCutoffDraft] = useState('24');
  const [offerValidityDraft, setOfferValidityDraft] = useState('7');
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | UxFeedbackStatus>('all');
  const [triageTarget, setTriageTarget] = useState<UxFeedbackRecord | null>(null);
  const [triageStatus, setTriageStatus] = useState<UxFeedbackStatus>('planned');
  const [triageNotes, setTriageNotes] = useState('');
  const [triageError, setTriageError] = useState<string | null>(null);

  useEffect(() => {
    const fbParam = searchParams.get('feedbackStatus');
    if (
      fbParam === 'all' ||
      (fbParam && (UX_FEEDBACK_STATUSES as readonly string[]).includes(fbParam))
    ) {
      setFeedbackFilter(fbParam as 'all' | UxFeedbackStatus);
    }
  }, [searchParams]);

  const studioQuery = useQuery({
    queryKey: ['platform', 'studio', user?.uid],
    queryFn: () => apiRequest<PlatformStudioOverviewResponse>('/api/platform/studio'),
    enabled: can('platform:manage'),
  });

  useEffect(() => {
    if (studioQuery.data) {
      setBannerDraft(studioQuery.data.settings.maintenanceBanner ?? '');
      setRescheduleCutoffDraft(String(studioQuery.data.settings.interviewRescheduleCutoffHours ?? 24));
      setOfferValidityDraft(String(studioQuery.data.settings.offerValidityDays ?? 7));
    }
  }, [studioQuery.data]);

  const updateSettingsMutation = useMutation({
    mutationFn: (payload: UpdatePlatformSettingsInput) =>
      apiRequest('/api/platform/settings', {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['platform', 'studio'] }),
        queryClient.invalidateQueries({ queryKey: ['platform', 'public'] }),
      ]);
      announce('Platform runtime configuration saved');
      pushToast({
        tone: 'success',
        title: 'Platform Settings Updated',
        description: 'Feature flags and campus banner propagated across Placify.',
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Settings Update Failed',
        description: err instanceof Error ? err.message : 'Unable to save platform toggles',
      });
    },
  });

  const updateFeedbackMutation = useMutation({
    mutationFn: (payload: { id: number; status: UxFeedbackStatus; adminNotes: string | null }) =>
      apiRequest<UxFeedbackRecord>(`/api/platform/feedback/${payload.id}`, {
        method: 'PATCH',
        body: {
          status: payload.status,
          adminNotes: payload.adminNotes,
        },
      }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['platform', 'studio'] });
      setTriageTarget(null);
      setTriageNotes('');
      setTriageError(null);
      announce(`Feedback #${updated.id} updated to ${updated.status}`);
      pushToast({
        tone: 'success',
        title: 'UX Feedback Triaged',
        description: `Marked report from ${updated.userName} as ${updated.status}.`,
      });
    },
    onError: (err: unknown) => {
      setTriageError(err instanceof Error ? err.message : 'Unable to update feedback status');
    },
  });

  const filteredFeedback = useMemo(() => {
    const items = studioQuery.data?.feedback ?? [];
    if (feedbackFilter === 'all') return items;
    return items.filter((item) => item.status === feedbackFilter);
  }, [studioQuery.data, feedbackFilter]);

  if (!can('platform:manage')) {
    return (
      <ErrorState
        title="Platform Studio Restricted"
        message="Only Platform Administrators can configure feature flags, triage UX feedback, and inspect runtime diagnostics."
      />
    );
  }

  if (studioQuery.isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (studioQuery.isError || !studioQuery.data) {
    return (
      <ErrorState
        message={
          studioQuery.error instanceof Error
            ? studioQuery.error.message
            : 'Unable to load Platform Studio diagnostics'
        }
        onRetry={() => void studioQuery.refetch()}
      />
    );
  }

  const { settings, diagnostics, feedback } = studioQuery.data;

  const handleToggleFlag = (
    key: 'enableGuidanceBot' | 'enableStudentSelfSignup' | 'enableRecruiterInvites',
    nextValue: boolean,
  ): void => {
    updateSettingsMutation.mutate({ [key]: nextValue });
  };

  const handleSaveBanner = (bannerValue: string | null): void => {
    const parsed = updatePlatformSettingsSchema.safeParse({
      maintenanceBanner: bannerValue,
    });
    if (!parsed.success) {
      pushToast({
        tone: 'error',
        title: 'Invalid Banner Text',
        description: parsed.error.issues[0]?.message ?? 'Banner must be 320 characters or fewer',
      });
      return;
    }
    updateSettingsMutation.mutate(parsed.data);
  };

  const handleSavePolicyWindows = (): void => {
    const parsed = updatePlatformSettingsSchema.safeParse({
      interviewRescheduleCutoffHours: Number(rescheduleCutoffDraft),
      offerValidityDays: Number(offerValidityDraft),
    });
    if (!parsed.success) {
      pushToast({
        tone: 'error',
        title: 'Invalid Window Setting',
        description: parsed.error.issues[0]?.message ?? 'Check numeric ranges for cutoff and validity windows.',
      });
      return;
    }
    updateSettingsMutation.mutate(parsed.data);
  };

  const handleSubmitTriage = (): void => {
    if (!triageTarget) return;
    setTriageError(null);
    const parsed = updateUxFeedbackSchema.safeParse({
      status: triageStatus,
      adminNotes: triageNotes.trim() || null,
    });
    if (!parsed.success) {
      setTriageError(parsed.error.issues[0]?.message ?? 'Review triage status');
      return;
    }
    updateFeedbackMutation.mutate({
      id: triageTarget.id,
      status: parsed.data.status,
      adminNotes: parsed.data.adminNotes ?? null,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Developer & Operator Console"
        title={
          <>
            Platform <span className="grad">Studio</span>
          </>
        }
        subtitle="Manage runtime feature flags, campus-wide operational banners, live database diagnostics, and continuous user-experience feedback."
        tabs={
          <HubTabBar
            ariaLabel="Platform studio sections"
            activeId={activeTab}
            onChange={(tab) => handleTabChange(tab)}
            tabs={[
              {
                id: 'config',
                label: 'Configuration',
                icon: <Sliders className="h-3.5 w-3.5" aria-hidden="true" />,
              },
              {
                id: 'feedback',
                label: 'UX Feedback Inbox',
                icon: <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />,
                count: diagnostics.counts.openFeedback,
              },
              {
                id: 'diagnostics',
                label: 'Runtime Diagnostics',
                icon: <Cpu className="h-3.5 w-3.5" aria-hidden="true" />,
              },
            ]}
          />
        }
      />

      {/* Live Diagnostics KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiMetricTile
          tilt
          staggerMs={0}
          label="Total Accounts"
          value={diagnostics.counts.users}
          context={`${diagnostics.counts.students} students · ${diagnostics.counts.pendingApprovals} pending`}
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
          to="/governance?tab=users&status=pending_approval"
        />
        <KpiMetricTile
          tilt
          staggerMs={70}
          label="Active Recruitment"
          value={diagnostics.counts.drives}
          context={`${diagnostics.counts.applications} apps · ${diagnostics.counts.offers} offers`}
          icon={<Briefcase className="h-4 w-4" aria-hidden="true" />}
          to="/drives"
        />
        <KpiMetricTile
          tilt
          staggerMs={140}
          label="Live SSE Streams"
          value={diagnostics.connectedSseClients}
          context={`Uptime ${formatUptime(diagnostics.uptimeSeconds)} · ${diagnostics.nodeVersion}`}
          icon={<Activity className="h-4 w-4" aria-hidden="true" />}
          onClick={() => handleTabChange('diagnostics')}
        />
        <KpiMetricTile
          tilt
          staggerMs={210}
          label="Open UX Feedback"
          value={diagnostics.counts.openFeedback}
          context={`${feedback.length} total campus reports`}
          icon={<MessageSquare className="h-4 w-4" aria-hidden="true" />}
          onClick={() => handleTabChange('feedback', 'open')}
        />
      </div>

      {activeTab === 'config' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <SurfaceCard staggerMs={60} className="lg:col-span-7 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Heading level={2}>Runtime Feature Switches</Heading>
              <Text muted size="xs" className="mt-0.5">
                Toggle optional campus modules live without redeploying. Last saved by{' '}
                {settings.updatedByName ?? 'Platform Admin'} on{' '}
                {format(new Date(settings.updatedAt), 'dd MMM yyyy, HH:mm')}.
              </Text>
            </div>
            <Sliders className="h-5 w-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
          </div>

          <div className="divide-y divide-[var(--border)]">
            <div className="py-3">
              <Switch
                label="Student AI Mentor Bot"
                description="Expose Gemini Placement Guidance inside the Student Prep & Trends hub."
                checked={settings.enableGuidanceBot}
                disabled={updateSettingsMutation.isPending}
                onChange={(checked) => handleToggleFlag('enableGuidanceBot', checked)}
              />
            </div>
            <div className="py-3">
              <Switch
                label="Student Self-Signup"
                description="Allow students to register directly with college USN or @demo.placify.local mail."
                checked={settings.enableStudentSelfSignup}
                disabled={updateSettingsMutation.isPending}
                onChange={(checked) => handleToggleFlag('enableStudentSelfSignup', checked)}
              />
            </div>
            <div className="py-3">
              <Switch
                label="Recruiter Direct Invitations"
                description="Allow recruiters to send direct drive invitations from Verified Talent."
                checked={settings.enableRecruiterInvites}
                disabled={updateSettingsMutation.isPending}
                onChange={(checked) => handleToggleFlag('enableRecruiterInvites', checked)}
              />
            </div>
          </div>
          </SurfaceCard>

          <SurfaceCard staggerMs={90} className="lg:col-span-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Heading level={2}>Operational Windows &amp; Banner</Heading>
                <Text muted size="xs" className="mt-0.5">
                  Configure global campus banners and interview/offer timing cutoffs.
                </Text>
              </div>
              <Save className="h-5 w-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            </div>

            <div className="space-y-3">
              <Input
                label="Global Campus Maintenance / Notice Banner"
                value={bannerDraft}
                onChange={(e) => setBannerDraft(e.target.value)}
                placeholder="Optional top-of-workspace alert (e.g. Placement portal maintenance 8:00–8:30 PM IST)"
                hint="Leave blank and click Save Banner to hide the global notice."
              />
              <div className="flex flex-wrap justify-end gap-2">
                {settings.maintenanceBanner && (
                  <Button
                    size="sm"
                    variant="ghost"
                    isLoading={updateSettingsMutation.isPending}
                    onClick={() => {
                      setBannerDraft('');
                      handleSaveBanner(null);
                    }}
                  >
                    Clear Banner
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="primary"
                  isLoading={updateSettingsMutation.isPending}
                  leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={() => handleSaveBanner(bannerDraft.trim() || null)}
                >
                  Save Banner
                </Button>
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--border)] pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Interview Reschedule Cutoff (Hours)"
                  type="number"
                  min={0}
                  max={168}
                  value={rescheduleCutoffDraft}
                  onChange={(e) => setRescheduleCutoffDraft(e.target.value)}
                  hint="Minimum notice before slot start (0–168h)."
                />
                <Input
                  label="Default Offer Validity (Days)"
                  type="number"
                  min={1}
                  max={60}
                  value={offerValidityDraft}
                  onChange={(e) => setOfferValidityDraft(e.target.value)}
                  hint="Days before pending offers expire (1–60d)."
                />
              </div>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={updateSettingsMutation.isPending}
                  leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={handleSavePolicyWindows}
                >
                  Save Window Rules
                </Button>
              </div>
            </div>
          </SurfaceCard>
        </div>
      )}

      {activeTab === 'diagnostics' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <SurfaceCard staggerMs={60} className="lg:col-span-7 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Heading level={2}>Runtime Diagnostics</Heading>
                <Text muted size="xs" className="mt-0.5">
                  Live server, storage engine, and AI integration health snapshot.
                </Text>
              </div>
              <Cpu className="h-5 w-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)] text-xs">
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[var(--muted-foreground)]">Database Engine</span>
                <span className="font-mono font-semibold text-[var(--foreground)]">
                  {diagnostics.dbEngine}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[var(--muted-foreground)]">Node Runtime</span>
                <span className="font-mono font-semibold text-[var(--foreground)]">
                  {diagnostics.nodeVersion}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[var(--muted-foreground)]">Server Uptime</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                  {formatUptime(diagnostics.uptimeSeconds)}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[var(--muted-foreground)]">Gemini Mentor Key</span>
                <Badge
                  tone={diagnostics.aiConfigured ? 'success' : 'info'}
                  label={diagnostics.aiConfigured ? 'Live API Active' : 'Grounded Sandbox Mode'}
                />
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[var(--muted-foreground)]">Pending User Approvals</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                  {diagnostics.counts.pendingApprovals}
                </span>
              </div>
            </div>
          </SurfaceCard>

          <SurfaceCard staggerMs={90} className="lg:col-span-5 space-y-4">
            <Heading level={3}>Telemetry &amp; Stream Health</Heading>
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] divide-y divide-[var(--border)] text-xs">
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[var(--muted-foreground)]">Connected SSE Clients</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                  {diagnostics.connectedSseClients}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[var(--muted-foreground)]">Tracked Applications</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                  {diagnostics.counts.applications}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-[var(--muted-foreground)]">Issued Placement Offers</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--foreground)]">
                  {diagnostics.counts.offers}
                </span>
              </div>
            </div>
            <Alert
              tone="info"
              title="Built for Continuous Campus Iteration"
              description="Every user can report UX friction via the sidebar feedback button. Triage reports in the UX Feedback Inbox tab."
            />
          </SurfaceCard>
        </div>
      )}

      {/* UX Feedback Triage Inbox */}
      {activeTab === 'feedback' && (
      <SurfaceCard staggerMs={60} className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
            <div>
              <Heading level={2}>Campus UX Feedback Inbox</Heading>
              <Text muted size="xs">
                Real bug reports and usability improvements submitted from workspace screens.
              </Text>
            </div>
          </div>

          <div role="group" aria-label="Filter UX feedback status" className="seg">
            {(['all', ...UX_FEEDBACK_STATUSES] as const).map((status) => {
              const active = feedbackFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFeedbackFilter(status)}
                  className="capitalize"
                >
                  {status}
                </button>
              );
            })}
          </div>
        </div>

        {filteredFeedback.length === 0 ? (
          <EmptyState
            title="No UX feedback entries in this bucket"
            description="Switch filters or wait for campus users to log usability suggestions."
          />
        ) : (
          <div className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
            {filteredFeedback.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--foreground)]">
                      {item.userName}
                    </span>
                    <UserRoleBadge role={item.userRole} />
                    <Badge tone={FEEDBACK_STATUS_TONES[item.status]} label={item.status} />
                    <Badge tone="neutral" label={CATEGORY_LABELS[item.category]} />
                    <span className="font-mono text-xs text-[var(--muted-foreground)]">
                      {item.routePath}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--foreground)]">{item.message}</p>
                  {item.adminNotes && (
                    <p className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs text-[var(--muted-foreground)]">
                      <span className="font-semibold text-[var(--foreground)]">Operator Note:</span>{' '}
                      {item.adminNotes}
                    </p>
                  )}
                  <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                    Logged {format(new Date(item.createdAt), 'dd MMM yyyy · HH:mm')}
                  </p>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTriageError(null);
                    setTriageTarget(item);
                    setTriageStatus(item.status);
                    setTriageNotes(item.adminNotes ?? '');
                  }}
                >
                  Triage
                </Button>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
      )}

      {/* Triage Modal */}
      <ModalDialog
        isOpen={triageTarget !== null}
        onClose={() => setTriageTarget(null)}
        title="Triage UX Feedback"
        description={
          triageTarget
            ? `${triageTarget.userName} (${triageTarget.routePath})`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setTriageTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={updateFeedbackMutation.isPending}
              onClick={handleSubmitTriage}
            >
              Save Decision
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {triageError && (
            <Alert tone="error" title="Triage Error" description={triageError} />
          )}
          {triageTarget && (
            <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs text-[var(--foreground)]">
              {triageTarget.message}
            </p>
          )}
          <Select
            label="Resolution Status"
            value={triageStatus}
            onChange={(e) => setTriageStatus(e.target.value as UxFeedbackStatus)}
            options={UX_FEEDBACK_STATUSES.map((s) => ({
              value: s,
              label: s.charAt(0).toUpperCase() + s.slice(1),
            }))}
          />
          <Textarea
            label="Developer / Operator Notes"
            value={triageNotes}
            onChange={(e) => setTriageNotes(e.target.value)}
            placeholder="Record release target, root cause fix, or response..."
          />
        </div>
      </ModalDialog>
    </div>
  );
}
