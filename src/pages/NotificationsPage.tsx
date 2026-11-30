import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Bell,
  CheckCheck,
  ExternalLink,
  Megaphone,
  Pin,
  Plus,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ANNOUNCEMENT_PRIORITIES,
  ANNOUNCEMENT_SCOPES,
  CAMPUS_DEPARTMENTS,
  createAnnouncementSchema,
  NOTIFICATION_CATEGORIES,
  type AnnouncementPriority,
  type AnnouncementRecord,
  type AnnouncementScope,
  type NotificationCategory,
  type NotificationRecord,
  type PlacementDrive,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest } from '../lib/api-client.ts';
import { cn } from '../lib/cn.ts';
import { formatCleanNotes } from '../lib/format-provenance.ts';
import { HubTabBar, ModalDialog, useToast } from '../components/composites/index.ts';
import {
  Alert,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  SurfaceCard,
  Switch,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';

export function NotificationsPage() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const activeTab: 'announcements' | 'notifications' =
    searchParams.get('tab') === 'notifications' ? 'notifications' : 'announcements';
  const setActiveTab = (nextTab: 'announcements' | 'notifications'): void => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  useEffect(() => {
    const catParam = searchParams.get('category');
    if (
      catParam === 'all' ||
      (catParam && (NOTIFICATION_CATEGORIES as readonly string[]).includes(catParam))
    ) {
      setCategoryFilter(catParam);
    }
    const unreadParam = searchParams.get('unread');
    if (unreadParam === '1' || unreadParam === 'true') {
      setUnreadOnly(true);
    } else if (unreadParam === '0' || unreadParam === 'false') {
      setUnreadOnly(false);
    }
  }, [searchParams]);

  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [targetScope, setTargetScope] = useState<AnnouncementScope>('all');
  const [targetDepartment, setTargetDepartment] = useState<string>(
    user?.assignedDepartment ?? CAMPUS_DEPARTMENTS[0],
  );
  const [targetDriveId, setTargetDriveId] = useState<string>('');
  const [actionUrl, setActionUrl] = useState<string>('');
  const [pinned, setPinned] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', user?.uid ?? 'anon'],
    queryFn: () => apiRequest<{ items: NotificationRecord[] }>('/api/notifications'),
  });

  const announcementsQuery = useQuery({
    queryKey: ['announcements', user?.uid ?? 'anon'],
    queryFn: () => apiRequest<{ items: AnnouncementRecord[] }>('/api/announcements'),
  });

  const drivesQuery = useQuery({
    queryKey: ['drives-for-announcements'],
    queryFn: () => apiRequest<{ items: PlacementDrive[] }>('/api/drives'),
    enabled: can('announcement:create'),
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
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      pushToast({
        tone: 'success',
        title: 'Notifications Cleared',
        description: `Marked ${data.updated} notification(s) as read.`,
      });
    },
  });

  const createAnnouncementMutation = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest<{ announcement: AnnouncementRecord; notifiedCount: number }>('/api/announcements', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['announcements'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setComposerOpen(false);
      setTitle('');
      setMessage('');
      setPriority('normal');
      setTargetScope('all');
      setTargetDriveId('');
      setActionUrl('');
      setPinned(false);
      setFormError(null);
      pushToast({
        tone: 'success',
        title: 'Announcement Published',
        description: `Broadcast sent to ${data.notifiedCount} active campus user(s).`,
      });
    },
    onError: (err: unknown) => {
      setFormError(err instanceof Error ? err.message : 'Unable to publish announcement');
    },
  });

  const notifications = notificationsQuery.data?.items ?? [];
  const announcements = announcementsQuery.data?.items ?? [];
  const unreadCount = notifications.filter((n) => n.readAt === null).length;

  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      if (unreadOnly && item.readAt !== null) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [notifications, unreadOnly, categoryFilter]);

  const availableDrives = useMemo(() => {
    const drives = drivesQuery.data?.items ?? [];
    if (user?.role === 'recruiter' && user.companyName) {
      return drives.filter(
        (d) => d.companyName.toLowerCase() === user.companyName?.toLowerCase(),
      );
    }
    return drives;
  }, [drivesQuery.data?.items, user]);

  const scopeOptions = useMemo(() => {
    return ANNOUNCEMENT_SCOPES.filter((scope) => {
      if (user?.role === 'recruiter' && scope === 'department') return false;
      return true;
    }).map((scope) => ({
      value: scope,
      label:
        scope === 'all'
          ? 'All Campus Users'
          : scope === 'department'
            ? user?.assignedDepartment
              ? `Department: ${user.assignedDepartment}`
              : 'Specific Department'
            : 'Drive Applicants',
    }));
  }, [user]);

  const handlePublishAnnouncement = (): void => {
    setFormError(null);
    const parsed = createAnnouncementSchema.safeParse({
      title,
      message,
      priority,
      targetScope,
      targetDepartment:
        targetScope === 'department' ? user?.assignedDepartment ?? targetDepartment : null,
      targetDriveId:
        targetScope === 'drive' && targetDriveId ? Number(targetDriveId) : null,
      actionUrl: actionUrl.trim() || (targetScope === 'drive' ? '/drives' : null),
      pinned,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Review announcement details');
      return;
    }
    createAnnouncementMutation.mutate(parsed.data);
  };

  const isLoading = notificationsQuery.isLoading || announcementsQuery.isLoading;

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (notificationsQuery.isError || announcementsQuery.isError) {
    return (
      <ErrorState
        message="Unable to load notifications and campus announcements."
        onRetry={() => {
          void notificationsQuery.refetch();
          void announcementsQuery.refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Campus Circulars & Alerts"
        title="Notifications & Campus Announcements"
        subtitle="Stay updated on drive deadlines, shortlist alerts, offer letters, and targeted T&P circulars."
        action={
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {unreadCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                isLoading={markAllReadMutation.isPending}
                leftIcon={<CheckCheck className="h-4 w-4" aria-hidden="true" />}
                onClick={() => markAllReadMutation.mutate()}
              >
                Mark All Read ({unreadCount})
              </Button>
            )}
            {can('announcement:create') && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={() => {
                  setFormError(null);
                  setComposerOpen(true);
                }}
              >
                Publish Announcement
              </Button>
            )}
          </div>
        }
        tabs={
          <HubTabBar
            ariaLabel="Notification center views"
            activeId={activeTab}
            onChange={setActiveTab}
            tabs={[
              {
                id: 'announcements',
                label: 'Campus Announcements',
                icon: <Megaphone className="h-4 w-4" aria-hidden="true" />,
                count: announcements.length,
              },
              {
                id: 'notifications',
                label: 'Personal Notifications',
                icon: <Bell className="h-4 w-4" aria-hidden="true" />,
                count: unreadCount > 0 ? `${unreadCount} unread` : notifications.length,
              },
            ]}
          />
        }
      />

      {activeTab === 'announcements' ? (
        announcements.length === 0 ? (
          <EmptyState
            title="No Campus Announcements"
            description="Official Training & Placement Cell circulars and recruiter notices will appear here."
          />
        ) : (
          <div aria-live="polite" className="space-y-3">
            {announcements.map((item, idx) => (
              <SurfaceCard
                key={item.id}
                tilt
                staggerMs={40 + Math.min(idx, 6) * 45}
                className="space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                      {item.pinned && (
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--primary)]">
                          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                          Pinned
                        </span>
                      )}
                      <span
                        className={cn(
                          'font-mono text-[11px] font-semibold uppercase tracking-wide',
                          item.priority === 'urgent'
                            ? 'text-[var(--error)]'
                            : item.priority === 'important'
                              ? 'text-[var(--warning)]'
                              : 'text-[var(--primary)]',
                        )}
                      >
                        {item.priority}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.targetScope === 'all'
                          ? 'All Campus'
                          : item.targetScope === 'department'
                            ? `Dept: ${item.targetDepartment}`
                            : `Drive: ${item.targetDriveLabel ?? 'Applicants'}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {format(new Date(item.createdAt), 'dd MMM yyyy, HH:mm')}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-[var(--foreground)]">{item.title}</h2>
                  </div>

                  {item.actionUrl && (
                    <Button
                      variant="outline"
                      size="sm"
                      rightIcon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => navigate(item.actionUrl!)}
                    >
                      Open Module
                    </Button>
                  )}
                </div>

                <p className="text-sm leading-relaxed text-[var(--foreground)] whitespace-pre-line">
                  {formatCleanNotes(item.message)}
                </p>

                <p className="text-xs text-[var(--muted-foreground)]">
                  Published by <span className="font-medium text-[var(--foreground)]">{item.authorName}</span>
                  {item.companyName ? ` (${item.companyName})` : ` (${item.authorRole})`}
                </p>
              </SurfaceCard>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <SurfaceCard staggerMs={40} padding="sm" className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="w-48">
                <Select
                  label="Category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  options={[
                    { value: 'all', label: 'All Categories' },
                    ...NOTIFICATION_CATEGORIES.map((cat: NotificationCategory) => ({
                      value: cat,
                      label: cat.charAt(0).toUpperCase() + cat.slice(1),
                    })),
                  ]}
                />
              </div>
              <div className="pt-5">
                <Switch
                  label="Unread only"
                  checked={unreadOnly}
                  onChange={setUnreadOnly}
                />
              </div>
            </div>
            <span
              aria-live="polite"
              className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]"
            >
              Showing {filteredNotifications.length} of {notifications.length} alerts
            </span>
          </SurfaceCard>

          {filteredNotifications.length === 0 ? (
            <EmptyState
              title="No Matching Notifications"
              description="Try clearing the category or unread filter to inspect your full notification history."
            />
          ) : (
            <SurfaceCard staggerMs={80} padding="none" className="divide-y divide-[var(--border)] overflow-hidden">
              {filteredNotifications.map((item) => {
                const isUnread = item.readAt === null;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between transition-colors',
                      isUnread && 'bg-[var(--accent-surface)]/35',
                    )}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                        {isUnread && (
                          <span
                            className="h-2 w-2 rounded-full bg-[var(--primary)] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-semibold capitalize text-[var(--foreground)]">
                          {item.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {format(new Date(item.createdAt), 'dd MMM yyyy, HH:mm')}
                        </span>
                        {item.readAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Read</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-[var(--foreground)]">{item.title}</p>
                      <p className="text-xs text-[var(--muted-foreground)]">
                        {formatCleanNotes(item.message)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isUnread && (
                        <Button
                          variant="ghost"
                          size="sm"
                          isLoading={markReadMutation.isPending}
                          onClick={() => markReadMutation.mutate(item.id)}
                        >
                          Mark Read
                        </Button>
                      )}
                      {item.actionUrl && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (isUnread) {
                              markReadMutation.mutate(item.id);
                            }
                            navigate(item.actionUrl!);
                          }}
                        >
                          View
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </SurfaceCard>
          )}
        </div>
      )}

      {/* Announcement Composer Modal */}
      <ModalDialog
        isOpen={composerOpen}
        onClose={() => setComposerOpen(false)}
        title="Publish Campus Announcement"
        description="Broadcast targeted circulars to all campus users, a specific academic department, or applicants of a drive."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setComposerOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              isLoading={createAnnouncementMutation.isPending}
              onClick={handlePublishAnnouncement}
            >
              Publish &amp; Notify
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && (
            <Alert tone="error" title="Announcement Validation Error" description={formError} />
          )}

          <Input
            label="Announcement Headline"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Pre-Placement Talk & Resume Freeze for Infosys Drive"
          />

          <Textarea
            label="Announcement Body"
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Provide timing, venue or meeting link, and eligibility reminders..."
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Priority Level"
              value={priority}
              onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
              options={ANNOUNCEMENT_PRIORITIES.map((p) => ({
                value: p,
                label: p.charAt(0).toUpperCase() + p.slice(1),
              }))}
            />
            <Select
              label="Target Audience"
              value={targetScope}
              onChange={(e) => setTargetScope(e.target.value as AnnouncementScope)}
              options={scopeOptions}
            />
          </div>

          {targetScope === 'department' && (
            <Select
              label="Target Academic Department"
              disabled={Boolean(user?.assignedDepartment)}
              value={user?.assignedDepartment ?? targetDepartment}
              onChange={(e) => setTargetDepartment(e.target.value)}
              options={CAMPUS_DEPARTMENTS.map((dept) => ({ value: dept, label: dept }))}
            />
          )}

          {targetScope === 'drive' && (
            <Select
              label="Target Placement Drive"
              value={targetDriveId}
              onChange={(e) => setTargetDriveId(e.target.value)}
              options={[
                { value: '', label: 'Select a placement drive...' },
                ...availableDrives.map((d) => ({
                  value: String(d.id),
                  label: `${d.companyName} — ${d.roleTitle} (${d.status})`,
                })),
              ]}
            />
          )}

          <Input
            label="Quick Action Link (Optional)"
            value={actionUrl}
            onChange={(e) => setActionUrl(e.target.value)}
            placeholder="/drives or /interviews"
            hint="Optional internal workspace path users jump to when clicking the notification."
          />

          <Switch
            label="Pin announcement to top of Campus Feed"
            checked={pinned}
            onChange={setPinned}
          />
        </div>
      </ModalDialog>
    </div>
  );
}
