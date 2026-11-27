import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent): void => {
      setReduced(event.matches);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export function useCountUp(target: number, durationMs = 550): number {
  const reducedMotion = usePrefersReducedMotion();
  const [display, setDisplay] = useState<number>(() => (reducedMotion ? target : 0));
  const lastValueRef = useRef<number>(reducedMotion ? target : 0);

  useEffect(() => {
    if (reducedMotion || !Number.isFinite(target)) {
      lastValueRef.current = target;
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number): void => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(target * eased);
      if (next !== lastValueRef.current) {
        lastValueRef.current = next;
        setDisplay(next);
      }
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs, reducedMotion]);

  return display;
}

export function usePointerTilt<T extends HTMLElement = HTMLElement>(enabled: boolean) {
  const ref = useRef<T | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number>(0);
  const reducedMotion = usePrefersReducedMotion();
  const active = enabled && !reducedMotion;

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const onPointerMove = (event: ReactPointerEvent<T>): void => {
    if (!active || event.pointerType !== 'mouse' || !ref.current) {
      return;
    }
    if (!rectRef.current) {
      rectRef.current = ref.current.getBoundingClientRect();
    }
    const rect = rectRef.current;
    if (rect.width === 0 || rect.height === 0) return;

    const clientX = event.clientX;
    const clientY = event.clientY;

    if (rafRef.current) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = 0;
      const el = ref.current;
      if (!el) return;
      const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      el.style.setProperty('--rx', `${(0.5 - y) * 6}deg`);
      el.style.setProperty('--ry', `${(x - 0.5) * 6}deg`);
      el.style.setProperty('--gx', `${x * 100}%`);
      el.style.setProperty('--gy', `${y * 100}%`);
      el.style.setProperty('--go', '1');
    });
  };

  const onPointerLeave = (): void => {
    rectRef.current = null;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (!ref.current) return;
    ref.current.style.setProperty('--rx', '0deg');
    ref.current.style.setProperty('--ry', '0deg');
    ref.current.style.setProperty('--go', '0');
  };

  return { ref, onPointerMove, onPointerLeave, isTiltActive: active };
}

export function useHeroStackPointer<T extends HTMLElement = HTMLElement>(enabled = true) {
  const ref = useRef<T | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number>(0);
  const reducedMotion = usePrefersReducedMotion();
  const active = enabled && !reducedMotion;

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const onPointerMove = (event: ReactPointerEvent<T>): void => {
    if (!active || event.pointerType !== 'mouse' || !ref.current) {
      return;
    }
    if (!rectRef.current) {
      rectRef.current = ref.current.getBoundingClientRect();
    }
    const rect = rectRef.current;
    if (rect.width === 0 || rect.height === 0) return;

    const clientX = event.clientX;
    const clientY = event.clientY;

    if (rafRef.current) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = 0;
      const el = ref.current;
      if (!el) return;
      const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      el.style.setProperty('--px', `${(0.5 - y) * 12}deg`);
      el.style.setProperty('--py', `${(x - 0.5) * 26}deg`);
    });
  };

  const onPointerLeave = (): void => {
    rectRef.current = null;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (!ref.current) return;
    ref.current.style.setProperty('--px', '0deg');
    ref.current.style.setProperty('--py', '0deg');
  };

  return { ref, onPointerMove, onPointerLeave };
}
