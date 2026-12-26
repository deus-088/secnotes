/* ============================================================================
   Protocol Explorer — 站内默认值
   ----------------------------------------------------------------------------
   1) 首次进入：浅色（原站浅色观感）+ 简体中文。
      主题只由读者自己在这个工具里的选择决定——手动切换过（localStorage
      已有值）就尊重它；没有值就是浅色，不再强制深色，也不从博客主题继承。
   2) 语言只留中文与英语：其它语言的分包已从站点里删除，这里把残留的旧值
      收敛到 zh / en，避免点出 404。
   3) 顶栏站名固定为中文「图解网络协议」，不随界面语言变化。
      顶栏是 JS 渲染的，所以这里盯住 DOM 再改写（只换文字，图标不动）。
      上游有一段自动 fit 逻辑会把副标题按 h1 实测宽度缩字，因此必须真的把
      文本换掉，而不是用 CSS 把 h1 字号归零（那样副标题会一起消失）。
   独立外链（同源）而不是改写 index.html 的内联脚本，这样无需维护 CSP 哈希。
   ========================================================================== */
(function () {
  var root = document.documentElement;
  var BRAND = '图解网络协议';
  var LANGS = ['zh', 'en'];

  try {
    var dark = localStorage.getItem('protocol-explorer:theme') === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';

    var lang = localStorage.getItem('protocol-explorer:lang');
    if (LANGS.indexOf(lang) < 0) {
      localStorage.setItem('protocol-explorer:lang', 'zh');
      root.lang = 'zh-CN';
    }

    var color = dark ? '#0b0c0e' : '#fdfdfe';
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].content = color;
  } catch (e) {
    /* 存储被禁用时同样兜底浅色 */
    root.dataset.theme = 'light';
  }

  function applyBrand() {
    var h1 = document.querySelector('.brand .brand-text h1');
    if (h1 && h1.textContent !== BRAND) h1.textContent = BRAND;
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      applyBrand();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', schedule);
  } else {
    schedule();
  }

  try {
    new MutationObserver(schedule).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch (e) { /* 老浏览器没有 MutationObserver 时只做首屏一次 */ }
})();
