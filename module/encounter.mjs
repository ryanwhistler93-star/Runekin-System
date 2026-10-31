import { RUNEKIN } from "./config.mjs";
import { AreaPlacement } from "./areas.mjs";

/**
 * Encounters: Pressure thresholds attached to a Scene.
 *
 * The Scene stores which Encounter it uses (flags.runekin.encounter = Item UUID) and which
 * thresholds have been met / which effects have been used (flags.runekin.encounterState).
 * When Pressure reaches a threshold the active GM gets a whispered card with a button for
 * each effect. A threshold stays met even if Pressure is later spent below it.
 */

/* -------------------------------------------- */
/*  Pure rules                                  */
/* -------------------------------------------- */

/**
 * Thresholds reached at this Pressure that haven't been met yet, lowest first.
 * @param {{id:string, pressure:number}[]} thresholds
 * @param {number} pressure
 * @param {string[]} met  Ids already met
 */
export function newlyMet(thresholds, pressure, met = []) {
  return thresholds
    .filter(t => (t.pressure <= pressure) && !met.includes(t.id))
    .sort((a, b) => a.pressure - b.pressure);
}

/** The lowest threshold not yet met, or null. */
export function nextThreshold(thresholds, met = []) {
  return [...thresholds].filter(t => !met.includes(t.id)).sort((a, b) => a.pressure - b.pressure)[0] ?? null;
}

/* -------------------------------------------- */
/*  Scene state                                 */
/* -------------------------------------------- */

export const Encounter = {

  /** The Scene the players are on. */
  get scene() {
    return game.scenes?.active ?? canvas?.scene ?? null;
  },

  item(scene = this.scene) {
    const uuid = scene?.getFlag("runekin", "encounter");
    if ( !uuid ) return null;
    try { return fromUuidSync(uuid) ?? null; } catch { return null; }
  },

  state(scene = this.scene) {
    const s = scene?.getFlag("runekin", "encounterState") ?? {};
    return { met: s.met ?? [], used: s.used ?? [] };
  },

  async attach(item, scene = this.scene) {
    if ( !game.user.isGM || !scene || (item?.type !== "encounter") ) return;
    await scene.update({ "flags.runekin.encounter": item.uuid, "flags.runekin.encounterState": { met: [], used: [] } });
    ui.notifications.info(game.i18n.format("RUNEKIN.Encounter.Attached", { item: item.name, scene: scene.name }));
    return this.check();
  },

  async detach(scene = this.scene) {
    if ( !game.user.isGM || !scene ) return;
    await scene.update({ "flags.runekin.-=encounter": null, "flags.runekin.-=encounterState": null });
  },

  /** Forget which thresholds were met (e.g. to rerun an Encounter). */
  async reset(scene = this.scene) {
    if ( !game.user.isGM || !scene ) return;
    await scene.setFlag("runekin", "encounterState", { met: [], used: [] });
    ui.notifications.info(game.i18n.localize("RUNEKIN.Encounter.ResetDone"));
    return this.check();
  },

  /** Lowest threshold not yet met on the active Scene. */
  next(scene = this.scene) {
    const item = this.item(scene);
    return item ? nextThreshold(item.system.thresholds, this.state(scene).met) : null;
  },

  /* -------------------------------------------- */
  /*  Threshold checks                            */
  /* -------------------------------------------- */

  /** On the active GM: post a card for every threshold the current Pressure has newly reached. */
  async check() {
    if ( !game.user.isActiveGM ) return;
    const scene = this.scene;
    const item = this.item(scene);
    if ( !item ) return;
    const pressure = game.settings.get("runekin", "pressure");
    const state = this.state(scene);
    const reached = newlyMet(item.system.thresholds, pressure, state.met);
    if ( !reached.length ) return;
    await scene.setFlag("runekin", "encounterState", { ...state, met: [...state.met, ...reached.map(t => t.id)] });
    return this.postCard(item, scene, reached, pressure);
  },

  /** Whisper the GM(s) a card listing these thresholds and their effects. */
  async postCard(item, scene, thresholds, pressure = null) {
    const L = k => game.i18n.localize(k);
    const blocks = thresholds.map(t => `
      <section class="enc-threshold" data-threshold="${t.id}">
        <h4><span class="enc-pressure">${t.pressure}</span> ${foundry.utils.escapeHTML(t.name || L("RUNEKIN.Encounter.Threshold"))}</h4>
        ${t.description ? `<p>${foundry.utils.escapeHTML(t.description)}</p>` : ""}
        <ol class="enc-effects">
          ${t.effects.map((e, i) => `<li><span>${this.describe(e)}</span>
            <button type="button" data-encounter-effect="${t.id}:${i}">${L("RUNEKIN.Encounter.Use")}</button></li>`).join("")}
        </ol>
        <button type="button" class="enc-announce" data-encounter-announce="${t.id}"><i class="fa-solid fa-bullhorn"></i> ${L("RUNEKIN.Encounter.Announce")}</button>
      </section>`).join("");
    const title = pressure === null
      ? game.i18n.format("RUNEKIN.Encounter.ListTitle", { name: item.name })
      : game.i18n.format("RUNEKIN.Encounter.Reached", { n: pressure, name: item.name });
    return ChatMessage.create({
      content: `<div class="runekin-card encounter-card"><header class="card-header"><i class="fa-solid fa-skull"></i><h3>${title}</h3></header>${blocks ||
        `<p>${L("RUNEKIN.Encounter.NoThresholds")}</p>`}</div>`,
      whisper: ChatMessage.getWhisperRecipients("GM").map(u => u.id),
      flags: { runekin: { encounterCard: { sceneId: scene.id, itemUuid: item.uuid } } }
    });
  },

  /** GM card listing every threshold (met or not), for using effects by hand. */
  async showAll() {
    const scene = this.scene;
    const item = this.item(scene);
    if ( !item ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Encounter.None"));
    return this.postCard(item, scene, item.system.sortedThresholds, null);
  },

  /** Short description of an effect for the GM card. */
  describe(e) {
    const L = k => game.i18n.localize(k);
    const name = uuid => { try { return fromUuidSync(uuid)?.name ?? "?"; } catch { return "?"; } };
    const who = L(`RUNEKIN.Encounter.Targets.${e.targets}`);
    const type = L(`RUNEKIN.Encounter.Effect.${e.type}`);
    switch ( e.type ) {
      case "reinforcements": return `<b>${type}:</b> ${e.count} × ${foundry.utils.escapeHTML(name(e.actorUuid))}`;
      case "ability": return `<b>${type}:</b> ${foundry.utils.escapeHTML(name(e.abilityUuid))} → ${who}`;
      case "restore": return `<b>${type}:</b> +${e.health} ${L("RUNEKIN.HealthShort")}, +${e.energy} ${L("RUNEKIN.EnergyShort")} → ${who}`;
      case "area": return `<b>${type}:</b> ${L(`RUNEKIN.Area.Type.${e.areaType}`)} ${e.areaSize}`
        + (e.damage ? `, ${e.damage} ${e.damageType ? L(RUNEKIN.damageTypes[e.damageType]) : ""}` : "");
      case "evolve": return `<b>${type}</b> → ${who}`;
      default: return `<b>${type}:</b> ${foundry.utils.escapeHTML(e.text || "")}`;
    }
  },

  /* -------------------------------------------- */
  /*  Card buttons                                */
  /* -------------------------------------------- */

  /** Wire an Encounter card's buttons and show which effects were used. */
  renderCard(message, html) {
    const data = message.getFlag("runekin", "encounterCard");
    if ( !data ) return;
    const scene = game.scenes.get(data.sceneId);
    const used = this.state(scene).used;
    html.querySelectorAll("[data-encounter-effect]").forEach(btn => {
      const ref = btn.dataset.encounterEffect;
      if ( used.includes(ref) ) {
        btn.classList.add("used");
        btn.innerHTML = `<i class="fa-solid fa-check"></i> ${game.i18n.localize("RUNEKIN.Encounter.Used")}`;
      }
      btn.addEventListener("click", async ev => {
        ev.preventDefault();
        if ( await this.runEffect(data, ref) ) {
          btn.classList.add("used");
          btn.innerHTML = `<i class="fa-solid fa-check"></i> ${game.i18n.localize("RUNEKIN.Encounter.Used")}`;
        }
      });
    });
    html.querySelectorAll("[data-encounter-announce]").forEach(btn => btn.addEventListener("click", ev => {
      ev.preventDefault();
      this.announce(data, btn.dataset.encounterAnnounce);
    }));
  },

  _find(data, ref) {
    const item = fromUuidSync(data.itemUuid);
    const [tid, idx] = ref.split(":");
    const threshold = item?.system.thresholds.find(t => t.id === tid);
    return { item, threshold, effect: threshold?.effects[Number(idx)] };
  },

  /** Tell the players a threshold was reached (name and description). */
  async announce(data, tid) {
    if ( !game.user.isGM ) return;
    const item = fromUuidSync(data.itemUuid);
    const t = item?.system.thresholds.find(x => x.id === tid);
    if ( !t ) return;
    return ChatMessage.create({
      content: `<div class="runekin-card encounter-card announce"><header class="card-header"><i class="fa-solid fa-skull"></i>
        <h3>${foundry.utils.escapeHTML(t.name || game.i18n.localize("RUNEKIN.Encounter.Threshold"))}</h3></header>
        ${t.description ? `<p>${foundry.utils.escapeHTML(t.description)}</p>` : ""}</div>`
    });
  },

  /** Carry out one effect, then mark it used on the Scene. */
  async runEffect(data, ref) {
    if ( !game.user.isGM ) return;
    const scene = game.scenes.get(data.sceneId);
    if ( canvas.scene !== scene ) return ui.notifications.warn(game.i18n.format("RUNEKIN.Encounter.ViewScene", { scene: scene?.name ?? "?" }));
    const { threshold, effect } = this._find(data, ref);
    if ( !effect ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Encounter.Missing"));

    const done = await this._run(effect, threshold);
    if ( done === false ) return false;
    const state = this.state(scene);
    if ( !state.used.includes(ref) ) await scene.setFlag("runekin", "encounterState", { ...state, used: [...state.used, ref] });
    return true;
  },

  /** Tokens an effect applies to. */
  _targets(effect) {
    if ( effect.targets === "selected" ) return canvas.tokens.controlled.filter(t => t.actor);
    return canvas.tokens.placeables.filter(t => t.actor && (t.document.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE));
  },

  async _run(effect, threshold) {
    switch ( effect.type ) {
      case "reinforcements": return this._reinforce(effect);
      case "ability": return this._grantAbility(effect);
      case "restore": return this._restore(effect);
      case "area": return this._area(effect, threshold);
      case "evolve": return this._evolve(effect);
      default:
        await ChatMessage.create({ content: `<div class="runekin-card encounter-card"><p>${foundry.utils.escapeHTML(effect.text || "")}</p></div>` });
        return true;
    }
  },

  /* -------------------------------------------- */
  /*  Effects                                     */
  /* -------------------------------------------- */

  /** GM clicks a hex for each reinforcement; tokens appear centred on those hexes. */
  async _reinforce(effect) {
    let actor = effect.actorUuid ? await fromUuid(effect.actorUuid) : null;
    if ( !(actor instanceof Actor) ) return this._warn("RUNEKIN.Encounter.NoActor");
    // Compendium actors are imported into the world first.
    if ( actor.pack ) actor = await Actor.implementation.create(actor.toObject());
    const points = await pickPoints(effect.count, game.i18n.format("RUNEKIN.Encounter.PlaceHint", { name: actor.name, n: effect.count }));
    if ( !points.length ) return false;
    const data = [];
    for ( const p of points ) {
      const td = await actor.getTokenDocument({ x: p.x, y: p.y });
      const pos = centredOn(td, p);
      data.push(foundry.utils.mergeObject(td.toObject(), pos));
    }
    await canvas.scene.createEmbeddedDocuments("Token", data);
    return true;
  },

  async _grantAbility(effect) {
    const src = effect.abilityUuid ? await fromUuid(effect.abilityUuid) : null;
    if ( src?.type !== "ability" ) return this._warn("RUNEKIN.Encounter.NoAbility");
    const tokens = this._targets(effect);
    if ( !tokens.length ) return this._warn("RUNEKIN.Encounter.NoTargets");
    for ( const t of tokens ) {
      const data = src.toObject();
      delete data._id;
      data.system.user = t.actor.type === "tamer" ? "tamer" : "runekin";
      foundry.utils.setProperty(data, "flags.runekin.grantedByPressure", true);
      await t.actor.createEmbeddedDocuments("Item", [data]);
    }
    return this._report("RUNEKIN.Encounter.Granted", { ability: src.name, n: tokens.length });
  },

  async _restore(effect) {
    const tokens = this._targets(effect);
    if ( !tokens.length ) return this._warn("RUNEKIN.Encounter.NoTargets");
    for ( const t of tokens ) await t.actor.restore({ health: effect.health, energy: effect.energy });
    return true;
  },

  /** Place an area (Burst anywhere; other shapes from the GM's selected token), then offer damage. */
  async _area(effect, threshold) {
    let token = null;
    if ( effect.areaType !== "burst" ) {
      token = canvas.tokens.controlled[0] ?? null;
      if ( !token ) return this._warn("RUNEKIN.Encounter.SelectOrigin");
    }
    const result = await AreaPlacement.place({
      actor: token?.actor ?? null, token, type: effect.areaType, size: effect.areaSize,
      damageType: effect.damageType, label: threshold?.name || game.i18n.localize("RUNEKIN.Encounter.Threshold")
    });
    if ( !result ) return false;
    if ( effect.damage ) {
      const type = effect.damageType || "mundane";
      await ChatMessage.create({
        content: `<div class="runekin-card encounter-card"><header class="card-header"><h3>${foundry.utils.escapeHTML(threshold?.name || "")}</h3></header>
          <p>${game.i18n.format("RUNEKIN.Encounter.AreaDamage", { n: effect.damage, type: game.i18n.localize(RUNEKIN.damageTypes[type]), count: result.tokens.length })}</p>
          <div class="card-buttons"><button type="button" data-runekin-damage data-amount="${effect.damage}" data-type="${type}">
            <i class="fa-solid fa-heart-crack"></i> ${game.i18n.localize("RUNEKIN.Roll.ApplyDamage")}</button></div></div>`
      });
    }
    return true;
  },

  /** Each target Runekin evolves to a Form it knows one Stage higher (ignoring Energy and limits). */
  async _evolve(effect) {
    const tokens = this._targets(effect).filter(t => t.actor.type === "runekin");
    let n = 0;
    for ( const t of tokens ) {
      const a = t.actor;
      const order = a.system.form?.system.order ?? 0;
      const next = a.items.filter(i => (i.type === "form") && (i.system.order === order + 1))[0];
      if ( !next ) continue;
      await a.evolve(next.id, { force: true });
      n++;
    }
    if ( !n ) return this._warn("RUNEKIN.Encounter.NoneEvolved");
    return true;
  },

  _warn(key) {
    ui.notifications.warn(game.i18n.localize(key));
    return false;
  },

  _report(key, data) {
    ui.notifications.info(game.i18n.format(key, data));
    return true;
  }
};

/* -------------------------------------------- */
/*  Canvas helpers                              */
/* -------------------------------------------- */

/** Top-left position that centres this token on the hex under `point`, snapped to the grid. */
export function centredOn(td, point) {
  const grid = canvas.grid;
  const center = grid.getCenterPoint(grid.getOffset(point));
  const px = (typeof td.getSize === "function")
    ? td.getSize()
    : { width: td.width * (grid.sizeX ?? grid.size), height: td.height * (grid.sizeY ?? grid.size) };
  let pos = { x: center.x - (px.width / 2), y: center.y - (px.height / 2) };
  if ( typeof td.getSnappedPosition === "function" ) pos = td.getSnappedPosition(pos);
  return { x: Math.round(pos.x), y: Math.round(pos.y) };
}

/** Let the GM click up to `count` points on the canvas (right-click or Esc to stop early). */
export function pickPoints(count, hint) {
  return new Promise(resolve => {
    const layer = canvas.interface ?? canvas.stage;
    const capture = new PIXI.Graphics();
    const marks = new PIXI.Graphics();
    const r = canvas.dimensions.rect;
    capture.beginFill(0x000000, 0.001).drawRect(r.x, r.y, r.width, r.height).endFill();
    capture.eventMode = "static";
    capture.cursor = "crosshair";
    layer.addChild(marks, capture);
    const points = [];
    const finish = () => {
      capture.off("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
      layer.removeChild(marks, capture);
      marks.destroy(); capture.destroy();
      resolve(points);
    };
    const onDown = event => {
      event.stopPropagation();
      if ( event.button === 2 ) return finish();
      if ( event.button !== 0 ) return;
      const p = event.getLocalPosition(canvas.stage);
      const c = canvas.grid.getCenterPoint(canvas.grid.getOffset(p));
      points.push(c);
      const pts = canvas.grid.getVertices(canvas.grid.getOffset(p)).flatMap(v => [v.x, v.y]);
      marks.lineStyle(3, 0xc0392b, 0.9).beginFill(0xc0392b, 0.3).drawPolygon(pts).endFill();
      if ( points.length >= count ) finish();
    };
    const onKey = event => {
      if ( event.key !== "Escape" ) return;
      event.preventDefault();
      event.stopPropagation();
      finish();
    };
    capture.on("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    if ( hint ) ui.notifications.info(hint);
  });
}
