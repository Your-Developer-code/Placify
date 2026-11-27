import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquarePlus } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import {
  UX_FEEDBACK_CATEGORIES,
  createUxFeedbackSchema,
  type PlatformPublicConfig,
  type UxFeedbackCategory,
  type UxFeedbackRecord,
} from '../contracts/index.ts';
import { apiRequest } from '../lib/api-client.ts';
import { useAuth } from './AuthContext.tsx';
import { useLiveAnnouncer } from './LiveAnnouncerContext.tsx';
import { ModalDialog, useToast } from '../components/composites/index.ts';
import { Alert, Button, Select, Textarea } from '../components/primitives/index.ts';

const DEFAULT_PUBLIC_CONFIG: PlatformPublicConfig = {
  enableGuidanceBot: true,
  enableStudentSelfSignup: true,
  enableRecruiterInvites: true,
  maintenanceBanner: null,
};

interface PlatformContextValue {
  config: PlatformPublicConfig;
  isLoading: boolean;
  openFeedbackModal: () => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

const CATEGORY_LABELS: Readonly<Record<UxFeedbackCategory, string>> = {
  ux_improvement: 'UX & Clarity Improvement',
  bug: 'Bug / Unexpected Behavior',
  feature_request: 'Feature Suggestion',
};

export function PlatformProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { announce } = useLiveAnnouncer();

  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [category, setCategory] = useState<UxFeedbackCategory>('ux_improvement');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const publicQuery = useQuery({
    queryKey: ['platform', 'public'],
    queryFn: () => apiRequest<PlatformPublicConfig>('/api/platform/public'),
    staleTime: 60_000,
  });

  const submitMutation = useMutation({
    mutationFn: (payload: {
      routePath: string;
      category: UxFeedbackCategory;
      message: string;
    }) =>
      apiRequest<UxFeedbackRecord>('/api/platform/feedback', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['platform', 'studio'] });
      setFeedbackOpen(false);
      setMessage('');
      setFormError(null);
      announce('Product feedback submitted to Platform Studio');
      pushToast({
        tone: 'success',
        title: 'Feedback Sent',
        description: 'Your campus UX report is queued for Platform Studio review.',
      });
    },
    onError: (err: unknown) => {
      setFormError(err instanceof Error ? err.message : 'Unable to submit UX feedback');
    },
  });

  const handleOpenFeedback = (): void => {
    setFormError(null);
    setFeedbackOpen(true);
  };

  const handleSubmitFeedback = (): void => {
    setFormError(null);
    const parsed = createUxFeedbackSchema.safeParse({
      routePath: location.pathname || '/',
      category,
      message: message.trim(),
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please enter at least 10 characters');
      return;
    }
    submitMutation.mutate(parsed.data);
  };

  const config = publicQuery.data ?? DEFAULT_PUBLIC_CONFIG;

  return (
    <PlatformContext.Provider
      value={{
        config,
        isLoading: publicQuery.isLoading,
        openFeedbackModal: handleOpenFeedback,
      }}
    >
      {children}

      {user && (
        <ModalDialog
          isOpen={feedbackOpen}
          onClose={() => setFeedbackOpen(false)}
          title="Share Campus UX Feedback"
          description={`Route context: ${location.pathname || '/'} · Reviewed directly in Admin Platform Studio.`}
          size="md"
          footer={
            <>
              <Button variant="outline" onClick={() => setFeedbackOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                isLoading={submitMutation.isPending}
                leftIcon={<MessageSquarePlus className="h-4 w-4" aria-hidden="true" />}
                onClick={handleSubmitFeedback}
              >
                Submit Feedback
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {formError && (
              <Alert tone="error" title="Check Feedback Form" description={formError} />
            )}
            <Select
              label="Feedback Category"
              value={category}
              onChange={(e) => setCategory(e.target.value as UxFeedbackCategory)}
              options={UX_FEEDBACK_CATEGORIES.map((cat) => ({
                value: cat,
                label: CATEGORY_LABELS[cat],
              }))}
            />
            <Textarea
              label="What worked well or felt confusing on this screen?"
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Example: On mobile, the drive deadline column could be highlighted first..."
              hint="Minimum 10 characters. Do not include passwords or sensitive private tokens."
            />
          </div>
        </ModalDialog>
      )}
    </PlatformContext.Provider>
  );
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    return {
      config: DEFAULT_PUBLIC_CONFIG,
      isLoading: false,
      openFeedbackModal: () => undefined,
    };
  }
  return ctx;
}
