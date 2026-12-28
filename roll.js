// Turns an amount into slot-machine reels that spin from the old number to the new one.
const FIRST = 1100, STEP = 170; // Milliseconds: the first reel stops after FIRST, each next one STEP later.

/** Starts, or continues `elapsed` ms in. Returns how long it still takes, or 0 when there is nothing to do. */
export function roll(el, from, elapsed = 0) {
  const to = el.textContent, digits = to.replace(/\D/g, ''), old = from.replace(/\D/g, '').padStart(digits.length, '0').slice(-digits.length);
  const total = FIRST + STEP * (digits.length - 1), left = total - elapsed;
  if (from === to || !digits || left <= 0) return 0;
  const box = document.createDocumentFragment();
  let n = 0;
  for (const c of to) {
    if (!/\d/.test(c)) { box.append(c); continue; }
    // The steady digit keeps the width, so nothing moves when the reels stop.
    const reel = document.createElement('span'), steady = document.createElement('span'), strip = document.createElement('span');
    const start = Number(old[n]), turns = 10 * (2 + Math.min(n, 4)) + (Number(c) - start + 10) % 10;
    reel.className = 'reel'; steady.className = 'steady'; strip.className = 'strip';
    steady.textContent = c;
    for (let i = 0; i <= turns; i++) { const d = document.createElement('span'); d.textContent = (start + i) % 10; strip.append(d); }
    const move = strip.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-100 * turns / (turns + 1)}%)` }], { duration: FIRST + STEP * n, easing: 'cubic-bezier(.12, .7, .2, 1)', fill: 'forwards' });
    move.currentTime = elapsed;
    reel.append(steady, strip);
    box.append(reel);
    n++;
  }
  el.replaceChildren(box);
  el.classList.add('rolling');
  el.setAttribute('aria-label', to);
  setTimeout(() => {
    if (!el.isConnected) return;
    el.textContent = to;
    el.classList.remove('rolling');
    el.removeAttribute('aria-label');
  }, left + 60);
  return left;
}
