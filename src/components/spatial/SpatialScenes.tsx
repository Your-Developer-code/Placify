import { Lock } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { useCountUp, useHeroStackPointer, usePrefersReducedMotion } from '../../lib/motion.ts';

/* ============================================================================
 * 1. Spatial Atmosphere + 70-Particle Interactive Depth Canvas
 * ========================================================================== */

interface DepthParticle {
  x: number;
  y: number;
  z: number;
}

export function SpatialAtmosphere() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);
    let mx = 0;
    let my = 0;
    let rafId = 0;
    let color = '#3b82f6';
    let lastDrawMs = 0;

    const readAccentColor = () => {
      const cssAcc = getComputedStyle(document.documentElement)
        .getPropertyValue('--acc')
        .trim();
      if (cssAcc) color = cssAcc;
    };
    readAccentColor();

    const themeObserver = new MutationObserver(() => {
      readAccentColor();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });

    const particles: DepthParticle[] = Array.from({ length: 36 }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: Math.random() * 0.9 + 0.1,
    }));

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && width > 0 && height > 0) {
        mx = event.clientX / width - 0.5;
        my = event.clientY / height - 0.5;
      }
    };

    const draw = (now: number) => {
      if (!ctx) return;
      if (document.hidden) {
        rafId = 0;
        return;
      }

      // Pace background canvas smoothly (~30fps) to leave main-thread headroom for UI interactions
      if (now - lastDrawMs >= 32 || lastDrawMs === 0) {
        lastDrawMs = now;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = color;

        for (const p of particles) {
          if (!reducedMotion) {
            p.y -= 0.0005 * p.z;
            if (p.y < 0) p.y = 1;
          }
          const x = p.x * width - mx * 45 * p.z;
          const y = p.y * height - my * 45 * p.z;
          ctx.globalAlpha = 0.2 + p.z * 0.42;
          ctx.beginPath();
          ctx.arc(x, y, p.z * 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && !reducedMotion && !rafId) {
        lastDrawMs = 0;
        rafId = window.requestAnimationFrame(draw);
      }
    };

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    rafId = window.requestAnimationFrame(draw);

    return () => {
      themeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  return (
    <div className="atmo" aria-hidden="true">
      <div className="aurora" />
      <div className="orb a" />
      <div className="orb b" />
      <div className="floor" />
      <div className="horizon" />
      <canvas ref={canvasRef} id="fx" />
      <div className="grain" />
    </div>
  );
}

/* ============================================================================
 * 2. Signature 3D Career Core & Auto-Spinning Security Core
 * CRITICAL: Zero backdrop-filter on .stage or .core parents
 * ========================================================================== */

export interface CoreTelemetryChip {
  text: string;
  left: string;
  top: string;
  z: number;
  delaySec: number;
}

export interface CareerCore3DProps {
  mode?: 'career' | 'security';
  readinessPercent?: number;
  centerLabel?: string;
  chips?: readonly CoreTelemetryChip[];
  className?: string;
}

export function CareerCore3D({
  mode = 'career',
  readinessPercent = 0,
  centerLabel = '',
  chips = [],
  className,
}: CareerCore3DProps) {
  const isSecurity = mode === 'security';
  const stagePointer = useHeroStackPointer<HTMLDivElement>(!isSecurity);
  const animatedReadiness = useCountUp(Math.round(readinessPercent), 950);
  const gradId = useId();

  const circumference = 2 * Math.PI * 48;
  const clamped = Math.max(0, Math.min(100, readinessPercent));
  const strokeDasharray = `${(circumference * (clamped / 100)).toFixed(1)} 999`;

  const topFaceContent: ReactNode = isSecurity ? (
    <div className="flex flex-col items-center justify-center gap-1.5 text-center px-2">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent-surface)] text-[var(--primary)] shadow-[0_0_24px_var(--glow)]">
        <Lock className="h-8 w-8" aria-hidden="true" />
      </div>
      <span className="font-mono text-[10px] font-bold tracking-wider uppercase text-[var(--muted-foreground)]">
        HMAC · RBAC Guard
      </span>
    </div>
  ) : (
    <div className="text-center">
      <svg
        width="112"
        height="112"
        viewBox="0 0 120 120"
        role="img"
        aria-label={`Readiness ${Math.round(clamped)} percent`}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--acc)" />
            <stop offset="100%" stopColor="var(--acc2)" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="48" fill="none" stroke="var(--line)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r="48"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={strokeDasharray}
          transform="rotate(-90 60 60)"
          style={{ filter: 'drop-shadow(0 0 6px var(--glow))' }}
        />
        <text
          x="60"
          y="67"
          textAnchor="middle"
          fontSize="24"
          fontWeight="800"
          fill="var(--ink)"
          className="font-mono tabular-nums"
        >
          {animatedReadiness}%
        </text>
      </svg>
      {centerLabel && (
        <div className="font-mono text-[10px] font-bold tracking-wide text-[var(--foreground)] -mt-1">
          {centerLabel}
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={stagePointer.ref}
      onPointerMove={stagePointer.onPointerMove}
      onPointerLeave={stagePointer.onPointerLeave}
      className={cn('stage', className)}
      aria-hidden="true"
    >
      <div className={cn('core', isSecurity && 'spin')}>
        <div className="plate p1" />
        <div className="plate p2" />
        <div className="plate p3" />
        <div className="orbit r2" />
        <div className="orbit" />
        <div className="beam" />
        <div className="beam b2" />
        <div className="plate p4">{topFaceContent}</div>

        {chips.map((chip, idx) => (
          <span
            key={`${chip.text}-${idx}`}
            className="chip3"
            style={{
              left: chip.left,
              top: chip.top,
              transform: `translateZ(${chip.z}px) rotateZ(38deg) rotateX(-60deg)`,
              animationDelay: `${chip.delaySec}s`,
            }}
          >
            {chip.text}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. Signature 3D Extruded Isometric Hiring Skyline Funnel
 * CRITICAL: Zero backdrop-filter inside .sky / .sk3
 * ========================================================================== */

export interface SkylineStageItem {
  id: string;
  label: string;
  count: number;
  hue?: number;
  detail?: string;
}

const DEFAULT_STAGE_HUES = [217, 204, 224, 198, 212] as const;
const DEFAULT_RX = 56;
const DEFAULT_RZ = -36;

export function HiringSkyline3D({
  items,
  ariaLabel,
  emptyLabel = 'No pipeline stages recorded yet',
  className,
}: {
  items: readonly SkylineStageItem[];
  ariaLabel: string;
  emptyLabel?: string;
  className?: string;
}) {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [isCustomTilt, setIsCustomTilt] = useState(false);
  const sk3Ref = useRef<HTMLDivElement | null>(null);
  const skyRectRef = useRef<DOMRect | null>(null);
  const tiltRafRef = useRef<number>(0);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    return () => {
      if (tiltRafRef.current) {
        window.cancelAnimationFrame(tiltRafRef.current);
      }
    };
  }, []);

  const normalized = useMemo(() => {
    const visible = items.slice(0, 5);
    const maxCount = Math.max(1, ...visible.map((s) => s.count));
    const totalCount = visible.reduce((sum, s) => sum + Math.max(0, s.count), 0);
    return visible.map((item, idx) => {
      const ratio = item.count / maxCount;
      // Calibrated height (18px–138px) keeps ceiling caps and white badges 100% inside .sky bounds
      const heightPx = item.count > 0 ? Math.round(36 + ratio * 102) : 16;
      const hue = item.hue ?? DEFAULT_STAGE_HUES[idx % DEFAULT_STAGE_HUES.length] ?? 217;
      const sharePercent = totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0;
      return {
        ...item,
        index: idx,
        heightPx,
        hue,
        sharePercent,
      };
    });
  }, [items]);

  if (normalized.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--muted-foreground)]">
        {emptyLabel}
      </div>
    );
  }

  const activeStage = normalized.find((s) => s.id === focusedId) ?? null;
  const stepX = 62;
  const trackWidthPx = Math.max(180, (normalized.length - 1) * stepX + 46);

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || event.pointerType === 'touch') return;
    if (!skyRectRef.current) {
      skyRectRef.current = event.currentTarget.getBoundingClientRect();
    }
    const rect = skyRectRef.current;
    if (rect.width <= 0 || rect.height <= 0) return;

    const clientX = event.clientX;
    const clientY = event.clientY;
    if (!isCustomTilt) {
      setIsCustomTilt(true);
    }

    if (tiltRafRef.current) return;
    tiltRafRef.current = window.requestAnimationFrame(() => {
      tiltRafRef.current = 0;
      const el = sk3Ref.current;
      if (!el) return;
      const nx = Math.max(-0.5, Math.min(0.5, (clientX - rect.left) / rect.width - 0.5));
      const ny = Math.max(-0.5, Math.min(0.5, (clientY - rect.top) / rect.height - 0.5));
      el.style.setProperty('--rx', `${(DEFAULT_RX - ny * 8).toFixed(1)}deg`);
      el.style.setProperty('--rz', `${(DEFAULT_RZ + nx * 12).toFixed(1)}deg`);
    });
  };

  const handleStagePointerLeave = () => {
    skyRectRef.current = null;
    if (tiltRafRef.current) {
      window.cancelAnimationFrame(tiltRafRef.current);
      tiltRafRef.current = 0;
    }
    if (sk3Ref.current) {
      sk3Ref.current.style.setProperty('--rx', `${DEFAULT_RX}deg`);
      sk3Ref.current.style.setProperty('--rz', `${DEFAULT_RZ}deg`);
    }
    if (isCustomTilt) {
      setIsCustomTilt(false);
    }
  };

  return (
    <div className={cn('space-y-3', className)} role="region" aria-label={ariaLabel}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
        <div className="flex items-center gap-2">
          <span>Interactive 3D Cobalt Glass Extrusion</span>
          {isCustomTilt && (
            <button
              type="button"
              onClick={handleStagePointerLeave}
              className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)] hover:border-[var(--primary)] cursor-pointer"
            >
              Reset angle
            </button>
          )}
        </div>
        <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--foreground)]">
          {activeStage
            ? `${activeStage.label}: ${activeStage.count} (${activeStage.sharePercent}%)${
                activeStage.detail ? ` · ${activeStage.detail}` : ''
              }`
            : 'Move pointer to tilt · Hover or focus a column to inspect'}
        </span>
      </div>

      <div
        className="sky"
        onPointerMove={handleStagePointerMove}
        onPointerLeave={handleStagePointerLeave}
      >
        <div
          ref={sk3Ref}
          className="sk3"
          style={
            {
              width: `${trackWidthPx}px`,
              '--rx': `${DEFAULT_RX}deg`,
              '--rz': `${DEFAULT_RZ}deg`,
            } as CSSProperties
          }
        >
          <div className="sfloor" />
          {normalized.map((stage) => {
            const isActive = focusedId === stage.id;
            return (
              <div
                key={stage.id}
                tabIndex={0}
                role="img"
                aria-label={`${stage.label}: ${stage.count} (${stage.sharePercent}%)`}
                data-active={isActive ? 'true' : undefined}
                onMouseEnter={() => setFocusedId(stage.id)}
                onMouseLeave={() => setFocusedId(null)}
                onFocus={() => setFocusedId(stage.id)}
                onBlur={() => setFocusedId(null)}
                className="bar"
                style={
                  {
                    left: `${stage.index * stepX}px`,
                    '--ht': `${stage.heightPx}px`,
                    '--bh': stage.hue,
                    '--i': stage.index,
                  } as CSSProperties
                }
              >
                <span className="pad" aria-hidden="true" />
                <i className="a" />
                <i className="b" />
                <i className="c" />
                <i className="d" />
                <i className="t" />
                <span className="cap-badge">{stage.count}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="leg font-mono tabular-nums text-[var(--foreground)]">
        {normalized.map((stage) => {
          const isActive = focusedId === stage.id;
          return (
            <button
              key={stage.id}
              type="button"
              onMouseEnter={() => setFocusedId(stage.id)}
              onMouseLeave={() => setFocusedId(null)}
              onFocus={() => setFocusedId(stage.id)}
              onBlur={() => setFocusedId(null)}
              style={{ '--bh': stage.hue } as CSSProperties}
              className={cn(
                'inline-flex items-center rounded-lg border px-2.5 py-1 transition-colors cursor-pointer',
                isActive
                  ? 'border-[var(--primary)] bg-[var(--accent-surface)]'
                  : 'border-transparent hover:border-[var(--border)]',
              )}
            >
              <span>{stage.label}</span>
              <strong className="ml-1.5">{stage.count}</strong>
            </button>
          );
        })}
      </div>
    </div>
  );
}
