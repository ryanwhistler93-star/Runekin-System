/**
 * Fusions: the whole Team spends Hype to fuse every Runekin in the Encounter into one,
 * which performs a single action decided by the Players' Level (PL).
 *
 * Rules (rulebook, "Fusion"):
 *  - Cost: the Team's current Hype Maximum (PL + 2) × the number of Runekin in the Encounter,
 *    paid from any Tamers and/or Runekin in any split.
 *  - Fusion Level = the average Level of the Players in the Encounter. If an even number of
 *    different Levels is represented, the GM decides (and may charge extra to upgrade up to the
 *    highest Level present). Players may always choose a lower Level.
 *  - Once per Session. Effects deal flat values from PL and can't be avoided by opposed Tests.
 *
 * Each Fusion's name and text are editable (Settings → Fusions). In the text, {expression}
 * is worked out with PL (e.g. {10 + PL}, {PL * 5}, {PL / 2} rounds up), and chat commands such
 * as [[damage:{10+PL}:fire]] become buttons on the Fusion's chat card.
 */
import { RUNEKIN } from "./config.mjs";
import { sideOf } from "./initiative.mjs";

const SOCKET = "system.runekin";
const { ApplicationV2 } = foundry.applications.api;

/* -------------------------------------------- */
/*  Pure rules helpers                          */
/* -------------------------------------------- */

/** Hype the Team must spend. */
export function fusionCost(pl, runekinCount) {
  return Math.max(0, (Number(pl) || 0) + 2) * Math.max(0, Number(runekinCount) || 0);
}

/** The Fusion Level the Players' Levels point to, and whether the GM must decide. */
export function fusionLevel(levels) {
  const ls = levels.map(Number).filter(n => n > 0);
  if ( !ls.length ) return { level: 1, average: 1, min: 1, max: 1, gmDecides: false };
  const average = ls.reduce((a, b) => a + b, 0) / ls.length;
  const distinct = new Set(ls).size;
  const min = Math.min(...ls);
  const max = Math.max(...ls);
  return {
    level: Math.clamp(Math.round(average), 1, RUNEKIN.maxLevel ?? 12),
    average: Math.round(average * 10) / 10,
    min, max,
    gmDecides: (distinct > 1) && (distinct % 2 === 0)
  };
}

/** Work out every {expression} in a Fusion's text for a given PL. Results round up. */
export function fillFormulas(text, pl) {
  return String(text ?? "").replace(/\{([^{}]+)\}/g, (whole, expr) => {
    const e = expr.replace(/\bPL\b/gi, `(${Number(pl) || 0})`);
    if ( !/^[\d+\-*/().\s]+$/.test(e) ) return whole;
    try {
      const v = Function(`"use strict"; return (${e});`)();
      return Number.isFinite(v) ? String(Math.ceil(v - 1e-9)) : whole;
    } catch { return whole; }
  });
}

/** Spread a cost over characters, taking from whoever has the most Hype first. */
export function autoSplit(cost, pool) {
  const out = Object.fromEntries(pool.map(p => [p.id, 0]));
  let left = cost;
  const order = [...pool].sort((a, b) => b.hype - a.hype);
  while ( left > 0 ) {
    let moved = false;
    for ( const p of order ) {
      if ( left <= 0 ) break;
      if ( out[p.id] < p.hype ) { out[p.id] += 1; left -= 1; moved = true; }
    }
    if ( !moved ) break;
  }
  return { split: out, short: left };
}

/* -------------------------------------------- */
/*  Default Fusions                             */
/* -------------------------------------------- */

/** Levels 1–4 are the rulebook's; 5–12 are drafts to edit in Settings → Fusions. */
export const DEFAULT_FUSIONS = {
  1: { name: "Fusion Beam",
    text: "<p>The Fusion appears within 3 Hexes of a Tamer and fires a beam of energy 3 Hexes wide and 10 Hexes long, dealing {10 + PL} Fire damage to every enemy within it.</p><p>[[damage:{10 + PL}:fire]]</p>" },
  2: { name: "Healing Field",
    text: "<p>A healing field covers the Encounter. Every Player Tamer and Runekin regains {5 + PL} Health or Energy; each chooses which.</p><p>[[heal:{5 + PL}]] [[energy:{5 + PL}]]</p>" },
  3: { name: "Fusion Barrier",
    text: "<p>A barrier protects every Tamer and Runekin from the next instance of a Damage Type the Players choose, reducing it by {8 + PL}.</p>" },
  4: { name: "Fusion Machine",
    text: "<p>The Fusion creates a Size 3 Machine in an empty area of the Players' choice, with {PL * 5} Health, Resistance to one Damage Type of the Players' choice and Immunity to another.</p><p>Every enemy within its 3 Hex Aura reduces its Successes by 2. The Machine is destroyed at the end of the Encounter.</p>" },
  5: { name: "Prism Storm",
    text: "<p>Three bursts, each 2 Hexes across and within 10 Hexes of a Tamer, each deal {12 + PL} damage of a type the Players choose for that burst. An enemy in overlapping bursts takes each one.</p>" },
  6: { name: "Chain Lightning",
    text: "<p>One enemy takes {14 + PL} Electric damage, then the bolt jumps to the nearest enemy within 5 Hexes, up to {PL / 2} more times, dealing 2 less with each jump. Every enemy hit is Disorientated.</p><p>[[damage:{14 + PL}:electric]] [[condition:disorientated:{PL / 2}]]</p>" },
  7: { name: "Pressure Collapse",
    text: "<p>The GM loses {PL * 2} Pressure and can't spend Pressure until the end of the next Round.</p>" },
  8: { name: "Meteor Fall",
    text: "<p>Mark an area 4 Hexes across. At the start of the next Round it takes {18 + PL} Fire damage, becomes Difficult Terrain, and every enemy in it is Hampered.</p><p>[[damage:{18 + PL}:fire]] [[condition:hampered:{PL / 2}]]</p>" },
  9: { name: "Elemental Overdrive",
    text: "<p>For 3 Rounds, every Runekin's attacks deal an extra {PL / 2} damage of a chosen type and ignore Resistance.</p>" },
  10: { name: "Annihilation Lance",
    text: "<p>A beam 5 Hexes wide crosses the whole map, dealing {22 + PL} Force damage. Against it, Immunity counts only as Resistance and Resistance counts for nothing. It destroys any cover it passes through.</p><p>[[damage:{22 + PL}:force]]</p>" },
  11: { name: "Worldbreaker",
    text: "<p>Every enemy in the Encounter takes {20 + PL} Force damage and becomes Broken.</p><p>[[damage:{20 + PL}:force]] [[condition:broken:{PL / 2}]]</p>" },
  12: { name: "Runic Ascension",
    text: "<p>For the rest of the Encounter every Runekin counts as one Stage higher without spending Energy to Evolve (a Mega Runekin gains 2 extra dice on every Test instead), and each Tamer's Hype Maximum rises by {PL}.</p>" }
};

/* -------------------------------------------- */
/*  Fusion                                      */
/* -------------------------------------------- */

export const Fusion = {
  registerSettings() {
    game.settings.register("runekin", "fusions", { scope: "world", config: false, type: Object, default: {} });
    game.settings.register("runekin", "fusionUsed", {
      scope: "world", config: false, type: Boolean, default: false,
      onChange: () => ui.combat?.render()
    });
    game.settings.registerMenu("runekin", "fusionMenu", {
      name: "RUNEKIN.Fusion.MenuName",
      label: "RUNEKIN.Fusion.MenuLabel",
      hint: "RUNEKIN.Fusion.MenuHint",
      icon: "fa-solid fa-atom",
      type: FusionConfig,
      restricted: true
    });
  },

  register() {
    Hooks.on("renderCombatTracker", (app, html) => this._decorate(app, html));
    Hooks.once("ready", () => game.socket.on(SOCKET, data => this._onSocket(data)));
  },

  /** Every Fusion, defaults overlaid with the world's edits. */
  get all() {
    const saved = game.settings.get("runekin", "fusions") ?? {};
    const out = {};
    for ( let l = 1; l <= 12; l++ ) out[l] = { ...DEFAULT_FUSIONS[l], ...(saved[l] ?? {}) };
    return out;
  },

  get used() { return game.settings.get("runekin", "fusionUsed"); },

  /** Mark the Fusion as available again (a new Session). */
  async reset() {
    if ( !game.user.isGM ) return;
    await game.settings.set("runekin", "fusionUsed", false);
    ui.notifications.info(game.i18n.localize("RUNEKIN.Fusion.ResetDone"));
  },

  /** Players' Tamers and Runekin in the current Encounter. */
  participants(combat = game.combat) {
    const seen = new Set();
    const tamers = [];
    const runekin = [];
    for ( const c of combat?.combatants ?? [] ) {
      const a = c.actor;
      if ( !a || seen.has(a.uuid) || (sideOf(c) !== "players") ) continue;
      seen.add(a.uuid);
      if ( a.type === "tamer" ) tamers.push(a);
      else if ( a.type === "runekin" ) runekin.push(a);
    }
    return { tamers, runekin };
  },

  /** Open the Fusion dialog for the current Encounter. */
  async open() {
    const L = k => game.i18n.localize(k);
    const combat = game.combat;
    if ( !combat ) return ui.notifications.warn(L("RUNEKIN.Fusion.NoCombat"));
    const { tamers, runekin } = this.participants(combat);
    if ( !runekin.length ) return ui.notifications.warn(L("RUNEKIN.Fusion.NoRunekin"));
    if ( this.used && !game.user.isGM ) return ui.notifications.warn(L("RUNEKIN.Fusion.Used"));

    const info = fusionLevel(tamers.map(t => t.system.effectiveLevel ?? t.system.level));
    const isGM = game.user.isGM;
    // Players may pick any Level up to the suggested one; the GM may go up to the highest present.
    const top = isGM ? info.max : info.level;
    const fusions = this.all;
    const pool = [...tamers, ...runekin].map(a => ({ id: a.uuid, name: a.name, img: a.img, hype: a.system.hype?.value ?? 0 }));
    const cost = fusionCost(info.level, runekin.length);
    const { split } = autoSplit(cost, pool);

    const options = [];
    for ( let l = 1; l <= Math.max(1, top); l++ ) {
      options.push(`<option value="${l}" ${l === Math.min(info.level, top) ? "selected" : ""}>${l} · ${foundry.utils.escapeHTML(fusions[l].name)}</option>`);
    }
    const rows = pool.map(p => `<tr>
        <td><img src="${p.img}" width="24" height="24" alt=""> ${foundry.utils.escapeHTML(p.name)}</td>
        <td class="num">${p.hype}</td>
        <td><input type="number" name="pay.${p.id}" value="${split[p.id]}" min="0" max="${p.hype}" data-pay></td>
      </tr>`).join("");
    const content = `<div class="runekin-roll-dialog rk-fusion-dialog">
      ${this.used ? `<p class="rk-fusion-warn"><i class="fa-solid fa-triangle-exclamation"></i> ${L("RUNEKIN.Fusion.UsedGM")}</p>` : ""}
      <p class="hint">${game.i18n.format("RUNEKIN.Fusion.LevelHint", { avg: info.average, min: info.min, max: info.max })}
        ${info.gmDecides ? `<strong>${L("RUNEKIN.Fusion.GMDecides")}</strong>` : ""}</p>
      <div class="form-group"><label>${L("RUNEKIN.Fusion.Level")}</label><select name="level">${options.join("")}</select></div>
      <div class="form-group"><label>PL</label><input type="number" name="pl" value="${info.level}" min="1" max="12" ${isGM ? "" : "readonly"}></div>
      ${isGM ? `<div class="form-group"><label>${L("RUNEKIN.Fusion.Extra")}</label><input type="number" name="extra" value="0" min="0"></div>` : `<input type="hidden" name="extra" value="0">`}
      <p class="rk-fusion-cost">${L("RUNEKIN.Fusion.Cost")}: <strong data-cost>${cost}</strong>
        <span class="hint">(${L("RUNEKIN.Fusion.CostFormula")} · ${runekin.length} Runekin)</span>
        · ${L("RUNEKIN.Fusion.Paying")}: <strong data-paying>${Object.values(split).reduce((a, b) => a + b, 0)}</strong></p>
      <table class="rk-fusion-pay"><thead><tr><th>${L("RUNEKIN.Fusion.Character")}</th><th>Hype</th><th>${L("RUNEKIN.Fusion.Pays")}</th></tr></thead><tbody>${rows}</tbody></table>
      <p><a data-autosplit><i class="fa-solid fa-scale-balanced"></i> ${L("RUNEKIN.Fusion.AutoSplit")}</a></p>
    </div>`;

    const read = form => {
      const pl = Number(form.elements.pl.value) || 1;
      const total = fusionCost(pl, runekin.length) + (Number(form.elements.extra?.value) || 0);
      const pays = Object.fromEntries(pool.map(p => [p.id, Math.clamp(Number(form.elements[`pay.${p.id}`].value) || 0, 0, p.hype)]));
      return { level: Number(form.elements.level.value) || 1, pl, total, pays, paying: Object.values(pays).reduce((a, b) => a + b, 0) };
    };

    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: L("RUNEKIN.Fusion.Title"), icon: "fa-solid fa-atom" },
      position: { width: 460 },
      content,
      buttons: [
        { action: "fuse", label: L("RUNEKIN.Fusion.Fuse"), icon: "fa-solid fa-atom", default: true,
          callback: (event, button) => read(button.form) },
        { action: "cancel", label: L("Cancel") }
      ],
      render: (event, dialog) => {
        const el = dialog.element;
        const form = el.querySelector("form") ?? el;
        const refresh = () => {
          const r = read(form);
          el.querySelector("[data-cost]").textContent = r.total;
          const paying = el.querySelector("[data-paying]");
          paying.textContent = r.paying;
          paying.classList.toggle("bad", r.paying !== r.total);
        };
        form.addEventListener("input", refresh);
        el.querySelector("[data-autosplit]")?.addEventListener("click", ev => {
          ev.preventDefault();
          const { split: s } = autoSplit(read(form).total, pool);
          for ( const p of pool ) form.elements[`pay.${p.id}`].value = s[p.id];
          refresh();
        });
        refresh();
      },
      rejectClose: false
    });
    if ( !result || (typeof result !== "object") ) return;
    if ( result.paying !== result.total ) {
      return ui.notifications.warn(game.i18n.format("RUNEKIN.Fusion.Mismatch", { paying: result.paying, total: result.total }));
    }
    const request = { level: result.level, pl: result.pl, total: result.total, pays: result.pays, user: game.user.id };
    if ( isGM ) return this._execute(request);
    game.socket.emit(SOCKET, { action: "fusion", request });
    ui.notifications.info(L("RUNEKIN.Fusion.Sent"));
  },

  /** GM: spend the Hype, mark the Fusion used and post its card. */
  async _execute({ level, pl, total, pays, user }) {
    if ( !game.user.isGM ) return;
    const L = k => game.i18n.localize(k);
    // Check everyone can still pay (Hype may have changed since the dialog opened).
    const payers = [];
    for ( const [uuid, n] of Object.entries(pays ?? {}) ) {
      if ( !(n > 0) ) continue;
      const actor = await fromUuid(uuid);
      if ( !actor || ((actor.system.hype?.value ?? 0) < n) ) {
        return ui.notifications.warn(game.i18n.format("RUNEKIN.Fusion.CantPay", { name: actor?.name ?? "?" }));
      }
      payers.push({ actor, n });
    }
    for ( const { actor, n } of payers ) await actor.update({ "system.hype.value": actor.system.hype.value - n });
    await game.settings.set("runekin", "fusionUsed", true);

    const f = this.all[level] ?? DEFAULT_FUSIONS[1];
    const text = fillFormulas(f.text, pl);
    const paid = payers.map(p => `<li><img src="${p.actor.img}" width="20" height="20" alt=""> ${foundry.utils.escapeHTML(p.actor.name)} <b>−${p.n}</b></li>`).join("");
    const content = `<div class="runekin-card fusion-card">
      <header class="card-header"><img src="icons/svg/sun.svg" width="36" height="36" alt=""><h3>${L("RUNEKIN.Fusion.Title")}: ${foundry.utils.escapeHTML(f.name)}</h3></header>
      <div class="tags"><span>${L("RUNEKIN.Fusion.Level")} ${level}</span><span>PL ${pl}</span><span>${total} Hype</span></div>
      <div class="fusion-text">${text}</div>
      <p class="note">${L("RUNEKIN.Fusion.Unavoidable")}</p>
      ${paid ? `<ul class="fusion-paid">${paid}</ul>` : ""}
      <p class="note">${L("RUNEKIN.Fusion.Return")}</p>
    </div>`;
    const speaker = ChatMessage.getSpeaker({ user: game.users.get(user) ?? game.user });
    await ChatMessage.create({ speaker, content, author: user ?? game.user.id, flags: { runekin: { fusion: { level, pl } } } });
  },

  _onSocket(data) {
    if ( (data?.action !== "fusion") || !game.user.isActiveGM ) return;
    return this._execute(data.request);
  },

  /** A Fusion button under the combat tracker, for everyone while an Encounter has players' Runekin. */
  _decorate(app, html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    const combat = app.viewed ?? game.combat;
    if ( !root || !combat ) return;
    root.querySelector(".rk-fusion-bar")?.remove();
    const { runekin } = this.participants(combat);
    if ( !runekin.length ) return;
    const L = k => game.i18n.localize(k);
    const bar = document.createElement("div");
    bar.className = "rk-fusion-bar";
    const used = this.used;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `rk-fusion-btn ${used ? "used" : ""}`;
    btn.innerHTML = `<i class="fa-solid fa-atom"></i> ${L(used ? "RUNEKIN.Fusion.UsedShort" : "RUNEKIN.Fusion.Title")}`;
    btn.dataset.tooltip = L(used ? "RUNEKIN.Fusion.Used" : "RUNEKIN.Fusion.ButtonHint");
    btn.disabled = used && !game.user.isGM;
    btn.addEventListener("click", ev => { ev.preventDefault(); this.open(); });
    bar.append(btn);
    if ( used && game.user.isGM ) {
      const reset = document.createElement("a");
      reset.className = "rk-fusion-reset";
      reset.dataset.tooltip = L("RUNEKIN.Fusion.Reset");
      reset.innerHTML = `<i class="fa-solid fa-rotate-left"></i>`;
      reset.addEventListener("click", ev => { ev.preventDefault(); this.reset(); });
      bar.append(reset);
    }
    const list = root.querySelector("ol.combat-tracker, #combat-tracker, .combat-tracker");
    if ( list ) list.after(bar);
    else root.append(bar);
  }
};

/* -------------------------------------------- */
/*  Fusion editor (Settings → Fusions)          */
/* -------------------------------------------- */

export class FusionConfig extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "runekin-fusion-config",
    tag: "form",
    classes: ["runekin", "rk-fusion-config"],
    window: { title: "RUNEKIN.Fusion.ConfigTitle", icon: "fa-solid fa-atom", resizable: true },
    position: { width: 680, height: 720 },
    form: { handler: FusionConfig.#onSubmit, closeOnSubmit: true },
    actions: { resetLevel: FusionConfig.#onResetLevel, resetUsed: FusionConfig.#onResetUsed }
  };

  async _renderHTML() {
    const L = k => game.i18n.localize(k);
    const all = Fusion.all;
    const esc = foundry.utils.escapeHTML;
    const rows = Object.entries(all).map(([l, f]) => `<fieldset class="rk-fusion-level" data-level="${l}">
        <legend>${L("RUNEKIN.Fusion.Level")} ${l} <a data-action="resetLevel" data-level="${l}" data-tooltip="${L("RUNEKIN.Fusion.ResetLevel")}"><i class="fa-solid fa-rotate-left"></i></a></legend>
        <input type="text" name="${l}.name" value="${esc(f.name)}">
        <textarea name="${l}.text" rows="4">${esc(f.text)}</textarea>
      </fieldset>`).join("");
    return `<div class="rk-fusion-config-body">
      <p class="hint">${L("RUNEKIN.Fusion.ConfigHint")}</p>
      <p>${Fusion.used ? L("RUNEKIN.Fusion.Used") : L("RUNEKIN.Fusion.Available")}
        ${Fusion.used ? `<button type="button" data-action="resetUsed"><i class="fa-solid fa-rotate-left"></i> ${L("RUNEKIN.Fusion.Reset")}</button>` : ""}</p>
      ${rows}
      <footer class="form-footer"><button type="submit"><i class="fa-solid fa-floppy-disk"></i> ${L("RUNEKIN.Fusion.Save")}</button></footer>
    </div>`;
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const saved = {};
    for ( const [l, f] of Object.entries(data) ) {
      const d = DEFAULT_FUSIONS[l];
      if ( !d ) continue;
      const entry = {};
      if ( f.name && (f.name !== d.name) ) entry.name = f.name;
      if ( (f.text ?? "") !== d.text ) entry.text = f.text ?? "";
      if ( Object.keys(entry).length ) saved[l] = entry;
    }
    await game.settings.set("runekin", "fusions", saved);
  }

  static #onResetLevel(event, target) {
    const l = target.dataset.level;
    const d = DEFAULT_FUSIONS[l];
    const fs = this.element.querySelector(`fieldset[data-level="${l}"]`);
    if ( !d || !fs ) return;
    fs.querySelector("input").value = d.name;
    fs.querySelector("textarea").value = d.text;
  }

  static async #onResetUsed() {
    await Fusion.reset();
    this.render();
  }
}
