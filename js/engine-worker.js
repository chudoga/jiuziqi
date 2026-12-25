importScripts('./core.js');
onmessage = e => {
  try {
    const result = runJob(e.data, progress => postMessage({ progress }));
    postMessage({ result });
  } catch (error) {
    postMessage({ error: String(error && error.message || error) });
  }
};