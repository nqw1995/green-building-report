/* GB/T 50878-2013 工业自评估：实际提交材料行操作与汇总（不直接依赖全局闭包，由 ind-app 注入） */
(function (root) {
  'use strict';
  root.GBIndMaterials = function (deps) {
    deps = deps || {};
    var esc = deps.esc || function (s) { return String(s == null ? '' : s); };
    var S = deps.getState;
    var cs = deps.cs;
    var BY = deps.getBy;
    var BASIC_LIST = deps.getBasicList || [];
    var BASIC_RANGE = deps.getBasicRange || '';
    var ORDER = deps.getOrder || [];
    var toast = deps.toast || function () { };
    var showExportDone = deps.showExportDone || function () { };

    /* 实际提交材料：按行编辑，支持与 50378 一样增减行、每行序号可修改；
       状态主体仍存 att 按行分隔文本，序号与自定义行数存可选 attNos / attCount，兼容旧 .gbr 与 Word 回读 */
    function attLines(v) { return String(v == null ? '' : v).replace(/\r/g, '').split('\n'); }
    function attGet(v, i) { return attLines(v)[i] || ''; }
    function attSet(v, i, val, minRows) {
      var a = attLines(v);
      while (a.length <= i) a.push('');
      a[i] = String(val == null ? '' : val).replace(/[\r\n]+/g, ' ');
      /* 保留末尾空行占位，避免“新增空行→在首行填内容”后 att 行数与界面行数/attNos 失配 */
      var keep = Math.max(a.length, parseInt(minRows, 10) || 0);
      while (a.length < keep) a.push('');
      return a.join('\n');
    }
    function attEffectiveNo(obj, i) {
      var arr = obj && Array.isArray(obj.attNos) ? obj.attNos : null;
      var v = arr && arr[i] != null ? String(arr[i]).replace(/[\r\n]+/g, ' ').trim() : '';
      return v || String(i + 1);
    }
    function attMaterializeNos(obj, n) {
      if (!obj) return;
      if (!Array.isArray(obj.attNos)) obj.attNos = [];
      for (var i = 0; i < n; i++) {
        var cur = obj.attNos[i] != null ? String(obj.attNos[i]).replace(/[\r\n]+/g, ' ').trim() : '';
        obj.attNos[i] = cur || String(i + 1);
      }
      obj.attNos.length = n;
    }
    function attRowCount(obj, defRows, v) {
      var n = obj && parseInt(obj.attCount, 10);
      if (!(n > 0)) n = parseInt(defRows, 10) || 1;
      var lines = attLines(v == null ? (obj && obj.att) : v).length;
      var ar = obj && Array.isArray(obj.attNos) ? obj.attNos.length : 0;
      return Math.max(1, n, lines, ar);
    }
    function attExplicitRowCount(obj) {
      if (!obj) return 0;
      var n = parseInt(obj.attCount, 10) || 0;
      var ar = Array.isArray(obj.attNos) ? obj.attNos.length : 0;
      return Math.max(n, ar);
    }
    function attControlTarget(el) {
      if (el.getAttribute('data-basic') === '1') {
        if (!S().basic) S().basic = { ev: '', att: '' };
        return { obj: S().basic, defRows: (BASIC_LIST[0] && BASIC_LIST[0].attRows) || 13 };
      }
      var cid = el.getAttribute('data-cid') || '';
      var c = BY[cid];
      if (!c) return null;
      return { obj: cs(cid, true), defRows: c.attRows || 1 };
    }
    function attRowsHtml(cid, v, rows, isBasic, obj) {
      rows = attRowCount(obj, rows, v);
      var scopeAttr = isBasic ? ' data-basic="1"' : ' data-cid="' + esc(cid) + '"';
      var h = '<div class="scroll-x"><table class="tbl ev-tbl ind-att-tbl">' +
        '<colgroup><col style="width:88px"><col></colgroup>' +
        '<thead><tr><th>序号</th><th>实际提交材料</th></tr></thead>' +
        '<tbody class="ind-att-list">';
      for (var i = 0; i < rows; i++) {
        h += '<tr data-rk="att' + i + '">' +
          '<td class="ind-att-no-cell"><input type="text" class="fill-in ind-att-no-in" maxlength="12" title="序号可修改" aria-label="序号" value="' + esc(attEffectiveNo(obj, i)) + '" ' +
          (isBasic ? 'data-b="attno" data-bno="' + i + '"' : 'data-c="' + esc(cid) + '" data-k="attno" data-attno="' + i + '"') + '></td>' +
          '<td class="ind-att-cell"><input type="text" class="fill-in ind-att-in" ' +
          (isBasic ? 'data-b="att" data-batt="' + i + '"' : 'data-c="' + esc(cid) + '" data-k="att" data-att="' + i + '"') +
          ' value="' + esc(attGet(v, i)) + '" placeholder="点击填写材料全称及查阅路径（图纸注明图名、图号）">' +
          '<span class="row-ops no-print">' +
          '<b class="rc-add ind-att-add"' + scopeAttr + ' data-row="' + i + '" title="在这一行下面插入一行">＋</b>' +
          '<b class="rc-del ind-att-del"' + scopeAttr + ' data-row="' + i + '" title="删除这一行">✕</b>' +
          '</span></td></tr>';
      }
      return h + '</tbody></table></div>';
    }
    function attMetaPresent(o) {
      if (!o || typeof o !== 'object') return false;
      if (parseInt(o.attCount, 10) > 0) return true;
      return Array.isArray(o.attNos) && o.attNos.length > 0;
    }
    /* 实际提交材料汇总表：工业规范没有“勾选证明材料”，按条文汇总已填写的“实际提交材料” */
    function collectMaterialsInd() {
      var st = S(), rows = [], attCount = 0;
      function pushRow(id, title, obj) {
        obj = obj || {};
        var lines = attLines(obj.att), out = [];
        for (var i = 0; i < lines.length; i++) {
          var s = String(lines[i] || '').trim();
          if (!s) continue;
          out.push(attEffectiveNo(obj, i) + ' ' + s);
        }
        if (!out.length) return;
        attCount += out.length;
        rows.push({
          id: id, title: title, materials: '',
          attachments: out.join('\n')
        });
      }
      var b = st.basic || {};
      pushRow(BASIC_RANGE, '基本规定', b);
      ORDER.forEach(function (id) {
        var c = BY[id], o = (st.c && st.c[id]) || {};
        if (!c || c.type === 'basic') return;
        pushRow(id, c.title || '', o);
      });
      return { rows: rows, attCount: attCount };
    }
    function exportMaterialsInd() {
      if (!(window.GBApi && window.GBApi.exportIndMaterials)) { toast('导出实际提交材料汇总表需在桌面版中使用'); return; }
      var g = collectMaterialsInd();
      if (!g.rows.length) { toast('尚未填写“实际提交材料”，暂无可汇总内容'); return; }
      var st = S(), projName = String((st.project && st.project.name) || '').trim();
      var fileName = projName ? (projName + '-实际提交材料汇总表') : '实际提交材料汇总表';
      toast('正在生成实际提交材料汇总表…');
      window.GBApi.exportIndMaterials({
        fileName: fileName,
        data: {
          stdId: 'gb50878-2013',
          projectName: projName || '未命名项目',
          generatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
          matCount: 0, attCount: g.attCount, rows: g.rows
        }
      }).then(function (r) {
        if (r && r.ok) { showExportDone(r.path, r.dir || ''); return; }
        if (r && r.canceled) return;
        toast('导出失败：' + ((r && r.error) || '未知错误'));
      }).catch(function (e) { toast('导出失败：' + ((e && e.message) || e)); });
    }

    return {
      attLines: attLines, attGet: attGet, attSet: attSet,
      attEffectiveNo: attEffectiveNo, attMaterializeNos: attMaterializeNos,
      attRowCount: attRowCount, attExplicitRowCount: attExplicitRowCount,
      attControlTarget: attControlTarget, attRowsHtml: attRowsHtml,
      attMetaPresent: attMetaPresent,
      collectMaterialsInd: collectMaterialsInd, exportMaterialsInd: exportMaterialsInd
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GBIndMaterials;
})(typeof window !== 'undefined' ? window : globalThis);