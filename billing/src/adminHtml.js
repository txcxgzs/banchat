const ADMIN_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Banchat Console · 商业化管理后台</title>
  <style>
    :root {
      --bg:#090d16; --sidebar:#0d1320; --card:#121928; --card-hover:#172033;
      --border:#1f2a3d; --text:#e5e7eb; --muted:#8b98ad;
      --accent:#3b82f6; --accent-soft:rgba(59,130,246,.14);
      --ok:#10b981; --ok-soft:rgba(16,185,129,.14);
      --warn:#f59e0b; --warn-soft:rgba(245,158,11,.14);
      --danger:#ef4444; --danger-soft:rgba(239,68,68,.14);
    }
    * { box-sizing:border-box; }
    body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--text); min-height:100vh; }
    .app { display:flex; min-height:100vh; }
    .sidebar { width:228px; background:var(--sidebar); border-right:1px solid var(--border); padding:18px 12px; display:flex; flex-direction:column; gap:6px; shrink:0; }
    .brand { font-size:16px; font-weight:700; padding:6px 10px 14px; display:flex; align-items:center; gap:8px; border-bottom:1px solid var(--border); margin-bottom:8px; }
    .brand-dot { width:9px; height:9px; border-radius:50%; background:var(--accent); box-shadow:0 0 10px var(--accent); }
    .nav-btn { width:100%; text-align:left; background:transparent; border:none; color:var(--muted); padding:9px 12px; border-radius:8px; font-size:13px; cursor:pointer; display:flex; align-items:center; justify-content:space-between; transition:all .15s; }
    .nav-btn:hover { background:var(--card); color:var(--text); }
    .nav-btn.active { background:var(--accent-soft); color:#60a5fa; font-weight:600; }
    .main { flex:1; min-width:0; display:flex; flex-direction:column; }
    .topbar { height:56px; border-bottom:1px solid var(--border); padding:0 24px; display:flex; align-items:center; justify-content:space-between; gap:12px; background:rgba(13,19,32,.7); backdrop-filter:blur(8px); position:sticky; top:0; z-index:20; }
    .content { padding:22px 24px; max-width:1280px; width:100%; margin:0 auto; }
    .grid-4 { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:14px; margin-bottom:18px; }
    .grid-2 { display:grid; grid-template-columns:repeat(auto-fit,minmax(360px,1fr)); gap:16px; margin-bottom:18px; }
    .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:18px; margin-bottom:16px; }
    .kpi-label { font-size:12px; color:var(--muted); }
    .kpi-val { font-size:24px; font-weight:700; margin-top:6px; font-variant-numeric:tabular-nums; }
    .kpi-sub { font-size:11px; color:var(--muted); margin-top:4px; }
    .row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
    .between { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; }
    input, select, textarea { background:#0b101b; color:var(--text); border:1px solid var(--border); border-radius:8px; padding:8px 10px; font-size:13px; outline:none; }
    input:focus, select:focus, textarea:focus { border-color:var(--accent); }
    button { background:var(--accent); color:#fff; border:1px solid var(--accent); border-radius:8px; padding:7px 12px; font-size:13px; cursor:pointer; font-weight:500; }
    button.ghost { background:transparent; border-color:var(--border); color:var(--text); }
    button.ghost:hover { background:var(--card-hover); }
    button.danger { background:transparent; border-color:var(--danger); color:var(--danger); }
    button.sm { padding:4px 8px; font-size:12px; }
    table { width:100%; border-collapse:collapse; font-size:13px; margin-top:12px; }
    th, td { text-align:left; padding:10px 8px; border-bottom:1px solid var(--border); vertical-align:middle; }
    th { color:var(--muted); font-weight:500; font-size:12px; }
    tr:hover td { background:rgba(255,255,255,.015); }
    .pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:500; }
    .pill.ok { background:var(--ok-soft); color:var(--ok); }
    .pill.warn { background:var(--warn-soft); color:var(--warn); }
    .pill.danger { background:var(--danger-soft); color:var(--danger); }
    .pill.info { background:var(--accent-soft); color:#60a5fa; }
    .muted { color:var(--muted); font-size:12px; }
    .toast { position:fixed; right:20px; bottom:20px; background:#1e293b; border:1px solid var(--border); padding:10px 16px; border-radius:10px; font-size:13px; box-shadow:0 10px 30px rgba(0,0,0,.4); z-index:99; display:none; }
    .login-box { max-width:400px; margin:12vh auto; background:var(--card); border:1px solid var(--border); border-radius:14px; padding:26px; }
    .bar-row { display:flex; align-items:center; gap:10px; margin-bottom:8px; font-size:12px; }
    .bar-track { flex:1; height:8px; background:#0b101b; border-radius:99px; overflow:hidden; }
    .bar-fill { height:100%; background:linear-gradient(90deg,#3b82f6,#8b5cf6); border-radius:99px; }
    pre { background:#0a0e17; border:1px solid var(--border); padding:10px; border-radius:8px; font-size:12px; overflow:auto; }
    @media (max-width:768px) { .sidebar { display:none; } }
  </style>
</head>
<body>
  <div id="login-view" class="login-box">
    <div class="brand" style="border:none;padding:0 0 12px;"><span class="brand-dot"></span>Banchat Console</div>
    <p class="muted" style="margin:0 0 14px;">输入 <code>BILLING_ADMIN_KEY</code> 进入商业化管理后台</p>
    <div class="row">
      <input id="adminKey" type="password" placeholder="BILLING_ADMIN_KEY" style="flex:1;" onkeydown="if(event.key==='Enter')login()" />
      <button onclick="login()">登录</button>
    </div>
  </div>

  <div id="app-view" class="app" style="display:none;">
    <aside class="sidebar">
      <div class="brand"><span class="brand-dot"></span>Banchat Console</div>
      <button class="nav-btn active" onclick="nav('dashboard', this)">数据看板</button>
      <button class="nav-btn" onclick="nav('users', this)">用户与积分</button>
      <button class="nav-btn" onclick="nav('models', this)">生图模型与渠道</button>
      <button class="nav-btn" onclick="nav('plans', this)">充值套餐</button>
      <button class="nav-btn" onclick="nav('codes', this)">兑换码管理</button>
      <button class="nav-btn" onclick="nav('orders', this)">订单与补单</button>
      <button class="nav-btn" onclick="nav('logs', this)">流水与生图监控</button>
      <button class="nav-btn" onclick="nav('settings', this)">系统设置</button>
      <div style="margin-top:auto;padding-top:12px;border-top:1px solid var(--border);">
        <button class="nav-btn" onclick="logout()" style="color:var(--danger);">退出后台</button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <strong id="page-title" style="font-size:15px;">数据看板</strong>
        <div class="row">
          <button class="ghost sm" onclick="refreshCurrent()">刷新数据</button>
        </div>
      </header>
      <div id="page-content" class="content"></div>
    </div>
  </div>

  <div id="toast" class="toast"></div>

<script>
let key = sessionStorage.getItem('banchat_admin_key') || '';
let currentTab = 'dashboard';

function toast(msg, isErr) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.style.borderColor = isErr ? 'var(--danger)' : 'var(--ok)';
  el.style.display = 'block';
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2800);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'x-admin-key': key, ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || '请求失败');
  return data;
}

function fmtDate(d) {
  if (!d) return '-';
  const dt = new Date(d);
  return isNaN(dt) ? '-' : dt.toLocaleString('zh-CN', { hour12: false });
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

async function login() {
  key = document.getElementById('adminKey').value.trim();
  if (!key) return toast('请输入 Admin Key', true);
  try {
    await api('/billing/admin/dashboard');
    sessionStorage.setItem('banchat_admin_key', key);
    document.getElementById('login-view').style.display = 'none';
    document.getElementById('app-view').style.display = 'flex';
    refreshCurrent();
  } catch (e) {
    toast(e.message, true);
  }
}

function logout() {
  sessionStorage.removeItem('banchat_admin_key');
  location.reload();
}

function nav(tab, btn) {
  currentTab = tab;
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const titles = {
    dashboard:'数据看板', users:'用户与积分管理', models:'生图模型与上游渠道',
    plans:'充值套餐管理', codes:'兑换码管理', orders:'订单与财务',
    logs:'全站流水与生图监控', settings:'系统设置'
  };
  document.getElementById('page-title').textContent = titles[tab] || tab;
  refreshCurrent();
}

async function refreshCurrent() {
  try {
    if (currentTab === 'dashboard') await renderDashboard();
    else if (currentTab === 'users') await renderUsers();
    else if (currentTab === 'models') await renderModels();
    else if (currentTab === 'plans') await renderPlans();
    else if (currentTab === 'codes') await renderCodes();
    else if (currentTab === 'orders') await renderOrders();
    else if (currentTab === 'logs') await renderLogs();
    else if (currentTab === 'settings') await renderSettings();
  } catch (e) {
    toast(e.message, true);
  }
}

async function renderDashboard() {
  const d = await api('/billing/admin/dashboard');
  const maxDay = Math.max(1, ...d.daily.map(x => Math.max(x.chatSpent, x.imageSpent)));
  const svgBars = d.daily.map((x, i) => {
    const h1 = Math.round((x.chatSpent / maxDay) * 110);
    const h2 = Math.round((x.imageSpent / maxDay) * 110);
    const gx = 20 + i * 68;
    return \`
      <rect x="\${gx}" y="\${125-h1}" width="18" height="\${h1}" rx="3" fill="#3b82f6"><title>对话 \${x.chatSpent}</title></rect>
      <rect x="\${gx+22}" y="\${125-h2}" width="18" height="\${h2}" rx="3" fill="#8b5cf6"><title>生图 \${x.imageSpent}</title></rect>
      <text x="\${gx+20}" y="144" text-anchor="middle" fill="#8b98ad" font-size="11">\${x.date}</text>
    \`;
  }).join('');

  const topMax = Math.max(1, ...(d.topModels || []).map(m => m.spent));
  const modelBars = (d.topModels || []).length
    ? d.topModels.map(m => \`
        <div class="bar-row">
          <span style="width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">\${esc(m.model)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:\${Math.round(m.spent/topMax*100)}%"></div></div>
          <span style="width:70px;text-align:right;">\${m.spent.toLocaleString()}</span>
        </div>\`).join('')
    : '<div class="muted">暂无近 7 天模型消耗数据</div>';

  const rate = d.totalImageTasks ? Math.round((d.completedImageTasks / d.totalImageTasks) * 100) : 100;
  document.getElementById('page-content').innerHTML = \`
    <div class="grid-4">
      <div class="card"><div class="kpi-label">总注册用户</div><div class="kpi-val">\${d.totalUsers}</div></div>
      <div class="card"><div class="kpi-label">今日消耗积分</div><div class="kpi-val">\${d.todaySpent.toLocaleString()}</div></div>
      <div class="card"><div class="kpi-label">累计订单收入</div><div class="kpi-val">¥\${d.totalRevenueCny.toFixed(2)}</div><div class="kpi-sub">\${d.paidOrdersCount} 笔已支付</div></div>
      <div class="card"><div class="kpi-label">生图任务 / 成功率</div><div class="kpi-val">\${d.totalImageTasks}</div><div class="kpi-sub">成功率 \${rate}%</div></div>
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="between"><strong style="font-size:14px;">近 7 天积分消耗趋势</strong><span class="muted">蓝: 对话 · 紫: 生图</span></div>
        <svg viewBox="0 0 500 155" style="width:100%;height:170px;margin-top:10px;">\${svgBars}</svg>
      </div>
      <div class="card">
        <strong style="font-size:14px;display:block;margin-bottom:14px;">近 7 天对话模型消耗排行</strong>
        \${modelBars}
      </div>
    </div>
  \`;
}

async function renderUsers(search = '') {
  const data = await api('/billing/admin/users?search=' + encodeURIComponent(search));
  const rows = data.users.map(u => \`
    <tr>
      <td><div>\${esc(u.name || '-')}</div><div class="muted">\${esc(u.email)}</div></td>
      <td><span class="pill info">\${esc(u.role)}</span></td>
      <td><strong>\${u.tokenCredits.toLocaleString()}</strong></td>
      <td>\${u.disabled ? '<span class="pill danger">已封禁</span>' : '<span class="pill ok">正常</span>'}</td>
      <td class="muted">\${fmtDate(u.createdAt)}</td>
      <td class="row">
        <button class="ghost sm" onclick="adjustUser('\${u.id}', '\${esc(u.email)}')">调账</button>
        <button class="ghost sm" onclick="toggleBan('\${u.id}', \${!u.disabled})">\${u.disabled ? '解封' : '封禁'}</button>
      </td>
    </tr>
  \`).join('');
  document.getElementById('page-content').innerHTML = \`
    <div class="card">
      <div class="between">
        <div class="row">
          <input id="u-search" value="\${esc(search)}" placeholder="搜索邮箱 / 用户名" onkeydown="if(event.key==='Enter')renderUsers(this.value)" />
          <button onclick="renderUsers(document.getElementById('u-search').value)">搜索</button>
        </div>
        <span class="muted">共 \${data.total} 位用户</span>
      </div>
      <table>
        <thead><tr><th>用户</th><th>角色</th><th>积分余额</th><th>状态</th><th>注册时间</th><th>操作</th></tr></thead>
        <tbody>\${rows || '<tr><td colspan="6" class="muted">暂无用户</td></tr>'}</tbody>
      </table>
    </div>
  \`;
}

async function adjustUser(id, email) {
  const raw = prompt('为用户 ' + email + ' 增减积分（正数充值，负数扣减）:');
  if (!raw) return;
  const delta = Number(raw);
  const note = prompt('调账备注:', '管理员手动调账') || '管理员调账';
  try {
    await api('/billing/admin/users/' + id + '/credits', { method:'POST', body:JSON.stringify({ delta, note }) });
    toast('调账成功');
    renderUsers(document.getElementById('u-search')?.value || '');
  } catch (e) { toast(e.message, true); }
}

async function toggleBan(id, disabled) {
  try {
    await api('/billing/admin/users/' + id, { method:'PATCH', body:JSON.stringify({ disabled }) });
    toast(disabled ? '已封禁' : '已解封');
    renderUsers(document.getElementById('u-search')?.value || '');
  } catch (e) { toast(e.message, true); }
}

async function renderModels() {
  const data = await api('/billing/admin/image-models');
  const rows = data.models.map(m => \`
    <tr>
      <td><code>\${esc(m.id)}</code></td>
      <td><div>\${esc(m.name)}</div><div class="muted">\${esc(m.description)}</div></td>
      <td><span class="pill info">\${esc(m.badge)}</span></td>
      <td><strong>\${m.baseCredits}</strong></td>
      <td class="muted">\${m.upstreamUrl ? esc(m.upstreamUrl) : '全局默认'}</td>
      <td>\${m.enabled !== false ? '<span class="pill ok">启用</span>' : '<span class="pill warn">下架</span>'}</td>
      <td class="row">
        <button class="ghost sm" onclick='fillModel(\${JSON.stringify(m)})'>编辑</button>
        <button class="ghost sm" onclick='toggleModel(\${JSON.stringify(m)})'>\${m.enabled !== false ? '下架' : '上架'}</button>
        <button class="danger sm" onclick="delModel('\${esc(m.id)}')">删除</button>
      </td>
    </tr>
  \`).join('');
  document.getElementById('page-content').innerHTML = \`
    <div class="card">
      <strong style="font-size:14px;">新增 / 编辑生图模型（可独立指定上游地址与 Key）</strong>
      <div class="row" style="margin-top:12px;">
        <input id="m-id" placeholder="模型 ID (如 flux-pro)" />
        <input id="m-name" placeholder="展示名称" />
        <input id="m-badge" placeholder="标签" style="width:85px;" />
        <input id="m-credits" type="number" placeholder="基础积分" style="width:95px;" />
        <input id="m-desc" placeholder="描述" style="flex:1;min-width:160px;" />
      </div>
      <div class="row" style="margin-top:8px;">
        <input id="m-url" placeholder="可选：独立上游 URL (留空走全局设置)" style="flex:1;min-width:220px;" />
        <input id="m-key" type="password" placeholder="可选：独立 API Key" style="flex:1;min-width:180px;" />
        <button onclick="saveModel()">保存模型</button>
      </div>
      <table>
        <thead><tr><th>ID</th><th>名称</th><th>标签</th><th>基础积分</th><th>上游渠道</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>\${rows}</tbody>
      </table>
    </div>
  \`;
}

function fillModel(m) {
  document.getElementById('m-id').value = m.id;
  document.getElementById('m-name').value = m.name;
  document.getElementById('m-badge').value = m.badge || '';
  document.getElementById('m-credits').value = m.baseCredits;
  document.getElementById('m-desc').value = m.description || '';
  document.getElementById('m-url').value = m.upstreamUrl || '';
  document.getElementById('m-key').value = m.apiKey || '';
}

async function saveModel() {
  try {
    await api('/billing/admin/image-models', {
      method:'POST',
      body:JSON.stringify({
        id:document.getElementById('m-id').value,
        name:document.getElementById('m-name').value,
        badge:document.getElementById('m-badge').value,
        baseCredits:Number(document.getElementById('m-credits').value),
        description:document.getElementById('m-desc').value,
        upstreamUrl:document.getElementById('m-url').value,
        apiKey:document.getElementById('m-key').value,
      }),
    });
    toast('模型已保存');
    renderModels();
  } catch (e) { toast(e.message, true); }
}

async function toggleModel(m) {
  try {
    await api('/billing/admin/image-models', { method:'POST', body:JSON.stringify({ ...m, enabled: m.enabled === false }) });
    renderModels();
  } catch (e) { toast(e.message, true); }
}

async function delModel(id) {
  if (!confirm('确认删除模型 ' + id + ' ?')) return;
  try {
    await api('/billing/admin/image-models/' + encodeURIComponent(id), { method:'DELETE' });
    toast('已删除');
    renderModels();
  } catch (e) { toast(e.message, true); }
}

async function renderPlans() {
  const data = await api('/billing/admin/plans');
  const rows = data.plans.map(p => \`
    <tr>
      <td><code>\${esc(p.id)}</code></td>
      <td>\${esc(p.name)}</td>
      <td>¥\${p.priceCny}</td>
      <td>\${p.credits.toLocaleString()}</td>
      <td class="muted">\${esc(p.description)}</td>
      <td>\${p.enabled !== false ? '<span class="pill ok">上架</span>' : '<span class="pill warn">下架</span>'}</td>
      <td class="row">
        <button class="ghost sm" onclick='fillPlan(\${JSON.stringify(p)})'>编辑</button>
        <button class="danger sm" onclick="delPlan('\${esc(p.id)}')">删除</button>
      </td>
    </tr>
  \`).join('');
  document.getElementById('page-content').innerHTML = \`
    <div class="card">
      <strong style="font-size:14px;">新增 / 编辑充值套餐</strong>
      <div class="row" style="margin-top:12px;">
        <input id="p-id" placeholder="套餐 ID (如 pack_vip)" />
        <input id="p-name" placeholder="套餐名称" />
        <input id="p-price" type="number" step="0.1" placeholder="价格 (元)" style="width:100px;" />
        <input id="p-credits" type="number" placeholder="积分" style="width:110px;" />
        <input id="p-desc" placeholder="说明" style="flex:1;" />
        <button onclick="savePlan()">保存套餐</button>
      </div>
      <table>
        <thead><tr><th>ID</th><th>名称</th><th>价格</th><th>积分</th><th>说明</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>\${rows}</tbody>
      </table>
    </div>
  \`;
}

function fillPlan(p) {
  document.getElementById('p-id').value = p.id;
  document.getElementById('p-name').value = p.name;
  document.getElementById('p-price').value = p.priceCny;
  document.getElementById('p-credits').value = p.credits;
  document.getElementById('p-desc').value = p.description || '';
}

async function savePlan() {
  try {
    await api('/billing/admin/plans', {
      method:'POST',
      body:JSON.stringify({
        id:document.getElementById('p-id').value,
        name:document.getElementById('p-name').value,
        priceCny:Number(document.getElementById('p-price').value),
        credits:Number(document.getElementById('p-credits').value),
        description:document.getElementById('p-desc').value,
      }),
    });
    toast('套餐已保存');
    renderPlans();
  } catch (e) { toast(e.message, true); }
}

async function delPlan(id) {
  if (!confirm('确认删除套餐 ' + id + ' ?')) return;
  try {
    await api('/billing/admin/plans/' + encodeURIComponent(id), { method:'DELETE' });
    renderPlans();
  } catch (e) { toast(e.message, true); }
}

async function renderCodes(status = '') {
  const data = await api('/billing/admin/codes?status=' + encodeURIComponent(status));
  const rows = data.codes.map(c => \`
    <tr>
      <td><code>\${esc(c.code)}</code></td>
      <td>\${c.credits.toLocaleString()}</td>
      <td>\${c.status === 'unused' ? '<span class="pill ok">未使用</span>' : '<span class="pill info">已使用</span>'}</td>
      <td class="muted">\${esc(c.usedBy || '-')}</td>
      <td class="muted">\${fmtDate(c.createdAt)}</td>
      <td>\${c.status === 'unused' ? '<button class="danger sm" onclick="voidCode(\\''+esc(c.code)+'\\')">作废</button>' : '-'}</td>
    </tr>
  \`).join('');
  document.getElementById('page-content').innerHTML = \`
    <div class="card">
      <div class="between">
        <div class="row">
          <input id="c-prefix" value="BC" placeholder="前缀" style="width:75px;" />
          <input id="c-credits" type="number" value="10000" style="width:110px;" />
          <input id="c-count" type="number" value="5" style="width:90px;" />
          <button onclick="genCodes()">批量生成卡密</button>
          <button class="ghost" onclick="copyCodes()">复制新卡密</button>
        </div>
        <select onchange="renderCodes(this.value)">
          <option value="" \${status===''?'selected':''}>全部状态</option>
          <option value="unused" \${status==='unused'?'selected':''}>未使用</option>
          <option value="used" \${status==='used'?'selected':''}>已使用</option>
        </select>
      </div>
      <pre id="new-codes" style="display:none;margin-top:12px;"></pre>
      <table>
        <thead><tr><th>兑换码</th><th>面额</th><th>状态</th><th>使用者</th><th>创建时间</th><th>操作</th></tr></thead>
        <tbody>\${rows}</tbody>
      </table>
    </div>
  \`;
}

async function genCodes() {
  try {
    const data = await api('/billing/admin/codes', {
      method:'POST',
      body:JSON.stringify({
        prefix:document.getElementById('c-prefix').value,
        credits:Number(document.getElementById('c-credits').value),
        count:Number(document.getElementById('c-count').value),
      }),
    });
    const box = document.getElementById('new-codes');
    box.style.display = 'block';
    box.textContent = (data.codes || []).join('\\n');
    toast('已生成 ' + data.codes.length + ' 张卡密');
  } catch (e) { toast(e.message, true); }
}

function copyCodes() {
  const txt = document.getElementById('new-codes')?.textContent;
  if (txt) navigator.clipboard.writeText(txt).then(() => toast('已复制到剪贴板'));
}

async function voidCode(code) {
  try {
    await api('/billing/admin/codes/' + encodeURIComponent(code), { method:'DELETE' });
    toast('卡密已作废');
    renderCodes();
  } catch (e) { toast(e.message, true); }
}

async function renderOrders(status = '') {
  const data = await api('/billing/admin/orders?status=' + encodeURIComponent(status));
  const rows = data.orders.map(o => \`
    <tr>
      <td><code>\${esc(o.orderId)}</code></td>
      <td class="muted">\${esc(o.userId)}</td>
      <td>\${esc(o.planId)}</td>
      <td>¥\${o.amountCny}</td>
      <td>\${o.credits.toLocaleString()}</td>
      <td>\${o.status === 'paid' ? '<span class="pill ok">已支付</span>' : '<span class="pill warn">待支付</span>'}</td>
      <td class="muted">\${fmtDate(o.createdAt)}</td>
      <td>\${o.status === 'pending' ? '<button class="sm" onclick="manualFulfill(\\''+esc(o.orderId)+'\\')">手动补单</button>' : '-'}</td>
    </tr>
  \`).join('');
  document.getElementById('page-content').innerHTML = \`
    <div class="card">
      <div class="between">
        <strong style="font-size:14px;">订单列表</strong>
        <select onchange="renderOrders(this.value)">
          <option value="" \${status===''?'selected':''}>全部状态</option>
          <option value="pending" \${status==='pending'?'selected':''}>待支付</option>
          <option value="paid" \${status==='paid'?'selected':''}>已支付</option>
        </select>
      </div>
      <table>
        <thead><tr><th>订单号</th><th>用户 ID</th><th>套餐</th><th>金额</th><th>积分</th><th>状态</th><th>时间</th><th>操作</th></tr></thead>
        <tbody>\${rows || '<tr><td colspan="8" class="muted">暂无订单</td></tr>'}</tbody>
      </table>
    </div>
  \`;
}

async function manualFulfill(orderId) {
  if (!confirm('确认已收到款项并手动补单 ' + orderId + ' ?')) return;
  try {
    await api('/billing/admin/orders/' + encodeURIComponent(orderId) + '/fulfill', { method:'POST' });
    toast('补单成功，积分已到账');
    renderOrders();
  } catch (e) { toast(e.message, true); }
}

async function renderLogs() {
  const [lData, tData] = await Promise.all([
    api('/billing/admin/logs'),
    api('/billing/admin/image-tasks'),
  ]);
  const lRows = lData.logs.map(l => \`
    <tr>
      <td><span class="pill info">\${esc(l.type)}</span></td>
      <td class="muted">\${esc(l.userId)}</td>
      <td>\${l.delta >= 0 ? '<span style="color:var(--ok)">+'+l.delta+'</span>' : '<span style="color:var(--danger)">'+l.delta+'</span>'}</td>
      <td>\${l.balanceAfter ?? '-'}</td>
      <td>\${esc(l.note)}</td>
      <td class="muted">\${fmtDate(l.createdAt)}</td>
    </tr>
  \`).join('');
  const tRows = tData.tasks.map(t => \`
    <tr>
      <td><code>\${esc(t.taskId)}</code></td>
      <td class="muted">\${esc(t.userId)}</td>
      <td>\${esc(t.modelId)} (\${esc(t.size)})</td>
      <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">\${esc(t.prompt)}</td>
      <td>\${t.status === 'completed' ? '<span class="pill ok">成功</span>' : t.status === 'processing' ? '<span class="pill warn">处理中</span>' : '<span class="pill danger">失败</span>'}</td>
      <td>\${t.status === 'processing' ? '<button class="danger sm" onclick="refundTask(\\''+esc(t.taskId)+'\\')">强制退款</button>' : esc(t.error || '-')}</td>
    </tr>
  \`).join('');
  document.getElementById('page-content').innerHTML = \`
    <div class="card">
      <strong style="font-size:14px;">生图任务监控</strong>
      <table>
        <thead><tr><th>任务 ID</th><th>用户</th><th>模型/规格</th><th>Prompt</th><th>状态</th><th>操作/备注</th></tr></thead>
        <tbody>\${tRows || '<tr><td colspan="6" class="muted">暂无生图任务</td></tr>'}</tbody>
      </table>
    </div>
    <div class="card">
      <strong style="font-size:14px;">全站积分流水</strong>
      <table>
        <thead><tr><th>类型</th><th>用户</th><th>变动</th><th>余额快照</th><th>备注</th><th>时间</th></tr></thead>
        <tbody>\${lRows || '<tr><td colspan="6" class="muted">暂无流水</td></tr>'}</tbody>
      </table>
    </div>
  \`;
}

async function refundTask(taskId) {
  try {
    await api('/billing/admin/image-tasks/' + encodeURIComponent(taskId) + '/refund', { method:'POST' });
    toast('已强制退款');
    renderLogs();
  } catch (e) { toast(e.message, true); }
}

async function renderSettings() {
  const { settings } = await api('/billing/admin/settings');
  document.getElementById('page-content').innerHTML = \`
    <div class="card" style="max-width:720px;">
      <strong style="font-size:14px;">全局系统设置（保存后立即生效，无需重启容器）</strong>
      <div style="display:flex;flex-direction:column;gap:12px;margin-top:14px;">
        <div>
          <div class="muted" style="margin-bottom:4px;">全局默认生图上游 URL（单模型未单独配置时使用）</div>
          <input id="s-url" value="\${esc(settings.imageUpstreamUrl || '')}" placeholder="https://your-upstream/v1" style="width:100%;" />
        </div>
        <div>
          <div class="muted" style="margin-bottom:4px;">全局默认生图上游 Key</div>
          <input id="s-key" type="password" value="\${esc(settings.imageUpstreamKey || '')}" placeholder="sk-..." style="width:100%;" />
        </div>
        <div>
          <div class="muted" style="margin-bottom:4px;">生图违禁词列表（英文逗号分隔）</div>
          <textarea id="s-terms" rows="3" style="width:100%;">\${esc((settings.blockedTerms || []).join(', '))}</textarea>
        </div>
        <div>
          <div class="muted" style="margin-bottom:4px;">站点公告</div>
          <textarea id="s-ann" rows="2" style="width:100%;">\${esc(settings.announcement || '')}</textarea>
        </div>
        <div><button onclick="saveSettings()">保存系统设置</button></div>
      </div>
    </div>
  \`;
}

async function saveSettings() {
  try {
    const terms = document.getElementById('s-terms').value.split(',').map(s => s.trim()).filter(Boolean);
    await api('/billing/admin/settings', {
      method:'PUT',
      body:JSON.stringify({
        imageUpstreamUrl: document.getElementById('s-url').value,
        imageUpstreamKey: document.getElementById('s-key').value,
        blockedTerms: terms,
        announcement: document.getElementById('s-ann').value,
      }),
    });
    toast('系统设置已保存');
  } catch (e) { toast(e.message, true); }
}

if (key) { document.getElementById('adminKey').value = key; login(); }
</script>
</body>
</html>`;

module.exports = { ADMIN_HTML };
