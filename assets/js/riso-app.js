/* ==========================================================================
   Deus's Blog — Riso 独立前端业务脚本
   数据契约：window.SEC_BLOG（data/notes.js） + window.SEC_NOTICE（data/notice.js）
   渲染器：  window.SecRender（assets/js/render.js，主站/后台/导出共用）
   兼容：    file:// 直接双击打开 与 http(s):// 子路径部署（零 fetch 数据请求）
   ========================================================================== */
(function (global) {
  'use strict';

  var DB = global.SEC_BLOG || {};
  var CONFIG = DB.config || {};
  var STATS = DB.stats || {};
  var CATS = Array.isArray(DB.categories) ? DB.categories : [];
  var TAGS = Array.isArray(DB.tags) ? DB.tags : [];
  var SUBCATS = Array.isArray(DB.subcategories) ? DB.subcategories : [];
  var CHANGELOG = Array.isArray(DB.changelog) ? DB.changelog : [];
  var LINKS = DB.links || {};
  var BACKLINKS = DB.backlinks || {};
  var SITE_TITLE = CONFIG.title || "Deus's Blog";

  var NOTES = (Array.isArray(DB.notes) ? DB.notes : []).filter(function (n) {
    return n && !n.draft;
  });

  var BY_SLUG = Object.create(null);
  NOTES.forEach(function (n) { BY_SLUG[n.slug] = n; });

  /* 站内工具 */
  var TOOLS = [
    {
      kind: '网络协议',
      title: '一个动画带你搞懂计算机网络原理',
      short: '计算机网络原理动画',
      desc: '通过简洁清晰的动画与描述，将计算机网络的各类协议工作原理展示出来，快来看看吧！',
      href: 'apps/protocol-explorer/index.html',
      cta: '立即进入',
      points: ['协议动画演示', '可视化讲解', '浏览器直接运行']
    },
    {
      kind: '数据结构与算法',
      title: '算法可视化实验室',
      short: '算法可视化实验室',
      desc: '86 节交互课程，用逐步演示和动态图解学习数据结构、排序、图算法与动态规划。',
      href: 'apps/byte-sized-algorithms/index.html',
      cta: '立即进入',
      points: ['86 节交互课', '排序与图算法', '动态规划']
    },
    {
      kind: '数据库 / SQL',
      title: '看着 SQL 跑起来',
      short: '看着 SQL 跑起来',
      desc: '每一步同时给出数据库、查询结果和它撑起的应用，数据与查询一改，三张图一起动。9 章 57 课 278 步，界面含简体中文。',
      href: 'apps/well-structured-queries/index.html#/app-db/1',
      cta: '立即进入',
      points: ['9 章 57 课 278 步', '三视图联动', '简体中文界面']
    },
    {
      kind: '密码学 / 安全',
      title: '世界如何守住秘密',
      short: '世界如何守住秘密',
      desc: '从最早的密码本到 HTTPS、比特币、电网、AI 与量子计算，每一节都是一张可以逐步推进的动画图解，界面支持中文与 English。',
      href: 'apps/well-kept-secrets/index.html',
      cta: '立即进入',
      points: ['密码学到量子计算', '逐步图解动画', '中 / 英双语']
    }
  ];

  /* ---------- 工具函数 ---------- */
  function esc(s) {
    if (global.SecRender && global.SecRender.esc) return global.SecRender.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function attr(s) { return esc(s); }
  function noteHref(slug) { return '#/note/' + encodeURIComponent(slug); }
  function catHref(cat) { return '#/category/' + encodeURIComponent(cat); }
  function tagHref(tag) { return '#/tag/' + encodeURIComponent(tag); }
  function $(id) { return document.getElementById(id); }

  function fmtDate(d, sep) {
    if (!d) return '';
    return String(d).slice(0, 10).replace(/-/g, sep || '.');
  }
  function readingMin(n) {
    var rt = Number(n.reading_time);
    if (isFinite(rt) && rt > 0) return Math.max(1, Math.round(rt));
    var w = Number(n.words) || String(n.body || '').length;
    return Math.max(1, Math.round(w / 300));
  }
  function stripMd(md) {
    return String(md || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, function (_, a, b) { return b || a || ''; })
      .replace(/[#>*_`~|\-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function summaryOf(n, len) {
    var s = stripMd(n.summary);
    if (s.length < 8) s = stripMd(n.body);
    var max = len || 96;
    return s.length > max ? s.slice(0, max) + '…' : s;
  }
  function fmtWords(w) {
    var num = Number(w) || 0;
    return num.toLocaleString('en-US');
  }

  /* 排序：优先 updated，再 date（与构建器一致） */
  function sortByUpdated(list) {
    return list.slice().sort(function (a, b) {
      var ka = (a.updated || a.date || '') + '|' + (a.date || '');
      var kb = (b.updated || b.date || '') + '|' + (b.date || '');
      return ka < kb ? 1 : (ka > kb ? -1 : 0);
    });
  }
  var LATEST = sortByUpdated(NOTES);
  var BY_DATE = NOTES.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.slug < b.slug ? 1 : -1;
  });

  function findNote(slug) {
    if (!slug) return null;
    if (BY_SLUG[slug]) return BY_SLUG[slug];
    try {
      var dec = decodeURIComponent(slug);
      if (BY_SLUG[dec]) return BY_SLUG[dec];
    } catch (e) {}
    // 大小写兜底（slug 含中文一般精确匹配）
    var low = String(slug).toLowerCase();
    for (var i = 0; i < NOTES.length; i++) {
      if (String(NOTES[i].slug).toLowerCase() === low) return NOTES[i];
    }
    return null;
  }

  /* ---------- 初始化双向链接索引 ---------- */
  if (global.SecRender && global.SecRender.setNoteIndex) {
    global.SecRender.setNoteIndex(NOTES);
  }

  /* ---------- 轻提示 Toast ---------- */
  var toastTimer = null;
  function showToast(msg) {
    var el = $('risoToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'risoToast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10100;' +
        'background:#1E2235;color:#F6EFE2;border:2px solid #FF4F79;padding:11px 20px;' +
        'font-size:14px;font-weight:600;box-shadow:5px 5px 0 #1D4ED8;max-width:90vw;text-align:center';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = 'none'; el.hidden = true; }, 2600);
  }

  /* ---------- 主题切换 ---------- */
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function syncThemeUI() {
    var t = currentTheme();
    var btn = $('themeToggle');
    if (btn) {
      var lab = btn.querySelector('.theme-label');
      if (lab) lab.textContent = t === 'light' ? '深墨' : '米纸';
      btn.setAttribute('aria-label', t === 'light' ? '切换到深墨主题' : '切换到米纸主题');
      btn.setAttribute('title', t === 'light' ? '切换到深墨主题' : '切换到米纸主题');
    }
    var meta = $('themeColor');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#121829' : '#F6EFE2');
  }
  function toggleTheme() {
    var next = currentTheme() === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('riso-theme', next); } catch (e) {}
    syncThemeUI();
  }
  var themeBtn = $('themeToggle');
  if (themeBtn) themeBtn.addEventListener('click', toggleTheme);
  syncThemeUI();

  /* ---------- 顶栏期号（按当前年月动态生成） ---------- */
  function updateIssueVol() {
    var el = $('volLabel');
    if (!el) return;
    var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    var now = new Date();
    el.textContent = 'VOL. ' + now.getFullYear() + ' / ' + MONTHS[now.getMonth()];
  }
  updateIssueVol();

  /* ---------- 维护通知 ---------- */
  function renderNotice() {
    var box = $('noticeBar');
    if (!box) return;
    var n = global.SEC_NOTICE;
    var dismissed = false;
    try { dismissed = sessionStorage.getItem('riso-notice-closed') === '1'; } catch (e) {}
    if (!n || !n.enabled || !n.text || dismissed) { box.innerHTML = ''; return; }
    box.innerHTML =
      '<div class="notice-inner" role="status">' +
        '<span>' + esc(n.text) + '</span>' +
        '<button type="button" class="notice-close" id="closeNotice" aria-label="关闭通知">×</button>' +
      '</div>';
    var c = $('closeNotice');
    if (c) c.addEventListener('click', function () {
      box.innerHTML = '';
      try { sessionStorage.setItem('riso-notice-closed', '1'); } catch (e) {}
    });
  }

  /* ---------- 吸顶与移动端导航 ---------- */
  var siteNav = $('siteNav');
  var navHeight = 0;
  function syncNavHeight() {
    navHeight = siteNav.offsetHeight;
    document.documentElement.style.setProperty('--nav-height', navHeight + 'px');
    scheduleTocSpy();
  }
  if (siteNav) {
    if (window.ResizeObserver) new ResizeObserver(syncNavHeight).observe(siteNav);
    else window.addEventListener('resize', syncNavHeight);
  }

  function closeMobileNav() {
    document.body.classList.remove('nav-open');
    var nav = $('mainNav');
    if (nav) nav.classList.remove('open');
    var b = $('menuBtn');
    if (b) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', '打开导航菜单'); }
  }
  var menuBtn = $('menuBtn');
  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      var open = !document.body.classList.contains('nav-open');
      document.body.classList.toggle('nav-open', open);
      var nav = $('mainNav');
      if (nav) nav.classList.toggle('open', open);
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
    });
  }

  /* ---------- 阅读进度条 ---------- */
  var progressTicking = false;
  function updateProgress() {
    progressTicking = false;
    var bar = $('readingProgress');
    if (!bar) return;
    if (document.body.dataset.page !== 'note') { bar.style.width = '0'; return; }
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY || doc.scrollTop) / max * 100)) : 0;
    bar.style.width = pct.toFixed(2) + '%';
  }
  window.addEventListener('scroll', function () {
    if (!progressTicking) { progressTicking = true; requestAnimationFrame(updateProgress); }
    scheduleTocSpy();
  }, { passive: true });
  window.addEventListener('resize', updateProgress);

  /* ---------- 路由解析（兼容全部线上旧链接） ---------- */
  function parseRoute() {
    var raw = location.hash || '';
    raw = raw.replace(/^#\/?/, '');
    var query = {};
    var qIdx = raw.indexOf('?');
    if (qIdx >= 0) {
      var qs = raw.slice(qIdx + 1).split('#')[0];
      raw = raw.slice(0, qIdx);
      qs.split('&').forEach(function (pair) {
        if (!pair) return;
        var kv = pair.split('=');
        var k, v;
        try { k = decodeURIComponent(kv[0]); } catch (e) { k = kv[0]; }
        try { v = decodeURIComponent((kv[1] || '').replace(/\+/g, ' ')); } catch (e) { v = kv[1] || ''; }
        query[k] = v;
      });
    }
    raw = raw.split('#')[0];
    var parts = raw.split('/').filter(Boolean).map(function (p) {
      try { return decodeURIComponent(p); } catch (e) { return p; }
    });
    if (!parts.length) return { name: 'home' };
    var head = parts[0];
    if (head === 'note') return { name: 'note', slug: parts.slice(1).join('/'), heading: query.h || '' };
    if (head === 'notes') return {
      name: 'notes',
      q: query.q || '',
      category: query.category || '',
      tag: query.tag || '',
      sort: query.sort || 'updated'
    };
    if (head === 'category') return { name: 'notes', category: parts.slice(1).join('/'), q: '', tag: '', sort: 'updated' };
    if (head === 'tag') return { name: 'notes', tag: parts.slice(1).join('/'), q: '', category: '', sort: 'updated' };
    if (head === 'categories') return { name: 'categories' };
    if (head === 'tags') return { name: 'categories', scrollTo: 'tagWall' };
    if (head === 'tools') return { name: 'tools' };
    if (head === 'changelog') return { name: 'changelog', tab: query.tab === 'log' ? 'log' : 'archive' };
    if (head === 'archive') return { name: 'changelog', tab: 'archive' };
    if (head === 'links') return { name: 'about', scrollTo: 'linksBox' };
    if (head === 'about') return { name: 'about' };
    return { name: 'notfound', path: raw };
  }

  function navKeyFor(r) {
    switch (r.name) {
      case 'home': return 'home';
      case 'notes': return 'notes';
      case 'note': return 'notes';
      case 'categories': return 'categories';
      case 'tools': return 'tools';
      case 'changelog': return 'changelog';
      case 'about': return 'about';
      default: return '';
    }
  }

  function syncNav(r) {
    var key = navKeyFor(r);
    var links = document.querySelectorAll('nav a[data-nav]');
    for (var i = 0; i < links.length; i++) {
      var on = links[i].getAttribute('data-nav') === key;
      links[i].classList.toggle('active', on);
      if (on) links[i].setAttribute('aria-current', 'page');
      else links[i].removeAttribute('aria-current');
    }
  }

  function setMarquee(r) {
    var slot = $('marqueeSlot');
    if (!slot) return;
    if (r.name !== 'home' || !CATS.length) { slot.innerHTML = ''; return; }
    var names = CATS.slice(0, 8).map(function (c) { return c[0]; });
    function group() {
      return names.map(function (nm) {
        return '<a class="marquee-item" href="' + catHref(nm) + '">' + esc(nm) + '<i> ✶</i></a>';
      }).join('');
    }
    var groupAria = group().replace(/<a /g, '<a tabindex="-1" aria-hidden="true" ');
    slot.innerHTML =
      '<div class="marquee-band" role="region" aria-label="热门分类速览">' +
        '<div class="marquee-track">' + group() + groupAria + '</div>' +
      '</div>';
  }

  function setTitle(text) {
    document.title = text ? text + ' - ' + SITE_TITLE : SITE_TITLE;
  }

  /* ---------- 通用小组件 ---------- */
  function noteCardHTML(n, idx) {
    var cat = n.category || '未分类';
    var catLabel = cat + (n.subcategory ? ' · ' + n.subcategory : '');
    var tagsHtml = (n.tags || []).slice(0, 3).map(function (t) {
      return '<a class="z-tag" href="' + tagHref(t) + '"># ' + esc(t) + '</a>';
    }).join('');
    return '<article class="zine-card">' +
      '<div class="z-top">' +
        '<a class="z-cat ' + (idx % 2 === 0 ? 'c1' : 'c2') + '" href="' + catHref(cat) + '">' + esc(catLabel) + '</a>' +
        '<span class="z-date">' + esc(fmtDate(n.date)) + '</span>' +
      '</div>' +
      '<h3 class="z-title"><a href="' + noteHref(n.slug) + '">' + esc(n.title) + '</a></h3>' +
      '<p class="z-sum">' + esc(summaryOf(n, 108)) + '</p>' +
      '<div class="z-meta"><span>阅读 ' + readingMin(n) + ' min</span><span>' + fmtWords(n.words) + ' 字</span>' +
        (n.updated && n.updated !== n.date ? '<span>修订 ' + esc(fmtDate(n.updated, '-')) + '</span>' : '') + '</div>' +
      (tagsHtml ? '<div class="z-tags">' + tagsHtml + '</div>' : '') +
    '</article>';
  }

  function pageHero(kicker, title, sub, statsHtml) {
    return '<div class="wrap"><header class="page-hero">' +
      '<div class="page-kicker mono">' + esc(kicker) + '</div>' +
      '<h1 class="page-title">' + esc(title) + '</h1>' +
      (sub ? '<p class="page-sub">' + esc(sub) + '</p>' : '') +
      (statsHtml ? '<div class="page-stats">' + statsHtml + '</div>' : '') +
    '</header></div>';
  }

  function emptyState(title, desc, extraHtml) {
    return '<div class="empty-state" style="border:2px dashed var(--ink-line);background:var(--paper-card);padding:44px 28px;text-align:center;margin:20px 0">' +
      '<h3 style="font-size:24px;margin-bottom:12px">' + esc(title) + '</h3>' +
      '<p style="color:var(--muted);margin-bottom:22px">' + esc(desc) + '</p>' +
      (extraHtml || '<a class="btn-riso alt" href="#/">返回首页</a>') +
    '</div>';
  }

  /* ==========================================================================
     视图 A：首页
     ========================================================================== */
  var homeState = { cat: '全部', shown: 8 };
  var notesSearchTimer = null;

  function homeFiltered() {
    return homeState.cat === '全部'
      ? LATEST
      : LATEST.filter(function (n) { return n.category === homeState.cat; });
  }

  function renderHomeList() {
    var wrap = $('homeListWrap');
    if (!wrap) return;
    var list = homeFiltered();
    var slice = list.slice(0, homeState.shown);
    var cards = slice.map(function (n, i) { return noteCardHTML(n, i); }).join('');
    var moreHtml = '';
    if (list.length > homeState.shown) {
      moreHtml = '<button type="button" class="btn-riso" id="homeLoadMore">再印一叠（还剩 ' + (list.length - homeState.shown) + ' 篇）</button>';
    }
    wrap.innerHTML =
      (slice.length ? '<div class="zine-list">' + cards + '</div>'
                    : emptyState('这个栏目还没收进笔记', '换个分类看看，或者去完整笔记库翻翻。')) +
      '<div class="more-wrap">' + moreHtml +
        '<a class="btn-riso alt" href="#/notes">查看全部 ' + NOTES.length + ' 篇</a>' +
      '</div>';
    var lm = $('homeLoadMore');
    if (lm) lm.addEventListener('click', function () {
      homeState.shown += 8;
      renderHomeList();
    });
  }

  function renderHome() {
    setTitle('');
    homeState = { cat: '全部', shown: 8 };

    // 主编动态：完全来自真实数据
    var nowItems = [];
    LATEST.slice(0, 2).forEach(function (n) {
      var revised = n.updated && n.updated !== n.date;
      var date = fmtDate(n.updated || n.date, '.');
      nowItems.push(esc(date.slice(5)) + (revised ? ' 修订了' : ' 收录了') +
        '<a href="' + noteHref(n.slug) + '">《' + esc(n.title) + '》</a>');
    });
    if (CHANGELOG[0]) {
      var issue = CHANGELOG[0];
      nowItems.push('翻翻 <a href="#/changelog">' + esc(issue.version || issue.title) +
        ' 更新日志</a>，看看站里添了什么');
    }
    var cat0 = CATS[0] && CATS[0][0];
    if (cat0) nowItems.push('<a href="' + catHref(cat0) + '">「' + esc(cat0) + '」</a> 专题已收录 ' + esc(String(CATS[0][1])) + ' 篇笔记');

    var pills = ['全部'].concat(CATS.slice(0, 7).map(function (c) { return c[0]; }));
    var pillsHtml = pills.map(function (p, i) {
      return '<button type="button" class="fpill' + (i === 0 ? ' on' : '') + '" data-hcat="' + attr(p) + '">' + esc(p) + '</button>';
    }).join('');

    function countOfCat(name) {
      for (var i = 0; i < CATS.length; i++) if (CATS[i][0] === name) return CATS[i][1];
      return 0;
    }

    var heroHtml =
      '<div class="wrap">' +
        '<section class="hero-riso">' +
          '<div>' +
            '<span class="kicker-hand">Field Notes on Hacking &amp; How Things Work</span>' +
            '<h1 class="hero-title">把安全研究，<br>印成<span class="hl-word">看得懂</span>的笔记。</h1>' +
            '<p class="hero-lead">我是 Deus，一名把 Web 漏洞、协议和靶场拆开研究的学习者。这本「线上独立志」收录了我从第一条 SQL 注入语句到现在的学习痕迹——包括失败的 payload、踩坑的复盘，以及能让人上手点一点的交互小工具。</p>' +
            '<div class="hero-actions">' +
              '<a class="btn-riso" href="#/notes">翻开全部文章 (' + NOTES.length + ')</a>' +
              '<a class="btn-riso alt" id="randomNoteBtn" href="#/' + (NOTES.length ? 'note/' + encodeURIComponent(LATEST[0].slug) : '') + '">随便读一篇 ✦</a>' +
            '</div>' +
            '<div class="sticker-row">' +
              '<a class="sticker b" href="' + catHref('SQL注入') + '"># SQL注入 ' + countOfCat('SQL注入') + ' 篇连载</a>' +
              '<a class="sticker" href="' + catHref('XSS') + '"># XSS 与攻防</a>' +
              '<a class="sticker p" href="' + catHref('文件上传') + '"># 文件上传绕过</a>' +
              '<a class="sticker" href="' + catHref('靶场') + '"># 靶场实战复盘</a>' +
            '</div>' +
          '</div>' +
          '<div class="hero-art" aria-label="双色油墨叠印示意：正常请求与异常输入交汇产生漏洞">' +
            '<span class="tape t1" aria-hidden="true"></span>' +
            '<span class="tape t2" aria-hidden="true"></span>' +
            '<div class="art-card">' +
              '<div class="art-inner">' +
                '<div class="mono" style="font-size:11px;display:flex;justify-content:space-between;color:var(--fg-strong)"><span>PLATE NO.03</span><span>OVERPRINT STUDY</span></div>' +
                '<svg viewBox="0 0 340 310" width="100%" height="270" role="img" aria-label="蓝粉油墨网点叠印图">' +
                  '<defs>' +
                    '<pattern id="risoDotsBlue" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="2.1" fill="#1D4ED8"/></pattern>' +
                    '<pattern id="risoDotsPink" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="3.5" cy="3.5" r="2.1" fill="#FF4F79"/></pattern>' +
                  '</defs>' +
                  '<circle cx="135" cy="140" r="94" fill="url(#risoDotsBlue)" opacity="0.9"/>' +
                  '<circle cx="205" cy="158" r="94" fill="url(#risoDotsPink)" opacity="0.92"/>' +
                  '<path d="M50 228 C90 273, 210 278, 292 238" stroke="var(--fg-strong)" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
                  '<path d="M276 228 L294 237 L280 251" stroke="var(--fg-strong)" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
                  '<rect x="90" y="96" width="56" height="32" fill="var(--paper-card)" stroke="var(--fg-strong)" stroke-width="2.5" transform="rotate(-6 118 112)"/>' +
                  '<text x="118" y="118" text-anchor="middle" font-family="DM Mono,monospace" font-size="12" font-weight="500" fill="#1D4ED8" transform="rotate(-6 118 112)">REQ →</text>' +
                  '<rect x="196" y="176" width="68" height="32" fill="var(--paper-card)" stroke="var(--fg-strong)" stroke-width="2.5" transform="rotate(5 230 192)"/>' +
                  '<text x="230" y="197" text-anchor="middle" font-family="DM Mono,monospace" font-size="12" font-weight="500" fill="#D92654" transform="rotate(5 230 192)">← 500 !</text>' +
                  '<path d="M278 42l6 14 15-5-9 13 12 10-16 1-1 16-9-13-13 9 4-15-14-6 15-5z" fill="#FF4F79" stroke="var(--fg-strong)" stroke-width="1.5"/>' +
                  '<text x="24" y="284" font-family="DM Serif Display,serif" font-style="italic" font-size="20" fill="var(--fg-strong)">two inks, one payload.</text>' +
                '</svg>' +
                '<div class="art-caption">' +
                  '<b style="color:#9DB4FF">蓝油墨</b>是正常业务请求，<b style="color:#FF7FA0">荧光粉油墨</b>是夹带的异常输入。两者叠印之处，就是漏洞发生的瞬间。' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<a class="sticker orbit-note on1" href="#/categories">2 colors / ∞ layers</a>' +
            '<a class="sticker p orbit-note on2" href="#/tools">可交互 · 来试试工具 ↗</a>' +
          '</div>' +
        '</section>' +
      '</div>';

    var mainHtml =
      '<div class="wrap">' +
        '<div class="home-grid">' +
          '<div>' +
            '<div class="sec-head"><h2>最新一期文章</h2><span class="count">' + NOTES.length + ' NOTES</span></div>' +
            '<div class="filter-pills" id="homePills">' + pillsHtml + '</div>' +
            '<div id="homeListWrap"></div>' +
          '</div>' +
          '<aside class="side-rail">' +
            '<div class="side-box pink-bg">' +
              '<h3>✎ 主编正在忙什么</h3>' +
              '<ul class="now-list">' + nowItems.slice(0, 4).map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>' +
            '</div>' +
            '<div class="side-box blue-bg">' +
              '<h3>实验工具角</h3>' +
              TOOLS.map(function (t) {
                return '<a class="tool-mini" href="' + t.href + '" target="_blank" rel="noopener">' +
                  '<span>' + esc(t.short) + '</span><span>OPEN ↗</span></a>';
              }).join('') +
            '</div>' +
            '<div class="side-box tagbox">' +
              '<h3>标签索引盒</h3>' +
              '<div class="tag-cloud">' +
                TAGS.slice(0, 18).map(function (t) {
                  return '<a href="' + tagHref(t[0]) + '">' + esc(t[0]) + ' ×' + t[1] + '</a>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="side-box quote-box">' +
              '<h3>“Stay curious, <span class="pink">break gently.</span>”</h3>' +
              '<p style="font-size:13px;line-height:1.85;margin:12px 0 0">本博客所有实验均在授权靶场与本地环境完成。发现错别字或复现问题，欢迎通过右上角「反馈」告诉我。</p>' +
            '</div>' +
          '</aside>' +
        '</div>' +
      '</div>';

    $('app').innerHTML = heroHtml + mainHtml;
    renderHomeList();

    var pillsEl = $('homePills');
    if (pillsEl) pillsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-hcat]');
      if (!btn) return;
      homeState.cat = btn.getAttribute('data-hcat');
      homeState.shown = 8;
      var all = pillsEl.querySelectorAll('.fpill');
      for (var i = 0; i < all.length; i++) all[i].classList.toggle('on', all[i] === btn);
      renderHomeList();
    });

    var rnd = $('randomNoteBtn');
    if (rnd) rnd.addEventListener('click', function (e) {
      e.preventDefault();
      if (!NOTES.length) return;
      var pool = LATEST.length > 1 ? LATEST.slice(1) : LATEST;
      var pick = pool[Math.floor(Math.random() * pool.length)];
      location.hash = noteHref(pick.slug).slice(1);
    });
  }

  /* ==========================================================================
     视图 B：笔记库（支持分类、标签、子分类、内联搜索、排序；输入不失焦）
     ========================================================================== */
  function filterNotes(st) {
    var q = (st.q || '').trim().toLowerCase();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];
    var list = NOTES.filter(function (n) {
      if (st.category && n.category !== st.category) return false;
      if (st.tag && (n.tags || []).indexOf(st.tag) < 0) return false;
      if (st.subcat && n.subcategory !== st.subcat) return false;
      if (!terms.length) return true;
      var hay = ((n.title || '') + ' ' + (n.category || '') + ' ' + (n.tags || []).join(' ') + ' ' +
        (n.summary || '') + ' ' + (n.body || '')).toLowerCase();
      return terms.every(function (t) { return hay.indexOf(t) >= 0; });
    });
    if (st.sort === 'words') list.sort(function (a, b) { return (b.words || 0) - (a.words || 0); });
    else if (st.sort === 'date') list.sort(function (a, b) { return (a.date || '') !== (b.date || '') ? ((b.date || '') < (a.date || '') ? -1 : 1) : (a.slug < b.slug ? 1 : -1); });
    else list = sortByUpdated(list);
    return list;
  }

  function renderNotes(route) {
    var st = {
      q: route.q || '',
      category: route.category || '',
      tag: route.tag || '',
      subcat: route.subcat || '',
      sort: route.sort || 'updated',
      shown: 12
    };
    setTitle(st.category ? ('分类：' + st.category) : (st.tag ? ('标签：' + st.tag) : '文章'));

    var title = st.category ? ('栏目 / ' + st.category) : (st.tag ? ('标签 / ' + st.tag) : '文章档案');
    var sub = st.category || st.tag
      ? '当前从档案中为你抽出这一摞笔记。标签区分大小写（例如 SQL 与 sql 是两条独立索引）。'
      : '全部已收录的公开笔记都在这里。支持标题、正文、标签全文检索，也可以按栏目、子分类或标签组合筛选。';

    var html =
      pageHero('ARCHIVE / INDEX', title, sub,
        '<span class="stat-pill">共 ' + NOTES.length + ' 篇公开笔记</span>' +
        '<span class="stat-pill">' + CATS.length + ' 个栏目</span>' +
        '<span class="stat-pill">' + TAGS.length + ' 个标签</span>') +
      '<div class="wrap"><div class="notes-layout">' +
        '<aside class="filter-side">' +
          '<div class="side-title">关键词筛选</div>' +
          '<input type="search" id="noteSearch" class="side-search" placeholder="输入标题 / payload / 标签…" value="' + attr(st.q) + '" aria-label="筛选笔记关键词">' +
          '<div class="side-title" style="margin-top:20px">按栏目找</div>' +
          '<div id="catBtns">' +
            '<button type="button" class="cat-btn" data-cat=""><span>全部笔记</span><span class="cnt">' + NOTES.length + '</span></button>' +
            CATS.map(function (c) {
              return '<button type="button" class="cat-btn" data-cat="' + attr(c[0]) + '"><span>' + esc(c[0]) + '</span><span class="cnt">' + c[1] + '</span></button>';
            }).join('') +
          '</div>' +
          (SUBCATS.length ?
            '<div class="side-title" style="margin-top:20px">二级子分类</div>' +
            '<div id="subBtns">' +
              SUBCATS.map(function (s) {
                return '<button type="button" class="cat-btn subcat-btn" data-subcat="' + attr(s[0]) + '"><span>└ ' + esc(s[0]) + '</span><span class="cnt">' + s[1] + '</span></button>';
              }).join('') +
            '</div>' : '') +
          '<div style="margin-top:18px"><a href="#/tags" style="font-size:13px;font-weight:600">按标签墙浏览全部 ' + TAGS.length + ' 个标签 →</a></div>' +
        '</aside>' +
        '<div>' +
          '<div class="list-toolbar">' +
            '<div id="activeChips" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"></div>' +
            '<div style="margin-left:auto;display:flex;align-items:center;gap:8px">' +
              '<label for="sortSelect" style="font-size:12.5px;color:var(--muted)">排序</label>' +
              '<select id="sortSelect" class="sort-select">' +
                '<option value="updated">按最近修订</option>' +
                '<option value="date">按发布日期</option>' +
                '<option value="words">按字数多少</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div id="notesCountLine" style="margin:6px 0 16px;font-size:13px;color:var(--muted)"></div>' +
          '<div id="notesResult"></div>' +
        '</div>' +
      '</div></div>';

    $('app').innerHTML = html;
    $('sortSelect').value = st.sort;

    function drawResults() {
      var list = filterNotes(st);
      var slice = list.slice(0, st.shown);

      // 侧栏选中态（不重建 DOM）
      var cb = document.querySelectorAll('#catBtns .cat-btn');
      for (var i = 0; i < cb.length; i++) {
        var cv = cb[i].getAttribute('data-cat') || '';
        var active = st.tag ? false : (cv === st.category);
        if (cv === '' && !st.category && !st.tag) active = true;
        cb[i].classList.toggle('active', active);
        // 动态计算在当前标签/关键词条件下的分类篇数，避免出现「显示 8 篇却筛出 0 篇」
        var cntEl = cb[i].querySelector('.cnt');
        if (cntEl) {
          var probe = { q: st.q, tag: st.tag, category: cv, sort: 'updated' };
          cntEl.textContent = String(filterNotes(probe).length);
        }
      }
      var sb = document.querySelectorAll('#subBtns .cat-btn');
      for (var j = 0; j < sb.length; j++) sb[j].classList.toggle('active', sb[j].getAttribute('data-subcat') === st.subcat && !!st.subcat);

      // 筛选胶囊
      var chips = [];
      if (st.category) chips.push({ k: 'category', label: '栏目：' + st.category });
      if (st.subcat) chips.push({ k: 'subcat', label: '子类：' + st.subcat });
      if (st.tag) chips.push({ k: 'tag', label: '标签：' + st.tag });
      if (st.q) chips.push({ k: 'q', label: '关键词：' + st.q });
      $('activeChips').innerHTML = chips.length
        ? chips.map(function (c) {
            return '<span class="active-chip">' + esc(c.label) + '<button type="button" data-clear="' + c.k + '" aria-label="清除 ' + attr(c.label) + '">×</button></span>';
          }).join('') + '<button type="button" id="clearAllNotes" style="background:none;border:none;color:var(--blue);font-size:12.5px;cursor:pointer;text-decoration:underline">清空全部筛选</button>'
        : '<span style="font-size:12.5px;color:var(--muted)">显示全部栏目 · 可点击左侧栏目缩小范围</span>';

      $('notesCountLine').textContent = '本次筛出 ' + list.length + ' 篇笔记' + (st.shown < list.length ? '（已显示前 ' + st.shown + ' 篇）' : '');
      $('notesResult').innerHTML =
        (slice.length
          ? '<div class="zine-list">' + slice.map(function (n, i) { return noteCardHTML(n, i); }).join('') + '</div>'
          : emptyState('没有找到匹配的笔记', '试试减少关键词、换个标签，或者清空筛选条件。',
              '<button type="button" class="btn-riso alt" id="emptyReset">清空筛选条件</button>')) +
        (list.length > st.shown
          ? '<div class="more-wrap"><button type="button" class="btn-riso" id="notesMoreBtn">加载更多（还有 ' + (list.length - st.shown) + ' 篇）</button></div>'
          : '');

      var mb = $('notesMoreBtn');
      if (mb) mb.addEventListener('click', function () { st.shown += 12; drawResults(); });
      var er = $('emptyReset');
      if (er) er.addEventListener('click', resetAll);
      var ca = $('clearAllNotes');
      if (ca) ca.addEventListener('click', resetAll);

      var clearBtns = $('activeChips').querySelectorAll('[data-clear]');
      for (var k = 0; k < clearBtns.length; k++) {
        clearBtns[k].addEventListener('click', function () {
          var key = this.getAttribute('data-clear');
          st[key] = '';
          if (key === 'q') { var inp = $('noteSearch'); if (inp) inp.value = ''; }
          st.shown = 12;
          drawResults();
        });
      }
    }

    function resetAll() {
      st.q = ''; st.category = ''; st.tag = ''; st.subcat = ''; st.shown = 12;
      var inp = $('noteSearch');
      if (inp) inp.value = '';
      drawResults();
    }

    var searchInp = $('noteSearch');
    searchInp.addEventListener('input', function () {
      clearTimeout(notesSearchTimer);
      notesSearchTimer = setTimeout(function () {
        if (!document.contains(searchInp) || !$('notesResult')) return;
        st.q = searchInp.value;
        st.shown = 12;
        drawResults();
      }, 150);
    });

    $('catBtns').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]');
      if (!b) return;
      var val = b.getAttribute('data-cat') || '';
      st.category = val;
      st.subcat = '';
      if (val === '') st.tag = ''; // 「全部笔记」同时清掉标签筛选
      st.shown = 12;
      drawResults();
    });

    var subWrap = $('subBtns');
    if (subWrap) subWrap.addEventListener('click', function (e) {
      var b = e.target.closest('[data-subcat]');
      if (!b) return;
      var val = b.getAttribute('data-subcat');
      st.subcat = (st.subcat === val ? '' : val);
      if (st.subcat) {
        // 若当前所选栏目下没有该子类笔记，放开栏目限制避免死锁为 0
        if (st.category && !NOTES.some(function (n) { return n.category === st.category && n.subcategory === st.subcat; })) {
          st.category = '';
        }
      }
      st.shown = 12;
      drawResults();
    });

    $('sortSelect').addEventListener('change', function () {
      st.sort = this.value;
      drawResults();
    });

    drawResults();
  }

  /* ==========================================================================
     视图 C：文章详情（装饰收敛，专注长文、代码、双链与目录）
     ========================================================================== */
  var tocHeadings = [];
  var tocRafId = 0;

  function scheduleTocSpy() {
    if (!tocHeadings.length || tocRafId || document.body.dataset.page !== 'note') return;
    tocRafId = requestAnimationFrame(function () {
      tocRafId = 0;
      if (document.body.dataset.page !== 'note' || !tocHeadings.length) return;
      var currentId = null;
      for (var i = 0; i < tocHeadings.length; i++) {
        var el = document.getElementById(tocHeadings[i].id);
        if (!el) continue;
        // 吸顶栏下方预留 28px，另留 12px 容差，避免跳过相邻的短小节。
        if (el.getBoundingClientRect().top <= navHeight + 40) currentId = tocHeadings[i].id;
        else break;
      }
      if (!currentId) currentId = tocHeadings[0].id;
      // 文末可能没有足够空间把目标标题滚到顶部。
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1) {
        var focused = document.activeElement;
        var onHeading = focused && focused.getBoundingClientRect().top >= navHeight &&
          tocHeadings.some(function (h) { return h.id === focused.id; });
        currentId = onHeading ? focused.id : tocHeadings[tocHeadings.length - 1].id;
      }
      var links = document.querySelectorAll('.toc-box a[data-anchor], .toc-mobile a[data-anchor]');
      for (var j = 0; j < links.length; j++) {
        var active = links[j].getAttribute('data-anchor') === currentId;
        if (active === links[j].classList.contains('active')) continue;
        links[j].classList.toggle('active', active);
        if (active) links[j].setAttribute('aria-current', 'location');
        else links[j].removeAttribute('aria-current');
        var rail = active && links[j].closest('#tocRail');
        if (rail && rail.clientHeight) {
          var item = links[j].getBoundingClientRect();
          var box = rail.getBoundingClientRect();
          if (item.top < box.top || item.bottom > box.bottom) {
            rail.scrollTop += item.top - box.top - (box.height - item.height) / 2;
          }
        }
      }
    });
  }

  function relatedNotes(n) {
    var picked = [];
    var used = Object.create(null);
    used[n.slug] = true;
    function add(list) {
      for (var i = 0; i < list.length && picked.length < 3; i++) {
        var x = list[i];
        if (!used[x.slug]) { used[x.slug] = true; picked.push(x); }
      }
    }
    add(LATEST.filter(function (x) { return x.category === n.category; }));
    if (n.tags && n.tags.length) {
      add(LATEST.filter(function (x) { return (x.tags || []).some(function (t) { return n.tags.indexOf(t) >= 0; }); }));
    }
    add(LATEST);
    return picked.slice(0, 3);
  }

  /* ---------- 全站目录树（分类 → 二级子分类 → 笔记，与旧版一致的层级） ---------- */
  var CARET_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
  var treeOpenCats = Object.create(null);
  var treeOpenSubs = Object.create(null);

  function siteMenuTree() {
    var byCat = {};
    NOTES.forEach(function (n) {
      var c = n.category || '未分类';
      (byCat[c] = byCat[c] || []).push(n);
    });
    var byDate = function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.slug < b.slug ? 1 : -1;
    };
    var cats = CATS.map(function (c) { return c[0]; }).filter(function (c) { return !!byCat[c]; });
    Object.keys(byCat).forEach(function (c) { if (cats.indexOf(c) < 0) cats.push(c); });

    return cats.map(function (c) {
      var subs = {};
      var loose = [];
      byCat[c].forEach(function (n) {
        var sub = String(n.subcategory || '').trim();
        if (sub) (subs[sub] = subs[sub] || []).push(n);
        else loose.push(n);
      });
      var groups = Object.keys(subs).sort(function (a, b) {
        return subs[b].length - subs[a].length || a.localeCompare(b, 'zh');
      }).map(function (sub) {
        return { sub: sub, notes: subs[sub].slice().sort(byDate) };
      });
      return { cat: c, count: byCat[c].length, groups: groups, loose: loose.sort(byDate) };
    });
  }

  function siteTreeHTML(currentSlug, currentCat) {
    var out = ['<li class="tree-root"><a class="tree-row lv0 tree-all" href="#/notes"><span class="tree-label">全部笔记</span><span class="count">' + NOTES.length + '</span></a></li>'];
    siteMenuTree().forEach(function (g) {
      var isCurCat = g.cat === currentCat;
      var open = treeOpenCats[g.cat] !== undefined ? treeOpenCats[g.cat] : isCurCat;
      var sub = [];
      g.groups.forEach(function (grp) {
        var hasCur = grp.notes.some(function (x) { return x.slug === currentSlug; });
        var subKey = g.cat + '/' + grp.sub;
        var subOpen = treeOpenSubs[subKey] !== undefined ? treeOpenSubs[subKey] : hasCur;
        sub.push(
          '<li class="tree-group' + (subOpen ? ' is-open' : '') + '">' +
            '<button class="tree-row lv2 tree-group-head" type="button" data-toggle-sub="' + attr(subKey) + '" aria-expanded="' + subOpen + '">' +
              '<span class="tree-caret">' + CARET_SVG + '</span>' +
              '<span class="tree-label">' + esc(grp.sub) + '</span>' +
              '<span class="count">' + grp.notes.length + '</span>' +
            '</button>' +
            '<ul class="tree-sub">' +
              grp.notes.map(function (x) { return '<li>' + siteTreeNoteLink(x, currentSlug) + '</li>'; }).join('') +
            '</ul>' +
          '</li>'
        );
      });
      g.loose.forEach(function (x, i) {
        sub.push('<li' + (i === 0 && g.groups.length ? ' class="is-loose-first"' : '') + '>' + siteTreeNoteLink(x, currentSlug) + '</li>');
      });
      out.push(
        '<li class="tree-cat' + (open ? ' is-open' : '') + '">' +
          '<div class="tree-row lv1">' +
            '<button class="tree-toggle" type="button" data-toggle-cat="' + attr(g.cat) + '" aria-expanded="' + open + '" aria-label="' + (open ? '收起分类 ' : '展开分类 ') + attr(g.cat) + '">' + CARET_SVG + '</button>' +
            '<a class="tree-label' + (isCurCat ? ' active' : '') + '" href="' + catHref(g.cat) + '" title="' + attr(g.cat) + '">' + esc(g.cat) + '</a>' +
            '<span class="count">' + g.count + '</span>' +
          '</div>' +
          '<ul class="tree-sub">' + sub.join('') + '</ul>' +
        '</li>'
      );
    });
    return '<ul class="side-tree">' + out.join('') + '</ul>';
  }

  function siteTreeNoteLink(n, currentSlug) {
    var active = n.slug === currentSlug;
    return '<a class="tree-note' + (active ? ' active' : '') + '" href="' + noteHref(n.slug) + '" title="' + attr(n.title) + '"' +
      (active ? ' aria-current="page"' : '') + '>' + esc(n.title) + '</a>';
  }

  function renderSiteTree(n) {
    var box = $('siteTreeBody');
    if (!box) return;
    box.innerHTML = siteTreeHTML(n.slug, n.category || '未分类');
    bindSiteTreeEvents();

    // 把当前阅读笔记滚进左侧目录可视区
    requestAnimationFrame(function () {
      var activeLink = box.querySelector('.tree-note.active');
      var scroller = $('siteTreeScroll');
      if (!activeLink || !scroller || scroller.clientHeight <= 0) return;
      var br = scroller.getBoundingClientRect();
      var lr = activeLink.getBoundingClientRect();
      if (lr.top < br.top + 8 || lr.bottom > br.bottom - 8) {
        scroller.scrollTop += (lr.top - br.top) - (scroller.clientHeight / 2) + (lr.height / 2);
      }
    });
  }

  function revealTreeItem(li, scroller) {
    requestAnimationFrame(function () {
      if (!scroller || !document.contains(li) || scroller.clientHeight <= 0) return;
      var br = scroller.getBoundingClientRect();
      var lr = li.getBoundingClientRect();
      var pad = 12, delta = 0;
      if (lr.height > br.height - pad * 2) delta = lr.top - br.top - pad;
      else if (lr.top < br.top + pad) delta = lr.top - br.top - pad;
      else if (lr.bottom > br.bottom - pad) delta = lr.bottom - br.bottom + pad;
      if (delta) {
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        scroller.scrollBy({ top: delta, behavior: reduce ? 'instant' : 'smooth' });
      }
    });
  }

  function bindSiteTreeEvents() {
    var rail = $('siteTreeRail');
    if (!rail || rail.dataset.treeBound === '1') return;
    rail.dataset.treeBound = '1';
    rail.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-toggle-cat], [data-toggle-sub]') : null;
      if (!btn) return;
      e.preventDefault();
      var li = btn.closest('li');
      if (!li) return;
      var on = !li.classList.contains('is-open');
      li.classList.toggle('is-open', on);
      btn.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (btn.hasAttribute('data-toggle-cat')) {
        var cat = btn.getAttribute('data-toggle-cat');
        treeOpenCats[cat] = on;
        btn.setAttribute('aria-label', (on ? '展开分类 ' : '收起分类 ') + cat);
      } else {
        treeOpenSubs[btn.getAttribute('data-toggle-sub')] = on;
      }
      if (on) revealTreeItem(li, $('siteTreeScroll'));
      return;
    });

    // 点击目录里当前已打开的这篇笔记：hash 不变、浏览器不触发 hashchange，手动收起/保持状态不刷新页面
    rail.addEventListener('click', function (e) {
      var link = e.target.closest && e.target.closest('a.tree-note');
      if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      var raw = link.getAttribute('href') || '';
      if (raw === location.hash || raw === location.hash.split('?')[0]) {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  function jumpToHeading(id, smooth) {
    var target = $(id);
    if (!target || !$('postBody') || !$('postBody').contains(target) ||
        !tocHeadings.some(function (h) { return h.id === id; })) return false;
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    var animate = smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'start', behavior: animate ? 'smooth' : 'instant' });
    return true;
  }

  function renderNote(slug) {
    tocHeadings = [];
    var n = findNote(slug);
    if (!n) {
      setTitle('没有找到这篇笔记');
      $('app').innerHTML = '<div class="wrap">' + emptyState(
        '这一页还没有印出来。',
        '没有找到地址对应的笔记（' + slug + '）。它可能还在草稿箱里，或者链接写错了。',
        '<a class="btn-riso" href="#/notes">去文章档案找一找</a> <a class="btn-riso alt" href="#/">回到首页</a>'
      ) + '</div>';
      return;
    }

    setTitle(n.title);
    var min = readingMin(n);
    var tagsHtml = (n.tags || []).map(function (t) {
      return '<a class="z-tag" href="' + tagHref(t) + '"># ' + esc(t) + '</a>';
    }).join('');

    $('app').innerHTML =
      '<div class="note-page-wrap"><div class="article-shell with-site-tree">' +
        '<aside class="site-tree-rail" id="siteTreeRail" aria-label="全站目录">' +
          '<div class="site-tree-box">' +
            '<div class="site-tree-head"><span class="site-tree-title">全站目录</span><a href="#/notes" class="site-tree-all-link">全部 →</a></div>' +
            '<div class="site-tree-scroll" id="siteTreeScroll"><div class="site-tree-body" id="siteTreeBody"></div></div>' +
          '</div>' +
        '</aside>' +
        '<div class="article-main">' +
          '<nav class="crumbs" aria-label="面包屑导航">' +
            '<a href="#/notes">文章库</a><span>/</span>' +
            '<a href="' + catHref(n.category) + '">' + esc(n.category) + '</a><span>/</span>' +
            '<span class="mono">正文</span>' +
          '</nav>' +
          '<header class="article-head">' +
            '<div class="art-kicker mono">FIELD NOTE · ' + esc(fmtDate(n.date)) + '</div>' +
            '<h1 class="art-title">' + esc(n.title) + '</h1>' +
            '<div class="art-meta">' +
              '<span>' + esc(fmtDate(n.date, '-')) + '</span><span class="sep">·</span>' +
              '<span>阅读约 ' + min + ' 分钟</span><span class="sep">·</span>' +
              '<span>' + fmtWords(n.words) + ' 字</span>' +
              (n.updated && n.updated !== n.date ? '<span class="sep">·</span><span>修订于 ' + esc(fmtDate(n.updated, '-')) + '</span>' : '') +
            '</div>' +
            (tagsHtml ? '<div class="art-tags z-tags" style="padding-right:0">' + tagsHtml + '</div>' : '') +
          '</header>' +
          '<details class="toc-mobile" id="tocMobile" hidden><summary>本文目录（点击展开）</summary><div id="tocMobileBody" class="toc-list"></div></details>' +
          '<article class="post-body" id="postBody"></article>' +
          '<div id="linkNetSlot"></div>' +
          '<div id="relatedSlot"></div>' +
          '<nav class="note-nav" id="noteNavSlot" aria-label="上一篇与下一篇"></nav>' +
        '</div>' +
        '<aside class="toc-rail" id="tocRail" hidden><div class="toc-box"><div class="toc-title">本文目录</div><nav id="tocNav" aria-label="文章目录"></nav></div></aside>' +
      '</div></div>';

    renderSiteTree(n);

    // 展示端渲染器根据 slug 识别有历史排版笔误的笔记。
    var postEl = $('postBody');
    var bodyMd = String(n.body || '');
    var headings = [];
    if (global.SecRender && global.SecRender.render) {
      headings = SecRender.render(bodyMd, postEl, {
        slug: n.slug,
        headingIds: true,
        wikiHref: function (s) { return noteHref(s); }
      }) || [];
    } else {
      postEl.textContent = n.body || '';
    }

    // 去掉正文开头与文章标题重复的 h1（页头已有 h1.art-title）
    var firstH1 = postEl.querySelector('h1');
    if (firstH1) firstH1.parentNode.removeChild(firstH1);

    // 目录只收录 h2-h4 且当前 DOM 中真实存在的标题
    headings = (headings || []).filter(function (h, idx) {
      if (h.level < 2 || !document.getElementById(h.id)) return false;
      if (idx === 0 && h.level === 2 && h.text.replace(/\s+/g, '') === String(n.title || '').replace(/\s+/g, '')) return false;
      return true;
    });

    // 普通点击在原文内滚动。复制链接、中键或 Ctrl/⌘ 点击则用 ?h= 定位小节。
    if (headings.length) {
      tocHeadings = headings;
      var tocHtml = '<ul>' + headings.map(function (h) {
        return '<li><a class="lv-' + h.level + '" href="' + noteHref(n.slug) + '?h=' + encodeURIComponent(h.id) +
          '" data-anchor="' + attr(h.id) + '">' + esc(h.text) + '</a></li>';
      }).join('') + '</ul>';
      $('tocNav').innerHTML = tocHtml;
      $('tocMobileBody').innerHTML = '<div style="padding:12px 18px">' + tocHtml + '</div>';
      $('tocRail').hidden = false;
      $('tocMobile').hidden = false;

      var anchorLinks = document.querySelectorAll('[data-anchor]');
      for (var i = 0; i < anchorLinks.length; i++) {
        anchorLinks[i].addEventListener('click', function (e) {
          if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          var det = this.closest('details.toc-mobile');
          if (det) det.open = false;
          jumpToHeading(this.getAttribute('data-anchor'), true);
        });
      }
      scheduleTocSpy();
    } else {
      var shell = document.querySelector('.article-shell');
      if (shell) shell.classList.add('no-toc');
    }

    // 正文图片处理与放大
    var imgs = Array.prototype.slice.call(postEl.querySelectorAll('img'));
    for (var k = 0; k < imgs.length; k++) {
      (function (img) {
        var raw = img.getAttribute('src');
        var s = String(raw || '').trim();
        if (!raw || !s || /^\.\.\./.test(s)) {
          var codeTag = document.createElement('code');
          codeTag.textContent = (s.indexOf('...') >= 0) ? '<img ...>' : '<img>';
          if (img.parentNode) img.parentNode.replaceChild(codeTag, img);
          return;
        }
        var isExternal = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(s) || /^(?:data|blob):/i.test(s);
        if (!isExternal) {
          if (s.indexOf('/assets/') === 0) s = s.slice(1);
          else if (s.indexOf('./assets/') === 0) s = s.slice(2);
          img.setAttribute('src', s);
        }
        img.setAttribute('loading', 'lazy');
        img.setAttribute('tabindex', '0');
        img.setAttribute('role', 'button');
        img.setAttribute('aria-label', '放大查看图片：' + (img.getAttribute('alt') || n.title));
        var self = img;
        img.addEventListener('click', function () {
          openLightbox(self.getAttribute('src'), self.getAttribute('alt') || n.title, self);
        });
        img.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            openLightbox(self.getAttribute('src'), self.getAttribute('alt') || n.title, self);
          }
        });
      })(imgs[k]);
    }

    // 历史改名双链别名已上移进 SecRender（render.js 的 WIKI_ALIAS）统一解析

    // 出链与反向链接（slug -> title 映射）
    var outSlugs = Array.isArray(LINKS[n.slug]) ? LINKS[n.slug] : [];
    var inSlugs = Array.isArray(BACKLINKS[n.slug]) ? BACKLINKS[n.slug] : [];
    function slugLinkHtml(sl, extra) {
      var target = findNote(sl);
      var title = target ? target.title : sl;
      var meta = target ? (esc(target.category) + ' · ' + esc(fmtDate(target.date))) : '链接目标';
      var href = target ? noteHref(target.slug) : '#/notes';
      return '<a class="rel-item" href="' + href + '"><strong>' + esc(title) + '</strong><span>' + meta + (extra || '') + '</span></a>';
    }
    var netParts = [];
    if (outSlugs.length) {
      netParts.push('<div class="related-box link-net"><h2 style="font-size:22px;margin:34px 0 14px">这篇笔记里提到的篇目</h2><div>' +
        outSlugs.map(function (s) { return slugLinkHtml(s); }).join('') + '</div></div>');
    }
    if (inSlugs.length) {
      netParts.push('<div class="related-box link-net"><h2 style="font-size:22px;margin:34px 0 14px">哪些笔记链接到了这一篇（反向链接）</h2><div>' +
        inSlugs.map(function (s) { return slugLinkHtml(s); }).join('') + '</div></div>');
    }
    $('linkNetSlot').innerHTML = netParts.join('');

    // 相关推荐
    var rel = relatedNotes(n);
    if (rel.length) {
      $('relatedSlot').innerHTML =
        '<section class="related-box"><h2 style="font-size:22px;margin:38px 0 16px">接着读这几篇</h2><div class="rel-grid">' +
        rel.map(function (x) {
          return '<a class="rel-item" href="' + noteHref(x.slug) + '"><strong>' + esc(x.title) + '</strong><span>' +
            esc(x.category) + ' · 阅读 ' + readingMin(x) + ' min</span></a>';
        }).join('') + '</div></section>';
    }

    // 上一篇 / 下一篇（按发布日期排序）
    var idx = BY_DATE.findIndex(function (x) { return x.slug === n.slug; });
    var prev = idx > 0 ? BY_DATE[idx - 1] : null;
    var next = (idx >= 0 && idx < BY_DATE.length - 1) ? BY_DATE[idx + 1] : null;
    var prevHtml = prev
      ? '<a class="note-nav-card" href="' + noteHref(prev.slug) + '"><span class="nn-label">← 上一篇 · 更新</span><strong class="nn-title">' + esc(prev.title) + '</strong></a>'
      : '<a class="note-nav-card" href="#/notes"><span class="nn-label">← 到头啦</span><strong class="nn-title">回到文章库看看全部</strong></a>';
    var nextHtml = next
      ? '<a class="note-nav-card" href="' + noteHref(next.slug) + '"><span class="nn-label">下一篇 · 更早 →</span><strong class="nn-title">' + esc(next.title) + '</strong></a>'
      : '<a class="note-nav-card" href="#/notes"><span class="nn-label">第一篇 · 起点 →</span><strong class="nn-title">去首页读其他笔记</strong></a>';
    $('noteNavSlot').innerHTML = prevHtml + nextHtml;
  }

  /* ==========================================================================
     视图 D：专题与栏目 + 标签墙
     ========================================================================== */
  function renderCategories() {
    setTitle('专题与标签');

    function sumCats(names) {
      return CATS.reduce(function (acc, c) { return names.indexOf(c[0]) >= 0 ? acc + c[1] : acc; }, 0);
    }
    var webN = sumCats(['SQL注入', 'XSS', '文件上传', '文件包含', '逻辑漏洞', 'Web基础知识']);
    var ctfN = sumCats(['靶场', '情报收集', '工具基础', 'JS分析']);

    var dirsHtml =
      '<div class="wrap"><section class="direction-strip" aria-label="三个主要方向">' +
        '<article class="dir-card">' +
          '<div class="dir-tag">DIRECTION 01 · ' + webN + ' 篇收录</div>' +
          '<h3>Web 应用安全</h3>' +
          '<p>SQL 注入、XSS、文件上传与包含、逻辑漏洞。从报错信息到手写 payload，把每一步为什么成功拆开讲清楚。</p>' +
          '<a class="btn-riso" href="' + catHref('SQL注入') + '">从 SQL 注入开始读</a>' +
        '</article>' +
        '<article class="dir-card">' +
          '<div class="dir-tag">DIRECTION 02 · ' + ctfN + ' 篇收录</div>' +
          '<h3>CTF 与靶场复盘</h3>' +
          '<p>协会靶场实战、情报收集流程、工具使用与 JS 逆向入门。记录踩坑路径，而不只是最后那行成功的命令。</p>' +
          '<a class="btn-riso" href="' + catHref('靶场') + '">进入靶场复盘</a>' +
        '</article>' +
        '<article class="dir-card">' +
          '<div class="dir-tag">DIRECTION 03 · 持续关注方向</div>' +
          '<h3>Agent + 安全</h3>' +
          '<p>正在持续观察大模型智能体调用工具时的权限边界、提示词注入与新型攻击面，随研究与实验进度陆续写成笔记。</p>' +
          '<a href="' + TOOLS[3].href + '" target="_blank" rel="noopener">先去读「世界如何守住秘密」交互图解 ↗</a>' +
        '</article>' +
      '</div></div>';

    var cards = CATS.map(function (c) {
      var name = c[0];
      var items = BY_DATE.filter(function (n) { return n.category === name; }).slice(0, 3);
      return '<article class="topic-card">' +
        '<div class="topic-num">' + c[1] + '</div>' +
        '<h3><a href="' + catHref(name) + '">' + esc(name) + '</a></h3>' +
        '<div class="topic-latest" style="margin-bottom:18px">' +
          items.map(function (n) {
            return '<div style="padding:5px 0;border-top:1px dashed var(--ink-line);font-size:13px"><a href="' + noteHref(n.slug) + '" style="color:var(--fg);text-decoration:none">' + esc(n.title) + '</a></div>';
          }).join('') +
        '</div>' +
        '<a href="' + catHref(name) + '" style="color:var(--blue)">进入「' + esc(name) + '」栏目 →</a>' +
      '</article>';
    }).join('');

    var tagWall =
      '<div class="wrap" style="padding-bottom:70px">' +
        '<div class="sec-head" style="margin-top:54px"><h2 id="tagWallTitle">标签索引墙</h2><span class="count">' + TAGS.length + ' TAGS</span></div>' +
        '<div class="tag-wall" id="tagWall">' +
          TAGS.map(function (t) {
            var cls = t[1] >= 5 ? 's3' : (t[1] >= 3 ? 's2' : 's1');
            return '<a class="tag-pill ' + cls + '" href="' + tagHref(t[0]) + '">' + esc(t[0]) + ' <small>×' + t[1] + '</small></a>';
          }).join('') +
        '</div>' +
      '</div>';

    $('app').innerHTML =
      pageHero('SUBJECTS & TAGS', '专题与栏目', '13 个栏目、' + TAGS.length + ' 个标签交叉索引。分类是最粗的骨架，标签是最细的针脚。') +
      dirsHtml +
      '<div class="wrap"><div class="sec-head" style="margin-top:56px"><h2>全部栏目</h2><span class="count">' + CATS.length + ' SECTIONS</span></div>' +
        '<div class="topics-grid">' + cards + '</div></div>' +
      tagWall;
  }

  /* ==========================================================================
     视图 E：项目与工具
     ========================================================================== */
  var TOOL_ICONS = [
    '<svg viewBox="0 0 120 64" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="3"><rect x="4" y="18" width="34" height="28" rx="2"/><rect x="82" y="18" width="34" height="28" rx="2"/><path d="M38 26h44M48 32h44M38 40h44" stroke-dasharray="5 3"/><path d="M72 21l10 5-10 5"/></svg>',
    '<svg viewBox="0 0 120 64" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="3"><rect x="8" y="38" width="14" height="22"/><rect x="30" y="28" width="14" height="32"/><rect x="52" y="14" width="14" height="46"/><rect x="74" y="22" width="14" height="38"/><rect x="96" y="6" width="14" height="54"/></svg>',
    '<svg viewBox="0 0 120 64" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="3"><ellipse cx="32" cy="16" rx="22" ry="8"/><path d="M10 16v32c0 4.5 10 8 22 8s22-3.5 22-8V16"/><path d="M10 32c0 4.5 10 8 22 8s22-3.5 22-8"/><rect x="68" y="20" width="44" height="32" rx="2"/><path d="M74 30h32M74 40h22"/></svg>',
    '<svg viewBox="0 0 120 64" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="3"><rect x="40" y="28" width="40" height="30" rx="2"/><path d="M48 28V18a12 12 0 0 1 24 0v10"/><circle cx="60" cy="42" r="4" fill="currentColor"/></svg>'
  ];

  function renderTools() {
    setTitle('项目与交互实验室');
    var cards = TOOLS.map(function (t, i) {
      return '<article class="tool-big">' +
        '<div class="tool-icon-box" style="height:84px;margin-bottom:20px;display:flex;align-items:center;justify-content:center;padding:14px 20px;border:2px solid var(--solid-ink)">' + TOOL_ICONS[i] + '</div>' +
        '<div><span class="tool-kind">' + esc(t.kind) + '</span></div>' +
        '<h3 style="margin-top:12px">' + esc(t.title) + '</h3>' +
        '<p>' + esc(t.desc) + '</p>' +
        '<div class="tool-points" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:22px">' +
          t.points.map(function (p) {
            return '<span style="font-size:12px;padding:3px 10px;border:1.5px solid var(--ink-line);color:var(--muted)">' + esc(p) + '</span>';
          }).join('') +
        '</div>' +
        '<a class="btn-riso" href="' + t.href + '" target="_blank" rel="noopener">' + esc(t.cta) + ' ↗</a>' +
      '</article>';
    }).join('');

    $('app').innerHTML =
      pageHero('INTERACTIVE LAB', '项目与交互实验室',
        '有些东西光看文字不如亲手点一遍。这里放着 ' + TOOLS.length + ' 个独立的交互式小实验，点击会在新标签页打开，无需后端。') +
      '<div class="wrap" style="padding-bottom:72px"><div class="tools-grid-4">' + cards + '</div></div>';
  }

  /* ==========================================================================
     视图 F：时间线（更新日志 + 文章按月归档，兼容 #/archive）
     ========================================================================== */
  function changelogPanelHtml() {
    if (!CHANGELOG.length) return emptyState('还没有版本日志', '后续站点的重要改动会记录在这里。');
    return '<ol class="changelog-list">' + CHANGELOG.map(function (e, i) {
      var changes = Array.isArray(e.changes) ? e.changes : [];
      return '<li class="log-item">' +
        '<article class="log-card">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:12px">' +
            '<span class="ver-badge">' + esc(e.version) + '</span>' +
            (i === 0 ? '<span class="latest-tag">最新</span>' : '') +
            '<time class="log-meta mono">' + esc(e.date) + '</time>' +
          '</div>' +
          '<h3 style="font-size:20px;margin-bottom:8px">' + esc(e.title) + '</h3>' +
          (e.summary ? '<p style="color:var(--muted);font-size:14px;margin-bottom:14px">' + esc(e.summary) + '</p>' : '') +
          (changes.length ? '<ul class="changes">' + changes.map(function (c) {
            var txt = String(c).replace(/^\s*\d+\s*[.、．]\s*/, '');
            return '<li>' + esc(txt) + '</li>';
          }).join('') + '</ul>' : '') +
        '</article>' +
      '</li>';
    }).join('') + '</ol>';
  }

  function archivePanelHtml() {
    var byYear = {};
    BY_DATE.forEach(function (n) {
      var d = String(n.date || '').slice(0, 7);
      var y = d.slice(0, 4) || '未知年份';
      var m = d.slice(5, 7) || '00';
      if (!byYear[y]) byYear[y] = {};
      if (!byYear[y][m]) byYear[y][m] = [];
      byYear[y][m].push(n);
    });
    var years = Object.keys(byYear).sort().reverse();
    var firstMonth = true;
    return years.map(function (y) {
      var months = Object.keys(byYear[y]).sort().reverse();
      var total = months.reduce(function (s, m) { return s + byYear[y][m].length; }, 0);
      var mHtml = months.map(function (m) {
        var list = byYear[y][m];
        var open = firstMonth;
        firstMonth = false;
        var key = y + '-' + m;
        var rows = list.map(function (n) {
          return '<li class="arch-item">' +
            '<time datetime="' + attr(n.date) + '">' + esc(String(n.date).slice(5)) + '</time>' +
            '<a href="' + noteHref(n.slug) + '">' + esc(n.title) + '</a>' +
            '<a class="cat" href="' + catHref(n.category) + '">' + esc(n.category) + '</a>' +
          '</li>';
        }).join('');
        return '<div class="arch-month">' +
          '<button type="button" class="month-toggle" aria-expanded="' + (open ? 'true' : 'false') + '" data-month-target="m-' + key + '">' +
            '<span><span class="month-caret" style="display:inline-block;margin-right:10px">▸</span>' + Number(m) + ' 月</span>' +
            '<span class="mono" style="font-size:13px;color:var(--muted)">' + list.length + ' 篇</span>' +
          '</button>' +
          '<ul class="arch-items" id="m-' + key + '"' + (open ? '' : ' hidden') + '>' + rows + '</ul>' +
        '</div>';
      }).join('');
      return '<section class="archive-year"><h2>' + esc(y) + ' <small class="mono" style="font-size:16px;color:var(--muted)">（' + total + ' 篇）</small></h2>' + mHtml + '</section>';
    }).join('');
  }

  function renderChangelog(route) {
    setTitle('时间线与更新日志');
    var tab = route.tab === 'log' ? 'log' : 'archive';
    $('app').innerHTML =
      pageHero('ARCHIVE & CHANGELOG', '时间线', '先看按年月折好的文章合订本，也可以切到「站点更新」看看这本小志最近改了什么。') +
      '<div class="wrap" style="padding-bottom:72px">' +
        '<div class="seg-tabs" role="tablist" aria-label="时间线视图切换" style="margin-bottom:30px">' +
          '<button type="button" class="seg-btn" role="tab" data-tab="archive">文章归档</button>' +
          '<button type="button" class="seg-btn" role="tab" data-tab="log">站点更新</button>' +
        '</div>' +
        '<div id="clPanel"></div>' +
      '</div>';

    function draw() {
      var btns = document.querySelectorAll('.seg-btn[data-tab]');
      for (var i = 0; i < btns.length; i++) {
        var on = btns[i].getAttribute('data-tab') === tab;
        btns[i].classList.toggle('active', on);
        btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
      }
      var panel = $('clPanel');
      panel.innerHTML = tab === 'log' ? changelogPanelHtml() : archivePanelHtml();
      panel.querySelectorAll('.month-toggle').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-month-target');
          var ul = document.getElementById(id);
          if (!ul) return;
          var open = ul.hasAttribute('hidden');
          if (open) ul.removeAttribute('hidden'); else ul.setAttribute('hidden', '');
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
      });
    }
    document.querySelector('.seg-tabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]');
      if (!b) return;
      tab = b.getAttribute('data-tab');
      try {
        history.replaceState(null, '', tab === 'log' ? '#/changelog?tab=log' : '#/changelog');
      } catch (err) {}
      draw();
    });
    draw();
  }

  /* ==========================================================================
     视图 G：关于与友链
     ========================================================================== */
  function renderAbout() {
    setTitle('关于');
    var wordsNum = Number(STATS.words) || NOTES.reduce(function (s, n) { return s + (Number(n.words) || 0); }, 0);
    var wordsLabel = wordsNum >= 10000 ? (wordsNum / 10000).toFixed(1) + 'w' : fmtWords(wordsNum);
    $('app').innerHTML =
      pageHero('ABOUT THE AUTHOR', '关于这本笔记', '一本边学边写、公开印在 GitHub Pages 上的网络安全学习志。') +
      '<div class="wrap" style="padding-bottom:72px"><div class="about-grid">' +
        '<article class="about-card post-body">' +
          '<h2>你好，我是 Deus</h2>' +
          '<p>这个博客是我的个人网络安全学习档案。我从最基础的 IP、端口、HTTP 和 Linux 命令学起，目前的主线是 <strong>Web 应用安全</strong>——SQL 注入、XSS、文件上传与包含、逻辑漏洞，配合协会靶场复盘和情报收集工具的使用记录。同时我也在关注 <strong>Agent + 安全</strong>（智能体调用工具时的权限边界）这个方向。</p>' +
          '<h2>为什么做成「双色杂志」？</h2>' +
          '<p>我希望笔记读起来不像枯燥的产品说明书，而像一本会持续加印的技术小志。蓝油墨用来讲原理和正常逻辑，荧光粉留给漏洞、坑点和需要注意的边界。因此首页放开了拼贴与印章，进入正文后则把所有花哨装饰收起来，只留干净的纸面和代码块。</p>' +
          '<h2>它是怎么运转的？</h2>' +
          '<p>所有笔记都是纯 Markdown 文件，本机有一个 Python 写的管理端用来写作、预览和同步；构建脚本把笔记汇总成静态数据，部署到 GitHub Pages。文章之间支持 <code>[[双向链接]]</code>，所以你会在每篇文章底部看到「这篇笔记提到了什么」和「哪些笔记链接到了这篇」。</p>' +
          '<h2>安全与授权声明</h2>' +
          '<blockquote>本站涉及的所有漏洞复现、payload 与渗透测试命令，均在授权靶场或本人本地搭建的环境中完成。请仅在获得授权的环境中测试与学习。</blockquote>' +
        '</article>' +
        '<aside>' +
          '<div class="stat-stamps">' +
            '<div class="stat-stamp"><b>' + NOTES.length + '</b><span>已收录笔记</span></div>' +
            '<div class="stat-stamp"><b>' + CATS.length + '</b><span>研究栏目</span></div>' +
            '<div class="stat-stamp"><b>' + TAGS.length + '</b><span>索引标签</span></div>' +
            '<div class="stat-stamp"><b>' + wordsLabel + '</b><span>累计字数（' + fmtWords(wordsNum) + '）</span></div>' +
          '</div>' +
          '<div class="about-card" id="linksBox">' +
            '<h3 style="margin-top:0">传送门与链接</h3>' +
            '<div class="link-list" style="display:flex;flex-direction:column;gap:12px;margin-top:14px">' +
              '<a href="https://github.com/deus-088/secnotes" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;text-decoration:none">↗ GitHub 仓库（deus-088/secnotes）</a>' +
              '<a href="https://github.com/deus-088/secnotes/issues" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;text-decoration:none">↗ 问题反馈 / 纠错（Issues）</a>' +
              '<a href="rss.xml" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700;text-decoration:none">↗ RSS 订阅</a>' +
            '</div>' +
            '<p style="font-size:12px;color:var(--muted);margin-top:16px">数据构建时间：' + esc(STATS.builtAt || '2026-12-26') + '</p>' +
          '</div>' +
        '</aside>' +
      '</div></div>';
  }

  /* ==========================================================================
     404 空态
     ========================================================================== */
  function renderNotFound(route) {
    setTitle('页面走丢了');
    $('app').innerHTML = '<div class="wrap">' + emptyState(
      '这一页还没有印出来。',
      '地址「' + (route.path || '') + '」不在本刊的索引目录里。可能是旧链接写错，也可能文章已重新归档。',
      '<a class="btn-riso" href="#/">回到封面首页</a> <a class="btn-riso alt" href="#/notes">去翻文章库</a>'
    ) + '</div>';
  }

  /* ==========================================================================
     全局搜索弹窗（Ctrl/⌘ + K、/ 唤起；多词 AND；高亮；键盘上下选择）
     ========================================================================== */
  var searchState = { open: false, results: [], index: 0, lastFocus: null, timer: null };

  function highlightSafe(text, keywords) {
    var s = String(text == null ? '' : text);
    var kws = (keywords || []).filter(Boolean).map(function (k) { return k.toLowerCase(); });
    if (!kws.length) return esc(s);
    var lower = s.toLowerCase();
    var out = '';
    var i = 0;
    while (i < s.length) {
      var best = -1, bestLen = 0;
      for (var k = 0; k < kws.length; k++) {
        var p = lower.indexOf(kws[k], i);
        if (p >= 0 && (best < 0 || p < best || (p === best && kws[k].length > bestLen))) {
          best = p; bestLen = kws[k].length;
        }
      }
      if (best < 0) { out += esc(s.slice(i)); break; }
      out += esc(s.slice(i, best));
      out += '<mark>' + esc(s.slice(best, best + bestLen)) + '</mark>';
      i = best + bestLen;
    }
    return out;
  }

  function doSearch(rawQuery) {
    var q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return { items: [], total: 0, keywords: [] };
    var keywords = q.split(/\s+/).filter(Boolean);
    var scored = [];
    NOTES.forEach(function (n) {
      var titleL = (n.title || '').toLowerCase();
      var catL = (n.category || '').toLowerCase();
      var tagsL = (n.tags || []).join(' ').toLowerCase();
      var sumL = (n.summary || '').toLowerCase();
      var bodyL = (n.body || '').toLowerCase();
      var score = 0, ok = true;
      for (var i = 0; i < keywords.length; i++) {
        var k = keywords[i];
        var inT = titleL.indexOf(k) >= 0;
        var inC = catL.indexOf(k) >= 0 || tagsL.indexOf(k) >= 0;
        var inB = bodyL.indexOf(k) >= 0 || sumL.indexOf(k) >= 0;
        if (!inT && !inC && !inB) { ok = false; break; }
        if (inT) score += 12;
        if (inC) score += 5;
        if (inB) score += 2;
      }
      if (!ok) return;
      scored.push({ n: n, score: score, date: n.date || '' });
    });
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0);
    });
    return {
      items: scored.slice(0, 30).map(function (s) { return s.n; }),
      total: scored.length,
      keywords: keywords
    };
  }

  function drawSearchResults(rawQuery) {
    var box = $('searchResults');
    if (!box) return;
    var res = doSearch(rawQuery);
    searchState.query = rawQuery;
    searchState.results = res.items;
    searchState.index = 0;
    box.scrollTop = 0;

    var status = $('searchStatus');
    if (!res.items.length) {
      box.textContent = '';
      status.textContent = res.keywords.length
        ? '没有找到匹配的笔记，试试更短的关键词。'
        : '搜索标题、标签或正文，多个关键词用空格分隔。';
      return;
    }

    status.textContent = '找到 ' + res.total + ' 篇笔记' + (res.total > 30 ? '，显示前 30 篇' : '');
    box.innerHTML = res.items.map(function (n, idx) {
      return '<a class="search-item' + (idx === 0 ? ' selected' : '') + '" href="' + noteHref(n.slug) + '" data-sidx="' + idx + '">' +
        '<span class="si-title">' + highlightSafe(n.title, res.keywords) + '</span>' +
      '</a>';
    }).join('');

    // 点击和回车共用选择逻辑，保留浏览器原有的新标签页快捷键。
    var items = box.querySelectorAll('.search-item');
    for (var i = 0; i < items.length; i++) {
      items[i].addEventListener('click', function (e) {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        selectSearchResult(Number(this.dataset.sidx));
      });
    }
  }

  function selectSearchResult(index) {
    var item = searchState.results[index];
    if (!item) return;
    var route = parseRoute();
    var sameNote = route.name === 'note' && findNote(route.slug) === item;
    closeSearch(sameNote);
    if (!sameNote) location.hash = noteHref(item.slug);
  }

  function initSearchModal() {
    var modal = $('searchModal');
    if (!modal) return;
    modal.addEventListener('click', function (e) {
      if (e.target.closest('[data-close-search]')) closeSearch();
    });

    var inp = $('searchInput');
    inp.addEventListener('input', function () {
      clearTimeout(searchState.timer);
      if (!inp.value.trim()) { drawSearchResults(inp.value); return; }
      searchState.timer = setTimeout(function () { drawSearchResults(inp.value); }, 120);
    });
  }

  function openSearch() {
    if (searchState.open) return;
    if (lightboxState.open) closeLightbox();
    closeMobileNav();
    searchState.open = true;
    searchState.lastFocus = document.activeElement;
    var modal = $('searchModal');
    var inp = $('searchInput');
    inp.value = '';
    drawSearchResults('');
    modal.inert = false;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    inp.focus({ preventScroll: true });
  }

  function closeSearch(restoreFocus) {
    clearTimeout(searchState.timer);
    if (!searchState.open) return;
    searchState.open = false;
    var modal = $('searchModal');
    modal.inert = true;
    modal.hidden = true;
    if (!lightboxState.open) document.body.classList.remove('modal-open');
    if (restoreFocus !== false && searchState.lastFocus && document.contains(searchState.lastFocus)) {
      try { searchState.lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  /* ==========================================================================
     图片 Lightbox
     ========================================================================== */
  var lightboxState = { open: false, lastFocus: null };
  function openLightbox(src, alt, openerEl) {
    var lb = $('lightbox');
    if (!lb) return;
    lightboxState.lastFocus = openerEl || document.activeElement;
    lightboxState.open = true;
    lb.innerHTML =
      '<div class="lightbox-backdrop" data-close-lb></div>' +
      '<img src="' + attr(src) + '" alt="' + attr(alt || '') + '" data-close-lb role="dialog" aria-modal="true" aria-label="图片大图预览" style="cursor:zoom-out">' +
      (alt ? '<div class="lightbox-cap">' + esc(alt) + '</div>' : '') +
      '<button type="button" class="lightbox-close" data-close-lb aria-label="关闭大图">✕ 关闭</button>';
    lb.hidden = false;
    lb.style.display = 'flex';
    document.body.classList.add('modal-open');
    var c = lb.querySelector('.lightbox-close');
    if (c) c.focus();
  }
  function closeLightbox() {
    if (!lightboxState.open) return;
    lightboxState.open = false;
    var lb = $('lightbox');
    lb.hidden = true;
    lb.style.display = 'none';
    lb.innerHTML = '';
    if (!searchState.open) document.body.classList.remove('modal-open');
    if (lightboxState.lastFocus && document.contains(lightboxState.lastFocus)) {
      try { lightboxState.lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
    lightboxState.lastFocus = null;
  }
  $('lightbox').addEventListener('click', function (e) {
    if (e.target.closest('[data-close-lb]')) closeLightbox();
  });

  /* 全局事件委托：搜索触发、缺失双链提示、导航点击收起移动菜单 */
  document.addEventListener('click', function (e) {
    var skip = e.target.closest('.skip-link');
    if (skip) {
      e.preventDefault();
      var appEl = $('app');
      if (appEl) { appEl.focus({ preventScroll: true }); appEl.scrollIntoView({ block: 'start' }); }
      return;
    }

    // 点击展开菜单以外的空白区域时收起移动端菜单
    if (document.body.classList.contains('nav-open') && !e.target.closest('#mainNav') && !e.target.closest('#menuBtn')) {
      closeMobileNav();
    }

    var opener = e.target.closest('.js-open-search');
    if (opener) { e.preventDefault(); openSearch(); return; }

    // 当链接目标 hash 与当前 location.hash 完全一致时，浏览器不会触发 hashchange：
    // 对非页内锚点导航链接手动触发路由重绘（例如筛选后在 #/notes 下再点顶部「文章」恢复未筛选列表）
    var sameHashLink = e.target.closest('a[href^="#/"]');
    if (sameHashLink && !e.defaultPrevented && !sameHashLink.hasAttribute('data-anchor') && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      if (sameHashLink.hash === location.hash) {
        e.preventDefault();
        renderRoute();
        return;
      }
    }

    var miss = e.target.closest('a.wikilink.missing');
    if (miss) {
      e.preventDefault();
      showToast('这篇笔记还没写出来，先去别的篇目看看吧');
      return;
    }

    var navA = e.target.closest('#mainNav a');
    if (navA) closeMobileNav();
  });

  document.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.repeat && (e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') return;
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
      e.preventDefault();
      if (searchState.open) closeSearch(); else openSearch();
      return;
    }
    if (e.key === 'Escape') {
      if (lightboxState.open) { closeLightbox(); return; }
      if (searchState.open) { e.preventDefault(); closeSearch(); return; }
      if (document.body.classList.contains('nav-open')) {
        closeMobileNav();
        var mb = $('menuBtn');
        if (mb && mb.offsetParent !== null) mb.focus({ preventScroll: true });
      }
      return;
    }
    if (searchState.open) {
      if (e.key === 'Tab') {
        var modalEl = $('searchModal');
        var focusables = modalEl ? modalEl.querySelectorAll('input, button, a.search-item[href]') : [];
        if (focusables.length) {
          var first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          else if (!modalEl.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        }
        return;
      }
      // 仅刷新尚未完成的输入，避免回车时把方向键选中的结果重置为第一项。
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
        var value = $('searchInput').value;
        clearTimeout(searchState.timer);
        if (searchState.query !== value) drawSearchResults(value);
      }
      var items = searchState.results;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!items.length) return;
        searchState.index = e.key === 'ArrowDown'
          ? (searchState.index + 1) % items.length
          : (searchState.index - 1 + items.length) % items.length;
        var els = document.querySelectorAll('#searchResults .search-item');
        for (var i = 0; i < els.length; i++) {
          var on = i === searchState.index;
          els[i].classList.toggle('selected', on);
          if (on) els[i].scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Enter') {
        var activeEl = document.activeElement;
        // 焦点在按钮或结果链接上时交给原生 Enter 点击行为，避免在「Esc」按钮上回车误跳文章
        if (activeEl && (activeEl.tagName === 'BUTTON' || (activeEl.tagName === 'A' && activeEl.classList.contains('search-item')))) return;
        e.preventDefault();
        selectSearchResult(searchState.index);
      }
      return;
    }
    // 非输入状态下按 '/' 唤起搜索
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    var editing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
    if (e.key === '/' && !editing && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      openSearch();
    }
  });

  /* ==========================================================================
     路由主入口
     ========================================================================== */
  function renderRoute() {
    var r = parseRoute();
    if (tocRafId) { cancelAnimationFrame(tocRafId); tocRafId = 0; }
    clearTimeout(notesSearchTimer);
    closeMobileNav();
    // 路由变化时强制关闭可能开着的弹层，释放 body 滚动锁
    if (searchState.open) closeSearch();
    if (lightboxState.open) closeLightbox();
    var pageKey = (r.name === 'notfound') ? 'notes' : r.name;
    document.body.dataset.page = pageKey === 'notfound' ? 'notes' : pageKey;
    if (r.name === 'categories' || r.name === 'changelog' || r.name === 'tools' || r.name === 'about') {
      document.body.dataset.page = r.name;
    }
    setMarquee(r);
    syncNav(r);

    switch (r.name) {
      case 'home': renderHome(); break;
      case 'notes': renderNotes(r); break;
      case 'note': document.body.dataset.page = 'note'; renderNote(r.slug); break;
      case 'categories': renderCategories(); break;
      case 'tools': renderTools(); break;
      case 'changelog': renderChangelog(r); break;
      case 'about': renderAbout(); break;
      default: renderNotFound(r);
    }

    if (r.scrollTo) {
      var el = $(r.scrollTo);
      if (el) el.scrollIntoView({ behavior: 'instant' });
    } else if (!r.heading || !jumpToHeading(r.heading, false)) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      var appFocus = $('app');
      if (appFocus) {
        // 避免页面加载时抢焦点导致顶部跳动
        try { appFocus.focus({ preventScroll: true }); } catch (e) {}
      }
    }
    updateProgress();
  }

  initSearchModal();
  renderNotice();
  if (siteNav) syncNavHeight();
  window.addEventListener('hashchange', renderRoute);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderRoute);
  } else {
    renderRoute();
  }
})(window);
