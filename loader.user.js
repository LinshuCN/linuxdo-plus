// ==UserScript==
// @name         LINUX DO Plus
// @namespace    linshu
// @version      7.3.0
// @description  加载器：缓存版同步注入页面上下文，后台拉新版，有更新自动刷新一次
// @match        https://linux.do/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @grant        GM_addElement
// @connect      cdn.jsdelivr.net
// @connect      raw.githubusercontent.com
// ==/UserScript==

(function () {
  'use strict';
  var URLS = [
    'https://cdn.jsdelivr.net/gh/LinshuCN/linuxdo-plus@main/linuxdo-plus.user.js',
    'https://raw.githubusercontent.com/LinshuCN/linuxdo-plus/main/linuxdo-plus.user.js'
  ];
  var CACHE_KEY = 'linuxdo-plus-cache';
  var ran = false;
  function run(code, from) {
    try { GM_addElement('script', { textContent: code }); ran = true; console.log('[LINUX DO Plus] GM_addElement from', from); return; }
    catch (e) { console.error('[LINUX DO Plus] GM_addElement failed', e); }
    try { unsafeWindow.eval(code); ran = true; console.log('[LINUX DO Plus] ran in page from', from); return; }
    catch (e) { console.error('[LINUX DO Plus] page eval failed', e); }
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
  var done = false;
  function finish(code) { if (!done && code) { done = true; onCode(code); } }
  function tryUrl(i) {
    if (done || i >= URLS.length) return;
    try {
      GM_xmlhttpRequest({
        method: 'GET', url: URLS[i] + '?t=' + Date.now(), timeout: 8000,
        onload: function (r) { if (r.status === 200) finish(r.responseText); else tryUrl(i + 1); },
        onerror: function () { tryUrl(i + 1); },
        ontimeout: function () { tryUrl(i + 1); }
      });
    } catch (e) { tryUrl(i + 1); }
  }
  tryUrl(0);
})();
