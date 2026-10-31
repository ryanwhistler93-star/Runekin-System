import { RUNEKIN } from "../config.mjs";
import { Havens } from "../havens.mjs";
import { WorldMap } from "../worldmap.mjs";
import { Party } from "../party.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** Sheet for a Safe Haven: population, Security, Defense, surroundings and Buildings. */
export class HavenSheet extends HandlebarsApplicationMixin(ActorSheetV2) {

  constructor(options = {}) {
    super(options);
    this._editMode = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ["runekin", "sheet", "actor", "haven"],
    position: { width: 620, height: 720 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      toggleEdit: HavenSheet.#onToggleEdit,
      editImage: HavenSheet.#onEditImage,
      addBuilding: HavenSheet.#onAddBuilding,
      editBuilding: HavenSheet.#onEditBuilding,
      deleteBuilding: HavenSheet.#onDeleteBuilding,
      progress: HavenSheet.#onProgress,
      markNew: HavenSheet.#onMarkNew,
      viewMap: HavenSheet.#onViewMap,
      itemCreate: HavenSheet.#onItemCreate,
      itemEdit: HavenSheet.#onEditBuilding,
      itemDelete: HavenSheet.#onDeleteBuilding,
      projectRoll: HavenSheet.#onProjectRoll
    }
  };

  static PARTS = {
    sheet: { template: "systems/runekin/templates/actor/haven-sheet.hbs", scrollable: [".haven-body"] }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.document;
    const sys = actor.system;
    const L = k => game.i18n.localize(k);
    context.actor = actor;
    context.system = sys;
    context.source = actor._source.system;
    context.fields = sys.schema.fields;
    context.editMode = this.isEditable && this._editMode;
    context.locked = !context.editMode;
    context.isGM = game.user.isGM;

    // Security bar towards the next threshold.
    const thresholds = RUNEKIN.securityThresholds;
    const next = sys.nextThreshold;
    const prevMin = [...thresholds].reverse().find(t => sys.population >= t.min)?.min ?? 0;
    context.securityPips = [1, 2, 3, 4].map(n => ({ n, on: n <= sys.security }));
    context.nextLabel = next
      ? game.i18n.format("RUNEKIN.Haven.NextLevel", { n: next.min.toLocaleString(), level: next.level })
      : L("RUNEKIN.Haven.MaxLevel");
    context.progressPct = next ? Math.clamp(Math.round(((sys.population - prevMin) / (next.min - prevMin)) * 100), 0, 100) : 100;

    // Surroundings on the World Map.
    const inputs = Havens.inputs(actor);
    context.worldMap = WorldMap.scene;
    context.placed = inputs.placed;
    context.cell = inputs.cell ? `${inputs.cell.i}, ${inputs.cell.j}` : null;
    context.neighbours = inputs.neighbours.map(n => ({
      level: n.level,
      unknown: n.level === null,
      color: n.level === null ? "transparent" : RUNEKIN.dangerColors[n.level]
    }));
    context.inputs = inputs;
    const fmt = n => (n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString());
    context.projection = inputs.placed ? game.i18n.format("RUNEKIN.Haven.Projection", {
      change: fmt(inputs.change), cls: inputs.change > 0 ? "up" : inputs.change < 0 ? "down" : "",
      security: inputs.security, defense: inputs.defense, growth: inputs.growth, danger: inputs.totalDanger, multiplier: inputs.multiplier, loss: inputs.dangerLoss
    }) : null;
    context.projectionHint = inputs.placed ? game.i18n.format("RUNEKIN.Haven.ProjectionHint", {
      security: inputs.security, defense: inputs.defense, growth: inputs.growth, danger: inputs.totalDanger, multiplier: inputs.multiplier, loss: inputs.dangerLoss
    }) : null;

    // Buildings
    context.buildings = actor.items.filter(i => i.type === "building")
      .sort((a, b) => (b.system.built - a.system.built) || a.name.localeCompare(b.name))
      .map(b => {
        const s = b.system;
        const bonus = [];
        if ( s.defense ) bonus.push(game.i18n.format("RUNEKIN.Building.DefenseShort", { n: s.defense }));
        if ( s.population ) bonus.push(game.i18n.format("RUNEKIN.Building.GrowthShort", { n: s.population }));
        return {
          item: b, built: s.built, percent: s.percent, bonus: bonus.join(" · "), amenities: s.amenities,
          blocked: s.requiresSecurity && (sys.security < s.requiresSecurity)
        };
      });

    context.editable = this.isEditable;
    context.projects = actor.items.filter(i => i.type === "project")
      .sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name))
      .map(i => ({
        item: i, category: L(RUNEKIN.projectCategories[i.system.category] ?? ""),
        skill: i.system.skill ? (game.i18n.has(`RUNEKIN.Skill.${i.system.skill}`) ? L(`RUNEKIN.Skill.${i.system.skill}`) : i.system.skill) : L("RUNEKIN.Project.AnySkill"),
        percent: i.system.percent, complete: i.system.complete
      }));

    const TE = foundry.applications.ux.TextEditor.implementation;
    context.enrichedDescription = await TE.enrichHTML(sys.description, { relativeTo: actor, secrets: actor.isOwner });
    context.enrichedNotes = await TE.enrichHTML(sys.notes, { relativeTo: actor, secrets: actor.isOwner });
    return context;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.element.classList.toggle("edit-mode", !!context.editMode);
  }

  /** Only Buildings and Projects belong on a Safe Haven. */
  async _onDropItem(event, data) {
    if ( !this.isEditable ) return;
    const item = data instanceof Item ? data : await Item.implementation.fromDropData(data);
    if ( !["building", "project"].includes(item?.type) ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Haven.OnlyBuildings"));
    if ( item.parent === this.document ) return;
    return this.document.createEmbeddedDocuments("Item", [item.toObject()]);
  }

  static #onToggleEdit() {
    this._editMode = !this._editMode;
    this.render();
  }

  static async #onEditImage() {
    if ( !this.isEditable ) return;
    const fp = new foundry.applications.apps.FilePicker.implementation({
      current: this.document.img, type: "image",
      callback: path => this.document.update({ img: path }),
      top: this.position.top + 40, left: this.position.left + 10
    });
    return fp.browse();
  }

  static async #onAddBuilding() {
    const [item] = await this.document.createEmbeddedDocuments("Item", [{
      type: "building", name: game.i18n.format("DOCUMENT.New", { type: game.i18n.localize("TYPES.Item.building") })
    }]);
    if ( !item ) return;
    item.sheet._editMode = true;
    item.sheet.render(true);
  }

  _item(target) {
    return this.document.items.get(target.closest("[data-item-id]")?.dataset.itemId);
  }

  static #onEditBuilding(event, target) { this._item(target)?.sheet.render(true); }

  static async #onDeleteBuilding(event, target) {
    const item = this._item(target);
    if ( item ) await item.deleteDialog();
  }

  /** +/- Project progress on a Building. */
  static #onProgress(event, target) {
    const item = this._item(target);
    if ( !item ) return;
    const step = Number(target.dataset.step) || 1;
    return item.update({ "system.progress": Math.max(0, item.system.progress + step) });
  }

  /** Mark as newly founded: Security 1 until the end of next month. */
  static #onMarkNew() {
    const now = game.runekin.Calendar.now.monthIndex;
    const isNew = this.document.system.isNew;
    return this.document.update({ "system.newUntil": isNew ? -1 : now + 2 });
  }

  static async #onItemCreate(event, target) {
    if ( !this.isEditable ) return;
    const type = target.dataset.type || "project";
    const [item] = await this.document.createEmbeddedDocuments("Item", [{
      type, name: game.i18n.format("DOCUMENT.New", { type: game.i18n.localize(`TYPES.Item.${type}`) })
    }]);
    if ( item ) { item.sheet._editMode = true; item.sheet.render(true); }
  }

  /** Roll a Test for a Project (or a Building under construction) and add the Successes. */
  static #onProjectRoll(event, target) { return Party.rollProject(this._item(target)); }

  static #onViewMap() {
    const scene = WorldMap.scene;
    if ( !scene ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.WorldMap.NoneSet"));
    return scene.view();
  }
}
