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
