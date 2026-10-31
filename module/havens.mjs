import { RUNEKIN } from "./config.mjs";
import { WorldMap } from "./worldmap.mjs";

/* -------------------------------------------- */
/*  Pure rules                                  */
/* -------------------------------------------- */

/** Security Level for a population (0 = overrun, below the level-1 threshold). */
export function securityFromPopulation(population) {
  let level = 0;
  for ( const t of RUNEKIN.securityThresholds ) if ( population >= t.min ) level = t.level;
  return level;
}

/** The population needed for the next Security Level, or null at the top. */
export function nextSecurityThreshold(population) {
  return RUNEKIN.securityThresholds.find(t => population < t.min) ?? null;
}

/**
 * A Safe Haven's population change for the month:
 *   (Security × Defense) + Growth − (total adjacent Danger × multiplier),
 *   where the multiplier is the number of Danger 12 hexes anywhere on the World Map (minimum 1).
 * Positive grows the population by that much, negative shrinks it. Unexplored hexes count as 0.
 * @param {(number|null)[]} neighbourLevels
 * @param {number} security
 * @param {number} defense
 * @param {number} growth   Monthly growth from finished Buildings
 */
export function havenMonth(neighbourLevels, security, defense, growth = 0, level12 = 0) {
  const known = neighbourLevels.filter(l => (l !== null) && (l !== undefined));
  const totalDanger = known.reduce((t, l) => t + l, 0);
  const multiplier = Math.max(1, level12);
  const protection = security * defense;
  const dangerLoss = totalDanger * multiplier;
  return { protection, growth, totalDanger, level12, multiplier, dangerLoss, change: protection + growth - dangerLoss };
}

/** Number of Danger 12 hexes on a whole Danger map. */
export function countLevel12(map) {
  return Object.values(map ?? {}).filter(l => Number(l) >= 12).length;
}

/* -------------------------------------------- */
/*  World-aware helpers                         */
/* -------------------------------------------- */

export const Havens = {

  /** All Safe Haven actors. */
  all() {
    return game.actors.filter(a => a.type === "haven");
  },

  /** Location and month-end inputs for one Safe Haven. */
  inputs(actor) {
    const cell = WorldMap.havenCell(actor);
    const neighbours = cell ? WorldMap.neighbours(cell) : [];
    const sys = actor.system;
    const month = havenMonth(neighbours.map(n => n.level), sys.security, sys.totalDefense, sys.buildingBonus.population,
      countLevel12(WorldMap.effectiveMap()));
    return { cell, placed: !!cell, neighbours, security: sys.security, defense: sys.totalDefense, ...month };
  },

  refreshSheets() {
    for ( const a of this.all() ) if ( a.sheet?.rendered ) a.sheet.render();
  }
};
