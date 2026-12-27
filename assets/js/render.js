/* ============================================================
   SecRender —— 共享渲染模块
   ------------------------------------------------------------
   博客正文与后台编辑器预览共用同一套渲染链路：
     marked.parse → sanitize → enhance（代码块包装/高亮/复制、
     表格滚动容器、外链、标题锚点）
   目的是从机制上保证「编辑器所见 == 站点所渲染」，
   而不是靠人工对齐两套实现。

   依赖（需在此之前加载）：
     assets/vendor/marked.min.js
     assets/vendor/highlight.min.js
   对外暴露：window.SecRender
   ============================================================ */
(function (global) {
  'use strict';

  if (global.SecRender) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function qsa(sel, root) {
    return Array.prototype.slice.call(root.querySelectorAll(sel));
  }

  /* 作者在笔记里习惯写非标准语言名（```kali / ```mysql / ```shell）。
     highlight.js 只认规范名，这些块会整块无色。这里做一层别名：
     高亮用规范名，代码块右上角的角标仍显示作者写的原文。 */
  var LANG_ALIAS = {
    kali: 'bash', shell: 'bash', sh: 'bash', zsh: 'bash', console: 'bash', term: 'bash',
    'sql-fragment': 'sql', 'mysql-fragment': 'sql', sqli: 'sql',
    mysql: 'sql', pgsql: 'sql', postgres: 'sql', sqlite: 'sql', mssql: 'sql',
    js: 'javascript', ts: 'typescript', py: 'python', yml: 'yaml', md: 'markdown',
    linux: 'bash', nmap: 'bash', shell_session: 'bash', htaccess: 'apache'
  };

  /* 历史改名的双链别名（小写原标题 -> 现 slug）。
     主站、后台编辑器、单文件导出与 build.py 的链接图谱共用同一口径。 */
  var WIKI_ALIAS = {
    'sql注入原理与危害': 'sql注入原理',
    '情报收集入门（一）': '立项常见情报收集工具kali'
  };

  /* ------------------------------------------------------------
     SQL 片段补色
     ------------------------------------------------------------
     注入 payload 往往是一条没有闭合引号的残缺语句（' AND ASCII(...)），
     highlight.js 会把整段当成一个字符串 token，整块只剩一种颜色。
     这里只在「整块token数 <= 1」时补一层轻量分词：注释 / 字符串 /
     关键字 / 数字各挂一个 hljs-* 类，配色仍然交给主题 CSS，
     不引入自己的色值。
     ------------------------------------------------------------ */
  var SQL_WORD = /^(select|from|where|and|or|not|union|all|insert|update|delete|order|by|limit|group|having|join|ascii|substring|substr|length|database|sleep|benchmark|if|case|when|then|else|end|exists|like|in|is|null|count|version|user|current_user|table|schema|information_schema|concat|char|hex|md5|floor|rand|extractvalue|updatexml|load_file|outfile)$/i;

  function enrichFlatSql(code) {
    if (!code || !/language-sql/i.test(code.className || '')) return;
    if (code.dataset.painted === 'yes') return;
    // 编辑中的片段尚无缓存。把临时上下文限制在高亮输入，绝不写进复制原文。
    var raw = code.textContent;
    var first = raw.split('\n', 1)[0];
    if (code.dataset.fragment === 'yes' ||
        (/^\s*(?:-?\d+)?'\)*\s*(?:as|and|or|order|union|group|having|limit|select|where|from)\b/i.test(first) &&
         (first.match(/'/g) || []).length % 2 === 1)) {
      var end = raw.indexOf("'");
      if (end >= 0 && global.hljs && hljs.getLanguage('sql')) {
        var after = hljs.highlight(raw.slice(end + 1), { language: 'sql', ignoreIllegals: true });
        code.innerHTML = '<span class="hljs-string">' + esc(raw.slice(0, end + 1)) + '</span>' + after.value;
        code.dataset.highlighted = 'yes';
        return;
      }
    }
    if (code.querySelectorAll('span[class^="hljs-"]').length > 1) return;

    if (raw.length < 6) return;

    var out = '';
    /* 不切字符串：payload 里的单引号本来就不闭合，按字符串处理又会把整段吞成一个
       token。这里只分「注释 / 词 / 数字」，未闭合的引号按普通字符留在原地。 */
    var re = /(--[^\n]*|#[^\n]*)|([A-Za-z_][A-Za-z0-9_]*)|(\d+)/g;
    var last = 0;
    var m;
    while ((m = re.exec(raw))) {
      out += esc(raw.slice(last, m.index));
      if (m[1]) out += '<span class="hljs-comment">' + esc(m[1]) + '</span>';
      else if (m[2]) {
        out += SQL_WORD.test(m[2])
          ? '<span class="hljs-keyword">' + esc(m[2]) + '</span>'
          : esc(m[2]);
      } else if (m[3]) out += '<span class="hljs-number">' + esc(m[3]) + '</span>';
      last = m.index + m[0].length;
    }
    out += esc(raw.slice(last));

    code.innerHTML = out;
    code.setAttribute('data-highlighted', 'yes');
  }

  function escapeRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /* 检索关键词高亮：先转义 HTML 再包 <mark>，避免注入 */
  function highlight(text, query) {
    var safe = esc(text);
    var terms = String(query == null ? '' : query).trim().split(/\s+/)
      .filter(Boolean)
      .map(function (t) { return escapeRe(esc(t)); });
    if (!terms.length) return safe;
    try {
      return safe.replace(new RegExp('(' + terms.join('|') + ')', 'gi'), '<mark>$1</mark>');
    } catch (e) { return safe; }
  }

  /* ------------------------------------------------------------
     双向链接：[[笔记标题]] / [[笔记标题|显示文字]]
     ------------------------------------------------------------ */
  var WIKILINK_RE = /\[\[([^\[\]|]+?)(?:\|([^\[\]]+?))?\]\]/g;

  // 按 CommonMark 行首规则切分围栏代码块与行内代码，避免代码里的 [[..]]、HTML 或 ~~ 被误处理。
  // 所有分段拼回必须严格等于原文（含围栏边缘换行）。
  function splitCodeSegments(md) {
    var lines = String(md == null ? '' : md).replace(/\r\n?/g, '\n').split('\n');
    var segs = [], buf = [], fence = null;
    function flush(isCode) {
      if (buf.length) { segs.push({ code: isCode, text: buf.join('') }); buf = []; }
    }
    lines.forEach(function (line, index) {
      var m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      var part = line + (index + 1 < lines.length ? '\n' : '');
      if (!fence) {
        if (m && !(m[1].charAt(0) === '`' && m[2].indexOf('`') !== -1)) {
          flush(false);
          fence = { ch: m[1].charAt(0), len: m[1].length };
        }
        buf.push(part);
      } else {
        buf.push(part);
        if (m && m[1].charAt(0) === fence.ch && m[1].length >= fence.len && /^\s*$/.test(m[2])) {
          flush(true);
          fence = null;
        }
      }
    });
    flush(!!fence);

    var out = [];
    segs.forEach(function (seg) {
      if (seg.code) { out.push(seg); return; }
      seg.text.split(/(`+[^`\n]*`+)/g).forEach(function (piece, i) {
        if (!piece) return;
        out.push({ code: i % 2 === 1, text: piece });
      });
    });
    return out;
  }

  var titleMap = null;   // 小写标题 / slug -> slug

  function setNoteIndex(list) {
    titleMap = Object.create(null);
    (list || []).forEach(function (n) {
      if (!n) return;
      if (n.title) titleMap[String(n.title).trim().toLowerCase()] = n.slug;
      if (n.slug) titleMap[String(n.slug).trim().toLowerCase()] = n.slug;
    });
    // 别名只在目标 slug 真实存在于当前笔记索引时才生效
    var slugs = Object.create(null);
    Object.keys(titleMap).forEach(function (k) { slugs[titleMap[k]] = true; });
    Object.keys(WIKI_ALIAS).forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(titleMap, k) && slugs[WIKI_ALIAS[k]]) {
        titleMap[k] = WIKI_ALIAS[k];
      }
    });
  }

  function hasNoteIndex() { return !!titleMap; }

  function resolveLink(target) {
    if (!titleMap) return null;
    var k = String(target == null ? '' : target).trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(titleMap, k)) return titleMap[k];
    if (Object.prototype.hasOwnProperty.call(WIKI_ALIAS, k)) {
      var dest = WIKI_ALIAS[k];
      return Object.prototype.hasOwnProperty.call(titleMap, dest) ? titleMap[dest] : null;
    }
    return null;
  }

  /* 列出正文里的全部双向链接（含未解析的），供编辑器侧栏与测试使用 */
  function findWikiLinks(markdown) {
    var out = [];
    var src = String(markdown == null ? '' : markdown);
    splitCodeSegments(src).forEach(function (seg) {
      if (seg.code) return;
      var chunk = seg.text;
      var re = new RegExp(WIKILINK_RE.source, 'g');
      var m;
      while ((m = re.exec(chunk)) !== null) {
        var target = m[1].trim();
        out.push({
          target: target,
          label: (m[2] || m[1]).trim(),
          slug: resolveLink(target)
        });
      }
    });
    return out;
  }

  /* 把 [[..]] 展开成链接；未解析的渲染为「待创建」样式但保留文字。
     opts.wikiHref(slug) 可定制已解析链接的地址（导出单文件时指向页内锚点）；
     opts.wikiMissingHref 定制未解析链接的地址。 */
  function expandWikiLinks(markdown, opts) {
    if (!titleMap) return markdown;
    var o = opts || {};
    var hrefFor = (typeof o.wikiHref === 'function')
      ? o.wikiHref
      : function (slug) { return '#/note/' + encodeURIComponent(slug); };
    var missingHref = (o.wikiMissingHref != null) ? o.wikiMissingHref : '#/';

    return splitCodeSegments(markdown)
      .map(function (seg) {
        var chunk = seg.text;
        if (seg.code) return chunk;
        return chunk.replace(WIKILINK_RE, function (whole, target, label) {
          var text = String(label || target).trim();
          var slug = resolveLink(target);
          if (slug) {
            return '<a class="wikilink" href="' + esc(hrefFor(slug)) + '">' +
              esc(text) + '</a>';
          }
          return '<a class="wikilink missing" href="' + esc(missingHref) +
            '" title="尚未创建该笔记">' + esc(text) + '</a>';
        });
      })
      .join('');
  }

  /* ------------------------------------------------------------
     标题容错：ATX 标题的 # 之后必须跟空格（CommonMark 规定）。
     手写时很容易漏掉，写成 "##三、补充目录111" —— 这样只会渲染成
     普通段落：字号比 "## 一、" 小一截，也进不了目录。
     这里在解析前把缺失的空格补上。只认行首（≤3 空格缩进），
     并跟踪围栏代码块，避免改坏代码里的 # 注释。
     ------------------------------------------------------------ */
  var ATX_MISSING_SPACE_RE = /^( {0,3})(#{1,6})(?=[^#\s])/;

  /* 作者常把代码围栏紧贴句子（如 `响应为```html` 或闭合后紧跟 ` ```正常访问 `），
     按 CommonMark 会被当成跨段落行内代码吞掉大段正文。这里只整理非代码正文行的围栏位置，
     让围栏起始行与闭合行各自独立成行，不改写围栏内部任何代码。 */
  function normalizeFences(markdown, slug, sourceLines) {
    var source = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n');
    // 两处已确认的历史笔误只在对应文章、围栏仍不成对时修复。
    // 其他文章中的标题状注释和用长围栏包裹的 Markdown 示例必须原样保留。
    var unpaired = (source.match(/^ {0,3}```(?!`)/gm) || []).length % 2;
    if (unpaired && slug === 'sql注入实战') {
      source = source.replace(/^```sql[ \t]*\n(?=```bash[ \t]*$)/m, '');
    }
    var lines = source.split('\n');
    var out = [], fence = null;
    for (var i = 0; i < lines.length; i++) {
      // 编辑器可选的行号映射。紧贴正文的围栏拆成两行时，两行归属于同一源行。
      if (sourceLines) sourceLines[out.length] = i;
      var line = lines[i];
      if (!fence) {
        var mHead = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (mHead && !(mHead[1].charAt(0) === '`' && mHead[2].indexOf('`') !== -1)) {
          fence = { ch: mHead[1].charAt(0), len: mHead[1].length };
          out.push(line.replace(ATX_MISSING_SPACE_RE, '$1$2 '));
          continue;
        }
        // 句中开启围栏：正文文字 + ```lang 到行尾（且以常见语言标识结尾）
        var m = line.match(/^(.*\S)\s*(`{3,})([A-Za-z0-9+#_.\-]+)\s*$/);
        if (m && m[1].indexOf('`') < 0) {
          out.push(m[1]);
          fence = { ch: m[2].charAt(0), len: m[2].length };
          out.push(m[2] + m[3]);
          continue;
        }
        out.push(line.replace(ATX_MISSING_SPACE_RE, '$1$2 '));
      } else {
        if (unpaired && slug === 'sql注入四盲注' && fence.ch === '`' && fence.len === 3 &&
            /^###\s+1\.4\s+小结\s*$/.test(line)) {
          out.push('```');
          fence = null;
          out.push(line.replace(ATX_MISSING_SPACE_RE, '$1$2 '));
          continue;
        }
        // 闭合围栏后紧跟非空白文字才拆行（纯空白尾缀属于合法闭合围栏，绝不拆）
        var mc = line.match(/^ {0,3}(`{3,}|~{3,})([^\s`~].*)$/);
        if (mc && mc[1].charAt(0) === fence.ch && mc[1].length >= fence.len) {
          out.push(mc[1]);
          out.push(mc[2]);
          fence = null;
        } else {
          var mClose = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
          if (mClose && mClose[1].charAt(0) === fence.ch && mClose[1].length >= fence.len) fence = null;
          out.push(line);
        }
      }
    }
    return out.join('\n');
  }

  /* 安全 payload 原样显示：代码块与行内代码不动；正文 HTML 标签（除 <br> 外）一律转义为字面文本；~~ 防删除线。 */
  function protectPayloadLiterals(markdown) {
    return splitCodeSegments(markdown).map(function (seg) {
      if (seg.code) return seg.text;
      var txt = seg.text;
      txt = txt.replace(/<\/?([a-zA-Z][a-zA-Z0-9:-]*)(?:\s[^<>]*)?>/g, function (whole, tag) {
        if (/^(br)$/i.test(tag)) return whole;
        return whole.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      });
      txt = txt.replace(/~~/g, '\\~\\~');
      return txt;
    }).join('');
  }

  /* ------------------------------------------------------------
     HTML 净化：剥离脚本类标签与事件属性
     ------------------------------------------------------------ */
  var BANNED_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'form'];

  function sanitize(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html;

    BANNED_TAGS.forEach(function (tag) {
      qsa(tag, tpl.content).forEach(function (el) { el.remove(); });
    });

    var walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_ELEMENT);
    var node;
    while ((node = walker.nextNode())) {
      Array.prototype.slice.call(node.attributes).forEach(function (attr) {
        var name = attr.name.toLowerCase();
        var val = String(attr.value || '').replace(/\s/g, '').toLowerCase();
        if (name.indexOf('on') === 0) node.removeAttribute(attr.name);
        if (name === 'href' && /^(javascript|vbscript):/.test(val)) node.removeAttribute(attr.name);
      });
    }
    return tpl.innerHTML;
  }

  /* ------------------------------------------------------------
     复制到剪贴板（含无 Clipboard API 时的回退）
     ------------------------------------------------------------ */
  function fallbackCopy(text, done, failed) {
    var previous = document.activeElement;
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.inset = '0 auto auto 0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    var ok;
    try {
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      ok = !!(document.execCommand && document.execCommand('copy'));
    } catch (e) {
      ok = false;
    } finally {
      ta.remove();
      if (previous && previous.focus) previous.focus({ preventScroll: true });
    }
    if (ok) done();
    else failed();
  }

  function copyText(text, onDone, onError) {
    var done = onDone || function () {};
    var failed = onError || function () {};
    var fallback = function () { fallbackCopy(text, done, failed); };
    if (global.navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  /* ------------------------------------------------------------
     标题锚点 id
     ------------------------------------------------------------ */
  function slugifyHeading(text, used) {
    var base = String(text).trim().toLowerCase()
      .replace(/[^\w\u3400-\u9fff\uf900-\ufaff\u2460-\u2473\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^-|-$/g, '');
    if (!base) base = 'section';
    var id = base, i = 2;
    while (used[id]) { id = base + '-' + i++; }
    used[id] = true;
    return id;
  }

  /* ------------------------------------------------------------
     思维导图：把 ```mindmap 围栏代码块渲染为内联 SVG
     ------------------------------------------------------------
     语法：缩进决定层级，- / * / + 前缀可省略。
       ```mindmap
       中心主题
         分支 A
           子节点 A1
         分支 B
       ```
     布局：根节点居中，一级分支左右平分，同侧子树纵向堆叠（后序定 y，父节点居中）。
     配色按一级分支分配（.mm-b0 ~ .mm-b5），颜色与字体由 style.css 控制，
     因此自动跟随站点深浅主题；不在这里写死颜色。
     内容为空或只有空白时返回 null，调用方回退为普通代码块。
     ------------------------------------------------------------ */
  var MM = {
    font: 13,        // 字号，与 style.css 的 .mm-text 保持一致
    lineH: 18,       // 多行文本的行高
    padX: 12,        // 节点内水平留白（单侧）
    padY: 7,         // 节点内垂直留白（单侧）
    hGap: 46,        // 层级之间的水平间距
    vGap: 12,        // 同层节点之间的垂直间距
    maxUnits: 18,    // 单行最多容纳的「全角字宽」，超出则换行
    colors: 6        // 一级分支的配色数量，对应 .mm-b0 ~ .mm-b5
  };

  function mmRound(n) { return Math.round(n * 100) / 100; }

  /* 按视觉宽度计数：CJK / 全角记 1，ASCII 记 0.55 */
  function mmUnits(s) {
    var u = 0;
    for (var i = 0; i < s.length; i++) u += (s.charCodeAt(i) > 0x2e80) ? 1 : 0.55;
    return u;
  }

  function mmWrap(label) {
    var s = String(label == null ? '' : label).trim();
    if (!s) return [''];
    if (mmUnits(s) <= MM.maxUnits) return [s];
    var lines = [], cur = '', u = 0;
    for (var i = 0; i < s.length; i++) {
      var w = (s.charCodeAt(i) > 0x2e80) ? 1 : 0.55;
      if (u + w > MM.maxUnits && cur) { lines.push(cur); cur = ''; u = 0; }
      cur += s[i]; u += w;
    }
    if (cur) lines.push(cur);
    if (lines.length > 3) lines = lines.slice(0, 2).concat([lines.slice(2).join('')]);
    return lines;
  }

  function mmParse(text) {
    var stack = [], root = null;
    String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n').forEach(function (raw) {
      if (!raw.trim()) return;
      var indent = raw.match(/^[ \t]*/)[0].replace(/\t/g, '    ').length;
      var label = raw.trim().replace(/^[-*+]+\s+/, '').trim();
      if (!label) return;
      var node = { label: label, children: [], lines: mmWrap(label), branch: 0, side: 1 };
      if (!root) { root = node; stack = [{ indent: indent, node: node }]; return; }
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
      node.parent = stack[stack.length - 1].node;
      node.parent.children.push(node);
      stack.push({ indent: indent, node: node });
    });
    return root;
  }

  /* 后序计算子树占位高度：叶子 = 自身高度，否则 = max(自身高度, 子树总跨度) */
  function mmMeasure(node) {
    var w = 0;
    node.lines.forEach(function (l) { w = Math.max(w, mmUnits(l) * MM.font); });
    node.boxW = w + MM.padX * 2;
    node.boxH = node.lines.length * MM.lineH + MM.padY * 2;

    if (!node.children.length) { node.h = node.boxH; return node.h; }
    var span = 0;
    node.children.forEach(function (c, i) { span += mmMeasure(c) + (i ? MM.vGap : 0); });
    node.h = Math.max(node.boxH, span);
    return node.h;
  }

  /* 把子树放进 [top, top+node.h] 的纵向区间；父节点 y 取首尾子节点的中点 */
  function mmPlace(node, cx, top, side) {
    node.cx = cx;
    if (!node.children.length) { node.cy = top + node.h / 2; return; }
    var cursor = top;
    node.children.forEach(function (c) {
      mmPlace(c, cx + side * (node.boxW / 2 + MM.hGap + c.boxW / 2), cursor, side);
      cursor += c.h + MM.vGap;
    });
    node.cy = (node.children[0].cy + node.children[node.children.length - 1].cy) / 2;
  }

  function mmEach(node, fn) {
    fn(node);
    node.children.forEach(function (c) { mmEach(c, fn); });
  }

  function renderMindmap(text) {
    var root = mmParse(text);
    if (!root) return null;

    mmMeasure(root);
    root.branch = -1;                       // 根节点单独配色
    var kids = root.children;
    var rightN = Math.ceil(kids.length / 2);  // 一半在右、一半在左
    kids.forEach(function (c, i) {
      c.side = i < rightN ? 1 : -1;
      c.branch = i % MM.colors;
      (function stamp(n) {                  // 后代继承所属分支的颜色与展开方向
        n.children.forEach(function (k) { k.branch = c.branch; k.side = c.side; stamp(k); });
      })(c);
    });

    root.cx = 0;
    root.cy = 0;
    [1, -1].forEach(function (side) {
      var group = kids.filter(function (k) { return k.side === side; });
      if (!group.length) return;
      var total = 0;
      group.forEach(function (k, i) { total += k.h + (i ? MM.vGap : 0); });
      var cursor = root.cy - total / 2;
      group.forEach(function (k) {
        mmPlace(k, root.cx + side * (root.boxW / 2 + MM.hGap + k.boxW / 2), cursor, side);
        cursor += k.h + MM.vGap;
      });
    });

    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    mmEach(root, function (n) {
      minX = Math.min(minX, n.cx - n.boxW / 2);
      maxX = Math.max(maxX, n.cx + n.boxW / 2);
      minY = Math.min(minY, n.cy - n.boxH / 2);
      maxY = Math.max(maxY, n.cy + n.boxH / 2);
    });

    var edges = [], nodes = [];
    mmEach(root, function (n) {
      var cls = n.branch < 0 ? 'mm-root' : ('mm-b' + n.branch);

      if (n.parent) {
        var sx = n.cx - n.side * (n.boxW / 2);            // 子节点靠近父节点的一侧
        var ex = n.parent.cx + n.side * (n.parent.boxW / 2);
        var mx = (sx + ex) / 2;
        edges.push('<path class="mm-edge ' + cls + '" d="M' + mmRound(sx) + ',' + mmRound(n.cy) +
          ' C' + mmRound(mx) + ',' + mmRound(n.cy) +
          ' ' + mmRound(mx) + ',' + mmRound(n.parent.cy) +
          ' ' + mmRound(ex) + ',' + mmRound(n.parent.cy) + '"/>');
      }

      nodes.push(
        '<g class="mm-node ' + cls + '">' +
          '<rect x="' + mmRound(n.cx - n.boxW / 2) + '" y="' + mmRound(n.cy - n.boxH / 2) +
            '" width="' + mmRound(n.boxW) + '" height="' + mmRound(n.boxH) + '" rx="7" ry="7"/>' +
          '<text class="mm-text" x="' + mmRound(n.cx) + '" y="' +
            mmRound(n.cy - (n.lines.length - 1) * MM.lineH / 2) +
            '" text-anchor="middle" dominant-baseline="middle">' +
            n.lines.map(function (l, i) {
              return '<tspan x="' + mmRound(n.cx) + '"' + (i ? ' dy="' + MM.lineH + '"' : '') +
                '>' + esc(l) + '</tspan>';
            }).join('') +
          '</text>' +
        '</g>'
      );
    });

    var pad = 8;
    var box = document.createElement('div');
    box.className = 'mindmap';
    box.innerHTML =
      '<svg class="mm-svg" viewBox="' + mmRound(minX - pad) + ' ' + mmRound(minY - pad) + ' ' +
      mmRound(maxX - minX + pad * 2) + ' ' + mmRound(maxY - minY + pad * 2) +
      '" role="img" aria-label="' + esc(root.label) + ' 的思维导图">' +
      '<g class="mm-edges">' + edges.join('') + '</g>' +
      '<g class="mm-nodes">' + nodes.join('') + '</g>' +
      '</svg>';
    return box;
  }

  /* ------------------------------------------------------------
     后处理：把 marked 的原始输出增强为站点最终形态
     返回标题列表（供生成目录使用）
     ------------------------------------------------------------ */
  function enhance(root, opts) {
    var o = opts || {};
    var used = {};
    var headings = [];

    if (o.headingIds !== false) {
      qsa('h1, h2, h3, h4', root).forEach(function (h) {
        if (!h.textContent.trim()) return;
        var base = slugifyHeading(h.textContent, used);
        // 单文件导出会把多篇笔记放进同一文档，需加前缀避免 id 冲突
        var id = o.idPrefix ? o.idPrefix + base : base;
        h.id = id;
        headings.push({ id: id, text: h.textContent.trim(), level: parseInt(h.tagName.slice(1), 10) });
      });
    }

    /* 代码块：包裹容器 + 语言标签 + 复制按钮 + 语法高亮
       与站点文章页的呈现完全一致 */
    qsa('pre', root).forEach(function (pre) {
      if (pre.parentNode && pre.parentNode.classList.contains('code-block')) return;

      var code = pre.querySelector('code');
      var rawLang = '';
      if (code) {
        var m = (code.className || '').match(/language-([\w+#.-]+)/i);
        if (m) rawLang = m[1].toLowerCase();
      }
      /* 别名解析后再高亮：块类名同步改成规范名，
         这样 hljs 后加载完走 applyHighlight() 重扫时也能命中 */
      var lang = LANG_ALIAS[rawLang] || rawLang;
      if (code && lang && lang !== rawLang) code.className = 'language-' + lang;

      /* 思维导图：整体替换为内联 SVG，不套代码块容器、不加复制按钮。
         内容为空时 renderMindmap 返回 null，自动回退成普通代码块。 */
      if (rawLang === 'mindmap' && o.mindmap !== false) {
        var diagram = renderMindmap(code ? code.textContent : pre.textContent);
        if (diagram) { pre.parentNode.replaceChild(diagram, pre); return; }
      }

      var wrap = document.createElement('div');
      wrap.className = 'code-block riso-code';
      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(pre);

      // 缓存只切分现有的文本节点。缺失或过期时仍保留原有的高亮回退。
      if (code && /^(?:sql-fragment|mysql-fragment|sqli)$/.test(rawLang)) code.dataset.fragment = 'yes';
      var painted = code && global.SecCode && global.SecCode.paint(code, rawLang);
      if (!painted && lang && global.hljs && hljs.getLanguage(lang)) {
        try { hljs.highlightElement(code); } catch (e) { /* 忽略单个块的高亮失败 */ }
        if (code) enrichFlatSql(code);
      }

      var toolbar = document.createElement('div');
      toolbar.className = 'code-toolbar';
      wrap.insertBefore(toolbar, pre);

      var tag = document.createElement('span');
      tag.className = 'code-lang';
      tag.textContent = rawLang || 'text';
      toolbar.appendChild(tag);

      if (code) {
        var source = code.textContent;
        // marked adds a closing newline. Keep it for copying but omit its virtual line.
        var lineCount = source.replace(/\n$/, '').split('\n').length;
        wrap.dataset.size = lineCount === 1 ? 'single' : lineCount < 5 ? 'short' : 'long';
        var gutter = document.createElement('span');
        gutter.className = 'code-gutter';
        gutter.setAttribute('aria-hidden', 'true');
        gutter.textContent = Array.from({ length: lineCount }, function (_, i) { return i + 1; }).join('\n');
        pre.insertBefore(gutter, code);
        pre.setAttribute('tabindex', '0');
      }

      if (o.copyBtn !== false) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'copy-btn';
        btn.textContent = '复制';
        btn.setAttribute('aria-label', '复制代码');
        btn.setAttribute('aria-live', 'polite');
        btn.addEventListener('click', function () {
          var text = code ? code.textContent : pre.textContent;
          function feedback(message, success) {
            btn.textContent = message;
            btn.classList.toggle('done', success);
            btn.classList.toggle('failed', !success);
            btn.setAttribute('aria-label', message);
            if (success) btn.dispatchEvent(new CustomEvent('seccodecopied', { bubbles: true }));
            clearTimeout(btn.copyReset);
            btn.copyReset = setTimeout(function () {
              btn.textContent = '复制';
              btn.classList.remove('done', 'failed');
              btn.setAttribute('aria-label', '复制代码');
            }, 1600);
          }
          copyText(text, function () { feedback('已复制', true); },
            function () { feedback('复制失败', false); });
        });
        toolbar.appendChild(btn);
      }
    });

    /* 表格：包裹滚动容器，避免宽表撑破正文 */
    qsa('table', root).forEach(function (t) {
      if (t.parentNode && t.parentNode.classList.contains('table-wrap')) return;
      var w = document.createElement('div');
      w.className = 'table-wrap';
      t.parentNode.insertBefore(w, t);
      w.appendChild(t);
    });

    /* 外链新窗口打开 */
    if (o.openExternalLinks !== false) {
      qsa('a[href]', root).forEach(function (a) {
        var href = a.getAttribute('href') || '';
        if (/^https?:\/\//i.test(href)) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        }
      });
    }

    return headings;
  }

  /* 是否具备可用的 Markdown 解析器 */
  var _markedInst = null;
  function getMarked() {
    if (_markedInst) return _markedInst;
    var g = global.marked;
    if (!g) return g;
    try {
      var inst = (typeof g.Marked === 'function') ? new g.Marked({ gfm: true }) : null;
      if (inst && typeof inst.use === 'function') {
        inst.use({ tokenizer: { del: function () { return undefined; } } });
        _markedInst = inst;
        return _markedInst;
      }
    } catch (e) {}
    _markedInst = { parse: function (md) { return g.parse(md); } };
    return _markedInst;
  }

  function available() {
    return !!(global.marked && typeof global.marked.parse === 'function');
  }

  /* ------------------------------------------------------------
     主入口：把 Markdown 渲染进指定容器
     ------------------------------------------------------------ */
  function render(markdown, root, opts) {
    if (!root) return [];

    if (!available()) {
      root.innerHTML = '<pre class="render-fallback">' + esc(markdown) + '</pre>';
      return [];
    }

    // 仅编辑器请求块位置。复用本次解析，不往正文 HTML 插标记或再跑一次解析器。
    var tokens, hooks, sourceLines;
    if (opts && typeof opts.onBlocks === 'function' && typeof global.marked.Hooks === 'function') {
      sourceLines = [];
      hooks = new global.marked.Hooks();
      hooks.processAllTokens = function (items) { tokens = items; return items; };
    }
    var normalized = normalizeFences(markdown, opts && opts.slug, sourceLines);
    var mdSrc = expandWikiLinks(protectPayloadLiterals(normalized), opts);
    var parser = getMarked();
    var raw = hooks ? parser.parse(mdSrc, { hooks: hooks }) : parser.parse(mdSrc);
    root.innerHTML = sanitize(raw);
    var headings = enhance(root, opts);
    if (tokens) opts.onBlocks(tokens, mdSrc, sourceLines);
    return headings;
  }

  global.SecRender = {
    render: render,
    enhance: enhance,
    sanitize: sanitize,
    available: available,
    copyText: copyText,
    highlight: highlight,
    enrichSql: enrichFlatSql,
    slugifyHeading: slugifyHeading,
    normalizeHeadings: normalizeFences,
    splitCodeSegments: splitCodeSegments,
    protectPayloadLiterals: protectPayloadLiterals,
    WIKI_ALIAS: WIKI_ALIAS,
    LANG_ALIAS: LANG_ALIAS,
    esc: esc,
    renderMindmap: renderMindmap,
    /* 双向链接 */
    setNoteIndex: setNoteIndex,
    hasNoteIndex: hasNoteIndex,
    resolveLink: resolveLink,
    findWikiLinks: findWikiLinks,
    expandWikiLinks: expandWikiLinks
  };
})(window);
