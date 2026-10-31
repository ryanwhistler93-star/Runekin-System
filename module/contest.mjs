import { RUNEKIN } from "./config.mjs";
import { rollPool, postMessage, applyTestEffects } from "./dice.mjs";
import { Pressure } from "./pressure.mjs";

/* -------------------------------------------- */
/*  Pure rules                                  */
/* -------------------------------------------- */

/**
 * Resolve an opposed Test between an attacker and a defender.
 * Ties go to whoever rolled more dice, then whoever rolled more maximum results,
 * otherwise the GM decides.
 * @param {{successes:number, pool:number, maxResults:number}} att
 * @param {{successes:number, pool:number, maxResults:number}} def
 * @returns {{winner: "attacker"|"defender"|"gm", by: string, diff: number, fantastic: boolean}}
 */
export function resolveContest(att, def) {
  let winner;
  let by = "successes";
  if ( att.successes > def.successes ) winner = "attacker";
  else if ( def.successes > att.successes ) winner = "defender";
  else if ( att.pool !== def.pool ) { winner = att.pool > def.pool ? "attacker" : "defender"; by = "dice"; }
  else if ( att.maxResults !== def.maxResults ) { winner = att.maxResults > def.maxResults ? "attacker" : "defender"; by = "max"; }
  else { winner = "gm"; by = "gm"; }

  const diff = Math.abs(att.successes - def.successes);
  const [w, l] = winner === "attacker" ? [att, def] : [def, att];
  // A Fantastic Success needs double the loser's Successes, and the loser must have rolled at least one.
  const fantastic = (winner !== "gm") && (l.successes > 0) && (w.successes >= l.successes * 2);
  return { winner, by, diff, fantastic };
}

/** Pick a sensible default defending Skill. */
export function defaultDefenseSkill(attackSkill, defenderSkills, defenderType) {
  const prefs = [...(RUNEKIN.defenseDefaults[attackSkill] ?? []), ...(RUNEKIN.defenseDefaults[`_${defenderType}`] ?? [])];
  return prefs.find(s => s in defenderSkills) ?? Object.keys(defenderSkills)[0];
}

/* -------------------------------------------- */
/*  Defending                                   */
/* -------------------------------------------- */

function targetActor(target) {
  try { return fromUuidSync(target.tokenUuid)?.actor ?? null; } catch { return null; }
}

/** Roll the defender's opposed Test for one target on a Test card. */
export async function defend(message, index) {
  const test = message.getFlag("runekin", "test");
  const target = test?.targets?.[index];
  if ( !target || target.result ) return;
  const actor = targetActor(target);
  if ( !actor ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Contest.NoTarget"));
  if ( !actor.isOwner ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Contest.NotOwner"));

  const sys = actor.system;
  const preselect = defaultDefenseSkill(test.skill, sys.skills, actor.type);
  const options = Object.entries(sys.skills).map(([k, s]) =>
    `<option value="${k}" ${k === preselect ? "selected" : ""}>${game.i18n.localize(`RUNEKIN.Skill.${k}`)} (${s.pool}d${sys.die})</option>`).join("");
  const attacker = fromUuidSync(test.actorUuid);
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.format("RUNEKIN.Contest.DefendTitle", { name: actor.name }) },
    content: `<div class="runekin-roll-dialog">
      <p>${game.i18n.format("RUNEKIN.Contest.DefendHint", { attacker: attacker?.name ?? "?", label: test.label, n: test.successes })}</p>
      <div class="form-group"><label>${game.i18n.localize("RUNEKIN.SkillLabel")}</label><select name="skill">${options}</select></div>
      <div class="form-group"><label>${game.i18n.localize("RUNEKIN.Roll.BonusDice")}</label><input type="number" name="bonusDice" value="0"></div>
    </div>`,
    rejectClose: false,
    buttons: [{
      action: "roll", label: game.i18n.localize("RUNEKIN.Contest.Defend"), icon: "fa-solid fa-shield", default: true,
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    }, { action: "cancel", label: game.i18n.localize("Cancel") }]
  });
  if ( !choice || (choice === "cancel") ) return;

  const skill = choice.skill;
  const pool = Math.max(0, sys.skills[skill].pool + (Number(choice.bonusDice) || 0) + (Number(sys.buffs?.dice) || 0));
  const notes = [];
  const { faces, successes, maxResults, rolls } = await applyTestEffects(actor, await rollPool(pool, sys.die), notes);
  const contest = resolveContest(test, { successes, pool, maxResults });
  const threshold = RUNEKIN.successThreshold[sys.die];

  const content = await foundry.applications.handlebars.renderTemplate("systems/runekin/templates/chat/opposed-card.hbs", {
    defender: actor.name,
    attacker: attacker?.name ?? "?",
    label: `${game.i18n.localize(`RUNEKIN.Skill.${skill}`)} vs ${test.label}`,
    faces: faces.map(f => ({ value: f, success: f >= threshold, max: f === sys.die })),
    die: sys.die, pool, successes, maxResults,
    attackerSuccesses: test.successes,
    verdict: verdictText(contest, attacker?.name ?? "?", actor.name),
    notes
  });

  return postMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    rolls,
    flags: { runekin: { opposed: { messageId: message.id, index, skill, successes, pool, maxResults, die: sys.die } } }
  });
}

function verdictText(contest, attackerName, defenderName) {
  if ( contest.winner === "gm" ) return game.i18n.localize("RUNEKIN.Contest.TieGM");
  const name = contest.winner === "attacker" ? attackerName : defenderName;
  const key = contest.by === "successes" ? "RUNEKIN.Contest.Wins" : `RUNEKIN.Contest.WinsTie.${contest.by}`;
  let text = game.i18n.format(key, { name, diff: contest.diff });
  if ( contest.fantastic ) text += ` ${game.i18n.localize("RUNEKIN.Outcome.fantastic")}`;
  return text;
}

/* -------------------------------------------- */
/*  GM-side resolution                          */
/* -------------------------------------------- */

/**
 * On the active GM's client: record a defender's result on the original Test card
 * and apply Hype, Fantastic Success rewards and Pressure.
 */
export async function recordDefense(message) {
  if ( !game.user.isActiveGM ) return;
  const opposed = message.getFlag("runekin", "opposed");
  if ( !opposed ) return;
  const original = game.messages.get(opposed.messageId);
  const test = original?.getFlag("runekin", "test");
  if ( !test?.targets?.[opposed.index] || test.targets[opposed.index].result ) return;

  const target = test.targets[opposed.index];
  const attacker = fromUuidSync(test.actorUuid);
  const defender = targetActor(target);
  const contest = resolveContest(test, opposed);
  const notes = [];

  if ( contest.winner !== "gm" ) {
    const [winner, loser] = contest.winner === "attacker" ? [attacker, defender] : [defender, attacker];

    // Hype is earned in Combat by beating the opposed Test; Fantastic Successes add more.
    if ( winner?.inCombat ) {
      const ws = winner.system;
      let hype = contest.diff;
      const update = {};
      if ( contest.fantastic ) {
        hype += Math.ceil(ws.hype.max / 2);
        update["system.energy.value"] = Math.min(ws.energy.max, ws.energy.value + 1);
      }
      update["system.hype.value"] = Math.min(ws.hype.max, ws.hype.value + hype);
      await winner.update(update);
      notes.push(game.i18n.format("RUNEKIN.Contest.HypeGain", { name: winner.name, n: hype }));
    }

    // A Player who fails an opposed Test against a Foe hands the GM Pressure.
    if ( loser?.hasPlayerOwner && !winner?.hasPlayerOwner && (contest.diff > 0)
      && game.settings.get("runekin", "autoPressure") ) {
      await Pressure.add(contest.diff);
      notes.push(game.i18n.format("RUNEKIN.Roll.PressureGain", { n: contest.diff }));
    }
  }

  const targets = foundry.utils.deepClone(test.targets);
  targets[opposed.index].result = {
    successes: opposed.successes,
    skill: opposed.skill,
    ...contest,
    notes
  };
  await original.update({ "flags.runekin.test.targets": targets });
}

/* -------------------------------------------- */
/*  Chat card rendering                         */
/* -------------------------------------------- */

/** Draw the target list onto a Test card and wire its buttons. */
export function renderContest(message, html) {
  const test = message.getFlag("runekin", "test");
  const zone = html.querySelector(".contest-targets");
  if ( !zone || !test?.targets?.length ) return;
  const attacker = fromUuidSync(test.actorUuid);
  const L = k => game.i18n.localize(k);

  zone.innerHTML = test.targets.map((t, i) => {
    const actor = targetActor(t);
    const canDefend = actor?.isOwner;
    let body;
    if ( !t.result ) {
      body = canDefend
        ? `<button type="button" data-runekin-defend="${i}"><i class="fa-solid fa-shield"></i> ${L("RUNEKIN.Contest.Defend")}</button>`
        : `<span class="awaiting">${L("RUNEKIN.Contest.Awaiting")}</span>`;
    } else {
      const r = t.result;
      const verdict = verdictText(r, attacker?.name ?? "?", t.name);
      const hitAmount = test.damage?.amount ?? test.successes;
      const hit = (r.winner === "attacker") && test.damage && (test.successes > 0) && (hitAmount > 0);
      const dmgType = test.damage?.type ?? "mundane";
      body = `<span class="def-result">${r.successes} ${L("RUNEKIN.Roll.Successes")} (${L(`RUNEKIN.Skill.${r.skill}`)})</span>
        <span class="verdict winner-${r.winner}">${verdict}</span>
        ${(r.notes ?? []).map(n => `<span class="note">${n}</span>`).join("")}
        ${hit && canDefend ? `<button type="button" data-runekin-target-damage="${i}"><i class="fa-solid fa-heart-crack"></i>
          ${game.i18n.format("RUNEKIN.Contest.ApplyHit", { n: hitAmount, type: L(RUNEKIN.damageTypes[dmgType]) })}</button>` : ""}`;
    }
    return `<li class="contest-target"><img src="${t.img}" alt=""><span class="target-name">${t.name}</span><div class="target-body">${body}</div></li>`;
  }).join("");

  zone.querySelectorAll("[data-runekin-defend]").forEach(btn => btn.addEventListener("click", ev => {
    ev.preventDefault();
    defend(message, Number(btn.dataset.runekinDefend));
  }));
  zone.querySelectorAll("[data-runekin-target-damage]").forEach(btn => btn.addEventListener("click", ev => {
    ev.preventDefault();
    const t = test.targets[Number(btn.dataset.runekinTargetDamage)];
    targetActor(t)?.applyDamage(test.damage?.amount ?? test.successes, test.damage?.type ?? "mundane");
    btn.disabled = true;
  }));
}
