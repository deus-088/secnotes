/* 本地镜像新增：
   1) 首次进入用深色（对齐算法实验室的黑底）。上游 index.html 的内联脚本读
      localStorage 的 wks:scheme（JSON 字符串）决定是否加 data-theme="dark"；
      本文件在它之前执行，只补一个默认值。读者自己切过主题就尊重其选择。
   2) 语言只留中文与英语。其它语言的数据文件已从站点里删除，所以这里把残留
      的旧值（以及 ?lang= 参数）收敛到 zh-Hans，避免去加载已经不存在的分包。 */
(function () {
  var ALLOWED = ['en', 'zh-Hans'];
  var FALLBACK = 'zh-Hans';

  try {
    if (localStorage.getItem('wks:scheme') === null) {
      localStorage.setItem('wks:scheme', JSON.stringify('dark'));
    }

    var lang = null;
    try {
      lang = JSON.parse(localStorage.getItem('wks:lang'));
    } catch (e) { /* 旧值不是合法 JSON，按没有处理 */ }
    if (ALLOWED.indexOf(lang) < 0) {
      localStorage.setItem('wks:lang', JSON.stringify(FALLBACK));
    }
  } catch (e) { /* 存储被禁用时交给上游自己的兜底 */ }

  /* ?lang=xx 会覆盖本地值；不在白名单里就把它摘掉 */
  try {
    var params = new URLSearchParams(location.search);
    var asked = params.get('lang');
    if (asked && ALLOWED.indexOf(asked) < 0) {
      params.delete('lang');
      var qs = params.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    }
  } catch (e) { /* ignore */ }
})();
