import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BookOpenCheck,
  Briefcase,
  Check,
  Copy,
  Download,
  History,
  MessageSquareText,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../components/composites/index.ts';
import {
  Alert,
  Button,
  Divider,
  ErrorState,
  Heading,
  Select,
  Skeleton,
  SurfaceCard,
  Text,
  Textarea,
} from '../components/primitives/index.ts';
import { PageHeader } from '../components/templates/index.ts';
import type {
  GuidanceChatResponse,
  GuidanceContextPayload,
  GuidanceDriveOption,
  GuidanceFocusMode,
  GuidanceModel,
  GuidanceSessionDetail,
  GuidanceSessionRecord,
  PrivacyConsent,
} from '../contracts/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiRequest, streamGuidanceChat } from '../lib/api-client.ts';
import { cn } from '../lib/cn.ts';
import { formatCleanDriveDescription } from '../lib/format-provenance.ts';
import { formatDriveCompensation } from '../lib/format-inr.ts';

interface ChatThreadMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  focusMode?: GuidanceFocusMode;
  model?: GuidanceModel;
  driveLabel?: string | null;
}

const FOCUS_OPTIONS: ReadonlyArray<{
  value: GuidanceFocusMode;
  label: string;
  description: string;
}> = [
  {
    value: 'gap_analysis',
    label: 'Skill & JD Fit',
    description: 'Compare your skills, projects, and achievements with role requirements',
  },
  {
    value: 'interview_prep',
    label: 'Interview Prep',
    description: 'Round-by-round technical and behavioral prep mapped to your work',
  },
  {
    value: 'resume_pitch',
    label: 'Resume & Pitch',
    description: 'Frame verified projects and metrics into targeted JD bullet points',
  },
  {
    value: 'eligibility_check',
    label: 'Eligibility Audit',
    description: 'Audit CGPA, backlogs, verification status, and cutoff readiness',
  },
];

const MODEL_OPTIONS: ReadonlyArray<{
  value: GuidanceModel;
  label: string;
}> = [
  { value: 'gemini-4-hydrogen', label: 'Standard' },
  { value: 'gemini-3.1-flash-lite', label: 'Fast' },
];

function renderInlineFormatting(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--foreground)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded-[var(--radius-sm)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--foreground)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedGuidanceProse({ content }: { content: string }) {
  const blocks = content.split(/\n{2,}/);
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[var(--foreground)]">
      {blocks.map((block, bIdx) => {
        const trimmed = block.trim();
        if (!trimmed) return null;

        const lines = trimmed.split('\n');
        const isBulletList = lines.every((l) => /^([-*]|\d+\.)\s+/.test(l.trim()));

        if (isBulletList) {
          const ordered = /^\d+\.\s+/.test(lines[0]?.trim() ?? '');
          const ListTag = ordered ? 'ol' : 'ul';
          return (
            <ListTag
              key={bIdx}
              className={cn(
                'space-y-1.5 pl-5',
                ordered ? 'list-decimal' : 'list-disc',
              )}
            >
              {lines.map((line, lIdx) => (
                <li key={lIdx} className="text-[var(--foreground)]">
                  {renderInlineFormatting(line.trim().replace(/^([-*]|\d+\.)\s+/, ''))}
                </li>
              ))}
            </ListTag>
          );
        }

        if (/^#{1,4}\s+/.test(trimmed) && lines.length === 1) {
          return (
            <h4
              key={bIdx}
              className="pt-1 font-semibold text-sm text-[var(--foreground)]"
            >
              {renderInlineFormatting(trimmed.replace(/^#{1,4}\s+/, ''))}
            </h4>
          );
        }

        return (
          <div key={bIdx} className="space-y-1">
            {lines.map((line, lIdx) => {
              const t = line.trim();
              if (/^#{1,4}\s+/.test(t)) {
                return (
                  <h4 key={lIdx} className="pt-1 font-semibold text-sm text-[var(--foreground)]">
                    {renderInlineFormatting(t.replace(/^#{1,4}\s+/, ''))}
                  </h4>
                );
              }
              if (/^([-*]|\d+\.)\s+/.test(t)) {
                return (
                  <p key={lIdx} className="pl-3">
                    <span className="mr-2 text-[var(--muted-foreground)]" aria-hidden="true">
                      •
                    </span>
                    {renderInlineFormatting(t.replace(/^([-*]|\d+\.)\s+/, ''))}
                  </p>
                );
              }
              return <p key={lIdx}>{renderInlineFormatting(t)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

export function PlacementGuidancePage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const isStaff = user?.role === 'staff';

  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedDriveId, setSelectedDriveId] = useState<string>('');
  const [customJd, setCustomJd] = useState<string>('');
  const [showCustomJd, setShowCustomJd] = useState<boolean>(false);
  const [focusMode, setFocusMode] = useState<GuidanceFocusMode>('gap_analysis');
  const [model, setModel] = useState<GuidanceModel>('gemini-4-hydrogen');

  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatThreadMessage[]>([]);
  const [draft, setDraft] = useState<string>('');
  const [streamingText, setStreamingText] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const contextQuery = useQuery<GuidanceContextPayload>({
    queryKey: ['guidance-context', user?.uid ?? 'anon', selectedStudentId || 'default'],
    queryFn: () => {
      const qs =
        isStaff && selectedStudentId ? `?studentId=${encodeURIComponent(selectedStudentId)}` : '';
      return apiRequest<GuidanceContextPayload>(`/api/guidance/context${qs}`);
    },
    enabled: Boolean(user),
  });

  const sessionsQuery = useQuery<{ items: GuidanceSessionRecord[] }>({
    queryKey: ['guidance-sessions', user?.uid ?? 'anon', selectedStudentId || 'default'],
    queryFn: () => {
      const qs =
        isStaff && selectedStudentId ? `?studentId=${encodeURIComponent(selectedStudentId)}` : '';
      return apiRequest<{ items: GuidanceSessionRecord[] }>(`/api/guidance/sessions${qs}`);
    },
    enabled: Boolean(user),
  });

  const healthQuery = useQuery({
    queryKey: ['health-guidance'],
    queryFn: () =>
      apiRequest<{ ai?: { geminiConfigured?: boolean; guidanceBotConfigured?: boolean } }>(
        '/api/health',
      ),
    staleTime: 60_000,
    retry: false,
  });

  const consentQuery = useQuery<PrivacyConsent>({
    queryKey: ['privacy', 'consent', user?.uid],
    queryFn: () => apiRequest<PrivacyConsent>('/api/privacy/consent'),
    enabled: user?.role === 'student',
  });

  const aiOptedOut = user?.role === 'student' && consentQuery.data?.aiProcessingOptIn === false;

  const student = contextQuery.data?.student ?? null;
  const drives = contextQuery.data?.drives ?? [];
  const cohortStudents = contextQuery.data?.cohortStudents ?? [];
  const savedSessions = sessionsQuery.data?.items ?? [];

  useEffect(() => {
    if (isStaff && !selectedStudentId && student) {
      setSelectedStudentId(String(student.id));
    }
  }, [isStaff, selectedStudentId, student]);

  useEffect(() => {
    if (!selectedDriveId && drives.length > 0) {
      setSelectedDriveId(String(drives[0].id));
    }
  }, [drives, selectedDriveId]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, streamingText]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const selectedDrive: GuidanceDriveOption | null = useMemo(() => {
    if (!selectedDriveId || selectedDriveId === 'custom') return null;
    const numericId = Number(selectedDriveId);
    return drives.find((d) => d.id === numericId) ?? null;
  }, [drives, selectedDriveId]);

  const starterPrompts = useMemo(() => {
    const companyTarget = selectedDrive
      ? `${selectedDrive.companyName} (${selectedDrive.roleTitle})`
      : customJd.trim()
        ? 'this custom job description'
        : 'active campus drives';

    return [
      `Analyze how my skillset, projects, and achievements align with ${companyTarget}, and tell me my top 3 skill gaps.`,
      `Which of my projects and achievements should I highlight first for ${companyTarget}, and how should I pitch them?`,
      `Give me a 14-day preparation checklist and 4 targeted interview questions tailored to ${companyTarget}.`,
      `Check my eligibility, CGPA, backlog status, and unverified portfolio items before I apply.`,
    ];
  }, [customJd, selectedDrive]);

  const handleClearThread = () => {
    abortControllerRef.current?.abort();
    setActiveSessionId(null);
    setMessages([]);
    setStreamingText('');
    setChatError(null);
    setIsSending(false);
  };

  const handleLoadSession = async (sessionId: number) => {
    if (isSending || isLoadingSession) return;
    setChatError(null);
    setIsLoadingSession(true);
    try {
      const detail = await apiRequest<GuidanceSessionDetail>(`/api/guidance/sessions/${sessionId}`);
      setActiveSessionId(detail.session.id);
      setFocusMode(detail.session.focusMode);
      setModel(detail.session.model);
      setSelectedDriveId(detail.session.driveId ? String(detail.session.driveId) : 'all');
      setMessages(
        detail.messages.map((m) => ({
          id: `saved-${m.id}`,
          role: m.role,
          text: m.content,
          timestamp: m.createdAt,
          focusMode: detail.session.focusMode,
          model: detail.session.model,
        })),
      );
      setStreamingText('');
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Failed to Load Session',
        description: err instanceof Error ? err.message : 'Unable to load saved guidance session.',
      });
    } finally {
      setIsLoadingSession(false);
    }
  };

  const handleDeleteSession = async (sessionId: number) => {
    try {
      await apiRequest<{ deleted: boolean }>(`/api/guidance/sessions/${sessionId}`, {
        method: 'DELETE',
      });
      await queryClient.invalidateQueries({ queryKey: ['guidance-sessions'] });
      if (activeSessionId === sessionId) {
        handleClearThread();
      }
      pushToast({
        tone: 'info',
        title: 'Session Deleted',
        description: 'Saved guidance conversation removed.',
      });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title: 'Delete Failed',
        description: err instanceof Error ? err.message : 'Unable to delete saved session.',
      });
    }
  };

  const handleStudentChange = (nextStudentId: string) => {
    setSelectedStudentId(nextStudentId);
    handleClearThread();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      pushToast({
        tone: 'error',
        title: 'Clipboard Unavailable',
        description: 'Could not copy message text to clipboard.',
      });
    }
  };

  const handleExportMarkdown = () => {
    if (messages.length === 0 || !student) return;
    const driveLine = selectedDrive
      ? `${selectedDrive.companyName} — ${selectedDrive.roleTitle}`
      : 'General Campus Placement Prep';
    const lines: string[] = [
      `# Placify Guidance Transcript — ${student.fullName} (${student.rollNumber})`,
      '',
      `- **Target Role:** ${driveLine}`,
      `- **Department:** ${student.department} · CGPA ${student.cgpa.toFixed(2)}`,
      `- **Exported:** ${new Date().toLocaleString('en-IN')}`,
      '',
      '---',
      '',
    ];
    for (const msg of messages) {
      const speaker = msg.role === 'user' ? student.fullName : 'Placify Guidance Bot';
      const time = new Date(msg.timestamp).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      lines.push(`### ${speaker} (${time})`, '', msg.text, '');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `placify-guidance-${student.rollNumber.toLowerCase()}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    pushToast({
      tone: 'success',
      title: 'Transcript Exported',
      description: 'Downloaded placement mentorship session as Markdown.',
    });
  };

  const sendMessage = async (promptText?: string): Promise<void> => {
    const content = (promptText ?? draft).trim();
    if (!content || isSending || !student) return;

    setChatError(null);
    const nowIso = new Date().toISOString();
    const userMessage: ChatThreadMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: content,
      timestamp: nowIso,
      focusMode,
      driveLabel: selectedDrive
        ? `${selectedDrive.companyName} — ${selectedDrive.roleTitle}`
        : customJd.trim()
          ? 'Custom Job Description'
          : null,
    };

    const historyPayload = messages.map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMessage]);
    if (!promptText) {
      setDraft('');
    }
    setStreamingText('');
    setIsSending(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let accumulated = '';
    try {
      const done = await streamGuidanceChat<GuidanceChatResponse>(
        {
          message: content,
          history: historyPayload,
          model,
          focusMode,
          driveId:
            selectedDriveId && selectedDriveId !== 'custom' && selectedDriveId !== 'all'
              ? Number(selectedDriveId)
              : null,
          customJobDescription: customJd.trim() || undefined,
          studentId: isStaff && student ? student.id : undefined,
          sessionId: activeSessionId,
        },
        {
          signal: controller.signal,
          onChunk: (chunk) => {
            accumulated += chunk;
            setStreamingText(accumulated);
          },
        },
      );

      if (done.sessionId) {
        setActiveSessionId(done.sessionId);
        void queryClient.invalidateQueries({ queryKey: ['guidance-sessions'] });
      }

      const modelMessage: ChatThreadMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: done.reply,
        timestamp: done.timestamp,
        focusMode: done.focusMode,
        model: done.model,
        driveLabel: done.driveLabel,
      };
      setMessages((prev) => [...prev, modelMessage]);
      setStreamingText('');
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to reach Placement Guidance Bot.';
      setChatError(message);
      setStreamingText('');
      // Restore draft if user's typed message failed before getting any reply
      if (!promptText) {
        setDraft(content);
        setMessages((prev) => prev.filter((m) => m.id !== userMessage.id));
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmitForm = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage();
  };

  const handleTextareaKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  if (contextQuery.isLoading) {
    return (
      <div className="space-y-6">
        {!embedded && (
          <PageHeader
            eyebrow="AI Career Mentor"
            title="Placement Guidance Bot"
            subtitle="Loading student skillset, achievements, and company job descriptions..."
          />
        )}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="h-96 lg:col-span-4" />
          <Skeleton className="h-[520px] lg:col-span-8" />
        </div>
      </div>
    );
  }

  if (contextQuery.isError || !student) {
    return (
      <div className="space-y-6">
        {!embedded && (
          <PageHeader
            eyebrow="AI Career Mentor"
            title="Placement Guidance Bot"
            subtitle="Personalized placement mentoring grounded in student dossiers and company job descriptions."
          />
        )}
        <ErrorState
          message={
            contextQuery.error instanceof Error
              ? contextQuery.error.message
              : 'Could not load student and drive context for placement guidance.'
          }
          onRetry={() => void contextQuery.refetch()}
        />
      </div>
    );
  }

  const activeFocusOption = FOCUS_OPTIONS.find((f) => f.value === focusMode) ?? FOCUS_OPTIONS[0];

  const guidanceControls = (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Response speed mode" className="seg">
        {MODEL_OPTIONS.map((opt) => {
          const active = model === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              data-active={active}
              aria-pressed={active}
              onClick={() => setModel(opt.value)}
              className="min-h-[36px]"
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      <Button
        variant="outline"
        size="sm"
        leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={handleExportMarkdown}
        disabled={messages.length === 0}
        disabledReason="Send a message first to export transcript"
      >
        Export Markdown
      </Button>
      <Button
        variant="outline"
        size="sm"
        leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={handleClearThread}
        disabled={messages.length === 0 && !isSending}
        disabledReason="Conversation is already empty"
      >
        New Session
      </Button>
    </div>
  );

  return (
    <div className="space-y-6">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3">
          <p className="text-xs text-[var(--muted-foreground)]">
            Multi-turn AI mentorship grounded in your skills, verified projects, and campus drives.
          </p>
          {guidanceControls}
        </div>
      ) : (
        <PageHeader
          eyebrow="AI Career Mentor"
          title="Placement Guidance Bot"
          subtitle="Multi-turn Gemini mentorship grounded in student skills, verified projects, achievements, and company job descriptions."
          action={guidanceControls}
        />
      )}

      {aiOptedOut && (
        <Alert
          tone="warning"
          title="AI-Assisted Guidance Paused (DPDP Consent)"
          description="AI processing is currently disabled in your DPDP Privacy settings. Enable AI-Assisted Preparation to resume Placement Guidance Bot mentorship."
          action={
            <Link
              to="/privacy"
              className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)] whitespace-nowrap"
            >
              Manage AI Consent
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          }
        />
      )}

      {healthQuery.data?.ai?.guidanceBotConfigured === false && (
        <Alert
          tone="info"
          title="Gemini server key not configured"
          description="Set GEMINI_API_KEY in your local .env file or AI Studio Settings > Secrets to enable live AI guidance responses. All other Placify placement workflows run offline."
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Context & Grounding Controls */}
        <div className="lg:col-span-4 space-y-5">
          <SurfaceCard staggerMs={40} className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Heading level={3}>Student Context</Heading>
                <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                  Live database dossier injected into bot guidance
                </p>
              </div>
              {!isStaff && (
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline whitespace-nowrap shrink-0"
                >
                  Edit Portfolio
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>

            {isStaff && cohortStudents.length > 0 && (
              <Select
                label="Advise Student"
                value={String(student.id)}
                onChange={(e) => handleStudentChange(e.target.value)}
                options={cohortStudents.map((s) => ({
                  value: String(s.id),
                  label: `${s.fullName} (${s.rollNumber}) · ${s.cgpa.toFixed(2)}`,
                }))}
              />
            )}

            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--foreground)]">
                  {student.fullName}
                </p>
                <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                  {student.rollNumber}
                </span>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {student.department}
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                Class of {student.graduationYear}
              </p>
              <p className="font-mono text-xs tabular-nums text-[var(--foreground)]">
                CGPA {student.cgpa.toFixed(2)}
                <span className="mx-1.5 text-[var(--muted-foreground)]" aria-hidden="true">
                  ·
                </span>
                {student.activeBacklogs} Active Backlogs
              </p>
              <p className="text-xs text-[var(--muted-foreground)]">
                {student.verifiedProjectCount}/{student.projects.length} verified projects
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                {student.verifiedAchievementCount}/{student.achievements.length} verified achievements
              </p>
            </div>

            <div className="border-t border-[var(--border)] pt-3 space-y-1.5">
              <p className="text-xs font-semibold text-[var(--foreground)]">
                Declared Skillset ({student.skills.length})
              </p>
              <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                {student.skills.length > 0 ? student.skills.join(' · ') : 'No technical skills added yet.'}
              </p>
            </div>

            {student.achievements.length > 0 && (
              <div className="border-t border-[var(--border)] pt-3 space-y-1.5">
                <p className="text-xs font-semibold text-[var(--foreground)]">
                  Recent Achievements
                </p>
                <ul className="space-y-1.5 text-xs text-[var(--muted-foreground)]">
                  {student.achievements.slice(0, 3).map((ach) => (
                    <li key={ach.id} className="flex items-start justify-between gap-2">
                      <span className="text-[var(--foreground)]">{ach.title}</span>
                      <span className="shrink-0 font-mono text-[11px]">
                        {ach.verificationStatus === 'verified' ? 'Verified' : 'Pending'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </SurfaceCard>

          <SurfaceCard staggerMs={80} className="space-y-4">
            <div>
              <Heading level={3}>Company & Job Description</Heading>
              <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                Select an active campus drive or paste an external JD
              </p>
            </div>

            <Select
              label="Target Company Drive"
              value={selectedDriveId}
              onChange={(e) => setSelectedDriveId(e.target.value)}
              options={[
                ...drives.map((d) => ({
                  value: String(d.id),
                  label: `${d.companyName} — ${d.roleTitle}`,
                })),
                { value: 'all', label: 'All Active Campus Drives (General)' },
                { value: 'custom', label: 'Custom / External Job Description Only' },
              ]}
            />

            {selectedDrive && (
              <div className="space-y-2.5 border-t border-[var(--border)] pt-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-medium tabular-nums text-[var(--foreground)]">
                    {formatDriveCompensation(selectedDrive)}
                  </span>
                  <span className="text-[var(--muted-foreground)]">
                    {selectedDrive.location}
                    <span className="mx-1" aria-hidden="true">
                      ·
                    </span>
                    Min {selectedDrive.minCgpa.toFixed(1)} CGPA
                  </span>
                </div>

                <p className="text-xs text-[var(--foreground)]">
                  <span className="font-semibold">Eligibility Check: </span>
                  {selectedDrive.eligibilityPassed ? (
                    <span className="text-[var(--success)] font-medium">
                      Meets drive cutoffs
                    </span>
                  ) : (
                    <span className="text-[var(--warning)] font-medium">
                      {selectedDrive.eligibilityFailures.join('; ')}
                    </span>
                  )}
                </p>

                <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                  <span className="font-semibold text-[var(--foreground)]">Required: </span>
                  {selectedDrive.requiredSkills.join(' · ')}
                </p>

                <p className="text-xs leading-relaxed text-[var(--muted-foreground)] line-clamp-3">
                  {formatCleanDriveDescription(selectedDrive.description, selectedDrive)}
                </p>
              </div>
            )}

            <div className="border-t border-[var(--border)] pt-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--foreground)]">
                  Custom Company JD
                </span>
                <button
                  type="button"
                  onClick={() => setShowCustomJd((prev) => !prev)}
                  className="text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  {showCustomJd || selectedDriveId === 'custom' ? 'Hide JD Box' : 'Paste JD'}
                </button>
              </div>

              {(showCustomJd || selectedDriveId === 'custom' || customJd.trim().length > 0) && (
                <Textarea
                  label="Company Job Description Text"
                  rows={4}
                  value={customJd}
                  onChange={(e) => setCustomJd(e.target.value)}
                  placeholder="Paste role responsibilities, required tech stack, and eligibility criteria from a recruiter JD..."
                  hint="Included in system guidance alongside your Placify portfolio."
                />
              )}
            </div>
          </SurfaceCard>

          <SurfaceCard staggerMs={120} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                <Heading level={3}>Saved Sessions</Heading>
              </div>
              <span className="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                {savedSessions.length}
              </span>
            </div>

            {savedSessions.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                Conversations are automatically saved here once you send a prompt.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                {savedSessions.map((session) => {
                  const isActive = activeSessionId === session.id;
                  const updatedStr = new Date(session.updatedAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                  });
                  return (
                    <li key={session.id}>
                      <div
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 transition-colors',
                          isActive
                            ? 'border-[var(--primary)] bg-[var(--accent-surface)]/60'
                            : 'border-[var(--border)] bg-[var(--surface-muted)]/60 hover:border-[var(--border-strong)]',
                        )}
                      >
                        <button
                          type="button"
                          disabled={isLoadingSession || isSending}
                          onClick={() => void handleLoadSession(session.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer disabled:opacity-60"
                        >
                          <p className="truncate text-xs font-medium text-[var(--foreground)]">
                            {session.title}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] tabular-nums text-[var(--muted-foreground)]">
                            {session.messageCount} msgs · {updatedStr}
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete session ${session.title}`}
                          onClick={() => void handleDeleteSession(session.id)}
                          className="shrink-0 rounded p-1 text-[var(--muted-foreground)] hover:bg-[var(--surface)] hover:text-[var(--error)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </SurfaceCard>
        </div>

        {/* Right Multi-Turn Chat Thread */}
        <div className="lg:col-span-8">
          <SurfaceCard staggerMs={60} padding="none" className="flex flex-col overflow-hidden">
            {/* Coaching Mode Bar */}
            <div className="border-b border-[var(--line)] bg-[var(--card)] px-5 py-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  <span className="font-medium text-[var(--foreground)]">
                    Advising {student.fullName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedDrive
                      ? `${selectedDrive.companyName} (${selectedDrive.roleTitle})`
                      : customJd.trim()
                        ? 'Custom JD'
                        : 'Campus Drives Overview'}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  {model}
                </span>
              </div>

              <div className="overflow-x-auto pb-1 sm:pb-0">
                <div role="group" aria-label="Guidance bot coaching role" className="seg">
                  {FOCUS_OPTIONS.map((option) => {
                    const active = focusMode === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        data-active={active}
                        aria-pressed={active}
                        onClick={() => setFocusMode(option.value)}
                        className="min-h-[36px]"
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <p className="text-xs text-[var(--muted-foreground)]">
                {activeFocusOption.description}
              </p>
            </div>

            {/* Scrollable Conversation Thread */}
            <div
              role="log"
              aria-live="polite"
              aria-label="Placement guidance conversation"
              className="h-[460px] lg:h-[520px] overflow-y-auto px-5 py-5 space-y-5 bg-[var(--background)]/40"
            >
              {messages.length === 0 && !streamingText ? (
                <div className="flex h-full flex-col justify-between gap-6 py-2">
                  <div className="space-y-2 max-w-2xl">
                    <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--primary)]">
                      <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Context Loaded & Ready</span>
                    </div>
                    <Heading level={2}>
                      Ask about skills, project positioning, or interview prep
                    </Heading>
                    <Text muted>
                      Every reply evaluates {student.fullName}’s {student.skills.length} declared skills,{' '}
                      {student.projects.length} projects, and {student.achievements.length} achievements against{' '}
                      {selectedDrive
                        ? `${selectedDrive.companyName}’s ${selectedDrive.roleTitle} job description`
                        : 'selected company requirements'}.
                    </Text>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-[var(--muted-foreground)]">
                      Suggested Starting Questions
                    </p>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {starterPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={isSending}
                          onClick={() => void sendMessage(prompt)}
                          className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-left text-xs leading-relaxed text-[var(--foreground)] transition-colors hover:border-[var(--primary)] hover:bg-[var(--accent-surface)]/40 cursor-pointer disabled:opacity-50"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const timeStr = new Date(msg.timestamp).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <article
                        key={msg.id}
                        className={cn(
                          'flex flex-col gap-1.5',
                          isUser ? 'items-end' : 'items-start',
                        )}
                      >
                        <div className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--foreground)]">
                            {isUser ? (
                              <UserCheck className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                            ) : (
                              <MessageSquareText className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                            )}
                            {isUser ? user?.fullName ?? 'You' : 'Placify Guidance Bot'}
                          </span>
                          {msg.driveLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Briefcase className="h-3 w-3" aria-hidden="true" />
                                {msg.driveLabel}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{timeStr}</span>
                        </div>

                        <div
                          className={cn(
                            'max-w-[92%] sm:max-w-[85%] rounded-[var(--radius-lg)] border px-4 py-3',
                            isUser
                              ? 'border-[var(--primary)]/30 bg-[var(--accent-surface)] text-[var(--foreground)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]',
                          )}
                        >
                          {isUser ? (
                            <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                          ) : (
                            <div className="space-y-3">
                              <FormattedGuidanceProse content={msg.text} />
                              <div className="flex justify-end border-t border-[var(--border)] pt-2">
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(msg.id, msg.text)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check className="h-3 w-3 text-[var(--success)]" aria-hidden="true" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" aria-hidden="true" />
                                      Copy guidance
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}

                  {isSending && (
                    <article className="flex flex-col items-start gap-1.5">
                      <div className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--foreground)]">
                          <MessageSquareText className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
                          Placify Guidance Bot
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Writing response</span>
                      </div>
                      <div className="max-w-[92%] sm:max-w-[85%] rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                        {streamingText ? (
                          <FormattedGuidanceProse content={streamingText} />
                        ) : (
                          <p className="text-sm text-[var(--muted-foreground)]">
                            Analyzing skillset, verified projects, achievements, and job description...
                          </p>
                        )}
                      </div>
                    </article>
                  )}
                </>
              )}
              <div ref={threadEndRef} />
            </div>

            <Divider />

            {/* Composer */}
            <form onSubmit={handleSubmitForm} className="bg-[var(--surface)] px-5 py-4 space-y-3">
              {chatError && (
                <Alert
                  tone="error"
                  title="Placement Guidance Error"
                  description={chatError}
                />
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Textarea
                    label="Ask a follow-up placement question"
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleTextareaKeyDown}
                    disabled={isSending}
                    placeholder="e.g., How can I position my Distributed Ledger project for Infosys's Round 2 interview?"
                    hint="Press Enter to send, Shift+Enter for a new line. Multi-turn history is preserved."
                  />
                </div>
                <div className="shrink-0 sm:pb-5">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    isLoading={isSending}
                    disabled={!draft.trim()}
                    disabledReason="Type a placement question to send"
                    leftIcon={<Send className="h-4 w-4" aria-hidden="true" />}
                  >
                    Send
                  </Button>
                </div>
              </div>
            </form>
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
}
