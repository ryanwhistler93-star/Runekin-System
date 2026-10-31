import { RUNEKIN } from "../config.mjs";
import { Party } from "../party.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The Party sheet: members at a glance, shared inventory, Projects, rest and Exp for everyone. */
export class PartySheet extends HandlebarsApplicationMixin(ActorSheetV2) {

  constructor(options = {}) {
    super(options);
    this._editMode = false;
    this._watching = new Set();
  }

  static DEFAULT_OPTIONS = {
    classes: ["runekin", "sheet", "actor", "party"],
    position: { width: 720, height: 760 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      toggleEdit: PartySheet.#onToggleEdit,
      editImage: PartySheet.#onEditImage,
      openActor: PartySheet.#onOpenActor,
      removeMember: PartySheet.#onRemoveMember,
      addPlayers: PartySheet.#onAddPlayers,
      restAll: PartySheet.#onRestAll,
      awardExp: PartySheet.#onAwardExp,
      itemSend: PartySheet.#onItemSend,
      itemEdit: PartySheet.#onItemEdit,
      itemDelete: PartySheet.#onItemDelete,
      itemCreate: PartySheet.#onItemCreate,
      projectRoll: PartySheet.#onProjectRoll
    }
  };

  static PARTS = {
    sheet: { template: "systems/runekin/templates/actor/party-sheet.hbs", scrollable: [".tab"] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "members", icon: "fa-solid fa-users" },
        { id: "inventory", icon: "fa-solid fa-box-open" },
        { id: "projects", icon: "fa-solid fa-hammer" },
        { id: "notes", icon: "fa-solid fa-book" }
      ],
      initial: "members",
      labelPrefix: "RUNEKIN.Party.Tab"
    }
  };

  /** Re-render when any member (or their Runekin) changes. */
  _watch(actors) {
    for ( const a of this._watching ) if ( !actors.includes(a) ) delete a.apps[this.id];
    for ( const a of actors ) a.apps[this.id] = this;
    this._watching = new Set(actors);
  }

  _onClose(options) {
    for ( const a of this._watching ) delete a.apps[this.id];
    this._watching.clear();
    return super._onClose(options);
  }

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
    context.tabs = this._prepareTabs("primary");
    this._watch(sys.characters);

    const bar = (v, m) => ({ value: v, max: m, pct: m ? Math.clamp(Math.round((v / m) * 100), 0, 100) : 0 });
    const runekinRow = r => ({
      actor: r,
      form: r.system.form ? `${r.system.form.name} · ${L(RUNEKIN.stages[r.system.form.system.stage]?.label ?? "")}` : L("RUNEKIN.NoForm"),
      health: bar(r.system.health.value, r.system.health.max),
      energy: bar(r.system.energy.value, r.system.energy.max),
      conditions: r.effects.filter(e => e.conditionId).map(e => ({ img: e.img, name: e.name }))
    });
    context.members = sys.memberActors.map(a => {
      if ( a.type === "runekin" ) return { solo: true, uuid: a.uuid, runekin: [runekinRow(a)] };
      const s = a.system;
      return {
        uuid: a.uuid,
        tamer: {
          actor: a, level: s.level, archetype: s.archetype?.name ?? "—", coins: s.coins,
          exp: s.exp, expNeeded: RUNEKIN.expPerLevel, levelReady: s.canLevelUp,
          health: bar(s.health.value, s.health.max),
          energy: bar(s.energy.value, s.energy.max),
          conditions: a.effects.filter(e => e.conditionId).map(e => ({ img: e.img, name: e.name }))
        },
        runekin: (s.partners ?? []).map(runekinRow)
      };
    });
    const sortItems = list => list.sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name));
    context.inventory = sortItems(actor.items.filter(i => i.type === "equipment")).map(i => ({
      item: i, category: L(RUNEKIN.equipmentCategories[i.system.category] ?? ""), quantity: i.system.quantity
    }));
    context.projects = sortItems(actor.items.filter(i => i.type === "project")).map(i => ({
      item: i, category: L(RUNEKIN.projectCategories[i.system.category] ?? ""),
      skill: i.system.skill ? (game.i18n.has(`RUNEKIN.Skill.${i.system.skill}`) ? L(`RUNEKIN.Skill.${i.system.skill}`) : i.system.skill) : L("RUNEKIN.Project.AnySkill"),
      percent: i.system.percent, complete: i.system.complete
    }));
    const TE = foundry.applications.ux.TextEditor.implementation;
    context.enrichedDescription = await TE.enrichHTML(sys.description, { relativeTo: actor, secrets: actor.isOwner });
    return context;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.element.classList.toggle("edit-mode", !!context.editMode);
  }

  /* -------------------------------------------- */
  /*  Drag & drop                                 */
  /* -------------------------------------------- */

  /** Drop a Tamer / Runekin to add them to the party. */
  async _onDropActor(event, data) {
    if ( !this.isEditable ) return;
    const actor = data instanceof Actor ? data : await Actor.implementation.fromDropData(data);
    if ( !actor || !["tamer", "runekin"].includes(actor.type) ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Party.OnlyCharacters"));
    // A Runekin with a Tamer joins through its Tamer.
    const member = (actor.type === "runekin" && actor.system.tamerActor) ? actor.system.tamerActor : actor;
    const members = this.document.system.members;
    if ( members.includes(member.uuid) ) return;
    return this.document.update({ "system.members": [...members, member.uuid] });
  }

  /** Drop gear or a Project: from a character it's moved into the shared inventory; otherwise copied. */
  async _onDropItem(event, data) {
    const item = data instanceof Item ? data : await Item.implementation.fromDropData(data);
    if ( !item ) return;
    if ( !["equipment", "project"].includes(item.type) ) return ui.notifications.warn(game.i18n.localize("RUNEKIN.Party.OnlyGear"));
    if ( item.parent === this.document ) return;
    if ( item.parent instanceof Actor ) return Party.transfer(item, this.document);
    if ( !this.isEditable ) return;
    return this.document.createEmbeddedDocuments("Item", [item.toObject()]);
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  _item(target) { return this.document.items.get(target.closest("[data-item-id]")?.dataset.itemId); }

  static #onToggleEdit() { this._editMode = !this._editMode; this.render(); }

  static async #onEditImage() {
    if ( !this.isEditable ) return;
    const fp = new foundry.applications.apps.FilePicker.implementation({
      current: this.document.img, type: "image",
      callback: path => this.document.update({ img: path })
    });
    return fp.browse();
  }

  static #onOpenActor(event, target) { fromUuidSync(target.closest("[data-uuid]")?.dataset.uuid)?.sheet.render(true); }

  static #onRemoveMember(event, target) {
    const uuid = target.closest("[data-member]")?.dataset.member;
    return this.document.update({ "system.members": this.document.system.members.filter(m => m !== uuid) });
  }

  /** GM: add every Tamer a player owns (and Runekin without a Tamer). */
  static #onAddPlayers() {
    const add = game.actors.filter(a => a.hasPlayerOwner && ((a.type === "tamer") || ((a.type === "runekin") && !a.system.tamerActor)))
      .map(a => a.uuid).filter(u => !this.document.system.members.includes(u));
    if ( !add.length ) return ui.notifications.info(game.i18n.localize("RUNEKIN.Party.NoneToAdd"));
    return this.document.update({ "system.members": [...this.document.system.members, ...add] });
  }

  static #onRestAll() { return Party.restAll(this.document); }

  static #onAwardExp() { return Party.awardExp(this.document); }

  static #onItemSend(event, target) { return Party.sendDialog(this._item(target), this.document); }

  static #onItemEdit(event, target) { this._item(target)?.sheet.render(true); }

  static async #onItemDelete(event, target) {
    const item = this._item(target);
    if ( item && this.isEditable ) await item.deleteDialog();
  }

  static async #onItemCreate(event, target) {
    if ( !this.isEditable ) return;
    const type = target.dataset.type;
    const data = { type, name: game.i18n.format("DOCUMENT.New", { type: game.i18n.localize(`TYPES.Item.${type}`) }) };
    if ( type === "equipment" ) data.system = { category: "misc" };
    const [item] = await this.document.createEmbeddedDocuments("Item", [data]);
    if ( item ) { item.sheet._editMode = true; item.sheet.render(true); }
  }

  static #onProjectRoll(event, target) { return Party.rollProject(this._item(target)); }
}
