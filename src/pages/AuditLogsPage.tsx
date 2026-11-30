import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AuditLogRecord, PaginatedResponse } from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.ts';
import { apiRequest } from '../lib/api-client.ts';
import {
  DataTable,
  PaginationBar,
  SearchInput,
  UserRoleBadge,
  type DataColumn,
} from '../components/composites/index.ts';
import { Badge, Button, ErrorState, Select, SurfaceCard } from '../components/primitives/index.ts';
import { DataTableDirectoryTemplate } from '../components/templates/index.ts';

const ACTION_OPTIONS = [
  { value: 'all', label: 'All Governance Events' },
  { value: 'COLLEGE_LEDGER_SYNCED', label: 'College Ledger Synced' },
  { value: 'DISCREPANCY_RESOLVED', label: 'Discrepancy Resolved / Overridden' },
  { value: 'STUDENT_ACCEPTED_LEDGER_VALUE', label: 'Student Accepted Ledger Value' },
  { value: 'STUDENT_SUBMITTED_CORRECTION', label: 'Student Submitted Correction' },
  { value: 'HR_ROSTER_SIGNED_OFF', label: 'HR Roster Signed Off' },
  { value: 'HR_ROSTER_EXPORTED', label: 'Verified HR CSV Exported' },
  { value: 'DOCUMENT_OCR_ASSISTED', label: 'PII-Redacted OCR Assist' },
  { value: 'PLACEMENT_POLICY_UPDATED', label: 'Placement Policy Updated' },
  { value: 'POLICY_WAIVER_GRANTED', label: 'Policy Waiver Granted' },
  { value: 'POLICY_WAIVER_REVOKED', label: 'Policy Waiver Revoked' },
  { value: 'DRIVE_PUBLISHED', label: 'Drive Published' },
  { value: 'COMPANY_CREATED', label: 'Company Registered' },
  { value: 'COMPANY_UPDATED', label: 'Company Updated' },
  { value: 'APPLICATION_STAGE_UPDATED', label: 'Application Stage Updated' },
  { value: 'APPLICATIONS_BULK_UPDATED', label: 'Applications Bulk Updated' },
  { value: 'INTERVIEW_SCHEDULED', label: 'Interview Scheduled' },
  { value: 'INTERVIEWS_BULK_SCHEDULED', label: 'Interviews Bulk Scheduled' },
  { value: 'INTERVIEW_UPDATED', label: 'Interview Status Updated' },
  { value: 'OFFER_ISSUED', label: 'Offer Extended' },
  { value: 'OFFERS_BULK_ISSUED', label: 'Offers Bulk Issued' },
  { value: 'PORTFOLIO_VERIFICATION_UPDATED', label: 'Portfolio Verified' },
  { value: 'PORTFOLIO_BULK_VERIFIED', label: 'Portfolio Bulk Verified' },
  { value: 'STUDENTS_CSV_IMPORTED', label: 'Bulk CSV Imported' },
  { value: 'DELETION_REQUEST_REVIEWED', label: 'Privacy Deletion Reviewed' },
];

export function AuditLogsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 220);
  const [actionFilter, setActionFilter] = useState('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const actionParam = searchParams.get('action');
    if (
      actionParam === 'all' ||
      (actionParam && ACTION_OPTIONS.some((opt) => opt.value === actionParam))
    ) {
      setActionFilter(actionParam);
      setPage(1);
    }
    const searchParam = searchParams.get('search');
    if (searchParam !== null) {
      setSearch(searchParam);
      setPage(1);
    }
  }, [searchParams]);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: '15',
  });
  if (actionFilter !== 'all') {
    queryParams.set('action', actionFilter);
  }
  if (debouncedSearch.trim().length > 0) {
    queryParams.set('search', debouncedSearch.trim());
  }

  const auditQuery = useQuery({
    queryKey: ['audit-logs', page, actionFilter, debouncedSearch, user?.uid],
    queryFn: () =>
      apiRequest<PaginatedResponse<AuditLogRecord>>(`/api/audit-logs?${queryParams.toString()}`),
    enabled: can('audit:read'),
    placeholderData: keepPreviousData,
  });

  if (!can('audit:read')) {
    return (
      <ErrorState message="Access restricted to Placement Officers and University Administrators." />
    );
  }

  const columns: DataColumn<AuditLogRecord>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      sortable: true,
      sortValue: (row) => row.createdAt,
      mobilePriority: 'secondary',
      render: (row) => (
        <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)] whitespace-nowrap">
          {format(new Date(row.createdAt), 'dd MMM yyyy · HH:mm:ss')}
        </span>
      ),
    },
    {
      key: 'actorName',
      header: 'Actor & Scope',
      sortable: true,
      sortValue: (row) => row.actorName,
      mobilePriority: 'primary',
      render: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-[var(--foreground)]">{row.actorName}</span>
            <UserRoleBadge role={row.actorRole} />
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            {row.actorDepartment ? `Scope: ${row.actorDepartment}` : row.actorEmail}
          </p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      sortable: true,
      sortValue: (row) => row.action,
      mobilePriority: 'primary',
      render: (row) => (
        <div className="space-y-0.5">
          <Badge tone="neutral" label={row.action} />
          <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
            {row.entityType}
            {row.entityId ? ` #${row.entityId}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'summary',
      header: 'Governance Summary',
      mobilePriority: 'primary',
      render: (row) => (
        <div className="space-y-1.5 max-w-xl">
          <p className="text-sm text-[var(--foreground)] leading-snug">{row.summary}</p>
          {row.metadata && Object.keys(row.metadata).length > 0 && (
            <details className="text-xs text-[var(--muted-foreground)]">
              <summary className="cursor-pointer font-mono text-[11px] font-medium text-[var(--primary)] hover:underline">
                View structured audit metadata
              </summary>
              <pre className="mt-1.5 overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] p-2 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
                {JSON.stringify(row.metadata, null, 2)}
              </pre>
            </details>
          )}
        </div>
      ),
    },
  ];

  return (
    <DataTableDirectoryTemplate
      hideHeader={embedded}
      eyebrow="Compliance Trail"
      title="Audit Ledger"
      subtitle={
        user?.assignedDepartment
          ? `Append-only governance log scoped to ${user.assignedDepartment} coordinator actions.`
          : 'Immutable institutional ledger tracking every placement review, verification, drive, and data export.'
      }
      headerAction={
        <div className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
          Append-Only Compliance Trail
        </div>
      }
      toolbar={
        <SurfaceCard staggerMs={40} padding="sm">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
            <div className="md:col-span-8">
              <SearchInput
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                label="Search audit ledger"
                placeholder="Search actor name, email, event summary, or entity ID..."
              />
            </div>
            <div className="md:col-span-4">
              <Select
                label="Action Type"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
                options={ACTION_OPTIONS}
              />
            </div>
          </div>
          {(search || actionFilter !== 'all') && (
            <div className="mt-3 flex items-center justify-end border-t border-[var(--border)] pt-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setActionFilter('all');
                  setPage(1);
                  const next = new URLSearchParams(searchParams);
                  next.delete('search');
                  next.delete('action');
                  setSearchParams(next, { replace: true });
                }}
              >
                Reset Filters
              </Button>
            </div>
          )}
        </SurfaceCard>
      }
      table={
        auditQuery.isError ? (
          <ErrorState
            message={
              auditQuery.error instanceof Error
                ? auditQuery.error.message
                : 'Unable to load compliance audit trail'
            }
            onRetry={() => void auditQuery.refetch()}
          />
        ) : (
          <DataTable
            caption="Append-only placement governance audit ledger"
            rows={auditQuery.data?.items ?? []}
            columns={columns}
            getRowKey={(row) => row.id}
            isLoading={auditQuery.isLoading}
            emptyTitle="No audit events found"
            emptyDescription="Staff verifications, interview schedules, company updates, and exports will be recorded here."
          />
        )
      }
      pagination={
        auditQuery.data ? (
          <PaginationBar
            page={auditQuery.data.page}
            totalPages={auditQuery.data.totalPages}
            totalItems={auditQuery.data.total}
            onPageChange={setPage}
          />
        ) : undefined
      }
    />
  );
}
