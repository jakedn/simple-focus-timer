// Typing your own times, and the keyboard.
import { check, finish, launch, serve, sleep } from './lib.mjs';

const url = process.env.SITE ?? (await serve(8143)).url;
const { page } = await launch(9543);
await page.open(`${url}?fast`);

const BOX = '[name=work-other]';
const RING = '[name=ring]';
const work = () => page.run('times().workFor');
const mode = () => page.run('state.mode');
async function type(text, box = BOX) {
  await page.run(`document.querySelector('${box}').focus(), document.querySelector('${box}').select()`);
  await page.press('Backspace', 'Backspace', 8);
  if (text) await page.send('Input.insertText', { text });
}

await type('45');
check('typing a time clears the buttons',
  await work() === 45 && await page.run('[...document.querySelectorAll("[name=work]")].every((b) => !b.checked)'));
await page.click('[name=work][value="20"]');
check('a button clears the typed time', await work() === 20 && await page.run(`document.querySelector('${BOX}').value === ''`));
await type('7');
await type('');
check('an emptied box goes back to 25', await work() === 25);

for (const wrong of ['0', '301', '']) {
  await type(wrong, RING);
  await page.click('.go');
  await sleep(200);
  check(`a ring time of ${wrong || 'nothing'} is refused`, await mode() === 'setup');
}
await type('8', RING);

for (const wrong of ['0', '181', '2.5']) {
  await type(wrong);
  await page.click('.go');
  await sleep(200);
  check(`${wrong} minutes is refused`, await mode() === 'setup');
}

await page.click('[name=break][value="10"]');
await type('12');
await page.press('Enter', 'Enter', 13, '\r');
await sleep(1200);
check('Enter starts it, countdown included',
  await mode() === 'work' && await page.run('state.workFor === 12 && Floating.page() !== null'));
check('with the chosen break and the typed ring time', await page.run('state.breakFor === 10 && state.ringFor === 8'));

await page.run('document.activeElement.blur()');
await page.press(' ', 'Space', 32, ' ');
check('Space pauses', await mode() === 'paused');
await page.press(' ', 'Space', 32, ' ');
check('Space resumes', await mode() === 'work');
await page.until('state.alarm');
await page.press('Escape', 'Escape', 27);
check('Esc silences the alarm', await mode() === 'break' && await page.run('state.alarm === null'));

await page.run('send("stop")');
await page.open('about:blank');
await page.open(url);
const again = await page.run('JSON.stringify(Object.values(times()))');
check('all three times are remembered', again === '[12,10,8]', again);
check('the typed one in its box, the chosen one on its button',
  await page.run(`document.querySelector('${BOX}').value === '12' && !document.querySelector('[name=work]:checked')
    && document.querySelector('[name=break]:checked').value === '10' && document.querySelector('[name=break-other]').value === ''`));
await type('');
check('and an emptied box still goes back to 25', await work() === 25);
check('no errors', page.problems().length === 0, page.problems().join(' | '));
finish();
