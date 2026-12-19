// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      7.8.4
// @description  LINUX DO 增强：侧边栏只留自定义版块并可拖动排序；顶栏发帖/通知/等级积分面板（收藏在面板侧栏）（自有数据层）
// @match        https://linux.do/*
// @match        https://idcflare.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
// 本体（页面上下文）：数据层拦截 + DOM 挂原生类，视觉交站点 CSS。
// 双站全功能：发帖触发当前站原生新建话题；等级数据按本站（connect.<本站>+本站 summary），LDC/CDK 同账号。
// ---------- 站点接口 ----------
// 核心只认 SITE：改功能双站一起生效，站点差异只在下表各一份实现。
// 接口字段：host / name（null 时取 logo alt）/ fallbackName / orderKey；
// 派生：connectUrl / dataCacheKey / logoText(logo)。加第三站 = 表里加一行 + 头部 @match。
const SITES = {
  'linux.do': { name: 'LINUX DO', orderKey: 'linuxdo-sidebar-order' }, // 老 key 不丢已有顺序
  'idcflare.com': { name: null, fallbackName: 'IDCFlare',
    orderKey: 'ldplus-sidebar-order-idcflare.com' },
};
const SITE = (() => {
  const host = location.hostname;
  const impl = SITES[host] ?? { name: null, fallbackName: host,
    orderKey: `ldplus-sidebar-order-${host}` };
  return { ...impl, host,
    connectUrl: `https://connect.${host}/`,
    dataCacheKey: `ldplus-data-cache-${host}`,
    logoText: (logo) => impl.name ?? (logo.alt?.trim() || impl.fallbackName) };
})();
// ---------- 工具 ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
const icon = (name, cls = 'fa d-icon svg-icon fa-width-auto svg-string') =>
  `<svg class="${cls}" width="1em" height="1em" aria-hidden="true">` +
  `<use href="#${name}"/></svg>`;
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/"/g, '&quot;');
const fmt = (n) => {
  const v = Number(String(n).replace(/,/g, ''));
  return Number.isFinite(v) ? v.toLocaleString('en-US') : esc(n);
};
// 服务查找两路：instance 与 __container__ 都可能有 lookup
const svc = (name) => {
  try {
    return window.Discourse?.lookup?.(name) ??
      window.Discourse?.__container__?.lookup(name);
  } catch { return null; }
};
// TTL 缓存加载器：load 返回 {value, cache}，cache 为真才记时（失败下次重试）
const makeCached = (load, ttl = 5 * 60 * 1000) => {
  let value = null, at = 0;
  return {
    get: () => value,
    async refresh() {
      if (value && Date.now() - at < ttl) return false; // 未拉新，不重渲染
      const r = await load();
      value = r.value;
      if (r.cache) at = Date.now();
      return true;
    },
  };
};
// ---------- 样式 ----------
// 类别/标签/聊天区不在版块数据里，CSS 隐藏；话题区与全局版块在数据层剔除。
document.documentElement.append(Object.assign(el('style'), {
  textContent: `
      :is([data-section-name=categories],[data-section-name=tags],
          [data-section-name=chat],[data-section-name^=chat-]),
      /* 侧栏底部原生面板切换钮（论坛/聊天面板切换）不是分区， 上面的分区规则藏不住它，一直漏在侧栏下方，一并藏 */
      .sidebar__panel-switch-buttons,.sidebar__panel-switch-button,
      /* 只隐藏头像模式的页签列；通知模式(ldplus-notif)必须显示原生页签列。 注意 :not(#id) 特异性高 */
      .d-header .user-menu:not(#ldplus-panel):not(.ldplus-notif) .menu-tabs-container
        {display:none!important}
      .d-header .user-menu:not(#ldplus-panel).ldplus-notif .menu-tabs-container
        {display:flex!important}
      /* 通知下拉只留通知相关页签：删收藏、个人资料 */
      .user-menu.ldplus-notif :is(#user-menu-button-bookmarks,#user-menu-button-profile)
        {display:none!important}
      #ldsp-panel{display:none!important}
      /* 面板直接用原生 user-menu revamped 结构，站点 CSS 渲染侧栏/列表， 这里只补原生没有的部分： */
      #ldplus-panel[hidden]{display:none!important}
      #ldplus-panel .quick-access-panel{overflow-y:auto}
      #ldplus-panel .quick-access-panel ul{max-height:none;overflow:visible}
      /* 聊天窗原生化：不移 Ember 组件 DOM（重渲染会搬回/销毁节点）， 改由 JS 给抽屉挂原生结构类（user- */
      .chat-drawer-outlet-container{top:var(--header-offset,4rem)!important;
        bottom:auto!important;left:auto!important;right:0!important;
        width:auto!important;z-index:999!important}
      /* 宽高是组件内联 style（拖拽尺寸），只能 !important 封顶； 尺寸照原生通知下拉（menu-panel */
      html body .chat-drawer-outlet-container .chat-drawer{
        width:min(366px,calc(100vw - 10px))!important;
        height:calc(100dvh - var(--header-offset,4rem) - 1em)!important;
        flex:none!important;animation:float-down 250ms ease forwards}
      @media (prefers-reduced-motion:reduce){
        html body .chat-drawer-outlet-container .chat-drawer{animation-duration:0s}}
      .chat-drawer.is-collapsed{height:auto!important}
      /* 外壳同 .menu-panel 的变量（抽屉原只有上两角大圆角、无底边） */
      .chat-drawer .chat-drawer-container{background:var(--secondary);
        border:1px solid var(--content-border-color)!important;
        border-radius:var(--d-border-radius)!important;
        box-shadow:var(--shadow-dropdown)!important}
      /* 底栏改右侧页签列：grid 只定方向，列内规格全靠原生 tabs-list 类。 列号写死（内容 1 列、页签 2  */
      .chat-drawer .c-drawer-routes:has(> .c-footer){display:grid!important;
        direction:ltr;
        grid-template:"nav nav" auto "content rail" 1fr / 1fr auto;height:100%}
      .chat-drawer .c-drawer-routes:has(> .c-footer) > .c-navbar-container{grid-area:nav;grid-column:1/-1}
      .chat-drawer .c-drawer-routes:has(> .c-footer) > .chat-drawer-content{grid-area:content;grid-column:1;min-width:0}
      .chat-drawer .c-drawer-routes:has(> .c-footer) > :not(.c-footer):not(.c-navbar-container){grid-column:1;min-width:0}
      /* c-footer 原生横排分布（space-between/flex-grow/height:100%/大图标），  */
      .chat-drawer .c-footer{grid-area:rail;grid-column:2;order:2;flex-direction:column;
        justify-content:flex-start!important;gap:0;padding:0;position:static;
        border-top:none;border-left:1px solid var(--content-border-color)}
      .chat-drawer .c-footer .c-footer__item{flex:0 0 auto!important;height:auto!important}
      .chat-drawer .c-footer .c-footer__item .d-icon{font-size:1em}
      .chat-drawer .c-footer .c-footer__item .d-button-label{display:none}
      .chat-drawer .c-footer .c-unread-indicator{left:auto;margin-left:0}
      /* 用户删改项：列表顶部横条、频道/私信标题行、最小化/最大化/关闭、 拖拽手柄；会话头部左返回头像、右钮靠右是原生布局 */
      .chat-drawer .c-drawer-routes:has(> .c-footer) > .c-navbar-container:not(:has(input)),
      .chat-drawer .chat-channel-divider,
      .chat-drawer :is(.c-navbar__toggle-drawer-button,.c-navbar__full-page-button,
        .c-navbar__close-drawer-button,.c-navbar__open-drawer-button),
      .chat-drawer .chat-drawer-resizer{display:none!important}
      .chat-drawer .chat-composer__wrapper{padding-bottom:.75em}
      .ldplus-hd{display:flex;align-items:center;gap:.6em;padding:.9em 1rem .6em}
      .ldplus-sub{color:var(--primary-medium);font-size:var(--font-down-1)}
      .ldplus-scores{display:flex;gap:6px;padding:0 .6rem .6em}
      #ldplus-panel .ldplus-score{flex:1 1 0;min-width:0;box-sizing:border-box;
        background:var(--primary-very-low,#f2f2f2)!important;color:var(--primary)!important;
        text-decoration:none!important;border-radius:var(--d-border-radius);
        padding:.45em .55em;font-size:var(--font-down-1);
        display:flex;align-items:center;justify-content:center;gap:.32em;
        white-space:nowrap;overflow:hidden;line-height:1.35}
      #ldplus-panel .ldplus-score:is(:hover,:focus-visible){background:var(--d-hover)!important;
        color:var(--primary)!important;text-decoration:none!important}
      .ldplus-score b{font-weight:600;font-variant-numeric:tabular-nums}
      .ldplus-table{width:100%;border-collapse:collapse}
      .ldplus-table th{text-align:left;color:var(--primary-high);font-weight:600;
        font-size:var(--font-down-1);padding:.5em 1rem;
        border-top:1px solid var(--content-border-color);
        border-bottom:1px solid var(--content-border-color)}
      .ldplus-table td{padding:.5em 1rem}
      .ldplus-table tr:hover td{background-color:var(--d-hover)}
      .ldplus-table .num{text-align:right;font-variant-numeric:tabular-nums}
      .ldplus-empty{padding:.6em 1rem;color:var(--primary-medium);
        font-size:var(--font-down-1)}
      .ldplus-warn{margin:.6em 1rem .2em;padding:.5em .7em;
        background:var(--highlight-low,var(--d-hover));color:var(--primary);
        border-left:3px solid var(--highlight,var(--tertiary));
        border-radius:var(--d-border-radius);font-size:var(--font-down-1);line-height:1.5}
      .ldplus-ft{display:flex;justify-content:space-between;padding:.6em 1rem .7em;
        color:var(--primary-medium);font-size:var(--font-down-1);margin-top:.4em}
      .header-sidebar-toggle,.sidebar-new-topic-button__wrapper{display:none!important}
      .d-header .home-logo-wrapper-outlet{margin-left:0}
      .ldplus-logo{display:flex;align-items:center;justify-content:center;gap:.5rem;width:var(--d-sidebar-width,300px)}
      .ldplus-logo picture{flex:none;line-height:0}
      .d-header .ldplus-logo #site-logo{display:block;flex:none;max-width:none;margin:0;
        height:var(--d-logo-height);width:var(--d-logo-height);
        object-fit:cover;object-position:left center}
      .ldplus-logo span{font-size:1.65rem;line-height:1;font-weight:700;color:var(--primary);white-space:nowrap}
      /* 拖动样式对齐原生链接拖动（Discourse d-drag-handle/d-drag-and-drop/ side */
      .ldplus-handle{flex:none;padding:0 6px 0 2px;color:var(--primary-low-mid);
        user-select:none;cursor:grab;display:flex;align-items:center}
      .ldplus-handle:active{cursor:grabbing}
      .sidebar-section-wrapper.--dragging .ldplus-handle{
        color:var(--d-drag-indicator-color,var(--tertiary))}
      .sidebar-custom-sections .sidebar-section-wrapper.--drag-above::before,
      .sidebar-custom-sections .sidebar-section-wrapper.--drag-below::after{
        content:"";position:absolute;z-index:1;pointer-events:none;height:2px;
        inset-inline:var(--d-sidebar-row-horizontal-padding);
        background:var(--d-drag-indicator-color,var(--tertiary))}
      .sidebar-custom-sections .sidebar-section-wrapper.--drag-above::before{top:-1px}
      .sidebar-custom-sections .sidebar-section-wrapper.--drag-below::after{bottom:-1px}
      .sidebar-section-header-wrapper .sidebar-section-header-caret{
        cursor:pointer;flex:none;padding:0 4px;display:flex;align-items:center}
      /* 展开分区内链接缩进：原生行内边距 + 1.75rem（图标占位抵消后， 链接文字相对标题文字仍明显内收约 1rem） */
      .sidebar-custom-sections .sidebar-section-link{
        padding-inline-start:calc(var(--d-sidebar-row-horizontal-padding,.5rem) + 1.75rem)}
    `,
}));
// ---------- 数据层 ----------
// 顺序不存在代码里：拖动后按版块 id 存 localStorage，加载时在数据层排好。
const ORDER_KEY = SITE.orderKey; // 排序按站点隔离
let rank;
try {
  rank = new Map(JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]')
    .map((id, i) => [id, i]));
} catch { rank = new Map(); }
const titleToId = new Map();
let username = null;
const processSections = (obj) => {
  if (obj?.username) username = obj.username;
  const arr = obj?.sidebar_sections;
  if (arr?.[0]?.links) {
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i].public) arr.splice(i, 1); // 话题区 + 管理员全局版块
    }
    arr.forEach((s) => titleToId.set(s.title.trim(), s.id));
    if (rank.size) {
      arr.sort((a, b) => (rank.get(a.id) ?? 1e4) - (rank.get(b.id) ?? 1e4));
    }
  }
  return obj;
};
const parse0 = JSON.parse;
JSON.parse = (text, reviver) => {
  const obj = parse0(text, reviver);
  return typeof text === 'string' && text.includes('sidebar_sections')
    ? processSections(obj) : obj;
};
// 管理员改全局版块后 MessageBus 触发的刷新接口（response.json 不走 JSON.parse）
const fetch0 = window.fetch;
window.fetch = async (...args) => {
  const res = await fetch0(...args);
  const url = typeof args[0] === 'string' ? args[0] : args[0]?.url;
  return (url ?? '').includes('/sidebar_sections.json')
    ? new Response(JSON.stringify(processSections(await res.clone().json())), res)
    : res;
};
// ---------- 侧栏：手柄 + 展开键 + 原生拖放（同站内拖链接） ----------
const sections = () =>
  $$('.sidebar-custom-sections .sidebar-section-wrapper');
const titleOf = (node) =>
  $('.sidebar-section-header-text', node)?.textContent.trim();
const rankOf = (node) => rank.get(titleToId.get(titleOf(node))) ?? 1e4;
const saveOrder = () => {
  const ids = sections().map((n) => titleToId.get(titleOf(n)))
    .filter((id) => id !== undefined);
  rank = new Map(ids.map((id, i) => [id, i]));
  localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
};
// Ember 重渲染会把 DOM 还原成数据顺序，按已保存顺序重新排节点
const applyDomOrder = () => {
  if (drag.node || !rank.size) return;
  const els = sections();
  const sorted = [...els].sort((a, b) => rankOf(a) - rankOf(b));
  if (els.some((n, i) => n !== sorted[i])) {
    sorted.forEach((n) => n.parentNode.append(n));
  }
};
const setupSidebar = () => {
  for (const node of sections()) {
    const wrapper = $('.sidebar-section-header-wrapper', node);
    if (!wrapper || wrapper.dataset.ldplus) continue;
    wrapper.dataset.ldplus = '1';
    const handle = el('span', 'ldplus-handle',
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2.5" stroke-linecap="round">' +
      '<path d="M4 6h16M4 12h16M4 18h16"/></svg>');
    handle.title = '拖动排序';
    wrapper.prepend(handle);
    // 展开键移到最右边，点击转发给标题按钮
    const caret = $('.sidebar-section-header-caret', wrapper);
    const btn = $('.sidebar-section-header', wrapper);
    if (caret && btn) {
      caret.addEventListener('click', (e) => { e.stopPropagation(); btn.click(); });
      wrapper.append(caret);
    }
  }
  applyDomOrder();
};
// 拖放状态机：mousedown 武装 draggable，dragstart 锁定列表，
// dragover 画落点线，drop 落位存序，dragend 全量复位。事件全委托。
const drag = { node: null, list: [], armed: false };
const sectionOf = (e) =>
  e.target.closest?.('.sidebar-custom-sections .sidebar-section-wrapper');
const clearDropMarks = () =>
  drag.list.forEach((s) => s.classList.remove('--drag-above', '--drag-below'));
const dragHandlers = {
  mousedown(e) {
    const node = e.target.closest?.('.ldplus-handle') && sectionOf(e);
    if (node) { node.draggable = true; drag.armed = true; }
  },
  mouseup() {
    if (!drag.node && drag.armed) {
      drag.armed = false;
      sections().forEach((n) => { n.draggable = false; });
    }
  },
  dragstart(e) {
    const node = sectionOf(e);
    if (!node?.draggable) return;
    drag.node = node;
    drag.list = sections();
    node.dataset.dragSource = '';
    node.classList.add('--dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
    const wrapper = $('.sidebar-section-header-wrapper', node);
    const r = wrapper.getBoundingClientRect();
    e.dataTransfer.setDragImage(wrapper, e.clientX - r.left, e.clientY - r.top);
  },
  dragover(e) {
    const node = sectionOf(e);
    if (!drag.node || !node || node === drag.node) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const r = node.getBoundingClientRect();
    const above = e.clientY < r.top + r.height / 2;
    clearDropMarks();
    node.classList.add(above ? '--drag-above' : '--drag-below');
    node.dataset.ldplusAbove = above ? '1' : '';
  },
  drop(e) {
    const node = sectionOf(e);
    if (!drag.node || !node || node === drag.node) return;
    e.preventDefault();
    node.parentNode.insertBefore(drag.node,
      node.dataset.ldplusAbove ? node : node.nextSibling);
    saveOrder();
  },
  dragend() {
    if (!drag.node) return;
    drag.node.classList.remove('--dragging');
    drag.node.draggable = false;
    drag.node = null;
    drag.armed = false;
    clearDropMarks();
    drag.list = [];
  },
};
for (const [type, fn] of Object.entries(dragHandlers)) {
  document.addEventListener(type, fn);
}
// ---------- 聊天窗装饰：挂原生结构类，外壳/页签列交站点 CSS ----------
// 只加类不移节点，Ember 重渲染换节点后由观察器再挂。
let chatOutlet = null;
const decorateChat = () => {
  const outlet = $('.chat-drawer-outlet-container');
  if (!outlet) return;
  if (chatOutlet !== outlet) {
    chatOutlet = outlet;
    // attributes 盯 class：切页签时 Ember 只改 --active 类名，
    // 靠它把 .active 同步过去（同步本身不再产生类名变化，不自循环）
    new MutationObserver(scheduleSetup).observe(outlet,
      { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  $('.chat-drawer-container', outlet)
    ?.classList.add('user-menu', 'revamped', 'show-avatars');
  const footer = $('.c-footer', outlet);
  footer?.classList.add('menu-tabs-container', 'tabs-list');
  // 页签挂原生 menu-tab 全套类、--active 同步 .active，选中/悬停/预选框
  // 全交站点 CSS；须摘 btn-transparent（后定义胜出会压没预选框）
  footer ? $$('.c-footer__item', footer) : [].forEach((item) => {
    item.classList.remove('btn-transparent');
    item.classList.add('btn', 'btn-flat', 'btn-icon', 'no-text', 'user-menu-tab');
    item.classList.toggle('active', item.classList.contains('--active'));
  });
  $$('.c-unread-indicator', outlet)
    .forEach((n) => n.classList.add('badge-notification'));
};
// ---------- 顶栏 ----------
// 顺序：发帖 搜索 聊天 通知 等级 头像。下拉互斥统一走 ui 注册表，
// 各控制器创建后登记自己的 close。
const ui = {
  closePanel() {}, closeChat() {}, closeNative() {},
  closeOthers() { this.closePanel(); this.closeChat(); this.closeNative(); },
};
let header = null; // {post, notif, panel, ownSearch}
let notifMode = false; // 铃铛打开小窗时为真：显示页签列、不跳个人资料页
const nativeMenu = () => $('.d-header .user-menu:not(#ldplus-panel)');
const headerLi = (title, iconName) => el('li', 'header-dropdown-toggle',
  `<button class="btn no-text btn-icon icon btn-flat" title="${title}" ` +
  `aria-label="${title}" type="button">${icon(iconName)}</button>`);
// 顶栏顺序每次校准；原生搜索钮会整颗不渲染，缺席补同款钮、回来撤掉
const ensureHeaderOrder = () => {
  const icons = $('.d-header-icons');
  const avatar = document.getElementById('current-user');
  if (!icons || !avatar || !header) return;
  const nativeSearch = $('.search-dropdown:not(.ldplus-search)', icons);
  if (nativeSearch && header.ownSearch) {
    header.ownSearch.remove();
    header.ownSearch = null;
  }
  if (!nativeSearch && !header.ownSearch) {
    const li = headerLi('搜索', 'magnifying-glass');
    li.classList.add('search-dropdown', 'ldplus-search');
    $('button', li).addEventListener('click', () => {
      ui.closeOthers();
      try {
        // 翻 search.visible 即原生 toggle；keyboard-trigger 在横幅搜索框
        // 在视口内时会抛错落 /search 全屏，不能用
        const search = svc('service:search');
        if (!search) throw new Error('no container');
        search.visible = !search.visible;
        if (!search.visible) search.highlightTerm = '';
        li.classList.toggle('active', search.visible);
      } catch { location.href = '/search'; }
    });
    header.ownSearch = li;
  }
  const chat = $('.chat-header-icon', icons)?.closest('li');
  const want = [header.post, nativeSearch ?? header.ownSearch, chat,
    header.notif, header.panel, avatar].filter(Boolean);
  const cur = [...icons.children].filter((n) => want.includes(n));
  if (cur.some((n, i) => n !== want[i])) want.forEach((n) => icons.append(n));
};
// 通知/头像共用原生 user-menu，靠模式切换：点哪个切哪个，同钮再点才关
const setupNotif = (icons, avatar) => {
  const li = headerLi('通知', 'bell');
  // 关菜单走 header 服务 userVisible=false；合成点头像会被 capture 拦截
  // 改切个人资料（Esc 关不掉通知的根源），仅无容器时兜底并置放行标志
  let suppressAvatarSwitch = false;
  ui.closeNative = () => {
    const menu = nativeMenu();
    if (!menu) return;
    notifMode = false;
    const fallbackClick = () => {
      suppressAvatarSwitch = true;
      document.getElementById('toggle-current-user')?.click();
      suppressAvatarSwitch = false;
    };
    try {
      const headerSvc = svc('service:header');
      if (!headerSvc) throw new Error('no container');
      headerSvc.userVisible = false;
      // 置 false 后菜单应被 Ember 移除；还在说明状态与渲染脱节，兜底合成点
      setTimeout(() => { if (menu.isConnected) fallbackClick(); }, 80);
    } catch { fallbackClick(); }
  };
  // 铃铛不在原生 secondaryTargetSelector 内，pointerdown 已被外部关闭
  // 关掉；先记状态，click 据此判定，否则点铃铛关不掉
  let bellWasNotif = false;
  li.addEventListener('pointerdown', () => {
    bellWasNotif = !!nativeMenu()?.classList.contains('ldplus-notif');
  }, true);
  $('button', li).addEventListener('click', () => {
    ui.closePanel();
    ui.closeChat();
    const menu = nativeMenu();
    if (bellWasNotif) {
      bellWasNotif = false;
      notifMode = false;
      if (menu?.classList.contains('ldplus-notif')) ui.closeNative();
      return;
    }
    if (menu && !menu.classList.contains('ldplus-notif')) {
      notifMode = true;
      menu.classList.add('ldplus-notif');
      document.getElementById('user-menu-button-all-notifications')?.click();
    } else {
      notifMode = !menu;
      document.getElementById('toggle-current-user')?.click();
    }
  });
  // 头像同理：通知模式下点头像原地切个人资料，不关菜单；
  // 其余交给原生 toggle。capture 抢在 Ember 处理前。
  avatar.addEventListener('click', (e) => {
    if (suppressAvatarSwitch) return;
    ui.closePanel();
    ui.closeChat();
    const menu = nativeMenu();
    if (menu?.classList.contains('ldplus-notif')) {
      e.preventDefault();
      e.stopPropagation();
      notifMode = false;
      menu.classList.remove('ldplus-notif');
      document.getElementById('user-menu-button-profile')?.click();
    }
  }, true);
  icons.insertBefore(li, avatar);
  return li;
};
// 聊天协调：开抽屉前关其他下拉；外部 pointerdown/Esc 关抽屉
// （原生关闭只是隐藏，草稿保留）。
const setupChat = (icons) => {
  const chatIcon = $('.chat-header-icon', icons);
  if (!chatIcon) return;
  const chatLi = chatIcon.closest('li') ?? chatIcon;
  const nativeBtn = chatIcon.matches('button,a')
    ? chatIcon : $('button,a', chatIcon) ?? chatIcon;
  const drawerOpen = () => {
    if (document.documentElement.classList.contains('has-chat')) return true;
    const d = $('.chat-drawer');
    return !!d && getComputedStyle(d).display !== 'none' &&
      d.getBoundingClientRect().width > 0;
  };
  ui.closeChat = () => {
    if (!drawerOpen()) return;
    try {
      const ev = svc('service:app-events');
      if (!ev) throw new Error('no container');
      ev.trigger('chat:toggle-close');
    } catch { nativeBtn.click(); }
  };
  // 同铃铛竞态：pointerdown 先记开合，原本开着拦下原生 toggle 并关，
  // 原本没开才关其他下拉、放行打开
  let chatWasOpen = false;
  chatLi.addEventListener('pointerdown', () => {
    chatWasOpen = drawerOpen();
    // 按下后拖开没触发 click 时别让状态残留到下一次（键盘）点击
    setTimeout(() => { chatWasOpen = false; }, 3000);
  }, true);
  chatLi.addEventListener('click', (e) => {
    if (chatWasOpen) {
      chatWasOpen = false;
      e.preventDefault();
      e.stopPropagation();
      ui.closeChat();
      return;
    }
    ui.closePanel();
    ui.closeNative();
  }, true);
  document.addEventListener('pointerdown', (e) => {
    if (drawerOpen() && !e.target.closest?.('.chat-drawer') &&
        !chatLi.contains(e.target)) ui.closeChat();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (e.target?.closest?.('input, textarea, [contenteditable="true"], .chat-composer')) return;
    ui.closeChat();
  });
};
// ---------- 等级面板（自有数据层） ----------
// 数据：加载器跨域服务（LDC/CDK/Connect）+ 本站 summary/收藏接口。
const setupPanel = (icons, avatar) => {
  const li = headerLi('等级与积分', 'star');
  const panel = el('div', 'menu-panel drop-down user-menu revamped show-avatars');
  panel.id = 'ldplus-panel';
  panel.hidden = true;
  // 挂进页眉 .panel，原生 drop-down 定位（top:100%/right:5px）才对齐按钮行
  (icons.closest('.panel') ?? document.body).append(panel);
  // 状态：先读加载器写的缓存即时渲染，再请求新鲜数据
  let ext = null;    // 加载器回传 {ldc, connect, cdk, ts}
  let extAsked = 0;  // 上次请求时间；旧加载器不回传时据此显示提示
  let tab = 'reqs';
  try { ext = JSON.parse(localStorage.getItem(SITE.dataCacheKey) ?? 'null'); } catch {}
  if (ext && ext.site && ext.site !== SITE.host) ext = null; // 防跨站缓存串数据
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.type === 'ldplus-data') {
      ext = e.data.payload;
      if (!panel.hidden) render();
    }
  });
  const requestExt = () => {
    extAsked = Date.now();
    window.postMessage({ type: 'ldplus-request-data' }, location.origin);
    setTimeout(() => {
      if (!panel.hidden && (!ext?.ts || ext.ts < extAsked)) render();
    }, 13000);
  };
  // trust_level 两路：preload currentUser（实机命中）+ summary 兜底
  const pickLevel = (...vals) => {
    for (const v of vals) {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
      if (Number.isInteger(n) && n >= 0 && n <= 4) return n;
    }
    return null;
  };
  let pageLevel; // undefined=未解析，null=解析无值
  const levelFromPage = () => {
    if (pageLevel !== undefined) return pageLevel;
    pageLevel = null;
    try {
      const pre = JSON.parse(
        document.getElementById('data-preloaded')?.dataset?.preloaded ?? '{}');
      const cu = typeof pre.currentUser === 'string'
        ? JSON.parse(pre.currentUser) : pre.currentUser;
      pageLevel = pickLevel(cu?.trust_level, cu?.trustLevel);
    } catch {}
    return pageLevel;
  };
  let trustLevel = null;
  const summaryCache = makeCached(async () => {
    trustLevel ??= levelFromPage();
    try {
      const r = await fetch0(`/u/${encodeURIComponent(username)}/summary.json`,
        { credentials: 'include' });
      if (r.ok) {
        const j = await r.json();
        if (j.user_summary) {
          trustLevel ??= pickLevel(j.user?.trust_level,
            j.users?.[0]?.trust_level, j.user_summary.trust_level,
            j.user_summary.trustLevel);
          return {
            value: { ...j.user_summary, trust_level: trustLevel ?? undefined },
            cache: true,
          };
        }
      }
    } catch {}
    return { value: summaryCache.get(), cache: false };
  });
  // 收藏：照搬原生 user-menu 书签页签数据源
  // GET /u/<u>/user-menu-bookmarks -> {notifications:[提醒], bookmarks:[收藏]}
  const bookmarksCache = makeCached(async () => {
    try {
      const r = await fetch0(
        `/u/${encodeURIComponent(username)}/user-menu-bookmarks.json`,
        { credentials: 'include' });
      if (!r.ok) return { value: [], cache: false };
      const j = await r.json();
      return {
        cache: true,
        value: [
          ...(j.notifications ?? []).map((n) => ({
            title: n.fancy_title || n.data?.title, url: n.data?.bookmarkable_url,
            user: n.data?.display_username, avatar: n.acting_user_avatar_template,
          })),
          ...(j.bookmarks ?? []).map((x) => ({
            title: x.name || x.fancy_title, url: x.bookmarkable_url,
            user: x.user?.username, avatar: x.user?.avatar_template,
          })),
        ].filter((x) => x.title && x.url),
      };
    } catch { return { value: [], cache: false }; }
  });
  const refresh = (cache) => cache.refresh().then((fetched) => {
    if (fetched && !panel.hidden) render();
  });
  // 等级要求：Connect 解析优先；拿不到用 summary + TL3 公开门槛兜底（部分项）
  // Connect 只对 Lv2+ 开放；Lv0/1 按 Discourse 公开门槛用本站 summary 算
  // （与 LDStatus/参考脚本口径一致），Lv2 兜底为 TL3 公开门槛部分项
  const REQ_BY_LEVEL = {
    0: [['浏览话题', 'topics_entered', 5], ['已读帖子', 'posts_read_count', 30],
        ['阅读时长(分钟)', 'time_read', 600, 60]],
    1: [['访问天数', 'days_visited', 15], ['送出赞', 'likes_given', 1],
        ['获赞', 'likes_received', 1], ['浏览话题', 'topics_entered', 20],
        ['已读帖子', 'posts_read_count', 100], ['阅读时长(分钟)', 'time_read', 3600, 60]],
    2: [['访问天数', 'days_visited', 50], ['浏览话题', 'topics_entered', 500],
        ['已读帖子', 'posts_read_count', 20000], ['回复', 'post_count', 10],
        ['送出赞', 'likes_given', 30], ['获赞', 'likes_received', 20]],
  };
  const reqItems = () => {
    const items = ext?.connect?.items;
    if (items?.length) return { items, partial: false };
    const summary = summaryCache.get();
    if (!summary) return { items: [], partial: true };
    const lvl = pickLevel(summary.trust_level, trustLevel, levelFromPage()) ?? 2;
    const table = REQ_BY_LEVEL[Math.min(lvl, 2)];
    return {
      partial: lvl >= 2,
      items: table.map(([name, key, req, div]) => {
        const cur = div ? Math.floor((summary[key] ?? 0) / div) : summary[key] ?? 0;
        const need = div ? req / div : req;
        return { name, cur, req: need, met: (summary[key] ?? 0) >= req };
      }),
    };
  };
  const levelInfo = () => {
    const level = pickLevel(ext?.connect?.level, summaryCache.get()?.trust_level,
      trustLevel, levelFromPage());
    const target = ext?.connect?.target ??
      (level !== null && level < 4 ? level + 1 : null);
    return { level, target };
  };
  const readingText = () => {
    const s = summaryCache.get()?.time_read;
    if (!s) return '';
    // summary 的 time_read 是累计值，不是今日阅读，标注清楚免得口径混
    return s >= 3600 ? `累计阅读 ${(s / 3600).toFixed(1)} 小时`
      : `累计阅读 ${Math.round(s / 60)} 分钟`;
  };
  const scoreRow = () => {
    const ldc = ext?.ldc?.available_balance;
    const cdk = ext?.cdk?.user?.score;
    const stale = extAsked && Date.now() - extAsked > 12000;
    const errText = (e) => e === 'auth' ? '未登录' : e || stale ? '未连接' : '…';
    // 点击只是打开对应站点（已登录直接进），不触发授权/数据请求
    const cell = (glyph, label, val, href) =>
      `<a class="ldplus-score" href="${href}" target="_blank" rel="noopener">` +
      `<span>${glyph} ${label}</span>${val ? `<b>${val}</b>` : ''}</a>`;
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
        `<tr><td><span style="color:var(--${i.met ? 'success' : 'danger'});` +
        `font-weight:700">${i.met ? '✓' : '✕'}</span>&ensp;${esc(i.name)}</td>` +
        `<td class="num">${fmt(i.cur)}</td>` +
        `<td class="num" style="color:var(--primary-medium)">${fmt(i.req)}</td></tr>`
      ).join('') + '</table>' +
      (partial ? '<div class="ldplus-warn">⚠ Connect 数据未拿到：以上为本站接口' +
        '兜底的 6 项，数值口径与 Connect 可能不一致（如访问天数）。' +
        '安装新版加载器后将显示完整 12 项。</div>' : '');
  };
  const bookmarksHtml = () => {
    const bookmarks = bookmarksCache.get();
    if (!bookmarks) return '<div class="ldplus-empty">加载中…</div>';
    if (!bookmarks.length) return '<div class="ldplus-empty">暂无收藏</div>';
    // 原生 quick-access 结构：ul>li.bookmark>a，站点 CSS 渲染行样式
    return '<ul>' + bookmarks.map((x) =>
      `<li class="bookmark"><a href="${esc(x.url)}">` +
      (x.avatar ? '<span class="icon-avatar"><img class="avatar" src="' +
        `${esc(x.avatar.replace('{size}', '64'))}"></span>` : '') +
      '<div>' + (x.user ? `<span class="item-label">${esc(x.user)}</span>` : '') +
      `<span class="item-description">${esc(x.title)}</span></div></a></li>`
    ).join('') + '</ul>';
  };
  const TABS = [['reqs', '要求', 'list'], ['bookmarks', '收藏', 'bookmark']];
  const render = () => {
    const { level, target } = levelInfo();
    const avatarSrc = $('#current-user img.avatar')?.src ?? '';
    const sub = [
      level !== null ? (target ? `Lv${level} → Lv${target}` : `Lv${level}`) : '',
      readingText(),
    ].filter(Boolean).join(' · ');
    const updated = ext?.ts
      ? `更新于 ${new Date(ext.ts).toTimeString().slice(0, 5)}` : '';
    // 原生 DOM 顺序：menu-tabs-container 在前、quick-access-panel 在后，
    // .panel-body-contents 是 row-reverse，页签列才落右侧、内容在左
    panel.innerHTML =
      '<div class="panel-body"><div class="panel-body-contents">' +
      '<div class="menu-tabs-container"><div class="tabs-list">' +
      TABS.map(([id, label, iconName]) =>
        `<button class="btn btn-flat btn-icon no-text user-menu-tab` +
        `${tab === id ? ' active' : ''}" data-tab="${id}" title="${label}" ` +
        `aria-label="${label}">${icon(iconName, 'fa d-icon svg-icon')}</button>`).join('') +
      '</div></div>' +
      '<div class="quick-access-panel">' +
      (tab === 'bookmarks'
        // 收藏页就用原生收藏页：只有原生书签列表 + 原生 show-all 底条
        ? bookmarksHtml() +
          '<div class="panel-body-bottom"><div class="show-all">' +
          '<button class="btn" type="button" data-showall>查看全部收藏</button>' +
          '</div></div>'
        : '<div class="ldplus-hd">' +
          (avatarSrc
            ? `<img class="avatar" width="36" height="36" src="${esc(avatarSrc)}">`
            : '') +
          `<div><b>${esc(username)}</b><div class="ldplus-sub">${esc(sub)}</div>` +
          '</div></div>' +
          scoreRow() + reqsHtml() +
          `<div class="ldplus-ft"><span>${esc(updated)}</span>` +
          `<a href="${SITE.connectUrl}" target="_blank" rel="noopener">` +
          '信任等级规则</a></div>') +
      '</div></div></div>';
  };
  // 页签/底条点击面板级委托（只绑一次），不随 render 重绑；
  // 先同步 render 切内容，再异步拉收藏，避免首点只高亮不切换
  panel.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-tab]');
    if (b) {
      tab = b.dataset.tab;
      render();
      if (tab === 'bookmarks') refresh(bookmarksCache);
      return;
    }
    if (e.target.closest?.('[data-showall]')) {
      location.href = `/u/${encodeURIComponent(username)}/activity/bookmarks`;
    }
  });
  const setPanel = (open) => {
    panel.hidden = !open;
    li.classList.toggle('active', open);
    if (open) {
      render();
      requestExt();
      refresh(summaryCache);
    }
  };
  ui.closePanel = () => { if (!panel.hidden) setPanel(false); };
  $('button', li).addEventListener('click', (e) => {
    e.stopPropagation();
    ui.closeChat();
    if (!panel.hidden) { setPanel(false); return; }
    // 原生菜单万一还开着，显式关掉再开面板，一次点击完成切换
    ui.closeNative();
    setPanel(true);
  });
  // 照搬原生 d-close-on-click-outside：pointerdown 阶段关闭，点其他
  // 顶栏按钮时面板先关、按钮 click 随即开新下拉，一次完成。
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !li.contains(e.target)) {
      setPanel(false);
    }
  });
  // capture 监听：冒泡会被站点快捷键截断（Esc 关不掉通知的根源）
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // 焦点在输入框/编辑器/聊天输入里时不抢 Esc（原生语义优先）
    if (e.target?.closest?.(
      'input, textarea, [contenteditable="true"], .chat-composer, #reply-control'
    )) return;
    ui.closePanel();
    // 原生 Esc 只在焦点在菜单内时关；其余位置补同等行为
    ui.closeNative();
    try {
      const search = svc('service:search');
      if (search?.visible) { search.visible = false; search.highlightTerm = ''; }
    } catch {}
  }, true);
  icons.insertBefore(li, avatar);
  return li;
};
const setupHeader = () => {
  const icons = $('.d-header-icons');
  const avatar = document.getElementById('current-user');
  if (!icons || !avatar || !username || icons.dataset.ldplusHeader) return;
  icons.dataset.ldplusHeader = '1';
  const post = headerLi('发帖', 'far-pen-to-square');
  $('button', post).addEventListener('click', () => {
    const btn = document.getElementById('create-topic');
    if (btn) btn.click(); else location.href = '/new-topic';
  });
  icons.prepend(post);
  header = {
    post,
    notif: setupNotif(icons, avatar),
    panel: setupPanel(icons, avatar),
    ownSearch: null,
  };
  setupChat(icons);
  ensureHeaderOrder();
};
// ---------- 总调度：幂等 setup + 收窄观察者 ----------
const setup = () => {
  setupSidebar();
  setupHeader();
  ensureHeaderOrder();
  decorateChat();
  // logo 宽图方裁只露图标 + 放大文字；picture 明暗切换归站点管
  const logo = document.getElementById('site-logo');
  if (logo && !logo.closest('.ldplus-logo')) {
    const pic = logo.closest('picture') ?? logo;
    const wrap = el('span', 'ldplus-logo');
    const text = el('span');
    text.textContent = SITE.logoText(logo);
    pic.replaceWith(wrap);
    wrap.append(pic, text);
  }
  // 通知模式与原生菜单状态同步（Ember 重渲染后补挂类/跳页签）
  const menu = nativeMenu();
  header?.notif.classList.toggle('active',
    !!menu?.classList.contains('ldplus-notif'));
  if (menu && notifMode) {
    menu.classList.add('ldplus-notif');
  } else if (menu && menu.dataset.tabId !== 'profile') {
    document.getElementById('user-menu-button-profile')?.click();
  }
  if (!menu) notifMode = false;
};
let setupTimer;
function scheduleSetup() {
  clearTimeout(setupTimer);
  setupTimer = setTimeout(setup, 50);
}
// 收窄观察范围：侧边栏 + 页眉；容器还没出现时先盯 body，出现后切换，
// 避免 Ember 重渲染漏掉手柄/顶栏按钮恢复
let observing = null;
const observer = new MutationObserver(() => {
  scheduleSetup();
  watchRoots();
});
const watchRoots = () => {
  if (observing?.length === 2 && observing.every((n) => n.isConnected)) return;
  const roots = [$('.sidebar-wrapper, .sidebar-sections'), $('.d-header')]
    .filter(Boolean);
  const key = roots.length === 2 ? roots : [document.body];
  if (observing?.length === key.length &&
      observing.every((n, i) => n === key[i])) return;
  observing = key;
  observer.disconnect();
  key.forEach((n) => observer.observe(n, { childList: true, subtree: true }));
};
watchRoots();
scheduleSetup();
