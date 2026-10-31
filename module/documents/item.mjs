import { RUNEKIN } from "../config.mjs";
import { runekinTest } from "../dice.mjs";
import { AreaPlacement } from "../areas.mjs";

export class RunekinItem extends Item {

  /** Use an Ability: spend Energy, then roll its Skill or post its description. */
  async use() {
    if ( (this.type === "equipment") && (this.system.category === "consumable") ) return this.consume();
    if ( (this.type === "equipment") && (this.system.category === "weapon") ) return this.attack();
    if ( this.type !== "ability" ) return this.toChat();
    const actor = this.actor;
    if ( !actor ) return;
    const sys = this.system;
    if ( sys.activation === "passive" ) return this.toChat();

    // Freezing: effective current Energy is reduced by CV.
    const freezing = actor.system.conditions?.freezing?.cv ?? 0;
    if ( sys.energyCost > (actor.system.energy.value - freezing) ) {
      return ui.notifications.warn(game.i18n.format(freezing ? "RUNEKIN.Condition.FreezingNoEnergy" : "RUNEKIN.Notify.NoEnergy",
        { cost: sys.energyCost, n: freezing }));
    }
    // Place the area first; cancelling it cancels the Ability (no Energy spent).
    if ( !(await this.placeArea()) ) return;
    if ( sys.energyCost ) await actor.update({ "system.energy.value": actor.system.energy.value - sys.energyCost });

    const skill = sys.skill && (sys.skill in actor.system.skills) ? sys.skill : null;
    if ( (sys.activation === "test") && skill ) {
      return runekinTest({
        actor, item: this, skill,
        attribute: actor.system.skills[skill].attribute,
        label: this.name,
        damage: sys.dealsDamage ? { type: sys.damageType || "mundane" } : null
      });
    }
    return this.toChat();
  }

  /**
   * Use one Consumable: post a card with its effects (Apply buttons for damage, healing
   * and Energy) and reduce the quantity by one.
   */
  async consume() {
    const actor = this.actor;
    const sys = this.system;
    if ( actor && (sys.quantity <= 0) ) return ui.notifications.warn(game.i18n.format("RUNEKIN.Notify.NoneLeft", { name: this.name }));
    if ( !(await this.placeArea()) ) return;
    const L = k => game.i18n.localize(k);
    const fx = sys.effects;
    const type = sys.damageType || "mundane";
    const lines = [];
    const buttons = [];
    if ( fx.damage ) {
      lines.push(game.i18n.format("RUNEKIN.Consumable.DamageLine", { n: fx.damage, type: L(RUNEKIN.damageTypes[type]), range: sys.range }));
      buttons.push(`<button type="button" data-runekin-damage data-amount="${fx.damage}" data-type="${type}"><i class="fa-solid fa-heart-crack"></i> ${L("RUNEKIN.Roll.ApplyDamage")}</button>`);
    }
    if ( fx.heal || fx.energy ) {
      const parts = [];
      if ( fx.heal ) parts.push(game.i18n.format("RUNEKIN.Consumable.HealLine", { n: fx.heal }));
      if ( fx.energy ) parts.push(game.i18n.format("RUNEKIN.Consumable.EnergyLine", { n: fx.energy }));
      lines.push(parts.join(" · "));
      buttons.push(`<button type="button" data-runekin-restore data-health="${fx.heal}" data-energy="${fx.energy}" data-fallback="${actor?.uuid ?? ""}"><i class="fa-solid fa-heart-pulse"></i> ${L("RUNEKIN.Consumable.Apply")}</button>`);
    }
    if ( fx.buff ) lines.push(`<strong>${L("RUNEKIN.Consumable.Buff")}:</strong> ${foundry.utils.escapeHTML(fx.buff)}`);
    const description = await foundry.applications.ux.TextEditor.implementation.enrichHTML(sys.description ?? "", { relativeTo: this });

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="runekin-card consumable-card"><header class="card-header"><img src="${this.img}" width="36" height="36"><h3>${this.name}</h3></header>
        ${lines.map(l => `<p>${l}</p>`).join("")}
        ${buttons.length ? `<div class="card-buttons">${buttons.join("")}</div>` : ""}
        ${description ? `<div class="card-description">${description}</div>` : ""}
        ${this.effects.some(e => !e.transfer) ? `<div class="card-buttons effect-buttons">${game.runekin.Conditions.buttonsFor(this)}</div>` : ""}</div>`
    });
    if ( actor?.isOwner ) await this.update({ "system.quantity": Math.max(0, sys.quantity - 1) });
  }

  /**
   * If this item has an area of effect, let the user place it on the Scene. Tokens inside
   * become the user's targets. Returns false if the user cancelled.
   */
  async placeArea() {
    const area = this.system.area;
    if ( !area || (area.type === "none") || !this.actor ) return true;
    const result = await AreaPlacement.place({
      actor: this.actor, type: area.type, size: area.size, range: this.system.range ?? 0, label: this.name,
      damageType: this.areaDamageType
    });
    return !!result;
  }

  /** The damage type this item's area deals, if any (used to colour the area). */
  get areaDamageType() {
    const s = this.system;
    if ( !s.damageType ) return "";
    if ( this.type === "ability" ) return s.dealsDamage ? s.damageType : "";
    if ( s.category === "consumable" ) return s.effects?.damage ? s.damageType : "";
    if ( s.category === "weapon" ) return s.damageType;
    return "";
  }

  /** Attack with a Weapon: a test of its Skill that deals Base Damage + Successes on a hit. */
  async attack() {
    const actor = this.actor;
    if ( !actor ) return this.toChat();
    const skill = this.system.skill in actor.system.skills ? this.system.skill : null;
    if ( !skill ) return this.toChat();
    if ( !(await this.placeArea()) ) return;
    return runekinTest({
      actor, item: this, weapon: this, skill,
      attribute: actor.system.skills[skill].attribute,
      label: `${this.name} (${game.i18n.localize(`RUNEKIN.Skill.${skill}`)})`,
      damage: { type: this.system.damageType || "mundane" }
    });
  }

  /** Post this item's description to chat. */
  async toChat() {
    const description = await foundry.applications.ux.TextEditor.implementation.enrichHTML(this.system.description ?? "", { relativeTo: this });
    const sys = this.system;
    const tags = [];
    if ( this.type === "ability" ) {
      tags.push(game.i18n.localize(RUNEKIN.abilityActivations[sys.activation]));
      if ( sys.energyCost ) tags.push(`${sys.energyCost} ${game.i18n.localize("RUNEKIN.Energy")}`);
      if ( sys.range ) tags.push(`${game.i18n.localize("RUNEKIN.Range")} ${sys.range}`);
    }
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="runekin-card"><header class="card-header"><img src="${this.img}" width="36" height="36"><h3>${this.name}</h3></header>
        ${tags.length ? `<p class="tags">${tags.map(t => `<span>${t}</span>`).join("")}</p>` : ""}
        <div class="card-description">${description}</div>
        ${this.effects.some(e => !e.transfer) ? `<div class="card-buttons effect-buttons">${game.runekin.Conditions.buttonsFor(this)}</div>` : ""}</div>`
    });
  }
}
