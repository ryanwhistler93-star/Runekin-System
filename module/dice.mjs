import { RUNEKIN } from "./config.mjs";

/* -------------------------------------------- */
/*  Pure helpers (no Foundry dependencies)      */
/* -------------------------------------------- */

/** Count successes for a list of die faces. */
export function countSuccesses(faces, die) {
  const t = RUNEKIN.successThreshold[die];
  return faces.filter(f => f >= t).length;
}

/**
 * Judge a Test result against a static Test Value.
 * @returns {{outcome: string, pressure: number}}
 * outcome: "fantastic" | "success" | "cost" | "failure" | "none"
 */
export function judgeTest(successes, tv) {
  if ( !tv || tv <= 0 ) return { outcome: "none", pressure: 0 };
  if ( successes >= tv * 2 ) return { outcome: "fantastic", pressure: 0 };
  if ( successes > tv ) return { outcome: "success", pressure: 0 };
  if ( successes === tv ) return { outcome: "cost", pressure: 0 };
  return { outcome: "failure", pressure: tv - successes };
}

/**
 * Conditions and effects that change a Test after the dice are rolled:
 * Hampered (reroll up to CV Successes, then it's used up) and Success bonuses from effects.
 * @param {Actor} actor
 * @param {{roll: Roll|null, faces: number[], successes: number, maxResults: number}} result
 * @param {string[]} notes  Notes for the card (added to)
 */
export async function applyTestEffects(actor, result, notes) {
  const sys = actor.system;
  const die = sys.die;
  const threshold = RUNEKIN.successThreshold[die];
  let { faces, successes, maxResults } = result;
  const rolls = result.roll ? [result.roll] : [];
  const hampered = sys.conditions?.hampered;
  if ( hampered && (successes > 0) && (hampered.cv > 0) ) {
    const n = Math.min(hampered.cv, successes);
    const reroll = await new Roll(`${n}d${die}`).evaluate();
    rolls.push(reroll);
    const fresh = reroll.dice[0].results.map(r => r.result);
    let k = 0;
    faces = faces.map(f => ((k < n) && (f >= threshold)) ? fresh[k++] : f);
    successes = countSuccesses(faces, die);
    maxResults = faces.filter(f => f === die).length;
    notes.push(game.i18n.format("RUNEKIN.Condition.HamperedUsed", { n }));
    await game.runekin.Conditions.consume(actor, "hampered");
  }
  const bonus = Number(sys.buffs?.successes) || 0;
  if ( bonus ) {
    successes = Math.max(0, successes + bonus);
    notes.push(game.i18n.format("RUNEKIN.Effect.SuccessNote", { n: bonus > 0 ? `+${bonus}` : bonus }));
  }
  return { faces, successes, maxResults, rolls };
}

/** Test Value for a difficulty at a given level. */
export function testValueFor(difficulty, level) {
  const row = RUNEKIN.testValues[difficulty];
  return row ? row[RUNEKIN.levelBand(level)] : 0;
}

/**
 * Roll a pool of dice and count Successes.
 * @returns {Promise<{roll: Roll|null, faces: number[], successes: number, maxResults: number}>}
 */
export async function rollPool(pool, die) {
  let roll = null;
  let faces = [];
  if ( pool > 0 ) {
    roll = new Roll(`${pool}d${die}cs>=${RUNEKIN.successThreshold[die]}`);
    await roll.evaluate();
    faces = roll.dice[0]?.results.map(r => r.result) ?? [];
  }
  return { roll, faces, successes: countSuccesses(faces, die), maxResults: faces.filter(f => f === die).length };
}

/** Apply the chosen roll mode and post a chat message. */
export function postMessage(messageData) {
  const rollMode = game.settings.get("core", "rollMode");
  if ( typeof ChatMessage.applyRollMode === "function" ) ChatMessage.applyRollMode(messageData, rollMode);
  return ChatMessage.create(messageData);
}

/** Tokens the user currently targets, excluding the rolling actor's own tokens. */
export function currentTargets(actor) {
  return Array.from(game.user.targets ?? [])
    .filter(t => t.actor && (t.actor !== actor))
    .map(t => ({ tokenUuid: t.document.uuid, name: t.name, img: t.document.texture?.src ?? t.actor.img, result: null }));
}

/* -------------------------------------------- */
/*  Dialog                                      */
/* -------------------------------------------- */

async function promptTest({ title, pool, die, level, damage, defaultType, targets = [], weapons = [], weaponId = "" }) {
  const dmgTypes = Object.entries(RUNEKIN.damageTypes)
    .map(([k, v]) => `<option value="${k}" ${k === (damage?.type ?? defaultType ?? "mundane") ? "selected" : ""}>${game.i18n.localize(v)}</option>`).join("");
  const diffs = Object.entries(RUNEKIN.difficulties).map(([k, v]) => {
    const tv = testValueFor(k, level);
    const suffix = tv ? ` (TV ${tv})` : "";
    return `<option value="${k}">${game.i18n.localize(v)}${suffix}</option>`;
  }).join("");

  const content = `
    <div class="runekin-roll-dialog">
      <p class="pool-summary">${game.i18n.format("RUNEKIN.Roll.PoolSummary", { pool, die })}</p>
      ${targets.length ? `<p class="target-summary"><i class="fa-solid fa-crosshairs"></i> ${game.i18n.format("RUNEKIN.Contest.Targeting", { names: targets.map(t => t.name).join(", ") })}</p>` : ""}
      <div class="form-group">
        <label>${game.i18n.localize("RUNEKIN.Roll.Difficulty")}</label>
        <select name="difficulty">${diffs}</select>
      </div>
      <div class="form-group">
        <label>${game.i18n.localize("RUNEKIN.Roll.CustomTV")}</label>
        <input type="number" name="customTV" value="0" min="0">
      </div>
      <div class="form-group">
        <label>${game.i18n.localize("RUNEKIN.Roll.BonusDice")}</label>
        <input type="number" name="bonusDice" value="0">
      </div>
      <div class="form-group">
        <label>${game.i18n.localize("RUNEKIN.Roll.DealDamage")}</label>
        <input type="checkbox" name="dealDamage" ${(damage || weaponId) ? "checked" : ""}>
        <select name="damageType">${dmgTypes}</select>
      </div>
      ${weapons.length ? `<div class="form-group">
        <label>${game.i18n.localize("RUNEKIN.Roll.Weapon")}</label>
        <select name="weaponId">
          <option value="">${game.i18n.localize("RUNEKIN.Roll.NoWeapon")}</option>
          ${weapons.map(w => `<option value="${w.id}" ${w.id === weaponId ? "selected" : ""}>${foundry.utils.escapeHTML(w.name)} (${game.i18n.format("RUNEKIN.Roll.WeaponBase", { n: w.system.baseDamage })})</option>`).join("")}
        </select>
      </div>
      <p class="hint">${game.i18n.localize("RUNEKIN.Roll.WeaponHint")}</p>` : ""}
    </div>`;

  return foundry.applications.api.DialogV2.wait({
    window: { title },
    content,
    rejectClose: false,
    buttons: [{
      action: "roll",
      label: game.i18n.localize("RUNEKIN.Roll.Roll"),
      icon: "fa-solid fa-dice",
      default: true,
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    }, {
      action: "cancel",
      label: game.i18n.localize("Cancel")
    }]
  });
}

/* -------------------------------------------- */
/*  Main Test                                   */
/* -------------------------------------------- */

/**
 * Make a Runekin Test: roll (Attribute + Skill) dice and count Successes.
 * @param {object} config
 * @param {Actor} config.actor
 * @param {string} config.attribute       Attribute key
 * @param {string|null} [config.skill]    Skill key
 * @param {string} [config.label]         Flavor label
 * @param {object|null} [config.damage]   Default damage {type}
 * @param {boolean} [config.prompt=true]  Show the dialog
 * @param {number} [config.tv]            Test Value when not prompting
 * @param {number} [config.bonusDice]     Extra dice when not prompting
 * @param {string} [config.purpose]       "focus" to regain Energy equal to Successes
 * @param {Item} [config.item]            Originating item
 */
export async function runekinTest(config) {
  const { actor, attribute, skill = null, purpose = null, item = null } = config;
  const sys = actor.system;
  const attrTotal = sys.attributes[attribute]?.total ?? 0;
  const skillTotal = skill ? (sys.skills[skill]?.total ?? 0) : 0;
  const die = sys.die;
  const level = sys.effectiveLevel;

  const attrLabel = game.i18n.localize(RUNEKIN.attributes[attribute]);
  const skillLabel = skill ? game.i18n.localize(`RUNEKIN.Skill.${skill}`) : null;
  const label = config.label ?? (skillLabel ? `${skillLabel} (${attrLabel})` : attrLabel);

  const targets = config.targets ?? currentTargets(actor);
  let tv = config.tv ?? 0;
  let bonusDice = config.bonusDice ?? 0;
  let damage = config.damage ?? null;
  // Equipped weapons this actor can add to a damaging test.
  const weapons = actor.items.filter(i => (i.type === "equipment") && (i.system.category === "weapon") && i.system.equipped);
  let weapon = config.weapon ?? null;

  if ( config.prompt !== false ) {
    const result = await promptTest({ title: `${actor.name}: ${label}`, pool: attrTotal + skillTotal, die, level, damage,
      defaultType: weapon?.system.damageType || config.defaultDamageType, targets, weapons, weaponId: weapon?.id ?? "" });
    if ( !result || (result === "cancel") ) return null;
    tv = result.difficulty === "custom" ? Number(result.customTV) || 0 : testValueFor(result.difficulty, level);
    bonusDice = Number(result.bonusDice) || 0;
    weapon = result.weaponId ? actor.items.get(result.weaponId) : null;
    damage = (result.dealDamage || weapon) ? { type: weapon?.system.damageType || result.damageType } : null;
  } else if ( weapon && !damage ) {
    damage = { type: weapon.system.damageType || "mundane" };
  }
  if ( damage && weapon ) damage.base = weapon.system.baseDamage;

  const buffs = sys.buffs ?? {};
  const effectDice = Number(buffs.dice) || 0;
  const pool = Math.max(0, attrTotal + skillTotal + bonusDice + effectDice);
  const threshold = RUNEKIN.successThreshold[die];
  const notes = [];
  if ( effectDice ) notes.push(game.i18n.format("RUNEKIN.Effect.DiceNote", { n: effectDice > 0 ? `+${effectDice}` : effectDice }));

  const first = await rollPool(pool, die);
  const { roll } = first;
  const { faces, successes, maxResults, rolls } = await applyTestEffects(actor, first, notes);
  const { outcome, pressure } = judgeTest(successes, tv);

  // Resource side-effects that the roller is allowed to apply directly.
  const updates = {};
  if ( purpose === "focus" && successes > 0 ) {
    updates["system.energy.value"] = sys.energy.value + successes;
    notes.push(game.i18n.format("RUNEKIN.Roll.FocusGain", { n: successes }));
  }
  if ( outcome === "fantastic" ) {
    if ( actor.inCombat ) {
      const hype = Math.ceil(sys.hype.max / 2);
      updates["system.hype.value"] = Math.min(sys.hype.max, sys.hype.value + hype);
      updates["system.energy.value"] = (updates["system.energy.value"] ?? sys.energy.value) + 1;
      notes.push(game.i18n.format("RUNEKIN.Roll.FantasticCombat", { hype }));
    } else {
      notes.push(game.i18n.localize("RUNEKIN.Roll.FantasticNoncombat"));
    }
  }
  if ( outcome === "cost" ) notes.push(game.i18n.localize("RUNEKIN.Roll.CostNote"));
  if ( !foundry.utils.isEmpty(updates) && actor.isOwner ) await actor.update(updates);

  // Damage from Skill Tests: a hit (at least one Success) deals the weapon's Base Damage
  // plus the Successes. Range is the weapon's or ability's, else half the Attribute rounded up.
  const base = damage?.base ?? 0;
  let dmgAmount = base + successes + (Number(buffs.damage) || 0);
  // Weakened: the next damage dealt is reduced by CV (before Affinities), then it's used up.
  const weakened = sys.conditions?.weakened;
  if ( damage && (successes > 0) && weakened ) {
    dmgAmount = Math.max(0, dmgAmount - weakened.cv);
    notes.push(game.i18n.format("RUNEKIN.Condition.WeakenedUsed", { n: weakened.cv }));
    await game.runekin.Conditions.consume(actor, "weakened");
  }
  const dmg = damage && successes > 0 ? {
    amount: dmgAmount,
    base,
    successes,
    weapon: weapon?.name ?? null,
    type: damage.type ?? "mundane",
    typeLabel: game.i18n.localize(RUNEKIN.damageTypes[damage.type ?? "mundane"]),
    range: weapon?.system.range || item?.system.range || Math.ceil(attrTotal / 2),
    condition: outcome === "fantastic"
  } : null;

  const playerOwned = actor.hasPlayerOwner;
  // The item's text goes on the card, so inline buttons like [[damage:S:cold]] use this Test's Successes.
  const description = item?.system?.description
    ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, { relativeTo: item })
    : "";
  const content = await foundry.applications.handlebars.renderTemplate("systems/runekin/templates/chat/test-card.hbs", {
    label,
    actorName: actor.name,
    item: item ? { name: item.name, img: item.img } : null,
    faces: faces.map(f => ({ value: f, success: f >= threshold, max: f === die })),
    die, pool, bonusDice, successes, maxResults, tv,
    outcome,
    outcomeLabel: outcome === "none" ? null : game.i18n.localize(`RUNEKIN.Outcome.${outcome}`),
    pressure: playerOwned ? pressure : 0,
    notes,
    damage: dmg,
    contested: targets.length > 0,
    description,
    openDescription: /rk-cmd/.test(description),
    // A Fantastic Success on a damaging Test can inflict a Condition aligned with the damage type.
    conditionButtons: (dmg && (outcome === "fantastic"))
      ? Object.entries(RUNEKIN.conditions).filter(([, c]) => c.types.includes(dmg.type)).map(([id]) => `[[condition:${id}]]`)
      : [],
    effectButtons: item ? game.runekin.Conditions.buttonsFor(item) : ""
  });

  const messageData = {
    speaker: ChatMessage.getSpeaker({ actor }),
    content,
    rolls,
    flags: { runekin: {
      test: {
        actorUuid: actor.uuid, label, skill, attribute,
        successes, tv, outcome, die, maxResults, pool,
        damage: damage ? { type: damage.type ?? "mundane", base, amount: dmg?.amount ?? 0, weapon: weapon?.name ?? null } : null,
        targets
      },
      pressure: playerOwned ? pressure : 0
    } }
  };
  await postMessage(messageData);
  return { roll, successes, outcome, tv, pressure };
}
