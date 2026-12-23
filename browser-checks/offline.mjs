// Works with no internet, and gets new versions without ever mixing two.
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, finish, launch, serve, sleep } from './lib.mjs';

const site = await serve(8144);
const { page } = await launch(9544);
const opens = async (path = '') => !(await page.open(site.url + path)) && await page.run('document.title') === 'Simple Focus Timer';
const label = () => page.run('document.querySelector("legend").textContent');

await opens();
await page.run('navigator.serviceWorker.ready.then(() => true)');
await sleep(800);
const saved = await page.run(`(async () => {
  const cache = await caches.open((await caches.keys())[0]);
  const files = await Promise.all((await cache.keys()).map((file) => cache.match(file)));
  return { files: files.length, redirected: files.filter((file) => file.redirected).length };
})()`);
check('the first visit saves the whole app', saved.files === 11 && saved.redirected === 0, `${saved.files} files`);

await site.stop();
check('it opens with the server gone', await opens());
check('/index.html opens too', await opens('index.html'));
await opens('?fast');
await page.click('[name=work][value="10"]');
await page.click('.go');
await sleep(1500);
check('the timer and the floating countdown work', await page.run('state.mode === "work" && Floating.page() !== null'));
await page.until('state.alarm');
await sleep(300);
check('the bell rings', await page.run('state.alarm.says === "break" && !Alarm.blocked'));
await page.run('send("stop")');

// A new version is uploaded.
const upload = (words) => {
  const file = join(site.folder, 'index.html');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/<legend>Work for.*?</, `<legend>${words}<`));
};
upload('Work for (new)');
await site.start();
await opens();
check('a new version shows the first time the app is opened', await label() === 'Work for (new)');
await site.stop();
await opens();
check('and is kept for when there is no internet', await label() === 'Work for (new)');

// An upload goes wrong, and a file is missing.
const [file, aside] = [join(site.folder, 'js/clock.js'), join(site.folder, 'aside')];
copyFileSync(file, aside);
rmSync(file);
upload('Work for (broken)');
await site.start();
await opens();
check('with a file missing on the server, it stays on the last whole version',
  await label() === 'Work for (new)' && await page.run('typeof Clock') === 'object');

// Everything is there again, but the server takes five seconds to answer.
copyFileSync(aside, file);
upload('Work for (late)');
site.wait = 5000;
await page.open('about:blank');
const asked = Date.now();
await page.open(site.url);
await page.until('document.readyState === "complete" && document.querySelector("legend")');
const took = (Date.now() - asked) / 1000;
check('with a very slow server, it opens the copy after three seconds', await label() === 'Work for (new)' && took < 5, `${took} s`);
await sleep(4000);
check('and the late answers don’t change the copy',
  (await page.run('caches.match("./").then((page) => page.text())')).includes('Work for (new)'));
site.wait = 0;
await opens();
check('the next opening gets the new version', await label() === 'Work for (late)');
finish();
