# Simple Focus Timer

A work and break timer that runs in your browser, with an alarm you can't miss.
Press Start once, and it tells you when to stop and when to come back.

![The first screen, the small countdown and the two alarms](docs/timer.png)

[User guide](#user-guide) · [Technical guide](#technical-guide)

## User guide

### Before you start

Use Chrome on a computer, and open the web address where the timer lives. If you
don't have an address, download this repo (on GitHub: **Code**, then **Download
ZIP**), and open `public/index.html` in Chrome.

Press **Test the alarm** once. You should hear the bell. Chrome also asks if the
timer may show notifications, and it's best to allow them.

### Start

1. Choose how long to work and how long to rest. Press a number, or type your own
   under "Other". Work can be up to 180 minutes, and rest up to 60.
2. Set the **Ring time**. This is how many seconds the alarm rings, from 1 to 300.
   Make it longer if you leave the room in your breaks.
3. Press **Start**. One ring tells you that the sound works, and a small countdown
   opens on top of your other windows.

That's all. Work and breaks now follow each other until you press Stop. The next
time you open the timer, your times are already filled in.

### The small countdown

Move it wherever you like, and drag its edges to change its size. When it's very
small, it shows only the time.

You can minimize the main window, but don't close or reload it, because that ends
the timer. Closing the small countdown is fine. To get it back, press **Reopen
countdown** in the main window.

### When the alarm rings

Both windows flash, and the bell plays two notes:

- **Take a break** is red, and the notes go down.
- **Back to work** is green, and the notes go up.

The next timer is already running, so you don't have to press anything. To stop
the noise, click the message or the notification, or press Space, Enter or Esc.

If you do nothing, the bell stops after the ring time. The message goes away after
a minute, or when the bell stops if you chose a longer ring.

### Pause, Skip and Stop

- **Pause** holds the time, and **Resume** carries on. The space bar does both.
- **Skip** goes straight to the break, or back to work. There is no alarm, and the
  session isn't counted.
- **Stop** ends the timer and goes back to the first screen.

### Your sessions

Every work time you finish hangs a ripe tomato on the vine, and while you work, the
next one grows. The count starts again when you reload the page, or when the timer
has been stopped for an hour.

### Breaks and sleep

In a break, the timer keeps the screen on, so the alarm can call you back. It can
only do that while the small countdown is open.

If your computer was asleep when the time ran out, the timer says "Welcome back"
and waits. Press **Continue** to start a new work time.

### Install it, or use it offline

After your first visit, the timer also opens without internet. To give it its own
window and icon, click the install button at the right end of Chrome's address
bar. That button only shows for a web address, not for a file you downloaded.

### If something isn't right

| What happens | What to do |
|---|---|
| You don't hear the bell | Check the volume, and which speakers or headphones your computer uses. Then press Stop and Start again. |
| The small countdown doesn't open | Use Chrome on a computer. Safari, phones and tablets can't show it. |
| The small countdown disappeared | Another tab probably popped out a video, and only one window can float at a time. Press Reopen countdown. |
| A Mac shows no notifications | In System Settings, open Notifications, then Google Chrome, and turn on "Allow notifications". The Persistent style keeps them on the screen until you click. |
| You miss the alarm from another room | Set a longer ring time. |

### Your data

The timer keeps your last times and the size of the small countdown in your own
browser. It sends nothing anywhere.

## Technical guide

Plain HTML, CSS and JavaScript, with no libraries, no build step and no server
code. It's meant to stay as simple as it can be.

### Run it

    npx serve public

Open the address it prints. Add `?fast` to that address to make each minute last
one second. Opening `public/index.html` as a file works too, but then you can't
install it, and there is no offline copy to test.

### Put it on a website

Serve `public/` as it is, over HTTPS, on any static host. Another project can also
include this repo as a git submodule and serve the folder from there.

A new version shows the next time someone opens the timer with internet. There is
no version number to change.

### Rules for this repo

- `public/` is served exactly as it's committed, so there must be nothing to build.
- Anyone can open what is in `public/`, so docs, tests and notes stay outside it.
- A new file in `public/` also goes on the list in `public/sw.js`. `node --test`
  fails until it does.
- No domain, account details or hosting settings. They belong in the project that
  puts the timer online.

### Files

| File | What it does |
|---|---|
| `public/index.html` | The page: choosing times, the timer, the alarm |
| `public/css/style.css` | All the looks, light and dark |
| `public/js/core.js` | The rules: phases, alarms, session count. No browser code, so another app could use it |
| `public/js/clock.js` | One tick a second, even when the page is hidden |
| `public/js/alarm.js` | The sound and the notification |
| `public/js/floating.js` | The small countdown, and keeping the screen on |
| `public/js/app.js` | Connects the parts, and remembers the times |
| `public/sw.js` | Keeps a copy of everything, for offline use |
| `public/manifest.webmanifest`, `public/icons/` | Let Chrome install it as an app |
| `tests/` | Checks for the rules and the offline list |
| `browser-checks/` | Checks that open Chrome and click through the app |

### How it fits together

Every click and every tick goes to `Core.next(state, event, now)`, which returns
the new state. Then `show()` in `app.js` makes everything match that state: the
page, the small countdown, the sound, and whether the screen is kept on. Nothing
else changes the state.

### Why it works this way

- **Timing.** Chrome slows down timers in pages you can't see. In a 10-minute test
  they ran up to 57 seconds late. So the tick comes from a worker, which stayed
  within 0.1 seconds. The time left always comes from the end time, never from
  counting ticks.
- **The small countdown** uses Document Picture-in-Picture. Chrome and Edge have it
  since version 116 and Firefox since 151, but Safari doesn't. It only opens from
  a click, and it uses that click up, so Start opens it last. A page can choose
  its size, but not its corner.
- **Keeping the screen on.** Chrome refuses this to a page you can't see, so the
  small countdown asks for it. It lasts through the break and until the bell ends.
- **Offline and updates.** Each time the timer is opened, `sw.js` first brings its
  copy up to date, all files or none, and then opens from the copy. If the server
  takes over three seconds, or a file is missing there, the copy stays as it was.
- **`/index.html`** isn't saved under that name. Hosts like Cloudflare redirect it
  to `/`, and Chrome refuses to open a saved redirect. So `sw.js` saves `./`, and
  opens that for every page address.
- **Plain scripts, not modules,** so that `index.html` also works as a file.

### Change the alarm

The notes, the tone and the volume are at the top of `public/js/alarm.js`. There is
no sound file. One ring lasts 2.5 seconds, and the bell doesn't start another with
less than half of that left. So the noise can stop up to a second before the
flashing does.

How long the message stays, and when the timer decides that the computer was
asleep, are in `RULES` at the top of `public/js/core.js`.

### Check it

    node --test                      the rules and the offline list, one second
    node browser-checks/cycle.mjs    a full round in Chrome, clicking every button
    node browser-checks/inputs.mjs   typed times and the keyboard
    node browser-checks/offline.mjs  no internet, and getting a new version
    node browser-checks/alarm.mjs    the alarm in real time, about 2.5 minutes

You need Node 22 or newer. The browser checks open their own Chrome with an empty
profile, so don't click in it while they run. To check a live site instead of this
folder, put `SITE=https://your-address/` in front (not for `offline.mjs`).

In an Alpine Linux container, first run
`sudo apk add nodejs npm chromium xvfb openbox font-inter`. Start a screen with
`Xvfb :91 &` and set `DISPLAY=:91`. Then point `CHROME` at a small script that runs
`exec chromium --no-sandbox --disable-dev-shm-usage --disable-audio-output "$@"`.

So far everything passes in Chromium 149 on Linux. On a real Mac, these still need
a try: the countdown on other desktops, the alarm with Chrome hidden, staying awake
on battery, notifications, and how loud the bell is.

## License

[GNU General Public License, version 3](LICENSE)
