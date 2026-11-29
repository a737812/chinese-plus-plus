// 后台构建任务
//
// 为什么要有这一层：一次云端打包要 2~5 分钟，用户不会一直盯着弹窗。
// 关掉弹窗、去改代码、甚至刷新页面，构建都应该继续跑；回来还能看到它跑到哪了。
//
// 所以任务和界面解耦：
//   · 任务本身记在 localStorage（刷新不丢）；
//   · 真正的构建跑在 GitHub / 官方服务器上，这边只是「跟踪」；
//   · 「暂停」= 暂停跟踪（云端照跑），「取消」= 真的让云端停下。
//
// 只有一处做不到：自备令牌的构建，轮询逻辑在浏览器里，刷新页面后拿不到
// 那次 run 的上下文，只能标成「已中断」，让用户去 GitHub 看。

const 键 = 'cxx.tasks.v1';
const 步骤序 = ['仓库', '推送', '触发', '编译', '下载'];
const 步骤百分比 = { 准备: 6, 仓库: 18, 推送: 36, 触发: 48, 编译: 72, 下载: 94, 完成: 100 };
const 最多留 = 12; // 列表最多留 12 条，再多删最老的已结束任务

let 表 = [];
const 监听 = new Set();
let 回调 = { 打开日志: () => {}, 下载: () => {} };

/* ---------------- 存 / 取 ---------------- */

function 精简(t) {
  return {
    id: t.id, 名: t.名, 类型: t.类型, 类型名: t.类型名, 模式: t.模式,
    状态: t.状态, 步骤: t.步骤, 日志: t.日志.slice(-80),
    开始: t.开始, 结束: t.结束,
    服务号: t.服务号, 运行页: t.运行页,
    产物名: t.产物名, 产物大小: t.产物大小, 已下载: t.已下载,
    错误: t.错误, 说明: t.说明,
  };
}

function 存() {
  try { localStorage.setItem(键, JSON.stringify(表.map(精简))); } catch (e) { /* 存不下就算了，不影响当前会话 */ }
}

function 通知() {
  for (const fn of 监听) { try { fn(表); } catch (e) {} }
  存();
  画按钮();
  画面板();
}

export function 订阅(fn) {
  监听.add(fn);
  return () => 监听.delete(fn);
}

export function 设回调(o) {
  回调 = { ...回调, ...o };
}

export function 全部() { return 表.slice(); }
export function 取(id) { return 表.find((t) => t.id === id) || null; }
export function 在跑() { return 表.filter((t) => t.状态 === 'running' || t.状态 === 'paused').length; }

/* ---------------- 建任务 ---------------- */

export function 建任务({ 名, 类型, 类型名, 模式 }) {
  const t = {
    id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    名: 名 || '未命名工程',
    类型,
    类型名: 类型名 || 类型,
    模式, // 'official' 官方令牌 | 'own' 自己的令牌
    状态: 'running',
    步骤: '准备',
    日志: [],
    开始: Date.now(),
    结束: 0,
    服务号: '',
    运行页: '',
    产物名: '',
    产物大小: 0,
    已下载: false,
    错误: '',
    说明: '',
    // ── 只在内存里，不落盘 ──
    _停: new AbortController(),
    _闸: { 暂停: false, 等: [] },
    _字节: null,
  };
  表.unshift(t);
  修剪();
  通知();
  return t;
}

function 修剪() {
  const 完的 = 表.filter((t) => t.状态 !== 'running' && t.状态 !== 'paused');
  if (完的.length > 最多留) {
    const 删 = new Set(完的.slice(最多留).map((t) => t.id));
    表 = 表.filter((t) => !删.has(t.id));
  }
}

/* ---------------- 改状态 ---------------- */

export function 写日志(t, 文本, 类 = '') {
  if (!t || !文本) return;
  // 同一条连续重复就不写了（云端有时会把同一句给两次）
  const 上条 = t.日志[t.日志.length - 1];
  if (上条 && 上条.文本 === 文本) return;
  t.日志.push({ 文本, 类, 时: Date.now() });
  if (t.日志.length > 400) t.日志.shift();
  通知();
}

/** 记下服务端任务号：刷新页面后靠它续跟。 */
export function 设服务号(t, id) {
  if (!t) return;
  t.服务号 = id;
  通知();
}

export function 设步骤(t, 步) {
  if (!t || !步 || t.步骤 === 步) return;
  t.步骤 = 步;
  通知();
}

export function 完成(t, 结果) {
  t.状态 = 'done';
  t.步骤 = '完成';
  t.结束 = Date.now();
  t.产物名 = 结果.名;
  t.产物大小 = 结果.大小 || 0;
  t.运行页 = 结果.运行页 || t.运行页;
  if (结果.字节) t._字节 = 结果.字节;
  写日志(t, `✓ 拿到 ${t.产物名}（${(t.产物大小 / 1024).toFixed(0)} KB）`, 'ok');
  通知();
}

/** 编好了，但产物在 GitHub 上（浏览器跨域拿不到），给个入口去下载。 */
export function 完成需手动(t, 信息) {
  t.状态 = 'done';
  t.步骤 = '完成';
  t.结束 = Date.now();
  t.产物名 = 信息.名 || '产物';
  t.产物大小 = 信息.大小 || 0;
  t.运行页 = 信息.页 || t.运行页;
  t.说明 = '产物在你的仓库 Actions 里，点「下载」会打开那个页面';
  写日志(t, '✓ 编译完成，但产物要到你自己的仓库下载（浏览器跨域限制）', 'warn');
  if (t.运行页) 写日志(t, '构建记录：' + t.运行页, 'dim');
  通知();
}

export function 失败(t, e) {
  if (t.状态 === 'canceled') return;
  t.状态 = 'error';
  t.结束 = Date.now();
  t.错误 = (e && e.message) || '构建失败';
  if (e && e.日志页) t.运行页 = e.日志页;
  写日志(t, '✗ ' + t.错误.split('\n')[0], 'err');
  通知();
}

/* ---------------- 暂停 / 继续 / 取消 / 删除 ---------------- */

export function 暂停(t) {
  if (!t || t.状态 !== 'running') return;
  t.状态 = 'paused';
  t._闸.暂停 = true;
  写日志(t, '⏸ 已暂停跟踪（云端还在编译，点「继续」接着看）', 'warn');
  通知();
}

export function 继续(t) {
  if (!t || t.状态 !== 'paused') return;
  t.状态 = 'running';
  t._闸.暂停 = false;
  const 等 = t._闸.等;
  t._闸.等 = [];
  for (const r of 等) r();
  写日志(t, '▶ 继续跟踪');
  通知();
}

/** 给构建循环用的闸门：暂停时卡在这里，继续时放行。 */
export function 闸门(t) {
  return () => {
    if (!t._闸.暂停) return Promise.resolve();
    return new Promise((r) => t._闸.等.push(r));
  };
}

export async function 取消(t, { 取消官方 } = {}) {
  if (!t) return;
  if (t.状态 === 'done' || t.状态 === 'error' || t.状态 === 'canceled') return;
  t._闸.暂停 = false;
  const 等 = t._闸.等; t._闸.等 = [];
  for (const r of 等) r();
  t._停.abort();
  t.状态 = 'canceled';
  t.结束 = Date.now();
  写日志(t, '✗ 已取消', 'err');
  通知();

  // 官方任务顺手让服务端把 GitHub 上的 run 也停掉，别白烧额度
  if (t.模式 === 'official' && t.服务号 && 取消官方) {
    try {
      await 取消官方(t.服务号);
      写日志(t, '云端构建已停止', 'dim');
    } catch (e) {
      写日志(t, '云端没停下（可能已经编译完）：' + e.message, 'warn');
    }
  } else if (t.模式 === 'own') {
    写日志(t, '自备令牌的构建在你自己仓库里跑，去 Actions 页面点 Cancel 才算真停', 'dim');
  }
}

export function 删除(t) {
  if (!t) return;
  表 = 表.filter((x) => x.id !== t.id);
  通知();
}

export function 标记已下载(t) {
  if (!t) return;
  t.已下载 = true;
  通知();
}

/* ---------------- 刷新后恢复 ---------------- */

/**
 * 页面加载时调用。
 * 官方任务：有任务号就能接着跟（构建本来就跑在云端）。
 * 自备任务：轮询在浏览器里，上下文没了，标成「已中断」。
 */
export function 恢复({ 跟踪官方, 取消官方 }) {
  let 旧 = [];
  try { 旧 = JSON.parse(localStorage.getItem(键) || '[]'); } catch (e) { 旧 = []; }
  if (!Array.isArray(旧) || !旧.length) return;

  表 = 旧.map((o) => ({
    ...o,
    日志: Array.isArray(o.日志) ? o.日志 : [],
    _停: new AbortController(),
    _闸: { 暂停: false, 等: [] },
    _字节: null,
  }));

  for (const t of 表) {
    if (t.状态 === 'running' || t.状态 === 'paused') {
      if (t.模式 === 'official' && t.服务号) {
        // 重新接上：状态可能已经推进了，日志按服务端最新的重放
        t.状态 = 'running';
        t._闸.暂停 = false;
        写日志(t, '页面重新打开，接着跟这个任务');
        续跟官方(t, { 跟踪官方, 取消官方 });
      } else {
        t.状态 = '中断';
        t.说明 = '刷新页面后跟丢了这次构建，去仓库的 Actions 页面看结果';
        写日志(t, '⚠ 刷新页面后跟丢了（构建可能还在跑），去 GitHub Actions 看', 'warn');
      }
    }
  }
  通知();
}

/** 官方任务的续跟：不重新提交，只重新轮询任务号。 */
async function 续跟官方(t, { 跟踪官方, 取消官方 }) {
  if (!跟踪官方) return;
  try {
    const 结果 = await 跟踪官方(t.服务号, {
      日志: (文, 类) => 写日志(t, 文, 类),
      步骤: (步) => 设步骤(t, 步),
      信号: t._停.signal,
      闸门: 闸门(t),
    });
    完成(t, 结果);
    回调.下载(t);
  } catch (e) {
    if (e && e.取消) return;
    失败(t, e);
  }
}

/* ---------------- 界面 ---------------- */

function 时长(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} 秒`;
  return `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
}

function 转义(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function 百分比(t) {
  if (t.状态 === 'done') return 100;
  return 步骤百分比[t.步骤] || 8;
}

const 状态名 = {
  running: '进行中', paused: '已暂停', done: '已完成', error: '失败',
  canceled: '已取消', 中断: '已中断',
};

function 画按钮() {
  const 钮 = document.getElementById('btnTasks');
  const 数 = document.getElementById('taskCount');
  if (!钮 || !数) return;
  const 活 = 在跑();
  数.textContent = String(活);
  钮.classList.toggle('on', 活 > 0);
  钮.hidden = 表.length === 0;
}

let 面板开 = false;

export function 开面板(开) {
  面板开 = 开 === undefined ? !面板开 : 开;
  const p = document.getElementById('taskPanel');
  if (!p) return;
  p.hidden = !面板开;
  画面板();
}

function 画面板() {
  const 框 = document.getElementById('tpList');
  const p = document.getElementById('taskPanel');
  if (!框 || !p) return;
  if (p.hidden) return;

  if (!表.length) {
    框.innerHTML = '<p class="tp-empty">还没有构建任务。点右上角「打包」开一个，关掉弹窗也会继续跑。</p>';
    return;
  }

  框.innerHTML = 表.map((t) => {
    const 活 = t.状态 === 'running' || t.状态 === 'paused';
    const 秒 = t.结束 ? t.结束 - t.开始 : Date.now() - t.开始;
    const 官方 = t.模式 === 'official';
    const 动作 = [];
    动作.push(`<button class="tp-btn" data-a="view" data-id="${t.id}">看日志</button>`);
    if (t.状态 === 'running') 动作.push(`<button class="tp-btn" data-a="pause" data-id="${t.id}">暂停</button>`);
    if (t.状态 === 'paused') 动作.push(`<button class="tp-btn" data-a="resume" data-id="${t.id}">继续</button>`);
    if (活) 动作.push(`<button class="tp-btn warn" data-a="cancel" data-id="${t.id}">取消</button>`);
    if (t.状态 === 'done' && (t._字节 || 官方 || t.运行页)) {
      动作.push(`<button class="tp-btn primary" data-a="save" data-id="${t.id}">${t._字节 || 官方 ? '下载' : '去仓库下载'}</button>`);
    }
    动作.push(`<button class="tp-btn" data-a="del" data-id="${t.id}">删除</button>`);

    return `<div class="tp-item ${活 ? 'live' : ''}" data-id="${t.id}">
      <div class="tp-top">
        <span class="tp-name" title="${转义(t.名)}">${转义(t.名)}</span>
        <span class="tp-tag ${官方 ? 'off' : 'own'}">${官方 ? '官方' : '自备'}</span>
        <span class="tp-st ${t.状态}">${状态名[t.状态] || t.状态}</span>
      </div>
      <div class="tp-meta">${转义(t.类型名)} · ${活 ? '步骤：' + 转义(t.步骤) : (t.产物名 ? 转义(t.产物名) + ' · ' + (t.产物大小 / 1024).toFixed(0) + ' KB' : 转义(t.说明 || ''))} · ${时长(秒)}</div>
      <div class="tp-bar"><i class="${t.状态}" style="width:${百分比(t)}%"></i></div>
      ${t.状态 === 'error' ? `<div class="tp-err">${转义(t.错误.split('\n')[0])}</div>` : ''}
      <div class="tp-acts">${动作.join('')}</div>
    </div>`;
  }).join('');
}

export function 绑面板事件() {
  const p = document.getElementById('taskPanel');
  if (!p) return;
  p.addEventListener('click', async (e) => {
    const 关 = e.target.closest('#tpClose');
    if (关) { 开面板(false); return; }
    const 钮 = e.target.closest('.tp-btn');
    if (!钮) return;
    const t = 取(钮.dataset.id);
    if (!t) return;
    const a = 钮.dataset.a;
    if (a === 'view') 回调.打开日志(t);
    else if (a === 'pause') 暂停(t);
    else if (a === 'resume') 继续(t);
    else if (a === 'cancel') { await 取消(t, { 取消官方: 回调.取消官方 }); }
    else if (a === 'del') {
      if (t.状态 === 'running' || t.状态 === 'paused') await 取消(t, { 取消官方: 回调.取消官方 });
      删除(t);
    } else if (a === 'save') 回调.下载(t);
  });
}
