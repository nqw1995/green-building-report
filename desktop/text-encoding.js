/* 文本编码识别：UTF-8 / GB18030 / Big5。
   只看 UTF-8 严格解码是否成功不可靠：短 GBK 文本（如“水平”的 CB AE C6 BD）
   可能恰好也是合法 UTF-8，直接返回会变成“ˮƽ”。
   这里保留 BOM 优先，其余字节让多个候选解码，再按常用汉字/标点/异常字符评分；
   只有非 UTF-8 候选有明确中文常用字证据且评分更高时才切换，避免把普通 UTF-8 误判。 */
const COMMON_CJK = '的一是在不了有和人這中大為上個國我以要他時來用們生到作地於出就分對成會可主發年動同工也能下過子說產種面而方後多定行學法所民得經十三之進著等部度家電力裡如水化高自二理起小物現實加量都兩體制機當使點從業本去把性好應開它合還因由其些然前外天政四日那社義事平形相全表間樣與關各重新線內數正心反你明看原又麼利比或但質氣第向道命此變條只沒結解問意建月公無系軍很情者最立代想已通並提直題黨程展五果料象員革位入常文總次品式活設及管特件長求老頭基資邊流路級少圖山統接知較將組見計別她手角期根論運農指幾九區強放決西被做必戰先回則任取據處隊南給色光門即保治北造百規熱領七海口東導器壓志世金增爭濟階油思術極交受聯什認六共權收證改清己美再採轉更單風切打白教速花帶安場身車例真務具萬每目至達走積示議聲報完類八離華名確才科張信馬節話米整空元況今集溫傳土許步群廣石記需段研界拉林律叫且究觀越織裝影算低持音眾書布復容兒須際商非驗連斷深難近礦千周委素技備半辦青省列習響約支般史感勞便團往酸歷市克何除消構府稱太準精值號率族維劃選標寫存候毛親快效斯院查江型眼王按格養易置派層片始卻專狀育廠京識適屬圓包火住調滿縣局照參紅細引試課總線計環境節約能效指標准值數據圖表報告說明備註名稱稱耗暖供統綠築項評價值面積比例數表設計規範要求應達滿足不' ;
let COMMON_SET = null;
function commonSet() {
  if (!COMMON_SET) {
    COMMON_SET = Object.create(null);
    for (let i = 0; i < COMMON_CJK.length; i++) {
      const ch = COMMON_CJK[i];
      if (ch && ch !== ' ') COMMON_SET[ch] = 1;
    }
  }
  return COMMON_SET;
}
function isCJK(code) { return code >= 0x4E00 && code <= 0x9FFF; }
function isCJKPunct(code) {
  return (code >= 0x3000 && code <= 0x303F) || (code >= 0xFF00 && code <= 0xFFEF);
}
/* 只给“常见西文重音/带符字母”少量正分；U+02xx 修饰符/注音符号等通常是坏解码产物 */
function isPlausibleLatin(code) {
  return (code >= 0x00C0 && code <= 0x024F) || code === 0x0152 || code === 0x0153;
}
function scoreDecodedText(s) {
  const set = commonSet();
  let common = 0, cjk = 0, punct = 0, latin = 0, otherHigh = 0, bad = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || code === 0xFEFF || code === 0x200B) continue;
    if (code >= 0x20 && code <= 0x7E) continue;
    if (isCJK(code)) {
      cjk++;
      if (set[s[i]]) common++;
    } else if (isCJKPunct(code)) {
      punct++;
    } else if (isPlausibleLatin(code)) {
      latin++;
    } else if (code < 0x20 || code === 0x7F || code === 0xFFFD) {
      bad++;
    } else {
      otherHigh++;
    }
  }
  const score = common * 3 + (cjk - common) * 0.6 + punct * 0.15 + latin * 0.05 - otherHigh * 2 - bad * 10;
  return { score: score, common: common };
}
function decodeFatal(buf, enc) {
  try { return new TextDecoder(enc, { fatal: true }).decode(buf); }
  catch (e) { return null; }
}
function decodeBuffer(buf) {
  if (!buf || !buf.length) return '';
  if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.slice(3).toString('utf8');
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) return buf.slice(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) {
    const be = Buffer.from(buf.slice(2));
    for (let i = 0; i + 1 < be.length; i += 2) { const t = be[i]; be[i] = be[i + 1]; be[i + 1] = t; }
    return be.toString('utf16le');
  }
  const candidates = [];
  ['utf-8', 'gb18030', 'big5'].forEach(function (enc) {
    const txt = decodeFatal(buf, enc);
    if (txt === null) return;
    const st = scoreDecodedText(txt);
    candidates.push({ enc: enc, text: txt, score: st.score, common: st.common });
  });
  if (!candidates.length) return buf.toString('utf8');
  const utf = candidates.filter(function (c) { return c.enc === 'utf-8'; })[0] || null;
  if (utf) {
    let best = utf;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (c.enc === 'utf-8') continue;
      /* UTF-8 严格通过但可能只是短 GBK 巧合；只有对方出现常用汉字且评分明显更高才换。
         这样“水平”GBK 的 UTF-8 候选“ˮƽ”（非汉字、负分）会切到 GB18030，
         而真正的 UTF-8 中文/英文仍优先保留。 */
      if (c.common >= 1 && c.score > best.score + 0.5) best = c;
    }
    return best.text;
  }
  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    const c = candidates[i];
    if (c.score > best.score + 0.5) best = c;
  }
  return best.text;
}
function decodeToUtf8Buffer(buf) {
  return Buffer.from(decodeBuffer(buf), 'utf8');
}
module.exports = {
  decodeBuffer: decodeBuffer,
  decodeToUtf8Buffer: decodeToUtf8Buffer,
  _scoreDecodedText: scoreDecodedText
};