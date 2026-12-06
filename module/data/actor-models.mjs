import { RUNEKIN } from "../config.mjs";

const { NumberField, StringField, SchemaField, HTMLField, ArrayField } = foundry.data.fields;

/* -------------------------------------------- */
/*  Field helpers                               */
/* -------------------------------------------- */

const int = (initial = 0, opts = {}) => new NumberField({ required: true, nullable: false, integer: true, min: 0, initial, ...opts });

function attributesField() {
  return new SchemaField(Object.fromEntries(Object.keys(RUNEKIN.attributes).map(k =>
    [k, new SchemaField({ value: int(1) })])));
}

function skillsField(skillMap) {
  return new SchemaField(Object.fromEntries(Object.keys(skillMap).map(k =>
    [k, new SchemaField({ value: int(0) })])));
}

export function affinitiesField() {
  return new SchemaField(Object.fromEntries(Object.keys(RUNEKIN.damageTypes).map(k =>
    [k, new StringField({ required: true, blank: false, initial: "normal", choices: RUNEKIN.affinities })])));
}

/**
 * Combine several affinity values for one damage type into a single result.
 * Absorbant beats Immune; Resistant and Weak from different sources cancel out.
 */
export function resolveAffinity(values) {
  const v = values.filter(a => a && a !== "normal");
  if ( v.includes("absorbant") ) return "absorbant";
  if ( v.includes("immune") ) return "immune";
  const res = v.includes("resistant");
  const weak = v.includes("weak");
  if ( res && weak ) return "normal";
  if ( res ) return "resistant";
  if ( weak ) return "weak";
  return "normal";
}

/* -------------------------------------------- */
/*  Shared base                                 */
/* -------------------------------------------- */

class RunekinActorBase extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      level: int(1, { min: 1, max: RUNEKIN.maxLevel }),
      attributes: attributesField(),
      health: new SchemaField({ value: int(5) }),
      energy: new SchemaField({ value: int(5) }),
      hype: new SchemaField({ value: int(0) }),
      affinities: affinitiesField(),
      biography: new HTMLField()
    };
  }

  /** Map of skill key → attribute key for this actor type. */
  static get skillMap() { return {}; }

  /** Die this actor rolls for Tests. */
  get die() { return RUNEKIN.tamerDie; }

  /** Lowest face that counts as a Success. */
  get threshold() { return RUNEKIN.successThreshold[this.die]; }

  /** Level used for derived values. Runekin may inherit from their Tamer. */
  get effectiveLevel() { return this.level; }

  /**
   * Bonuses from Active Effects. Effects change these (e.g. "system.buffs.attributes.strength"
   * +1), and they are added on top of everything else when derived values are worked out.
   */
  prepareBaseData() {
    super.prepareBaseData?.();
    this.buffs = {
      attributes: Object.fromEntries(Object.keys(this.attributes).map(k => [k, 0])),
      skills: Object.fromEntries(Object.keys(this.constructor.skillMap).map(k => [k, 0])),
      health: 0, energy: 0, movement: 0, dice: 0, successes: 0, damage: 0, cv: 0
    };
  }

  /** Active Conditions on this creature: { id: { cv, turns, effect } }. */
  _collectConditions() {
    const out = {};
    const actor = this.parent;
    const effects = typeof actor.allApplicableEffects === "function" ? [...actor.allApplicableEffects()] : [...(actor.effects ?? [])];
    for ( const e of effects ) {
      if ( e.disabled || e.isSuppressed ) continue;
      for ( const id of e.statuses ?? [] ) {
        if ( !(id in RUNEKIN.conditions) ) continue;
        const cv = Number(e.getFlag?.("runekin", "cv") ?? e.flags?.runekin?.cv) || 0;
        if ( !out[id] || (cv > out[id].cv) ) {
          out[id] = { cv, turns: Number(e.flags?.runekin?.turns) || 0, effect: e };
        }
      }
    }
    return out;
  }

  /** Attribute bonuses applied on top of the stored values (archetype, form...). */
  _attributeBonuses() { return {}; }

  /** Skill bonuses applied on top of the stored values (form...). */
  _skillBonuses() { return {}; }

  /** Extra Movement. */
  _movementBonus() { return 0; }

  /** Extra maximum Health and Energy (Form). */
  _healthBonus() { return 0; }
  _energyBonus() { return 0; }

  /** Sum of bonuses from equipped Accessories and Runes. */
  _gearBonuses() {
    const total = { attributes: {}, skills: {}, health: 0, energy: 0, movement: 0 };
    for ( const item of this.parent.items ) {
      if ( (item.type !== "equipment") || !item.system.active || !item.system.rules.bonuses ) continue;
      const b = item.system.bonuses;
      for ( const [k, v] of Object.entries(b.attributes) ) total.attributes[k] = (total.attributes[k] ?? 0) + v;
      for ( const [k, v] of Object.entries(b.skills) ) total.skills[k] = (total.skills[k] ?? 0) + v;
      total.health += b.health;
      total.energy += b.energy;
      total.movement += b.movement;
    }
    return total;
  }

  /**
   * Affinity layers, lowest priority first. A higher layer that sets anything other
   * than Normal overrides everything below it: Base < Form < Gear.
   * @returns {{source: string, label: string, values: object[]}[]}
   */
  _affinityLayers() {
    return [
      { source: "base", values: [this.affinities] },
      { source: "gear", values: this.parent.items
        .filter(i => (i.type === "equipment") && i.system.active && i.system.rules.affinities)
        .map(i => i.system.affinities) }
    ];
  }

  prepareDerivedData() {
    const lvl = this.effectiveLevel;
    this.band = RUNEKIN.levelBand(lvl);
    const skillMap = this.constructor.skillMap;

    // Attributes
    const gear = this._gearBonuses();
    const buffs = this.buffs ?? { attributes: {}, skills: {}, health: 0, energy: 0, movement: 0, cv: 0 };
    const attrBonus = { ...this._attributeBonuses() };
    for ( const [k, v] of Object.entries(gear.attributes) ) attrBonus[k] = (attrBonus[k] ?? 0) + v;
    for ( const [k, v] of Object.entries(buffs.attributes) ) attrBonus[k] = (attrBonus[k] ?? 0) + (Number(v) || 0);
    for ( const [k, a] of Object.entries(this.attributes) ) {
      a.bonus = attrBonus[k] ?? 0;
      a.total = a.value + a.bonus;
    }
    const A = k => this.attributes[k].total;

    // Skills and skill-point budgets (budget ignores temporary form bonuses)
    const skillBonus = { ...this._skillBonuses() };
    for ( const [k, v] of Object.entries(gear.skills) ) {
      if ( k in this.skills ) skillBonus[k] = (skillBonus[k] ?? 0) + v;
    }
    for ( const [k, v] of Object.entries(buffs.skills) ) {
      if ( k in this.skills ) skillBonus[k] = (skillBonus[k] ?? 0) + (Number(v) || 0);
    }
    this.skillPoints = {};
    for ( const k of Object.keys(this.attributes) ) {
      this.skillPoints[k] = { used: 0, allowed: this.attributes[k].value + (this._archetypeBonus?.(k) ?? 0) };
    }
    for ( const [k, s] of Object.entries(this.skills) ) {
      const attr = skillMap[k];
      s.attribute = attr;
      s.bonus = skillBonus[k] ?? 0;
      s.total = s.value + s.bonus;
      s.pool = A(attr) + s.total;
      this.skillPoints[attr].used += s.value;
    }

    for ( const sp of Object.values(this.skillPoints) ) {
      sp.over = sp.used > sp.allowed;
      sp.excess = Math.max(0, sp.used - sp.allowed);
    }

    // Resources
    this.health.max = Math.max(0, A("strength") + A("presence") + lvl + gear.health + this._healthBonus() + (Number(buffs.health) || 0));
    this.energy.max = Math.max(0, A("intellect") + A("presence") + lvl + gear.energy + this._energyBonus() + (Number(buffs.energy) || 0));
    this.hype.max = lvl + 2;
    this.hype.spendLimit = Math.ceil(lvl / 2);
    this.movement = A("strength") + A("agility") + this._movementBonus() + gear.movement + (Number(buffs.movement) || 0);
    // CV of Conditions this creature inflicts (by Level, plus effects).
    this.conditionValue = Math.max(0, RUNEKIN.conditionValues[this.band] + (Number(buffs.cv) || 0));

    // Conditions on this creature. Slowed: Move − CV. Exhausted: Move halved.
    this.conditions = this._collectConditions();
    if ( this.conditions.slowed ) this.movement -= this.conditions.slowed.cv;
    if ( this.conditions.exhausted ) this.movement = Math.floor(this.movement / 2);
    this.movement = Math.max(0, this.movement);
    this.unconscious = this.health.value <= 0;

    // Affinities: take the highest layer that changes each damage type.
    const layers = this._affinityLayers();
    this.resolvedAffinities = {};
    this.affinitySources = {};
    for ( const t of Object.keys(RUNEKIN.damageTypes) ) {
      let value = "normal";
      let source = "base";
      for ( let i = layers.length - 1; i >= 0; i-- ) {
        const v = resolveAffinity(layers[i].values.map(a => a?.[t]));
        if ( v !== "normal" ) { value = v; source = layers[i].source; break; }
      }
      this.resolvedAffinities[t] = value;
      this.affinitySources[t] = source;
    }
  }

  /** Clamp resources so they never exceed their maximums. */
  async _preUpdate(changes, options, user) {
    const allowed = await super._preUpdate(changes, options, user);
    if ( allowed === false ) return false;
    for ( const r of ["health", "energy", "hype"] ) {
      const path = `system.${r}.value`;
      const v = foundry.utils.getProperty(changes, path);
      if ( v === undefined ) continue;
      foundry.utils.setProperty(changes, path, Math.clamp(Number(v) || 0, 0, this[r].max ?? Infinity));
    }
  }
}

/* -------------------------------------------- */
/*  Tamer                                       */
/* -------------------------------------------- */

export class TamerData extends RunekinActorBase {
  static LOCALIZATION_PREFIXES = ["RUNEKIN.Tamer"];

  static defineSchema() {
    return {
      ...super.defineSchema(),
      exp: int(0),
      coins: int(200),
      skills: skillsField(RUNEKIN.tamerSkills)
    };
  }

  static get skillMap() { return RUNEKIN.tamerSkills; }

  /** The equipped Archetype item, if any. */
  get archetype() {
    return this.parent.items.find(i => i.type === "archetype" && i.system.equipped) ?? null;
  }

  _archetypeBonus(attr) {
    return this.archetype?.system.attributeBonuses[attr] ?? 0;
  }

  _attributeBonuses() {
    return Object.fromEntries(Object.keys(RUNEKIN.attributes).map(k => [k, this._archetypeBonus(k)]));
  }

  _skillBonuses() {
    return { ...(this.archetype?.system.skillBonuses ?? {}) };
  }

  /** Runekin partners whose Tamer link points at this actor. */
  get partners() {
    return game.actors?.filter(a => a.type === "runekin" && a.system.tamer === this.parent.uuid) ?? [];
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    this.canLevelUp = this.exp >= RUNEKIN.expPerLevel && this.level < RUNEKIN.maxLevel;
  }
}

/* -------------------------------------------- */
/*  Runekin                                     */
/* -------------------------------------------- */

export class RunekinData extends RunekinActorBase {
  static LOCALIZATION_PREFIXES = ["RUNEKIN.Runekin"];

  static defineSchema() {
    return {
      ...super.defineSchema(),
      tamer: new StringField({ required: true, blank: true, initial: "" }),
      activeForm: new StringField({ required: true, blank: true, initial: "" }),
      /** Forms this Runekin evolved through to reach its current Form, lowest Stage first. */
      evolutionChain: new ArrayField(new StringField({ required: true, blank: false })),
      skills: skillsField(RUNEKIN.runekinSkills)
    };
  }

  static get skillMap() { return RUNEKIN.runekinSkills; }

  /** v0.3.3: the Runekin "Intimidation" skill was renamed "Menace". */
  static migrateData(source) {
    const old = source.skills?.intimidation;
    if ( old && !("menace" in source.skills) ) source.skills.menace = old;
    if ( source.skills ) delete source.skills.intimidation;
    return super.migrateData(source);
  }

  /** The linked Tamer actor, if any. */
  get tamerActor() {
    if ( !this.tamer ) return null;
    try { return fromUuidSync(this.tamer) ?? null; } catch { return null; }
  }

  get effectiveLevel() {
    return this.tamerActor?.system.level ?? this.level;
  }

  /** The currently adopted Form item. */
  get form() {
    return this.parent.items.get(this.activeForm) ?? null;
  }

  /**
   * The current evolution line: earlier Forms this Runekin evolved through (each a lower
   * Stage than the current Form, oldest first), followed by the current Form.
   */
  get lineage() {
    const form = this.form;
    if ( !form ) return [];
    const earlier = this.evolutionChain
      .map(id => this.parent.items.get(id))
      .filter(f => f?.type === "form" && f.system.order < form.system.order)
      .sort((a, b) => a.system.order - b.system.order);
    // One Form per Stage: keep the latest entry for each Stage.
    const byStage = new Map(earlier.map(f => [f.system.stage, f]));
    return [...byStage.values(), form];
  }

  get stage() {
    return this.form?.system.stage ?? "baby";
  }

  get die() {
    return RUNEKIN.stages[this.stage]?.die ?? 4;
  }

  _attributeBonuses() { return this.form?.system.attributeBonuses ?? {}; }

  _skillBonuses() {
    const b = this.form?.system.skillBonuses ?? {};
    return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value ?? v]));
  }

  _movementBonus() { return this.form?.system.movementBonus ?? 0; }
  _healthBonus() { return this.form?.system.healthBonus ?? 0; }
  _energyBonus() { return this.form?.system.energyBonus ?? 0; }

  _affinityLayers() {
    const [base, gear] = super._affinityLayers();
    const form = { source: "form", values: this.form ? [this.form.system.affinities] : [] };
    return [base, form, gear];
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    this.stageLabel = RUNEKIN.stages[this.stage].label;
    this.stageLimit = RUNEKIN.stageLimitByBand[this.band];
    this.tenacityNeeded = RUNEKIN.stages[this.stage].tenacity;
  }

  /** When reduced to 0 Health, revert to a known Baby form. */
  async _preUpdate(changes, options, user) {
    const allowed = await super._preUpdate(changes, options, user);
    if ( allowed === false ) return false;
    const hp = foundry.utils.getProperty(changes, "system.health.value");
    if ( (hp === undefined) || (hp > 0) || (this.stage === "baby") ) return;
    const baby = this.parent.items.find(i => i.type === "form" && i.system.stage === "baby");
    foundry.utils.setProperty(changes, "system.activeForm", baby?.id ?? "");
    foundry.utils.setProperty(changes, "system.evolutionChain", []);
    // Let the update hook announce the reversion (chat, sound, animation).
    if ( baby && (baby.id !== this.activeForm) ) options.runekinRevert = baby.id;
  }
}

/* -------------------------------------------- */
/*  Safe Haven                                  */
/* -------------------------------------------- */

/**
 * A Safe Haven: a settlement on the World Map. Its Security Level comes from its
 * population (rulebook thresholds) plus finished Buildings; a newly founded Haven
 * counts as Security Level 1 until a full month has passed.
 */
export class HavenData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      population: int(1000),
      defense: int(0),
      leader: new StringField({ required: true, blank: true, initial: "" }),
      /** Month index until which this Haven counts as newly founded (Security 1). -1 = not new. */
      newUntil: new NumberField({ required: true, nullable: false, integer: true, initial: -1 }),
      description: new HTMLField(),
      notes: new HTMLField()
    };
  }

  prepareDerivedData() {
    const items = this.parent.items.filter(i => (i.type === "building") && i.system.built);
    this.buildingBonus = items.reduce((t, i) => ({
      defense: t.defense + i.system.defense,
      population: t.population + i.system.population
    }), { defense: 0, population: 0 });

    let base = 0;
    for ( const t of RUNEKIN.securityThresholds ) if ( this.population >= t.min ) base = t.level;
    this.populationSecurity = base;
    this.overrun = base === 0;
    let currentMonth = null;
    try { currentMonth = game.runekin?.Calendar?.now.monthIndex ?? null; } catch { currentMonth = null; }
    this.isNew = (currentMonth !== null) && (this.newUntil > currentMonth);
    this.security = this.isNew ? 1 : (this.overrun ? 0 : Math.clamp(base, 1, 4));
    this.totalDefense = Math.max(this.security, this.defense) + this.buildingBonus.defense;
    this.nextThreshold = RUNEKIN.securityThresholds.find(t => this.population < t.min) ?? null;
  }
}

/* -------------------------------------------- */

/** A Party: the players' Tamers (with their Runekin), shared coins, shared inventory and Projects. */
export class PartyData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      /** UUIDs of member Tamers (or Runekin without a Tamer). */
      members: new ArrayField(new StringField({ required: true, blank: false })),
      coins: int(0),
      description: new HTMLField()
    };
  }

  /** Member actors that still exist. */
  get memberActors() {
    return this.members.map(u => fromUuidSync(u)).filter(a => a && ["tamer", "runekin"].includes(a.type));
  }

  /** Every Tamer and Runekin in the party (Tamers' partners included). */
  get characters() {
    const out = [];
    for ( const a of this.memberActors ) {
      out.push(a);
      if ( a.type === "tamer" ) for ( const p of a.system.partners ?? [] ) if ( !out.includes(p) ) out.push(p);
    }
    return out;
  }
}
