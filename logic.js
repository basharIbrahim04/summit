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
const WORDS = 'spent|paid|bought|income|earned|received|worked?|study|studied|slept|sleep|water|drank|trained|training|task|todo|breakfast|lunch|dinner|yesterday|today|tomorrow';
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
  if (m = s.match(rx(`^(?:task|todo)\\s*:?\\s*(.+)$`))) {
    let text = m[1], time = '', d = date;
    const w = text.match(/^(today|tomorrow|\d{4}-\d\d-\d\d)\b[\s:,]*/i);
    if (w) { d = day(w[1], today); if (!d) return null; text = text.slice(w[0].length); }
    const t = text.match(/^(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?\b[\s:,]*/i) ?? text.match(/^(?:at\s+)?(\d{1,2})()\s*(am|pm)\b[\s:,]*/i);
    if (t) { time = clockTime(t[1], t[2] || 0, t[3]); if (!time) return null; text = text.slice(t[0].length); }
    const top = /!\s*$/.test(text); text = text.replace(/\s*!+\s*$/, '').trim();
    return text && d >= today ? { kind: 'task', date: d, time, top, text: text.slice(0, 200) } : null;
  }
  if (date > today) return null; // only tasks can be in the future
  if (m = s.match(rx(`^(?:spent|paid)\\s+${AMT}\\s*(?:(?:on|for|at)\\s+)?(.*)$`))) return amount(m[1]) > 0 ? spend(m[1], m[2]) : null;
  if (m = s.match(rx(`^(?:bought|paid(?:\\s+for)?)\\s+(.+?)\\s+(?:for\\s+)?${AMT}$`))) return amount(m[2]) > 0 ? spend(m[2], m[1]) : null;
  if (m = s.match(rx(`^(?:income|earned|received)\\s+${AMT}\\s*(?:(?:from|for)\\s+)?(.*)$`))) return amount(m[1]) > 0 ? { kind: 'income', amt: amount(m[1]), note: m[2].trim().slice(0, 100) } : null;
  if (m = s.match(/^(work|worked|study|studied)\s+(?:for\s+)?(.+)$/i)) { const n = readDuration(m[2]); return n > 0 && n <= 1440 ? { kind: /^w/i.test(m[1]) ? 'work' : 'study', mins: n } : null; }
  if (m = s.match(rx(`^(?:sleep|slept)\\s+(?:from\\s+)?${CLOCK}\\s*(?:-|–|to|until|till)\\s*${CLOCK}(?![\\d:])(.*)$`))) {
    const bed = clockTime(m[1], m[2], m[3], true), wake = clockTime(m[4], m[5], m[6]), lv = k => m[7].match(rx(`${k}\\s*:?\\s*([1-5])\\b`))?.[1] ?? '';
    return bed && wake ? { kind: 'sleep', bed, wake, energy: lv('energy'), mood: lv('mood') } : null;
  }
  if (m = s.match(/^(?:water|drank)\s+(\d{1,2})\b/i)) return +m[1] > 0 ? { kind: 'water', n: +m[1] } : null;
  if (m = s.match(/^(?:trained|training)\s*:?\s+(.+)$/i)) return { kind: 'training', text: m[1].slice(0, 200) };
  if (m = s.match(/^(breakfast|lunch|dinner)\b\s*(?:(light|balanced|heavy|skipped)\b)?[\s:,-]*(.*)$/i)) {
    const size = m[2] ? m[2][0].toUpperCase() + m[2].slice(1).toLowerCase() : '', text = m[3].trim();
    return (size || text) && !/^[\d.,\s₪]+$/.test(text || 'x') ? { kind: 'meal', meal: m[1].toLowerCase(), size, text: text.slice(0, 1000) } : null;
  }
  return null;
}
function day(w, today) {
  w = w.toLowerCase(); const n = { yesterday: -1, today: 0, tomorrow: 1 }[w];
  return n !== undefined ? addDays(today, n) : iso(parse(w)) === w ? w : null;
}
export function readQuick(input, today) {
  const entries = [], unknown = []; let ctx = today;
  const parts = input.split(/[\n;]+/).flatMap(l => l.split(rx(`(?:,\\s*(?:and\\s+)?|\\.\\s+|\\s+and\\s+)(?=(?:i\\s+)?(?:${WORDS})\\b\\s*:?\\s*\\S)`)));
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
