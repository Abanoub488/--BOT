# Change commands

Give any command of the bot another name. The command itself does not change — same
arguments, same behaviour, same permissions — only the word you type after the prefix.

[← Back to the README](../README.md) · [All docs](./README.md)

## Commands

| Command | What it does |
|---|---|
| `.rename` | The current state and every changed name |
| `.rename <old> <new>` | From now on the command answers to `<new>`: `.rename quran قرآن` |
| `.rename list` | The list again |
| `.rename reset <old>` | That one goes back to its own name |
| `.rename reset` | All of them go back |
| `.rename off` | Every command answers to its original name again (the changes are kept) |
| `.rename on` | The new names come back |

Aliases: `.changecommands`, `.cmdrename`, `.تسمية`.

```
.rename ping بينج
✅ .ping بقى .بينج
```

Then `.بينج` works exactly like `.ping` did, and `.ping` answers with a line telling you
it is now `.بينج`.

## What stays the same

- The command itself, its arguments, its owner-only rule and its religion-mode gating are
  untouched. Renaming `.quran` does not switch it on, and renaming an owner-only command
  keeps it owner-only.
- `.rename off` always brings the original names back, and `.rename` can never be renamed,
  so there is always a way back. `.update` cannot be renamed either.
- `.details` and the help menus show the new name, and `.details <new name>` works.
- AI Commands never touch this: `.ai` only adds its own commands, it cannot rename or
  delete anything the bot already has. The two features cannot take each other's names
  either — a rename is refused if an AI command already uses that name, and the AI is
  refused a name a rename is holding.

## Rules

- The new name is one word: letters, digits or `_`, no spaces, no dot, up to 24 characters.
- It cannot be a command that already exists, another renamed name, or an AI command.
- Renaming is owner-only, and the state lives with the bot's other settings
  (`core/settings.js`), so it survives a restart and applies to the whole session.
