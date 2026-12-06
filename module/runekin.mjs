/**
 * Runekin TTRPG — Foundry Virtual Tabletop system (Version 14).
 */
import { RUNEKIN } from "./config.mjs";
import { TamerData, RunekinData, HavenData, PartyData } from "./data/actor-models.mjs";
import { RunekinFormData, AbilityData, EquipmentData, ArchetypeData, EncounterData, BuildingData, ProjectData } from "./data/item-models.mjs";
import { RunekinActor } from "./documents/actor.mjs";
import { RunekinItem } from "./documents/item.mjs";
import { PartnershipSheet } from "./sheets/actor-sheet.mjs";
import { RunekinItemSheet } from "./sheets/item-sheet.mjs";
import { runekinTest } from "./dice.mjs";
import { Pressure } from "./pressure.mjs";
import { defend, recordDefense, renderContest, resolveContest } from "./contest.mjs";
import { FormFX } from "./fx.mjs";
import { Encounter } from "./encounter.mjs";
import { HavenSheet } from "./sheets/haven-sheet.mjs";
import { PartySheet } from "./sheets/party-sheet.mjs";
import { Party } from "./party.mjs";
import { Calendar, CalendarConfig } from "./calendar.mjs";
import { HUD } from "./hud.mjs";
import { ChatCommands } from "./chat-commands.mjs";
import { Conditions, RunekinActiveEffect } from "./effects.mjs";
import { Initiative, RunekinCombat } from "./initiative.mjs";
import { WorldMap } from "./worldmap.mjs";
import { Havens } from "./havens.mjs";
import { MonthEnd } from "./month-end.mjs";
import { Fusion, FusionConfig } from "./fusion.mjs";

/* -------------------------------------------- */
/*  Init                                        */
/* -------------------------------------------- */

Hooks.once("init", () => {
  console.log("Runekin | Initializing the Runekin TTRPG system");

  CONFIG.RUNEKIN = RUNEKIN;
  game.runekin = { RUNEKIN, runekinTest, Pressure, FormFX, Encounter, defend, resolveContest, seedArchetypes,
    Calendar, CalendarConfig, HUD, WorldMap, Havens, MonthEnd, ChatCommands, Conditions, Initiative, Party, Fusion, FusionConfig };

  // Documents & data models
  CONFIG.Actor.documentClass = RunekinActor;
  CONFIG.Item.documentClass = RunekinItem;
  CONFIG.ActiveEffect.documentClass = RunekinActiveEffect;
  CONFIG.Combat.documentClass = RunekinCombat;
  // Effects on items apply to the owner directly (only while the item is equipped / active).
  CONFIG.ActiveEffect.legacyTransferral = false;
  Conditions.registerStatusEffects();
  Conditions.register();
  Initiative.registerSettings();
  Initiative.register();
  Fusion.registerSettings();
  Fusion.register();
  Object.assign(CONFIG.Actor.dataModels, { tamer: TamerData, runekin: RunekinData, haven: HavenData, party: PartyData });
  Object.assign(CONFIG.Item.dataModels, { form: RunekinFormData, ability: AbilityData, equipment: EquipmentData, archetype: ArchetypeData, encounter: EncounterData, building: BuildingData, project: ProjectData });

  // Token resource bars
  CONFIG.Actor.trackableAttributes = {
    tamer: { bar: ["health", "energy", "hype"], value: ["movement", "level"] },
    runekin: { bar: ["health", "energy", "hype"], value: ["movement", "level"] },
    haven: { bar: [], value: ["population", "security"] },
    party: { bar: [], value: ["coins"] }
  };

  // Rolled initiative (setting "Initiative method"): 1d12 + Agility. The alternating method is in initiative.mjs.
  CONFIG.Combat.initiative = { formula: "1d12 + @attributes.agility.total", decimals: 0 };

  // Sheets
  const DSC = foundry.applications.apps.DocumentSheetConfig;
  DSC.registerSheet(Actor, "runekin", PartnershipSheet, { types: ["tamer", "runekin"], makeDefault: true, label: "RUNEKIN.Sheet.Partnership" });
  DSC.registerSheet(Actor, "runekin", HavenSheet, { types: ["haven"], makeDefault: true, label: "RUNEKIN.Sheet.Haven" });
  DSC.registerSheet(Actor, "runekin", PartySheet, { types: ["party"], makeDefault: true, label: "RUNEKIN.Sheet.Party" });
  DSC.registerSheet(Item, "runekin", RunekinItemSheet, { makeDefault: true, label: "RUNEKIN.Sheet.Item" });

  Pressure.register();
  FormFX.registerSettings();
  HUD.registerSettings();
  // Sheet style: the science-fantasy holo projection, or the original parchment.
  game.settings.register("runekin", "sheetTheme", {
    name: "RUNEKIN.Theme.Name", hint: "RUNEKIN.Theme.Hint",
    scope: "client", config: true, type: String, default: "holo",
    choices: { holo: "RUNEKIN.Theme.holo", parchment: "RUNEKIN.Theme.parchment" },
    onChange: v => document.body.classList.toggle("rk-theme-holo", v === "holo")
  });
  document.body.classList.toggle("rk-theme-holo", game.settings.get("runekin", "sheetTheme") === "holo");
  ChatCommands.register();
  Calendar.registerSettings();
  WorldMap.registerSettings();
  game.settings.register("runekin", "archetypesSeeded", { scope: "world", config: false, type: Boolean, default: false });

  Handlebars.registerHelper("runekinSigned", n => (n > 0 ? `+${n}` : `${n}`));

  return foundry.applications.handlebars.loadTemplates([
    "systems/runekin/templates/chat/test-card.hbs",
    "systems/runekin/templates/chat/opposed-card.hbs",
    "systems/runekin/templates/actor/parts/character-card.hbs",
    "systems/runekin/templates/actor/parts/attributes.hbs",
    "systems/runekin/templates/actor/parts/abilities.hbs",
    "systems/runekin/templates/actor/parts/gear.hbs",
    "systems/runekin/templates/actor/parts/affinities.hbs",
    "systems/runekin/templates/actor/parts/bio.hbs",
    "systems/runekin/templates/actor/parts/effects.hbs",
    "systems/runekin/templates/actor/parts/projects.hbs"
  ]);
});

/* -------------------------------------------- */
/*  Ready                                       */
/* -------------------------------------------- */

Hooks.once("ready", async () => {
  // Runekin linked to a Tamer inherit its Level; re-prepare now that every actor exists.
  for ( const a of game.actors.filter(a => a.type === "runekin" && a.system.tamer) ) a.reset();
  ChatCommands.ready();
  await Calendar.init();
  Calendar.render();
  Pressure.render();
  if ( game.user.isActiveGM && !game.settings.get("runekin", "archetypesSeeded") ) await seedArchetypes();
});

/** Keep partnered Runekin in step with their Tamer's Level, and grant Archetype / Form Abilities on Level Up. */
Hooks.on("updateActor", (actor, changes, options, userId) => {
  const mine = userId === game.user.id;
  if ( actor.type === "runekin" ) {
    const formChange = ["system.activeForm", "system.evolutionChain", "system.level", "system.tamer"]
      .some(p => foundry.utils.hasProperty(changes, p));
    if ( mine && formChange ) actor.syncFormAbilities();
    // New Form: update portrait, token art and size; announce a reversion at 0 Health.
    // (evolve() handles its own appearance and announcement, in order.)
    if ( mine && foundry.utils.hasProperty(changes, "system.activeForm") && !options.runekinEvolving ) {
      const form = actor.system.form;
      if ( form ) (async () => {
        await actor.applyFormAppearance(form);
        if ( options.runekinRevert ) await actor.announceForm(form, "revert");
      })();
    }
    return;
  }
  if ( actor.type !== "tamer" ) return;
  if ( mine && foundry.utils.hasProperty(changes, "system.level") ) {
    for ( const partner of actor.system.partners ) {
      partner.reset();
      if ( partner.isOwner ) partner.syncFormAbilities();
    }
  }
  if ( (userId === game.user.id) && foundry.utils.hasProperty(changes, "system.level") ) actor.syncArchetypeAbilities();
  if ( !foundry.utils.hasProperty(changes, "system.level") && !foundry.utils.hasProperty(changes, "system.attributes") ) return;
  for ( const partner of actor.system.partners ) {
    partner.reset();
    partner.sheet?.render(false);
  }
});

/** When an Archetype or Form changes, re-sync the Abilities it grants. */
for ( const hook of ["createItem", "updateItem", "deleteItem"] ) {
  Hooks.on(hook, (item, ...args) => {
    const userId = args.at(-1);
    if ( userId !== game.user.id ) return;
    if ( (item.type === "archetype") && (item.parent?.type === "tamer") ) item.parent.syncArchetypeAbilities();
    if ( (item.type === "form") && (item.parent?.type === "runekin") ) item.parent.syncFormAbilities();
    if ( (item.type === "equipment") && ["tamer", "runekin"].includes(item.parent?.type) ) item.parent.syncGearAbilities();
  });
}

/* -------------------------------------------- */
/*  Calendar, World Map and Safe Havens         */
/* -------------------------------------------- */

/** Time moved: update the calendar, and post a review card for each month that ended. */
Hooks.on("updateWorldTime", () => {
  Calendar.onTimeChange(m => MonthEnd.post(m));
  Havens.refreshSheets();
});

Hooks.on("canvasReady", () => WorldMap.draw());

/** Danger painted, or Safe Haven tokens moved on the World Map. */
Hooks.on("updateScene", (scene, changes) => {
  if ( scene !== WorldMap.scene ) return;
  if ( foundry.utils.hasProperty(changes, "flags.runekin") || foundry.utils.hasProperty(changes, "flags.-=runekin") ) {
    if ( !WorldMap._painting ) WorldMap.draw();
    Havens.refreshSheets();
  }
});
for ( const hook of ["createToken", "updateToken", "deleteToken"] ) {
  Hooks.on(hook, token => {
    if ( (token.parent !== WorldMap.scene) || (token.actor?.type !== "haven") ) return;
    Havens.refreshSheets();
    if ( canvas.scene === WorldMap.scene ) WorldMap.draw();   // its hex shows as Danger 0
  });
}

/**
 * Where items may go: Safe Havens hold Buildings and Projects; a Party holds gear and Projects;
 * Buildings only go on Safe Havens and Projects only on a Party or Safe Haven.
 */
Hooks.on("preCreateItem", item => {
  const parent = item.parent;
  if ( !(parent instanceof Actor) ) return;
  if ( (parent.type === "haven") && !["building", "project"].includes(item.type) ) {
    ui.notifications.warn(game.i18n.localize("RUNEKIN.Haven.OnlyBuildings"));
    return false;
  }
  if ( (parent.type === "party") && !["equipment", "project"].includes(item.type) ) {
    ui.notifications.warn(game.i18n.localize("RUNEKIN.Party.OnlyGear"));
    return false;
  }
  if ( (item.type === "project") && !["party", "haven"].includes(parent.type) ) {
    ui.notifications.warn(game.i18n.localize("RUNEKIN.Project.OnlyPartyHaven"));
    return false;
  }
  if ( (parent.type !== "haven") && (item.type === "building") ) {
    ui.notifications.warn(game.i18n.localize("RUNEKIN.Building.OnlyHavens"));
    return false;
  }
});

/** Energy Cores, Encounters (and gear a character can't carry) never go onto a Tamer or Runekin. */
Hooks.on("preCreateItem", (item, data) => {
  if ( (item.type === "encounter") && (item.parent instanceof Actor) ) {
    ui.notifications.warn(game.i18n.localize("RUNEKIN.Encounter.NotOnActor"));
    return false;
  }
  if ( (item.type !== "equipment") || !(item.parent instanceof Actor) ) return;
  if ( item.parent.type === "party" ) return;   // the shared inventory can hold any gear
  const category = item.system.category;
  if ( !RUNEKIN.gearRules[category]?.onActor ) {
    ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.NoEnergyCore"));
    return false;
  }
  if ( !RUNEKIN.gearByActor[item.parent.type]?.includes(category) ) {
    ui.notifications.warn(game.i18n.format("RUNEKIN.Notify.WrongGear", {
      item: item.name, actor: game.i18n.localize(`TYPES.Actor.${item.parent.type}`),
      type: game.i18n.localize(RUNEKIN.equipmentCategories[category])
    }));
    return false;
  }
});
Hooks.on("preUpdateItem", (item, changes) => {
  if ( (item.type !== "equipment") || !(item.parent instanceof Actor) || (item.parent.type === "party") ) return;
  const category = foundry.utils.getProperty(changes, "system.category");
  if ( !category || (category === item.system.category) ) return;
  if ( !RUNEKIN.gearRules[category]?.onActor || !RUNEKIN.gearByActor[item.parent.type]?.includes(category) ) {
    ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.CantChangeCategory"));
    return false;
  }
});

/* -------------------------------------------- */
/*  Encounters                                  */
/* -------------------------------------------- */

/** Dropping an Encounter item onto the canvas attaches it to that Scene. */
Hooks.on("dropCanvasData", (canvasObj, data) => {
  if ( (data?.type !== "Item") || !game.user.isGM ) return;
  const item = fromUuidSync(data.uuid);
  if ( item?.type !== "encounter" ) return;
  Encounter.attach(item, canvas.scene);
  return false;
});

/** Keep the tracker in step with the active Scene and its Encounter. */
Hooks.on("updateScene", (scene, changes) => {
  if ( foundry.utils.hasProperty(changes, "flags.runekin") || ("active" in changes) ) Pressure.render();
  if ( ("active" in changes) && changes.active ) Encounter.check();
});
Hooks.on("updateItem", item => { if ( item.type === "encounter" ) Pressure.render(); });

/** Award Pressure on failed Tests, and record opposed rolls on the original card. */
Hooks.on("createChatMessage", message => {
  FormFX.onChatMessage(message);
  Pressure.onChatMessage(message);
  recordDefense(message);
});

/** Wire up the "Apply Damage" buttons and contested targets on Test cards. */
Hooks.on("renderChatMessageHTML", (message, html) => {
  renderContest(message, html);
  Encounter.renderCard(message, html);
  MonthEnd.renderCard(message, html);
  html.querySelectorAll("[data-runekin-effect]").forEach(btn => {
    btn.addEventListener("click", ev => { ev.preventDefault(); Conditions.applyToTokens(btn.dataset.runekinEffect); });
  });
  html.querySelectorAll("[data-runekin-restore]").forEach(btn => {
    btn.addEventListener("click", async event => {
      event.preventDefault();
      const health = Number(btn.dataset.health) || 0;
      const energy = Number(btn.dataset.energy) || 0;
      let actors = canvas.tokens?.controlled.map(t => t.actor).filter(Boolean) ?? [];
      if ( !actors.length ) actors = [...game.user.targets].map(t => t.actor).filter(Boolean);
      if ( !actors.length && btn.dataset.fallback ) actors = [fromUuidSync(btn.dataset.fallback)].filter(Boolean);
      if ( !actors.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.SelectToken"));
      for ( const a of actors ) {
        if ( a.isOwner ) await a.restore({ health, energy });
      }
    });
  });
  html.querySelectorAll("[data-runekin-damage]").forEach(btn => {
    btn.addEventListener("click", async event => {
      event.preventDefault();
      const amount = Number(btn.dataset.amount);
      const type = btn.dataset.type;
      // Selected tokens, or else the current targets (e.g. everyone caught in an area).
      let actors = canvas.tokens?.controlled.map(t => t.actor).filter(Boolean) ?? [];
      if ( !actors.length ) actors = [...game.user.targets].map(t => t.actor).filter(Boolean);
      if ( !actors.length ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Notify.SelectToken"));
      for ( const a of actors ) {
        if ( a.isOwner ) await a.applyDamage(amount, type);
      }
    });
  });
});

/* -------------------------------------------- */
/*  Default Archetypes                          */
/* -------------------------------------------- */

/**
 * Create the rulebook's six Archetypes as world Items (once per world).
 * Players get Observer access so they can pick one from their sheet.
 */
async function seedArchetypes() {
  if ( !game.items.some(i => i.type === "archetype") ) {
    const folder = await Folder.implementation.create({ name: game.i18n.localize("RUNEKIN.ArchetypeFolder"), type: "Item" });
    const icons = {
      harmonist: "icons/magic/life/heart-cross-strong-flame-purple-orange.webp",
      medic: "icons/magic/life/cross-worn-green.webp",
      scout: "icons/tools/navigation/spyglass-telescope-brass.webp",
      strategist: "icons/sundries/documents/document-sealed-red-tan.webp",
      vanguard: "icons/weapons/swords/greatsword-crossguard-steel.webp",
      warden: "icons/equipment/shield/heater-steel-worn.webp"
    };
    const data = Object.entries(RUNEKIN.archetypes).map(([key, a]) => ({
      name: game.i18n.localize(a.label),
      type: "archetype",
      img: icons[key],
      folder: folder.id,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
      system: {
        identifier: key,
        attributeBonuses: a.bonuses,
        description: `<p>${game.i18n.localize(`RUNEKIN.ArchetypeDesc.${key}`)}</p>`
      }
    }));
    await Item.implementation.createDocuments(data);
    ui.notifications.info(game.i18n.localize("RUNEKIN.Notify.ArchetypesCreated"));
  }
  await game.settings.set("runekin", "archetypesSeeded", true);
}
