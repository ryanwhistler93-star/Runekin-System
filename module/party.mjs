import { RUNEKIN } from "./config.mjs";
import { runekinTest } from "./dice.mjs";
import { pickSkill } from "./chat-commands.mjs";

/**
 * Party helpers: moving items between the shared inventory and characters, Projects,
 * resting the whole party and awarding Exp. Anything the clicking user can't change
 * themselves is passed to the GM's client (system socket).
 */

const STACKABLE = ["consumable", "misc"];

/* -------------------------------------------- */
/*  Items                                       */
/* -------------------------------------------- */

/** Can this actor hold this item? (Gear types per character; Projects and anything on a Party.) */
export function canHold(actor, item) {
  if ( !actor ) return false;
  if ( actor.type === "party" ) return ["equipment", "project"].includes(item.type);
  if ( actor.type === "haven" ) return ["building", "project"].includes(item.type);
  if ( item.type !== "equipment" ) return ["ability", "form", "archetype"].includes(item.type) && ["tamer", "runekin"].includes(actor.type);
  const cat = item.system.category;
  return !!RUNEKIN.gearRules[cat]?.onActor && !!RUNEKIN.gearByActor[actor.type]?.includes(cat);
}

export const Party = {

  /**
   * Move `qty` of an item to another actor (stacking Consumables / Misc with the same name).
   * Runs locally if the user owns both ends, otherwise on the GM's client.
   */
  async transfer(item, target, qty = null) {
    if ( !item || !target ) return;
    if ( !canHold(target, item) ) {
      return ui.notifications.warn(game.i18n.format("RUNEKIN.Party.CantHold", { item: item.name, actor: target.name }));
    }
    if ( !(item.isOwner && target.isOwner) ) {
      if ( !game.users.activeGM ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Cmd.NoGM"));
      game.socket.emit("system.runekin", { action: "transfer", from: item.uuid, to: target.uuid, qty, userId: game.user.id });
      return ui.notifications.info(game.i18n.format("RUNEKIN.Party.Sending", { item: item.name, actor: target.name }));
    }
    return this._transfer(item, target, qty);
  },

  async _transfer(item, target, qty) {
    const have = Number(item.system.quantity ?? 1);
    const hasQty = item.system.quantity !== undefined;
    const n = hasQty ? Math.clamp(Number(qty) || have, 1, have) : 1;
    const data = item.toObject();
    delete data._id;
    delete data.flags?.runekin?.grantedBy;
    delete data.flags?.runekin?.grantedByForm;
    delete data.flags?.runekin?.grantedByGear;
    if ( data.system.equipped !== undefined ) data.system.equipped = false;
    if ( hasQty ) data.system.quantity = n;

    // Stack with a matching Consumable / Misc already there.
    const stack = hasQty && STACKABLE.includes(item.system.category)
      ? target.items.find(i => (i.type === item.type) && (i.name === item.name) && (i.system.category === item.system.category))
      : null;
    if ( stack ) await stack.update({ "system.quantity": (stack.system.quantity ?? 0) + n });
    else {
      const created = await target.createEmbeddedDocuments("Item", [data]);
      if ( !created?.length ) return;   // refused (e.g. gear the character can't carry)
    }
    if ( hasQty && (n < have) ) await item.update({ "system.quantity": have - n });
    else await item.delete();

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: target }),
      content: `<div class="runekin-card"><p>${game.i18n.format("RUNEKIN.Party.Moved", {
        n: hasQty ? `${n} × ` : "", item: foundry.utils.escapeHTML(item.name),
        from: foundry.utils.escapeHTML(item.parent?.name ?? "?"), to: foundry.utils.escapeHTML(target.name)
      })}</p></div>`
    });
  },

  /** Ask who to send an item to (and how many), then send it. */
  async sendDialog(item, party) {
    const L = k => game.i18n.localize(k);
    const options = party.system.characters.filter(a => canHold(a, item));
    if ( !options.length ) return ui.notifications.warn(game.i18n.format("RUNEKIN.Party.NobodyCanHold", { item: item.name }));
    const qty = item.system.quantity;
    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.format("RUNEKIN.Party.SendTitle", { item: item.name }), icon: "fa-solid fa-paper-plane" },
      content: `<div class="runekin-roll-dialog">
        <div class="form-group"><label>${L("RUNEKIN.Party.SendTo")}</label><select name="to">
          ${options.map(a => `<option value="${a.uuid}">${foundry.utils.escapeHTML(a.name)} (${L(`TYPES.Actor.${a.type}`)})</option>`).join("")}
        </select></div>
        ${(qty ?? 1) > 1 ? `<div class="form-group"><label>${L("RUNEKIN.Quantity")}</label><input type="number" name="qty" min="1" max="${qty}" value="1"></div>` : ""}
      </div>`,
      rejectClose: false,
      buttons: [{
        action: "send", label: L("RUNEKIN.Party.Send"), icon: "fa-solid fa-paper-plane", default: true,
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
      }, { action: "cancel", label: L("Cancel") }]
    });
    if ( !result || (result === "cancel") ) return;
    return this.transfer(item, fromUuidSync(result.to), Number(result.qty) || 1);
  },

  /* -------------------------------------------- */
  /*  Projects                                    */
  /* -------------------------------------------- */

  /** Characters this user can roll a Project Test for. */
  rollers(project) {
    const holder = project.parent;
    let pool = holder?.type === "party" ? holder.system.characters : [];
    if ( !pool.length ) {
      pool = game.actors.filter(a => ["tamer", "runekin"].includes(a.type) && a.hasPlayerOwner);
    }
    return game.user.isGM ? pool : pool.filter(a => a.isOwner);
  },

  /**
   * Roll a Test for a Project (or a Building under construction) and add the Successes to it.
   * The roller and the Skill are chosen in a dialog (the Project's Skill is pre-selected).
   */
  async rollProject(project) {
    const L = k => game.i18n.localize(k);
    const sys = project.system;
    if ( sys.progress >= sys.cost ) return ui.notifications.info(game.i18n.format("RUNEKIN.Project.AlreadyDone", { name: project.name }));
    const rollers = this.rollers(project);
    if ( !rollers.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Project.NoRoller"));
    const preferred = rollers.find(a => a === game.user.character) ?? rollers[0];
    const want = (sys.skill || "").toLowerCase();
    const skillOptions = actor => {
      const skills = Object.keys(actor.system.skills ?? {}).map(k => [k, `${L(`RUNEKIN.Skill.${k}`)} (${actor.system.skills[k].pool}d${actor.system.die})`]);
      const attrs = Object.keys(RUNEKIN.attributes).map(k => [k, `${L(RUNEKIN.attributes[k])} (${actor.system.attributes[k].total}d${actor.system.die})`]);
      const pick = pickSkill(actor.system, [want])?.skill ?? pickSkill(actor.system, [want])?.attribute ?? "";
      return [...skills, ...attrs].map(([k, label]) => `<option value="${k}" ${k === pick ? "selected" : ""}>${label}</option>`).join("");
    };
    const wantLabel = want ? (L(`RUNEKIN.Skill.${sys.skill}`) !== `RUNEKIN.Skill.${sys.skill}` ? L(`RUNEKIN.Skill.${sys.skill}`) : sys.skill) : L("RUNEKIN.Project.AnySkill");
    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: game.i18n.format("RUNEKIN.Project.RollTitle", { name: project.name }), icon: "fa-solid fa-hammer" },
      content: `<div class="runekin-roll-dialog">
        <p>${game.i18n.format("RUNEKIN.Project.RollHint", { progress: sys.progress, cost: sys.cost, skill: foundry.utils.escapeHTML(wantLabel) })}</p>
        <div class="form-group"><label>${L("RUNEKIN.Project.Roller")}</label><select name="roller">
          ${rollers.map(a => `<option value="${a.uuid}" ${a === preferred ? "selected" : ""}>${foundry.utils.escapeHTML(a.name)}</option>`).join("")}
        </select></div>
        <div class="form-group"><label>${L("RUNEKIN.Project.Skill")}</label><select name="skill">${skillOptions(preferred)}</select></div>
        <div class="form-group"><label>${L("RUNEKIN.Roll.BonusDice")}</label><input type="number" name="bonus" value="0"></div>
      </div>`,
      render: (event, dialog) => {
        const el = dialog.element ?? dialog;
        const roller = el.querySelector("select[name=roller]");
        roller?.addEventListener("change", () => {
          const a = fromUuidSync(roller.value);
          if ( a ) el.querySelector("select[name=skill]").innerHTML = skillOptions(a);
        });
      },
      rejectClose: false,
      buttons: [{
        action: "roll", label: L("RUNEKIN.Project.Roll"), icon: "fa-solid fa-dice", default: true,
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
      }, { action: "cancel", label: L("Cancel") }]
    });
    if ( !result || (result === "cancel") ) return;
    const actor = fromUuidSync(result.roller);
    const pick = actor ? pickSkill(actor.system, [String(result.skill).toLowerCase()]) : null;
    if ( !pick ) return;
    const test = await runekinTest({
      actor, attribute: pick.attribute, skill: pick.skill, prompt: false, tv: 0, targets: [],
      bonusDice: Number(result.bonus) || 0,
      label: game.i18n.format("RUNEKIN.Project.TestLabel", { name: project.name })
    });
    if ( !test ) return;
    return this.addProgress(project, test.successes, actor);
  },

  /** Add Successes to a Project / Building (through the GM if the user can't edit it). */
  async addProgress(project, n, actor = null) {
    if ( !project.isOwner ) {
      if ( !game.users.activeGM ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Cmd.NoGM"));
      return game.socket.emit("system.runekin", { action: "projectAdd", uuid: project.uuid, n, actorName: actor?.name ?? null });
    }
    return this._addProgress(project, n, actor?.name ?? null);
  },

  async _addProgress(project, n, actorName) {
    const sys = project.system;
    const before = sys.progress;
    const after = before + Math.max(0, Number(n) || 0);
    await project.update({ "system.progress": after });
    const done = (before < sys.cost) && (after >= sys.cost);
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ alias: project.parent?.name }),
      content: `<div class="runekin-card project-card"><header class="card-header"><img src="${project.img}" width="32" height="32" alt=""><h3>${foundry.utils.escapeHTML(project.name)}</h3></header>
        <p>${game.i18n.format("RUNEKIN.Project.Added", { n, who: foundry.utils.escapeHTML(actorName ?? "?"), progress: Math.min(after, sys.cost), cost: sys.cost })}</p>
        <div class="pop-bar"><span style="width:${sys.cost ? Math.min(100, Math.round(after / sys.cost * 100)) : 100}%"></span></div>
        ${done ? `<p class="outcome"><i class="fa-solid fa-trophy"></i> ${game.i18n.localize("RUNEKIN.Project.Complete")}${sys.reward ? `: ${foundry.utils.escapeHTML(sys.reward)}` : ""}</p>` : ""}
      </div>`
    });
  },

  /* -------------------------------------------- */
  /*  Rest and Exp                                */
  /* -------------------------------------------- */

  /** GM: everyone in the party Rests at a Safe Haven's Security Level. */
  async restAll(party) {
    if ( !game.user.isGM ) return;
    const L = k => game.i18n.localize(k);
    const havens = game.actors.filter(a => a.type === "haven");
    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: L("RUNEKIN.Party.RestTitle"), icon: "fa-solid fa-campground" },
      content: `<div class="runekin-roll-dialog">
        <p>${L("RUNEKIN.Party.RestHint")}</p>
        <div class="form-group"><label>${L("RUNEKIN.Party.RestAt")}</label><select name="security">
          ${havens.map(h => `<option value="${h.system.security}">${foundry.utils.escapeHTML(h.name)} (${L("RUNEKIN.Haven.Security")} ${h.system.security || "—"})</option>`).join("")}
          ${Object.entries(RUNEKIN.securityLevels).map(([k, s]) => `<option value="${k}">${L(s.label)}</option>`).join("")}
        </select></div></div>`,
      rejectClose: false,
      buttons: [{
        action: "rest", label: L("RUNEKIN.Action.Rest"), icon: "fa-solid fa-campground", default: true,
        callback: (event, button) => Number(button.form.elements.security.value)
      }, { action: "cancel", label: L("Cancel") }]
    });
    if ( !Number.isFinite(result) || (result < 1) ) {
      if ( result === 0 ) ui.notifications.warn(L("RUNEKIN.Party.OverrunHaven"));
      return;
    }
    for ( const a of party.system.memberActors ) await a.rest(result);
  },

  /** GM: give every Tamer in the party some Exp. */
  async awardExp(party) {
    if ( !game.user.isGM ) return;
    const L = k => game.i18n.localize(k);
    const n = await foundry.applications.api.DialogV2.prompt({
      window: { title: L("RUNEKIN.Party.AwardTitle"), icon: "fa-solid fa-star" },
      content: `<div class="runekin-roll-dialog"><div class="form-group"><label>${L("RUNEKIN.Exp")}</label>
        <input type="number" name="exp" value="1" min="1" autofocus></div></div>`,
      ok: { label: L("RUNEKIN.Party.Award"), icon: "fa-solid fa-star", callback: (e, button) => Number(button.form.elements.exp.value) },
      rejectClose: false
    });
    if ( !Number.isFinite(n) || (n <= 0) ) return;
    const tamers = party.system.memberActors.filter(a => a.type === "tamer");
    const lines = [];
    for ( const t of tamers ) {
      await t.update({ "system.exp": t.system.exp + n });
      lines.push(`<li>${foundry.utils.escapeHTML(t.name)}: ${t.system.exp} / ${RUNEKIN.expPerLevel}${t.system.canLevelUp ? ` <strong>${L("RUNEKIN.LevelReady")}</strong>` : ""}</li>`);
    }
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ alias: party.name }),
      content: `<div class="runekin-card"><h3>${game.i18n.format("RUNEKIN.Party.Awarded", { n })}</h3><ul>${lines.join("")}</ul></div>`
    });
  }
};
