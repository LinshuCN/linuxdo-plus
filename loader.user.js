// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      8.1.0
// @description  加载器：注入本体到页面上下文，并为本体提供跨域数据（LDC/CDK/Connect 等级要求）
// @match        https://linux.do/*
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
// ==/UserScript==

(function () {
  'use strict';

  // ---- CDK 域：只做数据桥接（同源 fetch 绕 Cloudflare），不注入本体 ----
  if (location.hostname === 'cdk.linux.do') {
    var bridge = function () {
      fetch('https://cdk.linux.do/api/v1/oauth/user-info', { credentials: 'include' })
        .then(function (r) {
          if (r.status === 401 || r.status === 403) return { error: 'auth' };
          return r.ok ? r.json() : { error: 'network' };
        })
        .catch(function () { return { error: 'network' }; })
        .then(function (res) {
          var payload;
          if (res && res.error) {
            payload = { error: res.error, ts: Date.now() };
          } else if (res && res.data) {
            // 只缓存面板需要的分数，不存领取记录等全量数据
            payload = { user: { score: res.data.score }, ts: Date.now() };
            try { GM_setValue('ldplus-cdk-cache', payload); } catch (e) {}
          } else {
            payload = { error: 'network', ts: Date.now() };
          }
          try { (unsafeWindow.parent || window.parent).postMessage({ type: 'ldplus-cdk-data', payload: payload }, 'https://linux.do'); } catch (e) {}
        });
    };
    bridge();
    window.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'ldplus-cdk-request') bridge();
    });
    return;
  }

  // ---- 本体加载（与 7.4.0 相同：缓存同步注入 + 双源取新版） ----
  var URLS = [
    'https://cdn.jsdelivr.net/gh/LinshuCN/linuxdo-plus@main/linuxdo-plus.user.js',
    'https://raw.githubusercontent.com/LinshuCN/linuxdo-plus/main/linuxdo-plus.user.js'
  ];
  var CACHE_KEY = 'linuxdo-plus-cache';
  var ran = false;
  function run(code, from) {
    try { GM_addElement('script', { textContent: code }); ran = true; console.log('[LINUX DO Plus] GM_addElement from', from); return; }
    catch (e) { console.error('[LINUX DO Plus] GM_addElement failed', e); }
    try {
      var s = document.createElement('script');
      s.textContent = code;
      (document.documentElement || document).appendChild(s);
      s.remove(); ran = true; console.log('[LINUX DO Plus] injected from', from);
    } catch (e) { console.error('[LINUX DO Plus] inject failed', e); }
  }
  var cached = null;
  try { cached = localStorage.getItem(CACHE_KEY); } catch (e) {}
  if (cached) run(cached, 'cache');
  function onCode(code) {
    if (!code) return;
    try { localStorage.setItem(CACHE_KEY, code); } catch (e) {}
    if (!ran) { run(code, 'network'); return; }
    if (cached && code !== cached) {
      var guard = 'linuxdo-plus-reloaded-' + code.length;
      try {
        if (!sessionStorage.getItem(guard)) {
          sessionStorage.setItem(guard, '1');
          location.reload();
        }
      } catch (e) {}
    }
  }
  function verOf(code) {
    var m = /@version\s+([0-9]+(?:\.[0-9]+)*)/.exec(code || '');
    return m ? m[1].split('.').map(Number) : [0];
  }
  function newer(a, b) {
    var va = verOf(a), vb = verOf(b);
    for (var i = 0; i < Math.max(va.length, vb.length); i++) {
      if ((va[i] || 0) !== (vb[i] || 0)) return (va[i] || 0) > (vb[i] || 0);
    }
    return false;
  }
  // 更新检查顺序兜底：先 API 拿 sha 拉钉版（即时且不变），成功即停；
  // 失败才并行 @main + raw。5 分钟 TTL 内不重复查（缓存本体已同步注入）。
  var CHECK_KEY = 'linuxdo-plus-checked-at';
  var lastCheck = 0;
  try { lastCheck = +localStorage.getItem(CHECK_KEY) || 0; } catch (e) {}
  function fetchBody(u) {
    return new Promise(function (resolve) {
      try {
        GM_xmlhttpRequest({
          // 时间戳查询串 + no-cache 头双重防缓存：jsDelivr @main 曾卡旧版数小时
          method: 'GET', url: u + '?t=' + Date.now(), timeout: 8000,
          headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
          onload: function (r) { resolve(r.status === 200 ? r.responseText : null); },
          onerror: function () { resolve(null); },
          ontimeout: function () { resolve(null); }
        });
      } catch (e) { resolve(null); }
    });
  }
  function checkUpdate() {
    try { localStorage.setItem(CHECK_KEY, String(Date.now())); } catch (e) {}
    gmGetJson('https://api.github.com/repos/LinshuCN/linuxdo-plus/commits/main',
      { Accept: 'application/vnd.github+json' })
      .then(function (j) {
        return j && j.sha
          ? fetchBody('https://cdn.jsdelivr.net/gh/LinshuCN/linuxdo-plus@' + j.sha + '/linuxdo-plus.user.js')
          : null;
      })
      .then(function (code) {
        if (code) { onCode(code); return null; }
        return Promise.all(URLS.map(fetchBody)).then(function (codes) {
          var best = null;
          codes.forEach(function (c) { if (c && (!best || newer(c, best))) best = c; });
          if (best) onCode(best);
        });
      });
  }
  if (!cached || Date.now() - lastCheck > 5 * 60 * 1000) checkUpdate();

  // ---- 数据服务：本体 postMessage 请求，加载器跨域拿数后回传 ----
  function gmGet(url, headers) {
    return new Promise(function (resolve) {
      try {
        GM_xmlhttpRequest({
          method: 'GET', url: url, anonymous: false, timeout: 15000,
          headers: headers || { Accept: 'application/json' },
          onload: function (r) { resolve(r); },
          onerror: function () { resolve(null); },
          ontimeout: function () { resolve(null); }
        });
      } catch (e) { resolve(null); }
    });
  }
  function gmGetJson(url, headers) {
    return gmGet(url, headers).then(function (r) {
      if (!r || r.status !== 200) return null;
      try { return JSON.parse(r.responseText); } catch (e) { return null; }
    });
  }
  // 区分登录失效（401/403）与网络错误，面板据此显示「未登录」/「未连接」
  function jsonResult(r) {
    if (!r) return { error: 'network' };
    if (r.status === 401 || r.status === 403) return { error: 'auth' };
    if (r.status !== 200) return { error: 'network' };
    try { var j = JSON.parse(r.responseText); return { data: j && j.data !== undefined ? j.data : j }; }
    catch (e) { return { error: 'network' }; }
  }
  var creditHeaders = {
    Accept: 'application/json',
    Referer: 'https://credit.linux.do/home',
    Origin: 'https://credit.linux.do'
  };

  // Connect 页面解析：信任级别要求（Lv2+ 的 12 项都在这里）
  function parseConnect(html) {
    if (!html) return null;
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var out = { level: null, target: null, items: [] };
    var h1 = doc.querySelector('h1');
    var m = h1 && h1.textContent.match(/(\d+)\s*级用户/);
    if (m) out.level = +m[1];
    var card = null;
    doc.querySelectorAll('div.card').forEach(function (div) {
      if (card) return;
      var h2 = div.querySelector(':scope > h2, h2.card-title');
      if (h2 && /信任级别\s*\d+\s*的要求/.test(h2.textContent) &&
          div.querySelector('.tl3-ring, .tl3-bar-item, .tl3-quota-card, .tl3-veto-item')) card = div;
    });
    if (!card) return out.level === null ? null : out;
    var tm = card.querySelector('h2').textContent.match(/信任级别\s*(\d+)\s*的要求/);
    if (tm) out.target = +tm[1];
    function push(name, cur, req, met) {
      if (name) out.items.push({ name: name.trim(), cur: String(cur).trim(), req: String(req).trim(), met: !!met });
    }
    card.querySelectorAll('.tl3-ring').forEach(function (el) {
      push(el.querySelector('.tl3-ring-label')?.textContent,
        el.querySelector('.tl3-ring-current')?.textContent,
        (el.querySelector('.tl3-ring-target')?.textContent || '').replace(/^[\s/]+/, ''),
        el.querySelector('.tl3-ring-circle')?.classList.contains('met'));
    });
    card.querySelectorAll('.tl3-bar-item').forEach(function (el) {
      var nums = (el.querySelector('.tl3-bar-nums')?.textContent || '').split('/');
      push(el.querySelector('.tl3-bar-label')?.textContent, nums[0], nums[1],
        el.querySelector('.tl3-bar-nums')?.classList.contains('met'));
    });
    card.querySelectorAll('.tl3-quota-card').forEach(function (el) {
      var nums = (el.querySelector('.tl3-quota-nums')?.textContent || '').split('/');
      push(el.querySelector('.tl3-quota-label')?.textContent, nums[0], nums[1],
        el.classList.contains('met'));
    });
    card.querySelectorAll('.tl3-veto-item').forEach(function (el) {
      var vals = el.querySelectorAll('.tl3-veto-value');
      var met = el.classList.contains('met');
      push(el.querySelector('.tl3-veto-label')?.textContent,
        vals.length ? vals[met ? 0 : vals.length - 1].textContent : '0', '0', met);
    });
    return out;
  }

  var cdkWaiters = [];
  window.addEventListener('message', function (e) {
    if (e.origin === 'https://cdk.linux.do' && e.data && e.data.type === 'ldplus-cdk-data') {
      cdkWaiters.splice(0).forEach(function (fn) { fn(e.data.payload); });
    }
  });
  var cdkFrame = null; // 常驻单例 iframe，重复请求复用，不再每次新建
  function fetchCdk() {
    return new Promise(function (resolve) {
      var cachedCdk = null;
      try { cachedCdk = GM_getValue('ldplus-cdk-cache', null); } catch (e) {}
      var done = false;
      var finish = function (v) {
        if (done) return;
        done = true;
        if (v && v.error === 'auth') { resolve({ error: 'auth' }); return; } // 明确未登录不拿旧缓存冒充
        if (v && v.user) { resolve({ user: { score: v.user.score } }); return; }
        // 网络失败：旧缓存 30 分钟内可用，超期不再冒充新鲜数据
        if (cachedCdk && cachedCdk.user && Date.now() - (cachedCdk.ts || 0) < 30 * 60 * 1000) {
          resolve({ user: { score: cachedCdk.user.score } });
        } else resolve({ error: 'network' });
      };
      cdkWaiters.push(finish);
      try {
        if (!cdkFrame || !cdkFrame.isConnected) {
          cdkFrame = document.createElement('iframe');
          cdkFrame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
          cdkFrame.src = 'https://cdk.linux.do/';
          cdkFrame.onload = function () {
            try { cdkFrame.contentWindow.postMessage({ type: 'ldplus-cdk-request' }, 'https://cdk.linux.do'); } catch (e) {}
          };
          (document.body || document.documentElement).appendChild(cdkFrame);
        } else {
          cdkFrame.contentWindow.postMessage({ type: 'ldplus-cdk-request' }, 'https://cdk.linux.do');
        }
      } catch (e) {}
      setTimeout(function () { finish(null); }, 12000);
    });
  }

  var fetching = null;
  var lastPayload = null; // 5 分钟 TTL：开面板用缓存
  function fetchAll() {
    if (fetching) return fetching;
    if (lastPayload && Date.now() - lastPayload.ts < 5 * 60 * 1000) {
      return Promise.resolve(lastPayload);
    }
    fetching = Promise.all([
      gmGet('https://credit.linux.do/api/v1/oauth/user-info', creditHeaders).then(jsonResult),
      gmGet('https://connect.linux.do/', { Accept: 'text/html' })
        .then(function (r) { return r && r.status === 200 ? parseConnect(r.responseText) : null; }),
      fetchCdk()
    ]).then(function (res) {
      fetching = null;
      // 瘦身：只回传/缓存面板需要的字段
      var ldc = res[0].error ? { error: res[0].error }
        : { available_balance: res[0].data && res[0].data.available_balance };
      lastPayload = { ldc: ldc, connect: res[1], cdk: res[2], ts: Date.now() };
      return lastPayload;
    });
    return fetching;
  }

  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'ldplus-request-data') return; // 沙箱 window 与页面 window 非同一对象，只能校验 origin
    fetchAll().then(function (payload) {
      try { localStorage.setItem('ldplus-data-cache', JSON.stringify(payload)); } catch (err) {}
      (unsafeWindow || window).postMessage({ type: 'ldplus-data', payload: payload }, location.origin);
    });
  });
})();
