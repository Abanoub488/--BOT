# AI — command code

Describe the command you want in plain Arabic and the AI writes it for you: a complete
module file for `modules/`, the one-line router hookup, and a `.details` row when the
command belongs there — all ready to copy.

[← Back to the README](../README.md) · [All docs](./README.md)

**The bot does not register, store or run anything.** It writes code; you add it. Until
you drop the file in and restart, nothing changes.

## Using it

```
.ai أمر يقول نكتة مصرية جديدة كل مرة
.ai أمر يرد بآية عشوائية من المزامير
.ai أمر يحسبلي الفرق بين تاريخين
```

The answer is the file, the hookup and a note:

````
🤖 نكتة

ملف modules/x-nokta.js — انسخه كملف جديد في فولدر modules/، و بعدين ضيف سطر الربط.

```js
// modules/x-nokta.js
import ...
export async function noktaCommand(sock, chat, msg) { ... }
```

// 1) في أول router.js مع باقي الـ lazy loaders:
const noktaCommand = lazy('./modules/x-nokta.js', 'noktaCommand');

// 2) جوه switch (verb) في router.js:
case 'nokta': await noktaCommand(csock, chat, msg, rest); break;
````

Then `.restart` (or `.update` on his own install) and the command is live.

If the code is too long for one WhatsApp message, it arrives as a `.js` file you download
and drop into `modules/` — the router lines come in the caption.

## What the AI is told

The prompt pins the repo's own conventions, so the code fits without editing:

- one file, one export: `export async function <name>Command(sock, chat, msg, args = [])`
- `sock.sendMessage(chat, { text }, { quoted: msg })` for the reply, a document for long output
- no new dependencies — only `node:` builtins and what the repo already has (`core/settings.js`,
  `core/identity.js`, `core/paths.js`, `lib/buttons.js`, `lib/ai.js`)
- Arabic text for anything the user reads, settings through `getSetting`/`setSetting`
- under ~120 lines, and a verb that does not collide with a command the bot already has

## Limits worth knowing

- It is owner-only, and it needs the AI providers to answer. Without a key the free tier can
  be busy; a free key from aistudio.google.com/apikey set with `.setvar GEMINI_API_KEY <key>`
  makes it reliable.
- The code is a draft written by a model. Read it before you add it: it is not run, checked
  or sandboxed by the bot.
