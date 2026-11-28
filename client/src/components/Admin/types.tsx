import type { HTMLAttributes, ReactNode } from 'react';
import {
  Button,
  OGDialog,
  OGDialogContent,
  OGDialogDescription,
  OGDialogFooter,
  OGDialogHeader,
  OGDialogTitle,
} from '@librechat/client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '~/utils';

export type AdminApi = (path: string, opts?: RequestInit) => Promise<any>;

export type AdminTabProps = {
  api: AdminApi;
  notify: (msg: string, err?: boolean) => void;
  onNavigateTab?: (tab: string) => void;
};

export function fmtDate(val?: string | Date | null) {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function fmtShortDate(val?: string | Date | null) {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fmtCurrency(val?: number | null) {
  const n = Number(val || 0);
  return `¥${n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtCompact(val?: number | null) {
  const n = Number(val || 0);
  if (Math.abs(n) >= 10000) {
    return new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  }
  return n.toLocaleString('zh-CN');
}

const AVATAR_TONES = [
  'bg-status-info-subtle text-status-info',
  'bg-status-success-subtle text-status-success',
  'bg-status-warning-subtle text-status-warning',
  'bg-status-neutral-subtle text-status-neutral',
];

export function avatarTone(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

/** Matches LibreChat InsightsView Panel surface & border tokens. */
export function Panel({
  children,
  className,
  ...rest
}: {
  children: ReactNode;
  className?: string;
} & HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn(
        'border-chart-widget-stroke bg-chart-widget-surface min-w-0 rounded-lg border p-5',
        className,
      )}
      {...rest}
    >
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-text-primary text-lg font-semibold tracking-tight">{title}</h2>
        {description && <p className="text-text-secondary mt-0.5 text-xs">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export type StatusTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

const TONE_CLASS: Record<StatusTone, string> = {
  success: 'border-status-success-border bg-status-success-subtle text-status-success',
  warning: 'border-status-warning-border bg-status-warning-subtle text-status-warning',
  error: 'border-status-error-border bg-status-error-subtle text-status-error',
  info: 'border-status-info-border bg-status-info-subtle text-status-info',
  neutral: 'border-status-neutral-border bg-status-neutral-subtle text-status-neutral',
};

const DOT_CLASS: Record<StatusTone, string> = {
  success: 'bg-status-success',
  warning: 'bg-status-warning',
  error: 'bg-status-error',
  info: 'bg-status-info',
  neutral: 'bg-status-neutral',
};

export function StatusPill({
  tone = 'neutral',
  children,
  dot = false,
  className,
}: {
  tone?: StatusTone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        TONE_CLASS[tone],
        className,
      )}
    >
      {dot && <span className={cn('size-1.5 rounded-full', DOT_CLASS[tone])} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function PaginationBar({
  page,
  totalPages,
  total,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (next: number) => void;
}) {
  return (
    <div className="border-border-light flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs">
      <span className="text-text-secondary tabular-nums">
        共 <strong className="text-text-primary font-medium">{total.toLocaleString()}</strong> 条 · 第 {page} / {Math.max(1, totalPages)} 页
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="size-3.5" />
          上一页
        </Button>
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          下一页
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  return (
    <OGDialog open={open} onOpenChange={(v) => !v && onCancel()}>
      <OGDialogContent className="w-11/12 max-w-md p-5">
        <OGDialogHeader>
          <OGDialogTitle>{title}</OGDialogTitle>
          <OGDialogDescription>{description}</OGDialogDescription>
        </OGDialogHeader>
        <OGDialogFooter className="mt-4 gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={loading}>
            取消
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'default'}
            size="sm"
            onClick={onConfirm}
            disabled={loading}
          >
            {confirmLabel}
          </Button>
        </OGDialogFooter>
      </OGDialogContent>
    </OGDialog>
  );
}

export const TABLE_HEAD_CLS =
  'border-border-medium bg-surface-secondary text-text-secondary border-b text-xs font-medium';
