import { useQuery } from '@tanstack/react-query';
import { Coins } from 'lucide-react';
import type { TMessage } from 'librechat-data-provider';
import { useAuthContext } from '~/hooks/AuthContext';

/**
 * Per-reply credit cost, shown at the end of an assistant message. Backed by the
 * transaction LibreChat's balance system records with the reply's messageId, so
 * the number matches what was actually deducted — including cancel/incomplete rates.
 */
export default function MessageCredits({ message }: { message: TMessage }) {
  const { token } = useAuthContext();
  const messageId = String(message?.messageId || '');
  const enabled = Boolean(token && messageId);

  const { data } = useQuery({
    queryKey: ['message-credits', messageId],
    queryFn: async () => {
      const res = await fetch(`/billing/usage/message/${encodeURIComponent(messageId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        return { found: false };
      }
      return res.json();
    },
    enabled,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });

  if (!data?.found || !data.tokenCredits) {
    return null;
  }

  return (
    <div
      className="text-text-tertiary mt-1.5 flex items-center gap-1 text-xs"
      aria-label="本条消息消耗积分"
      data-testid="message-credits"
    >
      <Coins className="size-3" />
      <span>
        本次回复{' '}
        <span className="text-text-secondary font-medium tabular-nums">{data.tokenCredits}</span> 积分
      </span>
      {Number(data.completionTokens) > 0 && (
        <span className="text-text-muted tabular-nums">· {data.completionTokens} tokens</span>
      )}
    </div>
  );
}
