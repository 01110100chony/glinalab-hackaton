"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from "react";
import styles from "./LapLaceAssembly.module.css";

export type AssemblyPhase = "idle" | "assembling" | "settled";

export interface LapLaceAssemblyHandle {
  replay: () => void;
  skip: () => void;
}

interface LapLaceAssemblyProps {
  rootRef: RefObject<HTMLElement | null>;
  active?: boolean;
  onceKey?: string;
  revealWithClipPath?: boolean;
  onPhaseChange?: (phase: AssemblyPhase) => void;
}

interface TargetRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CURSOR_SPECS = [
  { label: "Estrutura", color: "#C5E8D5" },
  { label: "Interface", color: "#D6DDD7" },
  { label: "Tipografia", color: "#A7C7D8" },
  { label: "Composição", color: "#E7CE9D" },
] as const;

const TOTAL_DURATION_MS = 2650;
const FADE_START_MS = 2050;
const MOBILE_BREAKPOINT_PX = 600;

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function readSessionFlag(key: string | undefined): boolean {
  if (!key) return false;
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSessionFlag(key: string | undefined): void {
  if (!key) return;
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Ignore storage unavailability (private browsing / sandboxed frames).
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const LapLaceAssembly = forwardRef<LapLaceAssemblyHandle, LapLaceAssemblyProps>(
  function LapLaceAssembly(
    { rootRef, active = true, onceKey, revealWithClipPath = true, onPhaseChange },
    ref,
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const rafRef = useRef<number>(0);
    const autoTimerRef = useRef<number>(0);
    const animationsRef = useRef<Animation[]>([]);
    const targetsRef = useRef<HTMLElement[]>([]);
    const playingRef = useRef<boolean>(false);
    const hasAutoPlayedRef = useRef<boolean>(false);
    const onPhaseChangeRef = useRef(onPhaseChange);

    const [phase, setPhase] = useState<AssemblyPhase>("idle");

  useEffect(() => {
    onPhaseChangeRef.current = onPhaseChange;
  }, [onPhaseChange]);

  const setPhaseSafe = useCallback((next: AssemblyPhase) => {
    setPhase(next);
    onPhaseChangeRef.current?.(next);
  }, []);

  const stopResources = useCallback(() => {
    if (autoTimerRef.current) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = 0;
    }
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    playingRef.current = false;

    for (const anim of animationsRef.current) {
      try {
        anim.cancel();
      } catch {
        // Ignore already finished animations.
      }
    }
    animationsRef.current = [];

    for (const el of targetsRef.current) {
      el.style.removeProperty("clip-path");
    }
    targetsRef.current = [];

    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
  }, []);

  const settle = useCallback(() => {
    stopResources();
    setPhaseSafe("settled");
  }, [setPhaseSafe, stopResources]);

  const startAssembly = useCallback(
    (forceReplay: boolean) => {
      if (!active) {
        settle();
        return;
      }

      if (prefersReducedMotion()) {
        settle();
        return;
      }

      if (!forceReplay && readSessionFlag(onceKey)) {
        settle();
        return;
      }

      const root = rootRef.current;
      const canvas = canvasRef.current;
      if (!root || !canvas) {
        settle();
        return;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        settle();
        return;
      }

      // Cancel any pending auto-start timer or previous run before beginning.
      if (autoTimerRef.current) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = 0;
      }
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      for (const anim of animationsRef.current) {
        try {
          anim.cancel();
        } catch {
          // ignore
        }
      }
      animationsRef.current = [];

      const rawTargets = Array.from(
        root.querySelectorAll<HTMLElement>("[data-assembly-target]"),
      ).sort((a, b) => {
        const orderA = Number(a.dataset.assemblyTarget ?? "0");
        const orderB = Number(b.dataset.assemblyTarget ?? "0");
        return orderA - orderB;
      });

      if (rawTargets.length === 0) {
        settle();
        return;
      }

      // Single batched measurement before entering the animation loop.
      const rootBox = root.getBoundingClientRect();
      if (rootBox.width < 24 || rootBox.height < 24) {
        settle();
        return;
      }

      const rects: TargetRect[] = rawTargets.map((target) => {
        const r = target.getBoundingClientRect();
        return {
          x: r.left - rootBox.left,
          y: r.top - rootBox.top,
          w: r.width,
          h: r.height,
        };
      });

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = rootBox.width;
      const height = rootBox.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      targetsRef.current = rawTargets;
      playingRef.current = true;
      writeSessionFlag(onceKey);
      setPhaseSafe("assembling");

      const cursorCount = width < MOBILE_BREAKPOINT_PX ? Math.min(2, rects.length) : Math.min(4, rects.length);

      if (revealWithClipPath) {
        rawTargets.forEach((target, idx) => {
          if (typeof target.animate === "function") {
            const animation = target.animate(
              [
                { clipPath: "inset(0 100% 0 0)" },
                { clipPath: "inset(0 0% 0 0)" },
              ],
              {
                duration: 680,
                delay: 140 + idx * 210,
                easing: "cubic-bezier(0.2, 0.75, 0.2, 1)",
                fill: "both",
              },
            );
            animationsRef.current.push(animation);
          }
        });
      }

      let startedAt: number | null = null;

      const drawFrame = (now: number) => {
        if (!playingRef.current) return;
        if (startedAt === null) {
          startedAt = now;
        }
        const elapsed = now - startedAt;
        ctx.clearRect(0, 0, width, height);

        if (elapsed >= TOTAL_DURATION_MS) {
          settle();
          return;
        }

        const globalFade =
          elapsed > FADE_START_MS
            ? Math.max(0, 1 - (elapsed - FADE_START_MS) / (TOTAL_DURATION_MS - FADE_START_MS))
            : 1;

        for (let i = 0; i < cursorCount; i += 1) {
          const rect = rects[i % rects.length];
          const spec = CURSOR_SPECS[i % CURSOR_SPECS.length];
          const cursorStart = 90 + i * 210;
          const localTime = elapsed - cursorStart;
          if (localTime < 0) continue;

          const arriveProgress = Math.min(1, localTime / 430);
          const traceProgress = Math.max(0, Math.min(1, (localTime - 430) / 960));

          const startX = i % 2 === 0 ? -28 : width + 18;
          const startY = i < 2 ? height * 0.14 : height * 0.74;

          let x = startX + (rect.x - startX) * easeOutCubic(arriveProgress);
          let y = startY + (rect.y - startY) * easeOutCubic(arriveProgress);

          if (arriveProgress >= 1) {
            const perimeter = Math.max(1, 2 * (rect.w + rect.h));
            let dist = traceProgress * perimeter;
            if (dist < rect.w) {
              x = rect.x + dist;
              y = rect.y;
            } else if ((dist -= rect.w) < rect.h) {
              x = rect.x + rect.w;
              y = rect.y + dist;
            } else if ((dist -= rect.h) < rect.w) {
              x = rect.x + rect.w - dist;
              y = rect.y + rect.h;
            } else {
              dist -= rect.w;
              x = rect.x;
              y = rect.y + Math.max(0, rect.h - dist);
            }
          }

          ctx.save();
          ctx.globalAlpha = globalFade;

          // Drafting contour & corner handles appear once the cursor lands on its target.
          if (arriveProgress >= 1) {
            const pad = 4;
            const outlineAlpha = globalFade * (0.35 + 0.55 * Math.min(1, traceProgress * 1.4));
            ctx.globalAlpha = outlineAlpha;
            ctx.strokeStyle = spec.color;
            ctx.lineWidth = 1;
            ctx.strokeRect(rect.x - pad, rect.y - pad, rect.w + pad * 2, rect.h + pad * 2);

            const corners: ReadonlyArray<[number, number]> = [
              [rect.x - pad, rect.y - pad],
              [rect.x + rect.w + pad, rect.y - pad],
              [rect.x - pad, rect.y + rect.h + pad],
              [rect.x + rect.w + pad, rect.y + rect.h + pad],
            ];
            ctx.fillStyle = spec.color;
            for (const [cx, cy] of corners) {
              ctx.fillRect(cx - 2, cy - 2, 4, 4);
            }
          }

          // Pointer cursor + crisp label pill
          ctx.globalAlpha = globalFade;
          ctx.translate(x, y);
          ctx.fillStyle = spec.color;
          ctx.strokeStyle = "#102017";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, 17);
          ctx.lineTo(4.8, 12.5);
          ctx.lineTo(9.4, 20.5);
          ctx.lineTo(13, 18.8);
          ctx.lineTo(8.5, 11.4);
          ctx.lineTo(15.6, 11.4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.font = '500 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
          const textWidth = ctx.measureText(spec.label).width;
          const badgeWidth = textWidth + 12;
          const badgeHeight = 19;
          const badgeX = Math.max(-x + 6, Math.min(16, width - x - badgeWidth - 8));
          const badgeY = y > height - 48 ? -24 : 21;

          ctx.fillStyle = spec.color;
          roundedRectPath(ctx, badgeX, badgeY, badgeWidth, badgeHeight, 4);
          ctx.fill();

          ctx.fillStyle = "#13251A";
          ctx.fillText(spec.label, badgeX + 6, badgeY + 13);

          ctx.restore();
        }

        rafRef.current = window.requestAnimationFrame(drawFrame);
      };

      rafRef.current = window.requestAnimationFrame(drawFrame);
    },
    [active, onceKey, revealWithClipPath, rootRef, settle, setPhaseSafe],
  );

  useImperativeHandle(
    ref,
    () => ({
      replay: () => {
        startAssembly(true);
      },
      skip: () => {
        settle();
      },
    }),
    [settle, startAssembly],
  );

  // Initial once-per-session run when active
  useEffect(() => {
    if (!active) {
      stopResources();
      return;
    }

    if (hasAutoPlayedRef.current) return;
    hasAutoPlayedRef.current = true;

    autoTimerRef.current = window.setTimeout(() => {
      autoTimerRef.current = 0;
      startAssembly(false);
    }, 90);

    return () => {
      stopResources();
    };
  }, [active, startAssembly, stopResources]);

  // Environmental listeners: Escape, visibilitychange, reduced-motion change, ResizeObserver, IntersectionObserver
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && playingRef.current) {
        settle();
      }
    };

    const handleVisibility = () => {
      if (document.hidden && playingRef.current) {
        settle();
      }
    };

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    const handleReducedMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches && playingRef.current) {
        settle();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("visibilitychange", handleVisibility);
    mediaQuery?.addEventListener("change", handleReducedMotionChange);

    let resizeObserver: ResizeObserver | null = null;
    let intersectionObserver: IntersectionObserver | null = null;
    const root = rootRef.current;

    if (root && typeof ResizeObserver !== "undefined") {
      let initialObserved = false;
      resizeObserver = new ResizeObserver(() => {
        if (!initialObserved) {
          initialObserved = true;
          return;
        }
        if (playingRef.current) {
          settle();
        }
      });
      resizeObserver.observe(root);
    }

    if (root && typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry && !entry.isIntersecting && playingRef.current) {
            settle();
          }
        },
        { threshold: 0.05 },
      );
      intersectionObserver.observe(root);
    }

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("visibilitychange", handleVisibility);
      mediaQuery?.removeEventListener("change", handleReducedMotionChange);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
    };
  }, [rootRef, settle]);

  const isAssembling = active && phase === "assembling";

  return (
    <>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        aria-hidden="true"
        hidden={!isAssembling}
        data-assembly-phase={active ? phase : "settled"}
      />
      {isAssembling ? (
        <button
          type="button"
          className={styles.skipButton}
          onClick={settle}
          data-testid="assembly-skip"
        >
          Pular animação · Esc
        </button>
      ) : null}
    </>
  );
});
