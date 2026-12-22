// Pure functions only: no DOM, no storage. Tested by logic.test.mjs.
export const CHECKINS = [
  { id: 'morning',   name: 'Morning',        time: '07:30', ask: 'How did you sleep?' },
  { id: 'breakfast', name: 'Breakfast',      time: '08:30', meal: true, ask: 'What did you have for breakfast?' },
  { id: 'lunch',     name: 'Lunch',          time: '13:00', meal: true, ask: 'What did you have for lunch?' },
  { id: 'afternoon', name: 'Afternoon',      time: '16:30', ask: 'How is the day going?' },
  { id: 'dinner',    name: 'Dinner',         time: '19:00', meal: true, ask: 'What did you have for dinner?' },
  { id: 'night',     name: 'Night wrap-up',  time: '23:00', ask: 'Close out the day' },
];
export const STREAK_MIN = 4; // check-ins needed for a day to count
const DAY_STARTS = 4;        // 4am, so a wrap-up at 00:30 still belongs to the day before

const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const logicalDay = now => { const d = new Date(now); d.setHours(d.getHours() - DAY_STARTS); return iso(d); };
export const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
// Minutes since midnight of the logical day; 00:30 becomes 24:30.
const late = m => m < DAY_STARTS * 60 ? m + 1440 : m;
export const isDue = (time, now) => late(now.getHours() * 60 + now.getMinutes()) >= late(mins(time));

export const sleepMins = (bed, wake) => bed && wake ? (mins(wake) - mins(bed) + 1440) % 1440 : null;
export const doneCount = day => CHECKINS.filter(c => day?.[c.id]).length;

export function streak(days, today) {
  let n = 0, d = today;
  if (doneCount(days[d]) < STREAK_MIN) d = addDays(d, -1); // today is still in progress
  while (doneCount(days[d]) >= STREAK_MIN) { n++; d = addDays(d, -1); }
  return n;
}

export const isDone = (t, date) => t.done.includes(date);
export function taskOn(t, date, today) {
  if (t.repeat === 'none') {
    if (t.done.length) return t.done.includes(date);
    return t.date === date || (date === today && t.date < date); // unfinished tasks roll over
  }
  if (date < t.date) return false;
  const wd = parse(date).getDay();
  if (t.repeat === 'daily') return true;
  if (t.repeat === 'weekdays') return wd > 0 && wd < 6;
  return wd === parse(t.date).getDay(); // weekly
}

export const round = n => Math.round(n * 1000) / 1000;
export const sum = a => round(a.reduce((x, y) => x + y, 0));
export function billDue(bill, month) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(Math.min(bill.day, new Date(y, m, 0).getDate()))}`;
}
export const shiftMonth = (month, n) => { const [y, m] = month.split('-').map(Number); return iso(new Date(y, m - 1 + n, 1, 12)).slice(0, 7); };

// ---- Calendar file. Times have no zone on purpose: 8:30 stays 8:30 wherever the phone is.
const icsText = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) { // the format caps lines at 75 bytes
  const enc = new TextEncoder(); let out = '', len = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (len + b > 73) { out += '\r\n '; len = 1; }
    out += ch; len += b;
  }
  return out;
}
export function ics(events, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const rule = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY' };
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Summit//EN', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    let date = e.date;
    if (e.repeat === 'weekdays') while ([0, 6].includes(parse(date).getDay())) date = addDays(date, 1);
    lines.push('BEGIN:VEVENT', `UID:${e.id}@summit`, `DTSTAMP:${stamp}`,
      `DTSTART:${date.replace(/-/g, '')}T${e.time.replace(':', '')}00`, 'DURATION:PT10M',
      `SUMMARY:${icsText(e.title)}`, ...(rule[e.repeat] ? [`RRULE:${rule[e.repeat]}`] : []), 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

// ---- Quick add: turns typed, dictated or pasted lines into entries. Anything unclear is returned in `unknown`, never guessed.
export const CATS = ['Food', 'Transport', 'Study', 'Bills', 'Health', 'Shopping', 'Gifts', 'Fun', 'Other'];
const HINTS = { Food: /lunch|dinner|breakfast|coffee|food|grocer|restaurant|snack|falafel|shawarma|supermarket/i, Transport: /taxi|bus|fuel|petrol|parking|train ticket|uber/i, Study: /book|course|printing|tuition/i, Bills: /rent|electric|internet|phone bill/i, Health: /pharmacy|doctor|medicine|gym/i, Shopping: /clothes|shoes|shirt/i, Gifts: /gift|present/i, Fun: /cinema|movie|game/i };
const AMT = String.raw`(?:₪|nis|ils)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:₪|(?:nis|ils|shekels?)\b)?`;
const CLOCK = String.raw`(\d{1,2})(?::(\d{2}))?\s*(am|pm)?`;
const WORDS = 'spent|paid|bought|income|earned|received|worked?|study|studied|slept|sleep|water|drank|trained|training|task|todo|breakfast|lunch|dinner|yesterday|today|tomorrow|done|finished|completed|snacks?|remind me to|need to|(?:saved|budget|goal|bill)\\b(?=[^,\\n]*\\d)';
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WHEN = 'today|tomorrow|\\d{4}-\\d\\d-\\d\\d|' + WEEK.join('|');
const rx = s => new RegExp(s, 'i');
const amount = s => round(Number(s.replace(/,/g, '')));

function clockTime(h, m, ap, bed) {
  h = +h; m = +(m ?? 0); if (m > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null;
  if (ap) h = h % 12 + (/pm/i.test(ap) ? 12 : 0);
  else if (bed && h >= 6 && h <= 12) h = (h + 12) % 24; // "slept 11 to 7" starts at 11pm, "12 to 7" at midnight
  return `${pad(h)}:${pad(m)}`;
}
export function readDuration(s) {
  let m = s.match(/^(\d{1,2}):(\d{2})\b/); if (m) return +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
  m = s.match(/^(\d+)h(\d+)m?\b/i); if (m) return +m[1] * 60 + +m[2];
  m = s.match(/^(?:(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)(?![a-z]))?\s*(?:and\s+)?(?:(\d+)\s*(?:minutes?|mins?|m)(?![a-z]))?/i)
    || []; if (m[1] || m[2]) return Math.round((+m[1] || 0) * 60 + (+m[2] || 0));
  return null;
}
function readLine(s, date, today) {
  let m;
  const spend = (amt, note) => {
    note = note.trim(); const named = CATS.find(c => rx(`^${c}\\b`).test(note));
    if (named) note = note.slice(named.length).replace(/^[\s:,-]+/, '');
    return { kind: 'spent', amt: amount(amt), cat: named ?? Object.keys(HINTS).find(c => HINTS[c].test(note)) ?? 'Other', note: note.slice(0, 100) };
  };
  if (m = s.match(/^(?:(?:task|todo)\b\s*:?|remind me to\b|need to\b)\s*(.+)$/i)) return readTask(m[1], date, today);
  if (date > today) return null; // only tasks can be in the future
  if (m = s.match(rx(`^paid\\s+(?:the\\s+|my\\s+)?bill\\b\\s*:?\\s*(.+?)(?:\\s+${AMT})?$`))) return { kind: 'paybill', name: m[1], amt: m[2] ? amount(m[2]) : null };
  if (m = s.match(rx(`^bill\\b\\s*:?\\s*(.+?)\\s+${AMT},?\\s+(?:(?:due|on|the|day|every|month)\\s+)+(\\d{1,2})(?:st|nd|rd|th)?$`))) return amount(m[2]) > 0 && +m[3] >= 1 && +m[3] <= 31 ? { kind: 'bill', name: m[1].slice(0, 60), amt: amount(m[2]), day: +m[3] } : null;
  if (m = s.match(rx(`^goal\\b\\s*:?\\s*(.+?)\\s+${AMT}(?:\\s*,?\\s*saved\\s+${AMT})?$`))) return amount(m[2]) > 0 ? { kind: 'goal', name: m[1].slice(0, 60), target: amount(m[2]), saved: m[3] ? amount(m[3]) : null } : null;
  if (m = s.match(rx(`^saved?\\s+${AMT}\\s*(?:(?:to|for|towards?|in|into)\\s+)?(?:(?:the|my)\\s+)?(.*)$`))) return amount(m[1]) > 0 ? { kind: 'save', amt: amount(m[1]), name: m[2] } : null;
  if (m = s.match(rx(`^budget\\b\\s*:?\\s*(${CATS.join('|')})\\s*:?\\s+${AMT}$`)) ?? s.match(rx(`^budget\\s+${AMT}\\s*(?:for|on)\\s+(${CATS.join('|')})$`))) {
    const [c, a] = /^\D/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    return { kind: 'budget', cat: CATS.find(x => x.toLowerCase() === c.toLowerCase()), amt: amount(a) };
  }
  if (m = s.match(/^(?:done|finished|completed)\b\s*(?:task\b)?\s*:?\s*(.+)$/i)) return { kind: 'done', name: m[1] };
  if (m = s.match(/^snacks?\b\s*:?\s*(.+)$/i)) return { kind: 'snack', text: m[1].slice(0, 500) };
  if (m = s.match(/^afternoon\b(.*)$/i)) {
    const e = { kind: 'afternoon', energy: level(top(m[1]), 'energy'), text: part(m[1], 'snacks?'), note: part(m[1], 'next') };
    return e.energy || e.text || e.note ? e : null;
  }
  if (m = s.match(/^(?:night|wrap-?up|rated?\s+(?:the\s+|my\s+|to)day)\b(.*)$/i)) {
    const e = { kind: 'night', rating: top(m[1]).match(/^\s*:?\s*(?:rat(?:ed|ing)\s*:?\s*)?([1-5])(?![\d.])/i)?.[1] ?? '', effort: level(top(m[1]), 'effort'), win: part(m[1], 'win'), fix: part(m[1], 'better') };
    return e.rating || e.effort || e.win || e.fix ? e : null;
  }
  if (m = s.match(rx(`^(?:spent|paid)\\s+${AMT}\\s*(?:(?:on|for|at)\\s+)?(.*)$`))) return amount(m[1]) > 0 ? spend(m[1], m[2]) : null;
  if (m = s.match(rx(`^(?:bought|paid(?:\\s+for)?)\\s+(.+?)\\s+(?:for\\s+)?${AMT}$`))) return amount(m[2]) > 0 ? spend(m[2], m[1]) : null;
  if (m = s.match(rx(`^(?:income|earned|received)\\s+${AMT}\\s*(?:(?:from|for)\\s+)?(.*)$`))) return amount(m[1]) > 0 ? { kind: 'income', amt: amount(m[1]), note: m[2].trim().slice(0, 100) } : null;
  if (m = s.match(/^(work|worked|study|studied)\s+(?:(total)\b\s*:?\s*)?(?:for\s+)?(.+)$/i)) { const n = readDuration(m[3]); return (n > 0 || (m[2] && n === 0)) && n <= 1440 ? { kind: /^w/i.test(m[1]) ? 'work' : 'study', mins: n, ...(m[2] && { total: true }) } : null; }
  if (m = s.match(rx(`^(?:sleep|slept)\\s+(?:from\\s+)?${CLOCK}\\s*(?:-|–|to|until|till)\\s*${CLOCK}(?![\\d:])(.*)$`))) {
    const bed = clockTime(m[1], m[2], m[3], true), wake = clockTime(m[4], m[5], m[6]);
    return bed && wake ? { kind: 'sleep', bed, wake, energy: level(m[7], 'energy'), mood: level(m[7], 'mood') } : null;
  }
  if (m = s.match(/^(?:water|drank)\s+(total\s+)?(\d{1,2})\b/i)) return +m[2] > 0 || m[1] ? { kind: 'water', n: +m[2], ...(m[1] && { total: true }) } : null;
  if (m = s.match(/^(?:trained|training)\s*:?\s+(.+)$/i)) {
    const effort = level(m[1], 'effort'), text = m[1].replace(/[\s,]*\beffort\s*:?\s*[1-5]\b/i, '').trim();
    return text ? { kind: 'training', text: text.slice(0, 200), effort } : null;
  }
  if (m = s.match(/^(breakfast|lunch|dinner)\b\s*(?:(light|balanced|heavy|skipped)\b)?[\s:,-]*(.*)$/i)) {
    const size = m[2] ? m[2][0].toUpperCase() + m[2].slice(1).toLowerCase() : '', text = m[3].trim();
    return (size || text) && !/^[\d.,\s₪]+$/.test(text || 'x') ? { kind: 'meal', meal: m[1].toLowerCase(), size, text: text.slice(0, 1000) } : null;
  }
  if (m = s.match(/^paid\s+(?:(?:the|my)\s+)?(\D+?)(?:\s+bill)?$/i)) return { kind: 'paybill', name: m[1], amt: null };
  return null;
}
const level = (s, k) => s.match(rx(`\\b${k}\\s*:?\\s*([1-5])\\b`))?.[1] ?? '';
// "night 4 win: ... better: ...": top() is everything before the first label, part() is the text after one.
const LABELS = '\\b(?:win|better|snacks?|next)\\s*:';
const top = s => s.split(rx(LABELS))[0];
const part = (s, k) => (s.match(rx(`\\b(?:${k})\\s*:\\s*(.*?)(?=${LABELS}|$)`))?.[1] ?? '').replace(/[\s,]+$/, '').slice(0, 1000);

// Day, time and repeat can come before the task or after it: "every monday 18:00 gym", "call the bank tomorrow at 2pm".
function readTask(text, date, today) {
  let time = '', d = date < today ? today : date, repeat = 'none', m, ok = true;
  const star = /!\s*$/.test(text); text = text.replace(/\s*!+\s*$/, '').trim();
  const when = w => { const i = WEEK.indexOf(w.toLowerCase()); d = i < 0 ? day(w, today) : addDays(today, (i - parse(today).getDay() + 7) % 7); if (!d || d < today) ok = false; };
  const every = w => { if (/^day$/i.test(w)) repeat = 'daily'; else if (/^weekday$/i.test(w)) repeat = 'weekdays'; else { repeat = 'weekly'; if (!/^week$/i.test(w)) when(w); } };
  const at = (h, mm, ap) => { time = clockTime(h, mm || 0, ap); if (!time) ok = false; };
  const EVERY = 'every\\s*(day|weekday|week|' + WEEK.join('|') + ')', TIME = '(\\d{1,2})(?::(\\d{2})\\s*(am|pm)?|()\\s*(am|pm))';
  for (;;) {
    if (m = text.match(rx(`^${EVERY}\\b[\\s:,]*`))) every(m[1]);
    else if (m = text.match(rx(`^(?:on\\s+)?(${WHEN})\\b[\\s:,]*`))) when(m[1]);
    else if (m = text.match(rx(`^(?:at\\s+)?${TIME}\\b[\\s:,]*`))) at(m[1], m[2], m[3] ?? m[5]);
    else break;
    text = text.slice(m[0].length);
  }
  for (;;) {
    if (m = text.match(rx(`[\\s,]+${EVERY}$`))) every(m[1]);
    else if ((m = text.match(rx(`[\\s,]+(?:on\\s+)?(${WHEN})$`))) && !/\b(?:for|by|from|until|till|about|since|of|before|after)$/i.test(text.slice(0, m.index))) when(m[1]);
    else if (m = text.match(rx(`[\\s,]+at\\s+${TIME}$`))) at(m[1], m[2], m[3] ?? m[5]);
    else break;
    text = text.slice(0, m.index);
  }
  return ok && text ? { kind: 'task', date: d, time, top: star, repeat, text: text.slice(0, 200) } : null;
}
function day(w, today) {
  w = w.toLowerCase(); const n = { yesterday: -1, today: 0, tomorrow: 1 }[w];
  return n !== undefined ? addDays(today, n) : iso(parse(w)) === w ? w : null;
}
export function readQuick(input, today) {
  const entries = [], unknown = []; let ctx = today;
  // A labelled line ("task: ...", "night 4 win: ...") is one entry, whatever its text says.
  const whole = /^[\s\-*•]*(?:\d{4}-\d\d-\d\d\s+)?(?:task|done|night|afternoon|snacks?)\b[^,;]*:(?!\d)/i;
  const parts = input.split('\n').flatMap(l => whole.test(l) ? [l] : l.split(';')).flatMap(l => whole.test(l) ? [l] : l.split(rx(`(?:,\\s*(?:and\\s+)?|\\.\\s+|\\s+and\\s+)(?=(?:i\\s+)?(?:${WORDS})\\b\\s*:?\\s*\\S)`)));
  for (let s of parts) {
    s = s.trim().replace(/^```.*$/, '').replace(/^[-*•]\s+/, '').replace(/^i\s+/i, '').replace(/[.,]$/, '').trim(); if (!s) continue;
    let date = ctx; const w = s.match(/^(today|yesterday|tomorrow|\d{4}-\d\d-\d\d)\b[\s:,]*(?:i\s+)?/i);
    if (w) {
      date = day(w[1], today); const rest = s.slice(w[0].length);
      if (!date) { unknown.push(s); continue; }
      if (!rest) { ctx = date; continue; } // a date alone applies to the lines under it
      s = rest;
    }
    const e = readLine(s, date, today);
    e ? entries.push({ date, ...e }) : unknown.push(s);
  }
  return { entries, unknown };
}

// ---- Applies one Quick add entry to the state S. Returns a reason if it can't, and notes on the entry what it matched.
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const low = s => String(s ?? '').trim().toLowerCase();
const same = (list, name, key = 'name') => list.find(x => low(x[key]) === low(name));
function match(list, name, key = 'name') { // the exact name, else the only one containing every word
  const words = low(name).split(/\s+/), some = list.filter(x => words.every(w => low(x[key]).includes(w)));
  return same(list, name, key) ?? (some.length === 1 ? some[0] : null);
}
const join = (a, b, max) => (a ? `${a}, ${b}` : b).slice(0, max);
export function apply(S, e, today) {
  const paid = b => S.tx.some(t => t.bill === b.id && t.date.startsWith(e.date.slice(0, 7)));
  const add = (type, o) => { S.tx.push({ id: uid(), date: e.date, type, amt: e.amt, cat: '', note: '', ...o }); };
  if (e.kind === 'task') { S.tasks.push({ id: uid(), text: e.text, date: e.date, time: e.time, repeat: e.repeat, top: e.top, done: [] }); return; }
  if (e.kind === 'done') {
    const t = match(S.tasks.filter(t => !isDone(t, e.date) && (t.repeat === 'none' ? !t.done.length : taskOn(t, e.date, today))), e.name, 'text');
    if (!t) return `Done: ${e.name}. No single open task matches.`;
    t.done = [...t.done, e.date]; e.name = t.text; return;
  }
  if (e.kind === 'income') return add('in', { note: e.note });
  if (e.kind === 'spent') { // "paid rent 2500" also ticks off a bill called Rent
    const b = same(S.bills, e.note.replace(/\s+bill$/i, '')) ?? same(S.bills, e.note);
    if (b && !paid(b)) { e.bill = b.name; e.cat = 'Bills'; return add('out', { cat: 'Bills', note: b.name, bill: b.id }); }
    return add('out', { cat: e.cat, note: e.note });
  }
  if (e.kind === 'paybill') {
    const b = match(S.bills, e.name);
    if (!b) return `Paid ${e.name}. No single bill matches; add an amount to log it as spending.`;
    if (paid(b)) return `Paid ${b.name}. It is already marked paid this month.`;
    e.name = b.name; e.amt = e.amt || b.amt; return add('out', { cat: 'Bills', note: b.name, bill: b.id });
  }
  if (e.kind === 'bill') { const b = same(S.bills, e.name), n = { name: e.name, amt: e.amt, day: e.day }; e.old = !!b; b ? Object.assign(b, n) : S.bills.push({ id: uid(), ...n }); return; }
  if (e.kind === 'goal') { const g = same(S.goals, e.name), n = { name: e.name, target: e.target, saved: e.saved ?? g?.saved ?? 0 }; e.old = !!g; e.saved = n.saved; g ? Object.assign(g, n) : S.goals.push({ id: uid(), ...n }); return; }
  if (e.kind === 'save') {
    const g = e.name ? match(S.goals, e.name) : S.goals.length === 1 ? S.goals[0] : null;
    if (!g) return `Save ${e.amt}${e.name ? ` for ${e.name}` : ''}. No single savings goal matches.`;
    g.saved = round(g.saved + e.amt); e.name = g.name; e.saved = g.saved; return;
  }
  if (e.kind === 'budget') { e.old = !!S.budgets[e.cat]; if (e.amt > 0) S.budgets[e.cat] = e.amt; else delete S.budgets[e.cat]; return; }
  const d = S.days[e.date] ?? {};
  if (e.kind === 'afternoon') {
    const energy = e.energy || d.afternoon?.energy; if (!energy) return 'Afternoon. It needs an energy from 1 to 5.';
    d.afternoon = { energy, text: e.text ? join(d.afternoon?.text || d.snacks, e.text, 1000) : d.afternoon?.text || d.snacks || '', note: e.note || d.afternoon?.note || '' }; delete d.snacks;
  }
  if (e.kind === 'night') {
    const v = d.night ?? {}, rating = e.rating || v.rating; if (!rating) return 'Night wrap-up. It needs a rating from 1 to 5.';
    d.night = { rating, training: d.training || v.training || '', effort: e.effort || v.effort || d.effort || '', win: e.win || v.win || '', fix: e.fix || v.fix || '' };
  }
  if (e.kind === 'snack') { if (d.afternoon) d.afternoon.text = join(d.afternoon.text, e.text, 1000); else d.snacks = join(d.snacks, e.text, 1000); }
  if (e.kind === 'work' || e.kind === 'study') d[e.kind] = Math.min(1440, (e.total ? 0 : Number(d[e.kind]) || 0) + e.mins);
  if (e.kind === 'sleep') { e.old = !!d.morning; d.morning = { bed: e.bed, wake: e.wake, energy: e.energy || d.morning?.energy || '', mood: e.mood || d.morning?.mood || '' }; }
  if (e.kind === 'meal') { e.old = !!d[e.meal]; d[e.meal] = { size: e.size, text: e.text }; }
  if (e.kind === 'water') d.water = (e.total ? 0 : Number(d.water) || 0) + e.n;
  if (e.kind === 'training') {
    d.training = join(d.training || d.night?.training, e.text, 200); if (e.effort) d.effort = e.effort;
    if (d.night) { d.night.training = d.training; if (e.effort) d.night.effort = e.effort; }
  }
  S.days[e.date] = d;
}
