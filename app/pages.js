/* 路由、首页与章节页渲染（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppPages = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  
  function parseHash() {
    var p = (location.hash || '#/').replace(/^#\/?/, '').split('/').filter(Boolean);
    if (p[0] === 'c' && p[1]) {
      if (p[2] === 'exp' && p[1]) return { page: 'exp', id: p[1] };      // #/c/4.1.1/exp
      if (p[3] === 'exp' && p[2]) return { page: 'exp', id: p[2] };      // #/c/4/4.1.1/exp
      if (p[2]) return { page: 'clause', id: p[2] };
      return { page: 'chapter', code: p[1] };
    }
    return { page: 'home' };
  }
  function go(h) { if (location.hash === h) route(); else location.hash = h; }
  /* 异步导入/模型识别完成后，只有用户当前仍停在这条条文页才重绘正文；
     否则会把手动切到的首页/其他条文 DOM 覆盖掉，而 CUR 还指着原页面（CUR 与 DOM 脱节）。 */
  function renderClauseIfCurrent(id) {
    if (__app.CUR && __app.CUR.page === 'clause' && __app.CUR.id === id) {
      try { __app.renderClause(id); return true; } catch (e) { try { console.error(e); } catch (e2) { } }
    }
    return false;
  }
     /* 跳到得分表后要高亮的条文 */
  function route() {
    __app.CUR = parseHash();
    window.scrollTo(0, 0);
    try {
      if (__app.CUR.page === 'home') renderHome();
      else if (__app.CUR.page === 'chapter') renderChapter(__app.CUR.code);
      else if (__app.CUR.page === 'clause') __app.renderClause(__app.CUR.id);
      else if (__app.CUR.page === 'exp') __app.renderExp(__app.CUR.id);
      renderTopMid();
      renderNav();
    } catch (e) {
      /* 渲染抛错时不留白屏：给一个能自救的错误页（清掉本机存档后重载） */
      try { console.error(e); } catch (e2) { }
      __app.view.innerHTML = '<div class="card" style="max-width:620px;margin:48px auto"><div class="card-hd">' +
        '<h2>数据异常</h2></div><div class="card-bd" style="line-height:1.9">' +
        '<p>这份数据里有无法识别的内容，页面渲染中断了：</p>' +
        '<p style="color:var(--danger);font-size:12.5px">' + __app.esc(String((e && e.message) || e)) + '</p>' +
        '<p>可以先尝试「重置本机存档」（不会删除你已经保存的 .gbr 文件），然后重新打开文件。</p>' +
        '<p style="margin-top:16px"><a class="btn sm accent" id="btnResetStore">重置本机存档并重载</a></p>' +
        '</div></div>';
    }
  }
  function renderTopMid() {
    var T = __app.totals();
    var starTxt = T.finalStar ? __app.STARNAME[T.finalStar]
      : (T.ctlN ? (T.q >= 60 ? '条件未满足' : '未达星级')
        : (T.ctlPending ? '星级待确认' : (T.q >= 60 ? '条件未满足' : '未达星级')));
    var starCls = T.finalStar ? 'gold' : (T.ctlN ? (T.q >= 60 ? 'red' : 'gray') : (T.ctlPending ? 'gold' : (T.q >= 60 ? 'red' : 'gray')));
    document.getElementById('topbarMid').innerHTML =
      '<span class="pill">总得分 <b style="font-size:13px">' + T.q + '</b> / 107</span>' +
      '<span class="pill ' + starCls + '">' + starTxt + '</span>' +
      (T.ctlPending ? '<span class="pill gold">控制项待确认 ' + T.ctlPending + ' 条</span>' : '') +
      (T.ctlN ? '<span class="pill red">控制项不达标 ' + T.ctlN + ' 条</span>' : '');
  }
  function refreshTopNav() {
    if (typeof renderTopMid === 'function') renderTopMid();
    if (typeof renderNav === 'function') renderNav();
  }

  /* ================= home ================= */
  function mfListRowsHTML(k) {
    var P = __app.S.project || {};
    var lines = String(P[k] || '').split(/\r?\n/);
    if (!lines.length) lines = [''];
    var h = '';
    lines.forEach(function (ln, li) {
      var ph = k === 'partners' ? (li === 0 ? '点击填写（设计、咨询等单位）' : '再填一个') : (li === 0 ? '点击填写' : '再填一个');
      h += '<div class="mf-row"><input data-mf-k="' + k + '" data-mf-i="' + li + '" value="' + __app.esc(ln) + '"' +
        ' placeholder="' + ph + '">' +
        '<b class="mf-btn" data-mf-add="' + k + '" title="在下面加一行">＋</b>' +
        /* 只有一行时 ✕ 隐藏但仍占位，保证各字段输入框宽度一致 */
        (lines.length > 1
          ? '<b class="mf-btn del" data-mf-del="' + k + '" data-mf-ri="' + li + '" title="删除这一行">✕</b>'
          : '<b class="mf-btn del" style="visibility:hidden">✕</b>') +
        '</div>';
    });
    return h;
  }

  function szZ() {
    if (!__app.S.project) __app.S.project = {};
    if (!__app.S.project.sz || typeof __app.S.project.sz !== 'object' || Array.isArray(__app.S.project.sz)) __app.S.project.sz = {};
    return __app.S.project.sz;
  }
  function rvZ() {
    if (!__app.S.project) __app.S.project = {};
    if (!__app.S.project.rv || typeof __app.S.project.rv !== 'object' || Array.isArray(__app.S.project.rv)) __app.S.project.rv = {};
    return __app.S.project.rv;
  }

  function renderHome() {
    var P = __app.S.project, T = __app.totals();
    var h = '';

    h += '<div class="crumb"><span>首页</span><span class="sep">/</span><span>项目自评总述</span></div>';
    h += '<div class="hero">';

    h += '<div class="card" style="margin-bottom:0"><div class="card-hd"><h2>项目基本信息</h2>' +
      '<span class="sub">一、自评总述</span><span class="spacer"></span>' +
      '<button type="button" class="btn sm ghost no-print" data-sn-open="ev" data-sn-cid="" title="统一上传历史项目范例并查看、删除全部条文范例">📚 范例库上传/删除</button>' +
      '<a class="btn sm ghost no-print" id="btnImportReport" title="导入历史报告，预览后确认">⬆ 导入历史报告</a>' +
      '</div><div class="card-bd"><div class="form-grid">';
    /* 模板封面没有「编制单位 / 编制人」这一栏，填了也导不出去，干脆不显示 */
    var F = [['name', '项目名称（必填）'], ['builder', '建设单位名称'], ['partners', '参与单位名称'], ['reviewUnit', '审图单位名称'],
    ['type', '建筑类型'], ['level', '项目自评等级']];
    F.forEach(function (fd) {
      /* 项目名称、建设单位、参与单位、审图单位独占整行 */
      var k = fd[0], full = (k === 'name' || k === 'builder' || k === 'partners' || k === 'reviewUnit');
      h += '<div class="field' + (full ? ' full' : '') + '"><label>' + fd[1] + '</label>';
      if (k === 'type' || k === 'level') {
        var curVal = P[k] || '';
        var opts = k === 'type' ? ['', '住宅建筑', '公共建筑', '住宅+公建混合'] : ['', '基本级', '一星级', '二星级', '三星级'];
        h += '<select data-p="' + k + '">' + opts.map(function (o) {
          return '<option value="' + __app.esc(o) + '"' + (curVal === o ? ' selected' : '') + '>' + (o || '— 请选择 —') + '</option>';
        }).join('') + '</select>';
        if (k === 'level') h += '<div class="grade-hint" id="gradeHint">' + __app.gradeHintHTML(T) + '</div>';
      } else if (k === 'builder' || k === 'partners') {
        /* 建设单位 / 参与单位：一行一个，右下角「＋」自己加行、「✕」删掉多余行 */
        h += '<div class="mf-list" data-mf="' + k + '">' + mfListRowsHTML(k) + '</div>';
      } else {
        h += '<input data-p="' + k + '" value="' + __app.esc(P[k] || '') + '"' + (k === 'reviewUnit' ? ' placeholder="如：施工图审查机构"' : '') + '>';
      }
      h += '</div>';
    });
    h += '</div></div></div>';

    h += '<div class="card" style="margin-bottom:0"><div class="card-hd"><h2>总得分 Q</h2>' +
      '<span class="sub">（Q0+Q1+…+Q5+QA）/10</span></div><div class="card-bd">' +
      '<div class="score-big"><div class="num" id="bigQ">' + T.q + '<small>/107</small></div>' +
      '<div class="cap">控制项 达标 ' + T.ctlOK + '/' + T.ctl + ' · 待确认 ' + T.ctlPending +
      (T.ctlN ? ' · 不达标 ' + T.ctlN : '') + ' · 评分项合计 ' + T.scoreSum + ' 分</div>' +
      '<div class="star-row">' + [1, 2, 3].map(function (i) {
        return '<span class="star' + (T.finalStar >= i ? ' on' : '') + '">★</span>';
      }).join('') + '</div>' +
      '<div style="margin-top:10px"><span class="pill ' + (T.finalStar ? 'gold' : (T.ctlPending && !T.ctlN ? 'gold' : 'gray')) + '">' +
      (T.finalStar ? '按当前数据：' + __app.STARNAME[T.finalStar] : (T.ctlPending && !T.ctlN ? '控制项待确认' : '未达到星级要求')) + '</span></div></div>';
    var ps = __app.progressStats ? __app.progressStats() : { scored: 0, zero: 0, unfilled: 0, na: 0, scoringTotal: 0, controls: 0, ctlOK: 0, ctlPending: 0, ctlN: 0, notes: 0 };
    var psDone = ps.scored + ps.zero;
    var psPct = Math.round(psDone / (ps.scoringTotal || 1) * 100);
    var progHtml = '<div class="kv"><dt>填写进度</dt><dd>' +
      '<div style="height:6px;background:var(--line-2);border-radius:99px;overflow:hidden">' +
      '<i class="prog" style="display:block;height:100%;width:' + psPct + '%;background:linear-gradient(90deg,#1f7a4d,#2f9e68)"></i></div>' +
      '<div id="progStats" style="font-size:11.5px;color:var(--ink-3);line-height:1.75;margin-top:4px">' +
      '评分项：已得分 <b>' + ps.scored + '</b> 条 · 已评价 0 分 <b>' + ps.zero + '</b> 条 · 未填写 <b>' + ps.unfilled + '</b> 条 · 不参评 <b>' + ps.na + '</b> 条' +
      '（已评价合计 ' + psDone + ' / ' + ps.scoringTotal + ' 条，' + psPct + '%）</div>' +
      '<div id="ctlProgress" style="font-size:11.5px;color:var(--ink-3);line-height:1.75">' +
      '控制项：达标 <b>' + ps.ctlOK + '</b> / ' + ps.controls + ' 条 · 待确认 <b>' + ps.ctlPending + '</b> 条' +
      (ps.ctlN ? ' · 不达标 <b>' + ps.ctlN + '</b> 条' : '') +
      '；一般规定 ' + ps.notes + ' 条不计分</div></dd></div>';
    h += progHtml;
    var ctlHint = '';
    if (T.ctlN) ctlHint += '<b style="color:var(--danger)">存在 ' + T.ctlN + ' 条不达标控制项，不满足绿色建筑评价前提。</b>';
    if (T.ctlPending) ctlHint += (ctlHint ? '<br>' : '') +
      '<b style="color:var(--gold)">还有 ' + T.ctlPending + ' 条控制项待确认；全部确认达标前不判定星级，Q0 基础分暂不计入。</b>' +
      ' <button type="button" class="btn sm accent ctl-bulk" data-ctl-all="*">全部设为达标（' + T.ctlPending + '）</button>';
    if (!ctlHint) ctlHint = '控制项全部达标，满足评价前提。';
    h += '<div class="hint">' + ctlHint +
      (T.scoreSum > 0 && T.fails.length ? '<br><b style="color:var(--danger)">30% 门槛未满足：</b>' + T.fails.join('；') : '') +
      '<br>星级判定：Q≥60 一星、≥70 二星、≥85 三星，且每类指标评分项得分不低于该类满分的 30%。</div>';
    h += '</div></div></div>';

    /* 表1 · 自评总述 */
    h += '<div class="card"><div class="card-hd"><h2>表 1　绿色建筑技术要求自评</h2>' +
      '<span class="sub">3.2.8 条 · 一/二/三星级应满足的技术要求</span><span class="spacer"></span>' +
      '<a class="btn sm primary no-print" data-go="#/c/3.2.8/exp" title="查看 3.2.8 条文说明与技术细则">📖 条文说明</a>' +
      '<span class="pill ' + (T.finalStar ? 'gold' : 'gray') + '">按当前数据 Q=' + T.q + '　' +
      (T.finalStar ? __app.STARNAME[T.finalStar] : (T.ctlPending && !T.ctlN ? '控制项待确认' : '未达星级')) + '</span></div><div class="card-bd">' +
      '<div class="ev-p" style="line-height:1.95">' + __app.esc(__app.D.meta.summary || '') + '</div>' +
      techTableHTML() +
      '<div class="hint" style="margin-top:10px">' + (__app.D.meta.notes || []).map(__app.esc).join('<br>') + '</div>' +
      '</div></div>';

    /* 表2 */
    h += '<div class="card"><div class="card-hd"><h2>表 2　项目自评得分情况</h2>' +
      '<span class="sub">预评价阶段参评项总分 107 分</span><span class="spacer"></span>' +
      '<span class="pill">Q0 基础分 400</span></div><div class="card-bd tight"><div class="scroll-x">' +
      '<table class="tbl"><thead><tr><th style="width:132px">项目</th><th class="num">控制项<br>基础分值 Q0</th>' +
      __app.CH.map(function (c) { return '<th class="num">' + c.name + '<br>' + (c.code === '9' ? 'QA' : 'Q' + (c.code - 3)) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      '<tr><td>满分</td><td class="num">400</td>' +
      __app.CH.map(function (c) { return '<td class="num">' + c.eff + '</td>'; }).join('') + '</tr>' +
      '<tr><td>自评得分</td><td class="num"><b>' + (T.allCtl ? 400 : 0) + '</b>' +
      (T.ctlPending && !T.ctlN && !T.allCtl ? ' <span style="font-size:11px;color:var(--gold)">待确认</span>' : '') + '</td>' +
      __app.CH.map(function (c) {
        var sc = T.t[c.code] || 0;
        var filled = c.code !== '9' && __app.chHasScore(__app.CS.filter(function (x) { return x.ch === c.code; }));
        var low = filled && __app.below30(c.code, sc);
        return '<td class="num' + (low ? ' cell-low' : '') + '"><b style="color:' + (low ? 'var(--danger)' : 'var(--brand)') + ';font-size:15px">' + __app.r1(sc) + '</b></td>';
      }).join('') + '</tr>' +
      '<tr><td>评分最低分<br><span class="th-note">各类满分×30%</span></td><td class="num" style="color:var(--ink-3)">—</td>' +
      __app.CH.map(function (c) {
        if (c.code === '9') return '<td class="num" style="color:var(--ink-3)">—</td>';
        var sc = T.t[c.code] || 0, floor = c.eff * 0.3;
        var filled = __app.chHasScore(__app.CS.filter(function (x) { return x.ch === c.code; }));
        var low = filled && __app.below30(c.code, sc);
        return '<td class="num' + (low ? ' cell-low' : '') + '"' + (low ? ' style="color:var(--danger)"' : (sc > 0 ? '' : ' style="color:var(--ink-3)"')) +
          ' title="' + c.name + '评分项满分 ' + c.eff + ' 分，不低于 30% 即 ' + __app.r1(floor) + ' 分">' +
          (sc > 0 ? '≥' : '≥') + __app.r1(floor) + '</td>';
      }).join('') + '</tr>' +
      '<tr class="total"><td>总得分 Q</td><td colspan="7" class="num" style="font-size:15px">' + T.q +
      '　　自评星级：' + (P.level ? __app.esc(P.level) : '未选择') + '</td></tr>' +
      '</tbody></table></div>' +
      '<div class="brief-box"><div class="brief-hd"><label>简要说明建筑功能、项目投资、用地面积、建筑面积、结构形式、建筑高度、建筑层数、单栋建筑个数等：</label>' +
      '<button type="button" class="btn sm ghost btn-clean-ta" data-clean-ta="textarea[data-p=\'brief\']" title="合并从 PDF 复制粘贴带来的句中断行，保留自然分段">整理断行</button></div>' +
      '<textarea data-p="brief" placeholder="如：本项目为研发办公，总投资 2.6 亿元，用地面积 1.8 万 m²，总建筑面积 3.2 万 m²，钢筋混凝土框架结构，地上 12 层、地下 2 层，建筑高度 49.5m，共 2 栋。">' +
      __app.esc(P.brief || '') + '</textarea></div></div></div>';

    /* 深圳专篇补充资料：只放没有自动来源的少量字段，紧跟在表 2 之后 */
    var Z = szZ();
    var szF = [
      ['areaAbove', '地上建筑面积（㎡）', '如：30000'],
      ['areaBelow', '地下建筑面积（㎡）', '如：6000'],
      ['areaTotal', '总建筑面积（㎡）', '如：36000（不分地上地下时填）'],
      ['dailyWater', '平均日生活用水量（m3/㎡·a）', '如：0.65']
    ];
    h += '<div class="card" id="szCard"><div class="card-hd"><h2>深圳专篇补充资料</h2></div><div class="card-bd">' +
      '<div class="form-grid">';
    szF.forEach(function (fd) {
      h += '<div class="field"><label>' + fd[1] + '</label>' +
        '<input data-sz="' + fd[0] + '" inputmode="decimal" value="' + __app.esc(Z[fd[0]] || '') + '" placeholder="' + fd[2] + '"></div>';
    });
    h += '</div></div></div>';

    /* 二、项目效果图 */
    var sc = __app.S.scene || {};
    h += '<div class="card"><div class="card-hd"><h2>二、项目效果图</h2>' +
      '<span class="sub">需标示申报范围</span></div><div class="card-bd">' +
      '<div class="img-row" style="margin-top:0">' +
      imgBoxHTML(1, '1：项目效果图', '竣工；申报对象为部分时，应在整体中标示申报范围', sc.img1) +
      imgBoxHTML(2, '2：项目总平面图', '申报对象为部分时，应在整体中标示申报范围', sc.img2) +
      '</div></div></div>';

    __app.view.innerHTML = h;
    __app.autoSizeAll(__app.view);
  }

  function techTableHTML() {
    var t = __app.D.meta.tech;
    if (!t) return '';
    var st = __app.S.tech || {};
    var o = '<div class="scroll-x" style="margin-top:4px"><table class="tbl tech-tbl">' +
      '<colgroup><col style="width:19%"><col style="width:10%"><col style="width:9%"><col style="width:9%">' +
      '<col style="width:20%"><col style="width:16.5%"><col style="width:16.5%"></colgroup><thead><tr>';
    t.head.forEach(function (c) {
      var v = c.v || '项目';
      o += '<th' + (c.s > 1 ? ' colspan="' + c.s + '"' : '') +
        (c.v ? '' : ' style="width:23%"') + '>' + __app.esc(v) + '</th>';
    });
    o += '</tr></thead><tbody>';
    t.rows.forEach(function (row, ri) {
      o += '<tr>';
      row.forEach(function (c) {
        o += '<td' + (c.s > 1 ? ' colspan="' + c.s + '"' : '') +
          (c.s >= 4 ? ' style="font-size:12.5px;color:var(--ink-2)"' : '') + '>' + __app.esc(c.v) + '</td>';
      });
      ['a', 'b'].forEach(function (k, ki) {
        var v = (st[ri] || {})[k] || '';
        var tl = (__app.D.meta.loc.tech[ri] || [])[ki];
        /* 用多行框：内容长了自动换行、整个格都能看到，不再是单行 input 只显示一截 */
        o += '<td><textarea class="fill ta-fill" rows="1" data-tk="' + ri + '.' + k + '"' +
          (tl != null ? ' data-loc="' + __app.esc(tl) + '"' : '') +
          ' placeholder="' + (k === 'a' ? '点击填写自评情况' : '点击填写证明路径') + '">' +
          __app.esc(v) + '</textarea></td>';
      });
      o += '</tr>';
    });
    o += '</tbody></table></div>';
    return o;
  }

  function imgBoxHTML(idx, title, tip, img) {
    var safeSrc = (img && typeof img.data === 'string' &&
      /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,[A-Za-z0-9+/=\s]+$/i.test(img.data))
      ? img.data : '';
    var has = !!safeSrc;
    return '<div class="img-box' + (has ? ' has' : '') + '" data-imgbox="' + idx + '">' +
      '<div class="img-hd"><b>' + title + '</b><span>' + tip + '</span></div>' +
      '<div class="img-body">' +
      (has ? '<img src="' + __app.esc(safeSrc) + '" alt="">'
        : '<div class="img-empty" data-imgpick="' + idx + '">点击选择图片<small>JPG / PNG，自动压缩至 1400px</small></div>') +
      '</div><div class="img-ops">' +
      '<a class="btn sm" data-imgpick="' + idx + '">' + (has ? '更换图片' : '选择图片') + '</a>' +
      (has ? '<a class="btn sm ghost" data-imgdel="' + idx + '">删除</a>' : '') +
      '</div></div>';
  }

  function compressImage(file, cb) {
    var reader = new FileReader();
    reader.onload = function (e) {
      var img = new Image();
      img.onload = function () {
        var maxW = 1400, w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height;
        if (w > maxW) { hh = Math.round(hh * maxW / w); w = maxW; }
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = hh;
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, hh);
        ctx.drawImage(img, 0, 0, w, hh);
        cb(cv.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { __app.toast('图片读取失败'); };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  /* 图片异步压缩完成后必须落回发起选择时的文档，不能写当前全局 S：
     用户在处理期间切到别的标签时，图片应仍写入原报告，避免串效果图。 */
  function applyPickedImage(myDoc, idx, dataUrl, name) {
    var d = myDoc && __app.DOCS.indexOf(myDoc) >= 0 ? myDoc : null;
    if (!d) { __app.toast('原报告标签已关闭，图片未写入'); return false; }
    var active = (d === __app.DOCS[__app.ACTIVE]) && (__app.S === d.S);
    var target = active ? __app.S : (d.S || (d.S = {}));
    target.scene = target.scene || {};
    target.scene['img' + idx] = { data: dataUrl, ext: 'jpeg', name: name };
    if (active) {
      __app.save(); renderHome(); __app.toast('已添加图片');
    } else {
      d._bodyDirty = true; d._curSig = null; d._sigDirty = true;
      __app.persistDocs();
      __app.renderTabs();
      __app.toast('已添加图片到「' + __app.docName(d) + '」');
    }
    return true;
  }

  function pickImage(idx) {
    var myDoc = __app.DOCS[__app.ACTIVE] || null;
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > 12 * 1024 * 1024) { __app.toast('图片过大（>12MB）'); return; }
      compressImage(f, function (dataUrl) {
        applyPickedImage(myDoc, idx, dataUrl, f.name);
      });
    };
    inp.click();
  }

  function renderNav() {
    var nav = document.getElementById('nav');
    if (!nav) return;
    var cur = __app.CUR;
    var items = [{ c: '', n: '总览' }].concat(__app.CH.map(function (c) {
      return { c: c.code, n: c.name };
    }));
    var curCh = cur.page === 'chapter' ? cur.code : (cur.page === 'clause' || cur.page === 'exp') && __app.BY[cur.id] ? __app.BY[cur.id].ch : null;
    var homeOn = cur.page === 'home' || (cur.page === 'exp' && cur.id === '3.2.8');
    nav.innerHTML = items.map(function (it) {
      var on = it.c === '' ? homeOn : curCh === it.c;
      var href = it.c ? '#/c/' + it.c : '#/';
      return '<a class="' + (on ? 'on' : '') + '" href="' + href + '" data-go="' + href + '"' +
        (on ? ' aria-current="page"' : '') + '>' +
        (it.c ? '<i>' + it.c + '</i>' : '') + it.n + '</a>';
    }).join('');
  }

  /* ================= chapter ================= */
  function refreshChapterMeta() {
    if (__app.CUR.page !== 'chapter') return;
    var ch = __app.CHMAP[__app.CUR.code], st = __app.chapterStat(__app.CUR.code);
    var el = document.querySelector('.ch-head .meta');
    if (el) {
      var ctlMeta = __app.CUR.code === '9' ? ''
        : '<span>控制项 <b>' + st.ctlOK + '/' + st.ctl + '</b> 达标' +
          (st.ctlPending ? ' · 待确认 <b>' + st.ctlPending + '</b>' : '') +
          (st.ctlN ? ' · 不达标 <b>' + st.ctlN + '</b>' : '') + '</span>';
      el.innerHTML = (__app.CUR.code === '9' ? '<span>加分项满分 <b>100</b></span>' : ctlMeta) +
        '<span>评分项 <b>' + __app.r1(st.earned) + '</b> / ' + ch.eff + ' 分</span>' +
        '<span>条文 <b>' + st.cnt + '</b> 条</span>';
    }
    var pill = document.querySelector('.card-hd .pill');
    if (pill) pill.textContent = '合计 ' + __app.r1(st.earned) + ' / ' + ch.eff;
    var bulk = document.querySelector('.ch-head [data-ctl-all]');
    if (bulk) {
      bulk.hidden = !st.ctlPending;
      bulk.textContent = '本章待确认 ' + st.ctlPending + ' 条设为达标';
    }
    /* 合计行低于满分 30% 时同步标红（第 9 章不参与 30% 门槛，但表尾合计数字照常刷新） */
    var tr = document.querySelector('.tbl.sub-tbl tr.total');
    if (tr) {
      if (__app.CUR.code !== '9') {
        var low = __app.chHasScore(__app.CS.filter(function (c) { return c.ch === __app.CUR.code; })) && __app.below30(__app.CUR.code, st.earned);
        tr.classList.toggle('tot-low', low);
        var tag = tr.querySelector('.low-tag');
        if (low && !tag) {
          var td = tr.firstElementChild;
          tag = document.createElement('span');
          tag.className = 'low-tag';
          tag.textContent = '低于满分 30%（' + __app.r1(ch.eff * 0.3) + ' 分）';
          if (td) td.appendChild(tag);
        } else if (!low && tag) tag.parentNode.removeChild(tag);
      }
      var cells = tr.querySelectorAll('td');
      if (cells.length) cells[cells.length - 1].textContent = __app.r1(st.earned);
    }
  }

  function renderChapter(code) {
    var ch = __app.CHMAP[code];
    if (!ch) return go('#/');
    var list = __app.CS.filter(function (c) { return c.ch === code; });
    var st = __app.chapterStat(code);
    var h = '';

    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span><span>自评内容</span>' +
      '<span class="sep">/</span><span>' + ch.code + ' ' + ch.name + '</span></div>';
    h += '<div class="ch-head"><h2>' + ch.code + '　' + ch.name + '</h2><div class="meta">' +
      (code === '9' ? '<span>加分项满分 <b>100</b></span>'
        : '<span>控制项 <b>' + st.ctlOK + '/' + st.ctl + '</b> 达标' +
          (st.ctlPending ? ' · 待确认 <b>' + st.ctlPending + '</b>' : '') +
          (st.ctlN ? ' · 不达标 <b>' + st.ctlN + '</b>' : '') + '</span>') +
      '<span>评分项 <b>' + __app.r1(st.earned) + '</b> / ' + ch.eff + ' 分</span>' +
      '<span>条文 <b>' + list.length + '</b> 条</span></div>' +
      '<div class="right no-print">' +
      (code !== '9' ? '<a class="btn sm accent ctl-bulk" data-ctl-all="' + code + '"' + (st.ctlPending ? '' : ' hidden') +
        '>本章待确认 ' + st.ctlPending + ' 条设为达标</a>' : '') +
      '<a class="btn sm" href="#/" data-go="#/">← 返回总览</a></div></div>';

    h += '<div class="card"><div class="card-hd"><h2>' + (code === '9' ? '加分项得分表' : '得分表') + '</h2>' +
      '<span class="sub">点击条文查看详情；分值可直接填写</span>' +
      '<span class="spacer"></span><span class="pill">合计 ' + __app.r1(st.earned) + ' / ' + ch.eff + '</span></div>' +
      '<div class="card-bd tight"><div class="scroll-x"><table class="tbl sub-tbl">' +
      '<colgroup><col style="width:96px"><col style="width:82px"><col><col style="width:64px"><col style="width:218px"></colgroup>' +
      '<thead><tr><th>子项</th><th>条文编号</th><th>条文</th>' +
      '<th class="num">满分</th><th class="num">' +
      (code === '9' ? '自评得分' : '达标 / 得分') + '</th></tr></thead><tbody>';

    /* 同一子项的连续条文合并成一格，视觉上按子项分组 */
    var groups = [];
    list.forEach(function (c) {
      var nm = c.type === 'control' ? '控制项' : (c.sub || c.secName || '评分项');
      if (!groups.length || groups[groups.length - 1].n !== nm) groups.push({ n: nm, start: 0, len: 0 });
      groups[groups.length - 1].len++;
    });
    var gIdx = [];
    groups.forEach(function (g, i) { for (var k = 0; k < g.len; k++) gIdx.push(i); });

    list.forEach(function (c, i) {
      var gi = gIdx[i], g = groups[gi], first = (i === 0 || gIdx[i - 1] !== gi);
      var s = __app.cs(c.id);
      h += '<tr class="' + (first ? 'gstart ' : '') + (gi % 2 ? 'alt' : '') + '">';
      if (first) h += '<td class="subcell" rowspan="' + g.len + '">' + __app.esc(g.n) + '</td>';
      h += '<td class="cl-link clno" data-clause-link="' + c.id + '">' + c.id + '</td>' +
        '<td class="cl-link cltt" data-clause-link="' + c.id + '">' + __app.esc(c.title) +
        (c.preNo ? ' <span class="badge no">预评价不计分</span>' : '') + '</td>' +
        '<td class="num maxv">' + (c.type === 'control' || c.type === 'note' ? '/' : (c.full || 0)) + '</td>';
      if (c.type === 'control') {
        var cv = __app.ctlVal(c.id);
        h += '<td class="num"><span class="seg" data-ctl="' + c.id + '">' +
          '<span class="seg-i' + (cv === 'u' ? ' on-u' : '') + '" data-v="u"><i>' + (cv === 'u' ? '√' : '□') + '</i>待确认</span>' +
          '<span class="seg-i' + (cv === 'y' ? ' on-y' : '') + '" data-v="y"><i>' + (cv === 'y' ? '√' : '□') + '</i>达标</span>' +
          '<span class="seg-i' + (cv === 'n' ? ' on-n' : '') + '" data-v="n"><i>' + (cv === 'n' ? '√' : '□') + '</i>不达标</span></span></td>';
      } else if (c.type === 'note') {
        h += '<td class="num"><span style="color:var(--ink-3)">一般规定</span></td>';
      } else if (c.preNo) {
        h += '<td class="num"><span style="color:var(--ink-3)">0</span></td>';
      } else {
        var RS = __app.rowSelState(c);
        var noSelf = __app.qWarnFromState(RS);
        var useQ = RS.useQ, curSel = RS.curSel, diff = RS.diff, optSet = RS.optSet;
        var autoV = RS.autoV, autoNew = RS.autoNew;
        var sopts = '<option value="">—</option>';
        optSet.forEach(function (v) {
          sopts += '<option value="' + v + '"' + (curSel === String(v) ? ' selected' : '') + '>' + v + ' 分' +
            (autoNew && v === autoV ? '（自动）' : '') + '</option>';
        });
        h += '<td class="num' + ((noSelf || diff) ? ' q-noself' : '') + '" data-qtd="' + c.id + '">' +
          '<span class="rowscore"><select class="row-sel' + ((!useQ && autoV != null) ? ' auto' : '') + '" data-cl="' + c.id + '" title="' +
          __app.esc(__app.rowSelTitle(c, RS)) +
          '">' + sopts + '</select></span></td>';
      }
      h += '</tr>';
    });
    var chLow = code !== '9' && __app.chHasScore(list) && __app.below30(code, st.earned);
    h += '<tr class="total' + (chLow ? ' tot-low' : '') + '"><td colspan="3">合计' +
      (chLow ? '<span class="low-tag">低于满分 30%（' + __app.r1(ch.eff * 0.3) + ' 分）</span>' : '') +
      '</td><td class="num">' + ch.eff + '</td>' +
      '<td class="num totcell">' + __app.r1(st.earned) + '</td></tr></tbody></table></div></div></div>';
    h += '<div class="hint no-print">说明：可直接在「达标 / 得分」列填分（不能超过满分）；' +
      '<span style="color:var(--gold)">只填了分数未填「得分自评」、或得分表与明细分数不一致的格子标黄</span>；' +
      '<span style="color:var(--danger)">本章合计低于满分 30% 时，合计得分格标红</span>；' +
      '点击<span style="color:var(--brand)">条文编号</span>或<span style="color:var(--brand)">条文内容</span>进入详情逐款填写；' +
      '标注「预评价不计分」的条文按 0 计。</div>';
    __app.view.innerHTML = h;

    /* 从条文页「回到得分表」跳转后，滚动并高亮该条所在行 */
    if (__app.FLASH_ID) {
      var fid = __app.FLASH_ID; __app.FLASH_ID = null;
      var cell = __app.view.querySelector('[data-clause-link="' + fid + '"]');
      var tr = cell && cell.closest('tr');
      if (tr) {
        var ty2 = tr.getBoundingClientRect().top + window.scrollY - 130;
        window.scrollTo({ top: ty2 < 0 ? 0 : ty2, behavior: 'smooth' });
        tr.classList.remove('flash');
        void tr.offsetWidth;
        tr.classList.add('flash');
        setTimeout(function () { tr.classList.remove('flash'); }, 2600);
      }
    }
  }
    return {
      parseHash: parseHash, go: go, renderClauseIfCurrent: renderClauseIfCurrent, route: route, renderTopMid: renderTopMid, refreshTopNav: refreshTopNav,
      mfListRowsHTML: mfListRowsHTML, szZ: szZ, rvZ: rvZ, renderHome: renderHome, techTableHTML: techTableHTML, imgBoxHTML: imgBoxHTML,
      compressImage: compressImage, applyPickedImage: applyPickedImage, pickImage: pickImage, renderNav: renderNav, refreshChapterMeta: refreshChapterMeta, renderChapter: renderChapter
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
