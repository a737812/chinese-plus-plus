// 云端构建：把工程推到 GitHub，让 Actions 里的真编译器产出真产物
//
// 为什么必须这么做：浏览器里没有 gcc / NDK / Gradle，任何在页面里「生成 APK」
// 的做法都只能是拼一个 zip。要真的 .apk / 真 ELF，代码必须离开浏览器，
// 到一台装了工具链的机器上编译。GitHub Actions 免费给 2000 分钟/月，
// 私有仓库也能用，产物通过 artifact 传回来。
//
// 这里只做四件事：建仓库、推文件、触发 workflow、把 artifact 里的产物取回来。
// 令牌只存在浏览器 localStorage，不上传任何服务器。

// 默认打官方地址；本地联调时可以用 window.CXX_GH_API 指到假服务，
// 这样推送 / 触发 / 轮询 / 下载 artifact 整条链路都能在没账号的情况下测。
const API = (typeof window !== 'undefined' && window.CXX_GH_API) || 'https://api.github.com';
const 工作流 = 'cxx-build.yml';
const 分支 = 'main';

const 键 = 'cxx.gh.v1';

export function 读连接() {
  try {
    const o = JSON.parse(localStorage.getItem(键) || 'null');
    return o && o.令牌 ? o : null;
  } catch {
    return null;
  }
}

export function 存连接(令牌, login) {
  localStorage.setItem(键, JSON.stringify({ 令牌, login }));
}

export function 清连接() {
  localStorage.removeItem(键);
}

function 睡(毫秒) {
  return new Promise((r) => setTimeout(r, 毫秒));
}

function b64(字节) {
  let 串 = '';
  const 块 = 0x8000;
  for (let i = 0; i < 字节.length; i += 块) {
    串 += String.fromCharCode.apply(null, 字节.subarray(i, i + 块));
  }
  return btoa(串);
}

async function gh(路径, { 令牌, 方法 = 'GET', 体 } = {}) {
  const r = await fetch(API + 路径, {
    method: 方法,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + 令牌,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(体 ? { 'Content-Type': 'application/json' } : {}),
    },
    body: 体 ? JSON.stringify(体) : undefined,
  });
  if (!r.ok) {
    let 原因 = '';
    try {
      const j = await r.json();
      原因 = j.message || '';
      if (j.errors && j.errors.length) 原因 += '（' + j.errors.map((e) => e.message || e.code).join('; ') + '）';
    } catch { /* 不是 JSON 就算了 */ }
    const e = new Error(`GitHub ${r.status}${原因 ? '：' + 原因 : ''}`);
    e.状态 = r.status;
    throw e;
  }
  return r.status === 204 ? null : r.json();
}

/* ---------------- ZIP 读取（取回 artifact 用） ----------------
   artifact 是一个 zip，里面才是 apk / elf。浏览器自带 DecompressionStream，
   不用再引第三方库。只支持 store 和 deflate，GitHub 只用这两种。 */
export async function 解压ZIP(字节) {
  const dv = new DataView(字节.buffer, 字节.byteOffset, 字节.byteLength);
  let 尾 = -1;
  const 下限 = Math.max(0, 字节.length - 66000);
  for (let i = 字节.length - 22; i >= 下限; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { 尾 = i; break; }
  }
  if (尾 < 0) throw new Error('不是有效的 ZIP');

  const 条数 = dv.getUint16(尾 + 10, true);
  let 位 = dv.getUint32(尾 + 16, true);
  const 表 = [];

  for (let i = 0; i < 条数; i++) {
    if (dv.getUint32(位, true) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
    const 压缩法 = dv.getUint16(位 + 10, true);
    const 压缩长 = dv.getUint32(位 + 20, true);
    const 原名长 = dv.getUint16(位 + 28, true);
    const 扩展长 = dv.getUint16(位 + 30, true);
    const 注释长 = dv.getUint16(位 + 32, true);
    const 本地偏移 = dv.getUint32(位 + 42, true);
    const 名 = new TextDecoder().decode(字节.subarray(位 + 46, 位 + 46 + 原名长));
    表.push({ 名, 压缩法, 压缩长, 本地偏移 });
    位 += 46 + 原名长 + 扩展长 + 注释长;
  }

  const 出 = new Map();
  for (const e of 表) {
    if (e.名.endsWith('/')) continue;
    const 头 = e.本地偏移;
    const 名长 = dv.getUint16(头 + 26, true);
    const 扩长 = dv.getUint16(头 + 28, true);
    const 起 = 头 + 30 + 名长 + 扩长;
    const 数据 = 字节.subarray(起, 起 + e.压缩长);
    if (e.压缩法 === 0) {
      出.set(e.名, 数据);
    } else if (e.压缩法 === 8) {
      const 流 = new Blob([数据]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      出.set(e.名, new Uint8Array(await new Response(流).arrayBuffer()));
    } else {
      throw new Error(`不支持的压缩方式 ${e.压缩法}（${e.名}）`);
    }
  }
  return 出;
}

/* ---------------- 令牌 ---------------- */
export async function 校验令牌(令牌) {
  const 我 = await gh('/user', { 令牌 });
  return { login: 我.login, 名: 我.name || 我.login };
}


/** 空仓库先造初始提交，再等 ref 出现。返回默认分支的头 sha。 */
async function 确保有提交(全名, 令牌, 默认分支, 日志 = () => {}) {
  for (let i = 0; i < 8; i++) {
    try {
      const r = await gh(`/repos/${全名}/git/ref/heads/${默认分支}`, { 令牌 });
      if (r && r.object && r.object.sha) return r.object.sha;
    } catch (e) {
      if (e.状态 !== 404 && e.状态 !== 409) throw e;
      if (i === 0) {
        日志('仓库是空的，先建一个初始提交');
        try {
          await gh(`/repos/${全名}/contents/README.md`, {
            令牌, 方法: 'PUT',
            体: { message: 'init', content: b64(new TextEncoder().encode('Chinese++ 云端构建仓库')) },
          });
        } catch (err) {
          if (err.状态 !== 422) throw err; // 422 = 文件已存在，忽略
        }
      }
    }
    await 睡(1200);
  }
  throw new Error('仓库初始化失败：GitHub 一直返回「仓库是空的」，去仓库页面手动点一下 README 再试');
}

/* ---------------- 主流程 ---------------- */
export async function 云端构建({ 令牌, 仓库, 文件们, 后缀们, 日志 = () => {}, 步骤 = () => {}, 信号, 闸门 }) {
  const 我 = await 校验令牌(令牌);
  const 全名 = `${我.login}/${仓库}`;

  步骤('仓库');
  日志(`账号 ${我.login}，仓库 ${全名}`);

  let 有仓库 = true;
  let 默认分支 = 分支;
  try {
    const 信息 = await gh(`/repos/${全名}`, { 令牌 });
    默认分支 = 信息.default_branch || 分支;
  } catch (e) {
    if (e.状态 === 404) 有仓库 = false;
    else throw e;
  }
  if (!有仓库) {
    // auto_init 必须为 true：空仓库（没有任何提交）调 Git Data API 会 409。
    const 建 = await gh('/user/repos', {
      令牌, 方法: 'POST',
      体: { name: 仓库, private: true, auto_init: true, description: 'Chinese++ 云端构建（可删）' },
    });
    默认分支 = 建.default_branch || 分支;
    日志('已创建私有仓库');
  } else {
    日志('仓库已存在，复用');
  }

  // 空仓库（一个提交都没有）不能直接调 Git Data API：blobs 会 409。
  // 先落一个文件造出初始提交，再等 ref 真的出现——GitHub 这边有几秒延迟。
  let 头 = await 确保有提交(全名, 令牌, 默认分支, 日志);

  步骤('推送');
  // 每个文件一个 blob，再一次提交。工程最多几十个文件，够快也不会撞 API 限制。
  const 树 = [];
  let 序 = 0;
  for (const [名, 内容] of 文件们) {
    if (信号 && 信号.aborted) { const e = new Error('已取消'); e.取消 = true; throw e; }
    const 字节 = typeof 内容 === 'string' ? new TextEncoder().encode(内容) : 内容;
    let r;
    try {
      r = await gh(`/repos/${全名}/git/blobs`, {
        令牌, 方法: 'POST',
        体: { content: b64(字节), encoding: 'base64' },
      });
    } catch (e) {
      if (e.状态 !== 409) throw e;
      // 仓库刚初始化，再来一次
      头 = await 确保有提交(全名, 令牌, 默认分支, 日志);
      r = await gh(`/repos/${全名}/git/blobs`, {
        令牌, 方法: 'POST',
        体: { content: b64(字节), encoding: 'base64' },
      });
    }
    树.push({ path: 名, mode: '100644', type: 'blob', sha: r.sha });
    序++;
    if (序 % 5 === 0 || 序 === 文件们.length) 日志(`推送 ${序}/${文件们.length} 个文件`);
  }

  const 树结果 = await gh(`/repos/${全名}/git/trees`, { 令牌, 方法: 'POST', 体: { tree: 树 } });
  const 提交 = await gh(`/repos/${全名}/git/commits`, {
    令牌, 方法: 'POST',
    体: { message: `Chinese++ 构建 ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`, tree: 树结果.sha, parents: [头] },
  });
  await gh(`/repos/${全名}/git/refs/heads/${默认分支}`, {
    令牌, 方法: 'PATCH', 体: { sha: 提交.sha, force: true },
  });
  日志(`已提交 ${提交.sha.slice(0, 7)}`);

  步骤('触发');
  // 刚推上去的 workflow 需要几秒被索引，404 时重试
  let 触发 = false;
  for (let i = 0; i < 6 && !触发; i++) {
    try {
      await gh(`/repos/${全名}/actions/workflows/${工作流}/dispatches`, {
        令牌, 方法: 'POST', 体: { ref: 默认分支 },
      });
      触发 = true;
    } catch (e) {
      if (e.状态 !== 404) throw e;
      if (i === 5) throw new Error('找不到构建流程：仓库里没有 .github/workflows/cxx-build.yml');
      日志('等 GitHub 索引工作流…');
      await 睡(2500);
    }
  }

  const 起始 = Date.now() - 15000;
  步骤('编译');
  let 跑 = null;
  for (let i = 0; i < 200; i++) {
    if (信号 && 信号.aborted) { const e = new Error('已取消'); e.取消 = true; throw e; }
    if (闸门) await 闸门(); // 「暂停」时卡在这里，继续时放行
    await 睡(3000);
    const 列表 = await gh(`/repos/${全名}/actions/runs?event=workflow_dispatch&per_page=10`, { 令牌 });
    const 候选 = (列表.workflow_runs || []).filter(
      (r) => r.path && r.path.endsWith(工作流) && new Date(r.created_at).getTime() >= 起始,
    );
    跑 = 候选[0] || 跑;
    if (!跑) { 日志('等待任务排队…'); continue; }
    if (跑.status !== 'completed') {
      日志(`构建中（${跑.status}）… ${Math.round((Date.now() - 起始) / 1000)}s`);
      continue;
    }
    if (跑.conclusion !== 'success') {
      const e = new Error(`构建失败：${跑.conclusion}\n日志：${跑.html_url}`);
      e.日志页 = 跑.html_url;
      throw e;
    }
    break;
  }
  if (!跑 || 跑.status !== 'completed') throw new Error('构建超时（10 分钟），去仓库的 Actions 页面看进度');

  步骤('下载');
  const 产物表 = await gh(`/repos/${全名}/actions/runs/${跑.id}/artifacts`, { 令牌 });
  const 产物 = (产物表.artifacts || []).find((a) => a.name === 'build') || (产物表.artifacts || [])[0];
  if (!产物) throw new Error('构建成功但没有产物：检查工作流里的「收集产物」步骤');

  // 跨域重定向时浏览器会自动去掉 Authorization，签名地址不需要它。
  // 但 GitHub 会 302 到 Azure Blob，那边没有 CORS 头 → 浏览器直连必然 "Failed to fetch"。
  // 这不是网络抖动，是浏览器的硬限制，所以退化成「去 Actions 页面下载」，并说清楚原因。
  let 压缩包;
  try {
    压缩包 = await fetch(`${API}/repos/${全名}/actions/artifacts/${产物.id}/zip`, {
      headers: { Authorization: 'Bearer ' + 令牌 },
    });
  } catch (e) {
    const 错 = new Error('产物要到你自己的仓库下载：浏览器的跨域限制挡住了 GitHub 的产物地址');
    错.手动 = {
      名: '产物（在 GitHub）',
      大小: 产物.size_in_bytes || 0,
      页: 跑.html_url,
    };
    throw 错;
  }
  if (!压缩包.ok) throw new Error(`下载产物失败：HTTP ${压缩包.status}`);
  const 内容 = await 解压ZIP(new Uint8Array(await 压缩包.arrayBuffer()));

  const 候选们 = [...内容.entries()].filter(([名]) => 后缀们.some((x) => 名.toLowerCase().endsWith(x)));
  if (!候选们.length) {
    throw new Error(`产物里没有 ${后缀们.join(' / ')}：实际有 ${[...内容.keys()].join(', ') || '空'}`);
  }
  // release 优先（签过名的），其次按体积取最大的那个
  候选们.sort((a, b) => {
    const 甲 = /release/i.test(a[0]) ? 0 : 1;
    const 乙 = /release/i.test(b[0]) ? 0 : 1;
    return 甲 - 乙 || b[1].length - a[1].length;
  });
  const [名, 字节] = 候选们[0];

  return {
    文件: 字节,
    名: 名.split('/').pop(),
    大小: 字节.length,
    仓库地址: `https://github.com/${全名}`,
    运行页: 跑.html_url,
    全部: [...内容.keys()],
  };
}
