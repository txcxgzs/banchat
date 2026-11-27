export type AdminApi = (path: string, opts?: RequestInit) => Promise<any>;

export type AdminTabProps = {
  api: AdminApi;
  notify: (msg: string, err?: boolean) => void;
};

export function fmtDate(val?: string) {
  if (!val) return '-';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('zh-CN', { hour12: false });
}
