import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

interface LiveAnnouncerContextValue {
  announce: (message: string, politeness?: 'polite' | 'assertive') => void;
}

const LiveAnnouncerContext = createContext<LiveAnnouncerContextValue | null>(null);

export function LiveAnnouncerProvider({ children }: { children: ReactNode }) {
  const [politeMsg, setPoliteMsg] = useState<string>('');
  const [assertiveMsg, setAssertiveMsg] = useState<string>('');

  const announce = useCallback(
    (message: string, politeness: 'polite' | 'assertive' = 'polite'): void => {
      if (politeness === 'assertive') {
        setAssertiveMsg('');
        window.requestAnimationFrame(() => setAssertiveMsg(message));
      } else {
        setPoliteMsg('');
        window.requestAnimationFrame(() => setPoliteMsg(message));
      }
    },
    [],
  );

  return (
    <LiveAnnouncerContext.Provider value={{ announce }}>
      {children}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {politeMsg}
      </div>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {assertiveMsg}
      </div>
    </LiveAnnouncerContext.Provider>
  );
}

export function useLiveAnnouncer(): LiveAnnouncerContextValue {
  const ctx = useContext(LiveAnnouncerContext);
  if (!ctx) {
    return {
      announce: () => undefined,
    };
  }
  return ctx;
}
