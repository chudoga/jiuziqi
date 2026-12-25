# 九子棋（jiuziqi）

九子棋项目，提供人机对弈、引擎分析、棋谱复盘、残局挑战与局面研究。

## 当前版本

**1.16 · 多页面模块化版**

- [打开九子棋 1.16](https://chudoga.github.io/jiuziqi/)
- [开始对弈](./play.html?view=play)
- [棋局分析](./analysis.html)
- [残局题库](./puzzles.html)
- [局面编辑](./editor.html)
- [1.15 稳定版](./jiuziqi-1.15.html)

## 1.16 页面与资源结构

- `index.html`：独立首页与功能入口。
- `play.html`：共享棋局工作区。
- `analysis.html`、`puzzles.html`、`editor.html`：独立页面入口，分别打开分析、题库和编辑模式。
- `css/app.css`：应用样式。
- `js/core.js`：棋规与核心状态逻辑。
- `js/sound.js`：音频与音乐逻辑。
- `js/board.js`：棋盘绘制、动画与输入交互。
- `js/engine-worker.js`：独立 Web Worker 引擎执行入口。
- `js/app.js`：应用交互、对弈、分析、题库、编辑器和存档流程。
- `manifest.webmanifest`、`sw.js`：PWA 安装与离线缓存。

本阶段完成页面入口、棋盘层与静态资源拆分，并保留 1.15 的完整工作区作为共享运行核心。引擎搜索、棋盘渲染、研究数据服务和页面专属 UI 仍需继续解耦；当前不宣称已完成彻底的模块化重写。

## 历史版本

1.15 及更早版本文件保留，不覆盖历史实现。
