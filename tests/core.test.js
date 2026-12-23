// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../public/js/core.js');

const MIN = 60_000;

// Plays the timer forward second by second.
function timer({ workFor = 25, breakFor = 5, ringFor = 5 } = {}) {
  let now = 0;
  let state = Core.next(Core.create(), { type: 'start', workFor, breakFor, ringFor }, now);
  const alarms = [];
  const t = {
    get state() { return state; },
    get now() { return now; },
    alarms,
    send(type, details) { state = Core.next(state, { type, ...details }, now); return t; },
    run(minutes) {
      for (let i = 0; i < Math.round(minutes * 60); i++) {
        now += 1000;
        const before = state.alarm?.since;
        t.send('tick');
        if (state.alarm && state.alarm.since !== before) alarms.push([now / MIN, state.alarm.says]);
      }
      return t;
    },
    sleep(minutes) { now += minutes * MIN; return t.send('tick'); }, // no ticks while asleep
    left: () => Core.timeLeft(state, now) / MIN,
  };
  return t;
}
const seconds = (n) => n / 60;

test('work, break and work again follow each other with no clicks', () => {
  const t = timer().run(31);
  assert.deepEqual(t.alarms, [[25, 'break'], [30, 'work']]);
  assert.equal(t.state.mode, 'work');
  assert.equal(t.state.count, 1);
});

test('a whole day with no clicks at all keeps going', () => {
  const t = timer().run(8 * 60);
  assert.equal(t.state.count, 16);
  assert.equal(t.alarms.length, 32);
  assert.equal(t.state.mode, 'work');
});

test('the noise stops after 5 seconds while the next timer keeps running', () => {
  const t = timer().run(25);
  assert.equal(t.state.alarm.ringing, true);
  t.run(seconds(4));
  assert.equal(t.state.alarm.ringing, true);
  t.run(seconds(1));
  assert.equal(t.state.alarm.ringing, false);
  assert.equal(t.state.mode, 'break');
  assert.equal(t.left() * 60, 4 * 60 + 55);
});

test('the message stays for a minute, then the countdown is back', () => {
  const t = timer().run(25 + seconds(59));
  assert.equal(t.state.alarm.says, 'break');
  t.run(seconds(1));
  assert.equal(t.state.alarm, null);
  assert.equal(t.left(), 4);
});

test('a longer ring time rings longer, and the message still stays for a minute', () => {
  const t = timer({ ringFor: 30 }).run(25 + seconds(29));
  assert.equal(t.state.alarm.ringing, true);
  t.run(seconds(1));
  assert.equal(t.state.alarm.ringing, false);
  t.run(seconds(29));
  assert.equal(t.state.alarm.says, 'break');
  t.run(seconds(1));
  assert.equal(t.state.alarm, null);
});

test('with a ring time over a minute, the message stays until the ring ends', () => {
  const t = timer({ ringFor: 90 }).run(30 + seconds(89));
  assert.deepEqual([t.state.alarm.says, t.state.alarm.ringing], ['work', true]);
  t.run(seconds(1));
  assert.equal(t.state.alarm, null);
  assert.equal(t.left(), 23.5);
});

test('a ring longer than the break gives way to the next alarm', () => {
  const t = timer({ breakFor: 1, ringFor: 300 }).run(25 + seconds(59));
  assert.deepEqual([t.state.alarm.says, t.state.alarm.ringing], ['break', true]);
  t.run(seconds(1));
  assert.deepEqual([t.state.alarm.says, t.state.alarm.ringing], ['work', true]);
  t.run(seconds(299));
  assert.equal(t.state.alarm.ringing, true);
  t.run(seconds(1));
  assert.equal(t.state.alarm, null);
});

test('silence ends a long ring for good', () => {
  const t = timer({ ringFor: 120 }).run(25 + seconds(10)).send('silence').run(1);
  assert.equal(t.state.alarm, null);
  assert.equal(t.alarms.length, 1);
});

test('silence clears the alarm and changes nothing else', () => {
  const t = timer().run(25);
  const { mode, endsAt, count } = t.state;
  t.send('silence');
  assert.equal(t.state.alarm, null);
  assert.deepEqual([t.state.mode, t.state.endsAt, t.state.count], [mode, endsAt, count]);
});

test('pause keeps the time left', () => {
  const t = timer().run(10).send('pause');
  assert.equal(t.left(), 15);
  t.run(20);
  assert.equal(t.left(), 15);
  t.send('resume').run(15);
  assert.equal(t.state.mode, 'break');
  assert.equal(t.state.count, 1);
});

test('skip moves to the other phase with no alarm and no count', () => {
  const t = timer().run(10).send('skip');
  assert.equal(t.state.mode, 'break');
  assert.equal(t.left(), 5);
  assert.equal(t.state.alarm, null);
  assert.equal(t.state.count, 0);
  assert.equal(t.send('skip').state.mode, 'work');
});

test('stop keeps the count, and a new start carries on from it', () => {
  const t = timer().run(26).send('stop');
  assert.equal(t.state.mode, 'setup');
  assert.equal(t.state.count, 1);
  t.run(5).send('start', { workFor: 10, breakFor: 5, ringFor: 5 });
  assert.equal(t.state.count, 1);
  assert.equal(t.left(), 10);
});

test('an hour away starts a new sitting', () => {
  const t = timer().run(26).send('stop').run(61).send('start', { workFor: 25, breakFor: 5, ringFor: 5 });
  assert.equal(t.state.count, 0);
});

test('an hour that is part pause and part stopped also counts', () => {
  const t = timer().run(26).send('pause').run(40).send('stop').run(25);
  assert.equal(t.send('start', { workFor: 25, breakFor: 5, ringFor: 5 }).state.count, 0);
});

test('waking up long after the end: no alarm, no count, wait for the user', () => {
  const t = timer().run(20).sleep(30);
  assert.equal(t.state.mode, 'away');
  assert.equal(t.state.alarm, null);
  assert.equal(t.state.count, 0);
  t.send('continue');
  assert.equal(t.state.mode, 'work');
  assert.equal(t.left(), 25);
});

test('waking up just after the end still rings', () => {
  const t = timer().run(24).sleep(2);
  assert.equal(t.state.alarm.says, 'break');
  assert.equal(t.state.count, 1);
});

test('sleeping and waking before the end keeps real time', () => {
  assert.equal(timer().run(5).sleep(10).left(), 10);
});

test('one-minute phases work', () => {
  const t = timer({ workFor: 1, breakFor: 1 }).run(20);
  assert.equal(t.alarms.length, 20);
  assert.equal(t.state.count, 10);
});

test('moving the clock back never makes a phase longer', () => {
  const s = Core.next(Core.create(), { type: 'start', workFor: 25, breakFor: 5, ringFor: 5 }, 100 * MIN);
  const later = Core.next(s, { type: 'tick' }, 40 * MIN);
  assert.equal(Core.timeLeft(later, 40 * MIN), 25 * MIN);
});

test('events that make no sense in a mode are ignored', () => {
  const setup = Core.create();
  for (const type of ['tick', 'pause', 'resume', 'skip', 'continue', 'silence']) {
    assert.deepEqual(Core.next(setup, { type }, 0), setup, type);
  }
});
