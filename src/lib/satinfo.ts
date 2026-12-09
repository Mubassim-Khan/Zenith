/**
 * What a satellite is: its family (station, communications, navigation…), what it is for, who owns it and where it was
 * launched from. The family comes instantly from the CelesTrak group plus the satellite's name (no network); owner, launch
 * date and site come from CelesTrak's SATCAT once per satellite and are cached on the phone for a month.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

export type SatType = 'station' | 'comms' | 'nav' | 'weather' | 'earth' | 'science' | 'amateur' | 'military' | 'rocket' | 'debris' | 'other';

export const SAT_TYPES: { id: SatType; /** one of them, e.g. "Space station" */ one: string; label: string; icon: string; purpose: string }[] = [
  { id: 'station', one: 'Space station', label: 'Stations', icon: 'home-outline', purpose: 'A crewed space station: people live and work on board, running experiments in microgravity.' },
  { id: 'comms', one: 'Communications satellite', label: 'Communications', icon: 'radio-outline', purpose: 'Relays internet, phone, TV or data between places on Earth.' },
  { id: 'nav', one: 'Navigation satellite', label: 'Navigation', icon: 'navigate-outline', purpose: 'Broadcasts precise time signals that phones and receivers use to work out where they are (GPS, GLONASS, Galileo, BeiDou).' },
  { id: 'weather', one: 'Weather satellite', label: 'Weather', icon: 'cloudy-outline', purpose: 'Watches clouds, storms, temperature and moisture for weather forecasts.' },
  { id: 'earth', one: 'Earth-imaging satellite', label: 'Earth imaging', icon: 'earth-outline', purpose: 'Photographs and measures the ground and oceans: maps, crops, forests, ice and disasters.' },
  { id: 'science', one: 'Science satellite', label: 'Science', icon: 'telescope-outline', purpose: 'A research satellite or space telescope studying space, the Sun or Earth’s physics.' },
  { id: 'amateur', one: 'Amateur / cubesat', label: 'Amateur & cubesat', icon: 'school-outline', purpose: 'A small satellite built by students or radio amateurs; many carry ham-radio repeaters anyone licensed can use.' },
  { id: 'military', one: 'Military satellite', label: 'Military', icon: 'shield-outline', purpose: 'Operated by armed forces: reconnaissance, early warning or secure communications. Details are usually not published.' },
  { id: 'rocket', one: 'Rocket body', label: 'Rocket bodies', icon: 'rocket-outline', purpose: 'A spent upper stage of the rocket that launched a satellite, left in orbit. Large and often bright, tumbling as it goes.' },
  { id: 'debris', one: 'Debris', label: 'Debris', icon: 'trash-outline', purpose: 'A fragment from a break-up or collision. Tracked so working satellites can avoid it.' },
  { id: 'other', one: 'Satellite', label: 'Other', icon: 'planet-outline', purpose: 'A satellite whose role is not obvious from public data.' },
];
export const typeMeta = (t: SatType) => SAT_TYPES.find((x) => x.id === t)!;

const RULES: [RegExp, SatType][] = [
  [/\bR\/B\b|\bROCKET\b|\bCZ-\d|\bSL-\d|\bH-2A?\b.*R\/B|\bAKM\b|\bPAM-D\b|\bCENTAUR\b|\bFREGAT\b|\bBREEZE/i, 'rocket'],
  [/\bDEB\b|DEBRIS|\bCOOLANT\b|\bFRAG/i, 'debris'],
  [/\bISS\b|ZARYA|TIANGONG|TIANHE|WENTIAN|MENGTIAN|CSS\b|SHENZHOU|SOYUZ|PROGRESS|DRAGON|CYGNUS|STARLINER|TIANZHOU|NAUKA/i, 'station'],
  [/NAVSTAR|\bGPS\b|GLONASS|GALILEO|BEIDOU|\bIRNSS\b|NAVIC|QZS|MICHIBIKI/i, 'nav'],
  [/NOAA|GOES|METEOR|METOP|FENGYUN|\bFY-|HIMAWARI|DMSP|ELEKTRO|INSAT-3D|SUOMI|NPP|JPSS|METEOSAT|\bMTG\b|GCOM/i, 'weather'],
  [/STARLINK|ONEWEB|IRIDIUM|GLOBALSTAR|ORBCOMM|INTELSAT|\bSES\b|EUTELSAT|INMARSAT|TDRS|ASTRA|THURAYA|KUIPER|\bO3B\b|VIASAT|TELKOM|PAKSAT|ARABSAT|GONETS|MOLNIYA|RADUGA|EXPRESS|YAMAL|LUCH|QIANFAN|GUOWANG|SPACEWAY|ECHOSTAR|DIRECTV|SIRIUS|XM-/i, 'comms'],
  [/HST\b|HUBBLE|CHANDRA|SWIFT|FERMI|NUSTAR|TESS\b|XMM|INTEGRAL|AGILE|HXMT|CALET|\bGRACE\b|SMAP|AQUA\b|TERRA\b|AURA\b|CALIPSO|CLOUDSAT|ICESAT|SWOT|SENTINEL-6|JASON|HINODE|IRIS\b|SDO\b|PROBA|SAOCOM|AKARI|SUZAKU|ASTROSAT|EINSTEIN PROBE|SVOM|XRISM|IXPE|CHEOPS|HXMT/i, 'science'],
  [/LANDSAT|SENTINEL|WORLDVIEW|PLEIADES|SPOT\b|CARTOSAT|RESOURCESAT|RISAT|GAOFEN|ZIYUAN|KOMPSAT|RADARSAT|TERRASAR|TANDEM|ICEYE|CAPELLA|SKYSAT|FLOCK|DOVE\b|LEMUR|JILIN|SUPERVIEW|PRSS|PRSC|ALOS|KANOPUS|RESURS|DMC|DEIMOS|ENVISAT|ERS-|ADEOS|THEOS|FORMOSAT|EROS|OFEQ/i, 'earth'],
  [/USA \d|NROL|\bNOSS\b|YAOGAN|COSMOS 2[4-9]\d\d|KOSMOS 2[4-9]\d\d|\bSBIRS\b|\bDSP\b|LACROSSE|SHIYAN|\bTJS\b|MILSTAR|\bWGS\b|\bAEHF\b|MUOS|SKYNET|SYRACUSE|HELIOS|\bCSO\b|OFEK|\bSAR-LUPE\b|PERSONA|BARS-M|LOTOS|TSIKADA|PARUS/i, 'military'],
  [/\bAO-\d|\bFO-\d|\bSO-\d|\bXW-|\bCAS-|LILACSAT|FUNCUBE|\bCUBE|CUBESAT|\bQB50|\bUNISAT|DIWATA|BIRDS|\bKITSUNE|AMSAT|OSCAR/i, 'amateur'],
];

const BY_GROUP: Record<string, SatType> = { stations: 'station', weather: 'weather', science: 'science', amateur: 'amateur', 'gps-ops': 'nav' };

/** The satellite's family from its name, falling back to the CelesTrak group it was loaded from. */
export function classify(name: string, group?: string): SatType {
  for (const [re, t] of RULES) if (re.test(name)) return t;
  if (group && BY_GROUP[group]) return BY_GROUP[group];
  return 'other';
}

// ---------------------------------------------------------------- SATCAT
const OWNERS: Record<string, string> = {
  US: 'United States', CIS: 'Russia / former USSR', PRC: 'China', JPN: 'Japan', IND: 'India', ESA: 'European Space Agency',
  FR: 'France', UK: 'United Kingdom', GER: 'Germany', IT: 'Italy', CA: 'Canada', ISS: 'International (ISS partners)',
  PAKI: 'Pakistan', ISRA: 'Israel', BRAZ: 'Brazil', SKOR: 'South Korea', NKOR: 'North Korea', AB: 'Arab Satellite Org.',
  ITSO: 'Intelsat', GLOB: 'Globalstar', IRID: 'Iridium', ORB: 'Orbcomm', SES: 'SES', EUME: 'EUMETSAT', EUTE: 'Eutelsat',
  CHBZ: 'China & Brazil', NOR: 'Norway', SPN: 'Spain', AUS: 'Australia', UAE: 'United Arab Emirates', ARGN: 'Argentina',
  TURK: 'Turkey', IRAN: 'Iran', KAZ: 'Kazakhstan', UKR: 'Ukraine', SAUD: 'Saudi Arabia', INDO: 'Indonesia', MALA: 'Malaysia',
  THAI: 'Thailand', TWN: 'Taiwan', MEX: 'Mexico', NETH: 'Netherlands', SWED: 'Sweden', SWTZ: 'Switzerland', FIN: 'Finland',
  DEN: 'Denmark', BEL: 'Belgium', AUT: 'Austria', POL: 'Poland', LUXE: 'Luxembourg', SING: 'Singapore', PHIL: 'Philippines',
  EGYP: 'Egypt', NIG: 'Nigeria', SAFR: 'South Africa', VTNM: 'Vietnam', BGD: 'Bangladesh', NZ: 'New Zealand', ESRO: 'ESRO (Europe)',
  INMA: 'Inmarsat', O3B: 'O3b / SES', TBD: 'Not yet published', UNK: 'Unknown',
};
const SITES: Record<string, string> = {
  TYMSC: 'Baikonur, Kazakhstan', PKMTR: 'Plesetsk, Russia', VOSTO: 'Vostochny, Russia', KYMSC: 'Kapustin Yar, Russia',
  AFETR: 'Cape Canaveral, Florida', AFWTR: 'Vandenberg, California', WLPIS: 'Wallops Island, Virginia', KODAK: 'Kodiak, Alaska',
  JSC: 'Jiuquan, China', TSC: 'Taiyuan, China', XSC: 'Xichang, China', WSC: 'Wenchang, China', YSLA: 'Yellow Sea (sea launch), China',
  SRILR: 'Sriharikota, India', TNSTA: 'Tanegashima, Japan', KSCUT: 'Uchinoura, Japan', FRGUI: 'Kourou, French Guiana',
  RLLB: 'Rocket Lab, Mahia, New Zealand', SEMLS: 'Semnan, Iran', NSC: 'Naro, South Korea', YAVNE: 'Palmachim, Israel',
  SEAL: 'Sea Launch, Pacific Ocean', SNMLP: 'San Marco, Kenya', SADOL: 'Barents Sea (submarine)', DLS: 'Dombarovsky, Russia',
  OREN: 'Yasny, Russia', ERAS: 'Air launch (Pegasus)', KWAJ: 'Kwajalein, Marshall Islands', SVOB: 'Svobodny, Russia',
  HGSTR: 'Hammaguir, Algeria', WOMRA: 'Woomera, Australia', SMTS: 'Shahrud, Iran', JJSLA: 'Sea launch, China', SUBL: 'Submarine launch',
};
const TYPES: Record<string, string> = { PAY: 'Payload (a working or retired satellite)', 'R/B': 'Rocket body', DEB: 'Debris', UNK: 'Unknown object' };

export type SatCat = {
  objectId: string; // international designator, e.g. 1998-067A
  objectType: string; // payload / rocket body / debris
  owner: string; ownerCode: string;
  launchDate: string; launchSite: string;
  status: string; // operational / partly / non-operational / unknown
  apogeeKm?: number; perigeeKm?: number; inclination?: number; rcsM2?: number;
};

const STATUS: Record<string, string> = {
  '+': 'Operational', '-': 'Not operational', P: 'Partly operational', B: 'Backup / standby', S: 'Spare', X: 'Extended mission', D: 'Decayed', '?': 'Unknown',
};

export function parseSatcat(r: any): SatCat | null {
  if (!r || typeof r !== 'object') return null;
  return {
    objectId: String(r.OBJECT_ID ?? ''),
    objectType: TYPES[r.OBJECT_TYPE] ?? String(r.OBJECT_TYPE ?? '—'),
    owner: OWNERS[r.OWNER] ?? String(r.OWNER ?? '—'), ownerCode: String(r.OWNER ?? ''),
    launchDate: String(r.LAUNCH_DATE ?? ''), launchSite: SITES[r.LAUNCH_SITE] ?? String(r.LAUNCH_SITE ?? '—'),
    status: STATUS[r.OPS_STATUS_CODE] ?? (r.OPS_STATUS_CODE ? String(r.OPS_STATUS_CODE) : 'Unknown'),
    apogeeKm: Number.isFinite(r.APOGEE) ? r.APOGEE : undefined, perigeeKm: Number.isFinite(r.PERIGEE) ? r.PERIGEE : undefined,
    inclination: Number.isFinite(r.INCLINATION) ? r.INCLINATION : undefined, rcsM2: Number.isFinite(r.RCS) ? r.RCS : undefined,
  };
}

const memo = new Map<number, SatCat | null>();
const KEY = (n: number) => `zenith:satcat:${n}`;
const TTL = 30 * 24 * 3600_000;

export async function fetchSatcat(norad: number): Promise<SatCat | null> {
  if (memo.has(norad)) return memo.get(norad)!;
  try {
    const raw = await AsyncStorage.getItem(KEY(norad));
    if (raw) {
      const c = JSON.parse(raw) as { at: number; v: SatCat | null };
      if (Date.now() - c.at < TTL) { memo.set(norad, c.v); return c.v; }
    }
  } catch { /* fetch below */ }
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(`https://celestrak.org/satcat/records.php?CATNR=${norad}&FORMAT=json`, { signal: ctl.signal });
    if (!res.ok) throw new Error(String(res.status));
    const arr = await res.json();
    const v = parseSatcat(Array.isArray(arr) ? arr[0] : null);
    memo.set(norad, v);
    AsyncStorage.setItem(KEY(norad), JSON.stringify({ at: Date.now(), v })).catch(() => {});
    return v;
  } finally { clearTimeout(to); }
}

/** SATCAT record for a satellite: undefined while loading, null if unknown or offline. */
export function useSatcat(norad: number | undefined) {
  const [st, setSt] = useState<{ n?: number; v: SatCat | null | undefined }>({ v: undefined });
  useEffect(() => {
    if (!norad) return;
    let dead = false;
    fetchSatcat(norad).then((v) => { if (!dead) setSt({ n: norad, v }); }).catch(() => { if (!dead) setSt({ n: norad, v: null }); });
    return () => { dead = true; };
  }, [norad]);
  return st.n === norad ? st.v : undefined;
}
