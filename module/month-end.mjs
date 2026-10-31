import { RUNEKIN } from "./config.mjs";
import { securityFromPopulation } from "./havens.mjs";
import { adjacent2D, cellKey, parseKey } from "./worldmap.mjs";

/**
 * Month-end processing (rulebook, "Safe Havens" and "Danger Levels"):
 *  - Population changes by (Security × Defense) + Growth − total adjacent Danger.
 *  - Danger: roll a d12. Every hex at Danger 6+ whose level the roll meets or beats rises by 1,
 *    with its explored neighbours. On a 12, neighbours of Danger 12 hexes rise by 2.
 * The GM sees a summary card and clicks Apply.
 */

/* -------------------------------------------- */
/*  Pure rules                                  */
/* -------------------------------------------- */

/**
 * One Safe Haven's population change for the month (see havenMonth).
 * @param {{population:number, change:number}} h
 */
export function havenChange(h) {
  const after = Math.max(0, h.population + h.change);
  return {
    change: after - h.population,
    before: h.population, after,
    securityBefore: securityFromPopulation(h.population),
    securityAfter: securityFromPopulation(after)
  };
}

/**
 * Danger Level rises for the month.
 * @param {Record<string, number>} map         "i,j" → level
 * @param {(key:string) => string[]} neighbourKeys
 * @param {number} d12
 * @returns {{sources: string[], changes: Record<string, {from:number, to:number}>}}
 */
export function dangerRise(map, neighbourKeys, d12, havenKeys = new Set()) {
  const bump = {};
  const raise = (key, by) => {
    if ( map[key] === undefined || map[key] === null ) return;   // unexplored hexes stay unexplored
    if ( havenKeys.has(key) ) return;                              // a Safe Haven's hex is always 0
    bump[key] = Math.max(bump[key] ?? 0, by);                      // overlapping rises don't stack
  };
  const sources = [];
  for ( const [key, level] of Object.entries(map) ) {
    if ( havenKeys.has(key) || (level < 6) ) continue;
    if ( d12 < level ) continue;
    sources.push(key);
    raise(key, 1);
    const around = (level >= 12) && (d12 === 12) ? 2 : 1;
    for ( const n of neighbourKeys(key) ) raise(n, around);
  }
  const changes = {};
  for ( const [key, by] of Object.entries(bump) ) {
    const from = map[key];
    const to = Math.min(12, from + by);
    if ( to !== from ) changes[key] = { from, to };
  }
  return { sources, changes };
}

/* -------------------------------------------- */
/*  Running a month                             */
/* -------------------------------------------- */

export const MonthEnd = {

  /** Everything the rules need, read from the world right now. */
  _gather() {
    const { Havens, WorldMap } = game.runekin;
    const havens = Havens.all().map(a => {
      const inputs = Havens.inputs(a);
      return { actor: a, placed: inputs.placed, population: a.system.population, ...inputs };
    });
    const scene = WorldMap.scene;
    const map = WorldMap.dangerMap(scene);
    const neighbourKeys = key => {
      if ( !scene ) return [];
      return adjacent2D(scene.grid, parseKey(key)).map(cellKey);
    };
    return { havens, scene, map, neighbourKeys, havenKeys: WorldMap.havenKeys(scene) };
  },

  /** Work out the month from stored rolls and the world as it is now. */
  plan(rolls) {
    const g = this._gather();
    const havens = g.havens.map(h => ({ ...h, result: h.placed ? havenChange(h) : null }));
    const danger = g.scene ? dangerRise(g.map, g.neighbourKeys, rolls.d12, g.havenKeys) : { sources: [], changes: {} };
    return { havens, danger, map: g.map, scene: g.scene };
  },

  /** Roll for a month and whisper the GM a review card. */
  async post(monthIndex, { manual = false } = {}) {
    if ( !game.user.isGM ) return;
    const rolls = await this._roll();
    const content = this._content(monthIndex, rolls, this.plan(rolls), { manual });
    return ChatMessage.create({
      content,
      whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id),
      rolls: rolls.rollObjects,
      flags: { runekin: { monthEnd: { month: monthIndex, d12: rolls.d12, manual, applied: false } } }
    });
  },

  async _roll() {
    const r12 = await new Roll("1d12").evaluate();
    return { d12: r12.total, rollObjects: [r12] };
  },

  _content(monthIndex, rolls, plan, { manual = false, applied = false } = {}) {
    const L = k => game.i18n.localize(k);
    const esc = foundry.utils.escapeHTML;
    const Cal = game.runekin.Calendar;
    const monthName = Cal.monthLabel(monthIndex);
    const signed = n => (n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString());
    const rows = plan.havens.map(h => {
      if ( !h.result ) return `<tr class="skipped"><td>${esc(h.actor.name)}</td><td colspan="3">${L("RUNEKIN.MonthEnd.NotPlaced")}</td></tr>`;
      const c = h.result;
      const sec = c.securityAfter !== c.securityBefore
        ? `<span class="${c.securityAfter > c.securityBefore ? "up" : "down"}">${c.securityBefore || "—"} → ${c.securityAfter || "—"}</span>`
        : `${c.securityAfter || "—"}`;
      const calc = game.i18n.format("RUNEKIN.MonthEnd.Calc", {
        security: h.security, defense: h.defense, growth: h.growth, danger: h.totalDanger, multiplier: h.multiplier });
      return `<tr>
        <td>${esc(h.actor.name)}<span class="calc">${calc}</span></td>
        <td class="num ${c.change > 0 ? "up" : c.change < 0 ? "down" : ""}">${signed(c.change)}</td>
        <td class="num">${c.after.toLocaleString()}</td>
        <td class="num">${sec}</td></tr>`;
    }).join("");
    const nChanges = Object.keys(plan.danger.changes).length;
    const dangerText = !plan.scene
      ? L("RUNEKIN.WorldMap.NoneSet")
      : nChanges
        ? game.i18n.format("RUNEKIN.MonthEnd.DangerRises", { d12: rolls.d12, n: nChanges, sources: plan.danger.sources.length })
        : game.i18n.format("RUNEKIN.MonthEnd.DangerNone", { d12: rolls.d12 });
    const overrun = plan.havens.filter(h => h.result && (h.result.after < RUNEKIN.securityThresholds[0].min));
    return `<div class="runekin-card month-card ${applied ? "applied" : ""}">
      <header class="card-header"><i class="fa-solid fa-calendar-check"></i>
        <h3>${game.i18n.format(applied ? "RUNEKIN.MonthEnd.AppliedTitle" : "RUNEKIN.MonthEnd.Title", { month: esc(monthName) })}</h3></header>
      ${manual ? `<p class="note">${L("RUNEKIN.MonthEnd.Manual")}</p>` : ""}
      ${rows ? `<table class="month-table"><thead><tr><th>${L("RUNEKIN.MonthEnd.Haven")}</th><th>${L("RUNEKIN.MonthEnd.Change")}</th><th>${L("RUNEKIN.Haven.Population")}</th><th>${L("RUNEKIN.Haven.Security")}</th></tr></thead>
        <tbody>${rows}</tbody></table>` : `<p>${L("RUNEKIN.MonthEnd.NoHavens")}</p>`}
      <p class="danger-line"><i class="fa-solid fa-skull"></i> ${dangerText}</p>
      ${overrun.length ? `<p class="warning">${game.i18n.format("RUNEKIN.MonthEnd.Overrun", { names: overrun.map(h => esc(h.actor.name)).join(", ") })}</p>` : ""}
      ${applied ? `<p class="note"><i class="fa-solid fa-check"></i> ${L("RUNEKIN.MonthEnd.Applied")}</p>` : `<div class="card-buttons">
        <button type="button" data-month-apply><i class="fa-solid fa-check"></i> ${L("RUNEKIN.MonthEnd.Apply")}</button>
        <button type="button" data-month-reroll><i class="fa-solid fa-dice"></i> ${L("RUNEKIN.MonthEnd.Reroll")}</button>
      </div><p class="hint">${L("RUNEKIN.MonthEnd.ReviewHint")}</p>`}
    </div>`;
  },

  /** Wire the review card's buttons. */
  renderCard(message, html) {
    const data = message.getFlag("runekin", "monthEnd");
    if ( !data || data.applied || !game.user.isGM ) return;
    html.querySelector("[data-month-apply]")?.addEventListener("click", ev => { ev.preventDefault(); this.apply(message); });
    html.querySelector("[data-month-reroll]")?.addEventListener("click", ev => { ev.preventDefault(); this.reroll(message); });
  },

  async apply(message) {
    const data = message.getFlag("runekin", "monthEnd");
    if ( !data || data.applied ) return;
    const rolls = { d12: data.d12 };
    const plan = this.plan(rolls);
    for ( const h of plan.havens ) {
      if ( h.result && (h.result.after !== h.population) ) await h.actor.update({ "system.population": h.result.after });
    }
    if ( plan.scene && Object.keys(plan.danger.changes).length ) {
      const map = { ...plan.map };
      for ( const [key, c] of Object.entries(plan.danger.changes) ) map[key] = c.to;
      await game.runekin.WorldMap.saveMap(map, plan.scene);
    }
    await message.update({
      content: this._content(data.month, rolls, plan, { manual: data.manual, applied: true }),
      "flags.runekin.monthEnd.applied": true
    });
    ui.notifications.info(game.i18n.localize("RUNEKIN.MonthEnd.Applied"));
  },

  async reroll(message) {
    const data = message.getFlag("runekin", "monthEnd");
    if ( !data || data.applied ) return;
    const rolls = await this._roll();
    await message.update({
      content: this._content(data.month, rolls, this.plan(rolls), { manual: data.manual }),
      rolls: rolls.rollObjects.map(r => r.toJSON()),
      "flags.runekin.monthEnd": { ...data, d12: rolls.d12 }
    });
  }
};
