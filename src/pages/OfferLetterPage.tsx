import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ArrowLeft, Award, Building2, CheckCircle2, Printer, ShieldCheck } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import type { OfferRecord } from '../contracts/index.ts';
import { apiRequest } from '../lib/api-client.ts';
import { formatInr, formatLpa, formatOfferCompensation } from '../lib/format-inr.ts';
import { StatusBadge } from '../components/composites/index.ts';
import { Button, ErrorState, PlacifyLogo, Skeleton } from '../components/primitives/index.ts';

export function OfferLetterPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const offerQuery = useQuery({
    queryKey: ['offer-letter', id],
    queryFn: () => apiRequest<OfferRecord>(`/api/offers/${id}`),
    enabled: Boolean(id),
  });

  if (offerQuery.isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 py-8">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-[680px] w-full" />
      </div>
    );
  }

  if (offerQuery.isError || !offerQuery.data) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <ErrorState
          title="Offer Letter Unavailable"
          message={
            offerQuery.error instanceof Error
              ? offerQuery.error.message
              : 'Unable to load official offer letter details'
          }
          onRetry={() => void offerQuery.refetch()}
        />
      </div>
    );
  }

  const offer = offerQuery.data;
  const breakdown = offer.ctcBreakdownSnapshot;
  const componentTotal = breakdown
    ? breakdown.baseInr +
      breakdown.variableInr +
      breakdown.joiningBonusInr +
      breakdown.equityOrEsopInr +
      breakdown.relocationInr
    : offer.packageAmount;

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      {/* Screen-only toolbar */}
      <div className="no-print glass-card rise flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/offers')}
          >
            Back to Offers
          </Button>
          <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
            Ref {offer.letterReference ?? `PLF-${offer.id}`}
          </span>
          <StatusBadge kind="offer" status={offer.status} />
        </div>
        <Button
          variant="primary"
          size="sm"
          leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
          onClick={() => window.print()}
        >
          Print / Save Offer PDF
        </Button>
      </div>

      {/* Crisp Print Offer Sheet */}
      <article className="sheet shadow-[var(--shadow-sm)] sm:p-10">
        {/* Letterhead */}
        <header className="sheet-header flex flex-wrap items-start justify-between gap-6 border-b-2 border-slate-900 pb-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700">
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Official Campus Placement Offer Letter
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              {offer.companyName}
            </h1>
            <p className="text-xs text-slate-600">
              {offer.companyHeadquarters ?? offer.location}
              {offer.companyWebsite ? ` · ${offer.companyWebsite}` : ''}
            </p>
          </div>
          <div className="text-right space-y-1">
            <p className="font-mono text-xs font-semibold uppercase tracking-wide text-slate-700">
              {offer.letterReference ?? `PLF-${offer.id}`}
            </p>
            <p className="font-mono text-xs tabular-nums text-slate-600">
              Issued: {format(new Date(offer.issuedAt), 'dd MMM yyyy')}
            </p>
            {offer.expiresAt && (
              <p className="font-mono text-xs tabular-nums text-slate-600">
                Valid Until: {format(new Date(offer.expiresAt), 'dd MMM yyyy')}
                {typeof offer.extensionCount === 'number' && offer.extensionCount > 0
                  ? ` (+${offer.extensionCount} ext.)`
                  : ''}
              </p>
            )}
            {offer.respondedAt && (
              <p className="font-mono text-xs tabular-nums text-emerald-700 font-medium">
                {offer.status === 'accepted' ? 'Accepted' : 'Responded'}:{' '}
                {format(new Date(offer.respondedAt), 'dd MMM yyyy')}
              </p>
            )}
          </div>
        </header>

        {/* Candidate Details */}
        <section className="mt-6 grid grid-cols-1 gap-4 rounded border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Offered Candidate
            </p>
            <p className="text-base font-semibold text-slate-900">{offer.studentName}</p>
            <p className="font-mono text-xs text-slate-700 tabular-nums">
              USN {offer.studentRollNumber ?? `ID-${offer.studentId}`} · {offer.studentDepartment}
            </p>
            {offer.studentEmail && (
              <p className="font-mono text-xs text-slate-600">{offer.studentEmail}</p>
            )}
          </div>
          <div className="space-y-1 sm:text-right">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Appointment Summary
            </p>
            <p className="text-base font-semibold text-slate-900">{offer.roleTitle}</p>
            <p className="font-mono text-xs text-slate-700 tabular-nums">
              Work Location: {offer.location} · Joining:{' '}
              {format(new Date(offer.joiningDate), 'dd MMM yyyy')}
            </p>
            <p className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
              Compensation: {formatOfferCompensation(offer)}
              {offer.packageAmount > 0 ? ` (${formatInr(offer.packageAmount)})` : ''}
            </p>
          </div>
        </section>

        {/* Offer Salutation & Body */}
        <section className="mt-6 space-y-3 text-sm leading-relaxed text-slate-800">
          <p>
            Dear <span className="font-semibold text-slate-900">{offer.studentName}</span>,
          </p>
          <p>
            Following your campus recruitment interviews coordinated through the Training &amp;
            Placement Cell, <span className="font-semibold">{offer.companyName}</span> is pleased to
            extend this official offer of full-time employment for the role of{' '}
            <span className="font-semibold">{offer.roleTitle}</span> based in{' '}
            <span className="font-semibold">{offer.location}</span>.
          </p>
          <p>
            Your scheduled date of joining is{' '}
            <span className="font-mono font-semibold tabular-nums">
              {format(new Date(offer.joiningDate), 'MMMM d, yyyy')}
            </span>
            , subject to successful completion of your undergraduate degree requirements in{' '}
            <span>{offer.studentDepartment}</span> and standard institutional background verification.
          </p>
        </section>

        {/* Compensation Breakdown Table */}
        <section className="mt-6 space-y-3">
          <div className="flex items-baseline justify-between border-b border-slate-200 pb-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Annual Compensation Breakdown ({offer.currency})
            </h2>
            {offer.compensationTier && (
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                Tier: {offer.compensationTier.replace('_', ' ')}
              </span>
            )}
          </div>

          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Compensation Component</th>
                  <th className="px-4 py-2.5">Notes / Schedule</th>
                  <th className="px-4 py-2.5 text-right">Annual Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-800">
                {breakdown ? (
                  <>
                    <tr>
                      <td className="px-4 py-2.5 font-medium">Fixed Base Salary</td>
                      <td className="px-4 py-2.5 text-slate-600">Paid monthly via payroll</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                        {formatInr(breakdown.baseInr)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium">Performance / Variable Bonus</td>
                      <td className="px-4 py-2.5 text-slate-600">Annual performance-linked payout</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatInr(breakdown.variableInr)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium">Joining / Sign-On Bonus</td>
                      <td className="px-4 py-2.5 text-slate-600">One-time joining disbursement</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatInr(breakdown.joiningBonusInr)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium">Annualized Equity / ESOP Grant</td>
                      <td className="px-4 py-2.5 text-slate-600">Per standard vesting schedule</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatInr(breakdown.equityOrEsopInr)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium">Relocation &amp; Benefits Allowance</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {breakdown.notes ?? 'Relocation & health insurance coverage'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatInr(breakdown.relocationInr)}
                      </td>
                    </tr>
                  </>
                ) : (
                  <tr>
                    <td className="px-4 py-2.5 font-medium">Consolidated Annual CTC</td>
                    <td className="px-4 py-2.5 text-slate-600">Fixed &amp; benefits package</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatInr(offer.packageAmount)}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td className="px-4 py-3" colSpan={2}>
                    Total Cost to Company (CTC)
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatOfferCompensation(offer)}
                    {offer.packageAmount > 0 ? ` (${formatLpa(offer.packageAmount)})` : ''}
                  </td>
                </tr>
                {breakdown && componentTotal !== offer.packageAmount && (
                  <tr>
                    <td className="px-4 py-2 text-[11px] font-normal text-slate-600" colSpan={2}>
                      Component schedule sum adjusted to finalized campus offer package
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-[11px] font-normal text-slate-600 tabular-nums">
                      Base Ref: {formatInr(componentTotal)}
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        </section>

        {/* Governance & Acceptance Footer */}
        <section className="mt-8 grid grid-cols-1 gap-6 border-t border-slate-200 pt-6 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Employer Signatory
            </p>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Award className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>Campus Talent Acquisition, {offer.companyName}</span>
            </div>
            <p className="text-xs text-slate-600">
              Countersigned digitally via Placify Training &amp; Placement Cell.
            </p>
          </div>
          <div className="space-y-2 sm:text-right">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Candidate Acceptance Status
            </p>
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase text-slate-900">
              {offer.status === 'accepted' ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>Electronically Accepted by {offer.studentName}</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <span>Status: {offer.status.toUpperCase()}</span>
                </>
              )}
            </div>
            <p className="font-mono text-[11px] text-slate-600 tabular-nums">
              Record #{offer.id} · Application #{offer.applicationId}
            </p>
          </div>
        </section>

        <footer className="mt-8 flex items-center justify-between border-t border-slate-200 pt-4 text-[11px] text-slate-500">
          <div className="flex items-center gap-2">
            <PlacifyLogo size="sm" campusEdition />
            <span>KLE Technological University, Hubballi · Official Placement Offer Document</span>
          </div>
          <span className="font-mono tabular-nums">
            Printed {new Date().toLocaleDateString('en-IN', { dateStyle: 'medium' })}
          </span>
        </footer>
      </article>
    </div>
  );
}
