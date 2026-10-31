# Chat Commands

Chat commands turn into **buttons**. Type them in chat, or write them in a Journal page, or in the description of an Ability, Weapon or other item. Click the button to use it.

Every command looks like this:

\\[[command:value:option]]

The command names and options are not case sensitive. You can give any button its own name by adding it in curly braces straight after the command:

\\[[damage:2d6:fire]]{Ember Burst}

---

## Damage

\\[[damage:amount:type]]

| You type | What happens |
|---|---|
| \\[[damage:5:cold]] | 5 Cold damage |
| \\[[damage:5d6:cold]] | Roll 5d6, deal that much Cold damage |
| \\[[damage:S:cold]] | Cold damage equal to **S** |
| \\[[damage:5dS:cold]] | Roll 5 dice with **S** sides |
| \\[[damage:Sd6:cold]] | Roll **S** six-sided dice |
| \\[[damage:Sd6+2:fire]] | Roll **S** d6, then add 2 |
| \\[[damage:4]] | 4 Mundane damage (no type = Mundane) |

**Damage types:** mundane, acid, cold, dark, dragon, earth, electric, fire, force, light, magic, nature, psychic, thunder. Each button is outlined in its type's colour.

Damage goes through the target's **Affinities** as usual: Weak takes double, Resistant takes half, Immune takes none, and Absorbant heals instead.

---

## What is S?

**S** is the number of **Successes** rolled on a Test.

- When you use an **Ability** or **Weapon** that rolls a Test, its description appears on the Test card in chat. Any button in that description uses **that** roll's Successes.
  For example, an Ability described as *"Frost Fang deals \\[[damage:S:cold]]"* deals Cold damage equal to the Successes of the Test made when using it.
- If you click a button that uses S somewhere else (in a Journal, or in a chat message without a Test), it asks you how many Successes to use.
- If the Test got **0** Successes, S is 0: \\[[damage:S:cold]] deals 0 and \\[[damage:5dS:cold]] rolls nothing.

---

## Healing and Energy

| You type | What happens |
|---|---|
| \\[[heal:4]] | Restore 4 Health |
| \\[[heal:2d4]] | Roll 2d4 and restore that much Health |
| \\[[heal:Sd4]] | Roll **S** d4 and restore that much Health |
| \\[[energy:2]] | Regain 2 Energy |
| \\[[energy:S]] | Regain Energy equal to **S** |

Health and Energy never go above their maximum.

---

## Forced movement

\\[[move:hexes:direction]]

| You type | What happens |
|---|---|
| \\[[move:3]] | **Push** 3 hexes directly away from the speaker's token |
| \\[[move:2:pull]] | **Pull** 2 hexes towards the speaker's token |
| \\[[move:3:any]] | You click a hex within 3 for each token to move to |

- The **speaker** is whoever posted the message the button is in (for example, the Runekin whose Ability card it is). Push and pull need the speaker's token on the Scene.
- Push and pull move one hex at a time and **stop early** at a wall, at another token, or (when pulling) next to the speaker.
- With **any**, click a hex for each token in turn. Right-click or press Esc to skip a token.

---

## Test requests

\\[[test:skill:value]]

| You type | What happens |
|---|---|
| \\[[test:athletics:7]] | Athletics Test against a **Test Value of 7** |
| \\[[test:athletics:easy]] | TV from the **Easy** table for the roller's Level (also **average** or **hard**) |
| \\[[test:agility]] | Roll an **Attribute** alone, with no Test Value |
| \\[[test:guard:S]] | **Contested:** the TV is the initiator's Successes |

**Offering a choice of Skills.** Separate Skills with a vertical bar. The roller uses the first one they have, so one button works for both Tamers and Runekin:

\\[[test:guard|menace:S]]

**Who rolls?** Whoever clicks the button rolls for their **selected token**. With nothing selected, it rolls for their **character** (or that character's Runekin partner, whichever has the Skill).

**Contested Tests.** With **S** as the value, the Test Value is the Successes of the Test card the button is in, such as an enemy's attack. The defender needs more Successes to win, and a tie is a Success at a Cost.

The result is posted as a normal Test card: Successes, outcome, and Pressure for the GM on a failure.

---

## Conditions

\\[[condition:name:CV:turns]]

| You type | What happens |
|---|---|
| \\[[condition:burning]] | Inflict **Burning**, with the CV of whoever posted the message, for 1 Turn |
| \\[[condition:held:4]] | Inflict **Held** with CV 4 |
| \\[[condition:poisoned:CV:3]] | **Poisoned** with the inflicter's CV, for 3 Turns |
| \\[[condition:slowed:2:0]] | **Slowed** CV 2 until removed (0 Turns = until removed) |
| \\[[cleanse:burning]] | Remove Burning |
| \\[[cleanse:2]] | Remove 2 Conditions; the character's owner chooses which |
| \\[[cleanse:all]] | Remove all Conditions |

**Conditions:** blinded, broken, burning, charmed, deafened, disorientated, exhausted, exposed, freezing, hampered, held, muted, poisoned, scared, slowed, weakened. Hover over a Condition button to read its rules.

Conditions count down at the end of the creature's Turn in combat. Their CV and Turns can be changed on the character's **Effects** tab.

---

## Who is affected?

Damage, healing, Energy and movement buttons affect:

1. your **selected** tokens, or
2. if none are selected, your **targeted** tokens (press **T** while hovering over a token).

After each use a short chat card records what was done, to whom, and the dice rolled.

**Players** can use these buttons on tokens they don't own, such as damaging an enemy or pushing a foe. The GM's game makes the change, so a GM must be connected.

---

## Showing a command as text

Put a backslash in front of a command to show it as text instead of a button. That is how this guide shows them:

\\\\[[damage:5:cold]] shows as \\[[damage:5:cold]]

If a command is mistyped, it is shown with a red wavy underline instead of becoming a button. Hover over it for a reminder.

---

## Try them

Select or target a token, then click:

- [[damage:5:cold]]
- [[damage:2d6:fire]]{Ember Burst}
- [[damage:S:cold]] (asks you for S)
- [[heal:2d4]] and [[energy:2]]
- [[move:2]] [[move:2:pull]] [[move:3:any]]
- [[test:athletics:average]] and [[test:guard|menace:S]]
- [[condition:burning]] [[condition:slowed:2:2]] [[cleanse:all]]

---

## Quick reference

| Command | Format | Example |
|---|---|---|
| Damage | \\[[damage:amount:type]] | \\[[damage:Sd6:cold]] |
| Heal | \\[[heal:amount]] | \\[[heal:2d4]] |
| Energy | \\[[energy:amount]] | \\[[energy:2]] |
| Push | \\[[move:hexes]] | \\[[move:3]] |
| Pull | \\[[move:hexes:pull]] | \\[[move:2:pull]] |
| Free move | \\[[move:hexes:any]] | \\[[move:3:any]] |
| Test vs TV | \\[[test:skill:number]] | \\[[test:athletics:7]] |
| Test vs table | \\[[test:skill:easy/average/hard]] | \\[[test:athletics:hard]] |
| Contested Test | \\[[test:skill:S]] | \\[[test:guard:S]] |
| Condition | \\[[condition:name:CV:turns]] | \\[[condition:held:4:2]] |
| Remove Conditions | \\[[cleanse:name / number / all]] | \\[[cleanse:all]] |
| Custom name | add {Name} | \\[[damage:5:fire]]{Fireball} |

Amounts can be a number, dice (5d6), **S**, or a mix (5dS, Sd6, Sd6+2).
