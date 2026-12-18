// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      7.0.10
// @description  LINUX DO 增强：侧边栏只留自定义版块并可拖动排序；顶栏发帖/通知/书签/等级积分面板（自有数据层）
// @match        https://linux.do/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

// 顺序不存在代码里：拖动后按版块 id 存 localStorage，加载时在数据层排好。
const KEY = 'linuxdo-sidebar-order';
let rank;
try {
  rank = new Map(JSON.parse(localStorage.getItem(KEY) ?? '[]').map((id, i) => [id, i]));
} catch { rank = new Map(); }
const titleToId = new Map();

// 类别/标签/聊天区不在版块数据里，CSS 隐藏；话题区与全局版块在数据层剔除。
document.documentElement.append(
  Object.assign(document.createElement('style'), {
    textContent: `
      :is([data-section-name=categories],[data-section-name=tags],
          [data-section-name^=chat-]),.user-menu .menu-tabs-container { display:none!important }
      .user-menu.sb-notif .menu-tabs-container{display:flex!important}
      /* 通知下拉只留通知相关页签：删收藏、个人资料（顶栏独立书签/头像按钮不动，
         头像模式不带 sb-notif，程序点击 profile 页签不受影响） */
      .user-menu.sb-notif :is(#user-menu-button-bookmarks,#user-menu-button-profile)
        {display:none!important}
            #ldsp-panel{display:none!important}
            /* 面板/侧栏参数照搬 Discourse menu-panel.scss：
               .menu-panel 边框/阴影/底色 + .user-menu.revamped .tabs-list 页签列 */
            #ldplus-panel{position:fixed;top:calc(var(--header-offset,4rem) + .5rem);right:.5rem;
              width:372px;max-width:calc(100vw - 1rem);height:auto!important;min-height:0!important;
              max-height:calc(100dvh - var(--header-offset,4rem) - 1rem);
              overflow-x:hidden;overflow-y:hidden;z-index:1000;padding:0!important;
              border:1px solid var(--content-border-color);
              border-radius:var(--d-border-radius);
              box-shadow:0 4px 6px -1px #0000001a,0 2px 4px -2px #0000001a;
              background-color:var(--secondary);
              display:flex!important;flex-direction:row!important;align-items:stretch!important}
            #ldplus-panel[hidden]{display:none!important}
            #ldplus-panel.ldplus-wide{width:440px}
            .ldplus-main{order:1;flex:1 1 auto;min-width:0;padding:.5em 0;overflow-y:auto;overflow-x:hidden;
              max-height:calc(100dvh - var(--header-offset,4rem) - 1rem)}
            /* 原生 .menu-tabs-container + .tabs-list：列本身无内边距/间距，
               按钮 padding .375em、图标 padding .5em，选中/悬停只染图标底 */
            .ldplus-rail{order:2;flex:none;margin-left:auto;align-self:stretch;
              border-left:1px solid var(--content-border-color);
              display:flex;flex-direction:column;overflow-y:auto;overscroll-behavior:contain}
            /* 底部组不加分隔线：与面板底边叠出双线太丑，靠 spacer 沉底即可（Lin 定） */
            .ldplus-rail-bottom{display:flex;flex-direction:column}
            .ldplus-tab{display:flex;position:relative;border:0;border-radius:0;
              padding:.375em;background:transparent;cursor:pointer;font-size:1rem}
            .ldplus-tab .d-icon{border-radius:var(--d-border-radius);
              color:var(--primary-medium);padding:.5em}
            .ldplus-tab.on .d-icon{color:var(--d-sidebar-active-color);
              background-color:var(--d-sidebar-active-background)}
            .ldplus-tab:not(.on):hover,.ldplus-tab:not(.on):focus-visible{background:none}
            .ldplus-tab:not(.on):hover .d-icon,
            .ldplus-tab:not(.on):focus-visible .d-icon{background-color:var(--d-hover)}
            .ldplus-hd{display:flex;align-items:center;gap:.6em;padding:.4em 1rem .6em}
            .ldplus-sub{color:var(--primary-medium);font-size:var(--font-down-1)}
            .ldplus-scores{display:flex;gap:6px;padding:0 .6rem .6em;box-sizing:border-box}
            #ldplus-panel .ldplus-score{flex:1 1 0;min-width:0;box-sizing:border-box;
              background:var(--primary-very-low,#f2f2f2)!important;color:var(--primary)!important;
              text-decoration:none!important;border-radius:4px;padding:.45em .55em;font-size:.93em;
              display:flex;align-items:center;justify-content:center;gap:.32em;
              white-space:nowrap;overflow:hidden;line-height:1.35}
            #ldplus-panel .ldplus-score:hover{background:var(--hover,#e9e9e9)!important;
              color:var(--primary)!important;text-decoration:none!important}
            .ldplus-score b{font-weight:600;font-variant-numeric:tabular-nums}
            .ldplus-table{width:100%;border-collapse:collapse}
            .ldplus-table th{text-align:left;color:var(--primary-high);font-weight:600;
              font-size:var(--font-down-1);padding:.45em 1rem;
              border-top:1px solid var(--content-border-color);
              border-bottom:2px solid var(--content-border-color)}
            .ldplus-table td{padding:.4em 1rem}
            .ldplus-table tr:hover td{background:var(--hover)}
            .ldplus-table .num{text-align:right;font-variant-numeric:tabular-nums}
            .ldplus-empty,.ldplus-note{padding:.6em 1rem;color:var(--primary-medium);
              font-size:var(--font-down-1)}
            .ldplus-warn{margin:.6em 1rem .2em;padding:.5em .7em;
              background:var(--highlight-low,var(--hover));color:var(--primary);
              border-left:3px solid var(--highlight,var(--tertiary));
              border-radius:var(--d-border-radius);font-size:var(--font-down-1);line-height:1.5}
            .ldplus-ft{display:flex;justify-content:space-between;padding:.6em 1rem .2em;
              color:var(--primary-medium);font-size:var(--font-down-1);margin-top:.4em}
      .header-sidebar-toggle,.sidebar-new-topic-button__wrapper{display:none!important}
      .d-header .home-logo-wrapper-outlet{transform:translateX(-2.7rem)}
      .sb-logo{display:flex;align-items:center;gap:.5rem}
      .sb-logo img{height:2.4rem;width:2.4rem;object-fit:cover;object-position:left center}
      .sb-logo span{font-size:1.65rem;line-height:1;font-weight:700;color:var(--primary);white-space:nowrap}



      .sb-handle{flex:none;padding:0 6px 0 2px;opacity:.45;user-select:none;
        display:flex;align-items:center}
      .sb-handle:hover{opacity:1}
      .sidebar-section-header-wrapper .sidebar-section-header-caret{
        cursor:pointer;flex:none;padding:0 4px;display:flex;align-items:center}
    `,
  })
);

// 数据层：剔除 public 版块（话题区 + 管理员全局版块），其余按已保存顺序排。
const process = (obj) => {
  if (obj?.username) username = obj.username;
  const arr = obj?.sidebar_sections;
  if (arr?.[0]?.links) {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i].public) arr.splice(i, 1);
    }
    arr.forEach((s) => titleToId.set(s.title.trim(), s.id));
    if (rank.size) arr.sort((a, b) => (rank.get(a.id) ?? 1e4) - (rank.get(b.id) ?? 1e4));
  }
  return obj;
};
const parse = JSON.parse;
JSON.parse = (text, reviver) => {
  const obj = parse(text, reviver);
  return typeof text === 'string' && text.includes('sidebar_sections')
    ? process(obj)
    : obj;
};
// 管理员改全局版块后 MessageBus 触发的刷新接口（response.json 不走 JSON.parse）
const fetch0 = window.fetch;
window.fetch = async (...args) => {
  const res = await fetch0(...args);
  const url = typeof args[0] === 'string' ? args[0] : args[0]?.url;
  return /\/sidebar_sections\.json(\?|$)/.test(url ?? '')
    ? new Response(JSON.stringify(process(await res.clone().json())), res)
    : res;
};

// ---- DOM 层：手柄（左）+ 展开键（最右）+ 原生拖放（同站内拖链接） ----
const sections = () =>
  [...document.querySelectorAll('.sidebar-custom-sections .sidebar-section-wrapper')];
const titleOf = (el) =>
  el.querySelector('.sidebar-section-header-text')?.textContent.trim();
let dragging = null;

const saveOrder = () => {
  const ids = sections()
    .map((el) => titleToId.get(titleOf(el)))
    .filter((id) => id !== undefined);
  rank = new Map(ids.map((id, i) => [id, i]));
  localStorage.setItem(KEY, JSON.stringify(ids));
};

// Ember 重渲染会把 DOM 还原成数据顺序，按已保存顺序重新排节点
const applyDomOrder = () => {
  if (dragging || !rank.size) return;
  const els = sections();
  const sorted = [...els].sort(
    (a, b) =>
      (rank.get(titleToId.get(titleOf(a))) ?? 1e4) -
      (rank.get(titleToId.get(titleOf(b))) ?? 1e4)
  );
  if (els.some((el, i) => el !== sorted[i])) {
    sorted.forEach((el) => el.parentNode.append(el));
  }
};

const setup = () => {
  for (const el of sections()) {
    const wrapper = el.querySelector('.sidebar-section-header-wrapper');
    if (!wrapper || wrapper.dataset.sb) continue;
    wrapper.dataset.sb = '1';
    const handle = document.createElement('span');
    handle.className = 'sb-handle';
    handle.title = '拖动排序';
    handle.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2.5" stroke-linecap="round">' +
      '<path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    wrapper.prepend(handle);
    // 展开键移到最右边，点击转发给标题按钮
    const caret = wrapper.querySelector('.sidebar-section-header-caret');
    const btn = wrapper.querySelector('.sidebar-section-header');
    if (caret && btn) {
      caret.addEventListener('click', (e) => { e.stopPropagation(); btn.click(); });
      wrapper.append(caret);
    }
  }
  applyDomOrder();
  setupHeader();
  const logo = document.getElementById('site-logo');
  if (logo && !logo.dataset.sb) {
    logo.dataset.sb = '1';
    const wrap = document.createElement('span');
    wrap.className = 'sb-logo';
    const img = document.createElement('img');
    img.src = logo.currentSrc || logo.src;
    img.alt = 'LINUX DO';
    const text = document.createElement('span');
    text.textContent = 'LINUX DO';
    wrap.append(img, text);
    (logo.closest('picture') ?? logo).replaceWith(wrap);
  }
  const menu = document.querySelector('.user-menu');
  if (menu && notifMode) {
    menu.classList.add('sb-notif');
  } else if (menu && menu.dataset.tabId !== 'profile') {
    document.getElementById('user-menu-button-profile')?.click();
  }
  if (!menu) notifMode = false;
};

// 事件委托：一套监听管全部版块，不逐个绑
const sectionOf = (e) => e.target.closest?.('.sidebar-custom-sections .sidebar-section-wrapper');
document.addEventListener('mousedown', (e) => {
  const el = e.target.closest?.('.sb-handle') && sectionOf(e);
  if (el) el.draggable = true;
});
document.addEventListener('mouseup', () => {
  if (!dragging) sections().forEach((el) => { el.draggable = false; });
});
document.addEventListener('dragstart', (e) => {
  const el = sectionOf(e);
  if (!el?.draggable) return;
  dragging = el;
  el.dataset.dragSource = '';
  el.classList.add('--dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', '');
  const wrapper = el.querySelector('.sidebar-section-header-wrapper');
  const r = wrapper.getBoundingClientRect();
  e.dataTransfer.setDragImage(wrapper, e.clientX - r.left, e.clientY - r.top);
});
document.addEventListener('dragover', (e) => {
  const el = sectionOf(e);
  if (!dragging || !el || el === dragging) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const r = el.getBoundingClientRect();
  const above = e.clientY < r.top + r.height / 2;
  sections().forEach((s) => s.classList.remove('--drag-above', '--drag-below'));
  el.classList.add(above ? '--drag-above' : '--drag-below');
  el.dataset.sbAbove = above ? '1' : '';
});
document.addEventListener('drop', (e) => {
  const el = sectionOf(e);
  if (!dragging || !el || el === dragging) return;
  e.preventDefault();
  el.parentNode.insertBefore(dragging, el.dataset.sbAbove ? el : el.nextSibling);
  saveOrder();
});
document.addEventListener('dragend', () => {
  if (!dragging) return;
  dragging.classList.remove('--dragging');
  dragging.draggable = false;
  dragging = null;
  sections().forEach((s) => s.classList.remove('--drag-above', '--drag-below'));
});

let timer;
new MutationObserver(() => {
  clearTimeout(timer);
  timer = setTimeout(setup, 50);
}).observe(document.documentElement, { childList: true, subtree: true });

// ---- 顶栏与头像小窗 ----
// 头像小窗保留：点头像打开直接是个人资料页，右侧标签竖列隐藏。
// 顶栏加铃铛（打开原生小窗并显示标签竖列，各种通知都在里面）和书签，
// 排在原生聊天按钮之前：搜索 | 铃铛 书签 聊天 | 头像。
let username = null;
let notifMode = false; // 铃铛打开小窗时为 true：显示标签竖列、不跳个人资料页
const headerButtons = [
  ['bookmark', '书签', '/u/{u}/activity/bookmarks'],
];
const setupHeader = () => {
  const icons = document.querySelector('.d-header-icons');
  const avatarLi = document.getElementById('current-user');
  if (!icons || !avatarLi || !username || icons.dataset.sbHeader) return;
  icons.dataset.sbHeader = '1';
  // 发帖：顶栏最左，点击转发给侧边栏原新建话题按钮（编辑器行为不变）
  const postLi = document.createElement('li');
  postLi.className = 'header-dropdown-toggle';
  postLi.innerHTML =
    '<button class="btn no-text btn-icon icon btn-flat" title="发帖" aria-label="发帖" type="button">' +
    '<svg class="fa d-icon svg-icon fa-width-auto svg-string" width="1em" height="1em" ' +
    'aria-hidden="true"><use href="#far-pen-to-square"/></svg></button>';
  postLi.querySelector('button').addEventListener('click', () => {
    const btn = document.getElementById('create-topic');
    if (btn) btn.click(); else location.href = '/new-topic';
  });
  icons.prepend(postLi);
  // 通知收进一个铃铛按钮：点它打开的就是原生头像小窗本身，
  // 只是显示右侧标签竖列（通知/回复/提及/点赞/消息都在里面），
  // 不自制下拉、不复制样式。
  const notifLi = document.createElement('li');
  notifLi.className = 'header-dropdown-toggle';
  notifLi.innerHTML =
    '<button class="btn no-text btn-icon icon btn-flat" title="通知" aria-label="通知" type="button">' +
    '<svg class="fa d-icon svg-icon fa-width-auto svg-string" width="1em" height="1em" ' +
    'aria-hidden="true"><use href="#bell"/></svg></button>';
  // 原生切换逻辑（header.gjs 单状态 + d-close-on-click-outside 在
  // pointerdown 关闭）：点哪个直接切到哪个，同按钮再点才关。
  // 铃铛与头像共用原生 user-menu，靠模式切换而非 toggle 开合：
  // 菜单开着且在个人资料模式时点铃铛，原地切通知模式，不关菜单。
  let closePanel = () => {};
  notifLi.querySelector('button').addEventListener('click', () => {
    const menu = document.querySelector('.user-menu');
    if (menu && !menu.classList.contains('sb-notif')) {
      notifMode = true;
      menu.classList.add('sb-notif');
      document.getElementById('user-menu-button-all-notifications')?.click();
    } else {
      notifMode = !menu;
      document.getElementById('toggle-current-user')?.click();
    }
  });
  // 头像同理：通知模式下点头像原地切个人资料，不关菜单；
  // 其余情况交给原生 toggle（开/关）。capture 抢在 Ember 处理前。
  avatarLi.addEventListener('click', (e) => {
    closePanel();
    const menu = document.querySelector('.user-menu');
    if (menu && menu.classList.contains('sb-notif')) {
      e.preventDefault();
      e.stopPropagation();
      notifMode = false;
      menu.classList.remove('sb-notif');
      document.getElementById('user-menu-button-profile')?.click();
    }
  }, true);
  icons.insertBefore(notifLi, icons.querySelector('.chat-header-icon') ?? avatarLi);
  // 等级面板（自有数据层）：数据来自加载器跨域服务（LDC/CDK/Connect）
  // + 本站 summary/leaderboard 接口，不再读 LDStatus 的 DOM。
  const ldspLi = document.createElement('li');
  ldspLi.className = 'header-dropdown-toggle';
  ldspLi.innerHTML =
    '<button class="btn no-text btn-icon icon btn-flat" title="等级与积分" aria-label="等级与积分" type="button">' +
    '<svg class="fa d-icon svg-icon fa-width-auto svg-string" width="1em" height="1em" ' +
    'aria-hidden="true"><use href="#chart-line"/></svg></button>';
  const panel = document.createElement('div');
  panel.className = 'menu-panel drop-down';
  panel.id = 'ldplus-panel';
  panel.hidden = true;
  document.body.append(panel);
  const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/"/g, '&quot;');
  const fmt = (n) => {
    const v = Number(String(n).replace(/,/g, ''));
    return Number.isFinite(v) ? v.toLocaleString('en-US') : esc(n);
  };

  // 数据状态：先读加载器写的缓存即时渲染，再请求新鲜数据
  let ext = null;      // 加载器回传 {ldc, ldcDaily, connect, cdk, ts}
  let extAsked = 0;    // 上次请求时间；旧加载器不回传时据此显示提示
  let summary = null;  // /u/<u>/summary.json 的 user_summary
  let board = null;    // 排行榜 {daily, all}
  let tab = 'reqs';
  try { ext = JSON.parse(localStorage.getItem('ldplus-data-cache') ?? 'null'); } catch {}
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.type === 'ldplus-data') {
      ext = e.data.payload;
      if (!panel.hidden) render();
    }
  });
  const requestExt = (force) => {
    extAsked = Date.now();
    window.postMessage({ type: 'ldplus-request-data', force: !!force }, location.origin);
    setTimeout(() => { if (!panel.hidden) render(); }, 13000);
  };
  // trust_level 多来源：preload currentUser / Discourse 全局 / session / summary
  let trustLevel = null;
  const pickLevel = (...vals) => {
    for (const v of vals) {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
      if (Number.isInteger(n) && n >= 0 && n <= 4) return n;
    }
    return null;
  };
  const levelFromPage = () => {
    try {
      const el = document.getElementById('data-preloaded');
      const pre = JSON.parse(el?.dataset?.preloaded ?? '{}');
      const cu = typeof pre.currentUser === 'string'
        ? JSON.parse(pre.currentUser) : pre.currentUser;
      const n = pickLevel(cu?.trust_level, cu?.trustLevel);
      if (n !== null) return n;
    } catch {}
    try {
      const cu = window.Discourse?.User?.current?.() ?? window.Discourse?.currentUser;
      return pickLevel(cu?.trust_level, cu?.trustLevel, cu?.get?.('trust_level'));
    } catch { return null; }
  };
  const fetchSummary = async () => {
    trustLevel ??= levelFromPage();
    try {
      const [r, rs] = await Promise.all([
        fetch0(`/u/${encodeURIComponent(username)}/summary.json`, { credentials: 'include' }),
        trustLevel === null
          ? fetch0('/session/current.json', { credentials: 'include' }).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (rs?.ok) {
        const js = await rs.json().catch(() => null);
        trustLevel ??= pickLevel(js?.current_user?.trust_level, js?.currentUser?.trust_level);
      }
      if (r.ok) {
        const j = await r.json();
        if (j.user_summary) {
          trustLevel ??= pickLevel(j.user?.trust_level, j.users?.[0]?.trust_level,
            j.user_summary.trust_level, j.user_summary.trustLevel);
          summary = { ...j.user_summary, trust_level: trustLevel ?? undefined };
        }
      }
    } catch {}
    trustLevel ??= levelFromPage();
    if (!panel.hidden) render();
  };
  const fetchBoard = async () => {
    const one = async (period) => {
      try {
        const r = await fetch0(`/leaderboard/1?period=${period}`, { credentials: 'include' });
        if (!r.ok) return null;
        const j = await r.json();
        const me = j.personal?.user;
        return me ? { score: me.total_score ?? 0, position: me.position ?? '-' } : null;
      } catch { return null; }
    };
    board = { daily: await one('daily'), all: await one('all') };
    if (!panel.hidden) render();
  };

  // 等级要求：Connect 解析优先；拿不到时用 summary + TL3 公开门槛兜底（部分项）
  const TL3 = [
    ['访问天数', 'days_visited', 50], ['浏览话题', 'topics_entered', 500],
    ['已读帖子', 'posts_read_count', 20000], ['回复', 'post_count', 10],
    ['送出赞', 'likes_given', 30], ['获赞', 'likes_received', 20],
  ];
  const reqItems = () => {
    const items = ext?.connect?.items;
    if (items?.length) return { items, partial: false };
    if (!summary) return { items: [], partial: true };
    return {
      partial: true,
      items: TL3.map(([name, key, req]) => ({
        name, cur: summary[key] ?? 0, req, met: (summary[key] ?? 0) >= req,
      })),
    };
  };
  const levelInfo = () => {
    const c = ext?.connect;
    const level = pickLevel(c?.level, summary?.trust_level, trustLevel, levelFromPage());
    const target = c?.target ?? (level !== null && level < 4 ? level + 1 : null);
    const { items, partial } = reqItems();
    const pct = items.length
      ? Math.round((items.filter((i) => i.met).length / items.length) * 100) : null;
    return { level, target, pct, partial };
  };
  const readingText = () => {
    const s = summary?.time_read;
    if (!s) return '';
    // summary 的 time_read 是累计值，不是今日阅读，标注清楚免得和 LDStatus 口径混
    return s >= 3600 ? `累计阅读 ${(s / 3600).toFixed(1)} 小时`
      : `累计阅读 ${Math.round(s / 60)} 分钟`;
  };

  const scoreRow = () => {
    const ldc = ext?.ldc?.available_balance;
    const cdk = ext?.cdk?.user?.score;
    const stale = extAsked && Date.now() - extAsked > 12000;
    const errText = (e) => e === 'auth' ? '未登录' : e ? '未连接' : (stale ? '未连接' : '…');
    // 点击只是打开对应站点（已登录直接进，未登录在那边登录），不触发授权/数据请求
    const cell = (icon, label, val, href) =>
      `<a class="ldplus-score" href="${href}" target="_blank" rel="noopener">` +
      `<span>${icon} ${label}</span>` + (val ? `<b>${val}</b>` : '') + '</a>';
    return '<div class="ldplus-scores">' +
      cell('🍟', 'LDC', ldc !== undefined ? fmt(ldc) : errText(ext?.ldc?.error),
        'https://credit.linux.do/home') +
      cell('🎁', 'CDK', cdk !== undefined ? fmt(cdk) : errText(ext?.cdk?.error),
        'https://cdk.linux.do/') +
      cell('🛒', '士多', '', 'https://ldcstore.com/') +
      '</div>';
  };

  const reqsHtml = () => {
    const { items, partial } = reqItems();
    if (!items.length) return '<div class="ldplus-empty">加载中…</div>';
    return '<table class="ldplus-table"><tr><th>要求</th>' +
      '<th class="num">当前</th><th class="num">目标</th></tr>' +
      items.map((i) =>
        `<tr><td><span style="color:var(--${i.met ? 'success' : 'danger'});font-weight:700">` +
        `${i.met ? '✓' : '✕'}</span>&ensp;${esc(i.name)}</td>` +
        `<td class="num">${fmt(i.cur)}</td>` +
        `<td class="num" style="color:var(--primary-medium)">${fmt(i.req)}</td></tr>`
      ).join('') + '</table>' +
      (partial ? '<div class="ldplus-warn">⚠ Connect 数据未拿到：以上为本站接口兜底的 6 项，' +
        '数值口径与 Connect 可能不一致（如访问天数）。安装新版加载器后将显示完整 12 项。</div>' : '');
  };

  const trendHtml = () => {
    const daily = Array.isArray(ext?.ldcDaily) ? ext.ldcDaily : [];
    if (!daily.length) {
      return '<div class="ldplus-empty">' +
        (ext ? '暂无 LDC 每日数据（未登录 credit？）' : '等待加载器数据…') + '</div>';
    }
    const rows = daily.slice(-14).reverse().map((d) => {
      const date = String(d.date ?? d.day ?? d.created_at ?? '').slice(0, 10);
      const inc = d.income ?? d.total_receive ?? d.receive ?? '';
      const out = d.expense ?? d.total_payment ?? d.payment ?? '';
      const bal = d.balance ?? d.available_balance ?? '';
      return `<tr><td>${esc(date)}</td><td class="num">${inc === '' ? '' : '+' + fmt(inc)}</td>` +
        `<td class="num">${out === '' ? '' : '-' + fmt(out)}</td>` +
        `<td class="num">${bal === '' ? '' : fmt(bal)}</td></tr>`;
    }).join('');
    return '<table class="ldplus-table"><tr><th>日期</th><th class="num">收入</th>' +
      `<th class="num">支出</th><th class="num">余额</th></tr>${rows}</table>` +
      '<div class="ldplus-note">LDC 近 14 天流水（credit.linux.do）</div>';
  };

  const rankHtml = () => {
    if (!board) return '<div class="ldplus-empty">加载中…</div>';
    const row = (label, v) =>
      `<tr><td>${label}</td><td class="num">${v ? fmt(v.score) : '-'}</td>` +
      `<td class="num">${v ? '#' + esc(v.position) : '-'}</td></tr>`;
    return '<table class="ldplus-table"><tr><th>排行榜</th><th class="num">点数</th>' +
      `<th class="num">名次</th></tr>${row('今日', board.daily)}${row('总榜', board.all)}</table>` +
      '<div class="ldplus-note"><a href="/leaderboard/1" target="_blank" rel="noopener">完整排行榜</a></div>';
  };

  const meHtml = () => {
    if (!summary) return '<div class="ldplus-empty">加载中…</div>';
    const rows = [
      ['访问天数', summary.days_visited], ['浏览话题', summary.topics_entered],
      ['已读帖子', summary.posts_read_count], ['发帖/回复', summary.post_count],
      ['发起话题', summary.topic_count], ['送出赞', summary.likes_given],
      ['获赞', summary.likes_received], ['书签', summary.bookmark_count],
      ['累计阅读时长', readingText().replace('累计阅读 ', '')],
    ].filter(([, v]) => v !== undefined && v !== '');
    return '<table class="ldplus-table">' + rows.map(([k, v]) =>
      `<tr><td>${k}</td><td class="num">${typeof v === 'number' ? fmt(v) : esc(v)}</td></tr>`
    ).join('') + '</table>';
  };

  const TABS = [
    ['reqs', '要求', 'list'], ['trend', '趋势', 'chart-line'],
    ['rank', '排行', 'trophy'], ['me', '我的', 'user'],
  ];
  const render = () => {
    const { level, target, pct, partial } = levelInfo();
    const avatar = document.querySelector('#current-user img.avatar')?.src ?? '';
    const sub = [
      level !== null ? (target ? `Lv${level} → Lv${target}` : `Lv${level}`) : '',
      readingText(),
    ].filter(Boolean).join(' · ');
    const body = { reqs: reqsHtml, trend: trendHtml, rank: rankHtml, me: meHtml }[tab]();
    const updated = ext?.ts
      ? `更新于 ${new Date(ext.ts).toTimeString().slice(0, 5)}` : '';
    panel.innerHTML =
      '<div class="ldplus-main">' +
      '<div class="ldplus-hd">' +
      (avatar ? `<img class="avatar" width="36" height="36" src="${esc(avatar)}">` : '') +
      `<div><b>${esc(username)}</b><div class="ldplus-sub">${esc(sub)}</div></div></div>` +
      scoreRow() + body +
      `<div class="ldplus-ft"><span>${esc(updated)}</span>` +
      '<a href="https://connect.linux.do/" target="_blank" rel="noopener">信任等级规则</a></div>' +
      '</div>' +
      '<div class="ldplus-rail">' +
      TABS.map(([id, label, icon]) =>
        `<button class="ldplus-tab${tab === id ? ' on' : ''}" data-tab="${id}" title="${label}" aria-label="${label}">` +
        `<svg class="fa d-icon svg-icon" width="1em" height="1em" aria-hidden="true"><use href="#${icon}"/></svg></button>`
      ).join('') +
      '<div style="flex:1"></div>' +
      '<div class="ldplus-rail-bottom">' +
      '<button class="ldplus-tab" data-act="refresh" title="刷新" aria-label="刷新">' +
      '<svg class="fa d-icon svg-icon" width="1em" height="1em" aria-hidden="true"><use href="#arrows-rotate"/></svg></button>' +
      '<button class="ldplus-tab" data-act="width" title="切换面板宽度" aria-label="切换面板宽度">' +
      '<svg class="fa d-icon svg-icon" width="1em" height="1em" aria-hidden="true"><use href="#gear"/></svg></button>' +
      '</div></div>';
    panel.querySelectorAll('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        tab = b.dataset.tab;
        if (tab === 'rank' && !board) fetchBoard();
        render();
      }));
    panel.querySelector('[data-act=refresh]')?.addEventListener('click', () => {
      requestExt(true); fetchSummary(); if (tab === 'rank') fetchBoard();
    });
    panel.querySelector('[data-act=width]')?.addEventListener('click', () => {
      const wide = panel.classList.toggle('ldplus-wide');
      localStorage.setItem('ldplus-panel-wide', wide ? '1' : '');
    });
  };
  if (localStorage.getItem('ldplus-panel-wide')) panel.classList.add('ldplus-wide');

  const setPanel = (open) => {
    panel.hidden = !open;
    ldspLi.classList.toggle('active', open);
    if (open) {
      render();
      requestExt();
      fetchSummary();
    }
  };
  closePanel = () => { if (!panel.hidden) setPanel(false); };
  ldspLi.querySelector('button').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!panel.hidden) { setPanel(false); return; }
    // 原生菜单靠 pointerdown 外部关闭已先关；万一还开着，显式关掉再开面板，
    // 一次点击完成切换，不出现先关后开要点的两段式。
    if (document.querySelector('.user-menu')) {
      notifMode = false;
      document.getElementById('toggle-current-user')?.click();
    }
    setPanel(true);
  });
  // 照搬原生 d-close-on-click-outside：pointerdown 阶段关闭，
  // 这样点其他顶栏按钮时面板先关、按钮 click 随即开新下拉，一次完成。
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !ldspLi.contains(e.target)) {
      setPanel(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePanel();
  });
  icons.insertBefore(ldspLi, icons.querySelector('.chat-header-icon') ?? avatarLi);
  for (const [icon, label, path] of headerButtons) {
    const li = document.createElement('li');
    li.className = 'header-dropdown-toggle';
    li.innerHTML =
      `<a class="btn no-text btn-icon icon btn-flat" title="${label}" aria-label="${label}" ` +
      `href="${path.replace('{u}', username)}">` +
      `<svg class="fa d-icon svg-icon fa-width-auto svg-string" width="1em" height="1em" ` +
      `aria-hidden="true"><use href="#${icon}"/></svg></a>`;
    icons.insertBefore(li, icons.querySelector('.chat-header-icon') ?? avatarLi);
  }
};
