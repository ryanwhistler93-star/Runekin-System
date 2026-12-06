# Runekin TTRPG — Foundry VTT System (v14) · v0.9.0

A dice pool system for the Runekin TTRPG by Sphinx. Players control a **Tamer** and their **Runekin** partner.

## Install

**From Foundry:** in *Game Systems → Install System*, paste this manifest URL:

```
https://github.com/ryanwhistler93-star/Runekin-System/releases/latest/download/system.json
```

**By hand:** download `runekin.zip` from the latest [release](https://github.com/ryanwhistler93-star/Runekin-System/releases) and unzip it so the folder sits at `Data/systems/runekin/` (the folder name must be `runekin`). Restart Foundry and create a world using **Runekin TTRPG**.

**Making a release:** update `version` in `system.json`, commit, then publish a GitHub Release tagged `v` + that version (e.g. `v0.8.0`). The Release workflow builds `runekin.zip` and attaches it with `system.json`, so Foundry sees the update.

## Sheet style

By default sheets, dialogs and chat cards use the **Holo projection** style: a science-fantasy look that mixes a technological projected screen with arcane sigils. It has glowing cyan and violet lines, scanlines and a slowly turning sigil, with Orbitron and Exo 2 fonts loaded from Google Fonts. Each person can switch back to the original **Parchment** style in Game Settings → *Sheet style*. The animations turn off when the computer is set to reduce motion.

## The Partnership sheet

A Tamer and their Runekin are still two actors (so each gets its own token on the hex map), but opening either one shows the same combined sheet: both character cards on top, and tabs for Tamer skills, Runekin skills, Forms, Abilities, Gear, Affinities and Biography.

- On a Tamer with no partner, click **Create Runekin partner** (it copies the Tamer's Attributes and ownership), or drag an existing Runekin onto the sheet.
- Wild or enemy Runekin with no Tamer use the same sheet, showing just the Runekin half.
- The sheet opens **Locked**. Click the lock in the top-right to edit. While locked, only current Health, Energy, Hype, coins and equipping still change; item create/delete buttons, **Mirror Tamer** and **Unlink** only appear while editing.
- The sheet is 600–700px wide, so Attributes always show as a 2 × 2 grid and lists stack Tamer above Runekin.
- On the Abilities, Gear, Affinities and Biography tabs, click the Tamer or Runekin name to collapse or expand that half. The sheet remembers this per browser. A sheet showing only one character (a Runekin with no Tamer, or a Tamer with no partner) has no headers on these tabs.
- Item sheets (Forms, Abilities, Equipment, Archetypes) have the same lock. Items you create from the actor sheet open unlocked.

## Archetypes

Archetypes are now items. On first launch the GM's world gets the rulebook's six in an *Archetypes* folder of the Items directory (players can view them).

- On the sheet, **Choose Archetype** copies one onto the Tamer and equips it. A Tamer can own several; only the equipped one counts.
- An Archetype holds Attribute bonuses, optional Skill bonuses, and an **Abilities by Level** list. Drag Ability items onto that list and set a Level; Tamers gain each Ability automatically when they reach it, and lose them if the Archetype is unequipped.
- To add a new class, create a new Archetype item.

## Form Abilities

Each Form has Ability slots fixed by its Stage: Baby Lv 1 · Rookie Lv 2, 3 · Champion Lv 4, 5, 6 · Ultimate Lv 7, 8, 9 · Mega Lv 10, 11, 12.

- On a Form item, unlock it and drag an Ability from the Items directory or a compendium onto a slot.
- A Runekin gets an Ability once it reaches that slot's Level, from its current Form and from every Form in its **evolution line** (the Forms it evolved through to get here). Stats always come from the current Form only.
- Evolving to a higher Stage adds the current Form to the line. Changing to the same or a lower Stage drops the higher Forms (and their Abilities). Reverting to Baby at 0 Health resets the line.
- Abilities are copied onto the Runekin automatically and removed again when they no longer apply. On the sheet they're tagged with the Form and Level they came from.
- Each Form has a **Size** (hexes across), and optional token image and change sound.
- When a Runekin changes Form (evolving, changing, or reverting at 0 Health) its portrait becomes the Form's image, and its token takes the Form's token image (or the Form image) and Size — on the prototype token and every placed token. A resized token stays centred where it was and snaps to the scene's grid (no sliding animation). Forms still using the default item icon don't change the art.
- A Form change plays a short burst over the token for everyone, coloured by Stage (each player can turn the animation off for themselves). The system ships **without sounds**: choose an evolve sound (and optionally a devolve sound) from your own audio files in Game Settings, or per Form. Going **down** a Stage or reverting at 0 Health plays the evolve sound **backwards** unless you set a devolve sound, and the burst plays inward.
- The Forms tab shows the evolution line and each Form's slots: blue = granted, solid outline = Level reached but Form not in the line, dashed = Level not reached yet.

## Gear

The Gear tab groups each character's gear by type, split into **Equipped** and **Not equipped**. In locked mode, empty types are hidden.

| Gear type | Tamer | Runekin | Fields shown |
|---|---|---|---|
| Weapon | ✓ | | Base Damage, attack Skill, damage type, range |
| Armor | ✓ | | Affinities |
| Accessory | ✓ | ✓ | Bonuses to Attributes, Skills, Health, Energy, Move; one Ability while equipped |
| Consumable | ✓ | ✓ | Damage (type, range), heal Health, regain Energy, buff text |
| Rune | | ✓ | Etch; bonuses to Attributes, Skills, Health, Energy, Move; Affinities |
| Misc | ✓ | ✓ | — |
| Energy Core | | | Can't be placed on a Tamer or Runekin |

- Which types each character carries is set by `RUNEKIN.gearByActor` in `module/config.mjs`.
- Gear dropped on the wrong half goes to the partner that can carry it.
- Using a Consumable posts a card with buttons to apply its damage and its healing/Energy (to selected tokens, or yourself), and reduces the quantity by 1.
- Gear bonuses don't count towards the skill-point limit.
- **Weapons:** click a weapon to attack with its Skill. Any damaging test can also pick an equipped weapon in the roll dialog. A hit (at least one Success) deals **Base Damage + Successes**, using the weapon's damage type and range.
- **Runes:** the Runes heading shows the total Etch of equipped Runes. The rulebook doesn't set an Etch limit yet, so it isn't capped.

## Areas of effect

Abilities, Weapons and Consumables can have an **Area**: Emanation, Burst, Line or Cone, with a Size in hexes (radius for Emanation and Burst, length for Line and Cone).

- **Emanation:** every hex within Size of the user, not the user's own hexes.
- **Burst:** every hex within Size of a hex you pick, including that hex. If the item has a Range, the centre must be within it.
- **Line:** Size hexes in a straight line from the user towards the mouse.
- **Cone:** from the user towards the mouse, widening by one hex per step (its edges follow hex rows).

Areas that deal damage are coloured by their damage type (Fire orange-red, Cold ice blue, Nature green, and so on; the full list is `RUNEKIN.damageColors` in `module/config.mjs`). Areas without a damage type use the player's colour.

Using the item shows a live preview: move the mouse to aim, left-click to place, right-click or Esc to cancel (cancelling an Ability spends no Energy). The area is saved as a Scene **Region** made of those hexes, and every token inside becomes a target, so the test card gets Defend buttons for each. Damage and healing buttons on chat cards use your selected tokens, or your targets if nothing is selected. Delete old areas from the Regions layer.

## Encounters and Pressure

An **Encounter** item holds a Scene's Pressure thresholds. Create one in the Items directory (it can't go on a character), then drag it onto the Scene or click **Use in …** on its sheet.

Each threshold has a Pressure value, a name, a description and any number of effects:

| Effect | What it does when used |
|---|---|
| Reinforcements | Drop an Actor in and set a count; the GM clicks a hex for each and the tokens appear centred on them |
| New Ability | Drop an Ability in; it's given to all enemies (hostile tokens) or the GM's selected tokens |
| Restore Health / Energy | Heals / restores all enemies or selected tokens |
| Area of effect | Places a Burst anywhere, or an Emanation / Line / Cone from the GM's selected token; optional damage with an Apply button |
| Enemies evolve | Each enemy Runekin evolves to a Form it knows one Stage higher (ignoring Energy and Stage limits) |
| Note | Free text posted to chat |

- When Pressure reaches a threshold (automatically or by the GM's +/−), the GM gets a whispered card with a **Use** button for each effect and **Announce to players**. Each effect can be used when the GM chooses; used ones are ticked.
- A threshold is reached once per Encounter and stays reached even if Pressure is spent below it. Jumping past several triggers them all, lowest first.
- The Pressure tracker shows the active Scene's Encounter and its next threshold (GM only), with buttons to list all thresholds (to use any effect by hand), open the Encounter, or reset its thresholds.
- The GM must be viewing the Scene to use an effect.

## Calendar, World Map and Safe Havens

### Calendar
The date shows bottom-left, above the Pressure tracker. It uses Foundry's own world clock, so anything else that moves time keeps it in step.

- The GM gets **+8h** (a Rest), **+1d**, **+1w**, a pencil to jump to any date, a **cog** to edit the calendar, and a map button for the World Map panel.
- Whenever time passes the end of a month, the GM gets a whispered **month-end review card** for each month that ended. Nothing changes until the GM clicks **Apply**. Moving the date backwards never undoes or repeats anything.

**Editing the calendar** (the cog, or Game Settings → Configure Settings → Runekin → *Edit calendar*):
- **Months:** add, remove, rename and reorder them, and give each its own number of days.
- **Days of the week:** add or remove days (the week's length) and name them; unnamed days show as "Day 3".
- **Weeks restart each month** (on by default): Week 1, Day 1 is always the 1st of the month. Turn it off for weeks that run on across months.
- **Hours per day**, the **starting year**, and a **year label** (e.g. "Cycle 12" instead of "Year 12").
- A live preview shows how today will read. **Keep today's date** (on by default) keeps the in-game date the same when you save; a day or month that no longer exists becomes the last one. Changing the calendar never posts month-end cards.
- **Reset to default** restores 12 months of 4 weeks × 7 days. Month names from v0.6.0 are carried over automatically.

**Moving the toolbars:** drag the calendar or Pressure tracker by its grip (⋮⋮) to anywhere on screen. Each person's positions are saved in their own browser. Double-click a grip to put that toolbar back, or use *Reset toolbars* in Game Settings to put both back.

### World Map
1. View the Scene you want, click the calendar's map button, and choose **Use "…" as World Map**.
2. Choose **Paint Danger Levels**: pick 0–12 (or the eraser) on the toolbar at the top, then click or drag across hexes. Right-click, Esc or **Done** to finish. Hexes with no level are **unexplored** and count for nothing.
3. Or choose **Generate Danger Levels** to fill the map automatically:
   - **Campaign difficulty** sets the share of hexes at each Danger range (the percentages are matched as closely as whole hexes allow):

     | Difficulty | Danger 0 | 1–4 | 5–9 | 10–11 |
     |---|---|---|---|---|
     | Easy | 10% | 60% | 30% | — |
     | Medium | 10% | 40% | 40% | 10% |
     | Hard | 5% | 20% | 50% | 25% |

   - **Danger 12 hexes:** up to 4 on the whole map, counting any already there. Each is surrounded by Danger 11 hexes and kept away from map edges, Safe Havens and other Danger 12 hexes (defaults: Easy 1, Medium 2, Hard 4).
   - **Group into regions** (on by default) makes danger form regions instead of random noise; the percentages are the same.
   - If the map already has levels, choose to replace them or keep them and fill only unexplored hexes. Hexes under Safe Havens are left alone.
   - **Undo last generation** in the World Map panel restores the map as it was. You can touch up any hex with the paint tool afterwards.
   - The percentages and defaults live in `RUNEKIN.dangerGen` in `module/config.mjs`.
4. Players see the overlay too unless you turn off *Show Danger Levels to players* in settings. The panel's eye button hides it just for you.

### Safe Havens
Create an Actor of type **Safe Haven** and place its token on the World Map (its token is linked, so there's one per haven).

- **Population** sets **Security**: 500 → 1, 1,000 → 2, 10,000 → 3, 100,000 → 4, from 1 to 4. Below 500 it's **Overrun** (Security —). **Mark as new** makes it Security 1 until the end of next month.
- **Defense** = the higher of Security and the base value, plus Buildings.
- **Surroundings** shows the six hexes around it and next month's population change.
- The hex under a Safe Haven's token always counts as **Danger 0**, whatever is painted there. It is outlined in gold on the map, never rises at month end, and counts as 0 for any neighbouring haven.
- **Buildings** are items (only allowed on Safe Havens). Each has a Project cost and progress (the GM uses −/+), and once built adds Defense, Growth and amenities. A Building can say it needs a minimum Security; it's shown in red if the haven is below that.
- Players can view havens they have permission for; only the GM can change population.

### Month end
- **Population** changes by **(Security × Defense) + Growth − (total Danger of the six adjacent hexes × the number of Danger 12 hexes anywhere on the World Map)**. The multiplier is at least ×1, so with no Danger 12 hexes on the map the Danger counts once. Hexes under Safe Havens never count. Growth is the total from the haven's finished Buildings; unexplored hexes count as 0. A positive result adds that many people, a negative one removes them (never below 0).
  Examples: Security 2, Defense 3, Growth 25, adjacent Danger 10 with no 12s → 6 + 25 − 10 × 1 = **+21**. Adjacent Danger 30 while the map has two Danger 12 hexes → 6 + 25 − 30 × 2 = **−29**.
- **Danger:** a d12 is rolled. Every hex at Danger 6+ that the d12 equals or beats rises by 1, and so do its explored neighbours. On a 12, the neighbours of Danger 12 hexes rise by 2. Rises don't stack, and nothing goes above 12.
- The card lists each haven's change (with the working), new population and Security change, how many hexes rise, and any haven that would be overrun. **Reroll** rolls the Danger d12 again; **Apply** updates populations and the map using each haven's surroundings at that moment. **Month-end review now** in the World Map panel runs one by hand.

## Conditions and effects

Each character has an **Effects** tab (Tamer and Runekin halves, like Abilities).

### Conditions
The rulebook's 16 Conditions are status effects: toggle them from the **Token HUD**, the **+ Add Condition** list on the Effects tab, chat commands, items, or a Fantastic Success.

- Each Condition has a **CV** and lasts a number of **Turns** (default 1; ∞ = until removed). Use −/+ on the Effects tab to change either. From the Token HUD or the sheet, the CV is the creature's own; from a chat command or item it's the CV of whoever inflicts it.
- In combat, at the **end of a creature's Turn** its Conditions count down and wear off (posted to chat).
- **Fantastic Success** on a damaging Test: the card offers buttons for the Conditions aligned with that damage type.
- **Resting** removes 1 / 2 / 3 / all Conditions by Security Level. When there are more Conditions than that, the character's owner picks which ones go (a connected player who owns it, otherwise the GM). The same goes for `[[cleanse:2]]`.

| Condition | What the system does |
|---|---|
| Broken | Next damage taken +CV (after Affinities), then removed |
| Burning | CV Fire damage per Space when the token moves |
| Disorientated | End of Turn: moves CV Spaces in a random direction |
| Exhausted | Move halved |
| Freezing | Abilities check Energy − CV |
| Hampered | Next Test rerolls up to CV Successes, then removed |
| Held | Players can't move the token; the 🎲 button rolls Strength vs TV CV and removes it on a pass |
| Poisoned | End of Turn: CV Nature damage |
| Slowed | Move − CV |
| Weakened | Next damaging Test deals CV less, then removed |
| Charmed | 🎲 button rolls Presence vs TV CV |
| Blinded, Deafened, Exposed, Muted, Scared | Shown with their rules text, applied by the table |

Damage from Conditions still uses Affinities.

### Effects (buffs and debuffs)
Effects are Foundry Active Effects. Create one with **+** on the Effects tab, or on an item. The effect editor suggests this system's keys, all added on top of everything else:

| Key | Meaning |
|---|---|
| `system.buffs.attributes.strength` (etc.) | Attribute bonus |
| `system.buffs.skills.athletics` (etc.) | Skill bonus (doesn't count towards skill points) |
| `system.buffs.health` / `energy` / `movement` | Max Health / max Energy / Move |
| `system.buffs.dice` | Bonus (or fewer) dice on every Test, including defending |
| `system.buffs.successes` | Bonus (or fewer) Successes on every Test |
| `system.buffs.damage` | Bonus damage on damaging Tests |
| `system.buffs.cv` | CV of Conditions this creature inflicts |

Use mode **Add** with a number (negative for debuffs). A full walkthrough with examples is in `docs/effects-guide.md` (Markdown, ready to paste into a Journal page). Give an effect a duration in the editor; timed effects are removed at the end of the creature's Turn once they run out.

### Effects on items
Ability, gear, Archetype and Form sheets have an **Effects** section with two lists:
- **On the owner:** applies to whoever has the item, while it's equipped (gear, Archetypes) or the active Form. Shown on the character's Effects tab, greyed out while inactive.
- **Applied to targets:** shown as buttons on the item's chat card (Test card, Consumable card or description card). Click to apply a copy to selected (or targeted) tokens. Use **+ Add Condition** here to make an Ability inflict a Condition.

Players can apply effects and Conditions to tokens they don't own; the GM's client makes the change.

## Chat commands

Type these in chat, or put them in a journal or in an Ability's, Weapon's or item's description. They become buttons.

| Command | Button |
|---|---|
| `[[damage:5:cold]]` | 5 Cold damage |
| `[[damage:5d6:cold]]` | Roll 5d6 Cold damage |
| `[[damage:S:cold]]` | Cold damage equal to S |
| `[[damage:5dS:cold]]` | Roll 5 dice with S sides |
| `[[damage:Sd6+2:fire]]` | Roll S d6, plus 2 |
| `[[heal:4]]`, `[[heal:Sd4]]` | Restore Health |
| `[[energy:2]]` | Regain Energy |
| `[[move:3]]` | Push 3 hexes directly away from the speaker's token |
| `[[move:2:pull]]` | Pull 2 hexes towards the speaker's token |
| `[[move:3:any]]` | You click a hex within 3 for each token |
| `[[test:athletics:7]]` | Athletics Test against TV 7 |
| `[[test:athletics:hard]]` | TV from the Hard table for the roller's Level |
| `[[test:guard\|menace:S]]` | Contested: TV = the initiator's Successes; rolls the first Skill the roller has |
| `[[test:agility]]` | An Attribute alone, no TV |
| `[[condition:burning]]` | Inflict Burning (CV of the speaker, 1 Turn) |
| `[[condition:held:4:2]]` | Held with CV 4 for 2 Turns |
| `[[cleanse:burning]]`, `[[cleanse:2]]`, `[[cleanse:all]]` | Remove a Condition / 2 Conditions / all |

- Add a label in braces: `[[damage:2d6:fire]]{Ember Burst}`. The damage type is optional (Mundane) and shown in its colour.
- **S** is the number of Successes on the Test card the button is in. When you use an Ability or Weapon that rolls a Test, its description appears on the Test card, so `[[damage:S:cold]]` there uses that roll. Anywhere else, clicking asks you for S.
- Damage, healing, Energy and movement go to your **selected** tokens, or your **targets** if none are selected. Damage uses Affinities as usual. A short chat card records what was done (with the dice).
- Push and pull move one hex at a time and stop at walls, other tokens, or (when pulling) next to the speaker.
- Test buttons roll for the clicker's selected token, or their character (or its partner, whichever has the Skill), using the usual Test card.
- Players can use these on tokens they don't own (e.g. damaging an enemy): the connected GM's client makes the change.

## Initiative

Whichever method you use, the creature whose Turn it is has a green **Done** button in the combat tracker. Its owner or the GM can click it to end the Turn. Creatures that have finished their Turn are greyed out until the next Round, and **Previous Turn** un-greys them again.

Game Settings → **Initiative method**:

- **Rolled (1d12 + Agility):** Foundry's normal initiative.
- **Alternating sides:**
  - When the GM clicks **Begin Combat**, they choose whether the **Players** or the **Enemies** go first.
  - The players' side is any creature a player owns, plus friendly tokens. Everything else is an enemy.
  - When a creature ends its Turn it's **greyed out** in the tracker until the next Round.
  - The next Turn goes to a creature on the **other side**: an enemy after a player creature, a player creature after an enemy. If the other side has nobody left to act, the same side carries on.
  - When everyone has acted, a new Round starts and the creatures un-grey. The alternation continues from whoever acted last.
  - The system picks the next creature from the right side automatically. The GM can hand the Turn to any creature that hasn't acted with its ✋ button.
  - A banner at the top of the tracker shows **Players' Turn** or **Enemies' Turn**. Initiative numbers and roll buttons are hidden.
  - **Previous Turn** undoes the last Turn: that creature becomes active again and is no longer greyed out.
  - Players use the tracker's normal **End Turn** button.

## Fusions

During an Encounter, a **Fusion** button sits under the combat tracker for everyone whose Runekin are in it.

- **Opening it** shows the Fusion Level (the average Level of the Players' Tamers in the Encounter, rounded) and the cost: (PL + 2) × the number of Players' Runekin in the Encounter.
- **Paying:** each Tamer's and Runekin's Hype is listed with how much they pay. *Split the cost automatically* spreads it; you can change any amount. The total must match the cost.
- **Choosing a Level:** players may choose any lower Level. The GM may pick up to the highest Level present, change PL, and add extra Hype for an upgrade. The dialog says when an even number of different Levels means the GM decides.
- **Fuse!** spends the Hype and posts the Fusion's chat card. Its damage, healing and Condition buttons work like chat commands: target the tokens, then click. A player's Fusion goes through the GM automatically.
- **Once per Session:** after a Fusion the button shows *Fusion used*. The GM clicks ↺ next to it (or uses Settings → Fusions) at the start of a new Session.

**Settings → Fusions** (GM) edits each Level's name and text. In the text, `{10 + PL}`, `{PL * 5}` or `{PL / 2}` are worked out with PL (rounding up), and commands like `[[damage:{10 + PL}:fire]]` or `[[condition:broken:{PL / 2}]]` become buttons. Levels 1–4 are the rulebook's; 5–12 are drafts to replace with your own.

## Party sheet

Create an Actor of type **Party**. Give your players **Owner** permission on it, so they can use the shared inventory and Projects.

**Members tab**
- Each Tamer is shown with their Runekin: portrait, Level and Archetype (or Form and Stage), Health and Energy bars, Conditions, coins, and Exp out of 12 (green when ready to Level Up). Click a name or portrait to open their sheet.
- Add members by dragging a Tamer onto the sheet (their Runekin come with them), or with **Add all player characters**. Remove members in edit mode.
- **Rest** (GM): pick a Safe Haven, or a Security Level 1–4. Every character Rests at once: they recover Health and Energy, Tamers with 12 Exp Level Up, and each character's owner chooses which Conditions to remove.
- **Award Exp** (GM): gives every Tamer in the party the same Exp and posts who is ready to Level Up.

**Inventory tab** (shared)
- Drag gear from a character's sheet onto the Party sheet to share it. It's **moved**, not copied.
- Click ✈ to send an item to a member, choosing who and how many. Only characters who can carry that type are offered. You can also drag an item from the Party sheet onto a character's sheet.
- Consumables and Misc items with the same name stack.
- Any gear can be kept here, including Energy Cores. There are also **Shared coins**.
- Players can send items to characters they don't own; the GM's client makes the change.

**Projects tab.** See *Projects* below.

## Projects

Projects (Construction, Research or Training) are items that live on a **Party** or a **Safe Haven**.

- Each has a **Skill** (or "Any"), the **Project Points needed**, its **progress**, and what you get on completion. The item sheet lists the rulebook's suggested points.
- Click 🎲 to work on one: choose who works on it (only your own characters, or anyone for the GM) and the Skill. The Project's Skill is pre-selected, and you can add bonus dice. The Test's Successes are added to the Project. A chat card shows the progress, and it announces when the Project is complete.
- Safe Havens have a **Projects** section too. **Buildings** still under construction also have a 🎲 button, which adds Successes to their progress.
- Players can roll for a Safe Haven's Projects even when they can only view the Safe Haven; the GM's client records the progress.

## Contested tests

Target one or more tokens (T key) before rolling. The test card lists each target with a **Defend** button that only that creature's owner (or the GM) can press. They pick a Skill (a sensible one is pre-selected, e.g. Guard against Strike) and roll.

- Most Successes wins; ties go to more dice rolled, then more maximum results, otherwise the GM decides.
- In combat the winner gains Hype equal to the difference, plus the Fantastic Success reward if they doubled the loser's Successes.
- A player who loses to a foe gives the GM Pressure equal to the difference.
- If the attacker wins a damaging test, an **Apply damage** button appears on that target's row.
- The result is written onto the original card by the GM's client, so a GM must be connected.

## How rolls work

- Click any **Skill** (or an **Attribute** header) on a sheet. You roll **Attribute + Skill** dice.
- Tamers always roll **d6** (successes on 5–6).
- Runekin roll the die of their current Form's Stage:
  Baby d4 (4) · Rookie d6 (5–6) · Champion d8 (6–8) · Ultimate d10 (7–10) · Mega d12 (8–12).
- The roll dialog sets a Test Value from the Easy / Average / Hard tables for your Level, or a custom one, plus bonus dice and optional damage.
- The chat card shows each die, Successes, and the outcome:
  - **Fantastic Success** (double the TV): in combat, gain Hype up to half max and 1 Energy.
  - **Success at a Cost** on a tie with the TV.
  - **Failure**: the GM gains Pressure equal to the shortfall (automatic, can be switched off in settings).
- Damage from a Skill Test = Successes, Range = half the Attribute rounded up. The card has an *Apply to selected tokens* button that applies Affinities (Weak ×2, Resistant ½, Immune 0, Absorbant heals).

## What's automated

- Health = Strength + Presence + Level; Energy = Intellect + Presence + Level; Movement = Strength + Agility (+ Form bonus); Hype max = Level + 2; Condition Value by Level.
- Archetype bonuses on Tamers. Skill points under an Attribute can't add up to more than that Attribute (Tamers include their Archetype bonus; Runekin use their base value, not Form bonuses). Nothing is changed automatically: if they go over, a red warning appears under that Attribute until you fix it.
- A linked Runekin shares its Tamer's Level; *Mirror Tamer* copies the Tamer's Attribute values.
- **Forms** (items): Stage, Energy cost to Evolve, Attribute/Skill/Movement/Health/Energy bonuses, Affinities, and a **Passive** (name and text). The active Form's Passive shows beside its name on the Runekin sheet; click it to post it to chat. Evolving respects the Stage limit for your Level and, in combat, one Stage at a time. At 0 Health a Runekin reverts to a known Baby Form.
- **Focus**: Intellect or Presence Test, regain Energy equal to Successes.
- **Rest**: pick the Safe Haven's Security Level; Tamer and partner recover Health and Energy, and a Tamer with 12 Exp Levels Up.
- **Pressure tracker** (bottom-left): visible to all, GM can adjust it and apply Safe Haven Pressure loss.

## Rulebook choices you may want to revisit

- Runekin Intellect skills: the skill table says *Alertness, Magic, Sense* but the descriptions say *Awareness, Lore, Magic*. The system uses the descriptions.
- The Runekin Presence skill the rulebook calls *Intimidation* is named **Menace** here, so it doesn't clash with the Tamer skill. Data from earlier versions is moved across automatically.
- **Earth** damage is included because Conditions reference it, though it's missing from the damage type list.
- Affinities are layered: equipped Armor and Runes override the current Form, which overrides base affinities; only the highest layer that sets a damage type applies. If two pieces of equipped gear disagree on the same type, Absorbant beats Immune and Resistant + Weak cancel out.
- Resting recovers that percentage of maximum Health/Energy (25/50/75/100%).
- Initiative is a setting (see *Initiative*); the rolled method uses `1d12 + Agility`.
- Safe Haven population uses (Security × Defense) + Growth − adjacent Danger × (Danger 12 hexes on the World Map, min 1) instead of the rulebook's d100s. Buildings' bonuses are placeholders until the rulebook lists Buildings.
- Fusions are not automated yet, and Extended Rests (Projects gain Skill-score Successes every 2 days) are done by hand; Abilities can be created as items with Skill, Energy cost, Range and damage.
