import { RUNEKIN } from "../config.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * One sheet for a Tamer and their Runekin partner.
 *
 * Tamers and Runekin remain separate actors so each can have its own token on the map,
 * but opening either one shows this combined sheet. Fields that belong to the partner
 * are named with a "partner." prefix and routed to that actor on submit.
 */
export class PartnershipSheet extends HandlebarsApplicationMixin(ActorSheetV2) {

  constructor(options = {}) {
    super(options);
    // Open on the tab for whichever actor was clicked.
    this.tabGroups.primary = this.document.type === "runekin" ? "runekin" : "tamer";
    this._editMode = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ["runekin", "sheet", "actor", "partnership"],
    position: { width: 640, height: 820 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      toggleEdit: PartnershipSheet.#onToggleEdit,
      toggleSection: PartnershipSheet.#onToggleSection,
      rollSkill: PartnershipSheet.#onRollSkill,
      rollAttribute: PartnershipSheet.#onRollAttribute,
      focus: PartnershipSheet.#onFocus,
      rest: PartnershipSheet.#onRest,
      itemCreate: PartnershipSheet.#onItemCreate,
      itemEdit: PartnershipSheet.#onItemEdit,
      itemDelete: PartnershipSheet.#onItemDelete,
      itemUse: PartnershipSheet.#onItemUse,
      itemEquip: PartnershipSheet.#onItemEquip,
      equipArchetype: PartnershipSheet.#onEquipArchetype,
      chooseArchetype: PartnershipSheet.#onChooseArchetype,
      evolve: PartnershipSheet.#onEvolve,
      mirrorTamer: PartnershipSheet.#onMirrorTamer,
      createPartner: PartnershipSheet.#onCreatePartner,
      unlinkPartner: PartnershipSheet.#onUnlinkPartner,
      editImage: PartnershipSheet.#onEditImage,
      effectCreate: PartnershipSheet.#onEffectCreate,
      effectEdit: PartnershipSheet.#onEffectEdit,
      effectDelete: PartnershipSheet.#onEffectDelete,
      effectToggle: PartnershipSheet.#onEffectToggle,
      conditionStep: PartnershipSheet.#onConditionStep,
      conditionTest: PartnershipSheet.#onConditionTest,
      postPassive: PartnershipSheet.#onPostPassive
    }
  };

  static PARTS = {
    sheet: { template: "systems/runekin/templates/actor/partnership-sheet.hbs", scrollable: [".tab"] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "tamer", icon: "fa-solid fa-user" },
        { id: "runekin", icon: "fa-solid fa-dragon" },
        { id: "forms", icon: "fa-solid fa-dna" },
        { id: "abilities", icon: "fa-solid fa-bolt" },
        { id: "gear", icon: "fa-solid fa-suitcase" },
        { id: "affinities", icon: "fa-solid fa-shield-halved" },
        { id: "effects", icon: "fa-solid fa-person-rays" },
        { id: "bio", icon: "fa-solid fa-book" }
      ],
      initial: "tamer",
      labelPrefix: "RUNEKIN.Tab"
    }
  };

  /* -------------------------------------------- */
  /*  Partnership resolution                      */
  /* -------------------------------------------- */

  /** @returns {{tamer: Actor|null, runekin: Actor|null}} */
  get pair() {
    return this.document.partnership;
  }

  /** The actor in the pair that is not this sheet's document. */
  get partner() {
    const { tamer, runekin } = this.pair;
    return this.document === tamer ? runekin : tamer;
  }

  /** Resolve "tamer" / "runekin" from an element's data-who attribute. */
  _who(target) {
    const who = target.closest("[data-who]")?.dataset.who;
    return this.pair[who] ?? null;
  }

  /** Make the partner's changes re-render this sheet too. */
  _watchPartner(partner) {
    if ( this._watched && (this._watched !== partner) ) delete this._watched.apps[this.id];
    if ( partner ) partner.apps[this.id] = this;
    this._watched = partner ?? null;
  }

  _onClose(options) {
    if ( this._watched ) delete this._watched.apps[this.id];
    this._watched = null;
    return super._onClose(options);
  }

  get title() {
    const { tamer, runekin } = this.pair;
    return [tamer?.name, runekin?.name].filter(Boolean).join(" & ") || this.document.name;
  }

  /* -------------------------------------------- */
  /*  Context                                     */
  /* -------------------------------------------- */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { tamer, runekin } = this.pair;
    this._watchPartner(this.partner);

    context.config = RUNEKIN;
    context.editMode = this.isEditable && this._editMode;
    // Sections only collapse when both halves of a partnership are on the sheet.
    context.collapsible = !!(tamer && runekin);
    context.collapsed = Object.fromEntries([...this._collapsedSections].map(k => [k, true]));
    context.affinityOptions = RUNEKIN.affinities;
    context.tamer = tamer ? await this._characterContext(tamer, context.editMode) : null;
    context.runekin = runekin ? await this._characterContext(runekin, context.editMode) : null;
    context.isTamerDoc = this.document.type === "tamer";
    context.canCreatePartner = context.isTamerDoc && !runekin && this.isEditable;
    context.securityLevels = RUNEKIN.securityLevels;

    // Only show tabs for the characters that exist.
    const hide = new Set();
    if ( !tamer ) hide.add("tamer");
    if ( !runekin ) { hide.add("runekin"); hide.add("forms"); }
    const tabs = this._prepareTabs("primary");
    if ( hide.has(this.tabGroups.primary) ) {
      const fallback = tamer ? "tamer" : "runekin";
      this.tabGroups.primary = fallback;
      for ( const t of Object.values(tabs) ) {
        t.active = t.id === fallback;
        t.cssClass = t.active ? "active" : "";
      }
    }
    context.tabs = tabs;
    context.navTabs = Object.values(tabs).filter(t => !hide.has(t.id));
    return context;
  }

  /** Build everything the template needs for one character. */
  async _characterContext(actor, editMode) {
    const sys = actor.system;
    const isDoc = actor === this.document;
    const owner = actor.isOwner;
    const skillMap = sys.constructor.skillMap;
    const ctx = {
      actor, sys,
      who: actor.type,
      src: actor._source.system,
      prefix: isDoc ? "" : "partner.",
      owner,
      locked: !(editMode && owner),
      fields: sys.schema.fields,
      attributeGroups: Object.entries(RUNEKIN.attributes).map(([key, label]) => ({
        key, label,
        attr: sys.attributes[key],
        points: sys.skillPoints[key],
        skills: Object.entries(skillMap).filter(([, a]) => a === key).map(([sk]) => ({
          key: sk, label: `RUNEKIN.Skill.${sk}`, ...sys.skills[sk]
        }))
      })),
      affinityRows: Object.entries(RUNEKIN.damageTypes).map(([key, label]) => ({
        key, label,
        value: sys.affinities[key],
        resolved: sys.resolvedAffinities[key],
        resolvedLabel: RUNEKIN.affinities[sys.resolvedAffinities[key]],
        source: sys.affinitySources[key],
        overridden: sys.affinitySources[key] !== "base"
      })),
      abilities: actor.items.filter(i => i.type === "ability")
        .map(i => {
          const formId = i.getFlag("runekin", "grantedByForm");
          const form = formId ? actor.items.get(formId) : null;
          return {
            item: i,
            granted: !!i.getFlag("runekin", "grantedBy"),
            fromForm: form ? { name: form.name, level: i.getFlag("runekin", "formLevel"), current: form.id === sys.activeForm } : null
          };
        })
        // Form abilities first (by Level), then everything else in manual order.
        .sort((a, b) => (!!b.fromForm - !!a.fromForm) || ((a.fromForm?.level ?? 0) - (b.fromForm?.level ?? 0))
          || ((a.item.sort || 0) - (b.item.sort || 0))),
      gearSections: this._gearSections(actor, editMode),
      ...this._effectsContext(actor),
      enrichedBiography: await foundry.applications.ux.TextEditor.implementation.enrichHTML(sys.biography, { relativeTo: actor, secrets: owner })
    };

    if ( actor.type === "tamer" ) {
      ctx.archetype = sys.archetype;
      ctx.archetypes = actor.items.filter(i => i.type === "archetype");
      ctx.expNeeded = RUNEKIN.expPerLevel;
    } else {
      const limit = RUNEKIN.stages[sys.stageLimit].order;
      ctx.activeForm = sys.form;
      const passive = sys.form?.system.passive;
      if ( passive && (passive.name || passive.description) ) {
        const text = foundry.utils.escapeHTML((passive.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
        ctx.passive = {
          name: passive.name || game.i18n.localize("RUNEKIN.Passive.label"),
          tooltip: `${text ? `${text}<br>` : ""}<em>${game.i18n.localize("RUNEKIN.Passive.PostHint")}</em>`
        };
      }
      ctx.stageLimitLabel = RUNEKIN.stages[sys.stageLimit].label;
      ctx.levelFromTamer = !!sys.tamerActor;
      const lineIds = sys.lineage.map(f => f.id);
      const level = sys.effectiveLevel;
      ctx.forms = actor.items.filter(i => i.type === "form")
        .sort((a, b) => a.system.order - b.system.order || a.name.localeCompare(b.name))
        .map(f => ({
          item: f,
          stageLabel: RUNEKIN.stages[f.system.stage].label,
          die: f.system.die,
          active: f.id === sys.activeForm,
          inLine: lineIds.includes(f.id) && (f.id !== sys.activeForm),
          locked: f.system.order > limit,
          slots: f.system.slots.map(slot => {
            const doc = slot.uuid ? fromUuidSync(slot.uuid) : null;
            return {
              level: slot.level,
              name: doc?.name ?? null,
              uuid: slot.uuid,
              reached: slot.level <= level,
              granted: lineIds.includes(f.id) && (slot.level <= level) && !!doc
            };
          })
        }));
      ctx.lineage = sys.lineage.map(f => ({ name: f.name, current: f.id === sys.activeForm }));
    }
    return ctx;
  }

  /**
   * Group a character's gear by type (only the types it can carry), splitting
   * equippable types into Equipped and Not equipped. Anything that doesn't fit
   * (e.g. gear from an older version) goes in an "Other" section so it isn't lost.
   */
  _gearSections(actor, editMode) {
    const L = k => game.i18n.localize(k);
    const allowed = RUNEKIN.gearByActor[actor.type] ?? [];
    const gear = actor.items.filter(i => i.type === "equipment").sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const detail = i => {
      const s = i.system;
      if ( s.category === "rune" ) return game.i18n.format("RUNEKIN.EtchShort", { n: s.etch });
      if ( s.category === "weapon" ) {
        const parts = [];
        const type = s.damageType ? L(RUNEKIN.damageTypes[s.damageType]) : "";
        parts.push(`${s.baseDamage}${type ? ` ${type}` : ""}`.trim());
        if ( s.range ) parts.push(game.i18n.format("RUNEKIN.RangeShort", { n: s.range }));
        return parts.join(" · ");
      }
      if ( s.category === "consumable" ) {
        const fx = s.effects;
        const parts = [];
        if ( fx.damage ) parts.push(game.i18n.format("RUNEKIN.Consumable.DamageShort", { n: fx.damage }));
        if ( fx.heal ) parts.push(game.i18n.format("RUNEKIN.Consumable.HealShort", { n: fx.heal }));
        if ( fx.energy ) parts.push(game.i18n.format("RUNEKIN.Consumable.EnergyShort", { n: fx.energy }));
        if ( fx.buff ) parts.push(L("RUNEKIN.Consumable.BuffShort"));
        return parts.join(" ");
      }
      return "";
    };
    const withArea = i => {
      const base = detail(i);
      const a = i.system.area;
      if ( !i.system.rules.area || !a || (a.type === "none") ) return base;
      const area = `${L(`RUNEKIN.Area.Type.${a.type}`)} ${a.size}`;
      return base ? `${base} · ${area}` : area;
    };
    const row = i => ({ item: i, detail: withArea(i), canEquip: i.system.rules.equip, grants: !!(i.system.rules.grant && i.system.grantAbility) });

    const sections = allowed.map(cat => {
      const rules = RUNEKIN.gearRules[cat];
      const items = gear.filter(i => i.system.category === cat);
      return {
        key: cat,
        label: RUNEKIN.equipmentSections[cat],
        equippable: rules.equip,
        count: items.length,
        equipped: rules.equip ? items.filter(i => i.system.equipped).map(row) : [],
        carried: (rules.equip ? items.filter(i => !i.system.equipped) : items).map(row),
        show: editMode || (items.length > 0),
        // Runes: total Etch used by equipped Runes.
        showEtch: !!rules.etch,
        etchUsed: rules.etch ? items.filter(i => i.system.equipped).reduce((t, i) => t + i.system.etch, 0) : 0
      };
    });
    const other = gear.filter(i => !allowed.includes(i.system.category));
    if ( other.length ) sections.push({
      key: "other", label: "RUNEKIN.EquipmentPlural.other", equippable: false, count: other.length,
      equipped: [], carried: other.map(row), show: true, other: true
    });
    return sections;
  }

  /* -------------------------------------------- */
  /*  Submission: route "partner." fields         */
  /* -------------------------------------------- */

  _prepareSubmitData(event, form, formData, updateData) {
    const flat = formData.object;
    const partnerData = {};
    for ( const key of Object.keys(flat) ) {
      if ( !key.startsWith("partner.") ) continue;
      partnerData[key.slice(8)] = flat[key];
      delete flat[key];
    }
    this._partnerSubmit = partnerData;
    return super._prepareSubmitData(event, form, formData, updateData);
  }

  async _processSubmitData(event, form, submitData, options) {
    const partnerData = this._partnerSubmit;
    this._partnerSubmit = null;
    const partner = this.partner;
    if ( partner?.isOwner && partnerData && !foundry.utils.isEmpty(partnerData) ) {
      const changed = foundry.utils.diffObject(partner.toObject(), foundry.utils.expandObject(partnerData));
      if ( !foundry.utils.isEmpty(changed) ) await partner.update(changed);
    }
    return super._processSubmitData(event, form, submitData, options);
  }

  /* -------------------------------------------- */
  /*  Header controls                             */
  /* -------------------------------------------- */

  _onRender(context, options) {
    super._onRender(context, options);
    this.element.classList.toggle("edit-mode", !!context.editMode);
    // "+ Add Condition" picker on the Effects tab.
    for ( const select of this.element.querySelectorAll("select.condition-pick") ) {
      select.addEventListener("change", async ev => {
        ev.stopPropagation();
        const id = select.value;
        const actor = this._who(select);
        select.value = "";
        if ( id && actor?.isOwner ) await game.runekin.Conditions.apply(actor, id, { cv: actor.system.conditionValue });
      });
    }
  }

  /* -------------------------------------------- */
  /*  Effects                                     */
  /* -------------------------------------------- */

  /** Conditions and other effects for one character. */
  _effectsContext(actor) {
    const L = k => game.i18n.localize(k);
    const C = RUNEKIN.conditions;
    const conditions = actor.effects.filter(e => e.conditionId).map(e => {
      const id = e.conditionId;
      const test = C[id].test;
      return {
        effect: e, id, icon: C[id].icon, auto: !!C[id].auto,
        name: L(`RUNEKIN.Condition.${id}.name`),
        text: game.i18n.format(`RUNEKIN.Condition.${id}.text`, { cv: e.cv }),
        cv: e.cv, turns: e.turnsLeft,
        test, testLabel: test ? game.i18n.format("RUNEKIN.Effect.ConditionTest", { attr: L(RUNEKIN.attributes[test]), cv: e.cv }) : null
      };
    }).sort((a, b) => a.name.localeCompare(b.name));
    const have = new Set(conditions.map(c => c.id));
    const conditionChoices = Object.keys(C).filter(id => !have.has(id))
      .map(id => ({ id, name: L(`RUNEKIN.Condition.${id}.name`) })).sort((a, b) => a.name.localeCompare(b.name));
    const modes = Object.fromEntries(Object.entries(CONST.ACTIVE_EFFECT_MODES).map(([k, v]) => [v, k]));
    const keyLabels = Object.fromEntries(RUNEKIN.effectKeys());
    const describe = e => e.changes.map(c => {
      const label = keyLabels[c.key] ?? c.key;
      const sign = (modes[c.mode] === "ADD") ? (Number(c.value) >= 0 ? "+" : "") : (modes[c.mode] === "MULTIPLY" ? "×" : "= ");
      return `${label} ${sign}${c.value}`;
    }).join(", ");
    const all = typeof actor.allApplicableEffects === "function" ? [...actor.allApplicableEffects()] : [...actor.effects];
    const effects = all.filter(e => !e.conditionId).map(e => {
      const fromItem = e.parent instanceof Item ? e.parent : null;
      const d = e.duration ?? {};
      const turns = Number(e.getFlag("runekin", "turns")) || 0;
      const duration = turns ? game.i18n.format("RUNEKIN.Cmd.Turns", { n: turns })
        : (d.label || (e.isTemporary ? L("RUNEKIN.Effect.Temporary") : L("RUNEKIN.Effect.Permanent")));
      return {
        effect: e, owner: e.isOwner,
        source: fromItem?.name ?? null,
        suppressed: !!e.isSuppressed,
        inactive: e.disabled || e.isSuppressed,
        changes: describe(e) || (e.description ? foundry.utils.escapeHTML(e.description.replace(/<[^>]+>/g, "")).slice(0, 80) : ""),
        duration
      };
    });
    return { conditions, conditionChoices, effects };
  }

  _who(target) {
    const who = target.closest("[data-who]")?.dataset.who;
    return who ? this.pair[who] : this.document;
  }

  _effect(target) {
    const uuid = target.closest("[data-effect-uuid]")?.dataset.effectUuid;
    return uuid ? fromUuidSync(uuid) : null;
  }

  static async #onEffectCreate(event, target) {
    const actor = this._who(target);
    if ( !actor?.isOwner ) return;
    const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: game.i18n.localize("RUNEKIN.Effect.New"), img: "icons/svg/aura.svg", origin: actor.uuid
    }]);
    effect?.sheet.render(true);
  }

  static #onEffectEdit(event, target) { this._effect(target)?.sheet.render(true); }

  static async #onEffectDelete(event, target) {
    const effect = this._effect(target);
    if ( effect?.isOwner ) await effect.delete();
  }

  static async #onEffectToggle(event, target) {
    const effect = this._effect(target);
    if ( effect?.isOwner ) await effect.update({ disabled: !effect.disabled });
  }

  /** +/− a Condition's CV or Turns. */
  static async #onConditionStep(event, target) {
    const effect = this._effect(target);
    if ( !effect?.isOwner ) return;
    const field = target.dataset.field === "turns" ? "turns" : "cv";
    const now = Number(effect.getFlag("runekin", field)) || 0;
    await effect.setFlag("runekin", field, Math.max(0, now + Number(target.dataset.step)));
  }

  /** Held / Charmed: roll the Attribute Test against TV = CV. Passing Held removes it. */
  static async #onConditionTest(event, target) {
    const effect = this._effect(target);
    const actor = this._who(target);
    const id = effect?.conditionId;
    const attr = id ? RUNEKIN.conditions[id].test : null;
    if ( !actor || !attr ) return;
    const result = await actor.rollAttribute(attr, {
      prompt: false, tv: effect.cv, targets: [],
      label: game.i18n.format("RUNEKIN.Effect.ConditionTestLabel", { name: game.i18n.localize(`RUNEKIN.Condition.${id}.name`), cv: effect.cv })
    });
    if ( result && (id === "held") && (result.outcome !== "failure") ) {
      await effect.delete();
      ui.notifications.info(game.i18n.format("RUNEKIN.Condition.HeldFree", { name: actor.name }));
    }
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /* -------------------------------------------- */
  /*  Collapsible sections                        */
  /* -------------------------------------------- */

  /** Storage key for this browser's collapsed sections on this partnership. */
  get _collapseKey() {
    const { tamer, runekin } = this.pair;
    return `runekin.collapsed.${tamer?.id ?? runekin?.id ?? this.document.id}`;
  }

  /** Collapsed section ids, e.g. "gear-runekin". Remembered per browser. */
  get _collapsedSections() {
    if ( !this.__collapsed ) {
      let stored = [];
      try { stored = JSON.parse(localStorage.getItem(this._collapseKey) ?? "[]"); } catch { stored = []; }
      this.__collapsed = new Set(Array.isArray(stored) ? stored : []);
    }
    return this.__collapsed;
  }

  static #onToggleSection(event, target) {
    const id = target.dataset.section;
    const set = this._collapsedSections;
    if ( set.has(id) ) set.delete(id);
    else set.add(id);
    try { localStorage.setItem(this._collapseKey, JSON.stringify([...set])); } catch { /* storage unavailable */ }
    // Toggle in place so open editors and scroll position are kept.
    target.closest(".collapsible-group")?.classList.toggle("collapsed", set.has(id));
  }

  static #onToggleEdit() {
    this._editMode = !this._editMode;
    this.render();
  }

  static #onRollSkill(event, target) { this._who(target)?.rollSkill(target.dataset.skill); }

  static #onRollAttribute(event, target) { this._who(target)?.rollAttribute(target.dataset.attribute); }

  static #onFocus(event, target) { this._who(target)?.focus(); }

  static async #onRest() {
    const buttons = Object.entries(RUNEKIN.securityLevels).map(([k, v]) => ({ action: k, label: game.i18n.localize(v.label) }));
    const level = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.localize("RUNEKIN.Action.Rest") },
      content: `<p>${game.i18n.localize("RUNEKIN.Action.RestHint")}</p>`,
      buttons, rejectClose: false
    });
    if ( !level ) return;
    const { tamer, runekin } = this.pair;
    if ( tamer ) return tamer.rest(Number(level));
    return runekin?.rest(Number(level));
  }

  static async #onItemCreate(event, target) {
    const actor = this._who(target);
    if ( !actor?.isOwner ) return;
    const type = target.dataset.type;
    const data = { type, name: game.i18n.format("DOCUMENT.New", { type: game.i18n.localize(`TYPES.Item.${type}`) }) };
    if ( type === "ability" ) data.system = { user: actor.type };
    if ( target.dataset.category ) {
      data.system = { category: target.dataset.category };
      data.name = game.i18n.format("DOCUMENT.New", { type: game.i18n.localize(RUNEKIN.equipmentCategories[target.dataset.category]) });
    }
    const [item] = await actor.createEmbeddedDocuments("Item", [data]);
    if ( !item ) return;
    item.sheet._editMode = true;
    item.sheet.render(true);
  }

  static #onItemEdit(event, target) { this._item(target)?.sheet.render(true); }

  static async #onItemDelete(event, target) {
    const item = this._item(target);
    if ( item?.isOwner ) await item.deleteDialog();
  }

  static #onItemUse(event, target) { this._item(target)?.use(); }

  static #onItemEquip(event, target) {
    const item = this._item(target);
    if ( item?.isOwner ) item.update({ "system.equipped": !item.system.equipped });
  }

  static #onEquipArchetype(event, target) {
    const item = this._item(target);
    item?.actor?.equipArchetype(item.id);
  }

  static #onChooseArchetype() { this.pair.tamer?.chooseArchetype(); }

  static #onEvolve(event, target) {
    const item = this._item(target);
    item?.actor?.evolve(item.id);
  }

  /** Send the active Form's passive Ability to chat. */
  static async #onPostPassive(event, target) {
    const actor = await fromUuid(target.dataset.actorUuid);
    const form = actor?.system.form;
    const passive = form?.system.passive;
    if ( !passive || !(passive.name || passive.description) ) return;
    const L = k => game.i18n.localize(k);
    const esc = foundry.utils.escapeHTML;
    const text = await foundry.applications.ux.TextEditor.implementation.enrichHTML(passive.description ?? "", { relativeTo: form });
    const content = `<div class="runekin-card passive-card">
      <header class="card-header"><img src="${form.img}" width="36" height="36" alt=""><h3>${esc(passive.name || L("RUNEKIN.Passive.label"))}</h3></header>
      <div class="tags"><span>${L("RUNEKIN.Passive.label")}</span><span>${esc(form.name)}</span><span>${L(RUNEKIN.stages[form.system.stage]?.label ?? "")}</span></div>
      <div class="card-description">${text}</div>
    </div>`;
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content });
  }

  static #onMirrorTamer() { this.pair.runekin?.mirrorTamer(); }

  static async #onCreatePartner() {
    await this.pair.tamer?.createPartner();
    this.render();
  }

  static async #onUnlinkPartner() {
    const { runekin } = this.pair;
    if ( !runekin?.isOwner ) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: game.i18n.localize("RUNEKIN.Unlink") },
      content: `<p>${game.i18n.format("RUNEKIN.UnlinkConfirm", { name: runekin.name })}</p>`
    });
    if ( !ok ) return;
    await runekin.update({ "system.tamer": "" });
    this.render();
  }

  static async #onEditImage(event, target) {
    const actor = this._who(target);
    if ( !actor?.isOwner ) return;
    const fp = new foundry.applications.apps.FilePicker.implementation({
      current: actor.img, type: "image",
      callback: path => actor.update({ img: path }),
      top: this.position.top + 40, left: this.position.left + 10
    });
    return fp.browse();
  }

  _item(target) {
    const uuid = target.closest("[data-item-uuid]")?.dataset.itemUuid;
    return uuid ? fromUuidSync(uuid) : null;
  }

  /* -------------------------------------------- */
  /*  Drag & drop                                 */
  /* -------------------------------------------- */

  /** Dropping a Tamer onto a Runekin (or the reverse) links them. */
  async _onDropActor(event, data) {
    if ( !this.isEditable ) return;
    const dropped = data instanceof Actor ? data : await Actor.implementation.fromDropData(data);
    if ( !dropped ) return;
    const doc = this.document;
    if ( (doc.type === "runekin") && (dropped.type === "tamer") ) await doc.update({ "system.tamer": dropped.uuid });
    else if ( (doc.type === "tamer") && (dropped.type === "runekin") && dropped.isOwner ) await dropped.update({ "system.tamer": doc.uuid });
    this.render();
  }

  /**
   * Route dropped items to the right character: Forms go to the Runekin,
   * Archetypes to the Tamer, everything else to whichever half it was dropped on.
   */
  async _onDropItem(event, data) {
    if ( !this.isEditable ) return;
    const item = data instanceof Item ? data : await Item.implementation.fromDropData(data);
    if ( !item ) return;
    const { tamer, runekin } = this.pair;
    let actor = this._who(event.target) ?? this.document;
    if ( item.type === "form" ) actor = runekin;
    if ( item.type === "archetype" ) actor = tamer;
    if ( item.type === "equipment" ) {
      const category = item.system.category;
      if ( !RUNEKIN.gearRules[category]?.onActor ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.NoEnergyCore"));
      // Dropped on the half that can't carry it: give it to the partner that can.
      const fits = a => RUNEKIN.gearByActor[a?.type]?.includes(category);
      if ( !fits(actor) ) actor = [tamer, runekin].find(fits) ?? actor;
    }
    if ( !actor?.isOwner ) return;
    if ( item.parent === actor ) return;
    // From the Party's shared inventory: move it, don't copy it.
    if ( item.parent?.type === "party" ) return game.runekin.Party.transfer(item, actor);
    const itemData = item.toObject();
    if ( item.type === "archetype" ) {
      itemData.system.equipped = !actor.system.archetype;
    }
    const [created] = await actor.createEmbeddedDocuments("Item", [itemData]);
    return created;
  }
}
