# 九子棋（jiuziqi）

**当前版本：1.16.2 · 分析主页与模块化工作区**

- [打开分析主页](https://chudoga.github.io/jiuziqi/)
- [棋局分析](./analysis.html) · [开始对弈](./play.html) · [残局题库](./puzzles.html) · [局面编辑](./editor.html)
- [1.15 历史版本](./jiuziqi-1.15.html)

## 页面架构
- `index.html`：默认进入棋局分析，是应用主页面。
- `analysis.html`：棋局分析独立入口。
- `play.html`：对弈入口。
- `puzzles.html`：残局题库入口。
- `editor.html`：局面编辑入口。
- `workspace.html`：共享 DOM 模板；`js/entry.js` 装载模板与模块。

## 模块
- `js/core.js`：规则、局面状态、搜索与分析算法。
- `js/board.js`：棋盘绘制、动画和交互。
- `js/services/storage.js`：偏好与存档存储接口、版本迁移。
- `js/services/indexeddb.js`：IndexedDB 持久化镜像与缺失数据恢复。
- `js/services/session.js`：跨页面会话状态。
- `js/services/engine-client.js`：Worker 调度、取消与本地回退。
- `js/ui/dialogs.js`：通用 DOM、弹窗和提示。
- `js/features/analysis.js`：实时分析、Multi-PV、棋谱导航和局势曲线。
- `js/features/editor.js`：局面编辑、合法性校验和 FEN。
- `js/features/puzzles.js`：题库和挑战流程。
- `js/features/replay.js`：棋谱回放与收藏夹。
- `js/features/research.js`：研究存档、分支和完整存档导入导出。
- `js/features/settings.js`：设置、教程、菜单和主题。
- `js/app.js`：应用状态协调、主循环与页面启动。

## 跨页面状态
页面切换会保存局面、AI 设置、棋谱主线、研究状态和计时信息。localStorage 保留同步兼容路径，数据同时镜像到 IndexedDB；启动时优先恢复缺失数据。

Service Worker 缓存页面、模板与模块。1.15 及更早历史版本文件不覆盖。
