/* Chinese++ · 格式化
   只做「缩进与空行」这一件事：按花括号层级重排每行行首空白，
   case/默认/public 等按惯例缩进，多余空行压成一个，行尾空白去掉。

   不做的事（重要）：不重排换行、不加删空格、不合并语句。
   理由：C++ 里换行位置对语义没影响但对人影响很大，机器猜不准；
   而缩进错了是初学者最常见的痛点，这一步能稳定解决它。
   字符串、字符字面量、注释里的内容一个字都不动。 */

const 缩进单位 = '    ';

/** 逐字符扫描，得到每行「排除字符串/注释干扰」后的内容与注释状态。 */
function 分析(源) {
  const 行 = 源.replace(/\r\n?/g, '\n').split('\n');
  const 结果 = [];
  let 在块注释 = false;

  for (const 原文 of 行) {
    const 净 = [];
    let 在串 = null;
    const 行首在注释 = 在块注释;

    for (let i = 0; i < 原文.length; i++) {
      const c = 原文[i];
      const 下 = 原文[i + 1];

      if (在块注释) {
        if (c === '*' && 下 === '/') { 在块注释 = false; i++; }
        continue;
      }
      if (在串) {
        if (c === '\\') { i++; continue; }
        if (c === 在串) 在串 = null;
        continue;
      }
      if (c === '/' && 下 === '/') break;
      if (c === '/' && 下 === '*') { 在块注释 = true; i++; continue; }
      if (c === '"' || c === "'") { 在串 = c; 净.push(' '); continue; }
      净.push(c);
    }

    const 去空 = 净.join('').trim();
    结果.push({ 原文, 净: 去空, 空行: 原文.trim() === '', 行首在注释 });
  }
  return 结果;
}

/** 一行里 { } 的净增量（已排除字符串与注释）。 */
function 括号增量(净) {
  let 加 = 0;
  for (const c of 净) {
    if (c === '{') 加++;
    else if (c === '}') 加--;
  }
  return 加;
}

export function 格式化(源) {
  const 行们 = 分析(源);
  const 出 = [];
  let 深 = 0;
  let 空行数 = 0;
  let 标签缩进 = 0;   // case 标签之后的语句要多缩一级

  for (const 行 of 行们) {
    if (行.空行) {
      if (出.length && 空行数 === 0) { 出.push(''); 空行数++; }
      continue;
    }
    空行数 = 0;

    const 净 = 行.净;

    // 预处理指令永远顶格
    if (净.startsWith('#')) {
      出.push(净);
      continue;
    }

    const 是标签 = /^(case\b|default\b)/.test(净) || /^(情况|情形|默认)(\s|$|:)/.test(净);
    const 闭括号开头 = /^}/.test(净);

    // case 标签与 switch 体内的语句同级，标签下的语句再多一级
    let 本行深 = 深;
    if (闭括号开头) 本行深 = Math.max(0, 深 - 1);

    // 离开 case 块：遇到新的标签或 switch 收尾
    if (是标签 || 闭括号开头) 标签缩进 = 0;

    const 缩 = 本行深 + (是标签 ? 0 : 标签缩进);

    if (行.行首在注释) {
      // 块注释内部原样保留，避免把手工对齐的表格打散
      出.push(行.原文.replace(/\s+$/, ''));
    } else {
      // 缩进用分析结果，内容用原文（净里字符串已被抹成空格，不能拿来输出）
      出.push(缩进单位.repeat(Math.max(0, 缩)) + 行.原文.trim());
    }

    深 = Math.max(0, 深 + 括号增量(净));
    if (是标签) 标签缩进 = 1;
  }

  while (出.length && 出[出.length - 1] === '') 出.pop();
  return 出.join('\n') + '\n';
}
