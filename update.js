// Notices when a newer version of the app has been published, and loads it with one tap.
import running from './version.js';

const base = new URL('./', location.href).href, bar = document.createElement('div'), DONE = 'just-updated';
let closed = '';

/** The newest published version when it differs from the one running, otherwise ''. Fails when offline. */
async function newest() {
  const res = await fetch('version.js', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('No answer');
  const latest = (await res.text()).match(/^export default '(\w+)'/m)?.[1];
  return latest && latest !== running ? latest : '';
}

/** Fetches every file of this app again before reloading, so the reload cannot fall back to an old copy. */
async function load(button) {
  button.disabled = true; button.textContent = 'Updating…';
  try {
    for (const name of 'caches' in window ? await caches.keys() : []) {
      const cache = await caches.open(name), files = (await cache.keys()).filter(f => f.url.startsWith(base));
      const fresh = await Promise.all(files.map(f => fetch(f.url, { cache: 'reload', signal: AbortSignal.timeout(20000) })));
      if (fresh.some(r => !r.ok)) throw new Error('A file is missing');
      await Promise.all(files.map((f, i) => cache.put(f, fresh[i])));
    }
    sessionStorage.setItem(DONE, '1');
    location.reload();
  } catch {
    button.disabled = false; button.textContent = 'Try again';
    bar.firstChild.textContent = 'Could not update. Check your connection.';
  }
}

function show() {
  const text = document.createElement('span'), now = document.createElement('button'), later = document.createElement('button');
  text.textContent = 'New version ready'; now.textContent = 'Update'; later.textContent = '×';
  now.type = later.type = 'button'; later.setAttribute('aria-label', 'Later');
  now.onclick = () => load(now);
  later.onclick = () => { bar.hidden = true; };
  bar.replaceChildren(text, now, later);
  bar.hidden = false;
}

/** For a "Check for updates" button. Gives the sentence to show, or '' when the update bar is shown instead. */
export async function checkNow() {
  try {
    closed = await newest();
    if (!closed) return 'You have the newest version.';
    show();
    return '';
  } catch { return 'Could not check. Connect to the internet and try again.'; }
}

/** Looks on every start and whenever the app is opened again. A bar that was closed comes back for the next version or start. */
export function watchUpdates(say) {
  bar.id = 'update'; bar.hidden = true; bar.setAttribute('role', 'status');
  document.body.append(bar);
  const look = async () => {
    if (document.hidden || !bar.hidden) return;
    try { const latest = await newest(); if (latest && latest !== closed) { closed = latest; show(); } } catch { /* offline: next time */ }
  };
  document.addEventListener('visibilitychange', look);
  if (sessionStorage.getItem(DONE)) { sessionStorage.removeItem(DONE); say('Updated to the newest version.'); }
  look();
}
