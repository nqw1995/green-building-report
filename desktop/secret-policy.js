'use strict';
/* API Key 保存状态策略：独立纯函数便于回归测试。
   - has=false 时明确未保存；
   - 未提供当前 API 地址（老调用）或旧数据无 origin 时沿用原行为（match=true）；
   - 当前地址与保存 Key 时的 endpoint 不一致时 match=false，并给出可直接展示的中文原因。 */

function judgeSecretOrigin(has, savedOrigin, endpointId, invalidBase) {
  if (!has) return { has: false, match: false, reason: '' };
  if (invalidBase) {
    return { has: true, match: false, reason: '当前 API 地址不合法，无法沿用已保存的 API Key，请先修正地址或重新输入 Key 并保存' };
  }
  if (!endpointId) return { has: true, match: true, reason: '' };
  const saved = String(savedOrigin || '');
  const match = !saved || saved === String(endpointId);
  return {
    has: true,
    match: match,
    reason: match ? '' : '已保存的 API Key 绑定原接口地址，当前地址已变更，请重新输入 Key 并保存'
  };
}

module.exports = { judgeSecretOrigin: judgeSecretOrigin };