import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  EmptyState,
  Input,
  useToastContext,
} from '@librechat/client';
import {
  Archive,
  ArrowLeft,
  CloudDownload,
  Copy,
  Download,
  HardDrive,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { useAuthContext } from '~/hooks/AuthContext';
import { cn } from '~/utils';
import {
  deleteLocalConversation,
  exportVaultBackup,
  getLocalImageStats,
  importVaultBackup,
  listLocalConversations,
  saveLocalConversationsBulk,
} from '~/utils/localVault';
import type { LocalConversationRecord } from '~/utils/localVault';
import { fmtDate, Panel, StatusPill } from '~/components/Admin/types';

export default function LocalVaultPage() {
  const navigate = useNavigate();
  const { token } = useAuthContext();
  const { showToast } = useToastContext();
  const importRef = useRef<HTMLInputElement | null>(null);

  const [convos, setConvos] = useState<LocalConversationRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [query, setQuery] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [imageStats, setImageStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });

  const notify = useCallback(
    (msg: string, err = false) => {
      showToast({ message: msg, status: err ? 'error' : 'success', showIcon: true });
    },
    [showToast],
  );

  const loadVault = useCallback(async () => {
    const [list, imgStats] = await Promise.all([listLocalConversations(), getLocalImageStats()]);
    setConvos(list);
    setImageStats(imgStats);
    setSelectedId((prev) => prev || list[0]?.conversationId || '');
  }, []);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  const handleSyncFromCloud = async () => {
    if (!token) return;
    setSyncing(true);
    try {
      const res = await fetch('/billing/user/conversations-export?limit=100', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || '同步失败');
      const items: LocalConversationRecord[] = (data.conversations || []).map((c: any) => ({
        ...c,
        savedAt: new Date().toISOString(),
      }));
      const count = await saveLocalConversationsBulk(items);
      notify(`已将 ${count} 条云端对话安全备份到本地浏览器`);
      await loadVault();
    } catch (e: any) {
      notify(e.message || '同步失败', true);
    } finally {
      setSyncing(false);
    }
  };

  const handleExportJson = async () => {
    const backup = await exportVaultBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `banchat-local-vault-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('已导出完整本地档案备份（对话 + 生图）');
  };

  const handleImportJson = async (file?: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await importVaultBackup(parsed);
      notify(`已恢复 ${res.conversationsCount} 个对话和 ${res.imagesCount} 组本地图片`);
      await loadVault();
    } catch {
      notify('备份文件格式无效', true);
    }
  };

  const filteredConvos = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return convos;
    return convos.filter(
      (c) =>
        (c.title || '').toLowerCase().includes(q) ||
        (c.model || '').toLowerCase().includes(q) ||
        c.messages.some((m) => (m.text || '').toLowerCase().includes(q)),
    );
  }, [convos, query]);

  const activeConvo = useMemo(
    () => filteredConvos.find((c) => c.conversationId === selectedId) || filteredConvos[0] || null,
    [filteredConvos, selectedId],
  );

  const exportMarkdown = (c: LocalConversationRecord) => {
    const md = [
      `# ${c.title}`,
      `- 模型：${c.model || '-'}`,
      `- 更新时间：${fmtDate(c.updatedAt)}`,
      '',
      ...c.messages.map((m) => `### ${m.isCreatedByUser ? '用户' : m.sender || 'AI'}\n\n${m.text}\n`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(c.title || 'chat').slice(0, 30)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyContextForNewChat = (c: LocalConversationRecord) => {
    const snippet = c.messages
      .slice(-8)
      .map((m) => `${m.isCreatedByUser ? '用户' : '助手'}: ${m.text}`)
      .join('\n\n');
    const promptText = `请基于以下本地历史对话上下文继续：\n\n${snippet}\n\n我的新问题是：`;
    try {
      sessionStorage.setItem('banchat_resume_prompt', promptText);
    } catch {
      /* ignore */
    }
    navigator.clipboard?.writeText(promptText).catch(() => {});
    notify('已自动填入新对话输入框，可直接编辑发送');
    navigate('/c/new');
  };

  return (
    <div className="bg-surface-primary text-text-primary flex h-full w-full min-w-0 flex-col overflow-hidden">
      <header className="border-border-light bg-surface-primary flex h-13 shrink-0 items-center justify-between border-b px-4 md:px-6">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="bg-surface-inverted text-text-inverted flex size-7 items-center justify-center rounded-lg">
              <Archive className="size-3.5" />
            </div>
            <span className="text-sm font-semibold tracking-tight">本地档案库</span>
          </div>
          <span className="text-border-medium hidden sm:inline">|</span>
          <nav className="hidden items-center gap-1 sm:flex">
            <Button variant="ghost" size="xs" onClick={() => navigate('/c/new')} className="text-text-secondary gap-1.5">
              <ArrowLeft className="size-3.5" />
              返回对话
            </Button>
            <Button variant="ghost" size="xs" onClick={() => navigate('/studio')} className="text-text-secondary gap-1.5">
              <Sparkles className="size-3.5" />
              生图工作台
            </Button>
            <Button variant="ghost" size="xs" onClick={() => navigate('/wallet')} className="text-text-secondary gap-1.5">
              <Wallet className="size-3.5" />
              钱包账单
            </Button>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={importRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => handleImportJson(e.target.files?.[0])}
          />
          <Button size="sm" variant="outline" onClick={() => importRef.current?.click()} className="gap-1.5 text-xs">
            <Upload className="size-3.5" />
            导入备份
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportJson} className="gap-1.5 text-xs">
            <Download className="size-3.5" />
            导出全量 JSON
          </Button>
          <Button size="sm" onClick={handleSyncFromCloud} disabled={syncing} className="gap-1.5 text-xs">
            <CloudDownload className="size-3.5" />
            {syncing ? '同步中...' : '同步云端对话到本地'}
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Conversation List */}
        <aside className="border-border-light bg-surface-sidebar flex w-80 shrink-0 flex-col border-r">
          <div className="border-border-light space-y-2 border-b p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-text-secondary inline-flex items-center gap-1.5">
                <HardDrive className="size-3.5" />
                本地离线永久保留
              </span>
              <StatusPill tone="info">
                {convos.length} 对话 · {imageStats.count} 图组
              </StatusPill>
            </div>
            <div className="relative">
              <Search className="text-text-tertiary pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="检索本地对话内容或标题..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {filteredConvos.map((c) => {
              const active = activeConvo?.conversationId === c.conversationId;
              return (
                <button
                  key={c.conversationId}
                  type="button"
                  onClick={() => setSelectedId(c.conversationId)}
                  className={cn(
                    'w-full rounded-lg p-2.5 text-start transition-colors',
                    active ? 'bg-surface-nav-selected text-text-primary' : 'hover:bg-surface-nav-hover text-text-secondary',
                  )}
                >
                  <div className="text-text-primary truncate text-xs font-medium">{c.title || '新对话'}</div>
                  <div className="text-text-muted mt-1 flex items-center justify-between text-[11px] tabular-nums">
                    <span className="truncate font-mono">{c.model || 'chat'}</span>
                    <span>{c.messages.length} 条</span>
                  </div>
                </button>
              );
            })}
            {filteredConvos.length === 0 && (
              <EmptyState
                icon={MessageSquare}
                title="暂无本地对话备份"
                description="点击右上角「同步云端对话到本地」，即使云端清理后仍可随时阅读和延续"
              />
            )}
          </div>
        </aside>

        {/* Right Reader */}
        <main className="min-h-0 flex-1 overflow-y-auto p-5 md:p-7">
          {!activeConvo ? (
            <Panel className="py-20">
              <EmptyState
                icon={Archive}
                title="选择或同步本地对话"
                description="所有同步至本机的对话与图片均储存在浏览器 IndexedDB 中，支持离线查阅与 JSON 导出恢复"
                action={
                  <Button size="sm" onClick={handleSyncFromCloud} disabled={syncing}>
                    立即同步云端对话
                  </Button>
                }
              />
            </Panel>
          ) : (
            <div className="mx-auto max-w-4xl space-y-4">
              <Panel className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <h2 className="text-text-primary truncate text-base font-semibold">{activeConvo.title}</h2>
                  <div className="text-text-secondary mt-1 flex flex-wrap items-center gap-2 text-xs">
                    {activeConvo.model && <StatusPill tone="info">{activeConvo.model}</StatusPill>}
                    <span>保存于 {fmtDate(activeConvo.savedAt)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="xs" variant="outline" onClick={() => exportMarkdown(activeConvo)}>
                    <Download className="size-3.5" />
                    导出 Markdown
                  </Button>
                  <Button size="xs" onClick={() => copyContextForNewChat(activeConvo)}>
                    <Copy className="size-3.5" />
                    复制上下文继续聊
                  </Button>
                  <Button
                    size="xs"
                    variant="destructive-soft"
                    onClick={async () => {
                      await deleteLocalConversation(activeConvo.conversationId);
                      notify('已删除本地副本');
                      setSelectedId('');
                      loadVault();
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </Panel>

              <div className="space-y-3">
                {activeConvo.messages.map((m) => (
                  <Panel
                    key={m.messageId}
                    className={cn(
                      'p-4 text-xs leading-relaxed',
                      m.isCreatedByUser ? 'bg-surface-secondary/50' : 'bg-chart-widget-surface',
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <StatusPill tone={m.isCreatedByUser ? 'neutral' : 'info'}>
                        {m.isCreatedByUser ? '用户' : m.sender || m.model || 'AI'}
                      </StatusPill>
                      <span className="text-text-muted text-[11px] tabular-nums">{fmtDate(m.createdAt)}</span>
                    </div>
                    <div className="text-text-primary whitespace-pre-wrap break-words">{m.text}</div>
                  </Panel>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
