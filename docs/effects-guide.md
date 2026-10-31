# Effects Guide

**Effects** change a character's numbers: Attributes, Skills, max Health, max Energy, Move, Test dice, Successes, damage and Condition Values. Use them for buffs (a war cry, a blessing, a rune), debuffs (a curse, a poison) and gear that changes stats.

Every Tamer and Runekin has an **Effects** tab, which lists:

- **Conditions:** Burning, Held and so on. See the Chat Commands guide.
- **Effects:** everything else. That's what this guide covers.

---

## 1. Making an effect

### On a character

1. Open the character and go to the **Effects** tab.
2. Click **+** in the Effects header. A new effect is created and its editor opens.
3. On **Details**, give it a name and an icon.
4. On **Changes**, add one or more changes (see section 2).
5. Optionally set a **Duration** (see section 4).
6. Close the editor. It saves as you go.

### On an item

Ability, gear (Weapons, Armor, Accessories, Runes, Consumables, Misc), Archetype and Form sheets have an **Effects** section with two lists:

| List | Who it affects | When |
|---|---|---|
| **On the owner** | Whoever has the item | While it's **equipped** (gear, Archetypes), while it's the **active Form**, or always (Abilities) |
| **Applied to targets** | Other creatures | When someone clicks its button on the item's **chat card** |

Click **+** on a list to make an effect there, then fill it in the same way.

- **On the owner** effects show on the character's Effects tab with the item's name next to them. They're greyed out as *Inactive* while the item is unequipped.
- **Applied to targets** effects appear as buttons on the chat card when the item is used: on the Test card for an Ability or Weapon, the Consumable card, or the description card. Select or target tokens, then click the button to give them a copy.

---

## 2. Changes: the important part

Each change has three parts:

| Field | What to put |
|---|---|
| **Attribute Key** | What to change. Start typing and a list of this system's keys drops down. |
| **Change Mode** | Almost always **Add**. |
| **Effect Value** | The number. Use a negative number for a penalty, e.g. -1. |

### The keys

These are added **on top of everything else**: base values, Archetype, Form and gear. Remove the effect and the number goes straight back.

**Attributes**

| Key | Changes |
|---|---|
| `system.buffs.attributes.agility` | Agility |
| `system.buffs.attributes.intellect` | Intellect |
| `system.buffs.attributes.presence` | Presence |
| `system.buffs.attributes.strength` | Strength |

Attributes feed everything built from them. +1 Strength also raises max Health, Move and every Strength Skill pool.

**Resources and movement**

| Key | Changes |
|---|---|
| `system.buffs.health` | Max Health |
| `system.buffs.energy` | Max Energy |
| `system.buffs.movement` | Move |

**Tests and damage**

| Key | Changes |
|---|---|
| `system.buffs.dice` | Extra dice on **every** Test, including defending in a contested Test |
| `system.buffs.successes` | Extra Successes on every Test, added after the roll |
| `system.buffs.damage` | Extra damage when a damaging Test hits |
| `system.buffs.cv` | The CV of Conditions **this creature inflicts** |

**Skills.** Use `system.buffs.skills.` followed by the Skill's key:

| Tamer Skills | Keys |
|---|---|
| Agility | `finesse`, `mobility`, `stealth`, `vehicles` |
| Intellect | `alertness`, `analysis`, `crafting`, `science` |
| Presence | `expression`, `intimidation`, `resolve`, `sacrifice` |
| Strength | `athletics`, `brawling`, `endurance`, `heavyWeapons` |

| Runekin Skills | Keys |
|---|---|
| Agility | `evasion`, `pursuit`, `skirmish` |
| Intellect | `awareness`, `lore`, `magic` |
| Presence | `bond`, `menace`, `tenacity` |
| Strength | `break`, `guard`, `strike` |

For example: `system.buffs.skills.athletics`, `system.buffs.skills.heavyWeapons`, `system.buffs.skills.guard`.

Skill bonuses from effects **don't count** towards the skill-point limit, so they never trigger the red warning on the sheet.

---

## 3. Examples

**War Cry.** +1 Strength and +1 die on Tests for 2 Rounds.

| Key | Mode | Value |
|---|---|---|
| `system.buffs.attributes.strength` | Add | 1 |
| `system.buffs.dice` | Add | 1 |

Duration tab: 2 Rounds.

**Ironbark Charm (Accessory).** +3 max Health while equipped. Put it in **On the owner** on the Accessory.

| Key | Mode | Value |
|---|---|---|
| `system.buffs.health` | Add | 3 |

**Rune of Swiftness (Rune).** +2 Move and +1 Evasion while equipped. Put it in **On the owner** on the Rune.

| Key | Mode | Value |
|---|---|---|
| `system.buffs.movement` | Add | 2 |
| `system.buffs.skills.evasion` | Add | 1 |

**Hex of Frailty (Ability).** Targets get −1 Strength and −1 Success on Tests for 3 Rounds. Put it in **Applied to targets** on the Ability.

| Key | Mode | Value |
|---|---|---|
| `system.buffs.attributes.strength` | Add | -1 |
| `system.buffs.successes` | Add | -1 |

Duration: 3 Rounds. Use the Ability, then click **Hex of Frailty** on its card with the enemies targeted.

**Ember Blade (Weapon).** +2 damage on hits while equipped. Put it in **On the owner** on the Weapon.

| Key | Mode | Value |
|---|---|---|
| `system.buffs.damage` | Add | 2 |

**Venom Specialist (Archetype or Ability).** Conditions this creature inflicts are 2 CV stronger.

| Key | Mode | Value |
|---|---|---|
| `system.buffs.cv` | Add | 2 |

**Ultimate Form surge (Form).** +1 to every Attribute while this Form is active. Put it in **On the owner** on the Form, with four changes, one per Attribute.

---

## 4. Durations

On the editor's **Duration** tab you can set Rounds or Turns.

- In combat, a timed effect is **removed at the end of its creature's Turn** once it has run out, and a chat message says it wore off.
- With no duration, the effect lasts until you delete it or turn it off.
- Effects timed in seconds or outside combat aren't removed automatically. Delete them when they end.

---

## 5. Turning effects on and off

On the Effects tab, each effect has:

- ⏻ to switch it **off** and back **on** without deleting it, which is handy for toggled stances.
- ✎ to edit it.
- 🗑 to delete it. Effects that come from an item are removed by unequipping or deleting the item instead.

The **Changes** column summarises what each effect does, e.g. *Strength (bonus) +1, Bonus dice on every Test +1*.

---

## 6. Good to know

- **Use Add with the `system.buffs` keys.** Other modes, such as Multiply or Override, do nothing useful on them, because a buff starts at 0.
- **Changing a base value directly.** You can also use the base keys, e.g. `system.attributes.strength.value` with **Override** to set Strength to a fixed number. These count as the character's own value, though, and also change their skill-point limit. Prefer the `system.buffs` keys.
- **Current Health and Energy** aren't effects. Use healing and damage, e.g. the chat command \\[[heal:2]]. Max Health and max Energy are `system.buffs.health` and `system.buffs.energy`.
- **Floors:** max Health, max Energy, Move, dice and Successes never go below 0.
- **Tamer and Runekin are separate.** An effect on a Tamer doesn't affect their Runekin. Apply it to each one that should have it.
- **Mirror Tamer** copies the Tamer's Attributes without their temporary effects.
- **Players** can apply an item's target effects to tokens they don't own, such as enemies. A GM must be connected, because the GM's game makes the change.
