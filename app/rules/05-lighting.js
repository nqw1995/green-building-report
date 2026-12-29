/* GB/T 50378 本地识别规则模块：5.1.5 / 7.2.7 建筑照明与照明功率密度。
   由 rules.js 按依赖顺序安装到同一个 scope，保持原函数闭包字段不变。 */
(function () {
  'use strict';
  window.GBRulesModules = window.GBRulesModules || {};
  window.GBRulesModules["05-lighting"] = function (scope) {
    var BY = scope.BY;
    var cs = scope.cs;
    var tbSeq = scope.tbSeq;
    var addTbRow = scope.addTbRow;
    var renderTopMid = scope.renderTopMid;
    var LUX_FIX = scope.LUX_FIX;
    var normDocText = scope.normDocText;
    var docLines = scope.docLines;
    var sndPut = scope.sndPut;
  var LUX_UP = { '5.1.5': 1, '7.2.7': 6 };          /* 条文 → 目标表所在 ev 下标 */
  function luxIs(id) { return LUX_UP[id] !== undefined; }

  /* 「照明数量质量」设计说明表：一行一个房间，房名后面跟 7 个值
     照度规范值 / 照度设计值 / 功率密度规范值 / 功率密度设计值 / UGR / U0 / Ra，
     空项在报告里写成「-」或「二次装修」，按占位算，不算缺项。 */
  function luxTableRooms(txt0) {
    var txt = String(txt0 == null ? '' : txt0);
    var cut = txt.indexOf('【暖通参数表】');
    if (cut >= 0) txt = txt.slice(0, cut);          /* DWG 里同时有暖通表：照明识别不吃那一段 */
    var out = [], seen = {};
    function val(t) {
      var s = String(t == null ? '' : t).trim();
      if (!s || /^-+$|—|二次装/.test(s)) return null;
      if (/^[a-zA-Z]?\d+(?:\.\d+)?\s*(m|米)/i.test(s)) return null;      /* 参考平面 0.75m 之类 */
      var m = s.match(/-?\d+(?:\.\d+)?/);
      return m ? parseFloat(m[0]) : null;
    }
    /* 不是房间、是灯具/电缆参数表的行，别当房间 */
    var JUNK = /灯具|光源|灯盘|镇流器|色温|显色指数$|Ra$|效能|光效|电缆|导线|开关|插座|变压器|电流|电压|功率因数|照度值|高度|距离|反射|名称|类别|规范|标准值|设计值/;
    function addRow(cells, tab) {
      if (cells.length < 8) return;                                     /* 房名 + 7 个值（后面可能还有参考平面列） */
      var isVal = function (s) { return /^-+$|—|二次装|[0-9]/.test(s); };
      /* 「停车库 / 车道」这种房名占两格的，先并回房名 */
      while (cells.length > 8 && !isVal(cells[1])) { cells[0] = cells[0] + (cells[1] || ''); cells.splice(1, 1); }
      var name = String(cells[0] || '').trim();
      if (!name || /\d/.test(name) || name.length > 30 || JUNK.test(name)) return;
      var nm = name.replace(/[\s\u3000]/g, '');
      if (seen[nm]) return;
      var v = cells.slice(1, 8).map(val);
      if (v[0] == null && v[1] == null && v[2] == null && v[3] == null) return;   /* 至少一个照度/LPD 值（设计说明表常只给设计值） */
      seen[nm] = 1;
      out.push({ name: nm, Es: v[0], E: v[1], LPDt: v[2], LPD: v[3], UGR: v[4], U0: v[5], Ra: v[6], table: 1 });
    }
    /* Tab 分隔的表（DWG / Excel）：必须按原文切，normDocText 会把连续 Tab 压掉，
       空格子丢一个整行就错位 */
    String(txt == null ? '' : txt).replace(/\r/g, '').split('\n').forEach(function (l) {
      if (l.indexOf('\t') < 0) return;
      l = l.trim();
      if (!l || /照度标准值|功率密度限值|眩光|均匀度|显色|参考平面|房间或场所|规范值|设计值|房间类别|房间名称/.test(l)) return;
      var cells = l.split('\t').map(function (s) { return String(s).trim(); });
      while (cells.length && cells[cells.length - 1] === '') cells.pop();
      addRow(cells, true);
    });
    /* 空格分隔的表（PDF / Word 排版）：照旧走 docLines */
    docLines(normDocText(txt)).forEach(function (l) {
      if (l.indexOf('\t') >= 0) return;
      if (/照度标准值|功率密度限值|眩光|均匀度|显色|参考平面|房间或场所|规范值|设计值|房间类别|房间名称/.test(l)) return;
      var cells = l.split(/\s{2,}|\s(?=(?:-|—|二次装|\d))/).map(function (s) { return String(s).trim(); }).filter(function (s) { return s !== ''; });
      addRow(cells, false);
    });
    return out;
  }

  /* 一份照度计算书里每个房间一段：「房间类别」行（照度要求值 + 功率密度目标值）在前，
     其后是「房间名称」「计算照度」「实际功率密度」。参数先暂存，落到下一个房间名称上。 */
  function luxRooms(txt) {
    var lines = docLines(normDocText(txt)), out = [], cur = null, pend = { Es: null, LPDt: null };
    function n1(s) { return s == null ? null : parseFloat(s); }
    lines.forEach(function (l) {
      var defLine = /房间类别|照度要求值/.test(l) && !/房间名称/.test(l);
      if (defLine) {
        var a1 = l.match(/照度要求值\s*[:：]?\s*(\d+(?:\.\d+)?)/);
        if (a1) pend.Es = n1(a1[1]);
        var a2 = l.match(/目标值\s*[:：]?\s*(\d+(?:\.\d+)?)/);
        if (a2) pend.LPDt = n1(a2[1]);
      }
      var mN = l.match(/房间名称\s*[:：]\s*(.{2,40})/);
      if (mN) {
        var nm = mN[1].replace(/（[^）]*[层F][^）]*）/g, '').replace(/\([^)]*[层F][^)]*\)/g, '').trim();
        cur = { name: nm, E: null, Es: pend.Es, LPD: null, LPDt: pend.LPDt };
        out.push(cur);
        pend = { Es: null, LPDt: null };
        return;
      }
      if (!cur) return;
      if (cur.Es == null) {
        var b1 = l.match(/照度要求值\s*[:：]?\s*(\d+(?:\.\d+)?)/);
        if (b1) cur.Es = n1(b1[1]);
      }
      if (cur.LPDt == null) {
        var b2 = l.match(/目标值\s*[:：]?\s*(\d+(?:\.\d+)?)/);
        if (b2) cur.LPDt = n1(b2[1]);
      }
      if (cur.E == null) {
        var b3 = l.match(/计算照度\s*[:：]\s*(\d+(?:\.\d+)?)/);
        if (b3) cur.E = n1(b3[1]);
      }
      if (cur.LPD == null) {
        var b4 = l.match(/实际功率密度\s*[:：]\s*(\d+(?:\.\d+)?)/);
        if (b4) cur.LPD = n1(b4[1]);
      }
    });
    var got = out.filter(function (r) { return r.name && (r.E != null || r.Es != null || r.LPD != null); });
    /* 不是照度计算书那种分段写法，就按「设计说明表」的一行一间房解析 */
    return got.length ? got : luxTableRooms(txt);
  }

  /* 表里的数据行（跳过表头、子表头行和横向合并行；保留用户手动加出来的行） */
  function luxRows(id, bi) {
    var c = BY[id], st = cs(id);
    if (!c || !c.ev || !c.ev[bi] || !st) return [];
    return tbSeq(c.ev[bi], bi, st, id).filter(function (e) {
      if (e.key === 'H' || !e.cells || e.cells.length < 5) return false;
      if (e.key.charAt(0) === 'b' && e.base === 0) return false;   /* 设计值/标准值 子表头 */
      /* 第 0 列允许是「主要功能房间 / 其他房间」这种纵向合并的分组标题，其余列不许合并 */
      return !e.cells.some(function (x, i) { return x && x.rs > 1 && i !== 0; });
    });
  }

  /* 按第 0 列的分组标题（纵向合并）切段，7.2.7 = 主要功能房间 / 其他房间两块 */
  function luxGroups(rows) {
    var gs = [], cur = null;
    (rows || []).forEach(function (r) {
      var title = !!(r.cells && r.cells[0] && r.cells[0].rs > 1);
      if (!cur || title) { cur = { rows: [] }; gs.push(cur); }
      cur.rows.push(r);
    });
    return gs;
  }

  /* 行不够就在这段末尾补「增加一行」，补完重新取行序；补出来的行 id 记在 st.luxIns 里，
     清空表格时只收掉这些自动加的行 */
  function luxEnsure(id, bi, groupRows, need) {
    var last = groupRows[groupRows.length - 1];
    if (!last) return;
    var st = cs(id);
    if (!st) return;
    var add = need - groupRows.length;
    for (var i = 0; i < add; i++) {
      addTbRow(id, bi, last.key);
      var ins = (st.ins && st.ins[bi]) || [];
      var tail = ins[ins.length - 1];
      if (tail && tail.id) { st.luxIns = st.luxIns || []; st.luxIns.push(tail.id); }
    }
  }

  /* 7.2.7 第 1 款的「目标值」一律按 7.2.7 条文说明转引的《建筑照明设计标准》
     GB/T 50034-2024 表 6.3.x 的目标值自动查表（文件里那列「规范值」是旧版现行值，不采）。
     标准目标值表没列的房间（变配电室、柴油发电机房、电梯机房等）才沿用文件里的数；
     文件里也没有就留空，不编数。 */
  var LUX_TARGET = [
    /* 先匹配复合房间名里的附属空间，避免「客房走廊」被「客房」、「办公室卫生间」被「办公室」抢先命中 */
    { re: /走廊|走道/, v: 1.5 },
    { re: /厕所|卫生间|盥洗|浴室/, v: 2.0 },
    { re: /高档超市/, v: 12.0 },
    { re: /仓储式|专卖店/, v: 8.0 },
    { re: /超市/, v: 8.0 },
    { re: /高档商店|高档营业厅|高级商店/, v: 11.0 },
    { re: /一般商店|商店营业厅|营业厅/, v: 7.0 },
    { re: /高档办公室|高级办公室|设计室/, v: 9.5 },
    { re: /办公室|会议室|洽谈室/, v: 6.5 },
    { re: /服务大厅/, v: 8.0 },
    { re: /老年阅览室/, v: 9.5 },
    { re: /美术教室/, v: 9.5 },
    { re: /计算机教室|电子阅览室/, v: 9.5 },
    { re: /美术制作室|编目室/, v: 9.5 },
    { re: /教室|阅览室|图书|实验室/, v: 6.5 },
    { re: /学生宿舍/, v: 3.5 },
    /* GB/T 50034-2024 表 6.3.9 没有单列幼儿园的活动室、寝室/睡眠区、多功能活动室、
       喂奶室；按表 6.3.3（公共活动室、居室）和表 6.3.9（学生宿舍、多媒体教室）
       里功能、照度最接近的房间取目标值。
       表 6.3.15 也没有单列楼梯间，只列了走廊（普通 1.5 / 高档 2.5）；表 5.5.1
       虽把走廊、流动区域、楼梯间并列，但没有楼梯间的 LPD 目标值。楼梯间目标值
       不再套走廊，留空不填；导入备注会注明。 */
    { re: /多功能活动室|活动室/, v: 6.5 },
    { re: /寝室|睡眠区/, v: 3.5 },
    { re: /喂奶室/, v: 4.0 },
    { re: /宿舍|居室/, v: 4.0 },
    { re: /病房|候诊|挂号/, v: 4.0 },
    { re: /治疗室|诊室|护士站/, v: 6.5 },
    { re: /化验室|药房/, v: 9.5 },
    { re: /客房/, v: 4.5 },
    { re: /西餐厅/, v: 4.0 },
    { re: /中餐厅|餐厅|大堂|公共大厅|中央大厅|售票大厅|常设展厅|一般展厅/, v: 6.0 },
    { re: /多功能厅|宴会厅|高档展厅|交易大厅|主控制室/, v: 9.5 },
    { re: /绘画展厅/, v: 3.5 },
    { re: /雕塑展厅|藏品提看室|精细件库/, v: 4.0 },
    { re: /藏品库房|半成品库/, v: 2.5 },
    { re: /弱电机房|网络中心|计算机站|计算机房|电话站/, v: 9.5 },
    { re: /控制室/, v: 6.5 },
    { re: /风机房|空调机房|泵房/, v: 2.5 },
    { re: /冷冻站|压缩空气站|锅炉房/, v: 3.5 },
    { re: /计量室|测量室/, v: 9.5 },
    { re: /试验室|检验/, v: 6.5 },
    { re: /停车库|车库|车道|车位/, v: 1.4 },
    { re: /仓库|库房/, v: 2.5 },
    { re: /起居室|卧室|厨房/, v: 4.0 },
    { re: /车辆加油站|加油站/, v: 3.5 }
  ];
  function luxTarget(nm) {
    for (var i = 0; i < LUX_TARGET.length; i++) if (LUX_TARGET[i].re.test(nm)) return LUX_TARGET[i].v;
    return null;
  }

  /* 照度标准值 / UGR / U0 / Ra 的规范值（GB/T 50034-2024 表 5.3.x、5.5 通用房间）。
     识别到的数和规范值不一样时，按规范值写，并在导入备注里注明改了什么。
     表里没有的房间（幼儿园活动室、寝室等）不动，避免瞎编。 */
  var LUX_STD = [
    /* 先匹配走廊/卫生间等附属空间，避免被前面的「客房」「办公室」等宽泛房间名抢先命中 */
    { re: /客房层走廊|客房走廊/, E: 50, UGR: null, U0: 0.4, Ra: 80 },
    { re: /走廊|走道/, E: 100, UGR: null, U0: 0.4, Ra: 80 },
    { re: /卫生间|厕所|盥洗|浴室/, E: 150, UGR: null, U0: null, Ra: 80 },
    { re: /高档办公室|设计室|高级办公室/, E: 500, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /办公室|会议室|洽谈室/, E: 300, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /服务大厅/, E: 300, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /高档超市/, E: 500, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /超市|仓储式|专卖店/, E: 300, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /高档商店|高档营业厅/, E: 500, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /营业大厅|交易大厅/, E: 300, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /营业厅|商店/, E: 300, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /营业柜台/, E: 500, UGR: null, U0: 0.6, Ra: 80 },
    { re: /一般活动区/, E: 75, UGR: null, U0: null, Ra: 80 },
    { re: /床头/, E: 150, UGR: null, U0: null, Ra: 80 },
    { re: /客房/, E: 150, UGR: null, U0: null, Ra: 80 },
    { re: /中餐厅/, E: 200, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /西餐厅/, E: 150, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /多功能厅|宴会厅/, E: 300, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /大堂|公共大厅/, E: 200, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /餐厅/, E: 200, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /喂奶室/, E: 150, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /活动室/, E: 300, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /寝室|睡眠区/, E: 100, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /电话站|网络中心|弱电机房/, E: 500, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /美术教室/, E: 500, UGR: 19, U0: 0.6, Ra: 90 },
    { re: /计算机教室|电子阅览室/, E: 500, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /教室|阅览室|实验室|多媒体/, E: 300, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /学生宿舍/, E: 150, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /楼梯间/, E: 100, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /候诊|挂号/, E: 200, UGR: 22, U0: 0.4, Ra: 80 },
    { re: /治疗室|诊室/, E: 300, UGR: 19, U0: 0.7, Ra: 80 },
    { re: /化验室|药房/, E: 500, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /手术室/, E: 750, UGR: 19, U0: 0.7, Ra: 90 },
    { re: /重症监护/, E: 300, UGR: 19, U0: 0.6, Ra: 90 },
    { re: /病房/, E: 200, UGR: 19, U0: 0.6, Ra: 80 },
    { re: /护士站/, E: 300, UGR: null, U0: 0.6, Ra: 80 },
    { re: /一般展厅/, E: 200, UGR: 22, U0: 0.6, Ra: 80 },
    { re: /高档展厅/, E: 300, UGR: 22, U0: 0.6, Ra: 80 }
  ];
  function luxStd(nm) {
    for (var i = 0; i < LUX_STD.length; i++) if (LUX_STD[i].re.test(nm)) return LUX_STD[i];
    return null;
  }
  /* LUX_FIX 由 app.js 注入，和 AI 直填共用同一个数组 */
  function luxUse(std, val, what, nm) {
    if (std == null) return val;
    var rec = {};
    if (val != null && String(val).trim() !== '' && Math.abs(+val - std) > 0.001) {
      var dup = false;
      for (var i = 0; i < LUX_FIX.length; i++) {
        var x = LUX_FIX[i] || {};
        if (x.what === what && x.room === nm && String(x.from) === String(val) && String(x.to) === String(std)) { dup = true; break; }
      }
      if (!dup) { rec.what = what; rec.room = nm; rec.from = val; rec.to = std; LUX_FIX.push(rec); }
    }
    return std;
  }

  function luxMainRoom(nm) {
    return /活动室|寝室|教室|办公|会议|多功能|音体|图书|阅览|保健|晨检|厨房|餐厅|报告厅|演艺|起居|幼儿|托育|睡房|游戏|营业厅|商店|服务大厅/.test(nm);
  }

  function luxPutRoom(st, pre, row, r, cnt) {
    var id2 = row.base != null ? row.base : row.id;
    var std = luxStd(r.name);
    sndPut(st, pre, id2, 0, r.name, cnt);
    if (r.E != null) sndPut(st, pre, id2, 1, r.E.toFixed(0), cnt);
    /* 照度标准值：文件里有值但和规范值不同 → 写规范值，并记进备注 */
    var es = (r.Es != null) ? luxUse(std ? std.E : null, r.Es, '照度标准值', r.name) : (std ? std.E : null);
    if (es != null) sndPut(st, pre, id2, 2, (+es).toFixed(0), cnt);
    /* UGR / U0 / Ra：设计列放文件值，标准列放规范值（规范没给就同值） */
    var ugr = std && std.UGR != null ? std.UGR : r.UGR;
    var u0 = std && std.U0 != null ? std.U0 : r.U0;
    var ra = std && std.Ra != null ? std.Ra : r.Ra;
    if (r.UGR != null && std && std.UGR != null) luxUse(std.UGR, r.UGR, 'UGR', r.name);
    if (r.U0 != null && std && std.U0 != null) luxUse(std.U0, r.U0, 'U0', r.name);
    if (r.Ra != null && std && std.Ra != null) luxUse(std.Ra, r.Ra, 'Ra', r.name);
    if (r.UGR != null) sndPut(st, pre, id2, 3, String(r.UGR), cnt);
    if (ugr != null) sndPut(st, pre, id2, 4, String(ugr), cnt);
    /* 说明里统一眩光值（设计值、标准值）都没写的，两列都填「/」，不留空格 */
    if (r.UGR == null && ugr == null) {
      sndPut(st, pre, id2, 3, '/', cnt);
      sndPut(st, pre, id2, 4, '/', cnt);
    }
    if (r.U0 != null) sndPut(st, pre, id2, 5, String(r.U0), cnt);
    if (u0 != null) sndPut(st, pre, id2, 6, String(u0), cnt);
    if (r.Ra != null) sndPut(st, pre, id2, 7, String(r.Ra), cnt);
    if (ra != null) sndPut(st, pre, id2, 8, String(ra), cnt);
  }

  function luxFill515(rooms, keep) {
    var out = { n: 0, done: [] }, st = cs('5.1.5');
    if (!st) return out;
    st.ev = st.ev || {};
    var rows = luxRows('5.1.5', 1);
    if (!rows.length) return out;
    function rowId(row) { return row.base != null ? row.base : row.id; }
    function rowName(row) {
      var v = st.ev['t1_' + rowId(row) + '_0_1'];
      return v == null ? '' : String(v).trim();
    }
    function emptyRow(row) { return rowName(row) === ''; }
    var byName = {};
    rows.forEach(function (row) { var n = rowName(row); if (n) byName[n] = row; });
    /* 同一份表重复导入时按房名复用已有行，只有新房间才补行，避免越导越长 */
    var fresh = rooms.filter(function (r) { return !byName[r.name]; });
    var emptyN = rows.filter(emptyRow).length;
    if (!keep && fresh.length > emptyN) { luxEnsure('5.1.5', 1, rows, rows.length + (fresh.length - emptyN)); rows = luxRows('5.1.5', 1); }
    rooms.forEach(function (r) {
      var row = byName[r.name] || null;
      if (!row) {
        for (var k = 0; k < rows.length; k++) { if (emptyRow(rows[k])) { row = rows[k]; break; } }
      }
      if (!row) return;
      var cnt = { n: 0 };
      luxPutRoom(st, 't1_', row, r, cnt);
      byName[r.name] = row;
      if (cnt.n) out.done.push(r.name + ' 照度 ' + (r.E != null ? r.E.toFixed(0) : '') + '/' + (r.Es != null ? r.Es.toFixed(0) : ''));
      out.n += cnt.n;
    });
    return out;
  }

  function luxFill727(rooms, keep) {
    var out = { n: 0, done: [], pass: 0, all: 0, mainN: 0, mainAll: 0 };
    var st = cs('7.2.7');
    if (!st) return out;
    st.ev = st.ev || {};
    var rows = luxRows('7.2.7', 6);
    if (!rows.length) return out;
    var mainRooms = rooms.filter(function (r) { return luxMainRoom(r.name); });
    var otherRooms = rooms.filter(function (r) { return !luxMainRoom(r.name); });
    var gs = luxGroups(rows);
    if (gs.length < 2) { gs = [{ rows: rows.slice(0, 4) }, { rows: rows.slice(4) }]; }
    var g0 = gs[0], g1 = gs[1];
    function emptyIn(group) {
      var n = 0;
      group.rows.forEach(function (row) {
        var id2 = row.base != null ? row.base : row.id;
        var v = st.ev['t6_' + id2 + '_1_1'];
        if (v == null || String(v).trim() === '') n++;
      });
      return n;
    }
    var e0 = emptyIn(g0), e1 = emptyIn(g1);
    function rowId(row) { return row.base != null ? row.base : row.id; }
    function rowName(row) { var v = st.ev['t6_' + rowId(row) + '_1_1']; return v == null ? '' : String(v).trim(); }
    var byName = {};
    rows.forEach(function (row) { var n = rowName(row); if (n) byName[n] = row; });
    var freshMain = mainRooms.filter(function (r) { return !byName[r.name]; });
    var freshOther = otherRooms.filter(function (r) { return !byName[r.name]; });
    if (!keep && freshMain.length > e0) luxEnsure('7.2.7', 6, g0.rows, g0.rows.length + (freshMain.length - e0));
    if (!keep && freshOther.length > e1) luxEnsure('7.2.7', 6, g1.rows, g1.rows.length + (freshOther.length - e1));
    rows = luxRows('7.2.7', 6); gs = luxGroups(rows);
    if (gs.length < 2) { gs = [{ rows: rows.slice(0, 4) }, { rows: rows.slice(4) }]; }
    g0 = gs[0]; g1 = gs[1];

    function fillGroup(group, list, isMain) {
      list.forEach(function (r) {
        var row = byName[r.name] || null;
        if (!row) {
          for (var k = 0; k < group.rows.length; k++) {
            if (rowName(group.rows[k]) === '') { row = group.rows[k]; break; }
          }
        }
        if (!row) return;
        var cnt = { n: 0 }, id2 = row.base != null ? row.base : row.id;
        /* 目标值先按 GB/T 50034-2024 表 6.3.x 查；标准表未列的房间取文件里的目标值，
           文件也没有就留空，不再自动填「/」。
           楼梯间没有 LPD 目标值，不套走廊，目标值留空；旧版本自动填过的 1.5/2.5 清掉。 */
        var isStair = /楼梯间/.test(r.name);
        var lpdT = isStair ? null : luxTarget(r.name);
        if (!isStair && lpdT == null) lpdT = r.LPDt;
        if (isStair && !keep) {
          var kT = 't6_' + id2 + '_5_1', oldT = st.ev[kT] == null ? '' : String(st.ev[kT]).trim();
          if (oldT === '1.5' || oldT === '2.5') { delete st.ev[kT]; cnt.n++; }
        }
        var lpdTxt = lpdT;
        if (typeof lpdT === 'number') lpdTxt = lpdT.toFixed(1);
        var stdQ = luxStd(r.name);
        var esR = (r.Es != null) ? luxUse(stdQ ? stdQ.E : null, r.Es, '照度标准值', r.name) : (stdQ ? stdQ.E : null);
        sndPut(st, 't6_', id2, 1, r.name, cnt);
        byName[r.name] = row;
        if (r.E != null) sndPut(st, 't6_', id2, 2, r.E.toFixed(0), cnt);
        if (esR != null) sndPut(st, 't6_', id2, 3, (+esR).toFixed(0), cnt);
        if (r.LPD != null) sndPut(st, 't6_', id2, 4, r.LPD.toFixed(2), cnt);
        if (lpdT != null) sndPut(st, 't6_', id2, 5, lpdTxt, cnt);
        if (r.LPD != null && typeof lpdT === 'number') {
          out.all++; out.mainAll += (isMain ? 1 : 0);
          if (r.LPD <= lpdT) { out.pass++; if (isMain) out.mainN++; }
        }
        if (cnt.n) out.done.push(r.name + ' LPD ' + (r.LPD != null ? r.LPD.toFixed(2) : '') + '/' + (lpdTxt != null ? lpdTxt : ''));
        out.n += cnt.n;
      });
    }
    fillGroup(g0, mainRooms, true);
    if (g1 && g1 !== g0) fillGroup(g1, otherRooms, false);

    /* 第 1 款：有目标值的主要功能房间 LPD 全部达到目标值 → 5 分。
       目标值表和文件都没给目标值的房间，无法判定，不计入分母，避免虚给或误判。 */
    st.s = st.s || [];
    if (out.mainAll > 0) {
      var okAll727 = out.mainN === out.mainAll;
      var want727 = okAll727 ? '5' : '';
      var old727 = st.s[0] == null ? '' : String(st.s[0]).trim();
      if (old727 !== want727) { st.s[0] = want727; if (want727) out.n++; }
      st.ql = 's'; st.q = '';
      if (typeof renderTopMid === 'function') renderTopMid();
      if (okAll727) out.done.push('7.2.7 第 1 款（主要功能房间 LPD 达目标值）5 分');
      else out.done.push('7.2.7 第 1 款：存在主要功能房间 LPD 未达目标值，已清空旧自动分');
    }
    return out;
  }

  function rulesLux(txt, keep) {
    LUX_FIX.length = 0;
    var rooms = luxRooms(txt);
    var a = luxFill515(rooms, keep), b = luxFill727(rooms, keep);
    var done = a.done.concat(b.done), miss = [];
    if (!rooms.length) {
      miss.push('房间照度/功率密度（没读到「房间名称 / 照度要求值 / 计算照度 / 实际功率密度」这样的段）');
    } else if (a.n + b.n === 0) {
      miss.push('表格已填满或已有内容（只填空格，不覆盖）');
    }
    var q = rooms.some(function (r) { return r.UGR != null || r.U0 != null || r.Ra != null; });
    return { done: done, miss: miss, hit: a.n + b.n, n: a.n + b.n, rooms: rooms, fix: LUX_FIX.slice(), q: q };
  }
    scope.LUX_UP = LUX_UP;
    scope.luxIs = luxIs;
    scope.luxTableRooms = luxTableRooms;
    scope.luxRooms = luxRooms;
    scope.luxRows = luxRows;
    scope.luxGroups = luxGroups;
    scope.luxEnsure = luxEnsure;
    scope.LUX_TARGET = LUX_TARGET;
    scope.luxTarget = luxTarget;
    scope.LUX_STD = LUX_STD;
    scope.luxStd = luxStd;
    scope.luxUse = luxUse;
    scope.luxMainRoom = luxMainRoom;
    scope.luxPutRoom = luxPutRoom;
    scope.luxFill515 = luxFill515;
    scope.luxFill727 = luxFill727;
    scope.rulesLux = rulesLux;
  };
})();
