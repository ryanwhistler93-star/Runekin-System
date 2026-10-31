/**
 * Initiative: either the rolled method (1d12 + Agility) or the alternating method,
 * chosen in the system settings.
 *
 * Alternating: when combat starts the GM picks whether the players' side or the enemies go first.
 * After each Turn the creature is marked as having acted (greyed out in the tracker until the next
 * Round), and the next Turn goes to a creature from the other side (a player creature after an
 * enemy, an enemy after a player creature). If the other side has nobody left to act, the same
 * side carries on. When everyone has acted a new Round begins, still alternating from whoever
 * acted last. The GM can hand the Turn to any creature who hasn't acted with its ✋ button.
 *
 * "Acted" is stored on each Combatant as flags.runekin.acted = { round, seq } so a player ending
 * their own Turn only changes their own Combatant (and the Combat's turn / round, which core allows).
 */

const MODE = () => game.settings.get("runekin", "initiativeMode");

/* -------------------------------------------- */
/*  Pure rules                                  */
/* -------------------------------------------- */

/**
 * Which Combatant goes next.
 * @param {{id:string, side:"players"|"enemies", acted:boolean, defeated?:boolean}[]} list  In tracker order
 * @param {"players"|"enemies"|null} lastSide  Side of the creature that just acted (null = nobody yet)
 * @param {"players"|"enemies"} [firstSide]    Who starts when nobody has acted
 * @returns {string|null}  Combatant id, or null if everyone has acted
 */
export function pickNext(list, lastSide, firstSide = "players") {
  const ready = list.filter(c => !c.acted && !c.defeated);
  if ( !ready.length ) return null;
  const want = lastSide ? (lastSide === "players" ? "enemies" : "players") : firstSide;
  return (ready.find(c => c.side === want) ?? ready[0]).id;
}

/** The side a Combatant fights on: anything a player owns, or a friendly token, is on the players' side. */
export function sideOf(combatant) {
  const friendly = combatant.token?.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY;
  return (combatant.actor?.hasPlayerOwner || combatant.hasPlayerOwner || friendly) ? "players" : "enemies";
}

/* -------------------------------------------- */
/*  Combat document                             */
/* -------------------------------------------- */

export class RunekinCombat extends Combat {

  get alternating() { return MODE() === "alternating"; }

  /** Has this Combatant acted this Round? */
  hasActed(c) {
    const a = c.getFlag("runekin", "acted");
    return !!a && (a.round === this.round);
  }

  /** The Combatant that acted most recently this Round (or the end of last Round), with its side. */
  _lastActor() {
    let best = null;
    for ( const c of this.combatants ) {
      const a = c.getFlag("runekin", "acted");
      if ( !a ) continue;
      if ( !best || (a.round > best.a.round) || ((a.round === best.a.round) && (a.seq > best.a.seq)) ) best = { c, a };
    }
    return best;
  }

  _list() {
    return this.turns.map(c => ({ id: c.id, side: sideOf(c), acted: this.hasActed(c), defeated: c.isDefeated }));
  }

  _indexOf(id) { return this.turns.findIndex(c => c.id === id); }

  /** Players listed first, then enemies; otherwise the usual initiative order. */
  _sortCombatants(a, b) {
    if ( game.settings.get("runekin", "initiativeMode") === "alternating" ) {
      const sa = sideOf(a) === "players" ? 0 : 1;
      const sb = sideOf(b) === "players" ? 0 : 1;
      if ( sa !== sb ) return sa - sb;
      return (a.name || "").localeCompare(b.name || "") || (a.id > b.id ? 1 : -1);
    }
    return Combat.prototype._sortCombatants.call(this, a, b);
  }

  async startCombat() {
    if ( !this.alternating ) {
      await this._clearActed();
      return super.startCombat();
    }
    if ( !game.user.isGM ) return this;
    const L = k => game.i18n.localize(k);
    const first = await foundry.applications.api.DialogV2.wait({
      window: { title: L("RUNEKIN.Initiative.WhoFirst"), icon: "fa-solid fa-swords" },
      content: `<p>${L("RUNEKIN.Initiative.WhoFirstHint")}</p>`,
      rejectClose: false,
      buttons: [
        { action: "players", label: L("RUNEKIN.Initiative.Players"), icon: "fa-solid fa-users", default: true },
        { action: "enemies", label: L("RUNEKIN.Initiative.Enemies"), icon: "fa-solid fa-skull" }
      ]
    });
    if ( !first ) return this;
    await this._clearActed();
    await this.setFlag("runekin", "firstSide", first);
    this.setupTurns();
    const id = pickNext(this._list().map(c => ({ ...c, acted: false })), null, first);
    const updateData = { round: 1, turn: Math.max(0, this._indexOf(id)) };
    this._playCombatSound?.("startEncounter");
    Hooks.callAll("combatStart", this, updateData);
    return this.update(updateData);
  }

  /** Fresh start: forget anything marked as acted in an earlier attempt. */
  async _clearActed() {
    if ( !game.user.isGM ) return;
    const clear = this.combatants.filter(c => c.getFlag("runekin", "acted")).map(c => ({ _id: c.id, "flags.runekin.-=acted": null }));
    if ( clear.length ) await this.updateEmbeddedDocuments("Combatant", clear);
  }

  /** Mark the current creature as having acted this Round (greyed out in the tracker). */
  async _markActed(current = this.combatant) {
    if ( !current ) return;
    const last = this._lastActor();
    const seq = (last?.a.round === this.round ? last.a.seq : 0) + 1;
    await current.setFlag("runekin", "acted", { round: this.round, seq });
  }

  async nextTurn() {
    if ( !this.started ) return super.nextTurn();
    const current = this.combatant;
    await this._markActed(current);
    if ( !this.alternating ) return super.nextTurn();
    const lastSide = current ? sideOf(current) : null;
    const id = pickNext(this._list(), lastSide, this.getFlag("runekin", "firstSide"));
    if ( !id ) return this.nextRound();
    const updateData = { round: this.round, turn: this._indexOf(id) };
    const updateOptions = { direction: 1, worldTime: { delta: CONFIG.time.turnTime ?? 0 } };
    Hooks.callAll("combatTurn", this, updateData, updateOptions);
    return this.update(updateData, updateOptions);
  }

  async nextRound() {
    if ( !this.alternating || !this.started ) return super.nextRound();
    // Keep alternating from whoever acted last, across the Round break.
    const last = this._lastActor();
    const lastSide = last ? sideOf(last.c) : null;
    const round = this.round + 1;
    const list = this.turns.map(c => ({ id: c.id, side: sideOf(c), acted: false, defeated: c.isDefeated }));
    const id = pickNext(list, lastSide, this.getFlag("runekin", "firstSide"));
    const updateData = { round, turn: Math.max(0, this._indexOf(id)) };
    const updateOptions = { direction: 1, worldTime: { delta: CONFIG.time.roundTime ?? 0 } };
    Hooks.callAll("combatRound", this, updateData, updateOptions);
    return this.update(updateData, updateOptions);
  }

  /** Undo the last Turn: the creature that acted last becomes active again. */
  async previousTurn() {
    if ( !this.started ) return super.previousTurn();
    if ( !this.alternating ) {
      await super.previousTurn();
      if ( this.combatant && this.hasActed(this.combatant) ) await this.combatant.unsetFlag("runekin", "acted");
      return this;
    }
    const last = this._lastActor();
    if ( !last ) return this;
    await last.c.unsetFlag("runekin", "acted");
    return this.update({ round: last.a.round, turn: this._indexOf(last.c.id) }, { direction: -1 });
  }

  /** GM: hand the Turn to a creature that hasn't acted yet. */
  async giveTurn(combatantId) {
    if ( !game.user.isGM ) return;
    const idx = this._indexOf(combatantId);
    if ( idx < 0 ) return;
    return this.update({ turn: idx });
  }
}

/* -------------------------------------------- */
/*  Settings and tracker                        */
/* -------------------------------------------- */

export const Initiative = {

  registerSettings() {
    game.settings.register("runekin", "initiativeMode", {
      name: "RUNEKIN.Initiative.ModeName",
      hint: "RUNEKIN.Initiative.ModeHint",
      scope: "world", config: true, type: String, default: "rolled",
      choices: { rolled: "RUNEKIN.Initiative.Rolled", alternating: "RUNEKIN.Initiative.Alternating" },
      onChange: () => {
        for ( const c of game.combats ) c.setupTurns?.();
        ui.combat?.render();
      }
    });
  },

  register() {
    Hooks.on("renderCombatTracker", (app, html) => this._decorate(app, html));
  },

  /**
   * Both methods: grey out creatures that have acted this Round, and a "Done" button on the active
   * creature for its owner or the GM. Alternating: whose side it is, and ✋ buttons for the GM.
   */
  _decorate(app, html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    const combat = app.viewed ?? game.combat;
    if ( !root ) return;
    const alternating = !!combat?.alternating;
    root.classList.toggle("rk-alternating", alternating);
    if ( !combat || !(combat instanceof RunekinCombat) ) return;
    const L = k => game.i18n.localize(k);
    for ( const li of root.querySelectorAll("[data-combatant-id]") ) {
      const c = combat.combatants.get(li.dataset.combatantId);
      if ( !c ) continue;
      const side = sideOf(c);
      if ( alternating ) li.classList.add(`rk-side-${side}`);
      const acted = combat.started && combat.hasActed(c) && (c !== combat.combatant);
      li.classList.toggle("rk-acted", acted);
      // Done: end this creature's Turn.
      if ( combat.started && (c === combat.combatant) && (game.user.isGM || c.isOwner) ) {
        const done = document.createElement("button");
        done.type = "button";
        done.className = "rk-turn-done";
        done.dataset.tooltip = L("RUNEKIN.Initiative.DoneHint");
        done.innerHTML = `<i class="fa-solid fa-check"></i> ${L("RUNEKIN.Initiative.Done")}`;
        done.addEventListener("click", ev => {
          ev.preventDefault();
          ev.stopPropagation();
          done.disabled = true;
          combat.nextTurn();
        });
        (li.querySelector(".combatant-controls") ?? li).prepend(done);
      }
      if ( !alternating ) continue;
      if ( game.user.isGM && combat.started && !acted && !c.isDefeated && (c !== combat.combatant) ) {
        const btn = document.createElement("a");
        btn.className = "combatant-control rk-give-turn";
        btn.dataset.tooltip = L("RUNEKIN.Initiative.GiveTurn");
        btn.innerHTML = `<i class="fa-solid fa-hand"></i>`;
        btn.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); combat.giveTurn(c.id); });
        (li.querySelector(".combatant-controls") ?? li).prepend(btn);
      }
    }
    // "Players' Turn" / "Enemies' Turn" banner.
    if ( alternating && combat.started && combat.combatant ) {
      const side = sideOf(combat.combatant);
      const list = root.querySelector("ol.combat-tracker, #combat-tracker, .combat-tracker");
      if ( list && !root.querySelector(".rk-side-banner") ) {
        const banner = document.createElement("div");
        banner.className = `rk-side-banner rk-side-${side}`;
        banner.innerHTML = `<i class="fa-solid ${side === "players" ? "fa-users" : "fa-skull"}"></i> ${L(`RUNEKIN.Initiative.${side === "players" ? "PlayersTurn" : "EnemiesTurn"}`)}`;
        list.before(banner);
      }
    }
  }
};
