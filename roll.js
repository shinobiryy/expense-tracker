// Turns an amount into slot-machine reels that spin from the old number to the new one.
const FIRST = 1100, STEP = 170; // Milliseconds: the first reel stops after FIRST, each next one STEP later.
const GAP = .86; // Distance between two digits on a reel, in em.

/** Puts a digit `d` places from the middle: whole, and fainter the further away it is. */
function place(el, digit, d) {
  if (el.textContent !== digit) el.textContent = digit;
  el.style.transform = `translateY(${(d * GAP).toFixed(3)}em) scale(${(1 - .16 * Math.abs(d)).toFixed(3)})`;
  el.style.opacity = Math.max(0, 1 - Math.abs(d) / .92).toFixed(3);
}

/** Starts, or continues `elapsed` ms in. Returns how long it still takes, or 0 when there is nothing to do. */
export function roll(el, from, elapsed = 0) {
  const to = el.textContent, digits = to.replace(/\D/g, ''), old = from.replace(/\D/g, '').padStart(digits.length, '0').slice(-digits.length);
  const total = FIRST + STEP * (digits.length - 1), left = total - elapsed, begin = performance.now() - elapsed;
  if (from === to || !digits || left <= 0) return 0;
  const box = document.createDocumentFragment(), reels = [];
  for (const c of to) {
    if (!/\d/.test(c)) { box.append(c); continue; }
    const n = reels.length, start = Number(old[n]), [reel, steady, a, b] = Array.from({ length: 4 }, () => document.createElement('span'));
    reel.className = 'reel'; steady.className = 'steady'; a.className = b.className = 'digit';
    steady.textContent = c; // Keeps the width, so nothing moves when the reels stop.
    reel.append(steady, a, b);
    box.append(reel);
    reels.push({ a, b, start, turns: 10 * (1 + Math.min(n, 1)) + (Number(c) - start + 10) % 10, time: FIRST + STEP * n });
  }
  const draw = now => {
    for (const { a, b, start, turns, time } of reels) {
      const at = turns * (1 - (1 - Math.min(1, Math.max(0, (now - begin) / time))) ** 3), whole = Math.floor(at), part = at - whole;
      place(a, String((start + whole) % 10), -part);
      place(b, String((start + whole + 1) % 10), 1 - part);
    }
  };
  const step = now => {
    if (!el.isConnected || !reels[0].a.isConnected) return;
    if (now - begin < total) { draw(now); requestAnimationFrame(step); return; }
    el.textContent = to;
    el.classList.remove('rolling');
    el.removeAttribute('aria-label');
  };
  draw(performance.now());
  el.replaceChildren(box);
  el.classList.add('rolling');
  el.setAttribute('aria-label', to);
  requestAnimationFrame(step);
  return left;
}
