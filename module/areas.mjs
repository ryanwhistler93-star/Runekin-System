import { adjacent2D, flat } from "./worldmap.mjs";
import { areaCells } from "./area-shapes.mjs";
import { RUNEKIN } from "./config.mjs";

/**
 * Placing an area of effect on the Scene.
 *
 * The covered cells are worked out by area-shapes.mjs; this file adapts Foundry's grid,
 * shows a live preview that follows the mouse, and on a left-click creates a Scene Region
 * made of those hexes and targets every token inside it.
 */

/** Wrap the current scene's grid for area-shapes.mjs. */
export function gridAdapter() {
  const grid = canvas.grid;
  const hex = !!grid.isHexagonal;
  const key = c => `${c.i},${c.j}`;
  const centerOf = c => grid.getCenterPoint(c);
  const a = centerOf({ i: 0, j: 0 });
  const nb = adjacent2D(grid, { i: 0, j: 0 })[0];
  const b = centerOf(nb);
  return {
    hex,
    key,
    centerOf,
    cellSize: Math.hypot(b.x - a.x, b.y - a.y),
    neighbors: c => adjacent2D(grid, c),
    cellAt: p => flat(grid.getOffset({ x: p.x, y: p.y })),
    path: (from, to) => grid.getDirectPath([from, to])
  };
}

/** Cells a token covers. */
export function tokenCells(token) {
  const doc = token.document ?? token;
  if ( typeof doc.getOccupiedGridSpaceOffsets === "function" ) {
    const cells = doc.getOccupiedGridSpaceOffsets();
    if ( cells?.length ) {
      const seen = new Map();
      for ( const c of cells ) seen.set(`${c.i},${c.j}`, flat(c));
      return [...seen.values()];
    }
  }
  const p = token.center ?? doc.object?.center ?? { x: doc.x, y: doc.y };
  return [flat(canvas.grid.getOffset({ x: p.x, y: p.y }))];
}

export const AreaPlacement = {

  /**
   * Let the user place an area. Resolves with the created Region (or null when the Region
   * couldn't be created) plus the covered cells and tokens, or `null` when cancelled.
   * @param {object} opts
   * @param {Actor} opts.actor          The caster
   * @param {string} opts.type          emanation | burst | line | cone
   * @param {number} opts.size          Radius / length in hexes
   * @param {number} [opts.range]       Max distance from the caster to a Burst's centre (0 = no limit)
   * @param {string} [opts.label]       Name for the Region
   * @param {string} [opts.damageType]  Colours the area by damage type; otherwise the user's colour
   */
  async place({ actor = null, token = null, type, size, range = 0, label = "", damageType = "" }) {
    if ( !canvas?.ready || !canvas.scene ) {
      ui.notifications.warn(game.i18n.localize("RUNEKIN.Area.NoScene"));
      return null;
    }
    if ( canvas.grid.type === CONST.GRID_TYPES.GRIDLESS ) {
      ui.notifications.warn(game.i18n.localize("RUNEKIN.Area.Gridless"));
      return null;
    }
    token ??= actor?.getActiveTokens(true)[0] ?? null;
    if ( !token && (type !== "burst") ) {
      ui.notifications.warn(game.i18n.format("RUNEKIN.Area.NoToken", { name: actor?.name ?? "?" }));
      return null;
    }

    const G = gridAdapter();
    const occupied = token ? tokenCells(token) : [];
    const casterKeys = new Set(occupied.map(G.key));
    const color = Color.from(RUNEKIN.damageColors[damageType] ?? game.user.color ?? "#ff6400");

    // Emanations don't follow the mouse: the preview is shown and one click confirms it.
    const result = await this._interact({ G, type, size, range, occupied, casterKeys, color, token });
    if ( !result ) return null;

    const region = await this._createRegion(G, result.cells, { actor, type, size, label, color, damageType });
    const tokens = this._tokensIn(G, result.cells, type === "burst" ? null : token);
    this._target(tokens);
    return { region, cells: result.cells, tokens };
  },

  /* -------------------------------------------- */
  /*  Interaction                                 */
  /* -------------------------------------------- */

  _interact({ G, type, size, range, occupied, casterKeys, color, token }) {
    return new Promise(resolve => {
      const layer = canvas.interface ?? canvas.stage;
      const preview = new PIXI.Graphics();
      const capture = new PIXI.Graphics();
      const labelText = new PIXI.Text("", { fontFamily: "Signika", fontSize: 22, fill: 0xffffff, stroke: 0x000000, strokeThickness: 4 });
      labelText.anchor.set(0.5, 1.6);
      // An invisible layer over the whole scene catches clicks so tokens aren't selected.
      const r = canvas.dimensions.rect;
      capture.beginFill(0x000000, 0.001).drawRect(r.x, r.y, r.width, r.height).endFill();
      capture.eventMode = "static";
      capture.cursor = "crosshair";
      layer.addChild(preview, labelText, capture);

      let cells = [];
      let valid = true;
      let lastKey = null;

      const draw = point => {
        const cursorCell = G.cellAt(point);
        // Only redraw when the cursor moves to another hex.
        const k = G.key(cursorCell);
        if ( k === lastKey ) return;
        lastKey = k;
        cells = areaCells(G, type, occupied, point, size);

        // A Burst must be centred within range of the caster.
        valid = true;
        let note = "";
        if ( (type === "burst") && range && occupied.length ) {
          const reach = Math.min(...occupied.map(o => this._steps(G, o, cursorCell, range + 1)));
          valid = reach <= range;
          note = ` · ${game.i18n.format("RUNEKIN.Area.Distance", { n: reach > range ? `>${range}` : reach, range })}`;
        }

        preview.clear();
        const fill = valid ? color : Color.from("#c0392b");
        for ( const c of cells ) {
          const pts = canvas.grid.getVertices(c).flatMap(p => [p.x, p.y]);
          preview.lineStyle(2, fill, 0.9).beginFill(fill, 0.35).drawPolygon(pts).endFill();
        }
        // Caster's own hexes, for Emanation / Line / Cone.
        if ( type !== "burst" ) {
          for ( const c of occupied ) {
            const pts = canvas.grid.getVertices(c).flatMap(p => [p.x, p.y]);
            preview.lineStyle(2, 0x333333, 0.9).beginFill(0x555555, 0.35).drawPolygon(pts).endFill();
          }
        }
        // Burst centre marker.
        if ( type === "burst" ) {
          const c = G.centerOf(cursorCell);
          const s = G.cellSize * 0.25;
          preview.lineStyle(4, 0x000000, 0.9).moveTo(c.x - s, c.y - s).lineTo(c.x + s, c.y + s).moveTo(c.x + s, c.y - s).lineTo(c.x - s, c.y + s);
        }
        const anchor = type === "burst" ? G.centerOf(cursorCell) : (token?.center ?? point);
        labelText.position.set(anchor.x, anchor.y);
        labelText.text = `${game.i18n.localize(`RUNEKIN.Area.Type.${type}`)} ${size}${note}`;
      };

      const finish = value => {
        capture.off("pointermove", onMove);
        capture.off("pointerdown", onDown);
        document.removeEventListener("keydown", onKey, true);
        layer.removeChild(preview, labelText, capture);
        preview.destroy(); labelText.destroy(); capture.destroy();
        resolve(value);
      };
      const toPoint = event => event.getLocalPosition(canvas.stage);
      const onMove = event => draw(toPoint(event));
      const onDown = event => {
        event.stopPropagation();
        if ( event.button === 2 ) return finish(null);
        if ( event.button !== 0 ) return;
        draw(toPoint(event));
        if ( !valid ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Area.OutOfRange"));
        if ( !cells.length ) return;
        finish({ cells });
      };
      const onKey = event => {
        if ( event.key !== "Escape" ) return;
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      };

      capture.on("pointermove", onMove);
      capture.on("pointerdown", onDown);
      document.addEventListener("keydown", onKey, true);
      ui.notifications.info(game.i18n.localize(type === "emanation" ? "RUNEKIN.Area.HintEmanation" : "RUNEKIN.Area.Hint"));

      // Start with something visible.
      const start = canvas.mousePosition ?? token?.center ?? { x: r.x + (r.width / 2), y: r.y + (r.height / 2) };
      draw(start);
    });
  },

  /** Steps between two cells (stops counting at `limit`). */
  _steps(G, a, b, limit) {
    const target = G.key(b);
    let frontier = [a];
    const seen = new Set([G.key(a)]);
    if ( G.key(a) === target ) return 0;
    for ( let d = 1; d <= limit; d++ ) {
      const next = [];
      for ( const c of frontier ) {
        for ( const n of G.neighbors(c) ) {
          const k = G.key(n);
          if ( k === target ) return d;
          if ( seen.has(k) ) continue;
          seen.add(k);
          next.push(n);
        }
      }
      frontier = next;
    }
    return limit + 1;
  },

  /* -------------------------------------------- */
  /*  Result                                      */
  /* -------------------------------------------- */

  /** Create a Scene Region made of the covered hexes. Returns null if not allowed. */
  async _createRegion(G, cells, { actor, type, size, label, color, damageType }) {
    const shapes = cells.map(c => ({
      type: "polygon",
      points: canvas.grid.getVertices(c).flatMap(p => [Math.round(p.x), Math.round(p.y)])
    }));
    const data = {
      name: `${label || actor?.name || game.i18n.localize("RUNEKIN.Area.Title")} — ${game.i18n.localize(`RUNEKIN.Area.Type.${type}`)} ${size}`
        + (damageType ? ` (${game.i18n.localize(RUNEKIN.damageTypes[damageType])})` : ""),
      color: color.css,
      shapes,
      highlightMode: "shapes",
      visibility: CONST.REGION_VISIBILITY?.ALWAYS ?? 2,
      flags: { runekin: { area: { type, size, damageType: damageType || null, actorUuid: actor?.uuid ?? null } } }
    };
    try {
      const [region] = await canvas.scene.createEmbeddedDocuments("Region", [data]);
      return region ?? null;
    } catch(err) {
      console.warn("Runekin | Couldn't create the area Region", err);
      ui.notifications.warn(game.i18n.localize("RUNEKIN.Area.NoPermission"));
      return null;
    }
  },

  /** Tokens with any of their cells inside the area (never the caster). */
  _tokensIn(G, cells, caster) {
    const keys = new Set(cells.map(G.key));
    return canvas.tokens.placeables.filter(t => {
      if ( caster && (t === caster) ) return false;
      if ( !t.visible && !game.user.isGM ) return false;
      return tokenCells(t).some(c => keys.has(G.key(c)));
    });
  },

  /** Make these tokens the user's targets (replacing any others). */
  _target(tokens) {
    const ids = tokens.map(t => t.id);
    if ( typeof canvas.tokens.setTargets === "function" ) return canvas.tokens.setTargets(ids, { mode: "replace" });
    for ( const t of game.user.targets ) t.setTarget(false, { releaseOthers: false, groupSelection: true });
    for ( const t of tokens ) t.setTarget(true, { releaseOthers: false, groupSelection: true });
  }
};
