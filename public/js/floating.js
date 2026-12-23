// The small countdown that stays on top of your other windows, and the lock
// that keeps the Mac awake in breaks and while the bell rings. Chrome only gives
// that lock to a window you can see, so the floating one has to ask for it.

const Floating = (() => {
  const SIZE = 'simple-focus-timer-size';
  let win = null;
  let lock = null;
  let asking = false;
  let wanted = false;

  const canOpen = () => 'documentPictureInPicture' in window;
  const page = () => win?.document ?? null;

  // Must be called from a click. Opening uses that click up, so do it last.
  async function open({ onOpen, onClose }) {
    if (win) return;
    const opened = win = await documentPictureInPicture.requestWindow(savedSize());
    const since = Date.now();
    opened.addEventListener('resize', () => {
      if (Date.now() - since > 1000) saveSize(); // skip the resizes from opening
    });
    opened.addEventListener('pagehide', () => {
      if (win === opened) { win = lock = null; onClose(); }
    });

    const doc = opened.document;
    doc.title = document.title;
    doc.documentElement.className = 'floating';
    doc.documentElement.lang = document.documentElement.lang;
    const loading = [];
    for (const sheet of document.querySelectorAll('link[rel=stylesheet], style')) {
      const copy = sheet.cloneNode(true);
      if (sheet.href) {
        copy.href = sheet.href; // the full address
        loading.push(new Promise((done) => { copy.onload = copy.onerror = done; }));
      }
      doc.head.append(copy);
    }
    await Promise.all(loading);
    onOpen(doc);
  }

  function close() {
    const old = win;
    win = lock = null;
    old?.close();
  }

  // Called on every tick, so it recovers by itself if the lock is lost.
  async function keepAwake(on) {
    wanted = on;
    if (!on) { lock?.release(); lock = null; return; }
    if (lock || asking || !win || win.document.hidden) return;
    asking = true;
    try {
      const got = await win.navigator.wakeLock.request('screen');
      got.addEventListener('release', () => { if (lock === got) lock = null; });
      if (wanted) lock = got; else got.release();
    } catch { /* refused, for example on low battery; the next tick asks again */ }
    asking = false;
  }

  // Chrome doesn't let a page choose the corner, only the size.
  function savedSize() {
    try { return JSON.parse(localStorage.getItem(SIZE)) ?? { width: 280, height: 200 }; }
    catch { return { width: 280, height: 200 }; }
  }
  function saveSize() {
    try { localStorage.setItem(SIZE, JSON.stringify({ width: win.innerWidth, height: win.innerHeight })); }
    catch { /* storage is off; it opens at the normal size next time */ }
  }

  return { canOpen, page, open, close, keepAwake, isAwake: () => lock !== null };
})();
