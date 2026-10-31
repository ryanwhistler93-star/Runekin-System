import { RUNEKIN } from "./config.mjs";
import { generateDanger } from "./danger-gen.mjs";

/**
 * The World Map: one Scene whose hexes carry Danger Levels (0-12).
 * Levels are stored on that Scene as flags.runekin.danger = { "i,j": level }.
 * Hexes with no level are unexplored.
 */

export const cellKey = c => `${c.i},${c.j}`;
export const parseKey = k => { const [i, j] = k.split(",").map(Number); return { i, j }; };

/** A grid offset on the map's plane: just i and j (V14 offsets can also carry a level, k). */
export const flat = c => ({ i: c.i, j: c.j });

/**
 * The hexes around a cell on the same plane, each once, never the cell itself.
 * (In V14, getAdjacentOffsets of a 3D offset also returns the cells above and below it.)
 */
export function adjacent2D(grid, cell) {
  const c = flat(cell);
  const seen = new Set([cellKey(c)]);
  const out = [];
  for ( const n of grid.getAdjacentOffsets(c) ) {
    const f = flat(n);
    const k = cellKey(f);
    if ( seen.has(k) ) continue;
    seen.add(k);
    out.push(f);
  }
  return out;
}

export const WorldMap = {

  registerSettings() {
    game.settings.register("runekin", "worldMapScene", { scope: "world", config: false, type: String, default: "",
      onChange: () => { this.draw(); game.runekin?.Havens?.refreshSheets(); } });
    game.settings.register("runekin", "showDanger", {
      name: "RUNEKIN.WorldMap.ShowDangerName",
      hint: "RUNEKIN.WorldMap.ShowDangerHint",
      scope: "world", config: true, type: Boolean, default: true,
      onChange: () => this.draw()
    });
  },

  /** The World Map Scene, if one is set. */
  get scene() {
    const id = game.settings.get("runekin", "worldMapScene");
    return id ? game.scenes.get(id) ?? null : null;
  },

  /** { "i,j": level } for the World Map (or a given Scene). */
  dangerMap(scene = this.scene) {
    return foundry.utils.deepClone(scene?.getFlag("runekin", "danger") ?? {});
  },

  /** Keys of every hex with a Safe Haven on it (always Danger 0). */
  havenKeys(scene = this.scene) {
    const keys = new Set();
    if ( !scene ) return keys;
    for ( const token of scene.tokens ) {
      if ( token.actor?.type !== "haven" ) continue;
      const cell = this._tokenCell(token, scene);
      if ( cell ) keys.add(cellKey(cell));
    }
    return keys;
  },

  /** The Danger map as the rules see it: hexes under Safe Havens count as 0. */
  effectiveMap(scene = this.scene, map = null) {
    const out = map ? { ...map } : this.dangerMap(scene);
    for ( const k of this.havenKeys(scene) ) out[k] = 0;
    return out;
  },

  /** Danger Level of a hex, or null if unexplored. */
  dangerAt(cell, map = this.dangerMap()) {
    const v = map[cellKey(cell)];
    return (v === undefined) || (v === null) ? null : Number(v);
  },

  /** Replace the whole Danger map (GM). Keys with null are removed. */
  async saveMap(map, scene = this.scene) {
    if ( !game.user.isGM || !scene ) return;
    const clean = Object.fromEntries(Object.entries(map).filter(([, v]) => (v !== null) && (v !== undefined)));
    // Unset first so removed hexes really disappear (flags merge otherwise).
    await scene.update({ "flags.runekin.-=danger": null });
    return scene.update({ "flags.runekin.danger": clean });
  },

  async setWorldMap(scene) {
    if ( !game.user.isGM || !scene ) return;
    await game.settings.set("runekin", "worldMapScene", scene.id);
    ui.notifications.info(game.i18n.format("RUNEKIN.WorldMap.Set", { scene: scene.name }));
  },

  /* -------------------------------------------- */
  /*  Overlay                                     */
  /* -------------------------------------------- */

  /** Draw the Danger overlay when the World Map is being viewed (optionally from an unsaved map). */
  draw(map = null) {
    const old = canvas?.interface?.getChildByName?.("runekinDanger");
    if ( old ) old.destroy({ children: true });
    if ( !canvas?.ready || !this.scene || (canvas.scene !== this.scene) ) return;
    if ( !game.user.isGM && !game.settings.get("runekin", "showDanger") ) return;
    if ( this._hidden ) return;

    const container = new PIXI.Container();
    container.name = "runekinDanger";
    container.eventMode = "none";
    const g = new PIXI.Graphics();
    container.addChild(g);
    const grid = canvas.grid;
    const fontSize = Math.max(12, Math.round(grid.size * 0.28));
    const havens = this.havenKeys();
    for ( const [key, level] of Object.entries(this.effectiveMap(this.scene, map ?? this.dangerMap())) ) {
      const cell = parseKey(key);
      const color = Color.from(RUNEKIN.dangerColors[Math.clamp(level, 0, 12)]);
      const pts = grid.getVertices(cell).flatMap(p => [p.x, p.y]);
      const edge = havens.has(key) ? Color.from(RUNEKIN.havenHexColor) : color;
      g.lineStyle(havens.has(key) ? 3 : 2, edge, havens.has(key) ? 0.9 : 0.65).beginFill(color, 0.22).drawPolygon(pts).endFill();
      const c = grid.getCenterPoint(cell);
      const t = new PIXI.Text(String(level), {
        fontFamily: "Signika", fontSize, fontWeight: "bold", fill: 0xffffff, stroke: 0x000000, strokeThickness: 3
      });
      t.anchor.set(0.5, 0.5);
      t.position.set(c.x, c.y - (grid.size * 0.28));
      container.addChild(t);
    }
    canvas.interface.addChild(container);
  },

  /** Let the GM hide the overlay locally (e.g. to see the map art). */
  toggleLocal() {
    this._hidden = !this._hidden;
    this.draw();
  },

  /* -------------------------------------------- */
  /*  Neighbours                                  */
  /* -------------------------------------------- */

  /** The hex a Safe Haven actor's token occupies on the World Map, or null. */
  havenCell(actor, scene = this.scene) {
    const token = scene?.tokens.find(t => t.actorId === actor.id);
    return token ? this._tokenCell(token, scene) : null;
  },

  /** The hex under a token's centre, on the map's plane. */
  _tokenCell(token, scene) {
    const grid = scene.grid;
    const size = grid.sizeX && grid.sizeY ? { w: grid.sizeX, h: grid.sizeY } : { w: grid.size, h: grid.size };
    const center = (typeof token.getCenterPoint === "function")
      ? token.getCenterPoint()
      : { x: token.x + (token.width * size.w / 2), y: token.y + (token.height * size.h / 2) };
    return flat(grid.getOffset({ x: center.x, y: center.y }));
  },

  /** The six (or eight) hexes around a cell, each with its Danger Level (null = unexplored; a Safe Haven's hex = 0). */
  neighbours(cell, scene = this.scene) {
    if ( !cell || !scene ) return [];
    const map = this.effectiveMap(scene);
    return adjacent2D(scene.grid, cell).map(c => ({ cell: c, key: cellKey(c), level: this.dangerAt(c, map) }));
  },

  /* -------------------------------------------- */
  /*  GM panel and paint tool                     */
  /* -------------------------------------------- */

  async panel() {
    if ( !game.user.isGM ) return;
    const L = k => game.i18n.localize(k);
    const current = this.scene;
    const viewing = canvas.scene;
    const action = await foundry.applications.api.DialogV2.wait({
      window: { title: L("RUNEKIN.WorldMap.Title") },
      content: `<p>${current
        ? game.i18n.format("RUNEKIN.WorldMap.Current", { scene: foundry.utils.escapeHTML(current.name) })
        : L("RUNEKIN.WorldMap.NoneSet")}</p><p class="hint">${L("RUNEKIN.WorldMap.PanelHint")}</p>`,
      rejectClose: false,
      buttons: [
        { action: "set", label: game.i18n.format("RUNEKIN.WorldMap.UseThis", { scene: viewing?.name ?? "?" }), icon: "fa-solid fa-map" },
        { action: "paint", label: L("RUNEKIN.WorldMap.Paint"), icon: "fa-solid fa-paintbrush", default: true },
        { action: "generate", label: L("RUNEKIN.DangerGen.Button"), icon: "fa-solid fa-wand-magic-sparkles" },
        ...(current?.getFlag("runekin", "dangerPrevious") ? [{ action: "undo", label: L("RUNEKIN.DangerGen.Undo"), icon: "fa-solid fa-rotate-left" }] : []),
        { action: "toggle", label: L("RUNEKIN.WorldMap.Toggle"), icon: "fa-solid fa-eye" },
        { action: "month", label: L("RUNEKIN.Calendar.RunMonth"), icon: "fa-solid fa-calendar-check" }
      ]
    });
    if ( action === "set" ) return this.setWorldMap(viewing);
    if ( action === "paint" ) return this.paint();
    if ( action === "toggle" ) return this.toggleLocal();
    if ( action === "generate" ) return this.generateDialog();
    if ( action === "undo" ) return this.undoGenerate();
    if ( action === "month" ) return game.runekin?.MonthEnd?.post(game.runekin.Calendar.now.monthIndex, { manual: true });
  },

  /**
   * Paint mode: a toolbar to pick a level (0-12) or erase, then click or drag across hexes.
   * Changes save when the mouse is released. Esc, right-click or Done to finish.
   */
  paint() {
    if ( !game.user.isGM ) return;
    if ( !this.scene ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.WorldMap.NoneSet"));
    if ( canvas.scene !== this.scene ) {
      return ui.notifications.warn(game.i18n.format("RUNEKIN.WorldMap.ViewIt", { scene: this.scene.name }));
    }
    if ( this._painting ) return;
    this._painting = true;
    this._hidden = false;

    const L = k => game.i18n.localize(k);
    let brush = 1;
    const map = this.dangerMap();
    let dirty = false;

    // Toolbar
    const bar = document.createElement("div");
    bar.id = "runekin-danger-paint";
    const levels = Array.from({ length: 13 }, (_, i) =>
      `<button type="button" data-level="${i}" style="--c:${RUNEKIN.dangerColors[i]}" class="${i === brush ? "active" : ""}">${i}</button>`).join("");
    bar.innerHTML = `<span class="label">${L("RUNEKIN.WorldMap.Brush")}</span>${levels}
      <button type="button" data-level="erase" class="erase" data-tooltip="${L("RUNEKIN.WorldMap.Erase")}"><i class="fa-solid fa-eraser"></i></button>
      <button type="button" data-done class="done">${L("RUNEKIN.WorldMap.Done")}</button>`;
    document.body.appendChild(bar);
    bar.addEventListener("click", ev => {
      const b = ev.target.closest("button");
      if ( !b ) return;
      if ( b.hasAttribute("data-done") ) return finish();
      brush = b.dataset.level === "erase" ? null : Number(b.dataset.level);
      bar.querySelectorAll("[data-level]").forEach(x => x.classList.toggle("active", x === b));
    });

    // Canvas capture
    const layer = canvas.interface;
    const capture = new PIXI.Graphics();
    const r = canvas.dimensions.rect;
    capture.beginFill(0x000000, 0.001).drawRect(r.x, r.y, r.width, r.height).endFill();
    capture.eventMode = "static";
    capture.cursor = "crosshair";
    layer.addChild(capture);
    let down = false;
    const paintAt = event => {
      const p = event.getLocalPosition(canvas.stage);
      const cell = flat(canvas.grid.getOffset({ x: p.x, y: p.y }));
      const k = cellKey(cell);
      const before = map[k] ?? null;
      if ( before === brush ) return;
      if ( brush === null ) delete map[k];
      else map[k] = brush;
      dirty = true;
      this._drawFrom(map);
    };
    const save = async () => {
      if ( !dirty ) return;
      dirty = false;
      await this.saveMap(map);
    };
    const onDown = event => {
      event.stopPropagation();
      if ( event.button === 2 ) return finish();
      if ( event.button !== 0 ) return;
      down = true;
      paintAt(event);
    };
    const onMove = event => { if ( down ) paintAt(event); };
    const onUp = () => { if ( !down ) return; down = false; save(); };
    const onKey = event => {
      if ( event.key !== "Escape" ) return;
      event.preventDefault();
      event.stopPropagation();
      finish();
    };
    const finish = async () => {
      capture.off("pointerdown", onDown);
      capture.off("pointermove", onMove);
      capture.off("pointerup", onUp);
      capture.off("pointerupoutside", onUp);
      document.removeEventListener("keydown", onKey, true);
      layer.removeChild(capture);
      capture.destroy();
      bar.remove();
      await save();
      this._painting = false;
      this.draw();
    };
    capture.on("pointerdown", onDown);
    capture.on("pointermove", onMove);
    capture.on("pointerup", onUp);
    capture.on("pointerupoutside", onUp);
    document.addEventListener("keydown", onKey, true);
    ui.notifications.info(L("RUNEKIN.WorldMap.PaintHint"));
    this._drawFrom(map);
  },

  /* -------------------------------------------- */
  /*  Auto-generate                               */
  /* -------------------------------------------- */

  /** Every hex whose centre lies inside the Scene (not the padding), as "i,j" keys. */
  sceneCells() {
    const grid = canvas.grid;
    const r = canvas.dimensions.sceneRect;
    const a = flat(grid.getOffset({ x: r.x, y: r.y }));
    const b = flat(grid.getOffset({ x: r.x + r.width, y: r.y + r.height }));
    const keys = [];
    for ( let i = Math.min(a.i, b.i) - 1; i <= Math.max(a.i, b.i) + 1; i++ ) {
      for ( let j = Math.min(a.j, b.j) - 1; j <= Math.max(a.j, b.j) + 1; j++ ) {
        const c = grid.getCenterPoint({ i, j });
        if ( r.contains(c.x, c.y) ) keys.push(cellKey({ i, j }));
      }
    }
    return keys;
  },

  /** GM dialog: fill the World Map with Danger Levels for a campaign difficulty. */
  async generateDialog() {
    if ( !game.user.isGM ) return;
    if ( !this.scene ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.WorldMap.NoneSet"));
    if ( canvas.scene !== this.scene ) {
      return ui.notifications.warn(game.i18n.format("RUNEKIN.WorldMap.ViewIt", { scene: this.scene.name }));
    }
    const L = k => game.i18n.localize(k);
    const G = RUNEKIN.dangerGen;
    const pct = d => {
      const p = G.difficulties[d];
      return game.i18n.format("RUNEKIN.DangerGen.Split", { zero: p.zero, low: p.low, mid: p.mid, high: p.high });
    };
    const options = Object.entries(G.labels).map(([k, label]) =>
      `<option value="${k}" ${k === "medium" ? "selected" : ""} data-peaks="${G.defaultPeaks[k]}" data-split="${pct(k)}">${L(label)}</option>`).join("");
    const hasMap = Object.keys(this.dangerMap()).length > 0;
    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: L("RUNEKIN.DangerGen.Title"), icon: "fa-solid fa-wand-magic-sparkles" },
      position: { width: 420 },
      content: `<div class="runekin-roll-dialog runekin-danger-gen">
        <div class="form-group"><label>${L("RUNEKIN.DangerGen.Difficulty")}</label><select name="difficulty">${options}</select></div>
        <p class="hint gen-split">${pct("medium")}</p>
        <div class="form-group"><label>${L("RUNEKIN.DangerGen.Peaks")}</label>
          <input type="number" name="peaks" min="0" max="${G.maxPeaks}" value="${G.defaultPeaks.medium}"></div>
        <p class="hint">${L("RUNEKIN.DangerGen.PeaksHint")}</p>
        <div class="form-group"><label>${L("RUNEKIN.DangerGen.Clustered")}</label><input type="checkbox" name="clustered" checked></div>
        <p class="hint">${L("RUNEKIN.DangerGen.ClusteredHint")}</p>
        ${hasMap ? `<div class="form-group"><label>${L("RUNEKIN.DangerGen.Mode")}</label><select name="mode">
          <option value="replace">${L("RUNEKIN.DangerGen.Replace")}</option>
          <option value="fill">${L("RUNEKIN.DangerGen.Fill")}</option></select></div>` : ""}
        <p class="hint">${L("RUNEKIN.DangerGen.HavenHint")}</p>
      </div>`,
      render: (event, dialog) => {
        const el = dialog.element ?? dialog;
        const sel = el.querySelector("select[name=difficulty]");
        sel?.addEventListener("change", () => {
          const opt = sel.selectedOptions[0];
          el.querySelector("input[name=peaks]").value = opt.dataset.peaks;
          el.querySelector(".gen-split").textContent = opt.dataset.split;
        });
      },
      rejectClose: false,
      buttons: [{
        action: "go", label: L("RUNEKIN.DangerGen.Go"), icon: "fa-solid fa-wand-magic-sparkles", default: true,
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
      }, { action: "cancel", label: L("Cancel") }]
    });
    if ( !result || (result === "cancel") ) return;
    return this.generate({
      difficulty: result.difficulty, peaks: Number(result.peaks) || 0,
      clustered: !!result.clustered, fill: result.mode === "fill"
    });
  },

  /** Generate and save. The previous map is kept so the GM can undo once. */
  async generate({ difficulty = "medium", peaks = 0, clustered = true, fill = false } = {}) {
    const scene = this.scene;
    const before = this.dangerMap(scene);
    const { map, peaks: placed, wantedPeaks } = generateDanger({
      cells: this.sceneCells(),
      neighbourKeys: key => adjacent2D(canvas.grid, parseKey(key)).map(cellKey),
      difficulty, peaks, clustered,
      fixed: fill ? before : {},
      blocked: this.havenKeys(scene)
    });
    await scene.update({ "flags.runekin.-=dangerPrevious": null });
    await scene.setFlag("runekin", "dangerPrevious", { map: before });
    await this.saveMap(map, scene);
    const n = Object.keys(map).length - (fill ? Object.keys(before).length : 0);
    ui.notifications.info(game.i18n.format("RUNEKIN.DangerGen.Done", { n, peaks: placed.length }));
    if ( placed.length < wantedPeaks ) {
      ui.notifications.warn(game.i18n.format("RUNEKIN.DangerGen.PeaksShort", { placed: placed.length, wanted: wantedPeaks }));
    }
  },

  async undoGenerate() {
    const scene = this.scene;
    const prev = scene?.getFlag("runekin", "dangerPrevious");
    if ( !prev ) return;
    await this.saveMap(prev.map ?? {}, scene);
    await scene.unsetFlag("runekin", "dangerPrevious");
    ui.notifications.info(game.i18n.localize("RUNEKIN.DangerGen.Undone"));
  },

  /** Redraw the overlay from an unsaved map while painting. */
  _drawFrom(map) {
    this.draw(map);
  }
};
