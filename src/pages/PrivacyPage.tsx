import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Check, KeyRound, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import {
  changePasswordSchema,
  createDeletionRequestSchema,
  type DeletionRequestRecord,
  type DeletionRequestStatus,
  type PrivacyConsent,
  type UpdatePrivacyConsentInput,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useLiveAnnouncer } from '../contexts/LiveAnnouncerContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import {
  ConsentTogglePanel,
  DataExportCard,
  DataTable,
  ModalDialog,
  useToast,
  type DataColumn,
} from '../components/composites/index.ts';
import {
  Alert,
  Badge,
  Button,
  ErrorState,
  Heading,
  Input,
  Skeleton,
  SurfaceCard,
  Text,
  Textarea,
  type SemanticTone,
} from '../components/primitives/index.ts';
import { PrivacyComplianceTemplate } from '../components/templates/index.ts';

const DELETION_TONES: Readonly<Record<DeletionRequestStatus, SemanticTone>> = {
  pending: 'warning',
  in_review: 'info',
  completed: 'success',
  cancelled: 'error',
};

export function PrivacyPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, can } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();

  const [isExporting, setIsExporting] = useState(false);
  const [deletionModalOpen, setDeletionModalOpen] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const consentQuery = useQuery({
    queryKey: ['privacy', 'consent', user?.uid],
    queryFn: () => apiRequest<PrivacyConsent>('/api/privacy/consent'),
  });

  const deletionsQuery = useQuery({
    queryKey: ['privacy', 'deletions', user?.uid],
    queryFn: () => apiRequest<{ items: DeletionRequestRecord[] }>('/api/privacy/deletion-requests'),
  });

  const saveConsentMutation = useMutation({
    mutationFn: (payload: UpdatePrivacyConsentInput) =>
      apiRequest<PrivacyConsent>('/api/privacy/consent', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['privacy', 'consent'] }),
        queryClient.invalidateQueries({ queryKey: ['guidance-context'] }),
        queryClient.invalidateQueries({ queryKey: ['student-roadmap'] }),
      ]);
      announce('Privacy preferences updated');
      pushToast({
        tone: 'success',
        title: 'Consent Preferences Saved',
        description: 'Your data-sharing and DPDP AI preferences are now active.',
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Unable to Save Consent',
        description: err instanceof Error ? err.message : 'Please retry',
      });
    },
  });

  const deletionMutation = useMutation({
    mutationFn: (reason: string) =>
      apiRequest<DeletionRequestRecord>('/api/privacy/deletion-request', {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['privacy', 'deletions'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
      setDeletionModalOpen(false);
      setDeletionReason('');
      setDeletionError(null);
      announce('Account deletion request submitted');
      pushToast({
        tone: 'info',
        title: 'Deletion Request Logged',
        description: 'The privacy compliance office has received your archival request.',
      });
    },
    onError: (err: unknown) => {
      setDeletionError(err instanceof Error ? err.message : 'Unable to submit request');
    },
  });

  const reviewDeletionMutation = useMutation({
    mutationFn: (payload: { id: number; status: DeletionRequestStatus }) =>
      apiRequest<DeletionRequestRecord>(`/api/privacy/deletion-requests/${payload.id}`, {
        method: 'PATCH',
        body: { status: payload.status },
      }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['privacy', 'deletions'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
      announce(`Deletion request #${updated.id} marked ${updated.status}`);
      pushToast({
        tone: updated.status === 'completed' ? 'success' : 'info',
        title: 'Privacy Request Reviewed',
        description: `Request for ${updated.userEmail} marked ${updated.status}.`,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Review Failed',
        description: err instanceof Error ? err.message : 'Unable to update deletion request',
      });
    },
  });

  const handleExport = async (): Promise<void> => {
    setIsExporting(true);
    try {
      const data = await apiRequest<Record<string, unknown>>('/api/privacy/my-data');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'placify-my-data.json';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      announce('Personal data archive downloaded');
      pushToast({
        tone: 'success',
        title: 'Data Export Complete',
        description: 'Downloaded placify-my-data.json.',
      });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Export Failed',
        description: err instanceof Error ? err.message : 'Unable to export personal data',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleSubmitDeletion = (): void => {
    const parsed = createDeletionRequestSchema.safeParse({ reason: deletionReason.trim() });
    if (!parsed.success) {
      setDeletionError(parsed.error.issues[0]?.message ?? 'Enter a valid reason');
      return;
    }
    deletionMutation.mutate(parsed.data.reason);
  };

  const changePasswordMutation = useMutation({
    mutationFn: (payload: { currentPassword: string; newPassword: string }) =>
      apiRequest<{ updated: boolean }>('/api/auth/change-password', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordError(null);
      announce('Password changed successfully');
      pushToast({
        tone: 'success',
        title: 'Password Updated',
        description: 'Use your new password on future logins.',
      });
    },
    onError: (err: unknown) => {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password');
    },
  });

  const handleChangePassword = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New password and confirmation do not match');
      return;
    }
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) {
      setPasswordError(parsed.error.issues[0]?.message ?? 'Review password fields');
      return;
    }
    changePasswordMutation.mutate(parsed.data);
  };

  const canReviewDeletions = can('privacy:review_deletions');

  const deletionColumns: DataColumn<DeletionRequestRecord>[] = [
    {
      key: 'email',
      header: 'Account',
      mobilePriority: 'primary',
      render: (row) => <span className="font-medium">{row.userEmail}</span>,
    },
    {
      key: 'reason',
      header: 'Justification',
      mobilePriority: 'secondary',
      render: (row) => <span className="text-xs text-[var(--muted-foreground)]">{row.reason}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      mobilePriority: 'primary',
      render: (row) => <Badge tone={DELETION_TONES[row.status]} label={row.status} />,
    },
    {
      key: 'requestedAt',
      header: 'Requested',
      align: 'right',
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs text-[var(--muted-foreground)]">
          {format(new Date(row.requestedAt), 'MMM d, yyyy')}
        </span>
      ),
    },
    ...(canReviewDeletions
      ? [
          {
            key: 'actions',
            header: 'Review',
            align: 'right' as const,
            mobilePriority: 'primary' as const,
            render: (row: DeletionRequestRecord) => {
              const isOpen = row.status === 'pending' || row.status === 'in_review';
              return (
                <div className="flex justify-end gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!isOpen || reviewDeletionMutation.isPending}
                    disabledReason={`Request already ${row.status}`}
                    leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => reviewDeletionMutation.mutate({ id: row.id, status: 'completed' })}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!isOpen || reviewDeletionMutation.isPending}
                    disabledReason={`Request already ${row.status}`}
                    leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => reviewDeletionMutation.mutate({ id: row.id, status: 'cancelled' })}
                  >
                    Decline
                  </Button>
                </div>
              );
            },
          },
        ]
      : []),
  ];

  return (
    <>
      <PrivacyComplianceTemplate
        hideHeader={embedded}
        title="Privacy, Consent & Governance"
        subtitle="Manage employer data visibility, export personal placement records, and submit erasure requests."
        consentPanel={
          embedded && user?.role === 'admin' ? null : consentQuery.isLoading ? (
            <Skeleton className="h-56" />
          ) : consentQuery.isError || !consentQuery.data ? (
            <ErrorState
              message={
                consentQuery.error instanceof Error
                  ? consentQuery.error.message
                  : 'Unable to load consent preferences'
              }
              onRetry={() => void consentQuery.refetch()}
            />
          ) : (
            <ConsentTogglePanel
              consent={consentQuery.data}
              isSaving={saveConsentMutation.isPending}
              onSave={(next) => saveConsentMutation.mutate(next)}
            />
          )
        }
        exportPanel={
          embedded && user?.role === 'admin' ? null : (
          <div className="space-y-6">
            <DataExportCard isExporting={isExporting} onExport={() => void handleExport()} />

            <SurfaceCard staggerMs={60} className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Heading level={2}>Account Security &amp; Password</Heading>
                  <Text muted size="sm" className="mt-1">
                    Rotate your Placify account password. Applies immediately to local USN and email sign-ins.
                  </Text>
                </div>
                <KeyRound className="h-5 w-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
              </div>

              {passwordError && (
                <Alert tone="error" title="Password Update Failed" description={passwordError} />
              )}

              <form onSubmit={handleChangePassword} className="grid grid-cols-1 gap-4 sm:grid-cols-3 items-end">
                <Input
                  label="Current Password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
                <Input
                  label="New Password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <Input
                  label="Confirm New Password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                />
                <div className="sm:col-span-3 flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    isLoading={changePasswordMutation.isPending}
                  >
                    Update Password
                  </Button>
                </div>
              </form>
            </SurfaceCard>
          </div>
          )
        }
        deletionPanel={
          <SurfaceCard staggerMs={100} className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <Heading level={2}>Data Erasure & Retention Requests</Heading>
                <Text muted size="sm" className="mt-1">
                  {canReviewDeletions
                    ? 'Review pending DPDP and institutional data erasure requests across the university.'
                    : 'Request removal of non-mandatory placement records after graduation.'}
                </Text>
              </div>
              <Button
                variant="danger"
                size="sm"
                leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  setDeletionError(null);
                  setDeletionModalOpen(true);
                }}
              >
                Request Data Deletion
              </Button>
            </div>

            <DataTable
              caption="Privacy deletion requests"
              rows={deletionsQuery.data?.items ?? []}
              getRowKey={(row) => row.id}
              isLoading={deletionsQuery.isLoading}
              emptyTitle="No deletion requests submitted"
              emptyDescription="Submitted DPDP & institutional erasure requests and their review statuses appear here."
              columns={deletionColumns}
            />
          </SurfaceCard>
        }
      />

      <ModalDialog
        isOpen={deletionModalOpen}
        onClose={() => setDeletionModalOpen(false)}
        title="Submit Data Deletion Request"
        description="Your request will be reviewed by the university privacy compliance officer."
        footer={
          <>
            <Button variant="outline" onClick={() => setDeletionModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              isLoading={deletionMutation.isPending}
              onClick={handleSubmitDeletion}
            >
              Submit Request
            </Button>
          </>
        }
      >
        <Textarea
          label="Reason for Data Erasure"
          required
          value={deletionReason}
          onChange={(e) => setDeletionReason(e.target.value)}
          placeholder="Explain which records should be archived or purged..."
          error={deletionError ?? undefined}
        />
      </ModalDialog>
    </>
  );
}
