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
  showRulers?: boolean;
  onPhaseChange?: (phase: AssemblyPhase) => void;
}

type LayerKind = "frame" | "text" | "leaf";

interface LocalRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface LineRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface BuildLayer {
  el: HTMLElement;
  kind: LayerKind;
  parent: BuildLayer | null;
  state: 0 | 1 | 2; // 0 = queued, 1 = constructing, 2 = built
  chars: number;
  rect: LocalRect;
  lines: LineRect[];
}

interface SelectionBox {
  layer: BuildLayer;
  p: number;
  doneAt: number;
}

interface CursorAgent {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ang: number;
  want: number;
  tx: number;
  ty: number;
  k: number;
  color: string;
  name: string;
  phase: "idle" | "travel" | "draw" | "type" | "fill";
  t0: number;
  tag: number;
  beam: boolean;
  cx: number;
  cy: number;
  ch: number;
  job: BuildLayer | null;
  box: SelectionBox | null;
}

const DARK_PALETTE = [
  { name: "Estrutura", color: "#C5E8D5" },
  { name: "Tipografia", color: "#7DD3FC" },
  { name: "Interface", color: "#6EE7B7" },
  { name: "Composição", color: "#E7CE9D" },
  { name: "Precisão", color: "#FFB0A3" },
  { name: "Evidência", color: "#C4B5FD" },
] as const;

const LIGHT_PALETTE = [
  { name: "Estrutura", color: "#165B3F" },
  { name: "Tipografia", color: "#0369A1" },
  { name: "Interface", color: "#0F766E" },
  { name: "Composição", color: "#9A6700" },
  { name: "Precisão", color: "#B33A2E" },
  { name: "Evidência", color: "#6D28D9" },
] as const;

const ARROW_NOSE_ANGLE = Math.atan2(-10, -5);
const SCAN_BURST_MS = 220;
const DRAW_MS = 250;
const FILL_MS = 240;
const BOX_FADE_MS = 380;
const END_FADE_MS = 420;
const MAX_BUILD_MS = 6500;
const MOBILE_BREAKPOINT = 640;

function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

function wrapAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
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
    // Ignore storage unavailability
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, Math.max(0, w / 2), Math.max(0, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function traceArrowPath(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 15.5);
  ctx.lineTo(4.2, 11.6);
  ctx.lineTo(7.1, 18);
  ctx.lineTo(9.6, 16.9);
  ctx.lineTo(6.8, 10.7);
  ctx.lineTo(12.4, 10.7);
  ctx.closePath();
}

function measureTextLines(el: HTMLElement, elRect: DOMRect): LineRect[] {
  if (typeof document === "undefined" || typeof document.createRange !== "function") {
    return [];
  }
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const lines: LineRect[] = [];
  let node = walker.nextNode();
  while (node) {
    if ((node.textContent ?? "").trim().length > 0) {
      range.selectNodeContents(node);
      for (const clientRect of Array.from(range.getClientRects())) {
        if (clientRect.width < 1 || clientRect.height < 1) continue;
        const midY = (clientRect.top + clientRect.bottom) / 2 - elRect.top;
        const existing = lines.find((line) => midY > line.top && midY < line.bottom);
        if (existing) {
          existing.left = Math.min(existing.left, clientRect.left - elRect.left);
          existing.right = Math.max(existing.right, clientRect.right - elRect.left);
          existing.top = Math.min(existing.top, clientRect.top - elRect.top);
          existing.bottom = Math.max(existing.bottom, clientRect.bottom - elRect.top);
        } else {
          lines.push({
            top: clientRect.top - elRect.top,
            bottom: clientRect.bottom - elRect.top,
            left: clientRect.left - elRect.left,
            right: clientRect.right - elRect.left,
          });
        }
      }
    }
    node = walker.nextNode();
  }
  lines.sort((a, b) => a.top - b.top);
  return lines;
}

function applyTextReveal(layer: BuildLayer, agent: CursorAgent, progress: number): void {
  const clamped = Math.max(0, Math.min(1, progress));
  const { lines, rect } = layer;

  if (lines.length <= 1) {
    layer.el.style.clipPath = `inset(0 ${(1 - clamped) * 100}% 0 0)`;
    agent.cx = rect.left + rect.width * clamped;
    agent.cy = rect.top;
    agent.ch = Math.max(14, lines[0] ? lines[0].bottom - lines[0].top : rect.height);
    return;
  }

  let totalRun = 0;
  for (const line of lines) {
    totalRun += Math.max(1, line.right - line.left);
  }
  let remaining = clamped * totalRun;
  let lineIndex = 0;
  while (
    lineIndex < lines.length - 1 &&
    remaining > Math.max(1, lines[lineIndex].right - lines[lineIndex].left)
  ) {
    remaining -= Math.max(1, lines[lineIndex].right - lines[lineIndex].left);
    lineIndex += 1;
  }

  const currentLine = lines[lineIndex];
  const cursorLocalX =
    currentLine.left + Math.min(remaining, Math.max(1, currentLine.right - currentLine.left));
  const upperY = lineIndex > 0 ? (lines[lineIndex - 1].bottom + currentLine.top) / 2 : -18;
  const lowerY =
    lineIndex < lines.length - 1 ? (currentLine.bottom + lines[lineIndex + 1].top) / 2 : rect.height + 18;

  layer.el.style.clipPath = `polygon(-18px -18px, calc(100% + 18px) -18px, calc(100% + 18px) ${upperY}px, ${cursorLocalX}px ${upperY}px, ${cursorLocalX}px ${lowerY}px, -18px ${lowerY}px)`;
  agent.cx = rect.left + cursorLocalX;
  agent.cy = rect.top + currentLine.top;
  agent.ch = Math.max(12, currentLine.bottom - currentLine.top);
}

export const LapLaceAssembly = forwardRef<LapLaceAssemblyHandle, LapLaceAssemblyProps>(
  function LapLaceAssembly(
    { rootRef, active = true, onceKey, showRulers = true, onPhaseChange },
    ref,
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const hudRef = useRef<HTMLDivElement | null>(null);
    const rafRef = useRef<number>(0);
    const autoTimerRef = useRef<number>(0);
    const layersRef = useRef<BuildLayer[]>([]);
    const playingRef = useRef<boolean>(false);
    const hasAutoPlayedRef = useRef<boolean>(false);
    const onPhaseChangeRef = useRef(onPhaseChange);

    const [phase, setPhase] = useState<AssemblyPhase>("idle");
    const [hudStats, setHudStats] = useState<{ built: number; total: number; isLight: boolean }>({
      built: 0,
      total: 0,
      isLight: false,
    });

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

      for (const layer of layersRef.current) {
        layer.el.removeAttribute("data-swarm-hide");
        layer.el.style.removeProperty("clip-path");
      }
      layersRef.current = [];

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
        if (!active || prefersReducedMotion()) {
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

        // Clean up any previous run or pending auto-timer before measuring fresh geometry.
        stopResources();

        const rootBox = root.getBoundingClientRect();
        if (rootBox.width < 24 || rootBox.height < 24) {
          settle();
          return;
        }

        const candidates = Array.from(root.querySelectorAll<HTMLElement>("[data-build-layer]"));
        const layerMap = new Map<HTMLElement, BuildLayer>();
        const layers: BuildLayer[] = [];

        // Single batched DOM measurement for all candidate layers.
        for (const el of candidates) {
          const elRect = el.getBoundingClientRect();
          if (elRect.width < 2 || elRect.height < 2) continue;
          const computed = window.getComputedStyle(el);
          if (computed.display === "none" || computed.visibility === "hidden") continue;

          const attr = el.getAttribute("data-build-layer");
          const kind: LayerKind = attr === "frame" || attr === "text" ? attr : "leaf";

          const layer: BuildLayer = {
            el,
            kind,
            parent: null,
            state: 0,
            chars: (el.textContent ?? "").trim().length,
            rect: {
              left: elRect.left - rootBox.left,
              top: elRect.top - rootBox.top,
              width: elRect.width,
              height: elRect.height,
            },
            lines: kind === "text" ? measureTextLines(el, elRect) : [],
          };
          layerMap.set(el, layer);
          layers.push(layer);
        }

        if (layers.length === 0) {
          settle();
          return;
        }

        // Link parent -> child dependencies; promote any parent leaf to frame.
        for (const layer of layers) {
          let p = layer.el.parentElement;
          while (p && !layerMap.has(p)) {
            p = p.parentElement;
          }
          if (p) {
            const parentLayer = layerMap.get(p)!;
            layer.parent = parentLayer;
            if (parentLayer.kind === "leaf") {
              parentLayer.kind = "frame";
            }
          }
        }

        // Apply initial hidden state only via transient client attribute (stripped on completion/escape).
        for (const layer of layers) {
          layer.el.setAttribute("data-swarm-hide", layer.kind);
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const width = rootBox.width;
        const height = rootBox.height;
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));

        const isLightTheme =
          document.documentElement.getAttribute("data-theme") === "alabaster-mono";
        const palette = isLightTheme ? LIGHT_PALETTE : DARK_PALETTE;
        const agentCount = width < MOBILE_BREAKPOINT ? 3 : Math.min(6, layers.length + 1);
        const cx = width * 0.5;
        const cy = height * 0.48;

        const agents: CursorAgent[] = Array.from({ length: agentCount }, (_, i) => ({
          x: cx,
          y: cy,
          vx: 0,
          vy: 0,
          ang: 0,
          want: 0,
          tx: cx,
          ty: cy,
          k: 260,
          color: palette[i % palette.length].color,
          name: palette[i % palette.length].name,
          phase: "idle",
          t0: 0,
          tag: 0,
          beam: false,
          cx: 0,
          cy: 0,
          ch: 0,
          job: null,
          box: null,
        }));

        const activeBoxes: SelectionBox[] = [];
        layersRef.current = layers;
        playingRef.current = true;
        writeSessionFlag(onceKey);
        setHudStats({ built: 0, total: layers.length, isLight: isLightTheme });
        setPhaseSafe("assembling");

        let startedAt: number | null = null;
        let lastFrameAt: number | null = null;
        let allBuiltAt: number | null = null;
        let hudSyncAt = 0;
        let orbitPhase = 0;
        let frameCounter = 0;
        let rulerBlend = 0;

        const completeLayer = (agent: CursorAgent, now: number) => {
          const job = agent.job;
          if (job) {
            job.el.removeAttribute("data-swarm-hide");
            job.el.style.removeProperty("clip-path");
            job.state = 2;
          }
          if (agent.box) {
            agent.box.doneAt = now;
          }
          agent.job = null;
          agent.box = null;
          agent.beam = false;
          agent.phase = "idle";
        };

        const drawFrame = (now: number) => {
          if (!playingRef.current) return;
          if (startedAt === null) {
            startedAt = now;
            lastFrameAt = now;
          }
          const dt = Math.min(0.04, Math.max(0.001, (now - (lastFrameAt ?? now)) / 1000));
          lastFrameAt = now;
          frameCounter += 1;

          const totalElapsed = now - startedAt;
          if (totalElapsed > MAX_BUILD_MS) {
            settle();
            return;
          }

          const inScan = totalElapsed < SCAN_BURST_MS;
          const endAlpha =
            allBuiltAt !== null
              ? Math.max(0, 1 - (now - allBuiltAt) / END_FADE_MS)
              : 1;

          if (allBuiltAt !== null && endAlpha <= 0) {
            settle();
            return;
          }

          if (inScan) {
            const radius = Math.min(125, Math.min(width, height) * 0.16);
            const omega = (totalElapsed / 1000) * 5.2;
            agents.forEach((agent, i) => {
              const theta = omega + (i / agents.length) * Math.PI * 2;
              agent.tx = cx + Math.cos(theta) * radius;
              agent.ty = cy + Math.sin(theta) * radius;
              agent.k = 680;
              agent.want = theta + Math.PI / 2 - ARROW_NOSE_ANGLE;
            });
          } else {
            // Greedy nearest-layer scheduler unlocking child layers strictly after their parent frame finishes.
            const idleAgents = agents.filter((a) => !a.job);
            if (idleAgents.length > 0 && frameCounter % 2 === 1) {
              for (const layer of layers) {
                if (idleAgents.length === 0) break;
                if (layer.state !== 0) continue;
                if (layer.parent && layer.parent.state !== 2) continue;

                let bestIdx = 0;
                let bestDist = Infinity;
                idleAgents.forEach((candidate, idx) => {
                  const dx = candidate.x - layer.rect.left;
                  const dy = candidate.y - layer.rect.top;
                  const d2 = dx * dx + dy * dy;
                  if (d2 < bestDist) {
                    bestDist = d2;
                    bestIdx = idx;
                  }
                });

                const chosen = idleAgents.splice(bestIdx, 1)[0];
                const box: SelectionBox = { layer, p: 0, doneAt: 0 };
                activeBoxes.push(box);
                layer.state = 1;
                chosen.job = layer;
                chosen.box = box;
                chosen.phase = "travel";
                chosen.t0 = now;
              }
            }

            orbitPhase += dt * 0.85;
            agents.forEach((agent, i) => {
              const job = agent.job;
              if (!job) {
                const orbitAngle = orbitPhase + (i / agents.length) * Math.PI * 2;
                const ringR = Math.min(72, width * 0.09);
                agent.tx = width * 0.66 + Math.cos(orbitAngle) * ringR;
                agent.ty = height * 0.34 + Math.sin(orbitAngle) * ringR;
                agent.k = 110 + ((i * 29) % 70);
                agent.want =
                  (Math.hypot(agent.vx, agent.vy) > 120
                    ? Math.atan2(agent.vy, agent.vx)
                    : Math.atan2(height * 0.34 - agent.y, width * 0.66 - agent.x)) -
                  ARROW_NOSE_ANGLE;
                return;
              }

              agent.want = 0;
              const { rect } = job;
              const box = agent.box!;

              if (agent.phase === "travel") {
                agent.tx = rect.left;
                agent.ty = rect.top;
                agent.k = 320;
                if (
                  Math.hypot(agent.x - rect.left, agent.y - rect.top) < 14 ||
                  now - agent.t0 > 340
                ) {
                  agent.phase = "draw";
                  agent.t0 = now;
                }
              } else if (agent.phase === "draw") {
                const rawP = Math.min(1, (now - agent.t0) / DRAW_MS);
                const eased = easeInOutCubic(rawP);
                box.p = eased;
                agent.tx = rect.left + rect.width * eased;
                agent.ty = rect.top + rect.height * eased;
                agent.k = 1150;

                if (rawP >= 1) {
                  job.el.removeAttribute("data-swarm-hide");
                  if (job.kind === "text") {
                    applyTextReveal(job, agent, 0);
                    agent.phase = "type";
                    agent.beam = true;
                    agent.t0 = now;
                  } else if (job.kind === "leaf") {
                    job.el.style.clipPath = "inset(0 100% 0 0)";
                    agent.phase = "fill";
                    agent.t0 = now;
                  } else {
                    completeLayer(agent, now);
                  }
                }
              } else if (agent.phase === "type") {
                const duration = Math.min(720, Math.max(210, job.chars * 12));
                const p = Math.min(1, (now - agent.t0) / duration);
                applyTextReveal(job, agent, p);
                agent.tx = agent.cx + 2;
                agent.ty = agent.cy + agent.ch * 0.5;
                agent.k = 1200;
                if (p >= 1) {
                  completeLayer(agent, now);
                }
              } else if (agent.phase === "fill") {
                const rawP = Math.min(1, (now - agent.t0) / FILL_MS);
                const eased = easeInOutCubic(rawP);
                job.el.style.clipPath = `inset(0 ${(1 - eased) * 100}% 0 0)`;
                agent.tx = rect.left + rect.width * eased;
                agent.ty = rect.top + rect.height * 0.5;
                agent.k = 980;
                if (rawP >= 1) {
                  completeLayer(agent, now);
                }
              }
            });
          }

          // Integrate 2nd-order critically damped spring physics (2 substeps for stability)
          const halfDt = dt * 0.5;
          for (const agent of agents) {
            const stiffness = Math.min(1250, agent.k * 1.35);
            const damping = 2 * Math.sqrt(stiffness) * 0.9;
            for (let s = 0; s < 2; s += 1) {
              const ax = (agent.tx - agent.x) * stiffness - agent.vx * damping;
              const ay = (agent.ty - agent.y) * stiffness - agent.vy * damping;
              agent.vx += ax * halfDt;
              agent.vy += ay * halfDt;
              agent.x += agent.vx * halfDt;
              agent.y += agent.vy * halfDt;
            }
            agent.ang += wrapAngleDiff(agent.want, agent.ang) * Math.min(1, dt * 10);
            agent.tag += ((agent.job ? 1 : 0) - agent.tag) * Math.min(1, dt * 9);
          }

          // Count completed layers & detect completion
          let builtCount = 0;
          for (const layer of layers) {
            if (layer.state === 2) builtCount += 1;
          }
          if (builtCount === layers.length && allBuiltAt === null && !inScan) {
            allBuiltAt = now;
          }

          if (now - hudSyncAt > 65) {
            hudSyncAt = now;
            setHudStats((prev) =>
              prev.built === builtCount && prev.total === layers.length
                ? prev
                : { built: builtCount, total: layers.length, isLight: isLightTheme },
            );
          }

          const hasActiveJobs = !inScan && allBuiltAt === null;
          rulerBlend += ((hasActiveJobs ? 1 : 0) - rulerBlend) * Math.min(1, dt * 6);

          // Prune expired selection boxes
          for (let idx = activeBoxes.length - 1; idx >= 0; idx -= 1) {
            const box = activeBoxes[idx];
            if (box.doneAt > 0 && now - box.doneAt > BOX_FADE_MS + 140) {
              activeBoxes.splice(idx, 1);
            }
          }

          // Canvas 2D Render Pass
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);
          ctx.textAlign = "left";
          ctx.textBaseline = "alphabetic";

          const accentHex = isLightTheme ? "#165B3F" : "#C5E8D5";
          const guideHex = isLightTheme ? "#165B3F" : "#8FA997";
          const chipBg = isLightTheme ? "#13251A" : "#C5E8D5";
          const chipInk = isLightTheme ? "#F4F7F5" : "#13251A";
          const handleFill = isLightTheme ? "#FFFFFF" : "#F1F1E9";

          const rulerSpans: Array<{ l: number; t: number; w: number; h: number }> = [];

          // 1. Render dashed CAD alignment guides, growing selection boxes, handles & W x H chips
          for (const box of activeBoxes) {
            const { rect } = box.layer;
            const bw = rect.width * box.p;
            const bh = rect.height * box.p;
            if (bw < 1 || bh < 1) continue;

            if (!box.doneAt) {
              rulerSpans.push({ l: rect.left, t: rect.top, w: bw, h: bh });
            }

            const fadeAfterDone = box.doneAt
              ? Math.max(0, 1 - (now - box.doneAt - 120) / BOX_FADE_MS)
              : 1;
            const boxAlpha = Math.min(endAlpha, fadeAfterDone);
            if (boxAlpha <= 0.01) continue;

            const bx = Math.round(rect.left) + 0.5;
            const by = Math.round(rect.top) + 0.5;
            const rw = Math.round(bw);
            const rh = Math.round(bh);

            // Full-stage alignment dashed guides while actively drawing
            if (!box.doneAt && rulerBlend > 0.05) {
              ctx.save();
              ctx.globalAlpha = 0.22 * rulerBlend * boxAlpha;
              ctx.strokeStyle = guideHex;
              ctx.lineWidth = 1;
              ctx.setLineDash([2, 3]);
              ctx.beginPath();
              ctx.moveTo(0, by);
              ctx.lineTo(width, by);
              ctx.moveTo(0, by + rh);
              ctx.lineTo(width, by + rh);
              ctx.moveTo(bx, 0);
              ctx.lineTo(bx, height);
              ctx.moveTo(bx + rw, 0);
              ctx.lineTo(bx + rw, height);
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            ctx.globalAlpha = boxAlpha;
            ctx.strokeStyle = accentHex;
            ctx.lineWidth = 1;
            ctx.strokeRect(bx, by, rw, rh);

            // Four corner resize handles
            const corners: ReadonlyArray<[number, number]> = [
              [bx, by],
              [bx + rw, by],
              [bx, by + rh],
              [bx + rw, by + rh],
            ];
            for (const [hx, hy] of corners) {
              ctx.fillStyle = handleFill;
              ctx.fillRect(hx - 2.5, hy - 2.5, 5, 5);
              ctx.strokeRect(hx - 2.5, hy - 2.5, 5, 5);
            }

            // Monospace pixel dimension chip
            const dimLabel = `${Math.round(bw)} × ${Math.round(bh)}`;
            ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
            const chipW = ctx.measureText(dimLabel).width + 10;
            const chipX = Math.max(4, Math.min(width - chipW - 4, bx + rw / 2 - chipW / 2));
            const chipY = by + rh + 6 > height - 20 ? by - 20 : by + rh + 6;
            roundedRect(ctx, chipX, chipY, chipW, 14, 3);
            ctx.fillStyle = chipBg;
            ctx.fill();
            ctx.fillStyle = chipInk;
            ctx.textBaseline = "middle";
            ctx.fillText(dimLabel, chipX + 5, chipY + 7.5);
            ctx.textBaseline = "alphabetic";
            ctx.restore();
          }

          // 2. Render subtle CAD rulers on desktop stage
          if (showRulers && width >= MOBILE_BREAKPOINT && rulerBlend > 0.02) {
            ctx.save();
            ctx.globalAlpha = rulerBlend * endAlpha * 0.92;
            ctx.fillStyle = isLightTheme ? "rgba(241, 242, 238, 0.92)" : "rgba(12, 16, 14, 0.90)";
            ctx.fillRect(0, 0, width, 16);
            ctx.fillRect(0, 0, 16, height);

            // Active element coordinate bands on rulers
            ctx.globalAlpha = rulerBlend * endAlpha * 0.25;
            ctx.fillStyle = accentHex;
            for (const span of rulerSpans) {
              ctx.fillRect(span.l, 0, span.w, 16);
              ctx.fillRect(0, span.t, 16, span.h);
            }

            // Ruler tick marks
            ctx.globalAlpha = rulerBlend * endAlpha * 0.85;
            ctx.strokeStyle = isLightTheme ? "#B8C0B6" : "#2C3730";
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let rx = 20; rx < width; rx += 10) {
              const len = rx % 100 === 0 ? 16 : rx % 50 === 0 ? 7 : 4;
              ctx.moveTo(rx + 0.5, 16 - len);
              ctx.lineTo(rx + 0.5, 16);
            }
            for (let ry = 20; ry < height; ry += 10) {
              const len = ry % 100 === 0 ? 16 : ry % 50 === 0 ? 7 : 4;
              ctx.moveTo(16 - len, ry + 0.5);
              ctx.lineTo(16, ry + 0.5);
            }
            ctx.stroke();

            ctx.fillStyle = isLightTheme ? "#536058" : "#6B7F72";
            ctx.font = '500 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
            for (let rx = 100; rx < width; rx += 100) {
              ctx.fillText(String(rx), rx + 3, 9);
            }
            for (let ry = 100; ry < height; ry += 100) {
              ctx.save();
              ctx.translate(9, ry - 3);
              ctx.rotate(-Math.PI / 2);
              ctx.fillText(String(ry), 0, 0);
              ctx.restore();
            }
            ctx.restore();
          }

          // 3. Render leading-edge scan beams for leaf fills + typing carets + cursors (Arrow / I-Beam)
          for (const agent of agents) {
            if (endAlpha <= 0.01) continue;

            // Leaf sweep edge glow
            if (agent.phase === "fill" && agent.job) {
              const { rect } = agent.job;
              const edgeX = agent.tx;
              ctx.save();
              ctx.globalAlpha = 0.75 * endAlpha;
              ctx.fillStyle = agent.color;
              ctx.fillRect(edgeX - 0.75, rect.top, 1.5, rect.height);
              ctx.restore();
            }

            // Typing caret bar
            if (agent.phase === "type") {
              ctx.save();
              ctx.globalAlpha = endAlpha;
              ctx.fillStyle = agent.color;
              ctx.fillRect(agent.cx, agent.cy, 2, agent.ch);
              ctx.restore();
            }

            // Cursor body
            ctx.save();
            ctx.globalAlpha = endAlpha;
            ctx.translate(agent.x, agent.y);
            if (agent.beam) {
              ctx.strokeStyle = agent.color;
              ctx.lineWidth = 2;
              ctx.lineCap = "round";
              ctx.beginPath();
              ctx.moveTo(-3, -7);
              ctx.lineTo(3, -7);
              ctx.moveTo(0, -7);
              ctx.lineTo(0, 7);
              ctx.moveTo(-3, 7);
              ctx.lineTo(3, 7);
              ctx.stroke();
            } else {
              ctx.rotate(agent.ang);
              ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
              ctx.shadowBlur = 4;
              ctx.shadowOffsetY = 1;
              traceArrowPath(ctx);
              ctx.fillStyle = agent.color;
              ctx.fill();
              ctx.shadowColor = "transparent";
              ctx.lineWidth = 1.2;
              ctx.lineJoin = "round";
              ctx.strokeStyle = isLightTheme ? "#FFFFFF" : "#102017";
              ctx.stroke();
            }
            ctx.restore();

            // Agent pill label
            if (agent.tag > 0.04) {
              ctx.save();
              ctx.globalAlpha = agent.tag * endAlpha;
              ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
              const textW = ctx.measureText(agent.name).width;
              const pillW = textW + 12;
              const pillH = 15;
              const rawX = agent.x + (agent.beam ? 7 : 10);
              const rawY = agent.y + (agent.beam ? 8 : 17);
              const pillX = Math.max(4, Math.min(width - pillW - 4, rawX));
              const pillY = rawY + pillH > height - 4 ? agent.y - 20 : rawY;

              roundedRect(ctx, pillX, pillY, pillW, pillH, 7.5);
              ctx.fillStyle = agent.color;
              ctx.fill();
              ctx.fillStyle = isLightTheme ? "#FFFFFF" : "#0C100E";
              ctx.textBaseline = "middle";
              ctx.fillText(agent.name, pillX + 6, pillY + 8);
              ctx.restore();
            }
          }

          rafRef.current = window.requestAnimationFrame(drawFrame);
        };

        rafRef.current = window.requestAnimationFrame(drawFrame);
      },
      [active, onceKey, rootRef, settle, setPhaseSafe, showRulers, stopResources],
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

    // Initial once-per-session run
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
      }, 60);

      return () => {
        stopResources();
      };
    }, [active, startAssembly, stopResources]);

    // Environmental safety & immediate user interaction handoff
    useEffect(() => {
      const root = rootRef.current;

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && playingRef.current) {
          settle();
        }
      };

      const handlePointerCapture = (event: PointerEvent) => {
        if (!playingRef.current) return;
        const target = event.target instanceof Element ? event.target : null;
        if (target && hudRef.current?.contains(target)) return;
        if (target?.closest("button, a, input, select, summary")) {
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
      root?.addEventListener("pointerdown", handlePointerCapture, { capture: true });

      let resizeObserver: ResizeObserver | null = null;
      let intersectionObserver: IntersectionObserver | null = null;

      if (root && typeof ResizeObserver !== "undefined") {
        let initialized = false;
        resizeObserver = new ResizeObserver(() => {
          if (!initialized) {
            initialized = true;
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
        root?.removeEventListener("pointerdown", handlePointerCapture, { capture: true });
        resizeObserver?.disconnect();
        intersectionObserver?.disconnect();
      };
    }, [rootRef, settle]);

    const isAssembling = active && phase === "assembling";
    const progressPct =
      hudStats.total > 0 ? Math.round((hudStats.built / hudStats.total) * 100) : 0;
    const dotPalette = hudStats.isLight ? LIGHT_PALETTE : DARK_PALETTE;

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
          <div ref={hudRef} className={styles.hud} data-testid="assembly-hud">
            <span className={styles.agentDots} aria-hidden="true">
              {dotPalette.slice(0, 4).map((item) => (
                <span
                  key={item.name}
                  className={styles.agentDot}
                  style={{ backgroundColor: item.color }}
                />
              ))}
            </span>
            <span className={`${styles.hudCounter} tabular-nums`}>
              Montando · {hudStats.built}/{hudStats.total}
            </span>
            <span className={styles.progressTrack} aria-hidden="true">
              <span className={styles.progressFill} style={{ width: `${progressPct}%` }} />
            </span>
            <button
              type="button"
              className={styles.skipButton}
              onClick={settle}
              data-testid="assembly-skip"
            >
              Pular · Esc
            </button>
          </div>
        ) : null}
      </>
    );
  },
);
