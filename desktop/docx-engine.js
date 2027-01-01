/* docx 引擎：在原模板 document.xml 中按「单元格/段落全局序号」写入内容，保留全部格式 */
const fs = require('fs');
const zipSafe = require('./zip-safe.js');

const RE_TC = /<w:tc(?=[\s>])|<\/w:tc>/g;
const RE_P = /<w:p(?=[\s>])|<\/w:p>/g;
const RE_WT = /(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g;
const RE_RUN = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;

function escXml(s) {
  return String(s == null ? '' : s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function escLinesXml(s) {
  return String(s == null ? '' : s).split(/\r?\n/).map(escXml).join('</w:t><w:br/><w:t xml:space="preserve">');
}

/* 模板输入占位文字存在多种写法（「单击此处输入文字」「单击或点击此处输入文字」，末尾
   有无句号也不统一，如 50378 模板 5.1.7/5.1.9/5.2.2/8.1.2/8.1.3 与其余条文的写法不同）。
   匹配占位时按同一类占位处理，避免占位没被替换、真内容反而追加在占位前面。 */
function normPhText(s) {
  return String(s == null ? '' : s).replace(/\s|\u3000|&#160;|&nbsp;/g, '').replace(/[。.]+$/, '');
}
/* 模板里的空白占位写法全量清单：除常见的「点击填写 / 单击此处输入文字」外，
   50378 自评得分列还有独立的「输入」（76 格 FORMTEXT），50878 有「单击此处输入名称」
   「单击此处粘贴图片」等；这些都不能原样出现在导出的报告里。 */
const PH_WORD_SRC = '点击填写|单击填写|单击此处输入文字|单击或点击此处输入文字|点击或单击此处输入文字|单击此处输入名称|单击此处粘贴图片|选择一项';
const PH_EXACT_RE = new RegExp('^(?:' + PH_WORD_SRC + '|输入)$');
const PH_EMBED_RE = new RegExp('(?:' + PH_WORD_SRC + ')[。.]?', 'g');
function blankKeyText(s) {
  return String(s == null ? '' : s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s|\u3000|&#160;|&nbsp;/g, '').replace(/[。.]+$/, '');
}
function isBlankPlaceholder(s) {
  return PH_EXACT_RE.test(blankKeyText(s));
}
function phEquivalent(actual, ph) {
  if (actual === ph) return true;
  if (ph == null) return false;
  const a = normPhText(actual), p = normPhText(ph);
  if (a === p) return true;
  /* 模板里同类空白输入占位有「点击填写 / 单击填写 / 单击此处输入文字 / 单击或点击此处输入文字 / 选择一项 / 输入」
     多种写法，导出清空或填值时都按同一类占位处理，避免占位没匹配上而把“点击填写”原样留在报告里 */
  return isBlankPlaceholder(a) && isBlankPlaceholder(p);
}
/* 填空占位清空后仍要保留原来的空白宽度（以及模板 run 自带的单下划线）：
   将每个非空白字符换成一个全角空格，和原占位一样宽，不会缩成零宽导致下划线消失。 */
function blankSpacesForPh(txt) {
  const n = String(txt == null ? '' : txt)
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/[\s\u3000]/g, '').length;
  return '\u3000'.repeat(Math.max(1, n));
}
function setTInner(open, inner, close) {
  let o = open;
  if (inner && (/^[\s\u3000]/.test(inner) || /[\s\u3000]$/.test(inner) || /^<w:br\b/.test(inner)) && !/xml:space=/.test(o)) {
    o = o.replace(/^<w:t\b/, '<w:t xml:space="preserve"');
  }
  return o + inner + close;
}
/* 收尾兜底：模板里没有任何数据映射的占位格（如重复的合计格、被建筑类型过滤掉的整行、
   某些下拉占位），导出时不能把「点击填写 / 输入 / 选择一项」原样留在报告里，统一清成空白。
   段落内嵌的输入位（如「（原因____）」「数量____个」）清空占位后保留等宽空白和模板下划线；
   表格单元格内的空白格仍按原来的清爽空白处理，避免非适用行/空分格出现多余下划线，
   旧式 FORMTEXT 窗体域的域代码与下划线也一并清掉。
   同时处理：
   1) 同一段落由多个 run 拼成的占位（50878 的「单击此处输入名称」「单击此处粘贴图片。」）；
   2) FF 窗体域 w:default 默认值，否则 Word/WPS 打开时可能用默认值把「点击填写」再显示出来。 */
function clearResidualPlaceholders(xml) {
  const WT_ONE = /(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g;
  const src = String(xml);
  const rawCells = scan(src, new RegExp(RE_TC.source, 'g')).sort(function (a, b) { return a[0] - b[0]; });
  const cellRanges = [];
  rawCells.forEach(function (r) {
    const n = cellRanges.length;
    if (n && r[0] <= cellRanges[n - 1][1]) {
      if (r[1] > cellRanges[n - 1][1]) cellRanges[n - 1][1] = r[1];
    } else {
      cellRanges.push([r[0], r[1]]);
    }
  });
  const inCell = function (pos) {
    let lo = 0, hi = cellRanges.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cellRanges[mid][0] <= pos) {
        if (pos < cellRanges[mid][1]) return true;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return false;
  };
  const phAny = new RegExp(PH_WORD_SRC);
  const clearRun = function (run, allowBlank) {
    return run.replace(RE_WT, function (all, open, inner, close) {
      if (isBlankPlaceholder(inner)) {
        if (allowBlank) return setTInner(open, blankSpacesForPh(inner), close);
        return open + close;
      }
      if (phAny.test(inner)) {
        const cleaned = inner.replace(PH_EMBED_RE, '');
        if (cleaned !== inner) return setTInner(open, cleaned, close);
      }
      return all;
    });
  };
  const paraRe = /<w:p(?:\s[^>]*)?>(?:(?!<w:p(?=[\s>]))[\s\S])*?<\/w:p>/g;
  let out = '', last = 0, pm;
  while ((pm = paraRe.exec(src)) !== null) {
    const par = pm[0], pos = pm.index;
    const allowBlank = !inCell(pos);
    let seg = par.replace(new RegExp(RE_RUN.source, 'g'), function (run) {
      return clearRun(run, allowBlank);
    });
    const full = (par.match(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g) || [])
      .map(function (s) { return s.replace(/<[^>]+>/g, ''); }).join('');
    if (isBlankPlaceholder(full)) {
      if (allowBlank) {
        seg = seg.replace(new RegExp(RE_RUN.source, 'g'), function (run) {
          return run.replace(RE_WT, function (all, open, inner, close) {
            if (!inner || !/[^\s\u3000]/.test(inner)) return all;
            return setTInner(open, blankSpacesForPh(inner), close);
          });
        });
      } else {
        seg = seg.replace(/(<w:t(?:\s[^>]*)?>)[^<]*(<\/w:t>)/g, '$1$2');
        /* 表格单元格里的占位是旧式 FORMTEXT 窗体域时，只清文字会留下域代码和
           模板下划线（空白格出现一条短下划线），这里一并清掉。 */
        if (/<w:(?:fldChar|instrText)\b/.test(seg)) {
          seg = stripFormFieldCodes(seg).replace(RE_RUN, stripRunUnderline);
        }
      }
    }
    out += src.slice(last, pos) + seg;
    last = pos + par.length;
  }
  out += src.slice(last);
  out = out.replace(WT_ONE, function (all, open, txt, close) {
    if (isBlankPlaceholder(txt)) return open + close;
    if (phAny.test(txt)) {
      const cleaned = txt.replace(PH_EMBED_RE, '');
      if (cleaned !== txt) return setTInner(open, cleaned, close);
    }
    return all;
  });
  out = out.replace(/(<w:default\b[^>]*\bw:val=")([^"]*)("[^>]*\/>)/g, function (all, p1, val, p3) {
    return isBlankPlaceholder(val) ? p1 + p3 : all;
  });
  return out;
}

/* 扫描开始/结束标签，返回 [[start,end]]（顺序 = 文档顺序），兼容自闭合标签如 <w:p/> */
function scan(xml, re) {
  const opens = [];
  const out = [];
  let m;
  while ((m = re.exec(xml)) !== null) {
    if (m[0].charAt(1) === '/') {
      const s = opens.pop();
      if (s != null) out.push([s, m.index + m[0].length]);
    } else {
      const gt = xml.indexOf('>', m.index);
      if (gt > m.index && xml.charAt(gt - 1) === '/') {
        out.push([m.index, gt + 1]);
      } else {
        opens.push(m.index);
      }
    }
  }
  return out;
}

const indexCells = (xml) => scan(xml, new RegExp(RE_TC.source, 'g'));
const indexParas = (xml) => scan(xml, new RegExp(RE_P.source, 'g'));
const RE_TR = /<w:tr(?=[\s>])|<\/w:tr>/g;
const indexRows = (xml) => scan(xml, new RegExp(RE_TR.source, 'g'));

function hasRealText(seg) {
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  let m;
  while ((m = re.exec(seg)) !== null) {
    if (m[1].replace(/\s|&#160;|&nbsp;/g, '')) return true;
  }
  return false;
}

/* 模板里的复选框是 Word 旧式 ActiveX 控件（w:object > w:control，渲染成一个方框图片）。
   程序填充是往单元格写「√/□」文字；若不清掉这个控件，报告里就会出现两个方框。
   这里把含 w:control 的 object 整体去掉，只保留程序写入的方框/对勾文字。 */
/* 按标签深度整块移除 <tag>...</tag>（含嵌套，如文本框里的 w:drawing 套 w:drawing）。
   非贪婪正则会在第一个 </tag> 截断嵌套块、留下孤立的闭合标签把 XML 弄坏。 */
function stripTagBlocks(seg, tag, decide) {
  if (seg.indexOf('<' + tag) < 0) return seg;
  const re = new RegExp('<(\\/?)' + tag + '(?=[\\s>/])[^>]*?(/?)>', 'g');
  let out = '', last = 0, depth = 0, start = -1, m;
  while ((m = re.exec(seg)) !== null) {
    const closing = m[1] === '/';
    const self = m[2] === '/';
    if (self) {
      if (depth === 0) {
        const whole = seg.slice(m.index, m.index + m[0].length);
        out += seg.slice(last, m.index) + (decide ? decide(whole) : '');
        last = m.index + m[0].length;
      }
      continue;
    }
    if (!closing) {
      if (depth === 0) start = m.index;
      depth++;
    } else if (depth > 0) {
      depth--;
      if (depth === 0) {
        const whole = seg.slice(start, m.index + m[0].length);
        out += seg.slice(last, start) + (decide ? decide(whole) : '');
        last = m.index + m[0].length;
      }
    }
  }
  if (depth !== 0) return seg;   /* 标签不配对就不动，避免把内容截断 */
  return out + seg.slice(last);
}
function stripCtlBox(seg) {
  if (seg.indexOf('<w:control') === -1) return seg;
  return stripTagBlocks(seg, 'w:object', function (block) {
    return block.indexOf('<w:control') >= 0 ? '' : block;
  });
}
/* 导出收口：模板里未被业务填充命中的 ActiveX 复选框（典型是整段选项都未勾选，
   导出端不会为它生成 paraAll/paraByText 填充）不能原样带进报告，否则 Word 里仍可点击、
   转 PDF 会出现灰底 3D 小方框。这里统一原位换成普通 □ 文字，沿用原 run 格式，并按
   模板控件高度设置字号（13.5pt→27），保持段落行高与模板一致。 */
function normalizeResidualActiveX(xml) {
  if (!xml || !/<w:control\b/.test(xml)) return xml;
  return xml.replace(new RegExp(RE_RUN.source, 'g'), function (run) {
    if (!/<w:control\b/.test(run)) return run;
    const rpr = (run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
    const inner = run.replace(/^<w:r(?:\s[^>]*)?>/, '').replace(/<\/w:r>$/, '').replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, '');
    const ctlSz = ctlBoxHeightSz(run);
    const glyphRpr = ctlSz ? rprSetSize(rpr, ctlSz) : rpr;
    let out = '', textBuf = '';
    const flushText = function () {
      if (!textBuf.trim()) { textBuf = ''; return; }
      out += '<w:r>' + rpr + textBuf + '</w:r>';
      textBuf = '';
    };
    inner.split(/(<w:object\b[\s\S]*?<\/w:object>)/g).forEach(function (part) {
      if (/^<w:object\b/.test(part) && /<w:control\b/.test(part)) {
        flushText();
        const nCtl = (part.match(/<w:control\b/g) || []).length;
        for (let i = 0; i < nCtl; i++) out += '<w:r>' + glyphRpr + '<w:t>□</w:t></w:r>';
      } else {
        textBuf += part;
      }
    });
    flushText();
    return out;
  });
}

/* 模板里的选项复选框是 ActiveX 方框（w:object > w:control），尺寸决定了该行在
   Word/WPS 里的实际行高（常见 13.5pt 方框 / 12pt 小方框）。整段重写时若直接把
   控件删掉、把 ☑/□ 并进 10.5pt 正文 run，行距会明显塌缩，和模板对不上。
   这里读取控件 VML 高度（pt）并换算成半磅字号（13.5pt → 27），供写回的
   ☑/□ 单独成 run 使用；像「达标自评」那种 19.5/21.75pt 的特殊大控件不参与，
   保持原来的显式字号写法。 */
function ctlBoxHeightSz(seg) {
  const blocks = String(seg || '').match(/<w:object\b[\s\S]*?<\/w:object>/g) || [];
  let max = 0, found = false;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!/<w:control\b/.test(b)) continue;
    found = true;
    const st = (b.match(/style="([^"]*)"/) || [])[1] || '';
    const hm = /height\s*:\s*([0-9.]+)\s*(pt|in|cm|mm|px)?/i.exec(st);
    let pt = 13.5;
    if (hm) {
      pt = parseFloat(hm[1]);
      const unit = (hm[2] || 'pt').toLowerCase();
      if (unit === 'in') pt *= 72;
      else if (unit === 'cm') pt *= 28.3465;
      else if (unit === 'mm') pt *= 2.83465;
      else if (unit === 'px') pt *= 0.75;
    }
    if (!(pt >= 8 && pt <= 15)) return 0;
    const sz = Math.round(pt * 2);
    if (sz > max) max = sz;
  }
  return found ? max : 0;
}

function unescXml(s) {
  return String(s == null ? '' : s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function runPlainText(run) {
  const hits = String(run || '').match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [];
  return hits.map(function (x) {
    return unescXml(x.replace(/^<w:t(?:\s[^>]*)?>/, '').replace(/<\/w:t>$/, ''));
  }).join('');
}

/* 只有 ActiveX 控件、没有文字的段落（如控制项「达标自评」下一行）：取控件所在 run 的 rPr
   ——模板里是加粗 12pt 黑色（pPr 的 rPr 反而缺 sz），整段重写文字时必须沿用它，
   不能另写字号/不加粗的 rPr 覆盖，否则输出行和模板对不上。 */
function firstCtlRunRpr(seg) {
  const runs = String(seg || '').match(new RegExp(RE_RUN.source, 'g')) || [];
  for (let i = 0; i < runs.length; i++) {
    if (!/<w:control\b/.test(runs[i])) continue;
    const rm = runs[i].match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    if (rm) return rm[0];
  }
  return '';
}

/* 达标自评复选框：用 Word/WPS 原生「复选框内容控件」（w14:checkbox）代替静态文字。
   - 已勾/未勾都用 MS Gothic 的 ☑(U+2611) / ☐(U+2610)，二者同字号同方框大小，
     不会出现 WPS/Word 下未勾选的 □ 比 ☑ 小一圈；
   - 点击方框即可在原文件里切换达标/不达标，回导时按 w14:checked 状态读取；
   - 字形 run 只换符号字体，其余（加粗/12pt/黑色等）与标签 run 一样沿用模板控件 run 的完整 rPr，
     段落 pPr（行距 288 auto）原样保留。 */
const CTL_SDT_FONT = 'MS Gothic';
function rprWithFont(rpr, font) {
  let s = (rpr && /<w:rPr>[\s\S]*?<\/w:rPr>/.test(rpr)) ? rpr : '<w:rPr></w:rPr>';
  s = s.replace(/<w:rFonts\b[^>]*\/>/g, '').replace(/<w:rFonts\b[^>]*>[\s\S]*?<\/w:rFonts>/g, '');
  const rf = '<w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:eastAsia="' + font + '" w:cs="' + font + '"/>';
  return s.replace('<w:rPr>', '<w:rPr>' + rf);
}
function ctlCheckSdt(on, id, rpr) {
  const symRpr = rprWithFont(rpr, CTL_SDT_FONT);
  const glyph = on ? '☑' : '☐';
  return '<w:sdt><w:sdtPr>' + symRpr + '<w:id w:val="' + id + '"/><w14:checkbox>' +
    '<w14:checked w14:val="' + (on ? '1' : '0') + '"/>' +
    '<w14:checkedState w14:val="2611" w14:font="' + CTL_SDT_FONT + '"/>' +
    '<w14:uncheckedState w14:val="2610" w14:font="' + CTL_SDT_FONT + '"/>' +
    '</w14:checkbox></w:sdtPr><w:sdtContent><w:r>' + symRpr + '<w:t>' + glyph + '</w:t></w:r></w:sdtContent></w:sdt>';
}
/* 用内容控件重建「达标自评」下一行；cv: y=达标 / n=不达标 / u=待确认（两框都不勾）。
   prefix 只在模板缺失独立复选框行、退回改写标题段时使用。 */
function buildCtlPara(seg, cv, idBase, prefix) {
  const pm = /<w:p(?=[\s>])[^>]*>/.exec(seg);
  const open = pm ? pm[0].replace(/\s*\/>$/, '>') : '<w:p>';
  const pprM = seg.match(/<w:pPr>[\s\S]*?<\/w:pPr>/);
  const ppr = pprM ? pprM[0] : '';
  let rpr = firstCtlRunRpr(seg) || firstTextRunRpr(seg) || '';
  if (!rpr) {
    const pr = ppr.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    if (pr) rpr = pr[0];
  }
  if (!rpr) rpr = '<w:rPr><w:rFonts w:hint="eastAsia"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>';
  const pre = prefix ? '<w:r>' + rpr + '<w:t xml:space="preserve">' + escXml(prefix) + '</w:t></w:r>' : '';
  return open + ppr + pre +
    ctlCheckSdt(cv === 'y', idBase, rpr) +
    '<w:r>' + rpr + '<w:t xml:space="preserve"> 达标　</w:t></w:r>' +
    ctlCheckSdt(cv === 'n', idBase + 1, rpr) +
    '<w:r>' + rpr + '<w:t xml:space="preserve"> 不达标</w:t></w:r></w:p>';
}

function firstTextRunRpr(seg) {
  const runs = String(seg || '').match(new RegExp(RE_RUN.source, 'g')) || [];
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    if (/<w:control\b|<w:object\b|<w:drawing\b|<w:pict\b/.test(run)) continue;
    if (!/[^\s\u3000]/.test(runPlainText(run))) continue;
    const rm = run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    if (rm) return rm[0].replace(/<w:rStyle\b[^>]*?\/>/g, '');
  }
  const ppr = String(seg || '').match(/<w:pPr>[\s\S]*?<\/w:pPr>/);
  const pm = ppr && ppr[0].match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
  return pm ? pm[0] : '';
}

/* 调整 rPr 字号；sz/szCs 按 OOXML rPr 子元素顺序插在 highlight/u 等之前 */
function rprSetSize(rpr, sz) {
  let out = rpr && /<w:rPr>[\s\S]*?<\/w:rPr>/.test(rpr) ? rpr : '<w:rPr></w:rPr>';
  out = out.replace(/<w:sz\b[^>]*\/>/g, '').replace(/<w:szCs\b[^>]*\/>/g, '');
  if (!/<w:rFonts\b/.test(out)) out = out.replace('<w:rPr>', '<w:rPr><w:rFonts w:hint="eastAsia"/>');
  const szTag = '<w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/>';
  const after = /<(?:w:highlight|w:u|w:effect|w:bdr|w:shd|w:fitText|w:vertAlign|w:rtl|w:cs|w:em|w:lang|w:eastAsianLayout|w:specVanish|w:oMath)\b/;
  const m = after.exec(out);
  if (m) return out.slice(0, m.index) + szTag + out.slice(m.index);
  return out.replace('</w:rPr>', szTag + '</w:rPr>');
}

/* 把含 ☑/□ 的 run 拆成「普通文字沿用原字号 + 勾选符号用模板方框高度字号」的多个 run */
function splitCheckGlyphRuns(xml, sz) {
  if (!sz || !/[☑□☐]/.test(xml)) return xml;
  return xml.replace(new RegExp(RE_RUN.source, 'g'), function (run) {
    if (/<w:control\b|<w:object\b|<w:drawing\b|<w:pict\b|<w:br\b/.test(run)) return run;
    const tms = run.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/g) || [];
    if (tms.length !== 1 || !/[☑□☐]/.test(tms[0])) return run;
    const inner = run.replace(/^<w:r(?:\s[^>]*)?>/, '').replace(/<\/w:r>$/, '');
    const rest = inner.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, '').replace(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/, '').trim();
    if (rest) return run;
    const rpr = (inner.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0]
      || '<w:rPr><w:rFonts w:hint="eastAsia"/></w:rPr>';
    const txt = unescXml(tms[0].replace(/^<w:t(?:\s[^>]*)?>/, '').replace(/<\/w:t>$/, ''));
    let out = '', last = 0, m;
    const re = /[☑□☐]/g;
    while ((m = re.exec(txt)) !== null) {
      if (m.index > last) {
        out += '<w:r>' + rpr + '<w:t xml:space="preserve">' + escXml(txt.slice(last, m.index)) + '</w:t></w:r>';
      }
      out += '<w:r>' + rprSetSize(rpr, sz) + '<w:t>' + escXml(m[0]) + '</w:t></w:r>';
      last = m.index + m[0].length;
    }
    if (last < txt.length) {
      out += '<w:r>' + rpr + '<w:t xml:space="preserve">' + escXml(txt.slice(last)) + '</w:t></w:r>';
    }
    return out || run;
  });
}

/* 勾选符号 run：普通文字沿用传入 rPr，☑/□ 用模板控件高度字号 */
function checkRunsForLine(line, rpr, ctlSz) {
  const base = rpr || '<w:rPr><w:rFonts w:hint="eastAsia"/></w:rPr>';
  const txt = String(line == null ? '' : line);
  if (!ctlSz || !/[☑□☐]/.test(txt)) {
    return '<w:r>' + base + '<w:t xml:space="preserve">' + escXml(txt) + '</w:t></w:r>';
  }
  let out = '', last = 0, m;
  const re = /[☑□☐]/g;
  while ((m = re.exec(txt)) !== null) {
    if (m.index > last) {
      out += '<w:r>' + base + '<w:t xml:space="preserve">' + escXml(txt.slice(last, m.index)) + '</w:t></w:r>';
    }
    out += '<w:r>' + rprSetSize(base, ctlSz) + '<w:t>' + escXml(m[0]) + '</w:t></w:r>';
    last = m.index + m[0].length;
  }
  if (last < txt.length) {
    out += '<w:r>' + base + '<w:t xml:space="preserve">' + escXml(txt.slice(last)) + '</w:t></w:r>';
  }
  return out;
}

/* 带 ActiveX 复选框的普通段落重写：按模板原有 run 顺序把新文本分配到对应槽位
   —— 题干/选项标签沿用原 run 的字体字号，☑/□ 用模板控件高度字号（不改变段落
   pPr 的 spacing/ind/numPr），从而完全复现模板版式；结构对不上时返回 null 走旧逻辑。 */
function rewriteCheckboxPara(seg, value) {
  const raw = String(value == null ? '' : value);
  if (/\r?\n/.test(raw)) return null;
  if (!/<w:control\b/.test(seg)) return null;
  if (/<w:drawing\b|<w:pict\b|<w:txbxContent\b/.test(seg)) return null;
  const runs = seg.match(new RegExp(RE_RUN.source, 'g')) || [];
  if (!runs.length) return null;
  const slots = [];
  let ctlRuns = 0, cbSlots = 0;
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    if (/<w:control\b/.test(run)) {
      ctlRuns++;
      const sz = ctlBoxHeightSz(run);
      if (!sz) return null;
      slots.push({ idx: i, kind: 'cb', sz: sz, rpr: (run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0] });
      cbSlots++;
    } else {
      if (/<w:t\b/.test(run) && /[^\s\u3000]/.test(runPlainText(run))) {
        slots.push({ idx: i, kind: 'txt', rpr: (run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0] });
      }
    }
  }
  if (!cbSlots || cbSlots !== ctlRuns) return null;
  const tokens = [];
  let last = 0, m;
  const glyphRe = /[☑□☐]/g;
  while ((m = glyphRe.exec(raw)) !== null) {
    if (m.index > last) tokens.push({ kind: 'txt', text: raw.slice(last, m.index) });
    tokens.push({ kind: 'cb', text: m[0] });
    last = m.index + m[0].length;
  }
  if (last < raw.length) tokens.push({ kind: 'txt', text: raw.slice(last) });
  let ti = 0;
  const assign = {};
  for (let si = 0; si < slots.length && ti < tokens.length; si++) {
    if (slots[si].kind !== tokens[ti].kind) continue;
    assign[slots[si].idx] = tokens[ti].text;
    ti++;
  }
  if (ti < tokens.length) return null;
  let ri = 0, out = '', prev = 0, rm;
  const runRe = new RegExp(RE_RUN.source, 'g');
  while ((rm = runRe.exec(seg)) !== null) {
    const idx = ri++;
    let slot = null;
    for (let k = 0; k < slots.length; k++) if (slots[k].idx === idx) { slot = slots[k]; break; }
    if (!slot) continue;
    out += seg.slice(prev, rm.index);
    const rpr = slot.rpr || '<w:rPr><w:rFonts w:hint="eastAsia"/></w:rPr>';
    if (slot.kind === 'cb') {
      out += '<w:r>' + rprSetSize(rpr, slot.sz) + '<w:t>' + escXml(assign[idx] || '') + '</w:t></w:r>';
    } else {
      const tx = assign[idx];
      out += tx ? '<w:r>' + rpr + '<w:t xml:space="preserve">' + escXml(tx) + '</w:t></w:r>'
        : '<w:r>' + rpr + '</w:r>';
    }
    prev = rm.index + rm[0].length;
  }
  return out ? out + seg.slice(prev) : null;
}

/* OOXML CT_PPr 子元素顺序（ECMA-376）：往 pPr 里加节点必须按这个顺序插，
   不能一律插到开头，否则 Word 可能报“文件已损坏/需要修复”。 */
const PPR_ORDER = {
  pStyle: 0, keepNext: 1, keepLines: 2, pageBreakBefore: 3, framePr: 4, widowControl: 5,
  numPr: 6, suppressLineNumbers: 7, pBdr: 8, shd: 9, tabs: 10, suppressAutoHyphens: 11,
  kinsoku: 12, wordWrap: 13, overflowPunct: 14, topLinePunct: 15, autoSpaceDE: 16,
  autoSpaceDN: 17, bidi: 18, adjustRightInd: 19, snapToGrid: 20, spacing: 21, ind: 22,
  contextualSpacing: 23, mirrorIndents: 24, suppressOverlap: 25, jc: 26, textDirection: 27,
  textAlignment: 28, textboxTightWrap: 29, outlineLvl: 30, divId: 31, cnfStyle: 32,
  rPr: 33, sectPr: 34, pPrChange: 35
};
function pprTagOf(frag) {
  const m = /^<w:([A-Za-z0-9]+)\b/.exec(frag || '');
  return m ? m[1] : '';
}
function pprInsertInner(inner, frag) {
  const tag = pprTagOf(frag);
  const rank = tag && PPR_ORDER[tag] != null ? PPR_ORDER[tag] : 36;
  const re = /<(\/?)(w:[A-Za-z0-9]+)\b[^>]*?(\/?)>/g;
  let depth = 0, insertAt = inner.length, m;
  while ((m = re.exec(inner)) !== null) {
    const closing = m[1] === '/', self = m[3] === '/';
    if (!closing && depth === 0) {
      const name = m[2].slice(2);
      const r = PPR_ORDER[name] != null ? PPR_ORDER[name] : 36;
      if (r > rank) { insertAt = m.index; break; }
    }
    if (closing) depth = Math.max(0, depth - 1);
    else if (!self) depth++;
  }
  return inner.slice(0, insertAt) + frag + inner.slice(insertAt);
}
function pprHasDirectChild(inner, tag) {
  const re = /<(\/?)(w:[A-Za-z0-9_]+)\b[^>]*?(\/?)>/g;
  const target = 'w:' + tag;
  let depth = 0, m;
  while ((m = re.exec(inner)) !== null) {
    const closing = m[1] === '/', self = m[3] === '/';
    if (depth === 0 && !closing && m[2] === target) return true;
    if (closing) depth = Math.max(0, depth - 1);
    else if (!self) depth++;
  }
  return false;
}
function pprReplaceDirectChild(pprXml, tag, frag) {
  const m = /^<w:pPr>([\s\S]*)<\/w:pPr>$/.exec(pprXml || '');
  if (!m) return pprXml;
  const inner = m[1];
  const re = /<(\/?)(w:[A-Za-z0-9_]+)\b[^>]*?(\/?)>/g;
  const target = 'w:' + tag;
  let depth = 0, hitStart = -1, hitEnd = -1, match;
  while ((match = re.exec(inner)) !== null) {
    const closing = match[1] === '/', self = match[3] === '/';
    if (depth === 0 && !closing && match[2] === target) {
      hitStart = match.index;
      if (self) { hitEnd = re.lastIndex; break; }
    } else if (hitStart >= 0 && closing && depth === 1 && match[2] === target) {
      hitEnd = re.lastIndex;
      break;
    }
    if (closing) depth = Math.max(0, depth - 1);
    else if (!self) depth++;
  }
  if (hitStart >= 0 && hitEnd > hitStart) {
    return '<w:pPr>' + inner.slice(0, hitStart) + frag + inner.slice(hitEnd) + '</w:pPr>';
  }
  return '<w:pPr>' + pprInsertInner(inner, frag) + '</w:pPr>';
}
/* keepNext / keepLines / pageBreakBefore 这类无值开关：模板常显式写成 w:val="0"，
   pprHasDirectChild 会误判为“已有”而跳过，这里对开关类直接按需替换为打开状态 */
const PPR_BOOL_TOGGLES = new Set(['keepNext', 'keepLines', 'pageBreakBefore']);
function pprAddElement(pprXml, frag) {
  const m = /^<w:pPr>([\s\S]*)<\/w:pPr>$/.exec(pprXml || '');
  if (!m) return pprXml;
  const tag = pprTagOf(frag);
  if (!tag) return pprXml;
  /* 仅检查 <w:pPr> 顶层直接子元素，避免误把 <w:rPr> 里的同名节点（如 <w:spacing>）当成段落属性 */
  if (pprHasDirectChild(m[1], tag)) {
    if (PPR_BOOL_TOGGLES.has(tag) && !/\bw:val=/.test(frag)) return pprReplaceDirectChild(pprXml, tag, frag);
    return pprXml;
  }
  return '<w:pPr>' + pprInsertInner(m[1], frag) + '</w:pPr>';
}
function pprAddInParaBlocks(seg, frags) {
  return String(seg).replace(/<w:pPr>[\s\S]*?<\/w:pPr>/g, function (b) {
    let x = b;
    (frags || []).forEach(function (f) { x = pprAddElement(x, f); });
    return x;
  });
}
function pprEnsureInPara(seg, frags) {
  const block = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(seg);
  if (block) {
    let b = block[0];
    (frags || []).forEach(function (f) { b = pprAddElement(b, f); });
    return seg.slice(0, block.index) + b + seg.slice(block.index + block[0].length);
  }
  const pm = /^(<w:p(?=[\s/>])[^>]*>)/.exec(seg);
  if (!pm) return seg;
  let inner = '';
  (frags || []).forEach(function (f) { inner = pprInsertInner(inner, f); });
  const selfClose = /\/>$/.test(pm[1]);
  const open = selfClose ? pm[1].replace(/\s*\/>$/, '>') : pm[1];
  return open + '<w:pPr>' + inner + '</w:pPr>' + (selfClose ? '</w:p>' : '') + seg.slice(pm[1].length);
}

/* OOXML CT_RPr 子元素顺序（ECMA-376）：把段落标记的格式并入占位 run 时要按顺序插，避免 Word 报文件损坏 */
const RPR_ORDER = {
  rStyle: 0, rFonts: 1, b: 2, bCs: 3, i: 4, iCs: 5, caps: 6, smallCaps: 7, strike: 8, dstrike: 9,
  outline: 10, shadow: 11, emboss: 12, imprint: 13, noProof: 14, snapToGrid: 15, vanish: 16,
  webHidden: 17, color: 18, spacing: 19, w: 20, kern: 21, position: 22, sz: 23, szCs: 24,
  highlight: 25, u: 26, effect: 27, bdr: 28, shd: 29, fitText: 30, vertAlign: 31, rtl: 32,
  cs: 33, em: 34, lang: 35, eastAsianLayout: 36, specVanish: 37, oMath: 38
};
function rprInsertInner(inner, frag) {
  const tag = pprTagOf(frag);
  const rank = tag && RPR_ORDER[tag] != null ? RPR_ORDER[tag] : 99;
  const re = /<(\/?)(w:[A-Za-z0-9_]+)\b[^>]*?(\/?)>/g;
  let depth = 0, insertAt = inner.length, m;
  while ((m = re.exec(inner)) !== null) {
    const closing = m[1] === '/', self = m[3] === '/';
    if (!closing && depth === 0) {
      const r = RPR_ORDER[m[2].slice(2)] != null ? RPR_ORDER[m[2].slice(2)] : 99;
      if (r > rank) { insertAt = m.index; break; }
    }
    if (closing) depth = Math.max(0, depth - 1);
    else if (!self) depth++;
  }
  return inner.slice(0, insertAt) + frag + inner.slice(insertAt);
}
function rprTopFrags(inner) {
  const re = /<(\/?)(w:[A-Za-z0-9_]+)\b[^>]*?(\/?)>/g;
  const out = [];
  let depth = 0, start = -1, m;
  while ((m = re.exec(inner)) !== null) {
    const closing = m[1] === '/', self = m[3] === '/';
    if (self) {
      if (depth === 0) out.push(inner.slice(m.index, re.lastIndex));
      continue;
    }
    if (!closing) {
      if (depth === 0) start = m.index;
      depth++;
    } else if (depth > 0) {
      depth--;
      if (depth === 0) out.push(inner.slice(start, re.lastIndex));
    }
  }
  return out;
}
function mergeRFontsFrags(runFrag, markFrag) {
  const attrs = [];
  const seen = Object.create(null);
  const add = function (src, override) {
    const re = /\b(w:[A-Za-z0-9]+)="([^"]*)"/g;
    let m;
    while ((m = re.exec(src || '')) !== null) {
      if (override || !seen[m[1]]) {
        if (!seen[m[1]]) attrs.push(m[1]);
        seen[m[1]] = m[2];
      }
    }
  };
  add(markFrag, false);
  add(runFrag, true);
  return '<w:rFonts' + (attrs.length ? ' ' + attrs.map(function (k) { return k + '="' + seen[k] + '"'; }).join(' ') : '') + '/>';
}
/* 模板占位 run 的字符样式（如「Placeholder Text」afa / 37）只表示“这是占位字”，
   写进真实内容后要去掉，否则 Word 仍按占位样式渲染成灰色；同时补上段落标记
   rPr 里的字号/字体等直接格式（模板分数格的字号通常就写在段落标记上）。 */
function normalizePlaceholderRun(run, placeholderIds, markRpr, inheritMark, fallbackRpr) {
  function mergeInto(inner, srcRpr) {
    const mm = srcRpr && srcRpr.match(/^<w:rPr>([\s\S]*?)<\/w:rPr>$/);
    if (!mm) return inner;
    rprTopFrags(mm[1]).forEach(function (frag) {
      const tag = pprTagOf(frag);
      if (!tag || tag === 'rStyle' || tag === 'u') return;
      if (tag === 'rFonts') {
        const rf = /<w:rFonts\b[^>]*\/>/.exec(inner);
        if (rf) inner = inner.replace(rf[0], mergeRFontsFrags(rf[0], frag));
        else inner = rprInsertInner(inner, frag);
        return;
      }
      if (!new RegExp('<w:' + tag + '\\b').test(inner)) inner = rprInsertInner(inner, frag);
    });
    return inner;
  }
  const rm = run.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
  if (!rm) {
    if (!inheritMark || (!markRpr && !fallbackRpr)) return run;
    let inner0 = '';
    inner0 = mergeInto(inner0, markRpr);
    inner0 = mergeInto(inner0, fallbackRpr);
    if (!inner0) return run;
    return run.replace(/^(<w:r(?:\s[^>]*)?>)/, function (m) { return m + '<w:rPr>' + inner0 + '</w:rPr>'; });
  }
  let inner = rm[1];
  const sm = /<w:rStyle\b[^>]*\bw:val="([^"]+)"[^>]*\/>/.exec(inner);
  const ids = placeholderIds || new Set(['afa', '37']);
  if (sm && ids.has(sm[1])) inner = inner.replace(/<w:rStyle\b[^>]*\/>/g, '');
  else if (!inheritMark) return run;
  inner = mergeInto(inner, markRpr);
  inner = mergeInto(inner, fallbackRpr);
  return run.replace(rm[0], '<w:rPr>' + inner + '</w:rPr>');
}

/* 替换单元格内匹配 ph 的第 k 个文本节点；无 ph 时替换第 0 个；无文本节点时插入 run */
/* 单元格里第一个「加粗」run 的 rPr —— 用来给占位文字（小字样式）套上标签的格式。
   封面「建筑类型：____」这类格子：标签是加粗 14pt，占位文字用的是 rStyle 小字，
   直接替换占位会得到小字不加粗，与标签不一致。 */
function boldRPr(seg) {
  const runs = seg.match(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g) || [];
  for (let i = 0; i < runs.length; i++) {
    const m = runs[i].match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    if (m && /<w:b(?:\s+w:val="(?:1|true|on)")?\s*\/>/.test(m[0])) return m[0];
  }
  return '';
}

/* 单元格内多行时，让续行缩进到「第一个字」的位置（悬挂缩进）。
   封面标签「建设单位名称：」「参与单位名称：」都是 7 个全角字（14pt）→ 98pt = 1960 twips。 */
function applyHanging(seg, tw) {
  if (!tw) return seg;
  const indFrag = '<w:ind w:left="' + tw + '" w:hanging="' + tw + '"/>';
  return String(seg).replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, function (p) {
    const bm = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(p);
    if (bm && /<w:ind\b[^>]*\/>/.test(bm[0])) {
      const nb = bm[0].replace(/<w:ind\b([^>]*)\/>/, function (all, attrs) {
        const a = attrs.replace(/\s*w:(?:left|hanging|firstLine|leftChars|hangingChars|firstLineChars)="[^"]*"/g, '');
        return '<w:ind' + a + ' w:left="' + tw + '" w:hanging="' + tw + '"/>';
      });
      return p.slice(0, bm.index) + nb + p.slice(bm.index + bm[0].length);
    }
    return pprEnsureInPara(p, [indFrag]);
  });
}

/* 给段落 <w:pPr> 注入标准 Word 首行缩进 2 字符（firstLineChars="200"）；
   若该行本身已手敲空格/全角空格缩进或为空行，则不重复叠加缩进。 */
function ensureFirstLinePPr(ppr, line) {
  const s = String(line == null ? '' : line);
  if (!s.trim() || /^[\s\u3000]/.test(s)) return ppr;
  const indFrag = '<w:ind w:firstLineChars="200" w:firstLine="420"/>';
  if (ppr && /<w:ind\b[^>]*\/>/.test(ppr)) {
    return ppr.replace(/<w:ind\b([^>]*)\/>/, function (all, attrs) {
      const a = attrs.replace(/\s*w:(?:firstLine|firstLineChars|hanging|hangingChars)="[^"]*"/g, '');
      return '<w:ind' + a + ' w:firstLineChars="200" w:firstLine="420"/>';
    });
  }
  return ppr ? pprAddElement(ppr, indFrag) : '<w:pPr>' + indFrag + '</w:pPr>';
}

function setCellText(seg, value, opt) {
  var out = setCellTextCore(seg, value, opt);
  if (opt && (opt.align || opt.vAlign)) out = applyCellFmt(out, opt);
  return out;
}

/* 可选的单元格排版覆盖：水平对齐（align）与垂直对齐（vAlign）。
   只改当前填充格，不动模板其它单元格；模板已有 w:jc / w:vAlign 时原位替换。 */
function applyCellFmt(seg, opt) {
  if (opt.align) {
    var jc = '<w:jc w:val="' + opt.align + '"/>';
    var hitPPr = false;
    seg = seg.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/g, function (p) {
      hitPPr = true;
      /* 居中/对齐是导出时的强覆盖：模板段落可能带首行缩进（firstLineChars=100）
         或左右缩进，会把已居中的数字/短值整体推偏，这里同步清掉缩进。 */
      p = p.replace(/<w:ind\b[^>]*\/>/g, '').replace(/<w:ind\b[^>]*>[\s\S]*?<\/w:ind>/g, '');
      if (/<w:jc\b[^>]*\/>/.test(p)) return p.replace(/<w:jc\b[^>]*\/>/, jc);
      if (/<w:outlineLvl\b/.test(p)) return p.replace(/<w:outlineLvl\b/, jc + '<w:outlineLvl');
      if (/<w:rPr>/.test(p)) return p.replace(/<w:rPr>/, jc + '<w:rPr>');
      return p.replace('</w:pPr>', jc + '</w:pPr>');
    });
    if (!hitPPr) {
      seg = seg.replace(/<w:p(\s[^>]*)?>/, function (m, attrs) {
        return '<w:p' + (attrs || '') + '><w:pPr>' + jc + '</w:pPr>';
      });
    }
    /* WPS 表单域占位格常写成「全角空格 + 点击填写 + 全角空格」。
       setCellTextCore 只替换占位文字本身，前后只含空白的 run 会留下来，
       数字虽已居中却被隐形空格挤偏；对齐覆盖的格子里把纯空白 run 去掉。 */
    seg = seg.replace(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g, function (run) {
      if (/<w:(?:drawing|object|pict|br|tab|fldChar|instrText|sym)\b/.test(run)) return run;
      var ts = run.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/g);
      if (!ts || !ts.length) return run;
      var all = ts.map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('');
      return /^[\s\u00a0\u2002\u2003\u3000]*$/.test(all) ? '' : run;
    });
  }
  if (opt.vAlign) {
    var va = '<w:vAlign w:val="' + opt.vAlign + '"/>';
    if (/<w:tcPr>[\s\S]*?<\/w:tcPr>/.test(seg)) {
      seg = seg.replace(/<w:tcPr>[\s\S]*?<\/w:tcPr>/, function (pr) {
        if (/<w:vAlign\b[^>]*\/>/.test(pr)) return pr.replace(/<w:vAlign\b[^>]*\/>/, va);
        if (/<w:hideMark\b/.test(pr)) return pr.replace(/<w:hideMark\b/, va + '<w:hideMark');
        return pr.replace('</w:tcPr>', va + '</w:tcPr>');
      });
    } else {
      seg = seg.replace(/^<w:tc(?:\s[^>]*)?>/, function (m) {
        return m + '<w:tcPr>' + va + '</w:tcPr>';
      });
    }
  }
  return seg;
}

/* 模板大量「点击填写」格是 Word 旧式 FORMTEXT 窗体域（带 w:fldChar / w:instrText / w:u 下划线）。
   导出时把占位替换成实际值后，必须把这些窗体域代码和下划线一并去掉，否则报告里已填的
   数字/文字仍显示成带下划线的输入框，看起来像没填完的空白栏。 */
function stripRunUnderline(run) {
  return String(run).replace(/<w:u\b[^>]*\/>/g, '').replace(/<w:u\b[^>]*>[\s\S]*?<\/w:u>/g, '');
}
function stripFormFieldCodes(seg) {
  if (!/<w:(?:fldChar|instrText)\b/.test(seg)) return seg;
  return seg.replace(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g, function (run) {
    return /<w:(?:fldChar|instrText)\b/.test(run) ? '' : run;
  });
}
function setCellTextCore(seg, value, opt) {
  const ctlSz0 = ctlBoxHeightSz(seg);
  const fixCbxSz = function (x) {
    return (ctlSz0 && /[☑□☐]/.test(x)) ? splitCheckGlyphRuns(x, ctlSz0) : x;
  };
  seg = stripCtlBox(seg);
  const isFormText = /<w:instrText\b[^>]*>\s*FORMTEXT\s*<\/w:instrText>/.test(seg) || /<w:textInput\b/.test(seg);
  const raw = String(value == null ? '' : value);
  const isCbx = /^[√☑✓□☐]$/.test(raw);
  /* 值里有换行时写成 Word 软换行（<w:br/>），续行 <w:t> 同样保留空格 */
  const v = escLinesXml(raw);
  const ph = opt && opt.ph;
  const k = (opt && opt.k) || 0;
  const firstLine = !!(opt && opt.firstLine && !isCbx);
  const splitLines = !!(opt && opt.splitLines && !isCbx);

  /* 多行文本拆成多个独立 <w:p>：firstLine=首行缩进 2 字符（项目简要说明），
     splitLines=仅拆段不缩进（评价要点）；同时保留单元格内其余提示段落不动。 */
  if ((firstLine || splitLines) && ph) {
    let seenP = 0, doneP = false;
    const outP = seg.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, function (pSeg) {
      if (doneP) return pSeg;
      let hitHere = false;
      pSeg.replace(RE_WT, function (all, open, inner) {
        if (phEquivalent(inner, ph)) {
          if (seenP === k) hitHere = true;
          seenP++;
        }
        return all;
      });
      if (!hitHere) return pSeg;
      /* 仅当该段落本身就是纯占位段（不含其他前缀标签文字）时按段拆写，避免误删同行前缀 */
      const plain = (pSeg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
        .map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('').trim();
      if (!phEquivalent(plain, ph)) return pSeg;
      doneP = true;
      const pm2 = pSeg.match(/^<w:p(?:\s[^>]*)?>\s*(<w:pPr>[\s\S]*?<\/w:pPr>)/);
      const basePPr = pm2 ? pm2[1] : '<w:pPr><w:jc w:val="left"/></w:pPr>';
      const rm2 = pSeg.match(/<w:r(?:\s[^>]*)?>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/);
      let baseRPr = '<w:rPr><w:rFonts w:hint="eastAsia"/></w:rPr>';
      if (rm2) {
        let kept2 = rm2[1].replace(/<w:rStyle\b[^>]*?\/>/g, '');
        if (!/<w:rFonts\b/.test(kept2)) kept2 = kept2.replace('<w:rPr>', '<w:rPr><w:rFonts w:hint="eastAsia"/>');
        baseRPr = stripRunUnderline(kept2);
      }
      const lines = raw.replace(/\r\n?/g, '\n').split('\n');
      return lines.map(function (line) {
        const pprLine = firstLine ? ensureFirstLinePPr(basePPr, line) : basePPr;
        return '<w:p>' + pprLine + '<w:r>' + baseRPr + '<w:t xml:space="preserve">' + escXml(line) + '</w:t></w:r></w:p>';
      }).join('');
    });
    if (doneP) {
      const outC = isFormText ? stripFormFieldCodes(outP) : outP;
      return fixCbxSz(applyHanging(outC, opt && opt.hanging));
    }
  }

  /* 替换模板里的默认文字（「单击或点击此处输入文字」「一星级」这类）时，
     统一套用同格内标签的加粗字号，避免封面值比标签小一号、还不变粗。
     只有格内确实存在加粗 run 才继承，普通表格的「点击填写」格不受影响。 */
  if (ph && !isCbx) {
    const keep = boldRPr(seg);
    if (keep) {
      const keepPlain = stripRunUnderline(keep);
      let seen = 0, done = false;
      const out2 = seg.replace(RE_RUN, function (run) {
        if (done) return run;
        const t = run.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/);
        if (!t || !phEquivalent(t[1], ph)) return run;
        if (seen++ !== k) return run;
        done = true;
        let r2 = /<w:rPr>[\s\S]*?<\/w:rPr>/.test(run)
          ? run.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, function () { return keepPlain; })
          : run.replace(/^(<w:r(?:\s[^>]*)?>)/, function (m, p1) { return p1 + keepPlain; });
        return r2.replace(t[0], function () { return '<w:t xml:space="preserve">' + v + '</w:t>'; });
      });
      if (done) {
        const outC = isFormText ? stripFormFieldCodes(out2) : out2;
        return fixCbxSz(applyHanging(outC, opt && opt.hanging));
      }
    }
  }

  let cnt = 0, hit = false;
  function replaceRun(run, markRpr, fallbackRpr) {
    if (hit) return run;
    let changed = false;
    const r2 = run.replace(RE_WT, function (all, open, inner, close) {
      if (hit) return all;
      if (ph) {
        if (phEquivalent(inner, ph)) {
          if (cnt === k) { hit = true; changed = true; return open + v + close; }
          cnt++;
        }
        return all;
      }
      hit = true;
      changed = true;
      return open + v + close;
    });
    if (!changed) return run;
    return normalizePlaceholderRun(stripRunUnderline(r2), opt && opt.placeholderIds, markRpr, !!ph, fallbackRpr);
  }
  const out = seg.replace(/<w:p(?![^>]*\/>)[^>]*>[\s\S]*?<\/w:p>/g, function (pSeg) {
    if (hit) return pSeg;
    const pm0 = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(pSeg);
    let markRpr = '';
    if (pm0) {
      const mm0 = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(pm0[0]);
      if (mm0) markRpr = mm0[0];
    }
    let fallbackRpr = '';
    if (!/<w:sz\s+w:val="\d+"\s*\/>/.test(markRpr)) {
      const rs0 = pSeg.match(RE_RUN) || [];
      for (let ri0 = 0; ri0 < rs0.length; ri0++) {
        const r0 = rs0[ri0];
        const t0 = r0.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/);
        if (!t0 || !t0[1]) continue;
        if (/点击填写|单击填写|单击此处输入文字|单击或点击此处输入文字/.test(t0[1])) continue;
        const rp0 = (r0.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
        if (/<w:sz\s+w:val="\d+"\s*\/>/.test(rp0)) { fallbackRpr = rp0; break; }
      }
    }
    return pSeg.replace(RE_RUN, function (run) { return replaceRun(run, markRpr, fallbackRpr); });
  });
  if (hit) {
    const outC = isFormText ? stripFormFieldCodes(out) : out;
    return fixCbxSz(applyHanging(outC, opt && opt.hanging));
  }

  const pm = /<w:p(?=[\s/>])[^>]*>/.exec(out);
  if (!pm) return out;
  const selfClose = /\/>$/.test(pm[0]);
  /* 方框/对勾按正文字号略放大，视觉上接近原模板方框大小 */
  const rpr = isCbx
    ? '<w:rPr><w:rFonts w:hint="eastAsia"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>'
    : '<w:rPr><w:rFonts w:hint="eastAsia"/></w:rPr>';
  const run = '<w:r>' + rpr + '<w:t xml:space="preserve">'
    + v + '</w:t></w:r>';
  if (selfClose) {
    /* 自闭合段落没有 </w:p>，先展开成开闭标签，run 必须写在段落内部 */
    const open = pm[0].replace(/\s*\/>$/, '>');
    const fixed = out.slice(0, pm.index) + open + run + '</w:p>' + out.slice(pm.index + pm[0].length);
    return fixCbxSz(applyHanging(fixed, opt && opt.hanging));
  }
  let pos = pm.index + pm[0].length;
  const rest = out.slice(pos);
  const ppr = rest.match(/^\s*<w:pPr>[\s\S]*?<\/w:pPr>/);
  if (ppr) pos += ppr[0].length;
  return fixCbxSz(applyHanging(out.slice(0, pos) + run + out.slice(pos), opt && opt.hanging));
}

/* 段落内的「点击填写」域：按顺序替换成实际值，其余文字与格式不动。
   空值不能直接把 <w:t> 清成零宽，否则模板自带的单下划线也没有可见长度；
   保留与原占位等宽的全角空格，run 的 rPr（含 <w:u>）原样沿用。 */
function fillParaFields(seg, vals) {
  let cnt = 0;
  let hasLiteral = false;
  const fillOne = function (all, open, inner, close) {
    const k = cnt++;
    if (k >= vals.length) return all;
    const raw = vals[k] == null ? '' : String(vals[k]);
    if (raw === '') {
      /* 表单域结果本身就是空白（如 7.2.18 模板里的 5 个 U+2002）时原样保留，
         不能压成单个全角空格；普通「点击填写」仍按原占位宽度转全角空格。 */
      if (!inner.replace(/[\s\u3000]/g, '')) return all;
      return setTInner(open, blankSpacesForPh(inner), close);
    }
    return setTInner(open, escLinesXml(raw), close);
  };
  seg.replace(RE_RUN, function (run) {
    run.replace(RE_WT, function (all, open, inner, close) {
      if (inner.replace(/[\s\u3000]/g, '') === '点击填写') hasLiteral = true;
      return all;
    });
    return run;
  });
  if (hasLiteral) {
    return seg.replace(RE_RUN, function (run) {
      if (run.indexOf('点击填写') < 0) return run;
      return run.replace(RE_WT, function (all, open, inner, close) {
        if (inner.replace(/[\s\u3000]/g, '') !== '点击填写') return all;
        return fillOne(all, open, inner, close);
      });
    });
  }
  /* 少数模板段（如 7.2.18「绿色建材用量」）的 FORMTEXT 域结果不是字面「点击填写」，
     而是纯空白字符（模板为 5 个 U+2002；w:default 属性里虽然也写着点击填写，但不在 <w:t> 中）；
     没有可见字面占位时，把域结果空白 run 当作输入格。 */
  if (seg.indexOf('FORMTEXT') < 0) return seg;
  return seg.replace(RE_RUN, function (run) {
    return run.replace(RE_WT, function (all, open, inner, close) {
      if (!inner || !/^[\s\u2002\u2003\u3000\u00a0]+$/.test(inner)) return all;
      return fillOne(all, open, inner, close);
    });
  });
}

/* 新增表格行：按行内顶层 <w:tc> 顺序逐格回填，避免纵向合并占位格 / hid 格 / 嵌套表格造成错位。
   vals[i] === null 表示跳过该格（如纵向合并占位格或 hid 格），若其为合并首行（restart）则转为续接格；
   alls[i] 为 true 时整格替换为文本，否则仅替换本单元格内的「点击填写」。 */
function fillRowFields(seg, vals, alls, keepPPr, fallbackPPr) {
  const allTcs = scan(seg, new RegExp(RE_TC.source, 'g'));
  /* 仅保留顶层 <w:tc>（排除嵌套表格里的内层 <w:tc>），按文档顺序排列 */
  allTcs.sort(function (a, b) { return a[0] - b[0]; });
  const topTcs = [];
  let maxEnd = -1;
  allTcs.forEach(function (r) {
    if (r[0] >= maxEnd) { topTcs.push(r); maxEnd = r[1]; }
  });
  if (!topTcs.length) return seg;

  const out = [];
  let prev = 0;
  topTcs.forEach(function (r, k) {
    out.push(seg.slice(prev, r[0]));
    const cell = seg.slice(r[0], r[1]);
    if (k >= vals.length || vals[k] === null) {
      /* 克隆行里的纵向合并首行（restart）转为续接格并清空文字，避免拆断合并 */
      if (/<w:vMerge\s+w:val="restart"\s*\/>/.test(cell)) {
        const c2 = cell.replace(/<w:vMerge\s+w:val="restart"\s*\/>/, '<w:vMerge/>');
        out.push(cellAllText(c2, '', keepPPr, false, false, fallbackPPr));
      } else {
        out.push(cell);
      }
    } else if (alls && alls[k]) {
      const val = vals[k] == null ? '' : vals[k];
      /* 多选项/单选格优先按模板控件原位勾选，保留每个选项原有的分段与格式；
         控件数量对不上时再退回整格重写（同样按模板分段拆行）。 */
      const marks = [];
      String(val).replace(/[☑□]/g, function (ch) { marks.push(ch); return ch; });
      const nCtl = (cell.match(/<w:control\b/g) || []).length;
      if (nCtl > 0 && marks.length === nCtl) out.push(setCellChecks(cell, marks, val));
      else out.push(cellChecksFallbackText(cell, val));
    } else {
      /* 新增行是从模板行克隆出来的，模板里的「点击填写」多为带下划线的旧式
         FORMTEXT 窗体域；回填后必须像普通格一样把域代码和下划线一并清掉。 */
      let filledCell = fillParaFields(cell, [vals[k]]);
      if (/<w:(?:fldChar|instrText)\b/.test(cell)) {
        filledCell = stripFormFieldCodes(filledCell).replace(RE_RUN, stripRunUnderline);
      }
      out.push(filledCell);
    }
    prev = r[1];
  });
  out.push(seg.slice(prev));
  return out.join('');
}

/* 复制整张表时逐行回填：只处理顶层 <w:tr>，行内仍按 fillRowFields 的格序对位 */
function fillTableRows(tableXml, rows) {
  const trs = indexRows(tableXml).slice().sort(function (a, b) { return a[0] - b[0]; });
  const top = [];
  let maxEnd = -1;
  trs.forEach(function (r) {
    if (r[0] >= maxEnd) { top.push(r); maxEnd = r[1]; }
  });
  const out = [];
  let prev = 0;
  top.forEach(function (r, i) {
    out.push(tableXml.slice(prev, r[0]));
    let seg = tableXml.slice(r[0], r[1]);
    const spec = rows[i];
    if (spec) seg = fillRowFields(seg, spec.vals, spec.alls, true, '<w:pPr><w:jc w:val="center"/></w:pPr>');
    out.push(seg);
    prev = r[1];
  });
  out.push(tableXml.slice(prev));
  return out.join('');
}

/* 找到包含指定单元格的最内层 <w:tbl> 范围；7.2.4 负荷表没有嵌套表，仍取最内层更稳 */
function findTableRange(xml, pos) {
  const ranges = scan(xml, /<w:tbl(?=[\s>])|<\/w:tbl>/g);
  let best = null;
  ranges.forEach(function (r) {
    if (r[0] <= pos && pos < r[1] && (!best || (r[1] - r[0]) < (best[1] - best[0]))) best = r;
  });
  return best;
}

/* 单元格内容整体换成文本（用于含复选框/多段填空的单元格）
   keepPPr=true 时保留原单元格第一段的段落格式，并沿用第一段首个 run 的字号/字体等直接格式
   （7.2.4 复制负荷表保持居中；50878 封面第 1/3/5 格保持 14 磅字号）。
   模板首段没有 pPr 时默认左对齐；复制表格行需居中时由 fallbackPPr 显式传入。
   模板占位 run 的 rStyle（如“Placeholder Text”afa）不带入导出文本，避免正文显示占位灰色。 */
function cellAllText(seg, value, keepPPr, firstLine, splitLines, fallbackPPr) {
  const m = seg.match(/^<w:tc(?:\s[^>]*)?>\s*<w:tcPr>[\s\S]*?<\/w:tcPr>/);
  const head = m ? m[0] : (seg.match(/^<w:tc(?:\s[^>]*)?>/) || ['<w:tc>'])[0];
  const ctlSz = ctlBoxHeightSz(seg);
  const rest = seg.slice(head.length);
  const pm = rest.match(/^\s*<w:p(?:\s[^>]*)?>\s*(<w:pPr>[\s\S]*?<\/w:pPr>)/);
  const afterP = pm ? rest.slice(pm[0].length) : rest;
  let ppr = '<w:pPr><w:jc w:val="left"/></w:pPr>';
  let rpr = '<w:rPr><w:rFonts w:hint="eastAsia"/></w:rPr>';
  if (keepPPr) {
    ppr = pm ? pm[1] : (fallbackPPr || '<w:pPr><w:jc w:val="left"/></w:pPr>');
    const rm = afterP.match(/<w:r(?:\s[^>]*)?>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/);
    if (rm) {
      let kept = rm[1].replace(/<w:rStyle\b[^>]*?\/>/g, '');
      if (!/<w:rFonts\b/.test(kept)) kept = kept.replace('<w:rPr>', '<w:rPr><w:rFonts w:hint="eastAsia"/>');
      rpr = kept;
    }
  } else {
    /* 原先默认分支把模板首段的 pPr/rPr 全部丢掉（只剩左对齐裸段），导致
       表格中「点击填写」被 cellAll 改写后 1.5 倍行距和字号与模板不一致。
       保留模板首段段落格式，并沿用首个文本 run 的字符格式。 */
    if (pm) ppr = pm[1];
    else if (fallbackPPr) ppr = fallbackPPr;
    const runsC = afterP.match(new RegExp(RE_RUN.source, 'g')) || [];
    let picked = '';
    for (let i = 0; i < runsC.length; i++) {
      const run = runsC[i];
      if (/<w:control\b|<w:object\b|<w:drawing\b|<w:pict\b/.test(run)) continue;
      if (!/<w:t\b/.test(run) || !/[^\s\u3000]/.test(runPlainText(run))) continue;
      picked = (run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
      if (picked) break;
    }
    if (!picked && pm) picked = (pm[1].match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
    if (picked) {
      let kept = stripRunUnderline(picked).replace(/<w:rStyle\b[^>]*?\/>/g, '');
      if (!/<w:rFonts\b/.test(kept)) kept = kept.replace('<w:rPr>', '<w:rPr><w:rFonts w:hint="eastAsia"/>');
      rpr = kept;
    }
  }
  if (firstLine || splitLines) {
    const lines = String(value == null ? '' : value).replace(/\r\n?/g, '\n').split('\n');
    const parasXml = lines.map(function (line) {
      const pprLine = firstLine ? ensureFirstLinePPr(ppr, line) : ppr;
      return '<w:p>' + pprLine + checkRunsForLine(line, rpr, ctlSz) + '</w:p>';
    }).join('');
    return head + parasXml + '</w:tc>';
  }
  const lines = String(value == null ? '' : value).replace(/\r\n?/g, '\n').split('\n');
  let runsXml = '';
  lines.forEach(function (line, i) {
    if (i) runsXml += '<w:r><w:br/></w:r>';
    runsXml += checkRunsForLine(line, rpr, ctlSz);
  });
  return head + '<w:p>' + ppr + runsXml + '</w:p></w:tc>';
}

/* 保留模板单元格里预留的多段行结构，逐段填内容，而不是整格压成“1 段 + 软换行”：
   工业模板「实际提交材料」框是一个 1×1 单元格内预先排好的多段（每段“序号 + 占位符”），
   模板有几段就保留几段（行高/边框/段落格式原样），软件行数少于模板时补空序号行，
   多于模板时克隆最后一段继续填（与国标实际提交材料表超行克隆模板行一致）。 */
function cellAttRows(seg, rows, mark) {
  const m = seg.match(/^<w:tc(?:\s[^>]*)?>\s*<w:tcPr>[\s\S]*?<\/w:tcPr>/);
  const head = m ? m[0] : (seg.match(/^<w:tc(?:\s[^>]*)?>/) || ['<w:tc>'])[0];
  const close = seg.lastIndexOf('</w:tc>');
  const body = seg.slice(head.length, close >= 0 ? close : seg.length);
  const paras = [];
  const re = /<w:p(?=[\s>])|<\/w:p>/g;
  let mm, depth = 0, start = -1;
  while ((mm = re.exec(body))) {
    if (mm[0].charAt(1) !== '/') {
      if (depth === 0) start = mm.index;
      depth++;
    } else if (depth > 0) {
      depth--;
      if (depth === 0) paras.push(body.slice(start, mm.index + mm[0].length));
    }
  }
  const lines = Array.isArray(rows)
    ? rows.map(function (x) { return String(x == null ? '' : x); })
    : String(rows == null ? '' : rows).replace(/\r\n?/g, '\n').split('\n');
  if (!paras.length) return cellAllText(seg, lines.join('\n'), true, false, true);
  /* 数据行不足模板预留行时，空行沿用模板该段自带的序号（如“4 单击此处输入文字。”→“4”） */
  function tmplNo(p) {
    const txt = p.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const n = /^(\S+)\s+(?:单击此处输入文字|单击此处粘贴图片|单击此处输入名称|点击填写)/.exec(txt);
    return n ? n[1] : '';
  }
  /* 模板首段没有 pPr 时，按旧版 cellAllText 规则补左对齐，避免表格样式把材料框回落到居中 */
  function keepLeft(p) {
    if (/<w:pPr(?:\s[^>]*)?>/.test(p)) return p;
    return p.replace(/^(<w:p(?=[\s>])[^>]*>)/, '$1<w:pPr><w:jc w:val="left"/></w:pPr>');
  }
  const out = paras.map(function (p, i) {
    const v = i < lines.length ? lines[i] : tmplNo(p);
    return keepLeft(paraAllText(p, v));
  });
  /* 超出模板预留行的数据：只有真的填了材料才克隆模板末段，空白序号行不追加，
     避免把软件里多出来的空白占位行（如基本规定 attCount=15 vs 模板 13 行）带进报告 */
  const noOnlyRe = /^(?:[A-Za-z][.．\-]?\d{1,3}(?:[.．\-]\d{1,2})*|\d{1,3}(?:[.．\-]\d{1,2})*|[一二三四五六七八九十]{1,3})[.、．]?$/;
  for (let i = paras.length; i < lines.length; i++) {
    const extra = String(lines[i] == null ? '' : lines[i]).trim();
    if (!extra || noOnlyRe.test(extra)) continue;
    out.push(keepLeft(paraAllText(paras[paras.length - 1], lines[i])));
  }
  /* 临时标记本次真正填过的材料框，供 fixTablePageFlow 判断“多段小框整框同页”，
     不会写进最终文档（fixTablePageFlow 收口时全部去掉） */
  return head + (mark ? '<!--gbratt-->' : '') + out.join('') + '</w:tc>';
}

/* 多选项格兜底重写：模板里选项是分段或段内换行的（如 6.2.3 公共建筑 5 项、5.2.1 的 10%/20%），
   控件数量对不上而退回整格文本时，也必须按模板的分段/换行结构把各选项拆开，不能挤成一行。 */
function cellChecksFallbackText(seg, fallback) {
  let s = String(fallback == null ? '' : fallback);
  const ctlParas = (seg.match(/<w:p(?![^>]*\/>)[^>]*>[\s\S]*?<\/w:p>/g) || [])
    .filter(function (p) { return /<w:control\b/.test(p); }).length;
  const hasBr = /<w:br\b/.test(seg);
  if (!/[\r\n]/.test(s) && (ctlParas > 1 || hasBr)) {
    let seen = 0;
    s = s.replace(/[☑□]/g, function (ch) {
      seen++;
      return seen > 1 ? '\n' + ch : ch;
    }).trim();
  }
  return cellAllText(seg, s, false, false, ctlParas > 1);
}

/* 含 ActiveX 复选框的表格格：按模板原有段落/对齐逐行替换控件，保留 10%/20% 这类
   选项的换行与文字格式；只有控件数量与 marks 对不上时才退回整格重写。 */
function setCellChecks(seg, marks, fallback) {
  const list = Array.isArray(marks) ? marks : [];
  const nCtl = (seg.match(/<w:control\b/g) || []).length;
  if (!nCtl || nCtl !== list.length) return cellChecksFallbackText(seg, fallback);
  let idx = 0;
  return seg.replace(/<w:p(?![^>]*\/>)[^>]*>[\s\S]*?<\/w:p>/g, function (p) {
    if (!/<w:control\b/.test(p)) return p;
    const sz = (p.match(/<w:pPr>[\s\S]*?<w:rPr>[\s\S]*?<w:sz w:val="(\d+)"/) || [])[1] || '21';
    return p.replace(new RegExp(RE_RUN.source, 'g'), function (run) {
      if (!/<w:control\b/.test(run)) return run;
      const mark = list[idx++] || '□';
      /* 勾选符号字号按模板 ActiveX 方框高度写回（13.5pt→27 / 12pt→24），
         否则删掉控件后该行行高比模板矮一截 */
      const csz = ctlBoxHeightSz(run) || parseInt(sz, 10) || 21;
      const rpr = (run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
      return '<w:r>' + rprSetSize(rpr, csz) + '<w:t>' + mark + '</w:t></w:r>';
    });
  });
}

/* 单元格内容整体换成图片（保留 tcPr） */
function cellWithImage(seg, imgXml) {
  const m = seg.match(/^<w:tc(?:\s[^>]*)?>\s*<w:tcPr>[\s\S]*?<\/w:tcPr>/);
  if (m) return m[0] + imgXml + '</w:tc>';
  const m2 = seg.match(/^<w:tc(?:\s[^>]*)?>/);
  return (m2 ? m2[0] : '<w:tc>') + imgXml + '</w:tc>';
}

function imageXml(rid, cx, cy, id, name) {
  return '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r>'
    + '<w:drawing xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    + ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + '<wp:inline distT="0" distB="0" distL="0" distR="0">'
    + '<wp:extent cx="' + cx + '" cy="' + cy + '"/>'
    + '<wp:effectExtent l="0" t="0" r="0" b="0"/>'
    + '<wp:docPr id="' + id + '" name="Picture ' + id + '"/>'
    + '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
    + '<a:graphic>'
    + '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + '<pic:pic>'
    + '<pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + escXml(name) + '"/><pic:cNvPicPr/></pic:nvPicPr>'
    + '<pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
    + '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>'
    + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
    + '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}

function jpegExifOrientation(buf, start, end) {
  if (end - start < 14 || buf.toString('ascii', start, start + 6) !== 'Exif\0\0') return 1;
  const tiff = start + 6;
  const le = buf[tiff] === 0x49 && buf[tiff + 1] === 0x49;
  const be = buf[tiff] === 0x4D && buf[tiff + 1] === 0x4D;
  if (!le && !be) return 1;
  const u16 = off => le ? buf.readUInt16LE(off) : buf.readUInt16BE(off);
  const u32 = off => le ? buf.readUInt32LE(off) : buf.readUInt32BE(off);
  const ifdOff = u32(tiff + 4);
  const ifd = tiff + ifdOff;
  if (ifd + 2 > end) return 1;
  const entries = u16(ifd);
  for (let n = 0; n < entries; n++) {
    const pos = ifd + 2 + n * 12;
    if (pos + 12 > end) break;
    if (u16(pos) === 0x0112) return u16(pos + 8);
  }
  return 1;
}

/* PNG / JPEG / GIF / BMP / WebP 像素尺寸（拿不到或宽高为 0 时退回 1200x800，避免拉伸/不可见） */
function imageSize(buf) {
  function ok(w, h) { return (w > 0 && h > 0) ? { w: w, h: h } : { w: 1200, h: 800 }; }
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return ok(buf.readUInt32BE(16), buf.readUInt32BE(20));
  }
  if (buf.length >= 10 && buf.toString('ascii', 0, 4) === 'GIF8') {
    return ok(buf.readUInt16LE(6), buf.readUInt16LE(8));
  }
  if (buf.length >= 26 && buf[0] === 0x42 && buf[1] === 0x4D) {
    const dib = buf.readUInt32LE(14);
    if (dib === 12 && buf.length >= 22) {
      return ok(buf.readUInt16LE(18), buf.readUInt16LE(20));
    }
    if (dib >= 40 && buf.length >= 26) {
      return ok(Math.abs(buf.readInt32LE(18)), Math.abs(buf.readInt32LE(22)));
    }
  }
  if (buf.length >= 20 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const form = buf.toString('ascii', 12, 16);
    if (form === 'VP8X' && buf.length >= 30) {
      return ok(
        1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
        1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16))
      );
    }
    if (form === 'VP8L' && buf.length >= 25) {
      const bits = (buf[21] | (buf[22] << 8) | (buf[23] << 16) | (buf[24] << 24)) >>> 0;
      return ok(1 + (bits & 0x3FFF), 1 + ((bits >>> 14) & 0x3FFF));
    }
    if (form === 'VP8 ' && buf.length >= 30) {
      /* 关键帧数据从 20 开始：3 字节帧头 + 3 字节起始码 9d 01 2a，随后宽高各 2 字节（低 14 位） */
      if (buf[23] === 0x9D && buf[24] === 0x01 && buf[25] === 0x2A) {
        return ok(buf.readUInt16LE(26) & 0x3FFF, buf.readUInt16LE(28) & 0x3FFF);
      }
    }
  }
  if (buf.length > 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    let i = 2, orient = 1;
    while (i < buf.length - 1) {
      if (buf[i] !== 0xFF) { i++; continue; }
      while (i < buf.length && buf[i] === 0xFF) i++;
      if (i >= buf.length) break;
      const marker = buf[i++];
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD9)) {
        if (marker === 0xD9) break;
        continue;
      }
      if (i + 2 > buf.length) break;
      const len = buf.readUInt16BE(i);
      if (len < 2 || i + len > buf.length) break;
      if (marker === 0xE1 && orient === 1) {
        orient = jpegExifOrientation(buf, i + 2, i + len);
      }
      if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
        if (i + 7 <= buf.length) {
          const h = buf.readUInt16BE(i + 3), w = buf.readUInt16BE(i + 5);
          return (orient >= 5 && orient <= 8) ? ok(h, w) : ok(w, h);
        }
        break;
      }
      i += len;
    }
  }
  return { w: 1200, h: 800 };
}

const EMU_PER_CM = 360000;
const MAX_W = Math.round(14.6 * EMU_PER_CM);

/* 整段替换：第一个文本节点写值，其余清空 */
/* 段落内的图片类元素：ActiveX 复选框、VML 图形（w:pict）、内嵌图。
   把这些整段重写时都要清掉，否则会留下原模板的「☐达标 ☐不达标」图片，和写进去的文字重复 */
function stripParaDecor(seg) {
  let s = stripTagBlocks(seg, 'w:object');
  s = stripTagBlocks(s, 'w:pict');
  s = stripTagBlocks(s, 'w:drawing');
  return s;
}

function replaceParaText(seg, value, cleanAll, rprFix) {
  /* 带 ActiveX 复选框的普通段落：原位把 题干/标签/☑□ 填回模板原有 run，
     保留各 run 原字号与控件方框高度对应的行高（见 rewriteCheckboxPara） */
  if (!cleanAll && !rprFix) {
    const fast = rewriteCheckboxPara(seg, value);
    if (fast) return fast;
  }
  const ctlRpr = firstCtlRunRpr(seg);
  const ctlSz = ctlBoxHeightSz(seg);
  /* 模板选项段落里的复选框是 ActiveX 控件（w:object>w:control，渲染成方框图片）。
     整段重写时必须先清掉，否则文字换了、方框还在，末尾会残留一串 □ */
  seg = stripCtlBox(seg);
  if (cleanAll) seg = stripParaDecor(seg);
  const v = escLinesXml(value);
  let used = false;
  const out2 = seg.replace(RE_WT, function (all, open, inner, close) {
    if (!used) { used = true; return open + v + close; }
    return open + close;
  });
  if (used) return (ctlSz && !rprFix) ? splitCheckGlyphRuns(out2, ctlSz) : out2;
  /* 段落里一个 w:t 都没有（模板把「☐达标 ☐不达标」做成图片）：直接在 pPr 后补一个 run */
  const ppr = out2.match(/<w:pPr>[\s\S]*?<\/w:pPr>/);
  const rprM = ppr ? ppr[0].match(/<w:rPr>[\s\S]*?<\/w:rPr>/) : null;
  /* 无文字的控件段优先沿用模板控件 run 的完整 rPr（加粗/字号/颜色），其次 pPr rPr，最后默认正文 */
  const rpr = rprFix || ctlRpr || (rprM ? rprM[0] : '<w:rPr><w:rFonts w:hint="eastAsia"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr>');
  const run = '<w:r>' + rpr + '<w:t xml:space="preserve">' + v + '</w:t></w:r>';
  let out = out2;
  if (ppr) {
    const pos = out2.indexOf(ppr[0]) + ppr[0].length;
    out = out2.slice(0, pos) + run + out2.slice(pos);
  } else {
    const pm = out2.match(/<w:p(?=[\s/>])[^>]*>/);
    if (!pm) return out2;
    if (/\/>$/.test(pm[0])) {
      const open = pm[0].replace(/\s*\/>$/, '>');
      out = out2.slice(0, pm.index) + open + run + '</w:p>' + out2.slice(pm.index + pm[0].length);
    } else {
      const p2 = pm.index + pm[0].length;
      out = out2.slice(0, p2) + run + out2.slice(p2);
    }
  }
  return (ctlSz && !rprFix) ? splitCheckGlyphRuns(out, ctlSz) : out;
}

/* 建筑类别标题（住宅建筑 / 公共建筑）前的复选框：模板里有两种形态——Wingdings 符号
   （w:sym）或旧式 ActiveX 复选框（w:object > w:control）。导出时按首页建筑类型自动
   勾选：符号段只改 w:char（F0FE 已勾选 / 00A8 空框），不动文字与格式；ActiveX 段去掉
   控件后把「☑ / □」写进标题文字所在的 run（保留模板原有的加粗等格式）。 */
function tickParaCheck(seg, on, label) {
  const ctlSz = ctlBoxHeightSz(seg);
  let s = stripCtlBox(seg);
  const ch = on ? 'F0FE' : '00A8';
  if (/<w:sym\b[^>]*\/>/.test(s)) {
    let hit = false;
    s = s.replace(/<w:sym\b[^>]*\/>/g, function (m) {
      hit = true;
      if (/\bw:char="[^"]*"/i.test(m)) return m.replace(/\bw:char="[^"]*"/i, 'w:char="' + ch + '"');
      if (/\bw:char='[^']*'/i.test(m)) return m.replace(/\bw:char='[^']*'/i, 'w:char="' + ch + '"');
      return m.replace(/\s*\/>$/, ' w:char="' + ch + '"/>');
    });
    if (hit) return s;
  }
  const target = String(label || '').replace(/[\s\u3000]/g, '');
  const mark = on ? '☑ ' : '□ ';
  let done = false;
  let out = s.replace(/(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g, function (all, open, inner, close) {
    if (done) return all;
    const plain = inner.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, '').replace(/[\s\u3000]/g, '');
    if (plain === target) {
      done = true;
      return open + mark + escXml(target) + close;
    }
    return all;
  });
  if (done) {
    /* 原控件位置常留一个纯空格 run，去掉避免「☑  住宅建筑」多一个空格 */
    out = out.replace(/(<w:t(?:\s[^>]*)?>)[\s\u3000]*(<\/w:t>)/g, '$1$2');
    return ctlSz ? splitCheckGlyphRuns(out, ctlSz) : out;
  }
  const fb = replaceParaText(s, mark + target, false);
  return ctlSz ? splitCheckGlyphRuns(fb, ctlSz) : fb;
}

/* 模板段落内的行内输入位：按出现顺序记录原占位宽度、是否带单下划线以及原 run 字体格式 */
function templateFieldSpecs(seg) {
  const out = [];
  const runs = String(seg || '').match(new RegExp(RE_RUN.source, 'g')) || [];
  runs.forEach(function (run) {
    if (/<w:control\b|<w:object\b/.test(run)) return;
    const txt = runPlainText(run).replace(/[\s\u3000]/g, '');
    if (!/^(?:点击填写|单击填写)$/.test(txt)) return;
    out.push({
      u: /<w:u\b/.test(run),
      width: Math.max(1, txt.length),
      rpr: (run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0]
    });
  });
  return out;
}
function withUnderlineRpr(rpr) {
  const base = rpr || '<w:rPr><w:rFonts w:hint="eastAsia"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr>';
  if (/<w:u\b/.test(base)) return base;
  if (/<\/w:rPr>/.test(base)) return base.replace(/<\/w:rPr>\s*$/, '<w:u w:val="single"/></w:rPr>');
  return '<w:rPr><w:u w:val="single"/></w:rPr>';
}
/* 整段重写：保留 pPr 与模板首个文本 run 的字体字号（用于段落内带复选框/多段混合文本）。
   segs 为结构化片段（文字/复选框/行内输入位）时，输入位按模板原有格式输出：
   未填写保留等宽空白，模板该输入位带下划线则继续保留单下划线。 */
function paraAllText(seg, value, segs) {
  const ctlSz = ctlBoxHeightSz(seg);
  const fields = templateFieldSpecs(seg);
  const baseRpr = firstTextRunRpr(seg)
    || '<w:rPr><w:rFonts w:hint="eastAsia"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr>';
  seg = stripCtlBox(seg);          /* 同上：先去掉 ActiveX 复选框 */
  const m = seg.match(/^<w:p(?:\s[^>]*)?>\s*<w:pPr>[\s\S]*?<\/w:pPr>/);
  let head = m ? m[0] : (seg.match(/^<w:p(?=[\s/>])[^>]*>/) || ['<w:p>'])[0];
  if (/\/>$/.test(head)) head = head.replace(/\s*\/>$/, '>');
  let runs = '';
  if (Array.isArray(segs) && segs.length) {
    let fi = 0;
    const out = [];
    segs.forEach(function (sg) {
      if (!sg) return;
      if (sg.br) { out.push('<w:r><w:br/></w:r>'); return; }
      let text = sg.v == null ? '' : String(sg.v);
      let rpr = baseRpr;
      if (sg.u) {
        const fld = fields[fi++] || null;
        const under = fld ? fld.u : true;
        const width = (fld && fld.width) || 4;
        if (text === '') text = '\u3000'.repeat(width);
        rpr = under
          ? ((fld && /<w:u\b/.test(fld.rpr || '')) ? fld.rpr : withUnderlineRpr(baseRpr))
          : baseRpr;
      }
      const lines = text.replace(/\r\n?/g, '\n').split('\n');
      lines.forEach(function (line, i) {
        if (i) out.push('<w:r><w:br/></w:r>');
        out.push(checkRunsForLine(line, rpr, ctlSz));
      });
    });
    runs = out.join('');
  } else {
    /* 值里的 \n 换成 Word 的换行符，保留模板里同一段落内的分行 */
    runs = String(value).split(/\r?\n/).map(function (line, i) {
      return (i ? '<w:r><w:br/></w:r>' : '') + checkRunsForLine(line, baseRpr, ctlSz);
    }).join('');
  }
  return head + runs + '</w:p>';
}

/* 按段落纯文本查找。
   模板里的选项段落形如「题干：是、否」，而 data 里只存了选项（raw = "是、否"），
   有的段落还夹着 ActiveX 复选框（文字被拆成多个 run），所以不能只做「完全相等」：
   依次尝试 ①原文相等 ②题干+选项规范化相等/包含 ③仅选项规范化相等/包含，
   并且优先在本条文（scope）的段落范围内找，避免同一条里多个「是否」串位。 */
const normPara = function (s) {
  return String(s)
    .replace(/点击填写|(?:单击|点击)(?:或点击)?此处输入文字[。.]?/g, '')   /* 模板占位文字，data 里没有 */
    /* 下标/上标统一成普通字符：模板用普通数字+字体上下标（如 PM10、PM2.5、m2、hm2），
       data 里常用 Unicode 下标/上标（PM₁₀、PM₂.₅、m²、hm²），不归一化会导致段落匹配失败 */
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, function (ch) { return String(ch.charCodeAt(0) - 0x2080); })
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, function (ch) {
      return { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' }[ch] || ch;
    })
    .replace(/[₊₋]/g, function (ch) { return ch === '₊' ? '+' : '-'; })
    .replace(/[\s\u3000、，,；;／\/|｜·]+/g, '');
};

/* 段落文本缓存按「每次导出」独立保存（返回对象给本次调用持有），不再放模块级变量：
   多窗口并发导出时互不覆盖，导出结束随调用释放。 */
function buildParaCache(xml, paras) {
  const text = paras.map(function (r) {
    const seg = xml.slice(r[0], r[1]);
    const hits = seg.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [];
    return hits.map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('').replace(/[\s\u3000]/g, '');
  });
  return { text: text, norm: text.map(normPara) };
}

/* 条文段落范围：扫描模板全部条文号起始段建立自然边界（取最后一次出现以避开目录页），
   再按 scopeIds 过滤输出，避免未填条文被跳过后搜索区间跨条文串位 */
function buildScopeRanges(textArr, scopeIds) {
  const start = {};
  for (let i = 0; i < textArr.length; i++) {
    const m = /^(\d+\.\d+(?:\.\d+)?)(?![\d.])/.exec(textArr[i]);
    if (m) start[m[1]] = i;
  }
  const allIds = Object.keys(start).sort(function (a, b) { return start[a] - start[b]; });
  const range = {};
  allIds.forEach(function (id, k) {
    if (!scopeIds || scopeIds.has(id)) {
      range[id] = [start[id], k + 1 < allIds.length ? start[allIds[k + 1]] : textArr.length];
    }
  });
  return range;
}

function findParaByText(xml, paras, old, opt, pc) {
  const T = pc.text, N = pc.norm;
  const o = opt || {};
  const used = o.used || null;   /* 已被别的选项块占用的段落（住宅/公建各一套时按顺序各配一段） */
  const free = function (i) { return !used || !used.has(i); };
  const key = String(old).replace(/[\s\u3000]/g, '');
  const head = String(o.head || '');
  const headKey = head.replace(/[\s\u3000：:]/g, '');
  const rawKey = key.replace(/[：:]/g, '');
  /* data 里 raw 有的已含题干，避免拼两遍 */
  const withHead = (headKey && rawKey.indexOf(headKey) !== 0) ? normPara(head + old) : normPara(old);
  const rawNorm = normPara(old);
  const rg = (o.range && o.scope && o.range[o.scope]) || null;
  const from = rg ? rg[0] : 0, to = rg ? rg[1] : T.length;
  const occ = o.occ != null ? Math.max(0, parseInt(o.occ, 10) || 0) : -1;
  let i;
  if (occ >= 0) {
    /* 同一条文里住宅/公建各有一段文字完全相同的填空段时，按数据块顺序取该条文范围内的第 occ 个匹配段。
       即使前面住宅段为空（没有生成填充操作），公建段的值也不能落到住宅段上。 */
    const pickOcc = function (test) {
      let seen = -1;
      for (let j = from; j < to; j++) {
        if (!test(j)) continue;
        seen++;
        if (seen === occ) return free(j) ? j : -1;
      }
      return -1;
    };
    const tests = [
      function (j) { return T[j] === key; },
      function (j) { return N[j] === withHead; },
      function (j) { return N[j].indexOf(withHead) >= 0; },
      function (j) { return N[j] === rawNorm; },
      function (j) { return N[j].indexOf(rawNorm) >= 0; }
    ];
    for (let ti = 0; ti < tests.length; ti++) {
      const hit = pickOcc(tests[ti]);
      if (hit >= 0) return hit;
    }
    /* 带 occ 的选项段只认本条文范围/本次序号，绝不全局兜底抢别的条文或表格里的「是否」 */
    return -1;
  }
  if (o.strict && rg) {
    /* 只在自己条文范围内找，不全局兜底（否则会抢到下一条的段落） */
    for (i = from; i < to; i++) if (free(i) && T[i] === key) return i;
    for (i = from; i < to; i++) if (free(i) && N[i] === withHead) return i;
    for (i = from; i < to; i++) if (free(i) && N[i].indexOf(withHead) >= 0) return i;
    return -1;
  }
  for (i = from; i < to; i++) if (free(i) && T[i] === key) return i;
  for (i = from; i < to; i++) if (free(i) && N[i] === withHead) return i;
  for (i = from; i < to; i++) if (free(i) && N[i].indexOf(withHead) >= 0) return i;
  for (i = from; i < to; i++) if (free(i) && N[i] === rawNorm) return i;
  for (i = from; i < to; i++) if (free(i) && N[i].indexOf(rawNorm) >= 0) return i;
  /* 已经定位到本条文范围时不能全局兜底：旧模板范围被表格数字截断时，8.2.3 的
     「是、否」曾全局误命中 6.1.3 表里的「是 否」格，导致 8.2.3 仍是空框、6.1.3 反被改写 */
  if (rg) return -1;
  /* 兜底：仅当 scope 缺省/模板无法识别条文范围时全文找 */
  for (i = 0; i < T.length; i++) if (free(i) && T[i] === key) return i;
  for (i = 0; i < T.length; i++) if (free(i) && N[i] === rawNorm) return i;
  return -1;
}

/* 把内容控件（sdt）外壳整层剥掉，只留里面的内容（run / 段落 / 表格）。
   从最内层开始剥（内容里不能再含 <w:sdt>），循环到没有为止，避免嵌套时配对错位。
   例外：带 w14:checkbox 的复选框内容控件必须原样保留，否则「达标自评」导出后不可点击。 */
function unwrapSdt(xml) {
  let out = xml;
  for (let guard = 0; guard < 30; guard++) {
    let changed = false;
    out = out.replace(/<w:sdt(?:\s[^>]*)?>((?:(?!<w:sdt(?=[\s>]))[\s\S])*?)<\/w:sdt>/g, function (all, inner) {
      if (/<w14:checkbox\b/.test(inner)) return all;
      changed = true;
      let x = inner.replace(/<w:sdtPr(?:\s[^>]*)?>[\s\S]*?<\/w:sdtPr>|<w:sdtPr(?:\s[^>]*)?\/>/g, '');
      /* sdtEndPr 也要一起删：只删 sdtPr/sdtContent 会留下孤立的 sdtEndPr，
         XML 结构虽然合法，但 Word 会直接报「文件打开错误」（WPS 能开） */
      x = x.replace(/<w:sdtEndPr(?:\s[^>]*)?>[\s\S]*?<\/w:sdtEndPr>|<w:sdtEndPr(?:\s[^>]*)?\/>/g, '');
      const cm = x.match(/<w:sdtContent(?:\s[^>]*)?>([\s\S]*)<\/w:sdtContent>/);
      if (cm) return cm[1];
      return x.replace(/<w:sdtContent(?:\s[^>]*)?\/>/g, '');
    });
    if (!changed) break;
  }
  return out;
}
/* 校验/收口共用：只允许保留带 w14:checkbox 的复选框内容控件，其余 sdt 都算残留 */
function hasResidualSdt(xml) {
  let s = String(xml || '');
  for (let guard = 0; guard < 30; guard++) {
    const prev = s;
    s = s.replace(/<w:sdt(?:\s[^>]*)?>((?:(?!<w:sdt(?=[\s>]))[\s\S])*?)<\/w:sdt>/g, function (all, inner) {
      return /<w14:checkbox\b/.test(inner) ? '' : all;
    });
    if (s === prev) break;
  }
  return /<w:sdt(?=[\s>\/])/.test(s);
}
/* 少数自定义模板（旧版 Word/转换器生成）根节点没声明 w14 命名空间，注入复选框控件前补上 */
function ensureW14Ns(xml) {
  if (!/<w14:checkbox\b/.test(xml) || /<w:document\b[^>]*\bxmlns:w14=/.test(xml)) return xml;
  return xml.replace(/<w:document\b/, '<w:document xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"');
}

/* ================= 版式收口 ================= */
/* 一、封面：「深圳市绿色建筑协会 编制 V5.0」必须留在第 1 页、且落在模板的底部位置。
   模板里这张封面表是「浮动表格」（tblpPr，浮在正文流之外），协会行靠表格后面 4 段空行顶到底部；
   项目名称/建设单位/参与单位一多行，表格长高，协会行要么被挤到紧贴表格（位置偏高），要么翻到第 2 页。
   做法：协会行改成「页面级固定框架段落」（framePr vAnchor=page），钉在距页顶 712.5pt 处
   （与模板实测文字顶 716.5pt 一致）；表格后的 4 段空行压到最小，避免把分页符顶到下一页。 */
const EMU_CM = 360000;
const COVER_ROWS = 3;        /* 封面里会被单位名称撑高的行：项目名称 / 建设单位 / 参与单位 */

function cellPlain(seg) {
  return seg.split(/<w:br[^>]*\/>/).map(function (part) {
    const hits = part.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [];
    return hits.map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('');
  }).join('\n');
}

/* 估算一段文字在给定单元格宽度里占几行（全角按 14pt=280 twips、半角按 150 twips） */
function estLines(text, widthTw) {
  const usable = Math.max(800, (widthTw || 6342) - 260);
  let n = 0;
  String(text == null ? '' : text).split('\n').forEach(function (line) {
    let w = 0;
    for (let i = 0; i < line.length; i++) {
      const c = line.codePointAt(i);
      w += c < 128 ? 150 : 280;
      if (c > 0xFFFF) i++;
    }
    n += Math.max(1, Math.ceil(w / usable));
  });
  return n;
}

function coverParts(docXml) {
  const paras = indexParas(docXml);
  const tbls = scan(docXml, /<w:tbl(?=[\s>])|<\/w:tbl>/g);
  let anchor = -1;
  for (let i = 0; i < paras.length; i++) {
    const t = cellPlain(docXml.slice(paras[i][0], paras[i][1]));
    if (t.indexOf('绿色建筑协会') >= 0 && t.indexOf('编制') >= 0) { anchor = i; break; }
  }
  if (anchor < 0) return null;
  const tbl = tbls.filter(function (t) { return t[1] <= paras[anchor][0]; }).pop() || null;
  const spacers = [];
  for (let i = anchor - 1; i >= 0 && spacers.length < 6; i--) {
    const seg = docXml.slice(paras[i][0], paras[i][1]);
    if (cellPlain(seg).trim()) break;
    if (/<w:drawing|<w:pict|v:imagedata/.test(seg)) break;
    spacers.push(i);          /* 由近及远：spacers[0] 紧贴协会行 */
  }
  return { paras: paras, tbl: tbl, spacers: spacers, anchor: anchor };
}

function fitCover(xmlOrig, xml) {
  if (process.env.COVER_OFF === '1') return xml;
  const a = coverParts(xmlOrig), b = coverParts(xml);
  if (!a || !b || !a.tbl || !b.tbl) return xml;

  /* 封面单元格的字号、行距、表格结构一律保持模板原样，只在「单位名称多到换行」把整张表撑高、
     模板下面那 4 行空行已经顶不住时，才动那 4 行不可见的空行（协会行本身仍是模板原来的段落）。 */
  const tblNew = xml.slice(b.tbl[0], b.tbl[1]);
  const rowLines = function (tblSeg) {
    const out = [];
    const rows = tblSeg.match(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g) || [];
    rows.forEach(function (r) {
      /* 同一单元格内多段分别折行后逐段累加，行高取本行各单元格中的最大值；
         不能对整行所有段落取最大值，否则多段单位名称会被当成只占 1 行。 */
      let ln = 1;
      (r.match(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g) || []).forEach(function (cell) {
        let cellLn = 0;
        (cell.match(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g) || []).forEach(function (p) {
          cellLn += estLines(cellPlain(p), 6462);
        });
        if (cellLn > ln) ln = cellLn;
      });
      out.push(ln);
    });
    return out;
  };
  const lines = rowLines(tblNew);       /* 只看前 3 行（项目名称 / 建设单位 / 参与单位）：表是被这三行撑高的 */
  let extra = 0;                       /* 比模板多出来的行数 */
  for (let i = 0; i < COVER_ROWS; i++) {
    extra += Math.max(0, (lines[i] || 1) - 1);
  }
  /* 统计真正的「参与单位」家数：只数参与单位字段里的显式换行（一行一家），
     不能把同一格里的「建设单位 1 行 + 参与单位 2 行」合计 3 行误当成 3 家单位。
     旧式/自定义封面若没有「参与单位名称：」标签，则退回按格内最大行数估算。 */
  const countUnits = function (tblSeg) {
    const rows = tblSeg.match(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g) || [];
    let maxUnits = 1;
    for (let ri = 0; ri < Math.min(rows.length, COVER_ROWS); ri++) {
      let found = false, labeled = 0, fallback = 1;
      (rows[ri].match(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g) || []).forEach(function (cell) {
        let cellLn = 0, inPart = false;
        (cell.match(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g) || []).forEach(function (p) {
          const txt = cellPlain(p);
          cellLn += estLines(txt, 6462);
          if (/参与单位(?:名称)?[：:]/.test(txt)) {
            found = true;
            inPart = true;
            const val = txt.replace(/^[\s\S]*?参与单位(?:名称)?[：:][\s\u3000]*/, '');
            labeled += Math.max(1, val ? val.split('\n').length : 0);
          } else if (inPart) {
            labeled += Math.max(1, txt.split('\n').length);
          }
        });
        if (cellLn > fallback) fallback = cellLn;
      });
      maxUnits = Math.max(maxUnits, found ? labeled : fallback);
    }
    return maxUnits;
  };
  const units = countUnits(tblNew);
  /* 不管有没有换行，协会行一律钉死：参与单位 1 家还是 6 家，它都停在同一高度 */
  if (extra <= 0) return pinAssoc(xml);

  /* 每行 3 家以上单位时，模板那 4 行空行再怎么让也放不下，才动封面单元格的行距 */
  const tighten = extra >= 4 || units >= 3;
  let tblFix = tblNew;
  if (tighten) {
    /* 行距收到单倍（1.1cm → 0.55cm 一行），两三行文字仍落在模板 1.2cm 的行高里，表格不再长高 */
    tblFix = pprAddInParaBlocks(tblNew, ['<w:snapToGrid w:val="0"/>'])
      .replace(/ w:line="288" w:lineRule="auto"/g, ' w:line="240" w:lineRule="auto"');
    if (units >= 5) {
      /* 每行 5 家以上，再收一档字号 */
      tblFix = tblFix.replace(/<w:sz w:val="28"\/>/g, '<w:sz w:val="24"/>')
        .replace(/<w:szCs w:val="28"\/>/g, '<w:szCs w:val="24"/>');
    }
  }
  /* 协会行钉在封面页底部（距页顶 719pt），不再依赖那 4 段空行的高度；
     空行本身压到最小，否则表格长高后会把后面的分页符顶到第 2 页、多出一张空白页 */
  let out = xml.slice(0, b.tbl[0]) + tblFix + xml.slice(b.tbl[1]);
  return pinAssoc(out);
}

/* 把「深圳市绿色建筑协会 编制 V5.0」改成页面级固定框架（framePr）
   y = 14380 twips = 719pt：模板实测文字顶 Word 716.5pt / WPS 729.4pt，取中间值，
   两种阅读器里都落在封面底部同一档，且不会压到页脚 */
const COVER_ASSOC_Y = 14380;

function pinAssoc(xml) {
  const p = coverParts(xml);
  if (!p || p.anchor < 0) return xml;
  const t = p.paras;
  const jobs = [];
  p.spacers.forEach(function (i) {
    const seg = xml.slice(t[i][0], t[i][1]);
    const sp = '<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>';
    const block = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(seg);
    let ns;
    if (block) {
      ns = seg.slice(0, block.index) + pprReplaceDirectChild(block[0], 'spacing', sp) + seg.slice(block.index + block[0].length);
    } else {
      ns = pprEnsureInPara(seg, [sp]);
    }
    jobs.push({ s: t[i][0], e: t[i][1], xml: ns });
  });
  const seg = xml.slice(t[p.anchor][0], t[p.anchor][1]);
  const fp = '<w:framePr w:w="8300" w:h="44" w:hRule="atLeast" w:wrap="none"'
    + ' w:vAnchor="page" w:hAnchor="page" w:y="' + COVER_ASSOC_Y + '" w:xAlign="center"/>';
  const ns = pprEnsureInPara(seg, [fp]);
  jobs.push({ s: t[p.anchor][0], e: t[p.anchor][1], xml: ns });
  jobs.sort(function (x, y) { return y.s - x.s; });
  let out = xml;
  jobs.forEach(function (j) { out = out.slice(0, j.s) + j.xml + out.slice(j.e); });
  return fixCoverVAlign(out);
}

/* 封面字段（如「参与单位名称：」）：值为多行时标签单元格不能再垂直居中，
   否则标签夹在单位列表中间；多行时整行单元格改为顶端对齐，与第一行单位齐平。 */
function fixCoverVAlign(xml) {
  /* 封面表始终是正文第一张表；不依赖“协会 编制”锚点（工业标准模板封面没有协会行） */
  const tbls = scan(xml, /<w:tbl(?=[\s>])|<\/w:tbl>/g);
  if (!tbls.length) return xml;
  const p = { tbl: tbls[0] };
  const tblSeg = xml.slice(p.tbl[0], p.tbl[1]);
  let changed = false;
  const tblNew = tblSeg.replace(/<w:tr(?=[\s>])[\s\S]*?<\/w:tr>/g, function (row) {
    if (!/<w:vAlign w:val="center"\s*\/>/.test(row)) return row;
    let multi = false;
    (row.match(/<w:tc(?=[\s>])[\s\S]*?<\/w:tc>/g) || []).forEach(function (cell) {
      let ln = 0;
      (cell.match(/<w:p(?=[\s>])[\s\S]*?<\/w:p>/g) || []).forEach(function (par) {
        const tx = cellPlain(par);
        if (tx.trim()) ln += tx.split('\n').length;
      });
      if (ln > 1) multi = true;
    });
    if (!multi) return row;
    changed = true;
    return row.replace(/<w:vAlign w:val="center"\s*\/>/g, '<w:vAlign w:val="top"/>');
  });
  return changed ? xml.slice(0, p.tbl[0]) + tblNew + xml.slice(p.tbl[1]) : xml;
}
function fixImageBlocks(xml) {
  const tbls = scan(xml, /<w:tbl(?=[\s>])|<\/w:tbl>/g);
  const rows = scan(xml, /<w:tr(?=[\s>])|<\/w:tr>/g);
  const paras = indexParas(xml);
  const jobs = [];
  const seenRows = new Set();
  const seenParas = new Set();
  tbls.forEach(function (t) {
    const seg = xml.slice(t[0], t[1]);
    if (seg.indexOf('name="image_gb_') < 0) return;
    rows.forEach(function (r) {
      if (r[0] < t[0] || r[1] > t[1]) return;
      const rk = r[0] + ':' + r[1];
      if (seenRows.has(rk)) return;
      seenRows.add(rk);
      const rs = xml.slice(r[0], r[1]);
      const ext = rs.match(/<wp:extent cx="\d+" cy="(\d+)"\/>/);
      if (!ext) return;
      const tw = Math.round(+ext[1] / EMU_CM * 567) + 180;
      /* 模板已经给效果图框预留了固定行高（如 6333 twips≈11.17cm）时必须保持模板框高，
         不能为了贴合图片把它压扁；只有图片本身比模板框还高时才把行高撑到装得下图片。 */
      const hm = /<w:trHeight\b[^>]*\bw:val="(\d+)"/.exec(rs);
      const tplTw = hm ? parseInt(hm[1], 10) : 0;
      if (tplTw >= tw) return;
      const needTw = Math.max(tplTw || 0, tw);
      const rs2 = /<w:trHeight[^>]*\/>/.test(rs)
        ? rs.replace(/<w:trHeight[^>]*\/>/, '<w:trHeight w:val="' + needTw + '" w:hRule="atLeast"/>')
        : rs.replace(/<w:trPr>/, '<w:trPr><w:trHeight w:val="' + needTw + '" w:hRule="atLeast"/>');
      if (rs2 !== rs) jobs.push({ s: r[0], e: r[1], xml: rs2 });
    });
    /* 图注和图片表格之间可能隔着空段：往前跳过空段找图注，图注和这些空段一起加 keepNext，
     否则只给紧挨表格的空段加样式，图注仍可能被分到上一页。 */
    let pi = -1;
    const gaps = [];
    for (let i = paras.length - 1; i >= 0; i--) {
      if (paras[i][1] > t[0]) continue;
      const inOtherTbl = tbls.some(function (b) {
        return b[0] < t[0] && b[0] <= paras[i][0] && paras[i][1] <= b[1];
      });
      if (inOtherTbl) break;
      const seg = xml.slice(paras[i][0], paras[i][1]);
      const ftxt = cellPlain(seg).replace(/\s/g, '');
      if (!ftxt) {
        if (gaps.length < 6) gaps.push(i);
        continue;
      }
      pi = i;
      break;
    }
    if (pi >= 0) {
      const ps = xml.slice(paras[pi][0], paras[pi][1]);
      const txt = cellPlain(ps).replace(/\s/g, '');
      if (txt && txt.length < 140) {
        if (!seenParas.has(pi)) {
          seenParas.add(pi);
          if (!/<w:keepNext\b/.test(ps)) {
            jobs.push({ s: paras[pi][0], e: paras[pi][1], xml: pprEnsureInPara(ps, ['<w:keepNext/>', '<w:keepLines/>']) });
          }
        }
        gaps.forEach(function (gi) {
          if (seenParas.has(gi)) return;
          seenParas.add(gi);
          const gs = xml.slice(paras[gi][0], paras[gi][1]);
          if (/<w:keepNext\b/.test(gs)) return;
          jobs.push({ s: paras[gi][0], e: paras[gi][1], xml: pprEnsureInPara(gs, ['<w:keepNext/>']) });
        });
      }
    }
  });
  let out = xml;
  jobs.sort(function (x, y) { return y.s - x.s; });
  jobs.forEach(function (j) { out = out.slice(0, j.s) + j.xml + out.slice(j.e); });
  return out;
}

function addPageBreakBefore(seg) {
  if (!seg || /<w:pageBreakBefore\b/.test(seg)) return seg;
  return pprEnsureInPara(seg, ['<w:pageBreakBefore/>']);
}

/* 模板里的独立分页空段（只含 <w:br w:type="page"/>）被并入下一段的 pageBreakBefore 后，
   手动分页符原本会吃掉的“继承自段落样式的段前距”会重新生效（如 GB 的 heading1
   before=340，会把标题和后面的效果图/总平面图整体下移，挤成两页）。合并分页时，
   若下一段没有直接写 w:before，就把段前距显式归零，保持模板手动分页后的页顶位置。 */
function clearInheritedBeforeSpacing(seg) {
  if (!seg) return seg;
  const pprM = /<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/.exec(seg);
  if (!pprM) return pprEnsureInPara(seg, ['<w:spacing w:before="0"/>']);
  const ppr = pprM[0];
  const spM = /<w:spacing\b[^>]*\/>/.exec(ppr);
  if (!spM) return pprEnsureInPara(seg, ['<w:spacing w:before="0"/>']);
  const sp = spM[0];
  if (/\bw:before="/.test(sp)) return seg;
  const nsp = sp.replace(/<w:spacing\b/, '<w:spacing w:before="0"');
  return seg.slice(0, pprM.index) + ppr.replace(sp, nsp) + seg.slice(pprM.index + pprM[0].length);
}

/* 仅含一个分页符/空白的「过渡段」：模板常在表格与下一条文之间放空段 + 独立分页段，
   或直接把分页符嵌在条文段开头。表格恰好排到页面底部时，这些过渡段会先被挤到新页、
   再触发分页符，Word/WPS 就会多出一整张只有页眉页脚的空白页。 */
function stripInlinePageBreaks(seg) {
  if (!/<w:br\b[^>]*w:type="page"/.test(seg)) return seg;
  let out = seg.replace(/<w:r(?:\s[^>]*)?>((?:(?!<\/w:r>)[\s\S])*?)<w:br\b[^>]*w:type="page"[^>]*\/>((?:(?!<\/w:r>)[\s\S])*?)<\/w:r>/g, function (run, a, b) {
    const rest = (run.slice(run.indexOf('>') + 1)).replace(/<w:br\b[^>]*w:type="page"[^>]*\/>/g, '');
    if (/<w:t\b|<w:drawing\b|<w:pict\b|<w:object\b|<w:sym\b|<w:tab\b|<w:fldChar\b|<w:instrText\b|<w:delText\b/.test(rest)) return rest;
    return '';
  });
  /* 残留的分页符（比如不在 run 里的异常结构）也清掉，分页改由 pageBreakBefore 承担 */
  return out.replace(/<w:br\b[^>]*w:type="page"[^>]*\/>/g, '')
    .replace(/<w:br\b[^>]*w:type="page"[^>]*>[\s\S]*?<\/w:br>/g, '');
}

/* 模板里本来就与前一条写在一起（同页连续排）的条文：9.1.1 与 9.1.2 合排、
   6.2.10~6.2.13 合排。导出时这些条文不强制另起一页，保持与模板一致。 */
const KEEP_WITH_PREV_CLAUSE = new Set(['9.1.2', '6.2.11', '6.2.12', '6.2.13']);

/* 工业标准 3.1.1~3.1.6 六条基本规定在模板里是一组同页连续列表（无段落样式，不是独立评分页），
   导出时必须保持模板原排法，不能按独立条文给每条强加 pageBreakBefore。 */
const BASIC_LIST_CLAUSE = new Set(['3.1.1', '3.1.2', '3.1.3', '3.1.4', '3.1.5', '3.1.6']);
function isUnstyledBasicListClause(seg, cid) {
  return !!seg && BASIC_LIST_CLAUSE.has(cid) && !/<w:pStyle\b[^>]*\bw:val="[^"]+"/.test(seg);
}

/* 后处理：按顶层块整理每条条文的分页，消除表格贴页底时的空白页。
   1) 删掉条文/标题栈前面的空白填充段与独立分页段；
   2) 把条文/标题里嵌着的 <w:br w:type="page"/> 统一改成标题/条文段的 pageBreakBefore；
   3) 表格后不再插额外承接段：紧接表格的正文段落本身就是表格后的合法段落，再塞一个
      空段落会在表格恰好排满页底时被顶到下一页，后面的 pageBreakBefore 又另起一页，
      反而制造只有页眉页脚的纯空白页。 */
function fixClausePageFlow(xml, headingStyleIds) {
  const bsIdx = xml.indexOf('<w:body>');
  const beIdx = xml.lastIndexOf('</w:body>');
  if (bsIdx < 0 || beIdx < 0) return xml;
  const pre = xml.slice(0, bsIdx + 8);
  const body = xml.slice(bsIdx + 8, beIdx);
  const post = xml.slice(beIdx);
  const blocks = [];
  {
    const re = /<(\/?)w:(p|tbl)(?=[\s>\/])[^>]*>/g;
    let m, stack = [], curStart = 0, curTag = '';
    while ((m = re.exec(body))) {
      const closing = m[1] === '/';
      const tag = m[2];
      if (closing) {
        if (stack.length) {
          stack.pop();
          if (!stack.length) {
            blocks.push({ tag: curTag || tag, xml: body.slice(curStart, re.lastIndex) });
            curStart = re.lastIndex; curTag = '';
          }
        }
        continue;
      }
      const selfClose = /\/>$/.test(m[0]);
      if (!stack.length) {
        if (m.index > curStart) blocks.push({ tag: 'raw', xml: body.slice(curStart, m.index) });
        curStart = m.index; curTag = tag;
      }
      if (selfClose) {
        if (!stack.length) {
          blocks.push({ tag: tag, xml: body.slice(curStart, re.lastIndex) });
          curStart = re.lastIndex; curTag = '';
        }
      } else {
        stack.push(tag);
      }
    }
    if (curStart < body.length) blocks.push({ tag: 'raw', xml: body.slice(curStart) });
  }

  const paraText = function (b) { return cellPlain(b.xml || '').trim(); };
  const styleId = function (b) {
    const mm = /<w:pStyle\b[^>]*\bw:val="([^"]+)"/.exec(b.xml || '');
    return mm ? mm[1] : '';
  };
  const isClauseBlock = function (b) {
    if (!b || b.tag !== 'p') return false;
    const txt = paraText(b);
    const cm = /^(\d+\.\d+\.\d+)(?!\d)/.exec(txt);
    if (!cm) return false;
    /* 模板里无段落样式的工业 3.1.1~3.1.6「基本规定」连续列表，保持模板原连续排法 */
    return !isUnstyledBasicListClause(b.xml, cm[1]);
  };
  const isHeadingBlock = function (b) {
    if (!b || b.tag !== 'p') return false;
    const txt = paraText(b);
    if (!txt) return false;                /* 样式为标题的空段只是占位/分页过渡，不算标题栈 */
    if (/^\d+\.\d+\.\d+(?!\d)/.test(txt)) return false;
    const sid = styleId(b);
    if (sid && headingStyleIds && headingStyleIds.has(sid)) return true;
    return /控制项|评分项|一般规定|加分项/.test(txt) || /^[IVXⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+[\s\u3000]*\S/.test(txt);
  };
  const hasProtected = function (b) {
    return /<w:drawing\b|<w:pict\b|<w:object\b|<w:sectPr\b|<w:comment/.test(b.xml || '');
  };
  const isBreakOnly = function (b) {
    if (!b || b.tag !== 'p' || paraText(b) || hasProtected(b)) return false;
    return /<w:br\b[^>]*w:type="page"|<w:pageBreakBefore\b/.test(b.xml);
  };
  const isBlankFiller = function (b) {
    if (!b || b.tag !== 'p' || paraText(b) || hasProtected(b)) return false;
    return !/<w:br\b[^>]*w:type="page"/.test(b.xml);
  };
  const isBookmarkRaw = function (b) {
    return !!b && b.tag === 'raw' && /^(?:\s*<w:bookmark(?:Start|End)\b[^>]*\/>\s*)+$/.test(b.xml);
  };
  const prependParaInner = function (seg, inner) {
    if (!inner) return seg;
    const m = /^<w:p(?=[\s>])[^>]*>/.exec(seg);
    if (!m || /\/>$/.test(m[0])) return seg;
    let at = m[0].length;
    const pp = /^<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/.exec(seg.slice(at));
    if (pp) at += pp[0].length;
    return seg.slice(0, at) + inner + seg.slice(at);
  };

  /* 倒序处理：对后条文前面的删/插不会改变前条文的索引 */
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (!isClauseBlock(blocks[i])) continue;
    const cidHere = (/^\d+\.\d+\.\d+(?!\d)/.exec(paraText(blocks[i])) || [''])[0];
    if (KEEP_WITH_PREV_CLAUSE.has(cidHere)) {
      /* 合排条文通常不再补分页；但模板里若仍给某条（如工业标准 9.1.2）写了内嵌分页，
         也要把内嵌 <w:br> 收成 pageBreakBefore，避免段落被顶到新页后再分页产生空白页。 */
      const ks = blocks[i].xml;
      const kn = stripInlinePageBreaks(ks);
      if (kn !== ks) {
        blocks[i].xml = addPageBreakBefore(kn);
      }
      continue;
    }
    let top = i;
    let hj = i - 1;
    /* 标题与条文之间可能夹着书签结束等 raw 片段，不能因此把标题栈截断，
       否则会把「I 安全」等组标题单独补分页，出现整页只剩一个组标题的孤页。 */
    while (hj >= 0) {
      if (isBookmarkRaw(blocks[hj])) { hj--; continue; }
      if (isHeadingBlock(blocks[hj])) { top = hj; hj--; continue; }
      break;
    }

    /* 去掉标题栈前面的空段与独立分页段；其中若有 TOC 书签，搬到标题/条文段开头保留 */
    let cut = top;
    while (cut - 1 >= 0 && (isBookmarkRaw(blocks[cut - 1]) || isBreakOnly(blocks[cut - 1]) || isBlankFiller(blocks[cut - 1]))) cut--;
    let movedBm = '';
    if (cut < top) {
      for (let r = cut; r < top; r++) {
        const bm = blocks[r].xml.match(/<w:bookmark(?:Start|End)\b[^>]*\/>|<w:bookmark(?:Start|End)\b[^>]*>[\s\S]*?<\/w:bookmark(?:Start|End)>/g);
        if (bm) movedBm += bm.join('');
      }
      const removed = top - cut;
      blocks.splice(cut, removed);
      top = cut;
      i -= removed;
    }

    const ti = top;
    /* 统一分页方式：标题栈与条文段的内嵌分页符全部改成最外层标题/条文的
       pageBreakBefore。内嵌 <w:br> 在表格恰好排满页底时会把段落本身先顶到新页，
       再在段内触发分页，留下空白页；pageBreakBefore 只分一次页。 */
    for (let k = ti; k <= i; k++) {
      if (blocks[k].tag !== 'p') continue;
      const seg = blocks[k].xml;
      const ns = stripInlinePageBreaks(seg);
      if (ns !== seg) blocks[k].xml = ns;
    }
    blocks[ti].xml = addPageBreakBefore(blocks[ti].xml);
    if (movedBm) blocks[ti].xml = prependParaInner(blocks[ti].xml, movedBm);
  }
  return pre + blocks.map(function (b) { return b.xml; }).join('') + post;
}

/* 表格分页收口（不改文字、行高、边框、列宽，只补 Word 分页属性）：
   1) 所有行禁跨页拆行（cantSplit）；
   2) 跨页时重复表头（tblHeader）；
   3) 小表格整表同页（仅限少行且高度不超过约 1/3 页；较高表允许跨页，避免留大片空白）；
   4) 超出一页/较高的表格允许跨页，但表首 3 行与表尾 2 行分别绑定，避免页底/页顶孤立一行；
   5) 单元格短段落 keepLines，表格前标题/导语 keepNext；
   6) 不改模板文件本身，只在导出结果上处理；实际提交材料表的预留空行、行高、边框保持原样。 */
const TRPR_ORDER = {
  cnfStyle: 0, divId: 1, gridBefore: 2, gridAfter: 3, wBefore: 4, wAfter: 5,
  cantSplit: 6, trHeight: 7, tblHeader: 8, tblCellSpacing: 9, jc: 10, hidden: 11,
  ins: 12, del: 13, trPrChange: 14
};
function trprInsertInner(inner, frag) {
  const tm = /^<w:([A-Za-z0-9]+)\b/.exec(frag || '');
  const rank = tm && TRPR_ORDER[tm[1]] != null ? TRPR_ORDER[tm[1]] : 30;
  const re = /<(\/?)(w:[A-Za-z0-9]+)\b[^>]*?(\/?)>/g;
  let depth = 0, insertAt = inner.length, m;
  while ((m = re.exec(inner)) !== null) {
    const closing = m[1] === '/', self = m[3] === '/';
    if (!closing && depth === 0) {
      const name = m[2].slice(2);
      const r = TRPR_ORDER[name] != null ? TRPR_ORDER[name] : 30;
      if (r > rank) { insertAt = m.index; break; }
    }
    if (closing) depth = Math.max(0, depth - 1);
    else if (!self) depth++;
  }
  return inner.slice(0, insertAt) + frag + inner.slice(insertAt);
}
function trprAddFlag(rowXml, tag) {
  const om = /^<w:tr(?=[\s>])[^>]*>/.exec(rowXml || '');
  if (!om) return rowXml;
  const open = om[0];
  const rest = rowXml.slice(open.length);
  const selfM = /^<w:trPr\s*\/>/.exec(rest);
  if (selfM) return open + '<w:trPr><w:' + tag + '/></w:trPr>' + rest.slice(selfM[0].length);
  const pm = /^<w:trPr(?:\s[^>]*)?>([\s\S]*?)<\/w:trPr>/.exec(rest);
  const innerRaw = pm ? pm[1] : '';
  const positiveRe = new RegExp('<w:' + tag + '\\b(?![^>]*\\bw:val="(?:0|false|off)")[^>]*/?>');
  let inner = innerRaw;
  if (positiveRe.test(inner)) {
    if (pm) return rowXml;
  } else {
    /* 同一个开关若被模板显式写成关闭，先改回打开 */
    inner = inner.replace(new RegExp('<w:' + tag + '\\b[^>]*\\bw:val="(?:0|false|off)"[^>]*/?>'), '');
    inner = trprInsertInner(inner, '<w:' + tag + '/>');
  }
  if (pm) return open + '<w:trPr>' + inner + '</w:trPr>' + rest.slice(pm[0].length);
  return open + '<w:trPr>' + inner + '</w:trPr>' + rest;
}
function addRowParaFlag(rowXml, frag) {
  return String(rowXml).replace(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>|<w:p(?=[\s>])[^>]*\/>/g, function (ps) {
    return pprEnsureInPara(ps, [frag]);
  });
}
function addShortParaKeepLines(seg) {
  return String(seg).replace(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>|<w:p(?=[\s>])[^>]*\/>/g, function (ps) {
    const t = cellPlain(ps).trim();
    if (!t || t.length > 320) return ps;
    return pprEnsureInPara(ps, ['<w:keepLines/>']);
  });
}

function fixTablePageFlow(xml) {
  const bsIdx = xml.indexOf('<w:body>');
  const beIdx = xml.lastIndexOf('</w:body>');
  if (bsIdx < 0 || beIdx < 0) return xml;
  const pre = xml.slice(0, bsIdx + 8);
  const body = xml.slice(bsIdx + 8, beIdx);
  const post = xml.slice(beIdx);
  const blocks = [];
  {
    const re = /<(\/?)w:(p|tbl)(?=[\s>\/])[^>]*>/g;
    let m, stack = [], curStart = 0, curTag = '';
    while ((m = re.exec(body))) {
      const closing = m[1] === '/', tag = m[2];
      if (closing) {
        if (stack.length) {
          stack.pop();
          if (!stack.length) {
            blocks.push({ tag: curTag || tag, xml: body.slice(curStart, re.lastIndex) });
            curStart = re.lastIndex; curTag = '';
          }
        }
        continue;
      }
      const selfClose = /\/>$/.test(m[0]);
      if (!stack.length) {
        if (m.index > curStart) blocks.push({ tag: 'raw', xml: body.slice(curStart, m.index) });
        curStart = m.index; curTag = tag;
      }
      if (selfClose) {
        if (!stack.length) {
          blocks.push({ tag: tag, xml: body.slice(curStart, re.lastIndex) });
          curStart = re.lastIndex; curTag = '';
        }
      } else {
        stack.push(tag);
      }
    }
    if (curStart < body.length) blocks.push({ tag: 'raw', xml: body.slice(curStart) });
  }

  /* 1) 分节符段落去重分页（Word 专项）：段内 <w:sectPr>（默认 nextPage）本身就会在分节处
     另起一页；模板常在同一个空段落里再带一个 <w:br w:type="page"/>，Word 会连续分两次页，
     在 8.2.9 材料表与第 9 章之间生成整页只有页眉页脚的纯空白页（WPS 会折叠其中一次分页，
     所以只在 WPS 看容易漏掉）。这里把非连续/非分栏分节符段落里的显式分页符和
     pageBreakBefore 去掉，保留 sectPr、文字和 TOC 书签；continuous/nextColumn 分节符的
     显式分页仍可能是必要的，保持不动。 */
  blocks.forEach(function (b) {
    if (!b || b.tag !== 'p' || !/<w:sectPr\b/.test(b.xml)) return;
    const sm = /<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/.exec(b.xml);
    if (!sm) return;
    const tm = /<w:type\b[^>]*\bw:val="([^"]+)"/.exec(sm[0]);
    const sectType = tm ? tm[1] : 'nextPage';
    if (sectType === 'continuous' || sectType === 'nextColumn') return;
    b.xml = stripInlinePageBreaks(b.xml)
      .replace(/<w:pageBreakBefore\b[^>]*\/>/g, '')
      .replace(/<w:pageBreakBefore\b[^>]*>[\s\S]*?<\/w:pageBreakBefore>/g, '');
  });

  /* 版心可用高度（A4 模板约 13958 twips）。
     只有“行数少且高度不超过版心约 1/3”的小表才整表同页；超过这个体量的表格
     允许跨页（行仍不拆、表头重复、表首/表尾各绑定 2 行），避免整表下移后
     上一页留下半页空白。 */
  let pageAvailH = 13958;
  const pgSzM = /<w:pgSz\b[^>]*\bw:h="(\d+)"/.exec(xml);
  const pgMarM = /<w:pgMar\b[^>]*>/.exec(xml);
  if (pgSzM && pgMarM) {
    const mt = /\btop="(\d+)"/.exec(pgMarM[0]);
    const mb = /\bbottom="(\d+)"/.exec(pgMarM[0]);
    const v = (+pgSzM[1]) - (mt ? +mt[1] : 0) - (mb ? +mb[1] : 0);
    if (v > 4000) pageAvailH = v;
  }
  const wholeMaxH = Math.floor(pageAvailH * 0.35);
  const wholeMaxRows = 10;

  const getRows = function (tblXml) {
    return tblXml.match(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g) || [];
  };
  const getCells = function (rowXml) {
    return rowXml.match(/<w:tc(?=[\s>])[^>]*>[\s\S]*?<\/w:tc>/g) || [];
  };
  const estimateRowH = function (rowXml) {
    let minH = 0;
    const hm = /<w:trHeight\b[^>]*\bw:val="(\d+)"/.exec(rowXml);
    if (hm) minH = +hm[1] + 60;
    let cellH = 0;
    getCells(rowXml).forEach(function (tc) {
      const wm = /<w:tcW\b[^>]*\bw:w="(\d+)"/.exec(tc);
      const width = wm ? +wm[1] : 1800;
      let h = 60;
      const ps = tc.match(/<w:p(?=[\s>])[^>]*>[\s\S]*?<\/w:p>|<w:p(?=[\s>])[^>]*\/>/g) || [];
      if (!ps.length) h += 260;
      ps.forEach(function (psx) {
        const txt = cellPlain(psx).trim();
        const hasObj = /<w:drawing\b|<w:pict\b|<w:object\b/.test(psx);
        if (hasObj) h += 1400;
        if (txt) h += estLines(txt, width) * 300 + 40;
        else if (!hasObj) h += 120;
      });
      if (h > cellH) cellH = h;
    });
    return Math.max(minH, cellH || 260);
  };
  const estimateTableH = function (tblXml) {
    let sum = 60;
    getRows(tblXml).forEach(function (r) { sum += estimateRowH(r); });
    return sum;
  };
  const rowCellTexts = function (rowXml) {
    return getCells(rowXml).map(function (c) { return cellPlain(c).replace(/\s+/g, ' ').trim(); });
  };
  const looksHeaderRow = function (rowXml) {
    const texts = rowCellTexts(rowXml);
    if (texts.length < 2) return false;
    const nonEmpty = texts.filter(Boolean);
    if (nonEmpty.length < 2) return false;
    if (nonEmpty.some(function (t) { return t.length > 32; })) return false;
    if (texts.some(function (t) { return /^[\d.～~\/\-—%]+$/.test(t) || /^[☑□√]/.test(t); })) return false;
    const joined = texts.join('|');
    if (/序号|名称|编号|条文|材料|技术要求|是否|评价内容|评价分值|自评得分|分值范围|项目情况|功能或类型|数量|作用|共享|房间类型|指标|设备|参数|类型|星级|自评情况|证明路径|控制项|评分项/.test(joined)) return true;
    return nonEmpty.every(function (t) { return t.length <= 15; }) && !/^\d/.test(nonEmpty[0]);
  };
  /* 多级表头第二行及后续子表头：模板里常见第一行是跨列/纵向合并的组表头
     （如“照明功率密度（W/m2）”跨 4 列），下一行是“实际值｜标准值｜实际值｜目标值”
     的子列名；这一行若没标 tblHeader，跨页续表就只剩第一行表头。识别这类
     连续子表头行：上一级表头有纵向合并 restart + 横向 gridSpan，当前行承接
     纵向合并 continue，且内容全是短的列名标签（不是数字/勾选/长句）。 */
  const looksSubHeaderRow = function (rowXml, groupRowXml) {
    if (!rowXml || !groupRowXml) return false;
    const groupHasRestart = /<w:vMerge\b[^>]*\bw:val="restart"/.test(groupRowXml);
    const groupHasSpan = /<w:gridSpan\b[^>]*\bw:val="(?:[2-9]|\d{2,})"/.test(groupRowXml);
    if (!groupHasRestart || !groupHasSpan) return false;
    /* 纵向合并续格：Word 常写 <w:vMerge/>，也有的模板写 w:val="continue" */
    const curHasContinue = /<w:vMerge\b[^>]*\bw:val="continue"/.test(rowXml) || /<w:vMerge\s*\/>/.test(rowXml);
    if (!curHasContinue) return false;
    const nonEmpty = rowCellTexts(rowXml).filter(Boolean);
    if (nonEmpty.length < 2) return false;
    if (nonEmpty.some(function (t) { return t.length > 32 || /[。；]/.test(t); })) return false;
    if (nonEmpty.some(function (t) { return /^[\d.～~\/\-—%]+$/.test(t) || /^[☑□√]/.test(t); })) return false;
    return true;
  };
  const processTable = function (tblXml) {
    let rows = getRows(tblXml);
    if (!rows.length) return tblXml;
    const n = rows.length;
    /* 单行单格内容框（评价要点/实际提交材料等）按模板原状保留行分页设置：
       模板未禁止行跨页时不要强加 cantSplit，否则超长评价框会被整体推到下一页，
       前页只剩“1 评价要点：”标题造成近空白页。改为允许内容框自然跨页延续。
       多行表格仍逐行加 cantSplit（行不拆、仅在行间跨页）。 */
    const isOneCellBox = n === 1 && getCells(rows[0]).length === 1;
    /* 小体量的多段内容框（工业「实际提交材料」按模板预留段展开后的 4~13 行）整框同页，
       避免只溢出一行到下一页、下一段条文又强制分页造成近空白页；超长单格内容框仍允许自然跨页。 */
    let smallMultiParaBox = false;
    if (isOneCellBox && /<!--gbratt-->/.test(rows[0])) {
      const pN = (rows[0].match(/<w:p(?=[\s>])/g) || []).length;
      if (pN >= 2 && pN <= 20 && estimateTableH(rows[0]) <= Math.floor(pageAvailH * 0.5)) smallMultiParaBox = true;
    }
    rows = rows.map(function (r) {
      return isOneCellBox ? (smallMultiParaBox ? trprAddFlag(r, 'cantSplit') : r) : trprAddFlag(r, 'cantSplit');
    });

    /* 识别真正表头：模板已有 tblHeader 的行全部保留；没有的按列名行补首行 */
    let headerIdx = [];
    rows.forEach(function (r, i) {
      const trm = /<w:trPr(?:\s[^>]*)?>[\s\S]*?<\/w:trPr>/.exec(r);
      if (!trm) return;
      const hm = /<w:tblHeader\b[^>]*\/?>/.exec(trm[0]);
      if (hm && !/\bw:val="(?:0|false|off)"/.test(hm[0])) headerIdx.push(i);
    });
    if (!headerIdx.length && n >= 2 && looksHeaderRow(rows[0])) {
      rows[0] = trprAddFlag(rows[0], 'tblHeader');
      headerIdx = [0];
    }
    /* 表头不是只有首行时，把紧跟的连续子表头行一并标成 tblHeader，跨页续表才能整段重复 */
    if (headerIdx.length && headerIdx[0] === 0) {
      let hk = 0;
      while (headerIdx.indexOf(hk) >= 0) hk++;
      for (; hk < n && hk <= 4; hk++) {
        if (headerIdx.indexOf(hk) >= 0) continue;
        if (!looksSubHeaderRow(rows[hk], rows[0])) break;
        rows[hk] = trprAddFlag(rows[hk], 'tblHeader');
        headerIdx.push(hk);
      }
    }
    headerIdx.sort(function (a, b) { return a - b; });

    const estH = estimateTableH(rows.join(''));
    const whole = n > 1 && n <= wholeMaxRows && estH <= wholeMaxH;
    const keepNextRows = new Set();
    if (whole) {
      /* 整表同页：除末行外每行都与下一行同页 */
      for (let r = 0; r < n - 1; r++) keepNextRows.add(r);
    } else if (n >= 2) {
      /* 大表：表首 3 行绑定、表尾 2 行绑定，中间允许自然分页 */
      keepNextRows.add(0);
      if (n >= 3) keepNextRows.add(1);
      keepNextRows.add(n - 2);
    }
    /* 多级表头的每一行都和下一行同页，避免表头残行单独留在页底 */
    headerIdx.forEach(function (idx) { if (idx < n - 1) keepNextRows.add(idx); });
    rows = rows.map(function (r, i) {
      let out = r;
      if (keepNextRows.has(i)) out = addRowParaFlag(out, '<w:keepNext/>');
      out = addShortParaKeepLines(out);
      return out;
    });
    let ri = 0;
    return tblXml.replace(/<w:tr(?=[\s>])[^>]*>[\s\S]*?<\/w:tr>/g, function (r) {
      return rows[ri] != null ? rows[ri++] : r;
    });
  };

  /* 删除只含分页符的空过渡段：把分页并到下一个正文段/标题段的 pageBreakBefore 上，
     避免过渡段被排到页首后再触发分页，产生纯空白页（封面、填写说明、项目效果图前等） */
  const isProtectedP = function (p) {
    return !!p && p.tag === 'p' && /<w:sectPr\b|<w:drawing\b|<w:pict\b|<w:object\b|<w:comment/.test(p.xml || '');
  };
  const isBreakOnlyP = function (b) {
    return !!b && b.tag === 'p' && !cellPlain(b.xml).trim() && !isProtectedP(b) && /<w:br\b[^>]*w:type="page"|<w:pageBreakBefore\b/.test(b.xml);
  };
  const prependParaContent = function (seg, inner) {
    if (!inner) return seg;
    const pp = /<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/.exec(seg);
    if (pp) return seg.slice(0, pp.index + pp[0].length) + inner + seg.slice(pp.index + pp[0].length);
    const om = /^<w:p(?=[\s>])[^>]*>/.exec(seg);
    if (!om) return seg;
    return om[0] + inner + seg.slice(om[0].length);
  };
  for (let bi = blocks.length - 1; bi >= 0; bi--) {
    if (!isBreakOnlyP(blocks[bi])) continue;
    let ni = bi + 1;
    while (ni < blocks.length) {
      const nb = blocks[ni];
      if (nb.tag === 'raw') {
        if (!nb.xml.trim() || /^(?:\s*<w:bookmark(?:Start|End)\b[^>]*\/>\s*)+$/.test(nb.xml)) { ni++; continue; }
        break;
      }
      if (nb.tag === 'p' && !cellPlain(nb.xml).trim() && !isProtectedP(nb)) { ni++; continue; }
      break;
    }
    if (ni >= blocks.length) continue;
    const nb = blocks[ni];
    if (!nb || nb.tag !== 'p' || !cellPlain(nb.xml).trim()) continue;
    let bm = '';
    for (let k = bi; k < ni; k++) {
      const mm = blocks[k].xml.match(/<w:bookmark(?:Start|End)\b[^>]*\/>|<w:bookmark(?:Start|End)\b[^>]*>[\s\S]*?<\/w:bookmark(?:Start|End)>/g);
      if (mm) bm += mm.join('');
    }
    let nx = stripInlinePageBreaks(nb.xml);
    nx = addPageBreakBefore(nx);
    nx = clearInheritedBeforeSpacing(nx);
    if (bm) nx = prependParaContent(nx, bm);
    blocks[ni].xml = nx;
    blocks.splice(bi, ni - bi);
  }

  /* 表格前的标题/导语与表格同页：往前跨过空段找紧邻的说明段，加 keepNext。
     模板里表格前常有一组连续标题：条文要点小标题（如「2、评价要点」「空气污染物浓度：」）
     + 表前导语（如「建议提交材料及技术要求：」），旧逻辑只给紧邻表格的一段加 keepNext，
     前面的小标题仍会被单独甩在页底。这里把连续的小标题/导语按逻辑组一起链到表格：
     紧邻的一段保持原有行为；若它是短小标题/导语（冒号结尾、编号小标题、模板小标题样式），
     再最多向前带上 2 段同类短标题，遇到正文、长段或另一张表格即停。 */
  const canKeepPrevPara = function (p) {
    return !!p && p.tag === 'p' && !/<w:sectPr\b|<w:drawing\b|<w:pict\b|<w:object\b|<w:br\b[^>]*w:type="page"|<w:pageBreakBefore\b/.test(p.xml);
  };
  const paraStyleId = function (p) {
    const mm = /<w:pStyle\b[^>]*\bw:val="([^"]+)"/.exec(p.xml || '');
    return mm ? mm[1] : '';
  };
  const isCaptionLead = function (p) {
    if (!canKeepPrevPara(p)) return false;
    const t = cellPlain(p.xml).trim();
    if (!t || t.length > 60) return false;
    if (/[：:]$/.test(t)) return true;
    if (/^\s*\d+[、.．]\s*\S/.test(t) && t.length <= 24) return true;
    /* 模板里「证明材料」「评价要点」「达标自评」等小标题没有冒号、也没有独立样式，
       在 WPS 里同样会被甩在页底，必须和后面的导语/表格算作同一组 */
    if (/^(?:达标自评|得分自评|评价要点|证明材料|实际提交材料|建议提交材料.*|关键技术指标)$/.test(t)) return true;
    const sid = paraStyleId(p);
    return (sid === '61' || sid === '62') && t.length <= 40;
  };
  for (let bi = 0; bi < blocks.length; bi++) {
    if (blocks[bi].tag !== 'tbl') continue;
    blocks[bi].xml = processTable(blocks[bi].xml);
    let j = bi - 1;
    const chain = [];
    let textCount = 0;
    while (j >= 0) {
      const b = blocks[j];
      if (b.tag === 'raw') {
        if (!b.xml.trim() || /^(?:\s*<w:bookmark(?:Start|End)\b[^>]*\/>\s*)+$/.test(b.xml)) { j--; continue; }
        break;
      }
      if (b.tag !== 'p') break;
      const bt = cellPlain(b.xml).trim();
      if (!bt) {
        if (canKeepPrevPara(b)) { chain.push(j); j--; continue; }
        break;
      }
      if (!canKeepPrevPara(b)) break;
      if (textCount === 0) {
        /* 紧邻表格的段落维持原行为：无论长短都与表格同页 */
        chain.push(j); textCount++; j--;
        if (!isCaptionLead(b)) break;
        continue;
      }
      if (textCount >= 3 || !isCaptionLead(b)) break;
      chain.push(j); textCount++; j--;
    }
    chain.forEach(function (idx) {
      blocks[idx].xml = pprEnsureInPara(blocks[idx].xml, ['<w:keepNext/>']);
    });
  }

  /* 不接表格的小标题/字段名（如「住区人均居住用地指标：」「容积率：」「2、评价要点」）
     与紧随其后的正文/表格同页。只处理顶层段落，且只在下一块是正文段落或表格时生效；
     遇到新条文标题、pageBreakBefore、分节符或图片等硬边界立刻停止，不跨条文/跨页绑定。
     连续的小标题会自然形成 keepNext 链（字段名 → 内容），避免字段名单独留在页底。 */
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    if (!b || b.tag !== 'p' || !isCaptionLead(b)) continue;
    let j = bi + 1;
    const blanks = [];
    let target = null;
    while (j < blocks.length) {
      const nb = blocks[j];
      if (nb.tag === 'raw') {
        if (!nb.xml.trim() || /^(?:\s*<w:bookmark(?:Start|End)\b[^>]*\/>\s*)+$/.test(nb.xml)) { j++; continue; }
        break;
      }
      if (nb.tag === 'tbl') { target = nb; break; }
      if (nb.tag !== 'p') break;
      const nt = cellPlain(nb.xml).trim();
      if (!nt) {
        if (canKeepPrevPara(nb)) { blanks.push(j); j++; continue; }
        break;
      }
      if (/^\d+\.\d+\.\d+(?!\d)/.test(nt) || /<w:pageBreakBefore\b|<w:sectPr\b/.test(nb.xml)) break;
      target = nb;
      break;
    }
    if (!target) continue;
    blocks[bi].xml = pprEnsureInPara(blocks[bi].xml, ['<w:keepNext/>']);
    blanks.forEach(function (idx) {
      blocks[idx].xml = pprEnsureInPara(blocks[idx].xml, ['<w:keepNext/>']);
    });
  }
  return (pre + blocks.map(function (b) { return b.xml; }).join('') + post).replace(/<!--gbratt-->/g, '');
}

/* 9.2.6 / 9.2.7 的得分自评表模板宽度 8381 twips，比 A4 版心（11906 - 1800×2 = 8306）宽 75，
   且 tblPr 没写 w:jc（默认左对齐），导出后表格右缘溢出右边距、看起来不居中。
   导出时把这两条条文范围内的超宽表格收敛到版心宽度并水平居中；列宽按比例缩放，保持版式。 */
function fitClauseTableWidths(xml) {
  const bsIdx = xml.indexOf('<w:body>');
  const beIdx = xml.lastIndexOf('</w:body>');
  if (bsIdx < 0 || beIdx < 0) return xml;
  const pre = xml.slice(0, bsIdx + 8);
  const body = xml.slice(bsIdx + 8, beIdx);
  const post = xml.slice(beIdx);
  /* 版心宽度 = 页面宽 - 左右页边距（取第一个 sectPr） */
  let target = 8306;
  const pgSz = /<w:pgSz\b[^>]*\bw:w="(\d+)"/.exec(xml);
  const pgMar = /<w:pgMar\b[^>]*>/.exec(xml);
  if (pgSz && pgMar) {
    const ml = /\bleft="(\d+)"/.exec(pgMar[0]);
    const mr = /\bright="(\d+)"/.exec(pgMar[0]);
    const tw = (+pgSz[1]) - (ml ? +ml[1] : 0) - (mr ? +mr[1] : 0);
    if (tw > 0) target = tw;
  }
  const IDS = ['9.2.6', '9.2.7'];
  const blocks = [];
  {
    const re = /<(\/?)w:(p|tbl)(?=[\s>\/])[^>]*>/g;
    let m, stack = [], curStart = 0, curTag = '';
    while ((m = re.exec(body))) {
      const closing = m[1] === '/';
      const tag = m[2];
      if (closing) {
        if (stack.length) {
          stack.pop();
          if (!stack.length) {
            blocks.push({ tag: curTag || tag, xml: body.slice(curStart, re.lastIndex) });
            curStart = re.lastIndex; curTag = '';
          }
        }
        continue;
      }
      const selfClose = /\/>$/.test(m[0]);
      if (!stack.length) {
        if (m.index > curStart) blocks.push({ tag: 'raw', xml: body.slice(curStart, m.index) });
        curStart = m.index; curTag = tag;
      }
      if (selfClose) {
        if (!stack.length) {
          blocks.push({ tag: tag, xml: body.slice(curStart, re.lastIndex) });
          curStart = re.lastIndex; curTag = '';
        }
      } else stack.push(tag);
    }
    if (curStart < body.length) blocks.push({ tag: 'raw', xml: body.slice(curStart) });
  }
  const clauseIdOf = function (b) {
    if (!b || b.tag !== 'p') return '';
    const t = cellPlain(b.xml || '').replace(/[\s\u3000]/g, '');
    const cm = /^(\d+\.\d+\.\d+)(?!\d)/.exec(t);
    return cm ? cm[1] : '';
  };
  const fitTable = function (tb) {
    const prM = /<w:tblPr>[\s\S]*?<\/w:tblPr>/.exec(tb);
    if (!prM) return tb;
    const wM = /<w:tblW w:w="(\d+)" w:type="dxa"\/>/.exec(prM[0]);
    if (!wM) return tb;
    const oldW = +wM[1];
    if (oldW <= target) return tb;
    const ratio = target / oldW;
    let pr = prM[0].replace(wM[0], '<w:tblW w:w="' + target + '" w:type="dxa"/>');
    if (/<w:jc\b[^>]*\/>/.test(pr)) pr = pr.replace(/<w:jc\b[^>]*\/>/, '<w:jc w:val="center"/>');
    else pr = pr.replace(/(<w:tblW\b[^>]*\/>)/, '$1<w:jc w:val="center"/>');
    let out = tb.slice(0, prM.index) + pr + tb.slice(prM.index + prM[0].length);
    out = out.replace(/<w:tblGrid>[\s\S]*?<\/w:tblGrid>/, function (g) {
      const cols = [];
      g.replace(/<w:gridCol w:w="(\d+)"\/>/g, function (mm, w) { cols.push(+w); return mm; });
      if (!cols.length) return g;
      const sc = cols.map(function (w) { return Math.max(1, Math.round(w * ratio)); });
      sc[sc.length - 1] += target - sc.reduce(function (a, b) { return a + b; }, 0);
      return '<w:tblGrid>' + sc.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>';
    });
    out = out.replace(/<w:tcW w:w="(\d+)" w:type="dxa"\/>/g, function (mm, w) {
      return '<w:tcW w:w="' + Math.max(1, Math.round(+w * ratio)) + '" w:type="dxa"/>';
    });
    return out;
  };
  for (let i = 0; i < blocks.length; i++) {
    const cid = clauseIdOf(blocks[i]);
    if (IDS.indexOf(cid) < 0) continue;
    /* 条文范围：本段到下一个顶层条文起始段之间 */
    for (let j = i + 1; j < blocks.length; j++) {
      if (blocks[j].tag === 'p' && clauseIdOf(blocks[j])) break;
      if (blocks[j].tag === 'tbl') blocks[j].xml = fitTable(blocks[j].xml);
    }
  }
  return pre + blocks.map(function (b) { return b.xml; }).join('') + post;
}

/* 克隆表/行的隐形身份标记。
   <!--gb_dup--> 这类 XML 注释在 Word / WPS 重存时会被整段剥掉，所以正文里再放两个 Word 认得的标记：
   表格用 tblPr 里的 tblCaption（表格替代文字，正文不显示），表和行都加一个下划线开头的隐藏书签。
   导入端优先读书签，其次读 tblCaption，两者都没有才退回“紧邻主表/超出行”的结构推断。 */
let GB_BM_SEQ = 910000;
function gbBmName(tag) {
  return '_gb_' + String(tag || '').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 34);
}
function gbMark(tag) {
  const id = GB_BM_SEQ++;
  return '<w:bookmarkStart w:id="' + id + '" w:name="' + gbBmName(tag) + '"/><w:bookmarkEnd w:id="' + id + '"/>';
}
/* 书签是 run 级元素，只能落在段落里；段落首个 pPr 必须留在最前，否则 Word 报结构错误 */
function gbIntoFirstPara(seg, marker) {
  const m = /<w:p(?:\s[^>]*)?(\/?)>/.exec(seg);
  if (!m) return seg;
  if (m[1] === '/') {
    return seg.slice(0, m.index) + '<w:p>' + marker + '</w:p>' + seg.slice(m.index + m[0].length);
  }
  const at = m.index + m[0].length;
  const pp = /^<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/.exec(seg.slice(at));
  if (pp) return seg.slice(0, at) + pp[0] + marker + seg.slice(at + pp[0].length);
  return seg.slice(0, at) + marker + seg.slice(at);
}
/* tblCaption 在 CT_TblPr 里排在 tblLook 之后、tblDescription / tblPrChange 之前 */
function gbTblCaption(seg, tag) {
  let out = String(seg || '').replace(/<w:tblCaption\b[^>]*\/>/g, '');
  const cap = '<w:tblCaption w:val="gb_tbl:' + String(tag) + '"/>';
  if (/<w:tblPr\/>/.test(out)) return out.replace('<w:tblPr/>', '<w:tblPr>' + cap + '</w:tblPr>');
  const m = /<w:tblPr(?:\s[^>]*)?>/.exec(out);
  if (!m) return out;                    /* 没有 tblPr 就不硬加，免得结构非法 */
  const start = m.index + m[0].length;
  const end = out.indexOf('</w:tblPr>', start);
  if (end < 0) return out;
  const inner = out.slice(start, end);
  let cut = -1;
  ['<w:tblDescription', '<w:tblPrChange'].forEach(function (k) {
    const i = inner.indexOf(k);
    if (i >= 0 && (cut < 0 || i < cut)) cut = i;
  });
  const at = cut >= 0 ? start + cut : end;
  return out.slice(0, at) + cap + out.slice(at);
}

function renderRowDup(fullXml, op) {
  const seg = fullXml.slice(op.tr[0], op.tr[1]);
  let dup = '';
  op.rows.forEach(function (vals, ri) {
    /* 复制行里的书签如果保留，会和原行重名（Word 报重复书签/链接错乱）；表内无需保留，清掉 */
    let one = fillRowFields(seg, vals, op.alls && op.alls[ri]);
    one = one.replace(/<w:bookmarkStart\b[^>]*\/>/g, '').replace(/<w:bookmarkEnd\b[^>]*\/>/g, '')
      .replace(/<w:bookmarkStart\b[^>]*>[\s\S]*?<\/w:bookmarkStart>/g, '').replace(/<w:bookmarkEnd\b[^>]*>[\s\S]*?<\/w:bookmarkEnd>/g, '');
    if (op.tag) one = gbIntoFirstPara(one, gbMark(op.tag + '_' + (ri + 1)));
    dup += '<!--gb_dup-->' + one;
  });
  return dup;
}

function renderTableDup(op) {
  /* 两张表之间必须留一个空段，否则 Word 会把相邻的 <w:tbl> 视觉上并成一张 */
  const gap = '<w:p><w:pPr><w:spacing w:before="80" w:after="80"/></w:pPr></w:p>';
  if (op.side === 'before') {
    return op.clones.map(function (one) { return '<!--gb_dup_tbl-->' + one + gap; }).join('');
  }
  return op.clones.map(function (one) { return gap + '<!--gb_dup_tbl-->' + one; }).join('');
}

/* 把内层操作应用到外层片段里（坐标按外层片段起点折算）；嵌套操作不再被当重叠丢弃 */
function applyNestedOps(xml, base, innerOps, fullXml, placeholderIds) {
  if (!innerOps || !innerOps.length) return xml;
  innerOps.sort(function (a, b) { return (a.s - b.s) || (a.e - b.e); });
  let out = '', prev = 0;
  innerOps.forEach(function (o) {
    const ls = o.s - base, le = o.e - base;
    if (ls < prev || le > xml.length) return;
    out += xml.slice(prev, ls);
    if (placeholderIds && !o.placeholderIds) o.placeholderIds = placeholderIds;
    out += applyOpSegment(xml.slice(ls, le), o, fullXml);
    prev = le;
  });
  out += xml.slice(prev);
  return out;
}

/* 单个操作作用于它自己的片段（段落/单元格/插入点） */
function applyOpSegment(seg, op, fullXml) {
  let out = seg;
  if (op.kind === 'text') {
    if (op.innerOps && op.innerOps.length) out = applyNestedOps(out, op.s, op.innerOps, fullXml, op.placeholderIds);
    op.fs.forEach(function (f) {
      if ((f.v == null || f.v === '') && !hasRealText(out)) return;
      out = setCellText(out, f.v, { ph: f.ph, k: f.k, hanging: f.hanging, firstLine: !!f.firstLine, splitLines: !!f.splitLines, align: f.align, vAlign: f.vAlign, placeholderIds: op.placeholderIds });
    });
    return out;
  }
  if (op.kind === 'rowDup') return renderRowDup(fullXml || '', op);
  if (op.kind === 'tableDup') return renderTableDup(op);
  if (op.kind === 'pageBreak') return addPageBreakBefore(out);
  if (op.kind === 'paraText') {
    out = replaceParaText(out, op.f.v, op.f.cleanAll, op.f.rpr);
    return op.breakBefore ? addPageBreakBefore(out) : out;
  }
  if (op.kind === 'paraCtl') {
    return buildCtlPara(out, op.cv, op.idBase, op.prefix || '');
  }
  if (op.kind === 'paraAll') {
    out = paraAllText(out, op.v, op.segs);
    return op.breakBefore ? addPageBreakBefore(out) : out;
  }
  if (op.kind === 'paraCheck') {
    return tickParaCheck(out, !!op.on, op.label || '');
  }
  if (op.kind === 'paraFill') {
    out = fillParaFields(out, op.vals);
    return op.breakBefore ? addPageBreakBefore(out) : out;
  }
  if (op.kind === 'cellAll') {
    out = cellAllText(out, op.v || '', op.keepPPr, op.firstLine, op.splitLines);
    return op.breakBefore ? addPageBreakBefore(out) : out;
  }
  if (op.kind === 'cellAttRows') {
    out = cellAttRows(out, op.rows || [], true);
    return op.breakBefore ? addPageBreakBefore(out) : out;
  }
  if (op.kind === 'cellChecks') {
    out = setCellChecks(out, op.marks, op.fallback);
    return op.breakBefore ? addPageBreakBefore(out) : out;
  }
  if (op.kind === 'sym') {
    /* 只改单元格内指定序号的 Wingdings 方框符号（如 5.2.7 建筑类别前的 □），
       保留模板原有段落与文字格式；F0FE = 已勾选，00A8 = 空白方框 */
    if (!/^[0-9A-F]{2,4}$/.test(op.ch || '')) return out;
    let n = 0;
    return out.replace(/<w:sym\b[^>]*\/>/g, function (m) {
      if (n++ !== (op.idx || 0)) return m;
      if (/\bw:char="[^"]*"/i.test(m)) return m.replace(/\bw:char="[^"]*"/i, 'w:char="' + op.ch + '"');
      if (/\bw:char='[^']*'/i.test(m)) return m.replace(/\bw:char='[^']*'/i, 'w:char="' + op.ch + '"');
      return m.replace(/\s*\/>$/, ' w:char="' + op.ch + '"/>');
    });
  }
  if (op.kind === 'img') {
    out = cellWithImage(out, op.xml);
    return op.breakBefore ? addPageBreakBefore(out) : out;
  }
  if (op.kind === 'para') {
    return '<w:p><w:pPr><w:spacing w:before="60" w:after="60"/><w:ind w:firstLine="420"/></w:pPr>'
      + '<w:r><w:rPr><w:rFonts w:hint="eastAsia"/></w:rPr><w:t xml:space="preserve">'
      + escLinesXml(op.f.v) + '</w:t></w:r></w:p>';
  }
  return out;
}

/* 导出后校验：只检查会导致 Word 打不开或图片丢失的结构性问题，不扫描普通文案。
   在写盘前对生成的 Buffer 调用；校验失败直接抛错，不把坏文件覆盖到用户目标路径。 */
function _xmlAttr(tag, name) {
  const m = new RegExp('\\b' + name + '="([^"]*)"', 'i').exec(tag) ||
    new RegExp("\\b" + name + "='([^']*)'", 'i').exec(tag);
  return m ? m[1] : null;
}
function _resolveRelTarget(relsPath, target) {
  let t = String(target || '').replace(/\\/g, '/');
  if (!t || /^[a-z][a-z0-9+.-]*:/i.test(t)) return '';
  if (t.charAt(0) === '/') t = t.replace(/^\/+/, '');
  else {
    let base = relsPath.replace(/[^/]+$/, '');
    if (base === '_rels/') base = '';
    else base = base.replace(/\/_rels\/$/, '/');
    t = base + t;
  }
  const out = [];
  t.split('/').forEach(function (p) {
    if (!p || p === '.') return;
    if (p === '..') { if (out.length) out.pop(); return; }
    out.push(p);
  });
  return out.join('/');
}
async function verifyDocx(buf, opts) {
  opts = opts || {};
  const errors = [];
  let zip;
  try {
    zip = await zipSafe.loadZipSafe(buf, zipSafe.LIMITS.EXTRACT);
  } catch (e) {
    return { ok: false, errors: ['zip 包无法重新打开：' + String(e && e.message || e)] };
  }
  ['[Content_Types].xml', 'word/document.xml', 'word/_rels/document.xml.rels'].forEach(function (p) {
    if (!zip.file(p)) errors.push('缺少必需文件 ' + p);
  });
  const docFile = zip.file('word/document.xml');
  if (docFile) {
    try {
      const xml = await docFile.async('string');
      if (hasResidualSdt(xml)) errors.push('正文仍残留内容控件 w:sdt');
    } catch (e2) { errors.push('word/document.xml 无法读取'); }
  }
  const stFile = zip.file('word/settings.xml');
  if (stFile) {
    try {
      const sx = await stFile.async('string');
      if (/<w:documentProtection(?=[\s>\/])/.test(sx)) errors.push('settings.xml 仍残留 documentProtection');
    } catch (e3) { errors.push('word/settings.xml 无法读取'); }
  }
  const relPaths = Object.keys(zip.files).filter(function (n) {
    return !zip.files[n].dir && /\.rels$/i.test(n);
  });
  const refs = new Set();
  for (let i = 0; i < relPaths.length; i++) {
    const rp = relPaths[i];
    let txt = '';
    try { txt = await zip.file(rp).async('string'); }
    catch (e4) { errors.push('关系文件无法读取 ' + rp); continue; }
    const relRe = /<Relationship\b[^>]*>/g;
    let m;
    while ((m = relRe.exec(txt)) !== null) {
      const tag = m[0];
      if (/TargetMode\s*=\s*["']External["']/i.test(tag)) continue;
      const target = _xmlAttr(tag, 'Target');
      if (!target) continue;
      const type = _xmlAttr(tag, 'Type') || '';
      const isImage = /\/image$/i.test(type) || /(^|\/)media\//i.test(target);
      if (!isImage) continue;
      const resolved = _resolveRelTarget(rp, target.replace(/&amp;/g, '&'));
      if (!resolved) { errors.push('图片关系目标无法解析：' + rp + ' -> ' + target); continue; }
      refs.add(resolved);
      if (!zip.file(resolved)) errors.push('图片关系指向不存在的文件：' + resolved);
    }
  }
  const newMedia = Array.isArray(opts.newMedia) ? opts.newMedia : [];
  newMedia.forEach(function (item) {
    const name = typeof item === 'string' ? item : (item && item.name) || '';
    if (!name) return;
    if (!zip.file(name)) errors.push('新增图片未写入 zip：' + name);
    if (!refs.has(name)) errors.push('新增图片缺少关系引用：' + name);
  });
  return { ok: errors.length === 0, errors: errors };
}

/* 从导出的自评估报告 .docx 中取回封面后的两张效果图（img1 第 80 格 / img2 第 81 格）。
   50378 模板对应格子里原本嵌着占位图 media/image6.png，没上传效果图时它还在；只有换成
   其他图片（导出写入的 image_gb_*）才算用户的效果图，占位图默认跳过。
   其他规范（如 50878）模板占位图不是该文件时传 skipPlaceholder:false，避免误跳过用户同名图片。 */
async function extractReportImages(xml, zip, opts) {
  opts = opts || {};
  const locs = opts.locs || { img1: 80, img2: 81 };
  const skipPlaceholderRe = opts.skipPlaceholder === false ? null : /(^|\/)image6\.(png|jpe?g)$/i;
  const out = {};
  const relFile = zip.file('word/_rels/document.xml.rels');
  if (!relFile) return out;
  let rels = '';
  try { rels = await relFile.async('string'); } catch (e) { return out; }
  const relMap = {};
  const relRe = /<Relationship\b[^>]*>/g;
  let m;
  while ((m = relRe.exec(rels)) !== null) {
    const tag = m[0];
    if (/TargetMode\s*=\s*["']External["']/i.test(tag)) continue;
    const id = _xmlAttr(tag, 'Id');
    const target = _xmlAttr(tag, 'Target');
    if (id && target) relMap[id] = target;
  }
  const cells = indexCells(xml);
  const MAX_IMG = 25 * 1024 * 1024;
  function mimeOf(ext) {
    if (ext === 'png') return 'image/png';
    if (ext === 'gif') return 'image/gif';
    if (ext === 'bmp') return 'image/bmp';
    if (ext === 'webp') return 'image/webp';
    return 'image/jpeg';
  }
  for (const key of Object.keys(locs)) {
    const ci = locs[key];
    const rg = cells[ci];
    if (!rg) continue;
    const seg = xml.slice(rg[0], rg[1]);
    const embeds = [];
    const re2 = /r:embed\s*=\s*["']([^"']+)["']/g;
    let e;
    while ((e = re2.exec(seg)) !== null) embeds.push(e[1]);
    for (const rid of embeds) {
      const target = relMap[rid];
      if (!target) continue;
      const cleanTarget = target.replace(/&amp;/g, '&');
      /* 跳过 50378 模板自带的占位效果图（默认效果图格里的 image6.png）；50878 显式关闭该跳过规则 */
      if (skipPlaceholderRe && skipPlaceholderRe.test(cleanTarget)) continue;
      const full = _resolveRelTarget('word/_rels/document.xml.rels', cleanTarget);
      const mf = full && zip.file(full);
      if (!mf) continue;
      if (zipSafe.entrySize(mf) > MAX_IMG) continue;
      let buf;
      try { buf = await zipSafe.readEntryLimited(mf, MAX_IMG, 'nodebuffer'); } catch (e2) { continue; }
      if (!buf || !buf.length || buf.length > MAX_IMG) continue;
      let ext = (full.split('.').pop() || '').toLowerCase();
      if (ext === 'jpg') ext = 'jpeg';
      if (['png', 'jpeg', 'gif', 'bmp', 'webp'].indexOf(ext) < 0) ext = 'png';
      const extOut = ext === 'jpeg' ? 'jpg' : ext;
      out[key] = {
        data: 'data:' + mimeOf(ext) + ';base64,' + buf.toString('base64'),
        ext: ext === 'jpeg' ? 'jpeg' : ext,
        name: (key === 'img1' ? '效果图1.' : '效果图2.') + extOut
      };
      break;
    }
  }
  return out;
}

async function fillTemplate(templatePath, fills, outPath) {
  const zip = await zipSafe.loadZipSafe(fs.readFileSync(templatePath), zipSafe.LIMITS.EXTRACT);
  let xml = await zip.file('word/document.xml').async('string');
  const xmlOrig = xml;
  let rels = await zip.file('word/_rels/document.xml.rels').async('string');
  let ct = await zip.file('[Content_Types].xml').async('string');

  /* 识别模板里的「Placeholder Text」字符样式（不同 Word 生成的 styleId 不一样：
     50378 模板是 37、50878 模板是 afa）；写入真实内容时不能保留该灰字样式。 */
  let placeholderIds = null;
  let headingStyleIds = null;
  try {
    const stylesXml = await zip.file('word/styles.xml').async('string');
    if (stylesXml) {
      placeholderIds = new Set();
      headingStyleIds = new Set();
      const sre = /<w:style\b[^>]*\bw:styleId="([^"]+)"[^>]*>[\s\S]*?<\/w:style>/g;
      let sm;
      while ((sm = sre.exec(stylesXml)) !== null) {
        if (/<w:name\b[^>]*\bw:val="Placeholder Text"/i.test(sm[0])) placeholderIds.add(sm[1]);
        if (/<w:name\b[^>]*\bw:val="heading\s*\d+"/i.test(sm[0])) headingStyleIds.add(sm[1]);
      }
    }
  } catch (eSt) { }
  if (!placeholderIds) placeholderIds = new Set(['afa', '37']);
  if (!headingStyleIds) headingStyleIds = new Set(['2', '3', '4', '5']);

  const cells = indexCells(xml);
  const paras = indexParas(xml);
  const trs = indexRows(xml);

  let rIdNum = 1000;
  (rels.match(/Id="rId(\d+)"/g) || []).forEach(function (x) {
    const n = parseInt(x.replace(/\D/g, ''), 10);
    if (n >= rIdNum) rIdNum = n + 1;
  });

  const newRels = [];
  const newMedia = [];
  let picId = 100;
  (xml.match(/<wp:docPr\b[^>]*\bid="(\d+)"/g) || []).forEach(function (x) {
    const m = /\bid="(\d+)"/.exec(x);
    if (m) { const n = parseInt(m[1], 10); if (n >= picId) picId = n + 1; }
  });
  (rels.match(/image_gb_(\d+)\./g) || []).forEach(function (x) {
    const n = parseInt(x.replace(/\D/g, ''), 10);
    if (n >= picId) picId = n + 1;
  });
  function detectImgExt(buf, fallback) {
    if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpg';
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return 'png';
    if (buf.length >= 6 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'gif';
    if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4D) return 'bmp';
    if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    const e0 = String(fallback || 'png').toLowerCase();
    return (e0 === 'jpg' || e0 === 'jpeg') ? 'jpg' : (['png', 'gif', 'bmp', 'webp'].indexOf(e0) >= 0 ? e0 : 'png');
  }
  const textGroups = new Map();
  const ops = [];
  /* 段落文本缓存 + 条文范围（paraByText / paraAll 定位用，避免只靠「原文完全相等」失配） */
  const pc = buildParaCache(xml, paras);
  const missPara = [];
  const usedParas = new Set();   /* paraByText 已占用的段落 */
  let nextCtlSdtId = 910001;     /* 复选框内容控件 w:id 需全篇唯一 */
  /* 段落类填充只用顶层段落界定条文范围：旧 scopeRange 会把表格里的「1.0≤R＜1.5」等数字误认成条文号，
     导致 7.2.1 / 8.2.3 等条文范围被提前截断，段落匹配退化成全局找第一段（只填公建时会写到住宅段）。
     topScopeOf 在下方定义（fills 循环执行时已初始化）。 */
  const paraOpt = function (f) {
    const rng = f.scope ? topScopeOf(f) : null;
    const rm = {};
    if (f.scope) rm[f.scope] = rng;
    return { scope: f.scope, head: f.head, range: rm, occ: f.occ };
  };
  /* 顶层表格范围（用于剔除表格单元格里的段落）：建筑类别标题只认表格外的段落 */
  const topTables = (function () {
    const re = /<w:tbl(?=[\s>])|<\/w:tbl>/g;
    let m, depth = 0, st = -1;
    const out = [];
    while ((m = re.exec(xml)) !== null) {
      if (m[0].charAt(1) === '/') {
        if (depth > 0) { depth--; if (depth === 0) out.push([st, m.index + m[0].length]); }
      } else if (!/\/>$/.test(m[0])) {
        if (depth === 0) st = m.index;
        depth++;
      }
    }
    return out;
  })();
  const inTopTable = function (pos) {
    let lo = 0, hi = topTables.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (topTables[mid][0] <= pos) {
        if (pos < topTables[mid][1]) return true;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return false;
  };
  const topParaSet = new Set();
  for (let i = 0; i < paras.length; i++) if (!inTopTable(paras[i][0])) topParaSet.add(i);
  /* 只按顶层段落找条文起止：buildScopeRanges 会把表格里的「1.0≤R＜1.5」这类数字
     误认成条文号而提前截断范围（7.2.1 / 8.2.3 的评价要点标题会漏在范围外） */
  const topScopeCache = {};
  const topScopeOf = function (f) {
    const s = String((f && f.scope) || '');
    if (topScopeCache[s]) return topScopeCache[s];
    let rg = [0, paras.length];
    if (/^\d+\.\d+\.\d+$/.test(s)) {
      const re = new RegExp('^' + s.replace(/\./g, '\\.') + '(?!\\d)');
      let start = -1;
      for (let i = 0; i < paras.length; i++) {
        if (!topParaSet.has(i)) continue;
        if (re.test(pc.text[i] || '')) start = i;
      }
      if (start >= 0) {
        let end = paras.length;
        for (let i = start + 1; i < paras.length; i++) {
          if (!topParaSet.has(i)) continue;
          if (/^\d+\.\d+\.\d+(?!\d)/.test(pc.text[i] || '')) { end = i; break; }
        }
        rg = [start, end];
      }
    }
    topScopeCache[s] = rg;
    return rg;
  };

  (fills || []).forEach(function (f) {
    const kind = f.t || 'text';
    if (kind === 'paraCheck' || kind === 'scoreCheck') {
      /* 建筑类别标题自动勾选：
         - paraCheck：按条文内的标题文字（住宅建筑 / 公共建筑）定位（评价要点里的标题段）
         - scoreCheck：按它后面的得分表锚点定位最近的前置标题（得分自评里的标题段） */
      let label = '', anchorPos = -1;
      if (kind === 'paraCheck') {
        label = String(f.label || f.old || '').replace(/[\s\u3000]/g, '');
      } else {
        if (f.l == null || !cells[f.l]) return;
        const bt = (f.bt === 'r' || f.bt === 'p') ? f.bt : '';
        if (!bt) return;
        label = bt === 'r' ? '住宅建筑' : '公共建筑';
        anchorPos = cells[f.l][0];
      }
      if (!label) return;
      const rng = topScopeOf(f);
      let idx = -1;
      for (let i = rng[0]; i < rng[1]; i++) {
        if (!topParaSet.has(i) || usedParas.has(i)) continue;
        if (pc.text[i] !== label) continue;
        if (kind === 'paraCheck') { idx = i; break; }
        if (paras[i][1] <= anchorPos) idx = i;
      }
      if (idx < 0) { missPara.push({ scope: f.scope || '', old: label.slice(0, 40) }); return; }
      usedParas.add(idx);
      ops.push({ s: paras[idx][0], e: paras[idx][1], kind: 'paraCheck', on: !!f.on, label: label });
      return;
    }
    if (kind === 'text') {
      if (f.l == null || !cells[f.l]) return;
      if (!textGroups.has(f.l)) textGroups.set(f.l, []);
      textGroups.get(f.l).push(f);
      return;
    }
    if (kind === 'sym') {
      if (f.l == null || !cells[f.l]) return;
      ops.push({ s: cells[f.l][0], e: cells[f.l][1], kind: 'sym', idx: f.idx || 0, ch: String(f.ch || '').toUpperCase() });
      return;
    }
    if (kind === 'img') {
      if (f.l == null || !cells[f.l] || !f.data) return;
      const b64 = String(f.data).replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(b64, 'base64');
      if (!buf.length) return;
      const ext = detectImgExt(buf, f.ext);
      const sz = imageSize(buf);
      let cx = sz.w * 9525;          // 1px = 9525 EMU（96dpi）
      let cy = sz.h * 9525;
      /* 单张图可指定最大宽/高（cm）—— 效果图两格各约 12cm × 10cm，超了会撑破版式 */
      const maxW = f.maxW ? Math.round(f.maxW * EMU_PER_CM) : MAX_W;
      const maxH = f.maxH ? Math.round(f.maxH * EMU_PER_CM) : 0;
      if (cx > maxW) { cy = cy * maxW / cx; cx = maxW; }
      if (maxH && cy > maxH) { cx = cx * maxH / cy; cy = maxH; }
      const rid = 'rId' + (rIdNum++);
      const media = 'image_gb_' + (picId++) + '.' + ext;
      newMedia.push({ name: 'word/media/' + media, buf: buf });
      newRels.push('<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + media + '"/>');
      ops.push({
        s: cells[f.l][0], e: cells[f.l][1], kind: 'img',
        xml: imageXml(rid, Math.round(cx), Math.round(cy), picId, media)
      });
      return;
    }
    if (kind === 'para') {
      if (f.l == null || !paras[f.l] || !f.v) return;
      const pos = paras[f.l][1];
      ops.push({ s: pos, e: pos, kind: 'para', f: f });
      return;
    }
    if (kind === 'paraByText') {
      if (!f.old || !f.v) return;
      const po = paraOpt(f);
      po.used = usedParas;
      const idx = findParaByText(xml, paras, f.old, po, pc);
      if (idx < 0) { missPara.push({ scope: f.scope || '', old: String(f.old).slice(0, 40) }); return; }
      usedParas.add(idx);
      /* 模板里「题干」和「选项」有时合在一段、有时分两段（如 8.1.3 所在地）：
         段落本身已含题干 → 写「题干 + 选项」保持整句；
         段落只有选项（题干在上一段）→ 只写选项，否则题干会重复一遍 */
      let val = f.v;
      if (f.vOpts && f.head) {
        const hasHead = (pc.norm[idx] || '').indexOf(normPara(f.head)) >= 0;
        if (!hasHead) val = f.vOpts;
      }
      ops.push({ s: paras[idx][0], e: paras[idx][1], kind: 'paraText', f: { v: val } });
    }
    if (kind === 'rowDup') {
      if (f.l == null || !cells[f.l] || !f.rows || !f.rows.length) return;
      const c0 = cells[f.l][0];
      let tr = null;
      for (let i = 0; i < trs.length; i++) {
        if (trs[i][0] <= c0 && c0 < trs[i][1]) { tr = trs[i]; break; }
      }
      if (!tr) return;
      ops.push({ s: tr[1], e: tr[1], kind: 'rowDup', tr: tr, rows: f.rows, alls: f.alls, tag: f.tag || '' });
      return;
    }
    if (kind === 'tableDup') {
      if (f.l == null || !cells[f.l] || !f.tables || !f.tables.length) return;
      const tr = findTableRange(xml, cells[f.l][0]);
      if (!tr) return;
      const src = xml.slice(tr[0], tr[1]);
      const heads = f.heads || [];
      const clones = f.tables.map(function (rows, ii) {
        let one = fillTableRows(src, rows);
        /* 模板里的书签复制后会重名；表内无需要保留的书签，直接去掉 */
        one = one.replace(/<w:bookmarkStart\b[^>]*\/>/g, '').replace(/<w:bookmarkEnd\b[^>]*\/>/g, '');
        const tg = (f.tags && f.tags[ii]) ? String(f.tags[ii]) : '';
        if (tg) {
          one = gbTblCaption(one, tg);                 /* 表格替代文字：Word/WPS 重存不丢 */
          one = gbIntoFirstPara(one, gbMark('tbl_' + tg));   /* 双保险：隐藏书签 */
        }
        one = '<!--gb_dup_tbl-->' + one;
        /* 追加表各自带一行「建筑能耗降低幅度：__ %」，放在表头上方 */
        if (heads[ii]) {
          one = '<w:p><w:pPr><w:spacing w:before="60" w:after="40"/></w:pPr>' +
            '<w:r><w:rPr><w:rFonts w:hint="eastAsia"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr>' +
            '<w:t xml:space="preserve">' + escLinesXml(heads[ii]) + '</w:t></w:r></w:p>' + one;
        }
        return one;
      });
      const pos = f.side === 'before' ? tr[0] : tr[1];
      ops.push({ s: pos, e: pos, kind: 'tableDup', side: f.side === 'before' ? 'before' : 'after', clones: clones });
      return;
    }
    if (kind === 'cellAll') {
      if (f.l == null || !cells[f.l]) return;
      ops.push({ s: cells[f.l][0], e: cells[f.l][1], kind: 'cellAll', v: f.v, keepPPr: !!f.keepPPr, firstLine: !!f.firstLine, splitLines: !!f.splitLines });
    }
    if (kind === 'cellAttRows') {
      if (f.l == null || !cells[f.l]) return;
      ops.push({ s: cells[f.l][0], e: cells[f.l][1], kind: 'cellAttRows', rows: f.rows || [] });
    }
    if (kind === 'cellChecks') {
      if (f.l == null || !cells[f.l]) return;
      ops.push({ s: cells[f.l][0], e: cells[f.l][1], kind: 'cellChecks', marks: f.marks || [], fallback: f.fallback || '' });
    }
    if (kind === 'paraCtl') {
      /* 控制项「达标自评」：整段重写（会先清掉模板里的空复选框控件） */
      if (!f.old || !f.v) return;
      const poC = paraOpt(f);
      poC.used = usedParas;
      poC.strict = true;          /* 只在本条文范围内找，避免抢到下一条的「达标自评」 */
      let idxC = -1;
      const cands = f.olds && f.olds.length ? f.olds : [f.old];
      for (let ci = 0; ci < cands.length && idxC < 0; ci++) {
        idxC = findParaByText(xml, paras, cands[ci], poC, pc);
      }
      if (idxC < 0) { missPara.push({ scope: f.scope || '', old: String(f.old).slice(0, 40) }); return; }
      usedParas.add(idxC);
      /* 模板结构是：「1、达标自评」标题（保留不动）+ 下一行「☐ 达标　☐ 不达标」的图片段。
         只改写下一行，格式沿用模板正文，与原始模板一致。
         新版：带 cv(y/n/u) 的填充生成原生复选框内容控件（可点击切换，☑/☐ 同尺寸）；
         旧调用方只给静态文字 v 时仍按原文字重写，保持向后兼容。 */
      const nxt = idxC + 1;
      let tgt = -1;
      if (nxt < paras.length && !usedParas.has(nxt)) {
        const segN = xml.slice(paras[nxt][0], paras[nxt][1]);
        const txtN = (segN.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) || [])
          .map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join('').replace(/[\s\u3000]/g, '');
        const hasPic = /<w:object[\s>]|<w:pict[\s>]|<w:drawing[\s>]|v:imagedata/.test(segN);
        /* 自定义模板可能来自旧版导出报告（静态 ☑ 达标　☐ 不达标）或新版导出报告（复选框内容控件），
           也要认成复选框行，避免改写标题段后留下原来那一行 */
        const isCtlLine = /<w14:checkbox\b/.test(segN) ||
          /^[☑√✓□☐☒]?达标[☑√✓□☐☒]?不达标$/.test(txtN) || /^达标不达标$/.test(txtN);
        if ((!txtN && hasPic) || isCtlLine) tgt = nxt;
      }
      const hasCv = f.cv === 'y' || f.cv === 'n' || f.cv === 'u';
      if (tgt >= 0) {
        usedParas.add(tgt);
        if (hasCv) {
          ops.push({ s: paras[tgt][0], e: paras[tgt][1], kind: 'paraCtl', cv: f.cv, idBase: nextCtlSdtId });
          nextCtlSdtId += 2;
        } else {
          ops.push({ s: paras[tgt][0], e: paras[tgt][1], kind: 'paraText', f: { v: f.v, cleanAll: true, rpr: f.rpr } });
        }
      } else {
        /* 兜底：模板没有单独一行时，写回本段（带前缀，避免只剩「√达标」看不懂） */
        if (hasCv) {
          ops.push({ s: paras[idxC][0], e: paras[idxC][1], kind: 'paraCtl', cv: f.cv, idBase: nextCtlSdtId, prefix: '达标自评：' });
          nextCtlSdtId += 2;
        } else {
          ops.push({ s: paras[idxC][0], e: paras[idxC][1], kind: 'paraText', f: { v: '达标自评：' + f.v, cleanAll: true, rpr: f.rpr } });
        }
      }
      return;
    }
    if (kind === 'paraAll') {
      if (!f.old || f.v == null) return;
      const poA = paraOpt(f);
      poA.used = usedParas;
      const idxAll = findParaByText(xml, paras, f.old, poA, pc);
      if (idxAll < 0) { missPara.push({ scope: f.scope || '', old: String(f.old).slice(0, 40) }); return; }
      usedParas.add(idxAll);
      ops.push({ s: paras[idxAll][0], e: paras[idxAll][1], kind: 'paraAll', v: f.v, segs: f.segs });
    }
    if (kind === 'paraFill') {
      if (!f.old || !f.vals || !f.vals.length) return;
      const poF = paraOpt(f);
      poF.used = usedParas;
      const idx = findParaByText(xml, paras, f.old, poF, pc);
      if (idx < 0) { missPara.push({ scope: f.scope || '', old: String(f.old).slice(0, 40) }); return; }
      usedParas.add(idx);
      ops.push({ s: paras[idx][0], e: paras[idx][1], kind: 'paraFill', vals: f.vals });
    }
  });

  textGroups.forEach(function (fs, loc) {
    // 从后往前替换：先处理 k 大的，避免前面的替换影响后面的序号
    fs.sort(function (a, b) { return (b.k || 0) - (a.k || 0); });
    ops.push({ s: cells[loc][0], e: cells[loc][1], kind: 'text', fs: fs, placeholderIds: placeholderIds });
  });

  /* 每条条文强制从新页开始：模板里不少条文（如 4.1.5、5.2.6）前后都没有分页符，
     会和上一条挤在同一页、内容被拦腰截断。只给「缺分页」的补，已有的不重复加（避免空白页）。
     必须扫描模板顶层全部条文起始段，不能只遍历 fills 里带 scope 的条文：
     很多条文只有普通单元格文本填充（没有 scope 级操作），否则会整条漏加分页。 */
  const seenStart = new Set();
  const allClauseStarts = [];
  for (let ci = 0; ci < paras.length; ci++) {
    if (!topParaSet.has(ci)) continue;
    const cm = /^(\d+\.\d+\.\d+)(?!\d)/.exec(pc.text[ci] || '');
    if (cm) allClauseStarts.push(ci);
  }
  allClauseStarts.forEach(function (si) {
    if (seenStart.has(si)) return;
    seenStart.add(si);
    if (si <= 0) return;
    const cidHere = (/^(\d+\.\d+\.\d+)(?!\d)/.exec(pc.text[si] || '') || [])[1] || '';
    if (KEEP_WITH_PREV_CLAUSE.has(cidHere)) return;
    const segP = xml.slice(paras[si][0], paras[si][1]);
    /* 工业 3.1.1~3.1.6 基本规定是无样式的同页连续列表，模板本就没有分页，保持原样 */
    if (isUnstyledBasicListClause(segP, cidHere)) return;
    const segPrev = paras[si - 1] ? xml.slice(paras[si - 1][0], paras[si - 1][1]) : '';
    const hasBrk = function (seg) {
      return /<w:br[^>]*w:type="page"|<w:pageBreakBefore/.test(seg);
    };
    if (hasBrk(segP) || hasBrk(segPrev)) return;
    const paraStyleId = function (idx) {
      if (idx < 0 || !paras[idx]) return '';
      const mm = /<w:pStyle\b[^>]*\bw:val="([^"]+)"/.exec(xml.slice(paras[idx][0], paras[idx][1]));
      return mm ? mm[1] : '';
    };
    const isHeadingPara = function (idx) {
      if (idx < 0 || !paras[idx]) return false;
      const txt = (pc.text[idx] || '');
      /* 条文本身也用标题样式（如三级标题），不能当章节标题回溯 */
      if (/^\d+\.\d+\.\d+/.test(txt.replace(/^[\s\u3000]+/, ''))) return false;
      const sid = paraStyleId(idx);
      if (sid && headingStyleIds.has(sid)) return true;
      return /控制项|评分项|一般规定|加分项/.test(txt) || /^[IVXⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+[\s\u3000]*\S/.test(txt);
    };
    /* 条文紧跟章节/分组标题时，分页符必须加在标题之前（或命中标题已有的分页），
       不能只给条文加 pageBreakBefore，否则标题会独留在上一页/形成整页只剩标题的空白页。 */
    let top = si;
    while (top - 1 >= 0 && isHeadingPara(top - 1)) top--;
    if (top < si) {
      let stackHasBrk = false;
      for (let k = Math.max(0, top - 1); k < si; k++) {
        const segK = xml.slice(paras[k][0], paras[k][1]);
        if (hasBrk(segK)) { stackHasBrk = true; break; }
      }
      if (stackHasBrk) return;
      ops.push({ s: paras[top][0], e: paras[top][1], kind: 'pageBreak' });
      return;
    }
    ops.push({ s: paras[si][0], e: paras[si][1], kind: 'pageBreak' });
  });

  /* ---------- 重叠处理：分页合并、单元格内段落操作嵌进单元格填充；真冲突才跳过并记录 ---------- */
  const conflicts = [];
  /* 1) 分页需求：优先并进同一段/同格的改写操作，不再作为独立区间把别的操作挤掉 */
  const breaks = [];
  for (let i = ops.length - 1; i >= 0; i--) {
    if (ops[i].kind === 'pageBreak') breaks.push(ops.splice(i, 1)[0]);
  }
  breaks.forEach(function (b) {
    let host = null, hostSpan = Infinity;
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      if (o.s === o.e) continue;
      if (o.s <= b.s && b.e <= o.e) {
        const span = o.e - o.s;
        if (span < hostSpan) { host = o; hostSpan = span; }
      }
    }
    if (!host) { ops.push(b); return; }                       /* 单独分页，作为普通操作处理 */
    if (host.kind === 'text') { ops.push(b); return; }        /* 交给下面的嵌套规则挂进单元格填充 */
    if (host.kind === 'cellAll' || host.kind === 'cellAttRows' || host.kind === 'cellChecks' || host.kind === 'img') { host.breakBefore = true; return; }
    if (host.s === b.s && host.e === b.e && /^(paraText|paraAll|paraFill)$/.test(host.kind)) {
      host.breakBefore = true;
      return;
    }
    ops.push(b);
  });

  /* 2) 嵌套：单元格级 text 填充内部还有段落级操作时，挂到单元格操作上先做内层再套填充 */
  const hosted = new Set();
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    let host = null, hostSpan = Infinity;
    for (let j = 0; j < ops.length; j++) {
      if (i === j) continue;
      const p = ops[j];
      if (p.s === p.e) continue;                              /* 零长度插入不能当容器 */
      if (p.s === o.s && p.e === o.e) continue;               /* 同区间不算嵌套 */
      const strictInsert = (o.s === o.e) && (p.s < o.s && o.s < p.e);
      const contains = p.s <= o.s && o.e <= p.e && ((p.e - p.s) > (o.e - o.s) || strictInsert);
      if (!contains) continue;
      const span = p.e - p.s;
      if (span < hostSpan) { host = p; hostSpan = span; }
    }
    if (!host) continue;
    if (host.kind === 'text') {
      (host.innerOps = host.innerOps || []).push(o);
      hosted.add(o);
    } else if (host.kind === 'cellAll' || host.kind === 'cellAttRows' || host.kind === 'cellChecks' || host.kind === 'img') {
      conflicts.push({ kind: o.kind, why: '被整格改写覆盖', at: o.s });
      hosted.add(o);
    } else {
      if (o.kind !== 'pageBreak') conflicts.push({ kind: o.kind, why: '嵌套在 ' + host.kind + ' 内', at: o.s });
      hosted.add(o);
    }
  }

  const topOps = ops.filter(function (o) { return !hosted.has(o); });
  topOps.sort(function (a, b) { return (a.s - b.s) || (a.e - b.e); });

  const parts = [];
  let prev = 0, filled = 0, skipped = 0;
  topOps.forEach(function (op) {
    if (op.s < prev) {
      skipped++;
      conflicts.push({ kind: op.kind, why: '区间重叠', at: op.s });
      return;
    }
    if (op.kind === 'text') {
      const origSeg = xml.slice(op.s, op.e);
      let seg = origSeg;
      if (op.innerOps && op.innerOps.length) seg = applyNestedOps(seg, op.s, op.innerOps, xml, op.placeholderIds);
      let any = seg !== origSeg;
      op.fs.forEach(function (f) {
        if ((f.v == null || f.v === '') && !hasRealText(seg)) return;
        seg = setCellText(seg, f.v, { ph: f.ph, k: f.k, hanging: f.hanging, firstLine: !!f.firstLine, splitLines: !!f.splitLines, align: f.align, vAlign: f.vAlign, placeholderIds: op.placeholderIds });
        any = true;
      });
      if (!any) { skipped++; return; }
      parts.push(xml.slice(prev, op.s));
      parts.push(seg);
      prev = op.e;
    } else if (op.kind === 'rowDup') {
      parts.push(xml.slice(prev, op.s));
      parts.push(renderRowDup(xml, op));
      prev = op.e;
    } else if (op.kind === 'tableDup') {
      parts.push(xml.slice(prev, op.s));
      parts.push(renderTableDup(op));
      prev = op.e;
    } else {
      parts.push(xml.slice(prev, op.s));
      parts.push(applyOpSegment(xml.slice(op.s, op.e), op, xml));
      prev = op.e;
    }
    filled++;
  });
  parts.push(xml.slice(prev));
  xml = parts.join('');
  xml = ensureW14Ns(xml);

  if (newRels.length) {
    rels = rels.replace('</Relationships>', newRels.join('') + '</Relationships>');
    zip.file('word/_rels/document.xml.rels', rels);
    const exts = {};
    newMedia.forEach(function (m) { exts[m.name.split('.').pop()] = true; });
    const mimeMap = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };
    Object.keys(exts).forEach(function (e) {
      const type = mimeMap[e.toLowerCase()] || 'image/png';
      if (!(new RegExp('Extension="' + e + '"', 'i').test(ct))) {
        ct = ct.replace(/(<Types[^>]*>)/, '$1<Default Extension="' + e + '" ContentType="' + type + '"/>');
      }
    });
    zip.file('[Content_Types].xml', ct);
    newMedia.forEach(function (m) { zip.file(m.name, m.buf); });
  }

  xml = clearResidualPlaceholders(xml);
  /* 模板里 5500+ 个「内容控件」sdt，很多还带 <w:showingPlcHdr/>（显示占位符状态）。
     这种状态在 Word 里显示成灰底、点击才进输入态，配合模板自带的窗体保护就完全改不动。
     这里把占位符状态去掉（有值的地方本来就已经写进控件内容里，不受影响）。 */
  xml = xml.replace(/<w:showingPlcHdr\/>/g, '');
  /* 再剥掉全部内容控件外壳：报告在 Word 里就是普通文字，任何一个字都能直接改 */
  xml = unwrapSdt(xml);
  /* 全量收口残留 ActiveX：未勾选选项不再以可点击控件/灰色占位图留在报告里 */
  xml = normalizeResidualActiveX(xml);

  /* 版式收口：封面「协会 编制」行固定在首页、多行单位标签顶对齐、效果图/总平面图与图注同页 */
  xml = fitCover(xmlOrig, xml);
  xml = fixCoverVAlign(xml);
  xml = fixImageBlocks(xml);
  xml = fixClausePageFlow(xml, headingStyleIds);
  xml = fitClauseTableWidths(xml);
  xml = fixTablePageFlow(xml);

  zip.file('word/document.xml', xml);

  /* 模板自带「仅允许填写窗体」的保护（settings.xml: w:documentProtection w:edit="forms"），
     这份保护会跟着导出的报告走 —— 打开后在 Word 里正文全都点不动、改不了名字。
     这里只删导出结果里的这个节点，模板文件本身不动，报告即可自由编辑。 */
  try {
    const stFile = zip.file('word/settings.xml');
    if (stFile) {
      const sx = await stFile.async('string');
      const nx = sx.replace(/<w:documentProtection[^>]*\/?>/g, '').replace(/<\/w:documentProtection>/g, '')
        .replace(/<w:trackRevisions\b[^>]*\/>/gi, '').replace(/<w:trackRevisions\b[^>]*>[\s\S]*?<\/w:trackRevisions>/gi, '');
      if (nx !== sx) zip.file('word/settings.xml', nx);
    }
  } catch (e2) { }
  const out = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 1 } });
  const vr = await verifyDocx(out, { newMedia: newMedia.map(function (m) { return m.name; }) });
  if (!vr.ok) throw new Error('导出校验失败：' + vr.errors.join('；'));
  const { writeFileAtomicSync } = require('./atomic-write.js');
  writeFileAtomicSync(outPath, out);
  return { bytes: out.length, filled: filled, cells: cells.length, images: newMedia.length, skipped: skipped, conflicts: conflicts.slice(0, 20), missPara: missPara };
}

module.exports = { fillTemplate, verifyDocx, extractReportImages, indexCells, indexParas, setCellText, normalizeResidualActiveX, _imageSize: imageSize, _pprEnsureInPara: pprEnsureInPara, _pprAddInParaBlocks: pprAddInParaBlocks,
  _fixImageBlocks: fixImageBlocks, _fitCover: fitCover, _fixCoverVAlign: fixCoverVAlign, _fixTablePageFlow: fixTablePageFlow, _replaceParaText: replaceParaText, _paraAllText: paraAllText, _cellAttRows: cellAttRows };
