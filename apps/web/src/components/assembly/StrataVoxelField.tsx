"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

export interface StrataVoxelFieldHandle {
  triggerWave: () => void;
}

interface StrataVoxelFieldProps {
  active?: boolean;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface VoxelPalette {
  sky: RGB;
  topBase: RGB;
  topPeak: RGB;
  frontBase: RGB;
  sideBase: RGB;
  bevel: RGB;
  accent: RGB;
  accentBright: RGB;
  seam: string;
}

interface VoxelCell {
  col: number;
  row: number;
  wx: number;
  wz: number;
  baseH: number;
  h: number;
  v: number;
  accentBase: number;
  glow: number;
}

interface Ripple {
  wx: number;
  wz: number;
  t0: number;
  strength: number;
}

const PALETTES: Record<string, VoxelPalette> = {
  "deep-ocean": {
    sky: { r: 6, g: 11, b: 9 },
    topBase: { r: 26, g: 40, b: 34 },
    topPeak: { r: 46, g: 68, b: 58 },
    frontBase: { r: 15, g: 24, b: 20 },
    sideBase: { r: 9, g: 15, b: 13 },
    bevel: { r: 78, g: 114, b: 98 },
    accent: { r: 68, g: 218, b: 156 },
    accentBright: { r: 204, g: 242, b: 224 },
    seam: "rgba(3, 6, 5, 0.9)",
  },
  "obsidian-mono": {
    sky: { r: 9, g: 9, b: 11 },
    topBase: { r: 34, g: 34, b: 40 },
    topPeak: { r: 56, g: 56, b: 66 },
    frontBase: { r: 20, g: 20, b: 24 },
    sideBase: { r: 12, g: 12, b: 15 },
    bevel: { r: 96, g: 96, b: 112 },
    accent: { r: 236, g: 236, b: 242 },
    accentBright: { r: 255, g: 255, b: 255 },
    seam: "rgba(3, 3, 5, 0.92)",
  },
  "alabaster-mono": {
    sky: { r: 245, g: 245, b: 241 },
    topBase: { r: 214, g: 220, b: 211 },
    topPeak: { r: 236, g: 240, b: 233 },
    frontBase: { r: 182, g: 190, b: 179 },
    sideBase: { r: 156, g: 166, b: 154 },
    bevel: { r: 254, g: 255, b: 252 },
    accent: { r: 20, g: 94, b: 65 },
    accentBright: { r: 52, g: 162, b: 116 },
    seam: "rgba(116, 128, 114, 0.48)",
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const c = Math.max(0, Math.min(1, t));
  return {
    r: Math.round(a.r + (b.r - a.r) * c),
    g: Math.round(a.g + (b.g - a.g) * c),
    b: Math.round(a.b + (b.b - a.b) * c),
  };
}

function rgbStr(c: RGB): string {
  return `rgb(${c.r},${c.g},${c.b})`;
}

function hash2d(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Sculpted geological/architectural strata topography:
 * - Prominent terraced plateau rising center-right to right
 * - Diagonal channel carving across left-midground for clean contrast behind bottom-left headline
 * - Low receding strata toward horizon
 */
function sampleTerrainHeight(nx: number, nz: number): number {
  const ridgeDx = (nx - 0.24) / 0.52;
  const ridgeDz = (nz - 0.12) / 0.44;
  const mainRidge = Math.exp(-(ridgeDx * ridgeDx + ridgeDz * ridgeDz)) * 3.15;

  const secDx = (nx + 0.56) / 0.48;
  const secDz = (nz + 0.34) / 0.42;
  const farMound = Math.exp(-(secDx * secDx + secDz * secDz)) * 1.45;

  const channel = Math.exp(-Math.pow((nx * 0.7 + nz * 0.55 + 0.14) / 0.24, 2)) * 0.85;
  const waves =
    Math.sin(nx * 4.4 + nz * 1.8) * 0.28 +
    Math.cos(nx * 2.1 - nz * 4.2) * 0.24 +
    Math.sin((nx + nz) * 6.5) * 0.1;

  const raw = Math.max(0.18, 0.55 + mainRidge + farMound - channel + waves);
  // Subtle terraced stepping so blocks feel like crisp architectural strata
  const stepped = Math.round(raw * 3.8) / 3.8;
  return lerp(raw, stepped, 0.62);
}

function readActivePalette(): VoxelPalette {
  if (typeof document === "undefined") return PALETTES["deep-ocean"];
  const theme = document.documentElement.getAttribute("data-theme") ?? "deep-ocean";
  return PALETTES[theme] ?? PALETTES["deep-ocean"];
}

export const StrataVoxelField = forwardRef<StrataVoxelFieldHandle, StrataVoxelFieldProps>(
  function StrataVoxelField({ active = true }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const waveTriggerRef = useRef<() => void>(() => undefined);

    useImperativeHandle(
      ref,
      () => ({
        triggerWave: () => waveTriggerRef.current(),
      }),
      [],
    );

    useEffect(() => {
      if (!active) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const reducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      let palette = readActivePalette();
      let width = 0;
      let height = 0;
      let dpr = 1;
      let cols = 28;
      let rows = 24;
      let cells: VoxelCell[] = [];
      let ripples: Ripple[] = [];

      // Pointer state (normalized -1..1 and smoothed camera tilt)
      let ptrX = 0;
      let ptrY = 0;
      let ptrActive = false;
      let camTiltX = 0;
      let camTiltY = 0;
      let hoverWx = 999;
      let hoverWz = 999;

      const buildGrid = (w: number) => {
        const isNarrow = w < 640;
        cols = isNarrow ? 16 : 28;
        rows = isNarrow ? 15 : 24;
        const next: VoxelCell[] = [];

        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < cols; c += 1) {
            const nx = (c / (cols - 1)) * 2 - 1;
            const nz = (r / (rows - 1)) * 2 - 1;
            const wx = (c - (cols - 1) / 2) * 1.04;
            const wz = (r - (rows - 1) / 2) * 1.04;
            const baseH = sampleTerrainHeight(nx, nz);

            // Curated scattered verified accent blocks (like Strata's orange blocks, here LapLlace jade)
            const hVal = hash2d(c + 3, r + 7);
            const onRidgeBand =
              (baseH > 1.2 && hVal > 0.932) ||
              (nx > -0.45 && nx < 0.65 && nz > -0.35 && nz < 0.45 && hVal > 0.945);

            next.push({
              col: c,
              row: r,
              wx,
              wz,
              baseH,
              h: reducedMotion ? baseH : 0.08,
              v: 0,
              accentBase: onRidgeBand ? 1 : 0,
              glow: onRidgeBand ? 1 : 0,
            });
          }
        }
        cells = next;
      };

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        width = Math.max(1, rect.width);
        height = Math.max(1, rect.height);
        dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        const targetCols = width < 640 ? 16 : 28;
        if (cells.length === 0 || cols !== targetCols) {
          buildGrid(width);
        }
      };

      resize();

      // Trigger entrance ripple
      let introStart = performance.now();
      waveTriggerRef.current = () => {
        if (reducedMotion) return;
        introStart = performance.now();
        ripples.push({ wx: 0.5, wz: 0.5, t0: introStart, strength: 1.35 });
      };

      // Perspective camera projection helper
      const projectPoint = (
        x: number,
        y: number,
        z: number,
        camX: number,
        camY: number,
        camZ: number,
        cosYaw: number,
        sinYaw: number,
        cosPitch: number,
        sinPitch: number,
        focal: number,
      ): { sx: number; sy: number; dz: number } | null => {
        const dx = x - camX;
        const dy = y - camY;
        const dz0 = z - camZ;

        // Rotate around Y (yaw)
        const rx = dx * cosYaw - dz0 * sinYaw;
        const rz1 = dx * sinYaw + dz0 * cosYaw;

        // Rotate around X (pitch looking downward when pitch > 0)
        const ry = dy * cosPitch + rz1 * sinPitch;
        const rz = -dy * sinPitch + rz1 * cosPitch;

        if (rz < 1.2) return null;
        const scale = focal / rz;
        return {
          sx: width * 0.5 + rx * scale,
          sy: height * 0.54 - ry * scale,
          dz: rz,
        };
      };

      const updateHoverWorld = (
        camX: number,
        camY: number,
        camZ: number,
        cosYaw: number,
        sinYaw: number,
        cosPitch: number,
        sinPitch: number,
        focal: number,
      ) => {
        if (!ptrActive) {
          hoverWx = 999;
          hoverWz = 999;
          return;
        }
        // Cast ray from camera through pointer screen coordinates onto y = 1.4 plane
        const sx = (ptrX * 0.5) * width;
        const sy = -(ptrY * 0.5) * height + height * 0.04;
        const vx0 = sx / focal;
        const vy0 = sy / focal;
        const vz0 = 1;

        // Inverse pitch (camera looks downward when pitch > 0)
        const vy1 = vy0 * cosPitch - vz0 * sinPitch;
        const vz1 = vy0 * sinPitch + vz0 * cosPitch;

        // Inverse yaw
        const rdx = vx0 * cosYaw + vz1 * sinYaw;
        const rdy = vy1;
        const rdz = -vx0 * sinYaw + vz1 * cosYaw;

        if (Math.abs(rdy) < 0.001) return;
        const t = (1.4 - camY) / rdy;
        if (t > 0 && t < 60) {
          hoverWx = camX + rdx * t;
          hoverWz = camZ + rdz * t;
        }
      };

      const renderFrame = (now: number, dt: number) => {
        const elapsed = (now - introStart) / 1000;

        // Smooth camera tilt toward pointer (Strata Voxel signature feel)
        const targetTiltX = ptrActive ? ptrX : Math.sin(elapsed * 0.25) * 0.14;
        const targetTiltY = ptrActive ? ptrY : Math.cos(elapsed * 0.2) * 0.08;
        const smooth = reducedMotion ? 1 : Math.min(1, dt * 4.5);
        camTiltX += (targetTiltX - camTiltX) * smooth;
        camTiltY += (targetTiltY - camTiltY) * smooth;

        const isNarrow = width < 640;
        const camX = -1.4 + camTiltX * (isNarrow ? 0.55 : 1.15);
        const camY = (isNarrow ? 7.6 : 6.8) - camTiltY * 0.5;
        const camZ = (isNarrow ? -13.2 : -14.8) + camTiltY * 0.55;

        const yaw = -0.14 + camTiltX * 0.085;
        const pitch = 0.28 + camTiltY * 0.045;
        const cosYaw = Math.cos(yaw);
        const sinYaw = Math.sin(yaw);
        const cosPitch = Math.cos(pitch);
        const sinPitch = Math.sin(pitch);
        const focal = Math.min(width, height) * (isNarrow ? 1.05 : 1.16);

        if (!reducedMotion) {
          updateHoverWorld(camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
        }

        // Prune finished ripples
        ripples = ripples.filter((rip) => now - rip.t0 < 2200);

        // Update spring heights & accent glows
        if (!reducedMotion) {
          const stiffness = 68;
          const damping = 11.5;
          for (const cell of cells) {
            const distCenter = Math.hypot(cell.wx, cell.wz);
            const introReveal = Math.min(1, Math.max(0, (elapsed * 1.8 - distCenter * 0.045)));
            const idleWave =
              Math.sin(elapsed * 0.9 + cell.wx * 0.35 + cell.wz * 0.28) * 0.11;

            let targetH = (cell.baseH + idleWave) * introReveal;
            let hoverBoost = 0;

            if (ptrActive) {
              const d = Math.hypot(cell.wx - hoverWx, cell.wz - hoverWz);
              if (d < 3.6) {
                const falloff = Math.exp(-(d * d) / 4.2);
                targetH += falloff * 1.15;
                hoverBoost = falloff;
              }
            }

            let rippleGlow = 0;
            for (const rip of ripples) {
              const age = (now - rip.t0) / 1000;
              const radius = age * 9.5;
              const d = Math.hypot(cell.wx - rip.wx, cell.wz - rip.wz);
              const ring = Math.exp(-Math.pow((d - radius) / 1.15, 2));
              const decay = Math.max(0, 1 - age / 2.2);
              targetH += ring * decay * 1.2 * rip.strength;
              rippleGlow = Math.max(rippleGlow, ring * decay * 0.95);
            }

            const force = (targetH - cell.h) * stiffness - cell.v * damping;
            cell.v += force * dt;
            cell.h = Math.max(0.05, cell.h + cell.v * dt);

            const targetGlow = Math.min(
              1,
              Math.max(
                cell.accentBase * (0.82 + 0.18 * Math.sin(elapsed * 1.4 + cell.col)),
                hoverBoost * 0.95,
                rippleGlow,
              ),
            );
            cell.glow += (targetGlow - cell.glow) * Math.min(1, dt * 8);
          }
        }

        // Clear sky background
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = rgbStr(palette.sky);
        ctx.fillRect(0, 0, width, height);

        // Sort back-to-front by Z descending, then |wx - camX| descending
        const sorted = [...cells].sort((a, b) => {
          if (b.row !== a.row) return b.row - a.row;
          return Math.abs(b.wx - camX) - Math.abs(a.wx - camX);
        });

        const half = 0.485;
        const baseY = -1.6;

        for (const cell of sorted) {
          const x0 = cell.wx - half;
          const x1 = cell.wx + half;
          const z0 = cell.wz - half;
          const z1 = cell.wz + half;
          const yTop = cell.h;

          // Project 4 top corners + 3 visible bottom corners
          const tFL = projectPoint(x0, yTop, z0, camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
          const tFR = projectPoint(x1, yTop, z0, camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
          const tBL = projectPoint(x0, yTop, z1, camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
          const tBR = projectPoint(x1, yTop, z1, camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
          if (!tFL || !tFR || !tBL || !tBR) continue;

          // Quick frustum cull
          const minX = Math.min(tFL.sx, tFR.sx, tBL.sx, tBR.sx);
          const maxX = Math.max(tFL.sx, tFR.sx, tBL.sx, tBR.sx);
          const minY = Math.min(tFL.sy, tFR.sy, tBL.sy, tBR.sy);
          if (maxX < -40 || minX > width + 40 || minY > height + 40) continue;

          const bFL = projectPoint(x0, baseY, z0, camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
          const bFR = projectPoint(x1, baseY, z0, camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
          if (!bFL || !bFR) continue;

          const depth = (tFL.dz + tBR.dz) * 0.5;
          const fog = Math.max(0, Math.min(0.94, (depth - 14) / 22));
          const heightNorm = Math.max(0, Math.min(1, cell.h / 3.8));

          // Compute shaded colors with depth fog
          const rawTop = mixRgb(palette.topBase, palette.topPeak, heightNorm);
          const accentTop = mixRgb(rawTop, palette.accent, cell.glow);
          const topColor = mixRgb(accentTop, palette.sky, fog);

          const rawFront = mixRgb(palette.frontBase, palette.accent, cell.glow * 0.28);
          const frontColor = mixRgb(rawFront, palette.sky, fog);

          const rawSide = mixRgb(palette.sideBase, palette.accent, cell.glow * 0.16);
          const sideColor = mixRgb(rawSide, palette.sky, fog);

          const bevelColor = mixRgb(
            mixRgb(palette.bevel, palette.accentBright, cell.glow * 0.85),
            palette.sky,
            fog * 0.9,
          );

          // 1. Side face (left if block is to right of camera, right if block is to left)
          if (cell.wx > camX) {
            const bBL = projectPoint(x0, baseY, z1, camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
            if (bBL) {
              ctx.beginPath();
              ctx.moveTo(tBL.sx, tBL.sy);
              ctx.lineTo(tFL.sx, tFL.sy);
              ctx.lineTo(bFL.sx, bFL.sy);
              ctx.lineTo(bBL.sx, bBL.sy);
              ctx.closePath();
              ctx.fillStyle = rgbStr(sideColor);
              ctx.fill();
            }
          } else {
            const bBR = projectPoint(x1, baseY, z1, camX, camY, camZ, cosYaw, sinYaw, cosPitch, sinPitch, focal);
            if (bBR) {
              ctx.beginPath();
              ctx.moveTo(tFR.sx, tFR.sy);
              ctx.lineTo(tBR.sx, tBR.sy);
              ctx.lineTo(bBR.sx, bBR.sy);
              ctx.lineTo(bFR.sx, bFR.sy);
              ctx.closePath();
              ctx.fillStyle = rgbStr(sideColor);
              ctx.fill();
            }
          }

          // 2. Front face
          ctx.beginPath();
          ctx.moveTo(tFL.sx, tFL.sy);
          ctx.lineTo(tFR.sx, tFR.sy);
          ctx.lineTo(bFR.sx, bFR.sy);
          ctx.lineTo(bFL.sx, bFL.sy);
          ctx.closePath();
          ctx.fillStyle = rgbStr(frontColor);
          ctx.fill();
          ctx.strokeStyle = palette.seam;
          ctx.lineWidth = 0.7;
          ctx.stroke();

          // 3. Top cap
          ctx.beginPath();
          ctx.moveTo(tBL.sx, tBL.sy);
          ctx.lineTo(tBR.sx, tBR.sy);
          ctx.lineTo(tFR.sx, tFR.sy);
          ctx.lineTo(tFL.sx, tFL.sy);
          ctx.closePath();
          ctx.fillStyle = rgbStr(topColor);
          ctx.fill();

          // 4. Crisp top-front specular rim bevel
          ctx.beginPath();
          ctx.moveTo(tBL.sx, tBL.sy);
          ctx.lineTo(tFL.sx, tFL.sy);
          ctx.lineTo(tFR.sx, tFR.sy);
          ctx.lineTo(tBR.sx, tBR.sy);
          ctx.strokeStyle = rgbStr(bevelColor);
          ctx.lineWidth = cell.glow > 0.35 ? 1.15 : 0.75;
          ctx.stroke();
        }
      };

      let rafId = 0;
      let lastAt = performance.now();

      const loop = (now: number) => {
        if (document.hidden) {
          rafId = window.requestAnimationFrame(loop);
          return;
        }
        const dt = Math.min(0.04, Math.max(0.001, (now - lastAt) / 1000));
        lastAt = now;
        renderFrame(now, dt);
        rafId = window.requestAnimationFrame(loop);
      };

      const renderStatic = () => {
        renderFrame(performance.now(), 0.016);
      };

      if (reducedMotion) {
        renderStatic();
      } else {
        rafId = window.requestAnimationFrame(loop);
      }

      const handlePointerMove = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        ptrX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        ptrY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
        ptrActive = true;
      };

      const handlePointerLeave = () => {
        ptrActive = false;
      };

      const handlePointerDown = (event: PointerEvent) => {
        if (reducedMotion) return;
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("button, a, nav")) return;
        handlePointerMove(event);
        if (Number.isFinite(hoverWx) && Math.abs(hoverWx) < 40) {
          ripples.push({ wx: hoverWx, wz: hoverWz, t0: performance.now(), strength: 1.25 });
        } else {
          ripples.push({ wx: ptrX * 6, wz: ptrY * 5, t0: performance.now(), strength: 1.1 });
        }
      };

      const handleResize = () => {
        resize();
        if (reducedMotion) renderStatic();
      };

      const themeObserver = new MutationObserver(() => {
        palette = readActivePalette();
        if (reducedMotion) renderStatic();
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });

      const parent = canvas.parentElement;
      parent?.addEventListener("pointermove", handlePointerMove);
      parent?.addEventListener("pointerleave", handlePointerLeave);
      parent?.addEventListener("pointerdown", handlePointerDown);
      window.addEventListener("resize", handleResize);

      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
        themeObserver.disconnect();
        parent?.removeEventListener("pointermove", handlePointerMove);
        parent?.removeEventListener("pointerleave", handlePointerLeave);
        parent?.removeEventListener("pointerdown", handlePointerDown);
        window.removeEventListener("resize", handleResize);
      };
    }, [active]);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-testid="strata-voxel-canvas"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "block",
          pointerEvents: "none",
        }}
      />
    );
  },
);
