/* GB/T 50878-2013 工业自评估：自动存档调度与 v2 增量补丁（由 ind-app 注入窗口状态与 IPC） */
(function (root) {
  'use strict';
  root.GBIndAutosave = {
    create: function (deps) {
      deps = deps || {};
      var IO = deps.io;
      var STD_ID = deps.stdId || 'gb50878-2013';
      var KEY = deps.key;
      var getDocs = deps.getDocs;
      var getActive = deps.getActive;
      var isLocalOnly = deps.isLocalOnly || function () { return false; };
      var normalizeState = deps.normalizeState || function (s) { return IO && IO.normalizeState ? IO.normalizeState(s) : s; };
      var updateSaveTag = deps.updateSaveTag || function () { };
      var getToast = deps.getToast || function () { return function () { }; };
      var getApi = deps.getApi || function () { return root.GBApi; };
      var getStorage = deps.getStorage || function () { return root.localStorage; };
      var makeDocId = deps.newDocId || function () { return 'd' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36); };

      var auto = {
        ok: false, err: '', retrying: false, saving: false, seq: 0,
        timer: null
      };

      /* 标签正文按需缓存：未改动的标签直接复用上次序列化结果，v2 存档只重写变化的那一个 */
      function ensureDocBody(d) {
        if (!d) return '{}';
        if (typeof d._body !== 'string' || d._bodyDirty) {
          d._body = JSON.stringify(normalizeState(d.state));
          d._bodyDirty = false;
        }
        return d._body;
      }
      /* 保存竞态判断用：不能依赖可能尚未失效的正文缓存，重新按当前状态取一份稳定签名 */
      function docStateSig(d) {
        if (!d || !d.state) return '';
        try { return JSON.stringify(normalizeState(d.state)); }
        catch (e) { return ensureDocBody(d); }
      }
      function invalidateDocBody(d) {
        if (d) d._bodyDirty = true;
      }
      function sessionJson() {
        var DOCS = getDocs();
        return JSON.stringify({
          v: 1, stdId: STD_ID, active: getActive(),
          docs: DOCS.map(function (d) {
            return {
              id: d.id, file: d.file || '', dirty: !!d.dirty,
              hash: /^#\//.test(d.hash || '') ? d.hash : '#/',
              scroll: Math.max(0, Math.round(Number(d.scroll) || 0)),
              state: normalizeState(d.state)
            };
          })
        });
      }
      function buildAutosavePatch() {
        var DOCS = getDocs(), order = [], meta = {}, changed = [];
        DOCS.forEach(function (d) {
          if (!d.id) d.id = makeDocId();
          order.push(d.id);
          meta[d.id] = {
            file: typeof d.file === 'string' ? d.file : '',
            dirty: !!d.dirty,
            hash: /^#\//.test(d.hash || '') ? d.hash : '#/',
            scroll: Math.max(0, Math.round(Number(d.scroll) || 0))
          };
          var body = ensureDocBody(d);
          if (body !== d._syncedBody) changed.push({ id: d.id, body: body });
        });
        return { active: getActive(), order: order, meta: meta, changed: changed };
      }
      function scheduleAutosave() {
        clearTimeout(auto.timer);
        auto.timer = setTimeout(function () { flushAutosave(); }, 280);
      }
      function autoErrorText(err) {
        if (err && typeof err === 'object') {
          if (err.error) return String(err.error);
          if (err.message) return String(err.message);
        }
        if (typeof err === 'string' && err) return err;
        return '自动存档写入失败';
      }
      function failAutosave(seq, err) {
        var msg = autoErrorText(err);
        if (seq === auto.seq) {
          auto.ok = false;
          auto.saving = false;
          auto.err = msg;
          updateSaveTag();
        }
        return { ok: false, error: msg };
      }
      function flushAutosaveLegacy(seq) {
        var txt = sessionJson();
        var localErr = '';
        try { getStorage().setItem(KEY, txt); } catch (e) { localErr = '本地草稿写入失败：' + autoErrorText(e); }
        var api = getApi();
        if (api && api.autosaveSet) {
          return Promise.resolve(api.autosaveSet(txt)).then(function (r) {
            if (r && r.ok) {
              if (seq === auto.seq) { auto.ok = true; auto.saving = false; auto.err = ''; updateSaveTag(); }
              return r;
            }
            return failAutosave(seq, (r && r.error) ? r.error : (localErr || '自动存档写入失败'));
          }).catch(function (e) {
            return failAutosave(seq, e);
          });
        }
        if (localErr) return Promise.resolve(failAutosave(seq, localErr));
        if (seq === auto.seq) { auto.ok = true; auto.saving = false; auto.err = ''; updateSaveTag(); }
        return Promise.resolve({ ok: true, local: true });
      }
      function flushAutosave() {
        clearTimeout(auto.timer);
        var seq = ++auto.seq;
        if (isLocalOnly()) {
          auto.ok = false;
          auto.saving = false;
          auto.err = '';
          updateSaveTag();
          return Promise.resolve({ ok: true, local: true });
        }
        auto.saving = true;
        auto.err = '';
        updateSaveTag();
        var api = getApi();
        if (api && api.autosavePatch) {
          var patch = buildAutosavePatch();
          return Promise.resolve(api.autosavePatch(patch)).then(function (r) {
            if (r && r.local) return flushAutosaveLegacy(seq);
            if (r && r.ok) {
              if (seq === auto.seq) {
                auto.ok = true;
                auto.saving = false;
                auto.err = '';
                var DOCS = getDocs();
                patch.changed.forEach(function (c) {
                  for (var i = 0; i < DOCS.length; i++) {
                    if (DOCS[i] && DOCS[i].id === c.id && DOCS[i]._body === c.body && !DOCS[i]._bodyDirty) DOCS[i]._syncedBody = c.body;
                  }
                });
                try { getStorage().removeItem(KEY); } catch (e) { }
                updateSaveTag();
              }
              return r;
            }
            return failAutosave(seq, r || '自动存档写入失败');
          }).catch(function (e) {
            return failAutosave(seq, e);
          });
        }
        return flushAutosaveLegacy(seq);
      }
      function retryAutosave() {
        if (isLocalOnly() || auto.retrying) return;
        auto.retrying = true;
        updateSaveTag();
        Promise.resolve(flushAutosave()).then(function (r) {
          auto.retrying = false;
          updateSaveTag();
          if (r && r.ok) getToast()('自动存档已恢复');
          else getToast()('自动存档仍失败，请立即手动保存');
        }).catch(function (e) {
          auto.retrying = false;
          auto.ok = false;
          auto.saving = false;
          auto.err = autoErrorText(e);
          updateSaveTag();
          getToast()('自动存档仍失败，请立即手动保存');
        });
      }

      auto.ensureDocBody = ensureDocBody;
      auto.docStateSig = docStateSig;
      auto.invalidateDocBody = invalidateDocBody;
      auto.sessionJson = sessionJson;
      auto.buildAutosavePatch = buildAutosavePatch;
      auto.scheduleAutosave = scheduleAutosave;
      auto.flushAutosave = flushAutosave;
      auto.retryAutosave = retryAutosave;
      auto.errorText = autoErrorText;
      return auto;
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GBIndAutosave;
})(typeof window !== 'undefined' ? window : globalThis);