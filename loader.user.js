// ==UserScript==
// @name         LINUX DO 侧边栏拖动排序 + 只留自定义
// @namespace    linshu
// @version      7.0.0
// @description  加载器：每次打开 LINUX DO 从 GitHub 拉最新代码执行，刷新即新版
// @match        https://linux.do/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// ==/UserScript==

(function () {
  'use strict';
  var URL = 'https://raw.githubusercontent.com/LinshuCN/linuxdo-plus/main/linuxdo-plus.user.js';
  var CACHE_KEY = 'linuxdo-plus-cache';
  function run(code) { (0, eval)(code); }
  function fallback() {
    try { var c = localStorage.getItem(CACHE_KEY); if (c) run(c); } catch (e) {}
  }
  GM_xmlhttpRequest({
    method: 'GET',
    url: URL + '?t=' + Date.now(),
    timeout: 8000,
    onload: function (r) {
      if (r.status === 200 && r.responseText) {
        try { localStorage.setItem(CACHE_KEY, r.responseText); } catch (e) {}
        run(r.responseText);
      } else fallback();
    },
    onerror: fallback,
    ontimeout: fallback
  });
})();
