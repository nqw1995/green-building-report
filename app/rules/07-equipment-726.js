/* GB/T 50378 本地识别规则模块：7.1.6 电梯与节能设备、7.2.6 暖通空调系统 / 7.2.7 辅助识别。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["07-equipment-726"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var addTbRow = scope.addTbRow;
    var clauseAuto = scope.clauseAuto;
    var clauseCap = scope.clauseCap;
    var recEvi = scope.recEvi;
    var textHash = scope.textHash;
  function e716Flags(s) {
    var t = String(s || '').replace(/\s+/g, '');
    return {
      vari: /变频调速|变频拖动|变频运行|节能变频|VVVF|变频变压|交流变频/.test(t),
      regen: /能量再生|能量回馈|能量反馈|再生回馈/.test(t),
      group: /群控|并联(?:控制|运行|调度)?|电梯群管理/.test(t),
      escInd: /感应启停|光电感应|无人(?:乘梯)?自动(?:启停|启动)|自动启停|空载暂停|低速运转/.test(t),
      lightOff: /无人自动关灯|自动关灯|轿厢照明自动|照明自动关闭/.test(t),
      sleep: /休眠/.test(t),
      smart: /楼宇智能|智能管理|楼宇自控|BA控制|群控楼宇/.test(t),
      escVfd: /变频感应启动|变频启动|变频感应/.test(t)
    };
  }
  function e716Split(line) {
    var raw = String(line || '');
    var cells = (raw.indexOf('\t') >= 0 ? raw.split('\t') : raw.split(/\s{2,}/))
      .map(function (c) { return String(c).trim(); });
    while (cells.length && !cells[cells.length - 1]) cells.pop();
    return cells;
  }
  /* 电梯编号只用来补「型号」空缺，例如 1-KT1、1-KT2… 合成 1-KT1～1-KT5；
     不把载重 / 速度写进「设备类型及型号」列。 */
  function e716CodeLabel(s) {
    var arr = String(s || '').split(/[、,，;；\s]+/).filter(Boolean);
    if (arr.length < 2) return arr[0] || '';
    var mm = arr.map(function (x) { return x.match(/^(.*?)(\d+)$/); });
    if (mm.every(function (m) { return !!m; })) {
      var pre = mm[0][1], same = true;
      mm.forEach(function (m) { if (m[1] !== pre) same = false; });
      if (same) {
        var nums = mm.map(function (m) { return +m[2]; }).sort(function (a, b) { return a - b; });
        var seq = true;
        for (var i = 1; i < nums.length; i++) if (nums[i] !== nums[i - 1] + 1) seq = false;
        if (seq) return pre + nums[0] + '～' + pre + nums[nums.length - 1];
      }
    }
    return arr.join('、');
  }
  /* 第一列只留「设备类型 + 型号」：把兼类后缀、载重 kg、速度 m/s（含 TK-1000/1.75
     这种尾部简写）剥掉，避免把规格当型号。 */
  function e716CleanType(s) {
    return String(s || '')
      .replace(/兼无障碍电梯/g, '').replace(/兼货梯/g, '').replace(/兼担架电梯/g, '')
      .replace(/\s*\d+(?:\.\d+)?\s*kg\b.*$/i, '')
      .replace(/\s*\/?\s*\d+(?:\.\d+)?\s*m\/s\b.*$/i, '')
      .replace(/\s*\/\s*\d+(?:\.\d+)?\s*$/, '')
      .trim();
  }

  function rules716(txt, set, keep) {
    var T = String(txt || '').replace(/^\ufeff/, '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[\u00a0\u3000]/g, ' ');
    var done = [], miss = [], n = 0;
    var body = T.split(/\r?\n/).filter(function (l) {
      if (!l.trim()) return false;
      /* 只丢条文说明 / 评价方法整段，不能把「应采用节能变频运行」这类设计要求也丢掉 */
      if (/(?:条文说明|具体评价方式|评价方法|评价总分值|自评得分)/.test(l)) return false;
      return true;
    });
    /* 上下文只从短句里取：DWG 并排文字拼出来的超长行会把无关的「变频」带进来 */
    var bf = body.filter(function (l) { return l.length <= 200; }).join('\n').replace(/[\s\u3000]+/g, '');
    /* 说明文里措施常和台数分句写：按「电梯」「扶梯」分句归堆，行内没写措施时再从这里找 */
    var ctxE = '', ctxS = '';
    bf.split(/[。；;，,]/).forEach(function (s) {
      if (/扶梯/.test(s)) ctxS += s + '；';
      else if (/电梯|客梯|货梯/.test(s)) ctxE += s + '；';
    });
    var rowsE = [], rowsS = [];
    var hdr = null;
    body.forEach(function (line) {
      if (!line.trim()) return;
      var cells = e716Split(line);
      var shortCells = cells.length >= 3 && cells.length <= 16 &&
        cells.every(function (c) { return !c || c.length <= 14; });
      /* 表头：列名短、含「台数 / 数量」和「类别 / 类型 / 名称」 */
      if (shortCells && /(?:台数|数量)/.test(line) && /(?:类别|类型|设备名称|名称|型号|规格)/.test(line)) {
        var H = { kind: -1, model: -1, qty: -1, load: -1, speed: -1, stop: -1, code: -1, note: -1 };
        cells.forEach(function (c, i) {
          /* 「设备类型及型号」是合并列（类型里可能已经带型号），真正的「型号 / 规格型号」
             是单独一列；两者要分开，不能把型号列当类型列、也不能把载重速度当型号 */
          if (/^(?:设备类型及型号|设备类型|类别|类型|设备名称|名称)$/.test(c)) H.kind = i;
          else if (/^(?:型号|规格型号|设备型号)$/.test(c)) H.model = i;
          else if (/^(?:台数|数量)$/.test(c)) H.qty = i;
          else if (/^(?:载重|载重量|额定载重)/.test(c)) H.load = i;
          else if (/^(?:速度|额定速度)/.test(c)) H.speed = i;
          else if (/^(?:停站层|停站|层站)$/.test(c)) H.stop = i;
          else if (/^(?:编号|梯号)$/.test(c)) H.code = i;
          else if (/^备注$/.test(c)) H.note = i;
        });
        if (H.kind >= 0 && H.qty >= 0) hdr = H;
        return;
      }

      var kind = '', qi = -1, tp = '', recText = line;
      if (hdr) {
        /* 有表头就按列取数；统计表常在「设备类型」前多一列「电梯 / 自动扶梯」大类，
           台数列会整体后移 1 列，所以台数取不到时往后顺延两列找 */
        var qIdx = hdr.qty;
        if (!/^\d{1,3}$/.test(String(cells[qIdx] || '').trim())) {
          for (var qk = qIdx + 1; qk <= qIdx + 2 && qk < cells.length; qk++) {
            if (/^\d{1,3}$/.test(String(cells[qk] || '').trim())) { qIdx = qk; break; }
          }
        }
        var qv = String(cells[qIdx] || '').trim();
        var kv = String(cells[hdr.kind] || '').trim();
        if (!/^\d{1,3}$/.test(qv) || +qv < 1 || +qv > 50 || !kv) return;
        /* 「电梯」只是大类，真正的型号在右一格 */
        if (/^(?:电梯|自动扶梯|扶梯|垂直电梯)$/.test(kv) && hdr.kind + 1 < qIdx) {
          var kv2 = String(cells[hdr.kind + 1] || '').trim();
          if (/电梯|客梯|货梯|扶梯/.test(kv2)) kv = kv2;
        }
        kind = /扶梯/.test(kv) ? 'esc' : (/电梯|客梯|货梯|餐梯|消防梯|担架梯/.test(kv) ? 'elev' : '');
        if (!kind) return;
        var model = hdr.model >= 0 ? String(cells[hdr.model] || '').trim() : '';
        var code = hdr.code >= 0 ? String(cells[hdr.code] || '').trim() : '';
        tp = e716CleanType(kv);
        /* 第一列是「设备类型及型号」：优先写文件里的型号；没有型号列时，
           用电梯编号补位（如 1-KT1～1-KT5）。载重、速度只用于判定，不进第一列。 */
        if (model) tp += ' ' + model;
        else if (code) tp += ' ' + e716CodeLabel(code);
        if (hdr.note >= 0 && cells[hdr.note]) recText += ' ' + cells[hdr.note];
        qi = qIdx;
      } else {
        /* 没有表头只认短句里的「电梯 6 台」；DWG 并排文字拼成的长行一律不猜 */
        if (line.length > 200) return;
        if (!/\d{1,3}\s*(?:台|部)/.test(line)) return;
        kind = /自动扶梯|扶梯/.test(line) ? 'esc' : (/电梯|客梯|货梯|消防电梯|无障碍电梯/.test(line) ? 'elev' : '');
        if (!kind) return;
        for (var i = 0; i < cells.length; i++) {
          if (/^\d{1,3}$/.test(cells[i])) { qi = i; break; }
          var mq = cells[i].match(/^(\d{1,3})\s*[台部]$/);
          if (mq) { cells[i] = mq[1]; qi = i; break; }
        }
        if (qi < 0) return;
        tp = e716CleanType(cells.slice(0, qi).filter(Boolean).join(' ')
          .replace(/^(?:自动扶梯|垂直电梯|乘客电梯|载客电梯|电梯|扶梯)\s*[、,，]?\s*/, ''));
        if (!tp) tp = (kind === 'esc' ? '自动扶梯' : '电梯');
      }
      var qty = cells[qi];
      (kind === 'esc' ? rowsS : rowsE).push({ type: tp.slice(0, 80), qty: qty, text: recText });
    });
    /* 没有表头表时，退回「电梯…6 台」这种说明句（取整行的上下文，不截成半句） */
    function fallback(kind, target, re, defType, tmRe) {
      if (target.length) return;
      for (var i = 0; i < body.length; i++) {
        var m = body[i].match(re);
        if (!m) continue;
        var tm = body[i].match(tmRe);
        target.push({ type: tm ? tm[1] : defType, qty: m[1], text: body[i] });
        break;
      }
    }
    fallback('elev', rowsE, /(?:垂直电梯|乘客电梯|载客电梯|客梯|货梯|消防电梯|电梯)[^。；]{0,40}?(\d{1,3})\s*(?:台|部)/, '电梯', /(乘客电梯|载客电梯|无障碍电梯|消防电梯|垂直电梯|货梯|客梯)/);
    fallback('esc', rowsS, /(?:自动扶梯|扶梯)[^。；]{0,40}?(\d{1,3})\s*(?:台|部)/, '自动扶梯', /(自动扶梯|扶梯)/);
    /* 一行里同时写了电梯和扶梯时，按分句拆开：没有主语的半句跟着前一句走，
       避免把扶梯的「变频」勾到电梯上（或反过来） */
    function kindText(text, kind) {
      var parts = String(text || '').split(/[。；;，,]/);
      var cur = '', out = [];
      parts.forEach(function (p) {
        if (/扶梯/.test(p)) cur = 'esc';
        else if (/电梯|客梯|货梯/.test(p)) cur = 'elev';
        if (cur === kind) out.push(p);
      });
      return out.join('，');
    }
    function flagsOf(text, kind) {
      var f = e716Flags(kindText(text, kind));
      var any = f.vari || f.regen || f.group || f.escInd || f.lightOff || f.sleep || f.smart || f.escVfd;
      var ctx = kind === 'esc' ? ctxS : ctxE;
      if (!any && ctx) f = e716Flags(ctx);
      return f;
    }
    function fill(kind, arr, base) {
      if (!arr.length) return;
      /* 模板只有 2 行：第 3 个型号起在表内自动加行（沿用表头、组名、勾选项），不再丢掉 */
      var keys = kind === 'esc' ? ['2', '3'] : ['0', '1'];
      var anchor = kind === 'esc' ? 'b3' : 'b1';
      var added = 0;
      for (var i = 0; i < arr.length; i++) {
        var key;
        if (i < 2) key = keys[i];
        else {
          /* 只填空格模式不自动加行，只填模板原有的 2 行 */
          if (keep) break;
          var nk = addTbRow('7.1.6', 2, anchor);
          if (!nk) { miss.push('自动加行失败，后 ' + (arr.length - i) + ' 个型号未写入'); break; }
          key = nk;
          anchor = nk;
          added++;
        }
        var r = arr[i], tk = 't2_' + key;
        if (r.type) set[tk + '_1_1'] = r.type;
        if (r.qty) set[tk + '_2_1'] = r.qty;
        var f = flagsOf(r.text, kind);
        if (f.vari) set[tk + '_3_1_0'] = true;
        if (f.regen) set[tk + '_3_1_1'] = true;
        if (f.group) set[tk + '_4_1_0'] = true;
        if (kind === 'esc') {
          if (f.escInd) set[tk + '_4_1_1'] = true;
          if (f.sleep) set[tk + '_4_1_2'] = true;
          if (f.escVfd) set[tk + '_4_1_3'] = true;
          if (f.smart) set[tk + '_4_1_4'] = true;
        } else {
          if (f.lightOff) set[tk + '_4_1_2'] = true;
          if (f.sleep) set[tk + '_4_1_3'] = true;
          if (f.smart) set[tk + '_4_1_4'] = true;
        }
        n++;
        done.push((kind === 'esc' ? '自动扶梯' : '电梯') + '：' + r.type + (r.qty ? ' ' + r.qty + ' 台' : '') +
          (f.vari ? '，变频调速' : '') + (f.regen ? '，能量回馈' : '') +
          (f.group ? '，群控 / 并联' : '') + (f.escVfd ? '，变频感应启动' : ''));
      }
      if (added) done.push((kind === 'esc' ? '自动扶梯' : '电梯') + '超出模板 2 行，已自动加 ' + added + ' 行');
    }
    fill('elev', rowsE, 0);
    fill('esc', rowsS, 2);
    if (!rowsE.length) miss.push('垂直电梯的设备型号与台数');
    if (!rowsS.length) miss.push('自动扶梯的设备型号与台数');
    var noMeas = 0;
    function noMeasAdd(r, kind) {
      var f = flagsOf(r.text, kind);
      if (!f.vari && !f.regen && !f.group && !f.escInd && !f.lightOff && !f.sleep && !f.smart && !f.escVfd) noMeas++;
    }
    rowsE.forEach(function (r) { noMeasAdd(r, 'elev'); });
    rowsS.forEach(function (r) { noMeasAdd(r, 'esc'); });
    if (noMeas && (rowsE.length || rowsS.length)) miss.push('节能性能 / 节能控制措施（文件只给了型号台数）');
    /* 简要说明：只用文件里确实出现的措施拼句（多型号时台数相加、措施取并集） */
    function unionFlags(arr, kind) {
      var u = {};
      arr.forEach(function (r) {
        var f = flagsOf(r.text, kind);
        Object.keys(f).forEach(function (k) { if (f[k]) u[k] = 1; });
      });
      return u;
    }
    function sumQty(arr) {
      var s = 0;
      arr.forEach(function (r) { s += (parseInt(r.qty, 10) || 0); });
      return s;
    }
    var sent = [];
    if (rowsE.length) {
      var fe = unionFlags(rowsE, 'elev'), me = [];
      if (fe.vari) me.push('变频调速拖动');
      if (fe.regen) me.push('能量再生回馈');
      if (fe.group) me.push('群控 / 并联控制');
      if (fe.lightOff) me.push('轿厢无人自动关灯');
      if (fe.sleep) me.push('驱动器休眠');
      if (fe.smart) me.push('楼宇智能群控管理');
      var qE = sumQty(rowsE);
      if (me.length) sent.push('垂直电梯' + (qE ? ' ' + qE + ' 台' : '') + '采用' + me.join('、') + '等节能措施');
    }
    if (rowsS.length) {
      var fs = unionFlags(rowsS, 'esc'), ms = [];
      if (fs.escVfd) ms.push('变频感应启动');
      if (fs.vari) ms.push('变频调速');
      if (fs.escInd) ms.push('感应启停');
      if (fs.sleep) ms.push('驱动器休眠');
      var qS = sumQty(rowsS);
      if (ms.length) sent.push('自动扶梯' + (qS ? ' ' + qS + ' 台' : '') + '采用' + ms.join('、') + '等节能控制措施');
    }
    if (sent.length) {
      var note = sent.join('；') + '。';
      if (note.length > 200) note = note.slice(0, 198) + '。';
      set.n4 = note;
    }
    return { done: done, miss: miss, skipped: [], side: '', hit: n, n: n };
  }

  /* ============ 7.2.6 输配系统效率：风机 Ws / 水泵耗电输热（冷）比 ============
     模板 5 张表：
       t4  供暖循环水泵性能参数（编号 / 类型 / 流量 / 扬程 / 效率）
       t6  集中供暖耗电输热比（负荷 / 温差 / A / B / 管长 / α / 设计值 / 限值）
       t8  风机单位风量耗功率（编号 / 类型 / 系统形式 / 风压 / 电机传动效率 / 风机效率 / 设计值 / 限值）
       t11 空调冷热水循环水泵性能参数
       t13 空调冷热水耗电输冷（热）比（负荷 / 温差 / A / B / 管长 / α / 设计值 / 限值 / 降低幅度）
     第 1 款：每台参与评价的风机 Ws ≤ 限值 × 0.8 → 2 分；第 2 款：耗电输热比 /
     输冷（热）比 ≤ 限值 × 0.8 → 3 分。耗电输热（冷）比按 A(B+αΣL)/ΔT 算限值，
     设计值空着时按 0.003096Σ(G·H/ηb)/ΣQ 从上面的水泵表算；
     文件只给风压、效率时按 Ws=P/(3600·ηCD·ηF) 算设计值，按系统形式补 GB 50189 表 4.3.22 限值。 */
  function t726Num(v) {
    var s = String(v == null ? '' : v).replace(/[−－]/g, '-').replace(/[\s\u3000,，]/g, '');
    if (!s || /^[\/—－-]+$/.test(s)) return null;
    var m = s.match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    var x = parseFloat(m[0]);
    return isFinite(x) ? x : null;
  }
  function t726Eff(v) {
    var x = t726Num(v);
    if (x == null) return null;
    if (x > 1) x = x / 100;          /* 85.5 / 85.5% 都按 0.855 */
    return x;
  }
  /* 由「约束值 / 实际值」算降低幅度。两个值必须来自同一行：
     总负荷/总能耗行缺约束值时，不能拿第一行的约束值去配这一行的实际值；
     只有总行两列都缺，才整对回退到第一行。 */
  function t726PairFromRows(obj, pre) {
    var ca = t726Num(obj[pre + '2_2_1']), cb = t726Num(obj[pre + '2_3_1']);
    if ((ca == null || !ca) && cb == null) {
      ca = t726Num(obj[pre + '0_2_1']);
      cb = t726Num(obj[pre + '0_3_1']);
    }
    return { ca: ca, cb: cb };
  }
  function t726RateFromPair(obj, pre) {
    var p = t726PairFromRows(obj, pre);
    if (p.ca == null || p.cb == null || !(p.ca > 0)) return null;
    return Math.round((1 - p.cb / p.ca) * 1000) / 10;
  }
  function t726PureNum(v) {
    var s = String(v == null ? '' : v).replace(/[\s\u3000,，]/g, '')
      .replace(/(?:m3\/h|m³\/h|m\/h|kW|Pa|℃|%|台|套)$/i, '');
    return /^-?\d+(?:\.\d+)?$/.test(s) ? parseFloat(s) : null;
  }
  function t726Fmt(x, d) {
    if (x == null || !isFinite(x)) return '';
    var s = Number(x).toFixed(d == null ? 3 : d);
    s = s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    return s;
  }
  function t726Cells(line) {
    var raw = String(line || '');
    var hasTab = raw.indexOf('\t') >= 0;
    var cells = (hasTab ? raw.split('\t') : raw.split(/\s{2,}/))
      .map(function (c) { return String(c).trim(); });
    if (!hasTab) while (cells.length && !cells[cells.length - 1]) cells.pop();
    return cells;
  }
  function t726HeaderKind(slim) {
    if (!slim) return '';
    if (/(?:设备|水泵|机组|风机).*(?:编号|名称|代号)|序号/.test(slim) && /流量/.test(slim) && /扬程/.test(slim)) return 'pump';
    if (/(?:设备|风机|机组).*(?:编号|名称|代号)|序号/.test(slim) && /(?:风压|余压|全压)/.test(slim) && /(?:全压效率|风机效率|效率)/.test(slim)) return 'fan';
    /* 必须是“表头”而不是正文里提到耗电输热比：要求同时出现表头特征（设计值/限值或负荷+温差+管长） */
    if ((/耗电输冷|耗电输热/.test(slim) && /设计值|限值/.test(slim)) ||
      (/热负荷|冷.*负荷/.test(slim) && /供回水温差/.test(slim) && /管道(?:总)?长度/.test(slim))) {
      if (/耗电输冷|空调冷热水/.test(slim)) return 'ecr';
      if (/耗电输热|集中供暖|供暖系统/.test(slim)) return 'her';
      return /设计冷/.test(slim) ? 'ecr' : 'her';
    }
    return '';
  }
  function t726FanLimit(form, type) {
    var s = String(form || '') + ' ' + String(type || '');
    if (/变风量|VAV/i.test(s)) return 0.29;
    if (/商业|酒店|全空气/.test(s)) return 0.30;
    if (/新风/.test(s) && !/空调机组|组合式/.test(s)) return 0.24;
    if (/机械通风|通风机|排风/.test(s)) return 0.27;
    return 0.27;                      /* 办公建筑定风量 / 空调机组 */
  }
  function t726PumpBad(id, type, rowText) {
    var s = String(id || '') + ' ' + String(type || '') + ' ' + String(rowText || '');
    return /水处理|水处理器|过滤器|除污|除垢|加药|定压|膨胀水箱|软水|补水装置|换热器|分集水器|控制柜|离心机|风机|冷却塔|冷水机组|空调机组/.test(s);
  }
  function t726PumpOk(id, type, rowText) {
    if (t726PumpBad(id, type, rowText)) return false;
    /* 只收真正带“泵”的设备；防止表头错位时把其他设备当水泵 */
    return /泵/.test(String(id || '') + ' ' + String(type || '') + ' ' + String(rowText || ''));
  }
  /* 旧版本识别可能把水处理器、离心机留在水泵表里；再次导入时先把这类非水泵行清掉 */
  function t726CleanPumpRows(ev) {
    if (!ev) return;
    [4, 11].forEach(function (bi) {
      var rows = {};
      Object.keys(ev).forEach(function (k) {
        var m = k.match(new RegExp('^t' + bi + '_([^_]+)_0_1$'));
        if (m) rows[m[1]] = 1;
      });
      Object.keys(rows).forEach(function (row) {
        var pre = 't' + bi + '_' + row + '_';
        var vals = Object.keys(ev).filter(function (k) { return k.indexOf(pre) === 0; })
          .map(function (k) { return ev[k]; });
        var id = ev[pre + '0_1'], type = ev[pre + '1_1'];
        if (t726PumpBad(id, type, vals.join(' '))) {
          Object.keys(ev).forEach(function (k) { if (k.indexOf(pre) === 0) delete ev[k]; });
        }
      });
    });
  }
  function t726FromCells(kind, cells, line) {
    function numAt(i) { return t726Num(cells[i]); }
    if (kind === 'pump') {
      var fi = 0;
      while (fi < cells.length && t726PureNum(cells[fi]) == null) fi++;
      if (fi >= cells.length - 1) return null;
      var flow = t726PureNum(cells[fi]), head = t726PureNum(cells[fi + 1]), eff = t726Eff(cells[fi + 2]);
      if (flow == null || head == null) return null;
      /* 水泵表里常混着水处理器、过滤器、定压补水、冷却塔风机、离心机等非水泵设备 */
      if (!t726PumpOk(cells[0], cells[1], cells.join(' '))) return null;
      /* 扬程 5500m 这类明显不是水泵；正常空调水泵扬程不会超过 300m */
      if (head <= 0 || head > 300) return null;
      return { id: cells[0] || '', type: cells[1] || '循环水泵', flow: flow, head: head, eff: eff, text: line };
    }
    if (kind === 'fan') {
      var f = { id: '', type: '', form: '', pressure: null, etaT: null, etaF: null, design: null, limit: null, text: line };
      if (cells.length >= 8) {
        f.id = cells[0]; f.type = cells[1]; f.form = cells[2];
        f.pressure = numAt(3); f.etaT = t726Eff(cells[4]); f.etaF = t726Eff(cells[5]);
        f.design = numAt(6); f.limit = numAt(7);
      } else if (cells.length === 7) {
        f.id = cells[0]; f.type = cells[1];
        f.pressure = numAt(2); f.etaT = t726Eff(cells[3]); f.etaF = t726Eff(cells[4]);
        f.design = numAt(5); f.limit = numAt(6);
      } else if (cells.length === 6) {
        f.id = cells[0]; f.type = cells[1];
        f.pressure = numAt(2); f.etaT = t726Eff(cells[3]); f.etaF = t726Eff(cells[4]);
        f.design = numAt(5);
      } else return null;
      if (f.pressure == null || (!f.etaF && f.design == null)) return null;
      if (!f.etaT) f.etaT = 0.855;    /* GB 50189-2015 4.3.22：ηCD 取 0.855 */
      if (f.design == null && f.pressure != null && f.etaT && f.etaF) {
        f.design = f.pressure / (3600 * f.etaT * f.etaF);
      }
      if (f.limit == null) f.limit = t726FanLimit(f.form, f.type);
      return f;
    }
    if (kind === 'her' || kind === 'ecr') {
      var vals = cells.map(function (c) { return t726Num(c); });
      var r = { load: null, dt: null, A: null, B: null, L: null, alpha: null, design: null, limit: null, reduction: null, text: line };
      /* 表头写在第一列时，数据行可能从第 2 列开始；先找第一个像“负荷”的数（>0） */
      var st0 = 0;
      while (st0 < cells.length && vals[st0] == null) st0++;
      if (st0 + 2 >= cells.length) return null;
      if (cells.length - st0 >= 9) {
        r.load = vals[st0]; r.dt = vals[st0 + 1]; r.A = vals[st0 + 2]; r.B = vals[st0 + 3];
        r.L = vals[st0 + 4]; r.alpha = vals[st0 + 5]; r.design = vals[st0 + 6]; r.limit = vals[st0 + 7]; r.reduction = vals[st0 + 8];
      } else if (cells.length - st0 >= 8) {
        r.load = vals[st0]; r.dt = vals[st0 + 1]; r.A = vals[st0 + 2]; r.B = vals[st0 + 3];
        r.L = vals[st0 + 4]; r.alpha = vals[st0 + 5]; r.design = vals[st0 + 6]; r.limit = vals[st0 + 7];
      } else if (cells.length - st0 >= 7) {
        r.load = vals[st0]; r.dt = vals[st0 + 1]; r.A = vals[st0 + 2]; r.B = vals[st0 + 3];
        r.L = vals[st0 + 4]; r.design = vals[st0 + 5]; r.limit = vals[st0 + 6];
      } else return null;
      if (r.load == null || r.dt == null) return null;
      if (r.limit == null && r.A != null && r.B != null && r.alpha != null && r.L != null && r.dt) {
        r.limit = r.A * (r.B + r.alpha * r.L) / r.dt;
      }
      if (r.design == null && r.limit == null) return null;
      if (r.reduction == null && r.design != null && r.limit) r.reduction = (r.limit - r.design) / r.limit * 100;
      return r;
    }
    return null;
  }
  /* 文件里只有“单位风量耗功率为 0.23 / 限值 0.27”这类句子时，补一条 */
  function t726FromFlat(kind, flat) {
    var out = [];
    var m;
    if (kind === 'fan') {
      m = flat.match(/单位风量耗功率[^。；\n]{0,24}?(?:为|＝|=|:|：)?\s*(0?\.\d+|\d+(?:\.\d+)?)[^。；\n]{0,24}?(?:限值|标准值|规定值|不应大于)[^0-9]{0,8}(0?\.\d+|\d+(?:\.\d+)?)/);
      if (m) out.push({ id: '', type: '通风空调系统风机', form: '', pressure: null, etaT: 0.855,
        etaF: null, design: parseFloat(m[1]), limit: parseFloat(m[2]), text: m[0] });
    } else {
      var nameRe = kind === 'ecr' ? '(?:空调冷热水系统循环水泵的)?耗电输冷[（(]热[)）]?比' : '耗电输热比';
      m = flat.match(new RegExp(nameRe + '[^。；\\n]{0,30}?(?:为|＝|=|:|：)?\\s*(0?\\.\\d+|\\d+(?:\\.\\d+)?)[^。；\\n]{0,30}?(?:限值|规定值|不应大于)[^0-9]{0,8}(0?\\.\\d+|\\d+(?:\\.\\d+)?)'));
      if (m) out.push({ load: null, dt: null, A: null, B: null, L: null, alpha: null,
        design: parseFloat(m[1]), limit: parseFloat(m[2]), reduction: null, text: m[0] });
    }
    return out;
  }
  /* DWG 的“主要设备表”会把左右两张表并排抽成一行，风量表表头是：
     序号 | 设备编号 | 设备型式 | 风量 | 风压 | 供电要求 | 转速 | 出口噪声 | 全压效率 | Ws值 | 数量 | 重量 | 服务区域及功能 | 备注
     先按“序号/设备编号”切出每一段，再按列名取数，不能按固定 8 列硬套。 */
  function t726FanSegments(head) {
    var h = (head || []).map(function (x) { return String(x || '').replace(/\s/g, ''); });
    var starts = [];
    if (/^(?:序号|设备编号|编号)$/.test(h[0] || '')) starts.push(0);
    for (var i = 1; i < h.length; i++) {
      if (/^(?:设备编号|编号)$/.test(h[i]) && i - (starts[starts.length - 1] || 0) > 4) starts.push(i);
    }
    return starts.map(function (s, k) {
      var e = (k + 1 < starts.length) ? starts[k + 1] : h.length;
      var map = {};
      for (var j = s; j < e; j++) {
        var c = h[j];
        if (/^(?:设备编号|编号)$/.test(c)) map.id = j - s;
        else if (/^(?:设备型式|设备类型|名称|型号)$/.test(c)) map.type = j - s;
        else if (/^风量/.test(c)) map.air = j - s;
        else if (/^(?:全压效率|风机效率|效率)/.test(c)) map.eff = j - s;
        else if (/^(?:风压|全压(?!效率)|静压)/.test(c)) map.pressure = j - s;
        else if (/^(?:Ws值|单位风量耗功率)/.test(c)) map.ws = j - s;
        else if (/^(?:服务区域|服务范围|功能)/.test(c)) map.service = j - s;
        if (/^备注$/.test(c)) { e = j + 1; break; }
      }
      return { start: s, end: e, map: map };
    }).filter(function (x) { return x.map.air != null; });
  }
  function t726FanExcluded(id) {
    var s = String(id || '').replace(/\s/g, '').toUpperCase();
    /* P(Y)、S(Y) 是排风 / 补风，不进单位风量耗功率表；P-1、S-1 等其他编号保留 */
    return /^[PS][（(]?Y[)）]?/.test(s);
  }
  function t726FanRank(id) {
    return /^[KX]/i.test(String(id || '').trim()) ? 0 : 1;
  }
  function t726FanFromDwg(cells, head) {
    var out = [], segs = t726FanSegments(head);
    segs.forEach(function (seg) {
      var row = (cells || []).slice(seg.start, seg.end), m = seg.map;
      if (!row.length || m.id == null) return;
      var id = String(row[m.id] || '').trim();
      var type = m.type != null ? String(row[m.type] || '').trim() : '';
      var service = m.service != null ? String(row[m.service] || '').trim() : '';
      if (!id || /^(?:序号|设备编号|编号)$/.test(id)) return;
      if (t726FanExcluded(id)) return;
      var air = m.air != null ? t726Num(row[m.air]) : null;
      /* 规范只评价风量大于 10000m³/h 的风机 */
      if (air == null || air <= 10000) return;
      if (/厨房|油烟|排烟/.test(service) && !/排风/.test(service)) return;
      if (/加压/.test(service) && !/排风/.test(service)) return;
      /* DWG 合并表头常丢掉“电压”一列，service 会错位；用整行文字再挡一次加压/前室 */
      var rowText = row.join(' ');
      if (/加压|前室/.test(rowText) && !/排风/.test(rowText)) return;
      var pressure = m.pressure != null ? t726Num(row[m.pressure]) : null;
      var etaF = m.eff != null ? t726Eff(row[m.eff]) : null;
      var design = m.ws != null ? t726Num(row[m.ws]) : null;
      var etaT = 0.855;
      if (design == null && pressure != null && etaF) design = pressure / (3600 * etaT * etaF);
      if (design == null || !isFinite(design)) return;
      var isK = /^K/i.test(id), isX = /^X/i.test(id);
      var form = isX ? '新风系统' : (isK ? '全空气系统' :
        (/新风/.test(service) ? '新风系统' :
          (/排风|排废气|补风|通风/.test(service) ? '机械通风' : (type || '机械通风'))));
      out.push({ id: id, type: type || '通风空调系统风机', form: form, pressure: pressure,
        etaT: etaT, etaF: etaF, design: design, limit: t726FanLimit(form, type), text: row.join(' ') });
    });
    return out;
  }
  function t726FanHasAir(head) { return t726FanSegments(head).length > 0; }
  function t726RowKeys(bi) {
    var c = BY['7.2.6'], st = cs('7.2.6'), b = c && c.ev && c.ev[bi];
    if (!b) return [];
    return tbSeq(b, bi, st, '7.2.6')
      /* 表内“设计值 / 限值”子表头行（b0）没有可填单元格，不能当数据行 */
      .filter(function (e) { return e.key !== 'H' && e.canAdd !== false; })
      /* 渲染用的键是 base（模板行 0/1/2）或新增行 aN；不能直接用 b0，否则写入后界面不显示 */
      .map(function (e) { return e.base != null ? String(e.base) : e.key; });
  }
  function t726RowFree(bi, key, cols, set) {
    var st = cs('7.2.6'), ev = (st && st.ev) || {};
    for (var i = 0; i < cols.length; i++) {
      var k = 't' + bi + '_' + key + '_' + cols[i] + '_1';
      var a = ev[k], b = set[k];
      if (a != null && String(a).trim() !== '') return false;
      if (b != null && String(b).trim() !== '') return false;
    }
    return true;
  }
  function t726Put(bi, cols, vals, set, keep, quote) {
    var keys = t726RowKeys(bi), key = '';
    for (var i = 0; i < keys.length; i++) {
      if (t726RowFree(bi, keys[i], cols, set)) { key = keys[i]; break; }
    }
    if (!key) {
      /* 只填空格模式不自动加行 */
      if (keep) return false;
      /* 风机单位风量耗功率表（t8）不自动加行：只填模板现有的空行，多的不写 */
      if (bi === 8) return false;
      key = addTbRow('7.2.6', bi, '__last');
      if (!key) return false;
    }
    cols.forEach(function (c, j) {
      var v = vals[j];
      if (v == null || v === '') return;
      var pk = 't' + bi + '_' + key + '_' + c + '_1';
      set[pk] = String(v);
      recEvi(pk, { s: 'doc', q: quote || '', by: '从 7.2.6 设备性能表原文行识别' });
    });
    return true;
  }
  /* 7.2.7 下半段：电力变压器 + 水泵 / 风机 / 其他电气装置的节能评价。
     只填这两张表，不碰上面的照明功率设计值表。支持按 Tab / 多空格抽出的设备表。 */
  function rules727aux(txt, set) {
    var h = textHash(String(txt || ''));
    var st = cs('7.2.7');
    if (st && st.imp727 && st.imp727[h]) {
      return { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '', hit: 0, dup: true };
    }
    var T = String(txt || '').replace(/^\ufeff/, '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/\r/g, '')
      .replace(/\n\t/g, '\t');
    var lines = T.split(/\n/), trs = [], eqs = [], mode = '';
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/[ \t]+$/, '');
      if (!line.trim()) continue;
      var slim = line.replace(/\s+/g, '');
      if (/额定容量/.test(slim) && /空载/.test(slim) && /负载/.test(slim) && /短路阻抗/.test(slim)) {
        mode = 'tr'; continue;
      }
      if (/(设备类型|设备名称|设备型号)/.test(slim) && /效率/.test(slim) && /(标准|规范|依据)/.test(slim)) {
        mode = 'eq'; continue;
      }
      if (/^(?:电力变压器|水泵、风机|水泵|风机|其他)/.test(slim) && /(节能评价|效率|设备)/.test(slim) && slim.length < 60) {
        mode = ''; continue;
      }
      if (mode === 'tr') {
        var tc = t726Cells(line);
        if (tc.length < 10) continue;
        var off = 0;
        if (tc.length >= 11 && /^\d{1,3}$/.test(String(tc[0]).trim()) && t726Num(tc[1]) >= 100) off = 1;
        var cap = t726Num(tc[off]), vals = [];
        for (var j = off + 1; j < tc.length; j++) {
          var nv = t726Num(tc[j]);
          if (nv != null) vals.push(nv);
        }
        if (cap != null && cap > 0 && vals.length >= 10) {
          trs.push({ cap: cap, vals: vals.slice(0, 10) });
        }
      } else if (mode === 'eq') {
        var ec = t726Cells(line), type = '', ti = -1, std = '', si = -1;
        for (var k = 0; k < ec.length; k++) {
          if (!type && /水泵|风机|空调机组|冷却塔|其他/.test(ec[k])) { type = ec[k]; ti = k; }
          if (si < 0 && /(GB|GB\/T|JB|JGJ|标准|规范|依据)/i.test(ec[k])) { std = ec[k]; si = k; }
        }
        if (!type || ti < 0) continue;
        var seg = ec.slice(ti + 1, si > ti ? si : ec.length), nums = [];
        seg.forEach(function (x) { var v = t726Num(x); if (v != null) nums.push(v); });
        if (nums.length < 2) continue;
        var okEq = /不满足|不符合|不合格|否/.test(slim) ? false
          : (/满足|符合|合格|是|√|☑|✓/.test(slim) ? true : null);
        eqs.push({ type: type, design: nums[0], eval: nums[1], std: std, ok: okEq });
      }
    }

    var done = [], miss = [], n = 0;
    var trRows = [3, 4, 5];
    trs.forEach(function (r) {
      var ri = -1;
      for (var z = 0; z < trRows.length; z++) {
        var tk0 = 't8_' + trRows[z] + '_0_1';
        if (!st.ev[tk0] && !set[tk0]) { ri = trRows[z]; break; }
      }
      if (ri < 0) return;
      set['t8_' + ri + '_0_1'] = t726Fmt(r.cap, 0);
      for (var c = 0; c < 10; c++) set['t8_' + ri + '_' + (c + 1) + '_1'] = t726Fmt(r.vals[c], 2);
      n++;
    });
    if (n) done.push('电力变压器 ' + n + ' 台');
    var slots = { pump: [1, 2, 3], fan: [4, 5, 6], other: [7] };
    eqs.forEach(function (r) {
      var g = /水泵/.test(r.type) ? 'pump' : (/风机|空调机组|冷却塔/.test(r.type) ? 'fan' : 'other');
      var ri = -1;
      slots[g].forEach(function (x) {
        var ek1 = 't10_' + x + '_1_1';
        if (ri < 0 && !st.ev[ek1] && !set[ek1]) ri = x;
      });
      if (ri < 0) return;
      set['t10_' + ri + '_1_1'] = r.type;
      set['t10_' + ri + '_2_1'] = t726Fmt(r.design, 2);
      set['t10_' + ri + '_3_1'] = t726Fmt(r.eval, 2);
      if (r.std) set['t10_' + ri + '_4_1'] = r.std;
      if (r.ok != null) set['t10_' + ri + '_5_1'] = r.ok ? '√' : '';
      n++;
    });
    if (eqs.length) done.push('水泵 / 风机等设备 ' + eqs.length + ' 台');

    if (!trs.length) miss.push('电力变压器额定容量、空载/负载损耗、短路阻抗');
    if (!eqs.length) miss.push('水泵 / 风机效率、依据标准、是否满足');
    if (n && st) {
      st.imp727 = st.imp727 || {};
      st.imp727[h] = 1;
    }
    return { done: done, miss: miss, skipped: [], side: '', hit: n, n: n };
  }

  function rules726(txt, set, keep) {
    var hRaw = textHash(String(txt || ''));
    var T = String(txt || '').replace(/^\ufeff/, '')
      .replace(/[０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); })
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/\r/g, '')
      /* Word 表格抽出来是「一列一行、行首带 Tab」：把 \n\t 收回同一行，空行仍是行分隔 */
      .replace(/\n\t/g, '\t');
    var st = cs('7.2.6');
    if (st && !keep) t726CleanPumpRows(st.ev);
    var h = hRaw;
    if (st && st.imp726 && st.imp726[h]) {
      return { done: [], miss: [], skipped: ['内容没变，已跳过'], side: '', hit: 0, dup: true };
    }
    var lines = T.split(/\n/), fans = [], pumpsH = [], pumpsC = [], hers = [], ecrs = [];
    var hdr = '', hdrN = 0, hdrOff = 0, secPump = '', fanHead = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/[ \u3000]+$/, '');
      if (!line.trim()) continue;
      var slim = line.replace(/\s+/g, '');
      /* 水泵表标题可能和表头之间夹着空行 / 序号，记下最近一次“供暖或空调水泵”的归属 */
      if (/供暖|采暖/.test(slim) && /水泵|循环泵/.test(slim)) secPump = 'h';
      else if (/空调|冷冻|冷却/.test(slim) && /水泵|循环泵/.test(slim)) secPump = 'c';
      var hk = t726HeaderKind(slim);
      if (hk) {
        var hc = t726Cells(line);
        hdr = hk; hdrN = hc.length;
        hdrOff = /^(?:序号|No\.?|编号)$/i.test(String(hc[0] || '').trim()) ? 1 : 0;
        fanHead = hk === 'fan' ? hc : null;
        continue;
      }
      if (/^(?:设计值|限值|规范值|标准值|降低幅度|降低比例|序号|备注)$/.test(slim)) continue;
      if (!hdr) continue;
      if (/(?:设备编号|设备名称|设计流量|设计扬程|单位风量耗功率|耗电输热比|耗电输冷|设计热负荷|设计冷)/.test(slim) &&
        !/\d+(?:\.\d+)?/.test(slim)) continue;
      var rawCells = t726Cells(line);
      /* DWG 主要设备表：表头有风量 + Ws值 + 全压效率，按列名逐段取，不能套固定 8 列 */
      if (hdr === 'fan' && fanHead && t726FanHasAir(fanHead)) {
        var fr = t726FanFromDwg(rawCells, fanHead);
        fr.forEach(function (r) { r.text = line; fans.push(r); });
        continue;
      }
      var cells = rawCells;
      if (hdrOff) cells = cells.slice(hdrOff);
      while (hdrN - hdrOff > cells.length) cells.push('');
      var rec = t726FromCells(hdr, cells, line);
      if (rec) {
        if (hdr === 'fan') fans.push(rec);
        else if (hdr === 'pump') {
          /* 两张水泵表同名，按最近的标题判断是供暖还是空调；判断不了就都放供暖侧 */
          var prev = i > 1 ? lines[i - 1] : '';
          if (secPump === 'c' || /空调|冷冻|冷却/.test(prev) || /空调|冷冻|冷却/.test(line)) pumpsC.push(rec);
          else pumpsH.push(rec);
        } else if (hdr === 'her') hers.push(rec);
        else if (hdr === 'ecr') ecrs.push(rec);
      }
    }
    var flat = T.replace(/\s+/g, '');
    if (!fans.length) fans = fans.concat(t726FromFlat('fan', flat));
    if (!hers.length) hers = hers.concat(t726FromFlat('her', flat));
    if (!ecrs.length) ecrs = ecrs.concat(t726FromFlat('ecr', flat));

    /* 风机：P(Y) / S(Y) 不写；K、X 开头优先排前面，没有 K/X 时按原顺序写其他风机 */
    fans = fans.filter(function (r) { return !t726FanExcluded(r.id); });
    fans.sort(function (a, b) { return t726FanRank(a.id) - t726FanRank(b.id); });

    var done = [], miss = [], n = 0;
    function writeArr(arr, bi, cols, mapper, label) {
      var hit = 0;
      arr.forEach(function (r) {
        var vals = mapper(r);
        if (!vals || !vals.some(function (v) { return v != null && v !== ''; })) return;
        if (t726Put(bi, cols, vals, set, keep, r.text || '')) { hit++; n++; }
      });
      if (hit) done.push(label + ' ' + hit + ' 行');
      return hit;
    }
    writeArr(pumpsH, 4, [0, 1, 2, 3, 4], function (r) {
      return [r.id || '供暖循环水泵', r.type || '供暖循环水泵', t726Fmt(r.flow, 2), t726Fmt(r.head, 2), t726Fmt(r.eff, 3)];
    }, '供暖系统循环水泵性能参数');
    writeArr(hers, 6, [0, 1, 2, 3, 4, 5, 6, 7], function (r) {
      return [t726Fmt(r.load, 2), t726Fmt(r.dt, 1), t726Fmt(r.A, 6), t726Fmt(r.B, 2),
        t726Fmt(r.L, 1), t726Fmt(r.alpha, 6), t726Fmt(r.design, 5), t726Fmt(r.limit, 5)];
    }, '集中供暖系统耗电输热比');
    var fanHit = writeArr(fans, 8, [0, 1, 2, 3, 4, 5, 6, 7], function (r) {
      return [r.id || '风机', r.type || '通风空调系统风机', r.form || '', t726Fmt(r.pressure, 1),
        t726Fmt(r.etaT, 3), t726Fmt(r.etaF, 3), t726Fmt(r.design, 4), t726Fmt(r.limit, 4)];
    }, '通风空调系统风机单位风量耗功率');
    if (fans.length > fanHit) miss.push('风机表只填了前 ' + fanHit + ' 行，剩余 ' + (fans.length - fanHit) + ' 台未写入（按设置不自动加行）');
    writeArr(pumpsC, 11, [0, 1, 2, 3, 4], function (r) {
      return [r.id || '空调循环水泵', r.type || '空调循环水泵', t726Fmt(r.flow, 2), t726Fmt(r.head, 2), t726Fmt(r.eff, 3)];
    }, '空调冷热水系统循环水泵性能参数');
    writeArr(ecrs, 13, [0, 1, 2, 3, 4, 5, 6, 7, 8], function (r) {
      return [t726Fmt(r.load, 2), t726Fmt(r.dt, 1), t726Fmt(r.A, 6), t726Fmt(r.B, 2),
        t726Fmt(r.L, 1), t726Fmt(r.alpha, 6), t726Fmt(r.design, 5), t726Fmt(r.limit, 5), t726Fmt(r.reduction, 1)];
    }, '空调冷热水系统耗电输冷（热）比');

    /* 风机降低比例：多台取最低降幅，偏保守 */
    var reds = [];
    fans.forEach(function (r) {
      var p = r.reduction;
      if (p == null && r.design != null && r.limit) p = (r.limit - r.design) / r.limit * 100;
      if (p != null && isFinite(p)) reds.push(p);
    });
    if (reds.length) {
      set.m9_0 = t726Fmt(Math.min.apply(null, reds), 1);
      recEvi('m9_0', { s: 'calc', by: '按各台风机的限值与设计值计算降低比例，多台取最低得 ' + set.m9_0 + '%' });
      done.push('风机单位风量耗功率降低比例 ' + set.m9_0 + '%（多台取最低）');
      n++;
    }

    /* 是否设集中供暖：只在文件明确写“是 / 否”或出现供暖水泵 / 耗电输热比表时勾 */
    var heatYes = /集中供暖系统[：:]\s*是|(?:本工程|本项目)[^。；]{0,30}(?:设|采用|设置)[^。；]{0,10}(?:集中供暖|集中采暖)/.test(flat);
    var heatNo = /集中供暖系统[：:]\s*否|(?:不设|无|不采用)[^。；]{0,10}(?:集中供暖|集中采暖)/.test(flat);
    if (heatYes || (!heatNo && (pumpsH.length || hers.length))) {
      set.o2_0 = '√'; set.o2_1 = null;
      recEvi('o2_0', { s: 'doc', by: heatYes ? '文件明确写设集中供暖系统' : '文件含供暖水泵/耗电输热比表，按设集中供暖勾选' });
      done.push('项目设集中供暖系统（是）'); n++;
    } else if (heatNo) {
      set.o2_1 = '√'; set.o2_0 = null;
      recEvi('o2_1', { s: 'doc', by: '文件明确写不设集中供暖系统' });
      done.push('项目不设集中供暖系统（否）'); n++;
    } else miss.push('是否设集中供暖系统');

    if (!fans.length) miss.push('风机单位风量耗功率（设备编号 / 风压 / 风机效率 / 设计值 / 限值）');
    if (!hers.length && !ecrs.length) miss.push('耗电输热比 / 耗电输冷（热）比计算表');
    var noLimit = fans.filter(function (r) { return r.limit == null; }).length +
      hers.filter(function (r) { return r.limit == null; }).length +
      ecrs.filter(function (r) { return r.limit == null; }).length;
    if (noLimit) miss.push(noLimit + ' 行没有限值，需按 GB 50189 / GB 50736 补');

    if (n && st) {
      st.imp726 = st.imp726 || {};
      st.imp726[h] = 1;
    }
    return { done: done, miss: miss, skipped: [], side: '', hit: n, n: n };
  }
  /* 按表内“负荷 / 温差 / A / B / 管长 / α”和上面的水泵参数，
     用规范公式补设计值、限值、降低幅度；只在目标格为空时补设计值，
     限值和降低幅度按前面的填写实时重算。 */
  function t726PumpSum(bi) {
    var ev = (cs('7.2.6') && cs('7.2.6').ev) || {}, sum = 0, has = false;
    Object.keys(ev).forEach(function (k) {
      var m = k.match(new RegExp('^t' + bi + '_([^_]+)_0_1$'));
      if (!m) return;
      var row = m[1], g = t726Num(ev['t' + bi + '_' + row + '_2_1']);
      var h = t726Num(ev['t' + bi + '_' + row + '_3_1']);
      var e = t726Eff(ev['t' + bi + '_' + row + '_4_1']);
      if (g != null && h != null && e) { sum += g * h / e; has = true; }
    });
    return has ? sum : null;
  }
  function t726Recalc(ev, updateDom, keep) {
    var st = cs('7.2.6');
    if (!st) return;
    ev = ev || (st.ev = st.ev || {});
    var auto = st.auto726 = st.auto726 || {};
    var active = document.activeElement, akey = active && active.dataset ? active.dataset.ek : '';
    function setKey(k, val, digits) {
      if (val == null || !isFinite(val) || k === akey) return;
      var s = t726Fmt(val, digits == null ? 5 : digits);
      ev[k] = s;
      if (updateDom) {
        var el = document.querySelector('[data-ek="' + k + '"]');
        if (el && document.activeElement !== el) el.value = s;
      }
    }
    function rows(bi) {
      var ids = {};
      Object.keys(ev).forEach(function (k) {
        var m = k.match(new RegExp('^t' + bi + '_([^_]+)_0_1$'));
        if (m) ids[m[1]] = 1;
      });
      return Object.keys(ids);
    }
    [[6, '4', false], [13, '11', true]].forEach(function (cfg) {
      var bi = cfg[0], pumpBi = cfg[1], hasReduce = cfg[2];
      var ids = rows(bi);
      var pump = t726PumpSum(pumpBi);
      ids.forEach(function (row) {
        var pre = 't' + bi + '_' + row + '_';
        var load = t726Num(ev[pre + '0_1']), dt = t726Num(ev[pre + '1_1']);
        var A = t726Num(ev[pre + '2_1']), B = t726Num(ev[pre + '3_1']);
        var L = t726Num(ev[pre + '4_1']), alpha = t726Num(ev[pre + '5_1']);
        var design = t726Num(ev[pre + '6_1']);
        var limit = null;
        if (A != null && B != null && alpha != null && L != null && dt) {
          limit = A * (B + alpha * L) / dt;
          setKey(pre + '7_1', limit, 5);
          recEvi(pre + '7_1', { s: 'calc', by: '按 A×(B+α×L)/Δt 计算限值', dep: [pre + '2_1', pre + '3_1', pre + '5_1', pre + '4_1', pre + '1_1'] });
        } else {
          limit = t726Num(ev[pre + '7_1']);
        }
        /* 设计值空着，或上次是软件按公式填的，才随前面的参数更新；
           用户手填 / 文件自带的设计值不覆盖 */
        var dk = pre + '6_1';
        if ((design == null || auto[dk]) && pump != null && load && ids.length === 1) {
          design = 0.003096 * pump / load;
          setKey(dk, design, 5);
          auto[dk] = 1;
          recEvi(dk, { s: 'calc', by: '按水泵总功率与设计热/冷负荷计算设计值 0.003096×Σ(GH/η)/Q', dep: [pre + '0_1'] });
        }
        if (hasReduce && design != null && limit) {
          setKey(pre + '8_1', (limit - design) / limit * 100, 1);
          recEvi(pre + '8_1', { s: 'calc', by: '按(限值-设计值)/限值×100 计算降低幅度', dep: [pre + '6_1', pre + '7_1'] });
        }
      });
    });
  }
  function t726SyncScoreUI() {
    var st = cs('7.2.6');
    if (!st) return;
    document.querySelectorAll('#view .score-sel[data-i], #view .score-num[data-i]').forEach(function (el) {
      var i = +el.dataset.i;
      if (st.s && st.s[i] != null) el.value = st.s[i];
    });
    var pill = document.getElementById('clausePill');
    if (pill) pill.textContent = '本条自评得分 ' + clauseAuto('7.2.6') + ' / ' + clauseCap(BY['7.2.6']);
  }
  /* 按表内已填的设计值 / 限值判第 1、2 款；只判有完整数据、且没有缺限值的行 */
  function t726Pct(ev, keep) {
    var reds = [];
    Object.keys(ev || {}).forEach(function (k) {
      var m = k.match(/^t8_([^_]+)_(\d+)_1$/);
      if (!m || +m[2] !== 6) return;
      var pre = 't8_' + m[1] + '_';
      var d = t726Num(ev[pre + '6_1']), l = t726Num(ev[pre + '7_1']);
      if (d != null && l && l > 0) reds.push((l - d) / l * 100);
    });
    if (reds.length) {
      ev.m9_0 = t726Fmt(Math.min.apply(null, reds), 1);
      recEvi('m9_0', { s: 'calc', by: '按各台风机限值/设计值计算降低比例，多台取最低得 ' + ev.m9_0 + '%' });
    }
  }
  function t726Score(ev, keep) {
    t726Pct(ev, keep);
    function evalRows(bi, dCol, lCol, rCol) {
      var out = { seen: 0, unknown: 0, fail: 0 };
      Object.keys(ev || {}).forEach(function (k) {
        var m = k.match(new RegExp('^t' + bi + '_([^_]+)_(\\d+)_1$'));
        if (!m) return;
        var row = m[1], col = +m[2];
        if (col !== dCol && col !== lCol && col !== rCol) return;
        if (row === '0') return;
        var pre = 't' + bi + '_' + row + '_';
        var d = t726Num(ev[pre + dCol + '_1']);
        var l = t726Num(ev[pre + lCol + '_1']);
        var r = rCol != null ? t726Num(ev[pre + rCol + '_1']) : null;
        if (d == null && l == null && r == null) return;
        if (r != null && d == null && l == null) {
          out.seen++;
          if (r < 20) out.fail++;
          return;
        }
        if (d == null || l == null || l <= 0) { out.unknown++; return; }
        out.seen++;
        if (d > l * 0.8 + 1e-9) out.fail++;
      });
      return out;
    }
    var f = evalRows(8, 6, 7, null);
    var h = evalRows(6, 6, 7, null);
    var c = evalRows(13, 6, 7, 8);
    var st = cs('7.2.6');
    if (!st) return;
    st.s = st.s || [];
    var any = false;
    if (f.seen && !f.unknown) {
      st.s[0] = f.fail ? '0' : '2';
      any = true;
      recEvi('s:0', { s: 'calc', by: '按风机单位风量耗功率设计值/限值判定 → 第 1 款 ' + (f.fail ? '0' : '2') + ' 分' });
    }
    if ((h.seen || c.seen) && !(h.unknown || c.unknown)) {
      /* 只有集中供暖或只有空调冷热水时，按实际存在的系统判；两套都有则都要达标 */
      st.s[1] = ((h.seen && h.fail) || (c.seen && c.fail)) ? '0' : '3';
      any = true;
      recEvi('s:1', { s: 'calc', by: '按耗电输热/输冷比设计值/限值判定 → 第 2 款 ' + st.s[1] + ' 分' });
    }
    if (any) { st.ql = 's'; st.q = ''; }
  }
    scope.e716Flags = e716Flags;
    scope.e716Split = e716Split;
    scope.e716CodeLabel = e716CodeLabel;
    scope.e716CleanType = e716CleanType;
    scope.rules716 = rules716;
    scope.t726Num = t726Num;
    scope.t726Eff = t726Eff;
    scope.t726PairFromRows = t726PairFromRows;
    scope.t726RateFromPair = t726RateFromPair;
    scope.t726PureNum = t726PureNum;
    scope.t726Fmt = t726Fmt;
    scope.t726Cells = t726Cells;
    scope.t726HeaderKind = t726HeaderKind;
    scope.t726FanLimit = t726FanLimit;
    scope.t726PumpBad = t726PumpBad;
    scope.t726PumpOk = t726PumpOk;
    scope.t726CleanPumpRows = t726CleanPumpRows;
    scope.t726FromCells = t726FromCells;
    scope.t726FromFlat = t726FromFlat;
    scope.t726FanSegments = t726FanSegments;
    scope.t726FanExcluded = t726FanExcluded;
    scope.t726FanRank = t726FanRank;
    scope.t726FanFromDwg = t726FanFromDwg;
    scope.t726FanHasAir = t726FanHasAir;
    scope.t726RowKeys = t726RowKeys;
    scope.t726RowFree = t726RowFree;
    scope.t726Put = t726Put;
    scope.rules727aux = rules727aux;
    scope.rules726 = rules726;
    scope.t726PumpSum = t726PumpSum;
    scope.t726Recalc = t726Recalc;
    scope.t726SyncScoreUI = t726SyncScoreUI;
    scope.t726Pct = t726Pct;
    scope.t726Score = t726Score;
  };
})();
