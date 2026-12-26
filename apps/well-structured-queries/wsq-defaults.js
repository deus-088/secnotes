/* 本地镜像新增：
   1) 首次访问默认简体中文 + 深色；已经手动选过的读者不受影响
      （vsql:lang / vsql:theme 一旦存在就不再改写；值按上游格式 JSON 字符串写入）。
   2) 语言只留中文与英语：其它语言的文案分包已从站点里删除，残留的旧值一律
      收敛到 zh-Hans，避免去加载已经不存在的文件。 */
(function () {
  var ALLOWED = ['en', 'zh-Hans'];
  try {
    var lang = null;
    try {
      lang = JSON.parse(localStorage.getItem('vsql:lang'));
    } catch (e) { /* 旧值不是合法 JSON */ }
    if (ALLOWED.indexOf(lang) < 0) {
      localStorage.setItem('vsql:lang', JSON.stringify('zh-Hans'));
    }
    if (localStorage.getItem('vsql:theme') === null) {
      localStorage.setItem('vsql:theme', JSON.stringify('dark'));
    }
  } catch (e) {}
})();
