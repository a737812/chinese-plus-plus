# Chinese++ 源码（可自托管）

在线版：https://codes-forum.pages.dev/cxx/

## 这是什么

一个纯前端的「中文 C++ 工作台」：中文关键字翻译 → 真编译器 / 真打包。
没有构建步骤，没有 npm 依赖，双击 index.html 用静态服务器打开就能跑。

## 目录

```
static/cxx/     编辑器全部代码（约 5000 行，无压缩）
  index.html    界面骨架
  app.js        主逻辑：编辑、运行、打包、存档、模板
  lang.js       中文关键字表 + 工程类型定义
  project.js    工程生成器：把源码变成能编译的 Gradle/CMake/Make 工程
  cloud.js      用自己的 GitHub 令牌打包（GitHub Actions）
  official.js   用官方令牌打包（走本站服务端）：提交 / 跟踪 / 取消
  tasks.js      后台构建任务：关窗继续跑、暂停跟踪、取消、删除
  interp.js     离线解释器（只覆盖 C 子集，明确标注）
  store.js      本地存储 + 存档
  templates.js  模板库
  run-worker.js Web Worker 里跑解释器
  format.js     缩进重排
  style.css     样式
vendor/codemirror/  代码编辑器（CodeMirror 5，MIT）
```

## 自己跑起来

```bash
cd src
python3 -m http.server 8080
# 打开 http://localhost:8080/static/cxx/
```

注意：**运行和打包依赖服务端接口**，本地打开只能编辑和离线解释。
- 运行：`POST /sandbox/api/run`（远端 gcc）
- 官方令牌打包：`POST /cxx/api/build`
- 自备令牌打包：浏览器直连 api.github.com，不需要服务端

想完全离线用，得自己起一套 gcc 编译服务和 GitHub 令牌代理。

## 后台构建任务

一次云端打包 2~5 分钟，构建不绑在弹窗上：

- 关掉弹窗、刷新页面，构建都照跑（官方任务靠服务端任务号续跟）；
- 顶栏「后台任务 N」按钮点开是任务列表，标了「官方 / 自备」；
- 每个任务能看日志、暂停跟踪、取消（真让云端停下）、删除、下载；
- 用自备令牌时，产物要到你自己仓库的 Actions 页面下载（GitHub 的产物地址没有跨域头，浏览器直连会被拦）。

任务列表存在浏览器 localStorage，不上传。

## 许可

代码 MIT。中文关键字表参考 ChinesePython 官方文档（关键字本身是语言事实，不构成侵权）。
