// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      7.4.3
// @description  LINUX DO 增强：侧边栏只留自定义版块并可拖动排序；顶栏发帖/通知/等级积分面板（收藏在面板侧栏）（自有数据层）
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
          [data-section-name^=chat-]),
      /* 只隐藏头像模式的页签列；通知模式(ldplus-notif)必须显示原生页签列。
         注意 :not(#id) 特异性高，隐藏规则须带 :not(.ldplus-notif) 才不误伤通知 */
      .user-menu:not(#ldplus-panel):not(.ldplus-notif) .menu-tabs-container
        {display:none!important}
      .user-menu:not(#ldplus-panel).ldplus-notif .menu-tabs-container
        {display:flex!important}
      /* 通知下拉只留通知相关页签：删收藏、个人资料 */
      .user-menu.ldplus-notif :is(#user-menu-button-bookmarks,#user-menu-button-profile)
        {display:none!important}
      #ldsp-panel{display:none!important}
      /* 面板直接用原生 user-menu revamped 结构，站点 CSS 渲染侧栏/列表，
         这里只补原生没有的部分：内容滚动、三卡片、要求表 */
      #ldplus-panel[hidden]{display:none!important}
      #ldplus-panel .quick-access-panel{overflow-y:auto}
      #ldplus-panel .quick-access-panel ul{max-height:none;overflow:visible}
      /* 聊天挪移版：原生抽屉整个搬到顶栏下方（chat-drawer.scss 核实：
         outlet 固定右下、.chat-drawer 400px、container 顶部圆角无底边）。
         改 top 贴页眉下沿、right 与通知下拉同基准、圆角/边框/阴影同 menu-panel，
         出现动画用原生 float-down。组件与数据全原生，只改定位。 */
      .chat-drawer-outlet-container{top:var(--header-offset,4rem)!important;
        bottom:auto!important;left:auto!important;right:5px!important;
        max-height:calc(100dvh - var(--header-offset,4rem) - 10px)!important;
        width:auto!important;align-items:flex-end!important;z-index:999!important}
      /* 宽高来源：组件内联 style（chatDrawerSize 拖拽尺寸存 localStorage），
         width/height 的 !important 若被主题更高特异性规则压过会失效，
         故再加 max-width/max-height 硬上限封顶内联值。 */
      /* 宽同原生下拉：quick-access 320px + 页签列约44px（menu-panel.scss） */
      html body .chat-drawer-outlet-container .chat-drawer{
        width:min(364px,calc(100vw - 10px))!important;
        max-width:min(364px,calc(100vw - 10px))!important;
        height:min(620px,calc(100dvh - var(--header-offset,4rem) - 10px))!important;
        max-height:min(620px,calc(100dvh - var(--header-offset,4rem) - 10px))!important;
        flex:none!important;animation:float-down 250ms ease}
      .chat-drawer.is-collapsed{height:auto!important}
      /* 外壳照抄 .menu-panel：1px 边框、--secondary 底、--shadow-dropdown
         阴影、--d-border-radius 四角（原生抽屉只有上两角大圆角、无底边） */
      .chat-drawer .chat-drawer-container{--shadow-dropdown:0 4px 6px -1px #0000001a,0 2px 4px -2px #0000001a;
        background:var(--secondary);border:1px solid var(--content-border-color)!important;
        border-radius:var(--d-border-radius)!important;
        box-shadow:var(--shadow-dropdown)!important}
      /* 去掉最上面横条：列表路由（有 .c-footer 页签）的 c-navbar 整行隐藏，
         原生下拉也没有标题行；带输入框/筛选的搜索页保留（功能必需）。
         会话页头部（返回/频道名）不在此列，保留原生样式。 */
      .chat-drawer .c-drawer-routes:has(> .c-footer) > .c-navbar-container:not(:has(input))
        {display:none!important}
      /* 频道行对齐原生下拉行：悬停 --d-hover（原生抽屉行是 --primary-very-low）、
         去掉行间底边线（通知行无分隔线）；行高/头像30px/字号本就是原生抽屉规格不动。
         分组标题去掉抽屉版 1.5rem 大上距，回到 common 版 .5rem 1rem。 */
      .chat-drawer .channels-list-container .chat-channel-row{border-bottom:none!important}
      .chat-drawer .channels-list-container .chat-channel-row:hover{background:var(--d-hover)}
      /* 列表标题行去掉：「频道 ⋮」不在 navbar 里，而是列表组件内的
         .chat-channel-divider（channels-list-public/direct 的分组标题行，
         含筛选/选项按钮）；频道/私信/话题串列表一并隐藏，
         搜索页输入条不在此列、保留 */
      html body .chat-drawer .channels-list-container .chat-channel-divider,
      html body .chat-drawer .chat-channel-divider.public-channels-section,
      html body .chat-drawer .chat-channel-divider.direct-message-channels-section,
      html body .chat-drawer .chat-channel-divider.starred-channels-section
        {display:none!important}
      /* 输入区底距同原生下拉 panel-body-bottom 的 .75em；输入框边框/圆角
         本就是原生 chat-composer 规格（--d-chat-input-*），不动 */
      .chat-drawer .chat-composer__wrapper{padding-bottom:.75em}
      .chat-drawer .chat-drawer-resizer{display:none!important}
      /* 会话头部：返回+头像/频道名留在左边不动（原生布局）；
         只删右边按钮组里的最小化(toggle)/最大化(full-page)/关闭(close/open-drawer)，
         其余右按钮靠右对齐（actions 原生 margin-left:auto 保留） */
      .chat-drawer :is(.c-navbar__toggle-drawer-button,.c-navbar__full-page-button,
        .c-navbar__close-drawer-button,.c-navbar__open-drawer-button)
        {display:none!important}
      .chat-drawer .c-navbar{justify-content:flex-start}
      .chat-drawer .c-navbar__actions{margin-left:auto}
      /* 底栏改侧栏：原生 .c-footer 是频道/私信/话题串/搜索页签导航
         （chat-footer.gjs），原在列表路由底部横排。改 grid 让它落右侧竖排，
         图标列规格同原生 tabs-list（只留图标、选中底色块），内容区在左。
         无 footer 的频道页（消息+composer）保持原纵向布局不动。 */
      .chat-drawer .c-drawer-routes:has(> .c-footer){display:grid!important;
        grid-template:"nav nav" auto "content rail" 1fr / 1fr auto;height:100%}
      .chat-drawer .c-drawer-routes:has(> .c-footer) > .c-navbar-container{grid-area:nav}
      .chat-drawer .c-drawer-routes:has(> .c-footer) > .chat-drawer-content{grid-area:content;min-width:0}
      /* 侧栏规格同原生 tabs-list：窄列约44px、无整列背景，
         选中/悬停只染图标小底色块，不染整钮（否则成大竖条） */
      /* 间距根源（chat-footer.scss）：容器 justify-content:space-between +
         页签项 flex-grow:1;height:100%，竖排后三钮被拉开分布全高。
         逐项强制覆盖：容器顶部对齐、页签项 flex:0 0 auto;height:auto。
         列规格照抄 tabs-list：无顶部 padding、钮 .375em、图标 .5em/1em。 */
      /* 侧栏逐项照抄原生 .user-menu.revamped .tabs-list（menu-panel.scss）：
         容器 flex column、无 padding/背景；分隔线=quick-access 的
         border-right 1px var(--content-border-color)，落在列左侧；
         列宽原生无写死，由钮 padding .375em + 图标 1em + 图标 padding
         .5em 撑出 2.75em，此处不写死宽度以免字号变化时不一致。
         钮 display:flex;position:relative;border-radius:0;padding:.375em；
         图标 border-radius:var(--d-border-radius);color:var(--primary-medium);
         padding:.5em；选中图标 color/background 用 --d-sidebar-active-*；
         悬停钮 background:none、图标 background:var(--d-hover)；
         未读角标 absolute;right:6px;top:6px（原生 badge-notification，
         底色 --tertiary-med-or-tertiary，字号 --font-down-3）。
         覆盖 c-footer 原生分布：space-between/flex-grow:1/height:100%/
         padding-block:.75rem/font-up-2 图标，全部压回 tabs-list 值。 */
      .chat-drawer .c-footer{grid-area:rail;display:flex!important;
        flex-direction:column;justify-content:flex-start!important;
        align-items:stretch;align-content:flex-start;gap:0;height:100%;
        box-sizing:border-box;padding:0;background:transparent;
        border-top:none;border-left:1px solid var(--content-border-color);
        overflow-y:auto;overscroll-behavior:contain;position:static}
      .chat-drawer .c-footer .c-footer__item{display:flex!important;
        flex-direction:row;flex:0 0 auto!important;width:auto;
        height:auto!important;max-height:max-content;margin:0;
        position:relative;border-radius:0;padding:.375em!important;
        background:transparent!important;color:inherit}
      .chat-drawer .c-footer .c-footer__item .d-icon{padding:.5em;
        font-size:1em;margin-right:0;color:var(--primary-medium);
        border-radius:var(--d-border-radius)}
      .chat-drawer .c-footer .c-footer__item .c-unread-indicator{
        position:absolute;right:6px;top:6px;left:auto;margin-left:0;
        background-color:var(--tertiary-med-or-tertiary);
        font-size:var(--font-down-3)}
      .chat-drawer .c-footer .c-footer__item .d-button-label{display:none}
      .chat-drawer .c-footer .c-footer__item.--active .d-icon{
        color:var(--d-sidebar-active-color);
        background-color:var(--d-sidebar-active-background)}
      .chat-drawer .c-footer .c-footer__item:not(.--active):hover,
      .chat-drawer .c-footer .c-footer__item:not(.--active):focus-visible{
        background:none!important}
      .chat-drawer .c-footer .c-footer__item:not(.--active):hover .d-icon,
      .chat-drawer .c-footer .c-footer__item:not(.--active):focus-visible .d-icon{
        background-color:var(--d-hover);color:var(--primary-medium)}
      .ldplus-hd{display:flex;align-items:center;gap:.6em;padding:.9em 1rem .6em}
      .ldplus-sub{color:var(--primary-medium);font-size:var(--font-down-1)}
      .ldplus-scores{display:flex;gap:6px;padding:0 .6rem .6em}
      #ldplus-panel .ldplus-score{flex:1 1 0;min-width:0;box-sizing:border-box;
        background:var(--primary-very-low,#f2f2f2)!important;color:var(--primary)!important;
        text-decoration:none!important;border-radius:var(--d-border-radius);
        padding:.45em .55em;font-size:var(--font-down-1);
        display:flex;align-items:center;justify-content:center;gap:.32em;
        white-space:nowrap;overflow:hidden;line-height:1.35}
      #ldplus-panel .ldplus-score:hover{background:var(--d-hover)!important;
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
      .d-header .home-logo-wrapper-outlet{transform:translateX(-2.7rem)}
      .ldplus-logo{display:flex;align-items:center;gap:.5rem}
      .ldplus-logo img{height:2.4rem;width:2.4rem;object-fit:cover;object-position:left center}
      .ldplus-logo span{font-size:1.65rem;line-height:1;font-weight:700;color:var(--primary);white-space:nowrap}
      .ldplus-handle{flex:none;padding:0 6px 0 2px;opacity:.45;user-select:none;
        display:flex;align-items:center}
      .ldplus-handle:hover{opacity:1}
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
    if (!wrapper || wrapper.dataset.ldplus) continue;
    wrapper.dataset.ldplus = '1';
    const handle = document.createElement('span');
    handle.className = 'ldplus-handle';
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
  ensureHeaderOrder();
  const logo = document.getElementById('site-logo');
  if (logo && !logo.dataset.ldplus) {
    logo.dataset.ldplus = '1';
    const wrap = document.createElement('span');
    wrap.className = 'ldplus-logo';
    const img = document.createElement('img');
    img.src = logo.currentSrc || logo.src;
    img.alt = 'LINUX DO';
    const text = document.createElement('span');
    text.textContent = 'LINUX DO';
    wrap.append(img, text);
    (logo.closest('picture') ?? logo).replaceWith(wrap);
  }
  const menu = document.querySelector('.user-menu:not(#ldplus-panel)');
  if (menu && notifMode) {
    menu.classList.add('ldplus-notif');
  } else if (menu && menu.dataset.tabId !== 'profile') {
    document.getElementById('user-menu-button-profile')?.click();
  }
  if (!menu) notifMode = false;
};

// 事件委托：一套监听管全部版块，不逐个绑
const sectionOf = (e) => e.target.closest?.('.sidebar-custom-sections .sidebar-section-wrapper');
document.addEventListener('mousedown', (e) => {
  const el = e.target.closest?.('.ldplus-handle') && sectionOf(e);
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
  el.dataset.ldplusAbove = above ? '1' : '';
});
document.addEventListener('drop', (e) => {
  const el = sectionOf(e);
  if (!dragging || !el || el === dragging) return;
  e.preventDefault();
  el.parentNode.insertBefore(dragging, el.dataset.ldplusAbove ? el : el.nextSibling);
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
const scheduleSetup = () => {
  clearTimeout(timer);
  timer = setTimeout(setup, 50);
};
// 收窄观察范围：侧边栏 + 页眉；容器还没出现时先盯 body，
// 出现后切换，避免 Ember 重渲染漏掉手柄/顶栏按钮恢复
let observing = null;
const observer = new MutationObserver(() => {
  scheduleSetup();
  watchRoots();
});
const watchRoots = () => {
  const roots = [document.querySelector('.sidebar-wrapper, .sidebar-sections'),
    document.querySelector('.d-header')].filter(Boolean);
  const key = roots.length === 2 ? roots : [document.body];
  if (observing && observing.length === key.length &&
      observing.every((el, i) => el === key[i])) return;
  observing = key;
  observer.disconnect();
  key.forEach((el) => observer.observe(el, { childList: true, subtree: true }));
};
watchRoots();
scheduleSetup();

// ---- 顶栏与头像小窗 ----
// 头像小窗保留：点头像打开直接是个人资料页，右侧标签竖列隐藏。
// 顶栏加铃铛（打开原生小窗并显示标签竖列，各种通知都在里面），
// 顺序：发帖 搜索 聊天 通知 等级 头像（沟通类相邻、等级贴头像）。收藏在等级面板侧栏。
let username = null;
let notifMode = false; // 铃铛打开小窗时为 true：显示标签竖列、不跳个人资料页
let headerEls = null; // {postLi, notifLi, panelLi, closeOthers}
let ownSearchLi = null;
// 顶栏顺序 发帖→搜索→聊天→通知→等级→头像，每次 setup 都校准：
// 原生搜索钮受 searchExperience/欢迎横幅搜索框在视口内等条件控制
// （header/icons.gjs showSearchButton），会整颗不渲染；缺席时补一颗
// 同款按钮触发原生搜索（header:keyboard-trigger），原生回来就撤掉自补的。
const ensureHeaderOrder = () => {
  const icons = document.querySelector('.d-header-icons');
  const avatarLi = document.getElementById('current-user');
  if (!icons || !avatarLi || !headerEls?.postLi.isConnected) return;
  const nativeSearch = icons.querySelector('.search-dropdown:not(.ldplus-search)');
  if (nativeSearch && ownSearchLi) { ownSearchLi.remove(); ownSearchLi = null; }
  if (!nativeSearch && !ownSearchLi) {
    ownSearchLi = document.createElement('li');
    ownSearchLi.className = 'header-dropdown-toggle search-dropdown ldplus-search';
    ownSearchLi.innerHTML =
      '<button class="btn no-text btn-icon icon btn-flat" title="搜索" aria-label="搜索" type="button">' +
      '<svg class="fa d-icon svg-icon fa-width-auto svg-string" width="1em" height="1em" ' +
      'aria-hidden="true"><use href="#magnifying-glass"/></svg></button>';
    ownSearchLi.querySelector('button').addEventListener('click', () => {
      headerEls.closeOthers();
      try {
        // 原生 toggleSearchMenu 本体就是翻 search 服务的 visible
        // （header.gjs），SearchMenuWrapper 随之渲染下拉并自动聚焦。
        // 不能发 header:keyboard-trigger：欢迎横幅搜索框在视口内时
        // header 明确不 toggle、横幅监听又要 appEvent.event.preventDefault，
        // 没带 event 会抛错落到 /search 全屏。
        const search = window.Discourse?.__container__?.lookup('service:search');
        if (!search) throw new Error('no container');
        search.visible = !search.visible;
        if (!search.visible) search.highlightTerm = '';
        ownSearchLi.classList.toggle('active', search.visible);
      } catch { location.href = '/search'; }
    });
  }
  const chatLi = icons.querySelector('.chat-header-icon')?.closest('li');
  const want = [headerEls.postLi, nativeSearch ?? ownSearchLi, chatLi,
    headerEls.notifLi, headerEls.panelLi, avatarLi].filter(Boolean);
  const cur = [...icons.children].filter((el) => want.includes(el));
  if (cur.some((el, i) => el !== want[i])) want.forEach((el) => icons.append(el));
};
const setupHeader = () => {
  const icons = document.querySelector('.d-header-icons');
  const avatarLi = document.getElementById('current-user');
  if (!icons || !avatarLi || !username || icons.dataset.ldplusHeader) return;
  icons.dataset.ldplusHeader = '1';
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
  let closeChat = () => {};
  // 铃铛不在原生菜单的 secondaryTargetSelector（头像钮）内，菜单开着时
  // pointerdown 已被 d-close-on-click-outside 关掉；click 再按「菜单不在」
  // 处理就会重开，表现为点铃铛关不掉。pointerdown 先记状态，click 据此判定。
  let bellWasNotif = false;
  // 关原生 user-menu 走 header 服务 userVisible=false（header.gjs 状态本体）。
  // 不能合成点头像钮：通知模式下头像 capture 会拦截改切个人资料，关不掉
  // （Esc 关不掉通知就是这个根源）。拿不到容器才兜底合成点击，
  // 并置标志让头像 capture 放行这一次。
  let suppressAvatarSwitch = false;
  const closeNativeMenu = () => {
    if (!document.querySelector('.user-menu:not(#ldplus-panel)')) return;
    notifMode = false;
    try {
      const header = window.Discourse?.__container__?.lookup('service:header');
      if (!header) throw new Error('no container');
      header.userVisible = false;
    } catch {
      suppressAvatarSwitch = true;
      document.getElementById('toggle-current-user')?.click();
      suppressAvatarSwitch = false;
    }
  };
  notifLi.addEventListener('pointerdown', () => {
    bellWasNotif = !!document.querySelector(
      '.user-menu:not(#ldplus-panel).ldplus-notif');
  }, true);
  notifLi.querySelector('button').addEventListener('click', () => {
    closePanel();
    closeChat();
    const menu = document.querySelector('.user-menu:not(#ldplus-panel)');
    if (bellWasNotif) {
      bellWasNotif = false;
      notifMode = false;
      // 原生 pointerdown 没关掉时（菜单还在通知模式）显式关
      if (menu?.classList.contains('ldplus-notif')) closeNativeMenu();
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
  // 其余情况交给原生 toggle（开/关）。capture 抢在 Ember 处理前。
  avatarLi.addEventListener('click', (e) => {
    if (suppressAvatarSwitch) return;
    closePanel();
    closeChat();
    const menu = document.querySelector('.user-menu:not(#ldplus-panel)');
    if (menu && menu.classList.contains('ldplus-notif')) {
      e.preventDefault();
      e.stopPropagation();
      notifMode = false;
      menu.classList.remove('ldplus-notif');
      document.getElementById('user-menu-button-profile')?.click();
    }
  }, true);
  icons.insertBefore(notifLi, avatarLi); // 顺序：发帖 搜索 聊天 通知 等级 头像
  // 等级面板（自有数据层）：数据来自加载器跨域服务（LDC/CDK/Connect）
  // + 本站 summary/leaderboard 接口，不再读 LDStatus 的 DOM。
  const panelLi = document.createElement('li');
  panelLi.className = 'header-dropdown-toggle';
  panelLi.innerHTML =
    '<button class="btn no-text btn-icon icon btn-flat" title="等级与积分" aria-label="等级与积分" type="button">' +
    '<svg class="fa d-icon svg-icon fa-width-auto svg-string" width="1em" height="1em" ' +
    'aria-hidden="true"><use href="#rocket"/></svg></button>';
  const panel = document.createElement('div');
  panel.className = 'menu-panel drop-down user-menu revamped show-avatars';
  panel.id = 'ldplus-panel';
  panel.hidden = true;
  // 挂进页眉 .panel，原生 drop-down 定位（top:100%/right:5px）才对齐按钮行
  (icons.closest('.panel') ?? document.body).append(panel);
  const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/"/g, '&quot;');
  const fmt = (n) => {
    const v = Number(String(n).replace(/,/g, ''));
    return Number.isFinite(v) ? v.toLocaleString('en-US') : esc(n);
  };

  // 数据状态：先读加载器写的缓存即时渲染，再请求新鲜数据
  let ext = null;      // 加载器回传 {ldc, connect, cdk, ts}
  let extAsked = 0;    // 上次请求时间；旧加载器不回传时据此显示提示
  let summary = null;  // /u/<u>/summary.json 的 user_summary
  let bookmarks = null; // 收藏列表（原生 user-menu-bookmarks 接口）
  let tab = 'reqs';
  try { ext = JSON.parse(localStorage.getItem('ldplus-data-cache') ?? 'null'); } catch {}
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.type === 'ldplus-data') {
      ext = e.data.payload;
      if (!panel.hidden) render();
    }
  });
  const requestExt = () => {
    extAsked = Date.now();
    window.postMessage({ type: 'ldplus-request-data' }, location.origin);
    setTimeout(() => { if (!panel.hidden) render(); }, 13000);
  };
  // trust_level 两路：preload currentUser（实机命中）+ summary 兜底
  let trustLevel = null;
  let pageLevel; // undefined=未解析，null=解析无值
  const pickLevel = (...vals) => {
    for (const v of vals) {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
      if (Number.isInteger(n) && n >= 0 && n <= 4) return n;
    }
    return null;
  };
  const levelFromPage = () => {
    if (pageLevel !== undefined) return pageLevel;
    pageLevel = null;
    try {
      const el = document.getElementById('data-preloaded');
      const pre = JSON.parse(el?.dataset?.preloaded ?? '{}');
      const cu = typeof pre.currentUser === 'string'
        ? JSON.parse(pre.currentUser) : pre.currentUser;
      pageLevel = pickLevel(cu?.trust_level, cu?.trustLevel);
    } catch {}
    return pageLevel;
  };
  let summaryAt = 0;
  const fetchSummary = async () => {
    if (summary && Date.now() - summaryAt < 5 * 60 * 1000) return;
    trustLevel ??= levelFromPage();
    try {
      const r = await fetch0(`/u/${encodeURIComponent(username)}/summary.json`,
        { credentials: 'include' });
      if (r.ok) {
        const j = await r.json();
        if (j.user_summary) {
          trustLevel ??= pickLevel(j.user?.trust_level, j.users?.[0]?.trust_level,
            j.user_summary.trust_level, j.user_summary.trustLevel);
          summary = { ...j.user_summary, trust_level: trustLevel ?? undefined };
          summaryAt = Date.now();
        }
      }
    } catch {}
    if (!panel.hidden) render();
  };
  // 收藏：照搬原生 user-menu 书签页签数据源
  // GET /u/<u>/user-menu-bookmarks -> {notifications:[提醒], bookmarks:[收藏]}
  let bookmarksAt = 0;
  const fetchBookmarks = async () => {
    if (bookmarks && Date.now() - bookmarksAt < 5 * 60 * 1000) return;
    try {
      const r = await fetch0(`/u/${encodeURIComponent(username)}/user-menu-bookmarks.json`,
        { credentials: 'include' });
      if (r.ok) {
        const j = await r.json();
        bookmarks = [
          ...(j.notifications ?? []).map((n) => ({
            title: n.fancy_title || n.data?.title, url: n.data?.bookmarkable_url,
            user: n.data?.display_username, avatar: n.acting_user_avatar_template,
          })),
          ...(j.bookmarks ?? []).map((x) => ({
            title: x.name || x.fancy_title, url: x.bookmarkable_url,
            user: x.user?.username, avatar: x.user?.avatar_template,
          })),
        ].filter((x) => x.title && x.url);
        bookmarksAt = Date.now();
      } else bookmarks = [];
    } catch { bookmarks = []; }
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
    const { partial } = reqItems();
    return { level, target, partial };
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

  const bookmarksHtml = () => {
    if (!bookmarks) return '<div class="ldplus-empty">加载中…</div>';
    if (!bookmarks.length) return '<div class="ldplus-empty">暂无收藏</div>';
    // 原生 quick-access 结构：ul>li.bookmark>a，站点 CSS 渲染行样式
    return '<ul>' + bookmarks.map((x) =>
      `<li class="bookmark"><a href="${esc(x.url)}">` +
      (x.avatar
        ? `<span class="icon-avatar"><img class="avatar" src="${esc(x.avatar.replace('{size}', '64'))}"></span>`
        : '') +
      '<div>' + (x.user ? `<span class="item-label">${esc(x.user)}</span>` : '') +
      `<span class="item-description">${esc(x.title)}</span></div></a></li>`).join('') + '</ul>';
  };

  const TABS = [
    ['reqs', '要求', 'list'], ['bookmarks', '收藏', 'bookmark'],
  ];
  const render = () => {
    const { level, target } = levelInfo();
    const avatar = document.querySelector('#current-user img.avatar')?.src ?? '';
    const sub = [
      level !== null ? (target ? `Lv${level} → Lv${target}` : `Lv${level}`) : '',
      readingText(),
    ].filter(Boolean).join(' · ');
    const body = { reqs: reqsHtml, bookmarks: bookmarksHtml }[tab]();
    const updated = ext?.ts
      ? `更新于 ${new Date(ext.ts).toTimeString().slice(0, 5)}` : '';
    // 原生 DOM 顺序：menu-tabs-container 在前、quick-access-panel 在后，
    // .panel-body-contents 是 row-reverse，页签列才落右侧、内容在左
    panel.innerHTML =
      '<div class="panel-body"><div class="panel-body-contents">' +
      '<div class="menu-tabs-container"><div class="tabs-list">' +
      TABS.map(([id, label, icon]) =>
        `<button class="btn${tab === id ? ' active' : ''}" data-tab="${id}" title="${label}" aria-label="${label}">` +
        `<svg class="fa d-icon svg-icon" width="1em" height="1em" aria-hidden="true"><use href="#${icon}"/></svg></button>`
      ).join('') +
      '</div></div>' +
      '<div class="quick-access-panel">' +
      (tab === 'bookmarks'
        // 收藏页就用原生收藏页：只有原生书签列表 + 原生 show-all 底条
        ? body +
          '<div class="panel-body-bottom"><div class="show-all">' +
          `<button class="btn" type="button" data-showall>查看全部收藏</button></div></div>`
        : '<div class="ldplus-hd">' +
          (avatar ? `<img class="avatar" width="36" height="36" src="${esc(avatar)}">` : '') +
          `<div><b>${esc(username)}</b><div class="ldplus-sub">${esc(sub)}</div></div></div>` +
          scoreRow() + body +
          `<div class="ldplus-ft"><span>${esc(updated)}</span>` +
          '<a href="https://connect.linux.do/" target="_blank" rel="noopener">信任等级规则</a></div>') +
      '</div></div></div>';
  };

  // 页签/底条点击用面板级委托（只绑一次），不随 render 重绑；
  // 先同步 render 切内容，再异步拉收藏，避免首点只高亮不切换
  panel.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-tab]');
    if (b) {
      tab = b.dataset.tab;
      render();
      if (tab === 'bookmarks') fetchBookmarks();
      return;
    }
    if (e.target.closest?.('[data-showall]')) {
      location.href = `/u/${encodeURIComponent(username)}/activity/bookmarks`;
    }
  });
  const setPanel = (open) => {
    panel.hidden = !open;
    panelLi.classList.toggle('active', open);
    if (open) {
      render();
      requestExt();
      fetchSummary();
    }
  };
  closePanel = () => { if (!panel.hidden) setPanel(false); };
  panelLi.querySelector('button').addEventListener('click', (e) => {
    e.stopPropagation();
    closeChat();
    if (!panel.hidden) { setPanel(false); return; }
    // 原生菜单靠 pointerdown 外部关闭已先关；万一还开着，显式关掉再开面板，
    // 一次点击完成切换，不出现先关后开要点的两段式。
    closeNativeMenu();
    setPanel(true);
  });
  // 照搬原生 d-close-on-click-outside：pointerdown 阶段关闭，
  // 这样点其他顶栏按钮时面板先关、按钮 click 随即开新下拉，一次完成。
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !panelLi.contains(e.target)) {
      setPanel(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // 焦点在输入框/编辑器/聊天输入里时不抢 Esc（原生语义优先）
    const t = e.target;
    if (t?.closest?.('input, textarea, [contenteditable="true"], .chat-composer, #reply-control')) return;
    closePanel();
    // 原生 Esc 只在焦点位于菜单 panel-body 内时关菜单；焦点在铃铛等
    // 顶栏按钮或页面空白时补上同等行为，经 header 服务直接关
    closeNativeMenu();
    try {
      const search = window.Discourse?.__container__?.lookup('service:search');
      if (search?.visible) { search.visible = false; search.highlightTerm = ''; }
    } catch {}
  });

  // 聊天挪移版：点顶栏聊天图标直接开原生抽屉（CSS 已把抽屉搬到顶栏下、
  // 底栏 .c-footer 改右侧竖栏），不再自写频道下拉。未读圆点在原生图标上保留。
  // 这里只做切换协调：开抽屉前关等级面板/原生菜单；点其他顶栏按钮、
  // 外部 pointerdown、Esc 关抽屉（原生关闭只是隐藏，草稿保留）。
  const chatIcon = icons.querySelector('.chat-header-icon');
  if (chatIcon) {
    const chatLi = chatIcon.closest('li') ?? chatIcon;
    const nativeChatBtn = chatIcon.matches('button,a')
      ? chatIcon : chatIcon.querySelector('button,a') ?? chatIcon;
    const drawerOpen = () => {
      if (document.documentElement.classList.contains('has-chat')) return true;
      const d = document.querySelector('.chat-drawer');
      return !!d && getComputedStyle(d).display !== 'none' &&
        d.getBoundingClientRect().width > 0;
    };
    closeChat = () => {
      if (!drawerOpen()) return;
      try {
        const ev = window.Discourse?.__container__?.lookup('service:app-events');
        if (ev) { ev.trigger('chat:toggle-close'); return; }
        throw new Error('no container');
      } catch { nativeChatBtn.click(); }
    };
    // capture 抢在原生 toggle 前：抽屉未开时先关其他下拉，一次点击切到聊天；
    // 已开时不拦截，交给原生 toggle 关闭。不 preventDefault。
    chatLi.addEventListener('click', () => {
      if (drawerOpen()) return;
      closePanel();
      closeNativeMenu();
    }, true);
    document.addEventListener('pointerdown', (e) => {
      if (drawerOpen() && !e.target.closest?.('.chat-drawer') &&
          !chatLi.contains(e.target)) closeChat();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (e.target?.closest?.('input, textarea, [contenteditable="true"], .chat-composer')) return;
      closeChat();
    });
  }
  icons.insertBefore(panelLi, avatarLi);
  headerEls = {
    postLi, notifLi, panelLi,
    closeOthers: () => {
      closePanel();
      closeChat();
      closeNativeMenu();
    },
  };
  ensureHeaderOrder();
};
