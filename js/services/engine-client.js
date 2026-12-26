function compute(job, done, progress) {
  let dead = false, worker = null;
  const local = () => setTimeout(() => { if (!dead) done(runJob(job)); }, 40);
  try {
    worker = new Worker(new URL('./js/engine-worker.js', document.baseURI));
    worker.onmessage = e => {
      if ('progress' in e.data) { if (!dead && progress) progress(e.data.progress); return; }
      worker.terminate();
      if (e.data && e.data.error) { if (!dead) local(); return; }
      if (!dead) done(e.data.result);
    };
    worker.onerror = e => { e.preventDefault(); worker.terminate(); if (!dead) local(); };
    worker.postMessage(job);
  } catch (e) { local(); }
  return { cancel() { dead = true; if (worker) worker.terminate(); } };
}
