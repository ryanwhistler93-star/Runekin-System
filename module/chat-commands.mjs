import { RUNEKIN } from "./config.mjs";
import { runekinTest, testValueFor } from "./dice.mjs";
import { centredOn, pickPoints } from "./encounter.mjs";

/**
 * Inline chat / journal / description buttons:
 *
 *   [[damage:5:cold]]   [[damage:5d6:cold]]   [[damage:S:cold]]   [[damage:5dS:fire]]   [[damage:Sd6+2]]
 *   [[heal:4]]          [[heal:Sd4]]          [[energy:2]]
 *   [[move:3]]  push 3 hexes away from the speaker's token     [[move:2:pull]]  pull towards it
 *   [[move:3:any]]  the clicker picks a hex within 3
 *   [[test:athletics:7]]        Test that must reach a Test Value of 7
 *   [[test:athletics:hard]]     TV from the Hard table for the roller's Level
 *   [[test:guard|menace:S]]     contested: TV = the initiator's Successes (first Skill the roller has)
 *   [[test:agility]]            an Attribute alone, no TV
 * Any of them can take a label: [[damage:2d6:fire]]{Ember Burst}
 * Put a backslash in front to show the command as text instead of a button: \[[damage:5:cold]]
 *
 * S is the number of Successes on the Test card the button sits in (the Test made when using
 * that weapon / item / ability). Outside such a card, the clicker is asked for it.
 * Damage, healing, Energy and movement apply to selected tokens, or else targeted tokens.
 * Changes to tokens the clicker doesn't own are carried out by the GM (via the system socket).
 */

const KINDS = ["damage", "heal", "energy", "move", "test", "condition", "cleanse"];
const PATTERN = new RegExp(String.raw`(\\)?\[\[(${KINDS.join("|")}):([^\[\]]*?)\]\](?:\{([^}]+)\})?`, "gi");
const SOCKET = "system.runekin";

/* -------------------------------------------- */
/*  Pure helpers                                */
/* -------------------------------------------- */

/** Does a formula use S (the Test's Successes)? */
export const usesSuccesses = formula => /S/.test(formula);

/**
 * Put the Successes into a formula and check it's safe to roll.
 * "5dS" → "5d3", "Sd6" → "3d6", "S+2" → "3+2". Returns null if the result isn't a dice formula.
 */
export function resolveFormula(formula, successes = null) {
  let f = String(formula ?? "").replace(/\s+/g, "");
  if ( usesSuccesses(f) ) {
    if ( (successes === null) || (successes === undefined) ) return null;
    f = f.replace(/S/g, String(Math.max(0, Math.floor(successes))));
  }
  f = f.replace(/(^|[^\d)])d(\d)/gi, "$11d$2");               // "d6" → "1d6"
  if ( !f || !/^[\d+\-*/().d]+$/i.test(f) ) return null;
  if ( /\d+d0\b/i.test(f) ) f = f.replace(/(\d+)d0\b/gi, "0");   // "5d0" (no Successes) → 0
  return f;
}

/** Parse the inside of a [[kind:...]] command. Returns null if it doesn't make sense. */
export function parseCommand(kind, body) {
  const parts = String(body ?? "").split(":").map(s => s.trim());
  kind = kind.toLowerCase();
  if ( ["damage", "heal", "energy"].includes(kind) ) {
    const formula = parts[0];
    if ( !formula || (resolveFormula(formula, 1) === null) ) return null;
    if ( kind !== "damage" ) return { kind, formula };
    const t = (parts[1] || "mundane").toLowerCase();
    const type = Object.keys(RUNEKIN.damageTypes).find(k => k.toLowerCase() === t) ?? null;
    if ( !type ) return null;
    return { kind, formula, type };
  }
  if ( kind === "move" ) {
    const distance = Math.floor(Number(parts[0]));
    if ( !Number.isFinite(distance) || (distance < 1) ) return null;
    const mode = (parts[1] || "push").toLowerCase();
    if ( !["push", "pull", "any"].includes(mode) ) return null;
    return { kind, distance, mode };
  }
  if ( kind === "condition" ) {
    const id = (parts[0] || "").toLowerCase();
    if ( !(id in RUNEKIN.conditions) ) return null;
    const cv = parts[1] && (parts[1].toUpperCase() !== "CV") ? Number(parts[1]) : null;
    const turns = parts[2] ? Number(parts[2]) : null;
    if ( (cv !== null && (!Number.isFinite(cv) || cv < 0)) || (turns !== null && (!Number.isFinite(turns) || turns < 0)) ) return null;
    return { kind, id, cv, turns };
  }
  if ( kind === "cleanse" ) {
    const what = (parts[0] || "1").toLowerCase();
    if ( what === "all" ) return { kind, count: null, id: null };
    if ( /^\d+$/.test(what) ) return { kind, count: Number(what), id: null };
    if ( what in RUNEKIN.conditions ) return { kind, count: null, id: what };
    return null;
  }
  if ( kind === "test" ) {
    const options = (parts[0] || "").split("|").map(s => s.trim().toLowerCase()).filter(Boolean);
    if ( !options.length ) return null;
    const against = (parts[1] || "").trim();
    let tv = null;
    let difficulty = null;
    let contested = false;
    if ( against === "S" ) contested = true;
    else if ( /^\d+$/.test(against) ) tv = Number(against);
    else if ( against ) {
      difficulty = against.toLowerCase();
      if ( !(difficulty in RUNEKIN.testValues) ) return null;
    }
    return { kind, options, tv, difficulty, contested };
  }
  return null;
}

/** Find the Skill (or Attribute) an actor can roll for a list of options. */
export function pickSkill(system, options) {
  for ( const o of options ) {
    const skillKey = Object.keys(system.skills ?? {}).find(k => k.toLowerCase() === o);
    if ( skillKey ) return { skill: skillKey, attribute: system.skills[skillKey].attribute };
    const attrKey = Object.keys(system.attributes ?? {}).find(k => k.toLowerCase() === o);
    if ( attrKey ) return { skill: null, attribute: attrKey };
  }
  return null;
}

/* -------------------------------------------- */
/*  Enricher                                    */
/* -------------------------------------------- */

export const ChatCommands = {

  register() {
    CONFIG.TextEditor.enrichers.push({ id: "runekinCommands", pattern: PATTERN, enricher: (match, options) => this.enrich(match, options) });
  },

  ready() {
    document.body.addEventListener("click", ev => {
      const a = ev.target.closest("a.rk-cmd");
      if ( !a ) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.onClick(a, ev);
    });
    game.socket.on(SOCKET, data => this._onSocket(data));
  },

  enrich(match) {
    const [, escaped, kind, body, label] = match;
    // \[[...]] shows the command itself, for guides and examples.
    if ( escaped ) {
      const code = document.createElement("span");
      code.classList.add("rk-cmd-literal");
      code.textContent = match[0].slice(1);
      return code;
    }
    const cmd = parseCommand(kind, body);
    if ( !cmd ) {
      const span = document.createElement("span");
      span.classList.add("rk-cmd-invalid");
      span.dataset.tooltip = game.i18n.localize("RUNEKIN.Cmd.Invalid");
      span.textContent = match[0];
      return span;
    }
    const a = document.createElement("a");
    a.classList.add("rk-cmd", `rk-cmd-${cmd.kind}`);
    a.dataset.cmd = JSON.stringify(cmd);
    const L = k => game.i18n.localize(k);
    let icon = "";
    let text = "";
    switch ( cmd.kind ) {
      case "damage": {
        const color = RUNEKIN.damageColors?.[cmd.type];
        if ( color ) a.style.setProperty("--rk-cmd-color", color);
        icon = "fa-solid fa-burst";
        text = `${cmd.formula} ${L(RUNEKIN.damageTypes[cmd.type])}`;
        a.dataset.tooltip = game.i18n.format("RUNEKIN.Cmd.DamageTip", { formula: cmd.formula, type: L(RUNEKIN.damageTypes[cmd.type]) });
        break;
      }
      case "heal":
        icon = "fa-solid fa-heart-pulse";
        text = game.i18n.format("RUNEKIN.Cmd.Heal", { formula: cmd.formula });
        a.dataset.tooltip = L("RUNEKIN.Cmd.ApplyTip");
        break;
      case "energy":
        icon = "fa-solid fa-bolt";
        text = game.i18n.format("RUNEKIN.Cmd.Energy", { formula: cmd.formula });
        a.dataset.tooltip = L("RUNEKIN.Cmd.ApplyTip");
        break;
      case "move":
        icon = { push: "fa-solid fa-arrow-right-from-bracket", pull: "fa-solid fa-arrow-right-to-bracket", any: "fa-solid fa-up-down-left-right" }[cmd.mode];
        text = game.i18n.format(`RUNEKIN.Cmd.Move.${cmd.mode}`, { n: cmd.distance });
        a.dataset.tooltip = L(`RUNEKIN.Cmd.MoveTip.${cmd.mode}`);
        break;
      case "condition": {
        const c = RUNEKIN.conditions[cmd.id];
        a.style.setProperty("--rk-cmd-color", "#8a5a12");
        a.innerHTML = `<img src="${c.icon}" alt=""> `;
        const bits = [];
        if ( cmd.cv !== null ) bits.push(`CV ${cmd.cv}`);
        if ( cmd.turns !== null ) bits.push(game.i18n.format("RUNEKIN.Cmd.Turns", { n: cmd.turns }));
        a.append(label ? label : `${game.i18n.localize(`RUNEKIN.Condition.${cmd.id}.name`)}${bits.length ? ` (${bits.join(", ")})` : ""}`);
        a.dataset.tooltip = game.i18n.localize(`RUNEKIN.Condition.${cmd.id}.text`);
        return a;
      }
      case "cleanse":
        icon = "fa-solid fa-hand-sparkles";
        text = cmd.id ? game.i18n.format("RUNEKIN.Cmd.CleanseOne", { name: game.i18n.localize(`RUNEKIN.Condition.${cmd.id}.name`) })
          : cmd.count === null ? L("RUNEKIN.Cmd.CleanseAll") : game.i18n.format("RUNEKIN.Cmd.CleanseN", { n: cmd.count });
        a.dataset.tooltip = L("RUNEKIN.Cmd.ApplyTip");
        break;
      case "test": {
        icon = "fa-solid fa-dice-d6";
        const names = cmd.options.map(o => this._optionLabel(o)).join(" / ");
        const vs = cmd.contested ? L("RUNEKIN.Cmd.VsSuccesses")
          : cmd.tv !== null ? `TV ${cmd.tv}`
          : cmd.difficulty ? L(RUNEKIN.difficulties?.[cmd.difficulty] ?? cmd.difficulty) : "";
        text = vs ? game.i18n.format("RUNEKIN.Cmd.TestVs", { name: names, vs }) : game.i18n.format("RUNEKIN.Cmd.Test", { name: names });
        a.dataset.tooltip = L("RUNEKIN.Cmd.TestTip");
        break;
      }
    }
    a.innerHTML = `<i class="${icon}"></i> `;
    a.append(label ? label : text);
    return a;
  },

  _optionLabel(o) {
    const L = k => game.i18n.localize(k);
    const all = { ...RUNEKIN.tamerSkills, ...RUNEKIN.runekinSkills };
    const skill = Object.keys(all).find(k => k.toLowerCase() === o);
    if ( skill ) return L(`RUNEKIN.Skill.${skill}`);
    const attr = Object.keys(RUNEKIN.attributes).find(k => k.toLowerCase() === o);
    return attr ? L(RUNEKIN.attributes[attr]) : o;
  },

  /* -------------------------------------------- */
  /*  Clicks                                      */
  /* -------------------------------------------- */

  async onClick(a, event) {
    let cmd;
    try { cmd = JSON.parse(a.dataset.cmd); } catch { return; }
    const message = game.messages.get(a.closest("[data-message-id]")?.dataset.messageId);
    const test = message?.getFlag("runekin", "test") ?? null;
    switch ( cmd.kind ) {
      case "damage": case "heal": case "energy": return this._resource(cmd, message, test);
      case "move": return this._move(cmd, message);
      case "test": return this._test(cmd, message, test);
      case "condition": return this._condition(cmd, message);
      case "cleanse": return this._cleanse(cmd);
    }
  },

  /** S for this button: the Test card's Successes, or ask. */
  async _successes(test) {
    if ( test && Number.isFinite(test.successes) ) return test.successes;
    const L = k => game.i18n.localize(k);
    const value = await foundry.applications.api.DialogV2.prompt({
      window: { title: L("RUNEKIN.Cmd.AskTitle") },
      content: `<div class="runekin-roll-dialog"><p class="hint">${L("RUNEKIN.Cmd.AskHint")}</p>
        <div class="form-group"><label>${L("RUNEKIN.Roll.Successes")}</label><input type="number" name="s" min="0" value="1" autofocus></div></div>`,
      ok: { label: L("RUNEKIN.Cmd.AskOk"), callback: (e, button) => Number(button.form.elements.s.value) },
      rejectClose: false
    });
    return Number.isFinite(value) ? Math.max(0, value) : null;
  },

  /** Selected tokens, else targeted tokens. */
  _tokens() {
    let tokens = canvas.tokens?.controlled ?? [];
    if ( !tokens.length ) tokens = [...game.user.targets];
    return tokens.filter(t => t.actor);
  },

  async _resource(cmd, message, test) {
    const tokens = this._tokens();
    if ( !tokens.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.SelectToken"));
    let s = null;
    if ( usesSuccesses(cmd.formula) ) {
      s = await this._successes(test);
      if ( s === null ) return;
    }
    const formula = resolveFormula(cmd.formula, s);
    if ( formula === null ) return ui.notifications.error(game.i18n.localize("RUNEKIN.Cmd.Invalid"));
    const roll = await new Roll(formula).evaluate();
    const amount = Math.max(0, Math.floor(roll.total));
    for ( const t of tokens ) await this._apply(t.actor, cmd.kind, amount, cmd.type);

    const L = k => game.i18n.localize(k);
    const what = cmd.kind === "damage"
      ? game.i18n.format("RUNEKIN.Cmd.DamageDone", { n: amount, type: L(RUNEKIN.damageTypes[cmd.type]) })
      : game.i18n.format(cmd.kind === "heal" ? "RUNEKIN.Cmd.HealDone" : "RUNEKIN.Cmd.EnergyDone", { n: amount });
    const sNote = s !== null ? `<p class="note">${game.i18n.format("RUNEKIN.Cmd.UsingS", { s, formula: cmd.formula })}</p>` : "";
    await ChatMessage.create({
      speaker: message?.speaker ?? ChatMessage.getSpeaker(),
      rolls: /d/i.test(formula) ? [roll] : [],
      content: `<div class="runekin-card cmd-card cmd-${cmd.kind}"><p><strong>${what}</strong> → ${tokens.map(t => foundry.utils.escapeHTML(t.name)).join(", ")}</p>${sNote}</div>`
    });
  },

  /** Apply to an actor, or ask the GM to if the clicker doesn't own it. */
  async _apply(actor, kind, amount, type) {
    if ( actor.isOwner ) {
      if ( kind === "damage" ) return actor.applyDamage(amount, type);
      return actor.restore(kind === "heal" ? { health: amount } : { energy: amount });
    }
    return this._toGM({ action: "apply", uuid: actor.uuid, kind, amount, type });
  },

  /* -------------------------------------------- */
  /*  Forced movement                             */
  /* -------------------------------------------- */

  async _move(cmd, message) {
    if ( !canvas.ready ) return;
    const tokens = this._tokens();
    if ( !tokens.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.SelectToken"));
    const grid = canvas.grid;
    const flat = c => ({ i: c.i, j: c.j });
    const key = c => `${c.i},${c.j}`;
    const sourceToken = this._sourceToken(message);
    if ( (cmd.mode !== "any") && !sourceToken ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Cmd.NoSource"));

    for ( const token of tokens ) {
      if ( token === sourceToken ) continue;
      const start = flat(grid.getOffset(token.center));
      let dest = null;
      if ( cmd.mode === "any" ) {
        const [p] = await pickPoints(1, game.i18n.format("RUNEKIN.Cmd.PickHex", { name: token.name, n: cmd.distance }));
        if ( !p ) continue;
        const cell = flat(grid.getOffset(p));
        const steps = Math.max(0, grid.getDirectPath([start, cell]).length - 1);
        if ( steps > cmd.distance ) {
          ui.notifications.warn(game.i18n.format("RUNEKIN.Cmd.TooFar", { n: cmd.distance }));
          continue;
        }
        dest = grid.getCenterPoint(cell);
      } else {
        // Step one hex at a time, away from (push) or towards (pull) the source,
        // stopping at walls, other tokens, or (when pulling) next to the source.
        const src = sourceToken.center;
        const occupied = new Set(canvas.tokens.placeables.filter(t => t !== token).map(t => key(flat(grid.getOffset(t.center)))));
        let here = start;
        let herePt = grid.getCenterPoint(here);
        for ( let n = 0; n < cmd.distance; n++ ) {
          const dist = p => Math.hypot(p.x - src.x, p.y - src.y);
          const options = grid.getAdjacentOffsets(here).map(flat)
            .filter((c, i, arr) => arr.findIndex(o => key(o) === key(c)) === i)
            .map(c => ({ c, p: grid.getCenterPoint(c) }))
            .filter(o => !occupied.has(key(o.c)));
          const best = options
            .filter(o => (cmd.mode === "push") ? dist(o.p) > dist(herePt) : dist(o.p) < dist(herePt))
            .sort((a, b) => (cmd.mode === "push") ? dist(b.p) - dist(a.p) : dist(a.p) - dist(b.p))[0];
          if ( !best ) break;
          if ( (cmd.mode === "pull") && (dist(best.p) < (grid.size * 0.5)) ) break;   // would land on the source
          if ( this._blocked(token, herePt, best.p) ) break;
          here = best.c;
          herePt = best.p;
        }
        if ( key(here) === key(start) ) continue;
        dest = herePt;
      }
      const pos = centredOn(token.document, dest);
      await this._moveToken(token.document, pos);
    }
  },

  _blocked(token, from, to) {
    try {
      const backend = CONFIG.Canvas.polygonBackends?.move;
      if ( backend?.testCollision ) return backend.testCollision(from, to, { type: "move", mode: "any" });
    } catch { /* ignore */ }
    return false;
  },

  _sourceToken(message) {
    const sp = message?.speaker;
    if ( sp?.token ) {
      const t = canvas.tokens.get(sp.token);
      if ( t ) return t;
    }
    const actor = sp?.actor ? game.actors.get(sp.actor) : null;
    return actor?.getActiveTokens()?.[0] ?? null;
  },

  async _moveToken(doc, pos) {
    if ( doc.isOwner ) return doc.update(pos, { runekinForced: true });
    return this._toGM({ action: "move", uuid: doc.uuid, x: pos.x, y: pos.y });
  },

  /* -------------------------------------------- */
  /*  Test requests                               */
  /* -------------------------------------------- */

  async _test(cmd, message, test) {
    // Who rolls: the clicker's selected tokens they own, else their character (and partner).
    let actors = (canvas.tokens?.controlled ?? []).map(t => t.actor).filter(a => a?.isOwner);
    if ( !actors.length && game.user.character ) {
      const c = game.user.character;
      actors = [c, ...(c.type === "tamer" ? c.system.partners ?? [] : [])];
      // With a character and partner, roll for whichever has the Skill (Tamer first).
      const first = actors.find(a => pickSkill(a.system, cmd.options));
      actors = first ? [first] : [];
    }
    if ( !actors.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Cmd.NoRoller"));

    let tv = cmd.tv ?? 0;
    if ( cmd.contested ) {
      const s = await this._successes(test);
      if ( s === null ) return;
      tv = s;
    }
    const from = message?.speaker?.alias ?? null;
    for ( const actor of actors ) {
      const pick = pickSkill(actor.system, cmd.options);
      if ( !pick ) {
        ui.notifications.warn(game.i18n.format("RUNEKIN.Cmd.NoSkill", { name: actor.name }));
        continue;
      }
      const rollTV = cmd.difficulty ? testValueFor(cmd.difficulty, actor.system.effectiveLevel) : tv;
      const name = this._optionLabel(pick.skill?.toLowerCase() ?? pick.attribute);
      const label = cmd.contested && from
        ? game.i18n.format("RUNEKIN.Cmd.TestLabelVs", { name, from: foundry.utils.escapeHTML(from), s: tv })
        : name;
      await runekinTest({ actor, attribute: pick.attribute, skill: pick.skill, tv: rollTV, prompt: false, label, targets: [] });
    }
  },

  /* -------------------------------------------- */
  /*  Conditions                                  */
  /* -------------------------------------------- */

  /** Inflict a Condition. CV defaults to the speaker's (the creature inflicting it), else the clicker's character. */
  async _condition(cmd, message) {
    const tokens = this._tokens();
    if ( !tokens.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.SelectToken"));
    const source = message?.speaker?.actor ? game.actors.get(message.speaker.actor) : (game.user.character ?? null);
    const sourceToken = this._sourceToken(message);
    const sourceActor = sourceToken?.actor ?? source;
    const cv = cmd.cv ?? sourceActor?.system?.conditionValue ?? null;
    const turns = cmd.turns ?? RUNEKIN.conditionTurns;
    const origin = sourceActor?.uuid ?? null;
    for ( const t of tokens ) {
      if ( t.actor.isOwner ) await game.runekin.Conditions.apply(t.actor, cmd.id, { cv: cv ?? t.actor.system.conditionValue, turns, origin });
      else this._toGM({ action: "condition", uuid: t.actor.uuid, id: cmd.id, cv, turns, origin });
    }
    const name = game.i18n.localize(`RUNEKIN.Condition.${cmd.id}.name`);
    ui.notifications.info(game.i18n.format("RUNEKIN.Condition.Inflicted", { name, cv: cv ?? "—", targets: tokens.map(t => t.name).join(", ") }));
  },

  async _cleanse(cmd) {
    const tokens = this._tokens();
    if ( !tokens.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.SelectToken"));
    for ( const t of tokens ) {
      if ( !t.actor.isOwner ) { this._toGM({ action: "cleanse", uuid: t.actor.uuid, id: cmd.id, count: cmd.count }); continue; }
      if ( cmd.id ) await game.runekin.Conditions.remove(t.actor, cmd.id);
      else await game.runekin.Conditions.cleanse(t.actor, cmd.count ?? Infinity);
    }
  },

  /* -------------------------------------------- */
  /*  GM relay                                    */
  /* -------------------------------------------- */

  _toGM(data) {
    if ( !game.users.activeGM ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Cmd.NoGM"));
    game.socket.emit(SOCKET, { ...data, userId: game.user.id });
  },

  async _onSocket(data) {
    // An actor's owner is asked to pick which Conditions to remove.
    if ( data?.action === "chooseCleanse" ) {
      if ( data.targetUser !== game.user.id ) return;
      const actor = await fromUuid(data.uuid);
      return game.runekin.Conditions.chooseAndRemove(actor, Number(data.n) || 0);
    }
    if ( game.user.isActiveGM && (data?.action === "transfer") ) {
      const item = await fromUuid(data.from);
      const target = await fromUuid(data.to);
      return game.runekin.Party._transfer(item, target, data.qty);
    }
    if ( !game.user.isActiveGM || !data?.uuid ) return;
    const doc = await fromUuid(data.uuid);
    if ( !doc ) return;
    if ( data.action === "apply" ) {
      if ( data.kind === "damage" ) return doc.applyDamage(Number(data.amount) || 0, data.type);
      return doc.restore(data.kind === "heal" ? { health: Number(data.amount) || 0 } : { energy: Number(data.amount) || 0 });
    }
    if ( data.action === "projectAdd" ) return game.runekin.Party._addProgress(doc, Number(data.n) || 0, data.actorName);
    if ( data.action === "move" ) return doc.update({ x: Number(data.x), y: Number(data.y) }, { runekinForced: true });
    const C = game.runekin.Conditions;
    if ( data.action === "effect" ) return doc.createEmbeddedDocuments("ActiveEffect", [data.data]);
    if ( data.action === "condition" ) return C.apply(doc, data.id, { cv: data.cv ?? doc.system.conditionValue, turns: data.turns, origin: data.origin });
    if ( data.action === "cleanse" ) return data.id ? C.remove(doc, data.id) : C.cleanse(doc, data.count ?? Infinity);
  }
};
export { PATTERN as COMMAND_PATTERN };
