/* Chinese++ Studio · 工作台
   一个项目 = 工程类型 + 多文件 + 构建配置。所有状态都在浏览器里，
   保存分三层（localStorage → sessionStorage → 内存），存档另存一份快照。

   模块分工：
   lang.js      中文关键字翻译 / 结构检查 / 骨架代码
   templates.js 官方模板（多文件）
   project.js   按类型生成能真编译的工程（Makefile / CMake / gradle）
   format.js    缩进格式化
   store.js     项目、存档、自定义模板的持久化
   run-worker.js 在 Worker 里跑解释器，可停止

   关于「真」：
   - 运行默认走 /sandbox/api/run，代码发到远端 gcc 14.1 真编译真执行；
     「解释器 · 离线」是兜底模式，只覆盖 C 子集，会明确标注。
   - 打包走 cloud.js：工程推到 GitHub，Actions 用真 NDK/gcc 编译，
     产物（.apk/.elf/.exe/.so/.ko）下载回来。浏览器里拼出来的永远是 zip，不是产物。 */

import { 翻译, 检查, 骨架, 工程类型, 关键字 } from './lang.js';
import { 生成工程, 打包ZIP, 规范化 } from './project.js';
import { 官方模板, 默认模板, 新项目 } from './templates.js';
import { 格式化 } from './format.js';
import { 云端构建, 读连接, 存连接, 清连接, 校验令牌 } from './cloud.js';
import { 提交官方, 跟踪官方, 取消官方 } from './official.js';
import * as 任务 from './tasks.js';
import * as 库 from './store.js';

const $ = (id) => document.getElementById(id);
const 主文件名表 = Object.fromEntries(工程类型.map((t) => [t.key, t.主文件]));

/* ---------------- 状态 ---------------- */
let 项目 = null;
let 编辑器 = null;
let 图标数据 = null;
let ABI选 = ['arm64-v8a'];
let 已保存文本 = '';
let 自动保存计时 = null;
let 运行器 = null;
let 运行中 = false;
let 运行中止 = null;
let 运行计时 = null;
let 模板页 = 'official';
let 存档页 = 'auto';

const 默认配置 = () => ({
  应用名: '我的原生应用', 包名: 'com.chineseplus.demo', 版本: '1.0.0',
  最小SDK: 24, 目标SDK: 34, ABI: ['arm64-v8a'], 签名: 'debug',
});

/* ---------------- 小工具 ---------------- */
function 提示(t, 毫秒 = 1900) {
  const el = $('toast');
  el.textContent = t;
  el.classList.add('on');
  clearTimeout(提示._t);
  提示._t = setTimeout(() => el.classList.remove('on'), 毫秒);
}

function 转义(s) {
  return String(s == null ? '' : s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
}

function 类型信息() {
  return 工程类型.find((t) => t.key === 项目.类型) || 工程类型[0];
}

function 当前文件() {
  return 项目.文件.find((f) => f.名 === 项目.当前) || 项目.文件[0] || null;
}

function 是源码(名) {
  return /\.(c|cc|cpp|cxx|h|hpp|hh|hxx)$/i.test(名);
}

function 合法文件名(名) {
  if (!名) return '文件名不能为空';
  if (/\s/.test(名)) return '文件名里不能有空格';
  if (/[\\:*?"<>|]/.test(名)) return '文件名里不能有 \\ : * ? " < > |';
  if (名.startsWith('/') || 名.endsWith('/')) return '不能以 / 开头或结尾';
  if (名.split('/').some((x) => x === '' || x === '.' || x === '..')) return '路径里不能有空段、. 或 ..';
  return '';
}

function 唯一名(基础) {
  if (!项目.文件.some((f) => f.名 === 基础)) return 基础;
  const 点 = 基础.lastIndexOf('.');
  const 头 = 点 < 0 ? 基础 : 基础.slice(0, 点);
  const 尾 = 点 < 0 ? '' : 基础.slice(点);
  for (let i = 2; i < 999; i++) {
    const 试 = `${头}${i}${尾}`;
    if (!项目.文件.some((f) => f.名 === 试)) return 试;
  }
  return 基础 + Date.now();
}

/* ---------------- 编辑器 ---------------- */
function 初始化编辑器() {
  const 文件 = 当前文件();
  编辑器 = CodeMirror($('editor'), {
    value: 文件 ? 文件.代码 : '',
    mode: 'text/x-c++src',
    lineNumbers: true,
    indentUnit: 4,
    tabSize: 4,
    indentWithTabs: false,
    lineWrapping: false,
    styleActiveLine: true,
    matchBrackets: true,
    autoCloseBrackets: true,
    foldGutter: true,
    gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
    extraKeys: {
      'Ctrl-Enter': () => 运行程序(),
      'Cmd-Enter': () => 运行程序(),
      'Ctrl-/': 'toggleComment',
      'Cmd-/': 'toggleComment',
      'Ctrl-F': 'findPersistent',
      'Cmd-F': 'findPersistent',
      'Shift-Ctrl-F': 'replace',
      'Ctrl-Space': (cm) => cm.showHint({ hint: CodeMirror.hint.anyword, completeSingle: false }),
      'Alt-H': () => window.open('/studio/docs/#cxx', '_blank'),
      Tab: (cm) => cm.replaceSelection('    ', 'end'),
    },
  });
  编辑器.on('change', () => {
    const f = 当前文件();
    if (f) f.代码 = 编辑器.getValue();
    标记未保存();
  });
}

function 打开文件(名, 滚动到顶 = true) {
  const f = 项目.文件.find((x) => x.名 === 名);
  if (!f) return;
  项目.当前 = 名;
  if (编辑器) {
    编辑器.setValue(f.代码);
    编辑器.clearHistory();
    if (滚动到顶) 编辑器.scrollTo(0, 0);
  }
  渲染文件树();
  渲染标签();
}

/* ---------------- 文件树 ---------------- */
function 建树() {
  const 根 = { 目录: new Map(), 文件: [] };
  for (const 目 of 项目.目录 || []) {
    const 段 = 目.split('/').filter(Boolean);
    let 节 = 根;
    for (const s of 段) {
      if (!节.目录.has(s)) 节.目录.set(s, { 目录: new Map(), 文件: [] });
      节 = 节.目录.get(s);
    }
  }
  for (const f of 项目.文件) {
    const 段 = f.名.split('/');
    let 节 = 根;
    for (let i = 0; i < 段.length - 1; i++) {
      if (!节.目录.has(段[i])) 节.目录.set(段[i], { 目录: new Map(), 文件: [] });
      节 = 节.目录.get(段[i]);
    }
    节.文件.push(f);
  }
  return 根;
}

const 文件图标 = (名) => {
  if (/\.(h|hpp|hh|hxx)$/i.test(名)) return 'H';
  if (/\.(c|cpp|cc|cxx)$/i.test(名)) return 'C';
  if (/\.(md|txt)$/i.test(名)) return 'T';
  return '·';
};

function 渲染文件树() {
  const 宿主 = $('tree');
  if (!宿主) return;
  宿主.innerHTML = '';

  const 画节点 = (节, 前缀) => {
    for (const [名, 子] of [...节.目录.entries()].sort((a, b) => a[0].localeCompare(b[0], 'zh'))) {
      const 行 = document.createElement('div');
      行.className = 'dir';
      行.innerHTML = `<span class="di">🗀</span><span>${转义(名)}</span>`;
      行.dataset.dir = 前缀 + 名;
      行.title = '双击删除这个文件夹（连同里面的文件）';
      行.ondblclick = () => 删除目录(前缀 + 名);
      宿主.appendChild(行);
      画节点(子, 前缀 + 名 + '/');
    }
    for (const f of [...节.文件].sort((a, b) => a.名.localeCompare(b.名, 'zh'))) {
      const 行 = document.createElement('div');
      行.className = 'file' + (f.名 === 项目.当前 ? ' on' : '');
      行.dataset.file = f.名;
      行.innerHTML = `<span class="dot">${文件图标(f.名)}</span><span class="nm">${转义(f.名.split('/').pop())}</span>`;
      行.title = f.名 + '（双击改名，右键删除）';
      行.onclick = () => 打开文件(f.名);
      行.ondblclick = () => 重命名文件(f.名);
      行.oncontextmenu = (e) => { e.preventDefault(); 删除文件(f.名); };
      // 手机没有右键：长按 600ms 当右键
      let 长按 = null;
      行.ontouchstart = () => { 长按 = setTimeout(() => { 长按 = null; 删除文件(f.名); }, 600); };
      行.ontouchend = 行.ontouchmove = () => { if (长按) { clearTimeout(长按); 长按 = null; } };
      宿主.appendChild(行);
    }
  };

  画节点(建树(), '');
  if (!项目.文件.length) 宿主.innerHTML = '<p class="faint">还没有文件，点右上角 ＋ 新建。</p>';
}

function 渲染标签() {
  const 宿主 = $('tabs');
  if (!宿主) return;
  宿主.innerHTML = '';
  for (const f of 项目.文件) {
    const 页 = document.createElement('button');
    页.className = 'tab' + (f.名 === 项目.当前 ? ' active' : '');
    页.textContent = f.名.split('/').pop();
    页.title = f.名;
    if (项目.文件.length > 1) {
      const x = document.createElement('span');
      x.className = 'x';
      x.textContent = '×';
      x.title = '删除这个文件';
      x.onclick = (e) => { e.stopPropagation(); 删除文件(f.名); };
      页.appendChild(x);
    }
    页.onclick = () => 打开文件(f.名);
    宿主.appendChild(页);
  }
}

function 新建文件() {
  const 主 = 类型信息().主文件 || 'main.cpp';
  const 扩 = (主.match(/\.[^.]+$/) || ['.cpp'])[0];
  // 主文件已存在时，建议叫「工具.c」这种，而不是 main2.c
  const 建议 = 项目.文件.some((f) => f.名 === 主) ? '工具' + 扩 : 主;
  let 名 = prompt('新文件名（路径里带 / 就是子目录，例如 src/算法.cpp）', 唯一名(建议));
  if (!名) return;
  名 = 名.trim().replace(/^\/+/, '');
  const 错 = 合法文件名(名);
  if (错) { 提示(错); return; }
  if (项目.文件.some((f) => f.名 === 名)) { 提示('已经有同名文件了'); return; }
  项目.文件.push({ 名, 代码: `// ${名}\n` });
  项目.当前 = 名;
  打开文件(名);
  标记未保存();
  提示('已新建 ' + 名);
}

function 新建目录() {
  let 名 = prompt('新文件夹（可以写多级，例如 src/算法）', 'src');
  if (!名) return;
  名 = 名.trim().replace(/^\/+|\/+$/g, '');
  const 错 = 合法文件名(名);
  if (错) { 提示(错); return; }
  项目.目录 = [...new Set([...(项目.目录 || []), 名])];
  渲染文件树();
  标记未保存();
  提示('已新建文件夹 ' + 名);
}

function 重命名文件(名) {
  const 新 = prompt('重命名（可以顺便移动位置，例如 src/新名字.cpp）', 名);
  if (!新 || 新 === 名) return;
  const 净 = 新.trim().replace(/^\/+/, '');
  const 错 = 合法文件名(净);
  if (错) { 提示(错); return; }
  if (项目.文件.some((f) => f.名 === 净)) { 提示('已经有同名文件了'); return; }
  const f = 项目.文件.find((x) => x.名 === 名);
  if (!f) return;
  f.名 = 净;
  if (项目.当前 === 名) 项目.当前 = 净;
  渲染文件树();
  渲染标签();
  标记未保存();
  提示('已重命名为 ' + 净);
}

function 删除文件(名) {
  if (项目.文件.length <= 1) { 提示('至少要留一个文件'); return; }
  if (!confirm(`删除 ${名}？这一步不可撤销（存档里还有旧版本）。`)) return;
  项目.文件 = 项目.文件.filter((f) => f.名 !== 名);
  if (项目.当前 === 名) 项目.当前 = 项目.文件[0].名;
  打开文件(项目.当前);
  标记未保存();
  提示('已删除 ' + 名);
}

function 删除目录(目) {
  const 内含 = 项目.文件.filter((f) => f.名.startsWith(目 + '/'));
  if (!内含.length) {
    项目.目录 = (项目.目录 || []).filter((d) => d !== 目 && !d.startsWith(目 + '/'));
    渲染文件树();
    标记未保存();
    return;
  }
  if (内含.length >= 项目.文件.length) { 提示('不能删掉全部文件'); return; }
  if (!confirm(`删除文件夹 ${目} 和里面的 ${内含.length} 个文件？`)) return;
  项目.文件 = 项目.文件.filter((f) => !f.名.startsWith(目 + '/'));
  项目.目录 = (项目.目录 || []).filter((d) => d !== 目 && !d.startsWith(目 + '/'));
  if (!项目.文件.some((f) => f.名 === 项目.当前)) 项目.当前 = 项目.文件[0].名;
  打开文件(项目.当前);
  标记未保存();
}

function 上传文件() {
  const 输入 = document.createElement('input');
  输入.type = 'file';
  输入.multiple = true;
  输入.accept = '.c,.cc,.cpp,.cxx,.h,.hpp,.hh,.txt,.md,.json,.cmake,.xml,.gradle';
  输入.onchange = async () => {
    let 加 = 0;
    for (const f of 输入.files) {
      const 文本 = await f.text();
      if (文本.includes('\u0000')) { 提示(f.name + ' 看起来是二进制文件，跳过了'); continue; }
      项目.文件.push({ 名: 唯一名(f.name), 代码: 文本 });
      加++;
    }
    if (加) {
      打开文件(项目.文件[项目.文件.length - 1].名);
      标记未保存();
      提示(`已导入 ${加} 个文件`);
    }
  };
  输入.click();
}

/* ---------------- 工程类型 ---------------- */
function 渲染类型() {
  const 框 = $('types');
  框.innerHTML = 工程类型.map((t) => `
    <div class="type ${t.key === 项目.类型 ? 'on' : ''}" data-k="${t.key}">
      <div><b>${t.名}</b></div>
      <span class="badge">${t.短}</span>
    </div>`).join('');
  框.querySelectorAll('.type').forEach((el) => {
    el.onclick = () => 切换类型(el.dataset.k);
  });
}

function 切换类型(k) {
  if (k === 项目.类型) return;
  const 旧 = 类型信息();
  const 改过 = 项目.文件.some((f) => f.代码.trim() && !是默认模板内容(f));
  if (改过 && !confirm(`切换到「${工程类型.find((t) => t.key === k).名}」会载入该类型的模板，当前工程会先存一份存档。继续？`)) return;

  保存('manual');                       // 先落一份存档，切错了能找回
  const 配置 = { ...项目.配置 };
  项目 = 新项目(k, 配置);
  项目.目录 = [];
  已保存文本 = '';
  渲染类型();
  渲染文件树();
  渲染标签();
  同步类型信息();
  打开文件(项目.当前);
  保存('manual');
  提示(`已切换到${类型信息().名}，产物是 ${类型信息().产物}`);
}

function 是默认模板内容(f) {
  const 模 = 默认模板(项目.类型);
  const 同 = 模.文件.find((x) => x.名 === f.名);
  return 同 ? 同.代码.trim() === f.代码.trim() : false;
}

function 同步类型信息() {
  const t = 类型信息();
  $('chipType').textContent = t.名;
  $('typeName').textContent = t.名;
  $('typeDesc').textContent = t.说明;
  $('typeOut').textContent = t.产物;
  $('typeTool').textContent = t.工具链;
  $('typeEntry').textContent = t.入口;
  $('typeFiles').textContent = `${项目.文件.length} 个`;
  $('btnBuild').textContent = t.产物动作;
  $('btnBuild2').textContent = t.产物动作;
  $('btnPkg').textContent = t.导出动作;
  $('btnPkg2').textContent = t.导出动作;
  // 自定义工程没有可编译的目标，只剩「导出」这一个动作
  const 双按钮 = !!t.云端;
  $('btnPkg').style.display = 双按钮 ? '' : 'none';
  $('btnPkg2').style.display = 双按钮 ? '' : 'none';
  $('buildHint').textContent = t.打包说明 || '';
  $('typeHint').textContent = t.能预览
    ? '「运行」把代码发到远端 gcc 真编译真执行；「' + t.产物动作 + '」由云端真工具链产出 ' + t.产物 + '；「' + t.导出动作 + '」只给源码包。'
    : '这个类型浏览器里跑不了（需要设备或内核环境）。点「' + t.产物动作 + '」由云端真工具链产出 ' + t.产物 + '，或「' + t.导出动作 + '」拿源码自己构建。';

  document.querySelectorAll('.only-android').forEach((el) => {
    el.style.display = 项目.类型 === 'android-cpp' ? '' : 'none';
  });

  const 常用 = ['整型', '浮点', '字符', '布尔', '空', '返回', '如果', '否则', '循环', '对于',
    '跳出', '继续', '结构', '类', '公有', '私有', '常量', '静态', '打印', '读入', '真', '假'];
  $('kwList').innerHTML = 常用.map((k) => `<span>${k} → ${关键字[k] || 'printf'}</span>`).join('');
}

/* ---------------- 配置 ---------------- */
const ABI列表 = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86'];

function 渲染ABI() {
  $('abis').innerHTML = ABI列表.map((a) => `<span class="abi ${ABI选.includes(a) ? 'on' : ''}" data-a="${a}">${a}</span>`).join('');
  $('abis').querySelectorAll('.abi').forEach((el) => {
    el.onclick = () => {
      const a = el.dataset.a;
      if (ABI选.includes(a)) {
        if (ABI选.length === 1) return 提示('至少留一个 ABI');
        ABI选 = ABI选.filter((x) => x !== a);
      } else ABI选.push(a);
      项目.配置.ABI = ABI选;
      渲染ABI();
      标记未保存();
    };
  });
}

function 配置表单同步(回填 = false) {
  const c = 项目.配置;
  const 键 = [['appName', '应用名'], ['pkgName', '包名'], ['appVer', '版本'], ['minSdk', '最小SDK'], ['targetSdk', '目标SDK']];
  for (const [id, k] of 键) {
    const el = $(id);
    if (回填) el.value = c[k] != null ? c[k] : '';
    el.oninput = () => {
      项目.配置[k] = el.type === 'number' ? Number(el.value) || 0 : el.value;
      标记未保存();
    };
  }
  ABI选 = Array.isArray(c.ABI) && c.ABI.length ? c.ABI : ['arm64-v8a'];
  $('signMode').value = c.签名 || 'debug';
  $('signMode').onchange = () => {
    项目.配置.签名 = $('signMode').value;
    const own = $('signMode').value === 'own';
    $('signBox').style.display = own ? '' : 'none';
    $('signHint').textContent = own
      ? 'keystore 和密码只存在这台浏览器；打包时会写进工程的 app/release.jks + signing.properties，随代码进私有仓库（官方令牌模式会经过本站服务器，构建完删分支）。'
      : 'debug 签名能直接装到手机，但上架必须换成自己的 keystore。';
    if (own) {
      const 签 = 读签名();
      $('signAlias').value = 签 ? 签.别名 || '' : '';
      $('signStorePass').value = 签 ? 签.存储密码 || '' : '';
      $('signKeyPass').value = 签 ? 签.密钥密码 || '' : '';
      刷新签名状态();
    }
    标记未保存();
  };
  $('signMode').onchange();
}

/* ---------------- 保存 / 存档 ---------------- */
function 标记未保存() {
  const tip = $('saveTip');
  if (tip) { tip.textContent = '编辑中…'; tip.className = 'faint dirty'; }
  clearTimeout(自动保存计时);
  自动保存计时 = setTimeout(() => 保存('auto'), 1000);
}

function 保存(mode = 'auto') {
  const 文本 = JSON.stringify(项目);
  if (文本 === 已保存文本) {
    保存提示(mode);
    return;
  }
  const 层 = 库.存项目(项目);
  已保存文本 = 文本;
  保存提示(mode, 层);
  // 存档表是和中文 Python Studio 共用的，用 cxx- 前缀区分，互不干扰
  库.记存档(mode === 'manual' ? 'cxx-manual' : 'cxx-auto', 项目, 标题());
}

function 标题() {
  const f = 当前文件();
  const 基 = f ? f.名.split('/').pop().replace(/\.[^.]+$/, '') : '未命名';
  const c = 项目.配置 || {};
  return (c.应用名 && c.应用名.trim()) ? `${c.应用名.trim()} · ${基}` : 基;
}

function 保存提示(mode, 层) {
  const tip = $('saveTip');
  if (!tip) return;
  const 时间 = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  tip.textContent = `${mode === 'manual' ? '已保存' : '已自动保存'} ${时间}`;
  tip.className = 'faint saved' + (层 && 层 !== 'localStorage' ? ' fallback' : '');
  tip.title = !层 || 层 === 'localStorage'
    ? '保存到本地持久化存储（localStorage）'
    : 层 === 'sessionStorage'
      ? '本地持久化存储不可用，已降级到会话缓存'
      : '本地存储都不可用，暂存在内存（刷新会丢）';
}

/* ---------------- 输出 ---------------- */
function 写(文本, 类 = '') {
  const 框 = $('out');
  const 行 = document.createElement('span');
  if (类) 行.className = 类;
  行.textContent = 文本.endsWith('\n') ? 文本 : 文本 + '\n';
  框.appendChild(行);
  框.scrollTop = 框.scrollHeight;
}
function 清屏() { $('out').textContent = ''; }

/* ---------------- 运行 ---------------- */
/** 多文件 → 一个编译单元：头文件在前，带入口函数的放最后。
    浏览器里的解释器一次只能吃一段源码，这么拼等价于「unity build」。 */
function 合成源() {
  const 头 = 项目.文件.filter((f) => /\.(h|hpp|hh|hxx)$/i.test(f.名));
  const 源 = 项目.文件.filter((f) => /\.(c|cc|cpp|cxx)$/i.test(f.名));
  if (!源.length) return 头.map((f) => f.代码).join('\n\n');
  const 入口 = 源.filter((f) => /主函数|安卓主函数/.test(f.代码));
  const 其它 = 源.filter((f) => !入口.includes(f));
  // 头文件永远排最前：单文件工程也可能 #包含 自己的 .h，不能因为「只有一个 .c」就丢掉
  return [...头, ...其它, ...入口].map((f) => f.代码).join('\n\n');
}

/** 合成之后，工程自己的头文件内容已经在同一个编译单元里了，
    再把 #include "util.h" 留着，远端编译时找不到文件会直接 fatal error。
    只删引号形式的（工程内头文件），尖括号的系统头原样保留。 */
function 去掉本地包含(代码) {
  return 代码.replace(/^[ \t]*#[ \t]*include[ \t]*"[^"\n]*"[^\n]*\n?/gm, '');
}

/** 工程里有没有 C++ 源文件：决定发到远端时用 gcc 还是 g++。 */
function 主语言() {
  const 源 = 项目.文件.filter((f) => /\.(c|cc|cpp|cxx)$/i.test(f.名));
  return 源.some((f) => /\.(cpp|cc|cxx)$/i.test(f.名)) ? 'cpp' : 'c';
}

async function 运行程序() {
  if (运行中) { 提示('还在跑，先点停止'); return; }
  const t = 类型信息();
  const 源 = 合成源();
  清屏();
  const 文件数 = 项目.文件.filter((f) => 是源码(f.名)).length;

  if (!源.trim()) {
    写('当前工程没有源码文件。', 'warn');
    return;
  }
  if (!t.能预览) {
    写(`这个类型需要真设备/内核，浏览器里没有对应的运行环境。`, 'warn');
    写('可以：', 'dim');
    写('  1. 「翻译」确认中文关键字都换成了标准 C/C++', 'dim');
    写(`  2. 「${t.产物动作}」拿真产物，或「${t.导出动作}」自己本地构建`, 'dim');
    return;
  }

  const { 代码: 译后, 替换数 } = 翻译(源);
  const 代码 = 去掉本地包含(译后);
  const 输入 = $('stdin').value.split('\n');
  while (输入.length && 输入[输入.length - 1] === '') 输入.pop();

  写(`$ cxx run --type ${项目.类型}   （${文件数} 个源文件合成一个编译单元）`, 'dim');
  写(`  翻译 ${替换数} 处中文关键字 · 输入 ${输入.length} 行`, 'dim');

  // 先做一遍括号体检：真编译器也会报，但这里给的中文提示更快
  const 问题 = 检查(源);
  const 错误 = 问题.filter((x) => x.级别 === '错误');
  if (错误.length) {
    for (const p of 错误.slice(0, 6)) 写(`  ✗ 第 ${p.行号} 行：${p.文}`, 'err');
    if (错误.length > 6) 写(`  …还有 ${错误.length - 6} 条`, 'err');
    写('  先修掉这些再运行；也可以点「检查」看完整清单。', 'dim');
    return;
  }

  if ($('runMode').value === 'local') { 本地运行(代码, 输入); return; }
  await 远端编译(代码, 输入);
}

/* ---- 真编译：代码发到远端 gcc，编译 + 执行都是真的 ---- */
async function 远端编译(代码, 输入) {
  const 语言 = 主语言();
  运行中 = true;
  $('btnRun').disabled = true;
  $('btnStop').disabled = false;
  运行中止 = new AbortController();
  写(`  提交到远端编译器（${语言 === 'cpp' ? 'GCC 14.1 · C++23' : 'GCC 14.1 · C11'}）…`, 'dim');

  const 起 = performance.now();
  let d;
  try {
    const r = await fetch('/sandbox/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 语言, code: 代码, stdin: 输入.join('\n') }),
      signal: 运行中止.signal,
    });
    d = await r.json();
  } catch (e) {
    if (e.name === 'AbortError') { 写('\n[已停止]', 'warn'); 运行结束(); return; }
    写(`\n✗ 连不上远端编译器：${e.message}`, 'err');
    写('  没有网络时把右上角切换成「解释器 · 离线」，能在本地跑 C 子集。', 'dim');
    运行结束();
    return;
  }

  if (!d || d.ok === false && !d.compile && !d.stdout && !d.stderr && d.message) {
    写(`\n✗ ${d.message}`, 'err');
    运行结束();
    return;
  }

  const 耗时 = ((performance.now() - 起) / 1000).toFixed(1);

  if (d.compile && String(d.compile).trim()) {
    写('\n✗ 编译失败 —— 下面是 gcc 的原始诊断：', 'err');
    写(String(d.compile).trimEnd(), 'err');
    写('\n  行号对应「翻译」里那份标准 C 代码；改中文源码再运行即可。', 'dim');
    运行结束();
    return;
  }

  if (d.stdout) 写(String(d.stdout).replace(/\n$/, ''));
  if (d.stderr && String(d.stderr).trim()) {
    写('\n[stderr]', 'warn');
    写(String(d.stderr).trimEnd(), 'warn');
  }
  if (d.ok) {
    const 内存 = d.memory ? ` · 内存 ${(d.memory / 1024).toFixed(1)} MB` : '';
    写(`\n[真编译执行完成] 退出码 0 · 编译+运行 ${d.time ?? 耗时}s${内存}`, 'ok');
  } else {
    写(`\n[运行失败] ${d.status || '异常'}${d.message ? '：' + d.message : ''}`, 'err');
  }
  运行结束();
}

/* ---- 兜底：离线解释器，只覆盖 C 子集 ---- */
function 本地运行(代码, 输入) {
  写('  ⚠ 离线解释器：只覆盖 C 子集（无指针/模板/继承），结果以真编译为准', 'warn');
  运行中 = true;
  $('btnRun').disabled = true;
  $('btnStop').disabled = false;

  try {
    运行器 = new Worker('/static/cxx/run-worker.js', { type: 'module' });
  } catch (e) {
    写('✗ 启动运行线程失败：' + e.message, 'err');
    运行结束();
    return;
  }

  运行器.onmessage = (事件) => {
    const d = 事件.data || {};
    if (d.类 === 'out') { 写(d.文); return; }
    if (d.类 !== 'done') return;
    const r = d.结果 || {};
    if (r.ok) {
      写(`\n[进程退出，返回 ${r.返回}，执行 ${r.步数} 步]`, 'ok');
    } else {
      写(`\n[运行错误] ${r.错误}`, 'err');
      if (r.行) 写(`  第 ${r.行} 行`, 'err');
      写('提示：解释器只覆盖 C 子集（指针、模板、类继承不支持）。', 'dim');
      写('      把运行方式切回「真编译」，这些都能跑。', 'dim');
    }
    运行结束();
  };
  运行器.onerror = (e) => {
    写('\n[运行线程出错] ' + (e.message || '未知错误'), 'err');
    运行结束();
  };

  运行器.postMessage({ 命令: '跑', 源: 代码, 输入, 步数上限: 3000000 });
  运行计时 = setTimeout(() => {
    if (!运行中) return;
    写('\n[超时] 跑太久（8 秒），已终止。检查一下是不是死循环。', 'warn');
    停止运行();
  }, 8000);
}

function 运行结束() {
  运行中 = false;
  $('btnRun').disabled = false;
  $('btnStop').disabled = true;
  clearTimeout(运行计时);
  if (运行器) { 运行器.terminate(); 运行器 = null; }
  if (运行中止) { try { 运行中止.abort(); } catch { /* 已结束 */ } 运行中止 = null; }
}

function 停止运行() {
  if (!运行中) return;
  运行结束();
  写('\n[已停止]', 'warn');
  提示('已停止');
}

/* ---------------- 检查 ---------------- */
function 检查语法() {
  const 源 = 合成源();
  清屏();
  const 问题 = 检查(源);
  const { 替换数 } = 翻译(源);
  写(`$ cxx check   （${源.split('\n').length} 行，翻译 ${替换数} 处）`, 'dim');
  if (!问题.length) {
    写('\n✓ 括号配平，没有发现明显问题', 'ok');
    写('  （浏览器里只做轻量体检，真正的类型检查在编译时）', 'dim');
    return;
  }
  for (const p of 问题) {
    写(`\n${p.级别 === '错误' ? '✗' : '!'} 第 ${p.行号} 行：${p.文}`, p.级别 === '错误' ? 'err' : 'warn');
  }
  const 错 = 问题.filter((p) => p.级别 === '错误').length;
  写(`\n共 ${问题.length} 条（${错} 个错误）`, 错 ? 'err' : 'warn');
}

/* ---------------- 复制 / 格式化 / 翻译 ---------------- */
async function 复制文本(文本) {
  if (!文本) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(文本);
      return true;
    }
  } catch (e) {}
  try {
    const 临时 = document.createElement('textarea');
    临时.value = 文本;
    临时.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(临时);
    临时.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(临时);
    return ok;
  } catch (e) { return false; }
}

async function 复制全部() {
  const 有内容 = 项目.文件.filter((f) => (f.代码 || '').trim());
  if (!有内容.length) { 提示('工程里没有代码'); return; }
  const 段 = 有内容.map((f) => `/* ===== ${f.名} ===== */\n${f.代码}`).join('\n\n');
  const ok = await 复制文本(段);
  提示(ok ? `已复制 ${有内容.length} 个文件的全部代码` : '复制失败');
}

/** 清空所有代码：先存一份手动存档再清，防止手滑。文件和目录结构保留。 */
function 清空所有代码() {
  const 有内容 = 项目.文件.filter((f) => (f.代码 || '').trim());
  if (!有内容.length) { 提示('代码已经是空的了'); return; }
  if (!confirm(`清空 ${有内容.length} 个文件的代码？\n会先存一份「手动存档」，随时能恢复。`)) return;

  // 只存一次存档：存的是清空「之前」的内容。
  // 清空后再存一次的话，列表第一条会变成空工程，用户点恢复就恢复了个寂寞。
  保存('manual');
  const 备份 = 有内容.length;
  for (const f of 项目.文件) f.代码 = '';
  const 当前 = 项目.文件.find((f) => f.名 === 项目.当前) || 项目.文件[0];
  if (当前) 编辑器.setValue('');
  库.存项目(项目);
  已保存文本 = JSON.stringify(项目);
  保存提示('auto', 'localStorage');
  渲染文件树();
  渲染标签();
  标记未保存();
  清屏();
  写(`已清空 ${备份} 个文件的代码`, 'ok');
  写('  文件和目录结构都保留着，接着写就行。', 'dim');
  写('  想找回刚才的内容：「🗂 存档」→「手动保存」→ 恢复。', 'dim');
  提示('已清空，原内容在存档里');
}

async function 复制代码() {
  const f = 当前文件();
  if (!f || !f.代码.trim()) { 提示('当前文件是空的'); return; }
  const ok = await 复制文本(f.代码);
  提示(ok ? `已复制 ${f.名}（${f.代码.split('\n').length} 行）` : '复制失败：浏览器不允许访问剪贴板');
}

function 格式化代码() {
  const f = 当前文件();
  if (!f) return;
  const 前 = f.代码;
  const 后 = 格式化(前);
  if (后 === 前) { 提示('已经是整齐的了'); return; }
  编辑器.setValue(后);
  f.代码 = 后;
  标记未保存();
  提示('已格式化：缩进按花括号层级重排，字符串和注释没动');
}

function 看翻译() {
  const 源码们 = 项目.文件.filter((f) => 是源码(f.名));
  if (!源码们.length) { 提示('没有源码文件可翻译'); return; }
  const 段 = [];
  let 总 = 0;
  for (const f of 源码们) {
    const r = 翻译(f.代码 || '');
    总 += r.替换数;
    段.push(`// ========== ${f.名}（替换 ${r.替换数} 处）==========\n${r.代码}`);
  }
  $('transMeta').textContent = `${源码们.length} 个文件 · 共替换 ${总} 处中文关键字`;
  $('transCode').textContent = 段.join('\n\n');
  $('transMask').style.display = 'flex';
  $('copyTrans').onclick = async () => {
    const ok = await 复制文本(段.join('\n\n'));
    提示(ok ? '已复制翻译后的代码' : '复制失败');
  };
}

/* ---------------- 构建配置 / 包名 ---------------- */
function 构建配置() {
  const 基础 = { ...项目.配置, ABI: ABI选, 作者: 'Chinese++ Studio' };
  if (项目.类型 === 'android-cpp' && 项目.配置.签名 === 'own') {
    const 签 = 读签名();
    if (签 && 签.别名) {
      const 原始 = atob(签.b64);
      const 字节 = new Uint8Array(原始.length);
      for (let i = 0; i < 原始.length; i++) 字节[i] = 原始.charCodeAt(i);
      基础.签名 = {
        名: 签.名 || 'release.jks',
        字节,
        别名: 签.别名,
        存储密码: 签.存储密码 || '',
        密钥密码: 签.密钥密码 || 签.存储密码 || '',
      };
    }
  }
  return 基础;
}

function 包名可用() {
  if (项目.类型 !== 'android-cpp') return true;
  const 规 = 规范化(构建配置());
  if (/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(规.包名)) return true;
  清屏();
  写(`✗ 包名 "${规.包名}" 不合法`, 'err');
  写('  规则：全小写字母/数字/下划线，至少两段，每段以字母开头', 'dim');
  写('  例子：com.example.app、cn.mydomain.tool', 'dim');
  提示('包名不合法，改一下再打包');
  return false;
}

/** 仓库名：同一个应用反复打包会复用同一个仓库，只覆盖内容，不会堆一堆仓库。 */
function 仓库名() {
  const 名 = (项目.配置.应用名 || 'app')
    .toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'app';
  return `cxx-${名}`;
}

/* ---------------- 自定义签名（只存本机浏览器） ----------------
   keystore 和密码都留在 localStorage，不传服务器。
   打包时它们会被写进工程的 app/release.jks 与 signing.properties，
   所以：官方令牌模式下会经过本站服务器、进官方私有仓库（构建完删分支）；
   用自己的令牌则进你自己的私有仓库。介意就用 debug 签名。 */
const 签名键 = 'cxx.sign.v1';

function 读签名() {
  try {
    const o = JSON.parse(localStorage.getItem(签名键) || 'null');
    return o && o.b64 ? o : null;
  } catch { return null; }
}

function 存签名(o) {
  try { localStorage.setItem(签名键, JSON.stringify(o)); } catch (e) { 提示('签名太大，存不进浏览器'); }
}

function 清签名() {
  try { localStorage.removeItem(签名键); } catch (e) {}
}

function 刷新签名状态() {
  const 签 = 读签名();
  const 框 = $('signState');
  if (!框) return;
  if (签) {
    框.innerHTML = `已载入 <b>${转义(签.名)}</b>（${(签.b64.length * 0.75 / 1024).toFixed(1)} KB）`
      + (签.别名 ? `，别名 <b>${转义(签.别名)}</b>` : '，还没填别名');
  } else {
    框.textContent = '还没选 keystore。没有它就只能用 debug 签名。';
  }
}

/** 默认图标是启动时异步画的，第一次导出时可能还没画完，这里补一次。 */
async function 确保图标() {
  if (图标数据) return 图标数据;
  try { 图标数据 = await 生成默认图标(); } catch { 图标数据 = null; }
  return 图标数据;
}

/* ---------------- 导出源码工程（ZIP） ----------------
   这个按钮只做一件事：把工程导出成源码包。它不是产物，
   产物必须由真编译器产出，走下面的「打包」。 */
async function 导出工程() {
  const t = 类型信息();
  if (!包名可用()) return;
  const 配置 = 构建配置();

  $('btnPkg').disabled = true;
  $('btnPkg2').disabled = true;
  const 原文 = $('btnPkg').textContent;
  $('btnPkg').textContent = '导出中…';
  try {
    await 确保图标();
    const { 文件, 翻译数 } = 生成工程(项目.类型, 项目.文件, 配置, 图标数据);
    const zip = await 打包ZIP(文件);
    const 名 = `${规范化(配置).应用名.replace(/[\\/:*?"<>|\s]+/g, '_')}-源码.zip`;
    const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 名;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);

    清屏();
    写(`$ cxx export --type ${项目.类型}   （翻译 ${翻译数} 处）`, 'dim');
    写(`\n✓ 源码工程 ${文件.length} 个文件，${(zip.length / 1024).toFixed(1)} KB → ${名}`, 'ok');
    for (const [路径] of 文件.slice(0, 14)) 写(`  ${路径}`, 'dim');
    if (文件.length > 14) 写(`  …还有 ${文件.length - 14} 个`, 'dim');
    写(`\n这是源码包，不是产物。`, 'warn');
    写(`  要真产物（${t.产物}）点「${t.产物动作}」，由 GitHub Actions 用真工具链编译。`, 'dim');
    写('  ' + (t.打包说明 || '解开压缩包按里面的 README 构建'), 'dim');
    提示('已导出源码工程');
  } catch (e) {
    清屏();
    写(`✗ 导出失败：${e.message}`, 'err');
    提示('导出失败：' + e.message);
  } finally {
    $('btnPkg').disabled = false;
    $('btnPkg2').disabled = false;
    $('btnPkg').textContent = 原文;
  }
}

/* ---------------- 打包：真产物（云端真编译） ----------------
   构建不再绑在弹窗上：弹窗只是「其中一个视图」，关掉之后任务继续跑，
   右上角「后台任务」可以随时回来看、暂停、取消。 */
let 查看任务 = null;

function 步骤渲染(当前) {
  const 序 = ['仓库', '推送', '触发', '编译', '下载'];
  const i = 序.indexOf(当前);
  $('bmSteps').innerHTML = 序.map((名, k) => {
    const 态 = i < 0 ? (当前 === '完成' ? 'done' : '') : k < i ? 'done' : k === i ? 'now' : '';
    return `<span class="bm-step ${态}">${k < i || 当前 === '完成' ? '✓' : k + 1} ${名}</span>`;
  }).join('');
}

function 渲染任务日志(t) {
  const 框 = $('bmLog');
  if (!框) return;
  框.textContent = '';
  for (const l of t.日志) {
    const 行 = document.createElement('div');
    行.className = 'bm-line ' + (l.类 || '');
    行.textContent = l.文本;
    框.appendChild(行);
  }
  框.scrollTop = 框.scrollHeight;
}

function 绑定查看(t) {
  查看任务 = t;
  if (!t) return;
  $('bmTitle').textContent = t.名;
  $('bmSub').textContent = `${t.类型名} · ${t.模式 === 'official' ? '官方令牌（免注册）' : '自己的 GitHub 令牌'}`;
  $('bmIntro').innerHTML = `这个构建跑在云端，<b>关掉弹窗也会继续</b>。右上角「后台任务」里能看到所有在跑的构建，可以暂停跟踪、取消、删除。`;
  $('bmRun').style.display = '';
  渲染任务日志(t);
  步骤渲染(t.步骤);
}

let 构建模式 = 'official'; // official = 用本站官方令牌（免注册）；own = 用自己的 GitHub 令牌

function 设模式(模式) {
  构建模式 = 模式;
  $('modeOfficial').classList.toggle('on', 模式 === 'official');
  $('modeOwn').classList.toggle('on', 模式 === 'own');
  $('bmOfficial').style.display = 模式 === 'official' ? '' : 'none';
  $('bmOwn').style.display = 模式 === 'own' ? '' : 'none';

  const 连 = 读连接();
  if (模式 === 'official') {
    $('bmStart').style.display = '';
    $('bmStart').textContent = '开始构建（免注册）';
    $('bmDisconnect').style.display = 'none';
    $('bmHint').textContent = '官方令牌 · 不需要 GitHub 账号';
  } else if (连) {
    $('bmStart').style.display = '';
    $('bmStart').textContent = '开始构建';
    $('bmDisconnect').style.display = '';
    $('bmHint').textContent = '已连接 GitHub · ' + 连.login;
  } else {
    $('bmStart').style.display = 'none';
    $('bmDisconnect').style.display = 'none';
    $('bmHint').textContent = '令牌只存在本机浏览器';
  }
}

function 关构建面板() {
  $('buildMask').style.display = 'none';
  const 活 = 任务.在跑();
  if (活) 提示(`构建在后台继续跑，右上角「后台任务 ${活}」可以看进度`);
}

function 打开构建面板() {
  const t = 类型信息();
  if (!t.云端) { 导出工程(); return; }

  // 有在跑的构建就直接接着看，不用重新填
  const 在跑 = 任务.全部().filter((x) => x.状态 === 'running' || x.状态 === 'paused');
  if (在跑.length) {
    绑定查看(在跑[0]);
    $('bmStart').textContent = '再开一个（后台）';
    $('bmStart').disabled = false;
    $('bmConnect').style.display = '';
    设模式(构建模式);
    $('buildMask').style.display = 'flex';
    return;
  }

  $('bmTitle').textContent = t.产物动作;
  $('bmSub').textContent = '真产物：' + t.产物;
  $('bmIntro').innerHTML = `浏览器里没有 <b>${t.工具链}</b>，所以页面上拼不出 ${t.产物}。
    这里把工程送到一台装了真工具链的机器上编译，编完把 <b>${t.产物}</b> 下载回来。
    两种方式产物完全一样：<b>官方令牌</b>免注册直接用；<b>自己的令牌</b>推到你的私有仓库。<br>
    <span class="faint">构建在后台跑，弹窗关掉也不会停。</span>`;
  if (项目.类型 === 'kernel-module') {
    $('bmIntro').innerHTML += `<br><br><b style="color:var(--warn,#d97706)">注意</b>：内核模块要在目标机的内核头文件上编，
      云端 runner 的 \`/lib/modules/$(uname -r)/build\` 不存在，多半会失败（报 \`No such file or directory\`）。
      真要用，建议导出工程在本机 \`make\`。`;
  }
  查看任务 = null;
  $('bmLog').textContent = '';
  $('bmSteps').innerHTML = '';
  $('ghToken').value = '';
  $('bmStart').disabled = false;
  $('bmStart').textContent = '开始构建';
  $('bmConnect').style.display = '';
  $('bmRun').style.display = 'none';
  设模式(构建模式);
  $('buildMask').style.display = 'flex';
}

async function 开始构建() {
  const t = 类型信息();
  const 连 = 读连接();
  if (构建模式 === 'own' && !连) { 提示('先连接 GitHub'); return; }
  if (!包名可用()) return;

  const 项 = 任务.建任务({
    名: (项目.配置 && 项目.配置.应用名) || 项目.名 || '未命名工程',
    类型: 项目.类型,
    类型名: t.名 || t.产物,
    模式: 构建模式,
  });
  绑定查看(项);

  $('bmStart').disabled = true;
  $('bmStart').textContent = '准备中…';

  let 文件;
  try {
    await 确保图标();
    const r = 生成工程(项目.类型, 项目.文件, 构建配置(), 图标数据);
    文件 = r.文件;
    任务.写日志(项, `工程 ${文件.length} 个文件，翻译 ${r.翻译数} 处中文关键字`);
  } catch (e) {
    任务.失败(项, e);
    $('bmStart').disabled = false;
    $('bmStart').textContent = '重新开始';
    return;
  }

  $('bmStart').disabled = false;
  $('bmStart').textContent = '再开一个（后台）';

  // 关键：不 await。构建跑在后台，关窗、切页面都不影响。
  跑构建(项, 文件, t, 连);
}

async function 跑构建(项, 文件, t, 连) {
  const 日志 = (文, 类) => 任务.写日志(项, 文, 类);
  const 步 = (s) => 任务.设步骤(项, s);
  try {
    let 结果;
    if (项.模式 === 'official') {
      const 起 = await 提交官方({ 类型: 项.类型, 文件们: 文件, 日志 });
      任务.设服务号(项, 起.id);
      结果 = await 跟踪官方(起.id, {
        日志, 步骤: 步,
        信号: 项._停.signal,
        闸门: 任务.闸门(项),
      });
      任务.完成(项, 结果);
      await 保存产物(项);
    } else {
      结果 = await 云端构建({
        令牌: 连.令牌,
        仓库: 仓库名(),
        文件们: 文件,
        后缀们: t.后缀,
        日志, 步骤: 步,
        信号: 项._停.signal,
        闸门: 任务.闸门(项),
      });
      任务.完成(项, { ...结果, 字节: 结果.文件 });
      await 保存产物(项);
    }

    清屏();
    写(`$ cxx build --type ${项.类型} --cloud`, 'dim');
    写(`\n✓ 真产物：${项.产物名}（${(项.产物大小 / 1024).toFixed(0)} KB）`, 'ok');
    写(`  由真工具链（${t.工具链}）编译，不是本地拼的 zip`, 'dim');
    提示(`已产出 ${项.产物名}`);
  } catch (e) {
    if (e && e.取消) return; // 用户自己取消的，不报错
    if (e && e.手动) {
      // 自备令牌：编好了，但 GitHub 的产物地址不让网页直连，给个入口去 Actions 下载
      任务.完成需手动(项, e.手动);
      提示('编好了，产物在你仓库的 Actions 页面');
      return;
    }
    任务.失败(项, e);
    清屏();
    写(`✗ 打包失败：${(e.message || '').split('\n')[0]}`, 'err');
    if (e.日志页) 写(`  完整日志：${e.日志页}`, 'dim');
  }
}

/** 把产物存到本地。官方任务只有地址，自备任务字节在内存里。 */
async function 保存产物(t) {
  try {
    let url = '';
    const 名 = t.产物名 || '产物';
    if (t._字节) {
      const 类型 = /\.apk$/i.test(名) ? 'application/vnd.android.package-archive' : 'application/octet-stream';
      url = URL.createObjectURL(new Blob([t._字节], { type: 类型 }));
    } else if (t.服务号) {
      url = `/cxx/api/build/${t.服务号}/file`;
    } else if (t.运行页) {
      // 自备令牌：产物在 GitHub，浏览器跨域拿不到，直接开那个页面
      window.open(t.运行页, '_blank', 'noopener');
      提示('产物在 GitHub 的构建页面，右下角 Artifacts 里下载');
      return;
    } else {
      提示('产物已经不在了，重新构建一次吧');
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = 名;
    a.click();
    if (t._字节) setTimeout(() => URL.revokeObjectURL(url), 8000);
    任务.标记已下载(t);
  } catch (e) {
    提示('下载失败：' + e.message);
  }
}

async function 连接并构建() {
  const 令牌 = $('ghToken').value.trim();
  if (!令牌) { 提示('先粘贴 GitHub 令牌'); return; }
  const 钮 = $('ghConnect');
  钮.disabled = true;
  钮.textContent = '验证中…';
  try {
    const 我 = await 校验令牌(令牌);
    存连接(令牌, 我.login);
    设模式('own');
    提示(`已连接 GitHub：${我.login}`);
    await 开始构建();
  } catch (e) {
    提示('令牌不可用：' + e.message);
  } finally {
    钮.disabled = false;
    钮.textContent = '连接并开始构建';
  }
}

/* ---------------- 模板库 ---------------- */
function 打开模板库() {
  $('tplMask').style.display = 'flex';
  渲染模板列表();
}

function 渲染模板列表() {
  const 宿主 = $('tplList');
  document.querySelectorAll('#tplMask .wtab').forEach((t) => t.classList.toggle('active', t.dataset.tab === 模板页));
  const 列表 = 模板页 === 'official' ? 官方模板 : 库.读自定义模板();
  if (!列表.length) {
    宿主.innerHTML = `<div class="faint" style="padding:32px;text-align:center">还没有自己的模板。<br>写好一个工程后点右上「＋ 存为模板」，下次就能一键套用。</div>`;
    return;
  }
  宿主.innerHTML = 列表.map((t) => {
    const 类 = 工程类型.find((x) => x.key === t.类型);
    return `<div class="tpl-card" data-id="${转义(t.id)}">
      <div class="tc-hd"><b>${转义(t.名)}</b><span class="badge">${类 ? 类.短 : t.类型}</span></div>
      <p class="tc-desc">${转义(t.说明 || '')}</p>
      <div class="tc-meta">${t.文件.length} 个文件 · ${t.文件.map((f) => 转义(f.名.split('/').pop())).slice(0, 3).join('、')}${t.文件.length > 3 ? ' …' : ''}</div>
      <div class="tc-ops">
        <button class="btn sm primary" data-act="use">套用</button>
        ${模板页 === 'mine' ? '<button class="btn ghost sm" data-act="del" style="color:#ff8a8a">删除</button>' : ''}
      </div>
    </div>`;
  }).join('');

  宿主.querySelectorAll('.tpl-card').forEach((卡) => {
    const t = 列表.find((x) => x.id === 卡.dataset.id);
    卡.querySelector('[data-act="use"]').onclick = () => 套用模板(t);
    const del = 卡.querySelector('[data-act="del"]');
    if (del) del.onclick = () => {
      if (!confirm(`删除模板「${t.名}」？`)) return;
      库.删自定义模板(t.id);
      渲染模板列表();
    };
  });
}

function 套用模板(t) {
  const 改过 = 项目.文件.some((f) => f.代码.trim() && !是默认模板内容(f));
  if (改过 && !confirm(`套用「${t.名}」会替换当前文件结构（先自动存一份存档）。继续？`)) return;
  保存('manual');
  const 配置 = { ...项目.配置 };
  项目 = {
    类型: t.类型,
    文件: t.文件.map((f) => ({ 名: f.名, 代码: f.代码 })),
    当前: t.文件[0].名,
    模板: t.id,
    配置,
    目录: [],
  };
  已保存文本 = '';
  渲染类型();
  渲染文件树();
  渲染标签();
  同步类型信息();
  打开文件(项目.当前);
  保存('manual');
  $('tplMask').style.display = 'none';
  提示(`已套用「${t.名}」`);
}

function 存为模板() {
  const 名 = prompt('给这个模板起个名字', 标题());
  if (!名) return;
  const t = {
    id: 'u-' + Date.now().toString(36),
    名: 名.trim(),
    类型: 项目.类型,
    说明: `自定义模板 · ${项目.文件.length} 个文件`,
    文件: 项目.文件.map((f) => ({ 名: f.名, 代码: f.代码 })),
  };
  库.存自定义模板(t);
  模板页 = 'mine';
  渲染模板列表();
  提示('已存进「我的模板」');
}

/* ---------------- 存档 ---------------- */
function 打开存档() {
  $('archiveMask').style.display = 'flex';
  渲染存档列表();
}

async function 渲染存档列表() {
  const 宿主 = $('archiveList');
  document.querySelectorAll('#archiveMask .wtab').forEach((t) => t.classList.toggle('active', t.dataset.mode === 存档页));
  const mode = 存档页 === 'manual' ? 'cxx-manual' : 'cxx-auto';
  const 本地 = 库.读存档().filter((x) => x.mode === mode);

  const 画 = (云端) => {
    const 本地云 = new Set(本地.map((x) => x.cloudId).filter(Boolean));
    const 行 = [
      ...本地.map((x) => ({ 来源: 'local', id: x.id, cloudId: x.cloudId, time: x.time, title: x.title, bytes: JSON.stringify(x.项目 || {}).length, 项目: x.项目 })),
      ...云端.filter((x) => !本地云.has(x.id)).map((x) => ({ 来源: 'cloud', id: x.id, cloudId: x.id, time: x.create_time * 1000, title: x.title, bytes: x.bytes, 项目: null })),
    ].sort((a, b) => b.time - a.time);

    if (!行.length) {
      宿主.innerHTML = `<div class="faint" style="padding:32px;text-align:center">还没有${存档页 === 'manual' ? '手动' : '自动'}存档。<br>写代码时每 8 秒自动存一次，点「💾 保存」可以手动存。</div>`;
      return;
    }
    宿主.innerHTML = '';
    for (const 项 of 行) {
      const 时间 = new Date(项.time).toLocaleString('zh-CN', { hour12: false });
      const 标 = 项.来源 === 'local' ? '<span class="archive-badge local">本地</span>' : '<span class="archive-badge cloud">云端</span>';
      const div = document.createElement('div');
      div.className = 'archive-item';
      div.innerHTML = `<div class="ai-main">
          <div class="ai-title">${转义(项.title)} ${标}</div>
          <div class="ai-meta">${时间} · ${(项.bytes / 1024).toFixed(1)} KB${项.来源 === 'local' ? ' · 可离线恢复' : ' · 需联网解压'}</div>
        </div>
        <div class="ai-ops">
          <button class="btn ghost sm" data-act="detail">详情</button>
          <button class="btn ghost sm" data-act="restore">恢复</button>
          <button class="btn ghost sm" data-act="delete" style="color:#ff8a8a">删除</button>
        </div>`;
      div.querySelector('[data-act="detail"]').onclick = () => 看存档详情(项);
      div.querySelector('[data-act="restore"]').onclick = () => 恢复存档(项);
      div.querySelector('[data-act="delete"]').onclick = () => 删除存档(项);
      宿主.appendChild(div);
    }
  };

  // 先把本地存档画出来（离线也能用），云端回来了再合并重画
  画([]);
  const 云端 = await 库.取云端存档(mode);
  if (云端.length) 画(云端);
}

async function 取存档项目(项) {
  if (项.项目) return 项.项目;
  if (!项.cloudId) return null;
  return 库.取云端项目(项.cloudId);
}

async function 看存档详情(项) {
  $('sourceMask').style.display = 'flex';
  $('sourceMeta').textContent = new Date(项.time).toLocaleString('zh-CN', { hour12: false });
  $('sourceBody').innerHTML = '<div class="faint" style="padding:20px;text-align:center">读取中…</div>';
  const 项目2 = await 取存档项目(项);
  if (!项目2 || !Array.isArray(项目2.文件) || !项目2.文件.length) {
    $('sourceBody').innerHTML = '<div style="padding:20px;color:#ff8a8a">读取失败：这份备份已损坏，或云端数据取不到。</div>';
    return;
  }
  const 宿主 = $('sourceBody');
  宿主.innerHTML = '';
  const 类 = 工程类型.find((x) => x.key === 项目2.类型);
  宿主.insertAdjacentHTML('beforeend', `<p class="faint" style="margin:0 0 12px">类型：${类 ? 类.名 : 项目2.类型} · ${项目2.文件.length} 个文件</p>`);
  for (const f of 项目2.文件) {
    const 块 = document.createElement('div');
    块.style.marginBottom = '16px';
    const 头 = document.createElement('div');
    头.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:6px';
    const 名 = document.createElement('b');
    名.textContent = f.名;
    名.style.fontSize = '13.5px';
    头.appendChild(名);
    const 复制 = document.createElement('button');
    复制.className = 'btn ghost sm';
    复制.textContent = '复制';
    复制.onclick = async () => { const ok = await 复制文本(f.代码 || ''); 复制.textContent = ok ? '已复制' : '失败'; setTimeout(() => { 复制.textContent = '复制'; }, 1200); };
    头.appendChild(复制);
    块.appendChild(头);
    const 码 = document.createElement('pre');
    码.className = 'source-code';
    码.textContent = f.代码 || '';
    块.appendChild(码);
    宿主.appendChild(块);
  }
}

async function 恢复存档(项) {
  const 项目2 = await 取存档项目(项);
  if (!项目2 || !Array.isArray(项目2.文件) || !项目2.文件.length) {
    提示('恢复失败：这份备份取不到');
    return;
  }
  if (!confirm('恢复这份存档？当前未保存的改动会被覆盖。')) return;
  项目 = 项目2;
  项目.目录 = 项目.目录 || [];
  项目.配置 = { ...默认配置(), ...(项目.配置 || {}) };
  if (!项目.文件.some((f) => f.名 === 项目.当前)) 项目.当前 = 项目.文件[0].名;
  已保存文本 = '';
  渲染类型();
  渲染文件树();
  渲染标签();
  同步类型信息();
  配置表单同步(true);
  打开文件(项目.当前);
  保存('manual');
  $('archiveMask').style.display = 'none';
  提示('已从存档恢复');
}

async function 删除存档(项) {
  if (!confirm('删除这份存档？不可撤销。')) return;
  if (项.来源 === 'local') 库.删存档条目(项.id);
  if (项.cloudId) await 库.删云端存档(项.cloudId);
  渲染存档列表();
  提示('已删除');
}

/* ---------------- 发布到大厅 ---------------- */
function 发布到大厅() {
  const f = 当前文件();
  if (!f || !f.代码.trim()) { 提示('当前文件是空的，先写点代码'); return; }
  const 主名 = f.名.split('/').pop().replace(/\.[^.]+$/, '');
  try {
    localStorage.setItem('hall.publish', JSON.stringify({
      code: 翻译(合成源()).代码,
      title: 项目.配置.应用名 ? `${项目.配置.应用名}` : 主名,
      lang: '中文 C++',
    }));
  } catch (e) { 提示('写入失败：浏览器存储被禁用'); return; }
  location.href = '/hall';
}

/* ---------------- 导入导出 ---------------- */
function 导出项目() {
  const 数据 = JSON.stringify({ 版本: 2, ...项目 }, null, 2);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([数据], { type: 'application/json' }));
  a.download = `${(项目.配置.应用名 || '项目').replace(/[\\/:*?"<>|\s]+/g, '_')}.cxx.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  提示('已导出项目文件');
}

function 导入项目() {
  const 输入 = document.createElement('input');
  输入.type = 'file';
  输入.accept = '.json,.c,.cc,.cpp,.cxx,.h,.hpp,.txt';
  输入.onchange = async () => {
    const f = 输入.files[0];
    if (!f) return;
    const 文本 = await f.text();
    if (/\.json$/i.test(f.name)) {
      try {
        const 数据 = JSON.parse(文本);
        if (!Array.isArray(数据.文件) || !数据.文件.length) throw new Error('里面没有 文件 列表');
        if (!confirm('导入会替换当前整个工程（先自动存档）。继续？')) return;
        保存('manual');
        项目 = {
          类型: 数据.类型 && 工程类型.some((t) => t.key === 数据.类型) ? 数据.类型 : 'custom',
          文件: 数据.文件.map((x) => ({ 名: String(x.名 || 'main.cpp'), 代码: String(x.代码 || '') })),
          当前: 数据.当前 || 数据.文件[0].名,
          模板: 数据.模板 || 'imported',
          配置: { ...默认配置(), ...(数据.配置 || {}) },
          目录: 数据.目录 || [],
        };
        已保存文本 = '';
        渲染类型();
        渲染文件树();
        渲染标签();
        同步类型信息();
        配置表单同步(true);
        打开文件(项目.当前);
        保存('manual');
        提示('项目已导入');
      } catch (e) {
        提示('导入失败：' + e.message);
      }
      return;
    }
    项目.文件.push({ 名: 唯一名(f.name), 代码: 文本 });
    打开文件(项目.文件[项目.文件.length - 1].名);
    标记未保存();
    提示('已导入 ' + f.name);
  };
  输入.click();
}

function 恢复示例() {
  const f = 当前文件();
  if (!f) return;
  const 模 = 默认模板(项目.类型);
  const 同 = 模.文件.find((x) => x.名 === f.名);
  if (!同) {
    提示('这个文件不在模板里，没有可恢复的示例');
    return;
  }
  const 内容 = 同.代码 || 骨架[项目.类型] || '';
  if (!confirm(`把 ${f.名} 恢复成模板示例？当前内容会丢（存档里还有）。`)) return;
  f.代码 = 内容;
  编辑器.setValue(内容);
  标记未保存();
  提示('已恢复示例');
}

/* ---------------- 交接（学堂 / 大厅） ---------------- */
function 取交接() {
  try {
    const 原 = localStorage.getItem('cxx.handoff');
    if (!原) return null;
    localStorage.removeItem('cxx.handoff');
    const d = JSON.parse(原);
    return d && typeof d === 'object' ? d : null;
  } catch (e) { return null; }
}

/* ---------------- 事件绑定 ---------------- */
function 绑定() {
  $('btnRun').onclick = 运行程序;
  $('btnStop').onclick = 停止运行;
  $('btnBuild').onclick = 打开构建面板;
  $('btnBuild2').onclick = 打开构建面板;
  $('btnPkg').onclick = 导出工程;
  $('btnPkg2').onclick = 导出工程;
  $('closeBuild').onclick = 关构建面板;
  $('buildMask').onclick = (e) => { if (e.target === $('buildMask')) 关构建面板(); };
  $('btnTasks').onclick = () => 任务.开面板();
  $('ghConnect').onclick = 连接并构建;
  $('signKey').onchange = async () => {
    const f = $('signKey').files && $('signKey').files[0];
    if (!f) return;
    if (f.size > 512 * 1024) { 提示('keystore 一般只有几 KB，这个文件太大了'); return; }
    const 字节 = new Uint8Array(await f.arrayBuffer());
    let 串 = '';
    for (let i = 0; i < 字节.length; i += 0x8000) {
      串 += String.fromCharCode.apply(null, Array.from(字节.subarray(i, i + 0x8000)));
    }
    const 旧 = 读签名() || {};
    存签名({ ...旧, 名: f.name, b64: btoa(串) });
    刷新签名状态();
    提示('已载入 keystore：' + f.name);
  };
  for (const [id, 键] of [['signAlias', '别名'], ['signStorePass', '存储密码'], ['signKeyPass', '密钥密码']]) {
    $(id).oninput = () => {
      const 签 = 读签名();
      if (!签) { if ($(id).value) 提示('先选 keystore 文件'); return; }
      签[键] = $(id).value;
      存签名(签);
      刷新签名状态();
    };
  }
  $('signClear').onclick = () => {
    清签名();
    $('signKey').value = '';
    $('signAlias').value = '';
    $('signStorePass').value = '';
    $('signKeyPass').value = '';
    刷新签名状态();
    提示('已清除签名配置');
  };
  $('modeOfficial').onclick = () => 设模式('official');
  $('modeOwn').onclick = () => 设模式('own');
  $('bmStart').onclick = 开始构建;
  任务.设回调({
    打开日志: (t) => {
      绑定查看(t);
      设模式(t.模式);
      // 设模式会按模式改写按钮文案，所以在它之后覆盖
      $('bmStart').textContent = '再开一个（后台）';
      $('bmStart').disabled = false;
      $('buildMask').style.display = 'flex';
    },
    下载: 保存产物,
    取消官方,
  });
  任务.绑面板事件();
  任务.订阅((表) => {
    if (!查看任务) return;
    const 最新 = 任务.取(查看任务.id);
    if (!最新) { 查看任务 = null; return; }
    渲染任务日志(最新);
    步骤渲染(最新.步骤);
  });
  任务.恢复({ 跟踪官方, 取消官方 });
  $('bmExport').onclick = () => { $('buildMask').style.display = 'none'; 导出工程(); };
  $('bmDisconnect').onclick = () => {
    清连接();
    $('bmRun').style.display = 'none';
    设模式('own');
    提示('已断开 GitHub');
  };
  $('btnCopy').onclick = 复制代码;
  $('btnCopyAll').onclick = 复制全部;
  $('btnClearAll').onclick = 清空所有代码;
  $('btnFmt').onclick = 格式化代码;
  $('btnTrans').onclick = 看翻译;
  $('btnArchive').onclick = 打开存档;
  $('btnHall').onclick = 发布到大厅;
  $('btnSave').onclick = () => 保存('manual');
  $('btnClear').onclick = () => { $('out').textContent = ''; };
  $('btnTpl').onclick = 打开模板库;
  $('btnNewFile').onclick = 新建文件;
  $('btnNewDir').onclick = 新建目录;
  $('btnUpload').onclick = 上传文件;
  $('btnExport').onclick = 导出项目;
  $('btnImport').onclick = 导入项目;
  $('btnReset').onclick = 恢复示例;
  $('btnCheck').onclick = 检查语法;

  $('closeTpl').onclick = () => { $('tplMask').style.display = 'none'; };
  $('tplMask').onclick = (e) => { if (e.target === $('tplMask')) $('tplMask').style.display = 'none'; };
  document.querySelectorAll('#tplMask .wtab').forEach((t) => {
    t.onclick = () => { 模板页 = t.dataset.tab; 渲染模板列表(); };
  });
  $('saveAsTpl').onclick = 存为模板;

  $('closeArchive').onclick = () => { $('archiveMask').style.display = 'none'; };
  $('archiveMask').onclick = (e) => { if (e.target === $('archiveMask')) $('archiveMask').style.display = 'none'; };
  document.querySelectorAll('#archiveMask .wtab').forEach((t) => {
    t.onclick = () => { 存档页 = t.dataset.mode; 渲染存档列表(); };
  });

  $('closeSource').onclick = () => { $('sourceMask').style.display = 'none'; };
  $('sourceMask').onclick = (e) => { if (e.target === $('sourceMask')) $('sourceMask').style.display = 'none'; };
  $('closeTrans').onclick = () => { $('transMask').style.display = 'none'; };
  $('transMask').onclick = (e) => { if (e.target === $('transMask')) $('transMask').style.display = 'none'; };

  $('icon').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      图标数据 = await 读图标(f);
      提示('图标已就绪（192×192 PNG）');
    } catch (err) {
      提示('图标读取失败：' + err.message);
    }
  };

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); 运行程序(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); 保存('manual'); 提示('已保存'); }
  });

  // 定时自动保存 + 关页前再存一次
  setInterval(() => 保存('auto'), 8000);
  window.addEventListener('beforeunload', () => 保存('auto'));
}

/* ---------------- 图标 ---------------- */
async function 生成默认图标() {
  const 画布 = document.createElement('canvas');
  画布.width = 画布.height = 192;
  const ctx = 画布.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 192, 192);
  g.addColorStop(0, '#1b1030');
  g.addColorStop(0.55, '#3b1d6e');
  g.addColorStop(1, '#0d2a4a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 192, 192);
  ctx.strokeStyle = 'rgba(140,120,255,.18)';
  ctx.lineWidth = 1;
  for (let i = 16; i < 192; i += 16) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 192); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(192, i); ctx.stroke();
  }
  ctx.fillStyle = '#c8b6ff';
  ctx.font = 'bold 104px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('++', 96, 92);
  ctx.fillStyle = 'rgba(200,182,255,.75)';
  ctx.font = '600 26px -apple-system, "PingFang SC", sans-serif';
  ctx.fillText('C++', 96, 152);
  const blob = await new Promise((r) => 画布.toBlob(r, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

async function 读图标(file) {
  const 位图 = await createImageBitmap(file);
  const 画布 = document.createElement('canvas');
  画布.width = 画布.height = 192;
  const ctx = 画布.getContext('2d');
  const 边 = Math.min(位图.width, 位图.height);
  ctx.drawImage(位图, (位图.width - 边) / 2, (位图.height - 边) / 2, 边, 边, 0, 0, 192, 192);
  const blob = await new Promise((r) => 画布.toBlob(r, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/* ---------------- 启动 ---------------- */
function 启动() {
  const 旧版 = 库.迁移旧版(主文件名表);
  项目 = 库.读项目() || 旧版 || 新项目('android-cpp', 默认配置());
  项目.配置 = { ...默认配置(), ...(项目.配置 || {}) };
  项目.目录 = 项目.目录 || [];
  if (!项目.文件.some((f) => f.名 === 项目.当前)) 项目.当前 = 项目.文件[0].名;
  已保存文本 = JSON.stringify(项目);

  初始化编辑器();
  渲染类型();
  渲染文件树();
  渲染标签();
  配置表单同步(true);
  渲染ABI();
  同步类型信息();
  绑定();
  保存提示('auto', 'localStorage');

  生成默认图标().then((d) => { 图标数据 = d; }).catch(() => {});

  // 手机窄屏：构建配置默认收起，把空间让给编辑器
  if (window.innerWidth <= 760) $('cfgBox').removeAttribute('open');

  // 从学堂 / 大厅带过来的代码
  const 交接 = 取交接();
  if (交接) {
    if (Array.isArray(交接.文件) && 交接.文件.length) {
      项目.文件 = 交接.文件.map((f) => ({ 名: String(f.名 || 'main.cpp'), 代码: String(f.代码 || '') }));
      项目.当前 = 项目.文件[0].名;
      if (交接.类型 && 工程类型.some((t) => t.key === 交接.类型)) 项目.类型 = 交接.类型;
    } else if (typeof 交接.code === 'string') {
      项目.文件 = [{ 名: 类型信息().主文件 || 'main.cpp', 代码: 交接.code }];
      项目.当前 = 项目.文件[0].名;
    }
    渲染类型();
    渲染文件树();
    渲染标签();
    同步类型信息();
    打开文件(项目.当前);
    保存('manual');
    清屏();
    写('// 已从大厅/学堂载入代码。点「运行」看结果，或「' + 类型信息().动作 + '」拿工程。', 'dim');
    提示('代码已载入');
  }

  // 首次使用给一句引导
  if (!库.读项目() && !旧版 && !交接) {
    写('提示：左边「模板库」有 11 个官方模板（含多文件示例），文件树可以自己加文件/文件夹。', 'dim');
  }
}

启动();
