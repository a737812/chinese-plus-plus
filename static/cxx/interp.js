/* Chinese++ · 浏览器内解释器
   浏览器里没有 C++ 编译器，这里实现一个 C 子集解释器，用来在 IDE 里直接跑控制台程序。
   支持：整型/浮点/字符/布尔/字符串、数组、if/else、while/for/do、break/continue、
        函数定义与递归、结构体（成员访问）、打印/读入。
   不支持：指针、模板、类继承、预处理宏展开（#include 直接跳过）。
   构建产物走真编译器，解释器只负责"写完立刻能看到结果"。 */

/* ---------------- 词法 ---------------- */
const 关键字集 = new Set([
  'int', 'long', 'short', 'char', 'double', 'float', 'bool', 'void', 'unsigned', 'signed',
  'if', 'else', 'while', 'for', 'do', 'switch', 'case', 'default', 'break', 'continue',
  'return', 'struct', 'const', 'static', 'sizeof', 'true', 'false', 'nullptr', 'extern',
  'namespace', 'using', 'class', 'public', 'private', 'new', 'delete', 'typedef', 'enum',
]);

function 词法(源) {
  const 词 = [];
  let i = 0;
  const n = 源.length;
  let 行 = 1;

  while (i < n) {
    const c = 源[i];
    if (c === '\n') { 行++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }

    // 注释
    if (c === '/' && 源[i + 1] === '/') {
      while (i < n && 源[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && 源[i + 1] === '*') {
      i += 2;
      while (i < n && !(源[i] === '*' && 源[i + 1] === '/')) { if (源[i] === '\n') 行++; i++; }
      i += 2;
      continue;
    }
    // 预处理：整行跳过
    if (c === '#' ) {
      while (i < n && 源[i] !== '\n') i++;
      continue;
    }
    // 字符串
    if (c === '"') {
      let j = i + 1, s = '';
      while (j < n && 源[j] !== '"') {
        if (源[j] === '\\') {
          const e = 源[j + 1];
          s += { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'" }[e] ?? e;
          j += 2;
          continue;
        }
        s += 源[j++];
      }
      词.push({ 类: '串', 值: s, 行 });
      i = j + 1;
      continue;
    }
    // 字符
    if (c === "'") {
      let j = i + 1, s = '';
      while (j < n && 源[j] !== "'") {
        if (源[j] === '\\') {
          const e = 源[j + 1];
          s += { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', "'": "'" }[e] ?? e;
          j += 2;
          continue;
        }
        s += 源[j++];
      }
      词.push({ 类: '数', 值: s.charCodeAt(0), 行 });
      i = j + 1;
      continue;
    }
    // 数字
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(源[i + 1] || ''))) {
      let j = i;
      while (j < n && /[0-9a-fA-FxX.]/.test(源[j])) j++;
      let 文 = 源.slice(i, j);
      let 值 = /[.xX]/.test(文) ? (/^0[xX]/.test(文) ? parseInt(文, 16) : parseFloat(文)) : parseInt(文, 10);
      // 记下这是不是浮点写法：72.0 和 72 的值都是 72，
      // 但 C 里 72.0/5 = 14.4、72/5 = 14，不记就分不出来。
      词.push({ 类: '数', 值, 行, 浮: /[.eE]/.test(文) });
      i = j;
      continue;
    }
    // 标识符（含中文）
    if (/[A-Za-z_\u4e00-\u9fa5]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_\u4e00-\u9fa5]/.test(源[j])) j++;
      const 文 = 源.slice(i, j);
      词.push({ 类: 关键字集.has(文) ? '关键字' : '标识', 值: 文, 行 });
      i = j;
      continue;
    }
    // 运算符
    const 三 = 源.slice(i, i + 3);
    const 两 = 源.slice(i, i + 2);
    if (['<<=', '>>=', '...'].includes(三)) { 词.push({ 类: '符', 值: 三, 行 }); i += 3; continue; }
    if (['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '->', '<<', '>>', '::'].includes(两)) {
      词.push({ 类: '符', 值: 两, 行 }); i += 2; continue;
    }
    词.push({ 类: '符', 值: c, 行 });
    i++;
  }
  词.push({ 类: '结束', 值: '', 行 });
  return 词;
}

/* ---------------- 语法 ---------------- */
class 解析器 {
  constructor(词) { this.词 = 词; this.p = 0; }
  看(k = 0) { return this.词[this.p + k]; }
  取() { return this.词[this.p++]; }
  // 注意：只比值会误判——字符串字面量 "-" 的值也是 "-"，会被当成减号吃掉。
  // 所以运算符/关键字匹配必须排除「串」「数」这两类字面量记号。
  是(值, k = 0) {
    const t = this.看(k);
    return !!t && t.值 === 值 && t.类 !== '串' && t.类 !== '数';
  }
  是类(类, k = 0) { const t = this.看(k); return t && t.类 === 类; }
  吃(值) { if (this.是(值)) { this.p++; return true; } return false; }
  要(值) {
    if (this.是(值)) { this.p++; return true; }
    const t = this.看();
    throw new 运行错误(`第 ${t.行} 行：期望 "${值}"，实际是 "${t.值 || '结尾'}"`);
  }

  // 顶层：函数定义 / 全局变量 / 结构体
  解析程序() {
    const 函数表 = new Map();
    const 全局 = [];
    const 结构表 = new Map();

    while (!this.是类('结束')) {
      if (this.是('struct') || this.是('typedef') || this.是('extern') || this.是('namespace') ||
          this.是('using') || this.是('class')) {
        if (this.是('namespace') || this.是('using')) {
          // namespace std { ... } / using namespace std;
          if (this.是('namespace')) {
            this.取(); this.取();
            if (this.是('{')) { this.取(); while (!this.是('}') && !this.是类('结束')) this.解析语句(); this.吃('}'); }
            else this.吃(';');
          } else { this.取(); while (!this.是(';') && !this.是类('结束')) this.取(); this.吃(';'); }
          continue;
        }
        if (this.是('struct') || this.是('class')) {
          const 是类 = this.是('class');
          this.取();
          const 名 = this.取().值;
          const 成员 = [];
          if (this.吃('{')) {
            while (!this.是('}') && !this.是类('结束')) {
              if (this.是('public') || this.是('private') || this.是('protected')) { this.取(); this.吃(':'); continue; }
              const t = this.解析声明();
              if (t) 成员.push(t);
            }
            this.吃('}');
          }
          this.吃(';');
          结构表.set(名, 成员);
          continue;
        }
        // extern "C" { ... } 之类
        this.取();
        if (this.是('串')) this.取();
        if (this.是('{')) {
          this.取();
          while (!this.是('}') && !this.是类('结束')) {
            const f = this.解析顶层项(结构表);
            if (f && f.类型 === '函数') 函数表.set(f.名, f);
            else if (f) 全局.push(f);
          }
          this.吃('}');
        }
        continue;
      }

      // 注意：解析顶层项返回 null 有两种情况——函数原型声明（已吃掉 ;）和
      // 空声明。原型在多文件工程里到处都是（头文件里的声明），这里必须
      // continue 而不是 break，否则遇到第一个原型就停止解析，主函数永远找不到。
      const 前 = this.p;
      const 项 = this.解析顶层项(结构表);
      if (!项) {
        if (this.p === 前) this.p++;   // 兜底：一个词都没吃掉，避免死循环
        continue;
      }
      if (项.类型 === '函数') 函数表.set(项.名, 项);
      else 全局.push(项);
    }
    return { 函数表, 全局, 结构表 };
  }

  解析顶层项(结构表) {
    // 跳过修饰符
    const 修饰 = [];
    while (this.是('static') || this.是('const') || this.是('inline') || this.是('extern') || this.是('unsigned') || this.是('signed')) {
      修饰.push(this.取().值);
    }
    if (this.是类('结束')) return null;

    // 类型：可能是 struct X / 多词类型
    let 类型 = '';
    if (this.是('struct') || this.是('class') || this.是('enum')) {
      this.取();
      类型 = this.是('标识') ? this.取().值 : '';
    } else if (this.是类('关键字') || this.是('标识')) {
      类型 = this.取().值;
      while (this.是类('关键字') && ['int', 'long', 'short', 'char', 'double', 'float', 'unsigned', 'signed', 'bool'].includes(this.看().值)) {
        类型 += ' ' + this.取().值;
      }
      if (this.是('::')) { this.取(); 类型 += '::' + this.取().值; }
    }
    if (!类型) return null;

    // 名字（可能带 * 或 &）
    let 指针 = false;
    while (this.是('*') || this.是('&')) { if (this.是('*')) 指针 = true; this.取(); }
    if (this.是类('结束') || this.是(';')) { if (this.是(';')) this.取(); return null; }
    const 名 = this.取().值;

    // 函数
    if (this.是('(')) {
      this.取();
      const 参数 = [];
      while (!this.是(')') && !this.是类('结束')) {
        let 参类 = '';
        if (this.是('struct')) { this.取(); 参类 = this.是('标识') ? this.取().值 : ''; }
        else if (this.是('const')) { this.取(); 参类 = this.取().值; }
        else 参类 = this.取().值;
        while (this.是类('关键字') && ['int', 'long', 'short', 'char', 'double', 'float', 'unsigned', 'signed', 'bool'].includes(this.看().值)) 参类 += ' ' + this.取().值;
        let 参针 = 0;
        while (this.是('*') || this.是('&')) { if (this.是('*')) 参针++; this.取(); }
        let 参名 = '';
        if (this.是类('标识')) 参名 = this.取().值;
        if (this.是('[')) { while (!this.是(']') && !this.是类('结束')) this.取(); this.吃(']'); 参针++; }
        参数.push({ 名: 参名, 类: 参类, 指针: 参针 });
        if (!this.吃(',')) break;
      }
      this.吃(')');
      if (this.是(';')) { this.取(); return null; }  // 声明
      const 体 = this.解析块();
      return { 类型: '函数', 名, 返回类: 类型, 参数, 体, 结构表 };
    }

    // 全局变量（可能多个）
    const 变量 = [];
    let 当前名 = 名;
    let 维 = null;
    for (;;) {
      if (this.是('[')) {
        this.取();
        let 长度 = null;
        if (!this.是(']')) 长度 = this.解析表达式();
        this.吃(']');
        维 = 长度;
      }
      let 初值 = null;
      if (this.吃('=')) 初值 = this.解析表达式();
      else if (this.吃('{')) {
        const 元素 = [];
        while (!this.是('}') && !this.是类('结束')) {
          元素.push(this.解析表达式());
          if (!this.吃(',')) break;
        }
        this.吃('}');
        初值 = { 类: '数组初值', 元素 };
      }
      变量.push({ 名: 当前名, 类: 类型, 指针, 维, 初值 });
      if (this.吃(',')) {
        while (this.是('*') || this.是('&')) this.取();
        当前名 = this.取().值;
        维 = null;
        continue;
      }
      break;
    }
    this.吃(';');
    return { 类型: '全局', 变量 };
  }

  // 声明语句（结构体成员 / 局部变量）
  解析声明() {
    const 类型 = this.取().值;
    let 名 = this.是类('标识') ? this.取().值 : '';
    if (this.是(';')) { this.取(); }
    return { 名, 类: 类型 };
  }

  解析块() {
    this.要('{');
    const 语句 = [];
    while (!this.是('}') && !this.是类('结束')) 语句.push(this.解析语句());
    this.要('}');
    return { 类: '块', 语句 };
  }

  解析语句() {
    const t = this.看();

    if (this.是('{')) return this.解析块();
    if (this.吃(';')) return { 类: '空' };

    if (this.是('if')) {
      this.取(); this.要('(');
      const 条件 = this.解析表达式();
      this.要(')');
      const 真 = this.解析语句();
      let 假 = null;
      if (this.吃('else')) 假 = this.解析语句();
      return { 类: 'if', 条件, 真, 假 };
    }
    if (this.是('while')) {
      this.取(); this.要('(');
      const 条件 = this.解析表达式();
      this.要(')');
      return { 类: 'while', 条件, 体: this.解析语句() };
    }
    if (this.是('do')) {
      this.取();
      const 体 = this.解析语句();
      this.要('while'); this.要('(');
      const 条件 = this.解析表达式();
      this.要(')'); this.吃(';');
      return { 类: 'do', 条件, 体 };
    }
    if (this.是('for')) {
      this.取(); this.要('(');
      let 初 = null;
      if (!this.是(';')) {
        // for (int i = 0; ...) 或 for (i = 0; ...)
        if (this.是类('关键字') && ['int', 'long', 'short', 'char', 'double', 'float', 'bool', 'unsigned', 'signed'].includes(this.看().值)) {
          初 = this.解析局部声明();
        } else {
          初 = { 类: '表达式语句', 表达式: this.解析表达式() };
          this.要(';');
        }
      } else this.吃(';');
      let 条件 = null;
      if (!this.是(';')) 条件 = this.解析表达式();
      this.要(';');
      let 步进 = null;
      if (!this.是(')')) 步进 = this.解析表达式();
      this.要(')');
      return { 类: 'for', 初, 条件, 步进, 体: this.解析语句() };
    }
    if (this.是('break')) { this.取(); this.吃(';'); return { 类: 'break' }; }
    if (this.是('continue')) { this.取(); this.吃(';'); return { 类: 'continue' }; }
    if (this.是('return')) {
      this.取();
      let 值 = null;
      if (!this.是(';')) 值 = this.解析表达式();
      this.吃(';');
      return { 类: 'return', 值 };
    }
    if (this.是('switch')) {
      this.取(); this.要('(');
      const 值 = this.解析表达式();
      this.要(')'); this.要('{');
      const 情况 = [];
      while (!this.是('}') && !this.是类('结束')) {
        if (this.是('case')) {
          this.取();
          const 标 = this.解析表达式();
          this.要(':');
          情况.push({ 标, 语句: [] });
        } else if (this.是('default')) {
          this.取(); this.要(':');
          情况.push({ 标: null, 语句: [] });
        } else {
          if (!情况.length) { this.解析语句(); continue; }
          情况[情况.length - 1].语句.push(this.解析语句());
        }
      }
      this.要('}');
      return { 类: 'switch', 值, 情况 };
    }

    // 局部变量声明
    if (this.是类('关键字') && ['int', 'long', 'short', 'char', 'double', 'float', 'bool', 'unsigned', 'signed', 'const', 'static'].includes(t.值)) {
      return this.解析局部声明();
    }
    if (this.是('struct') || this.是('class')) {
      this.取();
      const 名 = this.取().值;
      // struct X 变量名;
      if (this.是类('标识')) {
        const 变量名 = this.取().值;
        let 初值 = null;
        if (this.吃('=')) 初值 = this.解析表达式();
        this.吃(';');
        return { 类: '声明', 名: 变量名, 类名: 名, 初值, 数组: null };
      }
      this.吃(';');
      return { 类: '空' };
    }

    // 表达式语句
    const e = this.解析表达式();
    this.吃(';');
    return { 类: '表达式语句', 表达式: e };
  }

  解析局部声明() {
    while (this.是('const') || this.是('static') || this.是('unsigned') || this.是('signed')) this.取();
    let 类 = this.取().值;
    while (this.是类('关键字') && ['int', 'long', 'short', 'char', 'double', 'float', 'bool'].includes(this.看().值)) {
      类 += ' ' + this.取().值;
    }
    const 列表 = [];
    for (;;) {
      let 针 = 0;
      while (this.是('*') || this.是('&')) { if (this.是('*')) 针++; this.取(); }
      const 名 = this.取().值;
      let 数组 = null;
      if (this.是('[')) {
        this.取();
        let 长 = null;
        if (!this.是(']')) 长 = this.解析表达式();
        this.吃(']');
        数组 = 长;
      }
      let 初值 = null;
      if (this.吃('=')) {
        if (this.是('{')) {
          this.取();
          const 元素 = [];
          while (!this.是('}') && !this.是类('结束')) {
            元素.push(this.解析表达式());
            if (!this.吃(',')) break;
          }
          this.吃('}');
          初值 = { 类: '数组初值', 元素 };
        } else 初值 = this.解析表达式();
      }
      列表.push({ 名, 类, 指针: 针, 数组, 初值 });
      if (this.吃(',')) continue;
      break;
    }
    this.吃(';');
    return { 类: '声明', 列表 };
  }

  /* 表达式（优先级爬升） */
  解析表达式() { return this.解析赋值(); }

  解析赋值() {
    const 左 = this.解析三元();
    const t = this.看();
    if (['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>='].includes(t.值)) {
      this.取();
      const 右 = this.解析赋值();
      return { 类: '赋值', 运算: t.值, 左, 右 };
    }
    return 左;
  }

  解析三元() {
    const 条件 = this.解析二元(0);
    if (this.吃('?')) {
      const 真 = this.解析表达式();
      this.要(':');
      const 假 = this.解析三元();
      return { 类: '三元', 条件, 真, 假 };
    }
    return 条件;
  }

  解析二元(最小) {
    const 优先级 = {
      '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5,
      '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7,
      '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10,
    };
    let 左 = this.解析一元();
    for (;;) {
      const t = this.看();
      // 只有「符」类记号才能当运算符：字符串字面量 "-" 的值也是 "-"，
      // 不判类型的话 `打印("-")` 会被当成一元负号，然后撞上 ")" 报错。
      const p = t && t.类 === '符' ? 优先级[t.值] : 0;
      if (!p || p < 最小) break;
      this.取();
      const 右 = this.解析二元(p + 1);
      左 = { 类: '二元', 运算: t.值, 左, 右 };
    }
    return 左;
  }

  解析一元() {
    const t = this.看();
    if (t && t.类 === '符' && ['-', '+', '!', '~', '*', '&', '++', '--'].includes(t.值)) {
      this.取();
      return { 类: '一元', 运算: t.值, 操作数: this.解析一元() };
    }
    if (t.值 === 'sizeof') { this.取(); this.要('('); const e = this.解析表达式(); this.要(')'); return { 类: '尺寸', 表达式: e }; }
    if (t.值 === 'new') { this.取(); return this.解析后缀(); }
    return this.解析后缀();
  }

  解析后缀() {
    let e = this.解析基本();
    for (;;) {
      if (this.是('(')) {
        this.取();
        const 参数 = [];
        while (!this.是(')') && !this.是类('结束')) {
          参数.push(this.解析表达式());
          if (!this.吃(',')) break;
        }
        this.要(')');
        e = { 类: '调用', 被调: e, 参数 };
        continue;
      }
      if (this.是('[')) {
        this.取();
        const 下标 = this.解析表达式();
        this.要(']');
        e = { 类: '下标', 对象: e, 下标 };
        continue;
      }
      if (this.是('.') || this.是('->')) {
        const 运 = this.取().值;
        const 名 = this.取().值;
        e = { 类: '成员', 对象: e, 名, 指针: 运 === '->' };
        continue;
      }
      if (this.是('++') || this.是('--')) {
        const 运 = this.取().值;
        e = { 类: '后置', 运算: 运, 操作数: e };
        continue;
      }
      break;
    }
    return e;
  }

  解析基本() {
    const t = this.取();
    if (t.类 === '数') return { 类: '字面量', 值: t.值, 浮: !!t.浮 };
    if (t.类 === '串') return { 类: '字面量', 值: t.值 };
    if (t.值 === 'true') return { 类: '字面量', 值: true };
    if (t.值 === 'false') return { 类: '字面量', 值: false };
    if (t.值 === 'nullptr') return { 类: '字面量', 值: null };
    if (t.值 === 'NULL') return { 类: '字面量', 值: null };
    if (t.值 === '(') {
      // C 风格强制转换：(浮点)合计 / 个数 —— 括号里只有一个类型词，紧跟右括号
      const 甲 = this.看(), 乙 = this.看(1);
      if (甲 && 甲.类 === '关键字' && 乙 && 乙.值 === ')' &&
          ['int', 'long', 'short', 'char', 'double', 'float', 'bool', 'unsigned', 'signed'].includes(甲.值)) {
        this.取(); this.取();
        return { 类: '一元', 运算: 'cast', 类型: 甲.值, 操作数: this.解析一元() };
      }
      const e = this.解析表达式();
      this.要(')');
      return e;
    }
    if (t.类 === '标识' || t.类 === '关键字') return { 类: '变量', 名: t.值 };
    throw new 运行错误(`第 ${t.行} 行：看不懂的符号 "${t.值 || '结尾'}"`);
  }
}

/* ---------------- 运行时 ---------------- */
export class 运行错误 extends Error {
  constructor(消息, 行) { super(消息); this.行 = 行; }
}

class 环境 {
  constructor(父 = null) {
    this.类型 = new Map(); this.父 = 父; this.变量 = new Map(); }
  取(名) {
    if (this.变量.has(名)) return this.变量.get(名);
    if (this.父) return this.父.取(名);
    throw new 运行错误(`未定义的变量：${名}`);
  }
  设(名, 值) {
    if (this.变量.has(名)) { this.变量.set(名, 值); return; }
    if (this.父) { this.父.设(名, 值); return; }
    this.变量.set(名, 值);
  }
  定义(名, 值, 类 = '') { this.变量.set(名, 值); if (类) this.类型.set(名, 类); }
  取类(名) {
    if (this.类型.has(名)) return this.类型.get(名);
    return this.父 ? this.父.取类(名) : '';
  }
}

const 跳出信号 = Symbol('break');
const 继续信号 = Symbol('continue');

function 转数(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return v.charCodeAt(0) || 0;
  if (v === null || v === undefined) return 0;
  return 0;
}

function 转串(v) {
  if (v === null || v === undefined) return '(null)';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  return JSON.stringify(v);
}

function 真值(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.length > 0;
  return v !== null && v !== undefined;
}

/* printf 格式化 */
function 格式化(fmt, 参) {
  let i = 0;
  return String(fmt).replace(/%(-?\d*)(?:\.(\d+))?([diufgsxXc%p])/g, (m, 宽, 精, 型) => {
    if (型 === '%') return '%';
    const v = 参[i++];
    let s;
    switch (型) {
      case 'd': case 'i': s = String(Math.trunc(转数(v))); break;
      case 'u': s = String(Math.trunc(转数(v)) >>> 0); break;
      case 'f': s = 精 !== undefined ? 转数(v).toFixed(+精) : 转数(v).toFixed(6); break;
      case 'g': s = String(转数(v)); break;
      case 'x': s = (Math.trunc(转数(v)) >>> 0).toString(16); break;
      case 'X': s = (Math.trunc(转数(v)) >>> 0).toString(16).toUpperCase(); break;
      case 'c': s = typeof v === 'string' ? v[0] : String.fromCharCode(转数(v)); break;
      case 'p': s = v === null || v === undefined ? '(nil)' : '0x' + (转数(v) >>> 0).toString(16); break;
      default: s = 转串(v);
    }
    if (宽) {
      const w = parseInt(宽, 10);
      if (w > 0) s = s.padStart(w, ' ');
      else if (w < 0) s = s.padEnd(-w, ' ');
    }
    return s;
  });
}

/* ---------------- 解释执行 ---------------- */
export class 解释器 {
  constructor(选项 = {}) {
    this.输出 = [];
    this.输出回调 = 选项.输出 || ((t) => this.输出.push(t));
    this.输入队列 = 选项.输入 || [];
    this.步数上限 = 选项.步数上限 || 3000000;
    this.步数 = 0;
    this.函数表 = new Map();
    this.结构表 = new Map();
  }

  读入一行() {
    if (this.输入队列.length) return this.输入队列.shift();
    return '';
  }

  运行(源) {
    const 词 = 词法(源);
    const 解析 = new 解析器(词);
    const 程序 = 解析.解析程序();
    this.函数表 = 程序.函数表;
    this.结构表 = 程序.结构表;

    const 全局 = new 环境();
    this.装内置(全局);

    // 全局变量
    for (const g of 程序.全局) {
      for (const v of g.变量) {
        let 值;
        if (v.初值) 值 = this.求值(v.初值, 全局);
        else if (v.维) 值 = new Array(v.维 ? 转数(this.求值(v.维, 全局)) : 0).fill(0);
        else 值 = this.默认值(v.类);
        全局.定义(v.名, 值);
      }
    }

    // 找入口
    const 入口 = ['主函数', 'main', '安卓主函数', '加载时'].find((n) => this.函数表.has(n));
    if (!入口) throw new 运行错误('没有找到入口函数：需要一个「整型 主函数()」');

    const 函数 = this.函数表.get(入口);
    const 局 = new 环境(全局);
    const 实参 = [];
    // 给 argc/argv 兜底
    for (let i = 0; i < 函数.参数.length; i++) {
      const p = 函数.参数[i];
      if (p.类.includes('int') && i === 0) 实参.push(1);
      else if (p.指针 || p.类.includes('char')) 实参.push(['app']);
      else 实参.push(0);
    }
    const 结果 = this.执行函数(函数, 实参, 局);
    return { 输出: this.输出.join(''), 返回: 结果 };
  }

  默认值(类) {
    if (!类) return 0;
    if (/char\*|char \*/.test(类)) return '';
    if (/double|float/.test(类)) return 0;
    if (/bool/.test(类)) return false;
    return 0;
  }

  装内置(env) {
    const 出 = (s) => this.输出回调(s);

    env.定义('printf', (fmt, ...参) => { 出(格式化(fmt, 参)); return 0; });
    env.定义('puts', (s) => { 出(转串(s) + '\n'); return 0; });
    env.定义('putchar', (c) => { 出(typeof c === 'string' ? c : String.fromCharCode(转数(c))); return 0; });
    env.定义('scanf', (fmt, ...参) => {
      const 行 = this.读入一行().trim().split(/\s+/).filter(Boolean);
      let k = 0;
      String(fmt).replace(/%(\d*)([diufgsc])/g, (_m, _w, 型) => {
        const v = 行[k];
        const 目标 = 参[k];
        k++;
        if (v === undefined) return '';
        if (目标 && typeof 目标 === 'object' && typeof 目标.设 === 'function') {
          目标.设(型 === 'c' || 型 === 's' ? v : Number(v));
        }
        return '';
      });
      return 行.length;
    });
    env.定义('strlen', (s) => String(s ?? '').length);
    env.定义('strcmp', (a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
    env.定义('strcpy', (d, s) => s);
    env.定义('abs', (x) => Math.abs(转数(x)));
    env.定义('sqrt', (x) => Math.sqrt(转数(x)));
    env.定义('pow', (a, b) => Math.pow(转数(a), 转数(b)));
    env.定义('floor', (x) => Math.floor(转数(x)));
    env.定义('ceil', (x) => Math.ceil(转数(x)));
    env.定义('sin', (x) => Math.sin(转数(x)));
    env.定义('cos', (x) => Math.cos(转数(x)));
    env.定义('exit', () => { throw new 运行错误('程序调用了 exit()'); });
    env.定义('malloc', (n) => new Array(Math.max(0, 转数(n))).fill(0));
    env.定义('free', () => 0);
    env.定义('memset', (a, v) => { if (Array.isArray(a)) a.fill(转数(v)); return a; });
    // 平台相关调用：浏览器里没法真执行，给个无害的返回值，别让示例直接崩
    for (const n of ['SetConsoleOutputCP', 'glClearColor', 'glClear', 'glViewport',
                     'ALooper_pollAll', 'eglSwapBuffers', 'eglGetDisplay', 'eglInitialize',
                     'printk', 'module_init', 'module_exit', 'MODULE_LICENSE']) {
      env.定义(n, () => 0);
    }
  }

  步进() {
    if (++this.步数 > this.步数上限) throw new 运行错误('执行步数超过上限（可能是死循环）');
  }

  执行函数(函数, 实参, 父环境) {
    const env = new 环境(父环境);
    for (let i = 0; i < 函数.参数.length; i++) {
      env.定义(函数.参数[i].名, 实参[i] !== undefined ? 实参[i] : 0);
    }
    try {
      this.执行语句(函数.体, env);
    } catch (e) {
      if (e && e.类 === 'return') return e.值;
      throw e;
    }
    return 0;
  }

  执行语句(节点, env) {
    this.步进();
    switch (节点.类) {
      case '块': {
        const 子 = new 环境(env);
        for (const s of 节点.语句) this.执行语句(s, 子);
        return;
      }
      case '空': return;
      case '声明': {
        for (const d of 节点.列表) {
          let 值;
          if (d.数组) {
            const 长 = d.数组 ? 转数(this.求值(d.数组, env)) : 0;
            值 = new Array(长).fill(0);
            if (d.初值 && d.初值.类 === '数组初值') {
              d.初值.元素.forEach((e, i) => { 值[i] = this.求值(e, env); });
            }
          } else if (d.初值) {
            if (d.初值.类 === '数组初值') {
              值 = d.初值.元素.map((e) => this.求值(e, env));
            } else 值 = this.求值(d.初值, env);
          } else 值 = this.默认值(d.类);
          env.定义(d.名, 值, d.类);
        }
        return;
      }
      case '表达式语句': this.求值(节点.表达式, env); return;
      case 'if': {
        if (真值(this.求值(节点.条件, env))) this.执行语句(节点.真, env);
        else if (节点.假) this.执行语句(节点.假, env);
        return;
      }
      case 'while': {
        while (真值(this.求值(节点.条件, env))) {
          this.步进();
          try { this.执行语句(节点.体, env); }
          catch (e) { if (e === 跳出信号) break; if (e === 继续信号) continue; throw e; }
        }
        return;
      }
      case 'do': {
        do {
          this.步进();
          try { this.执行语句(节点.体, env); }
          catch (e) { if (e === 跳出信号) break; if (e === 继续信号) continue; throw e; }
        } while (真值(this.求值(节点.条件, env)));
        return;
      }
      case 'for': {
        const 子 = new 环境(env);
        if (节点.初) this.执行语句(节点.初, 子);
        for (;;) {
          this.步进();
          if (节点.条件 && !真值(this.求值(节点.条件, 子))) break;
          try { this.执行语句(节点.体, 子); }
          catch (e) {
            if (e === 跳出信号) break;
            if (e !== 继续信号) throw e;
          }
          if (节点.步进) this.求值(节点.步进, 子);
        }
        return;
      }
      case 'break': throw 跳出信号;
      case 'continue': throw 继续信号;
      case 'return': throw { 类: 'return', 值: 节点.值 ? this.求值(节点.值, env) : 0 };
      case 'switch': {
        const v = this.求值(节点.值, env);
        let 命中 = -1;
        for (let i = 0; i < 节点.情况.length; i++) {
          const c = 节点.情况[i];
          if (c.标 === null) { if (命中 < 0) 命中 = i; continue; }
          if (this.求值(c.标, env) === v) { 命中 = i; break; }
        }
        if (命中 >= 0) {
          try {
            for (let i = 命中; i < 节点.情况.length; i++) {
              for (const s of 节点.情况[i].语句) this.执行语句(s, env);
            }
          } catch (e) { if (e !== 跳出信号) throw e; }
        }
        return;
      }
      default:
        throw new 运行错误(`不支持的语句类型：${节点.类}`);
    }
  }

  /** 这个表达式是不是浮点类型：字面量看写法，变量看声明类型，运算看两侧。 */
  是浮点(节点, env) {
    if (!节点) return false;
    if (节点.类 === '字面量') {
      return !!节点.浮 || (typeof 节点.值 === 'number' && !Number.isInteger(节点.值));
    }
    if (节点.类 === '变量') return /double|float/.test(env.取类(节点.名) || '');
    if (节点.类 === '二元') return this.是浮点(节点.左, env) || this.是浮点(节点.右, env);
    if (节点.类 === '一元') {
      if (节点.运算 === 'cast') return /double|float/.test(节点.类型 || '');
      return this.是浮点(节点.操作数, env);
    }
    return false;
  }

  求值(节点, env) {
    switch (节点.类) {
      case '字面量': return 节点.值;
      case '变量': {
        // 函数名当值（取地址场景少见，兜底）
        if (env.变量.has(节点.名)) return env.变量.get(节点.名);
        try { return env.取(节点.名); }
        catch (e) {
          if (this.函数表.has(节点.名)) return { 函数引用: 节点.名 };
          throw e;
        }
      }
      case '数组初值': return 节点.元素.map((e) => this.求值(e, env));
      case '二元': {
        const op = 节点.运算;
        if (op === '&&') return 真值(this.求值(节点.左, env)) ? 真值(this.求值(节点.右, env)) : false;
        if (op === '||') return 真值(this.求值(节点.左, env)) ? true : 真值(this.求值(节点.右, env));
        const a = this.求值(节点.左, env);
        const b = this.求值(节点.右, env);
        switch (op) {
          case '+': return (typeof a === 'string' || typeof b === 'string') ? 转串(a) + 转串(b) : 转数(a) + 转数(b);
          case '-': return 转数(a) - 转数(b);
          case '*': return 转数(a) * 转数(b);
          case '/': {
            const d = 转数(b);
            if (d === 0) throw new 运行错误('除以零');
            // C 规则：两边都是整型才做整除。判断依据是字面量写法（72.0）和
            // 变量声明类型（浮点/单精度），只看数值会把 72.0 当成整数。
            const 浮 = this.是浮点(节点.左, env) || this.是浮点(节点.右, env);
            if (浮) return 转数(a) / d;
            return Number.isInteger(转数(a)) && Number.isInteger(d) ? Math.trunc(转数(a) / d) : 转数(a) / d;
          }
          case '%': {
            const d = 转数(b);
            if (d === 0) throw new 运行错误('对零取模');
            return 转数(a) % d;
          }
          case '==': return a === b || 转数(a) === 转数(b);
          case '!=': return !(a === b || 转数(a) === 转数(b));
          case '<': return 转数(a) < 转数(b);
          case '>': return 转数(a) > 转数(b);
          case '<=': return 转数(a) <= 转数(b);
          case '>=': return 转数(a) >= 转数(b);
          case '&': return 转数(a) & 转数(b);
          case '|': return 转数(a) | 转数(b);
          case '^': return 转数(a) ^ 转数(b);
          case '<<': return 转数(a) << 转数(b);
          case '>>': return 转数(a) >> 转数(b);
          default: throw new 运行错误(`不支持的运算符 ${op}`);
        }
      }
      case '一元': {
        const op = 节点.运算;
        if (op === '&') {
          // 取地址：返回一个可写引用，scanf 之类才能往里写
          const 目标 = 节点.操作数;
          const 自身 = this;
          return {
            引用: 目标,
            读: () => 自身.求值(目标, env),
            设: (v) => 自身.赋值到(目标, v, env),
          };
        }
        if (op === '*') return this.求值(节点.操作数, env);
        if (op === 'cast') {
          const 原 = this.求值(节点.操作数, env);
          return 转数(原);
        }
        if (op === '++' || op === '--') {
          const 旧 = 转数(this.求值(节点.操作数, env));
          const 新 = op === '++' ? 旧 + 1 : 旧 - 1;
          this.赋值到(节点.操作数, 新, env);
          return 新;
        }
        const v = this.求值(节点.操作数, env);
        if (op === '-') return -转数(v);
        if (op === '+') return 转数(v);
        if (op === '!') return !真值(v);
        if (op === '~') return ~转数(v);
        return v;
      }
      case '后置': {
        const 旧 = 转数(this.求值(节点.操作数, env));
        this.赋值到(节点.操作数, 节点.运算 === '++' ? 旧 + 1 : 旧 - 1, env);
        return 旧;
      }
      case '三元': return 真值(this.求值(节点.条件, env)) ? this.求值(节点.真, env) : this.求值(节点.假, env);
      case '赋值': {
        let 右 = this.求值(节点.右, env);
        if (节点.运算 !== '=') {
          const 旧 = this.求值(节点.左, env);
          const op = 节点.运算[0];
          右 = this.求值({ 类: '二元', 运算: op, 左: { 类: '字面量', 值: 旧 }, 右: { 类: '字面量', 值: 右 } }, env);
        }
        this.赋值到(节点.左, 右, env);
        return 右;
      }
      case '下标': {
        const 对象 = this.求值(节点.对象, env);
        const 号 = 转数(this.求值(节点.下标, env));
        if (对象 === null || 对象 === undefined) throw new 运行错误('访问了空数组');
        if (号 < 0 || 号 >= 对象.length) throw new 运行错误(`数组越界：下标 ${号}，长度 ${对象.length}`);
        return 对象[号];
      }
      case '成员': {
        const 对象 = this.求值(节点.对象, env);
        if (对象 === null || 对象 === undefined) throw new 运行错误(`访问了空对象的成员 ${节点.名}`);
        return 对象[节点.名];
      }
      case '尺寸': {
        const v = this.求值(节点.表达式, env);
        if (Array.isArray(v)) return v.length;
        if (typeof v === 'string') return v.length + 1;
        return 4;
      }
      case '调用': return this.调用(节点, env);
      default: throw new 运行错误(`不支持的表达式 ${节点.类}`);
    }
  }

  赋值到(左, 值, env) {
    if (左.类 === '变量') {
      if (左.名 === 'cout' || 左.名 === 'cin') return 值;
      env.设(左.名, 值);
      return 值;
    }
    if (左.类 === '下标') {
      const 对象 = this.求值(左.对象, env);
      const 号 = 转数(this.求值(左.下标, env));
      if (!Array.isArray(对象)) throw new 运行错误('只能给数组元素赋值');
      if (号 < 0 || 号 >= 对象.length) throw new 运行错误(`数组越界写入：下标 ${号}，长度 ${对象.length}`);
      对象[号] = 值;
      return 值;
    }
    if (左.类 === '成员') {
      const 对象 = this.求值(左.对象, env);
      if (对象 && typeof 对象 === 'object') 对象[左.名] = 值;
      return 值;
    }
    if (左.类 === '一元' && 左.运算 === '*') {
      return this.赋值到(左.操作数, 值, env);
    }
    throw new 运行错误('赋值目标不合法');
  }

  调用(节点, env) {
    const 被调 = 节点.被调;
    const 实参 = 节点.参数.map((p) => this.求值(p, env));

    // cout << x << endl 这种链式
    if (被调.类 === '变量' && (被调.名 === 'cout' || 被调.名 === '输出')) {
      this.输出回调(实参.map(转串).join(''));
      return 0;
    }

    // 取到函数对象
    let 名 = null;
    if (被调.类 === '变量') 名 = 被调.名;
    else if (被调.类 === '成员') 名 = 被调.名;

    if (名 && this.函数表.has(名)) {
      return this.执行函数(this.函数表.get(名), 实参, env);
    }

    // 内置 / 变量里的函数值
    let 值;
    try { 值 = this.求值(被调, env); } catch (e) { 值 = null; }
    if (typeof 值 === 'function') return 值(...实参);

    // 未知函数：给出可读提示而不是崩掉
    throw new 运行错误(`函数 ${名 || '?'} 在浏览器解释器里没有实现（构建产物会走真编译器，那边是完整的）`);
  }
}

export function 运行(源, 选项 = {}) {
  const 解释 = new 解释器(选项);
  try {
    const r = 解释.运行(源);
    return { ok: true, 输出: r.输出, 返回: r.返回, 步数: 解释.步数 };
  } catch (e) {
    return {
      ok: false,
      输出: 解释.输出.join(''),
      错误: e && e.message ? e.message : String(e),
      行: e && e.行 ? e.行 : null,
      步数: 解释.步数,
    };
  }
}
