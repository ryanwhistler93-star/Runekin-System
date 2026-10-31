import { RUNEKIN } from "./config.mjs";
import { Encounter } from "./encounter.mjs";
import { HUD, gripHTML } from "./hud.mjs";

/**
 * The GM's Pressure pool. Stored as a world setting; shown in a small tracker
 * above the player list. Players see the value, only the GM can change it.
 */
export const Pressure = {
  SETTING: "pressure",

  register() {
    game.settings.register("runekin", this.SETTING, {
      name: "RUNEKIN.Pressure.Name",
      hint: "RUNEKIN.Pressure.Hint",
      scope: "world",
      config: false,
      type: Number,
      default: 0,
      onChange: () => {
        this.render();
        Encounter.check();
      }
    });
    game.settings.register("runekin", "autoPressure", {
      name: "RUNEKIN.Pressure.AutoName",
      hint: "RUNEKIN.Pressure.AutoHint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });
  },

  get value() { return game.settings.get("runekin", this.SETTING); },

  async set(v) {
    if ( !game.user.isGM ) return;
    return game.settings.set("runekin", this.SETTING, Math.max(0, Math.round(v)));
  },

  add(n) { return this.set(this.value + n); },

  /** Lose a share of Pressure when the party rests at a Safe Haven (rounded up). */
  async rest(security) {
    const loss = Math.ceil(this.value * (RUNEKIN.securityLevels[security]?.pressureLoss ?? 0));
    await this.set(this.value - loss);
    ChatMessage.create({
      content: `<div class="runekin-card"><p>${game.i18n.format("RUNEKIN.Pressure.Rested", { loss, security, value: this.value })}</p></div>`,
      whisper: ChatMessage.getWhisperRecipients("GM")
    });
  },

  /** Called on the active GM when a chat message is created. */
  onChatMessage(message) {
    if ( !game.user.isActiveGM || !game.settings.get("runekin", "autoPressure") ) return;
    const p = Number(message.getFlag("runekin", "pressure")) || 0;
    if ( p > 0 ) this.add(p);
  },

  render() {
    let el = document.getElementById("runekin-pressure");
    if ( !el ) {
      el = document.createElement("div");
      el.id = "runekin-pressure";
      el.addEventListener("click", ev => this._onClick(ev));
      HUD.register(el, "pressure", "append");
    }
    const gm = game.user.isGM;
    const L = k => game.i18n.localize(k);
    // GM only: the active Scene's Encounter and its next threshold.
    let encounter = "";
    const item = gm ? Encounter.item() : null;
    if ( item ) {
      const next = Encounter.next();
      const nextText = next
        ? game.i18n.format("RUNEKIN.Encounter.Next", { n: next.pressure, name: foundry.utils.escapeHTML(next.name || L("RUNEKIN.Encounter.Threshold")) })
        : L("RUNEKIN.Encounter.AllMet");
      encounter = `<div class="encounter-line">
        <span class="enc-name" data-tooltip="${foundry.utils.escapeHTML(item.name)}">${foundry.utils.escapeHTML(item.name)}</span>
        <span class="enc-next">${nextText}</span>
        <button type="button" data-enc-list data-tooltip="${L("RUNEKIN.Encounter.ListTooltip")}"><i class="fa-solid fa-list"></i></button>
        <button type="button" data-enc-open data-tooltip="${L("RUNEKIN.Encounter.OpenTooltip")}"><i class="fa-solid fa-pen"></i></button>
        <button type="button" data-enc-reset data-tooltip="${L("RUNEKIN.Encounter.ResetTooltip")}"><i class="fa-solid fa-rotate-left"></i></button>
      </div>`;
    }
    el.classList.toggle("has-encounter", !!item);
    el.innerHTML = `
      <div class="pressure-line">
      ${gripHTML()}
      <span class="label" data-tooltip="${L("RUNEKIN.Pressure.Hint")}">${L("RUNEKIN.Pressure.Name")}</span>
      ${gm ? `<button type="button" data-delta="-1" aria-label="-1"><i class="fa-solid fa-minus"></i></button>` : ""}
      <span class="value">${this.value}</span>
      ${gm ? `<button type="button" data-delta="1" aria-label="+1"><i class="fa-solid fa-plus"></i></button>
      <button type="button" data-rest data-tooltip="${L("RUNEKIN.Pressure.RestTooltip")}"><i class="fa-solid fa-campground"></i></button>` : ""}
      </div>${encounter}`;
  },

  async _onClick(ev) {
    const L = k => game.i18n.localize(k);
    const btn = ev.target.closest("button");
    if ( !btn || !game.user.isGM ) return;
    if ( btn.dataset.delta ) return this.add(Number(btn.dataset.delta));
    if ( btn.hasAttribute("data-enc-list") ) return Encounter.showAll();
    if ( btn.hasAttribute("data-enc-open") ) return Encounter.item()?.sheet.render(true);
    if ( btn.hasAttribute("data-enc-reset") ) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: L("RUNEKIN.Encounter.ResetTooltip") },
        content: `<p>${L("RUNEKIN.Encounter.ResetConfirm")}</p>`
      });
      return ok ? Encounter.reset() : null;
    }
    if ( btn.hasAttribute("data-rest") ) {
      const buttons = Object.entries(RUNEKIN.securityLevels).map(([k, v]) => ({ action: k, label: game.i18n.localize(v.label) }));
      const level = await foundry.applications.api.DialogV2.wait({
        window: { title: game.i18n.localize("RUNEKIN.Pressure.RestTooltip") },
        content: `<p>${game.i18n.localize("RUNEKIN.Pressure.RestHint")}</p>`,
        buttons, rejectClose: false
      });
      if ( level ) this.rest(Number(level));
    }
  }
};
