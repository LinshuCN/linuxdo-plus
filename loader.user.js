// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      8.4.4
// @description  加载器：注入本体到页面上下文，并为本体提供跨域数据（LDC/CDK/Connect 等级要求）
// @match        https://linux.do/*
// @match        https://idcflare.com/*
// @match        https://cdk.linux.do/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @grant        GM_addElement
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      api.github.com
// @connect      cdn.jsdelivr.net
// @connect      raw.githubusercontent.com
// @connect      credit.linux.do
// @connect      cdk.linux.do
// @connect      connect.linux.do
// @connect      connect.idcflare.com
// ==/UserScript==
// 加载器架构：缓存本体同步注入（document-start 不等网络）+ 后台查新版；
// 数据服务统一 gmGet，LDC/Connect 直连跨域，CDK 走同源 iframe 桥绕 Cloudflare。
(() => {
  'use strict';
  // 站点接口（与本体同构，改一处记得同步另一文件）：加站 = 表里加一行 + 头部 @match/@connect
  const SITES = { 'linux.do': {}, 'idcflare.com': {} };
  const SITE = (() => {
    const host = location.hostname;
    return { host, connectUrl: `https://connect.${host}/`,
      dataCacheKey: `ldplus-data-cache-${host}` };
  })();
  const SITE_ORIGINS = Object.keys(SITES).map((h) => `https://${h}`);
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  // ---- CDK 域：只做数据桥接（同源 fetch），不注入本体 ----
  if (location.hostname === 'cdk.linux.do') {
    const bridge = async (origin = SITE_ORIGINS[0]) => {
      let payload;
      try {
        const r = await fetch('https://cdk.linux.do/api/v1/oauth/user-info',
          { credentials: 'include' });
        if (r.status === 401 || r.status === 403) payload = { error: 'auth' };
        else if (!r.ok) payload = { error: 'network' };
        else {
          const res = await r.json();
          // 只缓存面板需要的分数，不存领取记录等全量数据
          payload = res?.data
            ? { user: { score: res.data.score } } : { error: 'network' };
          if (payload.user) {
            try { GM_setValue('ldplus-cdk-cache', { ...payload, ts: Date.now() }); } catch {}
          }
        }
      } catch { payload = { error: 'network' }; }
      try {
        (unsafeWindow.parent || window.parent).postMessage(
          { type: 'ldplus-cdk-data', payload: { ...payload, ts: Date.now() } },
          origin);
      } catch {}
    };
    bridge();
    window.addEventListener('message', (e) => {
      if (e.data?.type === 'ldplus-cdk-request' &&
          SITE_ORIGINS.includes(e.origin)) {
        bridge(e.origin);
      }
    });
    return;
  }
  // ---- 统一跨域请求 ----------
  const gmGet = (url, headers, timeout = 15000) => new Promise((resolve) => {
    try {
      GM_xmlhttpRequest({
        method: 'GET', url, anonymous: false, timeout,
        headers: headers || { Accept: 'application/json' },
        onload: resolve, onerror: () => resolve(null),
        ontimeout: () => resolve(null),
      });
    } catch { resolve(null); }
  });
  const gmJson = async (url, headers) => {
    const r = await gmGet(url, headers);
    if (r?.status !== 200) return null;
    try { return JSON.parse(r.responseText); } catch { return null; }
  };
  // 区分登录失效（401/403）与网络错误，面板据此显示「未登录」/「未连接」
  const jsonResult = (r) => {
    if (!r || (r.status !== 200 && r.status !== 401 && r.status !== 403)) {
      return { error: 'network' };
    }
    if (r.status !== 200) return { error: 'auth' };
    try {
      const j = JSON.parse(r.responseText);
      return { data: j?.data !== undefined ? j.data : j };
    } catch { return { error: 'network' }; }
  };
  // ---- 本体加载：缓存同步注入 + 双源取新版 ----------
  const BODY_URLS = [
    'https://cdn.jsdelivr.net/gh/LinshuCN/linuxdo-plus@main/linuxdo-plus.user.js',
    'https://raw.githubusercontent.com/LinshuCN/linuxdo-plus/main/linuxdo-plus.user.js',
  ];
  const CACHE_KEY = 'linuxdo-plus-cache';
  let ran = false;
  const run = (code) => {
    try { GM_addElement('script', { textContent: code }); ran = true; return; }
    catch (e) { console.error('[LINUX DO Plus] GM_addElement failed', e); }
    try {
      const s = document.createElement('script');
      s.textContent = code;
      (document.documentElement || document).appendChild(s);
      s.remove();
      ran = true;
    } catch (e) { console.error('[LINUX DO Plus] inject failed', e); }
  };
  const cached = store.get(CACHE_KEY);
  if (cached) run(cached);
  const onCode = (code) => {
    if (!code) return;
    store.set(CACHE_KEY, code);
    if (!ran) { run(code); return; }
    if (cached && code !== cached) {
      const guard = 'linuxdo-plus-reloaded-' + code.length;
      try {
        if (!sessionStorage.getItem(guard)) {
          sessionStorage.setItem(guard, '1');
          location.reload();
        }
      } catch {}
    }
  };
  const versionOf = (code) =>
    (/@version\s+([0-9]+(?:\.[0-9]+)*)/.exec(code || '')?.[1] ?? '0')
      .split('.').map(Number);
  const newer = (a, b) => {
    const [va, vb] = [versionOf(a), versionOf(b)];
    for (let i = 0; i < Math.max(va.length, vb.length); i++) {
      if ((va[i] || 0) !== (vb[i] || 0)) return (va[i] || 0) > (vb[i] || 0);
    }
    return false;
  };
  const fetchBody = async (u) => {
    const r = await gmGet(u + '?t=' + Date.now(),
      { 'Cache-Control': 'no-cache', Pragma: 'no-cache' }, 8000);
    return r?.status === 200 ? r.responseText : null;
  };
  // 更新检查：先 API 拿 sha 拉钉版（即时且不变），成功即停；失败才并行
  // @main + raw 取新版（jsDelivr @main 缓存曾滞后整版）。5 分钟 TTL。
  const checkUpdate = async () => {
    store.set('linuxdo-plus-checked-at', String(Date.now()));
    const j = await gmJson(
      'https://api.github.com/repos/LinshuCN/linuxdo-plus/commits/main',
      { Accept: 'application/vnd.github+json' });
    const pinned = j?.sha && await fetchBody(
      `https://cdn.jsdelivr.net/gh/LinshuCN/linuxdo-plus@${j.sha}/linuxdo-plus.user.js`);
    if (pinned) { onCode(pinned); return; }
    const codes = await Promise.all(BODY_URLS.map(fetchBody));
    const best = codes.filter(Boolean)
      .reduce((a, c) => (!a || newer(c, a) ? c : a), null);
    if (best) onCode(best);
  };
  const lastCheck = +store.get('linuxdo-plus-checked-at') || 0;
  if (!cached || Date.now() - lastCheck > 5 * 60 * 1000) checkUpdate();
  // ---- Connect 解析：信任级别要求（Lv2+ 的 12 项都在这里） ----------
  // 四类卡片表格化：[选择器, 取值函数]，统一 push {name,cur,req,met}
  const text = (root, sel) => root.querySelector(sel)?.textContent;
  const pair = (s) => (s || '').split('/');
  const CONNECT_CARDS = [
    ['.tl3-ring', (n) => [
      text(n, '.tl3-ring-label'), text(n, '.tl3-ring-current'),
      (text(n, '.tl3-ring-target') || '').replace(/^[\s/]+/, ''),
      n.querySelector('.tl3-ring-circle')?.classList.contains('met')]],
    ['.tl3-bar-item', (n) => [
      text(n, '.tl3-bar-label'), ...pair(text(n, '.tl3-bar-nums')),
      n.querySelector('.tl3-bar-nums')?.classList.contains('met')]],
    ['.tl3-quota-card', (n) => [
      text(n, '.tl3-quota-label'), ...pair(text(n, '.tl3-quota-nums')),
      n.classList.contains('met')]],
    ['.tl3-veto-item', (n) => {
      const vals = n.querySelectorAll('.tl3-veto-value');
      const met = n.classList.contains('met');
      return [text(n, '.tl3-veto-label'),
        vals.length ? vals[met ? 0 : vals.length - 1].textContent : '0',
        '0', met];
    }],
  ];
  const parseConnect = (html) => {
    if (!html) return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = { level: null, target: null, items: [] };
    const m = doc.querySelector('h1')?.textContent.match(/(\d+)\s*级用户/);
    if (m) out.level = +m[1];
    const card = [...doc.querySelectorAll('div.card')].find((div) => {
      const h2 = div.querySelector(':scope > h2, h2.card-title');
      return h2 && /信任级别\s*\d+\s*的要求/.test(h2.textContent) &&
        div.querySelector('.tl3-ring, .tl3-bar-item, .tl3-quota-card, .tl3-veto-item');
    });
    if (!card) return out.level === null ? null : out;
    const tm = card.querySelector('h2').textContent
      .match(/信任级别\s*(\d+)\s*的要求/);
    if (tm) out.target = +tm[1];
    for (const [sel, pick] of CONNECT_CARDS) {
      card.querySelectorAll(sel).forEach((node) => {
        const [name, cur, req, met] = pick(node);
        if (name) {
          out.items.push({
            name: name.trim(), cur: String(cur).trim(),
            req: String(req).trim(), met: !!met,
          });
        }
      });
    }
    return out;
  };
  // ---- CDK 数据：常驻单例 iframe 桥 + 等待者队列 ----------
  const cdkWaiters = [];
  let cdkFrame = null;
  window.addEventListener('message', (e) => {
    if (e.origin === 'https://cdk.linux.do' &&
        e.data?.type === 'ldplus-cdk-data') {
      cdkWaiters.splice(0).forEach((fn) => fn(e.data.payload));
    }
  });
  const fetchCdk = () => new Promise((resolve) => {
    let cachedCdk = null;
    try { cachedCdk = GM_getValue('ldplus-cdk-cache', null); } catch {}
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      const i = cdkWaiters.indexOf(finish);
      if (i >= 0) cdkWaiters.splice(i, 1);
      if (v?.error === 'auth') resolve({ error: 'auth' }); // 未登录不拿旧缓存冒充
      else if (v?.user) resolve({ user: { score: v.user.score } });
      // 网络失败：旧缓存 30 分钟内可用，超期不再冒充新鲜数据
      else if (cachedCdk?.user &&
          Date.now() - (cachedCdk.ts || 0) < 30 * 60 * 1000) {
        resolve({ user: { score: cachedCdk.user.score } });
      } else resolve({ error: 'network' });
    };
    cdkWaiters.push(finish);
    try {
      const ask = () => cdkFrame.contentWindow
        .postMessage({ type: 'ldplus-cdk-request' }, 'https://cdk.linux.do');
      if (!cdkFrame?.isConnected) {
        cdkFrame = document.createElement('iframe');
        cdkFrame.style.cssText =
          'position:fixed;width:0;height:0;border:0;visibility:hidden';
        cdkFrame.src = 'https://cdk.linux.do/';
        cdkFrame.onload = () => { try { ask(); } catch {} };
        (document.body || document.documentElement).appendChild(cdkFrame);
      } else ask();
    } catch {}
    setTimeout(() => finish(null), 12000);
  });
  // ---- 数据服务：本体 postMessage 请求，跨域拿数后回传（5 分钟 TTL） ----------
  let fetching = null;
  let lastPayload = null;
  const fetchAll = () => {
    if (fetching) return fetching;
    if (lastPayload && Date.now() - lastPayload.ts < 5 * 60 * 1000) {
      return Promise.resolve(lastPayload);
    }
    fetching = Promise.all([
      gmGet('https://credit.linux.do/api/v1/oauth/user-info', {
        Accept: 'application/json',
        Referer: 'https://credit.linux.do/home',
        Origin: 'https://credit.linux.do',
      }).then(jsonResult),
      gmGet(SITE.connectUrl, { Accept: 'text/html' })
        .then((r) => (r?.status === 200 ? parseConnect(r.responseText) : null)),
      fetchCdk(),
    ]).then(([ldcRes, connect, cdk]) => {
      fetching = null;
      // 瘦身：只回传/缓存面板需要的字段
      const ldc = ldcRes.error ? { error: ldcRes.error }
        : { available_balance: ldcRes.data?.available_balance };
      lastPayload = { site: SITE.host, ldc, connect, cdk, ts: Date.now() };
      return lastPayload;
    });
    return fetching;
  };
  // 数据服务双站注册：Connect 按当前站分流（connect.<本站>），LDC/CDK 同账号；cdk 域已在上方 return
  window.addEventListener('message', (e) => {
    // 沙箱 window 与页面 window 非同一对象，只能校验 origin
    if (e.origin !== location.origin ||
        e.data?.type !== 'ldplus-request-data') return;
    fetchAll().then((payload) => {
      store.set(SITE.dataCacheKey, JSON.stringify(payload));
      (unsafeWindow || window).postMessage(
        { type: 'ldplus-data', payload }, location.origin);
    });
  });
})();
