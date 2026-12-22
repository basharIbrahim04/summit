// Works out the backdrop from the phone's clock. No location needed.
// ponytail: sun times approximate a mid-northern latitude; use real coordinates if they need to match outside.
export const season = d => ['winter', 'spring', 'summer', 'autumn'][Math.floor((d.getMonth() + 1) % 12 / 3)];
export const festive = d => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);

export function sunTimes(d) {
  const y = d.getFullYear(), doy = (Date.UTC(y, d.getMonth(), d.getDate()) - Date.UTC(y, 0, 1)) / 864e5;
  const c = Math.cos((doy + 10) / 365 * 2 * Math.PI); // 1 at the winter solstice, -1 at the summer one
  const off = m => new Date(y, m, 1).getTimezoneOffset(), dst = (Math.max(off(0), off(6)) - d.getTimezoneOffset()) / 60;
  return { rise: 6.1 + 1.1 * c + dst, set: 18.1 - 1.3 * c + dst };
}

//            sky top    middle     horizon    land  haze  night
const NIGHT = ['#071225', '#13304f', '#3a5a85', .42, 0, 1], DAY = ['#3d5a80', '#6f8db3', '#b7c9de', .96, 0, 0];
const DAWN = ['#33427a', '#a0719c', '#f7b39a', .84, .14, .15], GOLD = ['#3d5277', '#a98f97', '#f3c08c', .95, .16, 0];
const SUNSET = ['#35285f', '#b44f6d', '#ff9a56', .72, .24, .1], DUSK = ['#171c45', '#51407a', '#c06f7c', .55, .1, .6];

const hex = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
export function sceneAt(d) {
  const h = d.getHours() + d.getMinutes() / 60, { rise, set } = sunTimes(d);
  const keys = [[0, NIGHT], [rise - 1.3, NIGHT], [rise, DAWN], [rise + 1.5, DAY], [set - 2, DAY], [set - .8, GOLD], [set, SUNSET], [set + .7, DUSK], [set + 1.5, NIGHT], [24, NIGHT]];
  const i = keys.findIndex(k => h < k[0]), [h0, a] = keys[i - 1], [h1, b] = keys[i], t = (h - h0) / (h1 - h0);
  const mix = a.map((v, n) => typeof v === 'string' ? hex(v, b[n], t) : v * (1 - t) + b[n] * t);
  const up = h >= rise && h <= set + .4; // the sun lingers until it is behind the ridge
  const p = up ? (h - rise) / (set - rise) : ((h - set + 24) % 24) / (rise - set + 24);
  return { season: season(d), festive: festive(d), sky: mix.slice(0, 3), land: mix[3], haze: mix[4], night: mix[5], up,
    x: 12 + 76 * p, y: 46 - 24 * Math.sin(Math.PI * Math.min(p, 1)) };
}

export function paint(d) {
  const s = sceneAt(d), r = document.documentElement, set = (k, v) => r.style.setProperty('--' + k, v);
  r.dataset.season = s.season; r.toggleAttribute('data-festive', s.festive); r.toggleAttribute('data-sun', s.up);
  const img = document.getElementById('land'), src = `land-${s.season}.webp`;
  if (img.getAttribute('src') !== src) img.src = src;
  s.sky.forEach((c, i) => set('sky' + i, c));
  set('land', s.land.toFixed(3)); set('haze', s.haze.toFixed(3)); set('night', s.night.toFixed(3));
  set('orb-x', s.x.toFixed(1) + '%'); set('orb-y', s.y.toFixed(1) + '%');
}
