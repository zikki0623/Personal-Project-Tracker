// Google sign-in and sync, through the owner's own Firebase project (see config.js).
// All data sits under users/<account id>/, which firestore.rules opens to that account only.
if (window.projectLogConfig?.firebase?.apiKey) {
const config = window.projectLogConfig;
const PART = 700000; // a Firestore document holds at most 1 MiB, so files are stored in parts
const VIEWABLE = /^(image\/(png|jpeg|gif|webp)|application\/pdf|video\/(mp4|webm)|text\/(plain|csv|markdown)|application\/json)$/;

// ---- words
const WORDS = {
  en: { title: 'Project log', intro: 'Sign in to see your records on every device.', google: 'Continue with Google', wait: 'One moment…', out: 'Sign out', synced: 'Synced', saving: 'Syncing…', offline: 'Offline, will sync later',
    unsynced: 'Some changes are not synced yet. Connect to the internet before signing out.', closed: 'Sign-in was cancelled. Please try again.', popup: 'The browser blocked the sign-in window. Allow pop-ups for this page, then try again.',
    domain: 'Add this address in Firebase, under Authentication, Settings, Authorized domains: ', load: 'Sign-in could not start. Check your connection and reload.', fail: 'Sign-in did not work: ',
    rules: 'Firebase refused access. Publish the contents of firestore.rules in Firestore, under Rules.', full: 'The free daily limit or storage of your Firebase project is used up. Changes on this device will sync later.', late: 'A change could not be synced: ', nodb: 'The database could not be reached: ' },
  zh: { title: '项目记录', intro: '登录后，在每台设备上都能看到你的记录。', google: '用谷歌账号登录', wait: '请稍等…', out: '退出登录', synced: '已同步', saving: '同步中…', offline: '离线，联网后同步',
    unsynced: '还有内容没有同步，请先联网再退出登录。', closed: '登录已取消，请再试一次。', popup: '浏览器拦住了登录窗口，请允许本页弹出窗口后再试。',
    domain: '请在 Firebase 的 Authentication → Settings → Authorized domains 里添加这个网址：', load: '无法开始登录，请检查网络后刷新页面。', fail: '登录没有成功：',
    rules: 'Firebase 拒绝了访问。请把 firestore.rules 的内容发布到 Firestore 的 Rules 里。', full: '你的 Firebase 项目今天的免费额度或存储空间用完了。这台设备上的改动会稍后同步。', late: '有一项改动没有同步成功：', nodb: '无法连接数据库：' },
};
const w = k => WORDS[document.documentElement.lang.startsWith('zh') ? 'zh' : 'en'][k];
const explain = (e, other) => e?.code === 'permission-denied' ? w('rules') : e?.code === 'resource-exhausted' ? w('full') : w(other) + (e?.code || e?.message || '');

// ---- sign-in screen and header
const gate = document.createElement('div');
gate.id = 'gate';
gate.style.cssText = 'position:fixed;inset:0;z-index:8;background:var(--bg);display:grid;place-content:center;justify-items:center;gap:16px;padding:24px;text-align:center';
gate.innerHTML = '<h1 style="margin:0"></h1><p style="margin:0;color:var(--mute)"></p><button id="google" class="main" disabled></button><p id="gateNote" role="alert" style="margin:0;max-width:46ch;overflow-wrap:anywhere"></p>';
document.body.append(gate);
const [title, intro, button, gateNote] = gate.children;
const status = document.createElement('span');
status.id = 'sync'; status.hidden = true; status.style.cssText = 'font-size:14px;color:var(--mute);margin-inline-start:auto';
const out = document.createElement('button');
out.id = 'signout'; out.className = 'plain'; out.hidden = true;
document.getElementById('lang').after(status, out);
let state = 'saving', loaded = false;
const label = () => {
  title.textContent = w('title'); intro.textContent = w('intro'); button.textContent = w(loaded ? 'google' : 'wait'); out.textContent = w('out'); status.textContent = w(state);
};
new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
label();
const banner = text => { const n = document.getElementById('note'); n.textContent = text; n.hidden = false; };

// ---- returning from Google (only when googleClientId is set). Read before the page looks at the address.
const home = location.origin + location.pathname.replace(/index\.html$/, '');
let answer = null;
if (/^#(.*&)?(id_token|error)=/.test(location.hash)) {
  answer = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);
}
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, '0')).join('');
const goToGoogle = async () => {
  const secret = { state: random(), nonce: random() };
  localStorage.setItem('signin', JSON.stringify(secret));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret.nonce));
  const nonce = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: config.googleClientId, redirect_uri: home, response_type: 'id_token', scope: 'openid email profile', state: secret.state, nonce, prompt: 'select_account',
  }));
};

// ---- Firebase
const begin = async () => {
  const [{ initializeApp }, A, F] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(`./vendor/firebase-${n}.js`)));
  const app = initializeApp(config.firebase);
  const auth = A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence], popupRedirectResolver: A.browserPopupRedirectResolver });
  const store = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  await auth.authStateReady();

  const problem = e => {
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'access_denied'].includes(e?.code)) return w('closed');
    if (e?.code === 'auth/popup-blocked') return w('popup');
    if (e?.code === 'auth/unauthorized-domain') return w('domain') + location.hostname;
    return w('fail') + (e?.code || e?.message || '');
  };
  if (answer && !auth.currentUser) {
    let secret = {};
    try { secret = JSON.parse(localStorage.getItem('signin')) || {}; } catch {}
    try {
      if (answer.get('error')) throw { code: answer.get('error') };
      if (!secret.state || answer.get('state') !== secret.state) throw { code: 'state' };
      await A.signInWithCredential(auth, new A.OAuthProvider('google.com').credential({ idToken: answer.get('id_token'), rawNonce: secret.nonce }));
    } catch (e) { gateNote.textContent = problem(e); }
  }
  localStorage.removeItem('signin');
  answer = null;
  loaded = true; label();
  button.disabled = false;
  button.onclick = async () => {
    gateNote.textContent = ''; button.disabled = true;
    try {
      if (config.googleClientId) await goToGoogle();
      else await A.signInWithPopup(auth, new A.GoogleAuthProvider());
    } catch (e) { gateNote.textContent = problem(e); }
    button.disabled = false;
  };
  const user = await new Promise(ok => { const stop = A.onAuthStateChanged(auth, u => { if (u) { ok(u); setTimeout(() => stop()); } }); });
  gate.hidden = true; gate.style.display = 'none'; status.hidden = out.hidden = false; out.title = user.email || '';

  // ---- saving. Firestore keeps each change on the device at once and sends it when it can,
  // so offline we do not wait for the answer; a refusal that comes later is shown in the bar.
  const settle = (work, limit) => new Promise((ok, no) => {
    let waiting = true;
    const go = () => { if (waiting) { waiting = false; removeEventListener('offline', go); ok(); } };
    work.then(go, e => { if (waiting) { waiting = false; no(e); } else banner(explain(e, 'late')); });
    if (!navigator.onLine) go(); else { addEventListener('offline', go); if (limit) setTimeout(go, limit); }
  });
  const mine = (...path) => F.doc(store, 'users', user.uid, ...path);
  const marks = new Map();
  const show = () => {
    const all = [...marks.values()];
    state = !navigator.onLine || all.some(m => m.fromCache) ? 'offline' : all.some(m => m.hasPendingWrites) ? 'saving' : 'synced';
    status.textContent = w(state);
  };
  addEventListener('online', show); addEventListener('offline', show);

  const db = {
    collection: c => {
      const ref = F.collection(store, 'users', user.uid, c);
      const q = { orderBy: () => q, limit: () => q, get: () => F.getDocs(ref),
        onSnapshot(next, fail) {
          return F.onSnapshot(ref, { includeMetadataChanges: true }, s => {
            marks.set(c, s.metadata); show();
            const real = s.docChanges().length || !s.metadata.fromCache || !navigator.onLine;
            if (real) next({ docs: s.docs, metadata: { fromCache: s.empty && s.metadata.fromCache } });
          }, fail);
        } };
      return q;
    },
    doc: path => {
      const ref = mine(...path.split('/'));
      return { set: d => settle(F.setDoc(ref, d), 8000), update: d => settle(F.updateDoc(ref, d), 8000), delete: () => settle(F.deleteDoc(ref), 8000) };
    },
  };

  // ---- files
  const urls = new Map(), blobs = new Map(), asked = new Set();
  const keep = new Promise(ok => { // copies already fetched on this device
    const r = indexedDB.open('project-log-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('blobs');
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
  });
  const kept = async (mode, work) => { const d = await keep; if (!d) return; return new Promise(ok => { const x = d.transaction('blobs', mode), r = work(x.objectStore('blobs')); x.oncomplete = () => ok(r?.result); x.onerror = x.onabort = () => ok(); }); };
  const remember = (id, blob) => { blobs.set(id, blob); if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob)); return blob; };
  const send = async (id, blob, type) => {
    const parts = Math.ceil(blob.size / PART), numbers = Array.from({ length: parts }, (_, i) => i);
    const worker = async () => { while (numbers.length) { const i = numbers.shift(); await settle(F.setDoc(mine('blobs', id, 'parts', String(i)), { data: F.Bytes.fromUint8Array(new Uint8Array(await blob.slice(i * PART, (i + 1) * PART).arrayBuffer())) })); } };
    await Promise.all([worker(), worker(), worker()]);
    await settle(F.setDoc(mine('blobs', id), { parts, size: blob.size, type }));
    remember(id, blob); await kept('readwrite', s => s.put(blob, id));
  };
  const erase = async (id, parts) => {
    const batch = F.writeBatch(store);
    for (let i = 0; i < parts; i++) batch.delete(mine('blobs', id, 'parts', String(i)));
    batch.delete(mine('blobs', id));
    await settle(batch.commit(), 8000);
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.delete(id); blobs.delete(id); await kept('readwrite', s => s.delete(id));
  };
  const assets = {
    async upload(file, { type }) {
      const id = random(), blob = new Blob([await file.arrayBuffer()], { type });
      try { await send(id, blob, type); } catch (e) { erase(id, Math.ceil(blob.size / PART)).catch(() => {}); throw { message: explain(e, 'late') }; }
      return { id, contentType: type, sizeBytes: blob.size };
    },
    async delete(id) { const s = await F.getDoc(mine('blobs', id)); await erase(id, s.exists() ? s.data().parts : 0); return { deleted: s.exists() }; },
  };
  const blob = async f => {
    if (blobs.has(f.asset)) return blobs.get(f.asset);
    const type = VIEWABLE.test(f.type) ? f.type : 'application/octet-stream';
    const saved = await kept('readonly', s => s.get(f.asset));
    if (saved) return remember(f.asset, new Blob([saved], { type }));
    const info = await F.getDoc(mine('blobs', f.asset));
    if (!info.exists()) throw new Error('Missing file');
    const parts = await Promise.all(Array.from({ length: info.data().parts }, (_, i) => F.getDoc(mine('blobs', f.asset, 'parts', String(i)))));
    const whole = new Blob(parts.map(p => { if (!p.exists()) throw new Error('Missing part'); return p.data().data.toUint8Array(); }), { type });
    if (whole.size !== info.data().size) throw new Error('Incomplete file');
    await kept('readwrite', s => s.put(whole, f.asset));
    return remember(f.asset, whole);
  };
  const save = (filename, data) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data])); a.href = u; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  Object.assign(page, {
    url(f) {
      if (!urls.has(f.asset) && /^image\/(png|jpeg|gif|webp)$/.test(f.type) && f.size < 3e6 && !asked.has(f.asset)) { asked.add(f.asset); blob(f).then(() => page.changed?.(), () => {}); }
      return urls.get(f.asset) || '';
    },
    blob,
    async open(f) {
      if (!VIEWABLE.test(f.type)) return save(f.name, await blob(f));
      const tab = window.open(urls.get(f.asset) || '', '_blank'); // opened within the tap, or browsers block it
      if (urls.has(f.asset) && tab) return;
      try { const b = await blob(f); if (tab) tab.location.replace(urls.get(f.asset)); else save(f.name, b); } catch (e) { tab?.close(); throw e; }
    },
    async restore(backup, typeOf) {
      const items = [], files = [];
      for (const c of ['projects', 'entries', 'files']) for (const { id, ...data } of backup[c] || []) {
        if (!/^[\w-]{1,80}$/.test(id)) throw new Error('Bad id');
        if (c === 'files') {
          const raw = backup.blobs?.[data.asset];
          if (typeof raw !== 'string' || !/^[\w-]{1,100}$/.test(data.asset)) throw new Error('Missing file');
          data.type = typeOf(String(data.name));
          files.push([data.asset, new Blob([Uint8Array.from(atob(raw), ch => ch.charCodeAt(0))], { type: data.type })]);
        }
        items.push([c, id, data]);
      }
      for (const [id, b] of files) await send(id, b, b.type);
      while (items.length) { const batch = F.writeBatch(store); for (const [c, id, data] of items.splice(0, 300)) batch.set(mine(c, id), data); await settle(batch.commit(), 8000); }
    },
  });

  // ---- signing out leaves nothing of this account on the device
  out.onclick = async () => {
    out.disabled = true;
    const sent = await Promise.race([F.waitForPendingWrites(store).then(() => true), new Promise(ok => setTimeout(ok, 5000, false))]);
    if (!sent) { banner(w('unsynced')); out.disabled = false; return; }
    await A.signOut(auth);
    await F.terminate(store); await F.clearIndexedDbPersistence(store).catch(() => {});
    (await keep)?.close(); indexedDB.deleteDatabase('project-log-files');
    localStorage.removeItem('draft');
    window.claude.hot = null;
    location.reload();
  };
  return { db, assets, downloads: { save: async ({ filename, data }) => save(filename, data) } };
};

const page = window.projectLogLocal = { url: () => '', open: async () => {}, problem: e => explain(e, 'nodb') };
const service = begin();
service.catch(e => { console.error(e); gateNote.textContent = w('load'); button.hidden = true; });
window.claude = { use: async name => (await service)[name] ?? null };
}
