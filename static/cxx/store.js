/* Chinese++ · 本地存储层
   一个项目 = 类型 + 多文件 + 构建配置，全部落在浏览器里。
   保存分三层（localStorage → sessionStorage → 内存），任一层失败都不丢代码。

   存档 = 每次保存留一份快照，本地为主；同时异步传一份 gzip 压缩备份到云端
   （/archive/api，和中文 Python Studio 共用一套接口，靠 mode 前缀 cxx- 区分）。 */

const 键项目 = 'cxx.project.v2';
const 键缓存 = 'cxx.project.cache.v2';
const 键存档 = 'cxx.archive.v1';
const 键模板 = 'cxx.templates.v1';
const 键匿名 = 'cxx.anon.v1';

const 云接口 = '/archive/api';
const 存档上限 = 60;

let 内存项目 = null;

/* ---------------- 基础读写 ---------------- */
function 读(k) {
  try {
    const v = localStorage.getItem(k);
    if (v !== null) return v;
  } catch (e) {}
  try { return sessionStorage.getItem(k); } catch (e) {}
  return null;
}

function 写(k, 文本) {
  try { localStorage.setItem(k, 文本); return 'localStorage'; } catch (e) {}
  try { sessionStorage.setItem(k, 文本); return 'sessionStorage'; } catch (e) {}
  return 'memory';
}

function 解析(文本, 兜底) {
  if (!文本) return 兜底;
  try {
    const v = JSON.parse(文本);
    return v ?? 兜底;
  } catch (e) { return 兜底; }
}

/* ---------------- 匿名标识（云端备份用） ---------------- */
export function 取匿名ID() {
  try {
    let a = localStorage.getItem(键匿名);
    if (!a || !/^a-[0-9a-f]{16}$/.test(a)) {
      const 字节 = new Uint8Array(8);
      (globalThis.crypto || window.crypto).getRandomValues(字节);
      a = 'a-' + Array.from(字节, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(键匿名, a);
    }
    return a;
  } catch (e) { return ''; }
}

/* ---------------- 项目 ---------------- */
export function 读项目() {
  const 候选 = [读(键项目), 读(键缓存), 内存项目];
  for (const 文本 of 候选) {
    const 原 = 解析(文本, null);
    if (原 && Array.isArray(原.文件) && 原.文件.length && 原.类型) return 原;
  }
  return null;
}

export function 存项目(项目) {
  const 文本 = JSON.stringify(项目);
  内存项目 = 文本;
  return 写(键项目, 文本);
}

/* ---------------- 旧版数据迁移 ----------------
   v1 的存储是「一个类型一段代码 + 配置散在 cxx.cfg.* 里」。
   第一次打开新版时把它拼成一个项目，用户的代码不会因为改版丢掉。 */
export function 迁移旧版(主文件名表) {
  const 旧类型 = 解析(读('cxx.type'), '');
  const 旧代码 = 解析(读('cxx.codes'), null);
  if (!旧类型 || !旧代码 || typeof 旧代码 !== 'object') return null;
  const 代码 = 旧代码[旧类型];
  if (typeof 代码 !== 'string' || !代码.trim()) return null;
  const 配置 = {};
  const 映射 = { name: '应用名', pkg: '包名', ver: '版本', min: '最小SDK', target: '目标SDK' };
  for (const [旧键, 新键] of Object.entries(映射)) {
    const v = 解析(读('cxx.cfg.' + 旧键), null);
    if (v !== null && v !== '') 配置[新键] = v;
  }
  const abi = 解析(读('cxx.abi'), null);
  if (Array.isArray(abi) && abi.length) 配置.ABI = abi;
  return {
    类型: 旧类型,
    文件: [{ 名: 主文件名表[旧类型] || 'main.cpp', 代码 }],
    当前: 主文件名表[旧类型] || 'main.cpp',
    模板: 'migrated',
    配置,
  };
}

/* ---------------- 存档 ---------------- */
export function 读存档() {
  const v = 解析(读(键存档), []);
  return Array.isArray(v) ? v : [];
}

function 写存档(列表) {
  return 写(键存档, JSON.stringify(列表.slice(0, 存档上限)));
}

/** 记一条存档：本地立刻落盘，云端异步压缩备份（失败静默）。 */
export async function 记存档(mode, 项目, 标题) {
  const 文本 = JSON.stringify(项目);
  const 时间 = Date.now();
  const 条目 = {
    id: 'L' + 时间 + '-' + Math.random().toString(36).slice(2, 6),
    mode, title: 标题 || '未命名工程', time: 时间,
    项目: JSON.parse(文本),
    cloudId: null,
  };
  const 列表 = 读存档();
  // 内容完全一样就不重复记，免得自动保存把列表刷爆
  if (列表[0] && JSON.stringify(列表[0].项目) === 文本 && 列表[0].mode === mode) return 条目;
  列表.unshift(条目);
  写存档(列表);

  try {
    const 压缩 = await 压缩备份(文本);
    if (!压缩) return 条目;
    const 回 = await fetch(云接口 + '/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anon: 取匿名ID(), mode, title: 条目.title, data: 压缩, bytes: 文本.length }),
    });
    if (回.ok) {
      const 数据 = await 回.json();
      if (数据.ok && 数据.id) {
        条目.cloudId = 数据.id;
        const 现 = 读存档();
        const 目标 = 现.find((x) => x.id === 条目.id);
        if (目标) { 目标.cloudId = 数据.id; 写存档(现); }
      }
    }
  } catch (e) { /* 云端失败不影响本地 */ }
  return 条目;
}

export function 删存档条目(id) {
  写存档(读存档().filter((x) => x.id !== id));
}

export async function 删云端存档(id) {
  try {
    await fetch(云接口 + '/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anon: 取匿名ID(), id }),
    });
  } catch (e) {}
}

/** 云端存档列表（本地没有的旧记录）。 */
export async function 取云端存档(mode) {
  try {
    const 回 = await fetch(`${云接口}/list?anon=${encodeURIComponent(取匿名ID())}&limit=60`);
    if (!回.ok) return [];
    const 数据 = await 回.json();
    if (!数据.ok || !Array.isArray(数据.items)) return [];
    return 数据.items.filter((x) => x.mode === mode);
  } catch (e) { return []; }
}

/** 从云端取一份存档并解压成项目对象。 */
export async function 取云端项目(id) {
  try {
    const 回 = await fetch(云接口 + '/get', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anon: 取匿名ID(), id }),
    });
    const 数据 = await 回.json();
    if (!数据.ok || !数据.item || !数据.item.data) return null;
    const 文本 = await 解压备份(数据.item.data);
    if (!文本) return null;
    const 项目 = JSON.parse(文本);
    return 项目 && Array.isArray(项目.文件) ? 项目 : null;
  } catch (e) { return null; }
}

/* ---------------- gzip ---------------- */
export async function 压缩备份(文本) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const 字节 = new TextEncoder().encode(文本);
    const 流 = new Blob([字节]).stream().pipeThrough(new CompressionStream('gzip'));
    const 结果 = new Uint8Array(await new Response(流).arrayBuffer());
    let 二进制 = '';
    for (const b of 结果) 二进制 += String.fromCharCode(b);
    return btoa(二进制);
  } catch (e) { return null; }
}

export async function 解压备份(base64) {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const 二进制 = atob(base64);
    const 字节 = Uint8Array.from(二进制, (c) => c.charCodeAt(0));
    const 流 = new Blob([字节]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(流).text();
  } catch (e) { return null; }
}

/* ---------------- 自定义模板 ---------------- */
export function 读自定义模板() {
  const v = 解析(读(键模板), []);
  return Array.isArray(v) ? v : [];
}

export function 存自定义模板(模板) {
  const 列表 = 读自定义模板().filter((t) => t.id !== 模板.id);
  列表.unshift(模板);
  写(键模板, JSON.stringify(列表.slice(0, 40)));
  return 列表;
}

export function 删自定义模板(id) {
  const 列表 = 读自定义模板().filter((t) => t.id !== id);
  写(键模板, JSON.stringify(列表));
  return 列表;
}
