/**
 * More about a star than its brightness: its constellation and that constellation's family, what kind of star it is
 * (from its spectrum), whether it belongs to a cluster or group, and how far away it is.
 * Constellation, family and a colour-based class work offline. Parallax (distance), the exact spectral type, the object
 * type and cluster membership come from SIMBAD (CDS, Strasbourg) once per star and are cached on the phone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Constellation as conAt } from 'astronomy-engine';
import { useEffect, useState } from 'react';

// ---------------------------------------------------------------- constellation families (Menzel's eight)
const FAMILIES: { name: string; blurb: string; ids: string[] }[] = [
  { name: 'Zodiac', blurb: 'The twelve constellations the Sun, Moon and planets travel through.', ids: ['Ari', 'Tau', 'Gem', 'Cnc', 'Leo', 'Vir', 'Lib', 'Sco', 'Sgr', 'Cap', 'Aqr', 'Psc'] },
  { name: 'Ursa Major family', blurb: 'Northern constellations around the Great Bear and the pole.', ids: ['UMa', 'UMi', 'Dra', 'CVn', 'Boo', 'Com', 'CrB', 'Cam', 'Lyn', 'LMi'] },
  { name: 'Perseus family', blurb: 'The figures of the Perseus and Andromeda myth and their neighbours.', ids: ['Cas', 'Cep', 'And', 'Per', 'Peg', 'Cet', 'Aur', 'Lac', 'Tri'] },
  { name: 'Hercules family', blurb: 'The largest family, from Hercules and the Swan down to the Southern Cross.', ids: ['Her', 'Sge', 'Aql', 'Lyr', 'Cyg', 'Vul', 'Hya', 'Sex', 'Crt', 'Crv', 'Oph', 'Ser', 'Sct', 'Cen', 'Lup', 'CrA', 'Ara', 'TrA', 'Cru'] },
  { name: 'Orion family', blurb: 'The Hunter and his dogs, the hare and the unicorn.', ids: ['Ori', 'CMa', 'CMi', 'Lep', 'Mon'] },
  { name: 'Heavenly Waters', blurb: 'Watery figures such as rivers, fish, dolphins and the ship Argo.', ids: ['Del', 'Equ', 'Eri', 'PsA', 'Car', 'Pup', 'Vel', 'Pyx', 'Col'] },
  { name: 'Bayer family', blurb: 'Far-southern constellations named by Johann Bayer in 1603, mostly exotic animals.', ids: ['Hyi', 'Dor', 'Vol', 'Aps', 'Pav', 'Gru', 'Phe', 'Tuc', 'Ind', 'Cha', 'Mus'] },
  { name: 'La Caille family', blurb: 'Southern constellations named by Lacaille in the 1750s after scientific instruments.', ids: ['Nor', 'Cir', 'Tel', 'Mic', 'Scl', 'For', 'Cae', 'Hor', 'Oct', 'Men', 'Ret', 'Pic', 'Ant'] },
];

export function constellationFamily(conId: string) {
  return FAMILIES.find((f) => f.ids.includes(conId));
}

/** The constellation a point of the sky lies in (works for every star, named or not). ra in degrees. */
export function constellationAt(raDeg: number, dec: number) {
  try { const c = conAt(raDeg / 15, dec); return { id: c.symbol, name: c.name }; } catch { return null; }
}

// ---------------------------------------------------------------- what kind of star
const CLASS: Record<string, { name: string; temp: string; colour: string }> = {
  O: { name: 'O-type', temp: '30,000–50,000 K', colour: 'blue' },
  B: { name: 'B-type', temp: '10,000–30,000 K', colour: 'blue-white' },
  A: { name: 'A-type', temp: '7,500–10,000 K', colour: 'white' },
  F: { name: 'F-type', temp: '6,000–7,500 K', colour: 'yellow-white' },
  G: { name: 'G-type (like the Sun)', temp: '5,200–6,000 K', colour: 'yellow' },
  K: { name: 'K-type', temp: '3,700–5,200 K', colour: 'orange' },
  M: { name: 'M-type', temp: '2,400–3,700 K', colour: 'red' },
  C: { name: 'Carbon star', temp: '2,500–3,200 K', colour: 'deep red' },
  S: { name: 'S-type', temp: '2,400–3,500 K', colour: 'red' },
  W: { name: 'Wolf–Rayet', temp: '30,000–200,000 K', colour: 'blue' },
  D: { name: 'White dwarf', temp: '8,000–40,000 K', colour: 'white' },
};
const LUM: Record<string, [string, string]> = {
  hyper: ['hypergiant', 'one of the most luminous stars known, shedding its outer layers'],
  super: ['supergiant', 'a massive star late in its life, tens of thousands of times brighter than the Sun'],
  bright: ['bright giant', 'a swollen star past its hydrogen-burning prime'],
  giant: ['giant', 'an old star that has run out of hydrogen in its core and swollen up'],
  sub: ['subgiant', 'a star just starting to leave the main sequence'],
  main: ['main-sequence star', 'a star in the long, stable hydrogen-burning part of its life, like the Sun'],
};
const LUM_CODE: Record<string, keyof typeof LUM> = { 'Ia+': 'hyper', Ia0: 'hyper', Iab: 'super', Ia: 'super', Ib: 'super', I: 'super', III: 'giant', II: 'bright', IV: 'sub', V: 'main' };

/** Kind of star from its spectral type (e.g. "M1-M2Ia-Iab" → red supergiant), falling back to its B−V colour. */
export function starKind(sp: string | null | undefined, bv: number) {
  const s = (sp ?? '').trim();
  const m = s.match(/^(?:sd|d|g|c)?([OBAFGKMCSWD])[0-9.]*/);
  const letter = m?.[1] ?? (bv < -0.1 ? 'B' : bv < 0.3 ? 'A' : bv < 0.58 ? 'F' : bv < 0.81 ? 'G' : bv < 1.4 ? 'K' : 'M');
  const cls = CLASS[letter] ?? CLASS.G;
  // luminosity class: the first Roman numeral after the temperature class ("B7III" → III, "A0mA1Va" → V)
  const code = m && letter !== 'D' ? s.slice(m[0].length).match(/Ia\+|Ia0|Iab|Ia|Ib|III|II|IV|V|I/)?.[0] : undefined;
  const lum = code ? LUM[LUM_CODE[code]] : undefined;
  const title = letter === 'D' ? 'White dwarf' : lum ? `${cap(cls.colour)} ${lum[0]}` : `${cap(cls.colour)} star`;
  return { title, cls: cls.name, temp: cls.temp, colour: cls.colour, about: lum?.[1] ?? null, letter };
}
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

const OTYPES: Record<string, string> = {
  '*': 'Star', '**': 'Double or multiple star', 'SB*': 'Spectroscopic binary', 'EB*': 'Eclipsing binary', 'V*': 'Variable star',
  'Pu*': 'Pulsating variable', 'cC*': 'Cepheid variable', 'RR*': 'RR Lyrae variable', 'Mi*': 'Mira variable', 'LP*': 'Long-period variable',
  'Be*': 'Be star (fast-spinning, with a gas disc)', 'Em*': 'Emission-line star', 'a2*': 'α² CVn variable (magnetic star)',
  's*r': 'Red supergiant', 's*b': 'Blue supergiant', 's*y': 'Yellow supergiant', 'RG*': 'Red giant', 'HB*': 'Horizontal-branch star',
  'AB*': 'Asymptotic-giant-branch star', 'C*': 'Carbon star', 'S*': 'S star', 'WR*': 'Wolf–Rayet star', 'WD*': 'White dwarf',
  'PM*': 'High proper-motion star', 'HV*': 'High-velocity star', 'BS*': 'Blue straggler', 'Ro*': 'Rotating variable', 'El*': 'Ellipsoidal variable',
  'Ce*': 'Cepheid variable', 'dS*': 'δ Scuti variable', 'gD*': 'γ Doradus variable', 'BY*': 'BY Draconis variable', 'RS*': 'RS CVn variable',
  'Y*O': 'Young stellar object', 'Or*': 'Orion-type variable', 'TT*': 'T Tauri star', 'Ae*': 'Herbig Ae/Be star', 'bC*': 'β Cephei variable',
  'SX*': 'SX Phoenicis variable', 'Ir*': 'Irregular variable', 'sg*': 'Supergiant', 'gi*': 'Giant', 'MS*': 'Main-sequence star', 'BD*': 'Brown dwarf',
};
const PTYPES: Record<string, string> = { OpC: 'open cluster', GlC: 'globular cluster', 'Cl*': 'star cluster', 'As*': 'stellar association', MGr: 'moving group', '**': 'multiple-star system', 'C?*': 'possible cluster' };

// ---------------------------------------------------------------- distance
export const LY_KM = 9.4607e12;
export const PC_LY = 3.26156;

/** distance from a parallax in milliarcseconds (null if missing or too small to mean anything) */
export function distanceFromParallax(plxMas: number | null | undefined) {
  if (!plxMas || !Number.isFinite(plxMas) || plxMas <= 0.05) return null;
  const pc = 1000 / plxMas, ly = pc * PC_LY;
  return { pc, ly, km: ly * LY_KM, uncertain: plxMas < 2 };
}

/** 8.6 → "8.6", 642.5 → "643", 2615 → "2,600" */
export function fmtLy(ly: number) {
  if (ly < 100) return ly.toFixed(1);
  if (ly < 1000) return String(Math.round(ly));
  return (Math.round(ly / 100) * 100).toLocaleString();
}

/** huge km numbers in words: 8.1e13 → "81 trillion km" */
export function fmtBigKm(km: number) {
  const units: [number, string][] = [[1e18, 'quintillion'], [1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
  for (const [v, w] of units) if (km >= v) { const x = km / v; return `${x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString()} ${w} km`; }
  return `${Math.round(km).toLocaleString()} km`;
}

// ---------------------------------------------------------------- SIMBAD
export type StarInfo = {
  id: string; // SIMBAD main identifier
  plx: number | null; // mas
  sp: string | null; // MK spectral type
  otype: string | null; // human label
  groups: { name: string; type: string; membership: number | null }[]; // clusters / associations / systems it belongs to
};

const MIRRORS = ['https://simbad.cds.unistra.fr/simbad/sim-tap/sync', 'https://simbad.cfa.harvard.edu/simbad/sim-tap/sync'];
const memo = new Map<number, StarInfo | null>();
const KEY = (hip: number) => `zenith:star:${hip}`;
const TTL = 180 * 24 * 3600_000;

const query = (hip: number) => `SELECT b.main_id, b.plx_value, b.sp_type, b.otype_txt, p.main_id AS parent, p.otype_txt AS ptype, h.membership, pn.id AS pname
FROM basic AS b JOIN ident AS i ON i.oidref = b.oid
LEFT JOIN h_link AS h ON h.child = b.oid LEFT JOIN basic AS p ON p.oid = h.parent
LEFT JOIN ident AS pn ON pn.oidref = p.oid AND pn.id LIKE 'NAME %'
WHERE i.id = 'HIP ${Math.round(hip)}'`;

/** Parse a SIMBAD TAP JSON answer to the query above (pure: unit-tested). */
export function parseStarInfo(json: any): StarInfo | null {
  const rows: any[][] = Array.isArray(json?.data) ? json.data : [];
  if (!rows.length) return null;
  const [main, plx, sp, ot] = rows[0];
  const groups = new Map<string, StarInfo['groups'][number]>();
  for (const r of rows) {
    const [, , , , parent, ptype, mem, pname] = r;
    if (!parent) continue;
    const key = String(parent);
    const nice = typeof pname === 'string' ? pname.replace(/^NAME\s+/, '') : null;
    const prev = groups.get(key);
    // keep the first common name (SIMBAD can list several, e.g. Pleiades / Seven Sisters)
    if (!prev) groups.set(key, { name: nice ?? key.replace(/\s+/g, ' '), type: PTYPES[ptype] ?? String(ptype ?? 'group'), membership: Number.isFinite(mem) ? mem : null });
  }
  return {
    id: String(main ?? '').replace(/\s+/g, ' ').replace(/^\* /, ''),
    plx: Number.isFinite(plx) ? plx : null,
    sp: typeof sp === 'string' && sp.trim() ? sp.trim() : null,
    otype: typeof ot === 'string' ? OTYPES[ot] ?? null : null,
    groups: [...groups.values()].filter((g) => g.membership == null || g.membership >= 50),
  };
}

export async function fetchStarInfo(hip: number): Promise<StarInfo | null> {
  if (memo.has(hip)) return memo.get(hip)!;
  try {
    const raw = await AsyncStorage.getItem(KEY(hip));
    if (raw) {
      const c = JSON.parse(raw) as { at: number; v: StarInfo | null };
      if (Date.now() - c.at < TTL) { memo.set(hip, c.v); return c.v; }
    }
  } catch { /* fetch below */ }
  const params = `?request=doQuery&lang=adql&format=json&query=${encodeURIComponent(query(hip))}`;
  let lastErr: unknown = null;
  for (const base of MIRRORS) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 10000);
    try {
      const res = await fetch(base + params, { signal: ctl.signal });
      if (!res.ok) throw new Error(`SIMBAD ${res.status}`);
      const v = parseStarInfo(await res.json());
      memo.set(hip, v);
      AsyncStorage.setItem(KEY(hip), JSON.stringify({ at: Date.now(), v })).catch(() => {});
      return v;
    } catch (e) { lastErr = e; } finally { clearTimeout(to); }
  }
  throw lastErr ?? new Error('SIMBAD unreachable');
}

/** undefined while loading, null when SIMBAD has nothing, 'offline' when it could not be reached */
export function useStarInfo(hip: number | undefined) {
  const [st, setSt] = useState<{ h?: number; v: StarInfo | null | 'offline' | undefined }>({ v: undefined });
  useEffect(() => {
    if (!hip) return;
    let dead = false;
    fetchStarInfo(hip).then((v) => { if (!dead) setSt({ h: hip, v }); }).catch(() => { if (!dead) setSt({ h: hip, v: 'offline' }); });
    return () => { dead = true; };
  }, [hip]);
  return st.h === hip ? st.v : undefined;
}
