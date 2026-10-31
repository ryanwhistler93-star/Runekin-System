import { RUNEKIN } from "./config.mjs";

/**
 * Conditions and other Active Effects.
 *
 * Conditions are status effects (Token HUD, chat commands, Fantastic Successes) carrying
 * flags.runekin.cv (their Condition Value) and flags.runekin.turns (Turns left; 0 = until removed).
 * At the end of a creature's Turn in combat, its Poisoned / Disorientated effects happen and its
 * Conditions count down. Other effects (buffs, debuffs) are ordinary Active Effects, which can sit on
 * items (applied while equipped / active) or be applied to targets from an item's chat card.
 */

/* -------------------------------------------- */
/*  Document class                              */
/* -------------------------------------------- */

export class RunekinActiveEffect extends ActiveEffect {

  /** Effects on gear only apply while it's equipped; on Archetypes while equipped; on Forms while active. */
  get isSuppressed() {
    const item = this.parent;
    if ( !(item instanceof Item) || !this.transfer ) return false;
    const sys = item.system;
    if ( item.type === "equipment" ) return !sys.active;
    if ( item.type === "archetype" ) return !sys.equipped;
    if ( item.type === "form" ) return item.actor?.system.activeForm !== item.id;
    return false;
  }

  /** The rulebook Condition this effect is, if any. */
  get conditionId() {
    for ( const s of this.statuses ?? [] ) if ( s in RUNEKIN.conditions ) return s;
    return null;
  }

  get cv() { return Number(this.getFlag("runekin", "cv")) || 0; }
  get turnsLeft() { return Number(this.getFlag("runekin", "turns")) || 0; }
}

/* -------------------------------------------- */
/*  Conditions                                  */
/* -------------------------------------------- */

export const Conditions = {

  /** Status effects for the Token HUD: the rulebook Conditions, then Unconscious and Dead. */
  registerStatusEffects() {
    const L = k => game.i18n.localize(k);
    CONFIG.statusEffects = [
      ...Object.entries(RUNEKIN.conditions).map(([id, c]) => ({
        id, name: `RUNEKIN.Condition.${id}.name`, img: c.icon,
        description: `RUNEKIN.Condition.${id}.text`
      })),
      ...Object.entries(RUNEKIN.otherStatuses).map(([id, c]) => ({ id, name: `RUNEKIN.Status.${id}`, img: c.icon }))
    ];
    CONFIG.specialStatusEffects.DEFEATED = "dead";
    void L;
  },

  label(id) { return game.i18n.localize(`RUNEKIN.Condition.${id}.name`); },

  /** The effect for a Condition on an actor (its own effects), or null. */
  effect(actor, id) {
    return actor?.effects.find(e => e.statuses?.has(id)) ?? null;
  },

  cv(actor, id) { return actor?.system.conditions?.[id]?.cv ?? 0; },

  has(actor, id) { return !!actor?.system.conditions?.[id]; },

  /**
   * Put a Condition on an actor (replacing the same Condition if it's already there).
   * @param {Actor} actor
   * @param {string} id
   * @param {object} [o]
   * @param {number} [o.cv]      Condition Value (default: the actor's own CV by Level)
   * @param {number} [o.turns]   Turns it lasts (0 = until removed)
   * @param {string} [o.origin]  UUID of what caused it
   */
  async apply(actor, id, { cv = null, turns = RUNEKIN.conditionTurns, origin = null } = {}) {
    if ( !actor || !(id in RUNEKIN.conditions) ) return null;
    cv ??= actor.system.conditionValue ?? 0;
    const existing = this.effect(actor, id);
    const flags = { runekin: { cv, turns } };
    if ( existing ) return existing.update({ flags, ...(origin ? { origin } : {}) });
    const data = foundry.utils.mergeObject(await ActiveEffect.implementation.fromStatusEffect(id), { flags, origin });
    return actor.createEmbeddedDocuments("ActiveEffect", [data]);
  },

  async remove(actor, id) {
    const e = this.effect(actor, id);
    if ( e ) await e.delete();
  },

  /**
   * Remove up to `n` Conditions (e.g. when Resting, or a cleanse button). If that covers all of
   * them they're simply removed; otherwise the actor's owner chooses which ones go.
   */
  async cleanse(actor, n = Infinity) {
    const conds = actor?.effects.filter(e => e.conditionId) ?? [];
    if ( !conds.length || (n <= 0) ) return 0;
    if ( n >= conds.length ) {
      await actor.deleteEmbeddedDocuments("ActiveEffect", conds.map(e => e.id));
      return conds.length;
    }
    const chooser = this.chooserFor(actor);
    if ( !chooser ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Condition.NoChooser"));
    if ( chooser === game.user ) return this.chooseAndRemove(actor, n);
    game.socket.emit("system.runekin", { action: "chooseCleanse", targetUser: chooser.id, uuid: actor.uuid, n });
    ui.notifications.info(game.i18n.format("RUNEKIN.Condition.ChooserAsked", { user: chooser.name, name: actor.name, n }));
    return null;
  },

  /**
   * Who picks which Conditions to remove: a connected player who owns the actor (its player first,
   * or the player of its Tamer), else the active GM.
   */
  chooserFor(actor) {
    const owners = game.users.filter(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
    const tamer = actor.type === "runekin" ? actor.system.tamerActor : null;
    return owners.find(u => u.character === actor) ?? owners.find(u => tamer && (u.character === tamer))
      ?? owners[0] ?? game.users.activeGM ?? null;
  },

  /** Ask this user which `n` Conditions to remove from the actor, then remove them. */
  async chooseAndRemove(actor, n) {
    if ( !actor?.isOwner ) return 0;
    const conds = actor.effects.filter(e => e.conditionId);
    if ( n >= conds.length ) return this.cleanse(actor, n);
    const L = k => game.i18n.localize(k);
    const rows = conds.map(e => `<label class="cleanse-row">
        <input type="checkbox" name="pick" value="${e.id}">
        <img src="${e.img}" width="24" height="24" alt="">
        <span class="cname" data-tooltip="${foundry.utils.escapeHTML(L(`RUNEKIN.Condition.${e.conditionId}.text`))}">${foundry.utils.escapeHTML(L(`RUNEKIN.Condition.${e.conditionId}.name`))}</span>
        <span class="cmeta">CV ${e.cv}${e.turnsLeft ? ` · ${game.i18n.format("RUNEKIN.Cmd.Turns", { n: e.turnsLeft })}` : ""}</span>
      </label>`).join("");
    const picked = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.format("RUNEKIN.Condition.ChooseTitle", { name: actor.name }), icon: "fa-solid fa-hand-sparkles" },
      position: { width: 380 },
      content: `<div class="runekin-roll-dialog runekin-cleanse">
        <p>${game.i18n.format("RUNEKIN.Condition.ChooseHint", { n })}</p>${rows}
        <p class="hint cleanse-count">0 / ${n}</p></div>`,
      render: (event, dialog) => {
        const el = dialog.element ?? dialog;
        const boxes = [...el.querySelectorAll("input[name=pick]")];
        const update = () => {
          const count = boxes.filter(b => b.checked).length;
          for ( const b of boxes ) b.disabled = !b.checked && (count >= n);
          const c = el.querySelector(".cleanse-count");
          if ( c ) c.textContent = `${count} / ${n}`;
        };
        boxes.forEach(b => b.addEventListener("change", update));
      },
      rejectClose: false,
      buttons: [{
        action: "remove", label: L("RUNEKIN.Condition.RemoveSelected"), icon: "fa-solid fa-hand-sparkles", default: true,
        callback: (event, button) => [...button.form.querySelectorAll("input[name=pick]:checked")].map(b => b.value).slice(0, n)
      }, { action: "keep", label: L("RUNEKIN.Condition.KeepAll") }]
    });
    const ids = Array.isArray(picked) ? picked.filter(id => actor.effects.has(id)) : [];
    if ( !ids.length ) return 0;
    const names = ids.map(id => actor.effects.get(id)?.name).filter(Boolean);
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    await this._note(actor, game.i18n.format("RUNEKIN.Condition.Cleansed", { name: actor.name, list: names.join(", ") }));
    return ids.length;
  },

  /** "Consume" a one-shot Condition (Broken, Weakened, Hampered) once it has done its thing. */
  async consume(actor, id) {
    if ( !actor?.isOwner && !game.user.isGM ) return;
    return this.remove(actor, id);
  },

  /* -------------------------------------------- */
  /*  Hooks                                       */
  /* -------------------------------------------- */

  register() {
    // Conditions toggled on from the Token HUD get the creature's CV and a one-Turn duration.
    Hooks.on("preCreateActiveEffect", (effect, data) => {
      const id = [...(effect.statuses ?? [])].find(s => s in RUNEKIN.conditions);
      if ( !id ) return;
      const actor = effect.parent instanceof Actor ? effect.parent : null;
      const updates = {};
      if ( effect.getFlag("runekin", "cv") === undefined ) updates["flags.runekin.cv"] = actor?.system.conditionValue ?? 0;
      if ( effect.getFlag("runekin", "turns") === undefined ) updates["flags.runekin.turns"] = RUNEKIN.conditionTurns;
      if ( !foundry.utils.isEmpty(updates) ) effect.updateSource(updates);
    });

    Hooks.on("updateCombat", (combat, changes) => this._onCombatUpdate(combat, changes));

    // Held: block movement (players) until the Strength Test is passed. Burning: remember where it started.
    Hooks.on("preUpdateToken", (token, changes, options) => {
      if ( !("x" in changes) && !("y" in changes) ) return;
      const actor = token.actor;
      if ( !actor?.system?.conditions ) return;
      if ( actor.system.conditions.held && !game.user.isGM && !options.runekinForced ) {
        ui.notifications.warn(game.i18n.format("RUNEKIN.Condition.HeldBlocked", { name: token.name, cv: actor.system.conditions.held.cv }));
        return false;
      }
      if ( actor.system.conditions.burning ) {
        options.runekinFrom = { x: token.x, y: token.y };
      }
    });
    Hooks.on("updateToken", (token, changes, options) => this._onTokenMoved(token, changes, options));

    // Effect editor: suggest this system's keys.
    Hooks.on("renderActiveEffectConfig", (app, html) => this._effectKeySuggestions(html));
  },

  /** Burning: CV Fire damage for every Space moved (active GM applies it once). */
  async _onTokenMoved(token, changes, options) {
    if ( !game.user.isActiveGM || !options.runekinFrom ) return;
    const actor = token.actor;
    const burning = actor?.system.conditions?.burning;
    if ( !burning || !token.parent ) return;
    const grid = token.parent.grid;
    const w = token.width * (grid.sizeX ?? grid.size);
    const h = token.height * (grid.sizeY ?? grid.size);
    const from = { x: options.runekinFrom.x + (w / 2), y: options.runekinFrom.y + (h / 2) };
    const to = { x: token.x + (w / 2), y: token.y + (h / 2) };
    let spaces = 0;
    try { spaces = grid.measurePath([from, to]).spaces; } catch {
      spaces = Math.max(0, grid.getDirectPath([grid.getOffset(from), grid.getOffset(to)]).length - 1);
    }
    if ( spaces <= 0 ) return;
    const amount = burning.cv * spaces;
    await actor.applyDamage(amount, "fire");
    await this._note(actor, game.i18n.format("RUNEKIN.Condition.BurningTick", { name: actor.name, n: amount, spaces }));
  },

  /** A Turn ended: end-of-Turn Conditions, then count down. Runs on the active GM only. */
  async _onCombatUpdate(combat, changes) {
    if ( !game.user.isActiveGM ) return;
    if ( !("turn" in changes) && !("round" in changes) ) return;
    const prevId = combat.previous?.combatantId;
    const combatant = prevId ? combat.combatants.get(prevId) : null;
    const actor = combatant?.actor;
    if ( !actor || !actor.system?.conditions ) return;
    const conds = actor.system.conditions;

    if ( conds.poisoned ) {
      await actor.applyDamage(conds.poisoned.cv, "nature");
      await this._note(actor, game.i18n.format("RUNEKIN.Condition.PoisonTick", { name: actor.name, n: conds.poisoned.cv }));
    }
    if ( conds.disorientated && combatant.token?.object ) {
      await this._stumble(combatant.token.object, conds.disorientated.cv);
    }

    // Count down this creature's Conditions and timed effects.
    const remove = [];
    const updates = [];
    for ( const e of actor.effects ) {
      const turns = Number(e.getFlag("runekin", "turns")) || 0;
      if ( turns > 0 ) {
        if ( turns <= 1 ) remove.push(e.id);
        else updates.push({ _id: e.id, "flags.runekin.turns": turns - 1 });
      } else if ( e.duration?.type && (e.duration.type !== "none") && (e.duration.remaining !== null) && (e.duration.remaining <= 0) ) {
        remove.push(e.id);
      }
    }
    if ( updates.length ) await actor.updateEmbeddedDocuments("ActiveEffect", updates);
    if ( remove.length ) {
      const names = remove.map(id => actor.effects.get(id)?.name).filter(Boolean);
      await actor.deleteEmbeddedDocuments("ActiveEffect", remove);
      await this._note(actor, game.i18n.format("RUNEKIN.Condition.Expired", { name: actor.name, list: names.join(", ") }));
    }
  },

  /** Disorientated: move CV Spaces in a random direction (stopping at walls and tokens). */
  async _stumble(token, cv) {
    const grid = canvas.grid;
    if ( !grid || (token.document.parent !== canvas.scene) ) return;
    const flat = c => ({ i: c.i, j: c.j });
    const key = c => `${c.i},${c.j}`;
    const start = flat(grid.getOffset(token.center));
    const around = grid.getAdjacentOffsets(start).map(flat)
      .filter((c, i, arr) => arr.findIndex(o => key(o) === key(c)) === i && key(c) !== key(start));
    if ( !around.length ) return;
    const pick = around[Math.floor(Math.random() * around.length)];
    const p0 = grid.getCenterPoint(start);
    const p1 = grid.getCenterPoint(pick);
    const v = { x: p1.x - p0.x, y: p1.y - p0.y };
    const occupied = new Set(canvas.tokens.placeables.filter(t => t !== token).map(t => key(flat(grid.getOffset(t.center)))));
    let here = start;
    let herePt = p0;
    for ( let n = 0; n < cv; n++ ) {
      const want = { x: herePt.x + v.x, y: herePt.y + v.y };
      const next = flat(grid.getOffset(want));
      const nextPt = grid.getCenterPoint(next);
      if ( occupied.has(key(next)) || (key(next) === key(here)) ) break;
      const backend = CONFIG.Canvas.polygonBackends?.move;
      if ( backend?.testCollision?.(herePt, nextPt, { type: "move", mode: "any" }) ) break;
      here = next;
      herePt = nextPt;
    }
    if ( key(here) === key(start) ) return;
    const { centredOn } = await import("./encounter.mjs");
    await token.document.update(centredOn(token.document, herePt), { runekinForced: true });
    await this._note(token.actor, game.i18n.format("RUNEKIN.Condition.Stumble", { name: token.name, n: cv }));
  },

  async _note(actor, text) {
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="runekin-card condition-note"><p>${text}</p></div>`
    });
  },

  _effectKeySuggestions(html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if ( !root ) return;
    let list = root.querySelector("datalist#runekin-effect-keys");
    if ( !list ) {
      list = document.createElement("datalist");
      list.id = "runekin-effect-keys";
      list.innerHTML = RUNEKIN.effectKeys().map(([k, label]) =>
        `<option value="${k}">${foundry.utils.escapeHTML(label)}</option>`).join("");
      root.appendChild(list);
    }
    for ( const input of root.querySelectorAll("input[name$='.key']") ) input.setAttribute("list", "runekin-effect-keys");
  },

  /* -------------------------------------------- */
  /*  Applying an item's effects to targets       */
  /* -------------------------------------------- */

  /** Effects an item applies to others (not transferred to its owner). */
  targetEffects(item) {
    return item?.effects?.filter(e => !e.transfer) ?? [];
  },

  /** Chat-card buttons for an item's target effects. */
  buttonsFor(item) {
    return this.targetEffects(item).map(e =>
      `<button type="button" data-runekin-effect="${e.uuid}"><img src="${e.img}" width="16" height="16" alt=""> ${foundry.utils.escapeHTML(e.name)}</button>`).join("");
  },

  /** Copy an effect onto the selected (or targeted) tokens' actors. */
  async applyToTokens(effectUuid) {
    const effect = await fromUuid(effectUuid);
    if ( !effect ) return;
    let tokens = canvas.tokens?.controlled ?? [];
    if ( !tokens.length ) tokens = [...game.user.targets];
    tokens = tokens.filter(t => t.actor);
    if ( !tokens.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.SelectToken"));
    const data = effect.toObject();
    delete data._id;
    data.transfer = false;
    data.origin = effect.parent?.uuid ?? effect.uuid;
    // Conditions carried by an item use its owner's CV unless the item set one.
    const id = [...(effect.statuses ?? [])].find(s => s in RUNEKIN.conditions);
    if ( id && (data.flags?.runekin?.cv === undefined) ) foundry.utils.setProperty(data, "flags.runekin.cv", effect.parent?.actor?.system.conditionValue ?? 0);
    for ( const t of tokens ) {
      if ( t.actor.isOwner ) await t.actor.createEmbeddedDocuments("ActiveEffect", [data]);
      else game.runekin.ChatCommands._toGM({ action: "effect", uuid: t.actor.uuid, data });
    }
    ui.notifications.info(game.i18n.format("RUNEKIN.Effect.Applied", { name: effect.name, targets: tokens.map(t => t.name).join(", ") }));
  }
};
