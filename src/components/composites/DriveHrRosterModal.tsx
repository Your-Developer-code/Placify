import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Download, Lock, Unlock } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  driveHrSignoffSchema,
  type DriveHrRosterCandidate,
  type DriveHrRosterResponse,
  type DriveRosterSignoffRecord,
} from '../../contracts/index.ts';
import { useLiveAnnouncer } from '../../contexts/LiveAnnouncerContext.tsx';
import { apiRequest, getInMemoryAuthToken } from '../../lib/api-client.ts';
import { Alert, Badge, Button, ErrorState, Skeleton, Textarea } from '../primitives/index.ts';
import { ModalDialog } from './Overlays.tsx';
import { useToast } from './ToastProvider.tsx';

function CandidateRow({ candidate }: { candidate: DriveHrRosterCandidate }) {
  return (
    <div className="flex flex-col gap-1.5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[var(--foreground)]">
            {candidate.studentName}
          </span>
          <span className="font-mono text-xs text-[var(--muted-foreground)]">
            {candidate.rollNumber}
          </span>
          <span className="text-xs text-[var(--muted-foreground)]">· {candidate.department}</span>
        </div>
        <p className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
          CGPA {candidate.cgpa.toFixed(2)} · 10th {candidate.tenthPercentage.toFixed(1)}% · 12th{' '}
          {candidate.twelfthPercentage.toFixed(1)}% · {candidate.activeBacklogs} backlog(s)
        </p>
        {candidate.reasons.length > 0 && (
          <p className="text-xs text-[var(--muted-foreground)]">{candidate.reasons.join(' · ')}</p>
        )}
      </div>
      <div className="shrink-0">
        {candidate.partition === 'ready' ? (
          <Badge tone="success" label="Verified Ready" />
        ) : candidate.partition === 'blocked' ? (
          <Badge tone="warning" label="Verification Blocked" />
        ) : (
          <Badge tone="neutral" label="Excluded" />
        )}
      </div>
    </div>
  );
}

export function DriveHrRosterModal({
  driveId,
  onClose,
}: {
  driveId: number | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();

  const [partitionTab, setPartitionTab] = useState<'ready' | 'blocked' | 'excluded'>('ready');
  const [excludeBlockedWithReason, setExcludeBlockedWithReason] = useState(false);
  const [signoffNote, setSignoffNote] = useState('');
  const [signoffError, setSignoffError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const rosterQuery = useQuery({
    queryKey: ['drive-hr-roster', driveId],
    queryFn: () => apiRequest<DriveHrRosterResponse>(`/api/drives/${driveId}/hr-roster`),
    enabled: driveId !== null,
  });

  const signoffMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<DriveRosterSignoffRecord>(`/api/drives/${driveId}/hr-roster/signoff`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (signoff) => {
      setSignoffError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['drive-hr-roster', driveId] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ]);
      announce(`Signed off HR roster with ${signoff.eligibleCount} verified candidates`);
      pushToast({
        tone: 'success',
        title: 'HR Shortlist Locked & Signed Off',
        description: `${signoff.eligibleCount} verified student(s) frozen for HR export (Checksum ${signoff.rosterChecksum.slice(0, 10)}).`,
      });
    },
    onError: (err: unknown) => {
      setSignoffError(err instanceof Error ? err.message : 'Unable to sign off HR roster');
    },
  });

  const handleSignoff = (): void => {
    const parsed = driveHrSignoffSchema.safeParse({
      excludeBlockedWithReason,
      note: signoffNote.trim() || undefined,
    });
    if (!parsed.success) {
      setSignoffError(parsed.error.issues[0]?.message ?? 'Invalid sign-off inputs');
      return;
    }
    signoffMutation.mutate(parsed.data);
  };

  const handleExportCsv = async (): Promise<void> => {
    if (!driveId) return;
    setIsExporting(true);
    try {
      const token = getInMemoryAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/drives/${driveId}/hr-roster/export.csv`, {
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? 'HR roster export is currently locked');
      }
      const csvText = await res.text();
      const disposition = res.headers.get('Content-Disposition') ?? '';
      const fileMatch = disposition.match(/filename="([^"]+)"/);
      const fileName = fileMatch?.[1] ?? `placify-hr-verified-drive-${driveId}.csv`;

      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['drive-hr-roster', driveId] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ]);
      pushToast({
        tone: 'success',
        title: 'Verified HR CSV Downloaded',
        description: `Exported ${fileName} with ledger verification checksums.`,
      });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'HR Export Blocked',
        description: err instanceof Error ? err.message : 'Unable to export HR shortlist',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const data = rosterQuery.data;
  const activeList = data
    ? partitionTab === 'ready'
      ? data.readyCandidates
      : partitionTab === 'blocked'
        ? data.blockedCandidates
        : data.excludedCandidates
    : [];

  return (
    <ModalDialog
      isOpen={driveId !== null}
      onClose={onClose}
      title={
        data
          ? `HR Roster Sign-Off — ${data.drive.companyName}`
          : 'Verification-Gated HR Roster'
      }
      description={
        data
          ? `${data.drive.roleTitle === 'UNPUBLISHED' ? 'Role title unpublished' : data.drive.roleTitle} · Min CGPA ${data.drive.minCgpa.toFixed(2)}`
          : 'Evaluating applicant ledger verification, eligibility rules, and DPDP consent...'
      }
      size="lg"
      footer={
        data ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onClose();
                navigate('/verifications');
              }}
            >
              Open Discrepancy Queue
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
              <Button
                variant="outline"
                size="sm"
                isLoading={signoffMutation.isPending}
                leftIcon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={handleSignoff}
              >
                {data.latestSignoff ? 'Re-Sign Roster' : 'Lock & Sign Off Roster'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={isExporting}
                disabled={!data.canExportHr}
                disabledReason={data.blockReason ?? undefined}
                leftIcon={
                  data.canExportHr ? (
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  )
                }
                onClick={() => void handleExportCsv()}
              >
                Download Verified HR CSV
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {rosterQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-44" />
        </div>
      ) : rosterQuery.isError || !data ? (
        <ErrorState
          message={
            rosterQuery.error instanceof Error
              ? rosterQuery.error.message
              : 'Unable to load drive HR roster'
          }
          onRetry={() => void rosterQuery.refetch()}
        />
      ) : (
        <div className="space-y-4">
          {/* 3-way Partition Strip */}
          <div className="grid grid-cols-3 divide-x divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)]">
            <button
              type="button"
              onClick={() => setPartitionTab('ready')}
              className={`p-3 text-left transition-colors cursor-pointer ${
                partitionTab === 'ready' ? 'bg-[var(--surface)]' : ''
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Ready &amp; Verified
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--success)]">
                {data.readyCandidates.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setPartitionTab('blocked')}
              className={`p-3 text-left transition-colors cursor-pointer ${
                partitionTab === 'blocked' ? 'bg-[var(--surface)]' : ''
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Blocked (Discrepancy)
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--warning)]">
                {data.blockedCandidates.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setPartitionTab('excluded')}
              className={`p-3 text-left transition-colors cursor-pointer ${
                partitionTab === 'excluded' ? 'bg-[var(--surface)]' : ''
              }`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                Excluded (Cutoff / DPDP)
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[var(--muted-foreground)]">
                {data.excludedCandidates.length}
              </p>
            </button>
          </div>

          {data.canExportHr && data.latestSignoff ? (
            <Alert
              tone="success"
              title="HR Shortlist Verified & Signed Off for Export"
              description={`Signed off by ${data.latestSignoff.signedOffByName} on ${format(new Date(data.latestSignoff.createdAt), 'dd MMM yyyy · HH:mm')} · Checksum ${data.latestSignoff.rosterChecksum.slice(0, 12)}.`}
            />
          ) : (
            <Alert
              tone={data.blockedCandidates.length > 0 ? 'warning' : 'info'}
              title={data.blockedCandidates.length > 0 ? 'Export Blocked Pending Verification' : 'Officer Sign-Off Required'}
              description={data.blockReason ?? 'Lock and sign off this roster before exporting to HR.'}
            />
          )}

          {/* Candidate List */}
          <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
            {activeList.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[var(--muted-foreground)]">
                No applicants in this partition.
              </p>
            ) : (
              activeList.map((cand) => <CandidateRow key={cand.applicationId} candidate={cand} />)
            )}
          </div>

          {/* Officer Sign-Off Controls */}
          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3.5">
            {data.blockedCandidates.length > 0 && (
              <label className="flex items-start gap-2.5 text-xs text-[var(--foreground)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeBlockedWithReason}
                  onChange={(e) => setExcludeBlockedWithReason(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--primary)]"
                />
                <span>
                  <span className="font-semibold">
                    Explicitly exclude {data.blockedCandidates.length} blocked/discrepant candidate(s)
                  </span>{' '}
                  from this HR export (logged in the immutable exclusion breakdown).
                </span>
              </label>
            )}
            <Textarea
              label="Officer Sign-Off Audit Note (Optional)"
              value={signoffNote}
              onChange={(e) => setSignoffNote(e.target.value)}
              rows={2}
              error={signoffError ?? undefined}
              placeholder="e.g., Final Day-1 verified shortlist approved by KLE Tech Placement Cell."
            />
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
