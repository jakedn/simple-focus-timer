// One full round: start, alarm, break, back to work, then every button.
// With ?fast a minute lasts a second.
import { check, finish, launch, serve, sleep } from './lib.mjs';

const url = process.env.SITE ?? (await serve(8141)).url;
const { page, floating } = await launch(9541);
await page.watch();
await page.open(`${url}?fast`);

const mode = () => page.run('state.mode');
const says = () => page.run('state.alarm?.says');
const count = () => page.run('state.count');
const sound = () => page.run('sounds[0]?.state');
const left = () => page.run('Core.timeLeft(state, Date.now())');

await page.click('[name=work][value="10"]');
await page.click('.go');
await sleep(250);
check('Start begins work', await mode() === 'work');
check('Start plays one ring', await sound() === 'running');
await sleep(900);
check('the floating countdown opens', await page.run('Floating.page() !== null'));
await sleep(2000);
check('the ring ends and lets go of the speakers', await sound() === 'suspended');

await page.until('state.alarm');
check('the alarm says take a break, and the break is running', await says() === 'break' && await mode() === 'break');
check('one session is counted', await count() === 1);
await sleep(300);
check('the bell rings', await page.run('loudness()') > 0.01 && !(await page.run('Alarm.blocked')));
check('the screen is kept awake in the break', await page.run('Floating.isAwake()'));
await (await floating()).click('.alarm');
await sleep(600);
check('a click on the floating window silences it', await says() === undefined && await mode() === 'break');
check('and the sound stops', await sound() === 'suspended');

await page.until('state.alarm');
check('the next alarm says back to work, with nothing to press', await says() === 'work' && await mode() === 'work');
await sleep(300);
check('the screen is kept awake while the bell rings', await page.run('Floating.isAwake()'));
await page.click('.alarm');
check('a click on the page silences it too', await says() === undefined);
check('and the screen may sleep again', !(await page.run('Floating.isAwake()')));

await sleep(900);
await page.click('#here [data-do=pause]');
const before = await left();
await sleep(2200);
check('Pause holds the time', await mode() === 'paused' && await left() === before);
await page.click('#here [data-do=pause]');
check('Resume carries on', await mode() === 'work');
await page.click('#here [data-do=skip]');
check('Skip goes to the break, with no alarm and nothing counted',
  await mode() === 'break' && await says() === undefined && await count() === 1);

await page.run('documentPictureInPicture.window.close()');
await sleep(500);
check('closing the countdown keeps the timer running', await mode() === 'break' && await page.run('Floating.page() === null'));
await page.click('.reopen');
await sleep(1200);
check('Reopen countdown brings it back', await page.run('Floating.page() !== null'));

if (await says()) await page.click('.alarm');
await page.click('#here [data-do=stop]');
await sleep(500);
check('Stop goes back to the start and keeps the count', await mode() === 'setup' && await count() === 1);
check('and closes the countdown', await page.run('documentPictureInPicture.window === null'));
check('no errors', page.problems().length === 0, page.problems().join(' | '));
finish();
