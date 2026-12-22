import * as L from './logic.js?v=4';
import { paint } from './scene.js?v=4';

const KEY = 'summit';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = L.uid;
const CATS = L.CATS;
const CURRENCIES = ['ILS', 'USD', 'EUR', 'GBP', 'JOD', 'AED', 'SAR', 'EGP', 'TRY', 'CAD', 'AUD', 'INR'];
const REPEAT = { none: 'Once', daily: 'Every day', weekdays: 'Weekdays', weekly: 'Weekly' };

// ---------- storage ----------
const fresh = () => ({ v: 1, created: Date.now(), backup: 0, days: {}, tasks: [], tx: [], budgets: {}, bills: [], goals: [], timer: null, quick: '',
  settings: { currency: 'ILS', picked: false, bedtime: '23:30', times: Object.fromEntries(L.CHECKINS.map(c => [c.id, c.time])) } });

// Rebuilds state from a saved or imported file, dropping anything malformed.
function clean(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== 1 || typeof raw.days !== 'object') throw new Error('not a Summit backup');
  const s = fresh(), arr = x => Array.isArray(x) ? x.filter(o => o && typeof o === 'object') : [];
  const date = x => /^\d{4}-\d\d-\d\d$/.test(x), time = x => /^\d\d:\d\d$/.test(x), amt = x => Number.isFinite(x) && x >= 0;
  s.created = Number(raw.created) || s.created; s.backup = Number(raw.backup) || 0;
  for (const [k, d] of Object.entries(raw.days ?? {})) if (date(k) && d && typeof d === 'object') s.days[k] = d;
  s.tasks = arr(raw.tasks).filter(t => t.id && t.text && date(t.date) && REPEAT[t.repeat]).map(t => ({ ...t, time: time(t.time) ? t.time : '', done: Array.isArray(t.done) ? t.done.filter(date) : [] }));
  s.tx = arr(raw.tx).filter(t => t.id && date(t.date) && amt(t.amt));
  s.bills = arr(raw.bills).filter(b => b.id && amt(b.amt) && b.day >= 1 && b.day <= 31);
  s.goals = arr(raw.goals).filter(g => g.id && amt(g.target) && amt(g.saved));
  for (const c of CATS) if (amt(raw.budgets?.[c])) s.budgets[c] = raw.budgets[c];
  if (['work', 'study'].includes(raw.timer?.kind) && Number.isFinite(raw.timer.start) && date(raw.timer.date)) s.timer = raw.timer;
  if (typeof raw.quick === 'string') s.quick = raw.quick;
  // Dollars used to be the starting currency, so an old unpicked USD becomes shekels.
  s.settings.picked = !!raw.settings?.picked;
  if (CURRENCIES.includes(raw.settings?.currency) && (s.settings.picked || raw.settings.currency !== 'USD')) s.settings.currency = raw.settings.currency;
  if (time(raw.settings?.bedtime)) s.settings.bedtime = raw.settings.bedtime;
  for (const c of L.CHECKINS) if (time(raw.settings?.times?.[c.id])) s.settings.times[c.id] = raw.settings.times[c.id];
  return s;
}
function load() {
  const text = localStorage.getItem(KEY);
  if (!text) return fresh();
  try { return clean(JSON.parse(text)); }
  catch { localStorage.setItem(KEY + '-damaged-' + Date.now(), text); return fresh(); } // never overwrite unreadable data
}
let S = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch { toast("Couldn't save. Your phone's storage may be full."); }
  render();
}
navigator.storage?.persist?.();

// ---------- view state ----------
const today = () => L.logicalDay(new Date());
let tab = 'today', view = today(), lastToday = view, month = view.slice(0, 7), range = 7;
const day = d => S.days[d] ?? {};
const edit = d => S.days[d] ??= {};

// ---------- formatting ----------
const fmtDate = (d, o = { weekday: 'long', month: 'short', day: 'numeric' }) => L.parse(d).toLocaleDateString(undefined, o);
const fmtTime = t => new Date(2000, 0, 1, ...t.split(':').map(Number)).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const dur = m => { m = Math.round(Number(m) || 0); const h = Math.floor(m / 60); return h ? `${h}h${m % 60 ? `\u00a0${m % 60}m` : ''}` : `${m}m`; };
const money = n => new Intl.NumberFormat(undefined, { style: 'currency', currency: S.settings.currency }).format(n);
const clip = (s, n = 70) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const I = {
  today: '<path d="M2 20 9 7l4 7 2-3 7 9z"/><path d="m7 11 2 1 2-1"/>', tasks: '<path d="m4 6 2 2 3-4M4 16l2 2 3-4M13 7h7M13 17h7"/>',
  money: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 11h18M16 15h2"/>', progress: '<path d="M4 20V11M10 20V4M16 20v-6M22 20H2"/>',
  prev: '<path d="m15 5-7 7 7 7"/>', next: '<path d="m9 5 7 7-7 7"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const icon = (n, act, label, extra = '') => `<button class="icon" data-act="${act}" aria-label="${label}" ${extra}>${svg(n)}</button>`;
const btn = (label, act, extra = '', cls = 'small') => `<button class="btn ${cls}" data-act="${act}" ${extra}>${label}</button>`;
const pill = t => `<span class="pill num">${t}</span>`;
const head = (over, strong, dim, facts, extra = '') => `<header><div class="top"><p class="sub">${over}</p>${extra}</div><h1>${strong} <span>${dim}</span></h1><p class="sub meta num">${facts.map(f => `<span>${f}</span>`).join('')}</p></header>`;
const card = (title, body, action = '') => `<section class="card"><div class="head"><h2>${title}</h2>${action}</div>${body}</section>`;

// ---------- today ----------
function summary(c, d) {
  const v = d[c.id]; if (!v) return '';
  if (c.meal) return [v.size, v.text].filter(Boolean).join(': ');
  if (c.id === 'morning') return `${dur(L.sleepMins(v.bed, v.wake))} sleep${v.energy ? `, energy ${v.energy}/5` : ''}`;
  if (c.id === 'afternoon') return `Energy ${v.energy}/5${v.note ? `: ${v.note}` : ''}`;
  return `Day rated ${v.rating}/5${v.win ? `: ${v.win}` : ''}`;
}
function ring(d) {
  const at = (deg, r = 50) => { const a = (deg - 90) * Math.PI / 180; return `${(60 + r * Math.cos(a)).toFixed(2)} ${(60 + r * Math.sin(a)).toFixed(2)}`; };
  return `<svg class="ring" viewBox="0 0 120 120" aria-hidden="true">${L.CHECKINS.map((c, i) => `<path d="M${at(i * 60 + 7)}A50 50 0 0 1 ${at(i * 60 + 53)}" fill="none" stroke-width="9" stroke-linecap="round" stroke="${d[c.id] ? 'var(--lit)' : 'rgba(255,255,255,.2)'}"/>`).join('')}
    <text x="60" y="66">${L.doneCount(d)}</text><text x="60" y="81">OF 6</text></svg>`;
}
// The check-in to offer: the most recent one that is due, so a missed breakfast doesn't block dinner.
function upNext(d) {
  const isToday = view === today(), open = L.CHECKINS.filter(c => !d[c.id]), due = isToday ? open.filter(c => L.isDue(S.settings.times[c.id], new Date())) : open;
  return { c: isToday ? due.at(-1) ?? open[0] : open[0], ready: due.length > 0 };
}
function hero(d) {
  const { c, ready } = upNext(d);
  return card('Daily check-ins', `<div class="hero">${ring(d)}<div>${c ? `<h3>${c.name}</h3><p class="sub">${ready ? c.ask : `Next, at ${fmtTime(S.settings.times[c.id])}`}</p>${btn('Check in', 'checkin', `data-id="${c.id}"`, 'main')}` : '<h3>Day complete</h3><p class="sub">All six check-ins are logged.</p>'}</div></div>`, pill(`${L.streak(S.days, today())} day streak`));
}
function taskRow(t, d) {
  const done = L.isDone(t, d), late = !done && t.repeat === 'none' && t.date < d;
  const meta = [t.time && fmtTime(t.time), t.repeat !== 'none' && REPEAT[t.repeat], late && `From ${fmtDate(t.date, { month: 'short', day: 'numeric' })}`].filter(Boolean).join(' · ');
  return `<li class="row" style="padding:2px 0"><button class="tick" role="checkbox" aria-checked="${done}" aria-label="${esc(t.text)}" data-act="tick" data-id="${esc(t.id)}" data-date="${d}"><span></span></button>
    <button class="grow row" style="padding:4px 0" data-act="task" data-id="${esc(t.id)}"><span class="grow"><span class="${done ? 'struck' : ''}">${t.top ? '<span class="star" role="img" aria-label="Top priority">★</span> ' : ''}${esc(t.text)}</span>${meta ? `<span class="sub" style="display:block">${meta}</span>` : ''}</span></button></li>`;
}
const sortTasks = d => (a, b) => L.isDone(a, d) - L.isDone(b, d) || !!b.top - !!a.top || (a.time || '99').localeCompare(b.time || '99');
const elapsed = () => Math.max(0, Date.now() - S.timer.start);
const clock = ms => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n, i) => i ? String(n).padStart(2, '0') : n).join(':'); };
function focusCard(kind, label, d) {
  const on = S.timer?.kind === kind && view === today();
  return `<section class="card"><h2>${label}</h2><button class="big num ${on ? 'live' : ''}" data-act="time" data-id="${kind}" aria-label="Edit time ${label.toLowerCase()}"><span ${on ? 'id="clock"' : ''}>${on ? clock(elapsed()) : dur(d[kind])}</span></button>
    <p class="sub">${on ? `plus ${dur(d[kind])} logged` : 'Tap the time to edit'}</p>${view === today() ? btn(on ? 'Stop' : 'Start', 'timer', `data-id="${kind}"`, on ? 'main' : '') : ''}</section>`;
}
function notices() {
  const ios = /iPhone|iPad/.test(navigator.userAgent), installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (ios && !installed) return `<section class="card"><h2>Add Summit to your Home Screen first</h2><p class="sub">Tap Share, then Add to Home Screen, and log from there. Safari and the installed app keep separate data.</p></section>`;
  if (Date.now() - Math.max(S.backup, S.created) > 7 * 864e5) return `<section class="card next"><div><h2>Time for a backup</h2><p class="sub">Your data is only on this phone.</p></div>${btn('Back up', 'backup')}</section>`;
  return '';
}
function todayTab() {
  const d = day(view), now = new Date(), isToday = view === today();
  const tasks = S.tasks.filter(t => L.taskOn(t, view, today())).sort(sortTasks(view));
  const spent = L.sum(S.tx.filter(t => t.type === 'out' && t.date === view).map(t => t.amt));
  const { c, ready } = upNext(d), n = L.doneCount(d), left = tasks.filter(t => !L.isDone(t, view)).length;
  const strong = !c ? 'Day complete.' : !isToday ? `${fmtDate(view, { weekday: 'long' })}.` : ready ? `${c.name} is ready.` : `${c.name} is next.`;
  return `${head(`${isToday ? 'Today' : 'Looking back'} · ${fmtDate(view, { weekday: 'short', month: 'short', day: 'numeric' })}`, strong, `${n} of 6 logged.`,
      [left ? `${left} to do` : 'No open tasks', `${dur((Number(d.work) || 0) + (Number(d.study) || 0))} focused`, `${money(spent)} spent`],
      `<div style="display:flex">${icon('prev', 'day', 'Previous day', 'data-n="-1"')}${icon('next', 'day', 'Next day', `data-n="1" ${isToday ? 'disabled' : ''}`)}${icon('gear', 'settings', 'Settings')}</div>`)}
    ${isToday ? btn('Quick add', 'quick', '', 'wide') : ''}${notices()}${hero(d)}
    ${card('Tasks', `<ul class="list">${tasks.map(t => taskRow(t, view)).join('')}</ul>${tasks.length ? '' : '<p class="empty">Nothing planned. Add the first thing to get done.</p>'}
      <form class="add" data-form="quicktask"><input class="field" name="text" aria-label="New task" placeholder="Add a task" maxlength="200" required autocomplete="off" enterkeyhint="done"><button class="btn">Add</button></form>`)}
    <div class="two">${focusCard('work', 'Worked', d)}${focusCard('study', 'Studied', d)}
      <section class="card"><h2>Water</h2><p class="big num">${Number(d.water) || 0} <span class="sub">glasses</span></p><div class="actions">${btn('−', 'water', 'data-n="-1" aria-label="Remove a glass"')}${btn('+ Glass', 'water', 'data-n="1"')}</div></section>
      <section class="card"><h2>Spent</h2><p class="big num">${money(spent)}</p>${btn('Add', 'tx', 'aria-label="Add spending"')}</section></div>
    ${card('Check-ins', `<ul class="list">${L.CHECKINS.map(c => {
      const s = summary(c, d), time = S.settings.times[c.id], due = isToday && !s && L.isDue(time, now);
      return `<li><button class="row" data-act="checkin" data-id="${c.id}"><span class="bulb ${s ? 'on' : ''}"></span><span class="grow"><b>${c.name}</b><span class="sub">${s ? esc(clip(s)) : due ? '<span class="due">Ready to log</span>' : 'Not logged'}${!s && c.id === 'afternoon' && d.snacks ? esc(clip(` · Snacks: ${d.snacks}`)) : ''}</span></span><span class="sub num">${fmtTime(time)}</span></button></li>`;
    }).join('')}</ul>`)}`;
}

// ---------- tasks ----------
function tasksTab() {
  const t0 = today(), list = (a, d) => `<ul class="list">${a.map(t => taskRow(t, d)).join('')}</ul>`;
  const now = S.tasks.filter(t => L.taskOn(t, t0, t0)).sort(sortTasks(t0));
  const later = S.tasks.filter(t => t.repeat === 'none' && t.date > t0 && !t.done.length).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const rep = S.tasks.filter(t => t.repeat !== 'none');
  const plain = (t, sub) => `<li><button class="row" data-act="task" data-id="${esc(t.id)}"><span class="grow"><b>${esc(t.text)}</b><span class="sub">${sub}</span></span></button></li>`;
  const open = now.filter(t => !L.isDone(t, t0)).length;
  return `${head(`Tasks · ${fmtDate(t0, { weekday: 'short', month: 'short', day: 'numeric' })}`, open ? `${open} to do.` : 'All clear.', `${now.length - open} done today.`, [`${later.length} coming up`, `${rep.length} repeating`])}
    ${btn('New task', 'task', '', 'main wide')}
    ${card('Today', now.length ? list(now, t0) : '<p class="empty">Nothing left for today.</p>')}
    ${card('Coming up', later.length ? `<ul class="list">${later.map(t => plain(t, fmtDate(t.date) + (t.time ? `, ${fmtTime(t.time)}` : ''))).join('')}</ul>` : '<p class="empty">No tasks set for later days.</p>')}
    ${rep.length ? card('Repeating', `<ul class="list">${rep.map(t => plain(t, REPEAT[t.repeat] + (t.repeat === 'weekly' ? `, ${fmtDate(t.date, { weekday: 'long' })}` : ''))).join('')}</ul>`) : ''}`;
}

// ---------- money ----------
const bar = (v, max) => `<div class="bar ${v > max ? 'over' : ''}"><i style="width:${max ? Math.min(100, v / max * 100) : 0}%"></i></div>`;
function moneyTab() {
  const tx = S.tx.filter(t => t.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  const out = tx.filter(t => t.type === 'out'), inc = L.sum(tx.filter(t => t.type === 'in').map(t => t.amt)), spent = L.sum(out.map(t => t.amt));
  const bills = [...S.bills].sort((a, b) => a.day - b.day);
  return `${head(`Money · ${fmtDate(month + '-01', { month: 'long', year: 'numeric' })}`, `${money(Math.abs(L.round(inc - spent)))} ${inc >= spent ? 'left.' : 'over.'}`, `${money(spent)} spent.`, [`${money(inc)} in`, `Bills to pay: ${bills.filter(b => !tx.some(t => t.bill === b.id)).length}`],
      `<div style="display:flex">${icon('prev', 'month', 'Previous month', 'data-n="-1"')}${icon('next', 'month', 'Next month', 'data-n="1"')}</div>`)}
    ${btn('Add spending or income', 'tx', '', 'main wide')}
    ${card('Budgets', Object.keys(S.budgets).length ? `<ul class="list">${CATS.filter(c => S.budgets[c]).map(c => {
      const v = L.sum(out.filter(t => t.cat === c).map(t => t.amt)), b = S.budgets[c];
      return `<li style="padding:10px 0"><div class="next"><b>${c}</b><span class="sub num">${v > b ? `${money(L.round(v - b))} over` : `${money(L.round(b - v))} left`} of ${money(b)}</span></div>${bar(v, b)}</li>`;
    }).join('')}</ul>` : '<p class="empty">Set a monthly limit for the categories you want to watch.</p>', btn('Edit', 'budgets', 'aria-label="Edit budgets"'))}
    ${card('Bills', bills.length ? `<ul class="list">${bills.map(b => {
      const paid = tx.some(t => t.bill === b.id);
      return `<li class="row" style="padding:4px 0"><button class="tick" role="checkbox" aria-checked="${paid}" aria-label="${esc(b.name)} paid" data-act="paybill" data-id="${esc(b.id)}"><span></span></button><button class="row grow" data-act="bill" data-id="${esc(b.id)}"><span class="grow"><b>${esc(b.name)}</b><span class="sub">${paid ? 'Paid' : `Due ${fmtDate(L.billDue(b, month), { month: 'short', day: 'numeric' })}`}</span></span><span class="num">${money(b.amt)}</span></button></li>`;
    }).join('')}</ul>` : '<p class="empty">Add rent, phone or subscriptions. Ticking one off records the payment.</p>', btn('Add', 'bill', 'aria-label="Add a bill"'))}
    ${card('Savings goals', S.goals.length ? `<ul class="list">${S.goals.map(g => `<li style="padding:6px 0 12px"><div class="next"><button class="row grow" data-act="goal" data-id="${esc(g.id)}"><span class="grow"><b>${esc(g.name)}</b><span class="sub num">${money(g.saved)} of ${money(g.target)}</span></span></button>${btn('Add money', 'save', `data-id="${esc(g.id)}"`)}</div>${bar(Math.min(g.saved, g.target), g.target)}</li>`).join('')}</ul>` : '<p class="empty">Pick something to save for. Savings aren\'t counted as spending.</p>', btn('Add', 'goal', 'aria-label="Add a savings goal"'))}
    ${card('Activity', tx.length ? `<ul class="list">${tx.map(t => `<li><button class="row" data-act="tx" data-id="${esc(t.id)}"><span class="grow"><b>${esc(t.note || (t.type === 'in' ? 'Income' : t.cat))}</b><span class="sub">${fmtDate(t.date, { month: 'short', day: 'numeric' })}${t.type === 'out' ? ` · ${esc(t.cat)}` : ''}</span></span><span class="num">${t.type === 'in' ? '+' : '−'}${money(t.amt)}</span></button></li>`).join('')}</ul>` : '<p class="empty">Nothing recorded this month.</p>')}`;
}

// ---------- progress ----------
function progressTab() {
  const t0 = today(), dates = Array.from({ length: range }, (_, i) => L.addDays(t0, i - range + 1));
  const spend = d => L.sum(S.tx.filter(t => t.type === 'out' && t.date === d).map(t => t.amt));
  const series = [
    ['sleep', 'Sleep', d => { const m = day(d).morning; return m ? L.sleepMins(m.bed, m.wake) : null; }, dur, 'avg'],
    ['work', 'Worked', d => Number(day(d).work) || 0, dur, 'total'],
    ['study', 'Studied', d => Number(day(d).study) || 0, dur, 'total'],
    ['spent', 'Spent', spend, money, 'total'],
  ].map(([id, name, get, fmt, kind]) => ({ id, name, fmt, kind, v: dates.map(get) }));
  const short = d => fmtDate(d, { month: 'short', day: 'numeric' });
  const kept = dates.filter(d => L.doneCount(day(d)) >= L.STREAK_MIN).length, trained = dates.filter(d => day(d).training || day(d).night?.training).length;
  const charts = series.map(s => {
    const known = s.v.filter(v => v !== null), total = L.sum(known), max = Math.max(...known, 0);
    const head = !known.length ? 'No data yet' : s.kind === 'avg' ? `${s.fmt(total / known.length)} average` : `${s.fmt(total)} total`;
    return `<section class="card"><div class="head" style="margin:0"><h2>${s.name}</h2><span class="pill num" data-read data-rest="${esc(head)}">${esc(head)}</span></div>
      ${max ? `<div class="chart" role="img" aria-label="${s.name}, last ${range} days: ${esc(head)}, highest ${esc(s.fmt(max))}">${s.v.map((v, i) => `<i style="--h:${(v || 0) / max * 100}%" data-tip="${esc(`${short(dates[i])}: ${v === null ? 'not logged' : s.fmt(v)}`)}"></i>`).join('')}</div>
      <div class="axis"><span>${short(dates[0])}</span><span>Highest ${esc(s.fmt(max))}</span><span>Today</span></div>` : `<p class="empty">Your ${s.name.toLowerCase()} chart starts with your first entry.</p>`}</section>`;
  }).join('');
  const nights = series[0].v.filter(v => v !== null), run = L.streak(S.days, t0);
  // Whole weeks, Monday first, ending with this one.
  const start = L.addDays(t0, -((L.parse(t0).getDay() + 6) % 7) - 17 * 7), cells = Array.from({ length: 126 }, (_, i) => L.addDays(start, i));
  const heat = `<div class="heat" role="img" aria-label="Check-ins per day over the last 18 weeks">${cells.map(d => `<i style="--o:${d > t0 ? 0 : [.1, .3, .42, .56, .7, .85, 1][L.doneCount(day(d))]}"></i>`).join('')}</div><div class="axis"><span>${short(start)}</span><span>Brighter means more logged</span></div>`;
  return `${head(`Progress · Last ${range} days`, `${run} day streak.`, nights.length ? `${dur(L.sum(nights) / nights.length)} average sleep.` : 'Sleep starts tonight.', [`${kept} full days`, `${trained} days trained`])}
    <div class="chips" role="group" aria-label="Time range">${[7, 30].map(n => `<label><input type="radio" name="range" value="${n}" ${range === n ? 'checked' : ''}><span>Last ${n} days</span></label>`).join('')}</div>
    <div class="two"><section class="card"><h2>Streak</h2><p class="big num">${L.streak(S.days, t0)} <span class="sub">${L.streak(S.days, t0) === 1 ? "day" : "days"}</span></p><p class="sub">${L.STREAK_MIN} check-ins keep it going</p></section>
    <section class="card"><h2>Trained</h2><p class="big num">${trained} <span class="sub">of ${range} days</span></p><p class="sub">${kept} full check-in days</p></section></div>
    ${card('Every day you checked in', heat, pill('18 weeks'))}${charts}
    <section class="card" style="padding-block:6px"><details><summary>See the numbers</summary><table class="num"><tr><th>Day</th>${series.map(s => `<th>${s.name}</th>`).join('')}</tr>${dates.map((d, i) => `<tr><th>${short(d)}</th>${series.map(s => `<td>${s.v[i] === null ? '–' : esc(s.fmt(s.v[i]))}</td>`).join('')}</tr>`).reverse().join('')}</table></details></section>`;
}

// ---------- render ----------
const TABS = { today: ['Today', todayTab], tasks: ['Tasks', tasksTab], money: ['Money', moneyTab], progress: ['Progress', progressTab] };
function render() {
  const a = document.activeElement, key = a?.dataset?.act && `[data-act="${a.dataset.act}"]` + ['id', 'n'].filter(k => a.dataset[k]).map(k => `[data-${k}="${CSS.escape(a.dataset[k])}"]`).join('');
  $('#main').innerHTML = TABS[tab][1]();
  $('#tabs').innerHTML = Object.entries(TABS).map(([id, [name]]) => `<button data-act="tab" data-id="${id}" ${id === tab ? 'aria-current="page"' : ''}>${svg(id)}${name}</button>`).join('');
  if (key) document.querySelector(key)?.focus({ preventScroll: true });
}
let toastTimer;
function toast(m) { const t = $('#toast'); t.textContent = m; if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }

// ---------- sheets ----------
const dlg = $('#sheet'); let onSave;
function sheet(title, body, save, { ok = 'Save', del } = {}) {
  onSave = save;
  dlg.innerHTML = `<form method="dialog"><div class="top"><h2 id="sheet-title">${title}</h2><button type="button" class="icon" data-act="close" aria-label="Close">${svg('close')}</button></div>${body}
    <div class="actions">${del ? `<button class="btn" value="delete" formnovalidate>${del}</button>` : ''}${ok ? `<button class="btn main" value="save">${ok}</button>` : ''}</div></form>`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
dlg.addEventListener('submit', e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)); for (const k in f) if (typeof f[k] === 'string') f[k] = f[k].trim();
  if (onSave(f, e.submitter?.value ?? 'save') !== false) dlg.close();
});
const field = (label, name, val = '', attrs = '') => `<label class="f"><span>${label}</span><input class="field" name="${name}" value="${esc(val)}" ${attrs}></label>`;
const area = (label, name, val = '', ph = '') => `<label class="f"><span>${label}</span><textarea class="field" name="${name}" maxlength="1000" placeholder="${ph}">${esc(val)}</textarea></label>`;
const chips = (label, name, opts, val, req = true) => `<fieldset><legend>${label}</legend><div class="chips">${opts.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<label><input type="radio" name="${name}" value="${v}" ${String(val) === String(v) ? 'checked' : ''} ${req ? 'required' : ''}><span>${t}</span></label>`; }).join('')}</div></fieldset>`;
const five = [1, 2, 3, 4, 5];
const hm = (label, k, m = 0) => `<fieldset><legend>${label}</legend><div class="pair">${field('Hours', k + 'H', Math.floor(m / 60), 'type="number" inputmode="numeric" min="0" max="24"')}${field('Minutes', k + 'M', m % 60, 'type="number" inputmode="numeric" min="0" max="59"')}</div></fieldset>`;
const readHm = (f, k) => Math.min(1440, (Number(f[k + 'H']) || 0) * 60 + (Number(f[k + 'M']) || 0));
const cash = (label, name, val = '', req = true) => field(`${label} (${S.settings.currency})`, name, val, `type="number" inputmode="decimal" step="any" min="0" max="1000000000" ${req ? 'required' : ''}`);
const date = (label, val) => field(label, 'date', val, 'type="date" required');

function checkin(id) {
  const c = L.CHECKINS.find(x => x.id === id), d = view, v = day(d)[id] ?? {}, cur = day(d);
  const body = c.meal ? chips('How was it?', 'size', ['Light', 'Balanced', 'Heavy', 'Skipped'], v.size) + area('What did you eat?', 'text', v.text, 'Eggs, toast and tea')
    : id === 'morning' ? `<div class="pair">${field('Fell asleep', 'bed', v.bed ?? S.settings.bedtime, 'type="time" required')}${field('Woke up', 'wake', v.wake ?? '07:00', 'type="time" required')}</div>` + chips('Energy, low to high', 'energy', five, v.energy) + chips('Mood, low to high', 'mood', five, v.mood)
    : id === 'afternoon' ? chips('Energy, low to high', 'energy', five, v.energy) + area('Snacks', 'text', v.text ?? cur.snacks, 'Anything between meals') + area('What needs your attention next?', 'note', v.note)
    : chips('Rate the day, low to high', 'rating', five, v.rating) + hm('Time worked', 'work', Number(cur.work) || 0) + hm('Time studied', 'study', Number(cur.study) || 0)
      + field('Training', 'training', v.training || cur.training, 'maxlength="200" placeholder="Leave empty for a rest day"') + chips('Training effort, easy to hard', 'effort', five, v.effort || cur.effort, false)
      + area('One win', 'win', v.win) + area('One thing to do better', 'fix', v.fix)
      + `<hr class="rule">` + cash('Spending you forgot to log', 'amt', '', false) + field('What was it for?', 'note', '', 'maxlength="100"')
      + `<fieldset><legend>Top tasks for ${d === today() ? 'tomorrow' : fmtDate(L.addDays(d, 1), { weekday: 'long' })}</legend>${[1, 2, 3].map(n => `<input class="field" name="t${n}" aria-label="Task ${n}" placeholder="Task ${n}" maxlength="200" autocomplete="off">`).join('')}</fieldset>`;
  sheet(c.name, `<p class="sub">${c.ask}</p>${body}`, (f, act) => {
    const e = edit(d);
    if (act === 'delete') { delete e[id]; save(); return; }
    if (id === 'night') {
      if (S.timer?.date === d) toast('Your timer is still running.');
      e.work = readHm(f, 'work'); e.study = readHm(f, 'study');
      if (Number(f.amt) > 0) S.tx.push({ id: uid(), date: d, type: 'out', amt: L.round(Number(f.amt)), cat: 'Other', note: f.note });
      for (const n of [1, 2, 3]) if (f['t' + n]) S.tasks.push({ id: uid(), text: f['t' + n], date: L.addDays(d, 1), time: '', repeat: 'none', top: true, done: [] });
      e.training = f.training;
      e.night = { rating: f.rating, training: f.training, effort: f.effort ?? '', win: f.win, fix: f.fix };
    } else { e[id] = f; if (id === 'afternoon') delete e.snacks; }
    save();
    if (id !== 'night' || !S.timer) toast(L.doneCount(e) === 6 ? 'All six done. You reached the top.' : `${c.name} logged`);
  }, { del: day(d)[id] && 'Clear' });
}
const GUIDE = () => {
  const names = a => a.length ? a.slice(0, 40).join(' | ') : 'none yet';
  return `You are my logger for an app called Summit, which tracks my day, tasks and money. I'll message you many times during the day, a little at a time. Turn each message into lines the app can read.

How to reply, every time:
- Reply with only a code block, so I can copy it straight into the app.
- Include only what is new in my latest message. Never repeat lines from earlier replies, because the app would add them twice.
- Make the first line the date of the entries, like ${today()}. My day ends at 4am, so later than midnight still counts as the day before.
- Then one entry per line, in the formats below. One message can hold several entries.
- Don't guess amounts, times or ratings I didn't give. Write the lines you can, then ask one short question about the rest under the code block.
- If I correct something you already gave me, use a "total" line for work, study or water, or send the whole meal or sleep line again. For anything else, tell me to edit it in the app.

My day
sleep 23:30-07:15 energy 4 mood 3   (energy and mood are 1 to 5, optional)
breakfast balanced: eggs and toast   (or lunch, dinner; light, balanced, heavy or skipped)
snack: apple and nuts
water 2   (glasses, added to the day)
work 2h30m   (added to the day)
study 45m   (added to the day)
training: legs, 45 minutes effort 4   (effort is 1 to 5, optional)
afternoon energy 3 next: finish the report   (afternoon check-in; energy 1 to 5 is required)
night 4 win: finished the report better: sleep earlier   (end of day; rating 1 to 5 is required)
work total 3h   (replaces the day's total; also study total, water total)

Tasks
task: Buy milk   (something I still need to do)
task: ${L.addDays(today(), 1)} 14:00 Call the bank !   (date and time are optional, ! means top priority)
task: every day 08:00 Stretch   (or every weekday, every monday)
done: Buy milk   (only for a task on my list, using its name)

Money, in ${S.settings.currency}
spent 35 Food lunch   (category is one of: ${CATS.join(', ')})
income 1200 tutoring
bill Rent 2500 day 1   (a monthly bill and the day it's due)
paid bill Rent   (marks it paid this month; add an amount if it was different)
budget Food 800   (monthly limit for a category)
goal Laptop 4000 saved 500   (a savings goal; the saved part is optional)
save 200 Laptop   (adds money to a goal)

What's in my app now
Open tasks: ${names(S.tasks.filter(t => t.repeat === 'none' ? !t.done.length : !L.isDone(t, today())).map(t => t.text))}
Bills: ${names(S.bills.map(b => b.name))}
Savings goals: ${names(S.goals.map(g => g.name))}

Today is ${today()}. If I message you on a later day, use that day's date, or ask me if you can't tell. For now, just reply "Ready".
`;
};
function describe(e) {
  const plus = e.total ? 'Replaces the day\'s total' : 'Added to the day\'s total', old = e.old ? 'replaces what you logged' : '', list = (...a) => a.filter(Boolean).join(', ');
  switch (e.kind) {
    case 'spent': return [`${money(e.amt)} spent`, e.bill ? `Marks ${e.bill} as paid` : [e.cat, e.note].filter(Boolean).join(': ')];
    case 'income': return [`${money(e.amt)} income`, e.note];
    case 'paybill': return [`${e.name} paid`, money(e.amt)];
    case 'bill': return [`Bill: ${e.name}`, list(`${money(e.amt)} on day ${e.day} of each month`, e.old && 'updates your existing bill')];
    case 'goal': return [`Savings goal: ${e.name}`, list(`${money(e.saved)} of ${money(e.target)}`, e.old && 'updates your existing goal')];
    case 'save': return [`${money(e.amt)} saved for ${e.name}`, `${money(e.saved)} in total`];
    case 'budget': return [`${e.cat} budget`, e.amt > 0 ? list(`${money(e.amt)} a month`, e.old && 'replaces the old limit') : 'Removed'];
    case 'done': return [`Done: ${e.name}`, ''];
    case 'work': case 'study': return [`${dur(e.mins)} ${e.kind === 'work' ? 'worked' : 'studied'}`, plus];
    case 'water': return [`${e.n} ${e.n === 1 ? 'glass' : 'glasses'} of water`, plus];
    case 'sleep': return [`${dur(L.sleepMins(e.bed, e.wake))} sleep`, list(`${fmtTime(e.bed)} to ${fmtTime(e.wake)}`, old)];
    case 'meal': return [L.CHECKINS.find(c => c.id === e.meal).name, [e.size, e.text].filter(Boolean).join(': ') + (old && ` (${old})`)];
    case 'snack': return ['Snack', e.text];
    case 'training': return ['Training', list(e.text, e.effort && `effort ${e.effort}/5`)];
    case 'afternoon': return ['Afternoon check-in', list(e.energy && `energy ${e.energy}/5`, e.text, e.note)];
    case 'night': return ['Night wrap-up', list(e.rating && `rated ${e.rating}/5`, e.effort && `effort ${e.effort}/5`, e.win, e.fix)];
    default: return [`Task: ${e.text}`, list(e.top && 'Top priority', e.repeat !== 'none' && REPEAT[e.repeat], e.time && fmtTime(e.time))];
  }
}
function quick(text = '') {
  sheet('Quick add', `<label class="f"><span>Type, dictate or paste what you did</span><textarea class="field" name="text" rows="6" maxlength="8000" required placeholder="Spent 35 on lunch, studied 2h, slept 12 to 7">${esc(text)}</textarea></label>
    <p class="sub"><b>Day:</b> worked 90 min · water 3 · dinner heavy: pasta · snack apple · trained legs · night 4<br><b>Tasks:</b> task call the bank tomorrow at 14:00 · task every day stretch · done call the bank<br><b>Money:</b> income 1200 · bill rent 2500 on the 1st · paid rent · budget food 800 · goal laptop 4000 · saved 200 for laptop</p>
    <hr class="rule"><button type="button" class="btn" data-act="guide">Copy instructions for Claude</button>
    <p class="sub">Paste them into a Claude chat once a day. Then tell it what you did whenever you like, and paste each reply here. They include the names of your open tasks, bills and goals.</p>`, f => {
    // Try everything on a copy first, so the review shows exactly what will change.
    const { entries: read, unknown } = L.readQuick(f.text, today()), next = structuredClone(S), entries = [];
    for (const e of read) { const why = L.apply(next, e, today()); why ? unknown.push(why) : entries.push(e); }
    if (!entries.length && read.length) { toast(unknown.at(-1)); return false; }
    if (!entries.length) { toast("Couldn't read that. Try: spent 35 on lunch"); return false; }
    const bad = unknown.length ? `<div><p class="due">Not added:</p><ul class="list">${unknown.map(u => `<li style="padding:8px 0">${esc(clip(u, 200))}</li>`).join('')}</ul></div>` : '';
    sheet('Check before adding', `${f.text === S.quick ? '<p class="due">This is the same text you added last time. Adding it again will count it twice.</p>' : ''}<ul class="list">${entries.map(e => { const [a, b] = describe(e); return `<li class="row"><span class="grow"><b>${esc(a)}</b>${b ? `<span class="sub">${esc(clip(b, 120))}</span>` : ''}</span>${e.date !== today() ? pill(fmtDate(e.date, { month: 'short', day: 'numeric' })) : ''}</li>`; }).join('')}</ul>${bad}`, (_, act) => {
      if (act === 'back') { quick(f.text); return false; }
      next.quick = f.text; S = next; save(); toast(`${entries.length} added`);
    }, { ok: `Add ${entries.length === 1 ? 'entry' : `all ${entries.length}`}`, del: 'Back' });
    dlg.querySelector('[value=delete]').value = 'back';
    return false;
  }, { ok: 'Review' });
}
function task(id) {
  const t = S.tasks.find(x => x.id === id);
  sheet(t ? 'Edit task' : 'New task', field('Task', 'text', t?.text, 'required maxlength="200" autocomplete="off"') + `<div class="pair">${date('Day', t?.date ?? today())}${field('Time, optional', 'time', t?.time, 'type="time"')}</div>`
    + chips('Repeat', 'repeat', Object.entries(REPEAT), t?.repeat ?? 'none') + chips('Priority', 'top', [['', 'Normal'], ['1', '★ Top']], t?.top ? '1' : '')
    + `<button class="btn" value="calendar">Save and add a reminder to Calendar</button><p class="sub">Needs a time. Edits here won't change a reminder already in Calendar.</p>`,
  (f, act) => {
    if (act === 'delete') { S.tasks = S.tasks.filter(x => x !== t); save(); return; }
    if (act === 'calendar' && !f.time) { toast('Set a time first'); return false; }
    const n = t ?? { id: uid(), done: [] };
    Object.assign(n, { text: f.text, date: f.date, time: f.time, repeat: f.repeat, top: !!f.top });
    if (!t) S.tasks.push(n);
    save();
    if (act === 'calendar') calendar([{ id: n.id, title: n.text, date: n.date, time: n.time, repeat: n.repeat }], 'task.ics');
  }, { del: t && 'Delete' });
}
function tx(id) {
  const t = S.tx.find(x => x.id === id);
  sheet(t ? 'Edit entry' : 'Add spending or income', chips('Type', 'type', [['out', 'Spending'], ['in', 'Income']], t?.type ?? 'out') + cash('Amount', 'amt', t?.amt)
    + `<label class="f"><span>Category, for spending</span><select class="field" name="cat">${CATS.map(c => `<option ${c === (t?.cat || 'Food') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`
    + field('Note', 'note', t?.note, 'maxlength="100" autocomplete="off"') + date('Day', t?.date ?? (tab === 'today' ? view : today())), (f, act) => {
    if (act === 'delete') S.tx = S.tx.filter(x => x !== t);
    else {
      const n = { type: f.type, amt: L.round(Number(f.amt)), cat: f.type === 'out' ? f.cat : '', note: f.note, date: f.date };
      t ? Object.assign(t, n) : S.tx.push({ id: uid(), ...n });
    }
    save();
  }, { del: t && 'Delete' });
}
function bill(id) {
  const b = S.bills.find(x => x.id === id);
  sheet(b ? 'Edit bill' : 'Add a bill', field('Name', 'name', b?.name, 'required maxlength="60"') + `<div class="pair">${cash('Amount', 'amt', b?.amt)}${field('Day of month', 'day', b?.day, 'type="number" inputmode="numeric" min="1" max="31" required')}</div>`, (f, act) => {
    if (act === 'delete') S.bills = S.bills.filter(x => x !== b);
    else { const n = { name: f.name, amt: L.round(Number(f.amt)), day: Number(f.day) }; b ? Object.assign(b, n) : S.bills.push({ id: uid(), ...n }); }
    save();
  }, { del: b && 'Delete' });
}
function goal(id) {
  const g = S.goals.find(x => x.id === id);
  sheet(g ? 'Edit goal' : 'Add a savings goal', field('Saving for', 'name', g?.name, 'required maxlength="60"') + `<div class="pair">${cash('Target', 'target', g?.target)}${cash('Saved so far', 'saved', g?.saved ?? 0)}</div>`, (f, act) => {
    if (act === 'delete') S.goals = S.goals.filter(x => x !== g);
    else { const n = { name: f.name, target: L.round(Number(f.target)), saved: L.round(Number(f.saved)) }; g ? Object.assign(g, n) : S.goals.push({ id: uid(), ...n }); }
    save();
  }, { del: g && 'Delete' });
}
function time(kind, preset) {
  const d = S.timer && preset != null ? S.timer.date : view, label = kind === 'work' ? 'Time worked' : 'Time studied';
  sheet(label, (preset != null ? `<p class="sub">The timer ran for ${dur(preset)}. Change this if you left it on by mistake.</p>` : '') + hm(`Total for ${fmtDate(d)}`, kind, (Number(day(d)[kind]) || 0) + (preset ?? 0)), f => {
    edit(d)[kind] = readHm(f, kind);
    if (preset != null) S.timer = null;
    save();
  });
}
function settings() {
  const s = S.settings;
  sheet('Settings', `<fieldset><legend>Check-in times</legend><div class="timeline">${L.CHECKINS.map(c => `<label for="t-${c.id}">${c.name}</label><input class="field" type="time" id="t-${c.id}" name="${c.id}" value="${s.times[c.id]}" required>`).join('')}<label for="t-bed">Bedtime</label><input class="field" type="time" id="t-bed" name="bedtime" value="${s.bedtime}" required></div></fieldset>
    <button class="btn" value="calendar">Save and add reminders to Calendar</button><p class="sub">Your calendar sends the alerts, even when Summit is closed. If you added them before, delete the old ones first.</p><hr class="rule">
    <label class="f"><span>Currency</span><select class="field" name="currency">${CURRENCIES.map(c => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label><hr class="rule">
    <div class="pair"><button type="button" class="btn" data-act="backup">Back up</button><button type="button" class="btn" data-act="restore">Restore</button></div>
    <p class="sub">${S.backup ? `Last backup ${new Date(S.backup).toLocaleDateString()}.` : 'No backup yet.'} Deleting the app deletes its data, so keep a copy in Files.</p>`, (f, act) => {
    s.currency = f.currency; s.picked = true; s.bedtime = f.bedtime; for (const c of L.CHECKINS) s.times[c.id] = f[c.id];
    save();
    if (act === 'calendar') calendar([...L.CHECKINS.map(c => ({ id: c.id, title: c.meal ? `${c.name}: eat, then log it` : `${c.name} check-in`, date: today(), time: s.times[c.id], repeat: 'daily' })),
      { id: 'bedtime', title: 'Time to sleep', date: today(), time: s.bedtime, repeat: 'daily' }], 'summit-reminders.ics');
  });
}

// ---------- files ----------
async function send(name, type, text) {
  const file = new File([text], name, { type });
  if (navigator.maxTouchPoints && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
const calendar = (events, name) => send(name, 'text/calendar', L.ics(events));
async function backup() {
  if (await send(`summit-backup-${today()}.json`, 'application/json', JSON.stringify(S))) { S.backup = Date.now(); save(); toast('Backup created'); }
}
function restore() {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  i.onchange = async () => {
    try {
      const s = clean(JSON.parse(await i.files[0].text()));
      if (!confirm(`Replace everything in Summit with this backup? It has ${Object.keys(s.days).length} days, ${s.tasks.length} tasks and ${s.tx.length} money entries.`)) return;
      S = s; dlg.close(); save(); toast('Backup restored');
    } catch { toast("That file isn't a Summit backup. Nothing was changed."); }
  };
  i.click();
}

// ---------- actions ----------
const ACT = {
  tab: b => { tab = b.dataset.id; if (tab === 'today') view = today(); render(); scrollTo(0, 0); },
  day: b => { const n = L.addDays(view, +b.dataset.n); if (n <= today()) view = n; render(); },
  month: b => { month = L.shiftMonth(month, +b.dataset.n); render(); },
  quick: () => quick(),
  guide: () => navigator.clipboard.writeText(GUIDE()).then(() => toast('Copied. Paste it into Claude.'), () => toast("Couldn't copy. Try again.")),
  close: () => dlg.close(), settings, backup, restore,
  checkin: b => checkin(b.dataset.id), task: b => task(b.dataset.id), tx: b => tx(b.dataset.id), bill: b => bill(b.dataset.id), goal: b => goal(b.dataset.id), time: b => time(b.dataset.id),
  tick: b => { const t = S.tasks.find(x => x.id === b.dataset.id), d = b.dataset.date; t.done = L.isDone(t, d) ? t.done.filter(x => x !== d) : [...t.done, d]; save(); },
  water: b => { const e = edit(view); e.water = Math.max(0, (Number(e.water) || 0) + +b.dataset.n); save(); },
  timer: b => {
    const kind = b.dataset.id, T = S.timer;
    if (T) {
      const m = Math.round(elapsed() / 60000);
      if (m > 360) return time(T.kind, m); // probably forgotten: ask before logging it
      const e = edit(T.date); e[T.kind] = (Number(e[T.kind]) || 0) + m; S.timer = null; toast(`${dur(m)} added`);
      if (T.kind === kind) return save();
    }
    S.timer = { kind, start: Date.now(), date: today() }; save();
  },
  paybill: b => {
    const x = S.bills.find(i => i.id === b.dataset.id), paid = S.tx.find(t => t.bill === x.id && t.date.startsWith(month));
    if (paid) S.tx = S.tx.filter(t => t !== paid);
    else S.tx.push({ id: uid(), date: today().startsWith(month) ? today() : L.billDue(x, month), type: 'out', amt: x.amt, cat: 'Bills', note: x.name, bill: x.id });
    save();
  },
  budgets: () => sheet('Monthly budgets', `<p class="sub">Leave a category empty to skip it.</p><div class="pair">${CATS.map(c => cash(c, c, S.budgets[c] ?? '', false)).join('')}</div>`, f => {
    S.budgets = Object.fromEntries(CATS.filter(c => Number(f[c]) > 0).map(c => [c, L.round(Number(f[c]))])); save();
  }),
  save: b => { const g = S.goals.find(x => x.id === b.dataset.id); sheet(`Add to ${esc(g.name)}`, cash('Amount', 'amt'), f => { g.saved = L.round(g.saved + Number(f.amt)); save(); }, { ok: 'Add' }); },
};
document.addEventListener('click', e => {
  if (e.target === dlg) return dlg.close();
  const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b);
});
$('#main').addEventListener('submit', e => {
  e.preventDefault();
  const text = new FormData(e.target).get('text').trim(); if (!text) return;
  S.tasks.push({ id: uid(), text, date: view, time: '', repeat: 'none', top: false, done: [] });
  save(); $('[data-form=quicktask] input').focus({ preventScroll: true });
});
$('#main').addEventListener('change', e => { if (e.target.name === 'range') { range = +e.target.value; render(); $('[name=range]:checked').focus(); } });
function readChart(e) {
  const c = e.target.closest?.('.chart'); document.querySelectorAll('.chart .sel').forEach(i => i.classList.remove('sel'));
  document.querySelectorAll('[data-read]').forEach(r => r.textContent = r.dataset.rest);
  if (!c || e.type === 'pointerout') return;
  const r = c.getBoundingClientRect(), i = c.children[Math.min(c.children.length - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * c.children.length)))];
  i.classList.add('sel'); c.parentElement.querySelector('[data-read]').textContent = i.dataset.tip;
}
for (const t of ['pointermove', 'pointerdown']) $('#main').addEventListener(t, readChart);

// Keep the clock, due labels and date current without disturbing someone who is typing.
setInterval(() => { const c = $('#clock'); if (c && S.timer) c.textContent = clock(elapsed()); }, 1000);
function refresh() {
  if (document.hidden || dlg.open || document.activeElement?.matches('input')) return;
  const t = today(); if (t !== lastToday) { if (view === lastToday) view = t; month = t.slice(0, 7); lastToday = t; }
  if (tab !== 'progress') render();
}
// Add ?at=2027-07-01T20:15 to the address to see the backdrop at another moment.
const at = new Date(new URLSearchParams(location.search).get('at') ?? NaN);
const scenery = () => { if (!document.hidden) paint(isNaN(at) ? new Date() : at); };
for (const f of [refresh, scenery]) { setInterval(f, 60000); document.addEventListener('visibilitychange', f); }

scenery();
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
