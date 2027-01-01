/* 退出确认与界面记忆（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppExit = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  function flushOk(r) { return r === true || !!(r && r.ok === true); }
  function flushFailText(r) {
    if (r && r.timeout) return '本机自动存档写入超时';
    return '本机自动存档失败：' + ((r && r.error) || '写盘未确认');
  }
  function flushCatchText(e) { return '本机自动存档失败：' + String((e && e.message) || e || '写盘未确认'); }
  function uiWhereText() {
    var p = __app.parseHash(), c = __app.BY[p.id];
    if (p.page === 'home') return '总览';
    if (p.page === 'exp') { c = __app.expClause(p.id); return c ? (c.id + ' 条文说明') : '条文说明'; }
    if (p.page === 'clause') {
      var t = c ? String(c.title || '') : '';
      return c ? (c.id + (t ? '　' + t.slice(0, 14) : '')) : '条文';
    }
    if (p.page === 'chapter') return __app.CHMAP[p.code] ? (p.code + ' ' + __app.CHMAP[p.code].name + ' 得分表') : '指标得分表';
    return '总览';
  }

  function bindClosePrompt() {
    var mask = document.getElementById('cls');
    if (!mask || !(window.GBApi && window.GBApi.closeApp)) return;
    var btnSave = document.getElementById('clsSave');
    var btnNo = document.getElementById('clsNo');
    var btnCancel = document.getElementById('clsCancel');
    var btnNewWin = document.getElementById('clsNewWin');
    var where = document.getElementById('clsWhere');
    var title = document.getElementById('clsTitle');
    var desc = document.getElementById('clsDesc');
    var isPersist = true;
    /* 弹层同时服务“关机/关窗确认”和“切换规范前保存确认”：switch 模式只接管按钮文案和后续动作，
       不调用 ackClose/cancelClose/closeApp，关闭窗口流程保持原样。 */
    var leaveMode = 'close';
    var pendingSwitch = null;
    var pendingNewWindow = null;
    var saveCloseLabel = btnSave ? btnSave.textContent : '保存并退出';
    function setLeaveMode(mode, action, newWindowAction) {
      leaveMode = mode === 'switch' ? 'switch' : 'close';
      pendingSwitch = (leaveMode === 'switch' && typeof action === 'function') ? action : null;
      pendingNewWindow = (leaveMode === 'switch' && typeof newWindowAction === 'function') ? newWindowAction : null;
      if (btnSave) btnSave.textContent = leaveMode === 'switch' ? '保存并切换' : saveCloseLabel;
      if (btnNewWin) btnNewWin.hidden = !pendingNewWindow;
    }

    function snapshot() {
      return {
        hash: location.hash || '#/',
        scroll: Math.round(window.scrollY || window.pageYOffset || 0),
        file: __app.S.file || ''
      };
    }
    function busy(on) {
      [btnSave, btnNo, btnCancel, btnNewWin].forEach(function (b) { if (b) b.disabled = !!on; });
    }
    /* 已经没有未保存改动：先把本机存档写稳，再关窗。
       原来 flush() 只发起 IPC 就 destroy 窗口，存档可能被截断。 */
    function closeQuiet() {
      var snap = snapshot();
      /* 无改动关窗也先回执，让主进程的 4 秒强制关窗定时器及时撤掉；再等本机存档落稳后正常关窗。
         写入超时/失败不能当成功继续关窗，必须撤掉关闭标记并向用户提示重试。 */
      try { if (window.GBApi.ackClose) window.GBApi.ackClose(); } catch (e) { }
      Promise.resolve(__app.flush()).then(function (r) {
        if (!flushOk(r)) {
          try { if (window.GBApi.cancelClose) window.GBApi.cancelClose(); } catch (eCancel) { }
          __app.toast(flushFailText(r) + '，已取消关窗；请稍后重试');
          return;
        }
        try { window.GBApi.closeApp({ remember: true, state: snap }); } catch (e) { }
      }, function (e) {
        try { if (window.GBApi.cancelClose) window.GBApi.cancelClose(); } catch (eCancel) { }
        __app.toast(flushCatchText(e) + '，已取消关窗；请稍后重试');
      });
    }
    function ask(info) {
      if (!__app.appBootReady) { __app.pendingAskCloseInfo = info || {}; return; }
      doAsk(info);
    }
    function doAsk(info) {
      setLeaveMode('close');
      isPersist = !info || (info.persist !== undefined ? info.persist !== false : info.primary !== false);
      var dirty = [];
      __app.DOCS.forEach(function (d, i) { if (__app.docDirty(i)) dirty.push(i); });
      if (!dirty.length) { closeQuiet(); return; }
      if (isPersist) {
        if (title) title.textContent = '关掉前保存这次的改动？';
        if (desc) desc.textContent = dirty.length > 1
          ? ('有 ' + dirty.length + ' 个标签还有没写进文件的改动。「保存并退出」会写入项目文件；「不保存」会丢弃这些改动。')
          : '「保存并退出」会把改动写入项目文件；「不保存」会丢弃这次的改动，恢复到上次保存的内容。';
        if (where) where.textContent = uiWhereText();
      } else {
        if (title) title.textContent = '关掉前保存这份报告？';
        if (desc) desc.textContent = '「保存并退出」会把改动写入项目文件；「不保存」会丢弃还没写进文件的改动：';
        var nm = __app.S.file ? String(__app.S.file).split(/[\\/]/).pop() : '未命名.gbr（还没保存到文件）';
        if (where) { where.textContent = nm; where.title = __app.S.file || ''; }
      }
      mask.hidden = false;
      busy(false);
      try { if (window.GBApi.ackClose) window.GBApi.ackClose(); } catch (e) { }
      setTimeout(function () { try { btnSave.focus(); } catch (e) { } }, 30);
    }
    function finish(payload) {
      busy(true);
      var p = window.GBApi.closeApp(payload);
      if (p && p.catch) p.catch(function () { __app.forgetView = false; busy(false); });
    }
    /* 取消退出 / 取消切换：关掉弹层，同时通知主进程清掉关闭等待标记 */
    function stayOpen() {
      mask.hidden = true;
      busy(false);
      if (leaveMode === 'switch') { setLeaveMode('close'); return; }
      try { if (window.GBApi.cancelClose) window.GBApi.cancelClose(); } catch (e) { }
    }
    function askSwitch(action, newWindowAction) {
      setLeaveMode('switch', action, newWindowAction);
      var dirty = [];
      __app.DOCS.forEach(function (d, i) { if (__app.docDirty(i)) dirty.push(i); });
      if (!dirty.length) {
        var act0 = pendingSwitch;
        setLeaveMode('close');
        if (act0) act0();
        return;
      }
      if (title) title.textContent = '切换规范前保存这次的改动？';
      if (desc) desc.textContent = dirty.length > 1
        ? ('有 ' + dirty.length + ' 个标签还有没写进文件的改动。「保存并切换」会写入项目文件；「新开独立窗口」保留本窗口内容并另开目标规范窗口；「不保存」会丢弃这些改动。')
        : '「保存并切换」会把改动写入项目文件；「新开独立窗口」保留本窗口内容并另开目标规范窗口；「不保存」会丢弃这次的改动，恢复到上次保存的内容。';
      if (where) where.textContent = uiWhereText();
      mask.hidden = false;
      busy(false);
      setTimeout(function () { try { btnSave.focus(); } catch (e) { } }, 30);
    }
    __app.beforeSwitchGuard = askSwitch;
    __app.flushAskCloseReady = function () {
      if (__app.pendingAskCloseInfo === null) return;
      var info = __app.pendingAskCloseInfo;
      __app.pendingAskCloseInfo = null;
      ask(info);
    };

    /* 保存并退出：把所有改过的标签逐个写回 .gbr（没绑定文件的先让用户选存放位置） */
    function saveAllDirty() {
      var idx = 0;
      function next() {
        while (idx < __app.DOCS.length && !__app.docDirty(idx)) idx++;
        if (idx >= __app.DOCS.length) {
          return Promise.resolve(__app.flush()).then(function (r) {
            if (flushOk(r)) return true;   /* 全部写完再刷一次本机缓存，非活跃标签的进度也落盘 */
            __app.toast('已保存到项目文件，但' + flushFailText(r) + '，已取消后续操作；请稍后重试');
            return false;
          }, function (e) {
            __app.toast('已保存到项目文件，但' + flushCatchText(e) + '，已取消后续操作；请稍后重试');
            return false;
          });
        }
        var i = idx, d = __app.DOCS[idx], stt = d.S;
        idx++;
        var p = stt.file || null;
        var view = (i === __app.ACTIVE) ? __app.curView() : { hash: d.hash || '#/', scroll: d.scroll || 0 };
        var openPaths = [];
        __app.DOCS.forEach(function (d0) { if (d0 && d0 !== d && d0.S && d0.S.file) openPaths.push(d0.S.file); });
        return window.GBApi.saveProject({ path: p, content: __app.serializeOf(stt, view), openPaths: openPaths, projectName: String((stt && stt.project && stt.project.name) || '') }).then(function (r) {
          if (r && r.ok) {
            stt.file = r.path || stt.file || '';
            d.sig = __app.dataSigOf(stt);
            d.forcedDirty = false;
            d.S = stt;
            d._bodyDirty = true;
            d._curSig = d.sig; d._sigDirty = false;
            d.hash = view.hash; d.scroll = view.scroll;
            if (i === __app.ACTIVE) { __app.S = stt; __app.sigSaved = d.sig; __app.flush(); }
            if (r.backupWarning && !window.confirm('项目已保存，但' + String(r.backupWarning) + '。\n\n仍要继续吗？')) return false;
            return next();
          }
          if (r && r.error) __app.toast('保存失败：' + r.error);
          return false;                 /* 用户取消选路径，别把窗口直接关掉 */
        }).catch(function () { return false; });
      }
      return next();
    }
    btnSave.addEventListener('click', function () {
      if (leaveMode === 'switch') {
        var actSwitch = pendingSwitch;
        if (!actSwitch) return;
        busy(true);
        function proceedSwitch() {
          return Promise.resolve(__app.flush()).then(function (r) {
            if (!flushOk(r)) {
              busy(false);
              __app.toast(flushFailText(r) + '，已取消切换；请稍后重试');
              return;
            }
            var act = pendingSwitch || actSwitch;
            mask.hidden = true;
            busy(false);
            setLeaveMode('close');
            if (act) act();
          }, function (e) {
            busy(false);
            __app.toast(flushCatchText(e) + '，已取消切换；请稍后重试');
          });
        }
        if (!window.GBApi.saveProject) { proceedSwitch(); return; }
        saveAllDirty().then(function (ok) {
          if (ok) proceedSwitch();
          else busy(false);
        });
        return;
      }
      __app.flush();   /* 先刷新本机缓存；真正的落盘由 saveAllDirty 末尾那次 flush 负责，会等到写完才关窗 */
      if (!window.GBApi.saveProject) {
        /* 浏览器里没有 .gbr 保存通道：等本机缓存写完再关；超时/失败不当成成功 */
        Promise.resolve(__app.flush()).then(function (r) {
          if (!flushOk(r)) {
            busy(false);
            __app.toast(flushFailText(r) + '，已取消关闭；请稍后重试');
            return;
          }
          finish({ save: true, state: snapshot() });
        }, function (e) {
          busy(false);
          __app.toast(flushCatchText(e) + '，已取消关闭；请稍后重试');
        });
        return;
      }
      busy(true);
      saveAllDirty().then(function (ok) {
        /* 新命名保存后 S.file 才有值；快照必须在保存完成后再取，否则记住的是空路径 */
        if (ok) finish({ save: true, state: snapshot() });
        else {
          __app.updateTitle(); __app.renderTabs(); __app.refreshSaveTag();
          stayOpen();
        }
      });
    });
    /* 不保存：真正丢弃未写进 .gbr 的改动。
       已绑定文件的标签从磁盘重新读回上次保存的内容；未保存过的新标签直接移除。
       不能只 flush 当前改动——本机自动存档会把它带回下次启动，用户看到的就是“没保存也还在”。 */
    function flushNow() {
      return Promise.resolve(__app.flush()).then(function (r) {
        if (flushOk(r)) return true;
        throw new Error(flushFailText(r));
      });
    }
    function discardUnsaved() {
      var drop = [], reads = [];
      __app.DOCS.forEach(function (d, i) {
        if (!__app.docDirty(i)) return;
        var f = d && d.S && d.S.file;
        if (!f) { drop.push(d); return; }
        if (!(window.GBApi && window.GBApi.readTextFile)) return reads.push({ d: d, f: f, err: '桌面版才支持读取项目文件' });
        reads.push({ d: d, f: f });
      });
      var firstErr = '';
      reads.forEach(function (x) { if (x.err && !firstErr) firstErr = x.err; });
      if (firstErr) return Promise.reject(new Error(firstErr));
      return Promise.all(reads.map(function (x) {
        return window.GBApi.readTextFile(x.f).then(function (r) {
          if (!r || !r.ok) { drop.push(x.d); return null; }
          var st;
          try {
            st = __app.sanitizeState(__app.parseReport(r.content));
            __app.normScores(st);
          } catch (eParse) {
            drop.push(x.d);
            return null;
          }
          var adopt = (window.GBFileStale && typeof window.GBFileStale.adoptBaseline === 'function')
            ? window.GBFileStale.adoptBaseline(x.f, r)
            : Promise.resolve({ ok: true });
          return Promise.resolve(adopt).then(function (ar) {
            if (!ar || ar.ok === false) { drop.push(x.d); return null; }
            st.file = x.f;
            st.__name = (x.d.S && x.d.S.__name) || '';
            return { d: x.d, S: st };
          });
        }, function () {
          drop.push(x.d);
          return null;
        });
      })).then(function (loaded) {
        loaded.forEach(function (x) {
          if (!x) return;
          var sg = __app.dataSigOf(x.S);
          x.d.S = x.S;
          x.d.sig = sg;
          x.d.forcedDirty = false;
          x.d._bodyDirty = true; x.d._curSig = sg; x.d._sigDirty = false;
        });
        if (drop.length) {
          var activeDoc = __app.DOCS[__app.ACTIVE];
          __app.DOCS = __app.DOCS.filter(function (d) { return drop.indexOf(d) < 0; });
          if (!__app.DOCS.length) {
            var blank = __app.sanitizeState({ project: {}, c: {} });
            __app.normScores(blank);
            var bs = __app.dataSigOf(blank);
            __app.DOCS = [__app.newDocEntry(blank, bs, '#/', 0)];
            __app.ACTIVE = 0;
          } else {
            __app.ACTIVE = __app.DOCS.indexOf(activeDoc);
            if (__app.ACTIVE < 0) __app.ACTIVE = 0;
          }
        }
        __app.S = __app.DOCS[__app.ACTIVE].S;
        __app.sigSaved = __app.DOCS[__app.ACTIVE].sig || '';
        if (!__app.sigSaved) { __app.markSaved(); __app.DOCS[__app.ACTIVE].sig = __app.sigSaved; }
        __app.DOCS.forEach(function (d) { d._bodyDirty = true; });
      });
    }
    btnNo.addEventListener('click', function () {
      if (leaveMode === 'switch') {
        var actSwitch = pendingSwitch;
        if (!actSwitch) return;
        busy(true);
        discardUnsaved().then(function () {
          return flushNow();
        }).then(function () {
          var act = pendingSwitch || actSwitch;
          mask.hidden = true;
          busy(false);
          setLeaveMode('close');
          if (act) act();
        }).catch(function (e) {
          busy(false);
          stayOpen();
          var msg = String((e && e.message) || e || '读取原文件失败');
          __app.toast(/^本机自动存档/.test(msg) ? msg : ('无法丢弃改动：' + msg));
        });
        return;
      }
      busy(true);
      discardUnsaved().then(function () {
        __app.forgetView = true;              /* 明确“不保存”时，下次启动回总览 */
        return flushNow();
      }).then(function () {
        finish({ save: false, forget: true });
      }).catch(function (e) {
        busy(false);
        stayOpen();
        var msg = String((e && e.message) || e || '读取原文件失败');
        __app.toast(/^本机自动存档/.test(msg) ? msg : ('无法丢弃改动：' + msg));
      });
    });
    if (btnCancel) btnCancel.addEventListener('click', stayOpen);
    if (btnNewWin) btnNewWin.addEventListener('click', function () {
      if (leaveMode !== 'switch' || !pendingNewWindow) return;
      var actNew = pendingNewWindow;
      mask.hidden = true;
      busy(false);
      setLeaveMode('close');
      actNew();
    });

    /* 键盘：Enter = 保存并退出（焦点在按钮/控件上时保留原生按钮行为），Esc = 取消。
       捕获阶段先处理并阻断，避免关闭确认层叠在模板/范例库弹窗上时 Esc 穿透关掉下层弹窗。 */
    document.addEventListener('keydown', function (e) {
      if (mask.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); btnCancel.click(); return; }
      if (e.key === 'Enter' && !btnSave.disabled) {
        var t = e.target;
        if (t && t.closest && t.closest('button,select,input,textarea,a')) return;
        e.preventDefault(); e.stopImmediatePropagation();
        btnSave.click();
      }
    }, true);

    if (window.GBApi.onAskClose) window.GBApi.onAskClose(ask);
  }

  /* 启动时回到上次保存的界面 */
  function applyScrollTo(y) {
    if (!y || y < 0) return;
    var stop = false;
    function pin() { if (!stop) window.scrollTo(0, y); }
    setTimeout(pin, 140);
    setTimeout(pin, 460);
    setTimeout(function () {
      if (!stop && Math.abs((window.scrollY || 0) - y) > 40) window.scrollTo(0, y);
      /* 恢复滚动定位结束后主动移除监听，否则没人滚动时监听器会一直挂在 window 上 */
      cancel();
    }, 950);
    function cancel() {
      stop = true;
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchmove', cancel);
    }
    window.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('touchmove', cancel, { passive: true });
  }
    return {
      uiWhereText: uiWhereText, bindClosePrompt: bindClosePrompt, applyScrollTo: applyScrollTo
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
