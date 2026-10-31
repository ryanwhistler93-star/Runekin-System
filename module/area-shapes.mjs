/**
 * Which grid cells an area of effect covers. Pure logic: everything about the grid comes
 * through an adapter, so the same rules work on any Foundry grid and can be tested offline.
 *
 * @typedef {object} GridAdapter
 * @property {(cell) => string} key                    Unique key for a cell
 * @property {(cell) => {x:number, y:number}} centerOf  Pixel centre of a cell
 * @property {(cell) => object[]} neighbors            Adjacent cells
 * @property {(a, b) => object[]} path                  Cells on the straight line from a to b (inclusive)
 * @property {(point) => object} cellAt                 Cell under a pixel point
 * @property {number} cellSize                          Distance between neighbouring centres, in pixels
 * @property {boolean} hex                              Hexagonal grid?
 */

export const AREA_TYPES = ["emanation", "burst", "line", "cone"];

/**
 * Breadth-first walk outward from `starts`, returning each reached cell with its step distance.
 * On a hex grid steps are hex distance; on a square grid (8 neighbours) they are chessboard distance.
 */
export function flood(G, starts, maxSteps) {
  const seen = new Map();
  let frontier = [];
  for ( const c of starts ) {
    const k = G.key(c);
    if ( seen.has(k) ) continue;
    seen.set(k, { cell: c, d: 0 });
    frontier.push(c);
  }
  for ( let d = 1; d <= maxSteps; d++ ) {
    const next = [];
    for ( const c of frontier ) {
      for ( const n of G.neighbors(c) ) {
        const k = G.key(n);
        if ( seen.has(k) ) continue;
        seen.set(k, { cell: n, d });
        next.push(n);
      }
    }
    frontier = next;
  }
  return [...seen.values()];
}

/** Average pixel centre of a set of cells (the centre of a token covering them). */
export function centroid(G, cells) {
  const pts = cells.map(c => G.centerOf(c));
  return { x: pts.reduce((t, p) => t + p.x, 0) / pts.length, y: pts.reduce((t, p) => t + p.y, 0) / pts.length };
}

const angleBetween = (a, b) => {
  let d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? (2 * Math.PI) - d : d;
};

/**
 * Directions a Cone may point. On hex grids a Cone points between two neighbouring
 * directions, so its edges run along hex rows and it widens by one hex per step
 * (like the guide diagram). On square grids it points along one of the 8 neighbour directions.
 * @returns {{axes: number[], half: number}} axis angles (radians) and half-width angle
 */
export function coneAxes(G, origin) {
  const o = G.centerOf(origin);
  const dirs = G.neighbors(origin)
    .map(n => { const p = G.centerOf(n); return Math.atan2(p.y - o.y, p.x - o.x); })
    .sort((a, b) => a - b);
  if ( !G.hex ) return { axes: dirs, half: Math.PI / 4 };
  const axes = dirs.map((a, i) => {
    const b = dirs[(i + 1) % dirs.length] + (i === dirs.length - 1 ? 2 * Math.PI : 0);
    return (a + b) / 2;
  });
  return { axes, half: Math.PI / 6 };
}

/** The allowed direction closest to `angle`. */
export function snapAngle(axes, angle) {
  return axes.reduce((best, a) => (angleBetween(a, angle) < angleBetween(best, angle) ? a : best), axes[0]);
}

/**
 * Emanation: every cell within `size` steps of the caster, not including the caster's own cells.
 * @param {object[]} occupied  Cells the caster's token covers
 */
export function emanationCells(G, occupied, size) {
  return flood(G, occupied, size).filter(e => e.d >= 1).map(e => e.cell);
}

/** Burst: every cell within `size` steps of the chosen cell, including that cell. */
export function burstCells(G, center, size) {
  return flood(G, [center], size).map(e => e.cell);
}

/**
 * Line: `size` cells in a straight line from the caster towards `toward` (a pixel point),
 * following the hexes the line passes through. The caster's own cells aren't included.
 */
export function lineCells(G, occupied, toward, size) {
  const from = centroid(G, occupied);
  const angle = Math.atan2(toward.y - from.y, toward.x - from.x);
  const reach = (size + 0.5) * G.cellSize + (occupied.length > 1 ? G.cellSize * Math.sqrt(occupied.length) / 2 : 0);
  const far = { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach };
  const own = new Set(occupied.map(c => G.key(c)));
  const start = G.cellAt(from);
  const out = [];
  for ( const c of G.path(start, G.cellAt(far)) ) {
    if ( own.has(G.key(c)) ) continue;
    out.push(c);
    if ( out.length >= size ) break;
  }
  return out;
}

/**
 * Cone: cells within `size` steps of the caster whose direction from the caster lies within
 * the cone's angle around the axis nearest `toward`. The caster's own cells aren't included.
 */
export function coneCells(G, occupied, toward, size) {
  const from = centroid(G, occupied);
  const origin = G.cellAt(from);
  const { axes, half } = coneAxes(G, origin);
  const axis = snapAngle(axes, Math.atan2(toward.y - from.y, toward.x - from.x));
  const tolerance = half + (Math.PI / 180);
  return flood(G, occupied, size)
    .filter(e => e.d >= 1)
    .filter(e => {
      const p = G.centerOf(e.cell);
      return angleBetween(Math.atan2(p.y - from.y, p.x - from.x), axis) <= tolerance;
    })
    .map(e => e.cell);
}

/**
 * Cells for any area type.
 * @param {string} type        emanation | burst | line | cone
 * @param {object[]} occupied  Caster's cells (ignored for burst)
 * @param {{x:number,y:number}} cursor  Pixel point under the mouse
 */
export function areaCells(G, type, occupied, cursor, size) {
  switch ( type ) {
    case "emanation": return emanationCells(G, occupied, size);
    case "burst": return burstCells(G, G.cellAt(cursor), size);
    case "line": return lineCells(G, occupied, cursor, size);
    case "cone": return coneCells(G, occupied, cursor, size);
    default: return [];
  }
}
