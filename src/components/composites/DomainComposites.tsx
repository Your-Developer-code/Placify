import { format } from 'date-fns';
import {
  Bell,
  CheckCheck,
  Download,
  LogIn,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  type ApplicationStatus,
  type InterviewStatus,
  type NotificationRecord,
  type OfferStatus,
  type PlacementTier,
  type PrivacyConsent,
  type StudentPlacementTier,
  type UserRole,
  type UserSummary,
  type VerificationStatus,
} from '../../contracts/index.ts';
import { cn } from '../../lib/cn.ts';
import { formatCleanNotes, formatCleanStaffTitle } from '../../lib/format-provenance.ts';
import {
  Avatar,
  Badge,
  Button,
  SurfaceCard,
  Switch,
  type SemanticTone,
} from '../primitives/index.ts';

export const ROLE_LABELS: Readonly<Record<UserRole, string>> = {
  student: 'Student',
  staff: 'Placement Officer',
  admin: 'Dean / Admin',
  recruiter: 'Company Recruiter',
};

const ROLE_TONES: Readonly<Record<UserRole, SemanticTone>> = {
  student: 'info',
  staff: 'primary',
  admin: 'success',
  recruiter: 'warning',
};

export function UserRoleBadge({ role }: { role: UserRole }) {
  return <Badge tone={ROLE_TONES[role]} label={ROLE_LABELS[role]} />;
}

const TIER_META: Readonly<
  Record<PlacementTier | StudentPlacementTier, { label: string; tone: SemanticTone }>
> = {
  unplaced: { label: 'Unplaced', tone: 'neutral' },
  standard: { label: 'Standard Tier', tone: 'neutral' },
  dream: { label: 'Dream Tier', tone: 'primary' },
  super_dream: { label: 'Super-Dream', tone: 'success' },
};

export function CompensationTierBadge({
  tier,
}: {
  tier: PlacementTier | StudentPlacementTier;
}) {
  const meta = TIER_META[tier];
  return <Badge tone={meta.tone} label={meta.label} />;
}

const VERIFICATION_META: Readonly<
  Record<VerificationStatus, { label: string; tone: SemanticTone }>
> = {
  verified: { label: 'Verified by Placement Cell', tone: 'success' },
  pending: { label: 'Pending College Review', tone: 'warning' },
  needs_revision: { label: 'Revision Requested', tone: 'error' },
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const meta = VERIFICATION_META[status];
  return <Badge tone={meta.tone} label={meta.label} />;
}

const APP_STATUS_META: Readonly<Record<ApplicationStatus, { label: string; tone: SemanticTone }>> = {
  submitted: { label: 'Submitted', tone: 'info' },
  under_review: { label: 'Under Review', tone: 'info' },
  shortlisted: { label: 'Shortlisted', tone: 'primary' },
  interviewing: { label: 'Interviewing', tone: 'warning' },
  offer_extended: { label: 'Offer Extended', tone: 'success' },
  accepted: { label: 'Accepted', tone: 'success' },
  rejected: { label: 'Not Selected', tone: 'error' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
};

const OFFER_STATUS_META: Readonly<Record<OfferStatus, { label: string; tone: SemanticTone }>> = {
  pending: { label: 'Pending Decision', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'success' },
  declined: { label: 'Declined', tone: 'error' },
  expired: { label: 'Expired', tone: 'neutral' },
};

const INTERVIEW_STATUS_META: Readonly<Record<InterviewStatus, { label: string; tone: SemanticTone }>> = {
  scheduled: { label: 'Scheduled', tone: 'info' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  completed: { label: 'Completed', tone: 'primary' },
  reschedule_requested: { label: 'Reschedule Req.', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'error' },
};

export function StatusBadge({
  status,
  kind = 'application',
}: {
  status: ApplicationStatus | OfferStatus | InterviewStatus;
  kind?: 'application' | 'offer' | 'interview';
}) {
  if (kind === 'offer') {
    const meta = OFFER_STATUS_META[status as OfferStatus] ?? { label: status, tone: 'neutral' as SemanticTone };
    return <Badge tone={meta.tone} label={meta.label} />;
  }
  if (kind === 'interview') {
    const meta = INTERVIEW_STATUS_META[status as InterviewStatus] ?? { label: status, tone: 'neutral' as SemanticTone };
    return <Badge tone={meta.tone} label={meta.label} />;
  }
  const meta = APP_STATUS_META[status as ApplicationStatus] ?? { label: status, tone: 'neutral' as SemanticTone };
  return <Badge tone={meta.tone} label={meta.label} />;
}

export function NotificationBellPopover({
  items,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
  isUpdating,
}: {
  items: readonly NotificationRecord[];
  onMarkRead: (id: number) => void;
  onMarkAllRead: () => void;
  onNavigate?: (path: string) => void;
  isUpdating: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const unreadCount = items.filter((i) => i.readAt === null).length;

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications (all read)'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-notification-dot"
            className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--error)] ring-2 ring-[var(--surface-elevated)]"
            aria-hidden="true"
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="glass-popover absolute right-0 mt-2 w-80 sm:w-96 rounded-[var(--radius-lg)] z-[var(--z-popover)] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[var(--foreground)]">Notifications</span>
              {unreadCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-[var(--error)] font-semibold">
                  {unreadCount} unread
                </span>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              disabled={unreadCount === 0 || isUpdating}
              disabledReason="All notifications are already read"
              leftIcon={<CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onMarkAllRead}
            >
              Mark all read
            </Button>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-[var(--border)]">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--muted-foreground)]">
                No recent alerts or updates.
              </div>
            ) : (
              items.map((item) => {
                const isUnread = item.readAt === null;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'px-4 py-3 space-y-1.5 transition-colors',
                      isUnread && 'bg-[var(--accent-surface)]/65',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                        {isUnread && (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-[var(--error)] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-medium capitalize text-[var(--foreground)]">
                          {item.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {format(new Date(item.createdAt), 'dd MMM, HH:mm')}
                        </span>
                      </div>
                      {isUnread && (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => onMarkRead(item.id)}
                          className="text-[11px] font-medium text-[var(--primary)] hover:underline rounded px-1 py-0.5 cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (isUnread) {
                          onMarkRead(item.id);
                        }
                        if (item.actionUrl && onNavigate) {
                          onNavigate(item.actionUrl);
                          setOpen(false);
                        }
                      }}
                      className="block w-full text-left rounded cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[var(--foreground)]">{item.title}</p>
                      <p className="mt-0.5 text-xs text-[var(--muted-foreground)] line-clamp-2">
                        {formatCleanNotes(item.message)}
                      </p>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function ConsentTogglePanel({
  consent,
  onSave,
  isSaving,
}: {
  consent: PrivacyConsent;
  onSave: (next: {
    analyticsOptIn: boolean;
    employerSharingOptIn: boolean;
    communicationsOptIn: boolean;
    aiProcessingOptIn: boolean;
  }) => void;
  isSaving: boolean;
}) {
  return (
    <SurfaceCard className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--foreground)]">
            Privacy &amp; Data Sharing Consents
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
            Policy version {consent.policyVersion} · Last updated{' '}
            {format(new Date(consent.updatedAt), 'MMM d, yyyy')}
          </p>
        </div>
        <ShieldCheck className="h-5 w-5 text-[var(--success)] shrink-0" aria-hidden="true" />
      </div>

      <div className="divide-y divide-[var(--border)]">
        <div className="py-3">
          <Switch
            label="Employer Profile Visibility"
            description="Allow verified campus recruiting partners to view your academic portfolio."
            checked={consent.employerSharingOptIn}
            disabled={isSaving}
            onChange={(checked) =>
              onSave({
                analyticsOptIn: consent.analyticsOptIn,
                employerSharingOptIn: checked,
                communicationsOptIn: consent.communicationsOptIn,
                aiProcessingOptIn: consent.aiProcessingOptIn,
              })
            }
          />
        </div>
        <div className="py-3">
          <Switch
            label="Cohort Placement Analytics"
            description="Include anonymized placement outcome metrics in university annual reports."
            checked={consent.analyticsOptIn}
            disabled={isSaving}
            onChange={(checked) =>
              onSave({
                analyticsOptIn: checked,
                employerSharingOptIn: consent.employerSharingOptIn,
                communicationsOptIn: consent.communicationsOptIn,
                aiProcessingOptIn: consent.aiProcessingOptIn,
              })
            }
          />
        </div>
        <div className="py-3">
          <Switch
            label="Placement Drive Alerts"
            description="Receive reminders for approaching drive deadlines and interview schedules."
            checked={consent.communicationsOptIn}
            disabled={isSaving}
            onChange={(checked) =>
              onSave({
                analyticsOptIn: consent.analyticsOptIn,
                employerSharingOptIn: consent.employerSharingOptIn,
                communicationsOptIn: checked,
                aiProcessingOptIn: consent.aiProcessingOptIn,
              })
            }
          />
        </div>
        <div className="py-3">
          <Switch
            label="AI-Assisted Preparation & Document OCR"
            description="DPDP explicit consent for Gemini Placement Guidance Bot, AI roadmap refinement, YouTube Search grounding, and PII-redacted transcript OCR extraction."
            checked={consent.aiProcessingOptIn}
            disabled={isSaving}
            onChange={(checked) =>
              onSave({
                analyticsOptIn: consent.analyticsOptIn,
                employerSharingOptIn: consent.employerSharingOptIn,
                communicationsOptIn: consent.communicationsOptIn,
                aiProcessingOptIn: checked,
              })
            }
          />
        </div>
      </div>
    </SurfaceCard>
  );
}

export function DataExportCard({
  onExport,
  isExporting,
}: {
  onExport: () => void;
  isExporting: boolean;
}) {
  return (
    <SurfaceCard className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h3 className="text-base font-semibold text-[var(--foreground)]">
          Download Personal Data Archive
        </h3>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          Export a machine-readable JSON archive containing your profile, verified portfolio, applications, offers, notifications, and consent history.
        </p>
      </div>
      <Button
        variant="outline"
        isLoading={isExporting}
        leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
        onClick={onExport}
      >
        Export JSON
      </Button>
    </SurfaceCard>
  );
}

export function UserAvatarMenu({
  user,
  onSignIn,
  onLogout,
  isBusy,
}: {
  user: UserSummary | null;
  onSignIn: () => void;
  onLogout: () => void;
  isBusy: boolean;
}) {
  if (!user) {
    return (
      <Button
        variant="primary"
        size="sm"
        isLoading={isBusy}
        leftIcon={<LogIn className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={onSignIn}
      >
        Sign In
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
      <div className="hidden xl:block text-left leading-tight">
        <p className="text-xs font-semibold text-[var(--foreground)] whitespace-nowrap">
          {user.fullName}
        </p>
        <p className="text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
          {user.companyName
            ? `${user.companyName} · Recruiter`
            : formatCleanStaffTitle(user.staffTitle, ROLE_LABELS[user.role])}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        isLoading={isBusy}
        leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={onLogout}
      >
        <span className="hidden sm:inline">Sign Out</span>
      </Button>
    </div>
  );
}
