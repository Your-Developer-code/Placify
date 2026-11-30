import {
  ArrowRight,
  BarChart3,
  Bell,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  GitBranch,
  LayoutDashboard,
  MessageSquarePlus,
  Search,
  Shield,
  Sliders,
  SunMoon,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isCampusPlacementOfficer, type UserRole, type UserSummary } from '../../contracts/index.ts';
import { cn } from '../../lib/cn.ts';

interface PaletteAction {
  id: string;
  label: string;
  section: string;
  keywords: string;
  icon: ReactNode;
  run: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  user,
  onNavigate,
  onToggleTheme,
  onOpenFeedback,
}: {
  isOpen: boolean;
  onClose: () => void;
  user: UserSummary | null;
  onNavigate: (path: string) => void;
  onToggleTheme: () => void;
  onOpenFeedback: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  const actions = useMemo<PaletteAction[]>(() => {
    if (!user) return [];
    const role: UserRole = user.role;
    const isOfficer = isCampusPlacementOfficer(user);

    const routeItems: Array<{
      id: string;
      path: string;
      label: string;
      section: string;
      keywords: string;
      icon: ReactNode;
      visible: boolean;
    }> = [
      {
        id: 'nav-overview',
        path: '/',
        label: 'Overview Dashboard',
        section: 'Workspace',
        keywords: 'home overview dashboard metrics kpi',
        icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" />,
        visible: true,
      },
      {
        id: 'nav-drives',
        path: '/drives',
        label:
          role === 'recruiter'
            ? 'My Drives & Partner Network'
            : isOfficer
              ? 'Drives & Corporate Outreach'
              : 'Browse Placement Drives',
        section: 'Recruitment',
        keywords: 'drives jobs companies roles eligibility',
        icon: <Briefcase className="h-4 w-4" aria-hidden="true" />,
        visible: true,
      },
      {
        id: 'nav-pipeline',
        path: '/pipeline',
        label:
          role === 'student'
            ? 'My Placement Pipeline (Apps, Interviews, Offers)'
            : 'Hiring Pipeline (Apps, Interviews, Offers)',
        section: 'Pipeline',
        keywords: 'applications interviews scorecards offers letters',
        icon: <GitBranch className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'student' || role === 'recruiter' || isOfficer,
      },
      {
        id: 'nav-offers',
        path: '/pipeline?tab=offers',
        label: 'Offers & Decision Letters',
        section: 'Pipeline',
        keywords: 'offer letter ctc inr compensation package',
        icon: <GitBranch className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'student' || role === 'recruiter' || isOfficer,
      },
      {
        id: 'nav-profile',
        path: '/profile',
        label: 'My Dossier, Portfolio & Privacy',
        section: 'Student',
        keywords: 'dossier profile projects achievements resume transcript cgpa privacy',
        icon: <UserCheck className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'student',
      },
      {
        id: 'nav-roadmap',
        path: '/roadmap',
        label: 'Career Prep Roadmap',
        section: 'Student',
        keywords: 'roadmap milestones vikas preparation skills',
        icon: <Compass className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'student',
      },
      {
        id: 'nav-talent',
        path: '/talent',
        label: 'Verified Student Talent Directory',
        section: 'Recruitment',
        keywords: 'talent directory shortlist invite students verified',
        icon: <Users className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'recruiter' || isOfficer,
      },
      {
        id: 'nav-verifications',
        path: '/verifications',
        label: 'Verification Desk & College ERP Ledger',
        section: 'Governance',
        keywords: 'verify ledger erp discrepancy portfolio projects',
        icon: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'staff' || role === 'admin',
      },
      {
        id: 'nav-roster',
        path: '/roster',
        label: isOfficer ? 'Batch & Placement Outcomes Roster' : 'Department Roster & Readiness',
        section: 'Outcomes',
        keywords: 'roster batch outcomes placed csv export readiness',
        icon: <ClipboardCheck className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'staff' || role === 'admin',
      },
      {
        id: 'nav-analytics',
        path: '/analytics',
        label:
          role === 'student'
            ? 'Prep, Trends & Interview Experiences'
            : 'Cohort & Hiring Analytics',
        section: 'Insights',
        keywords: 'analytics trends nirf alumni mentor funnel',
        icon: <BarChart3 className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'student' || role === 'recruiter' || isOfficer,
      },
      {
        id: 'nav-governance',
        path: '/governance',
        label: 'Campus Governance Hub (Approvals, Policy, Audit)',
        section: 'Administration',
        keywords: 'governance approvals policy waivers deletions audit logs',
        icon: <Shield className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'admin',
      },
      {
        id: 'nav-platform',
        path: '/platform',
        label: 'Platform & Developer Studio',
        section: 'Administration',
        keywords: 'platform settings toggles maintenance feedback diagnostics',
        icon: <Sliders className="h-4 w-4" aria-hidden="true" />,
        visible: role === 'admin',
      },
      {
        id: 'nav-notifications',
        path: '/notifications',
        label: 'Notices & Campus Announcements',
        section: 'Workspace',
        keywords: 'notifications alerts announcements messages',
        icon: <Bell className="h-4 w-4" aria-hidden="true" />,
        visible: true,
      },
    ];

    const list: PaletteAction[] = routeItems
      .filter((item) => item.visible)
      .map((item) => ({
        id: item.id,
        label: item.label,
        section: item.section,
        keywords: item.keywords,
        icon: item.icon,
        run: () => {
          onNavigate(item.path);
          onClose();
        },
      }));

    list.push(
      {
        id: 'act-theme',
        label: 'Switch Color Theme (Auto / Light / Dark)',
        section: 'Quick Action',
        keywords: 'theme dark light mode appearance',
        icon: <SunMoon className="h-4 w-4" aria-hidden="true" />,
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'act-feedback',
        label: 'Submit UX Feedback to Placement Cell',
        section: 'Quick Action',
        keywords: 'feedback bug feature report',
        icon: <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />,
        run: () => {
          onClose();
          onOpenFeedback();
        },
      },
    );

    return list;
  }, [user, onNavigate, onClose, onToggleTheme, onOpenFeedback]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.section.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen || !user) {
    return null;
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
      );
    } else if (event.key === 'Enter' && filtered[activeIndex]) {
      event.preventDefault();
      filtered[activeIndex].run();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center bg-black/55 px-4 pt-20 backdrop-blur-[2px]"
      onKeyDown={handleKeyDown}
    >
      <div className="fixed inset-0" aria-hidden="true" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick navigation palette"
        className="glass-popover relative z-10 w-full max-w-xl overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-strong)]"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--muted-foreground)] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any page, tool, or action..."
            aria-label="Search pages and actions"
            className="w-full bg-transparent text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded-[var(--radius-sm)] p-1 text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-[var(--muted-foreground)]">
              No matching workspace pages or actions.
            </p>
          ) : (
            <ul role="listbox" aria-label="Workspace actions" className="space-y-0.5">
              {filtered.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.run}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-left text-sm transition-colors cursor-pointer',
                        isSelected
                          ? 'bg-[var(--accent-surface)] text-[var(--primary)] font-semibold'
                          : 'text-[var(--foreground)] hover:bg-[var(--surface-muted)]',
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0 text-[var(--primary)]">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)] shrink-0">
                        <span>{item.section}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-2 text-[11px] text-[var(--muted-foreground)]">
          <span>Use ↑ ↓ arrows and Enter to jump</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
