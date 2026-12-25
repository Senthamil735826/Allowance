'use strict';
const $ = (s, r = document) => r.querySelector(s);
// Text always goes in as text, never as HTML.
function h(tag, at, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(at || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'css') for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x);
    else if (k === 'value' || k === 'checked') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false));
  return e;
}
function icon(n) { const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'), p = document.createElementNS(N, 'path'); s.setAttribute('viewBox', '0 0 960 960'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[n] || ICONS.other); s.append(p); return s; }
const CAT = { FOOD: 'food', SNACKS: 'snacks', GROCERIES: 'groceries', TRAVEL: 'travel', SHOPPING: 'shopping', ENTERTAINMENT: 'fun', BILLS: 'bills', HEALTH: 'health', EDUCATION: 'education', SAVINGS: 'savings', OTHER: 'other', INCOME: 'income', RETURN: 'swap' };
const inr = p => (p < 0 ? '-' : '') + '₹' + (Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
const plain = p => p % 100 ? (p / 100).toFixed(2) : String(p / 100);
const day = d => { const t = new Date(S.today + 'T12:00'), x = new Date(d + 'T12:00'), n = Math.round((t - x) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : x.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); };
let S = null, tab = 'home', period = 'week', picked = null, sel = new Set(), q = '', kind = '', cat = '', chat = [], timer, asking = false;

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e.t); e.t = setTimeout(() => e.classList.remove('on'), 3500); }
const cloud = window.CLOUD;
const THEMES = { auto: ['Same as device', 'phone'], light: ['Light', 'light'], dark: ['Dark', 'dark'] };
let theme = 'auto'; try { theme = localStorage.theme || 'auto'; } catch { }
function paint() { if (theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; } paint();
async function api(path, body) {
  if (cloud) return cloud.api(path, body);
  let r;
  try { r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Allowance': '1' }, body: JSON.stringify(body) } : {}); }
  catch { throw new Error('Your phone is not reachable. Check the Wi-Fi and that laptop view is on.'); }
  if (r.status === 204) return null;
  const j = await r.json();
  if (r.status === 401 && path !== 'login') { S = null; login(); throw new Error('Enter the new code from your phone.'); }
  if (!r.ok) throw new Error(j.error);
  return j;
}
async function load() { const n = await api('state' + (S ? '?v=' + encodeURIComponent(S.v) : '')); if (n) { S = n; sel = new Set([...sel].filter(i => S.txns.some(t => t.id === i))); draw(); } }
let away = false;
function poll() { clearTimeout(timer); timer = setTimeout(async () => { if (S && !document.hidden) try { await load(); if (away) { away = false; toast('Connected again.'); } } catch (e) { if (S && !away) { away = true; toast(e.message); } } if (S) poll(); }, cloud ? 20000 : 4000); }
async function run(path, body, done) { try { const r = await api(path, body); await load(); if (done) toast(done); return r || true; } catch (e) { toast(e.message); return false; } }

function login() {
  if (cloud) return cloud.login();
  clearTimeout(timer); document.querySelectorAll('dialog').forEach(d => d.remove());
  const err = h('div.err', { role: 'alert' });
  const inp = h('input', { inputmode: 'numeric', maxlength: 7, autocomplete: 'off', 'aria-label': '6-digit code' });
  $('#root').replaceChildren(h('div.login', null, h('form.enter', { onsubmit: async e => { e.preventDefault(); try { await api('login', { code: inp.value.replace(/\D/g, '') }); await load(); poll(); } catch (x) { err.textContent = x.message; inp.select(); } } },
    h('h1', null, 'Open Allowance'), h('div.muted', null, 'Enter the 6-digit code shown on your phone.'), inp, err, h('button.btn.main', null, 'Continue'))));
  inp.focus();
}

const TABS = [['home', 'Home', 'home'], ['activity', 'Activity', 'list'], ['split', 'Split', 'people'], ['budget', 'Budget', 'wallet'], ['agent', 'Assistant', 'agent']];
function draw(enter) {
  const f = document.activeElement, id = f && f.id, pos = f && f.selectionStart, typed = id === 'say' ? f.value : null;
  const view = { home, activity, split, budget, agent }[tab]();
  if (enter) view.classList.add('enter');
  $('#root').replaceChildren(h('div.app', null, h('nav', { 'aria-label': 'Main' }, h('b', null, 'Allowance'),
    TABS.map(([k, l, i]) => h('button', { 'aria-current': tab === k && 'page', onclick: () => { tab = k; draw(true); scrollTo(0, 0); } }, icon(i), l)),
    h('button.end', { 'aria-label': 'Colours: ' + THEMES[theme][0], onclick: () => { const k = Object.keys(THEMES); theme = k[(k.indexOf(theme) + 1) % 3]; try { localStorage.theme = theme; } catch { } paint(); draw(); } }, icon(THEMES[theme][1]), THEMES[theme][0]),
    h('button', { onclick: async () => { try { await api('logout', {}); } catch { } S = null; login(); } }, icon('close'), cloud ? 'Sign out' : 'Disconnect')), view));
  if (cloud) view.prepend(...cloud.notes());
  view.querySelectorAll('.grid>*,.rows>*').forEach((e, i) => e.style.setProperty('--i', Math.min(i, 9)));
  if (id) { const e = document.getElementById(id); if (e) { if (typed != null) e.value = typed; e.focus(); try { e.setSelectionRange(pos, pos); } catch { } } }
}
const top_ = (t, ...b) => h('div.top', null, h('h1', null, t), b);
const addBtn = () => h('button.btn.main', { onclick: () => entry() }, icon('add'), 'Add entry');
const chip = (t, on, f) => h('button.chip', { 'aria-pressed': String(!!on), onclick: f }, t);
const rank = (n, v, max, note, over, ic) => h('div.row.rank', null, ic && h('div.tile', null, icon(ic)), h('div.grow', null, h('div.row', null, h('span.grow.cut', null, n), h('b', null, inr(v))), h('div.track', null, h('i' + (over ? '.over' : ''), { css: { width: Math.min(100, v / Math.max(max, 1) * 100) + '%' } })), note && h('small' + (over ? '.bad' : ''), null, note)));

function home() {
  const w = S.week, x = S[period], left = S.limit - w.spent, n = w.days.findIndex(d => d.d === S.today) + 1;
  const hero = S.limit ? h('div.card.hero', null, h('small', null, left >= 0 ? 'Left this week' : "Over this week's limit"), h('div.big', null, inr(Math.abs(left))),
    h('div.pace' + (left < 0 ? '.over' : ''), null, h('i', { css: { width: Math.min(100, w.spent / S.limit * 100) + '%' } }), h('u', { css: { left: `calc(${n / 7 * 100}% - 3px)` } })),
    h('small', null, `${inr(w.spent)} of ${inr(S.limit)}. The marker shows an even pace for today.`), left > 0 && h('p', { css: { 'margin-top': '14px' } }, h('b', null, S.safe >= 100 ? `You can spend ${inr(Math.floor(S.safe / 100) * 100)} more today` : "You have used today's share")))
    : h('div.card.hero', null, h('small', null, 'Spent this week'), h('div.big', null, inr(w.spent)), h('p', null, 'Set a weekly limit in Budget to get alerts.'));
  return h('main', null, top_(S.name ? 'Hi, ' + S.name.split(' ')[0] : 'Your money', cloud ? h('button.btn', { onclick: () => print() }, icon('download'), 'Print or save as PDF') : h('a.btn', { href: `/api/statement?period=${period}`, download: '' }, icon('download'), 'Statement'), addBtn()),
    h('div.grid', null, h('div.s5.stack', null, hero, monthLeft(), h('div.two', null, h('div.card', null, h('small', null, 'Sent'), h('div.mid', null, inr(x.sent))), h('div.card', null, h('small', null, 'Received'), h('div.mid', null, inr(x.received))))),
      h('div.card.s7', null, h('div.row.wrap', null, h('div.grow', null, h('div.mid', null, inr(x.spent)), h('small', { class: x.difference < 0 ? 'good' : x.difference > 0 ? 'bad' : '' }, x.comparison)), chip('This week', period === 'week', () => { period = 'week'; picked = null; draw(); }), chip('This month', period === 'month', () => { period = 'month'; picked = null; draw(); })), bars(x)),
      S.insights.length > 0 && h('div.card.s12', null, h('h2', null, 'What stands out this month'), h('ul.tips', null, S.insights.map(t => h('li', null, t)))),
      h('div.card.s6', null, h('h2', null, 'Where it went'), x.cats.length ? x.cats.map(c => rank(c.name, c.v, x.cats[0].v, null, false, CAT[c.id])) : h('p.muted', null, 'No spending yet.')),
      h('div.card.s6', null, h('h2', null, 'Top stores'), x.stores.length ? x.stores.map(c => rank(c.name, c.v, x.stores[0].v)) : h('p.muted', null, 'No spending yet.'))));
}
function monthLeft() {
  const b = S.monthBudget, left = b - S.month.spent, t = new Date(S.today + 'T12:00'), n = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() - t.getDate() + 1;
  if (!b) return h('div.card', null, h('small', null, 'Left this month'), h('p', null, 'Tell the Assistant "my allowance is 10000 per month" to see this.'));
  return h('div.card', null, h('small', null, left >= 0 ? 'Left this month' : "Over this month's allowance"), h('div.mid' + (left < 0 ? '.bad' : ''), null, inr(Math.abs(left))), h('small', null, `${inr(S.month.spent)} of ${inr(b)} spent.` + (left > 0 ? ` About ${inr(Math.floor(left / n / 100) * 100)} a day for ${n} day${n > 1 ? 's' : ''}.` : '')));
}
function bars(x) {
  const lim = S.limit / 7, max = Math.max(lim, ...x.days.map(d => d.v), 1), many = x.days.length > 7;
  const cur = x.days.find(d => d.d === picked) || x.days.find(d => d.d === S.today) || x.days[0], lab = h('div', { css: { 'margin-top': '18px' }, 'aria-live': 'polite' });
  const say = d => lab.replaceChildren(h('b', null, inr(d.v)), ' ', h('span.muted', null, day(d.d))); say(cur);
  const all = x.days.map(d => h('button' + (d.d === cur.d ? '.on' : '') + (d.v ? '' : '.zero'), { 'aria-label': `${day(d.d)}, ${inr(d.v)}`, onmouseenter: () => say(d), onfocus: () => say(d), onmouseleave: () => say(x.days.find(y => y.d === picked) || cur), onclick: e => { picked = d.d; all.forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); say(d); } }, h('i', { css: { height: d.v / max * 100 + '%' } })));
  const names = many ? [x.days[0], x.days[x.days.length >> 1], x.days.at(-1)].map(d => +d.d.slice(8)) : x.days.map(d => new Date(d.d + 'T12:00').toLocaleDateString('en-IN', { weekday: 'short' }));
  return h('div', null, lab, h('div.bars' + (many ? '.many' : ''), null, all, lim > 0 && h('u', { css: { bottom: lim / max * 100 + '%' } })), h('div.days.muted' + (many ? '.many' : ''), null, names.map(n => h('span', null, n))), lim > 0 && h('small.key', null, `${inr(Math.floor(lim / 100) * 100)} a day keeps you on limit`));
}

function activity() {
  const list = S.txns.filter(t => (!kind || t.kind === kind) && (!cat || t.cat === cat) && (!q || (t.store + ' ' + t.note).toLowerCase().includes(q.toLowerCase())));
  const days = {}; list.forEach(t => (days[t.day] ||= []).push(t));
  const cats = [...new Map(S.txns.map(t => [t.cat, t.catName]))];
  return h('main', null, top_('Activity', sel.size > 0 && [h('span.muted', null, `${sel.size} selected, ${inr(S.txns.filter(t => sel.has(t.id)).reduce((a, t) => a + t.amount, 0))}`), h('button.btn', { onclick: () => { sel.clear(); draw(); } }, 'Clear'), !cloud && h('a.btn', { href: '/api/receipt?ids=' + [...sel].join(','), download: '' }, icon('download'), 'Receipt')], addBtn()),
    h('div.row', { css: { 'margin-bottom': '12px', 'flex-wrap': 'wrap' } }, h('input#q'.split('#')[0], { id: 'q', placeholder: 'Search store or note', 'aria-label': 'Search store or note', value: q, css: { 'max-width': '340px' }, oninput: e => { q = e.target.value; draw(); } }),
      h('div.chips', null, chip('All', !kind && !cat, () => { kind = cat = ''; draw(); }), chip('Sent', kind === 'SENT', () => { kind = kind === 'SENT' ? '' : 'SENT'; draw(); }), chip('Received', kind === 'RECEIVED', () => { kind = kind === 'RECEIVED' ? '' : 'RECEIVED'; draw(); }), cats.map(([k, l]) => chip(l, cat === k, () => { cat = cat === k ? '' : k; draw(); })))),
    list.length ? h('div.rows', null, Object.entries(days).map(([d, ts]) => h('section', null, h('div.dayhead', null, h('b', null, day(d)), h('small', null, inr(ts.reduce((a, t) => a + t.spend, 0)) + ' spent')), ts.map(row)))) : h('div.card', null, h('h2', null, S.txns.length ? 'No matches' : 'No entries yet'), h('p.muted', null, S.txns.length ? 'Try another name or clear the filters.' : 'Add what you spent and it is listed here.')));
}
function row(t) {
  const fixed = t.cat === 'RETURN' || t.owed, sub = [t.catName, t.time, t.owed && 'friend paid', t.people.length && `shared with ${t.people.join(', ')}, your share ${inr(t.spend)}`, t.note].filter(Boolean).join(', ');
  return h('div.txn.row' + (sel.has(t.id) ? '.sel' : ''), null, h('input', { type: 'checkbox', checked: sel.has(t.id), 'aria-label': 'Select ' + t.store, onchange: () => { sel.has(t.id) ? sel.delete(t.id) : sel.add(t.id); draw(); } }), h('div.tile', null, icon(CAT[t.cat])),
    h('div.grow', null, h('div.cut', null, h('b', null, t.store)), h('small', null, h('div.cut', null, sub))), h('b' + (t.kind === 'RECEIVED' ? '.good' : ''), null, (t.kind === 'SENT' ? '-' : '+') + inr(t.amount)),
    !fixed && h('button.icon', { 'aria-label': 'Edit ' + t.store, onclick: () => entry(t) }, icon('edit')), h('button.icon', { 'aria-label': 'Delete ' + t.store, onclick: () => ask('Delete this entry?', t.people.length ? 'What friends owe for it is removed too.' : t.cat === 'RETURN' ? 'The share it settled becomes pending again.' : 'This cannot be undone.', 'Delete', () => run('delete', { ids: [t.id] }, 'Entry deleted.')) }, icon('delete')));
}

function dialog(title, body, action, save) {
  const err = h('div.err', { role: 'alert' }), btn = h('button.btn.main', null, action);
  const d = h('dialog', { onclose: () => d.remove() }, h('form', { onsubmit: async e => { e.preventDefault(); btn.disabled = true; err.textContent = ''; try { await save(); d.close(); await load(); } catch (x) { err.textContent = x.message; } btn.disabled = false; } }, h('h1', null, title), body, err, h('div.two', null, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel'), btn)));
  document.body.append(d); d.showModal(); return d;
}
const ask = (t, text, action, f) => dialog(t, h('p', null, text), action, f);
const field = (l, at) => { const i = h('input', { autocomplete: 'off', ...at }); return [h('label', null, l, i), i]; };
const money = (l, v) => field(l, { inputmode: 'decimal', required: true, value: v ? plain(v) : '' });

function entry(t) {
  let k = t ? t.kind : 'SENT', people = new Set(t ? t.people : []), chosen = t && t.kind === 'SENT' ? t.cat : '';
  const [al, amt] = money('Amount (₹)', t && t.amount), [sl, store] = field('Store or person', { value: t ? t.store : '' }), [dl, date] = field('Date', { type: 'date', max: S.today, value: t ? t.day : S.today }), [nl, note] = field('Note (optional)', { value: t ? t.note : '' }), [fl, friend] = field("Share with (friends' names, separated by commas)", { value: t ? t.people.join(', ') : '' });
  const c = h('select', { onchange: e => chosen = e.target.value }, h('option', { value: '' }, 'Choose for me'), S.categories.map(x => h('option', { value: x.id }, x.name))); c.value = chosen;
  const cl = h('label', null, 'Category', c), kinds = h('div.chips');
  const sync = () => { kinds.replaceChildren(chip('Sent', k === 'SENT', e => { e.preventDefault(); k = 'SENT'; sync(); }), chip('Received', k === 'RECEIVED', e => { e.preventDefault(); k = 'RECEIVED'; sync(); })); kinds.childNodes.forEach(b => b.type = 'button'); cl.hidden = fl.hidden = k !== 'SENT'; cl.style.display = fl.style.display = k === 'SENT' ? '' : 'none'; }; sync();
  dialog(t ? 'Edit entry' : 'Add entry', [kinds, al, sl, h('div.two', null, dl, cl), fl, nl], t ? 'Save changes' : 'Add entry', () => api('save', { id: t ? t.id : 0, kind: k, amount: amt.value, store: store.value, category: chosen, day: date.value, note: note.value, people: friend.value.split(',') }));
  amt.focus();
}

function split() {
  const get = S.people.filter(p => p.balance > 0).reduce((a, p) => a + p.balance, 0), give = -S.people.filter(p => p.balance < 0).reduce((a, p) => a + p.balance, 0);
  return h('main', null, top_('Split and return', h('button.btn', { onclick: () => { const [a, A] = money('Your share (₹)'), [b, B] = field("Friend's name", { required: true }), [c, C] = field('What for'); dialog('A friend paid for me', [a, b, c], 'Save', () => api('owe', { amount: A.value, person: B.value, what: C.value })); } }, icon('people'), 'A friend paid for me'), addBtn()),
    h('div.grid', null, h('div.card.s6', null, h('small', null, 'You will get'), h('div.mid.good', null, inr(get))), h('div.card.s6', null, h('small', null, 'You owe'), h('div.mid.copper', null, inr(give))),
      S.people.length ? S.people.map(p => h('div.card.s6', null, h('div.row', null, h('div.tile', null, p.name[0].toUpperCase()), h('div.grow', null, h('div.cut', null, h('b', null, p.name)), h('small', { class: p.balance > 0 ? 'good' : p.balance < 0 ? 'copper' : '' }, p.balance > 0 ? 'Owes you ' + inr(p.balance) : p.balance < 0 ? 'You owe ' + inr(-p.balance) : 'All settled')),
        p.balance !== 0 && h('button.btn', { onclick: () => { const [l, i] = money('Amount (₹)', p.open), me = p.balance > 0; dialog(me ? p.name + ' returned' : 'Pay back ' + p.name, [l, h('small', null, inr(p.open) + ' is pending')], me ? 'Mark as returned' : 'Mark as paid', () => api('returned', { person: p.name, amount: i.value, toMe: me })); } }, p.balance > 0 ? 'Returned' : 'Pay back')),
        p.lent > 0 && rank('Returned to you', p.returned, p.lent, `of ${inr(p.lent)} shared` + (p.days < 0 ? '' : p.days === 0 ? ', usually the same day' : `, usually after ${p.days} day${p.days > 1 ? 's' : ''}`)))) : h('div.card.s12', null, h('h2', null, 'Nothing shared yet'), h('p.muted', null, "Add an entry with your friends' names and what they owe shows up here."))));
}

function budget() {
  const w = S.week.spent, done = S.wishes.filter(x => x.final), est = done.reduce((a, x) => a + x.estimate, 0), fin = done.reduce((a, x) => a + x.final, 0);
  return h('main', null, top_('Budget'), h('div.grid', null,
    h('div.s6.stack', null, h('div.card', null, h('div.row', null, h('h2.grow', null, 'Weekly limit'), h('button.btn', { onclick: () => { const [l, i] = money('Most I want to spend in a week (₹)', S.limit); dialog('Weekly limit', l, 'Save limit', () => api('limit', { amount: i.value })); } }, S.limit ? 'Change' : 'Set limit')),
      S.limit ? rank('Spent this week', w, S.limit, w <= S.limit ? `${inr(S.limit - w)} left of ${inr(S.limit)}` : `${inr(w - S.limit)} over ${inr(S.limit)}`, w > S.limit) : h('p.muted', null, 'Your phone alerts you at 80% and when you cross it.')),
      h('div.card', null, h('div.row', null, h('h2.grow', null, 'Budget list'), h('button.btn', { onclick: () => { const [a, A] = field('What do you want?', { required: true }), [b, B] = money('Estimated cost (₹)'); dialog('Add to budget list', [a, b], 'Add item', () => api('wish', { name: A.value, amount: B.value })); } }, icon('add'), 'Add item')),
        done.length > 0 && h('p', { class: fin > est ? 'bad' : 'good', css: { margin: '8px 0' } }, fin > est ? `${inr(fin - est)} more than you estimated for ${done.length} bought` : fin < est ? `${inr(est - fin)} less than you estimated for ${done.length} bought` : 'Exactly what you estimated'),
        S.wishes.length ? S.wishes.map(x => h('div.row.rank', null, h('div.tile', null, icon(x.final ? 'check' : CAT[x.cat])), h('div.grow', null, h('div.cut', null, h('b', null, x.name)), h('small', null, 'Estimate ' + inr(x.estimate) + (x.final ? ', final ' + inr(x.final) : ''))),
          !x.final && h('button.btn', { onclick: () => { const [l, i] = money('Final cost (₹)', x.estimate), r = h('input', { type: 'checkbox', checked: true }); dialog('Bought ' + x.name, [l, h('label.check', null, r, 'Add to my spending')], 'Save final cost', () => api('bought', { id: x.id, amount: i.value, record: r.checked })); } }, 'Bought'),
          h('button.icon', { 'aria-label': 'Remove ' + x.name, onclick: () => ask(`Remove ${x.name}?`, 'It is taken off your budget list.', 'Remove', () => api('unwish', { id: x.id })) }, icon('delete')))) : h('p.muted', null, 'List what you want to buy with an estimated cost, then compare it with the final cost.'))),
    h('div.card.s6', null, h('h2', null, 'My allowance'), S.allowance ? [h('small', null, `${inr(S.allowance)} a ${S.period}. Change the division on your phone.`), S.plan.map(p => { const o = p.id !== 'SAVINGS' && p.v > p.has; return rank(p.name, p.v, p.has, p.id === 'SAVINGS' ? `of ${inr(p.has)} to put aside` : !p.has ? 'Not in your plan' : o ? `${inr(p.v - p.has)} over ${inr(p.has)}` : `${inr(p.has - p.v)} left of ${inr(p.has)}`, o, CAT[p.id]); })] : h('p.muted', null, 'Enter your allowance in Budget on your phone to divide it.'))));
}

function agent() {
  if (cloud) return cloud.agent();
  const send = async t => { t = t.trim(); if (!t || asking) return; asking = true; chat.push({ me: true, t }); draw(); try { const r = await api('ask', { text: t }); chat.push({ t: r.text, undo: r.undo }); await load(); } catch (e) { chat.push({ t: e.message }); } asking = false; if (S) { draw(); const i = $('#say'); if (i) { i.value = ''; i.focus(); } scrollTo(0, document.body.scrollHeight); } };
  const i = h('input', { id: 'say', placeholder: 'Spent 250 at Zomato', 'aria-label': 'Message', autocomplete: 'off' });
  return h('main', null, top_('Assistant'), h('div.chat', { 'aria-live': 'polite' }, h('p.muted', null, 'Tell it what happened or what you need. Your phone does the work.'), chat.map(m => h('div.msg' + (m.me ? '.me' : ''), null, m.t, m.undo > 0 && S.txns.some(t => t.id === m.undo) && h('div', null, h('button.btn', { onclick: async () => { if (await run('delete', { ids: [m.undo] })) { m.t = 'Removed. Nothing was saved.'; m.undo = 0; draw(); } } }, icon('undo'), 'Undo'))))),
    h('div.chips', { css: { 'margin-bottom': '12px' } }, ['How much is left this month?', 'How much can I spend today?', 'Who owes me?', 'How can I save?', 'Where does my money go?', "Email this week's statement"].map(t => chip(t, false, () => send(t)))),
    h('form', { onsubmit: e => { e.preventDefault(); send(i.value); } }, h('div.row', null, i, h('button.btn.main', null, icon('send'), 'Send'))));
}
if (cloud) login(); else load().then(poll).catch(e => { if (!$('.login')) { login(); if (!/code/.test(e.message)) toast(e.message); } });
