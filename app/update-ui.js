/* 联网更新设置与发布面板（自 app.js 拆出，由宿主注入 flush） */
(function (root) {
  'use strict';
  root.GBUpdateUI = function (env) {
    var flush = (env && env.flush) || function () { };
/* ================= 联网更新（置于主 IIFE 内，共享 flush() 以便安装前可靠落盘） ================= */
(function () {
  var root = document.getElementById('upd');
  if (!root || !(window.GBApi && window.GBApi.update)) return;
  var api = window.GBApi.update;
  var $ = function (id) { return document.getElementById(id); };
  var cur = { version: '', packaged: false, cfg: null };
  var pending = null;

  function fmtSize(n) {
    if (!n) return '';
    if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function setState(text, cls) {
    var s = $('updStatus');
    s.textContent = text;
    s.className = 'upd-state' + (cls ? ' ' + cls : '');
  }
  function setBar(p) { $('updBar').style.width = Math.max(0, Math.min(100, p || 0)) + '%'; }

  function open(tab, keepState) {
    root.hidden = false;
    switchTab(tab || 'check');
    api.info().then(function (r) {
      if (!r || !r.ok) return;
      cur = r;
      /* 「发布更新」只在开发目录可用：打包版藏掉这个标签，停在发布页就切回检查页 */
      var pubTab = root.querySelector('.upd-tab[data-tab="publish"]');
      if (pubTab) pubTab.hidden = !!r.packaged;
      if (r.packaged) switchTab('check');
      $('updCur').textContent = '当前版本 v' + r.version;
      fillCfg(r.cfg || {});
      var v = String(r.version).split('.');
      $('pubVer').value = v.slice(0, 2).join('.') + '.' + ((parseInt(v[2] || '0', 10) || 0) + 1);
    }).catch(function (e) {
      if (!keepState) {
        $('updGoBtn').hidden = true;
        setState('读取更新信息失败：' + ((e && e.message) || e || '未知错误') + '\n可点“检查更新”重试。', 'err');
      }
    });
  }
  function close() { root.hidden = true; }

  /* 启动静默检查已拿到新版信息：直接打开更新面板并填充，避免用户再点一次“检查更新” */
  function showFound(info, current, autoStart) {
    if (!info || !info.version) return false;
    open('check', true);
    if (current) $('updCur').textContent = '当前版本 v' + current;
    pending = info;
    $('updGoBtn').hidden = false;
    $('updGoBtn').disabled = false;
    setBar(0);
    setState('发现新版本 v' + info.version + '（当前 v' + (current || '') + '）' +
      (info.size ? '\n安装包 ' + fmtSize(info.size) : '') + '\n将下载整包并自动重启完成更新。', 'ok');
    $('updNotes').textContent = (info.notes || '').slice(0, 4000) || '（本版本没有填写更新说明）';
    if (autoStart) go();
    return true;
  }

  function switchTab(tab) {
    if (cur.packaged && tab === 'publish') tab = 'check';
    [['check', 'updPaneCheck'], ['publish', 'updPanePub']].forEach(function (p) {
      $(p[1]).hidden = p[0] !== tab;
    });
    Array.prototype.forEach.call(root.querySelectorAll('.upd-tab'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
  }

  function fillCfg(c) {
    $('cfgMode').value = c.mode || 'github';
    $('cfgOwner').value = c.owner || '';
    $('cfgRepo').value = c.repo || '';
    $('cfgUrl').value = c.manifestUrl || '';
    $('cfgToken').value = c.hasToken ? '******' : '';
  }

  function check() {
    $('updGoBtn').hidden = true;
    $('updNotes').textContent = '';
    setBar(0);
    setState('正在检查更新…');
    api.check().then(function (r) {
      if (!r || !r.ok) {
        setState('检查失败：' + ((r && r.error) || '网络不可用') + '\n可点“更新源设置”修改更新地址。', 'err');
        return;
      }
      var info = r.info || {};
      if (!info.hasUpdate) {
        setState('已是最新版本（v' + r.current + '）。', 'ok');
        return;
      }
      pending = info;
      setState('发现新版本 v' + info.version + '（当前 v' + r.current + '）' +
        (info.size ? '\n安装包 ' + fmtSize(info.size) : '') + '\n将下载整包并自动重启完成更新。', 'ok');
      $('updNotes').textContent = (info.notes || '').slice(0, 4000) || '（本版本没有填写更新说明）';
      $('updGoBtn').hidden = false;
      $('updGoBtn').disabled = false;
    }).catch(function (e) {
      setState('检查失败：' + ((e && e.message) || e || '未知错误') + '\n可点“更新源设置”修改更新地址。', 'err');
    });
  }

  function go() {
    if (!pending) return;
    $('updGoBtn').disabled = true;
    setState('正在下载 v' + pending.version + ' … 0%');
    api.download(pending).then(function (r) {
      if (!r || !r.ok) {
        setState('下载失败：' + ((r && r.error) || '未知错误'), 'err');
        $('updGoBtn').disabled = false;
        return;
      }
      setBar(100);
      setState('下载完成，正在保存当前报告并安装…\n安装过程中窗口会消失几秒，随后自动重新打开。', 'ok');
      /* 安装会退出程序：先把未保存的报告落盘，避免更新把这几分钟的修改带走。
         自动存档超时/失败时不启动安装，保留当前窗口和下载结果，避免未确认就退出。 */
      Promise.resolve().then(function () { return flush(); }).then(function (fr) {
        if (!(fr === true || (fr && fr.ok === true))) {
          setState((fr && fr.timeout ? '本机自动存档写入超时' : '本机自动存档失败：' + ((fr && fr.error) || '写盘未确认')) +
            '，已取消安装并保留当前窗口；请稍后重试。', 'err');
          $('updGoBtn').disabled = false;
          return;
        }
        api.apply({ zipPath: r.file }).then(function (ar) {
          if (ar && ar.ok) return;
          /* 安装没启动成功（校验失败/目录不可写/已有任务等）：把原因显示出来并恢复按钮 */
          setState('安装启动失败：' + ((ar && ar.error) || '未知错误') + '\n可重新点“检查更新”后再试。', 'err');
          $('updGoBtn').disabled = false;
        }).catch(function (e) {
          setState('安装启动失败：' + ((e && e.message) || e || '未知错误') + '\n可重新点“检查更新”后再试。', 'err');
          $('updGoBtn').disabled = false;
        });
      }, function (fe) {
        setState('本机自动存档失败：' + ((fe && fe.message) || fe || '写盘未确认') +
          '，已取消安装并保留当前窗口；请稍后重试。', 'err');
        $('updGoBtn').disabled = false;
      });
    }).catch(function (e) {
      setState('下载失败：' + ((e && e.message) || e || '未知错误'), 'err');
      $('updGoBtn').disabled = false;
    });
  }

  api.onProgress(function (p) {
    if (!p) return;
    setBar(p.percent);
    setState('正在下载 v' + (pending ? pending.version : '') + ' … ' + p.percent + '%  (' +
      fmtSize(p.received) + (p.total ? ' / ' + fmtSize(p.total) : '') + ')');
  });

  api.onLog(function (line) {
    var box = $('pubLog');
    box.textContent += (box.textContent ? '\n' : '') + line;
    box.scrollTop = box.scrollHeight;
  });

  function publish() {
    var ver = ($('pubVer').value || '').trim();
    if (!/^\d+\.\d+(\.\d+)?$/.test(ver)) { $('pubLog').textContent = '版本号格式不对，应形如 1.0.1'; return; }
    $('pubBtn').disabled = true;
    $('pubLog').textContent = '开始发布 v' + ver + ' …';
    api.publish({ version: ver, notes: $('pubNotes').value || '', skipBuild: $('pubSkipBuild').checked })
      .then(function (r) {
        $('pubBtn').disabled = false;
        if (!r || !r.ok) { $('pubLog').textContent += '\n✗ 发布失败：' + ((r && r.error) || '未知错误'); return; }
        $('pubLog').textContent += '\n✓ 已发布：' + (r.url || r.file);
      }).catch(function (e) {
        $('pubBtn').disabled = false;
        $('pubLog').textContent += '\n✗ 发布失败：' + ((e && e.message) || e || '未知错误');
      });
  }

  $('updClose').addEventListener('click', close);
  root.addEventListener('mousedown', function (e) { if (e.target === root) close(); });
  Array.prototype.forEach.call(root.querySelectorAll('.upd-tab'), function (b) {
    b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
  });
  $('updCheckBtn').addEventListener('click', check);
  $('updGoBtn').addEventListener('click', go);
  $('updCfgBtn').addEventListener('click', function () { $('updCfg').hidden = !$('updCfg').hidden; });
  $('cfgSave').addEventListener('click', function () {
    api.config({
      mode: $('cfgMode').value, owner: $('cfgOwner').value.trim(), repo: $('cfgRepo').value.trim(),
      manifestUrl: $('cfgUrl').value.trim(), token: $('cfgToken').value.trim()
    }).then(function (r) {
      if (r && r.ok) { fillCfg(r.cfg); setState('更新源已保存，可以点“检查更新”了。', 'ok'); }
      else setState('更新源保存失败：' + ((r && r.error) || '未知错误'), 'err');
    }).catch(function (e) {
      setState('更新源保存失败：' + ((e && e.message) || e || '未知错误'), 'err');
    });
  });
  $('pubBtn').addEventListener('click', publish);
  var bu = document.getElementById('btnUpdate');
  if (bu) bu.addEventListener('click', function () { open('check'); });
  window.__openUpdate = open;
  window.__openUpdateFound = showFound;
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !root.hidden) close();
  });
})();
  };
})(typeof window !== 'undefined' ? window : globalThis);
