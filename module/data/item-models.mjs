import { RUNEKIN } from "../config.mjs";
import { affinitiesField } from "./actor-models.mjs";

const { NumberField, StringField, SchemaField, HTMLField, BooleanField, ArrayField } = foundry.data.fields;

const int = (initial = 0, opts = {}) => new NumberField({ required: true, nullable: false, integer: true, initial, ...opts });

const labels = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v.label ?? v]));

/** Skills of both actor types, for selects on abilities. */
const allSkills = () => ({ ...RUNEKIN.tamerSkills, ...RUNEKIN.runekinSkills });

/** Area of effect: shape and size in hexes (radius for Emanation/Burst, length for Line/Cone). */
const areaField = () => new SchemaField({
  type: new StringField({ required: true, blank: false, initial: "none", choices: () => Object.fromEntries(
    ["none", "emanation", "burst", "line", "cone"].map(k => [k, `RUNEKIN.Area.Type.${k}`])) }),
  size: int(1, { min: 1, max: 20 })
});

/** Skill key → its localization label, for StringField choices. */
const labelsFor = skillMap => Object.fromEntries(Object.keys(skillMap).map(k => [k, `RUNEKIN.Skill.${k}`]));

/* -------------------------------------------- */

/** An evolutionary Form a Runekin can adopt. */
export class RunekinFormData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      stage: new StringField({ required: true, blank: false, initial: "rookie", choices: () => labels(RUNEKIN.stages) }),
      energyCost: int(0, { min: 0 }),
      /** How many hexes across the Runekin's token is in this Form. */
      size: int(1, { min: 1, max: 10 }),
      /** Optional token art; when blank the Form's own image is used. */
      tokenImg: new StringField({ required: true, blank: true, initial: "" }),
      /** Optional sound for changing into this Form; when blank the world default is used. */
      sound: new StringField({ required: true, blank: true, initial: "" }),
      movementBonus: int(0),
      healthBonus: int(0),
      energyBonus: int(0),
      /** The Form's passive Ability, shown on the Runekin sheet and sent to chat from there. */
      passive: new SchemaField({
        name: new StringField({ required: true, blank: true, initial: "" }),
        description: new HTMLField()
      }),
      attributeBonuses: new SchemaField(Object.fromEntries(Object.keys(RUNEKIN.attributes).map(k => [k, int(0)]))),
      skillBonuses: new SchemaField(Object.fromEntries(Object.keys(RUNEKIN.runekinSkills).map(k => [k, int(0)]))),
      affinities: affinitiesField(),
      abilities: new ArrayField(new SchemaField({
        level: int(1, { min: 1, max: RUNEKIN.maxLevel }),
        uuid: new StringField({ required: true, blank: false })
      })),
      description: new HTMLField()
    };
  }

  /** v0.3.3: the Runekin "Intimidation" skill was renamed "Menace". */
  static migrateData(source) {
    const b = source.skillBonuses;
    if ( b && ("intimidation" in b) ) {
      if ( !("menace" in b) ) b.menace = b.intimidation;
      delete b.intimidation;
    }
    return super.migrateData(source);
  }

  /** Levels at which this Form's Stage grants an Ability. */
  get abilityLevels() { return RUNEKIN.stages[this.stage]?.abilityLevels ?? []; }

  /** Ability slots for this Stage, each with the Ability assigned to it (if any). */
  get slots() {
    return this.abilityLevels.map(level => ({ level, uuid: this.abilities.find(a => a.level === level)?.uuid ?? null }));
  }

  get die() { return RUNEKIN.stages[this.stage]?.die ?? 4; }
  get order() { return RUNEKIN.stages[this.stage]?.order ?? 0; }
}

/* -------------------------------------------- */

/** An Ability from an Archetype or a Form. */
export class AbilityData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      user: new StringField({ required: true, blank: false, initial: "tamer", choices: RUNEKIN.abilityOwners }),
      activation: new StringField({ required: true, blank: false, initial: "test", choices: RUNEKIN.abilityActivations }),
      skill: new StringField({ required: true, blank: true, initial: "" }),
      energyCost: int(0, { min: 0 }),
      range: int(0, { min: 0 }),
      damageType: new StringField({ required: true, blank: true, initial: "", choices: { "": "", ...RUNEKIN.damageTypes } }),
      dealsDamage: new BooleanField({ initial: false }),
      area: areaField(),
      source: new StringField({ required: true, blank: true, initial: "" }),
      levelRequired: int(1, { min: 1, max: RUNEKIN.maxLevel }),
      description: new HTMLField()
    };
  }

  /** v0.3.3: Runekin Abilities that used "Intimidation" now use "Menace". */
  static migrateData(source) {
    if ( (source.user === "runekin") && (source.skill === "intimidation") ) source.skill = "menace";
    return super.migrateData(source);
  }

  get skillAttribute() { return allSkills()[this.skill] ?? null; }
}

/* -------------------------------------------- */

/** Weapons, armor, accessories, consumables and other gear. */
export class EquipmentData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      category: new StringField({ required: true, blank: false, initial: "weapon", choices: RUNEKIN.equipmentCategories }),
      mark: int(1, { min: 1, max: 4 }),
      price: int(0, { min: 0 }),
      quantity: int(1, { min: 0 }),
      equipped: new BooleanField({ initial: false }),
      damageType: new StringField({ required: true, blank: true, initial: "", choices: { "": "", ...RUNEKIN.damageTypes } }),
      range: int(0, { min: 0 }),
      /** Weapons: damage dealt on a hit before the test's Successes are added. */
      baseDamage: int(0, { min: 0 }),
      /** Weapons: the Tamer Skill used to attack with it. */
      skill: new StringField({ required: true, blank: false, initial: "brawling", choices: () => labelsFor(RUNEKIN.tamerSkills) }),
      /** Weapons and Consumables: an area of effect placed on the Scene when used. */
      area: areaField(),
      /** Runes: how much Etch the Rune uses. */
      etch: int(0, { min: 0 }),
      affinities: affinitiesField(),
      /** Accessories and Runes: points added while equipped (can be negative). */
      bonuses: new SchemaField({
        attributes: new SchemaField(Object.fromEntries(Object.keys(RUNEKIN.attributes).map(k => [k, int(0)]))),
        skills: new SchemaField(Object.fromEntries(Object.keys(allSkills()).map(k => [k, int(0)]))),
        health: int(0),
        energy: int(0),
        movement: int(0)
      }),
      /** Accessories: an Ability (by UUID) the wearer gains while it is equipped. */
      grantAbility: new StringField({ required: true, blank: true, initial: "" }),
      /** Consumables: what using one does. */
      effects: new SchemaField({
        damage: int(0, { min: 0 }),
        heal: int(0, { min: 0 }),
        energy: int(0, { min: 0 }),
        buff: new StringField({ required: true, blank: true, initial: "" })
      }),
      description: new HTMLField()
    };
  }

  /**
   * v0.3.3: Intimidation used to be one shared bonus for both characters. Runes (Runekin
   * only) move it to Menace; Accessories copy it to Menace so it still applies to both.
   */
  static migrateData(source) {
    const sk = source.bonuses?.skills;
    // Only data saved before Menace existed lacks the key, so this runs once per item.
    if ( sk && ("intimidation" in sk) && !("menace" in sk) ) {
      sk.menace = sk.intimidation;
      if ( source.category === "rune" ) sk.intimidation = 0;
    }
    return super.migrateData(source);
  }

  get rules() { return RUNEKIN.gearRules[this.category] ?? RUNEKIN.gearRules.misc; }

  /** Is this item currently giving its equipped benefits? */
  get active() { return this.rules.equip && this.equipped; }
}

/* -------------------------------------------- */

/**
 * A Tamer Archetype (class). Equip one on a Tamer to apply its bonuses; Abilities listed
 * here are granted automatically once the Tamer reaches the listed Level.
 */
export class ArchetypeData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      identifier: new StringField({ required: true, blank: true, initial: "" }),
      equipped: new BooleanField({ initial: false }),
      attributeBonuses: new SchemaField(Object.fromEntries(Object.keys(RUNEKIN.attributes).map(k => [k, int(0)]))),
      skillBonuses: new SchemaField(Object.fromEntries(Object.keys(RUNEKIN.tamerSkills).map(k => [k, int(0)]))),
      abilities: new ArrayField(new SchemaField({
        level: int(1, { min: 1, max: RUNEKIN.maxLevel }),
        uuid: new StringField({ required: true, blank: false })
      })),
      description: new HTMLField()
    };
  }
}

/* -------------------------------------------- */

/** Effects an Encounter can unleash when Pressure reaches a threshold. */
export const ENCOUNTER_EFFECTS = ["reinforcements", "ability", "restore", "area", "evolve", "note"];

/**
 * An Encounter: attached to a Scene, it lists Pressure thresholds and what the GM may
 * unleash when each is reached. Lives in the Items directory, never on a character.
 */
export class EncounterData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const effect = () => new SchemaField({
      type: new StringField({ required: true, blank: false, initial: "note",
        choices: () => Object.fromEntries(ENCOUNTER_EFFECTS.map(k => [k, `RUNEKIN.Encounter.Effect.${k}`])) }),
      targets: new StringField({ required: true, blank: false, initial: "enemies",
        choices: { enemies: "RUNEKIN.Encounter.Targets.enemies", selected: "RUNEKIN.Encounter.Targets.selected" } }),
      actorUuid: new StringField({ required: true, blank: true, initial: "" }),
      count: int(1, { min: 1, max: 20 }),
      abilityUuid: new StringField({ required: true, blank: true, initial: "" }),
      health: int(0, { min: 0 }),
      energy: int(0, { min: 0 }),
      areaType: new StringField({ required: true, blank: false, initial: "burst",
        choices: () => Object.fromEntries(["burst", "emanation", "line", "cone"].map(k => [k, `RUNEKIN.Area.Type.${k}`])) }),
      areaSize: int(2, { min: 1, max: 20 }),
      damageType: new StringField({ required: true, blank: true, initial: "", choices: { "": "", ...RUNEKIN.damageTypes } }),
      damage: int(0, { min: 0 }),
      text: new StringField({ required: true, blank: true, initial: "" })
    });
    return {
      thresholds: new ArrayField(new SchemaField({
        id: new StringField({ required: true, blank: false, initial: () => foundry.utils.randomID() }),
        pressure: int(3, { min: 1, max: 99 }),
        name: new StringField({ required: true, blank: true, initial: "" }),
        description: new StringField({ required: true, blank: true, initial: "" }),
        effects: new ArrayField(effect())
      })),
      description: new HTMLField()
    };
  }

  /** Thresholds lowest first. */
  get sortedThresholds() {
    return [...this.thresholds].sort((a, b) => a.pressure - b.pressure);
  }
}

/* -------------------------------------------- */

/** A Building in a Safe Haven. Its bonuses count once it's finished (progress ≥ cost). */
export class BuildingData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      cost: int(0, { min: 0 }),
      progress: int(0, { min: 0 }),
      defense: int(0),
      population: int(0),
      requiresSecurity: int(0, { min: 0, max: 4 }),
      amenities: new StringField({ required: true, blank: true, initial: "" }),
      description: new HTMLField()
    };
  }

  get built() { return this.progress >= this.cost; }
  get percent() { return this.cost ? Math.min(100, Math.round((this.progress / this.cost) * 100)) : 100; }
}

/* -------------------------------------------- */

/**
 * A Project (rulebook: Construction, Research or Training). Progress is Successes from Skill Tests;
 * it's complete when progress reaches the Project Points needed. Lives on a Party or a Safe Haven.
 */
export class ProjectData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      category: new StringField({ required: true, blank: false, initial: "construction", choices: () => RUNEKIN.projectCategories }),
      /** Skill (or Attribute) the Test uses; blank = the roller chooses. */
      skill: new StringField({ required: true, blank: true, initial: "" }),
      cost: int(12, { min: 0 }),
      progress: int(0, { min: 0 }),
      reward: new StringField({ required: true, blank: true, initial: "" }),
      description: new HTMLField()
    };
  }

  get complete() { return this.progress >= this.cost; }
  get percent() { return this.cost ? Math.min(100, Math.round((this.progress / this.cost) * 100)) : 100; }
}
