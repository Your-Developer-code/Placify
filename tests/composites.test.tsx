import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import {
  AreaLineTrendChart,
  ChartTableCard,
  ConfirmationModal,
  ConsentTogglePanel,
  DataExportCard,
  DataTable,
  DonutBreakdownChart,
  DropdownMenu,
  ErrorBoundary,
  FilterToolbar,
  FunnelFlowChart,
  HorizontalBarChart,
  HubTabBar,
  KpiMetricTile,
  ModalDialog,
  NotificationBellPopover,
  PaginationBar,
  RangeDumbbellChart,
  SlideOverDrawer,
  StatusBadge,
  ToastProvider,
  UserAvatarMenu,
  UserRoleBadge,
  VerificationBadge,
  VerticalBarChart,
} from '../src/components/composites/index.ts';
import { PlacifyLogo } from '../src/components/primitives/index.ts';
import { HiringSkyline3D } from '../src/components/spatial/index.ts';
import { AuthProvider } from '../src/contexts/AuthContext.tsx';
import { LiveAnnouncerProvider } from '../src/contexts/LiveAnnouncerContext.tsx';
import { PlatformProvider } from '../src/contexts/PlatformContext.tsx';
import { LoginPage } from '../src/pages/AuthPages.tsx';

interface RowItem {
  id: number;
  company: string;
  packageInr: number;
}

describe('Placify Composites Accessibility & Behavior', () => {
  it('sorts DataTable columns, handles loading/empty states, and triggers row clicks', () => {
    const onRowClick = vi.fn();
    const rows: RowItem[] = [
      { id: 1, company: 'Razorpay', packageInr: 2150000 },
      { id: 2, company: 'Zoho Corp', packageInr: 1400000 },
    ];

    const { rerender } = render(
      <DataTable
        caption="Drives"
        rows={rows}
        getRowKey={(r) => r.id}
        onRowClick={onRowClick}
        columns={[
          {
            key: 'company',
            header: 'Company',
            sortable: true,
            sortValue: (r) => r.company,
            render: (r) => r.company,
          },
          {
            key: 'pkg',
            header: 'Package',
            align: 'right',
            sortable: true,
            sortValue: (r) => r.packageInr,
            render: (r) => r.packageInr,
          },
        ]}
      />,
    );

    const sortBtn = screen.getByRole('button', { name: 'Company' });
    fireEvent.click(sortBtn);
    expect(sortBtn.closest('th')).toHaveAttribute('aria-sort', 'ascending');

    fireEvent.click(sortBtn);
    expect(sortBtn.closest('th')).toHaveAttribute('aria-sort', 'descending');

    const cell = screen.getAllByText('Razorpay')[0];
    if (cell) fireEvent.click(cell);
    expect(onRowClick).toHaveBeenCalled();

    rerender(
      <DataTable
        caption="Drives"
        rows={[]}
        isLoading={true}
        getRowKey={(r: RowItem) => r.id}
        columns={[]}
      />,
    );

    rerender(
      <DataTable
        caption="Drives"
        rows={[]}
        isLoading={false}
        emptyTitle="No rows"
        getRowKey={(r: RowItem) => r.id}
        columns={[]}
      />,
    );
    expect(screen.getByText('No rows')).toBeInTheDocument();
  });

  it('supports ModalDialog, SlideOverDrawer, ConfirmationModal, and DropdownMenu', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    const onMenuAction = vi.fn();

    render(
      <div>
        <ModalDialog isOpen={true} onClose={onClose} title="Confirm Action" description="Details" footer={<button type="button">OK</button>}>
          <p>Dialog body</p>
        </ModalDialog>
        <SlideOverDrawer isOpen={true} onClose={onClose} title="Drawer Title" subtitle="Sub" footer={<button type="button">Save</button>}>
          <p>Drawer body</p>
        </SlideOverDrawer>
        <ConfirmationModal
          isOpen={true}
          onClose={onClose}
          onConfirm={onConfirm}
          title="Delete Item"
          message="Confirm deletion"
          tone="danger"
        />
        <DropdownMenu
          triggerLabel="More Actions"
          items={[
            { id: 'edit', label: 'Edit Item', onSelect: onMenuAction },
            { id: 'del', label: 'Delete', destructive: true, onSelect: onMenuAction },
          ]}
        />
      </div>,
    );

    expect(screen.getAllByRole('dialog')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onConfirm).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'More Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit Item' }));
    expect(onMenuAction).toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('renders red unread dot on NotificationBellPopover and opens top-corner notification list', () => {
    const onMarkRead = vi.fn();
    const onMarkAllRead = vi.fn();
    const onNavigate = vi.fn();

    const { rerender } = render(
      <NotificationBellPopover
        isUpdating={false}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
        onNavigate={onNavigate}
        items={[
          {
            id: 10,
            userId: 1,
            category: 'offer',
            title: 'Offer Ready: Razorpay',
            message: 'Please review your offer.',
            actionUrl: '/offers',
            readAt: null,
            createdAt: '2026-11-16T09:00:00.000Z',
          },
        ]}
      />,
    );

    const bell = screen.getByRole('button', { name: 'Notifications (1 unread)' });
    expect(screen.getByTestId('unread-notification-dot')).toBeInTheDocument();

    fireEvent.click(bell);
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByText('Offer Ready: Razorpay')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    expect(onMarkAllRead).toHaveBeenCalled();

    fireEvent.click(screen.getByText('Offer Ready: Razorpay'));
    expect(onMarkRead).toHaveBeenCalledWith(10);
    expect(onNavigate).toHaveBeenCalledWith('/offers');

    rerender(
      <NotificationBellPopover
        isUpdating={false}
        onMarkRead={onMarkRead}
        onMarkAllRead={onMarkAllRead}
        items={[
          {
            id: 10,
            userId: 1,
            category: 'offer',
            title: 'Offer Ready: Razorpay',
            message: 'Please review your offer.',
            actionUrl: '/offers',
            readAt: '2026-11-16T10:00:00.000Z',
            createdAt: '2026-11-16T09:00:00.000Z',
          },
        ]}
      />,
    );

    expect(screen.queryByTestId('unread-notification-dot')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notifications (all read)' })).toBeInTheDocument();
  });

  it('supports VerificationBadge, UserRoleBadge, FilterToolbar, KpiMetricTile, Consent, Export, and UserAvatarMenu', () => {
    const onSearch = vi.fn();
    const onStatusFilter = vi.fn();
    const onPageChange = vi.fn();
    const onSaveConsent = vi.fn();
    const onExport = vi.fn();
    const onSignIn = vi.fn();
    const onLogout = vi.fn();

    const { rerender } = render(
      <div>
        <KpiMetricTile label="Placement Rate" value="92%" context="Graduating cohort" />
        <UserRoleBadge role="recruiter" />
        <VerificationBadge status="verified" />
        <VerificationBadge status="pending" />
        <FilterToolbar
          search="Razorpay"
          onSearchChange={onSearch}
          statusFilter="all"
          onStatusFilterChange={onStatusFilter}
          statusOptions={[
            { value: 'all', label: 'All' },
            { value: 'open', label: 'Open' },
          ]}
        />
        <PaginationBar page={1} totalPages={2} totalItems={12} onPageChange={onPageChange} />
        <StatusBadge status="offer_extended" />
        <StatusBadge status="pending" kind="offer" />
        <StatusBadge status="confirmed" kind="interview" />
        <ConsentTogglePanel
          isSaving={false}
          onSave={onSaveConsent}
          consent={{
            analyticsOptIn: true,
            employerSharingOptIn: true,
            communicationsOptIn: true,
            aiProcessingOptIn: true,
            policyVersion: '2026.1',
            updatedAt: '2026-11-16T09:00:00.000Z',
          }}
        />
        <DataExportCard isExporting={false} onExport={onExport} />
        <UserAvatarMenu
          user={null}
          isBusy={false}
          onSignIn={onSignIn}
          onLogout={onLogout}
        />
      </div>,
    );

    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Company Recruiter')).toBeInTheDocument();
    expect(screen.getByText('Verified by Placement Cell')).toBeInTheDocument();
    expect(screen.getByText('Pending College Review')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onSearch).toHaveBeenCalledWith('');

    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(onStatusFilter).toHaveBeenCalledWith('open');

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(onExport).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(onSignIn).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('switch', { name: 'Employer Profile Visibility' }));
    expect(onSaveConsent).toHaveBeenCalled();

    rerender(
      <UserAvatarMenu
        user={{
          id: 1,
          uid: 'u1',
          email: '01fe23bcs001@kletech.ac.in',
          fullName: 'Ananya Sharma',
          role: 'student',
          avatarUrl: null,
        }}
        isBusy={false}
        onSignIn={onSignIn}
        onLogout={onLogout}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    expect(onLogout).toHaveBeenCalled();
  });

  it('catches rendering errors and supports retry recovery in ErrorBoundary', () => {
    let shouldThrow = true;
    const Flaky = () => {
      if (shouldThrow) {
        throw new Error('Synthetic render failure');
      }
      return <div>Recovered</div>;
    };
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>,
    );

    expect(screen.getByText('We encountered a display interruption')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Report Issue' }));
    expect(screen.getByRole('button', { name: 'Issue Reported' })).toBeDisabled();

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry View' }));
    expect(screen.getByText('Recovered')).toBeInTheDocument();
    consoleSpy.mockRestore();
  });

  it('renders PlacifyLogo and switches ChartTableCard interactively between Chart and Table modes', () => {
    const sampleRows: RowItem[] = [
      { id: 1, company: 'Razorpay', packageInr: 2150000 },
      { id: 2, company: 'Zoho Corp', packageInr: 1400000 },
    ];

    render(
      <div>
        <PlacifyLogo size="md" />
        <ChartTableCard
          title="Department Outcomes"
          subtitle="Interactive visualization"
          rows={sampleRows}
          getRowKey={(r) => r.id}
          tableCaption="Department Outcomes Table"
          columns={[
            {
              key: 'company',
              header: 'Company',
              sortable: true,
              sortValue: (r) => r.company,
              render: (r) => r.company,
            },
            {
              key: 'pkg',
              header: 'CTC',
              align: 'right',
              sortable: true,
              sortValue: (r) => r.packageInr,
              render: (r) => r.packageInr,
            },
          ]}
          renderChart={() => (
            <div className="space-y-4">
              <HorizontalBarChart
                ariaLabel="Horizontal CTC bars"
                items={sampleRows.map((r) => ({
                  id: String(r.id),
                  label: r.company,
                  value: r.packageInr,
                }))}
              />
              <VerticalBarChart
                ariaLabel="Vertical CTC columns"
                primaryLabel="CTC"
                items={sampleRows.map((r) => ({
                  id: String(r.id),
                  label: r.company,
                  value: r.packageInr,
                }))}
              />
              <DonutBreakdownChart
                ariaLabel="Offer share donut"
                centerLabel="Total"
                centerValue={2}
                slices={[
                  { id: '1', label: 'Razorpay', value: 1, color: 'var(--primary)' },
                  { id: '2', label: 'Zoho Corp', value: 1, color: 'var(--success)' },
                ]}
              />
            </div>
          )}
        />
      </div>,
    );

    const emblemImg = screen.getByAltText('Placify emblem');
    expect(emblemImg).toHaveAttribute('src', '/placify-emblem.png');
    expect(screen.getByText('Placify')).toBeInTheDocument();
    fireEvent.error(emblemImg);
    expect(screen.getByText('P')).toBeInTheDocument();

    const chartBtn = screen.getByRole('button', { name: 'Chart' });
    const tableBtn = screen.getByRole('button', { name: 'Table' });
    expect(chartBtn).toHaveAttribute('aria-pressed', 'true');
    expect(tableBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('region', { name: 'Horizontal CTC bars' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Vertical CTC columns' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Offer share donut' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    fireEvent.click(tableBtn);
    expect(chartBtn).toHaveAttribute('aria-pressed', 'false');
    expect(tableBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('table')).toBeInTheDocument();

    fireEvent.click(chartBtn);
    expect(screen.getByRole('region', { name: 'Horizontal CTC bars' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('supports AreaLineTrendChart, RangeDumbbellChart, FunnelFlowChart, and HiringSkyline3D interactivity', () => {
    render(
      <div>
        <AreaLineTrendChart
          ariaLabel="Yearly CTC trajectory"
          primaryLabel="Avg CTC"
          secondaryLabel="Peak CTC"
          formatValue={(v) => `₹${v}L`}
          points={[
            {
              id: '2024',
              label: 'Batch 2024',
              shortLabel: '2024',
              primaryValue: 11.4,
              secondaryValue: 32,
              primaryLabel: '₹11.4L',
              secondaryLabel: '₹32.0L',
              meta: '120 hires',
            },
            {
              id: '2025',
              label: 'Batch 2025',
              shortLabel: '2025',
              primaryValue: 13.8,
              secondaryValue: 44,
              primaryLabel: '₹13.8L',
              secondaryLabel: '₹44.0L',
              meta: '148 hires',
            },
          ]}
        />
        <RangeDumbbellChart
          ariaLabel="Company CTC spreads"
          minSeriesLabel="Base CTC"
          maxSeriesLabel="Max CTC"
          formatValue={(v) => `₹${v}L`}
          items={[
            {
              id: 'razorpay',
              label: 'Razorpay',
              minValue: 18,
              maxValue: 28,
              minLabel: '₹18.0L',
              maxLabel: '₹28.0L',
              meta: 'Min 7.50 CGPA',
            },
          ]}
        />
        <FunnelFlowChart
          ariaLabel="Cohort selection funnel"
          rows={[
            {
              id: 'razorpay',
              label: 'Razorpay',
              applicants: 40,
              inProgress: 12,
              offers: 5,
              accepted: 4,
              rejected: 8,
              conversionRatePercent: 12.5,
            },
          ]}
        />
        <HiringSkyline3D
          ariaLabel="3D pipeline skyline"
          items={[
            { id: 'applied', label: 'Submitted', count: 24 },
            { id: 'offered', label: 'Offered', count: 6 },
          ]}
        />
      </div>,
    );

    expect(screen.getByRole('region', { name: 'Yearly CTC trajectory' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Company CTC spreads' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Cohort selection funnel' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '3D pipeline skyline' })).toBeInTheDocument();

    const avgToggle = screen.getByRole('button', { name: 'Avg CTC' });
    expect(avgToggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(avgToggle);
    expect(avgToggle).toHaveAttribute('aria-pressed', 'false');

    const rejectedToggle = screen.getByRole('button', { name: 'Rejected' });
    expect(rejectedToggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(rejectedToggle);
    expect(rejectedToggle).toHaveAttribute('aria-pressed', 'true');

    const col = screen.getByRole('img', { name: 'Submitted: 24 (80%)' });
    fireEvent.focus(col);
    expect(screen.getByText('Submitted: 24 (80%)')).toBeInTheDocument();
  });

  it('always displays fictional @demo.placify.local quick-login directory and prefills login inputs on click', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/api/platform/public')) {
        return new Response(
          JSON.stringify({
            enableGuidanceBot: true,
            enableStudentSelfSignup: true,
            enableRecruiterInvites: true,
            maintenanceBanner: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/health')) {
        return new Response(
          JSON.stringify({ auth: { localPasswordEnabled: true, googleSignInConfigured: false } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    try {
      const qc = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <LiveAnnouncerProvider>
              <ToastProvider>
                <AuthProvider>
                  <PlatformProvider>
                    <LoginPage />
                  </PlatformProvider>
                </AuthProvider>
              </ToastProvider>
            </LiveAnnouncerProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText('Directory Accounts (Click to Prefill Login Form)')).toBeInTheDocument();
      });

      expect(screen.getByText('Aarav Deshmukh')).toBeInTheDocument();
      expect(screen.getByText('Neha Sharma')).toBeInTheDocument();
      expect(screen.getByText('Kavita Hegde')).toBeInTheDocument();
      expect(screen.getByText('Prof. Suresh Kamath')).toBeInTheDocument();
      expect(screen.getByText('Dr. Arvind Deshpande')).toBeInTheDocument();
      expect(screen.getByText('Vikram Nair')).toBeInTheDocument();
      expect(screen.getByText('Meera Kulkarni')).toBeInTheDocument();
      expect(screen.getByText('Rohan Joshi')).toBeInTheDocument();

      fireEvent.click(screen.getByText('Dr. Arvind Deshpande'));
      const identifierInput = screen.getByLabelText(/Synthetic USN or Email/i) as HTMLInputElement;
      const passwordInput = screen.getByLabelText(/Password/i) as HTMLInputElement;
      expect(identifierInput.value).toBe('arvind.deshpande@demo.placify.local');
      expect(passwordInput.value).toBe('Admin@2027');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('supports HubTabBar selection, counts, and WAI-ARIA keyboard navigation', () => {
    const onChange = vi.fn();

    render(
      <HubTabBar
        ariaLabel="Workspace sections"
        activeId="ledger"
        onChange={onChange}
        tabs={[
          { id: 'ledger', label: 'Academic Ledger', count: 4 },
          { id: 'disabled', label: 'Locked', disabled: true },
          { id: 'claims', label: 'Portfolio Claims', count: 2 },
          { id: 'roadmap', label: 'Roadmap Proofs', count: 1 },
        ]}
      />,
    );

    const tablist = screen.getByRole('tablist', { name: 'Workspace sections' });
    expect(tablist).toBeInTheDocument();

    const ledgerTab = screen.getByRole('tab', { name: /Academic Ledger/ });
    const claimsTab = screen.getByRole('tab', { name: /Portfolio Claims/ });
    const roadmapTab = screen.getByRole('tab', { name: /Roadmap Proofs/ });

    expect(ledgerTab).toHaveAttribute('aria-selected', 'true');
    expect(ledgerTab).toHaveAttribute('tabindex', '0');
    expect(claimsTab).toHaveAttribute('aria-selected', 'false');
    expect(claimsTab).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText('(4)')).toBeInTheDocument();

    // ArrowRight skips disabled tab and moves to Portfolio Claims
    fireEvent.keyDown(ledgerTab, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('claims');

    // End jumps to last enabled tab
    fireEvent.keyDown(claimsTab, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('roadmap');

    // Home jumps back to first enabled tab
    fireEvent.keyDown(roadmapTab, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('ledger');

    // ArrowLeft from first wraps around to last enabled tab
    fireEvent.keyDown(ledgerTab, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('roadmap');

    // Click triggers onChange
    fireEvent.click(claimsTab);
    expect(onChange).toHaveBeenLastCalledWith('claims');
  });
});
