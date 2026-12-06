import { RUNEKIN } from "../config.mjs";
import { ENCOUNTER_EFFECTS } from "../data/item-models.mjs";
import { Encounter } from "../encounter.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

export class RunekinItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {

  constructor(options = {}) {
    super(options);
    /** Items open locked; brand-new items open unlocked (see PartnershipSheet#onItemCreate). */
    this._editMode = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ["runekin", "sheet", "item"],
    position: { width: 560, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      editImage: RunekinItemSheet.#onEditImage,
      toggleEdit: RunekinItemSheet.#onToggleEdit,
      removeGrant: RunekinItemSheet.#onRemoveGrant,
      openGrant: RunekinItemSheet.#onOpenGrant,
      clearSlot: RunekinItemSheet.#onClearSlot,
      clearGearGrant: RunekinItemSheet.#onClearGearGrant,
      addThreshold: RunekinItemSheet.#onAddThreshold,
      removeThreshold: RunekinItemSheet.#onRemoveThreshold,
      addEffect: RunekinItemSheet.#onAddEffect,
      removeEffect: RunekinItemSheet.#onRemoveEffect,
      clearEffectRef: RunekinItemSheet.#onClearEffectRef,
      attachEncounter: RunekinItemSheet.#onAttachEncounter,
      openRef: RunekinItemSheet.#onOpenRef,
      fxCreate: RunekinItemSheet.#onFxCreate,
      fxEdit: RunekinItemSheet.#onFxEdit,
      fxDelete: RunekinItemSheet.#onFxDelete,
      fxToggle: RunekinItemSheet.#onFxToggle
    }
  };

  static PARTS = {
    sheet: { template: "systems/runekin/templates/item/item-sheet.hbs", scrollable: [".item-body"] }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.document;
    const sys = item.system;
    context.item = item;
    context.system = sys;
    context.fields = sys.schema.fields;
    context.editable = this.isEditable;
    context.locked = !(this.isEditable && this._editMode);
    // Active Effects: on the owner (while equipped / active) or applied to targets from the chat card.
    context.hasEffects = ["ability", "equipment", "archetype", "form"].includes(item.type);
    if ( context.hasEffects ) {
      const L = k => game.i18n.localize(k);
      const row = e => ({ effect: e, condition: e.conditionId ? L(`RUNEKIN.Condition.${e.conditionId}.name`) : null,
        cv: e.getFlag("runekin", "cv") });
      context.ownerEffects = item.effects.filter(e => e.transfer).map(row);
      context.targetEffects = item.effects.filter(e => !e.transfer).map(row);
      context.conditionChoices = Object.keys(RUNEKIN.conditions)
        .map(id => ({ id, name: L(`RUNEKIN.Condition.${id}.name`) })).sort((a, b) => a.name.localeCompare(b.name));
    }
    context.config = RUNEKIN;
    context.isForm = item.type === "form";
    context.isAbility = item.type === "ability";
    context.isEquipment = item.type === "equipment";
    context.isArchetype = item.type === "archetype";
    context.isEncounter = item.type === "encounter";
    context.isBuilding = item.type === "building";
    context.isProject = item.type === "project";
    if ( context.isProject ) {
      const L = k => game.i18n.localize(k);
      context.projectCategories = RUNEKIN.projectCategories;
      const opts = keys => keys.map(k => ({ key: k, label: L(`RUNEKIN.Skill.${k}`) })).sort((a, b) => a.label.localeCompare(b.label));
      context.projectSkills = [
        { label: L("TYPES.Actor.tamer"), options: opts(Object.keys(RUNEKIN.tamerSkills)) },
        { label: L("TYPES.Actor.runekin"), options: opts(Object.keys(RUNEKIN.runekinSkills)) },
        { label: L("RUNEKIN.Attributes"), options: Object.entries(RUNEKIN.attributes).map(([k, l]) => ({ key: k, label: L(l) })) }
      ];
    }
    context.isEnergyCore = context.isEquipment && (sys.category === "energyCore");
    context.gear = context.isEquipment ? sys.rules : null;
    context.hasAffinities = context.isForm || !!context.gear?.affinities;
    context.enrichedDescription = await foundry.applications.ux.TextEditor.implementation.enrichHTML(sys.description, { relativeTo: item });

    context.affinityRows = Object.entries(RUNEKIN.damageTypes).map(([key, label]) => ({ key, label, value: sys.affinities?.[key] }));
    context.affinityOptions = RUNEKIN.affinities;
    context.damageOptions = { "": "—", ...RUNEKIN.damageTypes };
    const areaType = item.areaDamageType;
    context.areaColor = areaType ? RUNEKIN.damageColors[areaType] : null;
    context.areaColorLabel = areaType ? RUNEKIN.damageTypes[areaType] : null;
    context.areaOptions = Object.fromEntries(["none", "emanation", "burst", "line", "cone"].map(k => [k, `RUNEKIN.Area.Type.${k}`]));

    if ( context.isForm ) {
      context.stageOptions = Object.fromEntries(Object.entries(RUNEKIN.stages).map(([k, v]) => [k, v.label]));
      context.attributeRows = Object.entries(RUNEKIN.attributes).map(([key, label]) => ({ key, label, value: sys.attributeBonuses[key] }));
      context.enrichedPassive = await foundry.applications.ux.TextEditor.implementation.enrichHTML(sys.passive?.description ?? "", { relativeTo: item });
      context.skillRows = Object.keys(RUNEKIN.runekinSkills).map(key => ({ key, label: `RUNEKIN.Skill.${key}`, value: sys.skillBonuses[key] }));
      const describe = uuid => {
        const doc = uuid ? fromUuidSync(uuid) : null;
        return { uuid, name: doc?.name ?? uuid, img: doc?.img ?? "icons/svg/hazard.svg", missing: !!uuid && !doc };
      };
      context.formSlots = sys.slots.map(slot => ({ level: slot.level, filled: !!slot.uuid, ...describe(slot.uuid) }));
      // Abilities stored at Levels this Stage doesn't use (e.g. after changing Stage).
      context.orphanSlots = sys.abilities.filter(a => !sys.abilityLevels.includes(a.level))
        .map(a => ({ level: a.level, ...describe(a.uuid) }));
    }
    if ( context.isArchetype ) {
      context.attributeRows = Object.entries(RUNEKIN.attributes).map(([key, label]) => ({ key, label, value: sys.attributeBonuses[key] }));
      context.skillRows = Object.keys(RUNEKIN.tamerSkills).map(key => ({ key, label: `RUNEKIN.Skill.${key}`, value: sys.skillBonuses[key] }));
      context.grants = sys.abilities.map((g, index) => {
        const doc = fromUuidSync(g.uuid);
        return { index, level: g.level, uuid: g.uuid, name: doc?.name ?? g.uuid, img: doc?.img ?? "icons/svg/hazard.svg", missing: !doc };
      }).sort((a, b) => a.level - b.level);
    }
    if ( context.isEquipment ) {
      // On a character, only offer the gear types that character can carry.
      const allowed = item.parent ? RUNEKIN.gearByActor[item.parent.type] : Object.keys(RUNEKIN.equipmentCategories);
      context.categoryOptions = Object.fromEntries(Object.entries(RUNEKIN.equipmentCategories)
        .filter(([k]) => allowed?.includes(k) || (k === sys.category)));
      context.weaponSkillOptions = Object.fromEntries(Object.keys(RUNEKIN.tamerSkills).map(k => [k, `RUNEKIN.Skill.${k}`]));
      context.gearAttributeRows = Object.entries(RUNEKIN.attributes).map(([key, label]) => ({ key, label, value: sys.bonuses.attributes[key] }));
      const owner = item.parent?.type ?? (sys.category === "rune" ? "runekin" : null);
      const groups = owner ? [owner] : ["tamer", "runekin"];
      context.gearSkillGroups = groups.map(g => ({
        label: g === "tamer" ? "RUNEKIN.TamerSkills" : "RUNEKIN.RunekinSkills",
        rows: Object.keys(g === "tamer" ? RUNEKIN.tamerSkills : RUNEKIN.runekinSkills)
          .map(key => ({ key, label: `RUNEKIN.Skill.${key}`, value: sys.bonuses.skills[key] }))
      }));
      const grantDoc = sys.grantAbility ? fromUuidSync(sys.grantAbility) : null;
      context.gearGrant = { uuid: sys.grantAbility, filled: !!sys.grantAbility, missing: !!sys.grantAbility && !grantDoc,
        name: grantDoc?.name ?? sys.grantAbility, img: grantDoc?.img ?? "icons/svg/hazard.svg" };
    }
    if ( context.isEncounter ) {
      const refName = uuid => { if ( !uuid ) return null; try { return fromUuidSync(uuid)?.name ?? uuid; } catch { return uuid; } };
      context.effectOptions = Object.fromEntries(ENCOUNTER_EFFECTS.map(k => [k, `RUNEKIN.Encounter.Effect.${k}`]));
      context.targetOptions = { enemies: "RUNEKIN.Encounter.Targets.enemies", selected: "RUNEKIN.Encounter.Targets.selected" };
      context.encounterAreaOptions = Object.fromEntries(["burst", "emanation", "line", "cone"].map(k => [k, `RUNEKIN.Area.Type.${k}`]));
      const state = Encounter.state(Encounter.scene);
      context.attachedHere = Encounter.scene?.getFlag("runekin", "encounter") === item.uuid;
      context.activeSceneName = Encounter.scene?.name ?? null;
      context.thresholds = sys.thresholds.map((t, ti) => ({
        ...t,
        index: ti,
        met: context.attachedHere && state.met.includes(t.id),
        effects: t.effects.map((e, ei) => ({
          ...e,
          index: ei,
          is: Object.fromEntries(ENCOUNTER_EFFECTS.map(k => [k, e.type === k])),
          needsTargets: ["ability", "restore", "evolve"].includes(e.type),
          actorName: refName(e.actorUuid),
          abilityName: refName(e.abilityUuid)
        }))
      }));
    }
    if ( context.isAbility ) {
      const skills = sys.user === "runekin" ? RUNEKIN.runekinSkills : RUNEKIN.tamerSkills;
      context.skillOptions = { "": "—", ...Object.fromEntries(Object.keys(skills).map(k => [k, `RUNEKIN.Skill.${k}`])) };
    }
    return context;
  }

  /* -------------------------------------------- */
  /*  Encounter editing                           */
  /* -------------------------------------------- */

  /** Form fields come back as objects keyed "0", "1"…; turn the threshold and effect lists back into arrays. */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const list = data.system?.thresholds;
    if ( (this.document.type === "encounter") && list && !Array.isArray(list) ) {
      const toArray = o => (Array.isArray(o) ? o : Object.keys(o ?? {}).sort((a, b) => a - b).map(k => o[k]));
      data.system.thresholds = toArray(list).map(t => ({ ...t, effects: toArray(t.effects) }));
    }
    return data;
  }

  _thresholds() {
    return foundry.utils.deepClone(this.document._source.system.thresholds);
  }

  static #onAddThreshold() {
    const list = this._thresholds();
    const last = list.reduce((m, t) => Math.max(m, t.pressure), 0);
    list.push({ id: foundry.utils.randomID(), pressure: last ? last + 3 : 3, name: "", description: "", effects: [] });
    return this.document.update({ "system.thresholds": list });
  }

  static #onRemoveThreshold(event, target) {
    const list = this._thresholds();
    list.splice(Number(target.closest("[data-threshold-index]").dataset.thresholdIndex), 1);
    return this.document.update({ "system.thresholds": list });
  }

  static #onAddEffect(event, target) {
    const list = this._thresholds();
    const t = list[Number(target.closest("[data-threshold-index]").dataset.thresholdIndex)];
    t.effects.push({ type: "reinforcements" });
    return this.document.update({ "system.thresholds": list });
  }

  static #onRemoveEffect(event, target) {
    const list = this._thresholds();
    const t = list[Number(target.closest("[data-threshold-index]").dataset.thresholdIndex)];
    t.effects.splice(Number(target.closest("[data-effect-index]").dataset.effectIndex), 1);
    return this.document.update({ "system.thresholds": list });
  }

  static #onClearEffectRef(event, target) {
    const list = this._thresholds();
    const t = list[Number(target.closest("[data-threshold-index]").dataset.thresholdIndex)];
    t.effects[Number(target.closest("[data-effect-index]").dataset.effectIndex)][target.dataset.field] = "";
    return this.document.update({ "system.thresholds": list });
  }

  static async #onOpenRef(event, target) {
    const doc = await fromUuid(target.dataset.uuid);
    doc?.sheet.render(true);
  }

  static #onAttachEncounter() {
    return Encounter.attach(this.document);
  }

  /** Drop an Actor (reinforcements) or Ability onto an effect. */
  async #onDropEffectRef(event, slot) {
    event.preventDefault();
    event.stopPropagation();
    slot.classList.remove("drag-over");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    const field = slot.dataset.field;
    const wantActor = field === "actorUuid";
    if ( data?.type !== (wantActor ? "Actor" : "Item") ) return;
    const doc = wantActor ? await Actor.implementation.fromDropData(data) : await Item.implementation.fromDropData(data);
    if ( !wantActor && (doc?.type !== "ability") ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.OnlyAbilities"));
    if ( !doc ) return;
    const list = this._thresholds();
    const t = list[Number(slot.closest("[data-threshold-index]").dataset.thresholdIndex)];
    t.effects[Number(slot.closest("[data-effect-index]").dataset.effectIndex)][field] = doc.uuid;
    return this.document.update({ "system.thresholds": list });
  }

  /* -------------------------------------------- */
  /*  Archetype ability list                      */
  /* -------------------------------------------- */

  /** Accept Ability items dropped onto an Archetype's ability list. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    this._bindEffectPicker();
    const zone = this.element.querySelector("[data-grant-drop]");
    this.element.classList.toggle("edit-mode", !context.locked);
    if ( !context.locked ) {
      this.element.querySelectorAll("[data-slot-level]").forEach(slot => {
        slot.addEventListener("dragover", ev => { ev.preventDefault(); slot.classList.add("drag-over"); });
        slot.addEventListener("dragleave", () => slot.classList.remove("drag-over"));
        slot.addEventListener("drop", ev => this.#onDropSlot(ev, Number(slot.dataset.slotLevel)));
      });
    }
    if ( !context.locked ) {
      this.element.querySelectorAll("[data-effect-drop]").forEach(slot => {
        slot.addEventListener("dragover", ev => { ev.preventDefault(); slot.classList.add("drag-over"); });
        slot.addEventListener("dragleave", () => slot.classList.remove("drag-over"));
        slot.addEventListener("drop", ev => this.#onDropEffectRef(ev, slot));
      });
    }
    const gearSlot = this.element.querySelector("[data-gear-grant]");
    if ( gearSlot && !context.locked ) {
      gearSlot.addEventListener("dragover", ev => { ev.preventDefault(); gearSlot.classList.add("drag-over"); });
      gearSlot.addEventListener("dragleave", () => gearSlot.classList.remove("drag-over"));
      gearSlot.addEventListener("drop", ev => this.#onDropGearGrant(ev));
    }
    if ( !zone || context.locked ) return;
    zone.addEventListener("dragover", ev => ev.preventDefault());
    zone.addEventListener("drop", ev => this.#onDropGrant(ev));
    zone.querySelectorAll("input[data-grant-level]").forEach(input => {
      input.addEventListener("change", ev => this.#onGrantLevel(ev));
    });
  }

  async #onDropGrant(event) {
    event.preventDefault();
    event.stopPropagation();
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if ( data?.type !== "Item" ) return;
    const item = await Item.implementation.fromDropData(data);
    if ( item?.type !== "ability" ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.OnlyAbilities"));
    const list = foundry.utils.deepClone(this.document._source.system.abilities);
    if ( list.some(g => g.uuid === item.uuid) ) return;
    list.push({ level: item.system.levelRequired || 1, uuid: item.uuid });
    return this.document.update({ "system.abilities": list });
  }

  /** Put a dropped Ability into one of a Form's Level slots (replacing what was there). */
  async #onDropSlot(event, level) {
    event.preventDefault();
    event.stopPropagation();
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if ( data?.type !== "Item" ) return;
    const item = await Item.implementation.fromDropData(data);
    if ( item?.type !== "ability" ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.OnlyAbilities"));
    if ( item.parent ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.WorldAbilityOnly"));
    const list = foundry.utils.deepClone(this.document._source.system.abilities).filter(a => a.level !== level);
    list.push({ level, uuid: item.uuid });
    list.sort((a, b) => a.level - b.level);
    return this.document.update({ "system.abilities": list });
  }

  /** Set the Ability an Accessory grants while equipped. */
  async #onDropGearGrant(event) {
    event.preventDefault();
    event.stopPropagation();
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if ( data?.type !== "Item" ) return;
    const item = await Item.implementation.fromDropData(data);
    if ( item?.type !== "ability" ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.OnlyAbilities"));
    if ( item.parent ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.WorldAbilityOnly"));
    return this.document.update({ "system.grantAbility": item.uuid });
  }

  static #onClearGearGrant() {
    return this.document.update({ "system.grantAbility": "" });
  }

  static #onClearSlot(event, target) {
    const level = Number(target.closest("[data-level]").dataset.level);
    const list = foundry.utils.deepClone(this.document._source.system.abilities).filter(a => a.level !== level);
    return this.document.update({ "system.abilities": list });
  }

  #onGrantLevel(event) {
    const index = Number(event.currentTarget.dataset.grantLevel);
    const list = foundry.utils.deepClone(this.document._source.system.abilities);
    if ( !list[index] ) return;
    list[index].level = Math.clamp(Number(event.currentTarget.value) || 1, 1, RUNEKIN.maxLevel);
    return this.document.update({ "system.abilities": list });
  }

  static #onRemoveGrant(event, target) {
    const index = Number(target.closest("[data-index]").dataset.index);
    const list = foundry.utils.deepClone(this.document._source.system.abilities);
    list.splice(index, 1);
    return this.document.update({ "system.abilities": list });
  }

  static async #onOpenGrant(event, target) {
    const doc = await fromUuid(target.closest("[data-uuid]").dataset.uuid);
    doc?.sheet.render(true);
  }

  static #onToggleEdit() {
    this._editMode = !this._editMode;
    this.render();
  }

  static async #onEditImage() {
    const fp = new foundry.applications.apps.FilePicker.implementation({
      current: this.document.img, type: "image",
      callback: path => this.document.update({ img: path }),
      top: this.position.top + 40, left: this.position.left + 10
    });
    return fp.browse();
  }

  /* -------------------------------------------- */
  /*  Active Effects on this item                 */
  /* -------------------------------------------- */

  _bindEffectPicker() {
    const select = this.element.querySelector("select.fx-condition-pick");
    select?.addEventListener("change", async ev => {
      ev.stopPropagation();
      const id = select.value;
      select.value = "";
      if ( !id || !this.isEditable ) return;
      const data = await ActiveEffect.implementation.fromStatusEffect(id);
      data.transfer = false;
      await this.document.createEmbeddedDocuments("ActiveEffect", [data]);
    });
  }

  _fx(target) {
    return this.document.effects.get(target.closest("[data-effect-id]")?.dataset.effectId);
  }

  static async #onFxCreate(event, target) {
    if ( !this.isEditable ) return;
    const transfer = target.dataset.transfer === "true";
    const [effect] = await this.document.createEmbeddedDocuments("ActiveEffect", [{
      name: this.document.name, img: this.document.img, transfer
    }]);
    effect?.sheet.render(true);
  }

  static #onFxEdit(event, target) { this._fx(target)?.sheet.render(true); }

  static async #onFxDelete(event, target) {
    if ( this.isEditable ) await this._fx(target)?.delete();
  }

  static async #onFxToggle(event, target) {
    const e = this._fx(target);
    if ( e && this.isEditable ) await e.update({ disabled: !e.disabled });
  }
}
