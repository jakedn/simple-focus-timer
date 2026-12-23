// The rules of the timer. Nothing in this file touches the browser, so it can
// be tested on its own and reused in another app later.
//
// next(state, event, now) takes the current state, something that happened and
// the time in milliseconds. It returns the new state and changes nothing else.

const Core = (() => {
  const MINUTE = 60_000;

  const RULES = {
    showFor: 1 * MINUTE,     // the message stays at least this long, then the countdown is back
    tooLate: 2 * MINUTE,     // time ran out longer ago than this: the Mac was asleep
    newSitting: 60 * MINUTE, // stopped for this long: the session count starts again
  };

  // `minute` is the length of a minute. Tests and ?fast use a shorter one.
  function create(minute = MINUTE) {
    return {
      mode: 'setup',      // setup, work, break, paused or away
      workFor: 25,        // minutes
      breakFor: 5,        // minutes
      ringFor: 5,         // seconds of noise and flashing
      endsAt: 0,          // when the current phase ends
      held: null,         // { mode, left } while paused
      count: 0,           // finished work sessions in this sitting
      alarm: null,        // { says: 'break' or 'work', since, ringing }
      stoppedAt: null,    // when the timer last stopped running
      minute,
    };
  }

  function next(state, event, now) {
    const s = { ...state };
    const running = isRunning(s);

    switch (event.type) {
      case 'start':
        if (s.mode !== 'setup') break;
        s.workFor = event.workFor;
        s.breakFor = event.breakFor;
        s.ringFor = event.ringFor;
        carryOn(s, now);
        begin(s, 'work', now);
        break;

      case 'tick':
        if (running) tick(s, now);
        break;

      case 'silence':
        s.alarm = null;
        break;

      case 'pause':
        if (!running) break;
        s.held = { mode: s.mode, left: timeLeft(s, now) };
        rest(s, 'paused', now);
        break;

      case 'resume':
        if (s.mode !== 'paused') break;
        carryOn(s, now);
        s.mode = s.held.mode;
        s.endsAt = now + s.held.left;
        s.held = null;
        break;

      case 'skip':
        if (!running) break;
        s.alarm = null;
        begin(s, other(s.mode), now);
        break;

      case 'continue':
        if (s.mode !== 'away') break;
        carryOn(s, now);
        begin(s, 'work', now);
        break;

      case 'stop':
        // The count stays, so changing the times doesn't lose it.
        rest(s, 'setup', running ? now : s.stoppedAt);
        s.held = null;
        break;
    }
    return s;
  }

  function tick(s, now) {
    // If the Mac's clock was moved back, never wait longer than one full phase.
    s.endsAt = Math.min(s.endsAt, now + length(s));

    // The alarm winds down by itself. The next phase is already running.
    // Ticks come a few milliseconds early or late, so count in whole seconds.
    const rungFor = s.alarm ? Math.round((now - s.alarm.since) / 1000) * 1000 : 0;
    const ringFor = s.ringFor * 1000;
    if (rungFor >= Math.max(RULES.showFor, ringFor)) s.alarm = null;
    else if (rungFor >= ringFor) s.alarm = { ...s.alarm, ringing: false };

    if (now < s.endsAt) return;
    if (now - s.endsAt > RULES.tooLate) return rest(s, 'away', s.endsAt);

    if (s.mode === 'work') s.count += 1;
    begin(s, other(s.mode), now);
    s.alarm = { says: s.mode, since: now, ringing: true };
  }

  function begin(s, mode, now) {
    s.mode = mode;
    s.endsAt = now + length(s);
  }

  function rest(s, mode, since) {
    s.alarm = null;
    s.mode = mode;
    s.stoppedAt = since;
  }

  function carryOn(s, now) {
    if (s.stoppedAt !== null && now - s.stoppedAt >= RULES.newSitting) s.count = 0;
    s.stoppedAt = null;
  }

  const isRunning = (s) => s.mode === 'work' || s.mode === 'break';
  const other = (mode) => (mode === 'work' ? 'break' : 'work');
  const length = (s, mode = s.mode) => (mode === 'break' ? s.breakFor : s.workFor) * s.minute;

  function timeLeft(s, now) {
    if (s.mode === 'paused') return s.held.left;
    if (!isRunning(s)) return 0;
    return Math.min(Math.max(s.endsAt - now, 0), length(s));
  }

  // How far through the current phase, from 0 to 1.
  function progress(s, now) {
    const mode = s.mode === 'paused' ? s.held.mode : s.mode;
    return 1 - timeLeft(s, now) / length(s, mode);
  }

  return { RULES, create, next, timeLeft, progress, isRunning };
})();

if (typeof module !== 'undefined') module.exports = Core; // lets Node test it
