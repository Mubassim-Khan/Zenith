/** A short list of the best deep-sky showpieces for binoculars and small telescopes (J2000 coordinates). */
export type Target = { id: string; name: string; kind: string; ra: number; dec: number; mag: number; gear: 'eye' | 'binoculars' | 'telescope'; tip: string;
  /** the worst (highest) Bortle class it can still be seen under: faint, spread-out things need dark skies, bright clusters and double stars do not */
  maxBortle: number };

export const TARGETS: Target[] = [
  { id: 'm45', name: 'Pleiades (M45)', kind: 'Open cluster', ra: 3.79, dec: 24.1, mag: 1.6, gear: 'eye', tip: 'Seven stars to the eye, hundreds in binoculars.', maxBortle: 9 },
  { id: 'm42', name: 'Orion Nebula (M42)', kind: 'Nebula', ra: 5.59, dec: -5.39, mag: 4.0, gear: 'binoculars', tip: 'The middle “star” of Orion’s sword is a glowing cloud.', maxBortle: 8 },
  { id: 'm31', name: 'Andromeda Galaxy (M31)', kind: 'Galaxy', ra: 0.712, dec: 41.27, mag: 3.4, gear: 'binoculars', tip: 'A faint smudge: 2.5 million light-years away. Needs a dark sky.', maxBortle: 6 },
  { id: 'h-per', name: 'Double Cluster', kind: 'Open clusters', ra: 2.34, dec: 57.14, mag: 4.3, gear: 'binoculars', tip: 'Two star clusters side by side in one field.', maxBortle: 8 },
  { id: 'm44', name: 'Beehive Cluster (M44)', kind: 'Open cluster', ra: 8.67, dec: 19.98, mag: 3.7, gear: 'binoculars', tip: 'A swarm of stars in Cancer; sweep for it between Leo and Gemini.', maxBortle: 8 },
  { id: 'm13', name: 'Hercules Cluster (M13)', kind: 'Globular cluster', ra: 16.695, dec: 36.46, mag: 5.8, gear: 'telescope', tip: 'Hundreds of thousands of stars in a fuzzy ball.', maxBortle: 8 },
  { id: 'm57', name: 'Ring Nebula (M57)', kind: 'Planetary nebula', ra: 18.89, dec: 33.03, mag: 8.8, gear: 'telescope', tip: 'A tiny smoke ring between two stars in Lyra.', maxBortle: 9 },
  { id: 'albireo', name: 'Albireo', kind: 'Double star', ra: 19.51, dec: 27.96, mag: 3.1, gear: 'telescope', tip: 'Gold and blue: the prettiest colour pair in the sky.', maxBortle: 9 },
  { id: 'mizar', name: 'Mizar and Alcor', kind: 'Double star', ra: 13.4, dec: 54.93, mag: 2.2, gear: 'eye', tip: 'In the Big Dipper’s handle: a classic eyesight test.', maxBortle: 9 },
  { id: 'm8', name: 'Lagoon Nebula (M8)', kind: 'Nebula', ra: 18.06, dec: -24.38, mag: 6.0, gear: 'binoculars', tip: 'In Sagittarius, above the “teapot” spout.', maxBortle: 5 },
  { id: 'cen', name: 'Omega Centauri', kind: 'Globular cluster', ra: 13.447, dec: -47.48, mag: 3.9, gear: 'binoculars', tip: 'The biggest globular cluster; a fuzzy star to the eye.', maxBortle: 7 },
  { id: 'car', name: 'Carina Nebula', kind: 'Nebula', ra: 10.75, dec: -59.87, mag: 1.0, gear: 'binoculars', tip: 'A huge glowing cloud in the southern Milky Way.', maxBortle: 6 },
  { id: 'lmc', name: 'Large Magellanic Cloud', kind: 'Galaxy', ra: 5.39, dec: -69.75, mag: 0.9, gear: 'eye', tip: 'A detached piece of the Milky Way, from the far south.', maxBortle: 5 },
  { id: 'tuc', name: '47 Tucanae', kind: 'Globular cluster', ra: 0.4, dec: -72.08, mag: 4.0, gear: 'binoculars', tip: 'A dense ball of stars beside the Small Magellanic Cloud.', maxBortle: 6 },
  { id: 'acen', name: 'Alpha Centauri', kind: 'Double star', ra: 14.66, dec: -60.83, mag: -0.3, gear: 'telescope', tip: 'The nearest star system: two suns in one eyepiece.', maxBortle: 9 },
];
