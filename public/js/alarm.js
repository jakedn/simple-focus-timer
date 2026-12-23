// The loud part: the sound and the Mac notification.
// The floating window and the page show the alarm color themselves.

const Alarm = (() => {
  const MESSAGE = { break: 'Take a break', work: 'Back to work' };

  // A two-note bell, like a doorbell: a quick start, then a slow fade. That is
  // easier to notice than a flat beep, and less annoying.
  // High then low means stop, low then high means back to work.
  const NOTES = { break: [587, 440], work: [440, 587] };
  const BELL = [[1, 1, 1.2], [2, 0.5, 0.9], [3, 0.28, 0.55], [4.2, 0.16, 0.35]]; // [pitch, loudness, fade]
  const GAP = 0.45;   // seconds between the two notes
  const EVERY = 2.5;  // seconds from one ring to the next, so five seconds is two rings
  const SOFT = 0.6;   // how loud the first ring starts
  const BUILD = 2;    // seconds until it reaches full volume

  let audio = null;   // made on the first click, because Chrome asks for one
  const bells = {};   // each bell, once it has been worked out
  let playing = null; // { source, volume } of the sound you hear now
  let starting = 0;   // sounds waiting for Chrome to wake the speakers
  let turn = 0;       // goes up with every change, so a late sound never starts
  let shown = null;   // the alarm we are already sounding
  let note = null;

  const api = { MESSAGE, blocked: false, onChange() {}, onClick() {}, update, sample, testNotification, compose };

  // Makes the sound and the notification match the alarm in the current state.
  function update(alarm, ringFor) {
    if (alarm?.since !== shown?.since) {
      note?.close();
      silence();
      if (alarm) {
        play(alarm.says, ringFor);
        notify(MESSAGE[alarm.says]);
      }
    } else if (shown?.ringing && !alarm.ringing) {
      silence();
    }
    shown = alarm;
  }

  function sample(times) {
    play('break', times * EVERY);
  }

  async function play(says, seconds) {
    silence();
    const mine = turn;
    starting++;
    try {
      audio ??= new AudioContext();
      await Promise.race([audio.resume(), new Promise((done) => setTimeout(done, 1000))]);
    } catch { /* handled just below */ }
    starting--;

    api.blocked = audio?.state !== 'running';
    api.onChange();
    if (api.blocked) return;
    if (mine !== turn) return rest();

    const sound = playing = compose(audio, says, seconds);
    sound.source.onended = () => {
      if (playing === sound) playing = null;
      rest();
    };
  }

  function silence() {
    turn++;
    if (!playing) return;
    const { source, volume: { gain } } = playing;
    const now = audio.currentTime;
    const level = gain.value;
    gain.cancelScheduledValues(0);
    gain.setValueAtTime(level, now);
    gain.setTargetAtTime(0, now, 0.04); // a short fade, not a cut
    source.stop(now + 0.25);
    playing = null;
  }

  // Lets go of the speakers when nothing is playing.
  function rest() {
    if (!playing && !starting) audio.suspend();
  }

  function compose(audio, says, seconds) {
    const buffer = bells[says] ??= bell(audio, says);
    const source = new AudioBufferSourceNode(audio, { buffer, loop: true });
    const volume = new GainNode(audio, { gain: SOFT });
    source.connect(volume).connect(audio.destination);

    // Whole rings, so the last one isn't cut off just after it starts.
    const rings = Math.max(1, Math.round(seconds / EVERY));
    const start = audio.currentTime + 0.05;
    const end = start + rings * EVERY;
    volume.gain.setValueAtTime(SOFT, start);
    volume.gain.exponentialRampToValueAtTime(1, start + BUILD);
    volume.gain.setValueAtTime(1, end - 0.3);
    volume.gain.linearRampToValueAtTime(0, end); // fades out instead of cutting off
    source.start(start);
    source.stop(end);
    return { source, volume };
  }

  // Works out one ring as a wave, so there is no sound file to download. The
  // last note rings on into the start, so it repeats without a seam.
  function bell(audio, says) {
    const rate = audio.sampleRate;
    const wave = new Float32Array(EVERY * rate);
    NOTES[says].forEach((note, i) => {
      const from = Math.round(i * GAP * rate);
      for (let n = 0; n < wave.length; n++) {
        const t = n / rate;
        let ring = 0;
        for (const [pitch, loudness, fade] of BELL) {
          ring += loudness * Math.exp(-t / fade) * Math.sin(2 * Math.PI * note * pitch * t);
        }
        wave[(from + n) % wave.length] += ring * Math.min(t / 0.004, 1) * (1 - t / EVERY);
      }
    });
    // Make it as loud as it can go, rounding off the peaks so it stays smooth.
    const top = wave.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
    const buffer = audio.createBuffer(1, wave.length, rate);
    buffer.copyToChannel(wave.map((x) => Math.tanh((1.6 * x) / top)), 0);
    return buffer;
  }

  // Asks for permission the first time. Says whether notifications are on.
  async function testNotification() {
    if (!('Notification' in window)) return false;
    if ((await Notification.requestPermission()) !== 'granted') return false;
    notify('This is how an alarm looks');
    return true;
  }

  function notify(title) {
    note?.close();
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      note = new Notification(title, { body: 'The next timer has started.', requireInteraction: true, silent: true });
      note.onclick = () => { window.focus(); api.onClick(); };
    } catch { /* some browsers only allow this another way; the other channels carry on */ }
  }

  return api;
})();
