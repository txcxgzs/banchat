import { useEffect, useState } from 'react';
import { Megaphone, X } from 'lucide-react';

export function AnnouncementBanner() {
  const [text, setText] = useState('');
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    fetch('/billing/public-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.announcement) {
          setText(String(data.announcement));
        }
      })
      .catch(() => {});
  }, []);

  if (!text || dismissed) {
    return null;
  }

  return (
    <div className="border-border-light bg-surface-secondary text-text-primary flex shrink-0 items-center justify-between gap-3 border-b px-4 py-1.5 text-xs">
      <div className="flex min-w-0 items-center gap-2">
        <Megaphone className="h-3.5 w-3.5 shrink-0 text-amber-500" />
        <span className="truncate">{text}</span>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="关闭公告"
        className="text-text-secondary hover:text-text-primary shrink-0 rounded p-0.5"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
