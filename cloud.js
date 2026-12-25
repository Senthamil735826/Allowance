'use strict';
// Reads the locked copy your phone keeps in your own Google Drive, and leaves locked change requests for it.
window.CLOUD = (() => {
  const API = 'https://www.googleapis.com', SCOPE = 'https://www.googleapis.com/auth/drive.appdata', enc = new TextEncoder(), dec = new TextDecoder();
  let token = null, key = null, salt = null, seen = '', waiting = [], opened = new Map(), told = 0;
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function makeKey(password, s) {
    const k = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: un64(s), iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function lock(text, label) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(label) }, key, enc.encode(text));
    let s = ''; for (const x of new Uint8Array(bytes)) s += String.fromCharCode(x);
    return ['ALW1', salt, b64(iv), btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')].join('.');
  }
  async function open(sealed, label, k = key) {
    const p = sealed.trim().split('.');
    if (p.length !== 4 || p[0] !== 'ALW1') throw new Error('This copy is damaged. Sync again from your phone.');
    return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(p[2]), additionalData: enc.encode(label) }, k, un64(p[3])));
  }
  class SignIn extends Error { }
  async function drive(path, at = {}) {
    let r;
    try { r = await fetch(API + path, { ...at, headers: { Authorization: 'Bearer ' + token, ...at.headers } }); } catch { throw new Error('No internet. Check your connection.'); }
    if (r.status === 401) { token = null; login(); throw new SignIn('Google signed you out. Sign in again.'); }
    if (r.status === 403) throw new Error('Google refused. Check that the Drive API is on in your Google project.');
    if (!r.ok) throw new Error('Google Drive did not answer. Try again later.');
    return r;
  }
  async function list() {
    const out = []; let page = '';
    do { const j = await (await drive('/drive/v3/files?spaces=appDataFolder&pageSize=200&fields=' + encodeURIComponent('nextPageToken,files(id,name,modifiedTime)') + (page && '&pageToken=' + encodeURIComponent(page)))).json(); out.push(...j.files); page = j.nextPageToken || ''; } while (page);
    return out;
  }
  const read = async id => (await drive(`/drive/v3/files/${id}?alt=media`)).text();
  const newest = fs => fs.filter(f => f.name === 'state').sort((a, b) => a.modifiedTime < b.modifiedTime ? 1 : -1)[0];

  async function state() {
    const fs = await list(), st = newest(fs), ops = fs.filter(f => f.name.startsWith('op-')).sort((a, b) => a.name < b.name ? -1 : 1);
    if (!st) throw new Error('Your phone has not synced yet. Open Allowance on your phone and turn on sync.');
    const mark = st.id + st.modifiedTime + ops.map(o => o.id).join();
    if (S && mark === seen) return null;
    const sealed = await read(st.id);
    if (sealed.split('.')[1] !== salt) { key = null; login(); throw new SignIn('Your data password was changed on your phone. Enter the new one.'); }
    const s = JSON.parse(await open(sealed, 'state')), list_ = [];
    for (const o of ops) { if (!opened.has(o.id)) try { opened.set(o.id, JSON.parse(await open(await read(o.id), o.name)).say); } catch (e) { if (e instanceof SignIn) throw e; opened.set(o.id, 'A change'); } list_.push({ name: o.name, say: opened.get(o.id) }); }
    waiting = list_; seen = mark; s.cloud = true;
    try { told = +localStorage.told || told; } catch { }
    if (s.problems.length && s.syncedAt !== told) setTimeout(() => toast('Your phone could not make a change: ' + s.problems.at(-1)), 300);
    told = s.syncedAt; try { localStorage.told = told; } catch { }
    return s;
  }
  const rs = v => '₹' + v;
  const words = (p, b) => ({
    save: () => `${b.id ? 'Edit' : 'Add'} ${rs(b.amount)} ${b.kind === 'SENT' ? 'at' : 'from'} ${b.store || 'no name'}`, delete: () => 'Delete ' + (b.ids.length === 1 ? (S.txns.find(t => t.id === b.ids[0]) || { store: 'an entry' }).store : b.ids.length + ' entries'),
    returned: () => b.toMe ? `${b.person} returned ${rs(b.amount)}` : `Paid ${b.person} back ${rs(b.amount)}`, owe: () => `${b.person} paid ${rs(b.amount)} for you`, limit: () => 'Weekly limit ' + rs(b.amount), wish: () => 'Budget list: ' + b.name,
    bought: () => 'Bought ' + (S.wishes.find(w => w.id === b.id) || { name: 'an item' }).name, unwish: () => 'Remove ' + (S.wishes.find(w => w.id === b.id) || { name: 'an item' }).name, tell: () => b.text })[p]();
  function check(p, b) {
    if ('amount' in b && !(/^\s*₹?\s*[\d,]+(\.\d{1,2})?\s*$/.test(b.amount) && parseFloat(b.amount.replace(/[₹,\s]/g, '')) > 0)) throw new Error('Enter a valid amount.');
    if (['person', 'name'].some(k => k in b && !b[k].trim())) throw new Error('Fill in the name.');
  }
  async function post(path, body) {
    check(path, body);
    const name = `op-${String(Date.now()).padStart(14, '0')}-${crypto.randomUUID()}`, B = crypto.randomUUID();
    const text = await lock(JSON.stringify({ path, body, say: words(path, body) }), name);
    await drive('/upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + B }, body: `--${B}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: ['appDataFolder'] })}\r\n--${B}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}\r\n--${B}--\r\n` });
    return { name };
  }
  async function api(path, body) {
    if (path.startsWith('state')) return state();
    if (path === 'logout') { token = key = salt = null; seen = ''; waiting = []; opened.clear(); chat = []; return {}; }
    return post(path, body);
  }

  // ---- screens ----
  const saved = () => { try { return localStorage.client || ''; } catch { return ''; } };
  const page = (title, text, ...kids) => { clearTimeout(timer); document.querySelectorAll('dialog').forEach(d => d.remove()); $('#root').replaceChildren(h('div.login', null, h('div.enter', { css: { display: 'grid', gap: '15px', width: 'min(400px,100%)' } }, h('h1', null, title), h('div.muted', null, text), kids))); };
  function login(edit) {
    const err = h('div.err', { role: 'alert' });
    if (!saved() || edit === true) {
      const [l, i] = field('Google client ID', { required: true, value: saved(), class: 'plain', placeholder: '1234-abcd.apps.googleusercontent.com' });
      page('Set up this browser', 'Paste the client ID of the web application from your Google project. This is needed once in each browser.', h('form', { onsubmit: e => { e.preventDefault(); const v = i.value.trim(); if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) { err.textContent = 'It ends with .apps.googleusercontent.com. Copy it again.'; return; } localStorage.client = v; login(); } }, l, err, h('button.btn.main', null, 'Continue')));
      return i.focus();
    }
    if (!token) {
      const go = () => {
        err.textContent = '';
        if (!window.google || !google.accounts) { err.textContent = 'Google sign-in did not load. Check your internet, turn off blockers for this page, and reload.'; return; }
        google.accounts.oauth2.initTokenClient({ client_id: saved(), scope: SCOPE, error_callback: e => { err.textContent = e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google window. Allow pop-ups for this page.' : 'Sign-in was closed before it finished.'; },
          callback: r => { if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) { err.textContent = 'Google did not give access. Try again and allow it.'; return; } token = r.access_token; if (key) resume(); else password(); } }).requestAccessToken({ prompt: '' });
      };
      return page('Open Allowance', 'Sign in with the same Google account as on your phone.', err, h('button.btn.main', { onclick: go }, 'Continue with Google'), h('button.link', { onclick: () => login(true) }, 'Change client ID'));
    }
    password();
  }
  async function resume() { try { await load(); if (S) { draw(); poll(); } } catch (e) { if (!(e instanceof SignIn)) password(e.message); } }
  function password(message) {
    const err = h('div.err', { role: 'alert' }, message || ''), [l, i] = field('Data password', { type: 'password', required: true, class: 'plain', autocomplete: 'current-password' }), b = h('button.btn.main', null, 'Open');
    page('Enter your data password', 'The one you chose on your phone. It unlocks your records in this browser and is not sent anywhere.', h('form', { onsubmit: async e => {
      e.preventDefault(); b.disabled = true; err.textContent = '';
      try {
        const st = newest(await list()); if (!st) throw new Error('No Allowance data in this Google account. Turn on sync in the phone app first, with this same account.');
        const sealed = await read(st.id), s = sealed.split('.')[1], k = await makeKey(i.value, s);
        try { await open(sealed, 'state', k); } catch { throw new Error('That password does not open your records.'); }
        key = k; salt = s; seen = ''; S = null; await load(); poll();
      } catch (x) { if (!(x instanceof SignIn)) { err.textContent = x.message; b.disabled = false; i.select(); } }
    } }, l, err, b));
    i.focus();
  }
  const when = t => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const notes = () => [h('div.note', { role: 'status' }, h('small', null, 'As of ' + when(S.syncedAt) + ', when your phone last sent changes.'), waiting.length > 0 && h('div', null, h('b', null, `Waiting for your phone: `), waiting.map(w => w.say).join(', ') + '. Open the app to update at once.'))];
  function agentPage() {
    const send = async t => { t = t.trim(); if (!t || asking) return; const known = S.answers.find(a => a.q === t); if (known) { chat.push({ me: true, t }, { t: known.a }); draw(); return; }
      asking = true; try { const r = await api('tell', { text: t, day: S.today > localDay() ? S.today : localDay() }); chat.push({ me: true, t }, { id: r.name }); await load(); } catch (e) { toast(e.message); } asking = false; if (S && token) { draw(); const i = $('#say'); if (i) { i.value = ''; i.focus(); } } };
    const i = h('input', { id: 'say', placeholder: 'Spent 250 at Zomato', 'aria-label': 'Message', autocomplete: 'off' });
    const text = m => m.t || (S.replies.find(r => r.id === m.id) || {}).a || 'Sent to your phone. The answer shows here after it syncs.';
    return h('main', null, top_('Assistant'), h('p.muted', null, 'Choose a question for an instant answer. Anything you type is carried out by your phone when it next syncs.'),
      h('div.chat', { 'aria-live': 'polite', css: { 'margin-top': '14px' } }, chat.map(m => h('div.msg' + (m.me ? '.me' : ''), null, text(m)))), h('div.chips', { css: { 'margin-bottom': '12px' } }, S.answers.map(a => chip(a.q, false, () => send(a.q)))),
      h('form', { onsubmit: e => { e.preventDefault(); send(i.value); } }, h('div.row', null, i, h('button.btn.main', null, icon('send'), 'Send'))));
  }
  const localDay = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
  return { api, login, notes, agent: agentPage };
})();
