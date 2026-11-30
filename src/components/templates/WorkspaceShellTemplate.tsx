import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LogIn,
  Menu,
  MessageSquarePlus,
  Monitor,
  Moon,
  MoreHorizontal,
  Search,
  Shield,
  Sliders,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  changePasswordSchema,
  isCampusPlacementOfficer,
  type NotificationRecord,
  type UserRole,
} from '../../contracts/index.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { useDriveStream } from '../../hooks/useDriveStream.ts';
import { apiRequest } from '../../lib/api-client.ts';
import { cn } from '../../lib/cn.ts';
import { formatCleanStaffTitle } from '../../lib/format-provenance.ts';
import {
  Breadcrumbs,
  CommandPalette,
  ModalDialog,
  NotificationBellPopover,
  ROLE_LABELS,
  UserAvatarMenu,
  UserRoleBadge,
  useToast,
  type BreadcrumbItem,
} from '../composites/index.ts';
import { Alert, Button, IconButton, Input, PlacifyLogo, SkipLink } from '../primitives/index.ts';
import { SpatialAtmosphere } from '../spatial/index.ts';

interface NavEntry {
  to: string;
  label: string;
  mobileLabel?: string;
  labelByRole?: Partial<Record<UserRole, string>>;
  placementOfficerLabel?: string;
  icon: ReactNode;
  roles?: readonly UserRole[];
  allowPlacementOfficer?: boolean;
  publicOnly?: boolean;
}

const NAV_ENTRIES: readonly NavEntry[] = [
  {
    to: '/',
    label: 'Overview',
    mobileLabel: 'Home',
    icon: <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />,
  },
  {
    to: '/drives',
    label: 'Drives',
    mobileLabel: 'Drives',
    labelByRole: {
      student: 'Drives',
      recruiter: 'My Drives',
      staff: 'Campus Drives',
      admin: 'Drives & Partners',
    },
    placementOfficerLabel: 'Drives & Outreach',
    icon: <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['student', 'recruiter', 'staff', 'admin'],
  },
  {
    to: '/pipeline',
    label: 'Pipeline',
    mobileLabel: 'Pipeline',
    labelByRole: {
      student: 'My Pipeline',
      recruiter: 'Hiring Pipeline',
      admin: 'Hiring Pipeline',
    },
    placementOfficerLabel: 'Hiring Pipeline',
    icon: <GitBranch className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['student', 'recruiter', 'admin'],
    allowPlacementOfficer: true,
  },
  {
    to: '/profile',
    label: 'My Dossier',
    mobileLabel: 'Dossier',
    icon: <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['student'],
  },
  {
    to: '/roadmap',
    label: 'Roadmap',
    mobileLabel: 'Roadmap',
    icon: <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['student'],
  },
  {
    to: '/talent',
    label: 'Verified Talent',
    mobileLabel: 'Talent',
    icon: <Users className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['recruiter', 'admin'],
    allowPlacementOfficer: true,
  },
  {
    to: '/verifications',
    label: 'Verify & Ledger',
    mobileLabel: 'Verify',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['staff', 'admin'],
  },
  {
    to: '/roster',
    label: 'Placement Roster',
    mobileLabel: 'Roster',
    labelByRole: {
      staff: 'Dept Roster',
      admin: 'Batch & Outcomes',
    },
    placementOfficerLabel: 'Batch & Outcomes',
    icon: <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['staff', 'admin'],
  },
  {
    to: '/analytics',
    label: 'Analytics',
    mobileLabel: 'Trends',
    labelByRole: {
      student: 'Prep & Trends',
      recruiter: 'Analytics',
      admin: 'Cohort Analytics',
    },
    placementOfficerLabel: 'Cohort Analytics',
    icon: <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['student', 'recruiter', 'admin'],
    allowPlacementOfficer: true,
  },
  {
    to: '/governance',
    label: 'Governance',
    mobileLabel: 'Govern',
    icon: <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['admin'],
  },
  {
    to: '/platform',
    label: 'Platform Studio',
    mobileLabel: 'Platform',
    icon: <Sliders className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['admin'],
  },
  {
    to: '/notifications',
    label: 'Notices',
    mobileLabel: 'Notices',
    icon: <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />,
    roles: ['student', 'recruiter', 'staff', 'admin'],
  },
  {
    to: '/login',
    label: 'Sign In',
    mobileLabel: 'Sign In',
    icon: <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />,
    publicOnly: true,
  },
  {
    to: '/register',
    label: 'Create Account',
    mobileLabel: 'Register',
    icon: <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />,
    publicOnly: true,
  },
];

const CORE_MOBILE_ROUTES: Readonly<Record<UserRole, readonly string[]>> = {
  student: ['/', '/drives', '/pipeline', '/profile'],
  recruiter: ['/', '/drives', '/pipeline', '/talent'],
  staff: ['/', '/verifications', '/roster', '/drives'],
  admin: ['/', '/drives', '/roster', '/governance'],
};

const ROUTE_TITLES: Readonly<Record<string, string>> = {
  '/': 'Overview',
  '/drives': 'Drives & Partners',
  '/pipeline': 'Pipeline Hub',
  '/roster': 'Placement Roster & Outcomes',
  '/governance': 'Governance & Compliance',
  '/platform': 'Platform & Developer Studio',
  '/notifications': 'Notices & Campus Announcements',
  '/analytics': 'Prep & Hiring Analytics',
  '/profile': 'My Dossier & Privacy',
  '/roadmap': 'Placement Roadmap',
  '/profile/print': 'Printable Portfolio',
  '/talent': 'Verified Talent',
  '/verifications': 'College Ledger & Verification Console',
  '/login': 'Sign In',
  '/register': 'Create Account',
};

export function WorkspaceShellTemplate({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const { user, isSubmitting, logout } = useAuth();
  const { config, openFeedbackModal } = usePlatform();
  const { preference, resolvedTheme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  useDriveStream(Boolean(user));

  const notificationsQuery = useQuery<{ items: NotificationRecord[] }>({
    queryKey: ['notifications', user?.uid ?? 'anon'],
    queryFn: () => apiRequest<{ items: NotificationRecord[] }>('/api/notifications'),
    enabled: Boolean(user),
    refetchInterval: 45_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: number) =>
      apiRequest<NotificationRecord>(`/api/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ updated: number }>('/api/notifications/mark-all-read', { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: (payload: { currentPassword: string; newPassword: string }) =>
      apiRequest<{ updated: boolean }>('/api/auth/change-password', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      setPasswordModalOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordError(null);
      pushToast({
        tone: 'success',
        title: 'Password Updated',
        description: 'Your account password has been changed successfully.',
      });
    },
    onError: (err: unknown) => {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password');
    },
  });

  const handlePasswordSubmit = (): void => {
    setPasswordError(null);
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New password and confirmation do not match');
      return;
    }
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) {
      setPasswordError(parsed.error.issues[0]?.message ?? 'Review password requirements');
      return;
    }
    changePasswordMutation.mutate(parsed.data);
  };

  const isOfficer = isCampusPlacementOfficer(user);
  const currentTitle =
    location.pathname === '/analytics' && user?.role === 'student'
      ? 'Prep & Trends'
      : location.pathname === '/analytics' && isOfficer
        ? 'Cohort Analytics'
        : location.pathname === '/analytics' && user?.role === 'recruiter'
          ? 'Hiring Analytics'
          : location.pathname === '/drives' && user?.role === 'recruiter'
            ? 'My Drives'
            : location.pathname === '/drives' && user?.role === 'student'
              ? 'Placement Drives'
              : location.pathname === '/drives' && isOfficer
                ? 'Drives & Outreach'
                : location.pathname === '/pipeline' && user?.role === 'student'
                  ? 'My Pipeline'
                  : location.pathname === '/pipeline' && (user?.role === 'recruiter' || isOfficer)
                    ? 'Hiring Pipeline'
                    : location.pathname === '/roster' && isOfficer
                      ? 'Batch & Outcomes'
                      : location.pathname === '/roster' && user?.role === 'staff'
                        ? 'Department Roster'
                        : /^\/offers\/\d+\/letter$/.test(location.pathname)
                          ? 'Official Offer Letter'
                          : ROUTE_TITLES[location.pathname] ?? 'Workspace';
  const breadcrumbs: BreadcrumbItem[] =
    location.pathname === '/'
      ? [{ label: 'Placify' }, { label: 'Overview' }]
      : [{ label: 'Placify', to: user ? '/' : '/login' }, { label: currentTitle }];

  const visibleLinks = NAV_ENTRIES.filter((entry) => {
    if (entry.publicOnly) return !user;
    if (!user) return false;
    if (!entry.roles) return true;
    if (entry.roles.includes(user.role)) return true;
    return Boolean(entry.allowPlacementOfficer && isOfficer);
  });

  const mobileCoreRoutes = user
    ? isOfficer && user.role === 'staff'
      ? ['/', '/drives', '/pipeline', '/verifications']
      : CORE_MOBILE_ROUTES[user.role]
    : ['/login', '/register'];
  const mobileCoreLinks = mobileCoreRoutes
    .map((route) => visibleLinks.find((entry) => entry.to === route))
    .filter((entry): entry is NavEntry => Boolean(entry));
  const isOverflowRouteActive =
    Boolean(user) && !mobileCoreRoutes.includes(location.pathname);

  const handleSignOut = async (): Promise<void> => {
    await logout();
    navigate('/login');
  };

  const renderSidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col justify-between gap-4 px-2.5 py-3">
      <nav aria-label="Primary workspace navigation" className="space-y-1">
        {visibleLinks.map((entry) => {
          const resolvedLabel =
            (user && isOfficer && entry.placementOfficerLabel) ||
            (user && entry.labelByRole?.[user.role]) ||
            entry.label;
          return (
            <NavLink
              key={entry.to}
              to={entry.to}
              end={entry.to === '/'}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'nav-rail-link flex items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2.5 min-h-[44px] text-sm font-medium whitespace-nowrap transition-colors',
                  isActive
                    ? 'text-[var(--foreground)] font-semibold'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-muted)]',
                )
              }
            >
              {entry.icon}
              <span className="truncate">{resolvedLabel}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-[var(--border)] pt-3.5 px-1.5 space-y-2.5">
        {user ? (
          <>
            <div className="space-y-0.5 px-1">
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
                KLE Tech · Hubballi
              </p>
              <p className="truncate text-xs font-semibold text-[var(--foreground)]">
                {user.fullName}
              </p>
              <p className="truncate text-[11px] text-[var(--muted-foreground)]">
                {user.companyName
                  ? `${user.companyName} · Recruiter`
                  : formatCleanStaffTitle(user.staffTitle, ROLE_LABELS[user.role])}
              </p>
              {user.assignedDepartment && (
                <p className="truncate text-[10px] font-medium text-[var(--primary)]">
                  Scope: {user.assignedDepartment}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                leftIcon={<MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  onNavigate?.();
                  openFeedbackModal();
                }}
              >
                Share UX Feedback
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                leftIcon={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => {
                  onNavigate?.();
                  setPasswordError(null);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmNewPassword('');
                  setPasswordModalOpen(true);
                }}
              >
                Change Password
              </Button>
            </div>
          </>
        ) : (
          <NavLink
            to="/login"
            onClick={onNavigate}
            className="block rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2.5 text-center text-xs font-semibold text-[var(--foreground)] hover:border-[var(--border-strong)] transition-colors"
          >
            Sign In to Workspace
          </NavLink>
        )}
      </div>
    </div>
  );

  if (location.pathname === '/profile/print' || /^\/offers\/\d+\/letter$/.test(location.pathname)) {
    return (
      <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
        <SkipLink targetId="main-content" />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 focus:outline-none print:max-w-none print:p-0"
        >
          {children}
        </main>
      </div>
    );
  }

  const themeToggleLabel =
    preference === 'system'
      ? `Theme: Auto (${resolvedTheme}) — click for Light`
      : preference === 'light'
        ? 'Theme: Light — click for Dark'
        : 'Theme: Dark — click for Auto';

  const themeToggleIcon =
    preference === 'system' ? (
      <Monitor className="h-4 w-4" aria-hidden="true" />
    ) : preference === 'light' ? (
      <Sun className="h-4 w-4" aria-hidden="true" />
    ) : (
      <Moon className="h-4 w-4" aria-hidden="true" />
    );

  const isPublicAuthCanvas =
    !user && (location.pathname === '/login' || location.pathname === '/register');

  return (
    <div className="relative min-h-screen text-[var(--foreground)]">
      {/* Ambient Spatial Atmosphere: Aurora + Orbs + Perspective Grid + Horizon + 70-Particle Canvas + Grain */}
      <SpatialAtmosphere />

      <SkipLink targetId="main-content" />

      {/* Top Floating Glass Header */}
      <header className="sticky top-2 z-[var(--z-sticky)] mx-2 sm:mx-4 xl:mx-auto max-w-[1440px] glass-card rounded-[18px]">
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="md:hidden">
              <IconButton
                label="Open navigation menu"
                size="sm"
                variant="outline"
                icon={<Menu className="h-5 w-5" aria-hidden="true" />}
                onClick={() => setMobileMenuOpen(true)}
              />
            </div>

            <NavLink
              to={user ? '/' : '/login'}
              className="inline-flex items-center gap-2.5 rounded-[var(--radius-sm)] shrink-0"
            >
              <PlacifyLogo size="sm" campusEdition inlineCampus />
            </NavLink>

            <div className="hidden sm:block border-l border-[var(--border)] pl-3 min-w-0">
              <Breadcrumbs items={breadcrumbs} />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {isPublicAuthCanvas && (
              <nav aria-label="Authentication navigation" className="hidden md:flex items-center gap-1.5 mr-1">
                {location.pathname === '/register' ? (
                  <NavLink
                    to="/login"
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap"
                  >
                    <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign In</span>
                  </NavLink>
                ) : (
                  <NavLink
                    to="/register"
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Create Account</span>
                  </NavLink>
                )}
              </nav>
            )}
            {user && (
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open quick navigation palette"
                className="hidden md:inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Quick Jump</span>
                <kbd className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px]">
                  ⌘K
                </kbd>
              </button>
            )}
            {user && (
              <div className="hidden lg:block">
                <UserRoleBadge role={user.role} />
              </div>
            )}
            <IconButton
              label={themeToggleLabel}
              size="sm"
              variant="outline"
              icon={themeToggleIcon}
              onClick={toggleTheme}
            />
            {user && (
              <NotificationBellPopover
                items={notificationsQuery.data?.items ?? []}
                onMarkRead={(id) => markReadMutation.mutate(id)}
                onMarkAllRead={() => markAllReadMutation.mutate()}
                onNavigate={(path) => navigate(path)}
                isUpdating={markReadMutation.isPending || markAllReadMutation.isPending}
              />
            )}
            {!isPublicAuthCanvas && (
              <UserAvatarMenu
                user={user}
                isBusy={isSubmitting}
                onSignIn={() => navigate('/login')}
                onLogout={() => void handleSignOut()}
              />
            )}
          </div>
        </div>
      </header>

      {/* Shell Body: Sticky Glass Sidebar (>= 768px on workspace routes) + Main Content */}
      <div
        className={cn(
          'mx-auto max-w-[1440px] px-3 sm:px-4 pt-5 pb-28 md:px-6 md:pb-12',
          !isPublicAuthCanvas &&
            'grid grid-cols-1 gap-5 md:grid-cols-[224px_minmax(0,1fr)] lg:grid-cols-[252px_minmax(0,1fr)] md:items-start',
        )}
      >
        {!isPublicAuthCanvas && (
          <aside className="hidden md:block sticky top-[84px]">
            <div className="glass-card max-h-[calc(100vh-104px)] overflow-y-auto">
              {renderSidebarContent()}
            </div>
          </aside>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 w-full focus:outline-none space-y-5"
        >
          {config.maintenanceBanner && (
            <Alert
              tone="info"
              title="Campus Placement Notice"
              description={config.maintenanceBanner}
            />
          )}
          <div key={location.pathname} className="route-stage space-y-5">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Floating Glass Bottom Tabbar (< 768px): 4 Core Tabs + More Drawer */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden !fixed left-2 right-2 bottom-[calc(8px+env(safe-area-inset-bottom,0px))] z-[var(--z-sticky)] flex items-center gap-1 rounded-[16px] p-1.5 glass-card"
      >
        {mobileCoreLinks.map((entry) => {
          const shortLabel = entry.mobileLabel ?? entry.label;
          return (
            <NavLink
              key={entry.to}
              to={entry.to}
              end={entry.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] px-1.5 py-1.5 min-h-[48px] text-[11px] font-medium transition-all',
                  isActive
                    ? 'btn-gradient text-[var(--on)] font-semibold'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
                )
              }
            >
              {entry.icon}
              <span className="truncate max-w-full">{shortLabel}</span>
            </NavLink>
          );
        })}

        {user && (
          <button
            type="button"
            aria-label="More workspace sections"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)}
            className={cn(
              'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[14px] px-1.5 py-1.5 min-h-[48px] text-[11px] font-medium transition-all cursor-pointer',
              isOverflowRouteActive || mobileMenuOpen
                ? 'btn-gradient text-[var(--on)] font-semibold'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            )}
          >
            <MoreHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate max-w-full">More</span>
          </button>
        )}
      </nav>

      {/* Mobile Full Role Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[var(--z-drawer)] md:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            aria-label="Mobile navigation drawer"
            className="glass-popover relative z-10 flex h-full w-72 max-w-[84vw] flex-col overflow-y-auto border-r border-[var(--border)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <PlacifyLogo size="sm" campusEdition />
              <IconButton
                label="Close navigation menu"
                size="sm"
                icon={<X className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setMobileMenuOpen(false)}
              />
            </div>
            <div className="flex-1 overflow-y-auto px-1.5 py-2">
              {renderSidebarContent(() => setMobileMenuOpen(false))}
            </div>
          </aside>
        </div>
      )}

      <ModalDialog
        isOpen={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        title="Change Account Password"
        description="Update your Placify login password. Minimum 8 characters required."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPasswordModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={changePasswordMutation.isPending}
              onClick={handlePasswordSubmit}
            >
              Update Password
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {passwordError && (
            <Alert tone="error" title="Password Update Failed" description={passwordError} />
          )}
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
            hint="Use at least 8 characters."
          />
          <Input
            label="Confirm New Password"
            type="password"
            autoComplete="new-password"
            required
            value={confirmNewPassword}
            onChange={(e) => setConfirmNewPassword(e.target.value)}
          />
        </div>
      </ModalDialog>

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        user={user}
        onNavigate={(path) => navigate(path)}
        onToggleTheme={toggleTheme}
        onOpenFeedback={openFeedbackModal}
      />
    </div>
  );
}
