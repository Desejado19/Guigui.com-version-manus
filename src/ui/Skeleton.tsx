import React from 'react';

type SkeletonSize = string | number;

const sizeToCss = (value: SkeletonSize | undefined): string | undefined => {
  if (value === undefined) return undefined;
  return typeof value === 'number' ? `${value}px` : value;
};

const motionSafe = 'animate-pulse motion-reduce:animate-none';

const baseClass = (rounded: string) =>
  `${motionSafe} bg-[var(--color-neutral-100)] dark:bg-[var(--color-neutral-700)] ${rounded}`;

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  width?: SkeletonSize;
  height?: SkeletonSize;
  /** Formato dos cantos. Aceita tokens Tailwind (sm/md/lg/xl/full) ou classe arbitrária. */
  rounded?: 'none' | 'sm' | 'md' | 'lg' | 'xl' | 'full' | string;
  circle?: boolean;
  /** Número de linhas (atalho para SkeletonText). */
  lines?: number;
}

const ROUNDED_MAP: Record<string, string> = {
  none: 'rounded-none',
  sm: 'rounded-sm',
  md: 'rounded-[var(--radius-md)]',
  lg: 'rounded-[var(--radius-lg)]',
  xl: 'rounded-[var(--radius-xl)]',
  full: 'rounded-full',
};

export const Skeleton: React.FC<SkeletonProps> = ({
  width = '100%',
  height = '1rem',
  rounded = 'md',
  circle = false,
  className = '',
  style,
  ...props
}) => {
  const roundedClass = circle
    ? 'rounded-full'
    : ROUNDED_MAP[rounded] ?? rounded;
  return (
    <div
      aria-hidden="true"
      role="presentation"
      className={`${baseClass(roundedClass)} ${className}`}
      style={{ width: sizeToCss(width), height: sizeToCss(height), ...style }}
      {...props}
    />
  );
};

/* ---------- Texto ---------- */

export interface SkeletonTextProps {
  lines?: number;
  /** Largura da última linha (ex.: '60%'). */
  lastLineWidth?: string;
  lineHeight?: SkeletonSize;
  gap?: SkeletonSize;
  className?: string;
}

export const SkeletonText: React.FC<SkeletonTextProps> = ({
  lines = 3,
  lastLineWidth = '60%',
  lineHeight = '0.875rem',
  gap = '0.5rem',
  className = '',
}) => {
  const count = Math.max(1, lines);
  return (
    <div className={`space-y-[${gap}] ${className}`} style={{ display: 'flex', flexDirection: 'column', gap: sizeToCss(gap) }}>
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton
          key={i}
          height={lineHeight}
          width={i === count - 1 && count > 1 ? lastLineWidth : '100%'}
        />
      ))}
    </div>
  );
};

/* ---------- Avatar ---------- */

export interface SkeletonAvatarProps {
  size?: SkeletonSize;
  className?: string;
}

export const SkeletonAvatar: React.FC<SkeletonAvatarProps> = ({ size = 40, className = '' }) => (
  <Skeleton circle width={size} height={size} className={className} />
);

/* ---------- Imagem ---------- */

export interface SkeletonImageProps {
  width?: SkeletonSize;
  height?: SkeletonSize;
  aspectRatio?: string;
  className?: string;
}

export const SkeletonImage: React.FC<SkeletonImageProps> = ({ width = '100%', height, aspectRatio, className = '' }) => (
  <Skeleton
    width={width}
    height={height}
    rounded="lg"
    className={className}
    style={aspectRatio ? { aspectRatio } : undefined}
  />
);

/* ---------- Botão ---------- */

export interface SkeletonButtonProps {
  width?: SkeletonSize;
  height?: SkeletonSize;
  className?: string;
}

export const SkeletonButton: React.FC<SkeletonButtonProps> = ({ width = '6rem', height = '2.25rem', className = '' }) => (
  <Skeleton width={width} height={height} rounded="lg" className={className} />
);

/* ---------- Cartão ---------- */

export interface SkeletonCardProps {
  /** Número de linhas de texto no corpo. */
  lines?: number;
  /** Mostrar placeholder de imagem no topo. */
  withImage?: boolean;
  imageHeight?: SkeletonSize;
  className?: string;
}

export const SkeletonCard: React.FC<SkeletonCardProps> = ({ lines = 3, withImage = false, imageHeight = '8rem', className = '' }) => (
  <div
    className={`rounded-[var(--radius-lg)] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-4 space-y-3 ${className}`}
    aria-hidden="true"
  >
    {withImage && <Skeleton height={imageHeight} rounded="lg" />}
    <Skeleton height="1rem" width="60%" />
    <SkeletonText lines={lines} lineHeight="0.75rem" />
  </div>
);

/* ---------- Tabela ---------- */

export interface SkeletonTableProps {
  rows?: number;
  columns?: number;
  /** Larguras relativas das colunas (ex.: ['30%','20%','20%','30%']). */
  columnWidths?: string[];
  header?: boolean;
  className?: string;
}

export const SkeletonTable: React.FC<SkeletonTableProps> = ({
  rows = 5,
  columns = 4,
  columnWidths,
  header = true,
  className = '',
}) => {
  const widths = columnWidths && columnWidths.length === columns
    ? columnWidths
    : Array.from({ length: columns }, () => `${Math.floor(100 / columns)}%`);
  return (
    <div className={`w-full ${className}`} aria-hidden="true" role="status" aria-label="A carregar tabela">
      {header && (
        <div className="flex gap-3 px-4 py-3 border-b border-[var(--color-border-subtle)] bg-slate-50 dark:bg-slate-800/60">
          {widths.map((w, i) => (
            <Skeleton key={`h-${i}`} height="0.75rem" width={w} />
          ))}
        </div>
      )}
      <div className="divide-y divide-[var(--color-border-subtle)]">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="flex gap-3 px-4 py-3">
            {widths.map((w, c) => (
              <Skeleton key={`${r}-${c}`} height="0.875rem" width={c === 0 ? '70%' : w} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------- Lista ---------- */

export interface SkeletonListProps {
  items?: number;
  /** Mostrar avatar à esquerda. */
  withAvatar?: boolean;
  avatarSize?: SkeletonSize;
  lines?: number;
  className?: string;
}

export const SkeletonList: React.FC<SkeletonListProps> = ({
  items = 4,
  withAvatar = true,
  avatarSize = 40,
  lines = 2,
  className = '',
}) => (
  <div className={`space-y-3 ${className}`} aria-hidden="true" role="status" aria-label="A carregar lista">
    {Array.from({ length: items }).map((_, i) => (
      <div key={i} className="flex items-start gap-3">
        {withAvatar && <SkeletonAvatar size={avatarSize} />}
        <div className="flex-1 space-y-2">
          <Skeleton height="0.875rem" width="60%" />
          {lines > 1 && <SkeletonText lines={lines - 1} lineHeight="0.75rem" lastLineWidth="40%" />}
        </div>
      </div>
    ))}
  </div>
);

/* ---------- Formulário ---------- */

export interface SkeletonFormProps {
  fields?: number;
  className?: string;
}

export const SkeletonForm: React.FC<SkeletonFormProps> = ({ fields = 4, className = '' }) => (
  <div className={`space-y-4 ${className}`} aria-hidden="true" role="status" aria-label="A carregar formulário">
    {Array.from({ length: fields }).map((_, i) => (
      <div key={i} className="space-y-1.5">
        <Skeleton height="0.75rem" width="30%" />
        <Skeleton height="2.25rem" width="100%" rounded="lg" />
      </div>
    ))}
    <div className="pt-2">
      <SkeletonButton width="8rem" />
    </div>
  </div>
);

/* ---------- Dashboard ---------- */

export interface SkeletonDashboardProps {
  /** Número de cartões KPI no topo. */
  kpis?: number;
  /** Número de linhas de tabela. */
  tableRows?: number;
  className?: string;
}

export const SkeletonDashboard: React.FC<SkeletonDashboardProps> = ({ kpis = 4, tableRows = 5, className = '' }) => (
  <div className={`space-y-6 ${className}`} aria-hidden="true" role="status" aria-label="A carregar painel">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Array.from({ length: kpis }).map((_, i) => (
        <div key={i} className="rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-3 space-y-2">
          <Skeleton height="0.75rem" width="60%" />
          <Skeleton height="1.5rem" width="40%" />
          <Skeleton height="0.625rem" width="80%" />
        </div>
      ))}
    </div>
    <SkeletonCard lines={2} withImage={false} className="h-40" />
    <SkeletonTable rows={tableRows} columns={4} />
  </div>
);

export default Skeleton;
