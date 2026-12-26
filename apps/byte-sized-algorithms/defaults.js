(function () {
  try {
    // 语言只留中文与英语：其它语言的文案分包已从站点里删除，残留的旧值一律
    // 收敛到 zh-Hans，避免去加载已经不存在的文件。
    var lang = localStorage.getItem('algolab:lang');
    if (lang !== 'en' && lang !== 'zh-Hans') {
      localStorage.setItem('algolab:lang', 'zh-Hans');
    }

    // 主题：读者在这个工具里选过就尊重它；没有值一律浅色。
    // 不从博客的 sec-theme 继承，也不跟随系统深色。
    if (!localStorage.getItem('algolab:theme')) {
      localStorage.setItem('algolab:theme', 'light');
    }
  } catch (error) {
    // The app retains its own fallback when browser storage is unavailable.
  }
})();
