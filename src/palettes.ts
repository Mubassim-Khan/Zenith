/** The three palettes, free of React Native imports so the tests can check that every text colour stays readable (WCAG 4.5:1). */
export type Palette = {
  bg: string; bg2: string; surface: string; surface2: string;
  line: string; lineStrong: string;
  text: string; text2: string; text3: string;
  accent: string; accentSoft: string; onAccent: string;
  invert: string; onInvert: string;
  sat: string; plane: string; star: string;
  good: string; warn: string; bad: string;
  skyTop: string; skyHorizon: string; ground: string; groundLine: string;
  constLine: string; grid: string;
  overlay: string;
  /** glass: tint wash, specular sheen, edge highlight */
  glass: string; glassSheen: string; glassEdge: string; lens: string;
};

const night: Palette = {
  bg: '#0E0D0B', bg2: '#12110F', surface: '#171613', surface2: '#1E1C19',
  line: '#2A2824', lineStrong: '#3A3732',
  text: '#EDE9E1', text2: '#A9A39A', text3: '#8F8980',
  accent: '#D97757', accentSoft: 'rgba(217,119,87,0.14)', onAccent: '#1A0F0A',
  invert: '#EDE9E1', onInvert: '#0E0D0B',
  sat: '#8DB5DB', plane: '#E5AE4C', star: '#F4EDE0',
  good: '#7FC49B', warn: '#E5AE4C', bad: '#E5735F',
  skyTop: '#05070D', skyHorizon: '#141B2A', ground: '#0B0A08', groundLine: '#3A3732',
  constLine: 'rgba(160,180,220,0.28)', grid: 'rgba(160,180,220,0.12)',
  overlay: 'rgba(14,13,11,0.82)',
  glass: 'rgba(24,22,19,0.46)', glassSheen: 'rgba(255,255,255,0.10)', glassEdge: 'rgba(255,255,255,0.16)', lens: 'rgba(255,255,255,0.12)',
};

const day: Palette = {
  bg: '#F6F4EF', bg2: '#EFECE5', surface: '#FFFFFF', surface2: '#F2EFE8',
  line: '#E3DFD6', lineStrong: '#CFCAC0',
  text: '#1C1A17', text2: '#5C5851', text3: '#6B665F',
  accent: '#C2613F', accentSoft: 'rgba(194,97,63,0.10)', onAccent: '#FFFFFF',
  invert: '#1C1A17', onInvert: '#F6F4EF',
  sat: '#3C78B0', plane: '#B47612', star: '#1C1A17',
  good: '#2F8A57', warn: '#B47612', bad: '#C24B3A',
  skyTop: '#0A1020', skyHorizon: '#1C2740', ground: '#0F0E0C', groundLine: '#3A3732',
  constLine: 'rgba(160,180,220,0.30)', grid: 'rgba(160,180,220,0.12)',
  overlay: 'rgba(246,244,239,0.88)',
  glass: 'rgba(255,255,255,0.55)', glassSheen: 'rgba(255,255,255,0.65)', glassEdge: 'rgba(28,26,23,0.10)', lens: 'rgba(28,26,23,0.07)',
};

const red: Palette = {
  bg: '#0A0302', bg2: '#0D0403', surface: '#120504', surface2: '#180706',
  line: '#2A0D0A', lineStrong: '#3D130F',
  text: '#FF7A6C', text2: '#E25C4F', text3: '#D24E43',
  accent: '#FF5A47', accentSoft: 'rgba(255,90,71,0.14)', onAccent: '#140302',
  invert: '#C9473B', onInvert: '#0A0302',
  sat: '#E8574A', plane: '#E8574A', star: '#E8574A',
  good: '#E8574A', warn: '#E8574A', bad: '#FF7766',
  skyTop: '#050101', skyHorizon: '#120403', ground: '#080202', groundLine: '#3D130F',
  constLine: 'rgba(232,87,74,0.30)', grid: 'rgba(232,87,74,0.12)',
  overlay: 'rgba(10,3,2,0.86)',
  glass: 'rgba(22,5,4,0.55)', glassSheen: 'rgba(255,90,71,0.07)', glassEdge: 'rgba(255,90,71,0.22)', lens: 'rgba(255,90,71,0.14)',
};

export const PALETTES = { night, day, red };
export type Mode = keyof typeof PALETTES;
