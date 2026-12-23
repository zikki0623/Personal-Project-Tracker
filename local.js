// Storage for the standalone version. Everything stays in this browser (IndexedDB).
// It offers the page the same small interface that Claude gives it on claude.ai.
// Once config.js is filled in, cloud.js takes over and this file does nothing.
if (!window.projectLogConfig?.firebase?.apiKey) {
const open = new Promise((ok, no) => {
  const r = indexedDB.open('project-log', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('blobs'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const tx = async (stores, mode, work) => {
  const d = await open;
  return new Promise((ok, no) => {
    const x = d.transaction(stores, mode), out = work(x);
    x.oncomplete = () => ok(out?.result);
    x.onerror = x.onabort = () => no(x.error);
  });
};
const docs = new Map(), urls = new Map(), listeners = [];
const load = async () => {
  const d = await open;
  await new Promise((ok, no) => {
    const x = d.transaction(['docs', 'blobs']);
    const walk = (store, put) => { x.objectStore(store).openCursor().onsuccess = e => { const c = e.target.result; if (c) { put(c.key, c.value); c.continue(); } }; };
    docs.clear();
    walk('docs', (k, v) => docs.set(k, v));
    walk('blobs', (k, v) => urls.has(k) || urls.set(k, URL.createObjectURL(v)));
    x.oncomplete = ok; x.onerror = () => no(x.error);
  });
};
const ready = load();
const snap = c => ({ metadata: { fromCache: false }, docs: [...docs].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.slice(c.length + 1), data: () => v })) });
const fire = () => listeners.forEach(([c, f]) => f(snap(c)));
const channel = 'BroadcastChannel' in self ? new BroadcastChannel('project-log') : null;
if (channel) channel.onmessage = async () => { await load(); fire(); };
const changed = () => { fire(); channel?.postMessage(1); };
const put = async (path, data) => { await tx(['docs'], 'readwrite', x => x.objectStore('docs').put(data, path)); docs.set(path, data); changed(); };

const db = {
  collection: c => { const q = { orderBy: () => q, limit: () => q, get: async () => { await ready; return snap(c); }, onSnapshot(next, fail) { ready.then(() => { listeners.push([c, next]); next(snap(c)); }, fail); } }; return q; },
  doc: path => ({
    set: data => put(path, data),
    update: async data => { if (!docs.has(path)) throw new Error('Not found'); await put(path, { ...docs.get(path), ...data }); },
    delete: async () => { await tx(['docs'], 'readwrite', x => x.objectStore('docs').delete(path)); docs.delete(path); changed(); },
  }),
};
const assets = {
  async upload(file, { type }) {
    const id = crypto.randomUUID(), blob = new Blob([await file.arrayBuffer()], { type });
    await tx(['blobs'], 'readwrite', x => x.objectStore('blobs').put(blob, id));
    urls.set(id, URL.createObjectURL(blob));
    return { id, contentType: type, sizeBytes: blob.size };
  },
  async delete(id) { await tx(['blobs'], 'readwrite', x => x.objectStore('blobs').delete(id)); URL.revokeObjectURL(urls.get(id)); urls.delete(id); return { deleted: true }; },
};
const downloads = {
  async save({ filename, data }) {
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data]));
    a.href = u; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  },
};
window.projectLogLocal = {
  url: f => urls.get(f.asset) || '#',
  async restore(backup, typeOf) {
    const items = [], blobs = [];
    for (const c of ['projects', 'entries', 'files']) for (const { id, ...data } of backup[c] || []) {
      if (!/^[\w-]{1,80}$/.test(id)) throw new Error('Bad id');
      if (c === 'files') {
        const type = typeOf(String(data.name)), raw = backup.blobs?.[data.asset];
        if (typeof raw !== 'string') throw new Error('Missing file');
        blobs.push([data.asset, new Blob([Uint8Array.from(atob(raw), ch => ch.charCodeAt(0))], { type })]);
        data.type = type;
      }
      items.push([c + '/' + id, data]);
    }
    await tx(['docs', 'blobs'], 'readwrite', x => { // all or nothing
      for (const [k, v] of items) x.objectStore('docs').put(v, k);
      for (const [k, v] of blobs) x.objectStore('blobs').put(v, k);
    });
    await load(); changed();
  },
};
window.claude = { use: async name => ({ db, assets, downloads })[name] ?? null };
navigator.storage?.persist?.();
}
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');
