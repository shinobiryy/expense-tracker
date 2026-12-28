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
export const remove = id => run('readwrite', (e, p) => { e.delete(id); p.delete(id); });

/** Saves an edited expense. A picture is stored, dropped, or left as it is. */
export const update = (expense, photo) => run('readwrite', (e, p) => {
  e.put(expense);
  if (photo) p.put(photo, expense.id); else if (!expense.hasPhoto) p.delete(expense.id);
});

/** After the sheet accepted `sent`. If the expense was changed again in the meantime, it stays waiting. */
export const settle = (sent, photoUrl) => run('readwrite', e => {
  const r = e.get(sent.id);
  r.onsuccess = () => {
    const t = r.result;
    if (!t || t.waiting === 'delete') return;
    if (t.rev !== sent.rev) return void e.put({ ...t, waiting: 'edit' });
    const { waiting, photoEdit, ...rest } = t;
    e.put({ ...rest, photoUrl, hasPhoto: !!photoUrl, order: waiting === true ? Number.MAX_SAFE_INTEGER : t.order });
  };
});

/** Replaces what came from the sheet, and leaves changes that are still waiting to be sent. */
export const replaceSent = rows => run('readwrite', (e, p) => {
  const r = e.getAll();
  r.onsuccess = () => {
    const old = new Map(r.result.map(t => [t.id, t])), fresh = new Set(rows.map(t => t.id));
    for (const t of r.result) if (!t.waiting && !fresh.has(t.id)) { e.delete(t.id); p.delete(t.id); }
    for (const t of rows) {
      const was = old.get(t.id);
      if (was?.waiting) continue;
      // The picture was changed on another device.
      if (was && (was.photoUrl || '') !== (t.photoUrl || '')) p.delete(t.id);
      e.put(t);
    }
  };
});
