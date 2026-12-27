export type Units = 'metric' | 'imperial';

// Setting up a formatter costs far more than using it, and a list of passes uses hundreds. Kept per offset from UTC, so a phone
// that changes time zone (or its clocks) gets a new one.
const clocks = new Map<string, Intl.DateTimeFormat>();
export function fmtClock(t: number | Date, hour12: boolean, seconds = false) {
  const d = typeof t === 'number' ? new Date(t) : t;
  if (Number.isNaN(d.getTime())) return 'Invalid Date'; // what toLocaleTimeString says; a formatter would throw
  const key = `${hour12}${seconds}${new Date().getTimezoneOffset()}`;
  let f = clocks.get(key);
  if (!f) clocks.set(key, (f = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined, hour12 })));
  return f.format(d);
}

export function fmtDay(t: number) {
  const d = new Date(t), today = new Date();
  const dayDiff = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) -
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
  if (dayDiff === 0) return 'Today';
  if (dayDiff === 1) return 'Tomorrow';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
}

/** 252 -> "4m 12s", 3900 -> "1h 05m". */
export function fmtCountdown(sec: number) {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, '0')}m`;
}

export function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return m > 0 ? `${m} min ${s}s` : `${s}s`;
}

export function fmtDist(km: number, u: Units) {
  const v = u === 'metric' ? km : km * 0.621371;
  const unit = u === 'metric' ? 'km' : 'mi';
  return v >= 100 ? `${Math.round(v).toLocaleString()} ${unit}` : `${v.toFixed(1)} ${unit}`;
}

export function fmtSpeedKmh(kmh: number, u: Units) {
  return u === 'metric' ? `${Math.round(kmh).toLocaleString()} km/h` : `${Math.round(kmh * 0.621371).toLocaleString()} mph`;
}

export function fmtAlt(km: number, u: Units) {
  return fmtDist(km, u);
}

export const fmtDeg = (v: number, d = 0) => `${v.toFixed(d)}°`;

export function flightLevel(ft: number) {
  if (ft <= 0) return 'Ground';
  return ft >= 1000 ? `FL${String(Math.round(ft / 100)).padStart(3, '0')}` : `${ft} ft`;
}
