/** Airliner silhouette, nose pointing up, centred on (0,0) in a ~±20 box. Shared by the map icon and the SVG glyphs. */
export const PLANE_POINTS: [number, number][] = [
  [0, -20], [2, -14], [2.2, -6], [19, 4], [19, 7.5], [2.2, 3], [2, 12], [8, 17], [8, 19.5], [0, 17.5],
  [-8, 19.5], [-8, 17], [-2, 12], [-2.2, 3], [-19, 7.5], [-19, 4], [-2.2, -6], [-2, -14],
];
export const PLANE_POLYGON = PLANE_POINTS.map(([x, y]) => `${x},${y}`).join(' ');
