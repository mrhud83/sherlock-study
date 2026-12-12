// Music that plays under something: a looping recording, faded in and out through Web Audio (iOS
// ignores an element's own volume). It must be primed from a first touch or key, since browsers let
// sound start only from one; after that it may start at any time.
//
//   const m = createMusic(url);  m.load()  m.prime()  m.play(level)  m.stop(ms)  m.ready -> Promise (enough loaded)
export function createMusic(url) {
  if (!url) return { ready: Promise.resolve(), load() {}, prime() {}, play() {}, stop() {} };
  const el = new Audio();
  el.src = url; el.loop = true; el.preload = 'none';      // fetched only when wanted (load, prime or play)
  let ctx = null, gain = null, stopTimer = 0, primed = false;
  const ready = new Promise((resolve) => {
    el.addEventListener('canplaythrough', resolve, { once: true });
    el.addEventListener('error', resolve, { once: true });
  });
  const ensure = () => {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      gain = ctx.createGain(); gain.gain.value = 0;
      ctx.createMediaElementSource(el).connect(gain).connect(ctx.destination);
    } catch { ctx = null; }
  };
  return {
    ready,
    load() { if (el.preload !== 'auto') { el.preload = 'auto'; el.load(); } },
    prime() {
      if (primed) return;
      primed = true;
      ensure(); ctx?.resume();
      el.muted = true;
      el.play().then(() => { el.pause(); el.muted = false; }).catch(() => { el.muted = false; });
    },
    play(level = 0.5) {
      ensure(); clearTimeout(stopTimer);
      ctx?.resume();
      el.play().catch(() => {});
      if (gain) {
        const g = gain.gain, now = ctx.currentTime;
        g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(level, now + 3.5);
      } else el.volume = level;
    },
    stop(ms = 2600) {
      if (gain) {
        const g = gain.gain, now = ctx.currentTime;
        g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + ms / 1000);
      }
      clearTimeout(stopTimer);
      stopTimer = setTimeout(() => el.pause(), ms + 100);
    },
  };
}
