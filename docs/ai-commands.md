# AI — find a command

Describe what you want in plain Arabic and `.ai` tells you the command that already does it:
its real name, what it does, and how to call it.

```
.ai عايز أمر يجيب صورة أي حد
```

```
✅ *.getpp* — بيجيب صورة بروفايل أي حد
📌 الاستخدام: `.getpp [number_or_jid]`
_🔎 من فهرس أوامر البوت_
```

[← Back to the README](../README.md) · [All docs](./README.md)

**It only ever answers with a command the bot really has.** It cannot write code, register
anything, or name a command that does not exist. If nothing in the bot does what you
described, it says so:

```
❓ مفيش أمر في البوت بيعمل كده.

اكتب *.details all* تشوف كل الأوامر، أو *.help* للقائمة.
```

## How it looks

```
.ai عايز أمر يحول الصورة لملصق
.ai حاجة تقولي حالة الجو
.ai أمر يشيل عضو من الجروب
.ai أمر يقرا النص اللي في صورة
.ai أمر يكتب الكلام اللي في الصوت
```

## How the search works

It looks in the bot's own catalogue: every command in `.details` plus the help menus
(`modules/help.js` `REGISTRY`) — name, what it does and how it is called. Two passes run
over it:

1. **A keyword pass** (`lib/command-catalog.js`): his Arabic is folded to one spelling
   (أ/ا، ى/ي، ة/ه), the glue words are dropped, and each command has its own Arabic words —
   "ملصق" for `.sticker`, "صورة بروفايل" for `.getpp`, "الكلام اللي في الصوت" for `.trb`.
   A clear hit is answered straight away, with no AI call at all, so it still works when
   every AI provider is busy. The reply ends with `_🔎 من فهرس أوامر البوت_`.
2. **The AI pass**, only when the keyword pass is not sure: the whole catalogue goes to the
   AI as context and it picks one command from it (or none). Its pick is checked against the
   catalogue before it is sent — a name that is not in the list is never shown. That reply
   ends with `_🤖 من مطابقة الـ AI على فهرس الأوامر_`.

If the AI cannot be reached, a weak keyword hit is still shown, marked plainly as the
closest one (`🔸 أقرب أمر موجود`). Nothing is guessed.

## Limits worth knowing

- Owner-only.
- The keyword pass knows the words written for it; anything worded very differently goes to
  the AI pass. Without a key the free tier can be busy — a free key from
  aistudio.google.com/apikey set with `.setvar GEMINI_API_KEY <key>` makes the second pass
  reliable. The first pass does not need a key.
- It answers with what the command does, not with a tutorial. `.details <command>` has the
  full usage lines and examples.
