/* 文件、多标签与规范入口（自 app.js 拆出） */
(function (root) {
  'use strict';
  root.GBAppFiles = function (rawEnv) {
    var env = rawEnv || {};
    var __app = env.app || {};
  var saveGuard = {};
  function saveWarnSuffix(r) { return r && r.backupWarning ? '；⚠ ' + String(r.backupWarning) : ''; }
  function serializeOf(st, view) { return __app.ioMod().serializeOf(st, view); }
  function curView() {
    return { hash: location.hash || '#/', scroll: Math.round(window.scrollY || window.pageYOffset || 0) };
  }

  function serialize() { return serializeOf(__app.S, curView()); }

  function parseReport(text) { return __app.ioMod().parseReport(text); }
  function snapMigration50378(st) {
    if (!window.GBMigrationReport) return null;
    return window.GBMigrationReport.snap50378(st, function (id) {
      return !!(__app.BY && __app.BY[id] && __app.BY[id].type === 'control');
    });
  }
  function diffMigration50378(snap, st) {
    if (!window.GBMigrationReport || !snap) return [];
    return window.GBMigrationReport.diff50378(snap, st);
  }
  function showMigrationNotice(lines) {
    if (!lines || !lines.length) return;
    var msg = '旧项目已按新版规则迁移：' + lines.join('；');
    if (__app.toastAction) {
      __app.toastAction(msg, '知道了', function () {
        try { if (__app.toastEl) __app.toastEl.classList.remove('show'); } catch (e) { }
      }, 12000);
      try { if (__app.toastEl) __app.toastEl.classList.add('toast-info'); } catch (e2) { }
    } else __app.toast(msg);
  }
  function applyFile(text) {
    /* 关键：先在「候选对象」上解析+体检+归一化，全部成功后才替换全局 S。
       以前是先 S = parseReport(text)，一旦 normScores 抛错，S 已被换成坏对象、
       而 DOCS[ACTIVE].S 还指向旧对象（两者分叉），随后 flush 会把坏数据写进本机 →
       下次启动载入坏数据 → 白屏，且每次启动都白屏。 */
    var next, migrations = [];
    try {
      next = parseReport(text);
      var snap = snapMigration50378(next);
      __app.sanitizeState(next);
      __app.normScores(next);                     /* 旧文件里「同款第二档」的残留分按当前模板收口 */
      migrations = diffMigration50378(snap, next);
    } catch (e) {
      __app.toast('文件损坏，已忽略：' + ((e && e.message) || e));
      return false;
    }
    __app.S = next;
    if (__app.DOCS[__app.ACTIVE]) { __app.DOCS[__app.ACTIVE].S = __app.S; __app.markActiveDirty(); }   /* 标签指向同一份状态，名字才不会串 */
    return { ok: true, migrations: migrations };
  }

  function updateTitle() {
    var n = __app.S.file ? String(__app.S.file).split(/[\\/]/).pop() : (__app.S.__name || '未命名.gbr');
    document.title = '绿色建筑自评估报告 - ' + __app.STD_SHORT + ' — ' + n;
    renderTabs();
    pushWinLabel();
  }

  /* ================= 顶栏标签：同一窗口内切换多份报告 ================= */
  function baseName(p) { return p ? String(p).split(/[\\/]/).pop() : ''; }
  /* Windows 路径比较不区分大小写和斜杠方向；同一份文件重复打开时用它去重 */
  function normFilePathKey(p) {
    var s = String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/');
    if (window.GBApi && window.GBApi.platform === 'win32') s = s.toLowerCase();
    return s;
  }
  function docName(d) {
    var st = (d && d.S) || {};
    if (st.file) return baseName(st.file);
    if (st.__name) return String(st.__name);
    var nm = st.project && st.project.name ? String(st.project.name).trim() : '';
    return nm || '未命名.gbr';
  }
  function docDirty(i) {
    var d = __app.DOCS[i];
    if (!d || !d.S) return false;
    if (d.forcedDirty) return true;
    if (i === __app.ACTIVE) return __app.hasUnsaved();
    if (!d.S.file) {
      if (stateTouched(d.S)) return true;
      return !!d.sig && __app.docSigOf(d) !== d.sig;
    }
    return !!d.sig && __app.docSigOf(d) !== d.sig;
  }
  function refreshSaveTag() {
    if (!__app.saveTag) return;
    var el = __app.saveTag, AUTO = __app.AUTO || {};
    if (AUTO.saveErr || AUTO.retrying) {
      el.className = 'save-tag err';
      el.innerHTML = '<span>自动存档失败，请立即手动保存</span>' +
        '<button type="button" class="save-retry" data-auto-retry="1"' + (AUTO.retrying ? ' disabled' : '') + '>' +
        (AUTO.retrying ? '重试中…' : '重试') + '</button>';
      el.title = AUTO.saveErr
        ? '本机自动存档失败：' + AUTO.saveErr + '。请立即点「保存」把报告存成 .gbr 文件，或点「重试」再次自动存档。'
        : '正在重试本机自动存档，请稍候…';
      return;
    }
    if (__app.FRESH) {
      if (__app.S && __app.S.file) {
        var pendF = __app.hasUnsaved();
        el.className = 'save-tag' + (pendF ? ' dirty' : '');
        el.textContent = pendF ? '尚未保存到文件' : '已保存到项目文件';
        el.title = pendF ? '改动还没写进 .gbr 文件，请点「保存」' : '当前内容已保存到 .gbr 项目文件';
        return;
      }
      el.className = 'save-tag warn';
      el.textContent = '临时窗口·关闭即丢';
      el.title = '这是新开的空白窗口，数据不会写入本机存档，关闭后不会恢复；需要保留请「保存」为 .gbr 文件';
      return;
    }
    if (AUTO.saving) {
      el.className = 'save-tag dirty';
      el.textContent = '正在保存';
      el.title = '正在写入本机自动存档，请稍候…';
      return;
    }
    if (AUTO.localOnly) {
      if (__app.S && __app.S.file) {
        var pendL = __app.hasUnsaved();
        el.className = 'save-tag' + (pendL ? ' dirty' : '');
        el.textContent = pendL ? '尚未保存到文件' : '已保存到项目文件';
        el.title = pendL ? '改动还没写进 .gbr 文件，请点「保存」' : '当前内容已保存到 .gbr 项目文件';
        return;
      }
      el.className = 'save-tag warn';
      el.textContent = '临时窗口·关闭即丢';
      el.title = '当前窗口使用临时内存存档，关闭后不会恢复；需要保留请「保存」为 .gbr 文件';
      return;
    }
    var pend = __app.hasUnsaved();
    var noFile = !(__app.S && __app.S.file);
    if (noFile && !stateTouched(__app.S)) {
      /* 新建空白报告还没有 .gbr 文件，不能显示“已保存到项目文件” */
      el.className = 'save-tag' + (pend ? ' dirty' : '');
      el.textContent = pend ? '尚未保存到文件' : '新报告 · 未保存到文件';
      el.title = '当前是新报告，还没有对应的 .gbr 文件；请点「保存」另存为文件';
      return;
    }
    if (pend) {
      el.className = 'save-tag dirty';
      el.textContent = noFile ? '尚未保存到文件' : '本地草稿缓存中';
      el.title = noFile
        ? '当前报告还没有对应的 .gbr 文件，内容只暂存在本机；请点「保存」另存为文件'
        : '改动已写入本机自动存档草稿，但还没写进 .gbr 文件（Ctrl+S 保存）';
      return;
    }
    el.className = 'save-tag';
    el.textContent = '已保存到项目文件';
    el.title = '当前内容已保存到 .gbr 项目文件';
  }
  function renderTabs() {
    var box = document.getElementById('fileTabs');
    if (!box) return;
    var h = '';
    __app.DOCS.forEach(function (d, i) {
      var nm = docName(d);
      h += '<button class="ftab' + (i === __app.ACTIVE ? ' on' : '') + '" data-i="' + i + '"' +
        ' title="' + __app.esc((d.S && d.S.file) || nm) + '">' +
        '<span class="dot"></span><span class="ft-nm">' + __app.esc(nm) + '</span>' +
        (__app.DOCS.length > 1
          ? '<span class="ft-x" data-x="' + i + '" title="关闭这份报告">×</span>'
          : '') +
        '</button>';
    });
    h += '<button class="ftab-add" id="ftabAdd" title="打开另一份报告（Ctrl+O）">＋</button>';
    box.innerHTML = h;
  }
  function stashDoc() {
    var d = __app.DOCS[__app.ACTIVE];
    if (!d) return;
    d.S = __app.S;
    d.sig = __app.sigSaved;
    d.hash = location.hash || '#/';
    d.scroll = Math.round(window.scrollY || window.pageYOffset || 0);
  }
  function gotoHash(h) {
    h = h || '#/';
    if ((location.hash || '#/') !== h) location.hash = h;   /* hashchange 会触发 route() */
    else __app.route();
  }
  var switchScrollTimer = null, switchSeq = 0;
  function cancelSwitchScroll() {
    switchSeq++;
    if (switchScrollTimer) { clearTimeout(switchScrollTimer); switchScrollTimer = null; }
  }
  function switchDoc(i) {
    if (i === __app.ACTIVE || !__app.DOCS[i]) return;
    cancelSwitchScroll();
    __app.flush(); stashDoc();
    __app.ACTIVE = i;
    var d = __app.DOCS[i];
    __app.S = d.S; __app.sigSaved = d.sig || '';
    window.scrollTo(0, 0);
    gotoHash(d.hash);
    updateTitle();
    refreshSaveTag();
    var y = d.scroll || 0, seq = switchSeq;
    if (y) switchScrollTimer = setTimeout(function () {
      switchScrollTimer = null;
      if (seq !== switchSeq) return;
      if (Math.abs((window.scrollY || 0) - y) > 8) window.scrollTo(0, y);
    }, 90);
  }
  /* 打开文件后落到它保存时那一页；没有记录就回总览 */
  function restoreDocView(v) {
    cancelSwitchScroll();
    var d = __app.DOCS[__app.ACTIVE];
    var h = (v && v.hash) ? String(v.hash) : '#/';
    var y = (v && v.scroll) ? (+v.scroll || 0) : 0;
    if (!/^#\//.test(h)) h = '#/';
    if (d) { d.hash = h; d.scroll = y; }
    if ((location.hash || '#/') !== h) location.hash = h;    /* hashchange → route() */
    else __app.route();
    var seq = switchSeq;
    if (y) switchScrollTimer = setTimeout(function () {
      switchScrollTimer = null;
      if (seq !== switchSeq) return;
      if (Math.abs((window.scrollY || 0) - y) > 8) window.scrollTo(0, y);
    }, 140);
  }
  /* 按文件路径在标签里找已打开的同一份报告；找不到返回 -1 */
  function findDocByFilePath(filePath) {
    if (!filePath) return -1;
    var fpk = normFilePathKey(filePath);
    for (var i = 0; i < __app.DOCS.length; i++) {
      if (__app.DOCS[i].S && normFilePathKey(__app.DOCS[i].S.file) === fpk) return i;
    }
    return -1;
  }
  /* 新标签打开一份报告内容；解析失败不动当前内容 */
  function addReportTab(text, filePath, fileName) {
    var raw = parseReport(text);
    var snap = snapMigration50378(raw);
    var st = __app.sanitizeState(raw);
    __app.normScores(st);                        /* 旧文件里「同款第二档」的残留分按当前模板收口 */
    var migrations = diffMigration50378(snap, st);
    var dupA = findDocByFilePath(filePath);
    if (dupA >= 0) {
      if (dupA !== __app.ACTIVE) switchDoc(dupA);
      __app.toast('这份报告已经打开了：' + (baseName(filePath) || fileName || '报告'));
      return;
    }
    var v = st.__view; delete st.__view;
    st.file = filePath || '';
    st.__name = fileName || '';
    __app.flush(); stashDoc();
    __app.DOCS.push(__app.newDocEntry(st, '', '#/', 0));
    __app.ACTIVE = __app.DOCS.length - 1;
    __app.S = st;
    __app.markSaved(); __app.flush();
    updateTitle();
    refreshSaveTag();
    restoreDocView(v);
    __app.toast('已在新标签打开：' + (filePath ? baseName(filePath) : (fileName || '报告')));
    showMigrationNotice(migrations);
  }
  /* 当前标签还是空白：直接在里面打开，不额外占一个标签 */
  function openInto(text, filePath, fileName) {
    /* 先查重：空白标签直接打开时也要走这一步，避免同一份文件占两个标签互相覆盖 */
    var dup = findDocByFilePath(filePath);
    if (dup >= 0) {
      if (dup !== __app.ACTIVE) switchDoc(dup);
      __app.toast('这份报告已经打开了：' + (baseName(filePath) || fileName || '报告'));
      return;
    }
    if (!docTouched()) { openReportText(text, filePath, fileName); return; }
    addReportTab(text, filePath, fileName);
  }
  function closeDoc(i) {
    if (__app.DOCS.length < 2 || !__app.DOCS[i]) return;
    var d = __app.DOCS[i];
    if (docDirty(i) && !confirm('「' + docName(d) + '」还有没保存到文件的改动，关掉这个标签会丢掉这些改动。继续吗？')) return;
    var closedFile = (d && d.S && d.S.file) || '';
    __app.DOCS.splice(i, 1);
    if (i < __app.ACTIVE) __app.ACTIVE -= 1;
    else if (i === __app.ACTIVE) {
      __app.ACTIVE = Math.min(i, __app.DOCS.length - 1);
      __app.S = __app.DOCS[__app.ACTIVE].S;
      __app.sigSaved = __app.DOCS[__app.ACTIVE].sig || '';
      /* 和切标签一样恢复页面并还原滚动位置（restoreDocView 会先取消上一次的滚动定时器） */
      restoreDocView({ hash: __app.DOCS[__app.ACTIVE].hash, scroll: __app.DOCS[__app.ACTIVE].scroll });
    }
    __app.flush();
    updateTitle();
    refreshSaveTag();
    /* 这个标签独占的文件已无其他标签使用：释放主进程占用锁，其他窗口可打开同一 .gbr */
    if (closedFile && findDocByFilePath(closedFile) < 0 && window.GBApi && window.GBApi.releaseFile) {
      try { window.GBApi.releaseFile(closedFile).catch(function () { }); } catch (eRel) { }
    }
  }
  function bindTabs() {
    var box = document.getElementById('fileTabs');
    if (!box) return;
    box.addEventListener('click', function (e) {
      var x = e.target.closest('.ft-x');
      if (x) { e.stopPropagation(); closeDoc(+x.getAttribute('data-x')); return; }
      var t = e.target.closest('.ftab');
      if (t) { switchDoc(+t.getAttribute('data-i')); return; }
      if (e.target.closest('#ftabAdd')) fileOpen();
    });
    box.addEventListener('auxclick', function (e) {
      if (e.button !== 1) return;
      var t = e.target.closest('.ftab');
      if (!t) return;
      e.preventDefault();
      closeDoc(+t.getAttribute('data-i'));
    });
    renderTabs();
  }

  function bindDesktopPath(p) {
    __app.S.file = p || '';
    __app.markActiveDirty();
    if (!__app.SHARED_TEMP) { try { localStorage.setItem(__app.LAST_KEY, p || ''); } catch (e) { } }
    updateTitle();
  }

  function fileNew() {
    __app.flush(); stashDoc();
    var st = { project: {}, c: {}, tech: {}, file: '' };
    __app.DOCS.push(__app.newDocEntry(st, '', '#/', 0));
    __app.ACTIVE = __app.DOCS.length - 1;
    __app.S = st;
    if (!__app.SHARED_TEMP) { try { localStorage.removeItem(__app.LAST_KEY); } catch (e) { } }
    __app.markSaved();
    __app.flush();
    gotoHash('#/');
    updateTitle(); refreshSaveTag();
    __app.toast('已新建空白报告');
  }

  function fileOpen() {
    if (window.GBApi && window.GBApi.openProject) {
      window.GBApi.openProject().then(function (r) {
        if (!r || !r.ok) { if (r && r.error) __app.toast('打开失败：' + r.error); return; }
        if (r.routed) return;   /* 跨规范文件已由主进程路由到对应规范窗口 */
        try { openInto(r.content, r.path || ''); }
        catch (e) { __app.toast('打开失败：' + String(e.message || e)); }
      });
      return;
    }
    document.getElementById('fileImport').click();
  }

  function showStaleConflict(myDoc, r) {
    var filePath = (myDoc && myDoc.S && myDoc.S.file) || (r && r.path) || '';
    var fileName = baseName(filePath) || '当前报告';
    function activate() {
      if (!myDoc || __app.DOCS.indexOf(myDoc) < 0) { __app.toast('该报告标签已关闭，无法继续保存'); return false; }
      if (__app.DOCS[__app.ACTIVE] !== myDoc) switchDoc(__app.DOCS.indexOf(myDoc));
      return true;
    }
    if (!window.GBFileStale || typeof window.GBFileStale.show !== 'function') {
      __app.toast((r && r.error) || '文件已被其他程序或窗口修改，为避免覆盖他人改动已取消保存；请重新载入磁盘版本，或使用“另存为”保存到新文件名');
      return;
    }
    window.GBFileStale.show({
      fileName: fileName,
      onReload: function () { reloadDocFromDisk(myDoc); },
      onSaveAs: function () {
        if (!activate()) return;
        var fk = myDoc && myDoc.id ? myDoc.id : '_active';
        saveGuard[fk] = 0;
        fileSave(true);
      }
    });
  }
  /* 只有用户明确选择重新载入并成功解析磁盘正文后，才刷新主进程文件锁基线 */
  function reloadDocFromDisk(myDoc) {
    var di = __app.DOCS.indexOf(myDoc);
    if (di < 0) { __app.toast('该报告标签已关闭，无法重新载入'); return Promise.resolve(false); }
    var d = __app.DOCS[di];
    var filePath = d && d.S && d.S.file;
    if (!filePath) { __app.toast('当前报告还没有对应的项目文件'); return Promise.resolve(false); }
    if (!(window.GBApi && window.GBApi.readTextFile)) { __app.toast('桌面版才支持重新载入文件'); return Promise.resolve(false); }
    if (__app.DOCS[__app.ACTIVE] !== d) switchDoc(di);
    return window.GBApi.readTextFile(filePath).then(function (r) {
      if (r && r.routed) { __app.toast('该文件所属规范已变化，无法在当前窗口重新载入'); return false; }
      if (!r || !r.ok || typeof r.content !== 'string') {
        __app.toast('重新载入失败：' + ((r && r.error) || '读取不到文件'));
        return false;
      }
      var st, migrations;
      try {
        var raw = parseReport(r.content);
        var snap = snapMigration50378(raw);
        st = __app.sanitizeState(raw);
        __app.normScores(st);
        migrations = diffMigration50378(snap, st);
      } catch (eParse) {
        __app.toast('重新载入失败：' + ((eParse && eParse.message) || eParse));
        return false;
      }
      var diskPath = r.path || filePath;
      var adopt = (window.GBFileStale && typeof window.GBFileStale.adoptBaseline === 'function')
        ? window.GBFileStale.adoptBaseline(filePath, r)
        : Promise.resolve({ ok: true });
      return Promise.resolve(adopt).then(function (ar) {
        if (!ar || ar.ok === false) {
          __app.toast('重新载入失败：' + ((ar && ar.error) || '文件校验失败'));
          return false;
        }
        var curDi = __app.DOCS.indexOf(d);
        if (curDi < 0) { __app.toast('该报告标签已关闭，无法重新载入'); return false; }
        if (__app.ACTIVE !== curDi) switchDoc(curDi);
        var oldName = (d.S && d.S.__name) || '';
        var v = st.__view; delete st.__view;
        st.file = diskPath;
        st.__name = oldName;
        __app.S = st;
        d.S = st;
        __app.markActiveDirty();
        bindDesktopPath(diskPath);
        __app.markSaved();
        __app.flush();
        refreshSaveTag();
        restoreDocView(v);
        __app.toast('已重新载入磁盘版本：' + baseName(diskPath));
        showMigrationNotice(migrations);
        return true;
      });
    }).catch(function (e) {
      __app.toast('重新载入失败：' + String((e && e.message) || e));
      return false;
    });
  }

  function fileSave(as) {
    var myDoc = __app.DOCS[__app.ACTIVE] || null;
    var freezeKey = myDoc && myDoc.id ? myDoc.id : '_active';
    var freezeNow = Date.now();
    if (saveGuard[freezeKey] && freezeNow < saveGuard[freezeKey]) return;   /* 同一份文档的重复触发去重 */
    saveGuard[freezeKey] = freezeNow + 700;
    var openPaths = [];
    __app.DOCS.forEach(function (d) {
      if (d !== myDoc && d.S && d.S.file) openPaths.push(d.S.file);
    });
    var content = serialize();
    /* 保存的是此刻的内容；对话框/写盘期间用户可能继续编辑，
       完成后只能把“已保存基准”记成这次写盘时的签名，不能拿当前最新状态去 markSaved() */
    var sigAtSave = myDoc ? __app.dataSigOf(myDoc.S) : __app.dataSig();
    if (window.GBApi && window.GBApi.saveProject) {
      var p = (as || !__app.S.file) ? null : __app.S.file;
      window.GBApi.saveProject({ path: p, content: content, openPaths: openPaths, projectName: String((myDoc && myDoc.S && myDoc.S.project && myDoc.S.project.name) || '') }).then(function (r) {
        if (r && r.stale) {
          saveGuard[freezeKey] = 0;
          showStaleConflict(myDoc, r);
          return;
        }
        if (r && r.conflict) {
          __app.toast(r.error || '该文件已在另一个标签打开，请换一个文件名或先关闭那个标签');
          return;
        }
        if (r && r.ok) {
          /* 再兜一层：即使写盘端没拦截，也不能让两个标签绑定同一个文件路径 */
          var hitD = -1;
          for (var di = 0; di < __app.DOCS.length; di++) {
            var dd = __app.DOCS[di];
            if (dd !== myDoc && dd.S && dd.S.file &&
              normFilePathKey(dd.S.file) === normFilePathKey(r.path)) { hitD = di; break; }
          }
          if (hitD >= 0) {
            __app.toast('该文件已在另一个标签打开：' + baseName(r.path) + '，请换一个文件名或先关闭那个标签');
            return;
          }
          if ((__app.DOCS[__app.ACTIVE] || null) !== myDoc) {
            if (myDoc && __app.DOCS.indexOf(myDoc) >= 0) {
              myDoc.S.file = r.path || '';
              myDoc.sig = sigAtSave;
              myDoc.forcedDirty = false;
              myDoc._bodyDirty = true;
              /* 保存期间该标签可能又发生 A1→A2 修改：不能用 sigAtSave 覆盖签名缓存，
                 否则切回该标签时 dataSig() 会拿缓存的 A1 误判为“已保存” */
              myDoc._curSig = null; myDoc._sigDirty = true;
              __app.persistDocs();
              renderTabs();
              __app.toast('已保存到：' + r.path + saveWarnSuffix(r) + '（原标签状态已更新）');
            } else {
              __app.toast('已保存到：' + r.path + saveWarnSuffix(r));
            }
            return;
          }
          bindDesktopPath(r.path);
          __app.sigSaved = sigAtSave;
          if (myDoc) myDoc.forcedDirty = false;
          __app.flush(); __app.toast('已保存：' + r.path + saveWarnSuffix(r));
        }
        else if (r && r.error) {
          /* 旧版自动存档恢复出的草稿没有把原 .gbr 路径登记到主进程，直接保存会被拒；
             此时自动切到「另存为」弹窗让用户确认一次位置，保存成功后路径授权恢复，之后 Ctrl+S 正常 */
          if (!as && /未授权的保存路径/.test(String(r.error))) {
            saveGuard[freezeKey] = 0;
            __app.toast('原文件路径需要重新确认，请在保存对话框中选择保存位置');
            setTimeout(function () { fileSave(true); }, 0);
            return;
          }
          __app.toast('保存失败：' + r.error);
        }
      }).catch(function (e) {
        __app.toast('保存失败：' + String((e && e.message) || e || '未知错误'));
      });
      return;
    }
    __app.download((__app.S.project.name || '绿色建筑自评估') + '.gbr', content, 'application/json');
    __app.markSaved(); __app.flush();
    __app.toast('已保存到浏览器下载目录');
  }

  /* 启动绑定 */
  document.getElementById('btnNew').addEventListener('click', fileNew);
  document.getElementById('btnOpen').addEventListener('click', fileOpen);
  document.getElementById('btnSave').addEventListener('click', function () { fileSave(false); });
  (function bindSaveRetry() {
    var tag = document.getElementById('saveTag');
    if (!tag) return;
    tag.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-auto-retry]') : null;
      if (!btn || btn.disabled) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof __app.retryAutosave === 'function') __app.retryAutosave();
    });
  })();
  (function bindExportMenu() {
    var btn = document.getElementById('btnReport');
    var menu = document.getElementById('exportMenu');
    if (!btn || !menu) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      __app.setExportMenu(menu.hidden);
    });
    menu.addEventListener('click', function (e) {
      var item = e.target.closest && e.target.closest('[data-export]');
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      var kind = item.getAttribute('data-export');
      __app.setExportMenu(false);
      if (kind === 'self') __app.exportDocx();
      else if (kind === 'shenzhen') __app.exportShenzhen();
      else if (kind === 'review') __app.exportReview();
      else if (kind === 'all') __app.exportAll();
      else if (kind === 'materials') __app.exportMaterialsSummary();
    });
    document.addEventListener('click', function (e) {
      if (!menu.hidden && !(e.target.closest && e.target.closest('.export-wrap'))) __app.setExportMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) __app.setExportMenu(false);
    });
  })();

  /* ================= 多规范入口：左上角规范切换 + 新建分割按钮 ================= */
  (function bindStandardUI() {
    var nameEl = document.getElementById('stdName');
    var nameTxt = document.getElementById('stdNameText');
    var stdMenu = document.getElementById('stdMenu');
    var newPick = document.getElementById('btnNewPick');
    var newMenu = document.getElementById('newMenu');
    if (nameTxt) nameTxt.textContent = __app.STD_MANIFEST.name || (__app.STD_DEFAULT ? 'GB/T 50378-2019（2024年版）· 预评价' : __app.STD_ID);
    if (nameEl) nameEl.title = '切换规范：在当前窗口直接切换';

    function fallbackList() {
      return [{ id: __app.STD_ID, name: __app.STD_MANIFEST.name || __app.STD_ID, shortName: __app.STD_SHORT, current: true, open: true }];
    }
    function getStdList() {
      if (window.GBApi && typeof window.GBApi.standardList === 'function') {
        return window.GBApi.standardList().then(function (r) {
          return (r && r.ok && Array.isArray(r.standards) && r.standards.length) ? r.standards : fallbackList();
        }).catch(function () { return fallbackList(); });
      }
      return Promise.resolve(fallbackList());
    }
    var menuReqSeq = 0;
    function closeStdMenus() {
      menuReqSeq++;
      if (stdMenu) stdMenu.hidden = true;
      if (nameEl) nameEl.setAttribute('aria-expanded', 'false');
      if (newMenu) newMenu.hidden = true;
      if (newPick) newPick.setAttribute('aria-expanded', 'false');
    }
    function itemSub(s, isNew) {
      var cur = !!s.current || s.id === __app.STD_ID;
      if (isNew) {
        if (cur) return '在当前窗口新建空白标签';
        return '在新窗口新建';
      }
      if (cur) return '当前规范';
      return '在当前窗口切换';
    }
    /* 切换规范/新开窗口前必须等本机自动存档确认写入；超时或失败不能继续重载/新开。 */
    function waitFlushForAction(label) {
      return Promise.resolve().then(function () { return __app.flush(); }).then(function (r) {
        if (r === true || (r && r.ok === true)) return true;
        var why = (r && r.timeout) ? '本机自动存档写入超时' : ('本机自动存档失败：' + ((r && r.error) || '写盘未确认'));
        __app.toast(why + '，已取消' + label + '；请稍后重试');
        return false;
      }, function (e) {
        __app.toast('本机自动存档失败：' + String((e && e.message) || e) + '，已取消' + label + '；请稍后重试');
        return false;
      });
    }
    function openMenu(menu, btn, isNew) {
      if (!menu) return;
      var wasHidden = menu.hidden;
      closeStdMenus();
      if (!wasHidden) return;
      var req = ++menuReqSeq;
      getStdList().then(function (list) {
        if (req !== menuReqSeq) return;
        menu.innerHTML = list.map(function (s) {
          var cur = !!s.current || s.id === __app.STD_ID;
          var cls = (isNew ? 'new-item' : 'std-item') + (cur ? ' cur' : '');
          return '<button type="button" class="' + cls + '" role="menuitem" data-std="' + __app.esc(s.id) + '">' +
            '<span>' + __app.esc(s.name || s.id) + (cur ? '<em class="std-cur-mark">当前</em>' : '') + '</span>' +
            '<small>' + __app.esc(itemSub(s, isNew)) + '</small></button>';
        }).join('');
        menu.hidden = false;
        if (btn) btn.setAttribute('aria-expanded', 'true');
      });
    }
    if (nameEl && stdMenu) {
      nameEl.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        openMenu(stdMenu, nameEl, false);
      });
      stdMenu.addEventListener('click', function (e) {
        var it = e.target.closest && e.target.closest('[data-std]');
        if (!it) return;
        e.preventDefault(); e.stopPropagation();
        var id = it.getAttribute('data-std');
        closeStdMenus();
        if (!id || id === __app.STD_ID) return;
        if (!(window.GBApi && typeof window.GBApi.standardSwitch === 'function')) { __app.toast('切换规范需在桌面版中使用'); return; }
        function doSwitch() {
          /* 先等本机自动存档落盘，再让主进程在当前窗口重载到目标规范 */
          return waitFlushForAction('切换规范').then(function (ok) {
            if (!ok) return;
            return window.GBApi.standardSwitch(id, isWindowBlank());
          }).then(function (r) {
            if (r && !r.ok) __app.toast('切换规范失败：' + ((r && r.error) || '未知错误'));
          }).catch(function (err) { __app.toast('切换规范失败：' + String((err && err.message) || err)); });
        }
        function doNewWindow() {
          /* 保留本窗口和当前未保存内容，目标规范另开独立窗口 */
          return waitFlushForAction('新开窗口').then(function (ok) {
            if (!ok) return;
            return window.GBApi.standardNew(id, isWindowBlank());
          }).then(function (r) {
            if (r && !r.ok) __app.toast('新开窗口失败：' + ((r && r.error) || '未知错误'));
          }).catch(function (err) { __app.toast('新开窗口失败：' + String((err && err.message) || err)); });
        }
        if (__app.beforeSwitchGuard) __app.beforeSwitchGuard(doSwitch, doNewWindow); else doSwitch();
      });
    }
    if (newPick && newMenu) {
      newPick.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        openMenu(newMenu, newPick, true);
      });
      newMenu.addEventListener('click', function (e) {
        var it = e.target.closest && e.target.closest('[data-std]');
        if (!it) return;
        e.preventDefault(); e.stopPropagation();
        var id = it.getAttribute('data-std');
        closeStdMenus();
        if (!id) return;
        if (id === __app.STD_ID || !(window.GBApi && typeof window.GBApi.standardNew === 'function')) { fileNew(); return; }
        Promise.resolve().then(function () { return waitFlushForAction('新建报告'); }).then(function (ok) {
          if (!ok) return;
          return window.GBApi.standardNew(id, isWindowBlank());
        }).then(function (r) {
          if (r && !r.ok) __app.toast('新建报告失败：' + ((r && r.error) || '未知错误'));
          else if (r && r.same && !r.newTab) fileNew();
        }).catch(function (err) { __app.toast('新建报告失败：' + String((err && err.message) || err)); });
      });
    }
    document.addEventListener('click', function (e) {
      if (!(e.target.closest && (e.target.closest('#stdName') || e.target.closest('#stdMenu') || e.target.closest('#btnNewPick') || e.target.closest('#newMenu')))) closeStdMenus();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeStdMenus();
    });
    /* 其他窗口/主进程发来的同规范开标签、跨规范路由打开文件 */
    if (window.GBApi && typeof window.GBApi.onNewTab === 'function') {
      window.GBApi.onNewTab(function () {
        __app.whenAppReady(function () {
          /* 跨规范“新建”新开的窗口启动时已自带一个未动过的空白标签：
             直接复用，避免初始空白 + win:new-tab 重复创建两个空白标签；有旧存档标签时仍追加一个空白标签 */
          if (isWindowBlank()) return;
          try { fileNew(); } catch (e) { }
        });
      });
    }
    if (window.GBApi && typeof window.GBApi.onOpenFile === 'function') {
      window.GBApi.onOpenFile(function (p) { if (p) __app.whenAppReady(function () { openReportPath(p); }); });
    }
  })();
  document.getElementById('btnCheck').addEventListener('click', __app.openReportCheck);
  /* 导出前检查弹层：点条目跳条文/定位首页字段；有阻断项时隐藏“仍然导出” */
  (function bindExportPrecheckUI() {
    var root = document.getElementById('pre');
    if (!root) return;
    var btnX = document.getElementById('preX');
    var btnBack = document.getElementById('preBack');
    var btnGo = document.getElementById('preGo');
    var btnCopy = document.getElementById('preCopy');
    var btnExport = document.getElementById('preExport');
    function closeIt() { __app.closePrecheck(); }
    if (btnX) btnX.addEventListener('click', closeIt);
    if (btnBack) btnBack.addEventListener('click', closeIt);
    if (btnCopy) btnCopy.addEventListener('click', function () { if (__app.PRECHECK_STATE.chk) __app.copyPrecheckList(__app.PRECHECK_STATE.chk); });
    if (btnExport) btnExport.addEventListener('click', function () { if (__app.PRECHECK_STATE.chk) __app.exportPrecheckDocx(__app.PRECHECK_STATE.chk); });
    if (btnGo) btnGo.addEventListener('click', function () {
      var target = __app.PRECHECK_STATE.target;
      __app.closePrecheck();
      if (target === 'all' && window.GBApi && window.GBApi.exportAll) __app.doExportAll();
      else if (target === 'shenzhen' && window.GBApi && window.GBApi.exportShenzhen) __app.doExportShenzhen();
      else if (target === 'review' && window.GBApi && window.GBApi.exportReview) __app.doExportReview();
      else if (window.GBApi && window.GBApi.exportDocx) __app.doExportDocx();
    });
    root.addEventListener('click', function (e) {
      if (e.target === root) { closeIt(); return; }
      var act = e.target.closest && e.target.closest('[data-pre-action]');
      if (act) {
        e.preventDefault();
        e.stopPropagation();
        var actName = act.getAttribute('data-pre-action');
        var fixed = false;
        if (actName === 'sync-level') fixed = __app.syncDeclaredLevel();
        else if (actName && actName.indexOf('sync-sz-basic:') === 0) fixed = __app.syncSzBasicFromAuto(actName.slice('sync-sz-basic:'.length));
        if (fixed) {
          var nextChk = __app.safeExportPrecheck(__app.PRECHECK_STATE.target);
          if (!nextChk) return;
          if (nextChk.items.length || __app.PRECHECK_STATE.mode === 'check') __app.showPrecheck(nextChk, __app.PRECHECK_STATE.mode);
          else closeIt();
        }
        return;
      }
      var item = e.target.closest && e.target.closest('[data-pre-id],[data-pre-focus]');
      if (!item) return;
      var pid = item.getAttribute('data-pre-id');
      var focus = item.getAttribute('data-pre-focus');
      var anchor = item.getAttribute('data-pre-anchor') || '';
      closeIt();
      if (pid && __app.BY[pid]) {
        __app.go('#/c/' + __app.BY[pid].ch + '/' + pid);
        if (anchor) __app.locatePrecheckAnchor(anchor);
        return;
      }
      __app.go('#/');
      function focusField(key) {
        var el = document.querySelector('#view [data-p="' + key + '"]');
        if (!el) el = document.querySelector('#view [data-mf-k="' + key + '"]');
        if (!el && key.indexOf('sz:') === 0) el = document.querySelector('#view [data-sz="' + key.slice(3) + '"]');
        if (!el) return;
        try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e2) { }
        try { el.focus(); } catch (e3) { }
      }
      if (focus) setTimeout(function () { focusField(focus); }, 80);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) {
        e.preventDefault();
        e.stopPropagation();
        closeIt();
      }
    }, true);
  })();

  /* 全部一起导出：应用内导出位置弹层（目录浏览 + 已有 docx + 覆盖/改名选择） */
  (function bindExportPickerUI() {
    var root = document.getElementById('expPick');
    if (!root) return;
    var pathEl = document.getElementById('expPath');
    var newRow = document.getElementById('expNewRow');
    var newName = document.getElementById('expNewName');
    function closeIt() { if (__app.expPick.busy) return; __app.expClosePicker(); }
    function goPath(p) { if (__app.expPick.busy) return; __app.expLoadDir(String(p || '').trim()); }
    function createFolder() {
      var nm = String(newName && newName.value || '').trim();
      if (!nm) { if (newName) newName.focus(); return; }
      if (!(window.GBApi && window.GBApi.exportMkdir)) return;
      window.GBApi.exportMkdir({ dir: __app.expPick.dir, name: nm }).then(function (r) {
        if (!r || !r.ok) { __app.toast('新建文件夹失败：' + ((r && r.error) || '未知错误')); return; }
        if (newRow) newRow.hidden = true;
        if (newName) newName.value = '';
        __app.expLoadDir(r.path || __app.expPick.dir);
      }).catch(function (e) { __app.toast('新建文件夹失败：' + ((e && e.message) || e)); });
    }
    var bx = document.getElementById('expX');
    var bc = document.getElementById('expCancel');
    var bok = document.getElementById('expOk');
    var bup = document.getElementById('expUp');
    var bgo = document.getElementById('expGo');
    var bnew = document.getElementById('expNew');
    var bnewOk = document.getElementById('expNewOk');
    var bnewCancel = document.getElementById('expNewCancel');
    if (bx) bx.addEventListener('click', closeIt);
    if (bc) bc.addEventListener('click', closeIt);
    if (bok) bok.addEventListener('click', __app.expConfirmExport);
    if (bup) bup.addEventListener('click', function () { if (__app.expPick.parent) goPath(__app.expPick.parent); });
    if (bgo) bgo.addEventListener('click', function () { goPath(pathEl && pathEl.value); });
    if (pathEl) pathEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); goPath(pathEl.value); }
    });
    if (bnew) bnew.addEventListener('click', function () {
      if (__app.expPick.busy) return;
      if (!newRow) return;
      newRow.hidden = false;
      if (newName) { newName.value = ''; try { newName.focus(); } catch (e) { } }
    });
    if (bnewCancel) bnewCancel.addEventListener('click', function () { if (newRow) newRow.hidden = true; });
    if (bnewOk) bnewOk.addEventListener('click', createFolder);
    if (newName) newName.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); createFolder(); }
      else if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (newRow) newRow.hidden = true;
      }
    });
    root.addEventListener('click', function (e) {
      if (e.target === root) { closeIt(); return; }
      var pl = e.target.closest && e.target.closest('[data-exp-place]');
      if (pl) { goPath(pl.getAttribute('data-exp-place')); return; }
      var dr = e.target.closest && e.target.closest('[data-exp-dir]');
      if (dr) { goPath(dr.getAttribute('data-exp-dir')); return; }
    });
    root.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.name === 'expMode') {
        __app.expPick.conflictMode = t.value === 'rename' ? 'rename' : 'overwrite';
        __app.expRenderTarget();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || root.hidden) return;
      if (newRow && !newRow.hidden) {
        e.preventDefault(); e.stopPropagation();
        newRow.hidden = true;
        return;
      }
      e.preventDefault(); e.stopPropagation();
      closeIt();
    }, true);
  })();

  /* 导出完成弹层：打开文件夹 / 逐份打开文档 / 关闭 */
  (function bindExportDoneUI() {
    var root = document.getElementById('expDone');
    if (!root) return;
    var body = document.getElementById('expDoneBody');
    var bx = document.getElementById('expDoneX');
    var bc = document.getElementById('expDoneClose');
    var bd = document.getElementById('expDoneDir');
    var bcp = document.getElementById('expDoneCopy');
    if (bx) bx.addEventListener('click', __app.closeExportDone);
    if (bc) bc.addEventListener('click', __app.closeExportDone);
    if (bd) bd.addEventListener('click', __app.openExportedDir);
    if (bcp) bcp.addEventListener('click', __app.copyExportedPaths);
    if (body) body.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-exp-open]');
      if (!btn) return;
      e.preventDefault();
      __app.openExportedFile(btn.getAttribute('data-exp-open'));
    });
    root.addEventListener('click', function (e) { if (e.target === root) __app.closeExportDone(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) {
        e.preventDefault(); e.stopPropagation();
        __app.closeExportDone();
      }
    }, true);
  })();

  /* 导入历史报告预览弹层 */
  (function bindImportPreviewUI() {
    var root = document.getElementById('impPreview');
    if (!root) return;
    function closeIt() { __app.PENDING_IMPORT = null; root.hidden = true; }
    function runAction(newTab) {
      var pj = __app.PENDING_IMPORT;
      if (!pj) { closeIt(); return; }
      if (pj.full && pj.data && pj.data.valid === false) {
        closeIt();
        __app.toast('导入失败：' + (pj.data.error || '这份文件不是本软件导出的报告，当前项目未改动'));
        return;
      }
      if (!newTab && pj.hasContent === false) {
        __app.toast(pj.full ? '未识别到有效内容，不能覆盖当前报告' : '未识别到有效内容，不能合并到当前报告');
        return;
      }
      if (newTab) {
        closeIt();
        __app.importIntoNewTab(pj.data, pj.full, pj.path);
        return;
      }
      /* 覆盖/合并必须落在打开预览时的那份报告上：若期间切了标签，先切回原报告；
         若原标签已关闭或同一标签内容已被别的文件替换，则拒绝覆盖，绝不套到错误报告。 */
      var curDoc = __app.DOCS[__app.ACTIVE] || null;
      if (pj.doc && (curDoc !== pj.doc || (pj.state && curDoc && curDoc.S !== pj.state))) {
        var idxD = __app.DOCS.indexOf(pj.doc);
        if (idxD >= 0 && pj.state && __app.DOCS[idxD].S === pj.state && curDoc !== pj.doc) {
          switchDoc(idxD);
        } else {
          closeIt();
          __app.toast('原报告内容已更换，无法覆盖导入；请重新选择文件并导入');
          return;
        }
      }
      closeIt();
      __app.applyImported(pj.data, pj.full, { silent: true });
      if (pj.full) __app.toast('已按历史报告覆盖当前项目，请核对内容');
      else __app.toast('PDF 文字内容已合并，请人工核对控制项与勾选');
    }
    var x = document.getElementById('ipvX');
    var cancel = document.getElementById('ipvCancel');
    var btnNew = document.getElementById('ipvNew');
    var btnOk = document.getElementById('ipvOk');
    if (x) x.addEventListener('click', closeIt);
    if (cancel) cancel.addEventListener('click', closeIt);
    if (btnNew) btnNew.addEventListener('click', function () { runAction(true); });
    if (btnOk) btnOk.addEventListener('click', function () { runAction(false); });
    root.addEventListener('click', function (e) { if (e.target === root) closeIt(); });
    document.addEventListener('keydown', function (e) {
      if (root.hidden) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeIt();
        return;
      }
      var k = String(e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === 'w' || k === 'o' || k === 'n')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        __app.toast('请先确认或取消导入预览');
      }
    }, true);
  })();

  /* 识别覆盖确认弹层：只填空格 / 覆盖导入 / 取消 */
  (function bindImpConflictUI() {
    var root = document.getElementById('impConflict');
    if (!root) return;
    function cancelIt() { if (!root.hidden) __app.closeImpConflict('cancel'); }
    var x = document.getElementById('cfX');
    var c = document.getElementById('cfCancel');
    var keep = document.getElementById('cfKeep');
    var over = document.getElementById('cfOverwrite');
    if (x) x.addEventListener('click', cancelIt);
    if (c) c.addEventListener('click', cancelIt);
    if (keep) keep.addEventListener('click', function () { __app.closeImpConflict('keep'); });
    if (over) over.addEventListener('click', function () { __app.closeImpConflict('overwrite'); });
    root.addEventListener('click', function (e) { if (e.target === root) cancelIt(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !root.hidden) {
        e.preventDefault();
        e.stopPropagation();
        cancelIt();
      }
    }, true);
  })();

  document.getElementById('fileImport').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try { openInto(rd.result, '', f.name); }
      catch (err) { __app.toast(String(err.message || err)); }
    };
    rd.readAsText(f); e.target.value = '';
  });

  /* 开启键绑定（拖入 .gbr / 从命令行或新窗口带文件启动） */
  function openReportText(text, filePath, fileName) {
    var oldFile = (__app.S && __app.S.file) || '';
    var res = applyFile(text);             /* 解析失败：保持当前内容不变 */
    if (!res || !res.ok) return;
    __app.S.__name = fileName || '';
    var v = __app.S.__view; delete __app.S.__view;
    bindDesktopPath(filePath || '');
    __app.markSaved();
    __app.flush();
    refreshSaveTag();
    restoreDocView(v);                     /* 回到这份文件保存时那一页 */
    var nm = filePath ? String(filePath).split(/[\\/]/).pop() : (fileName || '报告');
    __app.toast('已打开：' + nm);
    showMigrationNotice(res.migrations);
    if (oldFile && oldFile !== (filePath || '') && window.GBApi && window.GBApi.releaseFile) {
      var stillUsed = __app.DOCS.some(function (d) { return d && d.S && d.S !== __app.S && d.S.file === oldFile; });
      if (!stillUsed) { try { window.GBApi.releaseFile(oldFile).catch(function () { }); } catch (eRel) { } }
    }
  }
  function openReportPath(p, done) {
    if (!(window.GBApi && window.GBApi.readTextFile)) {
      __app.toast('桌面版才支持直接打开文件');
      if (done) done(false);
      return;
    }
    window.GBApi.readTextFile(p).then(function (r) {
      if (r && r.routed) { if (done) done(true); return; }
      if (!r || !r.ok) {
        __app.toast('打开失败：' + ((r && r.error) || '读取不到文件'));
        if (done) done(false);
        return;
      }
      try { openInto(r.content, r.path || p); if (done) done(true); }
      catch (e) { __app.toast('打开失败：' + String(e.message || e)); if (done) done(false); }
    }).catch(function () { if (done) done(false); });
  }

  /* 判断项目字段是否真的填过：数据体检会补 project.sz/rv = {} 这样的空容器，
     空对象/空数组不能当成“用户填过内容”，否则打开存档会把空白标签误当成已被占用 */
  function blankFieldVal(v) {
    if (v === '' || v == null) return true;
    if (Array.isArray(v)) return !v.some(function (x) { return !blankFieldVal(x); });
    if (typeof v === 'object') return !Object.keys(v).some(function (k) { return !blankFieldVal(v[k]); });
    return false;
  }
  /* ================= 打开文件：决定放哪个窗口 ================= */
  function stateTouched(st) {
    if (!st || typeof st !== 'object') return false;
    if (st.file) return true;
    var p = st.project || {};
    for (var k in p) {
      if (k === 'type') continue;      /* 首页会自动补默认建筑类型，空标签不算用户填过 */
      if (!blankFieldVal(p[k])) return true;
    }
    if (__app.evHasInput(st.tech) || __app.evHasInput(st.scene)) return true;
    var cm = st.c || {};
    for (var cid in cm) {
      var cst = cm[cid];
      if (!cst || typeof cst !== 'object') continue;
      if (cst.q !== '' && cst.q != null) return true;
      if (cst.v === 'y' || cst.v === 'n') return true;
      if (Array.isArray(cst.s) && cst.s.some(function (v) { return v !== '' && v != null; })) return true;
      if (__app.evHasInput(cst.ev) || __app.evHasInput(cst.att) || __app.evHasInput(cst.mt)) return true;
    }
    return false;
  }
  function docTouched() {
    if (__app.S.file) return true;
    if (__app.hasUnsaved()) return true;
    return stateTouched(__app.S);
  }

  (function bindDropOpen() {
    var mask = document.getElementById('dropMask');
    var depth = 0;
    function hasFiles(e) {
      return !!(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') > -1);
    }
    function isReportName(n) { return /\.(gbr|json)$/i.test(String(n || '')); }
    function isReport(f) { return isReportName(f && f.name); }
    /* 拖入中文文档（.wps/.et/.dwg 等）时系统给的 MIME 常为空；只按 MIME 猜会把它当成 .gbr 报告，
       弹出全屏“松开打开项目”并抢走评价要点卡片的拖拽高亮，所以要优先看第一个真实文件名。 */
    function dragFirstFileName(e) {
      try {
        var it = e.dataTransfer && e.dataTransfer.items && e.dataTransfer.items[0];
        if (it && it.kind === 'file' && it.getAsFile) {
          var f0 = it.getAsFile();
          if (f0 && f0.name) return String(f0.name);
        }
        var fs = e.dataTransfer && e.dataTransfer.files;
        if (fs && fs[0] && fs[0].name) return String(fs[0].name);
      } catch (err) { }
      return '';
    }
    /* 报告文件（.gbr/.json）无论拖到页面何处（包括条文卡片）都按“打开项目”处理，
       不能因为落在识别卡片上而跳过提示，否则会和卡片导入高亮冲突。 */
    function looksReport(e) {
      if (!hasFiles(e)) return false;
      var nm = dragFirstFileName(e);
      /* 拿不到文件名时不要按空 MIME 猜成 .gbr：.wps/.et/.dwg 等常为空 MIME，
         误显示“松开打开项目”还会抢走识别卡片高亮；报告文件真实拖入时能拿到文件名。 */
      return nm ? isReportName(nm) : false;
    }
    function hideMask() { depth = 0; if (mask) mask.hidden = true; }

    document.addEventListener('dragenter', function (e) {
      if (!looksReport(e)) return;
      /* 抢在“评价要点识别”的拖拽处理之前接管，否则它会把 dropEffect 设成 none，系统直接取消这次拖放 */
      e.preventDefault(); e.stopPropagation();
      depth++;
      if (mask) mask.hidden = false;
    }, true);
    document.addEventListener('dragover', function (e) {
      if (!looksReport(e)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    }, true);
    document.addEventListener('dragleave', function (e) {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth && mask) mask.hidden = true;
    });

    /* 捕获阶段先判：是报告文件就直接打开，不再交给“评价要点识别” */
    document.addEventListener('drop', function (e) {
      if (!hasFiles(e)) return;
      hideMask();
      var f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (!isReport(f)) return;
      e.preventDefault(); e.stopPropagation();

      var p = '';
      try { p = (window.GBApi && window.GBApi.pathOf) ? (window.GBApi.pathOf(f) || '') : (f.path || ''); } catch (err) { p = ''; }
      /* 拖入即打开：当前标签是空白就放进来，已有内容就新开一个标签，两份同时开着 */
      function accept(text) {
        try { openInto(text, p, f.name); }
        catch (err) { __app.toast('打开失败：' + String(err.message || err)); }
      }
      if (p && window.GBApi && window.GBApi.readTextFile) {
        window.GBApi.readTextFile(p).then(function (r) {
          if (r && r.routed) return;   /* 跨规范 .gbr：主进程已路由到对应规范窗口 */
          if (r && r.ok) accept(r.content);
          else __app.toast('打开失败：' + ((r && r.error) || '读取不到文件'));
        }).catch(function () { __app.toast('打开失败：读取不到文件'); });
        return;
      }
      var rd = new FileReader();
      rd.onload = function () { accept(rd.result); };
      rd.onerror = function () { __app.toast('读取文件失败'); };
      rd.readAsText(f);
    }, true);

    /* 拖拽离开窗口/取消时兜底收起提示 */
    window.addEventListener('blur', hideMask);
  })();

  /* 纯净空窗判定：单标签、未绑定文件、无任何用户输入/导入/识别内容；供切规范复用窗口与主进程路由使用 */
  function isWindowBlank() {
    try {
      if (typeof __app.DOCS === 'undefined' || !__app.DOCS || __app.DOCS.length !== 1) return false;
      if (!__app.S) return true;
      if (__app.S.file || __app.S.__name) return false;
      if (docTouched()) return false;
      return true;
    } catch (e) { return false; }
  }
  /* ================= 顶栏标签：同一窗口切换多份报告 ================= */
  function pushWinLabel() {
    if (!(window.GBApi && window.GBApi.winLabel)) return;
    var nm = (__app.S.project && __app.S.project.name) ? String(__app.S.project.name).trim() : '';
    var file = __app.S.file ? String(__app.S.file).split(/[\\/]/).pop() : '';
    window.GBApi.winLabel({ label: nm || file || '未命名报告', file: __app.S.file || '', blank: isWindowBlank() });
  }

  /* 启动绑定：Ctrl+S 保存、Ctrl+Shift+S 另存为、Ctrl+O 再开一份、Ctrl+W 关标签（只剩一个时走关窗确认） */
  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    var k = String(e.key || '').toLowerCase();
    if (window.GBModal && window.GBModal.anyOpen()) {
      if (k === 's' || k === 'o' || k === 'w' || k === 'u') { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (k === 's') { e.preventDefault(); e.stopPropagation(); fileSave(e.shiftKey); }
    else if (k === 'o' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); fileOpen(); }
    else if (k === 'w' && !e.shiftKey) {
      e.preventDefault(); e.stopPropagation();
      if (__app.DOCS.length > 1) closeDoc(__app.ACTIVE);
      else if (window.GBApi && window.GBApi.requestCloseWindow) window.GBApi.requestCloseWindow();
      else window.close();
    }
    /* 桌面版由菜单加速键触发 menu:update；这里补一条，菜单被隐藏或环境没有菜单时 Ctrl+U 也能打开更新面板 */
    else if (k === 'u' && !e.shiftKey && window.__openUpdate) { e.preventDefault(); e.stopPropagation(); window.__openUpdate('check'); }
  }, true);
    return {
      saveGuard: saveGuard, serializeOf: serializeOf, curView: curView, serialize: serialize, parseReport: parseReport, applyFile: applyFile,
      updateTitle: updateTitle, baseName: baseName, normFilePathKey: normFilePathKey, docName: docName, docDirty: docDirty, refreshSaveTag: refreshSaveTag,
      renderTabs: renderTabs, stashDoc: stashDoc, gotoHash: gotoHash, switchScrollTimer: switchScrollTimer, switchSeq: switchSeq, cancelSwitchScroll: cancelSwitchScroll,
      switchDoc: switchDoc, restoreDocView: restoreDocView, findDocByFilePath: findDocByFilePath, addReportTab: addReportTab, openInto: openInto, closeDoc: closeDoc,
      bindTabs: bindTabs, bindDesktopPath: bindDesktopPath, fileNew: fileNew, fileOpen: fileOpen, fileSave: fileSave, openReportText: openReportText,
      openReportPath: openReportPath, blankFieldVal: blankFieldVal, stateTouched: stateTouched, docTouched: docTouched, isWindowBlank: isWindowBlank, pushWinLabel: pushWinLabel
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
