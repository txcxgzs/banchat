export type AdminApi = (path: string, opts?: RequestInit) => Promise<any>;

export type AdminTabProps = {
  api: AdminApi;
  notify: (msg: string, err?: boolean) => void;
};

export function fmtDate(val?: string) {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const AVATAR_TONES = [
  'bg-blue-500/15 text-blue-600 dark:text-blue-400',
  'bg-violet-500/15 text-violet-600 dark:text-violet-400',
  'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  'bg-rose-500/15 text-rose-600 dark:text-rose-400',
  'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400',
];

export function avatarTone(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export const CARD_CLS =
  'border-border-light bg-surface-primary rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none';

export const TABLE_HEAD_CLS =
  'border-border-light bg-surface-secondary/60 text-text-secondary border-b text-[11px] font-medium tracking-wide';

export const BTN_PRIMARY_CLS =
  'bg-blue-600 text-white hover:bg-blue-700 border-transparent shadow-xs';
