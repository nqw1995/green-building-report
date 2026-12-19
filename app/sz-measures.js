/* 深圳绿色专篇「技术措施说明」精细生成：
   参考已填写的万丈坡项目专篇写法，把评价要点里已填的项目数据整理成工程化技术措施说明，
   不直接把评价要点的题干、是/否选项或标准条文原样拼接。 */
(function () {
  'use strict';

  function evOf(st) { return (st && st.ev) || {}; }
  function clean(s) {
    return String(s == null ? '' : s).replace(/\r/g, '')
      .replace(/[ \t\u00A0\u3000]+/g, ' ').replace(/\s*\n+\s*/g, ' ').trim();
  }
  function txt(st, bi) { return clean(evOf(st)['n' + bi]); }
  function optOn(st, bi, ii) {
    var v = evOf(st)['o' + bi + '_' + ii];
    return !!(v && v !== '0' && v !== 'false');
  }
  function optOther(st, bi, ii) { return clean(evOf(st)['o' + bi + '_' + ii + '_t']); }
  function optLabels(c, bi, st) {
    var b = (c.ev || [])[bi] || {}, out = [];
    (b.items || []).forEach(function (it, ii) {
      if (!optOn(st, bi, ii)) return;
      var lab = clean(it);
      if (!lab || /^以上皆无$/.test(lab)) return;
      var other = optOther(st, bi, ii);
      if (other && lab.length <= 6) lab += '（' + other + '）';
      if (out.indexOf(lab) < 0) out.push(lab);
    });
    return out;
  }
  function mixCb(st, bi, ci) {
    var v = evOf(st)['mc' + bi + '_' + ci];
    return !!(v && v !== '0' && v !== 'false');
  }
  function mixPicked(c, st, bi) {
    var b = (c.ev || [])[bi] || {}, parts = b.parts || [], ci = 0, out = [];
    for (var i = 0; i < parts.length; i++) {
      var pt = parts[i];
      if (!pt || !pt.cb) continue;
      var on = mixCb(st, bi, ci++);
      var nx = parts[i + 1];
      if (on && nx && nx.v != null) {
        var s = clean(nx.v).replace(/[、；，;。:：]+$/g, '').replace(/^[\s]+/, '');
        if (s) out.push(s);
      }
    }
    return out;
  }
  function mixVals(c, st, bi) {
    var b = (c.ev || [])[bi] || {}, parts = b.parts || [], fi = 0, out = [];
    for (var i = 0; i < parts.length; i++) {
      var pt = parts[i];
      if (!pt || pt.br) continue;
      if (pt.v != null) continue;
      if (pt.cb) continue;
      var v = clean(evOf(st)['m' + bi + '_' + fi]);
      fi++;
      out.push(v);
    }
    return out;
  }
  function mixText(c, st, bi, H) {
    var b = (c.ev || [])[bi];
    if (!b || b.t !== 'mix') return '';
    return H.mixText(b, bi, evOf(st));
  }
  function tbRows(c, st, bi, H) {
    var b = (c.ev || [])[bi];
    if (!b || b.t !== 'tb' || !H.tbSeq || !H.readCell) return [];
    var rows = [], ev = evOf(st);
    var seq = H.tbSeq(b, bi, st, c.id);
    seq.forEach(function (ent) {
      if (!ent || ent.key === 'H') return;
      var base = (ent.base != null) ? ent.base : ent.key;
      var pos = 0, cells = [];
      (ent.cells || []).forEach(function (cell) {
        var sp = (cell && cell.s) || 1;
        var label = clean(cell && cell.v);
        var val = '';
        try { val = clean(H.readCell(cell, 't' + bi + '_' + base + '_' + pos + '_' + sp, ev)); } catch (e) { }
        cells.push({ label: label, val: val, hid: !!(cell && cell.hid) });
        pos += sp;
      });
      rows.push({ base: base, cells: cells });
    });
    return rows;
  }
  function tbVals(c, st, bi, H) {
    return tbRows(c, st, bi, H).map(function (r) {
      var lab = '', vals = [];
      r.cells.forEach(function (cell) {
        if (cell.label && !lab) lab = cell.label;
        if (cell.val) vals.push(cell.val);
      });
      return { label: lab, vals: vals, text: vals.join('，') };
    });
  }
  function add(out, s) {
    var v = clean(s);
    if (!v) return;
    v = v.replace(/^[，、；;：:。]+|[，、；;：:]+$/g, '');
    if (!v) return;
    if (out.indexOf(v) < 0) out.push(v);
  }
  function addLines(out, arr) {
    (arr || []).forEach(function (x) { add(out, x); });
  }
  function addTxt(out, st, bi) {
    var s = txt(st, bi);
    if (!s) return;
    s.split(/\n+/).forEach(function (sg) { add(out, sg); });
  }
  function tlines(c, st, bi, H) { return H.tableLines(c, (c.ev || [])[bi], bi, st) || []; }
  function yes(v) { return /^是/.test(clean(v)); }
  function no(v) { return /^否/.test(clean(v)); }
  function withUnit(v, u) {
    var s = clean(v);
    if (!s) return '';
    var hasUnit = /[a-zA-Z%％㎡³℃]|dB|Pa|kg|kWh|m2|m3|lx/.test(s) || /(?:种|小时|万元)$/.test(s);
    var t = hasUnit ? s : s + u;
    return t.replace(/\s+([%％℃㎡³])/g, '$1').replace(/(\d)\s+(?=[a-zA-Z㎡])/g, '$1');
  }
  function isNum(v) { return /^\s*-?\d+(\.\d+)?\s*$/.test(clean(v)); }
  function plain(v) { return clean(v).replace(/\s*[%％]\s*$/, ''); }
  function joinVals(vals, sep) {
    return vals.filter(function (x) { return clean(x) !== ''; }).map(clean).join(sep || '、');
  }
  function normSentence(out, c, bi, fallback) {
    var labs = optLabels(c, bi, (c._st || {}));
    return labs;
  }

  var SPECS = {};

  /* ================= 4 安全耐久 ================= */
  SPECS['4.1.1'] = function (c, st) {
    var out = [], hazard = [];
    addTxt(out, st, 4);
    if (out.length) return out;
    ['滑坡', '泥石流', '洪灾', '抗震不利地段', '火、爆、有毒物质等危险源', '电磁辐射', '含氡土壤'].forEach(function (nm, i) {
      if (optOn(st, 2, i)) hazard.push(nm);
    });
    if (!hazard.length || optOn(st, 2, 7)) {
      add(out, '本项目场地选址避开了滑坡、泥石流、洪灾及抗震不利地段，场地内无危险化学品、易燃易爆危险源、电磁辐射和含氡土壤等危害，满足场地安全要求');
    } else {
      add(out, '本项目场地选址涉及' + hazard.join('、') + '等不利因素，设计已采取避让、防护及专项处理措施');
    }
    return out;
  };
  SPECS['4.1.2'] = function (c, st) {
    var out = [], bad = [];
    addTxt(out, st, 4);
    if (out.length) return out;
    ['局部损坏', '破坏', '振动或不稳定', '地基不均匀沉降或超载使用', '窗扇开启不便'].forEach(function (nm, i) {
      if (optOn(st, 2, i)) bad.push(nm);
    });
    if (!bad.length || optOn(st, 2, 5)) {
      add(out, '本项目建筑结构、结构构件及围护结构设计未出现局部损坏、破坏、振动或不稳定、地基不均匀沉降或超载使用等现象，结构承载力和耐久性满足建筑使用功能要求');
    } else {
      add(out, '本项目针对结构、结构构件及围护结构存在的' + bad.join('、') + '等问题，设计已采取加固、防护及耐久性处理措施');
    }
    if (!out.length) add(out, '本项目建筑结构、结构构件及围护结构满足承载力、使用功能和安全耐久要求');
    return out;
  };
  SPECS['4.1.3'] = function (c, st) {
    var out = [], fac = [];
    addTxt(out, st, 4);
    if (out.length) return out;
    ['检修通道', '马道', '吊篮固定端', '预埋件'].forEach(function (nm, i) { if (optOn(st, 2, i)) fac.push(nm); });
    if (fac.length) add(out, '本项目外部设施设置' + fac.join('、') + '，并与建筑主体结构统一设计、统一施工，具备安装、检修与维护条件');
    else add(out, '本项目外遮阳、太阳能设施、空调室外机位、外墙花池等外部设施与建筑主体结构统一设计、统一施工，并预留安装、检修与维护条件');
    return out;
  };
  SPECS['4.1.4'] = function (c, st) {
    var out = [];
    if (optOn(st, 2, 0)) add(out, '填充墙按墙高及长度要求设置腰梁和构造柱，并与结构柱设置拉结筋');
    if (optOn(st, 4, 0)) add(out, '装配式内墙条板在楼面与梁（板）底连接处设置金属限位连接卡，墙板之间设置子母槽连接');
    if (optOn(st, 6, 0)) add(out, '楼面刚度满足移动式档案密集柜使用要求，避免移动档案柜脱轨');
    var ways = [];
    ['机械固定', '焊接', '预埋', '一体化建造'].forEach(function (nm, i) { if (optOn(st, 8, i)) ways.push(nm); });
    if (ways.length) add(out, '建筑部品、非结构构件及附属设备与建筑主体采用' + ways.join('、') + '方式连接牢固，并能适应主体结构变形');
    else if (!out.length) add(out, '建筑内部非结构构件、设备及附属设施与主体结构连接牢固，并能适应主体结构变形');
    return out;
  };
  SPECS['4.1.5'] = function (c, st) {
    var out = [];
    var bad = [];
    if (optOn(st, 1, 0)) bad.push('渗水');
    if (optOn(st, 1, 1)) bad.push('窗扇脱落');
    if (!bad.length) add(out, '本项目建筑外门窗安装牢固，未出现渗水和窗扇脱落现象，抗风压性能和水密性能满足国家现行有关标准要求');
    else add(out, '本项目针对外门窗' + bad.join('、') + '问题，优化门窗安装构造并采取可靠固定、密封措施，抗风压性能和水密性能满足国家现行有关标准要求');
    return out;
  };
  SPECS['4.1.6'] = function (c, st) {
    var out = ['卫生间、浴室地面设置防水层，墙面、顶棚设置防潮层'];
    if (optOn(st, 1, 0)) add(out, '卫生间、浴室楼地面低于相邻楼地面15.0mm');
    if (optOn(st, 1, 1)) add(out, '地面采用防水、防滑构造，面层采用不吸水、易冲洗、防滑材料');
    if (optOn(st, 1, 2)) add(out, '地面设置排水坡并坡向地漏');
    if (optOn(st, 1, 3)) add(out, '设置门槛等挡水设施');
    if (optOn(st, 1, 4)) add(out, '设置排水设施');
    if (optOn(st, 1, 5)) add(out, '设置防水隔离层');
    return out;
  };
  SPECS['4.1.7'] = function (c, st) {
    var out = [];
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目走廊、疏散通道等通行空间按无障碍要求设计，满足紧急疏散和应急救护要求，并保持通行空间畅通');
    return out;
  };
  SPECS['4.1.8'] = function (c, st) {
    var out = [];
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目设置安全防护警示和引导标识系统，在人员密集场所、有台阶高差处、安全疏散紧急出口等位置设置相应安全警示、引导及紧急出口标识');
    return out;
  };
  SPECS['4.1.9'] = function (c, st) {
    var labs = optLabels(c, 0, st);
    if (labs.length) return ['本项目安全耐久相关技术要求符合' + labs.join('、') + '等现行强制性工程建设规范的规定'];
    return ['本项目安全耐久相关技术要求符合现行强制性工程建设规范的规定'];
  };
  SPECS['4.2.1'] = function (c, st) {
    var out = [];
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目采用基于性能的抗震设计，并结合结构特点合理提高建筑抗震性能');
    return out;
  };
  SPECS['4.2.2'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 1, H));
    addTxt(out, st, 3);
    if (!out.length) add(out, '本项目建筑出入口设置雨棚等防护措施，建筑周边结合绿化带设置缓冲区和隔离带，保障人员安全');
    return out;
  };
  SPECS['4.2.3'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 1, H));
    addTxt(out, st, 3);
    if (!out.length) add(out, '本项目采用具有安全防护功能的产品和配件，在人员易接触部位采用安全防护玻璃及防夹功能门窗等措施');
    return out;
  };
  SPECS['4.2.4'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 1, H));
    addTxt(out, st, 3);
    if (!out.length) add(out, '建筑出入口及平台、公共走廊、电梯门厅、厨房、浴室、卫生间等区域采用防滑地面，坡道、楼梯踏步采用防滑条等防滑构造措施，防滑等级满足现行行业标准要求');
    return out;
  };
  SPECS['4.2.5'] = function (c, st, ev, H) {
    var out = [], rows = tbRows(c, st, 0, H), got = false;
    rows.forEach(function (r) {
      var lab = r.cells[0] ? r.cells[0].label : '', val = '';
      r.cells.forEach(function (x) { if (x.val) val = x.val; });
      if (!val) return;
      if (/人车分流/.test(lab)) {
        got = true;
        if (yes(val)) add(out, '本项目场地实行人车分流，人行与车行出入口分开设置、互不干扰');
        else if (no(val)) add(out, '本项目结合场地条件优化人车交通组织');
      } else if (/步行道路.*照明/.test(lab)) {
        got = true;
        if (yes(val)) add(out, '步行道路设置照明设施，照明充足');
      } else if (/自行车道路.*照明/.test(lab)) {
        got = true;
        if (yes(val)) add(out, '自行车道路设置照明设施，照明充足');
      }
    });
    addTxt(out, st, 2);
    if (!got && !out.length) add(out, '本项目采取人车分流措施，步行和自行车交通系统设置充足照明');
    return out;
  };
  SPECS['4.2.6'] = function (c, st) {
    var out = [];
    if (optOn(st, 2, 0)) add(out, '本项目设置可变换功能的室内空间');
    else if (optOn(st, 2, 1)) add(out, '本项目室内空间功能相对固定，未设置可变换功能空间');
    var vals = mixVals(c, st, 3);
    if (vals[0]) add(out, '可变换功能的室内空间采用可重复使用隔断（墙）的比例为' + withUnit(vals[0], '%'));
    addTxt(out, st, 5);
    if (!out.length) add(out, '本项目采用灵活隔断等措施提升建筑适变性，满足空间功能调整需求');
    return out;
  };
  SPECS['4.2.7'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 0, H));
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目选用耐久性好的管材、管线、管件及活动配件，并合理组合不同使用寿命的部品部件，提升建筑部品部件耐久性');
    return out;
  };
  SPECS['4.2.8'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 0, H));
    addTxt(out, st, 3); addTxt(out, st, 6); addTxt(out, st, 9);
    if (!out.length) add(out, '本项目选用高耐久性混凝土、耐候结构钢或耐候型防腐涂料、防腐木材等耐久性结构材料，满足现行标准要求');
    return out;
  };
  SPECS['4.2.9'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 0, H));
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目外饰面材料、防水和密封材料、室内装饰装修材料选用耐久性好、易维护且符合绿色建材要求的材料');
    return out;
  };

  /* ================= 5 健康舒适 ================= */
  SPECS['5.1.1'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 2, H));
    add(out, '本项目建筑室内和建筑主出入口处禁止吸烟，并在醒目位置设置禁烟标志');
    if (out.length === 1) out.unshift('本项目室内空气中的氨、甲醛、苯、总挥发性有机物、氡等污染物浓度满足现行国家标准《室内空气质量标准》GB/T 18883要求');
    return out;
  };
  SPECS['5.1.2'] = function (c, st) {
    var out = [];
    addTxt(out, st, 1); addTxt(out, st, 3);
    if (!out.length) add(out, '本项目厨房、餐厅、打印复印室、卫生间、地下车库等区域设置机械排风及防倒灌措施，避免空气和污染物串通到其他空间');
    return out;
  };
  SPECS['5.1.3'] = function (c, st) {
    var out = [];
    addTxt(out, st, 2); addTxt(out, st, 5);
    if (optOn(st, 8, 0) || !optOn(st, 8, 1)) {
      var d = mixVals(c, st, 9)[0];
      add(out, '本项目选用构造内自带水封的便器' + (d ? '，水封深度为' + withUnit(d, 'mm') : '，水封深度不小于50mm'));
    }
    addTxt(out, st, 12);
    if (!out.length) add(out, '本项目生活饮用水水质满足GB 5749要求，储水设施定期清洗消毒，便器采用自带水封构造，非传统水源管道和设备设置永久性标识');
    return out;
  };
  SPECS['5.1.4'] = function (c, st, ev, H) {
    var out = [];
    addTxt(out, st, 1);
    addLines(out, tlines(c, st, 2, H));
    addTxt(out, st, 5);
    if (!out.length) add(out, '本项目合理规划噪声源区域和噪声敏感区域，外墙、隔墙、楼板和门窗等主要建筑构件隔声性能满足GB 50118要求，并明确相应构造做法');
    return out;
  };
  SPECS['5.1.5'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 1, H));
    addTxt(out, st, 3);
    if (optOn(st, 5, 0) || !optOn(st, 5, 1)) add(out, '人员长期停留的房间或场所采用的照明光源和灯具，其频闪效应可视度（SVM）不大于1.3');
    if (!out.length) add(out, '本项目各场所照度、照度均匀度、显色指数、统一眩光值满足GB/T 50034要求，人员长期停留房间照明光源和灯具频闪效应可视度（SVM）不大于1.3');
    return out;
  };
  SPECS['5.1.6'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 3, H));
    addTxt(out, st, 7);
    if (!out.length) add(out, '本项目采用分体空调或多联机，房间具备开窗通风条件，主要功能房间室内温度、湿度、新风量等设计参数满足GB 50736要求');
    return out;
  };
  SPECS['5.1.7'] = function (c, st, ev, H) {
    var out = [];
    var wt = mixVals(c, st, 1)[0];
    if (wt) add(out, '项目所在地冬季室外计算温度为' + withUnit(wt, '℃'));
    addTxt(out, st, 3);
    addLines(out, tlines(c, st, 5, H));
    addTxt(out, st, 8);
    addTxt(out, st, 11);
    addLines(out, tlines(c, st, 13, H));
    addTxt(out, st, 15);
    if (!out.length) add(out, '本项目按夏热冬暖地区气候条件进行围护结构热工设计，非透光围护结构内表面不结露，屋顶和外墙隔热性能满足GB 50176要求，透光围护结构太阳得热系数与夏季建筑遮阳系数乘积满足规定');
    return out;
  };
  SPECS['5.1.8'] = function (c, st, ev, H) {
    var out = [];
    var a = mixVals(c, st, 5), b = mixVals(c, st, 6), r = mixVals(c, st, 7);
    if (a[0]) add(out, '本项目主要功能房间面积为' + withUnit(a[0], '㎡'));
    if (b[0]) add(out, '其中空调末端可独立调节的房间面积为' + withUnit(b[0], '㎡'));
    if (r[0]) add(out, '空调末端可独立调节的房间面积占主要功能房间面积的比例为' + withUnit(r[0], '%'));
    else if (b[0] && a[0] && isNum(a[0]) && isNum(b[0]) && Number(a[0]) > 0) add(out, '空调末端可独立调节的房间面积占主要功能房间面积的比例为' + Math.round(Number(b[0]) / Number(a[0]) * 1000) / 10 + '%');
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目主要功能房间设置现场独立控制的热环境调节装置，采用分体空调等末端形式，可独立调节室内热环境');
    return out;
  };
  SPECS['5.1.9'] = function (c, st) {
    var out = [];
    addTxt(out, st, 6);
    if (optOn(st, 2, 1) && !optOn(st, 2, 0)) add(out, '本项目无地下车库，不涉及一氧化碳浓度监测装置');
    else if (out.length) { /* 使用已填写的监控说明 */ }
    else if (optOn(st, 2, 0) || !optOn(st, 2, 1)) add(out, '本项目地下车库设置与排风设备联动的一氧化碳浓度监测装置，实时监测车库内一氧化碳浓度并联动排风设备运行');
    return out;
  };
  SPECS['5.1.10'] = function (c, st) {
    var labs = optLabels(c, 0, st);
    if (labs.length) return ['本项目健康舒适相关技术要求符合' + labs.join('、') + '等现行强制性工程建设规范的规定'];
    return ['本项目健康舒适相关技术要求符合《建筑环境通用规范》GB 55016、《建筑给水排水与节水通用规范》GB 55020、《民用建筑通用规范》GB 55031等现行强制性工程建设规范的规定'];
  };
  SPECS['5.2.2'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 4, H));
    addTxt(out, st, 6);
    if (!out.length) add(out, '本项目选用的装饰装修材料满足国家现行绿色产品评价标准中对有害物质限量的要求');
    return out;
  };
  SPECS['5.2.3'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 0, H));
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目直饮水、集中生活热水、供暖空调系统用水、景观水体等的水质满足国家现行有关标准要求');
    return out;
  };
  SPECS['5.2.4'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 0, H));
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目生活饮用水水池、水箱采用成品水箱并符合国家标准要求，配置消毒设施，供水设施交付使用前清洗和消毒');
    return out;
  };
  SPECS['5.2.5'] = function (c, st) {
    var out = [];
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目给水排水管道、设备、设施均设置明确、清晰的永久性标识，并注明管道名称和水流方向');
    return out;
  };
  SPECS['5.2.6'] = function (c, st) {
    var out = [];
    addTxt(out, st, 1);
    if (!out.length) add(out, '本项目针对室内外噪声源及传播途径采取隔声、减振、消声等降噪措施，优化主要功能房间室内声环境');
    return out;
  };
  SPECS['5.2.8'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 1, H));
    if (!out.length) add(out, '本项目主要功能空间充分利用天然光，采光照度值满足现行标准要求');
    return out;
  };
  SPECS['5.2.9'] = function (c, st, ev, H) {
    var out = [], typ = optLabels(c, 1, st);
    add(out, typ.length ? '本项目为' + typ.join('、') : '');
    addLines(out, tlines(c, st, 3, H));
    addLines(out, tlines(c, st, 5, H));
    addTxt(out, st, 7);
    if (!out.length) add(out, '本项目具有良好的室内热湿环境，在空调工况或自然通风工况下室内热环境参数满足现行标准要求');
    return out;
  };
  SPECS['5.2.10'] = function (c, st, ev, H) {
    var out = [];
    var tables = (c.ev || []).filter(function (b) { return b.t === 'tb'; });
    (c.ev || []).forEach(function (b, bi) {
      if (b.t !== 'tb') return;
      addLines(out, tlines(c, st, bi, H));
    });
    addTxt(out, st, 10);
    if (!out.length) add(out, '本项目优化建筑空间和平面布局，合理设置通风开口，改善室内自然通风效果');
    return out;
  };
  SPECS['5.2.11'] = function (c, st, ev, H) {
    var out = [];
    var a = mixVals(c, st, 1), b = mixVals(c, st, 2);
    if (a[0]) add(out, '本项目有阳光直射的外窗和幕墙透明部分面积为' + withUnit(a[0], '㎡'));
    if (b[0]) add(out, '其中设置可控遮阳调节措施的面积为' + withUnit(b[0], '㎡'));
    if (b[1]) add(out, '可控遮阳调节措施面积占透明部分面积的比例为' + withUnit(b[1], '%'));
    else if (b[0] && a[0] && isNum(a[0]) && isNum(b[0]) && Number(a[0]) > 0) add(out, '可控遮阳调节措施面积占透明部分面积的比例为' + Math.round(Number(b[0]) / Number(a[0]) * 1000) / 10 + '%');
    addLines(out, tlines(c, st, 4, H));
    addLines(out, tlines(c, st, 6, H));
    addTxt(out, st, 8);
    if (!out.length) add(out, '本项目在外窗设置可调节遮阳设施，改善室内热舒适');
    return out;
  };

  /* ================= 6 生活便利 ================= */
  SPECS['6.1.1'] = function (c, st) {
    var out = [];
    if (optOn(st, 2, 0)) add(out, '本项目建筑、室外场地、公共绿地、城市道路相互之间采用无障碍设计');
    if (optOn(st, 4, 0)) add(out, '无障碍步行系统联通、连续');
    addTxt(out, st, 6);
    if (!out.length) add(out, '本项目建筑、室外场地、公共绿地、城市道路相互之间设置连贯的无障碍步行系统');
    return out;
  };
  SPECS['6.1.2'] = function (c, st, ev, H) {
    var out = [];
    if (optOn(st, 2, 0) || (!optOn(st, 2, 1) && !optOn(st, 6, 0))) {
      var d = mixVals(c, st, 3)[0];
      add(out, '本项目场地人行出入口500m内设有公共交通站点' + (d ? '，步行距离约' + withUnit(d, 'm') : ''));
    }
    if (optOn(st, 6, 0)) {
      var d2 = mixVals(c, st, 7)[0];
      add(out, '本项目配备联系公共交通站点的专用接驳车' + (d2 ? '，场地人行出入口到接驳车距离约' + withUnit(d2, 'm') : ''));
    }
    if (!out.length) add(out, '本项目场地人行出入口500m内设有公共交通站点，满足出行要求');
    return out;
  };
  SPECS['6.1.3'] = function (c, st, ev, H) {
    var out = [];
    if (optOn(st, 2, 0) || !optOn(st, 2, 1)) add(out, '本项目停车场设置电动汽车充电设施或预留充电设施安装条件');
    var ways = optLabels(c, 4, st);
    if (ways.length) add(out, '停车方式采用' + ways.join('、'));
    if (optOn(st, 7, 0)) add(out, '地面停车设计合理，不挤占步行空间及活动场所');
    var rows = tbRows(c, st, 8, H);
    rows.forEach(function (r) {
      var lab = r.cells[0] ? r.cells[0].label : '', des = r.cells[2] ? r.cells[2].val : '';
      if (lab && des) add(out, lab.replace(/数量$/, '') + '设计数量为' + withUnit(des, '辆'));
    });
    addTxt(out, st, 10);
    if (!out.length) add(out, '本项目停车场合理设置电动汽车充电设施或预留安装条件，并合理设置电动汽车和无障碍汽车停车位');
    return out;
  };
  SPECS['6.1.4'] = function (c, st) {
    var out = [];
    if (optOn(st, 3, 0)) add(out, '本项目自行车停车场所位置合理、方便出入，不挤占人行通道');
    var rsn = mixVals(c, st, 1)[0];
    if (rsn) add(out, '采用自行车作为出行方式的条件说明：' + rsn);
    var counts = mixVals(c, st, 4), plan = mixVals(c, st, 5);
    if (counts[0]) add(out, '自行车停车位数量为' + counts[0] + '个');
    if (plan[0] || plan[1]) add(out, '规划条件要求数量为' + (plan[0] || '—') + '个，设计数量为' + (plan[1] || counts[0] || '—') + '个');
    addTxt(out, st, 7);
    if (!out.length) add(out, '本项目自行车停车场所位置合理、方便出入，并合理配置自行车停车位');
    return out;
  };
  SPECS['6.1.5'] = function (c, st) {
    var out = [];
    if (optOn(st, 1, 0) && optOn(st, 3, 0)) add(out, '本项目设置建筑设备管理系统，具有自动监控管理功能');
    else if (optOn(st, 1, 1)) add(out, '本项目未设置建筑设备管理系统');
    addTxt(out, st, 5);
    if (!out.length) add(out, '本项目设置建筑设备管理系统，具有自动监控管理功能');
    return out;
  };
  SPECS['6.1.6'] = function (c, st) {
    var out = [];
    var f1 = mixPicked(c, st, 6), f2 = mixPicked(c, st, 7), other = mixVals(c, st, 7)[0];
    var fs = f1.concat(f2);
    if (fs.length) add(out, '本项目信息网络系统实现' + fs.join('、') + (other ? '及' + other : '') + '等功能');
    addTxt(out, st, 14);
    if (!out.length) add(out, '本项目设置信息网络系统，覆盖建筑各功能区域，满足通信、信息传输及智能化管理需求');
    return out;
  };
  SPECS['6.1.7'] = function (c, st) {
    var labs = optLabels(c, 0, st);
    if (labs.length) return ['本项目生活便利相关技术要求符合' + labs.join('、') + '等现行强制性工程建设规范的规定'];
    return ['本项目生活便利相关技术要求符合《建筑与市政工程无障碍通用规范》GB 55019、《建筑电气与智能化通用规范》GB 55024、《建筑节能与可再生能源利用通用规范》GB 55015等现行强制性工程建设规范的规定'];
  };
  SPECS['6.2.1'] = function (c, st, ev, H) {
    var out = [];
    var bus = mixVals(c, st, 1)[0], rail = mixVals(c, st, 2)[0], lines = mixVals(c, st, 4)[0];
    var ps = [];
    if (bus) ps.push('到达公共汽车站步行距离为' + withUnit(bus, 'm'));
    if (rail) ps.push('到达轨道交通站步行距离为' + withUnit(rail, 'm'));
    if (ps.length) add(out, '本项目场地出入口' + ps.join('，'));
    if (lines) add(out, '场地出入口步行距离800m范围内设有' + lines + '条线路的公共交通站点');
    addLines(out, tlines(c, st, 6, H));
    addLines(out, tlines(c, st, 8, H));
    addTxt(out, st, 11);
    if (!out.length) add(out, '本项目场地与公共交通站点联系便捷，场地出入口步行范围内设有公共交通站点');
    return out;
  };
  SPECS['6.2.2'] = function (c, st) {
    var out = [];
    if (optOn(st, 1, 0)) add(out, '本项目设有可容纳担架的无障碍电梯');
    if (optOn(st, 3, 0)) add(out, '建筑室内公共区域设有安全抓杆或扶手');
    var mv = mixVals(c, st, 4)[0];
    if (mv) add(out, '建筑室内公共区域的墙、柱等处阳角形状为' + mv);
    if (!out.length) add(out, '本项目建筑室内公共区域墙面、柱面阳角及门洞口阳角采取护角或圆角处理，并设置无障碍设施，满足全龄化设计要求');
    return out;
  };
  SPECS['6.2.3'] = function (c, st, ev, H) {
    var out = [], isR = H.btWant && H.btWant() === 'r';
    var names = ['幼儿园', '小学', '中学', '医院', '群众文化活动设施', '老年人日间照料设施'];
    var ds = ['2', '3', '4', '5', '6', '7'].map(function (bi) { return mixVals(c, st, Number(bi))[0]; });
    if (isR || ds.some(function (x) { return !!x; })) {
      var ps = [];
      ds.forEach(function (d, i) { if (d) ps.push('到达' + names[i] + '步行距离为' + withUnit(d, 'm')); });
      if (ps.length) add(out, '本项目场地出入口' + ps.join('，'));
      var shop = mixVals(c, st, 8)[0];
      if (shop) add(out, '场地周边500m范围内具有商业服务设施' + shop + '种');
    }
    if (!isR) {
      var m10 = mixVals(c, st, 10);
      if (m10[0]) add(out, '本项目建筑内兼容面向社会的公共服务功能' + m10[0] + '种');
      if (mixCb(st, 10, 0) || optOn(st, 10, 0)) add(out, '建筑向社会公众提供开放的公共活动空间');
      else if (mixCb(st, 10, 1)) add(out, '建筑不向社会公众提供开放的公共活动空间');
      if (m10[1]) add(out, '电动汽车充电桩车位数占总车位数比例为' + withUnit(m10[1], '%'));
      if (mixCb(st, 11, 0)) add(out, '周边500m范围内设有社会公共停车场（库）');
      else if (mixCb(st, 11, 1)) add(out, '周边500m范围内未设有社会公共停车场（库）');
      if (mixCb(st, 11, 2)) add(out, '场地不封闭或场地内步行公共通道向社会开放');
    }
    addLines(out, tlines(c, st, 13, H));
    addLines(out, tlines(c, st, 15, H));
    if (!out.length) add(out, '本项目周边500m范围内及建筑内部配套公共服务设施完善，提供便利的公共服务');
    return out;
  };
  SPECS['6.2.4'] = function (c, st, ev, H) {
    var out = [];
    if (optOn(st, 1, 0)) add(out, '本项目场地周围设有城市公共开敞空间');
    if (optOn(st, 3, 0)) add(out, '场地周边设有中型多功能运动场地');
    addLines(out, tlines(c, st, 4, H));
    if (!out.length) add(out, '本项目场地周边城市绿地、广场及公共运动场地等开敞空间步行可达');
    return out;
  };
  SPECS['6.2.5'] = function (c, st) {
    var out = [];
    var a = mixVals(c, st, 2), b = mixVals(c, st, 3), p = mixVals(c, st, 4), sd = mixVals(c, st, 7)[0];
    if (a[0]) add(out, '本项目设置室外健身场地，场地面积为' + withUnit(a[0], '㎡'));
    if (a[1]) add(out, '室外健身场地面积占总用地面积比例为' + withUnit(a[1], '%'));
    if (b[0]) add(out, '室内健身空间面积为' + withUnit(b[0], '㎡'));
    if (b[1]) add(out, '室内健身空间面积占地上建筑面积比例为' + withUnit(b[1], '%'));
    if (p[0] && p[1]) add(out, '健身慢行道宽度为' + withUnit(p[0], 'm') + '，长度为' + withUnit(p[1], 'm'));
    else if (p[0]) add(out, '健身慢行道宽度为' + withUnit(p[0], 'm'));
    else if (p[1]) add(out, '健身慢行道长度为' + withUnit(p[1], 'm'));
    if (optOn(st, 6, 0)) add(out, '楼梯间具有天然采光和良好视野');
    if (sd) add(out, '楼梯间距离主入口约' + withUnit(sd, 'm'));
    addTxt(out, st, 9);
    if (!out.length) add(out, '本项目合理设置室外健身场地、室内健身空间及健身慢行道，满足使用需求');
    return out;
  };
  SPECS['6.2.6'] = function (c, st) {
    var out = [];
    var picked = mixPicked(c, st, 0);
    if (picked.length) add(out, '本项目对' + picked.join('、') + '等用能部分实行分项计量');
    if (optOn(st, 2, 0)) add(out, '设置分类、分级用能自动远传计量系统，并通过能源管理系统实现建筑能耗监测、数据分析和管理');
    addTxt(out, st, 4);
    if (!out.length) add(out, '本项目设置分类、分级用能自动远传计量系统，并设置能源管理系统实现建筑能耗监测、数据分析和管理');
    return out;
  };
  SPECS['6.2.7'] = function (c, st) {
    var out = [];
    var g = mixPicked(c, st, 0), fn = mixPicked(c, st, 1), rd = mixVals(c, st, 2)[0];
    if (g.length) add(out, '本项目设置' + g.join('、') + '浓度空气质量监测系统');
    if (fn.length) add(out, '监测系统具有' + fn.join('、') + '等功能');
    if (rd) add(out, '监测系统污染物浓度读数时间间隔为' + withUnit(rd, 'min'));
    addTxt(out, st, 4);
    if (!out.length) add(out, '本项目设置PM₁₀、PM₂.₅、CO₂浓度空气质量监测系统，具有连续测量、实时显示、数据存储不少于一年等功能');
    return out;
  };
  SPECS['6.2.8'] = function (c, st, ev, H) {
    var out = [];
    if (optOn(st, 1, 0) || !optOn(st, 1, 1)) add(out, '本项目按用途设置用水计量表');
    if (optOn(st, 3, 0) || !optOn(st, 3, 1)) add(out, '采用用水远传计量系统');
    if (optOn(st, 5, 0) || !optOn(st, 5, 1)) add(out, '能够分类、分级记录和统计分析各种用水情况');
    addLines(out, tlines(c, st, 6, H));
    if (mixCb(st, 7, 0)) {
      var lr = mixVals(c, st, 7)[0];
      add(out, '本项目设置管网漏损自动监测、分析与整改系统' + (lr ? '，管道漏损率为' + withUnit(lr, '%') : ''));
    }
    if (mixCb(st, 8, 0)) add(out, '各类用水水质在线监测、记录并能够随时查询');
    addTxt(out, st, 10);
    if (!out.length) add(out, '本项目设置用水远传计量系统，实现分类、分级用水计量和水质在线监测');
    return out;
  };
  SPECS['6.2.9'] = function (c, st) {
    var out = [];
    var fs = optLabels(c, 1, st);
    if (fs.length) add(out, '本项目智能化服务系统具有' + fs.join('、') + '等功能');
    if (optOn(st, 3, 0)) add(out, '系统具有远程监控功能');
    if (optOn(st, 5, 0)) add(out, '系统具有接入智慧城市（城区、社区）的功能');
    addTxt(out, st, 7);
    if (!out.length) add(out, '本项目设置智能化服务系统，具备相应服务及远程监控功能');
    return out;
  };

  /* ================= 7 资源节约 ================= */
  SPECS['7.1.1'] = function (c, st, ev, H) {
    var out = [];
    var m1 = mixVals(c, st, 1), m2 = mixVals(c, st, 2), m3 = mixVals(c, st, 3)[0];
    if (m1[0]) add(out, '本项目所在地区建筑热工气候分区为' + m1[0]);
    if (m1[1]) add(out, '建筑体形系数为' + plain(m1[1]));
    if (m2[0]) add(out, '本项目执行' + m2[0] + '建筑节能设计标准');
    if (m2[1]) add(out, '建筑朝向为' + m2[1]);
    if (m3) add(out, /^(满足|符合|达到|优于)/.test(m3) ? '围护结构热工性能指标' + m3 : '围护结构热工性能指标为' + m3);
    if (out.length) add(out, '围护结构热工性能指标满足现行建筑节能设计标准要求');
    else add(out, '本项目结合场地自然条件和建筑功能需求进行节能设计，建筑体形、平面布局、空间尺度及围护结构满足国家有关节能设计标准要求');
    return out;
  };
  SPECS['7.1.2'] = function (c, st) {
    var out = [];
    if (optOn(st, 2, 0)) add(out, '本项目根据建筑功能及房间朝向细分供暖、空调区域');
    if (optOn(st, 4, 0)) add(out, '空调系统可实现分区控制');
    var sys = [];
    if (optOn(st, 8, 0)) sys.push('多联机空调系统');
    if (optOn(st, 10, 0)) sys.push('分体空调');
    if (sys.length) add(out, '本项目采用' + sys.join('和'));
    var cl = mixVals(c, st, 12), hl = mixVals(c, st, 13);
    if (cl[0] && cl[1]) add(out, '空调系统计算冷负荷为' + withUnit(cl[0], 'kW') + '，设计冷负荷为' + withUnit(cl[1], 'kW'));
    else if (cl[0]) add(out, '空调系统计算冷负荷为' + withUnit(cl[0], 'kW'));
    else if (cl[1]) add(out, '空调系统设计冷负荷为' + withUnit(cl[1], 'kW'));
    if (hl[0] && hl[1]) add(out, '空调系统计算热负荷为' + withUnit(hl[0], 'kW') + '，设计热负荷为' + withUnit(hl[1], 'kW'));
    else if (hl[0]) add(out, '空调系统计算热负荷为' + withUnit(hl[0], 'kW'));
    else if (hl[1]) add(out, '空调系统设计热负荷为' + withUnit(hl[1], 'kW'));
    addTxt(out, st, 6); addTxt(out, st, 20);
    if (!out.length) add(out, '本项目按建筑功能及房间朝向细分空调区域并实现分区控制，空调冷热源及系统配置满足节能设计要求');
    return out;
  };
  SPECS['7.1.3'] = function (c, st, ev, H) {
    var out = [];
    if (optOn(st, 2, 0)) add(out, '本项目根据建筑功能及房间朝向细分供暖、空调区域');
    if (optOn(st, 4, 0)) add(out, '空调系统可实现分区控制');
    var tr = mixVals(c, st, 7), tps = [];
    if (tr[0]) tps.push('活动类型' + tr[0]);
    if (tr[1]) tps.push('代谢率' + tr[1]);
    if (tr[2]) tps.push('冬季温度设定' + withUnit(tr[2], '℃'));
    if (tps.length) add(out, '过渡空间空气调节室内参数：' + tps.join('，'));
    addLines(out, tlines(c, st, 6, H));
    addLines(out, tlines(c, st, 8, H));
    addTxt(out, st, 10);
    var sys = [];
    if (optOn(st, 12, 0)) sys.push('多联机空调系统');
    if (optOn(st, 14, 0)) sys.push('分体空调');
    if (sys.length) add(out, '本项目采用' + sys.join('和'));
    if (!out.length) add(out, '本项目根据建筑空间功能设置分区温度，合理降低室内过渡区空间的温度设定标准');
    return out;
  };
  SPECS['7.1.4'] = function (c, st) {
    var out = [];
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目公共区域照明采用分区、定时、感应等节能控制方式，采光区域照明控制独立于其他区域，灯具采用高效LED光源');
    else add(out, '公共区域照明采用分区、定时、感应等节能控制，采光区域照明控制独立于其他区域');
    return out;
  };
  SPECS['7.1.5'] = function (c, st) {
    var out = [];
    var circuits = optLabels(c, 2, st);
    if (circuits.length) add(out, '本项目对' + circuits.join('、') + '等回路设置分项计量表');
    addTxt(out, st, 11);
    if (!out.length) add(out, '本项目对冷热源、输配系统和照明等各部分能耗进行独立分项计量');
    return out;
  };
  SPECS['7.1.6'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 2, H));
    addTxt(out, st, 4);
    if (!out.length) add(out, '本项目垂直电梯采用群控、变频调速或能量反馈等节能措施，自动扶梯采用变频感应启动等节能控制措施');
    return out;
  };
  SPECS['7.1.7'] = function (c, st, ev, H) {
    var out = [];
    if (optOn(st, 2, 0) || !optOn(st, 2, 1)) add(out, '本项目制定水资源利用方案，统筹利用各种水资源');
    var otherPlan = mixVals(c, st, 3)[0];
    if (otherPlan) add(out, '水资源利用方案补充内容：' + otherPlan);
    addLines(out, tlines(c, st, 6, H));
    var p = mixVals(c, st, 7)[0];
    if (p) add(out, '用水点供水压力最大为' + withUnit(p, 'MPa'));
    addTxt(out, st, 9);
    if (!out.length) add(out, '本项目按使用用途、付费或管理单元分别设置用水计量装置，用水点处水压大于0.2MPa的配水支管设置减压设施，用水器具满足节水型产品要求');
    return out;
  };
  SPECS['7.1.8'] = function (c, st, ev, H) {
    var out = [];
    var kind = mixPicked(c, st, 1);
    if (kind.length) add(out, '本项目建筑形体规则性判定为' + kind.join('、'));
    addLines(out, tlines(c, st, 3, H));
    addLines(out, tlines(c, st, 5, H));
    var o = mixVals(c, st, 6)[0];
    if (o) add(out, '其他不规则类型：' + o);
    if (!out.length) add(out, '本项目建筑形体和布置规则，未采用严重不规则的结构');
    return out;
  };
  SPECS['7.1.9'] = function (c, st) {
    var out = [];
    if (optOn(st, 2, 0)) add(out, '本项目建筑造型要素简约，设置了兼具使用功能的装饰性构件');
    else if (optOn(st, 2, 1)) add(out, '本项目建筑造型要素简约，未使用装饰性构件');
    var v = mixVals(c, st, 4), ps = [];
    if (v[0]) ps.push('装饰性构件造价' + v[0] + '万元');
    if (v[1]) ps.push('工程总造价' + v[1] + '万元');
    if (v[2]) ps.push('装饰性构件造价占工程总造价比例为' + withUnit(v[2], '%'));
    if (ps.length) add(out, ps.join('，'));
    var h = mixVals(c, st, 6)[0];
    if (h) add(out, '女儿墙高度为' + withUnit(h, 'm') + (mixCb(st, 6, 1) || !mixCb(st, 6, 0) ? '，未超过规范要求的2倍' : ''));
    if (mixCb(st, 7, 1) && mixCb(st, 8, 1)) add(out, '未设置仅用于装饰的塔、球、曲面，以及不具备功能作用的飘板、格栅、构架');
    if (!out.length) add(out, '本项目建筑造型要素简约，以功能需求为主，无大量装饰性构件，装饰性构件造价占工程总造价比例满足规范要求');
    return out;
  };
  SPECS['7.1.10'] = function (c, st, ev, H) {
    var out = [];
    var v = mixVals(c, st, 1), ps = [];
    if (v[0]) ps.push('施工现场500km以内生产的建筑材料使用重量为' + v[0] + '吨');
    if (v[1]) ps.push('所有建筑材料总重量为' + v[1] + '吨');
    if (v[2]) ps.push('本地建材重量占建筑材料总重量的比例为' + withUnit(v[2], '%'));
    if (ps.length) add(out, ps.join('，'));
    if (optOn(st, 5, 0) || !optOn(st, 5, 1)) add(out, '本项目现浇混凝土全部采用预拌混凝土');
    if (optOn(st, 8, 0) || !optOn(st, 8, 1)) add(out, '本项目建筑砂浆全部采用预拌砂浆');
    addTxt(out, st, 10);
    if (!out.length) add(out, '本项目优先选用本地生产的建筑材料，现浇混凝土采用预拌混凝土，建筑砂浆采用预拌砂浆');
    return out;
  };
  SPECS['7.1.11'] = function (c, st) {
    var labs = optLabels(c, 0, st);
    if (labs.length) return ['本项目资源节约相关技术要求符合' + labs.join('、') + '等现行强制性工程建设规范的规定'];
    return ['本项目资源节约相关技术要求符合《建筑节能与可再生能源利用通用规范》GB 55015、《建筑给水排水与节水通用规范》GB 55020等现行强制性工程建设规范的规定'];
  };
  SPECS['7.2.1'] = function (c, st, ev, H) {
    var out = [];
    var isP = H.btWant && H.btWant() === 'p';
    if (isP) {
      var a = mixVals(c, st, 16), b = mixVals(c, st, 17), r = mixVals(c, st, 18);
      if (a[0]) add(out, '本项目规划用地面积为' + withUnit(a[0], '㎡'));
      if (b[0]) add(out, '地上总建筑面积为' + withUnit(b[0], '㎡'));
      if (r[0]) add(out, '容积率为' + plain(r[0]));
    } else {
      var h = mixVals(c, st, 6)[0], hh = mixVals(c, st, 7), land = mixVals(c, st, 8)[0], pop = mixVals(c, st, 9)[0], idx = mixVals(c, st, 10)[0], r2 = mixVals(c, st, 12)[0], per = mixVals(c, st, 13)[0];
      if (hh[0]) add(out, '本项目住宅户数为' + hh[0] + '户');
      if (h) add(out, '建筑高度为' + withUnit(h, 'm'));
      if (land) add(out, '住区用地面积为' + withUnit(land, '㎡'));
      if (pop) add(out, '居住人口为' + pop + '人');
      if (per) add(out, '人均居住用地面积为' + withUnit(per, '㎡/人'));
      else if (idx) add(out, '人均居住用地指标为' + withUnit(idx, '㎡/人'));
      if (r2) add(out, '容积率为' + plain(r2));
    }
    if (!out.length) add(out, '本项目节约集约利用土地，容积率及人均居住用地指标满足规划及标准要求');
    return out;
  };
  SPECS['7.2.2'] = function (c, st, ev, H) {
    var out = [];
    var isP = H.btWant && H.btWant() === 'p';
    if (isP) {
      var a = mixVals(c, st, 9), r1 = mixVals(c, st, 10)[0], fn = mixVals(c, st, 11)[0], f1 = mixVals(c, st, 12)[0], rp = mixVals(c, st, 13)[0];
      if (a[0]) add(out, '本项目地下建筑面积为' + withUnit(a[0], '㎡'));
      if (r1) add(out, '地下建筑面积与总用地面积的比例为' + withUnit(r1, '%'));
      if (fn) add(out, '地下空间主要功能为' + fn);
      if (f1) add(out, '地下一层建筑面积为' + withUnit(f1, '㎡'));
      if (rp) add(out, '地下一层建筑面积与总用地面积的比例为' + withUnit(rp, '%'));
    } else {
      var u = mixVals(c, st, 2)[0], ab = mixVals(c, st, 3)[0], rr = mixVals(c, st, 4)[0], rp2 = mixVals(c, st, 5)[0], fn2 = mixVals(c, st, 6)[0];
      if (u) add(out, '本项目地下建筑面积为' + withUnit(u, '㎡'));
      if (ab) add(out, '地上建筑面积为' + withUnit(ab, '㎡'));
      if (rr) add(out, '地下建筑面积与地上建筑面积的比率为' + withUnit(rr, '%'));
      if (rp2) add(out, '地下一层建筑面积与总用地面积的比率为' + withUnit(rp2, '%'));
      if (fn2) add(out, '地下空间主要功能为' + fn2);
    }
    addTxt(out, st, 15);
    if (!out.length) add(out, '本项目合理开发利用地下空间，地下建筑面积及功能布置满足规划及使用要求');
    return out;
  };
  SPECS['7.2.3'] = function (c, st, ev, H) {
    var out = [];
    var isP = H.btWant && H.btWant() === 'p';
    var ways = optLabels(c, 1, st);
    if (ways.length) add(out, '本项目停车方式采用' + ways.join('、'));
    if (isP) {
      var rp = mixVals(c, st, 5)[0];
      if (rp) add(out, '地面停车占地面积与其总建设用地面积的比例为' + withUnit(rp, '%'));
    } else {
      var rr = mixVals(c, st, 3)[0];
      if (rr) add(out, '停车位数量与住宅总套数的比例为' + withUnit(rr, '%'));
    }
    if (!out.length) add(out, '本项目采用地下停车库等节约集约用地的停车方式');
    return out;
  };
  SPECS['7.2.5'] = function (c, st, ev, H) {
    var out = [];
    addTxt(out, st, 2);
    addLines(out, tlines(c, st, 3, H));
    if (!out.length) add(out, '本项目供暖空调系统冷、热源机组能效优于现行强制性工程建设规范及国家现行标准能效限定值要求');
    return out;
  };
  SPECS['7.2.6'] = function (c, st, ev, H) {
    var out = [];
    if (optOn(st, 2, 0)) add(out, '本项目设集中供暖系统');
    else if (optOn(st, 2, 1)) add(out, '本项目采用分体式空调');
    var fan = mixVals(c, st, 9)[0];
    if (fan) add(out, '风机单位风量耗功率降低比例为' + withUnit(fan, '%'));
    (c.ev || []).forEach(function (b, bi) {
      if (b.t !== 'tb') return;
      addLines(out, tlines(c, st, bi, H));
    });
    if (!out.length) add(out, '本项目供暖空调系统末端及输配系统采取节能措施，设备性能参数满足现行标准要求');
    return out;
  };
  SPECS['7.2.7'] = function (c, st, ev, H) {
    var out = [];
    if (optOn(st, 4, 0)) add(out, '本项目采光区域人工照明可随天光照度变化自动调节');
    var rows = tbVals(c, st, 6, H), parts = [];
    rows.forEach(function (r) {
      if (r.label && r.text) parts.push(r.label + '设计照度及照明功率密度为' + r.text);
    });
    if (parts.length) add(out, '本项目主要场所照明功率密度满足GB/T 50034-2024限值要求，其中' + parts.join('；'));
    addLines(out, tlines(c, st, 8, H));
    addLines(out, tlines(c, st, 10, H));
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目采用节能型电气设备及节能控制措施，照明光源和灯具采用高效LED产品，照明功率密度值满足GB/T 50034-2024及GB 55015限值要求');
    return out;
  };
  SPECS['7.2.9'] = function (c, st, ev, H) {
    var out = [];
    var use = mixPicked(c, st, 0), form = mixPicked(c, st, 1);
    if (use.length) add(out, '本项目可再生能源用途包括' + use.join('、'));
    if (form.length) add(out, '可再生能源应用形式为' + form.join('、'));
    var otherForm = mixVals(c, st, 1)[0];
    if (otherForm) add(out, '其他可再生能源形式为' + otherForm);
    addTxt(out, st, 3);
    if (!out.length) add(out, '本项目结合深圳气候及自然资源条件，合理采用可再生能源利用技术');
    return out;
  };
  SPECS['7.2.10'] = function (c, st, ev, H) {
    var out = [];
    var sp = null;
    try { sp = H.tableSpecial ? H.tableSpecial(c, (c.ev || [])[10], 10, st, evOf(st)) : null; } catch (e) { }
    addLines(out, sp || []);
    var kinds = optLabels(c, 5, st);
    if (kinds.length) add(out, '本项目主要用水器具类型包括' + kinds.join('、'));
    if (optOn(st, 13, 0)) addTxt(out, st, 15);
    if (!out.length) add(out, '本项目选用较高水效等级的卫生器具，主要用水器具用水效率等级达到2级及以上');
    return out;
  };
  SPECS['7.2.11'] = function (c, st, ev, H) {
    var out = [];
    var src = optLabels(c, 3, st), way = optLabels(c, 5, st);
    if (way.length || src.length) add(out, '绿化灌溉采用' + (way.length ? way.join('、') : '节水灌溉') + '方式' + (src.length ? '，水源为' + src.join('、') : ''));
    var ratio = mixVals(c, st, 7)[0], ratio2 = mixVals(c, st, 9)[0];
    if (ratio) add(out, '采用节水灌溉系统的绿化面积比例为' + withUnit(ratio, '%'));
    if (ratio2) add(out, '在节水灌溉系统基础上设置土壤湿度感应器、雨天关闭装置等控制措施的绿化面积比例为' + withUnit(ratio2, '%'));
    addTxt(out, st, 10);
    if (mixCb(st, 12, 0)) {
      var nr = mixVals(c, st, 13)[0];
      add(out, '本项目种植无需永久灌溉的植物' + (nr ? '，占绿化面积比例为' + withUnit(nr, '%') : ''));
    }
    if (optOn(st, 17, 1)) add(out, '本项目采用分体空调，无冷却水系统');
    else if (optOn(st, 17, 0) || mixCb(st, 21, 0)) {
      if (mixCb(st, 21, 0)) {
        var noEvap = mixVals(c, st, 21)[0];
        add(out, '本项目空调冷却系统采用无蒸发耗水量的冷却技术' + (noEvap ? '，具体形式为' + noEvap : ''));
      }
      if (mixCb(st, 22, 0)) add(out, '循环冷却水系统设置水处理措施，并采用节水技术和水质处理措施');
    }
    addTxt(out, st, 23);
    if (!out.length) add(out, '本项目绿化灌溉采用节水灌溉方式并设置土壤湿度感应器、雨天关闭装置等控制措施，空调冷却水系统采用节水设备或技术');
    return out;
  };
  SPECS['7.2.12'] = function (c, st) {
    var out = [];
    if (optOn(st, 2, 1) && !optOn(st, 2, 0)) return ['本项目不设室外景观水体，不涉及景观水体补水及生态水处理措施'];
    if (optOn(st, 2, 0)) add(out, '本项目结合雨水综合利用设施营造室外景观水体');
    var src = optLabels(c, 4, st);
    if (src.length) add(out, '景观水体补水来源包括' + src.join('、'));
    var r = mixVals(c, st, 5)[0];
    if (r) add(out, '景观水体利用雨水的补水量占水体蒸发量的比例为' + withUnit(r, '%'));
    addTxt(out, st, 7);
    if (!out.length) add(out, '本项目结合雨水综合利用设施营造室外景观水体，并采用保障水体水质的生态水处理技术');
    return out;
  };
  SPECS['7.2.13'] = function (c, st, ev, H) {
    var out = [];
    var use = mixPicked(c, st, 1);
    if (use.length) add(out, '本项目非传统水源利用方式为' + use.join('、'));
    var m2 = mixVals(c, st, 2)[0], m3 = mixVals(c, st, 3)[0];
    if (m2) add(out, '建筑年用水总量为' + withUnit(m2, 'm³/a'));
    if (m3) add(out, '建筑平均日用水量为' + withUnit(m3, 'm³'));
    var m5 = mixVals(c, st, 5)[0], m6 = mixVals(c, st, 6)[0];
    if (m5 || m6) add(out, '绿化灌溉、车库及道路冲洗、洗车用水中非传统水源用量为' + (m5 ? withUnit(m5, 'm³/a') : '—') + (m6 ? '，非传统水源利用率为' + withUnit(m6, '%') : ''));
    var m8 = mixVals(c, st, 8)[0], m9 = mixVals(c, st, 9)[0];
    if (m8 || m9) add(out, '冲厕用水中非传统水源用量为' + (m8 ? withUnit(m8, 'm³/a') : '—') + (m9 ? '，非传统水源利用率为' + withUnit(m9, '%') : ''));
    if (optOn(st, 12, 1)) add(out, '本项目采用分体空调，无冷却水补水系统');
    else {
      var m13 = mixVals(c, st, 13)[0], m14 = mixVals(c, st, 14)[0], m15 = mixVals(c, st, 15)[0];
      if (m13 || m14 || m15) add(out, '冷却水年补水量为' + (m13 ? withUnit(m13, 'm³/a') : '—') + '，其中非传统水源用量为' + (m14 ? withUnit(m14, 'm³/a') : '—') + (m15 ? '，非传统水源利用率为' + withUnit(m15, '%') : ''));
    }
    addTxt(out, st, 17);
    if (!out.length) add(out, '本项目采用非传统水源用于绿化灌溉、道路冲洗等，减少市政自来水消耗');
    return out;
  };
  SPECS['7.2.14'] = function (c, st, ev, H) {
    var out = [];
    var isP = H.btWant && H.btWant() === 'p';
    if (isP) {
      var parts = mixPicked(c, st, 3);
      if (parts.length) add(out, '本项目实施土建与装修一体化设计的部位为' + parts.join('、'));
      var m4 = mixVals(c, st, 4);
      if (m4[0]) add(out, '公共建筑总建筑面积为' + withUnit(m4[0], '㎡'));
      if (m4[1]) add(out, '实施土建与装修一体化设计施工的面积为' + withUnit(m4[1], '㎡'));
      if (m4[2]) add(out, '装修比例为' + withUnit(m4[2], '%'));
    } else {
      var m1 = mixVals(c, st, 1);
      if (m1[0]) add(out, '本项目住宅总户数为' + m1[0] + '户');
      if (m1[1]) add(out, '土建与装修一体化设计的户数为' + m1[1] + '户');
      if (m1[2]) add(out, '装修比例为' + withUnit(m1[2], '%'));
    }
    addTxt(out, st, 6);
    if (!out.length) add(out, '本项目实施土建工程与装修工程一体化设计及施工，装修比例满足要求');
    return out;
  };
  SPECS['7.2.15'] = function (c, st, ev, H) {
    var out = [];
    function pct(a, b) {
      if (!isNum(a) || !isNum(b) || Number(b) === 0) return '';
      return String(Math.round(Number(a) / Number(b) * 1000) / 10);
    }
    var a = mixVals(c, st, 2)[0], b = mixVals(c, st, 3)[0], r = mixVals(c, st, 4)[0];
    var rv = r || pct(a, b);
    if (a || b || r) add(out, '主体结构400MPa级及以上受力普通钢筋用量为' + (a ? a + '吨' : '—') + '，钢筋总用量为' + (b ? b + '吨' : '—') + '，占比为' + (rv ? withUnit(rv, '%') : '—'));
    var c1 = mixVals(c, st, 5)[0], c2 = mixVals(c, st, 6)[0], cr = mixVals(c, st, 7)[0];
    var cv = cr || pct(c1, c2);
    if (c1 || c2 || cr) add(out, '承重结构中强度等级C50及以上混凝土用量为' + (c1 ? c1 + '方' : '—') + '，承重结构混凝土总用量为' + (c2 ? c2 + '方' : '—') + '，占比为' + (cv ? withUnit(cv, '%') : '—'));
    var s1 = mixVals(c, st, 10)[0], s2 = mixVals(c, st, 11)[0], sr = mixVals(c, st, 12)[0];
    var sv = sr || pct(s1, s2);
    if (s1 || s2 || sr) add(out, '钢结构Q355及以上高强钢材用量为' + (s1 ? s1 + '吨' : '—') + '，钢材总用量为' + (s2 ? s2 + '吨' : '—') + '，占比为' + (sv ? withUnit(sv, '%') : '—'));
    if (!out.length) add(out, '本项目合理选用高强钢筋、高强度混凝土及高强钢材等结构材料与构件，材料用量比例满足标准要求');
    return out;
  };
  SPECS['7.2.16'] = function (c, st) {
    var out = [];
    if (optOn(st, 2, 0)) add(out, '本项目建筑装修采用工业化内装部品');
    else if (optOn(st, 2, 1)) add(out, '本项目未采用工业化内装部品');
    var n = mixVals(c, st, 3)[0];
    if (n) add(out, '工业化内装部品占同类部品50%以上的部品类别为' + withUnit(n, '种'));
    if (!out.length) add(out, '本项目建筑装修合理选用工业化内装部品');
    return out;
  };
  SPECS['7.2.17'] = function (c, st, ev, H) {
    var out = [];
    var a = mixVals(c, st, 1)[0], b = mixVals(c, st, 2)[0], t = mixVals(c, st, 3)[0], r = mixVals(c, st, 4)[0];
    if (a) add(out, '建筑可再利用材料使用重量为' + withUnit(a, 't'));
    if (b) add(out, '建筑可再循环材料使用重量为' + withUnit(b, 't'));
    if (t) add(out, '所有建筑材料总重量为' + withUnit(t, 't'));
    if (r) add(out, '可再利用材料和可再循环材料使用重量占所有建筑材料总重量的比例为' + withUnit(r, '%'));
    addLines(out, tlines(c, st, 6, H));
    if (!out.length) add(out, '本项目选用可再循环材料、可再利用材料及利废建材，减少资源消耗');
    return out;
  };
  SPECS['7.2.18'] = function (c, st) {
    var out = [];
    if (optOn(st, 2, 0) || !optOn(st, 2, 1)) add(out, '本项目选用绿色建材');
    var typ = mixVals(c, st, 3)[0], amount = mixVals(c, st, 4)[0], ratio = mixVals(c, st, 5)[0];
    if (typ) add(out, '绿色建材类型为' + typ);
    if (amount) add(out, '绿色建材用量为' + withUnit(amount, 't'));
    if (ratio) add(out, '绿色建材应用比例达到' + withUnit(ratio, '%'));
    if (!out.length) add(out, '本项目选用绿色建材，绿色建材应用比例满足现行标准要求');
    return out;
  };

  /* ================= 8 环境宜居 ================= */
  SPECS['8.1.1'] = function (c, st, ev, H) {
    var out = [], isP = H.btWant && H.btWant() === 'p';
    if (!isP) {
      var zone = mixVals(c, st, 2)[0], hours = mixVals(c, st, 4)[0], old = mixVals(c, st, 7)[0];
      if (zone) add(out, '本项目住区位于建筑气候区' + zone);
      if (mixCb(st, 3, 0)) add(out, '所在城市属于大城市');
      else if (mixCb(st, 3, 1)) add(out, '所在城市属于中小城市');
      if (hours) add(out, '本项目住宅标准日最低日照时数为' + withUnit(hours, '小时'));
      else add(out, '本项目住宅建筑日照标准满足规划要求');
      if (old) add(out, '老年人住宅建筑冬至日日照时数为' + withUnit(old, '小时'));
      if (optOn(st, 11, 1)) add(out, '经日照分析，本项目未降低周边建筑的日照标准');
      if (optOn(st, 9, 0)) add(out, '本项目属旧区改建范围内的新建住宅，日照条件满足相关要求');
    }
    if (isP) {
      var typ = optLabels(c, 15, st);
      var kh = mixVals(c, st, 16)[0], sch = mixVals(c, st, 17)[0];
      if (typ.length && typ.indexOf('以上皆不是') < 0) {
        var ts = ['本项目属于' + typ.join('、')];
        if (kh) ts.push('其生活用房冬至日底层满窗日照小时数为' + withUnit(kh, '小时'));
        if (sch) ts.push('其南向普通教室冬至日底层满窗日照小时数为' + withUnit(sch, '小时'));
        add(out, ts.join('，') + '，满足日照标准要求');
      } else if (typ.indexOf('以上皆不是') >= 0) {
        add(out, '本项目不属于托儿所、幼儿园、中小学校等有特殊日照要求的建筑类型，建筑规划布局满足日照标准');
      } else if (kh) add(out, '本项目托儿所、幼儿园生活用房冬至日底层满窗日照小时数为' + withUnit(kh, '小时'));
      else if (sch) add(out, '本项目中小学校南向普通教室冬至日底层满窗日照小时数为' + withUnit(sch, '小时'));
      if (optOn(st, 21, 1)) add(out, '周边有住宅建筑、学校建筑等有日照要求的建筑，经日照分析，本项目未影响其日照要求');
    }
    if (!out.length) add(out, '本项目建筑规划布局满足日照标准，且不降低周边建筑的日照标准');
    return out;
  };
  SPECS['8.1.2'] = function (c, st, ev, H) {
    var out = [];
    var m = mixVals(c, st, 1);
    if (m[0]) add(out, '本项目居住区夏季逐时湿球黑球温度为' + withUnit(m[0], '℃'));
    if (m[1]) add(out, '居住区夏季平均热岛强度为' + withUnit(m[1], '℃'));
    if (m[3]) add(out, '活动场地遮阳覆盖率为' + withUnit(m[3], '%'));
    addTxt(out, st, 3);
    if (!out.length) add(out, '本项目室外热环境满足国家现行有关标准要求，通过绿化遮阳、通风廊道等措施降低热岛强度');
    return out;
  };
  SPECS['8.1.3'] = function (c, st, ev, H) {
    var out = [], isR = (H.btWant && H.btWant() === 'r');
    var loc = optLabels(c, isR ? 3 : 18, st);
    if (loc.length) add(out, '本项目位于' + loc[0] + '地区，绿化物种主要选用适宜当地气候和土壤条件的乡土植物');
    if ((isR ? optOn(st, 7, 0) : optOn(st, 22, 0))) add(out, '绿化采用包含乔、灌木的复层绿化方式');
    if (isR) {
      var m11 = mixVals(c, st, 11), m12 = mixVals(c, st, 12), d8 = mixVals(c, st, 8)[0], drain = mixVals(c, st, 9)[0];
      if (m11[0]) add(out, '项目用地面积为' + withUnit(m11[0], '㎡'));
      if (m11[1]) add(out, '绿地面积为' + withUnit(m11[1], '㎡'));
      if (m12[0]) add(out, '绿地中乔木数量为' + m12[0] + '株');
      if (d8) add(out, '绿地种植在车库顶板上时种植区域覆土深度为' + withUnit(d8, 'm'));
      if (drain) add(out, '地下车库顶板上排水设施：' + drain);
    } else {
      if (optOn(st, 26, 0)) add(out, '本项目采用屋顶绿化方式');
      if (optOn(st, 28, 0)) add(out, '本项目采用垂直绿化方式');
      var d23 = mixVals(c, st, 23)[0], m29 = mixVals(c, st, 29);
      if (d23) add(out, '绿地种植在车库顶板上时种植区域覆土深度为' + withUnit(d23, 'm'));
      if (m29[2]) add(out, '屋顶可绿化面积为' + (m29[0] ? withUnit(m29[0], '㎡') : '—') + '，屋顶绿化面积为' + (m29[1] ? withUnit(m29[1], '㎡') : '—') + '，屋顶绿化比例为' + withUnit(m29[2], '%'));
    }
    addTxt(out, st, isR ? 14 : 31);
    if (!out.length) add(out, '本项目配建绿地符合规划要求，植物种植适应深圳当地气候和土壤条件，选用无毒、易维护的乡土植物并采用复层绿化方式，种植区域覆土深度和排水能力满足植物生长需求');
    return out;
  };
  SPECS['8.1.4'] = function (c, st, ev, H) {
    var out = [];
    var m5 = mixVals(c, st, 5)[0], m6 = mixVals(c, st, 6)[0], m7 = mixVals(c, st, 7)[0];
    if (m5) add(out, '有调蓄雨水功能的绿地和水体面积之和为' + withUnit(m5, '㎡'));
    if (m6) add(out, '场地绿地面积为' + withUnit(m6, '㎡'));
    if (m7) add(out, '有调蓄雨水功能的绿地和水体面积之和占绿地面积的比例为' + withUnit(m7, '%'));
    addTxt(out, st, 3);
    addLines(out, tlines(c, st, 9, H));
    if (!out.length) add(out, '本项目场地竖向设计有利于雨水收集和排放，采用下凹式绿地、雨水花园等设施有效组织雨水下渗、滞蓄或再利用');
    return out;
  };
  SPECS['8.1.5'] = function (c, st) {
    var out = [];
    var ok = 0;
    for (var i = 1; i <= 4; i++) if (optOn(st, i, 0)) ok++;
    if (ok >= 4) add(out, '本项目建筑内外标识系统信息统一版面布置、分类清晰，无障碍设施空间环境设置无障碍信息，并具备便于及时更新与扩充内容的可调整性');
    addTxt(out, st, 6);
    if (!out.length) add(out, '本项目建筑内外设置便于识别和使用的标识系统，满足信息清晰、分类合理、无障碍及便于更新的要求');
    return out;
  };
  SPECS['8.1.6'] = function (c, st) {
    var out = [];
    var src = [];
    ['餐饮类建筑', '锅炉房', '垃圾转运站'].forEach(function (nm, i) { if (optOn(st, 2, i)) src.push(nm); });
    var other = optOther(st, 3, 0);
    if (other) src.push(other);
    if (!src.length) add(out, '本项目场地内无餐饮类建筑、锅炉房、垃圾转运站等排放超标的污染源');
    else add(out, '本项目场地内设有' + src.join('、') + '等设施，已采取相应污染控制措施，确保污染物达标排放');
    addTxt(out, st, 5);
    return out;
  };
  SPECS['8.1.7'] = function (c, st) {
    var out = [];
    addTxt(out, st, 9);
    if (!out.length) add(out, '本项目制定垃圾分类管理制度，对可回收垃圾、厨余垃圾、有害垃圾等进行分类收集，场地设置分类垃圾容器和收集点，设施布置与周围景观协调，并定期清运处理');
    return out;
  };
  SPECS['8.1.8'] = function (c, st) {
    var labs = optLabels(c, 0, st);
    if (labs.length) return ['本项目环境宜居相关技术要求符合' + labs.join('、') + '等现行强制性工程建设规范的规定'];
    return ['本项目环境宜居相关技术要求符合《建筑环境通用规范》GB 55016、《市容环卫工程项目规范》GB 55013、《园林绿化工程项目规范》GB 55014、《建筑给水排水与节水通用规范》GB 55020等现行强制性工程建设规范的规定'];
  };
  SPECS['8.2.1'] = function (c, st, ev, H) {
    var out = [];
    var names = ['自然水域', '湿地', '植被'];
    for (var i = 0; i < 3; i++) {
      var has = mixCb(st, i, 0), changed = mixCb(st, i, 2);
      if (has && changed) add(out, '项目场地内有' + names[i] + '，建设过程中已进行改造修复');
      else if (has) add(out, '项目场地内有' + names[i] + '，建设过程中予以保留');
      else if (mixCb(st, i, 1)) add(out, '项目场地内无' + names[i]);
    }
    if (optOn(st, 4, 0)) add(out, '场地设计与建筑布局充分利用原有地形地貌');
    if (optOn(st, 6, 0)) add(out, '场地设计对原有表层土进行保护利用');
    addTxt(out, st, 8);
    if (!out.length) add(out, '本项目充分保护或修复场地生态环境，合理布局建筑及景观，充分利用原有地形地貌并保护利用表层土');
    return out;
  };
  SPECS['8.2.2'] = function (c, st, ev, H) {
    var out = [];
    var r = mixVals(c, st, 2)[0], rain = mixVals(c, st, 3)[0], area = mixVals(c, st, 4)[0], target = mixVals(c, st, 5)[0], actual = mixVals(c, st, 11)[0];
    if (r) add(out, '本项目雨水目标年径流总量控制率为' + withUnit(r, '%'));
    if (rain) add(out, '对应目标控制降雨量为' + withUnit(rain, 'mm'));
    if (area) add(out, '项目雨水汇水总面积为' + withUnit(area, '㎡'));
    if (target) add(out, '目标控制外排量为' + withUnit(target, 'm³'));
    if (actual) add(out, '通过绿色雨水基础设施总计可实现控制外排量为' + withUnit(actual, 'm³'));
    if (!out.length) add(out, '本项目规划场地地表和屋面雨水径流，对场地雨水实施外排总量控制');
    return out;
  };
  SPECS['8.2.3'] = function (c, st, ev, H) {
    var out = [];
    var isP = H.btWant && H.btWant() === 'p';
    if (isP) {
      var a = mixVals(c, st, 11)[0], b = mixVals(c, st, 12)[0], r = mixVals(c, st, 13)[0];
      if (a) add(out, '本项目绿地面积为' + withUnit(a, '㎡'));
      if (b) add(out, '项目用地面积为' + withUnit(b, '㎡'));
      if (r) add(out, '项目绿地率为' + withUnit(r, '%'));
      if (optOn(st, 17, 0)) add(out, '项目绿地向社会公众开放');
    } else {
      var ga = mixVals(c, st, 2)[0], pop = mixVals(c, st, 3)[0], per = mixVals(c, st, 4)[0], land = mixVals(c, st, 6)[0], site = mixVals(c, st, 7)[0], rate = mixVals(c, st, 8)[0];
      if (ga) add(out, '住区总公共绿地面积为' + withUnit(ga, '㎡'));
      if (pop) add(out, '居住人口为' + pop + '人');
      if (per) add(out, '人均集中绿地面积为' + withUnit(per, '㎡'));
      if (land) add(out, '住区绿地面积为' + withUnit(land, '㎡'));
      if (site) add(out, '住区用地面积为' + withUnit(site, '㎡'));
      if (rate) add(out, '住区绿地率为' + withUnit(rate, '%'));
    }
    if (!out.length) add(out, '本项目充分利用场地空间设置绿化用地，绿地率满足规划及标准要求');
    return out;
  };
  SPECS['8.2.4'] = function (c, st, ev, H) {
    var out = [];
    var v = mixVals(c, st, 0), ps = [];
    if (v[0]) ps.push('布置在' + v[0]);
    if (v[1]) ps.push('距离建筑出入口、新风进气口、可开启窗扇' + withUnit(v[1], 'm'));
    if (v[2]) ps.push('距离儿童和老人活动场所' + withUnit(v[2], 'm'));
    if (ps.length) add(out, '本项目室外吸烟区' + ps.join('，'));
    var fac = mixPicked(c, st, 0);
    if (fac.length) add(out, '室外吸烟区设置' + fac.join('、'));
    addTxt(out, st, 2);
    if (!out.length) add(out, '本项目室外吸烟区布置合理，远离建筑出入口、新风进气口、可开启窗扇及儿童和老人活动场所，并设置专用垃圾桶、导向标识和警示标识');
    return out;
  };
  SPECS['8.2.5'] = function (c, st, ev, H) {
    var out = [];
    var a = mixVals(c, st, 1)[0], b = mixVals(c, st, 2)[0], r = mixVals(c, st, 3)[0];
    if (a) add(out, '有调蓄雨水功能的绿地和水体面积之和为' + withUnit(a, '㎡'));
    if (b) add(out, '场地绿地面积为' + withUnit(b, '㎡'));
    if (r) add(out, '有调蓄雨水功能的绿地和水体面积之和占绿地面积的比例为' + withUnit(r, '%'));
    var p1 = mixVals(c, st, 10)[0], p2 = mixVals(c, st, 11)[0], pr = mixVals(c, st, 12)[0];
    if (p1) add(out, '透水铺装面积之和为' + withUnit(p1, '㎡'));
    if (p2) add(out, '硬质铺装地面面积为' + withUnit(p2, '㎡'));
    if (pr) add(out, '硬质铺装地面中透水铺装面积的比例为' + withUnit(pr, '%'));
    addLines(out, tlines(c, st, 5, H));
    addTxt(out, st, 8);
    addLines(out, tlines(c, st, 14, H));
    addTxt(out, st, 16);
    if (!out.length) add(out, '本项目利用场地空间设置下凹式绿地、雨水花园、透水铺装等绿色雨水基础设施，合理引导屋面雨水、道路雨水进入设施，有效实现雨水滞蓄与入渗');
    return out;
  };
  SPECS['8.2.6'] = function (c, st, ev, H) {
    var out = [];
    var zone = mixVals(c, st, 1)[0];
    if (zone) add(out, '场地位于《声环境质量标准》GB 3096中' + (/(类|区)/.test(zone) ? zone : zone + '类') + '声环境功能区');
    addLines(out, tlines(c, st, 3, H));
    addTxt(out, st, 5);
    if (!out.length) add(out, '场地内环境噪声满足现行国家标准《声环境质量标准》GB 3096要求，并通过绿化隔离带、隔声门窗等措施降低交通噪声影响');
    return out;
  };
  SPECS['8.2.7'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 1, H));
    addLines(out, tlines(c, st, 4, H));
    addTxt(out, st, 6);
    if (!out.length) add(out, '本项目室外照明及室外显示屏设计避免对周边建筑产生光污染，照明亮度及显示屏亮度满足现行标准限值要求');
    return out;
  };
  SPECS['8.2.8'] = function (c, st, ev, H) {
    var out = [];
    var w = mixVals(c, st, 1), dp = mixVals(c, st, 4)[0], wr = mixVals(c, st, 8)[0];
    if (w[0]) add(out, '建筑物周围人行区距地1.5m高处风速为' + withUnit(w[0], 'm/s'));
    if (w[1]) add(out, '风速放大系数为' + plain(w[1]));
    if (dp) add(out, '除迎风第一排建筑外，建筑迎风面与背风面表面最大风压差为' + withUnit(dp, 'Pa'));
    if (wr) add(out, '可开启外窗中室内外表面风压差大于0.5Pa的比例为' + withUnit(wr, '%'));
    if (optOn(st, 3, 0)) add(out, '场地内只有一排建筑');
    if (optOn(st, 7, 1)) add(out, '夏季、过渡季场地活动区未出现涡旋或无风区');
    addTxt(out, st, 10);
    if (!out.length) add(out, '场地内风环境有利于室外行走、活动舒适和建筑自然通风，冬季人行区风速及建筑迎风面与背风面风压差满足标准要求');
    return out;
  };
  SPECS['8.2.9'] = function (c, st, ev, H) {
    var out = [];
    addLines(out, tlines(c, st, 1, H));
    if (!out.length) add(out, '本项目采取增加绿化遮阳、设置透水铺装、选用高反射率屋面材料等措施降低热岛强度');
    return out;
  };

  /* ================= 9 提高与创新 ================= */
  SPECS['9.2.1'] = function (c, st, ev, H) {
    var out = [];
    var m = mixVals(c, st, 0);
    if (m[0]) add(out, '本项目位于' + m[0]);
    if (m[1]) add(out, '建筑热工气候分区为' + m[1]);
    if (m[2]) add(out, '执行' + m[2] + '建筑节能标准');
    addLines(out, tlines(c, st, 2, H));
    addTxt(out, st, 4);
    if (!out.length) add(out, '本项目采取进一步降低建筑供暖空调系统能耗的措施');
    return out;
  };
  SPECS['9.2.2'] = function (c, st) {
    var out = [];
    addTxt(out, st, 1);
    if (!out.length) add(out, '本项目结合深圳地区气候、文化特色进行建筑风貌设计，因地制宜建设绿色建筑');
    return out;
  };
  SPECS['9.2.3'] = function (c, st) {
    var out = [];
    addTxt(out, st, 1);
    if (!out.length) add(out, '本项目采用建筑设备智能调节等技术实现建筑电力交互');
    return out;
  };
  SPECS['9.2.4'] = function (c, st, ev, H) {
    var out = [];
    var m0 = mixVals(c, st, 0), m1 = mixVals(c, st, 1), m2 = mixVals(c, st, 2), m3 = mixVals(c, st, 3);
    if (m1[0]) add(out, '场地乔木株数为' + m1[0] + '株');
    if (m0[0]) add(out, '场地乔木叶面积指数为' + plain(m0[0]));
    if (m0[1]) add(out, '场地乔木投影面积为' + withUnit(m0[1], '㎡'));
    if (m1[1]) add(out, '场地灌木占地面积为' + withUnit(m1[1], '㎡'));
    if (m2[0]) add(out, '草地面积为' + withUnit(m2[0], '㎡'));
    if (m2[1]) add(out, '场地面积为' + withUnit(m2[1], '㎡'));
    if (m3[0]) add(out, '场地绿容率计算值为' + plain(m3[0]));
    if (m3[1]) add(out, '场地绿容率实测值为' + plain(m3[1]));
    if (!out.length) add(out, '本项目采取增加乔木、灌木及立体绿化等措施提升场地绿容率');
    return out;
  };
  SPECS['9.2.5'] = function (c, st) {
    var out = [];
    var typ = optLabels(c, 0, st);
    if (typ.length) add(out, '本项目主体结构采用' + typ.join('、'));
    var r = mixVals(c, st, 1)[0];
    if (r) add(out, '地上部分预制构件应用混凝土体积占混凝土总体积比例为' + withUnit(r, '%'));
    if (!out.length) add(out, '本项目采用符合工业化建造要求的结构体系与建筑构件');
    return out;
  };
  SPECS['9.2.6'] = function (c, st) {
    var out = [];
    var stages = optLabels(c, 1, st);
    if (stages.length) add(out, '本项目在' + stages.join('、') + '应用BIM技术');
    addTxt(out, st, 3);
    if (!out.length) add(out, '本项目应用建筑信息模型（BIM）技术，实现信息共享和协同工作');
    return out;
  };
  SPECS['9.2.7'] = function (c, st, ev, H) {
    var out = [];
    var defs = [
      ['建材生产阶段碳排放量', 0, 'kgCO₂e'],
      ['建材运输阶段碳排放量', 1, 'kgCO₂/km'],
      ['建筑施工阶段碳排放量', 2, 'kgCO₂/m²'],
      ['建筑运行阶段减排量', 3, 'kgCO₂/m²'],
      ['单位面积年碳排放量', 4, 'kgCO₂/(m²·a)'],
      ['建筑标准运行工况下的资源消耗碳排放量', 5, 'kgCO₂/m²']
    ];
    var ps = [];
    defs.forEach(function (d) {
      var v = mixVals(c, st, d[1])[0];
      if (v) ps.push(d[0] + '为' + withUnit(v, d[2]));
    });
    if (ps.length) add(out, '本项目' + ps.join('，'));
    addTxt(out, st, 7);
    if (!out.length) add(out, '本项目采取措施降低建筑全寿命期碳排放强度');
    return out;
  };
  SPECS['9.2.9'] = function (c, st) {
    var out = [];
    if (optOn(st, 1, 0)) {
      add(out, '本项目采用建设工程质量潜在缺陷保险产品');
      var sc1 = optLabels(c, 3, st); if (sc1.length) add(out, '保险承保范围包括' + sc1.join('、'));
      var sc2 = optLabels(c, 5, st); if (sc2.length) add(out, '保险承保范围包括' + sc2.join('、'));
    }
    if (optOn(st, 7, 0)) {
      var comp = mixVals(c, st, 8)[0];
      add(out, '本项目采用绿色建筑性能保险产品' + (comp ? '，绿色建筑性能保险承保范围包括' + comp : ''));
    }
    else if (optOn(st, 1, 1) || optOn(st, 7, 1)) add(out, '本项目未采用建设工程质量潜在缺陷保险产品或绿色建筑性能保险产品');
    return out;
  };
  SPECS['9.2.10'] = function (c, st) {
    var out = [];
    var areas = optLabels(c, 1, st);
    if (areas.length) add(out, '本项目在' + areas.join('、') + '等方面开展设计创新');
    addTxt(out, st, 3);
    if (!out.length) add(out, '本项目在节约资源、保护生态环境、降低碳排放、保障安全健康、智慧友好运行等方面采取创新措施并取得明显效益');
    return out;
  };

  /* 8.1.1 需要根据项目建筑类型判断走住宅还是公共建筑分支；由 app.js 临时注入 */
  var H_bt = function () { return ''; };

  function fallback(c, st, H) {
    var out = [];
    (c.ev || []).forEach(function (b, bi) {
      if (!b || !b.t) return;
      if (b.bt && H.btOK && !H.btOK({ bt: b.bt }, c.id)) return;
      if (b.t === 'in') addTxt(out, st, bi);
      else if (b.t === 'tb') addLines(out, tlines(c, st, bi, H));
      else if (b.t === 'mix') {
        var s = mixText(c, st, bi, H);
        if (s && !/^(是|否)[。；]?$/.test(s)) add(out, s);
      }
    });
    return out;
  }

  function build(c, st, H) {
    if (!c || !c.id) return null;
    H_bt = (H && H.btWant) ? H.btWant : function () { return ''; };
    var fn = SPECS[c.id];
    if (!fn) return fallback(c, st || {}, H);
    try {
      var r = fn(c, st || {}, evOf(st), H);
      return r;
    } catch (e) {
      try { console && console.warn && console.warn('专篇技术措施生成失败：' + c.id, e); } catch (x) { }
      return fallback(c, st || {}, H);
    }
  }

  window.GB_SZ_MEASURES = { build: build };
})();