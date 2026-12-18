// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      6.3.6
// @description  LINUX DO 增强：侧边栏只留自定义版块并可拖动排序；顶栏发帖/通知/书签/LDStatus 原生化呈现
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
            #ldsp-panel{display:none!important}
            #ldsp-menu .quick-access-panel{display:block}
            #ldsp-menu ul{height:auto!important;flex:none!important}
            #ldsp-menu .nav-pills{display:flex!important;flex-direction:row!important;width:100%;box-sizing:border-box;margin:0}
            #ldsp-menu .nav-pills li{flex:1 1 0;min-width:0;width:25%}
            #ldsp-menu .nav-pills a{justify-content:center;text-align:center;padding:.5em .2em;white-space:nowrap}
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
  notifLi.querySelector('button').addEventListener('click', () => {
    notifMode = true;
    document.getElementById('toggle-current-user')?.click();
  });
  icons.insertBefore(notifLi, icons.querySelector('.chat-header-icon') ?? avatarLi);
  // LDStatus 原生化：原面板彻底隐藏，只读它的数据，
  // 用头像下拉栏的原生结构（menu-panel + quick-access-profile 列表）重新渲染。
  const ldspLi = document.createElement('li');
  ldspLi.className = 'header-dropdown-toggle';
  ldspLi.innerHTML =
    '<button class="btn no-text btn-icon icon btn-flat" title="LDStatus" aria-label="LDStatus" type="button">' +
    '<svg class="fa d-icon svg-icon fa-width-auto svg-string" width="1em" height="1em" ' +
    'aria-hidden="true"><use href="#chart-line"/></svg></button>';
  const ldspMenu = document.createElement('div');
  ldspMenu.className = 'user-menu revamped menu-panel drop-down';
  ldspMenu.id = 'ldsp-menu';
  ldspMenu.hidden = true;
  ldspMenu.style.cssText =
    'position:fixed;top:calc(var(--header-offset,4rem) + .5rem);right:.5rem;' +
    'width:360px;max-width:calc(100vw - 1rem);' +
    'max-height:calc(100dvh - var(--header-offset,4rem) - 1rem);' +
    'overflow-y:auto;z-index:1000;background:var(--secondary);color:var(--primary)';
  document.body.append(ldspMenu);
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const renderLdsp = () => {
    const panel = document.getElementById('ldsp-panel');
    const wrap = (inner) =>
      '<div class="panel-body"><div class="panel-body-contents">' +
      '<div class="quick-access-panel" id="quick-access-profile">' + inner +
      '</div></div></div>';
    if (!panel) {
      ldspMenu.innerHTML = wrap(
        '<ul class="user-menu-button-profile"><li><a>' +
        '<span class="item-label">LDStatus 未运行</span></a></li></ul>');
      return;
    }
    const txt = (sel) => panel.querySelector(sel)?.textContent.trim() ?? '';
    const avatar = panel.querySelector('img.ldsp-avatar')?.src ?? '';
    const name = txt('.ldsp-user-display-name') || username;
    const handle = txt('.ldsp-user-handle');
    const reading = txt('.ldsp-user-reading-time');
    const level = txt('.ldsp-ring-lvl');
    const ring = txt('.ldsp-ring-val');
    const tabs = [...panel.querySelectorAll('button.ldsp-tab')];
    const section = panel.querySelector('.ldsp-section.active') ?? panel;
    const items = [...section.querySelectorAll('.ldsp-item')];
    const updated = txt('.ldsp-footer-update');
    const learn = panel.querySelector('a.ldsp-learn-trust-link');

    // 用户行：头像 + 名字/等级一行，阅读时长一行，不截断
    let html =
      '<ul class="user-menu-button-profile"><li><a style="align-items:center">' +
      (avatar ? `<img class="avatar" width="40" height="40" src="${avatar}">` : '') +
      '<span class="item-label" style="white-space:normal;line-height:1.4">' +
      `<strong>${esc(name)}</strong>` +
      (handle && handle !== name ? ` <span style="color:var(--primary-medium)">${esc(handle)}</span>` : '') +
      (level || ring
        ? `<br>${esc(level)}${ring ? ` · 完成度 ${esc(ring)}` : ''}` : '') +
      (reading ? `<br><span style="color:var(--primary-medium)">${esc(reading)}</span>` : '') +
      '</span></a></li></ul>';

    // 页签：Discourse 原生 nav-pills
    if (tabs.length) {
      html += '<ul class="nav nav-pills" style="margin:.5em 0">' +
        tabs.map((t, i) =>
          `<li><a data-ldsp-tab="${i}" class="${t.classList.contains('active') ? 'active' : ''}">` +
          `${esc(t.querySelector('.ldsp-tab-label')?.textContent.trim() ?? t.textContent.trim())}</a></li>`
        ).join('') + '</ul>';
    }

    if (items.length) {
      // 要求行：左状态图标+名称，右当前/要求，下方原生色进度条
      html += '<ul class="user-menu-button-profile">' + items.map((it) => {
        const n = it.querySelector('.ldsp-item-name')?.textContent.trim() ?? '';
        const cur = it.querySelector('.ldsp-item-cur')?.textContent.trim() ?? '';
        const req = it.querySelector('.ldsp-item-req')?.textContent.trim() ?? '';
        const val = cur && req ? `${cur} / ${req}` : cur || req;
        const done = it.classList.contains('ok');
        const pct = done ? 100
          : Math.min(100, Math.round((parseFloat(cur) / parseFloat(req)) * 100) || 0);
        const fill = pct + '%';
        return '<li><a style="flex-wrap:wrap;row-gap:.35em">' +
          `<svg class="fa d-icon svg-icon fa-width-auto svg-string" width="1em" height="1em" ` +
          `aria-hidden="true" style="color:var(--${done ? 'success' : 'danger'})">` +
          `<use href="#${done ? 'check' : 'xmark'}"/></svg>` +
          `<span class="item-label">${esc(n)}</span>` +
          `<span style="margin-left:auto;font-variant-numeric:tabular-nums">${esc(val)}</span>` +
          '<span style="flex-basis:100%;height:4px;border-radius:2px;' +
          'background:var(--primary-low)">' +
          `<span style="display:block;height:100%;border-radius:2px;width:${esc(fill)};` +
          `background:var(--${done ? 'success' : 'tertiary'})"></span></span>` +
          '</a></li>';
      }).join('') + '</ul>';
    } else {
      // 趋势/排行/我的：当前页签的文本逐行呈现，可换行不截断
      const lines = section.innerText.split('\n').map((t) => t.trim()).filter(Boolean);
      html += '<ul class="user-menu-button-profile">' +
        (lines.length
          ? lines.map((t) =>
              `<li><a><span class="item-label" style="white-space:normal">${esc(t)}</span></a></li>`).join('')
          : '<li><a><span class="item-label">加载中…</span></a></li>') +
        '</ul>';
    }

    if (learn || updated) {
      html += '<ul class="user-menu-button-profile"><li><a ' +
        (learn ? `href="${esc(learn.href)}" target="_blank" rel="noopener"` : '') +
        '><span class="item-label" style="white-space:normal;color:var(--primary-medium)">' +
        `${esc(learn?.textContent.trim() ?? '')}${updated ? `　${esc(updated)}` : ''}` +
        '</span></a></li></ul>';
    }
    ldspMenu.innerHTML = wrap(html);
    ldspMenu.querySelectorAll('[data-ldsp-tab]').forEach((a) => {
      a.addEventListener('click', () => {
        panel.querySelectorAll('button.ldsp-tab')[+a.dataset.ldspTab]?.click();
        setTimeout(renderLdsp, 400);
        setTimeout(renderLdsp, 1200);
      });
    });
  };
  ldspLi.querySelector('button').addEventListener('click', () => {
    const panel = document.getElementById('ldsp-panel');
    if (panel && !panel.querySelector('.ldsp-item')) {
      document.getElementById('ldsp-toggle')?.click(); // 触发它加载数据（面板本身隐藏）
    }
    ldspMenu.hidden = !ldspMenu.hidden;
    if (!ldspMenu.hidden) {
      renderLdsp();
      setTimeout(renderLdsp, 600);
      setTimeout(renderLdsp, 1500);
    }
  });
  document.addEventListener('click', (e) => {
    if (!ldspMenu.hidden && !ldspMenu.contains(e.target) && !ldspLi.contains(e.target)) {
      ldspMenu.hidden = true;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ldspMenu.hidden = true;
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
