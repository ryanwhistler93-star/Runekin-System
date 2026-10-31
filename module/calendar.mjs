import { RUNEKIN } from "./config.mjs";
import { HUD, gripHTML } from "./hud.mjs";

/**
 * The Runekin calendar, stored as Foundry's core world time (game.time.worldTime, in seconds),
 * so anything else that advances time stays in step.
 *
 * Its structure is a world setting the GM edits in-game (Game Settings → Calendar, or the
 * calendar's cog button): months (each with a name and a number of days), the days of the week,
 * hours per day, the starting year and what a year is called.
 */

const fmod = (a, n) => ((a % n) + n) % n;

/* -------------------------------------------- */
/*  Structure                                   */
/* -------------------------------------------- */

/** The default: 12 months of 4 weeks × 7 days. */
export function defaultCalendar() {
  const C = RUNEKIN.calendar;
  return {
    startYear: 1,
    yearName: "",
    hoursPerDay: 24,
    weekRestart: true,
    weekdays: Array.from({ length: C.daysPerWeek }, () => ""),
    months: C.defaultMonths.map(name => ({ name, days: C.daysPerWeek * C.weeksPerMonth }))
  };
}

/** Clean up a stored / edited structure so the date maths can't break. */
export function normalizeCalendar(cal) {
  if ( typeof cal === "number" ) cal = { startYear: cal };
  const d = defaultCalendar();
  cal = cal ?? {};
  const int = (v, min, fallback) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.max(min, n) : fallback;
  };
  const list = v => (Array.isArray(v) ? v : (v && typeof v === "object" ? Object.values(v) : null));
  const months = (list(cal.months) ?? d.months)
    .map((m, i) => ({ name: String(m?.name ?? "").trim() || `${i + 1}`, days: int(m?.days, 1, 28) }));
  const weekdays = (list(cal.weekdays) ?? d.weekdays).map(w => String(w ?? "").trim());
  return {
    startYear: int(cal.startYear, -1e9, 1),
    yearName: String(cal.yearName ?? "").trim(),
    hoursPerDay: int(cal.hoursPerDay, 1, 24),
    weekRestart: cal.weekRestart ?? true,
    weekdays: weekdays.length ? weekdays : [""],
    months: months.length ? months : d.months
  };
}

/* -------------------------------------------- */
/*  Pure date math                              */
/* -------------------------------------------- */

/**
 * Break a world time (seconds) into calendar parts. Day 0 is the 1st day of the first month of `startYear`.
 * @param {number} worldTime
 * @param {object|number} [calendar]   A structure (or just a start year, for the default structure)
 * @returns {{day:number, monthIndex:number, year:number, month:number, dayOfMonth:number,
 *            week:number, weekday:number, hour:number, minute:number}}
 *   monthIndex counts months since the start (used for month-end processing).
 */
export function dateOf(worldTime, calendar) {
  const cal = normalizeCalendar(calendar);
  const spd = cal.hoursPerDay * 3600;
  const dpw = cal.weekdays.length;
  const daysPerYear = cal.months.reduce((t, m) => t + m.days, 0);
  const day = Math.floor(worldTime / spd);
  const secs = fmod(worldTime, spd);
  const yearIdx = Math.floor(day / daysPerYear);
  let doy = day - (yearIdx * daysPerYear);
  let month = 0;
  while ( doy >= cal.months[month].days ) { doy -= cal.months[month].days; month++; }
  const dom = doy;
  return {
    day,
    monthIndex: (yearIdx * cal.months.length) + month,
    year: cal.startYear + yearIdx,
    month,
    dayOfMonth: dom + 1,
    week: Math.floor(dom / dpw) + 1,
    weekday: (cal.weekRestart ? fmod(dom, dpw) : fmod(day, dpw)) + 1,
    hour: Math.floor(secs / 3600),
    minute: Math.floor((secs % 3600) / 60)
  };
}

/** World time (seconds) for a calendar date. `month` is 0-based, `dayOfMonth` 1-based. */
export function timeOf({ year, month, dayOfMonth, hour = 0, minute = 0 }, calendar) {
  const cal = normalizeCalendar(calendar);
  const daysPerYear = cal.months.reduce((t, m) => t + m.days, 0);
  const m = Math.clamp(month, 0, cal.months.length - 1);
  let day = (year - cal.startYear) * daysPerYear;
  for ( let i = 0; i < m; i++ ) day += cal.months[i].days;
  day += Math.clamp(dayOfMonth, 1, cal.months[m].days) - 1;
  return (day * cal.hoursPerDay * 3600) + (hour * 3600) + (minute * 60);
}

/** Month indexes that finish when time moves from `before` to `after` (none when going backwards). */
export function monthsEnded(before, after, calendar) {
  const a = dateOf(before, calendar).monthIndex;
  const b = dateOf(after, calendar).monthIndex;
  const out = [];
  for ( let m = a; m < b; m++ ) out.push(m);
  return out;
}

/* -------------------------------------------- */
/*  Settings and widget                         */
/* -------------------------------------------- */

export const Calendar = {

  registerSettings() {
    game.settings.register("runekin", "calendarConfig", {
      scope: "world", config: false, type: Object, default: defaultCalendar(),
      onChange: () => { this.render(); game.runekin?.Havens?.refreshSheets(); }
    });
    // Settings from v0.6.0, kept only so they can be carried over.
    game.settings.register("runekin", "monthNames", { scope: "world", config: false, type: String, default: "" });
    game.settings.register("runekin", "startYear", { scope: "world", config: false, type: Number, default: 1 });
    // Last month whose end has been processed (so no month is processed twice).
    game.settings.register("runekin", "lastMonth", { scope: "world", config: false, type: Number, default: -1 });
    game.settings.registerMenu("runekin", "calendarMenu", {
      name: "RUNEKIN.Calendar.ConfigName",
      label: "RUNEKIN.Calendar.ConfigLabel",
      hint: "RUNEKIN.Calendar.ConfigHint",
      icon: "fa-solid fa-calendar-days",
      type: CalendarConfig,
      restricted: true
    });
  },

  /** The current structure. */
  get config() { return normalizeCalendar(game.settings.get("runekin", "calendarConfig")); },
  get startYear() { return this.config.startYear; },
  get monthNames() { return this.config.months.map(m => m.name); },
  get now() { return dateOf(game.time.worldTime, this.config); },

  monthName(monthIndex) {
    const months = this.config.months;
    return months[fmod(monthIndex, months.length)].name;
  },

  yearLabel(year) { return this.yearLabelFor(year, this.config); },

  /** "Bloom, Year 1" for a month index. */
  monthLabel(monthIndex) {
    const cal = this.config;
    const year = cal.startYear + Math.floor(monthIndex / cal.months.length);
    return `${this.monthName(monthIndex)}, ${this.yearLabel(year)}`;
  },

  weekdayName(weekday, cal = this.config) {
    return cal.weekdays[weekday - 1] || game.i18n.format("RUNEKIN.Calendar.DayN", { n: weekday });
  },

  /** e.g. "14 Bloom, Year 1 · Week 2, Day 7" and "08:00" */
  format(d = this.now, cal = this.config) {
    const time = `${String(d.hour).padStart(2, "0")}:${String(d.minute).padStart(2, "0")}`;
    return {
      date: game.i18n.format("RUNEKIN.Calendar.DateLine", {
        day: d.dayOfMonth, month: cal.months[d.month].name, year: this.yearLabelFor(d.year, cal),
        week: d.week, weekday: this.weekdayName(d.weekday, cal)
      }),
      time
    };
  },

  yearLabelFor(year, cal) {
    return cal.yearName ? `${cal.yearName} ${year}` : game.i18n.format("RUNEKIN.Calendar.YearN", { n: year });
  },

  /** Move time on (GM only). Month ends are picked up by the updateWorldTime hook. */
  async advance(seconds) {
    if ( !game.user.isGM ) return;
    return game.time.advance(seconds);
  },

  /** First run of a world: carry over v0.6.0 settings and set the "last processed month" marker. */
  async init() {
    if ( !game.user.isActiveGM ) return;
    const stored = game.settings.storage.get("world")?.getSetting?.("runekin.calendarConfig");
    if ( !stored ) {
      const oldNames = game.settings.get("runekin", "monthNames");
      const oldYear = game.settings.get("runekin", "startYear");
      if ( oldNames || (oldYear !== 1) ) {
        const cal = defaultCalendar();
        cal.startYear = Number(oldYear) || 1;
        const names = String(oldNames).split(",").map(s => s.trim()).filter(Boolean);
        cal.months.forEach((m, i) => { if ( names[i] ) m.name = names[i]; });
        await game.settings.set("runekin", "calendarConfig", cal);
      }
    }
    if ( game.settings.get("runekin", "lastMonth") < 0 ) {
      await game.settings.set("runekin", "lastMonth", this.now.monthIndex);
    }
  },

  /**
   * After time moves (on the active GM): every month that has ended since the last one
   * processed gets a month-end review card. Going backwards never processes anything.
   * @param {(monthIndex:number) => Promise} onMonthEnd
   */
  async onTimeChange(onMonthEnd) {
    this.render();
    if ( !game.user.isActiveGM ) return;
    const last = game.settings.get("runekin", "lastMonth");
    const current = this.now.monthIndex;
    if ( current <= last ) {
      if ( current < last ) await game.settings.set("runekin", "lastMonth", current);
      return;
    }
    await game.settings.set("runekin", "lastMonth", current);
    for ( let m = last; m < current; m++ ) await onMonthEnd(m);
  },

  /**
   * Save a new structure (GM). With keepDate, the in-game date stays the same where it can
   * (a day or month that no longer exists becomes the last one). No month-end cards are posted.
   */
  async applyStructure(cal, { keepDate = true } = {}) {
    if ( !game.user.isGM ) return;
    cal = normalizeCalendar(cal);
    const before = this.now;
    let target = game.time.worldTime;
    if ( keepDate ) {
      const month = Math.min(before.month, cal.months.length - 1);
      target = timeOf({
        year: before.year, month,
        dayOfMonth: Math.min(before.dayOfMonth, cal.months[month].days),
        hour: Math.min(before.hour, cal.hoursPerDay - 1), minute: before.minute
      }, cal);
    }
    await game.settings.set("runekin", "lastMonth", dateOf(target, cal).monthIndex);
    await game.settings.set("runekin", "calendarConfig", cal);
    if ( target !== game.time.worldTime ) await game.time.advance(target - game.time.worldTime);
    this.render();
  },

  /* -------------------------------------------- */
  /*  Widget                                      */
  /* -------------------------------------------- */

  render() {
    let el = document.getElementById("runekin-calendar");
    if ( !el ) {
      el = document.createElement("div");
      el.id = "runekin-calendar";
      el.addEventListener("click", ev => this._onClick(ev));
      HUD.register(el, "calendar", "prepend");
    }
    const L = k => game.i18n.localize(k);
    const { date, time } = this.format();
    const gm = game.user.isGM;
    const day = this.config.hoursPerDay * 3600;
    const dpw = this.config.weekdays.length;
    const restHours = Math.min(RUNEKIN.calendar.restHours, this.config.hoursPerDay);
    el.innerHTML = `
      <div class="cal-line">
        ${gripHTML()}
        <i class="fa-solid fa-calendar-days"></i>
        <span class="cal-date">${foundry.utils.escapeHTML(date)}</span>
        <span class="cal-time">${time}</span>
      </div>
      ${gm ? `<div class="cal-buttons">
        <button type="button" data-cal-advance="${restHours * 3600}" data-tooltip="${L("RUNEKIN.Calendar.RestTooltip")}">+${restHours}h</button>
        <button type="button" data-cal-advance="${day}" data-tooltip="${L("RUNEKIN.Calendar.DayTooltip")}">+1d</button>
        <button type="button" data-cal-advance="${day * dpw}" data-tooltip="${L("RUNEKIN.Calendar.WeekTooltip")}">+1w</button>
        <button type="button" data-cal-set data-tooltip="${L("RUNEKIN.Calendar.SetTooltip")}"><i class="fa-solid fa-pen"></i></button>
        <button type="button" data-cal-config data-tooltip="${L("RUNEKIN.Calendar.ConfigName")}"><i class="fa-solid fa-gear"></i></button>
        <button type="button" data-cal-world data-tooltip="${L("RUNEKIN.WorldMap.PanelTooltip")}"><i class="fa-solid fa-map"></i></button>
      </div>` : ""}`;
    HUD._clampAll();
  },

  async _onClick(ev) {
    const btn = ev.target.closest("button");
    if ( !btn || !game.user.isGM ) return;
    if ( btn.dataset.calAdvance ) return this.advance(Number(btn.dataset.calAdvance));
    if ( btn.hasAttribute("data-cal-set") ) return this.setDateDialog();
    if ( btn.hasAttribute("data-cal-config") ) return new CalendarConfig().render(true);
    if ( btn.hasAttribute("data-cal-world") ) return game.runekin?.WorldMap?.panel();
  },

  /** GM dialog to jump to a date. Moving backwards doesn't process any month. */
  async setDateDialog() {
    const cal = this.config;
    const d = this.now;
    const L = k => game.i18n.localize(k);
    const maxDays = Math.max(...cal.months.map(m => m.days));
    const months = cal.months.map((m, i) => `<option value="${i}" ${i === d.month ? "selected" : ""}>${foundry.utils.escapeHTML(m.name)}</option>`).join("");
    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: L("RUNEKIN.Calendar.SetTooltip") },
      content: `<div class="runekin-roll-dialog">
        <div class="form-group"><label>${L("RUNEKIN.Calendar.Year")}</label><input type="number" name="year" value="${d.year}"></div>
        <div class="form-group"><label>${L("RUNEKIN.Calendar.Month")}</label><select name="month">${months}</select></div>
        <div class="form-group"><label>${L("RUNEKIN.Calendar.Day")}</label><input type="number" name="dayOfMonth" min="1" max="${maxDays}" value="${d.dayOfMonth}"></div>
        <div class="form-group"><label>${L("RUNEKIN.Calendar.Hour")}</label><input type="number" name="hour" min="0" max="${cal.hoursPerDay - 1}" value="${d.hour}"></div>
        <p class="hint">${L("RUNEKIN.Calendar.SetHint")}</p>
      </div>`,
      rejectClose: false,
      buttons: [{
        action: "set", label: L("RUNEKIN.Calendar.Set"), default: true,
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
      }, { action: "cancel", label: L("Cancel") }]
    });
    if ( !result || (result === "cancel") ) return;
    const target = timeOf({
      year: Number(result.year) || d.year,
      month: Number(result.month) || 0,
      dayOfMonth: Number(result.dayOfMonth) || 1,
      hour: Math.clamp(Number(result.hour) || 0, 0, cal.hoursPerDay - 1)
    }, cal);
    return game.time.advance(target - game.time.worldTime);
  }
};

/* -------------------------------------------- */
/*  Calendar editor                             */
/* -------------------------------------------- */

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;

/** GM editor for the calendar's structure and names. */
export class CalendarConfig extends HandlebarsApplicationMixin(ApplicationV2) {

  static DEFAULT_OPTIONS = {
    id: "runekin-calendar-config",
    tag: "form",
    classes: ["runekin", "sheet", "calendar-config"],
    window: { title: "RUNEKIN.Calendar.ConfigName", icon: "fa-solid fa-calendar-days", resizable: true },
    position: { width: 520, height: 680 },
    form: { handler: CalendarConfig.#onSubmit, closeOnSubmit: true },
    actions: {
      addMonth: CalendarConfig.#onAddMonth,
      removeMonth: CalendarConfig.#onRemoveMonth,
      moveMonth: CalendarConfig.#onMoveMonth,
      addWeekday: CalendarConfig.#onAddWeekday,
      removeWeekday: CalendarConfig.#onRemoveWeekday,
      resetDefault: CalendarConfig.#onResetDefault
    }
  };

  static PARTS = {
    form: { template: "systems/runekin/templates/apps/calendar-config.hbs", scrollable: [".cal-config-body"] }
  };

  /** Working copy, edited until Save. */
  _cal = null;
  _keepDate = true;

  async _prepareContext(options) {
    this._cal ??= Calendar.config;
    const cal = this._cal;
    const daysPerYear = cal.months.reduce((t, m) => t + m.days, 0);
    return {
      cal,
      keepDate: this._keepDate,
      months: cal.months.map((m, i) => ({ ...m, i, n: i + 1, first: i === 0, last: i === cal.months.length - 1 })),
      weekdays: cal.weekdays.map((name, i) => ({ name, i, n: i + 1, placeholder: game.i18n.format("RUNEKIN.Calendar.DayN", { n: i + 1 }) })),
      summary: game.i18n.format("RUNEKIN.Calendar.Summary", {
        months: cal.months.length, days: daysPerYear, week: cal.weekdays.length, hours: cal.hoursPerDay
      }),
      preview: this._preview(cal)
    };
  }

  /** How today will read with this structure. */
  _preview(cal) {
    let t = game.time.worldTime;
    if ( this._keepDate ) {
      const before = Calendar.now;
      const month = Math.min(before.month, cal.months.length - 1);
      t = timeOf({ year: before.year, month, dayOfMonth: Math.min(before.dayOfMonth, cal.months[month].days),
        hour: Math.min(before.hour, cal.hoursPerDay - 1), minute: before.minute }, cal);
    }
    const { date, time } = Calendar.format(dateOf(t, cal), cal);
    return `${date} · ${time}`;
  }

  /** Read the form into the working copy. */
  _read() {
    const form = this.element;
    const data = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(form).object);
    this._keepDate = !!data.keepDate;
    this._cal = normalizeCalendar({
      startYear: data.startYear, yearName: data.yearName, hoursPerDay: data.hoursPerDay, weekRestart: !!data.weekRestart,
      months: Object.entries(data.months ?? {}).sort((a, b) => Number(a[0]) - Number(b[0])).map(([, m]) => m),
      weekdays: Object.entries(data.weekdays ?? {}).sort((a, b) => Number(a[0]) - Number(b[0])).map(([, w]) => w)
    });
    return this._cal;
  }

  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    // Live preview and summary while typing.
    this.element.addEventListener("change", () => {
      const cal = this._read();
      const p = this.element.querySelector(".cal-preview-text");
      if ( p ) p.textContent = this._preview(cal);
      const s = this.element.querySelector(".cal-summary");
      if ( s ) s.textContent = game.i18n.format("RUNEKIN.Calendar.Summary", {
        months: cal.months.length, days: cal.months.reduce((t, m) => t + m.days, 0), week: cal.weekdays.length, hours: cal.hoursPerDay
      });
    });
  }

  static #onAddMonth() {
    const cal = this._read();
    cal.months.push({ name: game.i18n.format("RUNEKIN.Calendar.MonthN", { n: cal.months.length + 1 }), days: cal.months.at(-1)?.days ?? 28 });
    this.render();
  }

  static #onRemoveMonth(event, target) {
    const cal = this._read();
    if ( cal.months.length <= 1 ) return;
    cal.months.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static #onMoveMonth(event, target) {
    const cal = this._read();
    const i = Number(target.dataset.index);
    const j = i + Number(target.dataset.dir);
    if ( (j < 0) || (j >= cal.months.length) ) return;
    [cal.months[i], cal.months[j]] = [cal.months[j], cal.months[i]];
    this.render();
  }

  static #onAddWeekday() {
    this._read().weekdays.push("");
    this.render();
  }

  static #onRemoveWeekday(event, target) {
    const cal = this._read();
    if ( cal.weekdays.length <= 1 ) return;
    cal.weekdays.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static #onResetDefault() {
    this._read();
    this._cal = defaultCalendar();
    this.render();
  }

  static async #onSubmit(event, form, formData) {
    const cal = this._read();
    await Calendar.applyStructure(cal, { keepDate: this._keepDate });
    ui.notifications.info(game.i18n.localize("RUNEKIN.Calendar.Saved"));
  }
}
