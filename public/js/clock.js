// Calls back once a second. It ticks in a worker, because Chrome slows down
// timers in pages you can't see, sometimes to one check a minute.

const Clock = (() => {
  const TICK = 'setInterval(() => postMessage(null), 1000)';
  let worker = null;
  let backup = null;

  function start(onTick) {
    if (worker || backup) return;
    const useBackup = () => { stop(); backup = setInterval(onTick, 1000); };
    try {
      worker = new Worker(URL.createObjectURL(new Blob([TICK], { type: 'text/javascript' })));
      worker.onmessage = onTick;
      worker.onerror = useBackup;
    } catch {
      useBackup();
    }
  }

  function stop() {
    worker?.terminate();
    clearInterval(backup);
    worker = backup = null;
  }

  return { start, stop };
})();
