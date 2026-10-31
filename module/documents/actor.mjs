import { RUNEKIN } from "../config.mjs";
import { runekinTest } from "../dice.mjs";

export class RunekinActor extends Actor {

  /** Player characters link their tokens to the actor by default. */
  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if ( allowed === false ) return false;
    if ( (this.type === "tamer") && !foundry.utils.hasProperty(data, "prototypeToken.actorLink") ) {
      this.updateSource({ "prototypeToken.actorLink": true, "prototypeToken.disposition": CONST.TOKEN_DISPOSITIONS.FRIENDLY });
    }
    // A Party is one token for the whole group.
    if ( (this.type === "party") && !foundry.utils.hasProperty(data, "prototypeToken.actorLink") ) {
      this.updateSource({ "prototypeToken.actorLink": true, "prototypeToken.disposition": CONST.TOKEN_DISPOSITIONS.FRIENDLY,
        "img": data.img ?? "icons/environment/people/group.webp" });
    }
    // A Safe Haven is one place on the World Map: link its token and show its name.
    if ( (this.type === "haven") && !foundry.utils.hasProperty(data, "prototypeToken.actorLink") ) {
      this.updateSource({ "prototypeToken.actorLink": true, "prototypeToken.disposition": CONST.TOKEN_DISPOSITIONS.NEUTRAL,
        "prototypeToken.displayName": CONST.TOKEN_DISPLAY_MODES.HOVER, "img": data.img ?? "icons/environment/settlement/village.webp" });
    }
  }

  /* -------------------------------------------- */
  /*  Tests                                       */
  /* -------------------------------------------- */

  /** Roll Attribute + Skill. */
  rollSkill(skill, options = {}) {
    const attribute = this.system.skills[skill]?.attribute;
    if ( !attribute ) return null;
    return runekinTest({ actor: this, attribute, skill, ...options });
  }

  /** Roll the Attribute alone. */
  rollAttribute(attribute, options = {}) {
    return runekinTest({ actor: this, attribute, ...options });
  }

  /** Forego Movement to make an Intellect or Presence Test and regain Energy equal to Successes. */
  async focus() {
    const attribute = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.localize("RUNEKIN.Action.Focus") },
      content: `<p>${game.i18n.localize("RUNEKIN.Action.FocusHint")}</p>`,
      rejectClose: false,
      buttons: [
        { action: "intellect", label: game.i18n.localize(RUNEKIN.attributes.intellect), default: true },
        { action: "presence", label: game.i18n.localize(RUNEKIN.attributes.presence) }
      ]
    });
    if ( !attribute ) return null;
    return runekinTest({ actor: this, attribute, purpose: "focus", prompt: false,
      label: `${game.i18n.localize("RUNEKIN.Action.Focus")} (${game.i18n.localize(RUNEKIN.attributes[attribute])})` });
  }

  /* -------------------------------------------- */
  /*  Damage                                      */
  /* -------------------------------------------- */

  /**
   * Apply damage of a type, modified last by Affinities.
   * @returns {Promise<number>} Health change applied (negative = damage)
   */
  async applyDamage(amount, type = "mundane") {
    const affinity = this.system.resolvedAffinities?.[type] ?? "normal";
    let delta;
    switch ( affinity ) {
      case "weak": delta = -amount * 2; break;
      case "resistant": delta = -Math.floor(amount / 2); break;
      case "immune": delta = 0; break;
      case "absorbant": delta = amount; break;
      default: delta = -amount;
    }
    // Broken: the next damage taken is increased by CV, after all other modifiers. Then it's gone.
    const broken = this.system.conditions?.broken;
    let brokenNote = "";
    if ( broken && (delta < 0) ) {
      delta -= broken.cv;
      brokenNote = game.i18n.format("RUNEKIN.Condition.BrokenUsed", { n: broken.cv });
      await game.runekin.Conditions.consume(this, "broken");
    }
    const hp = this.system.health;
    await this.update({ "system.health.value": Math.clamp(hp.value + delta, 0, hp.max) });
    const affLabel = game.i18n.localize(RUNEKIN.affinities[affinity]);
    const typeLabel = game.i18n.localize(RUNEKIN.damageTypes[type]);
    ui.notifications.info(game.i18n.format("RUNEKIN.Notify.Damage", { name: this.name, delta, type: typeLabel, affinity: affLabel }) + (brokenNote ? ` ${brokenNote}` : ""));
    return delta;
  }

  /* -------------------------------------------- */
  /*  Rest & Level                                */
  /* -------------------------------------------- */

  /**
   * Rest at a Safe Haven of the given Security Level. Recovers Health and Energy and,
   * for a Tamer with enough Exp, Levels Up.
   */
  async rest(security) {
    const sec = RUNEKIN.securityLevels[security];
    if ( !sec ) return;
    const actors = [this, ...(this.type === "tamer" ? this.system.partners : [])];
    for ( const a of actors ) {
      const s = a.system;
      const update = {
        "system.health.value": Math.min(s.health.max, s.health.value + Math.ceil(s.health.max * sec.recover)),
        "system.energy.value": Math.min(s.energy.max, s.energy.value + Math.ceil(s.energy.max * sec.recover))
      };
      if ( a.type === "tamer" && s.canLevelUp ) {
        update["system.level"] = s.level + 1;
        update["system.exp"] = s.exp - RUNEKIN.expPerLevel;
      }
      await a.update(update);
      // Resting removes Conditions: 1 / 2 / 3 / all by Security Level.
      if ( a.effects.some(e => e.conditionId) ) await game.runekin.Conditions.cleanse(a, sec.conditions);
    }
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<div class="runekin-card"><h3>${game.i18n.localize("RUNEKIN.Action.Rest")}</h3>
        <p>${game.i18n.format("RUNEKIN.Notify.Rested", { names: actors.map(a => a.name).join(", "), security })}</p></div>`
    });
  }

  /* -------------------------------------------- */
  /*  Evolution                                   */
  /* -------------------------------------------- */

  /**
   * Adopt a Form. Moving to a higher Stage spends the Form's Energy cost.
   * In combat, only one Stage higher than the current Stage is allowed.
   */
  /**
   * @param {string} formId
   * @param {object} [options]
   * @param {boolean} [options.force]  Ignore the Stage limit, the one-Stage rule and Energy (e.g. a Pressure effect)
   */
  async evolve(formId, { force = false } = {}) {
    if ( this.type !== "runekin" ) return;
    const form = this.items.get(formId);
    if ( !form || form.type !== "form" ) return;
    const sys = this.system;
    const target = RUNEKIN.stages[form.system.stage];
    const current = RUNEKIN.stages[sys.stage];
    const limit = RUNEKIN.stages[sys.stageLimit];

    if ( !force && (target.order > limit.order) ) {
      return ui.notifications.warn(game.i18n.format("RUNEKIN.Notify.StageLimit", { stage: game.i18n.localize(limit.label) }));
    }
    const evolving = target.order > current.order;
    if ( !force && evolving && this.inCombat && (target.order !== current.order + 1) ) {
      return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.OneStage"));
    }
    const cost = (evolving && !force) ? form.system.energyCost : 0;
    if ( cost > sys.energy.value ) {
      return ui.notifications.warn(game.i18n.format("RUNEKIN.Notify.NoEnergy", { cost }));
    }
    // Track the evolution line: evolving upward adds the current Form to the line;
    // changing to an equal or lower Stage drops everything at or above the new Stage.
    const lineIds = sys.lineage.map(f => f.id);
    const chain = (evolving ? lineIds : lineIds.slice(0, -1))
      .filter(id => this.items.get(id)?.system.order < form.system.order);
    await this.update({
      "system.activeForm": form.id,
      "system.evolutionChain": chain,
      "system.energy.value": sys.energy.value - cost
    }, { runekinEvolving: true });
    // Resize and re-skin first, so the animation plays over the new token.
    await this.applyFormAppearance(form);
    const extra = cost ? ` · −${cost} ${game.i18n.localize("RUNEKIN.Energy")}` : "";
    const kind = evolving ? "evolve" : (target.order < current.order ? "devolve" : "change");
    await this.announceForm(form, kind, extra);
  }

  /**
   * Post the chat card for a Form change. Every client that receives it plays the
   * sound and the token animation (see fx.mjs), so this works for all players.
   * @param {Item} form
   * @param {"evolve"|"devolve"|"change"|"revert"} kind
   */
  async announceForm(form, kind, extra = "") {
    const stage = RUNEKIN.stages[form.system.stage];
    const key = { evolve: "RUNEKIN.Notify.Evolved", devolve: "RUNEKIN.Notify.Devolved",
      change: "RUNEKIN.Notify.Changed", revert: "RUNEKIN.Notify.Reverted" }[kind];
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this }),
      content: `<div class="runekin-card evolve"><img src="${form.img}" width="48" height="48">
        <h3>${game.i18n.format(key, { name: this.name, form: form.name })}</h3>
        <p>${game.i18n.localize(stage.label)} · d${stage.die} · ${game.i18n.format("RUNEKIN.SizeShort", { n: form.system.size })}${extra}</p></div>`,
      flags: { runekin: { formChange: {
        actorUuid: this.uuid,
        actorId: this.id,
        tokenUuid: this.token?.uuid ?? null,
        stage: form.system.stage,
        kind,
        sound: form.system.sound || null
      } } }
    });
  }

  /**
   * Make the Runekin look like its Form: portrait, token art and token size, on the
   * prototype token and on every placed token of this actor.
   */
  async applyFormAppearance(form) {
    if ( !form || !this.isOwner ) return;
    const defaultIcon = Item.implementation.DEFAULT_ICON ?? "icons/svg/item-bag.svg";
    const hasArt = form.img && (form.img !== defaultIcon);
    const tokenSrc = form.system.tokenImg || (hasArt ? form.img : null);
    const size = form.system.size || 1;
    const tokenChanges = { width: size, height: size };
    if ( tokenSrc ) tokenChanges["texture.src"] = tokenSrc;

    // Unlinked token: only this token and its own actor change.
    if ( this.isToken ) {
      if ( hasArt ) await this.update({ img: form.img }, { runekinAppearance: true });
      return this.token.update({ ...tokenChanges, ...RunekinActor.recentredPosition(this.token, size) }, { animate: false });
    }

    const actorChanges = { "prototypeToken.width": size, "prototypeToken.height": size };
    if ( hasArt ) actorChanges.img = form.img;
    if ( tokenSrc ) actorChanges["prototypeToken.texture.src"] = tokenSrc;
    await this.update(actorChanges, { runekinAppearance: true });

    for ( const scene of game.scenes ) {
      const updates = scene.tokens
        .filter(t => t.actorLink && (t.actorId === this.id))
        .map(t => ({ _id: t.id, ...tokenChanges, ...RunekinActor.recentredPosition(t, size) }));
      if ( !updates.length ) continue;
      try { await scene.updateEmbeddedDocuments("Token", updates, { animate: false }); }
      catch(err) { console.warn(`Runekin | Couldn't resize ${this.name}'s token in ${scene.name}`, err); }
    }
  }

  /**
   * Where a token's top-left corner should go when it changes to `size` hexes, so that
   * the new token is centred where the old one was, then snapped to the scene's grid.
   * Uses Foundry's own size and snapping rules, so hex shapes and even sizes
   * (whose centre falls between hexes) land in the right place.
   * @param {TokenDocument} doc
   * @param {number} size
   * @returns {{x: number, y: number}}
   */
  static recentredPosition(doc, size) {
    if ( (doc.width === size) && (doc.height === size) ) return {};
    const scene = doc.parent;
    const grid = scene?.grid;
    if ( !grid ) return {};
    const sizeX = grid.sizeX ?? grid.size;
    const sizeY = grid.sizeY ?? grid.size;
    const pxOf = (w, h) => (typeof doc.getSize === "function")
      ? doc.getSize({ width: w, height: h })
      : { width: w * sizeX, height: h * sizeY };

    // Centre of the token as it is now.
    const oldPx = pxOf(doc.width, doc.height);
    const center = (typeof doc.getCenterPoint === "function")
      ? doc.getCenterPoint()
      : { x: doc.x + (oldPx.width / 2), y: doc.y + (oldPx.height / 2) };

    // Top-left that puts the resized token's centre on the same spot.
    const newPx = pxOf(size, size);
    const target = { x: center.x - (newPx.width / 2), y: center.y - (newPx.height / 2) };

    // Snap to the grid the way Foundry snaps a token of that size.
    let snapped = target;
    if ( typeof doc.getSnappedPosition === "function" ) {
      snapped = doc.getSnappedPosition({ ...target, width: size, height: size });
    } else if ( grid.type !== CONST.GRID_TYPES.GRIDLESS ) {
      const M = CONST.GRID_SNAPPING_MODES;
      snapped = grid.getSnappedPoint(target, { mode: M.TOP_LEFT_CORNER ?? M.CORNER });
    }
    return { x: Math.round(snapped.x), y: Math.round(snapped.y) };
  }

  /** Copy the linked Tamer's Attribute totals into this Runekin's base Attributes. */
  async mirrorTamer() {
    const tamer = this.system.tamerActor;
    if ( !tamer ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.NoTamer"));
    const update = {};
    for ( const k of Object.keys(RUNEKIN.attributes) ) update[`system.attributes.${k}.value`] = tamer.system.attributes[k].total - (Number(tamer.system.buffs?.attributes?.[k]) || 0);   // temporary effects aren't copied
    return this.update(update);
  }

  /* -------------------------------------------- */
  /*  Form Abilities                              */
  /* -------------------------------------------- */

  /**
   * Abilities this Runekin should have from its Forms: every filled slot, at or below
   * its Level, on the current Form and on each earlier Form in its evolution line.
   * @returns {{formId: string, level: number, uuid: string}[]}
   */
  get formAbilityGrants() {
    if ( this.type !== "runekin" ) return [];
    const level = this.system.effectiveLevel;
    return this.system.lineage.flatMap(f => f.system.slots
      .filter(slot => slot.uuid && (slot.level <= level))
      .map(slot => ({ formId: f.id, level: slot.level, uuid: slot.uuid })));
  }

  /** Make the Runekin's Form-granted Abilities match its evolution line and Level. */
  syncFormAbilities() {
    this._formSync = (this._formSync ?? Promise.resolve())
      .then(() => this._syncFormAbilities())
      .catch(err => console.error("Runekin | Form ability sync failed", err));
    return this._formSync;
  }

  async _syncFormAbilities() {
    if ( (this.type !== "runekin") || !this.isOwner ) return;
    const wanted = this.formAbilityGrants;
    const key = (formId, uuid) => `${formId}|${uuid}`;
    const wantedKeys = new Set(wanted.map(w => key(w.formId, w.uuid)));
    const granted = this.items.filter(i => i.getFlag("runekin", "grantedByForm"));
    const haveKeys = new Set(granted.map(i => key(i.getFlag("runekin", "grantedByForm"), i.getFlag("runekin", "sourceUuid"))));

    const toDelete = granted
      .filter(i => !wantedKeys.has(key(i.getFlag("runekin", "grantedByForm"), i.getFlag("runekin", "sourceUuid"))))
      .map(i => i.id);

    const toCreate = [];
    for ( const w of wanted ) {
      if ( haveKeys.has(key(w.formId, w.uuid)) ) continue;
      const src = await fromUuid(w.uuid);
      if ( !src || (src.type !== "ability") ) continue;
      const data = src.toObject();
      delete data._id;
      data.system.user = "runekin";
      foundry.utils.setProperty(data, "flags.runekin", { grantedByForm: w.formId, formLevel: w.level, sourceUuid: w.uuid });
      toCreate.push(data);
    }
    if ( toDelete.length ) await this.deleteEmbeddedDocuments("Item", toDelete);
    if ( toCreate.length ) await this.createEmbeddedDocuments("Item", toCreate);
  }

  /* -------------------------------------------- */
  /*  Gear Abilities                              */
  /* -------------------------------------------- */

  /** Make Abilities granted by equipped Accessories match what is equipped. */
  syncGearAbilities() {
    this._gearSync = (this._gearSync ?? Promise.resolve())
      .then(() => this._syncGearAbilities())
      .catch(err => console.error("Runekin | Gear ability sync failed", err));
    return this._gearSync;
  }

  async _syncGearAbilities() {
    if ( !this.isOwner ) return;
    const wanted = this.items
      .filter(i => (i.type === "equipment") && i.system.active && i.system.rules.grant && i.system.grantAbility)
      .map(i => ({ itemId: i.id, uuid: i.system.grantAbility }));
    const key = (id, uuid) => `${id}|${uuid}`;
    const wantedKeys = new Set(wanted.map(w => key(w.itemId, w.uuid)));
    const granted = this.items.filter(i => i.getFlag("runekin", "grantedByGear"));
    const haveKeys = new Set(granted.map(i => key(i.getFlag("runekin", "grantedByGear"), i.getFlag("runekin", "sourceUuid"))));

    const toDelete = granted
      .filter(i => !wantedKeys.has(key(i.getFlag("runekin", "grantedByGear"), i.getFlag("runekin", "sourceUuid"))))
      .map(i => i.id);
    const toCreate = [];
    for ( const w of wanted ) {
      if ( haveKeys.has(key(w.itemId, w.uuid)) ) continue;
      const src = await fromUuid(w.uuid);
      if ( !src || (src.type !== "ability") ) continue;
      const data = src.toObject();
      delete data._id;
      data.system.user = this.type;
      foundry.utils.setProperty(data, "flags.runekin", { grantedByGear: w.itemId, sourceUuid: w.uuid });
      toCreate.push(data);
    }
    if ( toDelete.length ) await this.deleteEmbeddedDocuments("Item", toDelete);
    if ( toCreate.length ) await this.createEmbeddedDocuments("Item", toCreate);
  }

  /* -------------------------------------------- */
  /*  Healing                                     */
  /* -------------------------------------------- */

  /** Restore Health and/or Energy, capped at their maximums. */
  async restore({ health = 0, energy = 0 } = {}) {
    const s = this.system;
    const update = {};
    if ( health ) update["system.health.value"] = Math.min(s.health.max, s.health.value + health);
    if ( energy ) update["system.energy.value"] = Math.min(s.energy.max, s.energy.value + energy);
    if ( foundry.utils.isEmpty(update) ) return;
    await this.update(update);
    ui.notifications.info(game.i18n.format("RUNEKIN.Notify.Restored", { name: this.name, health, energy }));
  }

  /* -------------------------------------------- */
  /*  Archetypes                                  */
  /* -------------------------------------------- */

  /** Equip one Archetype (unequipping any other), then grant its Abilities. */
  async equipArchetype(itemId) {
    if ( this.type !== "tamer" ) return;
    const updates = this.items.filter(i => i.type === "archetype").map(i => ({
      _id: i.id, "system.equipped": i.id === itemId ? !i.system.equipped : false
    }));
    return this.updateEmbeddedDocuments("Item", updates);
  }

  /** Let the player pick one of the world's Archetypes and equip a copy of it. */
  async chooseArchetype() {
    const options = game.items.filter(i => i.type === "archetype");
    if ( !options.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.NoArchetypes"));
    const id = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.localize("RUNEKIN.ChooseArchetype") },
      content: `<p>${game.i18n.localize("RUNEKIN.ChooseArchetypeHint")}</p>`,
      buttons: options.map(i => ({ action: i.id, label: i.name })),
      rejectClose: false
    });
    const source = id ? game.items.get(id) : null;
    if ( !source ) return;
    const data = source.toObject();
    data.system.equipped = true;
    foundry.utils.setProperty(data, "_stats.compendiumSource", source.uuid);
    const old = this.items.filter(i => i.type === "archetype").map(i => ({ _id: i.id, "system.equipped": false }));
    if ( old.length ) await this.updateEmbeddedDocuments("Item", old);
    return this.createEmbeddedDocuments("Item", [data]);
  }

  /**
   * Make the Tamer's granted Abilities match its equipped Archetype and Level:
   * add any listed Ability whose Level has been reached, remove ones granted by
   * an Archetype that is no longer equipped.
   */
  syncArchetypeAbilities() {
    // Serialise: several item hooks can fire at once (e.g. swapping Archetypes).
    this._archetypeSync = (this._archetypeSync ?? Promise.resolve())
      .then(() => this._syncArchetypeAbilities())
      .catch(err => console.error("Runekin | Archetype sync failed", err));
    return this._archetypeSync;
  }

  async _syncArchetypeAbilities() {
    if ( (this.type !== "tamer") || !this.isOwner ) return;
    const archetype = this.system.archetype;
    const level = this.system.level;
    const granted = this.items.filter(i => i.getFlag("runekin", "grantedBy"));

    const toDelete = granted.filter(i => i.getFlag("runekin", "grantedBy") !== archetype?.id).map(i => i.id);

    const toCreate = [];
    for ( const entry of archetype?.system.abilities ?? [] ) {
      if ( entry.level > level ) continue;
      const already = granted.some(i => (i.getFlag("runekin", "grantedBy") === archetype.id)
        && (i.getFlag("runekin", "sourceUuid") === entry.uuid));
      if ( already ) continue;
      const src = await fromUuid(entry.uuid);
      if ( !src || (src.type !== "ability") ) continue;
      const data = src.toObject();
      delete data._id;
      foundry.utils.setProperty(data, "flags.runekin", { grantedBy: archetype.id, sourceUuid: entry.uuid });
      toCreate.push(data);
    }
    if ( toDelete.length ) await this.deleteEmbeddedDocuments("Item", toDelete);
    if ( toCreate.length ) {
      await this.createEmbeddedDocuments("Item", toCreate);
      ui.notifications.info(game.i18n.format("RUNEKIN.Notify.Granted", { n: toCreate.length, name: this.name }));
    }
  }

  /* -------------------------------------------- */
  /*  Partnership                                 */
  /* -------------------------------------------- */

  /** The Tamer and Runekin pair this actor belongs to. */
  get partnership() {
    if ( this.type === "tamer" ) return { tamer: this, runekin: this.system.partners[0] ?? null };
    return { tamer: this.system.tamerActor ?? null, runekin: this };
  }

  /** Create a new Runekin actor linked to this Tamer, with the same ownership. */
  async createPartner() {
    if ( this.type !== "tamer" ) return;
    const runekin = await Actor.implementation.create({
      name: game.i18n.format("RUNEKIN.PartnerOf", { name: this.name }),
      type: "runekin",
      folder: this.folder?.id ?? null,
      ownership: foundry.utils.deepClone(this.ownership),
      system: {
        tamer: this.uuid,
        attributes: Object.fromEntries(Object.keys(RUNEKIN.attributes).map(k => [k, { value: this.system.attributes[k].total }]))
      },
      prototypeToken: { actorLink: true, disposition: this.prototypeToken.disposition }
    });
    return runekin;
  }
}
