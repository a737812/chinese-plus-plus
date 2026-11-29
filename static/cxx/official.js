// 官方令牌构建：不需要 GitHub 账号，也不需要令牌
//
// 令牌在服务端（Worker secret）里，浏览器全程看不到它。
// 这边只做三件事：交任务、跟踪进度、把产物取回来。
// 好处是「谁都能打包」；代价是官方额度有限，所以有排队和限流。
//
// 拆成「提交」和「跟踪」两半，是为了让构建能在关掉弹窗后继续：
// 任务号存在本地，刷新页面也能接着跟（任务本身跑在 GitHub 上）。

const 根 = '/cxx/api/build';

function 睡(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** 提交任务，拿到任务号。工程文件在这一步就交给服务端了。 */
export async function 提交官方({ 类型, 文件们, 日志 = () => {} }) {
  // 二进制（图标、keystore）转 base64，第三个位置标 1
  const 文件 = 文件们.map(([名, 内容]) =>
    typeof 内容 === 'string' ? [名, 内容] : [名, 转b64(内容), 1],
  );

  const r = await fetch(根, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ 类型, 文件 }),
  });
  const 起 = await r.json().catch(() => ({ ok: false, message: '服务端返回了看不懂的东西' }));
  if (!r.ok || !起.ok) throw new Error(起.message || `提交失败（HTTP ${r.status}）`);

  日志(`任务 ${起.id}${起.排队 ? `，前面还有 ${起.排队} 个在排队` : ''}`);
  日志('用官方令牌构建，不需要 GitHub 账号');
  return { id: 起.id, 排队: 起.排队 || 0 };
}

/**
 * 跟踪任务直到出结果。
 * 闸门：每次轮询前 await 一下，用来实现「暂停跟踪」；
 * 信号：中止（取消/删除任务）。
 */
export async function 跟踪官方(id, { 日志 = () => {}, 步骤 = () => {}, 信号, 闸门 } = {}) {
  const 截止 = Date.now() + 16 * 60 * 1000;
  let 已写 = 0;
  let 上次日志 = Date.now();

  while (Date.now() < 截止) {
    if (信号 && 信号.aborted) { const e = new Error('已取消'); e.取消 = true; throw e; }
    if (闸门) await 闸门();
    await 睡(3000);

    let 进;
    try {
      const q = await fetch(`${根}/${id}`, { cache: 'no-store' });
      进 = await q.json();
      if (!q.ok || !进 || 进.ok === false) {
        throw new Error((进 && 进.message) || `HTTP ${q.status}`);
      }
    } catch (e) {
      // 网络抖一下不算失败，继续轮询
      日志('查询进度失败，重试：' + e.message, 'warn');
      continue;
    }

    if (进.status === 'canceled') {
      const e = new Error('任务已取消');
      e.取消 = true;
      throw e;
    }

    const 步 = 进.step === '准备' ? '仓库' : 进.step;
    if (步) 步骤(步);

    // 服务端日志一次可能给多行，按条数增量写，避免重复刷屏
    const 全 = 进.log || [];
    if (全.length < 已写) 已写 = 0; // 服务端截断过，从头写
    for (let i = 已写; i < 全.length; i++) { 日志(全[i]); 上次日志 = Date.now(); }
    已写 = 全.length;

    if (进.status === 'done') {
      const 名 = (进.file && 进.file.name) || '产物';
      日志(`✓ 编译完成，开始下载 ${名}`, 'ok');
      return { 名, 地址: `${根}/${id}/file`, 大小: (进.file && 进.file.size) || 0, 运行页: 进.run_url };
    }
    if (进.status === 'error') {
      const e = new Error(进.error || '构建失败');
      e.日志页 = 进.run_url;
      throw e;
    }
    if (Date.now() - 上次日志 > 90 * 1000) {
      日志('还在编译，云端没给新消息（关掉这个窗口也不影响）', 'dim');
      上次日志 = Date.now();
    }
  }
  throw new Error('等了 16 分钟还没好，去 GitHub 看进度');
}

/** 取消任务：让服务端把 GitHub 上的构建也停掉，别白烧额度。 */
export async function 取消官方(id) {
  const r = await fetch(`${根}/${id}/cancel`, { method: 'POST' });
  const j = await r.json().catch(() => ({ ok: false }));
  if (!r.ok || !j.ok) throw new Error(j.message || `取消失败（HTTP ${r.status}）`);
  return j;
}

function 转b64(字节) {
  let s = '';
  const 块 = 0x8000;
  for (let i = 0; i < 字节.length; i += 块) {
    s += String.fromCharCode.apply(null, Array.from(字节.subarray(i, i + 块)));
  }
  return btoa(s);
}
