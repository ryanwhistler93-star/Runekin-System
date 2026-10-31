/**
 * Bottom-left HUD (calendar + Pressure tracker), with toolbars each user can drag anywhere.
 * Positions are saved per browser (client setting). Double-click a grip to put it back.
 */

/** Shared bottom-left container for the calendar and Pressure tracker. */
export function hudRoot() {
  let root = document.getElementById("runekin-hud");
  if ( !root ) {
    root = document.createElement("div");
    root.id = "runekin-hud";
    document.body.appendChild(root);
  }
  return root;
}

/** Grip markup to put at the start of a toolbar. */
export function gripHTML() {
  const tip = game.i18n.localize("RUNEKIN.HUD.DragHint");
  return `<span class="rk-grip" data-tooltip="${tip}" aria-label="${tip}"><i class="fa-solid fa-grip-vertical"></i></span>`;
}

export const HUD = {

  registerSettings() {
    game.settings.register("runekin", "hudPositions", { scope: "client", config: false, type: Object, default: {} });
    game.settings.registerMenu?.("runekin", "hudReset", {
      name: "RUNEKIN.HUD.ResetName",
      label: "RUNEKIN.HUD.ResetLabel",
      hint: "RUNEKIN.HUD.ResetHint",
      icon: "fa-solid fa-arrows-to-dot",
      type: HUDResetApp,
      restricted: false
    });
    window.addEventListener("resize", foundry.utils.debounce(() => this._clampAll(), 150));
  },

  _positions() {
    return foundry.utils.deepClone(game.settings.get("runekin", "hudPositions") ?? {});
  },

  /**
   * Make a toolbar draggable by its .rk-grip. Call once, when the element is created.
   * @param {HTMLElement} el
   * @param {string} key          Saved-position key
   * @param {"prepend"|"append"} slot  Where it sits in the HUD when not moved
   */
  register(el, key, slot = "append") {
    el.dataset.hudKey = key;
    el.dataset.hudSlot = slot;
    this._dock(el);
    const pos = this._positions()[key];
    if ( pos ) this._place(el, pos);

    el.addEventListener("pointerdown", ev => {
      const grip = ev.target.closest(".rk-grip");
      if ( !grip || (ev.button !== 0) ) return;
      ev.preventDefault();
      const rect = el.getBoundingClientRect();
      const offX = ev.clientX - rect.left;
      const offY = ev.clientY - rect.top;
      this._place(el, { left: rect.left, top: rect.top });
      el.classList.add("rk-dragging");
      grip.setPointerCapture(ev.pointerId);
      const move = e => this._place(el, { left: e.clientX - offX, top: e.clientY - offY });
      const up = async () => {
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", up);
        grip.removeEventListener("pointercancel", up);
        el.classList.remove("rk-dragging");
        const r = el.getBoundingClientRect();
        const all = this._positions();
        all[key] = { left: Math.round(r.left), top: Math.round(r.top) };
        await game.settings.set("runekin", "hudPositions", all);
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", up);
      grip.addEventListener("pointercancel", up);
    });
    el.addEventListener("dblclick", ev => {
      if ( ev.target.closest(".rk-grip") ) this.reset(key);
    });
  },

  /** Float the toolbar at a screen position, kept inside the window. */
  _place(el, { left, top }) {
    if ( el.parentElement !== document.body ) document.body.appendChild(el);
    el.classList.add("rk-detached");
    const w = el.offsetWidth || 200;
    const h = el.offsetHeight || 40;
    el.style.left = `${Math.clamp(left, 0, Math.max(0, window.innerWidth - w))}px`;
    el.style.top = `${Math.clamp(top, 0, Math.max(0, window.innerHeight - h))}px`;
  },

  /** Put the toolbar back in the bottom-left HUD. */
  _dock(el) {
    el.classList.remove("rk-detached");
    el.style.left = el.style.top = "";
    const root = hudRoot();
    if ( el.parentElement === root ) return;
    if ( el.dataset.hudSlot === "prepend" ) root.prepend(el);
    else root.appendChild(el);
  },

  /** Reset one toolbar (or all of them) to the default place. */
  async reset(key = null) {
    const all = this._positions();
    for ( const el of document.querySelectorAll("[data-hud-key]") ) {
      if ( key && (el.dataset.hudKey !== key) ) continue;
      delete all[el.dataset.hudKey];
      this._dock(el);
    }
    if ( !key ) for ( const k of Object.keys(all) ) delete all[k];
    // Docked order: calendar (prepend) above Pressure (append).
    const root = hudRoot();
    for ( const el of root.querySelectorAll("[data-hud-slot='prepend']") ) root.prepend(el);
    await game.settings.set("runekin", "hudPositions", all);
  },

  /** Keep moved toolbars on screen, e.g. after the window shrinks or the toolbar grows. */
  _clampAll() {
    for ( const el of document.querySelectorAll(".rk-detached[data-hud-key]") ) {
      this._place(el, { left: parseFloat(el.style.left) || 0, top: parseFloat(el.style.top) || 0 });
    }
  }
};

/** Settings-menu entry that simply resets the toolbars. */
class HUDResetApp extends foundry.applications.api.ApplicationV2 {
  async render() {
    await HUD.reset();
    ui.notifications.info(game.i18n.localize("RUNEKIN.HUD.ResetDone"));
    return this;
  }
}
