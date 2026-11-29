/* Chinese++ · 语言层
   中文 C/C++ 源码 → 标准 C/C++ 源码。
   只做关键字与库函数的词法级替换，标识符（含中文标识符）原样保留，
   GCC / Clang / MSVC 都认 UTF-8 标识符，所以翻译结果可以直接交给真编译器。 */

/* ---------------- 关键字表 ---------------- */
export const 关键字 = {
  // 类型
  整型: 'int', 短整型: 'short', 长整型: 'long', 超长整型: 'long long',
  无符号: 'unsigned', 有符号: 'signed',
  浮点: 'double', 单精度: 'float', 字符: 'char', 布尔: 'bool', 空: 'void',
  字节: 'unsigned char', 宽字符: 'wchar_t',
  自动: 'auto', 寄存器: 'register', 易变: 'volatile', 外部: 'extern',
  // 复合类型
  结构: 'struct', 联合: 'union', 类: 'class', 枚举: 'enum', 类型别名: 'typedef',
  命名空间: 'namespace', 使用: 'using', 模板: 'template', 类型名: 'typename',
  // 访问控制与修饰
  公有: 'public', 私有: 'private', 保护: 'protected',
  常量: 'const', 静态: 'static', 内联: 'inline', 虚: 'virtual', 显式: 'explicit',
  友元: 'friend', 可变: 'mutable', 常量表达式: 'constexpr', 线程局部: 'thread_local',
  // 语句
  返回: 'return', 如果: 'if', 否则: 'else', 循环: 'while', 对于: 'for',
  做: 'do', 切换: 'switch', 情况: 'case', 默认: 'default',
  跳出: 'break', 继续: 'continue', 转到: 'goto', 尺寸: 'sizeof',
  尝试: 'try', 捕获: 'catch', 抛出: 'throw',
  新建: 'new', 删除: 'delete', 类型转换: 'static_cast',
  // 字面量
  真: 'true', 假: 'false', 空指针: 'nullptr', 空常量: 'NULL',
  // 常见库名
  标准: 'std', 字符串: 'string', 向量: 'vector', 映射: 'map', 集合: 'set',
  队列: 'queue', 栈: 'stack', 智能指针: 'unique_ptr', 共享指针: 'shared_ptr',
  // 头文件别名
  '标准输入输出': 'cstdio', '输入输出流': 'iostream', '字符串库': 'cstring',
  '数学库': 'cmath', '标准库': 'cstdlib', '整数类型': 'cstdint',
};

/* 函数级映射：这些是"调用形式"，直接替换函数名 */
export const 函数名 = {
  主函数: 'main', 打印: 'printf', 打印行: 'puts', 读入: 'scanf',
  输出: 'cout', 输入: 'cin', 结束行: 'endl',
  字符串长度: 'strlen', 字符串复制: 'strcpy', 字符串比较: 'strcmp',
  内存分配: 'malloc', 内存释放: 'free', 内存复制: 'memcpy', 内存清零: 'memset',
  退出: 'exit', 绝对值: 'abs', 开方: 'sqrt', 幂: 'pow', 取整: 'floor',
  格式化: 'sprintf', 打开文件: 'fopen', 关闭文件: 'fclose', 读文件: 'fread', 写文件: 'fwrite',
  // Android NDK
  安卓日志: '__android_log_print', 安卓主函数: 'android_main',
  循环轮询: 'ALooper_pollAll', 绘制帧: 'engine_draw_frame',
  清屏颜色: 'glClearColor', 清屏: 'glClear', 视口: 'glViewport',
  颜色缓冲位: 'GL_COLOR_BUFFER_BIT', 深度缓冲位: 'GL_DEPTH_BUFFER_BIT',
  交换缓冲: 'eglSwapBuffers', 取显示: 'eglGetDisplay', 初始化显示: 'eglInitialize',
  // 内核模块
  打印内核: 'printk', 模块初始化: 'module_init', 模块卸载: 'module_exit',
  模块许可: 'MODULE_LICENSE', 模块作者: 'MODULE_AUTHOR', 模块描述: 'MODULE_DESCRIPTION',
  // Windows
  设置控制台编码: 'SetConsoleOutputCP',
  // 数学
  正弦: 'sin', 余弦: 'cos', 正切: 'tan', 指数: 'exp', 对数: 'log',
  正弦f: 'sinf', 绝对值f: 'fabsf',
  // EGL / 窗口
  取显示: 'eglGetDisplay', 初始化显示: 'eglInitialize', 选择配置: 'eglChooseConfig',
  取配置属性: 'eglGetConfigAttrib', 创建表面: 'eglCreateWindowSurface',
  创建上下文: 'eglCreateContext', 设为当前: 'eglMakeCurrent', 查询表面: 'eglQuerySurface',
  销毁表面: 'eglDestroySurface', 销毁上下文: 'eglDestroyContext', 终止显示: 'eglTerminate',
  设置窗口格式: 'ANativeWindow_setBuffersGeometry',
  裁剪: 'glScissor', 启用: 'glEnable', 禁用: 'glDisable', 清屏深度: 'glClearDepthf',
  记忆设置: 'memset', 记忆复制: 'memcpy',
  // 时间
  取时间: 'clock_gettime', 当前毫秒: 'clock',
};

/* 头文件中文名 → 真实头文件 */
const 头文件 = {
  '标准输入输出': 'stdio.h', '输入输出流': 'iostream', '字符串库': 'string.h',
  '数学库': 'math.h', '标准库': 'stdlib.h', '整数类型': 'stdint.h',
  '断言': 'assert.h', '时间': 'time.h', '字符处理': 'ctype.h',
  '安卓原生': 'android_native_app_glue.h', '安卓日志': 'android/log.h',
  '图形接口': 'EGL/egl.h', '图形接口2': 'GLES3/gl3.h',
  '系统调用': 'unistd.h', '文件控制': 'fcntl.h', '动态链接': 'dlfcn.h',
  '线程': 'pthread.h', '信号': 'signal.h', '网络': 'sys/socket.h',
  '内核模块': 'linux/module.h', '内核设备': 'linux/device.h',
  '视窗': 'windows.h',
};

/* 预处理指令中文名 */
const 预处理 = {
  包含: 'include', 定义: 'define', 取消定义: 'undef', 条件编译: 'ifdef',
  否则编译: 'ifndef', 结束条件: 'endif', 编译否则: 'else', 编译如果: 'if',
  编译提示: 'pragma', 错误: 'error', 行号: 'line',
};

/* ---------------- 词法切分 ---------------- */
/* 把源码切成 [类型, 文本] 序列：注释 / 字符串 / 预处理 / 标识符 / 其他 */
function 切分(源) {
  const 片 = [];
  let i = 0;
  const n = 源.length;
  let 行首 = true;

  while (i < n) {
    const c = 源[i];

    // 行注释
    if (c === '/' && 源[i + 1] === '/') {
      let j = 源.indexOf('\n', i);
      if (j < 0) j = n;
      片.push(['注释', 源.slice(i, j)]);
      i = j;
      行首 = false;
      continue;
    }
    // 块注释
    if (c === '/' && 源[i + 1] === '*') {
      let j = 源.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      片.push(['注释', 源.slice(i, j)]);
      i = j;
      行首 = false;
      continue;
    }
    // 字符串 / 字符字面量
    if (c === '"' || c === "'") {
      const 引号 = c;
      let j = i + 1;
      while (j < n) {
        if (源[j] === '\\') { j += 2; continue; }
        if (源[j] === 引号) { j++; break; }
        if (源[j] === '\n' && 引号 === '"') break;
        j++;
      }
      片.push(['字符串', 源.slice(i, j)]);
      i = j;
      行首 = false;
      continue;
    }
    // 预处理行
    if (c === '#' && 行首) {
      let j = 源.indexOf('\n', i);
      if (j < 0) j = n;
      片.push(['预处理', 源.slice(i, j)]);
      i = j;
      行首 = false;
      continue;
    }
    // 空白
    if (/\s/.test(c)) {
      let j = i;
      while (j < n && /\s/.test(源[j])) j++;
      const 段 = 源.slice(i, j);
      片.push(['空白', 段]);
      if (段.includes('\n')) 行首 = true;
      i = j;
      continue;
    }
    // 标识符（含中文）
    if (/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/.test(源.slice(i, i + 1))) {
      let j = i;
      while (j < n && /[A-Za-z0-9_\u4e00-\u9fa5]/.test(源[j])) j++;
      片.push(['标识符', 源.slice(i, j)]);
      i = j;
      行首 = false;
      continue;
    }
    // 数字
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < n && /[0-9a-fA-FxX.]/.test(源[j])) j++;
      片.push(['数字', 源.slice(i, j)]);
      i = j;
      行首 = false;
      continue;
    }
    // 其他符号
    片.push(['符号', c]);
    i++;
    行首 = false;
  }
  return 片;
}

/* ---------------- 翻译 ---------------- */
export function 翻译(源) {
  const 片 = 切分(源);
  const 出 = [];
  let 改 = 0;

  for (const [类, 文] of 片) {
    if (类 === '注释' || 类 === '字符串' || 类 === '空白' || 类 === '数字' || 类 === '符号') {
      出.push(文);
      continue;
    }
    if (类 === '预处理') {
      // #包含 <标准输入输出>  →  #include <stdio.h>
      const m = 文.match(/^#\s*([^\s<"]+)\s*(.*)$/);
      if (m) {
        const 指令 = 预处理[m[1]] || m[1];
        let 参 = m[2].trim();
        // 尖括号 / 引号里的中文头文件名
        参 = 参.replace(/^<([^>]+)>$/, (_, x) => `<${头文件[x] || x}>`)
               .replace(/^"([^"]+)"$/, (_, x) => `"${头文件[x] || x}"`);
        // 宏体里的中文函数名也要翻，否则 #define 日志(...) 安卓日志(...) 会留下中文调用
        参 = 参.replace(/[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/g, (w) => {
          if (关键字[w]) { 改++; return 关键字[w]; }
          if (函数名[w]) { 改++; return 函数名[w]; }
          return w;
        });
        if (指令 !== m[1]) 改++;
        出.push(`#${指令} ${参}`.trimEnd());
        continue;
      }
      出.push(文);
      continue;
    }
    if (类 === '标识符') {
      if (关键字[文]) { 出.push(关键字[文]); 改++; continue; }
      if (函数名[文]) { 出.push(函数名[文]); 改++; continue; }
      出.push(文);
      continue;
    }
    出.push(文);
  }
  return { 代码: 出.join(''), 替换数: 改 };
}

/* ---------------- 结构检查 ----------------
   浏览器里没有编译器，这里做一层轻量语法体检：
   括号配平、分号、常见拼写错误。够用来抓初学者 90% 的问题。 */
export function 检查(源) {
  const 问题 = [];
  const 行 = 源.split('\n');

  // 括号配平
  const 栈 = [];
  const 对 = { ')': '(', ']': '[', '}': '{' };
  let 行号 = 1, 列 = 0;
  let 在串 = null, 在注释 = false;
  for (let i = 0; i < 源.length; i++) {
    const c = 源[i];
    if (c === '\n') { 行号++; 列 = 0; if (在串 !== '"') 在串 = null; continue; }
    列++;
    if (在注释) { if (c === '*' && 源[i + 1] === '/') { 在注释 = false; i++; } continue; }
    if (在串) {
      if (c === '\\') { i++; continue; }
      if (c === 在串) 在串 = null;
      continue;
    }
    if (c === '/' && 源[i + 1] === '/') { const j = 源.indexOf('\n', i); i = j < 0 ? 源.length : j - 1; continue; }
    if (c === '/' && 源[i + 1] === '*') { 在注释 = true; i++; continue; }
    if (c === '"' || c === "'") { 在串 = c; continue; }
    if (c === '(' || c === '[' || c === '{') 栈.push({ c, 行号, 列 });
    else if (c === ')' || c === ']' || c === '}') {
      const 顶 = 栈.pop();
      if (!顶) 问题.push({ 级别: '错误', 行号, 文: `多余的 ${c}` });
      else if (顶.c !== 对[c]) 问题.push({ 级别: '错误', 行号, 文: `${顶.c} 没有正确闭合（第 ${顶.行号} 行）` });
    }
  }
  for (const 剩 of 栈) 问题.push({ 级别: '错误', 行号: 剩.行号, 文: `${剩.c} 没有闭合` });
  if (在串) 问题.push({ 级别: '错误', 行号: 行.length, 文: '字符串没有闭合' });

  // 常见错误：用了 Python 写法
  行.forEach((t, i) => {
    const 净 = t.replace(/\/\/.*$/, '');
    if (/^\s*(如果|否则|对于|循环|切换)\b.*[^:{]\s*$/.test(净) && !/[;{]\s*$/.test(净) && !/^\s*(否则|默认)\s*$/.test(净)) {
      问题.push({ 级别: '提示', 行号: i + 1, 文: '语句末尾少分号（C++ 每条语句要以 ; 结束）' });
    }
    if (/^\s*(定义|函数)\s/.test(净)) {
      问题.push({ 级别: '错误', 行号: i + 1, 文: 'C++ 里没有 def/function 关键字，函数写法是「返回类型 名字(参数) { }」' });
    }
    if (/^\s*打印\s*\(/.test(净) && !/;/.test(净)) {
      问题.push({ 级别: '提示', 行号: i + 1, 文: '打印(...) 后面要有分号' });
    }
  });

  return 问题;
}

/* ---------------- 代码骨架 ---------------- */
export const 骨架 = {
  'android-cpp': `// Chinese++ · Android 原生应用
// 纯 C++ + NativeActivity：没有 WebView、没有 Java 业务层、没有脚本引擎。
// 装到手机上跑的就是这段代码编译出来的 ARM 机器码。
#包含 <安卓原生>
#包含 <安卓日志>
#包含 <图形接口>
#包含 <图形接口2>
#包含 <字符串库>
#包含 <数学库>

#定义 日志标签 "Chinese++"
#定义 日志(...) 安卓日志(4, 日志标签, __VA_ARGS__)

// 引擎状态：整个应用只有这一个全局对象
结构 引擎 {
    android_app* 应用;
    EGLDisplay 显示;
    EGLSurface 表面;
    EGLContext 上下文;
    整型 宽;
    整型 高;
    整型 帧;
    布尔 动画中;
};

// 初始化 EGL + OpenGL ES 3.0
静态 整型 初始化图形(结构 引擎* e) {
    e->显示 = 取显示(EGL_DEFAULT_DISPLAY);
    如果 (e->显示 == EGL_NO_DISPLAY) 返回 -1;
    如果 (!初始化显示(e->显示, 空指针, 空指针)) 返回 -1;

    常量 EGLint 属性[] = {
        EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
        EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
        EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8,
        EGL_DEPTH_SIZE, 16, EGL_NONE
    };
    EGLConfig 配置;
    EGLint 数量 = 0;
    如果 (!选择配置(e->显示, 属性, &配置, 1, &数量) || 数量 < 1) 返回 -1;

    EGLint 格式 = 0;
    取配置属性(e->显示, 配置, EGL_NATIVE_VISUAL_ID, &格式);
    设置窗口格式(e->应用->window, 0, 0, 格式);

    e->表面 = 创建表面(e->显示, 配置, e->应用->window, 空指针);
    如果 (e->表面 == EGL_NO_SURFACE) 返回 -1;

    常量 EGLint 上下文属性[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE };
    e->上下文 = 创建上下文(e->显示, 配置, EGL_NO_CONTEXT, 上下文属性);
    如果 (e->上下文 == EGL_NO_CONTEXT) 返回 -1;
    如果 (设为当前(e->显示, e->表面, e->表面, e->上下文) == EGL_FALSE) 返回 -1;

    查询表面(e->显示, e->表面, EGL_WIDTH, &e->宽);
    查询表面(e->显示, e->表面, EGL_HEIGHT, &e->高);
    视口(0, 0, e->宽, e->高);
    日志("图形就绪 %d x %d", e->宽, e->高);
    返回 0;
}

// 每帧画一次。这里画的是扫描线 + 呼吸背景，纯 GL 调用，不需要任何 UI 框架。
静态 空 绘制帧(结构 引擎* e) {
    如果 (e->显示 == EGL_NO_DISPLAY || e->表面 == EGL_NO_SURFACE) 返回;

    e->帧++;
    单精度 t = e->帧 * 0.016;
    单精度 呼吸 = 0.05 + 0.035 * 正弦f(t);

    // 背景：深绿，亮度随帧数呼吸
    清屏颜色(0.01, 呼吸, 0.04, 1.0);
    清屏(GL_COLOR_BUFFER_BIT);

    // 扫描线：每 6 像素一条，往下滚
    启用(GL_SCISSOR_TEST);
    整型 偏移 = (整型)(e->帧 * 1.5) % 6;
    对于 (整型 y = -偏移; y < e->高; y += 6) {
        清屏颜色(0.02, 0.55, 0.22, 1.0);
        裁剪(0, e->高 - y - 1, e->宽, 1);
        清屏(GL_COLOR_BUFFER_BIT);
    }
    禁用(GL_SCISSOR_TEST);

    交换缓冲(e->显示, e->表面);
}

// 生命周期与输入事件都从这里进来
静态 空 处理命令(struct android_app* 应用, 整型 命令) {
    结构 引擎* e = (结构 引擎*)应用->userData;
    切换 (命令) {
        情况 APP_CMD_INIT_WINDOW:
            如果 (应用->window != 空指针) {
                如果 (初始化图形(e) == 0) e->动画中 = 真;
            }
            跳出;
        情况 APP_CMD_TERM_WINDOW:
            e->动画中 = 假;
            跳出;
        情况 APP_CMD_GAINED_FOCUS:
            e->动画中 = 真;
            跳出;
        情况 APP_CMD_LOST_FOCUS:
            e->动画中 = 假;
            跳出;
    }
}

// 原生入口：Android 直接调它
空 安卓主函数(struct android_app* 应用) {
    结构 引擎 e;
    记忆设置(&e, 0, 尺寸(结构 引擎));
    e.应用 = 应用;
    应用->userData = &e;
    应用->onAppCmd = 处理命令;

    日志("Chinese++ 原生应用启动");

    对于 (;;) {
        整型 事件;
        struct android_poll_source* 源;
        循环 (循环轮询(e.动画中 ? 0 : -1, 空指针, &事件, (空**)&源) >= 0) {
            如果 (源 != 空指针) 源->process(应用, 源);
            如果 (应用->destroyRequested != 0) {
                日志("退出");
                返回;
            }
        }
        如果 (e.动画中) 绘制帧(&e);
    }
}
`,
  'linux-elf': `// Chinese++ · Linux 原生可执行文件（ELF）
#包含 <标准输入输出>
#包含 <标准库>
#包含 <字符串库>

静态 整型 求和(常量 整型* 数组, 整型 个数) {
    整型 合计 = 0;
    对于 (整型 i = 0; i < 个数; i++) {
        合计 += 数组[i];
    }
    返回 合计;
}

整型 主函数(整型 参数个数, 字符** 参数) {
    打印("Chinese++ 原生程序\\n");
    打印("参数个数: %d\\n", 参数个数);
    对于 (整型 i = 0; i < 参数个数; i++) {
        打印("  argv[%d] = %s\\n", i, 参数[i]);
    }

    整型 数据[] = {3, 7, 11, 19, 23};
    打印("求和 = %d\\n", 求和(数据, 5));
    返回 0;
}
`,
  'linux-so': `// Chinese++ · Linux 动态库（.so）
// 编译后可以被任何程序 dlopen 加载，也可以被 Python 的 ctypes 直接调
#包含 <标准输入输出>
#包含 <字符串库>
#包含 <整数类型>

// 导出符号必须带 外部 "C"，否则 C++ 会做名字修饰，别人找不到
外部 "C" {

// 加法：最简单的导出函数
长整型 相加(长整型 a, 长整型 b) {
    返回 a + b;
}

// 原地反转字符串
空 反转(字符* 文本) {
    整型 长 = 字符串长度(文本);
    对于 (整型 i = 0; i < 长 / 2; i++) {
        字符 临时 = 文本[i];
        文本[i] = 文本[长 - 1 - i];
        文本[长 - 1 - i] = 临时;
    }
}

// 返回库的版本号，方便调用方校验
常量 字符* 版本() {
    返回 "1.0.0";
}

}
`,
  'win-exe': `// Chinese++ · Windows 原生可执行文件（PE）
// Linux 上用 MinGW 交叉编译，Windows 上直接用 MSVC / MinGW
#包含 <标准输入输出>
#包含 <标准库>
#包含 <视窗>

整型 主函数(整型 参数个数, 字符** 参数) {
    // 先把控制台切到 UTF-8，否则中文会变乱码
    设置控制台编码(65001);

    打印("Chinese++ on Windows\\n");
    打印("进程参数: %d 个\\n", 参数个数);
    对于 (整型 i = 0; i < 参数个数; i++) {
        打印("  argv[%d] = %s\\n", i, 参数[i]);
    }

    // 简单算一下，证明这是真在跑的原生代码
    整型 合计 = 0;
    对于 (整型 i = 1; i <= 10; i++) 合计 += i * i;
    打印("1 到 10 的平方和 = %d\\n", 合计);

    打印("按回车退出...");
    读入("%*c");
    返回 0;
}
`,
  'console-c': `// Chinese++ · 纯控制台 C（跨平台，任何有 C 编译器的机器都能跑）
#包含 <标准输入输出>

整型 主函数() {
    整型 数 = 0;
    打印("请输入一个整数：");
    读入("%d", &数);

    整型 平方 = 数 * 数;
    打印("%d 的平方是 %d\\n", 数, 平方);

    如果 (平方 > 100) {
        打印("这个数挺大的\\n");
    } 否则 {
        打印("这个数不大\\n");
    }
    返回 0;
}
`,
  'kernel-module': `// Chinese++ · Linux 内核模块（.ko）
// 加载：sudo insmod hello.ko    卸载：sudo rmmod hello
#包含 <内核模块>
#包含 <内核设备>

静态 整型 加载时(空) {
    打印内核("Chinese++ 内核模块已加载\\n");
    返回 0;
}

静态 空 卸载时(空) {
    打印内核("Chinese++ 内核模块已卸载\\n");
}

模块初始化(加载时);\n模块卸载(卸载时);
模块许可("GPL");
`,
};

/* 工程类型元数据
   动作 = 打包按钮上的字（每种类型的产物不一样，按钮就该不一样）
   主文件 = 新建文件时的默认入口名，也是「运行」时优先当入口的文件 */
export const 工程类型 = [
  {
    key: 'android-cpp', 名: 'Android 原生应用', 短: 'APK',
    产物: 'app-debug.apk（可直装）', 工具链: 'NDK r26 + Gradle',
    说明: '纯 C++ NativeActivity，OpenGL ES 3.0 直接画界面。没有 WebView、没有 Java 业务层、没有脚本解释器——装机就是原生 ARM 代码。',
    入口: '安卓主函数', 能预览: false, 动作: '打包 APK', 产物动作: '打包 APK', 导出动作: '导出安卓工程', 后缀: ['.apk'], 云端: true, 主文件: 'main.cpp',
    打包说明: 'unzip 解开 → ./build.sh（需要 JDK 17 + SDK + NDK），或者 push 到 GitHub 让 Actions 出包',
  },
  {
    key: 'linux-elf', 名: 'Linux 可执行文件', 短: 'ELF',
    产物: 'app', 工具链: 'gcc / clang',
    说明: '标准 ELF 可执行文件，静态或动态链接都行。扔到任何 x86_64 / arm64 Linux 上直接跑。',
    入口: '主函数', 能预览: true, 动作: '编译 ELF', 产物动作: '编译出 ELF', 导出动作: '导出工程', 后缀: ['app'], 云端: true, 主文件: 'main.c',
    打包说明: 'unzip → make → ./app',
  },
  {
    key: 'linux-so', 名: 'Linux 动态库', 短: '.so',
    产物: 'libapp.so', 工具链: 'gcc -shared -fPIC',
    说明: '共享库，导出 C 符号。可以被 dlopen 加载，也可以被 Python ctypes 直接调用。',
    入口: '相加', 能预览: false, 动作: '打包 .so', 产物动作: '编译出 .so', 导出动作: '导出工程', 后缀: ['.so'], 云端: true, 主文件: 'main.cpp',
    打包说明: 'unzip → make（出 libapp.so）→ python3 test.py 验证导出符号',
  },
  {
    key: 'win-exe', 名: 'Windows 可执行文件', 短: 'EXE',
    产物: 'app.exe', 工具链: 'MinGW-w64 / MSVC',
    说明: 'PE 格式，双击就能跑。用 MinGW 可以在 Linux 上交叉编译出来。',
    入口: '主函数', 能预览: true, 动作: '打包 EXE', 产物动作: '编译出 EXE', 导出动作: '导出工程', 后缀: ['.exe'], 云端: true, 主文件: 'main.c',
    打包说明: 'unzip → make（Linux 上交叉编译）或双击 build.bat（Windows）',
  },
  {
    key: 'console-c', 名: '控制台程序', 短: 'C',
    产物: 'app', 工具链: '任意 C 编译器',
    说明: '最纯粹的 C，没有平台依赖。适合入门和算法练习。',
    入口: '主函数', 能预览: true, 动作: '编译程序', 产物动作: '编译出程序', 导出动作: '导出工程', 后缀: ['app'], 云端: true, 主文件: 'main.c',
    打包说明: 'unzip → make && ./app',
  },
  {
    key: 'kernel-module', 名: 'Linux 内核模块', 短: '.ko',
    产物: 'hello.ko', 工具链: '内核头文件 + kbuild',
    说明: '跑在内核态。insmod 加载，rmmod 卸载。写驱动、写文件系统、写调度器都从这里开始。',
    入口: '加载时', 能预览: false, 动作: '打包 .ko', 产物动作: '编译出 .ko', 导出动作: '导出工程', 后缀: ['.ko'], 云端: true, 主文件: 'hello.c',
    打包说明: 'unzip → make（需要 linux-headers）→ sudo insmod hello.ko',
  },
  {
    key: 'generic-cpp', 名: '通用 C++ 工程', 短: 'CMake',
    产物: 'build/app', 工具链: 'CMake + 任意编译器',
    说明: '不绑定平台的标准 C++ 工程：include/ 放头文件、src/ 放实现，CMake 自动收集源文件。想怎么写就怎么写。',
    入口: '主函数', 能预览: true, 动作: '打包工程', 产物动作: '编译出程序', 导出动作: '导出 CMake 工程', 后缀: ['app'], 云端: true, 主文件: 'main.cpp',
    打包说明: 'unzip → ./build.sh（cmake 配置 + 构建），产物在 build/app',
  },
  {
    key: 'custom', 名: '自定义工程', 短: 'ZIP',
    产物: '项目.zip', 工具链: '自己决定',
    说明: '文件结构完全自己定：随便建目录、随便放文件，打包时原样导出（只做中文关键字翻译）。构建方式你自己写。',
    入口: '自己定', 能预览: true, 动作: '导出 ZIP', 产物动作: '导出 ZIP', 导出动作: '导出 ZIP', 后缀: ['.zip'], 云端: false, 主文件: 'main.cpp',
    打包说明: 'unzip 后按自己的方式编译：gcc / g++ / make / cmake 都行',
  },
];
