import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@librechat/client';
import {
  ArrowRight,
  Check,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { fmtCurrency, Panel, StatusPill } from '~/components/Admin/types';

type PublicConfig = {
  siteName: string;
  announcement: string;
  allowRegistration: boolean;
  requireInviteCode: boolean;
  landingPrompts: string[];
  imageTemplates: { label: string; prompt: string }[];
};

export default function LandingPage() {
  const navigate = useNavigate();
  const [config, setConfig] = useState<PublicConfig>({
    siteName: 'Banchat',
    announcement: '',
    allowRegistration: true,
    requireInviteCode: false,
    landingPrompts: [],
    imageTemplates: [],
  });
  const [plans, setPlans] = useState<any[]>([]);

  useEffect(() => {
    Promise.all([
      fetch('/billing/public-config').then((r) => (r.ok ? r.json() : null)),
      fetch('/billing/plans').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([cfg, pl]) => {
        if (cfg) setConfig((prev) => ({ ...prev, ...cfg }));
        if (pl?.plans) setPlans(pl.plans);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="bg-surface-primary text-text-primary min-h-screen w-full overflow-y-auto">
      {/* Header */}
      <header className="border-border-light bg-surface-primary/90 sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 md:px-8">
          <div className="flex items-center gap-2.5">
            <div className="bg-surface-inverted text-text-inverted flex size-7 items-center justify-center rounded-lg text-xs font-bold">
              {config.siteName.slice(0, 1).toUpperCase()}
            </div>
            <span className="text-base font-semibold tracking-tight">{config.siteName}</span>
          </div>
          <nav className="text-text-secondary hidden items-center gap-6 text-sm md:flex">
            <a href="#capabilities" className="hover:text-text-primary transition-colors">
              核心能力
            </a>
            <a href="#studio" className="hover:text-text-primary transition-colors">
              生图工作台
            </a>
            <a href="#pricing" className="hover:text-text-primary transition-colors">
              会员套餐
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate('/login')}>
              登录
            </Button>
            <Button size="sm" onClick={() => navigate('/c/new')} className="gap-1.5">
              进入工作台
              <ArrowRight className="size-3.5" />
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-4 pt-16 pb-14 text-center md:px-8 md:pt-24">
        {config.announcement && (
          <div className="mb-6 inline-flex">
            <StatusPill tone="info">{config.announcement}</StatusPill>
          </div>
        )}
        <h1 className="text-text-primary mx-auto max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl sm:leading-tight">
          多模型无界对话与专业 AI 创作工作台
        </h1>
        <p className="text-text-secondary mx-auto mt-5 max-w-2xl text-sm leading-relaxed sm:text-base">
          一个账号畅享前沿大语言模型、代码协作与专业文生图 / 以图生图工作流。按实际用量透明计费，支持会员等级折扣与多通道高可用加速。
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button size="lg" onClick={() => navigate('/c/new')} className="gap-2">
            <MessageSquare className="size-4" />
            立即开始对话
          </Button>
          <Button size="lg" variant="outline" onClick={() => navigate('/studio')} className="gap-2">
            <Sparkles className="size-4" />
            打开生图工作台
          </Button>
        </div>
      </section>

      {/* Capabilities */}
      <section id="capabilities" className="mx-auto max-w-6xl px-4 py-10 md:px-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Panel className="space-y-2.5">
            <div className="bg-surface-secondary text-text-primary flex size-9 items-center justify-center rounded-lg">
              <MessageSquare className="size-4" />
            </div>
            <h3 className="text-text-primary text-sm font-semibold">全能对话与多模型路由</h3>
            <p className="text-text-secondary text-xs leading-relaxed">
              一键切换旗舰推理、代码生成与长上下文模型，多上游自动故障转移，响应稳定流畅。
            </p>
          </Panel>
          <Panel className="space-y-2.5">
            <div className="bg-surface-secondary text-text-primary flex size-9 items-center justify-center rounded-lg">
              <ImageIcon className="size-4" />
            </div>
            <h3 className="text-text-primary text-sm font-semibold">专业生图与以图生图</h3>
            <p className="text-text-secondary text-xs leading-relaxed">
              独立全屏创作画廊，支持参考图上传编辑、反向提示词控制、多比例高精度出图。
            </p>
          </Panel>
          <Panel className="space-y-2.5">
            <div className="bg-surface-secondary text-text-primary flex size-9 items-center justify-center rounded-lg">
              <Zap className="size-4" />
            </div>
            <h3 className="text-text-primary text-sm font-semibold">透明积分与会员折扣</h3>
            <p className="text-text-secondary text-xs leading-relaxed">
              每一笔 Token 与生图消耗均可追溯明细，升级会员即享全站模型折扣与每日签到奖励。
            </p>
          </Panel>
          <Panel className="space-y-2.5">
            <div className="bg-surface-secondary text-text-primary flex size-9 items-center justify-center rounded-lg">
              <ShieldCheck className="size-4" />
            </div>
            <h3 className="text-text-primary text-sm font-semibold">失败自动退款保障</h3>
            <p className="text-text-secondary text-xs leading-relaxed">
              生图采用预扣与原子结算机制，异常或服务中断时系统自动退还全部积分。
            </p>
          </Panel>
        </div>
      </section>

      {/* Inspiration Showcase */}
      {(config.landingPrompts.length > 0 || config.imageTemplates.length > 0) && (
        <section id="studio" className="mx-auto max-w-6xl px-4 py-10 md:px-8">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {config.landingPrompts.length > 0 && (
              <Panel className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <MessageSquare className="size-4" />
                  <span>热门对话场景</span>
                </div>
                <div className="space-y-2">
                  {config.landingPrompts.slice(0, 4).map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => navigate('/c/new')}
                      className="border-border-light bg-surface-secondary/40 hover:bg-surface-hover text-text-secondary hover:text-text-primary flex w-full items-center justify-between rounded-lg border px-3 py-2 text-start text-xs transition-colors"
                    >
                      <span className="truncate">{p}</span>
                      <ArrowRight className="size-3.5 shrink-0" />
                    </button>
                  ))}
                </div>
              </Panel>
            )}
            {config.imageTemplates.length > 0 && (
              <Panel className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Layers className="size-4" />
                  <span>灵感生图模板</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {config.imageTemplates.slice(0, 4).map((tpl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => navigate('/studio')}
                      className="border-border-light bg-surface-secondary/40 hover:bg-surface-hover rounded-lg border p-3 text-start transition-colors"
                    >
                      <div className="text-text-primary text-xs font-semibold">{tpl.label}</div>
                      <div className="text-text-secondary mt-1 line-clamp-2 text-[11px]">{tpl.prompt}</div>
                    </button>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </section>
      )}

      {/* Pricing */}
      {plans.length > 0 && (
        <section id="pricing" className="mx-auto max-w-6xl px-4 py-12 md:px-8">
          <div className="mb-8 text-center">
            <h2 className="text-text-primary text-2xl font-bold tracking-tight">灵活透明的充值与订阅方案</h2>
            <p className="text-text-secondary mt-2 text-xs sm:text-sm">支持在线充值、优惠码折扣与卡密兑换</p>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {plans.map((p, idx) => {
              const featured = Boolean(p.badge) || idx === 1;
              const features: string[] = Array.isArray(p.features) ? p.features : [];
              return (
                <Panel
                  key={p.id}
                  className={`flex flex-col justify-between ${featured ? 'border-border-heavy' : ''}`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-text-primary text-base font-semibold">{p.name}</span>
                      {(p.badge || idx === 1) && <StatusPill tone="info">{p.badge || '推荐'}</StatusPill>}
                    </div>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-text-primary text-3xl font-bold tabular-nums">
                        {fmtCurrency(p.priceCny)}
                      </span>
                      {p.originalPriceCny && (
                        <span className="text-text-muted text-xs line-through tabular-nums">
                          {fmtCurrency(p.originalPriceCny)}
                        </span>
                      )}
                    </div>
                    <div className="mt-2">
                      <StatusPill tone="success">到账 {Number(p.credits || 0).toLocaleString()} 积分</StatusPill>
                    </div>
                    {p.description && <p className="text-text-secondary mt-3 text-xs">{p.description}</p>}
                    {features.length > 0 && (
                      <ul className="border-border-light mt-4 space-y-2 border-t pt-3 text-xs">
                        {features.map((f, fIdx) => (
                          <li key={fIdx} className="text-text-secondary flex items-start gap-2">
                            <Check className="text-status-success mt-0.5 size-3.5 shrink-0" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <Button
                    className="mt-5 w-full"
                    variant={featured ? 'default' : 'outline'}
                    onClick={() => navigate('/wallet')}
                  >
                    选择方案
                  </Button>
                </Panel>
              );
            })}
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="border-border-light text-text-muted border-t py-8 text-center text-xs">
        © {new Date().getFullYear()} {config.siteName} · AI Conversation & Creative Studio
      </footer>
    </div>
  );
}
