/**
 * Static rules data for the Runekin system, transcribed from the Runekin TTRPG Rulebook.
 */
export const RUNEKIN = {};

/** The four Attributes shared by Tamers and Runekin. */
RUNEKIN.attributes = {
  agility: "RUNEKIN.Attribute.agility",
  intellect: "RUNEKIN.Attribute.intellect",
  presence: "RUNEKIN.Attribute.presence",
  strength: "RUNEKIN.Attribute.strength"
};

/** Tamer skills, keyed to their governing Attribute. */
RUNEKIN.tamerSkills = {
  finesse: "agility", mobility: "agility", stealth: "agility", vehicles: "agility",
  alertness: "intellect", analysis: "intellect", crafting: "intellect", science: "intellect",
  expression: "presence", intimidation: "presence", resolve: "presence", sacrifice: "presence",
  athletics: "strength", brawling: "strength", endurance: "strength", heavyWeapons: "strength"
};

/** Runekin skills, keyed to their governing Attribute. */
RUNEKIN.runekinSkills = {
  evasion: "agility", pursuit: "agility", skirmish: "agility",
  awareness: "intellect", lore: "intellect", magic: "intellect",
  bond: "presence", menace: "presence", tenacity: "presence",
  break: "strength", guard: "strength", strike: "strength"
};

/**
 * Evolution stages in ascending order.
 * die: the die a Runekin in this stage rolls.
 * tenacity: successes needed on the Tenacity check when its Tamer is at 0 Health.
 */
RUNEKIN.stages = {
  baby:     { label: "RUNEKIN.Stage.baby",     order: 0, die: 4,  tenacity: 2, abilityLevels: [1] },
  rookie:   { label: "RUNEKIN.Stage.rookie",   order: 1, die: 6,  tenacity: 3, abilityLevels: [2, 3] },
  champion: { label: "RUNEKIN.Stage.champion", order: 2, die: 8,  tenacity: 4, abilityLevels: [4, 5, 6] },
  ultimate: { label: "RUNEKIN.Stage.ultimate", order: 3, die: 10, tenacity: 5, abilityLevels: [7, 8, 9] },
  mega:     { label: "RUNEKIN.Stage.mega",     order: 4, die: 12, tenacity: 6, abilityLevels: [10, 11, 12] }
};

/** Lowest face counted as a Success for each die size. */
RUNEKIN.successThreshold = { 4: 4, 6: 5, 8: 6, 10: 7, 12: 8 };

/** Tamers always roll this die. */
RUNEKIN.tamerDie = 6;

/** Tamer Archetypes and the Attribute bonuses they grant. */
RUNEKIN.archetypes = {
  harmonist:  { label: "RUNEKIN.Archetype.harmonist",  bonuses: { agility: 0, intellect: 1, presence: 2, strength: 1 } },
  medic:      { label: "RUNEKIN.Archetype.medic",      bonuses: { agility: 1, intellect: 2, presence: 1, strength: 0 } },
  scout:      { label: "RUNEKIN.Archetype.scout",      bonuses: { agility: 2, intellect: 1, presence: 1, strength: 0 } },
  strategist: { label: "RUNEKIN.Archetype.strategist", bonuses: { agility: 1, intellect: 2, presence: 0, strength: 1 } },
  vanguard:   { label: "RUNEKIN.Archetype.vanguard",   bonuses: { agility: 1, intellect: 0, presence: 1, strength: 2 } },
  warden:     { label: "RUNEKIN.Archetype.warden",     bonuses: { agility: 2, intellect: 1, presence: 1, strength: 0 } }
};

/** Damage types. Earth is not in the Health & Affinities list but is referenced by Conditions. */
RUNEKIN.damageTypes = {
  mundane: "RUNEKIN.Damage.mundane", acid: "RUNEKIN.Damage.acid", cold: "RUNEKIN.Damage.cold",
  dark: "RUNEKIN.Damage.dark", dragon: "RUNEKIN.Damage.dragon", earth: "RUNEKIN.Damage.earth",
  electric: "RUNEKIN.Damage.electric", fire: "RUNEKIN.Damage.fire", force: "RUNEKIN.Damage.force",
  light: "RUNEKIN.Damage.light", magic: "RUNEKIN.Damage.magic", nature: "RUNEKIN.Damage.nature",
  psychic: "RUNEKIN.Damage.psychic", thunder: "RUNEKIN.Damage.thunder"
};

/** Colour for areas of effect (and other highlights) of each damage type. */
RUNEKIN.damageColors = {
  mundane: "#9e9e9e",
  acid: "#9ccc33",
  cold: "#7fd8ff",
  dark: "#4a2a7a",
  dragon: "#e0a100",
  earth: "#8d6e63",
  electric: "#ffd000",
  fire: "#ff5722",
  force: "#3f51b5",
  light: "#f6e3a1",
  magic: "#e040fb",
  nature: "#43a047",
  psychic: "#f06292",
  thunder: "#1e88e5"
};

RUNEKIN.affinities = {
  normal: "RUNEKIN.Affinity.normal",
  resistant: "RUNEKIN.Affinity.resistant",
  weak: "RUNEKIN.Affinity.weak",
  immune: "RUNEKIN.Affinity.immune",
  absorbant: "RUNEKIN.Affinity.absorbant"
};

/** Test Values indexed by level band (1-3, 4-6, 7-9, 10-12). */
RUNEKIN.testValues = {
  easy: [1, 2, 3, 4],
  average: [2, 3, 4, 5],
  hard: [3, 4, 5, 6]
};

/** Team Test totals indexed by level band. */
RUNEKIN.teamTestValues = {
  easy: [5, 7, 9, 11],
  average: [7, 9, 11, 13],
  hard: [9, 11, 13, 15]
};

/** Condition Value by level band. */
RUNEKIN.conditionValues = [2, 4, 6, 8];

/** Highest stage available per level band. */
RUNEKIN.stageLimitByBand = ["rookie", "champion", "ultimate", "mega"];

/** Number of Blaze of Glory actions per level band. */
RUNEKIN.blazeOfGlory = [2, 3, 4, 5];

/** Safe Haven security levels: share of Health/Energy recovered on a Rest and share of Pressure lost. */
RUNEKIN.securityLevels = {
  1: { label: "RUNEKIN.Security.1", recover: 0.25, conditions: 1, pressureLoss: 0.25 },
  2: { label: "RUNEKIN.Security.2", recover: 0.50, conditions: 2, pressureLoss: 0.50 },
  3: { label: "RUNEKIN.Security.3", recover: 0.75, conditions: 3, pressureLoss: 0.75 },
  4: { label: "RUNEKIN.Security.4", recover: 1.00, conditions: Infinity, pressureLoss: 1.00 }
};

RUNEKIN.equipmentCategories = {
  weapon: "RUNEKIN.Equipment.weapon",
  armor: "RUNEKIN.Equipment.armor",
  accessory: "RUNEKIN.Equipment.accessory",
  consumable: "RUNEKIN.Equipment.consumable",
  energyCore: "RUNEKIN.Equipment.energyCore",
  rune: "RUNEKIN.Equipment.rune",
  misc: "RUNEKIN.Equipment.misc"
};

/** Plural headings for the Gear tab sections. */
RUNEKIN.equipmentSections = {
  weapon: "RUNEKIN.EquipmentPlural.weapon",
  armor: "RUNEKIN.EquipmentPlural.armor",
  accessory: "RUNEKIN.EquipmentPlural.accessory",
  consumable: "RUNEKIN.EquipmentPlural.consumable",
  rune: "RUNEKIN.EquipmentPlural.rune",
  misc: "RUNEKIN.EquipmentPlural.misc"
};

/**
 * What each gear type can do, which also decides which fields its item sheet shows.
 * equip: can be equipped · damage/range: deals damage · affinities: changes Affinities while equipped
 * bonuses: Attribute / Skill / Health / Energy / Move points while equipped · grant: gives an Ability while equipped
 * effects: one-use Health / Energy / buff effects · onActor: may be placed on a Tamer or Runekin
 * attack: has Base Damage and an attack Skill · etch: uses Etch · area: can have an area of effect
 */
RUNEKIN.gearRules = {
  weapon:     { equip: true,  damage: true,  range: true,  affinities: false, bonuses: false, grant: false, effects: false, onActor: true, attack: true, area: true },
  armor:      { equip: true,  damage: false, range: false, affinities: true,  bonuses: false, grant: false, effects: false, onActor: true },
  accessory:  { equip: true,  damage: false, range: false, affinities: false, bonuses: true,  grant: true,  effects: false, onActor: true },
  consumable: { equip: false, damage: true,  range: true,  affinities: false, bonuses: false, grant: false, effects: true,  onActor: true, area: true },
  rune:       { equip: true,  damage: false, range: false, affinities: true,  bonuses: true,  grant: false, effects: false, onActor: true, etch: true },
  energyCore: { equip: false, damage: false, range: false, affinities: false, bonuses: false, grant: false, effects: false, onActor: false },
  misc:       { equip: false, damage: false, range: false, affinities: false, bonuses: false, grant: false, effects: false, onActor: true }
};

/** Gear types each character can carry, in the order the Gear tab shows them. */
RUNEKIN.gearByActor = {
  tamer: ["weapon", "armor", "accessory", "consumable", "misc"],
  runekin: ["rune", "accessory", "consumable", "misc"]
};

RUNEKIN.abilityActivations = {
  passive: "RUNEKIN.Activation.passive",
  test: "RUNEKIN.Activation.test",
  energy: "RUNEKIN.Activation.energy"
};

RUNEKIN.abilityOwners = {
  tamer: "RUNEKIN.Actor.tamer",
  runekin: "RUNEKIN.Actor.runekin"
};

RUNEKIN.difficulties = {
  none: "RUNEKIN.Difficulty.none",
  easy: "RUNEKIN.Difficulty.easy",
  average: "RUNEKIN.Difficulty.average",
  hard: "RUNEKIN.Difficulty.hard",
  custom: "RUNEKIN.Difficulty.custom"
};

/** Exp needed to Level Up, and the maximum Level. */
RUNEKIN.expPerLevel = 12;
RUNEKIN.maxLevel = 12;

/** Helper: index into the level-band tables (0-3). */
RUNEKIN.levelBand = level => Math.clamp(Math.floor((Number(level || 1) - 1) / 3), 0, 3);

/**
 * Suggested Skill for a defender to oppose an attacker's Skill with.
 * The first entry the defender actually has is pre-selected; they can pick any Skill.
 */
RUNEKIN.defenseDefaults = {
  strike: ["guard", "evasion", "mobility"],
  break: ["guard", "endurance"],
  skirmish: ["evasion", "mobility"],
  pursuit: ["evasion", "mobility"],
  evasion: ["pursuit", "mobility"],
  magic: ["tenacity", "resolve"],
  intimidation: ["tenacity", "resolve"],
  menace: ["tenacity", "resolve"],
  bond: ["tenacity", "resolve"],
  brawling: ["brawling", "evasion"],
  athletics: ["athletics", "guard"],
  heavyWeapons: ["mobility", "evasion"],
  finesse: ["alertness", "awareness"],
  stealth: ["alertness", "awareness"],
  expression: ["resolve", "tenacity"],
  analysis: ["resolve", "tenacity"],
  _tamer: ["mobility"],
  _runekin: ["evasion"]
};

/* -------------------------------------------- */
/*  Calendar, World Map and Safe Havens         */
/* -------------------------------------------- */

/** Calendar shape: 12 months of 4 weeks of 7 days. */
RUNEKIN.calendar = {
  daysPerWeek: 7,
  weeksPerMonth: 4,
  monthsPerYear: 12,
  get daysPerMonth() { return this.daysPerWeek * this.weeksPerMonth; },
  get daysPerYear() { return this.daysPerMonth * this.monthsPerYear; },
  secondsPerDay: 86400,
  restHours: 8,
  defaultMonths: ["Thawing", "Bloom", "Greenrise", "Highsun", "Emberfall", "Harvest",
    "Dimming", "Frostfall", "Deepcold", "Longnight", "Stillwater", "Waking"]
};

/** Population needed for each Security Level (rulebook thresholds). Below level 1 a Safe Haven is overrun. */
RUNEKIN.securityThresholds = [
  { level: 1, min: 500 },
  { level: 2, min: 1000 },
  { level: 3, min: 10000 },
  { level: 4, min: 100000 }
];

/** Overlay colours for Danger Levels 0-12, green through to near-black red. */
/** Outline of a hex with a Safe Haven on it (always Danger 0). */
RUNEKIN.havenHexColor = "#f3d77a";

RUNEKIN.dangerColors = [
  "#2e9d4a", "#6dbf3c", "#a8cf33", "#d8d22e", "#f0bb2a", "#f29a26",
  "#ee7524", "#e65022", "#d63220", "#bb1f1f", "#951717", "#6e1111", "#460a0a"
];


/**
 * Auto-generated World Maps: share of hexes (percent) at Danger 0 / 1–4 / 5–9 / 10–11 per campaign
 * difficulty, and the Danger 12 rules (at most 4, each surrounded by Danger 11).
 */
RUNEKIN.dangerGen = {
  difficulties: {
    easy: { zero: 10, low: 60, mid: 30, high: 0 },
    medium: { zero: 10, low: 40, mid: 40, high: 10 },
    hard: { zero: 5, low: 20, mid: 50, high: 25 }
  },
  labels: { easy: "RUNEKIN.DangerGen.Easy", medium: "RUNEKIN.DangerGen.Medium", hard: "RUNEKIN.DangerGen.Hard" },
  defaultPeaks: { easy: 1, medium: 2, hard: 4 },
  maxPeaks: 4,
  ringSize: 6,
  peakSpacing: 4,
  smoothing: 3
};

/* -------------------------------------------- */
/*  Conditions and effects                      */
/* -------------------------------------------- */

/**
 * Rulebook Conditions. `types` are the damage types each is aligned with (a Fantastic Success on a
 * damaging Test can inflict one of these); `auto` marks the ones the system handles for you.
 * Shown on the Token HUD as status effects; each carries a CV and a duration in Turns.
 */
RUNEKIN.conditions = {
  blinded: { icon: "icons/svg/blind.svg", types: ["earth", "fire", "dark", "light", "magic"] },
  broken: { icon: "icons/svg/acid.svg", types: ["mundane", "acid", "earth", "force"], auto: true },
  burning: { icon: "icons/svg/fire.svg", types: ["dragon", "fire", "electric", "magic"], auto: true },
  charmed: { icon: "icons/svg/eye.svg", types: ["light", "magic", "nature", "psychic"], test: "presence" },
  deafened: { icon: "icons/svg/deaf.svg", types: ["mundane", "force", "magic", "thunder"] },
  disorientated: { icon: "icons/svg/daze.svg", types: ["electric", "light", "psychic", "thunder"], auto: true },
  exhausted: { icon: "icons/svg/sleep.svg", types: ["mundane", "acid", "cold", "force"], auto: true },
  exposed: { icon: "icons/svg/target.svg", types: ["acid", "fire", "force", "light"] },
  freezing: { icon: "icons/svg/frozen.svg", types: ["cold", "dark", "magic", "nature"], auto: true },
  hampered: { icon: "icons/svg/degen.svg", types: ["dark", "dragon", "electric", "psychic"], auto: true },
  held: { icon: "icons/svg/net.svg", types: ["mundane", "cold", "electric", "nature"], auto: true, test: "strength" },
  muted: { icon: "icons/svg/silenced.svg", types: ["dragon", "magic", "psychic", "thunder"] },
  poisoned: { icon: "icons/svg/poison.svg", types: ["acid", "dark", "nature", "psychic"], auto: true },
  scared: { icon: "icons/svg/terror.svg", types: ["acid", "dark", "dragon", "thunder"] },
  slowed: { icon: "icons/svg/paralysis.svg", types: ["mundane", "cold", "earth", "force"], auto: true },
  weakened: { icon: "icons/svg/downgrade.svg", types: ["electric", "fire", "earth", "nature"], auto: true }
};

/** Other statuses on the Token HUD (no CV). */
RUNEKIN.otherStatuses = {
  unconscious: { icon: "icons/svg/unconscious.svg" },
  dead: { icon: "icons/svg/skull.svg" }
};

/** Default number of Turns a Condition lasts (rulebook: usually one Turn). */
RUNEKIN.conditionTurns = 1;

/**
 * Effect keys offered when editing an Active Effect. "system.buffs.*" are added on top of
 * everything else; base values (e.g. an Attribute's value) can be changed directly too.
 */
RUNEKIN.effectKeys = () => {
  const L = k => game.i18n.localize(k);
  const keys = [];
  for ( const [k, label] of Object.entries(RUNEKIN.attributes) ) keys.push([`system.buffs.attributes.${k}`, `${L(label)} (${L("RUNEKIN.Effect.Key.bonus")})`]);
  const skills = { ...RUNEKIN.tamerSkills, ...RUNEKIN.runekinSkills };
  for ( const k of Object.keys(skills) ) keys.push([`system.buffs.skills.${k}`, `${L(`RUNEKIN.Skill.${k}`)} (${L("RUNEKIN.Effect.Key.bonus")})`]);
  for ( const k of ["health", "energy", "movement", "dice", "successes", "damage", "cv"] ) {
    keys.push([`system.buffs.${k}`, L(`RUNEKIN.Effect.Key.${k}`)]);
  }
  return keys;
};

/** Project categories (rulebook) and suggested Project Points. */
RUNEKIN.projectCategories = {
  construction: "RUNEKIN.Project.Category.construction",
  research: "RUNEKIN.Project.Category.research",
  training: "RUNEKIN.Project.Category.training"
};
