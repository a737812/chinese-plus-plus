/* Chinese++ · 运行线程
   解释器放在 Web Worker 里跑，好处有两个：
   1. 死循环不会把页面卡死——「停止」就是 terminate()，立刻断掉；
   2. 输出能边跑边回传，长程序不用等结束才看到东西。

   消息约定：
   进来 { 命令: '跑', 源, 输入, 步数上限 }
   出去 { 类: 'out', 文 } / { 类: 'done', 结果 } */

import { 运行 } from './interp.js';

self.onmessage = (事件) => {
  const 数据 = 事件.data || {};
  if (数据.命令 !== '跑') return;

  try {
    const 结果 = 运行(数据.源 || '', {
      输入: Array.isArray(数据.输入) ? 数据.输入 : [],
      步数上限: 数据.步数上限 || 3000000,
      输出: (文) => self.postMessage({ 类: 'out', 文 }),
    });
    self.postMessage({ 类: 'done', 结果 });
  } catch (e) {
    self.postMessage({
      类: 'done',
      结果: { ok: false, 输出: '', 错误: (e && e.message) || String(e), 行: (e && e.行) || null, 步数: 0 },
    });
  }
};
