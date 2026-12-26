'use strict';

(async function loadWorkspace() {
  const view = document.body.dataset.page || 'analysis';
  const response = await fetch('./workspace.html');
  if (!response.ok) throw new Error('工作区模板加载失败：' + response.status);

  document.body.innerHTML = await response.text();
  document.body.dataset.page = view;

  const scripts = [
    './js/core.js',
    './js/sound.js',
    './js/board.js',
    './js/services/storage.js',
    './js/services/indexeddb.js',
    './js/services/session.js',
    './js/ui/dialogs.js',
    './js/services/engine-client.js',
    './js/features/analysis.js',
    './js/features/editor.js',
    './js/features/puzzles.js',
    './js/features/replay.js',
    './js/features/research.js',
    './js/features/settings.js',
    './js/app.js'
  ];

  for (const src of scripts) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error('模块加载失败：' + src));
      document.body.appendChild(script);
    });
  }
})().catch(error => {
  document.body.innerHTML = '<main style="max-width:680px;margin:10vh auto;padding:24px;font:16px system-ui;color:#5d4037"><h2>九子棋暂时无法启动</h2><p></p><a href="./">返回分析主页</a></main>';
  document.querySelector('main p').textContent =
    error && error.message ? error.message : '未知加载错误';
});