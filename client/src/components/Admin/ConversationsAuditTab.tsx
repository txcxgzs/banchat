import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  EmptyState,
  Input,
  OGDialog,
  OGDialogContent,
  OGDialogDescription,
  OGDialogHeader,
  OGDialogTitle,
  Spinner,
} from '@librechat/client';
import { Eye, MessageSquare, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { cn } from '~/utils';
import {
  ConfirmDialog,
  fmtDate,
  fmtShortDate,
  PageHeader,
  PaginationBar,
  Panel,
  StatusPill,
  TABLE_HEAD_CLS,
} from './types';
import type { AdminTabProps } from './types';

function remainingDays(expiresAt?: string) {
  if (!expiresAt) return 7;
  const ms = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}

export function ConversationsAuditTab({
  api,
  notify,
  initialUserId = '',
  onClearUserFilter,
}: AdminTabProps & { initialUserId?: string; onClearUserFilter?: () => void }) {
  const [conversations, setConversations] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'all' | 'active' | 'deleted'>('all');
  const [userIdFilter, setUserIdFilter] = useState(initialUserId);
  const [loading, setLoading] = useState(false);

  const [inspectConvo, setInspectConvo] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  useEffect(() => {
    setUserIdFilter(initialUserId);
    setPage(1);
  }, [initialUserId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        search,
        scope,
        userId: userIdFilter,
        page: String(page),
        limit: '25',
      });
      const data = await api(`/billing/admin/conversations?${qs.toString()}`);
      setConversations(data.conversations || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoading(false);
    }
  }, [api, notify, search, scope, userIdFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const openTranscript = async (convo: any) => {
    setInspectConvo(convo);
    setMessages([]);
    setLoadingMsgs(true);
    try {
      const data = await api(`/billing/admin/conversations/${encodeURIComponent(convo.conversationId)}/messages`);
      setMessages(data.messages || []);
    } catch (e: any) {
      notify(e.message, true);
    } finally {
      setLoadingMsgs(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="用户对话审计"
        description="全站云端会话检索、消息上下文审阅与合规清理"
        actions={
          <Button size="sm" variant="outline" onClick={load} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            刷新
          </Button>
        }
      />

      <Panel className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="border-border-light bg-surface-secondary inline-flex rounded-lg border p-0.5 text-xs">
            {(
              [
                ['all', '全部会话'],
                ['active', '正常保留'],
                ['deleted', '用户已删 (7天留痕)'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setScope(k);
                  setPage(1);
                }}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  scope === k
                    ? 'bg-surface-primary text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="搜索用户邮箱 / 会话标题 / 模型..."
              className="h-8 w-64 pl-8 text-xs"
            />
          </div>
          {userIdFilter && (
            <StatusPill tone="info">
              <span>限定用户: {userIdFilter}</span>
              <button
                type="button"
                onClick={() => {
                  setUserIdFilter('');
                  onClearUserFilter?.();
                }}
                aria-label="清除用户筛选"
              >
                <X className="size-3" />
              </button>
            </StatusPill>
          )}
        </div>
        <span className="text-text-secondary text-xs tabular-nums">共 {total.toLocaleString()} 个会话</span>
      </Panel>

      <Panel className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className={TABLE_HEAD_CLS}>
              <tr>
                <th className="px-4 py-3">会话标题 / ID</th>
                <th className="px-4 py-3">用户</th>
                <th className="px-4 py-3">模型 / 端点</th>
                <th className="px-4 py-3">消息数</th>
                <th className="px-4 py-3">更新时间</th>
                <th className="px-4 py-3 text-end">操作</th>
              </tr>
            </thead>
            <tbody className="divide-border-light divide-y">
              {conversations.map((c) => (
                <tr key={c.conversationId} className="hover:bg-surface-hover transition-colors">
                  <td className="max-w-xs px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-text-primary truncate font-semibold">{c.title}</span>
                      {c.deletedByUser && (
                        <StatusPill tone="warning">已删 · 剩 {remainingDays(c.expiresAt)} 天</StatusPill>
                      )}
                    </div>
                    <div className="text-text-muted truncate font-mono text-[10px]">{c.conversationId}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-text-primary font-medium">{c.userEmail || c.userName || c.userId}</div>
                    {c.userEmail && <div className="text-text-muted font-mono text-[10px]">{c.userId}</div>}
                  </td>
                  <td className="px-4 py-3">
                    {c.model ? <StatusPill tone="info">{c.model}</StatusPill> : <span className="text-text-muted">-</span>}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{c.messageCount}</td>
                  <td className="text-text-secondary px-4 py-3 whitespace-nowrap tabular-nums">
                    {fmtDate(c.updatedAt || c.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-end">
                    <div className="inline-flex gap-1">
                      <Button size="xs" variant="outline" onClick={() => openTranscript(c)}>
                        <Eye className="size-3" />
                        查看对话
                      </Button>
                      <Button size="icon-sm" variant="destructive-soft" onClick={() => setDeleteTarget(c)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {conversations.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState icon={MessageSquare} title="暂无对话记录" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
      </Panel>

      {/* Transcript Modal */}
      <OGDialog open={Boolean(inspectConvo)} onOpenChange={(v) => !v && setInspectConvo(null)}>
        <OGDialogContent className="w-11/12 max-w-3xl p-5">
          <OGDialogHeader>
            <OGDialogTitle>{inspectConvo?.title || '对话内容'}</OGDialogTitle>
            <OGDialogDescription>
              用户：{inspectConvo?.userEmail || inspectConvo?.userId} · 模型：{inspectConvo?.model || '-'}
              {inspectConvo?.deletedByUser && inspectConvo?.expiresAt
                ? ` · 用户已删（保留至 ${fmtShortDate(inspectConvo.expiresAt)}）`
                : ''}
            </OGDialogDescription>
          </OGDialogHeader>
          <div className="mt-3 max-h-[65vh] space-y-3 overflow-y-auto pr-1 text-xs">
            {loadingMsgs ? (
              <div className="flex items-center justify-center py-12">
                <Spinner className="size-6" />
              </div>
            ) : messages.length === 0 ? (
              <EmptyState icon={MessageSquare} title="该会话暂无消息明细" />
            ) : (
              messages.map((m) => (
                <div
                  key={m.messageId}
                  className={cn(
                    'border-border-light rounded-lg border p-3.5',
                    m.isCreatedByUser ? 'bg-surface-secondary/50' : 'bg-surface-primary',
                  )}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusPill tone={m.isCreatedByUser ? 'neutral' : 'info'}>
                        {m.isCreatedByUser ? '用户' : m.sender || m.model || 'AI'}
                      </StatusPill>
                      {m.tokenCount != null && (
                        <span className="text-text-muted text-[10px] tabular-nums">{m.tokenCount} tokens</span>
                      )}
                    </div>
                    <span className="text-text-muted text-[10px] tabular-nums">{fmtDate(m.createdAt)}</span>
                  </div>
                  <div className="text-text-primary leading-relaxed whitespace-pre-wrap break-words">{m.text}</div>
                </div>
              ))
            )}
          </div>
        </OGDialogContent>
      </OGDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        title="删除云端对话"
        description={`确认删除会话「${deleteTarget?.title}」及其云端消息记录？（若用户已备份至本地档案库，其本地副本不受影响）`}
        confirmLabel="确认删除"
        onConfirm={async () => {
          if (!deleteTarget) return;
          await api(`/billing/admin/conversations/${encodeURIComponent(deleteTarget.conversationId)}`, {
            method: 'DELETE',
          });
          notify('云端会话已删除');
          setDeleteTarget(null);
          load();
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
