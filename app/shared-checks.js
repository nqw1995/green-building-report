/* 两套规范共用的导出前基础检查（名称、单位、效果图等）。
   仅放真正通用的基础规则；各规范专项检查（控制项、必达分、得分一致性等）留在各自模块。 */
(function (root) {
  'use strict';
  function txt(v) { return String(v == null ? '' : v).trim(); }

  /* info:
     projectName: 项目名称
     builder: 建设单位（建设单位名称）
     hasSceneImage: 是否有项目效果图（按各规范自己的图片字段传入）
     requireBuilder: 是否检查建设单位（默认 true）
     checkSceneImage: 是否检查效果图（默认 false，只有模板需要效果图的规范开启）
     nameDetail/builderTitle/builderDetail/sceneTitle/sceneDetail: 可覆盖提示文案 */
  function baseIssues(info) {
    info = info || {};
    var out = [];
    if (!txt(info.projectName)) {
      out.push({
        code: 'name', level: 'error', focus: 'name',
        title: '项目名称未填写',
        detail: info.nameDetail || '项目名称是必填项，会写入封面和导出文件名。'
      });
    }
    if (info.requireBuilder !== false && !txt(info.builder)) {
      out.push({
        code: 'builder', level: 'warn', focus: 'builder',
        title: info.builderTitle || '建设单位名称未填写',
        detail: info.builderDetail || '建设单位名称未填写。'
      });
    }
    if (info.checkSceneImage && !info.hasSceneImage) {
      out.push({
        code: 'sceneImg', level: 'warn', focus: 'scene',
        title: info.sceneTitle || '尚未上传项目效果图',
        detail: info.sceneDetail || '模板封面/表 1 将保留占位图。'
      });
    }
    return out;
  }

  var api = { baseIssues: baseIssues };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GBSharedChecks = api;
})(typeof window !== 'undefined' ? window : globalThis);