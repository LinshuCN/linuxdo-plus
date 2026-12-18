// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      7.1.0
// @description  加载器：同步跑缓存版保证时机，后台拉 GitHub 新版，有更新自动刷新一次
// @match        https://linux.do/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// ==/UserScript==

(function () {
  'use strict';
  var URL = 'https://raw.githubusercontent.com/LinshuCN/linuxdo-plus/main/linuxdo-plus.user.js';
  var CACHE_KEY = 'linuxdo-plus-cache';
  var ran = false;
  function run(code, from) {
    try { (0, eval)(code); ran = true; console.log('[LINUX DO Plus] ran from', from); }
    catch (e) { console.error('[LINUX DO Plus] eval failed', from, e); }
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
          console.log('[LINUX DO Plus] new version, reloading');
          location.reload();
        }
      } catch (e) {}
    }
  }
  var done = false;
  function finish(code) { if (!done) { done = true; onCode(code); } }
  try {
    GM_xmlhttpRequest({
      method: 'GET', url: URL + '?t=' + Date.now(), timeout: 8000,
      onload: function (r) { if (r.status === 200) finish(r.responseText); else plainFetch(); },
      onerror: plainFetch, ontimeout: plainFetch
    });
  } catch (e) { plainFetch(); }
  function plainFetch() {
    if (done) return;
    fetch(URL + '?t=' + Date.now()).then(function (r) { return r.text(); }).then(finish)
      .catch(function (e) { console.error('[LINUX DO Plus] fetch failed', e); });
  }
})();
