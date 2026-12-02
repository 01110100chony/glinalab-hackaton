"use client";

import { useLocale } from "../i18n/LocaleProvider";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { WorkspaceSection } from "../shell/AppShell";
import { ASSEMBLY_PRESETS } from "./assemblyPresets";
import styles from "./LapLaceAssembly.module.css";

export type AssemblyPhase = "idle" | "assembling" | "settled";

export interface LapLaceAssemblyHandle {
  replay: () => void;
  skip: () => void;
}

interface LapLaceAssemblyProps {
  rootRef: RefObject<HTMLElement | null>;
  section?: WorkspaceSection;
  active?: boolean;
  onceKey?: string;
  showRulers?: boolean;
  quiet?: boolean;
  onPhaseChange?: (phase: AssemblyPhase) => void;
}

type LayerKind = "frame" | "text" | "leaf";

interface LocalRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface BuildLayer {
  el: HTMLElement;
  kind: LayerKind;
  parent: BuildLayer | null;
  state: 0 | 1 | 2;
  rect: LocalRect;
  connectOrder: number | null;
}

interface SelectionBox {
  layer: BuildLayer;
  color: string;
  p: number;
  textP: number;
  doneAt: number;
}

interface PulseRing {
  x: number;
  y: number;
  color: string;
  startedAt: number;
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
  phase: "idle" | "travel" | "draw" | "pulse";
  t0: number;
  tag: number;
  job: BuildLayer | null;
  box: SelectionBox | null;
}

const ARROW_NOSE_ANGLE = Math.atan2(-10, -5);
const BOX_FADE_MS = 280;
const PULSE_MS = 260;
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

export const LapLaceAssembly = forwardRef<LapLaceAssemblyHandle, LapLaceAssemblyProps>(
  function LapLaceAssembly(
    { rootRef, section = "transfer", active = true, onceKey, showRulers = true, quiet = false, onPhaseChange },
    ref,
  ) {
    const { t } = useLocale();
    const preset = ASSEMBLY_PRESETS[section];
    const resolvedOnceKey = onceKey ?? preset.onceKey;

    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const hudRef = useRef<HTMLDivElement | null>(null);
    const rafRef = useRef<number>(0);
    const autoTimerRef = useRef<number>(0);
    const layersRef = useRef<BuildLayer[]>([]);
    const playingRef = useRef<boolean>(false);
    const lastAutoKeyRef = useRef<string | null>(null);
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
        layer.el.removeAttribute("data-swarm-building");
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

        if (!forceReplay && readSessionFlag(resolvedOnceKey)) {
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

        stopResources();

        const rootBox = root.getBoundingClientRect();
        if (rootBox.width < 24 || rootBox.height < 24) {
          settle();
          return;
        }

        const candidates = Array.from(root.querySelectorAll<HTMLElement>("[data-build-layer]"))
          .sort((a, b) => Number(a.dataset.buildPriority ?? 0) - Number(b.dataset.buildPriority ?? 0));
        const layerMap = new Map<HTMLElement, BuildLayer>();
        const allLayers: BuildLayer[] = [];

        for (const el of candidates) {
          const elRect = el.getBoundingClientRect();
          if (elRect.width < 2 || elRect.height < 2) continue;
          const computed = window.getComputedStyle(el);
          if (computed.display === "none" || computed.visibility === "hidden") continue;

          const attr = el.getAttribute("data-build-layer");
          const kind: LayerKind = attr === "frame" || attr === "text" ? attr : "leaf";
          const connectAttr = el.getAttribute("data-build-connect");
          const connectOrder =
            connectAttr !== null && /^\d+$/.test(connectAttr) ? Number.parseInt(connectAttr, 10) : null;

          const layer: BuildLayer = {
            el,
            kind,
            parent: null,
            state: 0,
            rect: {
              left: elRect.left - rootBox.left,
              top: elRect.top - rootBox.top,
              width: elRect.width,
              height: elRect.height,
            },
            connectOrder,
          };
          layerMap.set(el, layer);
          allLayers.push(layer);
        }

        // Include all curated structural boxes across both columns and stepper
        const maxLayers = rootBox.width < MOBILE_BREAKPOINT ? 14 : 24;
        const layers = allLayers.slice(0, maxLayers);

        if (layers.length === 0) {
          settle();
          return;
        }

        const activeSet = new Set(layers);
        for (const layer of layers) {
          let p = layer.el.parentElement;
          while (p && (!layerMap.has(p) || !activeSet.has(layerMap.get(p)!))) {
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

        // Hide unbuilt layers cleanly (opacity: 0, zero CLS) until each cursor generates them
        for (const layer of layers) {
          layer.el.removeAttribute("data-swarm-building");
          layer.el.style.removeProperty("clip-path");
          layer.el.setAttribute("data-swarm-hide", layer.kind);
        }

        const connectors = preset.showConnectors
          ? layers
              .filter((l) => l.connectOrder !== null)
              .sort((a, b) => (a.connectOrder ?? 0) - (b.connectOrder ?? 0))
          : [];

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const width = rootBox.width;
        const height = rootBox.height;
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));

        const isLightTheme =
          document.documentElement.getAttribute("data-theme") === "alabaster-mono";
        const isNarrow = width < MOBILE_BREAKPOINT;
        const agentCount = Math.max(
          1,
          Math.min(isNarrow ? preset.mobileAgents : preset.desktopAgents, layers.length),
        );
        const cx = width * 0.48;
        const cy = Math.min(height * 0.35, 220);

        const agents: CursorAgent[] = Array.from({ length: agentCount }, (_, i) => {
          const spec = preset.agents[i % preset.agents.length];
          return {
            x: cx + (i - (agentCount - 1) / 2) * (isNarrow ? 34 : 72),
            y: cy + (i % 2 === 0 ? -18 : 18),
            vx: 0,
            vy: 0,
            ang: 0,
            want: 0,
            tx: cx,
            ty: cy,
            k: 420,
            color: isLightTheme ? spec.lightColor : spec.darkColor,
            name: spec.name,
            phase: "idle",
            t0: 0,
            tag: 0,
            job: null,
            box: null,
          };
        });

        const activeBoxes: SelectionBox[] = [];
        const pulses: PulseRing[] = [];
        layersRef.current = layers;
        playingRef.current = true;
        writeSessionFlag(resolvedOnceKey);
        setHudStats({ built: 0, total: layers.length, isLight: isLightTheme });
        setPhaseSafe("assembling");

        const maxBuildMs = forceReplay ? Math.max(preset.maxAutoMs, 1800) : preset.maxAutoMs;
        let startedAt: number | null = null;
        let lastFrameAt: number | null = null;
        let allBuiltAt: number | null = null;
        let hudSyncAt = 0;
        let frameCounter = 0;
        let rulerBlend = 0;

        const completeLayer = (agent: CursorAgent, now: number) => {
          const job = agent.job;
          if (job) {
            job.el.removeAttribute("data-swarm-hide");
            job.el.removeAttribute("data-swarm-building");
            job.el.style.removeProperty("clip-path");
            job.state = 2;
            pulses.push({
              x: job.rect.left + job.rect.width,
              y: job.rect.top + job.rect.height,
              color: agent.color,
              startedAt: now,
            });
          }
          if (agent.box) {
            agent.box.p = 1;
            agent.box.textP = 1;
            agent.box.doneAt = now;
          }
          agent.job = null;
          agent.box = null;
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
          if (totalElapsed > maxBuildMs) {
            settle();
            return;
          }

          const inScan = totalElapsed < preset.scanBurstMs;
          const endAlpha =
            allBuiltAt !== null
              ? Math.max(0, 1 - (now - allBuiltAt) / preset.endFadeMs)
              : 1;

          if (allBuiltAt !== null && endAlpha <= 0) {
            settle();
            return;
          }

          if (inScan) {
            const radius = isNarrow ? 36 : Math.min(92, width * 0.11);
            const omega = (totalElapsed / 1000) * 6.0;
            agents.forEach((agent, i) => {
              const theta = omega + (i / agents.length) * Math.PI * 2;
              agent.tx = cx + Math.cos(theta) * radius;
              agent.ty = cy + Math.sin(theta) * radius * 0.65;
              agent.k = 720;
              agent.want = theta + Math.PI / 2 - ARROW_NOSE_ANGLE;
            });
          } else {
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
                const box: SelectionBox = {
                  layer,
                  color: chosen.color,
                  p: 0,
                  textP: 0,
                  doneAt: 0,
                };
                activeBoxes.push(box);
                layer.state = 1;
                chosen.job = layer;
                chosen.box = box;
                chosen.phase = "travel";
                chosen.t0 = now;
              }
            }

            agents.forEach((agent, i) => {
              const job = agent.job;
              if (!job) {
                agent.tx = width * (0.62 + i * 0.08);
                agent.ty = Math.min(height * 0.28, 180) + i * 22;
                agent.k = 160;
                agent.want = 0;
                return;
              }

              agent.want = 0;
              const { rect } = job;
              const box = agent.box!;

              if (agent.phase === "travel") {
                agent.tx = rect.left;
                agent.ty = rect.top;
                agent.k = 580;
                if (
                  Math.hypot(agent.x - rect.left, agent.y - rect.top) < 18 ||
                  now - agent.t0 > 110
                ) {
                  agent.phase = "draw";
                  agent.t0 = now;
                  job.el.removeAttribute("data-swarm-hide");
                  job.el.setAttribute("data-swarm-building", job.kind);
                  if (job.kind === "text") {
                    job.el.style.clipPath = "inset(0 100% 0 0)";
                  } else {
                    job.el.style.clipPath = "inset(0 100% 100% 0 round 10px)";
                  }
                }
              } else if (agent.phase === "draw") {
                const rawP = Math.min(1, (now - agent.t0) / preset.drawMs);
                const eased = easeInOutCubic(rawP);
                box.p = eased;
                agent.tx = rect.left + rect.width * eased;
                agent.ty = rect.top + rect.height * eased;
                agent.k = 1350;

                if (job.kind !== "text") {
                  const rem = Math.max(0, (1 - eased) * 100).toFixed(2);
                  job.el.style.clipPath = `inset(0 ${rem}% ${rem}% 0 round 10px)`;
                }

                if (rawP >= 1) {
                  if (job.kind === "frame" || job.kind === "leaf") {
                    completeLayer(agent, now);
                  } else {
                    agent.phase = "pulse";
                    agent.t0 = now;
                  }
                }
              } else if (agent.phase === "pulse") {
                const rawP = Math.min(1, (now - agent.t0) / preset.fillMs);
                const eased = easeInOutCubic(rawP);
                box.textP = eased;
                const remX = Math.max(0, (1 - eased) * 100).toFixed(2);
                job.el.style.clipPath = `inset(0 ${remX}% 0 0)`;
                agent.tx = rect.left + rect.width * eased;
                agent.ty = rect.top + rect.height * 0.5;
                agent.k = 1100;
                if (rawP >= 1) {
                  completeLayer(agent, now);
                }
              }
            });
          }

          // Critically damped 2-substep spring integration
          const halfDt = dt * 0.5;
          for (const agent of agents) {
            const stiffness = Math.min(1400, agent.k * 1.45);
            const damping = 2 * Math.sqrt(stiffness) * 0.92;
            for (let s = 0; s < 2; s += 1) {
              const ax = (agent.tx - agent.x) * stiffness - agent.vx * damping;
              const ay = (agent.ty - agent.y) * stiffness - agent.vy * damping;
              agent.vx += ax * halfDt;
              agent.vy += ay * halfDt;
              agent.x += agent.vx * halfDt;
              agent.y += agent.vy * halfDt;
            }
            agent.ang += wrapAngleDiff(agent.want, agent.ang) * Math.min(1, dt * 12);
            agent.tag += ((agent.job ? 1 : 0) - agent.tag) * Math.min(1, dt * 11);
          }

          let builtCount = 0;
          for (const layer of layers) {
            if (layer.state === 2) builtCount += 1;
          }
          if (builtCount === layers.length && allBuiltAt === null && !inScan) {
            allBuiltAt = now;
          }

          if (now - hudSyncAt > 60) {
            hudSyncAt = now;
            setHudStats((prev) =>
              prev.built === builtCount && prev.total === layers.length
                ? prev
                : { built: builtCount, total: layers.length, isLight: isLightTheme },
            );
          }

          const hasActiveJobs = !inScan && allBuiltAt === null;
          rulerBlend += ((hasActiveJobs ? 1 : 0) - rulerBlend) * Math.min(1, dt * 8);

          for (let idx = activeBoxes.length - 1; idx >= 0; idx -= 1) {
            const box = activeBoxes[idx];
            if (box.doneAt > 0 && now - box.doneAt > BOX_FADE_MS + 100) {
              activeBoxes.splice(idx, 1);
            }
          }
          for (let idx = pulses.length - 1; idx >= 0; idx -= 1) {
            if (now - pulses[idx].startedAt > PULSE_MS) {
              pulses.splice(idx, 1);
            }
          }

          // Canvas 2D Render Pass
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);
          ctx.textAlign = "left";
          ctx.textBaseline = "alphabetic";

          const accentHex = isLightTheme ? "#165B3F" : "#C5E8D5";
          const guideHex = isLightTheme ? "#2B6D91" : "#7DD3FC";
          const chipBg = isLightTheme ? "#13251A" : "#C5E8D5";
          const chipInk = isLightTheme ? "#F4F7F5" : "#102318";
          const handleFill = isLightTheme ? "#FFFFFF" : "#F2F4EE";

          // 0. Render subtle semantic connector paths between ordered tab landmarks
          if (connectors.length >= 2 && !inScan) {
            for (let i = 0; i < connectors.length - 1; i += 1) {
              const from = connectors[i];
              const to = connectors[i + 1];
              if (from.state === 0) continue;
              const fx = from.rect.left + from.rect.width * 0.5;
              const fy = from.rect.top + from.rect.height * 0.5;
              const tx = to.rect.left + to.rect.width * 0.5;
              const ty = to.rect.top + to.rect.height * 0.5;
              ctx.save();
              ctx.globalAlpha = 0.28 * endAlpha;
              ctx.strokeStyle = guideHex;
              ctx.lineWidth = 1.25;
              ctx.setLineDash([4, 4]);
              ctx.beginPath();
              ctx.moveTo(fx, fy);
              ctx.lineTo(tx, ty);
              ctx.stroke();
              ctx.restore();
            }
          }

          const rulerSpans: Array<{ l: number; t: number; w: number; h: number }> = [];

          // 1. Selection boxes, corner handles & pixel dimension chips
          for (const box of activeBoxes) {
            const { rect } = box.layer;
            const bw = rect.width * box.p;
            const bh = rect.height * box.p;
            if (bw < 1 || bh < 1) continue;

            if (!box.doneAt) {
              rulerSpans.push({ l: rect.left, t: rect.top, w: bw, h: bh });
            }

            const fadeAfterDone = box.doneAt
              ? Math.max(0, 1 - (now - box.doneAt - 80) / BOX_FADE_MS)
              : 1;
            const boxAlpha = Math.min(endAlpha, fadeAfterDone);
            if (boxAlpha <= 0.01) continue;

            const bx = Math.round(rect.left) + 0.5;
            const by = Math.round(rect.top) + 0.5;
            const rw = Math.round(bw);
            const rh = Math.round(bh);

            if (!box.doneAt && rulerBlend > 0.05 && !isNarrow) {
              ctx.save();
              ctx.globalAlpha = 0.16 * rulerBlend * boxAlpha;
              ctx.strokeStyle = guideHex;
              ctx.lineWidth = 1;
              ctx.setLineDash([2, 3]);
              ctx.beginPath();
              ctx.moveTo(0, by);
              ctx.lineTo(width, by);
              ctx.moveTo(bx, 0);
              ctx.lineTo(bx, height);
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            if (!box.doneAt) {
              ctx.globalAlpha = boxAlpha * 0.09;
              ctx.fillStyle = box.color;
              ctx.fillRect(bx, by, rw, rh);
            }
            ctx.globalAlpha = boxAlpha * 0.92;
            ctx.strokeStyle = box.color || accentHex;
            ctx.lineWidth = 1.25;
            ctx.strokeRect(bx, by, rw, rh);

            if (!box.doneAt && box.layer.kind === "text" && box.p >= 0.99 && box.textP > 0 && box.textP < 1) {
              const caretX = Math.round(rect.left + rect.width * box.textP) + 0.5;
              const caretTop = by + Math.max(2, rh * 0.1);
              const caretH = Math.max(10, rh * 0.8);
              ctx.globalAlpha = boxAlpha;
              ctx.fillStyle = box.color || accentHex;
              ctx.fillRect(caretX - 1, caretTop, 2, caretH);
            }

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

            if (!isNarrow) {
              const dimLabel = `${Math.round(bw)} × ${Math.round(bh)}`;
              ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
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
            }
            ctx.restore();
          }

          // 2. Subtle desktop CAD rulers
          if (showRulers && !isNarrow && rulerBlend > 0.02) {
            ctx.save();
            ctx.globalAlpha = rulerBlend * endAlpha * 0.85;
            ctx.fillStyle = isLightTheme ? "rgba(241, 242, 238, 0.88)" : "rgba(9, 17, 15, 0.86)";
            ctx.fillRect(0, 0, width, 14);
            ctx.fillRect(0, 0, 14, height);

            ctx.globalAlpha = rulerBlend * endAlpha * 0.22;
            ctx.fillStyle = accentHex;
            for (const span of rulerSpans) {
              ctx.fillRect(span.l, 0, span.w, 14);
              ctx.fillRect(0, span.t, 14, span.h);
            }

            ctx.globalAlpha = rulerBlend * endAlpha * 0.72;
            ctx.strokeStyle = isLightTheme ? "#B8C0B6" : "#263B33";
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let rx = 20; rx < width; rx += 20) {
              const len = rx % 100 === 0 ? 12 : 5;
              ctx.moveTo(rx + 0.5, 14 - len);
              ctx.lineTo(rx + 0.5, 14);
            }
            for (let ry = 20; ry < height; ry += 20) {
              const len = ry % 100 === 0 ? 12 : 5;
              ctx.moveTo(14 - len, ry + 0.5);
              ctx.lineTo(14, ry + 0.5);
            }
            ctx.stroke();
            ctx.restore();
          }

          // 3. Assembly completion pulses
          for (const pulse of pulses) {
            const p = Math.min(1, (now - pulse.startedAt) / PULSE_MS);
            const r = 3 + p * 14;
            ctx.save();
            ctx.globalAlpha = (1 - p) * 0.65 * endAlpha;
            ctx.strokeStyle = pulse.color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(pulse.x, pulse.y, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // 4. Cursor arrows & semantic badges
          for (const agent of agents) {
            if (endAlpha <= 0.01) continue;

            ctx.save();
            ctx.globalAlpha = endAlpha;
            ctx.translate(agent.x, agent.y);
            ctx.rotate(agent.ang);
            ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
            ctx.shadowBlur = 4;
            ctx.shadowOffsetY = 1;
            traceArrowPath(ctx);
            ctx.fillStyle = agent.color;
            ctx.fill();
            ctx.shadowColor = "transparent";
            ctx.lineWidth = 1.15;
            ctx.lineJoin = "round";
            ctx.strokeStyle = isLightTheme ? "#FFFFFF" : "#102318";
            ctx.stroke();
            ctx.restore();

            if (agent.tag > 0.05) {
              ctx.save();
              ctx.globalAlpha = agent.tag * endAlpha;
              ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
              const textW = ctx.measureText(agent.name).width;
              const pillW = textW + 12;
              const pillH = 15;
              const rawX = agent.x + 10;
              const rawY = agent.y + 16;
              const pillX = Math.max(4, Math.min(width - pillW - 4, rawX));
              const pillY = rawY + pillH > height - 4 ? agent.y - 20 : rawY;

              roundedRect(ctx, pillX, pillY, pillW, pillH, 7.5);
              ctx.fillStyle = agent.color;
              ctx.fill();
              ctx.fillStyle = isLightTheme ? "#FFFFFF" : "#070D0B";
              ctx.textBaseline = "middle";
              ctx.fillText(agent.name, pillX + 6, pillY + 8);
              ctx.restore();
            }
          }

          rafRef.current = window.requestAnimationFrame(drawFrame);
        };

        rafRef.current = window.requestAnimationFrame(drawFrame);
      },
      [active, preset, resolvedOnceKey, rootRef, settle, setPhaseSafe, showRulers, stopResources],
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

    // Run once per tab per browser session when active
    useEffect(() => {
      if (!active) {
        stopResources();
        return;
      }

      if (lastAutoKeyRef.current === resolvedOnceKey) return;
      lastAutoKeyRef.current = resolvedOnceKey;

      autoTimerRef.current = window.setTimeout(() => {
        autoTimerRef.current = 0;
        startAssembly(false);
      }, 50);

      return () => {
        stopResources();
      };
    }, [active, resolvedOnceKey, startAssembly, stopResources]);

    // Environmental safety & immediate user interaction handoff
    useEffect(() => {
      const root = rootRef.current;

      const handleKeyDown = (event: KeyboardEvent) => {
        if (!playingRef.current && !autoTimerRef.current) return;
        if (event.key === "Escape") {
          settle();
          return;
        }
        const target = event.target instanceof Element ? event.target : null;
        if (target && hudRef.current?.contains(target)) return;
        if (target && root?.contains(target) && target.closest("button, a, input, select, textarea, summary")) {
          settle();
        }
      };

      const handlePointerCapture = (event: PointerEvent) => {
        if (!playingRef.current && !autoTimerRef.current) return;
        const target = event.target instanceof Element ? event.target : null;
        if (target && hudRef.current?.contains(target)) return;
        if (target?.closest("button, a, input, select, textarea, summary")) {
          settle();
        }
      };

      const handleFocusIn = (event: FocusEvent) => {
        if (!playingRef.current && !autoTimerRef.current) return;
        const target = event.target instanceof Element ? event.target : null;
        if (target && hudRef.current?.contains(target)) return;
        if (target?.closest("button, a, input, select, textarea, summary")) {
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
      root?.addEventListener("focusin", handleFocusIn, { capture: true });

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
        root?.removeEventListener("focusin", handleFocusIn, { capture: true });
        resizeObserver?.disconnect();
        intersectionObserver?.disconnect();
      };
    }, [rootRef, settle]);

    const isAssembling = active && phase === "assembling";
    const progressPct =
      hudStats.total > 0 ? Math.round((hudStats.built / hudStats.total) * 100) : 0;

    return (
      <>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          aria-hidden="true"
          hidden={!isAssembling}
          data-assembly-phase={active ? phase : "settled"}
          data-assembly-section={section}
        />
        {isAssembling && !quiet ? (
          <div ref={hudRef} className={styles.hud} data-testid="assembly-hud">
            <span className={styles.agentDots} aria-hidden="true">
              {preset.agents.map((item) => (
                <span
                  key={item.name}
                  className={styles.agentDot}
                  style={{ backgroundColor: hudStats.isLight ? item.lightColor : item.darkColor }}
                />
              ))}
            </span>
            <span className={`${styles.hudCounter} tabular-nums`}>
              {t("Montando ·")} {hudStats.built}/{hudStats.total}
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
              {t("Pular · Esc")}
            </button>
          </div>
        ) : null}
      </>
    );
  },
);
