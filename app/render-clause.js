/* 条文详情渲染与输入联动（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppRender = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  function t5211CalcPct(ev) {
    ev = ev || {};
    var aRaw = String(ev.m1_0 == null ? '' : ev.m1_0).replace(/,/g, '').trim();
    var bRaw = String(ev.m2_0 == null ? '' : ev.m2_0).replace(/,/g, '').trim();
    if (!aRaw || !bRaw) return '';
    var a = parseFloat(aRaw), b = parseFloat(bRaw);
    if (!isFinite(a) || !isFinite(b) || a <= 0 || b < 0) return '';
    var pct = Math.round(Math.max(0, Math.min(100, b / a * 100)) * 100) / 100;
    return String(pct);
  }

  function renderClause(id) {    var c = __app.BY[id];
    if (!c) return __app.go('#/');
    var s = __app.cs(id), ch = __app.CHMAP[c.ch], idx = __app.ORDER.indexOf(id);
    if (id === '5.2.11' && s && s.ev) {
      var pct5211 = t5211CalcPct(s.ev);
      if (pct5211 !== '' && String(s.ev.m2_1 == null ? '' : s.ev.m2_1) !== pct5211) s.ev.m2_1 = pct5211;
    }
    var h = '';

    h += '<div class="crumb"><a data-go="#/">首页</a><span class="sep">/</span>' +
      '<a data-go="#/c/' + c.ch + '">' + c.ch + ' ' + ch.name + '</a><span class="sep">/</span>' +
      '<span>' + c.id + '</span></div>';

    /* 条文 */
    h += '<div class="card clause-top" data-clause-id="' + __app.esc(c.id) + '"><div class="card-bd"><div class="clause-title">' +
      '<span class="no">' + __app.esc(c.id) + '</span>' + __app.esc(c.title) +
      '<span class="badge ' + (c.type === 'control' ? 'ctl' : c.type === 'bonus' ? 'bo' : c.type === 'note' ? 'no' : 'sc') + '">' +
      (c.type === 'control' ? '控制项' : c.type === 'bonus' ? '加分项' : c.type === 'note' ? '一般规定' : '评分项') + '</span>' +
      (c.full ? '<span class="badge sc">满分 ' + c.full + ' 分</span>' : '') +
      (c.preNo ? '<span class="badge no">预评价阶段不得分</span>' : '') + '</div>' +
      '<div class="clause-compact-title" aria-label="当前条文"><span class="no">' + __app.esc(c.id) + '</span>' +
      __app.esc(String(c.title || '').split(/\r?\n/)[0]) + '</div>' +
      '<div class="row-flex" style="margin-top:14px">' +
      '<a class="btn sm primary" id="btnExp">📖 条文说明</a>' +
      '<span class="cf-tip">查看《标准》第 ' + __app.esc(c.id) + ' 条条文说明</span>' +
      '<button type="button" class="btn sm ghost no-print clause-fold-ctl clause-fold-toggle" data-clause-fold-toggle aria-expanded="true" title="收起条文标题">收起条文</button>' +
      '<button type="button" class="btn sm ghost no-print clause-fold-ctl clause-fold-mode" data-clause-fold-mode title="小窗口条文显示方式：滚动折叠（点击切换为固定展开）">小窗：滚动折叠</button>' +
      '<div class="cf-mid" style="margin-left:auto">' +
      '<a class="btn sm ghost" id="btnPrev"' + (idx <= 0 ? ' style="opacity:.4;pointer-events:none"' : '') + '>← 上一条</a>' +
      '<a class="btn sm accent" id="btnBack" title="回到本章得分表并定位本条">↑ 回到得分表</a>' +
      '<a class="btn sm ghost" id="btnNext"' + (idx >= __app.ORDER.length - 1 ? ' style="opacity:.4;pointer-events:none"' : '') + '>下一条 →</a>' +
      '</div>' +
      '</div></div></div>';

    /* 达标 / 得分自评 */
    h += '<div class="card" id="selfCard"><div class="card-hd"><h2>' +
      (c.type === 'control' ? '达标自评' : c.type === 'note' ? '一般规定' : '得分自评') + '</h2>' +
      '<span class="spacer"></span>';
    if (c.type !== 'control' && !c.preNo && c.type !== 'note') {
      h += '<span class="pill" id="clausePill">本条自评得分 ' + __app.clauseAuto(id) + ' / ' + __app.clauseCap(c) + '</span>';
    }
    h += '</div><div class="card-bd">';

    if (c.type === 'control') {
      var cv2 = __app.ctlVal(id);
      h += '<div class="ctl-pick" data-ctl="' + id + '">' +
        '<span class="seg-i' + (cv2 === 'u' ? ' on-u' : '') + '" data-v="u"><i>' + (cv2 === 'u' ? '√' : '□') + '</i>待确认</span>' +
        '<span class="seg-i' + (cv2 === 'y' ? ' on-y' : '') + '" data-v="y"><i>' + (cv2 === 'y' ? '√' : '□') + '</i>达标</span>' +
        '<span class="seg-i' + (cv2 === 'n' ? ' on-n' : '') + '" data-v="n"><i>' + (cv2 === 'n' ? '√' : '□') + '</i>不达标</span>' +
        '<span class="ctl-tip">对照下方"评价要点"逐项确认后选择「达标」或「不达标」；未确认时保持「待确认」，不计入基础分。</span></div>';
    } else if (c.type === 'note') {
      h += '<div class="ev-note"><b>说明</b><span>本条为本章一般规定，不单独评分，亦不作达标判定。</span></div>';
    } else if (c.preNo) {
      h += '<div class="ev-note"><b>提示</b><span>本条在预评价阶段不计分，评价阶段方予评分。</span></div>';
    } else if (c.st && c.st.r.length) {
      h += __app.scoreTableHTML(c, id);
      if (id === '7.2.4' || id === '7.2.8') {
        h += (__app.bldControlHintHTML ? __app.bldControlHintHTML(id, s) : '');
      }
      var filledN = 0, pickMax = 0;
      (s.s || []).forEach(function (v) {
        if (v !== '' && v != null && __app.num(v) > 0) { filledN++; if (__app.num(v) > pickMax) pickMax = __app.num(v); }
      });
      if (__app.clauseExclusive(c) && filledN > 1) {
        h += '<div class="ev-note no-print">' +
          '<b>提示</b><span>本条各款只能选其一，当前有 ' + filledN + ' 款填了分（已按合计 ' + __app.clauseRaw(id) +
          ' 分计）。建议只保留最高的 ' + __app.r1(pickMax) + ' 分。</span>' +
          '<a class="btn sm" id="fixExc" data-cl="' + id + '">仅保留最高分</a></div>';
      } else if (__app.clauseRaw(id) > __app.clauseCap(c) && !__app.sumCapType(c)) {
        h += '<div class="ev-note err"><b>提示</b>' +
          '<span>各款合计 ' + __app.clauseRaw(id) + ' 分，超过本条满分 ' + __app.clauseCap(c) + ' 分，已按满分计入。</span></div>';
      }
      /* 同一款多行、分值相同的并列选项（7.2.11 第一款、4.2.8、8.2.1）可同时勾选，但该款只按最高分计一次 */
      var parPick = false;
      (function () {
        if (!c.st || !c.st.r) return;
        var cur = [];
        c.st.r.concat([null]).forEach(function (row) {
          if (row && !(row[row.length - 1] && row[row.length - 1].hid)) {
            if (cur.length > 1) {
              var vals = cur.map(function (r) {
                var sv = String((r[r.length - 2] || {}).v || '').replace(/[^\d.]/g, '');
                return sv ? parseFloat(sv) : 0;
              });
              if (vals[0] > 0 && vals.every(function (v) { return v === vals[0]; })) parPick = true;
            }
            cur = [row];
          } else if (row) cur.push(row);
        });
      })();
      h += '<div class="hint">点击<b>分值标签</b>填入分值，再点取消；也可在「自评得分」直接输入。' +
        (__app.SPECIAL[c.id] && __app.SPECIAL[c.id].mode === 'range'
          ? (c.id === '9.2.3'
            ? '<b>连续分档：达到 5% 得 5 分，之后每增加 1% 再得 1 分，最高 20 分，可选 0 或 5~20。</b>'
            : '<b>连续分档：降低 10% 得 10 分，之后每降 1% 加 1 分，最高 30 分，可选 0 或 10~30。</b>')
          : __app.RANGE_ROWS[c.id]
            ? '<b>连续分档，自评得分框可填区间内任意整数</b>（见格内提示）。'
            : '<b>每款只能填该款分值</b>（见格内提示）。') +
        (__app.SPECIAL[c.id] && __app.SPECIAL[c.id].mode === 'min'
          ? '<b style="color:var(--gold)">本条须所有涉及的冷热源机组都满足要求才给分；不同机组对应不同档位时，按"就低不就高"取最低档作为本条得分。</b>'
          : __app.SPECIAL[c.id] && __app.SPECIAL[c.id].mode === 'min12'
            ? '<b style="color:var(--gold)">多栋楼综合按最低一栋计分：第 1、2 款各自按全部楼栋取最低，两款都有分时再取较低分，不取平均。一般一栋楼只填对应的一款，只填一款时按该款计分。</b>'
          : __app.SPECIAL[c.id] && __app.SPECIAL[c.id].mode === 'btAvg'
            ? '<b style="color:var(--gold)">住宅建筑、公共建筑可单独勾选，也可两项都选（至少保留一项）：只勾一项按该表计分；两项都勾按两张表分别评价后取平均值（未填的表按 0 分计）。</b>'
          : __app.SPECIAL[c.id] && __app.SPECIAL[c.id].mode === 'avgTables'
            ? '<b style="color:var(--gold)">按结构类型分别评价：混凝土结构、钢结构、混合结构三张表任选相应的一张填写；混合结构按混凝土结构部分与钢结构部分取平均值。</b>'
          : __app.SPECIAL[c.id] && __app.SPECIAL[c.id].mode === 'max'
            ? '<b style="color:var(--gold)">各款对应不同工况，只能选其中一款填写；填了一款，其余款自动清零，本条得分即所选那一款的得分。</b>'
          : __app.SPECIAL[c.id] && __app.SPECIAL[c.id].mode === 'avg12'
            ? '<b style="color:var(--gold)">第 1、2、3 款都可以填写；已填的款取平均值后四舍五入，只填一款时按该款计分。第 3 款只在报告明确有混合工况时自动填入，没有混合工况留空，可手填。</b>'
          : __app.SPECIAL[c.id] && __app.SPECIAL[c.id].mode === 'avgRows'
            ? '<b style="color:var(--gold)">第 1、2 款可以同时填写；已填的款取平均值后四舍五入，只填一款时按该款计分。</b>'
          : __app.clauseExclusive(c)
            ? '<b style="color:var(--gold)">本条各款为' + (c.id === '5.2.9' ? '不同工况，只能选其一' : '任选其一') + '，填一款会自动清空其他款。</b>'
            : parPick
              ? '<b style="color:var(--gold)">同一款内并列的多个选项可同时勾选，该款只按最高分计一次，不重复累加。</b>'
              : '同一款的多个选项按"择一满足"填写。') + '</div>';
    } else {
      h += '<div style="font-size:13px;color:var(--ink-3)">本条无分项评价内容。</div>';
    }
    h += '</div></div>';

    /* 识别来源追溯：折叠面板，不参与 Word 导出 */
    h += __app.recProvPanel(id, s);

    /* 评价要点 */
    if (c.ev && c.ev.length) {
      h += '<div class="card"><div class="card-hd"><h2>评价要点</h2>' +
        '<span class="sub">灰底处可填写，其余为固定要求</span><span class="spacer"></span>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-open="ev" data-sn-cid="' + __app.esc(c.id) + '" title="查看并套用本条历史项目评价要点范例">范例库</button>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-save="ev" data-sn-cid="' + __app.esc(c.id) + '" title="将当前评价要点保存到范例库">存为范例</button>' +
        (__app.IMP_RULES[c.id] ? '<a class="btn sm ghost no-print" id="evImport" data-id="' + c.id + '"' +
          (c.id === '7.2.4' ? ' data-scope="thermal"' : c.id === '7.2.7' ? ' data-scope="lux"' : '') + ' ' +
          'title="' + (c.id === '7.2.4'
            ? '只识别上方的围护结构热工性能表，不会改动供暖空调全年计算负荷表；可多文件按类型Ⅰ/Ⅱ/Ⅲ分列'
            : c.id === '7.2.7'
              ? '只识别上面的照明功率设计值表（照度 / 照明功率密度），不会改动下面的电力变压器、水泵风机节能评价表；可多文件'
              : c.id === '7.2.8'
                ? '识别建筑能耗计算书里的供暖空调系统能耗 / 照明系统能耗 / 单位面积全年总能耗 / 能耗降低幅度；一份文件一张表，多文件自动增加表格，已有表不覆盖'
                : c.id === '8.2.2'
                  ? '识别年径流总量控制率计算书 / 海绵城市专项设计：控制率、目标控制雨量、汇水总面积、目标控制外排量，以及汇水区域表和调蓄回用设施表；多文件逐行追加，表满了自动加行'
                  : '支持 Word(.docx/.doc/.wps)、文字版 PDF、Excel(.xlsx/.xls/.et/.csv)、图片、CAD 图纸(.dwg/.dxf)、文本；文件可直接拖到本张卡片上，本机离线识别后自动填入，可一次拖多个') + '">' +
          (c.id === '7.2.4' ? '识别围护结构热工性能（可多文件）' : c.id === '7.2.7' ? '识别照明功率设计值（可多文件）' : '从文件识别填入（可多文件）') + '</a>' +
          (__app.impClearIs(c.id) ? '<a class="btn sm ghost no-print" id="evClear" data-id="' + c.id + '"' +
            (c.id === '7.2.4' ? ' data-scope="thermal"' : '') +
            ' title="' + (c.id === '7.2.4' ? '只清空上面的围护结构热工性能表，下面的供暖空调全年计算负荷表保留' : c.id === '7.2.7' ? '只清空上面的照明功率设计值表（照度 / 照明功率密度），下面的电力变压器、水泵风机表保留' : c.id === '6.1.4' ? '清空 6.1.4 的自行车/非机动车停车位识别内容' : (c.id === '6.2.1' || c.id === '6.1.2') ? '清空 6.1.2 / 6.2.1 的公共交通识别内容（两条一起清）' : c.id === '6.2.3' ? '清空 6.2.3 的公共服务设施识别内容与得分' : c.id === '6.2.4' ? '清空 6.2.4 的开敞空间识别内容与得分' : c.id === '7.1.1' ? '清空 7.1.1 的节能设计识别内容' : c.id === '7.1.2' ? '清空 7.1.2 的供暖空调分区与冷热源设备识别内容' : c.id === '8.2.2' ? '清空 8.2.2 的年径流总量控制率、两张雨水表与得分' : __app.hvIs(c.id) ? '清空 5.1.6 表格内容（含识别新增的行和自动填的标准值），表头保留' : (__app.thermIs(c.id) ? '清空 5.1.7 表格内容（内表面最高温度、标准限值和判定），表头保留' : '清空下方表格里已填的内容（识别时自动加出来的行一并收掉），表头与标准值不动')) + '">' + ((c.id === '6.1.4' || c.id === '6.2.1' || c.id === '6.1.2' || c.id === '6.2.3' || c.id === '6.2.4' || c.id === '7.1.1' || c.id === '7.1.2') ? '清空识别内容' : '清空表格') + '</a>' : '') : '') +
        '</div><div class="card-bd">' +
        __app.impBanner(c.id) + (c.id === '7.1.1' ? '<div id="t711FailBox">' + __app.t711FailBannerInner(s) + '</div>' : '') +
        __app.evalHTML(c, s) + '</div></div>';
    }

    /* 证明材料 */
    h += '<div class="card"><div class="card-hd"><h2>证明材料</h2><span class="sub">' +
      __app.esc(c.mtT || '建议提交材料及技术要求：') + '</span></div><div class="card-bd">';
    if (c.mt && c.mt.length) {
      /* 模板里同一「材料名称」占一个纵向合并单元格（如 4.2.9 建筑设计说明 4 行、
         7.2.2 地下空间开发利用计算书 3 行）：解析时被拆成多行，后几行名称还会被截断。
         名称列按模板合并显示；但模板的「是否提供」列每一行都有独立复选框（4.2.9 共
         9 个，不是一个材料组一个），所以复选框按 c.mt 的每个原始行分别渲染，
         同一行里的多段技术要求共用该行的一个复选框。名称相同但技术要求都为空的是
         模板里真正的两行（如 7.2.8 施工图设计说明 2 行），保持独立 */
      var mtGroups = [];
      (function () {
        var i, k, q, hasTxt;
        i = 0;
        while (i < c.mt.length) {
          var nm0 = String(c.mt[i].n || '').trim();
          k = i + 1;
          if (nm0) {
            while (k < c.mt.length) {
              var nm1 = String(c.mt[k].n || '').trim();
              if (nm1 && (nm1 === nm0 || nm0.indexOf(nm1) === 0)) k++;
              else break;
            }
          }
          hasTxt = false;
          for (q = i; q < k; q++) if (String(c.mt[q].r || '').trim()) { hasTxt = true; break; }
          if (k - i > 1 && hasTxt) { mtGroups.push([i, k]); i = k; }
          else { mtGroups.push([i, i + 1]); i = i + 1; }
        }
      })();
      h += '<p class="mat-tip">请核对技术要点，并在"是否提供"列勾选 √。</p>' +
        '<div class="scroll-x"><table class="tbl"><thead><tr>' +
        '<th style="width:32%">材料名称</th><th>技术要求</th><th class="num" style="width:92px">是否提供</th>' +
        '</tr></thead><tbody>';
      mtGroups.forEach(function (grp) {
        var gi = grp[0], gj = grp[1], nameRows = [];
        for (var q = gi; q < gj; q++) {
          var segs = [];
          String(c.mt[q].r || '').split('\n').forEach(function (pg) {
            var t2 = String(pg).trim();
            if (t2) segs.push(t2);
          });
          if (!segs.length) segs.push('');
          segs.forEach(function (pg, k) {
            nameRows.push({ text: pg, mi: q, segK: k, segN: segs.length });
          });
        }
        var nameRs = nameRows.length > 1 ? ' rowspan="' + nameRows.length + '"' : '';
        nameRows.forEach(function (row, rk) {
          h += '<tr>';
          if (rk === 0) h += '<td' + nameRs + '>' + __app.esc(c.mt[gi].n) + '</td>';
          h += '<td style="font-size:12.5px;color:var(--ink-2)">' + __app.esc(row.text) + '</td>';
          if (row.segK === 0) {
            var m = c.mt[row.mi];
            var on = s.mt && s.mt[row.mi];
            var cRs = row.segN > 1 ? ' rowspan="' + row.segN + '"' : '';
            h += '<td class="num"' + cRs + '><span class="cbx' + (on ? ' on' : '') + '" data-k="mt" data-i="' + row.mi + '"' +
              (m.loc != null ? ' data-loc="' + __app.esc(m.loc) + '"' : '') + '></span></td>';
          }
          h += '</tr>';
        });
      });
      h += '</tbody></table></div>';
    } else {
      h += '<div class="ev-note"><b>提示</b><span>本条无标准推荐材料清单，请在下方"实际提交材料"中按实际填写。</span></div>';
    }
    h += '</div></div>';

    /* 实际提交材料 */
    h += '<div class="card"><div class="card-hd"><h2>实际提交材料</h2>' +
      '<span class="sub">填写材料名称与查阅路径（图纸注明图名、图号）</span><span class="spacer"></span>' +
      (c.preNo ? '' :
        '<button type="button" class="btn sm ghost no-print" data-sn-open="att" data-sn-cid="' + __app.esc(c.id) + '" title="查看并套用本条历史项目实际提交材料范例">材料范例</button>' +
        '<button type="button" class="btn sm ghost no-print" data-sn-save="att" data-sn-cid="' + __app.esc(c.id) + '" title="将当前实际提交材料保存到范例库">存为范例</button>') +
      '</div><div class="card-bd tight"><div class="scroll-x">' +
      '<table class="tbl att-table"><thead><tr><th style="width:34%">路径</th><th style="width:44%">图名 / 文件名</th>' +
      '<th style="width:22%">图号</th></tr></thead><tbody>';
    s.att.forEach(function (row, i) {
      h += '<tr data-rk="att' + i + '">';
      ['路径（如：02 建筑设计/施工图）', '文件名（如：建筑设计总说明）', '图号（如 JS-A-01）'].forEach(function (ph, ci) {
        var al = (c.att[i] || [])[ci];
        h += '<td><input data-k="att" data-r="' + i + '" data-c="' + ci + '"' +
          (al != null ? ' data-loc="' + __app.esc(al) + '"' : '') + ' value="' + __app.esc(row[ci] || '') +
          '" placeholder="' + ph + '">';
        if (ci === 2) {
          h += '<span class="row-ops no-print">' +
            '<b class="rc-add att-row-add" data-r="' + i + '" title="在这一行下面插入一行">＋</b>' +
            '<b class="rc-del att-row-del" data-r="' + i + '" title="删除这一行">✕</b>' +
            '</span>';
        }
        h += '</td>';
      });
      h += '</tr>';
    });
    h += '</tbody></table></div></div></div>';

    /* 底部操作条：左=条文说明，中=上一条/回到得分表/下一条 */
    h += '<div class="clause-foot no-print">' +
      '<div class="cf-left">' +
      '<a class="btn sm primary" id="btnExp2">📖 条文说明</a>' +
      '<span class="cf-tip">查看《标准》第 ' + c.id + ' 条条文说明</span>' +
      '</div>' +
      '<div class="cf-mid">' +
      '<a class="btn sm ghost" id="btnPrev2"' + (idx <= 0 ? ' style="opacity:.4;pointer-events:none"' : '') + '>← 上一条</a>' +
      '<a class="btn sm accent" id="btnBack2" title="回到本章得分表并定位本条">↑ 回到得分表</a>' +
      '<a class="btn sm ghost" id="btnNext2"' + (idx >= __app.ORDER.length - 1 ? ' style="opacity:.4;pointer-events:none"' : '') + '>下一条 →</a>' +
      '</div>' +
      '<div class="cf-right"></div>' +
      '</div>';

    __app.view.innerHTML = h;
    autoSizeAll(__app.view);
    if (__app.SEARCH_STATE.hit && __app.SEARCH_STATE.hit.id === id) __app.focusHit(__app.SEARCH_STATE.hit.kw);
  }

  /* 多行填空自适应高度：内容全部显示、无内滚动条 */
  function autoSize(el) {
    el.style.height = 'auto';
    el.style.height = Math.max(34, el.scrollHeight + 2) + 'px';
  }
  /* 说明框字数胶囊：正常灰、接近上限（≥90%）橙、超限红底白字带 ⚠ */
  function taPill(n, max) {
    var over = max > 0 && n > max;
    var near = !over && max > 0 && n >= Math.ceil(max * 0.9);
    var text;
    if (over) text = '⚠ ' + n + ' / ' + max + ' 字 · 超 ' + (n - max) + ' 字';
    else if (n === max && max > 0) text = n + ' / ' + max + ' 字 · 已满';
    else if (near) text = n + ' / ' + max + ' 字 · 还剩 ' + (max - n) + ' 字';
    else text = n + ' / ' + max + ' 字以内';
    return { over: over, near: near, text: text };
  }
  function taCount(ta) {
    var el = ta.nextElementSibling;
    if (!el || !el.classList || !el.classList.contains('ta-count')) return;
    var max = parseInt(el.getAttribute('data-max') || '0', 10) || 0;
    var n = String(ta.value || '').replace(/\r/g, '').length;
    var r = taPill(n, max);
    var pill = el.querySelector('.ta-pill');
    if (pill) pill.textContent = r.text;
    el.classList.toggle('over', r.over);
    el.classList.toggle('near', r.near);
    el.title = r.over ? ('已输入 ' + n + ' 字，超出要求 ' + (n - max) + ' 字')
      : ('已输入 ' + n + ' 字 / 要求 ' + max + ' 字以内');
  }
  function autoSizeAll(root) {
    (root || document).querySelectorAll('textarea.ta-fill, textarea.big').forEach(autoSize);
    (root || document).querySelectorAll('textarea.big').forEach(taCount);
  }
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.tagName === 'TEXTAREA' && (t.classList.contains('ta-fill') || t.classList.contains('big'))) autoSize(t);
    if (t.tagName === 'TEXTAREA' && t.classList.contains('big')) taCount(t);
    if (t.classList.contains('fill-in')) t.size = Math.max(5, t.value.length + 2);
  });
    return {
      t5211CalcPct: t5211CalcPct, renderClause: renderClause, autoSize: autoSize, taPill: taPill, taCount: taCount, autoSizeAll: autoSizeAll
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
