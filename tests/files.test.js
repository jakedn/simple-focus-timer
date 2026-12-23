// One missing file would stop the whole offline copy, so check the list.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'public');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const list = [...read('sw.js').match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'(.*?)'/g)].map((m) => m[1]);

test('the offline list is exactly what is in public/', () => {
  const files = fs.readdirSync(root, { recursive: true })
    .filter((file) => fs.statSync(path.join(root, file)).isFile())
    .filter((file) => file !== 'sw.js' && !path.basename(file).startsWith('.')) // like .DS_Store on a Mac
    .map((file) => (file === 'index.html' ? './' : file));
  assert.deepEqual(list.toSorted(), files.toSorted());
});

test('everything the page and the manifest use is on the offline list', () => {
  const page = [...read('index.html').matchAll(/(?:src|href)="(.*?)"/g)].map((m) => m[1]);
  const icons = JSON.parse(read('manifest.webmanifest')).icons.map((icon) => icon.src);
  for (const file of [...page, ...icons]) assert.ok(list.includes(file), file);
});
