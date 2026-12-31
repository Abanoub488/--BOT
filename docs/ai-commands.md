# AI Commands

Write what you want in plain Arabic (or English) and the bot builds a real command
for you. You can switch every command on and off, or switch the whole feature off.

[← Back to the README](../README.md) · [All docs](./README.md)

`.ai` only ever **adds** commands. It never changes, renames or deletes one of
the bot's own commands — for renaming there is [Change commands](./change-commands.md).

## Making one

```
.ai أمر يقولي نكتة مصرية جديدة كل مرة
.ai أمر يشرحلي أي آية قرآنية أبعتها
.ai أمر يترجم أي كلام إنجليزي لعربي
```

The bot answers with the new command, its name and how to use it:

```
✅ الأمر جاهز

.نكته — نكتة مصرية
اكتب .نكته.
```

From then on `.نكته` is a normal command for everyone in the session.

## Managing them

| Command | What it does |
|---|---|
| `.ai` | The list, or how it works when there is nothing yet |
| `.ai list` | Every command of this session, with ✅ / ⛔ |
| `.ai off <name>` / `.ai on <name>` | Switch one command off or on |
| `.ai off` / `.ai on` | Switch the whole feature off or on |
| `.ai show <name>` | What the command does and what it is built from |
| `.ai del <name>` | Delete it |

A switched-off command simply stops answering; nothing else changes. Deleting it
removes it for good.

## What a command can be

The AI does not write code and nothing it returns is ever executed. It fills one of
three fixed shapes, and the bot only reads those fields:

| Kind | What happens when you use it |
|---|---|
| `prompt` | The saved instruction is sent to the AI together with whatever you typed after the command, and the answer comes back. This is the shape for explanations, writing, translation, summarising, analysis, calculations and questions about a text. |
| `text` | A fixed reply that never changes, with `{args}` for what you typed and `{name}` for your name. For greetings, fixed lists, instructions. No AI call at run time, so it always answers. |
| `list` | A fixed set of short items, one picked at random each time. For jokes, tips, quotes. |

## Notes

- Owner only. Making, deleting and switching commands is limited to the owner's
  number; the commands themselves work for everyone in the session.
- Stored per session in `state/ai-commands.json`, so each session has its own set.
- A generated command can never take the name of a built-in command — the bot's own
  commands always win, and `.ai` refuses a name that is already in use.
- Generation needs an AI provider. The bot tries the free keyless ones first; a free
  key (`.setvar GEMINI_API_KEY <key>`) makes it much more reliable.
- Commands of the `prompt` kind need the AI at run time too, so they can fail if
  every provider is busy — they answer with the reason instead of staying silent.
