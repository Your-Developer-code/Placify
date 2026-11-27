import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  ArrowUpRight,
  Award,
  Calendar,
  Check,
  FileText,
  Lock,
  MapPin,
  Plus,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createOfferSchema,
  type ApplicationRecord,
  type OfferRecord,
  type OfferStatus,
  type PaginatedResponse,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import { formatInr, formatLpa, formatOfferCompensation } from '../lib/format-inr.ts';
import {
  CompensationTierBadge,
  ConfirmationModal,
  ModalDialog,
  StatusBadge,
  useToast,
} from '../components/composites/index.ts';
import {
  Alert,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
} from '../components/primitives/index.ts';
import { OfferManagementTemplate } from '../components/templates/index.ts';

export function OffersPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<'all' | OfferStatus>('all');
  const [pendingDecision, setPendingDecision] = useState<{
    offer: OfferRecord;
    decision: Extract<OfferStatus, 'accepted' | 'declined'>;
  } | null>(null);

  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [selectedAppId, setSelectedAppId] = useState<string>('');
  const [packageAmount, setPackageAmount] = useState<string>('1400000');
  const [joiningDate, setJoiningDate] = useState<string>('2027-07-01');
  const [offerLocation, setOfferLocation] = useState<string>('Bengaluru');
  const [issueError, setIssueError] = useState<string | null>(null);

  const offersQuery = useQuery({
    queryKey: ['offers', user?.uid],
    queryFn: () => apiRequest<{ items: OfferRecord[] }>('/api/offers'),
  });

  const eligibleAppsQuery = useQuery({
    queryKey: ['applications-for-offer', user?.uid],
    queryFn: () =>
      apiRequest<PaginatedResponse<ApplicationRecord>>('/api/applications?page=1&pageSize=100'),
    enabled: can('offer:issue') && issueModalOpen,
  });

  const decisionMutation = useMutation({
    mutationFn: (payload: { id: number; status: OfferStatus }) =>
      apiRequest<OfferRecord>(`/api/offers/${payload.id}`, {
        method: 'PATCH',
        body: { status: payload.status },
      }),
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['offers'] }),
        queryClient.invalidateQueries({ queryKey: ['applications'] }),
        queryClient.invalidateQueries({ queryKey: ['drives'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setPendingDecision(null);
      announce(`Offer from ${updated.companyName} marked ${updated.status}`);
      pushToast({
        tone: updated.status === 'accepted' ? 'success' : 'info',
        title: `Offer ${updated.status === 'accepted' ? 'Accepted' : 'Declined'}`,
        description: `${updated.companyName} — ${updated.roleTitle} recorded.`,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Decision Failed',
        description: err instanceof Error ? err.message : 'Unable to record offer response',
      });
    },
  });

  const issueOfferMutation = useMutation({
    mutationFn: (payload: {
      applicationId: number;
      packageAmount: number;
      currency: string;
      joiningDate: string;
      location: string;
    }) =>
      apiRequest<OfferRecord>('/api/offers', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (created) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['offers'] }),
        queryClient.invalidateQueries({ queryKey: ['applications'] }),
        queryClient.invalidateQueries({ queryKey: ['applications-for-offer'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics'] }),
      ]);
      setIssueModalOpen(false);
      setIssueError(null);
      announce(`Formal offer issued to ${created.studentName} for ${created.companyName}`);
      pushToast({
        tone: 'success',
        title: 'Formal Offer Extended',
        description: `${created.studentName} notified for ${created.roleTitle} (${formatLpa(created.packageAmount)}).`,
      });
    },
    onError: (err: unknown) => {
      setIssueError(err instanceof Error ? err.message : 'Unable to extend offer');
    },
  });

  const allOffers = offersQuery.data?.items ?? [];
  const filteredOffers = useMemo(() => {
    if (statusFilter === 'all') return allOffers;
    return allOffers.filter((o) => o.status === statusFilter);
  }, [allOffers, statusFilter]);

  const offerCandidateApps = useMemo(() => {
    const items = eligibleAppsQuery.data?.items ?? [];
    const existingOfferAppIds = new Set(allOffers.map((o) => o.applicationId));
    return items.filter(
      (app) =>
        !existingOfferAppIds.has(app.id) &&
        !['accepted', 'rejected', 'withdrawn', 'offer_extended'].includes(app.status),
    );
  }, [eligibleAppsQuery.data, allOffers]);

  const openIssueModal = (): void => {
    setIssueError(null);
    setSelectedAppId('');
    setPackageAmount('1400000');
    setJoiningDate('2027-07-01');
    setOfferLocation('Bengaluru');
    setIssueModalOpen(true);
  };

  const handleSelectApplication = (appIdStr: string): void => {
    setSelectedAppId(appIdStr);
    const match = offerCandidateApps.find((a) => String(a.id) === appIdStr);
    if (match) {
      setOfferLocation(match.location);
    }
  };

  const handleIssueSubmit = (): void => {
    setIssueError(null);
    const parsed = createOfferSchema.safeParse({
      applicationId: Number(selectedAppId),
      packageAmount: Number(packageAmount),
      currency: 'INR',
      joiningDate,
      location: offerLocation.trim(),
    });
    if (!parsed.success) {
      setIssueError(parsed.error.issues[0]?.message ?? 'Review all required offer fields');
      return;
    }
    issueOfferMutation.mutate(parsed.data);
  };

  if (offersQuery.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Skeleton className="h-52" />
        <Skeleton className="h-52" />
      </div>
    );
  }

  if (offersQuery.isError) {
    return (
      <ErrorState
        message={
          offersQuery.error instanceof Error ? offersQuery.error.message : 'Unable to fetch offers'
        }
        onRetry={() => void offersQuery.refetch()}
      />
    );
  }

  return (
    <>
      <OfferManagementTemplate
        hideHeader={embedded}
        title="Placement Offers"
        subtitle={
          user?.role === 'recruiter'
            ? `Review extended offers for ${user.companyName ?? 'your company'}, generate formal offer letters, and issue new offers to shortlisted finalists.`
            : 'Review formal INR CTC compensation packages, tier upgrade eligibility, joining dates, and printable offer letters.'
        }
        headerAction={
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40">
              <Select
                label="Filter Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | OfferStatus)}
                options={[
                  { value: 'all', label: `All (${allOffers.length})` },
                  { value: 'pending', label: 'Pending' },
                  { value: 'accepted', label: 'Accepted' },
                  { value: 'declined', label: 'Declined' },
                ]}
              />
            </div>
            {can('offer:issue') && (
              <Button
                variant="primary"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={openIssueModal}
              >
                Extend Offer
              </Button>
            )}
          </div>
        }
        summaryBanner={
          allOffers.some((o) => o.status === 'pending') && user?.role === 'student' ? (
            <Alert
              tone="info"
              title="Pending Offer Decisions"
              description="Accepting an offer confirms your placement tier under campus rules. Super-Dream acceptance concludes further campus applications."
            />
          ) : undefined
        }
        offersGrid={
          filteredOffers.length === 0 ? (
            <div className="md:col-span-2">
              <EmptyState
                title={allOffers.length === 0 ? 'No placement offers recorded yet' : 'No offers match filter'}
                description={
                  allOffers.length === 0
                    ? 'Once an employer or Placement Cell extends an offer from an active interview pipeline, it will appear here.'
                    : 'Switch the status filter above to view all recorded offers.'
                }
                actionLabel={can('offer:issue') && allOffers.length === 0 ? 'Extend Offer' : undefined}
                onAction={can('offer:issue') && allOffers.length === 0 ? openIssueModal : undefined}
              />
            </div>
          ) : (
            filteredOffers.map((offer, idx) => {
              const isPending = offer.status === 'pending';
              const canRespond = can('offer:respond') && isPending;
              const upgradeBlocked =
                Boolean(offer.upgradeDelta && !offer.upgradeDelta.meetsUpgradeRule);
              const canAccept = canRespond && !upgradeBlocked;

              let acceptDisabledReason: string;
              if (!isPending) {
                acceptDisabledReason = `Offer already ${offer.status}`;
              } else if (!can('offer:respond')) {
                acceptDisabledReason = 'Only the recipient student can accept this offer';
              } else if (upgradeBlocked && offer.upgradeDelta) {
                acceptDisabledReason = `Does not satisfy campus tier/multiplier upgrade rule over ${offer.upgradeDelta.existingAcceptedCompany}`;
              } else {
                acceptDisabledReason = '';
              }

              return (
                <SurfaceCard
                  key={offer.id}
                  tilt
                  staggerMs={Math.min(idx * 60, 360)}
                  className="flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-[var(--muted-foreground)]">
                          {offer.companyName}
                        </p>
                        <h2 className="mt-0.5 text-lg font-semibold text-[var(--foreground)]">
                          {offer.roleTitle}
                        </h2>
                        {user?.role !== 'student' && (
                          <p className="text-xs text-[var(--muted-foreground)]">
                            Candidate: {offer.studentName} ({offer.studentDepartment})
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {offer.compensationTier && (
                          <CompensationTierBadge tier={offer.compensationTier} />
                        )}
                        <StatusBadge status={offer.status} kind="offer" />
                      </div>
                    </div>

                    <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
                      <p className="text-xs text-[var(--muted-foreground)]">
                        {/type=internship/i.test(offer.letterReference ?? '')
                          ? 'Monthly Internship Stipend'
                          : 'Annual CTC Package'}
                      </p>
                      <p className="mt-0.5 font-mono text-2xl font-bold tabular-nums grad">
                        {formatOfferCompensation(offer)}
                      </p>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                        {offer.packageAmount > 0 ? formatInr(offer.packageAmount) : 'Package / Stipend per campus record'} · {offer.currency}
                      </p>
                    </div>

                    {offer.upgradeDelta && (
                      <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-semibold text-[var(--foreground)]">
                            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                            Upgrade Calculator vs {offer.upgradeDelta.existingAcceptedCompany}
                          </span>
                          <span
                            className={
                              offer.upgradeDelta.meetsUpgradeRule
                                ? 'font-mono font-semibold tabular-nums text-[var(--success)]'
                                : 'font-mono font-semibold tabular-nums text-[var(--error)]'
                            }
                          >
                            {offer.upgradeDelta.deltaInr >= 0 ? '+' : '−'}
                            {formatLpa(Math.abs(offer.upgradeDelta.deltaInr))} ·{' '}
                            {offer.upgradeDelta.multiplier.toFixed(2)}x
                          </span>
                        </div>
                        <p className="text-[var(--muted-foreground)]">
                          {offer.upgradeDelta.meetsUpgradeRule
                            ? `Meets campus upgrade policy over existing ${formatLpa(offer.upgradeDelta.existingAcceptedInr)} accepted offer.`
                            : `Below required tier or CTC multiplier threshold over ${formatLpa(offer.upgradeDelta.existingAcceptedInr)} accepted offer.`}
                        </p>
                        {offer.upgradeDelta.blocksFutureApplications && (
                          <p className="inline-flex items-center gap-1 font-medium text-[var(--warning)]">
                            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            Accepting this Super-Dream offer locks further campus applications.
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--muted-foreground)]">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {offer.location}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        Starts {format(new Date(offer.joiningDate), 'MMM d, yyyy')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--muted-foreground)]">
                      <Award className="h-3.5 w-3.5" aria-hidden="true" />
                      Issued {format(new Date(offer.issuedAt), 'MMM d, yyyy')}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<FileText className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => navigate(`/offers/${offer.id}/letter`)}
                      >
                        Offer Letter
                      </Button>

                      {can('offer:respond') && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!canRespond}
                            disabledReason={
                              !isPending
                                ? `Offer already ${offer.status}`
                                : 'Only the recipient student can decline this offer'
                            }
                            leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => setPendingDecision({ offer, decision: 'declined' })}
                          >
                            Decline
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!canAccept}
                            disabledReason={acceptDisabledReason}
                            leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => setPendingDecision({ offer, decision: 'accepted' })}
                          >
                            Accept Offer
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </SurfaceCard>
              );
            })
          )
        }
      />

      <ModalDialog
        isOpen={issueModalOpen}
        onClose={() => setIssueModalOpen(false)}
        title="Extend Formal Placement Offer"
        description="Issue an official INR CTC offer package to an active candidate in your hiring pipeline."
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setIssueModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={issueOfferMutation.isPending}
              disabled={!selectedAppId || offerCandidateApps.length === 0}
              onClick={handleIssueSubmit}
            >
              Issue Offer
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {issueError && <Alert tone="error" title="Offer Issuance Error" description={issueError} />}
          {eligibleAppsQuery.isLoading ? (
            <Skeleton className="h-24" />
          ) : offerCandidateApps.length === 0 ? (
            <Alert
              tone="info"
              title="No pending pipeline candidates available"
              description="All active applications in your scope either already have an offer or have reached a terminal stage."
            />
          ) : (
            <>
              <Select
                label="Candidate & Role"
                required
                value={selectedAppId}
                onChange={(e) => handleSelectApplication(e.target.value)}
                options={[
                  { value: '', label: 'Select an applicant…' },
                  ...offerCandidateApps.map((app) => ({
                    value: String(app.id),
                    label: `${app.studentName} — ${app.companyName} (${app.roleTitle}) · ${app.status}`,
                  })),
                ]}
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Annual CTC (INR)"
                  type="number"
                  required
                  value={packageAmount}
                  onChange={(e) => setPackageAmount(e.target.value)}
                  hint={
                    Number(packageAmount) > 0
                      ? `≈ ${formatLpa(Number(packageAmount))}`
                      : undefined
                  }
                />
                <Input
                  label="Joining Date"
                  type="date"
                  required
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                />
              </div>
              <Input
                label="Work Location"
                required
                value={offerLocation}
                onChange={(e) => setOfferLocation(e.target.value)}
                placeholder="Bengaluru / Hybrid"
              />
            </>
          )}
        </div>
      </ModalDialog>

      <ConfirmationModal
        isOpen={pendingDecision !== null}
        onClose={() => setPendingDecision(null)}
        onConfirm={() => {
          if (pendingDecision) {
            decisionMutation.mutate({
              id: pendingDecision.offer.id,
              status: pendingDecision.decision,
            });
          }
        }}
        title={
          pendingDecision?.decision === 'accepted'
            ? 'Confirm Offer Acceptance'
            : 'Confirm Offer Decline'
        }
        message={
          pendingDecision
            ? pendingDecision.decision === 'accepted'
              ? `Accepting the ${pendingDecision.offer.roleTitle} offer at ${pendingDecision.offer.companyName} (${formatInr(pendingDecision.offer.packageAmount)} / ${formatLpa(pendingDecision.offer.packageAmount)}) confirms your placement tier.${
                  pendingDecision.offer.compensationTier === 'super_dream'
                    ? ' Accepting a Super-Dream offer locks further campus applications.'
                    : ''
                }`
              : `Declining the offer from ${pendingDecision.offer.companyName} is final and notifies the placement office.`
            : ''
        }
        confirmLabel={pendingDecision?.decision === 'accepted' ? 'Confirm Acceptance' : 'Decline Offer'}
        tone={pendingDecision?.decision === 'declined' ? 'danger' : 'primary'}
        isConfirming={decisionMutation.isPending}
      />
    </>
  );
}
