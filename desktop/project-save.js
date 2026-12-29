'use strict';
/* .gbr 保存前大小校验与自动备份失败提示：主进程统一生成，前端原样展示。 */
const DEFAULT_MAX_BYTES = 120 * 1024 * 1024;

function contentBytes(content) {
  if (Buffer.isBuffer(content)) return content.length;
  if (content == null) return 0;
  return Buffer.byteLength(String(content), 'utf8');
}

function checkProjectContent(content, maxBytes) {
  const limit = maxBytes > 0 ? maxBytes : DEFAULT_MAX_BYTES;
  const bytes = contentBytes(content);
  if (bytes > limit) {
    const maxMb = Math.round(limit / 1048576);
    const gotMb = Math.ceil(bytes / 1048576);
    return {
      ok: false,
      bytes: bytes,
      limit: limit,
      error: '项目文件过大（' + gotMb + 'MB，上限 ' + maxMb + 'MB），未保存；请删除不需要的效果图/附件或拆分项目后再保存'
    };
  }
  return { ok: true, bytes: bytes, limit: limit };
}

function backupFailureText(err) {
  const code = err && err.code;
  if (code === 'GB_BACKUP_TOO_LARGE') {
    return '旧项目超过自动备份大小上限（120MB），本次未生成旧版本备份';
  }
  const msg = String((err && err.message) || err || '未知错误');
  return '旧版本自动备份失败：' + msg;
}

module.exports = {
  DEFAULT_MAX_BYTES: DEFAULT_MAX_BYTES,
  contentBytes: contentBytes,
  checkProjectContent: checkProjectContent,
  backupFailureText: backupFailureText
};