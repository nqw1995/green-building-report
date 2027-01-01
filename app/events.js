/* 全局点击/输入/变更事件（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppEvents = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  /* 手填自由文本单字段上限与落盘 sanitizeState 共用同一阈值；
     超长输入（典型为误贴整篇文档）立即截断并提示，避免静默丢字或把存档撑大。 */
  function clipFieldInput(t) {
    var max = __app.FREE_TEXT_MAX || 50000;
    var v = String(t && t.value != null ? t.value : '');
    if (v.length > max) {
      v = v.slice(0, max);
      if (t) t.value = v;
      if (typeof __app.toast === 'function') __app.toast('单个字段最多 ' + max + ' 字，超出部分已截断');
    }
    return v;
  }
  /* 7.2.15 混合结构自动填值后，同步页面上的分值芯片高亮与计分提示 */
  function t715RefreshUI(c, st) {
    if (!__app.view || !st) return;
    __app.view.querySelectorAll('.opt-chip[data-i]').forEach(function (el) {
      var ii = +el.dataset.i;
      var cv = (st.s && st.s[ii] != null && st.s[ii] !== '') ? +st.s[ii] : null;
      el.classList.toggle('on', cv != null && cv === +el.dataset.v);
    });
    var hd = __app.view.querySelector('.t715-hint');
    if (hd && typeof __app.t715HintHTML === 'function') hd.outerHTML = __app.t715HintHTML(c, st);
  }
  function openTxView(src, pg) {
    var d = document.createElement('div');
    d.className = 'tx-view';
    var bar = document.createElement('div');
    bar.className = 'tx-view-bar';
    bar.textContent = '原书第 ' + String(pg == null ? '' : pg) + ' 页 · 点击任意处关闭';
    var img = document.createElement('img');
    img.setAttribute('src', String(src || ''));
    img.setAttribute('alt', '原书第 ' + String(pg == null ? '' : pg) + ' 页');
    d.appendChild(bar);
    d.appendChild(img);
    document.body.appendChild(d);
  }
  /* 7.2.4 / 7.2.8：参照值、设计值变化后同步重算出的降低幅度；手填值矛盾时高亮字段 */
  function syncRateFieldValues(fields, text) {
    (fields || []).forEach(function (k) {
      var el = document.querySelector('[data-ek="' + k + '"]');
      if (!el) return;
      if (el.value !== text) el.value = text;
      el.classList.remove('rate-conflict');
      el.removeAttribute('title');
    });
  }
  function markRateConflict(fields, conflict) {
    (fields || []).forEach(function (k) {
      var el = document.querySelector('[data-ek="' + k + '"]');
      if (!el) return;
      if (conflict) {
        el.classList.add('rate-conflict');
        el.setAttribute('title', '按表内参照值/设计值计算应为 ' + conflict.calc +
          '%，当前填写 ' + conflict.stored + '%');
      } else {
        el.classList.remove('rate-conflict');
        el.removeAttribute('title');
      }
    });
  }
  document.addEventListener('click', function (e) {
    var t = e.target;

    /* 7.1.1 不满足汇总条：点击条目定位并闪烁对应单元格 */
    var jump711 = t.closest && t.closest('[data-t711-key]');
    if (jump711) {
      e.preventDefault();
      __app.t711LocateCell(jump711.getAttribute('data-t711-key'));
      return;
    }

    /* 字段来源表筛选：全部 / 原文 / 计算·规范 / 已修改 */
    var provBtn = t.closest && t.closest('[data-prov-filter]');
    if (provBtn) {
      e.preventDefault();
      var pbox = provBtn.closest('.prov');
      var pflt = provBtn.getAttribute('data-prov-filter') || 'all';
      if (pbox) {
        Array.prototype.forEach.call(pbox.querySelectorAll('.prov-fbtn'), function (b) {
          b.classList.toggle('on', b === provBtn);
        });
        Array.prototype.forEach.call(pbox.querySelectorAll('.prov-frow'), function (tr) {
          var grp = tr.getAttribute('data-prov-fgrp') || '';
          var mod = tr.getAttribute('data-prov-fmod') === '1';
          tr.hidden = !(pflt === 'all' || (pflt === 'doc' && grp === 'doc') ||
            (pflt === 'calcstd' && grp === 'calcstd') || (pflt === 'mod' && mod));
        });
      }
      return;
    }

    /* 首页自评等级：手动采用按当前数据计算的等级，不自动覆盖用户选择 */
    var syncGradeBtn = t.closest && t.closest('[data-sync-level]');
    if (syncGradeBtn) {
      e.preventDefault();
      __app.syncDeclaredLevel();
      return;
    }
    /* 深圳绿色专篇：上传建筑说明识别项目概况 / 导出绿色专篇 */
    if (t.closest && t.closest('#btnSzExport')) {
      e.preventDefault();
      __app.exportShenzhen();
      return;
    }
    if (t.closest && t.closest('#btnReviewExport')) {
      e.preventDefault();
      __app.exportReview();
      return;
    }
    var impReportBtn = t.closest && t.closest('#btnImportReport');
    if (impReportBtn) {
      e.preventDefault();
      __app.importReport();
      return;
    }

    /* 建设单位 / 参与单位：加一行、删一行 */
    if (t.closest && (t.closest('[data-mf-add]') || t.closest('[data-mf-del]'))) {
      e.preventDefault();
      var addK = t.closest('[data-mf-add]') ? t.closest('[data-mf-add]').getAttribute('data-mf-add') : '';
      var delK = t.closest('[data-mf-del]') ? t.closest('[data-mf-del]').getAttribute('data-mf-del') : '';
      var key = addK || delK;
      var lines = String(__app.S.project[key] || '').split(/\r?\n/);
      if (!lines.length) lines = [''];
      if (addK) {
        lines.push('');
      } else {
        var ri = parseInt(t.closest('[data-mf-del]').getAttribute('data-mf-ri'), 10) || 0;
        lines.splice(ri, 1);
        if (!lines.length) lines = [''];
      }
      __app.S.project[key] = lines.join('\n');
      __app.save();
      /* 只重绘这一组单位行，不再整页 renderHome（首页含全部统计和表格，开销大） */
      var mbox = document.querySelector('.mf-list[data-mf="' + key + '"]');
      if (mbox) mbox.innerHTML = __app.mfListRowsHTML(key);
      else __app.renderHome();
      /* 加行后把焦点放到新行 */
      if (addK) {
        var box = document.querySelector('.mf-list[data-mf="' + key + '"]');
        var ins = box ? box.querySelectorAll('input') : [];
        if (ins.length) ins[ins.length - 1].focus();
      }
      return;
    }

    /* 控制项批量确认：首页作用全部章节，章节页只作用本章；不改动已选「不达标」的 */
    var bulkBtn = t.closest && t.closest('[data-ctl-all]');
    if (bulkBtn) {
      e.preventDefault();
      var bulkScope = bulkBtn.getAttribute('data-ctl-all') || '*';
      var bulkIds = [];
      __app.CS.forEach(function (c) {
        if (c.type !== 'control') return;
        if (bulkScope !== '*' && c.ch !== bulkScope) return;
        if (__app.ctlVal(c.id) === 'u') bulkIds.push(c.id);
      });
      if (!bulkIds.length) { __app.toast('当前没有待确认的控制项'); return; }
      if (!confirm('将把 ' + bulkIds.length + ' 条待确认控制项全部标记为「达标」。请确认已逐条核对评价结论，继续吗？')) return;
      bulkIds.forEach(function (id) {
        var s = __app.cs(id);
        s.v = 'y';
        delete s.ok;
      });
      __app.save();
      var bulkY = window.scrollY || 0;
      if (__app.CUR.page === 'home') __app.renderHome();
      else if (__app.CUR.page === 'chapter') __app.renderChapter(__app.CUR.code);
      __app.renderTopMid(); __app.renderNav();
      if (bulkY) window.scrollTo(0, bulkY);
      __app.toast('已把 ' + bulkIds.length + ' 条控制项设为达标');
      return;
    }

    /* 数据异常页：重置本机存档。
       主窗口的自动存档在主进程（autosave-v2），只清 localStorage 会在重载后又把同一份坏数据读回来，
       看起来就是点了没反应、反复回到这一页。两边一起清。 */
    if (t.closest && t.closest('#btnResetStore')) {
      e.preventDefault();
      var btnR = t.closest('#btnResetStore');
      var done = function () {
        if (!__app.SHARED_TEMP) { try { localStorage.removeItem(__app.KEY); localStorage.removeItem(__app.KEY_DOCS); } catch (err) { } }
        location.reload();
      };
      try { if (btnR) btnR.textContent = '正在重置…'; } catch (err2) { }
      var pc = (window.GBApi && window.GBApi.autosaveClear) ? window.GBApi.autosaveClear() : null;
      if (pc && pc.then) pc.then(done, done); else done();
      return;
    }

    /* 智能识别（模型可配置） */
    if (t.closest && t.closest('#btnAI')) {
      e.preventDefault();
      __app.aiOpen();
      return;
    }
    if (t.closest && t.closest('#aiSaveBtn')) {
      e.preventDefault();
      var sc = __app.aiReadFields();
      __app.aiCfgSave(sc);
      if (!sc.saveKey) {
        __app.toast('识别设置已保存到本机（未保存 API Key）');
      } else if (sc.key) {
        __app.toast('识别设置已保存到本机（含 API Key）');
      } else if (window.GBApi && window.GBApi.hasSecret) {
        var hs = window.GBApi.hasSecret(sc.base || '');
        if (hs && hs.then) {
          hs.then(function (sr) {
            if (sr && sr.ok && sr.has && sr.match === false) __app.toast('识别设置已保存，但 API 地址已变更，请重新输入 Key 并保存');
            else if (sr && sr.ok && sr.has) __app.toast('识别设置已保存到本机（沿用已保存的 API Key）');
            else __app.toast('识别设置已保存到本机（未保存 API Key）');
          }).catch(function () { __app.toast('识别设置已保存到本机'); });
        } else __app.toast('识别设置已保存到本机');
      } else {
        __app.toast('识别设置已保存到本机');
      }
      return;
    }
    if (t.closest && t.closest('#aiTest')) {
      e.preventDefault();
      var tc = __app.aiReadFields();
      if (tc.engine === 'local') { __app.aiLog('本地规则不需要联网测试。', 'muted'); return; }
      if (!tc.base || !tc.model) { __app.aiLog('先填 API 地址和模型名称。', 'err'); return; }
      if (!(window.GBApi && window.GBApi.aiTest)) { __app.aiLog('当前环境不支持测试连接（仅桌面端可用）。', 'err'); return; }
      __app.aiLog('测试 ' + tc.base + ' …', 'muted');
      var tp = window.GBApi.aiTest(tc);
      if (!tp || !tp.then) { __app.aiLog('× 测试连接调用失败', 'err'); return; }
      tp.then(function (r) {
        if (r && r.ok) __app.aiLog('✓ 连接正常（' + r.ms + ' ms）：' + (r.reply || ''), 'ok');
        else __app.aiLog('× ' + ((r && r.error) || '连接失败'), 'err');
      }).catch(function (e) {
        __app.aiLog('× ' + String((e && e.message) || e || '连接失败'), 'err');
      });
      return;
    }
    if (t.closest && t.closest('#aiRun')) {
      e.preventDefault();
      __app.aiRun();
      return;
    }
    if (t.closest && t.closest('#aiCancel')) {
      e.preventDefault();
      __app.aiCancelRead();
      return;
    }

    /* 互斥型条文：一键只保留最高分那款 */
    var fixE = t.closest && t.closest('#fixExc');
    if (fixE) {
      e.preventDefault();
      var fid = fixE.getAttribute('data-cl'), fst = __app.cs(fid), fcl = __app.BY[fid];
      var bestV = 0, bestI = -1;
      (fst.s || []).forEach(function (v, i) {
        if (v !== '' && v != null && __app.num(v) > bestV) { bestV = __app.num(v); bestI = i; }
      });
      /* 保留下来的分若落在「同款高标准档」行（hid），要挪回款首行 —— 只有款首行参与计分 */
      var headMap = [], bsF = 0;
      if (fcl) {
        __app.stTables(fcl).forEach(function (tb) {
          var hd = __app.tblGroupHeads(tb.r);
          tb.r.forEach(function (row, i) { headMap[bsF + i] = bsF + (hd[i] >= 0 ? hd[i] : i); });
          bsF += tb.r.length;
        });
      }
      var tgtI = (headMap[bestI] != null ? headMap[bestI] : bestI);
      (fst.s || []).forEach(function (v, i) { if (i !== tgtI) fst.s[i] = ''; });
      if (bestI >= 0 && tgtI !== bestI) fst.s[tgtI] = bestV;
      fst.ql = 's'; fst.q = '';        /* 明细已改 → 作废旧的得分表手选值 */
      __app.save(); __app.renderClause(fid);
      __app.toast('已只保留 ' + __app.r1(bestV) + ' 分');
      return;
    }

    var goEl = t.closest('[data-go]');
    if (goEl) { e.preventDefault(); return __app.go(goEl.getAttribute('data-go')); }

    /* 点截图放大 */
    var pgImg = t.closest('.tx-pg img');
    if (pgImg) { e.preventDefault(); return openTxView(pgImg.getAttribute('src'), pgImg.getAttribute('data-pg')); }
    if (t.closest('.tx-view')) {
      e.preventDefault();
      var vv = t.closest('.tx-view');
      vv.parentNode.removeChild(vv);
      return;
    }
    var pick = t.closest('[data-imgpick]');
    if (pick) { e.preventDefault(); return __app.pickImage(+pick.getAttribute('data-imgpick')); }
    var delImg = t.closest('[data-imgdel]');
    if (delImg) {
      e.preventDefault();
      var di = delImg.getAttribute('data-imgdel');
      if (__app.S.scene) delete __app.S.scene['img' + di];
      __app.save(); __app.renderHome(); __app.toast('已删除图片');
      return;
    }

    if (t.closest('#brand')) return __app.go('#/');

    if (__app.CUR.page === 'chapter') {
      var seg = t.closest('.seg-i');
      if (seg) {
        e.stopPropagation();
        var box = seg.closest('[data-ctl]');
        var st0 = __app.cs(box.getAttribute('data-ctl'));
        var vv0 = seg.getAttribute('data-v');
        st0.v = vv0 === 'u' ? '' : vv0;
        var eff0 = (st0.v === 'y' || st0.v === 'n') ? st0.v : 'u';
        __app.save();
        /* 只刷新这一格三态和章节/顶部合计，不再重绘整张条文表 */
        box.querySelectorAll('.seg-i').forEach(function (el) {
          var dv = el.getAttribute('data-v');
          var on = dv === eff0;
          el.className = 'seg-i' + (on ? (dv === 'y' ? ' on-y' : dv === 'n' ? ' on-n' : ' on-u') : '');
          var ii = el.querySelector('i');
          if (ii) ii.textContent = on ? '√' : '□';
        });
        __app.renderTopMid(); __app.refreshChapterMeta();
        return;
      }
      var cb = t.closest('.cbx');
      if (cb && cb.dataset.cl) {
        e.stopPropagation();
        var s = __app.cs(cb.dataset.cl);
        s.ok = !s.ok; __app.save(); return __app.renderChapter(__app.CUR.code);
      }
      var lk = t.closest('[data-clause-link]');
      if (lk) return __app.go('#/c/' + __app.CUR.code + '/' + lk.getAttribute('data-clause-link'));
      return;
    }

    if (__app.CUR.page === 'clause') {
      var id = __app.CUR.id, st = __app.cs(id), c = __app.BY[id];
      if (t.closest('#btnExp') || t.closest('#btnExp2')) return __app.go('#/c/' + c.ch + '/' + id + '/exp');
      if (t.closest('#btnBack2') || t.closest('#btnBack')) {
        __app.FLASH_ID = id;
        return __app.go('#/c/' + c.ch);
      }
      if (t.closest('#btnPrev') || t.closest('#btnPrev2')) {
        var i = __app.ORDER.indexOf(id); if (i > 0) __app.go('#/c/' + __app.BY[__app.ORDER[i - 1]].ch + '/' + __app.ORDER[i - 1]); return;
      }
      if (t.closest('#btnNext') || t.closest('#btnNext2')) {
        var j = __app.ORDER.indexOf(id); if (j < __app.ORDER.length - 1) __app.go('#/c/' + __app.BY[__app.ORDER[j + 1]].ch + '/' + __app.ORDER[j + 1]); return;
      }
      var attAdd = t.closest('.att-row-add');
      if (attAdd) {
        var ai = parseInt(attAdd.getAttribute('data-r'), 10);
        if (isNaN(ai) || ai < 0 || ai >= st.att.length) ai = st.att.length - 1;
        st.att.splice(ai + 1, 0, ['', '', '']);
        var yAttAdd = window.scrollY;
        __app.save(); __app.renderClause(id); window.scrollTo(0, yAttAdd);
        return;
      }
      var attDel = t.closest('.att-row-del');
      if (attDel) {
        if (st.att.length <= 1) return __app.toast('至少保留一行');
        var di = parseInt(attDel.getAttribute('data-r'), 10);
        if (isNaN(di) || di < 0 || di >= st.att.length) return;
        st.att.splice(di, 1);
        var yAttDel = window.scrollY;
        __app.save(); __app.renderClause(id); window.scrollTo(0, yAttDel);
        return;
      }
      var tb724Add = t.closest('.tb724-add');
      if (tb724Add) {
        __app.add724Table(tb724Add.getAttribute('data-pos'));
        return;
      }
      var tb724Del = t.closest('.tb724-del');
      if (tb724Del) {
        if (!window.confirm('确定删除这张 ' + id + ' 楼栋表吗？\n表内已填内容和识别记录会一起删除，删除后 8 秒内可点提示条上的「撤销」恢复。')) return;
        var gid724 = tb724Del.getAttribute('data-gid');
        __app.runUndoable([id], function () { __app.del724Table(gid724); }, '已删除 ' + id + ' 楼栋表', true);
        return;
      }
      var tb728Add = t.closest('.tb728-add');
      if (tb728Add) {
        __app.add728Table();
        return;
      }
      var tb728Del = t.closest('.tb728-del');
      if (tb728Del) {
        if (!window.confirm('确定删除这张 ' + id + ' 楼栋表吗？\n表内已填内容和识别记录会一起删除，删除后 8 秒内可点提示条上的「撤销」恢复。')) return;
        var gid728 = tb728Del.getAttribute('data-gid');
        __app.runUndoable([id], function () { __app.del728Table(gid728); }, '已删除 ' + id + ' 楼栋表', true);
        return;
      }
      var rcAdd = t.closest('.rc-add'), rcDel = t.closest('.rc-del'), tbAdd = t.closest('.tb-add');
      if (rcAdd || rcDel || tbAdd) {
        var y0 = window.scrollY;
        var bi0 = rcAdd ? +rcAdd.getAttribute('data-bi') : (rcDel ? +rcDel.getAttribute('data-bi') : +tbAdd.getAttribute('data-bi'));
        /* 5.1.1 与 5.2.1 共用同一批房间：加行 / 删行同步到另一条，两表行数不会脱节 */
        var linkId = (__app.IA_TABLE[id] && bi0 === 2) ? ((id === '5.1.1') ? '5.2.1' : '5.1.1') : '';
        if (rcAdd) {
          var keyA = rcAdd.getAttribute('data-rk');
          var posA = linkId ? __app.iaRowKeys(id, bi0).indexOf(keyA) : -1;
          var keysBA = linkId ? __app.iaRowKeys(linkId, 2) : [];
          __app.addTbRow(id, bi0, keyA);
          if (linkId) __app.addTbRow(linkId, 2, (posA >= 0 && keysBA[posA]) ? keysBA[posA] : '__last');
        } else if (rcDel) {
          var key0 = rcDel.getAttribute('data-rk'), pos0 = __app.iaRowKeys(id, bi0).indexOf(key0);
          var keysB = linkId ? __app.iaRowKeys(linkId, 2) : [];
          __app.delTbRow(id, bi0, key0);
          if (linkId && pos0 >= 0 && keysB[pos0]) __app.delTbRow(linkId, 2, keysB[pos0]);
        } else {
          __app.addTbRow(id, bi0, '__last');
          if (linkId) __app.addTbRow(linkId, 2, '__last');
        }
        __app.save(); __app.renderClause(id); window.scrollTo(0, y0);
        return;
      }
      var chip = t.closest('.opt-chip');
      if (chip) {
        var ri = +chip.dataset.i, v = +chip.dataset.v, grp = chip.dataset.g;
        /* 同一款多行、分值相同的并列选项（7.2.11 第一款、4.2.8、8.2.1）：
           每行独立勾选，可同时点亮；该款仍只占一个自评得分格，按最高分计一次，
           所以第二个选项不能因为和第一个共用 data-i 就把已有分数 toggle 掉 */
        if (chip.dataset.par === '1' && chip.dataset.r != null) {
          st.ev = st.ev || {};
          var parChips = __app.view.querySelectorAll('.opt-chip[data-g="' + grp + '"][data-par="1"]');
          var wasOn = chip.classList.contains('on'), anyOn = false;
          parChips.forEach(function (el) {
            var nowOn = (el === chip) ? !wasOn : el.classList.contains('on');
            el.classList.toggle('on', nowOn);
            var pk = 'mpick_' + el.dataset.r;
            if (nowOn) { st.ev[pk] = 1; anyOn = true; }
            else delete st.ev[pk];
          });
          st.s[ri] = anyOn ? v : '';
          st.ql = 's';                    /* 明细后改 → 以明细为准 */
          st.q = '';                      /* 清掉之前得分表手选的旧值，避免「手选 X 分」的过期提示 */
          var pbox = __app.view.querySelector('.score-sel[data-i="' + ri + '"], .score-num[data-i="' + ri + '"]');
          if (pbox) pbox.value = anyOn ? String(v) : '';
          __app.save();
          __app.refreshTot();
          var ppl = document.getElementById('clausePill');
          if (ppl) ppl.textContent = '本条自评得分 ' + __app.clauseAuto(id) + ' / ' + __app.clauseCap(c);
          __app.renderTopMid();
          return;
        }
        var cval = __app.num(st.s[ri]);
        var setV = (cval === v) ? '' : v;
        // 同一"款"内互斥（档位才互斥；并列措施可同时勾选，如 5.2.8 公建三项）
        if (setV !== '' && chip.dataset.par !== '1') {
          if (__app.clauseExclusive(c) && __app.stTables(c).length === 1) {
            __app.view.querySelectorAll('.score-sel, .score-num').forEach(function (el) {
              var oi = +el.dataset.i;
              if (oi !== ri) { el.value = ''; st.s[oi] = ''; }
            });
            __app.view.querySelectorAll('.opt-chip[data-g]').forEach(function (el) {
              if (el !== chip) el.classList.remove('on');
            });
          } else {
            __app.view.querySelectorAll('.score-sel[data-g="' + grp + '"]').forEach(function (el) {
              var oi = +el.dataset.i;
              if (oi !== ri) { el.value = ''; st.s[oi] = ''; }
            });
            __app.view.querySelectorAll('.opt-chip[data-g="' + grp + '"]').forEach(function (el) {
              if (el !== chip) el.classList.remove('on');   /* 同一款内其它档位取消点亮 */
            });
          }
        }
        st.s[ri] = setV;
        st.ql = 's';                    /* 明细后改 → 以明细为准 */
        st.q = '';                      /* 清掉之前得分表手选的旧值，避免「手选 X 分」的过期提示 */
        if (id === '7.2.15') {
          /* 混合结构：改混凝土/钢结构表 → 同步混合表两部分并取平均；改混合表任一部分 → 重算合计 */
          var ps715c = __app.t715PartSums(c, st);
          if (ps715c) {
            if (ri === ps715c.off || ri === ps715c.off + 1) __app.t715SyncMix(c, st, 'mix');
            else if (ri < ps715c.off && __app.t715On(st.ev, 2)) __app.t715SyncMix(c, st);
          }
        }
        var box = __app.view.querySelector('.score-sel[data-i="' + ri + '"], .score-num[data-i="' + ri + '"]');
        if (box) box.value = (setV === '' ? '' : String(setV));
        chip.classList.toggle('on', setV !== '');
        __app.save();
        __app.refreshTot();
        var pl = document.getElementById('clausePill');
        if (pl) pl.textContent = '本条自评得分 ' + __app.clauseAuto(id) + ' / ' + __app.clauseCap(c);
        if (id === '7.2.15') { __app.syncClauseScoreUI('7.2.15'); t715RefreshUI(c, st); }
        __app.renderTopMid();
        return;
      }
      var pcEl = t.closest('.pc-opt');
      if (pcEl) {
        var pcKey = pcEl.getAttribute('data-pc'), pcGrp = pcEl.getAttribute('data-pcg');
        var pcId = pcEl.getAttribute('data-pc-id'), pcRow = pcEl.getAttribute('data-pc-row');
        var pcIdx = pcEl.getAttribute('data-pc-idx');
        st.ev = st.ev || {};
        var wasOn = !!st.ev[pcKey];
        if (pcId && pcRow && pcIdx != null && typeof __app.preCondSet === 'function') {
          /* 同时写入 pc_* 与模板导出用的 mc*，并清掉同组旧键，保证界面与 Word 完全同步 */
          __app.preCondSet(pcId, st, pcRow, wasOn ? null : parseInt(pcIdx, 10));
        } else {
          Object.keys(st.ev).forEach(function (kk) { if (kk.indexOf('pc_' + pcGrp + '_') === 0) delete st.ev[kk]; });
          if (!wasOn) st.ev[pcKey] = true;
        }
        __app.save();
        __app.view.querySelectorAll('.pc-opt[data-pcg="' + pcGrp + '"]').forEach(function (el) {
          var onNow = !!st.ev[el.getAttribute('data-pc')];
          el.classList.toggle('on', onNow);
          var ii = el.querySelector('i'); if (ii) ii.textContent = onNow ? '√' : '□';
        });
        return;
      }
      var optEl = t.closest('.opt-i');
      if (optEl) {
        var ok2 = optEl.getAttribute('data-opts');
        st.ev = st.ev || {};
        var wasOn = !!st.ev[ok2];
        var grp2 = optEl.parentNode;
        var sg2 = optEl.getAttribute('data-sgl');
        var og2 = grp2 && grp2.getAttribute ? grp2.getAttribute('data-og') : '';
        var clearOne = function (el) {
          var k3 = el.getAttribute('data-opts');
          if (!k3) return;
          var changed3 = false;
          if (st.ev[k3]) { delete st.ev[k3]; changed3 = true; }
          /* 「其他…」选项后带手填输入（如 8.1.6 的 o3_0_t）：取消该项时一并清掉，
             否则空勾选但残留文字仍会被导出成「其他…：xxx」 */
          var tk3 = k3 + '_t';
          if (Object.prototype.hasOwnProperty.call(st.ev, tk3) && st.ev[tk3]) { delete st.ev[tk3]; changed3 = true; }
          var tEl3 = __app.view.querySelector('[data-ek="' + tk3 + '"]');
          if (tEl3 && tEl3.value) { tEl3.value = ''; changed3 = true; }
          if (!changed3) return;
          el.classList.remove('on');
          var i3 = el.querySelector('i'); if (i3) i3.textContent = '□';
        };
        if (!wasOn) {
          if (sg2) {
            /* 显式互斥组：同一组键在整条条文视图内只能亮一个（可跨模板块） */
            __app.view.querySelectorAll('.opt-i[data-sgl="' + sg2 + '"]').forEach(function (el) {
              if (el !== optEl) clearOne(el);
            });
          } else if (grp2 && grp2.querySelectorAll) {
            var isSingle = !!(grp2.getAttribute && grp2.getAttribute('data-single') === '1');
            var isExcl = optEl.getAttribute('data-excl') === '1';
            if (isSingle || isExcl) {
              /* 单选组（是/否、所在地…）或勾了排他项「以上皆无」：
                 组内其他全部取消；连续拆块的同题干（data-og）跨块一并清掉前面的勾选 */
              var clearScope = (isExcl && og2)
                ? __app.view.querySelectorAll('.ev-opts[data-og="' + og2 + '"] .opt-i')
                : grp2.querySelectorAll('.opt-i');
              clearScope.forEach(function (el) { if (el !== optEl) clearOne(el); });
            } else {
              /* 多选组勾普通项：把同题干各块里的「以上皆无」取消 */
              var exclScope = og2
                ? __app.view.querySelectorAll('.ev-opts[data-og="' + og2 + '"] .opt-i[data-excl="1"]')
                : grp2.querySelectorAll('.opt-i[data-excl="1"]');
              exclScope.forEach(clearOne);
            }
          }
        }
        if (wasOn) delete st.ev[ok2]; else st.ev[ok2] = true;
        optEl.classList.toggle('on', !!st.ev[ok2]);
        var oi = optEl.querySelector('i');
        if (oi) oi.textContent = st.ev[ok2] ? '√' : '□';
        __app.save();
        if (__app.CUR.id === '7.1.1') {
          var trW = optEl.closest('tr'), mkW = ok2.match(/^t4_(\d+)_/);
          if (trW && mkW) __app.t711MarkRow(trW, st, +mkW[1]);
        }
        /* 勾选后按「满足 N 项」规则自动给分，并刷新本条 */
        if (__app.CUR.id && __app.autoFillByChecks(__app.BY[__app.CUR.id])) {
          var sy0 = window.scrollY;
          __app.renderClause(__app.CUR.id);
          window.scrollTo(0, sy0);
        }
        return;
      }
      var seg2 = t.closest('.seg-i');
      if (seg2) {
        var box3 = seg2.closest('[data-ctl]');
        var vv3 = seg2.getAttribute('data-v');
        st.v = vv3 === 'u' ? '' : vv3;
        var eff3 = (st.v === 'y' || st.v === 'n') ? st.v : 'u';
        __app.save();
        box3.querySelectorAll('.seg-i').forEach(function (el) {
          var dv = el.getAttribute('data-v');
          var on = dv === eff3;
          el.className = 'seg-i' + (on ? (dv === 'y' ? ' on-y' : dv === 'n' ? ' on-n' : ' on-u') : '');
          var ii = el.querySelector('i');
          if (ii) ii.textContent = on ? '√' : '□';
        });
        __app.renderTopMid(); return;
      }
      var box528 = t.closest('.bt528');
      if (box528) {
        /* 5.2.8 特殊情况：宿舍按公建立项、按住宅评价，评价类别由用户直接勾选；
           住宅建筑与公共建筑不再互斥，可单独选一项，也可两项都选（至少保留一项）。 */
        var bt528 = box528.getAttribute('data-bt') === 'p' ? 'p' : 'r';
        var tp528 = String((__app.S && __app.S.project && __app.S.project.type) || '');
        var onR528 = __app.bt528On(st.btPick, 'r', tp528);
        var onP528 = __app.bt528On(st.btPick, 'p', tp528);
        var nR528 = bt528 === 'r' ? !onR528 : onR528;
        var nP528 = bt528 === 'p' ? !onP528 : onP528;
        if (!nR528 && !nP528) {
          __app.toast('5.2.8 住宅建筑与公共建筑至少保留一项');
          return;
        }
        st.btPick = (nR528 && nP528) ? 'rp' : (nR528 ? 'r' : 'p');
        st.ql = 's'; st.q = '';
        __app.save();
        var sy528 = window.scrollY;
        if (__app.renderClauseIfCurrent('5.2.8')) window.scrollTo(0, sy528);
        return;
      }
      var box2 = t.closest('.cbx');
      if (box2) {
        var k = box2.dataset.k;
        if (k === 'ok') {
          st.ok = !st.ok; box2.classList.toggle('on', st.ok); __app.save(); __app.renderTopMid(); return;
        }
        if (k === 'mt') {
          st.mt = st.mt || {};
          var mi = parseInt(box2.dataset.i, 10) || 0;
          var mon = !st.mt[mi];
          /* 模板每一行证明材料都有自己的复选框，按行独立勾选 */
          st.mt[mi] = mon;
          box2.classList.toggle('on', mon);
          __app.save(); return;
        }
        if (k === 'bt715') {
          st.ev = st.ev || {};
          var idx715 = +box2.dataset.i || 0;
          var key715 = 'bt715_' + idx715;
          var legacy715 = __app.T715_LEGACY[idx715] || '';
          var next715 = !__app.t715On(st.ev, idx715);
          if (legacy715) delete st.ev[legacy715];
          st.ev[key715] = next715;
          /* 勾选混合结构：自动把混凝土结构部分 / 钢结构部分得分填入混合结构表并取平均值 */
          if (idx715 === 2 && next715) __app.t715SyncMix(c, st);
          box2.classList.toggle('on', next715);
          /* 结构类型勾选属于得分明细的修改：作废旧的得分表手选值，并立即重绘本条让分值/提示同步 */
          st.ql = 's'; st.q = '';
          __app.save();
          var sy715 = window.scrollY;
          if (__app.renderClauseIfCurrent('7.2.15')) window.scrollTo(0, sy715);
          return;
        }
      }
      return;
    }

    if (__app.CUR.page === 'exp') {
      var idx = __app.ORDER.indexOf(__app.CUR.id);
    }
  });

  document.addEventListener('input', function (e) {
    var t = e.target;

    if (t.dataset && t.dataset.mfK) {
      /* 多行列表：把同一组的输入框按顺序收集成换行文本 */
      var bk = t.dataset.mfK;
      var box2 = document.querySelector('.mf-list[data-mf="' + bk + '"]');
      var vals = box2 ? [].map.call(box2.querySelectorAll('input'), function (x) { return clipFieldInput(x); }) : [clipFieldInput(t)];
      __app.S.project[bk] = vals.join('\n'); __app.save();
      return;
    }
    if (t.dataset && t.dataset.sz) {
      __app.szZ()[t.dataset.sz] = clipFieldInput(t); __app.save();
      return;
    }
    if (t.dataset && t.dataset.rv) {
      __app.rvZ()[t.dataset.rv] = clipFieldInput(t); __app.save();
      return;
    }
    if (t.dataset && t.dataset.p !== undefined) {
      __app.S.project[t.dataset.p] = clipFieldInput(t); __app.save();
      if (t.dataset.p === 'level') __app.refreshGradeHint();
      /* 建筑类型会影响住宅/公建条文的计分与显示，改完即时重算当前页并保持原滚动位置与焦点 */
      if (t.dataset.p === 'type') {
        var syType = window.scrollY || window.pageYOffset || 0;
        __app.renderTopMid(); __app.route();
        if (syType) window.scrollTo(0, syType);
        var selType = document.querySelector('[data-p="type"]');
        if (selType && selType.focus) { try { selType.focus({ preventScroll: true }); } catch (e2) { } }
      }
      return;
    }

    if (t.dataset && t.dataset.scene) {
      __app.S.scene = __app.S.scene || {};
      __app.S.scene[t.dataset.scene] = clipFieldInput(t);
      __app.save(); return;
    }

    if (t.dataset && t.dataset.tk) {
      var kp = t.dataset.tk.split('.');
      __app.S.tech = __app.S.tech || {};
      __app.S.tech[kp[0]] = __app.S.tech[kp[0]] || {};
      __app.S.tech[kp[0]][kp[1]] = clipFieldInput(t);
      __app.save(); return;
    }

    if (__app.CUR.page !== 'clause') return;
    var id = __app.CUR.id, st = __app.cs(id), c = __app.BY[id];

    if (t.classList && t.classList.contains('score-num')) {
      var cn = __app.BY[__app.CUR.id], sn = cn ? __app.cs(__app.CUR.id) : null;
      if (cn && sn) {
        var lo = parseFloat(t.dataset.min) || 0, hi = parseFloat(t.dataset.max) || 0;
        var normVal = __app.normNumText ? __app.normNumText(t.value) : t.value;
        var rawv = normVal.replace(/[^\d.]/g, '');
        if (rawv !== t.value) t.value = rawv;
        var vn = rawv === '' ? '' : Math.min(Math.max(Math.round(__app.num(rawv)), lo), hi);
        var gapN = parseFloat(t.dataset.gap) || 0;
        if (gapN && vn !== '' && vn > 0 && vn < gapN) vn = 0;   /* 未达起步档（如 9.2.7 不足 10%）按 0 分 */
        if (rawv !== '' && __app.num(rawv) !== vn) t.value = vn;
        sn.s[+t.dataset.i] = vn;
        sn.ql = 's'; sn.q = '';
        /* 区间款也属互斥（7.2.9 达到 10% 或不足 10%，二选一） */
        if (vn !== '' && __app.clauseExclusive(cn)) {
          __app.view.querySelectorAll('.score-sel, .score-num').forEach(function (el) {
            if (+el.dataset.i !== +t.dataset.i) { el.value = ''; sn.s[+el.dataset.i] = ''; }
          });
          __app.view.querySelectorAll('.opt-chip[data-g]').forEach(function (el) {
            if (+el.dataset.i !== +t.dataset.i) el.classList.remove('on');
          });
        }
        __app.save(); __app.refreshTot(); __app.renderTopMid();
        var pln = document.getElementById('clausePill');
        if (pln) pln.textContent = '本条自评得分 ' + __app.clauseAuto(__app.CUR.id) + ' / ' + __app.clauseCap(cn);
      }
      return;
    }
    if (t.classList.contains('fill') || t.classList.contains('fill-in') ||
      t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') {
      var key = t.dataset.ek;
      if (key) {
        st.ev = st.ev || {};
        st.ev[key] = clipFieldInput(t);
        if (id === '5.2.1') {
          var m521 = key.match(/^t2_([^_]+)_(\d+)_1$/);
          if (m521 && (+m521[2] % 2 === 1)) __app.iaCheck521Row(m521[1]);
        }
        if (id === '7.2.6') {
          if (/^t(?:6|13)_[^_]+_6_1$/.test(key)) (st.auto726 = st.auto726 || {})[key] = 0;
          __app.t726Recalc(st.ev, true); __app.t726Score(st.ev); __app.t726SyncScoreUI();
        }
        if (id === '7.2.4') {
          var m724k = key.match(/^(?:t3_|g724_([A-Za-z0-9]+)_)(3_2_2|2_2_1|2_3_1)$/);
          if (m724k) {
            var gid724 = m724k[1] || 'main', k724 = m724k[2];
            if (k724 === '3_2_2') {
              /* 手改降低幅度：保留人工值，但与表内参照值/设计值矛盾时高亮提示 */
              markRateConflict(__app.t724RateFields(gid724), __app.t724RateConflict(st, gid724));
            } else {
              /* 改参照值/设计值：按当前总负荷两格重算降幅，覆盖旧降幅避免沿用旧得分/旧导出 */
              var sr724 = __app.t724SetRateFromPair(st, gid724);
              syncRateFieldValues(sr724 && sr724.fields, sr724 ? sr724.text : '');
            }
            __app.t724RescoreLoad(st);
            __app.syncClauseScoreUI('7.2.4');
          }
        }
        if (id === '7.2.8') {
          var m728k = key.match(/^(?:(m1_0|t2_3_3_1|t2_2_2_1|t2_2_3_1)|g728_([A-Za-z0-9]+)_(pct|3_3_1|2_2_1|2_3_1))$/);
          if (m728k) {
            var gid728 = m728k[2] || 'main';
            var k728 = m728k[1] || m728k[3];
            var isPct728 = (k728 === 'm1_0' || k728 === 'pct');
            var isRate728 = (k728 === 't2_3_3_1' || k728 === '3_3_1');
            if (isPct728 || isRate728) {
              /* 主表降低幅度同时存在于顶部模板段落 m1_0 和表内 t2_3_3_1，追加表同理；
                 两边同步保存，避免计分仍读旧字段或导出文字与表格不一致 */
              var twin728 = isPct728 ? (__app.t728Prefix(gid728) + '3_3_1') : __app.t728PctKey(gid728);
              st.ev[twin728] = t.value;
              var twinEl728 = __app.view.querySelector('[data-ek="' + twin728 + '"]');
              if (twinEl728 && twinEl728 !== t) twinEl728.value = t.value;
              markRateConflict(__app.t728RateFields(gid728), __app.t728RateConflict(st, gid728));
            } else {
              /* 改总能耗的参照值/设计值：重算降幅并同步顶部段落和表内末行两处字段 */
              var sr728 = __app.t728SetRateFromPair(st, gid728);
              syncRateFieldValues(sr728 && sr728.fields, sr728 ? sr728.text : '');
            }
            __app.t728Rescore(st);
            __app.syncClauseScoreUI('7.2.8');
          }
        }
        if (id === '5.2.11') {
          if (key === 'm1_0' || key === 'm2_0') {
            var pct5211v = __app.t5211CalcPct(st.ev);
            st.ev.m2_1 = pct5211v;
            var pctEl5211 = __app.view.querySelector('[data-ek="m2_1"]');
            if (pctEl5211) pctEl5211.value = pct5211v;
          }
        }
        if (id === '7.1.1') {
          var m711w = key.match(/^t4_(\d+)_/);
          var tr711w = t.closest('tr');
          if (m711w && tr711w) __app.t711MarkRow(tr711w, st, +m711w[1]);
        }
        if (t.classList.contains('ev-sel-811')) t.classList.toggle('is-ph', !t.value);
        __app.save();
      }
      return;
    }
    if (t.dataset.k === 'att') {
      var r = +t.dataset.r, cc = +t.dataset.c;
      st.att[r] = st.att[r] || ['', '', ''];
      st.att[r][cc] = clipFieldInput(t);
      __app.save();
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;

    /* 深圳绿色专篇补充字段（下拉选择）：change 事件不走 input 分支 */
    if (t.dataset && t.dataset.sz) {
      __app.szZ()[t.dataset.sz] = t.value; __app.save();
      return;
    }
    if (t.dataset && t.dataset.rv) {
      __app.rvZ()[t.dataset.rv] = t.value; __app.save();
      return;
    }

    /* 8.1.1 气候区下拉切换后同步占位样式；其余下拉在 input 分支已按值写入并保存 */
    if (t.classList && t.classList.contains('ev-sel-811')) t.classList.toggle('is-ph', !t.value);

    /* 7.2.4 / 7.2.8：手填降低幅度与参照值/设计值矛盾时明确提示 */
    if (t.dataset && t.dataset.ek && __app.CUR && (__app.CUR.id === '7.2.4' || __app.CUR.id === '7.2.8')) {
      var cidR = __app.CUR.id, ckR = t.dataset.ek, gidR = '', isRateR = false;
      if (cidR === '7.2.4') {
        var mm724 = ckR.match(/^(?:t3_|g724_([A-Za-z0-9]+)_)3_2_2$/);
        if (mm724) { gidR = mm724[1] || 'main'; isRateR = true; }
      } else {
        var mm728 = ckR.match(/^(?:m1_0|t2_3_3_1|g728_([A-Za-z0-9]+)_(?:pct|3_3_1))$/);
        if (mm728) { gidR = mm728[1] || 'main'; isRateR = true; }
      }
      if (isRateR) {
        var stR = __app.S && __app.S.c && __app.S.c[cidR];
        var cfR = cidR === '7.2.4' ? __app.t724RateConflict(stR, gidR) : __app.t728RateConflict(stR, gidR);
        var fieldsR = cidR === '7.2.4' ? __app.t724RateFields(gidR) : __app.t728RateFields(gidR);
        markRateConflict(fieldsR, cfR);
        if (cfR) {
          __app.toast(cidR + ' 降低幅度与参照值/设计值不一致：按表内数据应为 ' +
            cfR.calc + '%，当前填写 ' + cfR.stored + '%');
        }
      }
    }

    /* 智能识别：切换引擎时带出预设地址/模型 */
    if (t && t.id === 'aiEngine') {
      var pr = __app.AI_PRESETS[t.value] || {};
      var base = document.getElementById('aiBase'), model = document.getElementById('aiModel');
      if (pr.base && base) base.value = pr.base;
      if (pr.model && model) model.value = pr.model;
      __app.aiSyncFields();
      if (__app.aiRefreshSecretHint) __app.aiRefreshSecretHint(base ? base.value : '');
      return;
    }
    if (t && t.id === 'aiVision') { __app.aiSyncFields(); return; }
    if (t && t.id === 'aiExcelAll') {
      var mr = document.getElementById('aiMaxRows'), mc = document.getElementById('aiMaxCols');
      if (mr) mr.value = t.checked ? '20000' : '3000';
      if (mc) mc.value = t.checked ? '500' : '120';
      return;
    }

    /* 款级得分（下拉选择）：写入 st.s */
    if (t.classList && t.classList.contains('score-sel')) {
      var cx = __app.BY[__app.CUR.id], sx = cx ? __app.cs(__app.CUR.id) : null;
      if (cx && sx && sx.s) {
        var curI = +t.dataset.i;
        sx.s[curI] = t.value === '' ? '' : __app.num(t.value);
        sx.ql = 's';                   /* 明细后改 → 以明细为准 */
        sx.q = '';                     /* 清掉得分表手选旧值 */
        if (__app.CUR.id === '7.2.15') {
          /* 混合结构：改混凝土/钢结构表 → 同步混合表两部分并取平均；改混合表任一部分 → 重算合计 */
          var ps715s = __app.t715PartSums(cx, sx);
          if (ps715s) {
            if (curI === ps715s.off || curI === ps715s.off + 1) __app.t715SyncMix(cx, sx, 'mix');
            else if (curI < ps715s.off && __app.t715On(sx.ev, 2)) __app.t715SyncMix(cx, sx);
          }
        }
        /* 同步当前款左侧分值芯片高亮状态 */
        var nvSel = sx.s[curI];
        __app.view.querySelectorAll('.opt-chip[data-i="' + curI + '"]').forEach(function (el) {
          el.classList.toggle('on', nvSel !== '' && __app.num(nvSel) === __app.num(el.dataset.v));
        });
        /* 互斥型条文（如 5.2.11 四档取一）：填一款自动清掉其他款 */
        if (t.value !== '' && __app.clauseExclusive(cx)) {
          __app.view.querySelectorAll('.score-sel, .score-num').forEach(function (el) {
            var oi = +el.dataset.i;
            if (oi !== curI) { el.value = ''; sx.s[oi] = ''; }
          });
          __app.view.querySelectorAll('.opt-chip[data-g]').forEach(function (el) {
            if (+el.dataset.i !== curI) el.classList.remove('on');
          });
        }
        __app.save(); __app.refreshTot(); __app.renderTopMid();
        var pv = document.getElementById('clausePill');
        if (pv) pv.textContent = '本条自评得分 ' + __app.clauseAuto(__app.CUR.id) + ' / ' + __app.clauseCap(cx);
        if (__app.CUR.id === '7.2.15') { __app.syncClauseScoreUI('7.2.15'); t715RefreshUI(cx, sx); }
      }
      return;
    }
    /* 章节得分表合计（下拉选择）：写入 st.q */
    if (t.classList && t.classList.contains('row-sel')) {
      var cid = t.dataset.cl, cy = __app.BY[cid], sy = cy ? __app.cs(cid) : null;
      if (sy) {
        sy.q = t.value === '' ? '' : __app.num(t.value);
        sy.ql = sy.q === '' ? '' : 'q';       /* 得分表后改 → 以手选值为准；和明细不一致时这一格标黄 */
        __app.save(); __app.renderTopMid(); __app.refreshChapterMeta();
        var qtd = document.querySelector('td[data-qtd="' + cid + '"]');
        if (qtd) {
          /* 立刻按新值刷新回显 / 标黄 / auto 底纹 / 悬停提示，不等整页重渲染 */
          var stSel = __app.rowSelState(cy);
          if (stSel.curSel !== '' && !Array.prototype.some.call(t.options || [], function (o) { return o.value === stSel.curSel; })) {
            var opt = document.createElement('option');
            opt.value = stSel.curSel;
            opt.textContent = stSel.curSel;
            t.appendChild(opt);
          }
          t.value = stSel.curSel;
          qtd.classList.toggle('q-noself', __app.qWarnFromState(stSel));
          t.classList.toggle('auto', (!stSel.useQ && stSel.autoV != null));
          t.setAttribute('title', __app.rowSelTitle(cy, stSel));
        }
      }
      return;
    }
    });
    return {
      openTxView: openTxView
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
