// Connects the parts. Every click and every tick goes through Core.next(), and
// then show() makes the screens, the sound and the lock match the new state.

const params = new URLSearchParams(location.search);
let state = Core.create(params.has('fast') ? 1000 : undefined); // ?fast: a minute lasts a second

function send(type, details) {
  state = Core.next(state, { type, ...details }, Date.now());
  show();
}

const PHASE = { work: 'Work', break: 'Break', paused: 'Paused' };

function show() {
  const running = Core.isRunning(state);
  if (running) Clock.start(() => send('tick')); else Clock.stop();
  if (state.mode === 'setup') Floating.close();
  Floating.keepAwake(state.mode === 'break' || Boolean(state.alarm?.ringing));
  Alarm.update(state.alarm, state.ringFor);

  const seconds = Math.ceil(Core.timeLeft(state, Date.now()) / 1000);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const message = state.alarm ? Alarm.MESSAGE[state.alarm.says] : '';
  const words = {
    time,
    message,
    phase: PHASE[state.mode] ?? '',
    count: state.count === 1 ? '1 session' : `${state.count} sessions`,
    left: state.alarm?.ringing ? `${time} left. Click to silence.` : `${time} left`,
    pause: state.mode === 'paused' ? 'Resume' : 'Pause',
    note: note(),
  };
  paint(document, words);
  if (Floating.page()) paint(Floating.page(), words);

  document.title =
    message ? (seconds % 2 ? message : `● ${message}`) :
    PHASE[state.mode] ? `${time} ${PHASE[state.mode]}` : 'Simple Focus Timer';
}

// Both windows use the same markup, so they share one paint().
function paint(doc, words) {
  const root = doc.documentElement;
  root.dataset.mode = state.mode;
  root.dataset.alarm = state.alarm?.says ?? '';
  root.dataset.ringing = Boolean(state.alarm?.ringing);
  root.dataset.floating = !Floating.canOpen() ? 'never' : Floating.page() ? 'open' : 'closed';
  root.dataset.long = words.time.length > 5;

  for (const el of doc.querySelectorAll('[data-text]')) {
    const text = words[el.dataset.text];
    if (el.textContent !== text) el.textContent = text;
  }

  // One ripe tomato for each finished session, and one still growing.
  const vine = doc.querySelector('.vine');
  if (!vine) return;
  const growing = state.mode === 'work' || state.held?.mode === 'work';
  const picture = '<i></i>'.repeat(Math.min(state.count, 9)) + (growing ? '<i class="growing"></i>' : '');
  if (vine.dataset.picture !== picture) vine.innerHTML = vine.dataset.picture = picture;
  vine.style.setProperty('--grown', growing ? Core.progress(state, Date.now()) : 0);
}

let problem = ''; // the line of help under the buttons
function note() {
  if (Alarm.blocked) return 'The sound couldn’t start. Check this Mac’s sound output, then press Stop and Start again.';
  return problem;
}

// ---- What the buttons do ----

const actions = {
  start,
  pause: () => send(state.mode === 'paused' ? 'resume' : 'pause'),
  skip: () => send('skip'),
  stop: () => send('stop'),
  continue: () => send('continue'),
  reopen: openFloating,
  test: testAlarm,
};

function start() {
  if (!setup.reportValidity()) return; // Chrome points at the number that's wrong
  Alarm.sample(1); // one ring, so a muted Mac shows up now and not in 25 minutes
  problem = '';
  send('start', times());
  saveTimes();
  openFloating(); // last, because opening it uses up the click
}

async function openFloating() {
  if (!Floating.canOpen()) {
    problem = 'This browser can’t float the countdown over your other windows. Chrome on a Mac can.';
    return show();
  }
  try {
    await Floating.open({ onOpen: listen, onClose: show });
  } catch {
    problem = 'The corner countdown didn’t open. Press Reopen countdown to try again.';
  }
  show();
}

async function testAlarm() {
  Alarm.sample(2); // two rings are enough to hear it, however long a real alarm lasts
  const allowed = await Alarm.testNotification();
  problem = allowed
    ? 'Notifications are on. To keep them on screen until you click, choose the Persistent style for Chrome in System Settings.'
    : 'Notifications are off. The sound and the corner countdown still work.';
  show();
}

// ---- Clicks and keys, the same in both windows ----

function listen(doc) {
  if (doc !== document) doc.body.append(document.getElementById('timer').content.cloneNode(true));

  doc.addEventListener('click', (event) => {
    if (state.alarm) return send('silence'); // anywhere in the window
    const button = event.target.closest('[data-do]');
    if (!button) return;
    event.preventDefault(); // Start sits in a form, and must not reload the page
    actions[button.dataset.do]();
  });
  doc.addEventListener('keydown', (event) => {
    if (state.alarm && [' ', 'Enter', 'Escape'].includes(event.key)) {
      event.preventDefault();
      send('silence');
    } else if (event.key === ' ' && !event.target.closest('button, input') && state.mode in PHASE) {
      event.preventDefault();
      actions.pause();
    }
  });
}

// ---- Choosing the times ----

const setup = document.getElementById('setup');
const TIMES = 'simple-focus-timer-times';

// Minutes of work, minutes of break and seconds of ringing.
function times() {
  const { elements } = setup;
  const minutes = (name) => Number(elements[`${name}-other`].value || elements[name].value);
  return { workFor: minutes('work'), breakFor: minutes('break'), ringFor: Number(elements.ring.value) };
}

// The last times are kept in this browser, so nobody forgets to set a longer
// ring one day and misses the alarm.
function saveTimes() {
  try { localStorage.setItem(TIMES, JSON.stringify(times())); }
  catch { /* storage is off; they last until the page is closed */ }
}

function loadTimes() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(TIMES)); }
  catch { /* storage is off; it starts with the normal times */ }
  if (!saved) return;

  setup.elements.ring.value = saved.ringFor;
  for (const [name, value] of [['work', saved.workFor], ['break', saved.breakFor]]) {
    const button = setup.querySelector(`[name="${name}"][value="${value}"]`);
    const box = setup.elements[`${name}-other`];
    if (button) button.checked = true; else box.value = value;
    (button ?? box).dispatchEvent(new Event('input', { bubbles: true })); // clears the other choice
  }
}

// Typing your own time replaces the button choice, and the other way round.
setup.addEventListener('input', ({ target }) => {
  const group = target.closest('fieldset');
  if (!group) return; // the ring time has no buttons
  const typed = group.querySelector('[type=number]');
  if (target === typed) {
    for (const choice of group.querySelectorAll('[type=radio]')) {
      choice.checked = !typed.value && choice.defaultChecked;
    }
  } else {
    typed.value = '';
  }
});

// ---- Start up ----

Alarm.onChange = show;
Alarm.onClick = () => send('silence');
document.getElementById('here').append(document.getElementById('timer').content.cloneNode(true));
loadTimes();
listen(document);
show();

window.addEventListener('beforeunload', (event) => {
  if (state.mode in PHASE) event.preventDefault(); // "Leave site?" while a timer is running
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {}); // works online without it
}
