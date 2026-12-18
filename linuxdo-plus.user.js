// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      7.5.14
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
          [data-section-name=chat],[data-section-name^=chat-]),
      /* 侧栏底部原生面板切换钮（论坛/聊天面板切换）不是分区，
         上面的分区规则藏不住它，一直漏在侧栏下方，一并藏 */
      .sidebar__panel-switch-buttons,.sidebar__panel-switch-button,
      /* 只隐藏头像模式的页签列；通知模式(ldplus-notif)必须显示原生页签列。
         注意 :not(#id) 特异性高，隐藏规则须带 :not(.ldplus-notif) 才不误伤通知 */
      .d-header .user-menu:not(#ldplus-panel):not(.ldplus-notif) .menu-tabs-container
        {display:none!important}
      .d-header .user-menu:not(#ldplus-panel).ldplus-notif .menu-tabs-container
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
      /* 聊天窗原生化：不移 Ember 组件 DOM（重渲染会搬回/销毁节点），
         改由 JS 给抽屉挂原生结构类（user-menu revamped + menu-tabs-container
         tabs-list + btn/badge-notification），外壳与页签列由站点 CSS 渲染。
         这里只剩不得不写的：定位、内联尺寸封顶、布局方向、用户删改项。 */
      .chat-drawer-outlet-container{top:var(--header-offset,4rem)!important;
        bottom:auto!important;left:auto!important;right:0!important;
        width:auto!important;z-index:999!important}
      /* 宽高是组件内联 style（拖拽尺寸），只能 !important 封顶；
         尺寸照原生通知下拉（menu-panel.scss）：宽 = quick-access 320
         + 页签列 44（钮 padding .375em + 图标 padding .5em + 图标 1em）
         + menu-panel 边框 2 = 366；高原生无固定值、内容撑高、上限
         .menu-panel.drop-down 的 max-height:calc(100dvh - header-offset
         - 1em)，通知多时即顶到上限，聊天窗固定取该上限同高；
         右距原生 .user-menu.revamped 的 right:0（覆盖 drop-down 的 5px） */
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
      /* 底栏改右侧页签列：grid 只定方向，列内规格全靠原生 tabs-list 类。
         列号写死（内容 1 列、页签 2 列）+ direction:ltr：原生 tabs-list
         靠 row-reverse 把 DOM 在前的页签翻到右边，我们挂类后若只靠
         grid-area 命名区，方向/自动放置一变页签就会跑到左边。 */
      .chat-drawer .c-drawer-routes:has(> .c-footer){display:grid!important;
        direction:ltr;
        grid-template:"nav nav" auto "content rail" 1fr / 1fr auto;height:100%}
      .chat-drawer .c-drawer-routes:has(> .c-footer) > .c-navbar-container{grid-area:nav;grid-column:1/-1}
      .chat-drawer .c-drawer-routes:has(> .c-footer) > .chat-drawer-content{grid-area:content;grid-column:1;min-width:0}
      .chat-drawer .c-drawer-routes:has(> .c-footer) > :not(.c-footer):not(.c-navbar-container){grid-column:1;min-width:0}
      /* c-footer 原生横排分布（space-between/flex-grow/height:100%/大图标），
         竖排后只压方向与分布，钮/图标/角标规格由 tabs-list 类渲染；
         分隔线落在列左侧（原生 quick-access 的 border-right 同值） */
      .chat-drawer .c-footer{grid-area:rail;grid-column:2;order:2;flex-direction:column;
        justify-content:flex-start!important;gap:0;padding:0;position:static;
        border-top:none;border-left:1px solid var(--content-border-color)}
      .chat-drawer .c-footer .c-footer__item{flex:0 0 auto!important;height:auto!important}
      .chat-drawer .c-footer .c-footer__item .d-icon{font-size:1em}
      .chat-drawer .c-footer .c-footer__item .d-button-label{display:none}
      .chat-drawer .c-footer .c-unread-indicator{left:auto;margin-left:0}
      /* 用户删改项：列表顶部横条、频道/私信标题行、最小化/最大化/关闭、
         拖拽手柄；会话头部左返回头像、右钮靠右是原生布局，不写规则 */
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
      .ldplus-logo{display:flex;align-items:center;gap:.5rem}
      .ldplus-logo picture{flex:none;line-height:0}
      .d-header .ldplus-logo #site-logo{display:block;flex:none;max-width:none;margin:0;
        height:var(--d-logo-height);width:var(--d-logo-height);
        object-fit:cover;object-position:left center}
      .ldplus-logo span{font-size:1.65rem;line-height:1;font-weight:700;color:var(--primary);white-space:nowrap}
      .ldplus-handle{flex:none;padding:0 6px 0 2px;opacity:.45;user-select:none;
        display:flex;align-items:center}
      .ldplus-handle:hover{opacity:1}
      .sidebar-section-header-wrapper .sidebar-section-header-caret{
        cursor:pointer;flex:none;padding:0 4px;display:flex;align-items:center}
      /* 展开分区内链接相对标题缩进一档：原生行内边距变量 + .75rem，
         只加在链接行左侧内边距上，悬停背景仍整行铺满不裁，标题行不动 */
      .sidebar-custom-sections .sidebar-section-link{
        padding-inline-start:calc(var(--d-sidebar-row-horizontal-padding,.5rem) + .75rem)}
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
  decorateChat();
  // logo：原生是单张宽图（图标+文字），保留 picture/img（明暗/小图切换
  // 归站点管），CSS 方裁只露左侧图标再加放大文字；裁切选择器须压过
  // 原生 .d-header #site-logo，否则宽图整张露出与自加文字重复。
  const logo = document.getElementById('site-logo');
  if (logo && !logo.closest('.ldplus-logo')) {
    const pic = logo.closest('picture') ?? logo;
    const wrap = document.createElement('span');
    wrap.className = 'ldplus-logo';
    const text = document.createElement('span');
    text.textContent = 'LINUX DO';
    pic.replaceWith(wrap);
    wrap.append(pic, text);
  }
  const menu = document.querySelector('.d-header .user-menu:not(#ldplus-panel)');
  headerEls?.notifLi.classList.toggle('active',
    !!menu?.classList.contains('ldplus-notif'));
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

// 聊天窗挂原生结构类：外壳/页签列交给站点 CSS，不逐项抄参数。
// 只加类不移节点，Ember 重渲染换节点后由观察器再挂。
let chatObserved = null;
const decorateChat = () => {
  const outlet = document.querySelector('.chat-drawer-outlet-container');
  if (!outlet) return;
  if (chatObserved !== outlet) {
    chatObserved = outlet;
    // attributes 盯 class：切页签时 Ember 只改 --active 类名，
    // 要靠它把 .active 同步过去（同步本身不再产生类名变化，不会自循环）
    new MutationObserver(scheduleSetup).observe(outlet,
      { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  outlet.querySelector('.chat-drawer-container')
    ?.classList.add('user-menu', 'revamped', 'show-avatars');
  const footer = outlet.querySelector('.c-footer');
  footer?.classList.add('menu-tabs-container', 'tabs-list');
  // 页签项挂原生 menu-tab 全套类（btn btn-flat btn-icon no-text
  // user-menu-tab，menu-tab.gjs），选中态 --active 同步成原生 .active：
  // tabs-list 的选中图标底色、未选中悬停（:not(.active):hover 图标
  // --d-hover、钮背景 none）全由站点 CSS 渲染；选中悬停时 :not(.active)
  // 不命中，btn-flat 的 hover 背景（--d-hover）落在钮上，正是原生那圈
  // 比选中图标块大一圈的预选框。只挂 btn 时选中项也被 :not(.active)
  // 命中，钮背景被压成 none，那圈就没了。另须摘掉底栏自带的
  // btn-transparent：其 hover 背景为 transparent 且在 buttons.scss 中
  // 定义于 btn-flat 之后，同特异性后定义胜出，会把预选框压没；
  // 换成原生页签的 btn-flat 变体即与通知页签完全同构。
  footer?.querySelectorAll('.c-footer__item').forEach((el) => {
    el.classList.remove('btn-transparent');
    el.classList.add('btn', 'btn-flat', 'btn-icon', 'no-text', 'user-menu-tab');
    el.classList.toggle('active', el.classList.contains('--active'));
  });
  footer?.querySelectorAll('.c-unread-indicator')
    .forEach((el) => el.classList.add('badge-notification'));
};

// ---- 顶栏与头像小窗 ----
// 头像小窗保留：点头像打开直接是个人资料页，右侧标签竖列隐藏。
// 顶栏加铃铛（打开原生小窗并显示标签竖列，各种通知都在里面），
// 顺序：发帖 搜索 聊天 通知 等级 头像（沟通类相邻、等级贴头像）。收藏在等级面板侧栏。
let username = null;
// 服务查找两路：window.Discourse 是 application instance（inject-objects），
// lookup 在 instance 与 __container__ 上都可能有，逐个试，拿不到才兜底
const svc = (name) => {
  try { return window.Discourse?.lookup?.(name) ??
    window.Discourse?.__container__?.lookup(name); } catch { return null; }
};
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
        const search = svc('service:search');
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
    const menu = document.querySelector('.d-header .user-menu:not(#ldplus-panel)');
    if (!menu) return;
    notifMode = false;
    const fallbackClick = () => {
      suppressAvatarSwitch = true;
      document.getElementById('toggle-current-user')?.click();
      suppressAvatarSwitch = false;
    };
    try {
      const header = svc('service:header');
      if (!header) throw new Error('no container');
      header.userVisible = false;
      // 置 false 后菜单节点应被 Ember 移除；还在就说明服务状态与
      // 渲染脱节（实机 Esc 关不掉），兜底合成点头像 toggle 关。
      setTimeout(() => { if (menu.isConnected) fallbackClick(); }, 80);
    } catch { fallbackClick(); }
  };
  notifLi.addEventListener('pointerdown', () => {
    bellWasNotif = !!document.querySelector(
      '.d-header .user-menu:not(#ldplus-panel).ldplus-notif');
  }, true);
  notifLi.querySelector('button').addEventListener('click', () => {
    closePanel();
    closeChat();
    const menu = document.querySelector('.d-header .user-menu:not(#ldplus-panel)');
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
    const menu = document.querySelector('.d-header .user-menu:not(#ldplus-panel)');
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
    'aria-hidden="true"><use href="#star"/></svg></button>';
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
        `<button class="btn btn-flat btn-icon no-text user-menu-tab${tab === id ? ' active' : ''}" data-tab="${id}" title="${label}" aria-label="${label}">` +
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
  // capture 阶段监听：冒泡阶段会被站点键盘快捷键等 handler
  // stopPropagation 截断，实机表现为 Esc 关不掉通知。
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
      const search = svc('service:search');
      if (search?.visible) { search.visible = false; search.highlightTerm = ''; }
    } catch {}
  }, true);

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
        const ev = svc('service:app-events');
        if (ev) { ev.trigger('chat:toggle-close'); return; }
        throw new Error('no container');
      } catch { nativeChatBtn.click(); }
    };
    // 同铃铛 toggle 竞态：抽屉开着时 pointerdown 可能已被原生外部关闭
    // 关掉，click 再按「未开」走原生 toggle 就重开了，表现为点图标关不掉。
    // pointerdown capture 先记状态，click 据此判定：原本开着就拦下原生
    // toggle 并确保关闭；原本没开才关其他下拉、放行原生打开。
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
        closeChat();
        return;
      }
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
