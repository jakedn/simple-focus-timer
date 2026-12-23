// How the alarm behaves: noise for the ring time, then everything carries on by
// itself. Takes about two and a half minutes, because it waits in real time.
import { check, finish, launch, serve, sleep } from './lib.mjs';

const url = process.env.SITE ?? (await serve(8142)).url;
const { page, allowNotifications } = await launch(9542);
await allowNotifications(url);
await page.watch();
await page.open(url);

await page.click('[data-do=test]');
await sleep(1000);
check('Test the alarm shows a notification', await page.run('notes[0]?.title') === 'This is how an alarm looks');
await sleep(5000);

await page.click('.go');
await sleep(3500);
for (const [says, ringFor] of [['break', 5], ['work', 10]]) {
  await page.run(`state = { ...state, ringFor: ${ringFor}, endsAt: Date.now() - 5 }`); // the time is up
  await page.until('state.alarm?.ringing');
  const since = await page.run('state.alarm.since');
  const { heard, flashed } = await page.run(`(async () => {
    const { since } = state.alarm;
    let heard = 0, flashed = 0;
    while (Date.now() - since < ${ringFor * 1000 + 2500}) {
      if (loudness() > 0.01) heard = Date.now() - since;
      if (state.alarm.ringing) flashed = Date.now() - since;
      await new Promise((done) => setTimeout(done, 25));
    }
    return { heard, flashed };
  })()`);
  const [noise, flashing] = [heard, flashed].map((time) => time - ringFor * 1000);
  check(`${says}: the noise stops after ${ringFor} seconds`, noise > -500 && noise < 250, `${heard / 1000} s`);
  check(`${says}: the flashing stops with it`, flashing > -200 && flashing < 300, `${flashed / 1000} s`);
  check(`${says}: the next timer is already running`,
    await page.run(`state.mode === '${says}' && Core.timeLeft(state, Date.now()) > 0`));

  if (says === 'break') {
    check('the alarm sends a notification', await page.run('notes.at(-1).title') === 'Take a break');
    await sleep(since + 61_500 - Date.now());
    check('after a minute the countdown is back, with no click', await page.run('state.alarm === null'));
  } else {
    await page.run('notes.at(-1).onclick()');
    check('a click on the notification silences it', await page.run('state.alarm === null'));
  }
}

await page.run(`send('stop')`);
await page.open(`${url}?fast`);
await page.click('[name=work][value="10"]');
await page.click('.go');
check('three rounds run with no click at all', await page.until('state.count === 3', 60_000));
check('no errors', page.problems().length === 0, page.problems().join(' | '));
finish();
