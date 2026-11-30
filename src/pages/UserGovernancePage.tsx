import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  CheckCircle2,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ACCOUNT_STATUSES,
  CAMPUS_DEPARTMENTS,
  USER_ROLES,
  type AccountStatus,
  type AdminUserRecord,
  type UpdateUserGovernanceInput,
  type UserRole,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import {
  formatCleanDesignation,
  formatCleanStaffTitle,
} from '../lib/format-provenance.ts';
import {
  HubTabBar,
  KpiMetricTile,
  ModalDialog,
  ROLE_LABELS,
  SearchInput,
  useToast,
} from '../components/composites/index.ts';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
  Textarea,
  type SemanticTone,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

const ACCOUNT_STATUS_META: Readonly<
  Record<AccountStatus, { label: string; tone: SemanticTone }>
> = {
  active: { label: 'Active', tone: 'success' },
  pending_approval: { label: 'Pending Approval', tone: 'warning' },
  suspended: { label: 'Suspended', tone: 'error' },
  rejected: { label: 'Declined', tone: 'neutral' },
};

export function UserGovernancePage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const statusParam = searchParams.get('status');
    if (
      statusParam === 'all' ||
      (statusParam && (ACCOUNT_STATUSES as readonly string[]).includes(statusParam))
    ) {
      setStatusFilter(statusParam as 'all' | AccountStatus);
    }
    const roleParam = searchParams.get('role');
    if (
      roleParam === 'all' ||
      (roleParam && (USER_ROLES as readonly string[]).includes(roleParam))
    ) {
      setRoleFilter(roleParam as 'all' | UserRole);
    }
    const searchParam = searchParams.get('search');
    if (searchParam !== null) {
      setSearch(searchParam);
    }
  }, [searchParams]);

  const [rejectTarget, setRejectTarget] = useState<AdminUserRecord | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [scopeTarget, setScopeTarget] = useState<AdminUserRecord | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('staff');
  const [editDept, setEditDept] = useState<string>('');
  const [editStaffTitle, setEditStaffTitle] = useState<string>('');

  const [resetTarget, setResetTarget] = useState<AdminUserRecord | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiRequest<{ items: AdminUserRecord[] }>('/api/admin/users'),
    enabled: user?.role === 'admin',
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateUserGovernanceInput }) =>
      apiRequest<AdminUserRecord>(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: async (updated, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setRejectTarget(null);
      setRejectionReason('');
      setScopeTarget(null);
      setResetTarget(null);
      setTempPassword('');
      setResetError(null);

      const actionLabel = variables.payload.resetPassword
        ? `Temporary password issued for ${updated.fullName}.`
        : `Updated ${updated.fullName} (${ACCOUNT_STATUS_META[updated.accountStatus].label}).`;

      pushToast({
        tone: 'success',
        title: 'User Governance Updated',
        description: actionLabel,
      });
    },
    onError: (err: unknown) => {
      pushToast({
        tone: 'error',
        title: 'Governance Action Failed',
        description: err instanceof Error ? err.message : 'Unable to update user record',
      });
    },
  });

  const users = usersQuery.data?.items ?? [];

  const stats = useMemo(() => {
    return {
      pending: users.filter((u) => u.accountStatus === 'pending_approval').length,
      active: users.filter((u) => u.accountStatus === 'active').length,
      staff: users.filter((u) => u.role === 'staff' && u.accountStatus === 'active').length,
      restricted: users.filter(
        (u) => u.accountStatus === 'suspended' || u.accountStatus === 'rejected',
      ).length,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((item) => {
      if (statusFilter !== 'all' && item.accountStatus !== statusFilter) return false;
      if (roleFilter !== 'all' && item.role !== roleFilter) return false;
      if (!q) return true;
      return (
        item.fullName.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        (item.companyName ?? '').toLowerCase().includes(q) ||
        (item.assignedDepartment ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, statusFilter, roleFilter, search]);

  if (user?.role !== 'admin') {
    return (
      <ErrorState
        title="Administrator Access Required"
        message="Only Placement Deans / University Administrators can manage user approvals and account governance."
      />
    );
  }

  if (usersQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (usersQuery.isError) {
    return (
      <ErrorState
        message={
          usersQuery.error instanceof Error
            ? usersQuery.error.message
            : 'Unable to load user directory'
        }
        onRetry={() => void usersQuery.refetch()}
      />
    );
  }

  const openScopeModal = (target: AdminUserRecord) => {
    setScopeTarget(target);
    setEditRole(target.role);
    setEditDept(target.assignedDepartment ?? '');
    setEditStaffTitle(target.staffTitle ?? '');
  };

  const handlePasswordResetSubmit = () => {
    setResetError(null);
    if (tempPassword.trim().length < 8) {
      setResetError('Temporary password must be at least 8 characters');
      return;
    }
    if (!resetTarget) return;
    updateUserMutation.mutate({
      id: resetTarget.id,
      payload: { resetPassword: tempPassword.trim() },
    });
  };

  return (
    <div className="space-y-6">
      {!embedded && (
        <PageHeader
          eyebrow="Access Governance"
          title="User Governance & Account Approvals"
          subtitle="Verify Staff and Recruiter registration requests, assign department scopes, suspend compromised accounts, and issue temporary passwords."
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricTile
          tilt
          staggerMs={0}
          label="Pending Approvals"
          value={stats.pending}
          context={stats.pending > 0 ? 'Awaiting Dean review' : 'Queue cleared'}
          icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setStatusFilter('pending_approval');
            setRoleFilter('all');
          }}
        />
        <KpiMetricTile
          tilt
          staggerMs={70}
          label="Active Accounts"
          value={stats.active}
          context="Verified workspace access"
          icon={<UserCheck className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setStatusFilter('active');
            setRoleFilter('all');
          }}
        />
        <KpiMetricTile
          tilt
          staggerMs={140}
          label="Active Placement Staff"
          value={stats.staff}
          context="Officers & Dept Coordinators"
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setStatusFilter('active');
            setRoleFilter('staff');
          }}
        />
        <KpiMetricTile
          tilt
          staggerMs={210}
          label="Suspended / Declined"
          value={stats.restricted}
          context="Blocked from login"
          icon={<UserX className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setStatusFilter('suspended');
            setRoleFilter('all');
          }}
        />
      </div>

      {stats.pending > 0 && statusFilter !== 'pending_approval' && (
        <Alert
          tone="warning"
          title={`${stats.pending} registration request(s) awaiting review`}
          description="Pending Staff and Recruiter signups cannot sign in until verified and activated here."
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => setStatusFilter('pending_approval')}
            >
              Show Pending Queue
            </Button>
          }
        />
      )}

      {/* Filter Bar */}
      <SurfaceCard staggerMs={60} padding="sm" className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <HubTabBar
              ariaLabel="Filter users by account status"
              size="sm"
              activeId={statusFilter}
              onChange={setStatusFilter}
              tabs={(['all', ...ACCOUNT_STATUSES] as const).map((status) => ({
                id: status,
                label: status === 'all' ? 'All Statuses' : ACCOUNT_STATUS_META[status].label,
              }))}
            />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="w-full sm:w-44">
              <Select
                label="Role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                options={[
                  { value: 'all', label: 'All Roles' },
                  ...USER_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
                ]}
              />
            </div>
            <div className="w-full sm:w-64">
              <SearchInput
                label="Search accounts"
                value={search}
                onChange={setSearch}
                placeholder="Name, email, company, dept..."
              />
            </div>
            {(statusFilter !== 'all' || roleFilter !== 'all' || search) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStatusFilter('all');
                  setRoleFilter('all');
                  setSearch('');
                  const next = new URLSearchParams(searchParams);
                  next.delete('status');
                  next.delete('role');
                  next.delete('search');
                  setSearchParams(next, { replace: true });
                }}
              >
                Reset
              </Button>
            )}
          </div>
        </div>
      </SurfaceCard>

      {/* Directory Table */}
      {filteredUsers.length === 0 ? (
        <EmptyState
          title="No Matching User Accounts"
          description="Adjust status, role, or search filters to view accounts."
        />
      ) : (
        <SurfaceCard staggerMs={90} padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                <tr>
                  <th className="px-4 py-3">Account Holder</th>
                  <th className="px-4 py-3">Role &amp; Affiliation</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3 text-right">Governance Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredUsers.map((record) => {
                  const isSelf = record.id === user.id;
                  const meta = ACCOUNT_STATUS_META[record.accountStatus];
                  return (
                    <tr
                      key={record.id}
                      className="hover:bg-[var(--surface-muted)]/50 transition-colors"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <p className="text-sm font-semibold text-[var(--foreground)]">
                          {record.fullName}
                        </p>
                        <p className="font-mono text-xs text-[var(--muted-foreground)]">
                          {record.email}
                        </p>
                        {record.rejectionReason && (
                          <p className="mt-1 text-[11px] text-[var(--error)]">
                            Note: {record.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top space-y-1">
                        <p className="font-medium text-[var(--foreground)]">
                          {ROLE_LABELS[record.role]}
                        </p>
                        <p className="text-[11px] text-[var(--muted-foreground)]">
                          {record.companyName
                            ? `${record.companyName}${
                                record.designation
                                  ? ` · ${formatCleanDesignation(record.designation, record.companyName)}`
                                  : ''
                              }`
                            : record.staffTitle
                              ? `${formatCleanStaffTitle(record.staffTitle, ROLE_LABELS[record.role])}${
                                  record.assignedDepartment ? ` · ${record.assignedDepartment}` : ''
                                }`
                              : record.assignedDepartment
                                ? `Scope: ${record.assignedDepartment}`
                                : 'Campus-wide scope'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top space-y-1">
                        <Badge tone={meta.tone} label={meta.label} />
                        {record.reviewedByName && (
                          <p className="text-[11px] text-[var(--muted-foreground)]">
                            By {record.reviewedByName}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
                        {format(new Date(record.createdAt), 'dd MMM yyyy')}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {record.accountStatus === 'pending_approval' && (
                            <>
                              <Button
                                size="sm"
                                variant="primary"
                                isLoading={updateUserMutation.isPending}
                                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() =>
                                  updateUserMutation.mutate({
                                    id: record.id,
                                    payload: { accountStatus: 'active' },
                                  })
                                }
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => {
                                  setRejectTarget(record);
                                  setRejectionReason('');
                                }}
                              >
                                Decline
                              </Button>
                            </>
                          )}

                          {record.accountStatus === 'active' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isSelf}
                              disabledReason="You cannot suspend your own active administrator account"
                              onClick={() =>
                                updateUserMutation.mutate({
                                  id: record.id,
                                  payload: {
                                    accountStatus: 'suspended',
                                    rejectionReason: 'Suspended by Placement Dean',
                                  },
                                })
                              }
                            >
                              Suspend
                            </Button>
                          )}

                          {(record.accountStatus === 'suspended' ||
                            record.accountStatus === 'rejected') && (
                            <Button
                              size="sm"
                              variant="outline"
                              leftIcon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() =>
                                updateUserMutation.mutate({
                                  id: record.id,
                                  payload: { accountStatus: 'active', rejectionReason: null },
                                })
                              }
                            >
                              Reactivate
                            </Button>
                          )}

                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => openScopeModal(record)}
                          >
                            Role &amp; Scope
                          </Button>

                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={() => {
                              setResetTarget(record);
                              setTempPassword('');
                              setResetError(null);
                            }}
                          >
                            Reset Password
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}

      {/* Decline Modal */}
      <ModalDialog
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Decline Account Request"
        description={
          rejectTarget
            ? `Reject workspace registration for ${rejectTarget.fullName} (${rejectTarget.email}).`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              isLoading={updateUserMutation.isPending}
              onClick={() =>
                rejectTarget &&
                updateUserMutation.mutate({
                  id: rejectTarget.id,
                  payload: {
                    accountStatus: 'rejected',
                    rejectionReason:
                      rejectionReason.trim() || 'Institutional affiliation could not be verified.',
                  },
                })
              }
            >
              Decline Request
            </Button>
          </>
        }
      >
        <Textarea
          label="Reason for Declining (Optional)"
          rows={3}
          value={rejectionReason}
          onChange={(e) => setRejectionReason(e.target.value)}
          placeholder="e.g. Corporate domain not listed in approved campus recruiting partners."
        />
      </ModalDialog>

      {/* Role & Scope Modal */}
      <ModalDialog
        isOpen={Boolean(scopeTarget)}
        onClose={() => setScopeTarget(null)}
        title="Edit Role & Department Scope"
        description={
          scopeTarget
            ? `Configure role permissions and department scoping for ${scopeTarget.fullName}.`
            : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setScopeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={updateUserMutation.isPending}
              onClick={() =>
                scopeTarget &&
                updateUserMutation.mutate({
                  id: scopeTarget.id,
                  payload: {
                    role: editRole,
                    assignedDepartment: editDept ? editDept : null,
                    staffTitle: editStaffTitle.trim() ? editStaffTitle.trim() : null,
                  },
                })
              }
            >
              Save Governance Changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Workspace Role"
            disabled={scopeTarget?.id === user.id}
            value={editRole}
            onChange={(e) => setEditRole(e.target.value as UserRole)}
            options={USER_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
          />
          <Select
            label="Assigned Department Scope (Staff Coordinators)"
            value={editDept}
            onChange={(e) => setEditDept(e.target.value)}
            options={[
              { value: '', label: 'All Departments (Unrestricted Campus Scope)' },
              ...CAMPUS_DEPARTMENTS.map((dept) => ({ value: dept, label: dept })),
            ]}
          />
          <Input
            label="Official Designation / Staff Title"
            value={editStaffTitle}
            onChange={(e) => setEditStaffTitle(e.target.value)}
            placeholder="e.g. CSE Department Placement Coordinator"
          />
        </div>
      </ModalDialog>

      {/* Reset Password Modal */}
      <ModalDialog
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Issue Temporary Password"
        description={
          resetTarget
            ? `Set a new temporary sign-in password for ${resetTarget.fullName} (${resetTarget.email}).`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={updateUserMutation.isPending}
              onClick={handlePasswordResetSubmit}
            >
              Issue Password
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {resetError && <Alert tone="error" title="Invalid Password" description={resetError} />}
          <Input
            label="Temporary Password"
            type="password"
            required
            value={tempPassword}
            onChange={(e) => setTempPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            hint="Share this temporary password securely with the user; they can change it anytime from the sidebar."
          />
        </div>
      </ModalDialog>
    </div>
  );
}
