// Everything on this device lives here: expenses, and their pictures in a separate store.
const open = new Promise((ok, no) => {
  const r = indexedDB.open('expense-tracker', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('expenses', { keyPath: 'id' }); r.result.createObjectStore('photos'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});

async function run(mode, work) {
  const db = await open;
  return new Promise((ok, no) => {
    const tx = db.transaction(['expenses', 'photos'], mode);
    const req = work(tx.objectStore('expenses'), tx.objectStore('photos'));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}

export const all = () => run('readonly', e => e.getAll());
export const getPhoto = id => run('readonly', (_, p) => p.get(id));
export const putPhoto = (id, data) => run('readwrite', (_, p) => { p.put(data, id); });
export const add = (expense, photo) => run('readwrite', (e, p) => { e.put(expense); if (photo) p.put(photo, expense.id); });
export const put = expense => run('readwrite', e => { e.put(expense); });

/** Replaces what came from the sheet, and leaves entries that are still waiting to be sent. */
export const replaceSent = rows => run('readwrite', e => {
  const r = e.getAll();
  r.onsuccess = () => {
    const waiting = new Set(r.result.filter(t => t.waiting).map(t => t.id));
    for (const t of r.result) if (!t.waiting) e.delete(t.id);
    for (const t of rows) if (!waiting.has(t.id)) e.put(t);
  };
});
