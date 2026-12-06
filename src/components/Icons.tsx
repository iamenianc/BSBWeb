interface IconProps {
  size?: number;
  className?: string;
}

const base = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'square' as const,
  strokeLinejoin: 'miter' as const,
  className,
  'aria-hidden': true as const,
});

export function IconCodex({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M2 5.5h7.5A2.5 2.5 0 0 1 12 8v11.5a2 2 0 0 0-2-2H2V5.5Z" />
      <path d="M22 5.5h-7.5A2.5 2.5 0 0 0 12 8v11.5a2 2 0 0 1 2-2H22V5.5Z" />
    </svg>
  );
}

export function IconScroll({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="11" x2="20" y2="11" />
      <line x1="4" y1="16" x2="15" y2="16" />
      <line x1="4" y1="20" x2="11" y2="20" />
    </svg>
  );
}

export function IconBooks({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="3" y="4" width="4" height="16" />
      <rect x="9" y="4" width="4" height="16" />
      <path d="M15 4.5 20.5 19.5" />
    </svg>
  );
}

export function IconSearch({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <line x1="15.5" y1="15.5" x2="21" y2="21" />
    </svg>
  );
}

export function IconArchive({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M5 4h14v16l-7-4-7 4V4Z" />
    </svg>
  );
}

export function IconType({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 18 9.5 6 15 18" />
      <line x1="6" y1="14" x2="13" y2="14" />
      <path d="M17 11.5h4.5M19.25 9.25v8.75" />
    </svg>
  );
}

export function IconSettings({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <line x1="3" y1="7" x2="21" y2="7" />
      <rect x="7" y="4.5" width="4" height="5" fill="var(--bsb-surface)" />
      <line x1="3" y1="17" x2="21" y2="17" />
      <rect x="13" y="14.5" width="4" height="5" fill="var(--bsb-surface)" />
    </svg>
  );
}

export function IconChevronLeft({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="15 4 7 12 15 20" />
    </svg>
  );
}

export function IconChevronRight({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="9 4 17 12 9 20" />
    </svg>
  );
}

export function IconReturn({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="9 14 4 9 9 4" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

export function IconHistory({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <polyline points="3 3 3 8 8 8" />
      <polyline points="12 7 12 12 15.5 14" />
    </svg>
  );
}

export function IconClose({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <line x1="5" y1="5" x2="19" y2="19" />
      <line x1="19" y1="5" x2="5" y2="19" />
    </svg>
  );
}

export function IconCopy({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <rect x="9" y="9" width="11" height="11" />
      <path d="M5 15H4V4h11v1" />
    </svg>
  );
}

export function IconNote({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M4 4h16v12l-4 4H4V4Z" />
      <line x1="8" y1="9" x2="16" y2="9" />
      <line x1="8" y1="13" x2="13" y2="13" />
    </svg>
  );
}

export function IconChevronDown({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="4 9 12 17 20 9" />
    </svg>
  );
}

export function IconTrash({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14H5V6" />
      <path d="M8 6V4h8v2" />
    </svg>
  );
}

export function IconPen({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export function IconMaximize({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="15 4 20 4 20 9" />
      <polyline points="9 20 4 20 4 15" />
      <line x1="20" y1="4" x2="14" y2="10" />
      <line x1="4" y1="20" x2="10" y2="14" />
    </svg>
  );
}

export function IconMinimize({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="4 14 10 14 10 20" />
      <polyline points="20 10 14 10 14 4" />
      <line x1="14" y1="10" x2="20" y2="4" />
      <line x1="4" y1="20" x2="10" y2="14" />
    </svg>
  );
}

export function IconMenu({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
    </svg>
  );
}

export function IconHome({ size = 18, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M3.5 10.5 12 3.5l8.5 7" />
      <path d="M5.5 9v10.5h13V9" />
      <path d="M10 19.5V14h4v5.5" />
    </svg>
  );
}

export function IconArrowRight({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <line x1="4" y1="12" x2="19" y2="12" />
      <polyline points="13 6 19 12 13 18" />
    </svg>
  );
}

export function IconShuffle({ size = 15, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <polyline points="16 3 21 3 21 8" />
      <line x1="4" y1="20" x2="21" y2="3" />
      <polyline points="21 16 21 21 16 21" />
      <line x1="15" y1="15" x2="21" y2="21" />
      <line x1="4" y1="4" x2="9" y2="9" />
    </svg>
  );
}

export function IconInstallApp({ size = 16, className }: IconProps) {
  return (
    <svg {...base(size, className)}>
      <path d="M12 3.5v11" />
      <polyline points="8 10.5 12 14.5 16 10.5" />
      <path d="M4.5 15.5V19.5h15v-4" />
    </svg>
  );
}

