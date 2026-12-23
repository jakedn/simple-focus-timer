// Helpers for the browser checks. They open a real Chrome, click and type the
// way a person would, and look at what happens. No packages needed.
//
// Chrome opens with its own empty profile, so your tabs and settings are safe.

import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const APP = join(import.meta.dirname, '..', 'public');
const CHROME = process.env.CHROME ?? (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : 'google-chrome');
const TYPES = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
};

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const temporary = (name) => {
  const folder = mkdtempSync(join(tmpdir(), `simple-focus-timer-${name}-`));
  process.on('exit', () => {
    try { rmSync(folder, { recursive: true, force: true }); } catch { /* Chrome may still be closing */ }
  });
  return folder;
};

// ---- Results ----

const results = [];

export function check(name, passed, detail = '') {
  results.push(Boolean(passed));
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `  [${detail}]`}`);
}

export function finish() {
  const passed = results.filter(Boolean).length;
  console.log(`${passed} of ${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
}

// ---- The site ----

// Serves a throwaway copy of the app. Like Cloudflare, it sends /index.html to /.
// Set `wait` to make every answer that many milliseconds late.
export async function serve(port) {
  const folder = temporary('site');
  cpSync(APP, folder, { recursive: true });

  const site = { folder, url: `http://timer.localhost:${port}/`, wait: 0 };
  const server = createServer(async (request, response) => {
    await sleep(site.wait);
    const { pathname } = new URL(request.url, 'http://localhost');
    if (pathname === '/index.html') return response.writeHead(308, { location: '/' }).end();
    const file = join(folder, pathname === '/' ? 'index.html' : pathname);
    if (!existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[extname(file)] }).end(readFileSync(file));
  });
  site.start = () => new Promise((done) => server.listen(port, '127.0.0.1', done));
  site.stop = () => new Promise((done) => { server.close(done); server.closeAllConnections(); });

  await site.start();
  return site;
}

// ---- Chrome ----

export async function launch(port) {
  if (process.platform === 'linux') {
    // A bare test screen has nothing to manage its windows. A desktop does.
    const manager = spawn('openbox', [], { stdio: 'ignore' });
    manager.on('error', () => {});
    process.on('exit', () => manager.kill());
    await sleep(800);
  }
  const chrome = spawn(CHROME, [
    '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${temporary('chrome')}`, `--remote-debugging-port=${port}`, 'about:blank',
  ], { stdio: 'ignore' });
  process.on('exit', () => chrome.kill());

  const ask = async (path) => (await fetch(`http://127.0.0.1:${port}/json/${path}`)).json();
  const pages = async () => (await ask('list')).filter((target) => target.type === 'page');
  let first;
  for (let tries = 0; !first && tries < 100; tries++) {
    await sleep(200);
    [first] = await pages().catch(() => []);
  }
  if (!first) throw new Error('Chrome did not start');
  await sleep(1000);

  return {
    page: await connect(first),

    // The countdown window, once it is open.
    async floating() {
      return connect((await pages()).find((target) => target.url === 'about:blank'));
    },

    async allowNotifications(url) {
      const browser = new Page((await ask('version')).webSocketDebuggerUrl);
      await browser.send('Browser.grantPermissions', { permissions: ['notifications'], origin: new URL(url).origin });
    },
  };
}

async function connect(target) {
  const page = new Page(target.webSocketDebuggerUrl);
  for (const area of ['Inspector', 'Runtime', 'Log', 'Page']) await page.send(`${area}.enable`);
  return page;
}

class Page {
  events = [];
  #waiting = new Map();
  #count = 0;
  #gone = false;

  constructor(address) {
    this.socket = new WebSocket(address);
    this.ready = new Promise((done) => { this.socket.onopen = done; });
    this.socket.onclose = () => this.#stop();
    this.socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === 'Inspector.targetCrashed') return this.#stop();
      if (!message.id) return this.events.push(message);
      this.#waiting.get(message.id)?.done(message);
      this.#waiting.delete(message.id);
    };
  }

  // Without this, a check would wait forever for a page that crashed.
  #stop() {
    this.#gone = true;
    for (const { fail } of this.#waiting.values()) fail(new Error('Chrome crashed or closed the page'));
    this.#waiting.clear();
  }

  // Sends Chrome one DevTools command.
  async send(method, params = {}) {
    await this.ready;
    if (this.#gone) throw new Error('Chrome crashed or closed the page');
    const id = ++this.#count;
    const answer = new Promise((done, fail) => this.#waiting.set(id, { done, fail }));
    this.socket.send(JSON.stringify({ id, method, params }));
    return answer;
  }

  // Runs code in the page and gives back the result.
  async run(expression) {
    const { result } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    const problem = result?.exceptionDetails;
    if (problem) throw new Error(problem.exception?.description ?? problem.text);
    return result?.result?.value;
  }

  // Opens an address. Gives back Chrome's error, if there is one.
  async open(url) {
    const { result } = await this.send('Page.navigate', { url });
    await sleep(1500);
    await this.until('document.readyState === "complete"'); // a slow server or network takes longer
    return result?.errorText;
  }

  // A real click, which Chrome counts as the person's own.
  async click(selector) {
    const [x, y, width] = await this.run(`(() => {
      const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2, box.width];
    })()`);
    if (!width) throw new Error(`${selector} is not visible`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }
  }

  async press(key, code, number, text) {
    const which = { key, code, windowsVirtualKeyCode: number };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...which, ...(text && { text }) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...which });
    await sleep(200);
  }

  // Waits until something is true in the page.
  async until(expression, limit = 30_000) {
    for (const end = Date.now() + limit; Date.now() < end; await sleep(50)) {
      if (await this.run(`Boolean(${expression})`)) return true;
    }
    return false;
  }

  // Lets a check see the app's sound (sounds[0]), measure it (loudness()) and
  // see its notifications (notes). Call it before opening the page.
  async watch() {
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const sounds = [], notes = [];
      window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          sounds.push(this);
          this.meter = new AnalyserNode(this, { fftSize: 1024 });
          this.meter.connect(super.destination);
        }
        get destination() { return this.meter ?? super.destination; }
      };
      function loudness() {
        if (sounds[0]?.state !== 'running') return 0;
        const wave = new Float32Array(1024);
        sounds[0].meter.getFloatTimeDomainData(wave);
        return Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length);
      }
      window.Notification = class extends Notification {
        constructor(title, options) { super(title, options); notes.push(this); }
      };
    ` });
  }

  problems() {
    return this.events
      .filter(({ method, params }) => method === 'Runtime.exceptionThrown'
        || (method === 'Log.entryAdded' && params.entry.level === 'error'))
      .map(({ params }) => params.exceptionDetails?.exception?.description ?? params.entry.text);
  }
}
