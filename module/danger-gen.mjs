import { RUNEKIN } from "./config.mjs";

/**
 * Auto-populate a World Map with Danger Levels.
 *
 *  - Hexes are split between Danger 0, 1–4, 5–9 and 10–11 by the campaign difficulty's percentages
 *    (RUNEKIN.dangerGen.difficulties), as exactly as whole hexes allow.
 *  - "Clustered" maps rank hexes by a smoothed random field, so danger forms regions
 *    (safe valleys, dangerous wilds) instead of noise; the percentages are still exact.
 *  - Up to 4 Danger 12 hexes (counting any already on the map) are placed afterwards, each fully
 *    surrounded by Danger 11 hexes, away from map edges, Safe Havens and each other.
 * Pure: everything it needs is passed in, so it can be tested outside Foundry.
 */

const BANDS = [
  { key: "zero", min: 0, max: 0 },
  { key: "low", min: 1, max: 4 },
  { key: "mid", min: 5, max: 9 },
  { key: "high", min: 10, max: 11 }
];

/** Split n hexes by percentages, rounding so the counts add up to n (largest remainder). */
export function bandCounts(n, percents) {
  const total = BANDS.reduce((t, b) => t + (percents[b.key] ?? 0), 0) || 1;
  const raw = BANDS.map(b => (n * (percents[b.key] ?? 0)) / total);
  const counts = raw.map(Math.floor);
  let left = n - counts.reduce((t, c) => t + c, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]);
  for ( const [, i] of order ) {
    if ( left <= 0 ) break;
    counts[i]++;
    left--;
  }
  return Object.fromEntries(BANDS.map((b, i) => [b.key, counts[i]]));
}

/**
 * @param {object} o
 * @param {string[]} o.cells                    Keys of the hexes to fill
 * @param {(key:string) => string[]} o.neighbourKeys
 * @param {string} o.difficulty                 easy | medium | hard
 * @param {number} [o.peaks=0]                  Danger 12 hexes wanted (capped so the map has at most 4)
 * @param {boolean} [o.clustered=true]
 * @param {Record<string, number>} [o.fixed]    Existing levels to keep (not regenerated)
 * @param {Set<string>} [o.blocked]             Safe Haven hexes: never filled, never part of a Danger 12 ring
 * @param {() => number} [o.rng=Math.random]
 * @returns {{map: Record<string, number>, peaks: string[], counts: object, wantedPeaks: number}}
 */
export function generateDanger({ cells, neighbourKeys, difficulty, peaks = 0, clustered = true,
  fixed = {}, blocked = new Set(), rng = Math.random }) {
  const cfg = RUNEKIN.dangerGen;
  const percents = cfg.difficulties[difficulty] ?? cfg.difficulties.medium;
  const all = new Set(cells);
  const todo = cells.filter(k => !blocked.has(k) && (fixed[k] === undefined));

  // A random field; smoothed over neighbours when clustered.
  let field = new Map(cells.map(k => [k, rng()]));
  if ( clustered ) {
    for ( let pass = 0; pass < cfg.smoothing; pass++ ) {
      const next = new Map();
      for ( const k of cells ) {
        const ns = neighbourKeys(k).filter(n => field.has(n));
        const sum = ns.reduce((t, n) => t + field.get(n), field.get(k));
        next.set(k, sum / (ns.length + 1));
      }
      field = next;
    }
  }

  // Rank the hexes to fill: lowest → Danger 0, highest → Danger 10–11.
  const ranked = [...todo].sort((a, b) => (field.get(a) - field.get(b)) || (a < b ? -1 : 1));
  const counts = bandCounts(ranked.length, percents);
  const map = { ...fixed };
  let idx = 0;
  for ( const band of BANDS ) {
    const n = counts[band.key];
    const span = band.max - band.min + 1;
    for ( let r = 0; r < n; r++, idx++ ) {
      map[ranked[idx]] = band.min + Math.min(span - 1, Math.floor((r / n) * span));
    }
  }

  // Danger 12 peaks, each ringed by Danger 11.
  const existing12 = Object.values(fixed).filter(l => l >= 12).length;
  const wantedPeaks = Math.max(0, Math.min(Math.floor(peaks), cfg.maxPeaks - existing12));
  const placed = [];
  const near = new Set();   // hexes within the spacing radius of a placed peak
  const fillable = new Set(todo);
  const candidates = [...todo].sort((a, b) => field.get(b) - field.get(a));
  for ( const k of candidates ) {
    if ( placed.length >= wantedPeaks ) break;
    if ( near.has(k) ) continue;
    const ring = neighbourKeys(k);
    // Fully surrounded on the map, by hexes we're filling (not Safe Havens, kept or edge hexes).
    if ( (ring.length < cfg.ringSize) || ring.some(n => !all.has(n) || !fillable.has(n)) ) continue;
    placed.push(k);
    map[k] = 12;
    for ( const n of ring ) map[n] = 11;
    // Keep later peaks well apart (spacing in hex steps).
    let frontier = [k];
    near.add(k);
    for ( let step = 0; step < cfg.peakSpacing; step++ ) {
      const nextF = [];
      for ( const f of frontier ) for ( const n of neighbourKeys(f) ) if ( !near.has(n) ) { near.add(n); nextF.push(n); }
      frontier = nextF;
    }
  }
  return { map, peaks: placed, counts, wantedPeaks };
}
