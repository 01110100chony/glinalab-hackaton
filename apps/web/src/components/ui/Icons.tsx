import type { SVGProps } from "react";

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

const BASE = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

export function HomeIcon({ size = 16, ...props }: IconProps) {
  return <svg width={size} height={size} {...BASE} {...props}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" /></svg>;
}

export function ConversationIcon({ size = 16, ...props }: IconProps) {
  return <svg width={size} height={size} {...BASE} {...props}><path d="M12 14H6l-3 3V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" /><path d="M11 10h8a2 2 0 0 1 2 2v8l-3-3h-7a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z" /></svg>;
}

export function BookOpenIcon({ size = 16, ...props }: IconProps) {
  return <svg width={size} height={size} {...BASE} {...props}><path d="M12 6v15M12 6c-2.5-2-6-3-10-2v14c4-1 7.5 0 10 3 2.5-3 6-4 10-3V4c-4-1-7.5 0-10 2Z" /></svg>;
}

export function ArrowUpIcon({ size = 16, ...props }: IconProps) {
  return <svg width={size} height={size} {...BASE} {...props}><path d="M12 19V5m-6 6 6-6 6 6" /></svg>;
}

export function StopIcon({ size = 16, ...props }: IconProps) {
  return <svg width={size} height={size} {...BASE} {...props}><rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" /></svg>;
}

export function CheckCircleIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M8.5 12.25L11 14.75L16 9.5" />
    </svg>
  );
}

export function CheckIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M5 12.5L9.5 17L19 7.5" />
    </svg>
  );
}

export function AlertTriangleIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function XCircleIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M15 9l-6 6M9 9l6 6" />
    </svg>
  );
}

export function InfoIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

export function ArrowRightIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </svg>
  );
}

export function ArrowUpRightIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M7 17L17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

export function RotateCcwIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function LockIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function ScanLineIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <path d="M7 12h10" />
    </svg>
  );
}

export function FileSearchIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <circle cx="11.5" cy="14.5" r="2.5" />
      <path d="M13.3 16.3L15.5 18.5" />
    </svg>
  );
}

export function SlidersIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
      <path d="M2 14h4M10 8h4M18 16h4" />
    </svg>
  );
}

export function CopyIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function CloseIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

export function ChevronDownIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/* Section & domain icons (Lucide-consistent 24x24 geometry) */

export function LayoutDashboardIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  );
}

export function SendHorizontalIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M3.7 3.2L21 12L3.7 20.8a.6.6 0 0 1-.86-.65L5.2 12L2.84 3.85a.6.6 0 0 1 .86-.65Z" />
      <path d="M5.2 12H21" />
    </svg>
  );
}

export function RepeatIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M17 2l4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="M7 22l-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    </svg>
  );
}

export function HistoryIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function SlidersHorizontalIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3" />
      <path d="M14 2v4M8 10v4M16 18v4" />
    </svg>
  );
}

export function ShieldCheckIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

export function BarChart3Icon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M3 3v18h18" />
      <path d="M8 17v-5" />
      <path d="M13 17V9" />
      <path d="M18 17v-8" />
    </svg>
  );
}

export function FileCheck2Icon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <path d="M9 15l2 2 4-4" />
    </svg>
  );
}

export function SparklesIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
      <path d="M19 3v3M20.5 4.5h-3" />
    </svg>
  );
}

export function ActivityIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

export function GitCompareArrowsIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <circle cx="5" cy="6" r="3" />
      <path d="M12 6h5a2 2 0 0 1 2 2v7" />
      <path d="M15 9l-3-3 3-3" />
      <circle cx="19" cy="18" r="3" />
      <path d="M12 18H7a2 2 0 0 1-2-2V9" />
      <path d="M9 15l3 3-3 3" />
    </svg>
  );
}

export function GitHubIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 2C6.477 2 2 6.59 2 12.253c0 4.53 2.865 8.374 6.839 9.73.5.094.682-.222.682-.494 0-.244-.009-.89-.014-1.747-2.782.619-3.369-1.374-3.369-1.374-.454-1.182-1.11-1.497-1.11-1.497-.908-.637.069-.624.069-.624 1.003.073 1.53 1.056 1.53 1.056.892 1.566 2.341 1.114 2.91.852.092-.663.35-1.114.636-1.37-2.22-.259-4.555-1.138-4.555-5.066 0-1.119.389-2.034 1.029-2.75-.103-.259-.446-1.303.098-2.716 0 0 .84-.276 2.75 1.051A9.38 9.38 0 0 1 12 6.844c.85.004 1.705.118 2.504.346 1.909-1.327 2.747-1.051 2.747-1.051.546 1.413.202 2.457.1 2.716.64.716 1.028 1.631 1.028 2.75 0 3.938-2.339 4.804-4.566 5.058.359.317.678.943.678 1.901 0 1.373-.012 2.48-.012 2.817 0 .274.18.593.688.492C19.138 20.623 22 16.782 22 12.253 22 6.59 17.523 2 12 2Z" />
    </svg>
  );
}

export function ListChecksIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg width={size} height={size} {...BASE} {...props}>
      <path d="M3 6.5l1.7 1.7L7.8 5" />
      <path d="M3 12.5l1.7 1.7L7.8 11" />
      <path d="M3 18.5l1.7 1.7L7.8 17" />
      <path d="M11 6.5h10" />
      <path d="M11 12.5h10" />
      <path d="M11 18.5h10" />
    </svg>
  );
}
