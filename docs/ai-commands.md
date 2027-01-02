# AI — find a command

Describe what you want, in Arabic or English, and `.ai` tells you the command that already does
it: its real name, what it does, and how to call it.

```
.ai عايز أمر يجيب صورة أي حد
```

```
✅ *.getpp* — بيجيب صورة بروفايل أي حد
📌 الاستخدام: `.getpp [number_or_jid]`
_🔎 من فهرس أوامر البوت_
```

The same thing in English:

```
.ai I want a command that sends me the profile picture of anyone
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
.ai make a sticker from this image
.ai read the text in a photo
.ai kick a member from the group
.ai weather in cairo
```

## How the search works

It looks in the bot's own catalogue: every command in `.details` plus the help menus
(`modules/help.js` `REGISTRY`) — name, what it does and how it is called. Two passes run
over it:

1. **A keyword pass** (`lib/command-catalog.js`): his words are folded to one spelling
   (أ/ا، ى/ي، ة/ه), the glue words are dropped, and every command has its own keywords **in
   both languages** — "ملصق" and "sticker" for `.sticker`, "صورة بروفايل" and "profile
   picture / pfp / avatar" for `.getpp`, "الكلام اللي في الصوت" and "transcribe audio" for
   `.trb`. English endings are allowed (picture/pictures, download/downloads) but a word
   only counts when it is really the same word, so "what" never matches "whatsapp".
   A clear hit is answered straight away, with no AI call at all, so it still works when
   every AI provider is busy. The reply ends with `_🔎 من فهرس أوامر البوت_`.
2. **The AI pass**, only when the keyword pass is not sure: the whole catalogue goes to the
   AI as context and it picks one command from it (or none). Its pick is checked against the
   catalogue before it is sent — a name that is not in the list is never shown. That reply
   ends with `_🤖 من مطابقة الـ AI على فهرس الأوامر_`.

## When nothing matches exactly

A weak keyword hit is never sold as the answer. If no command clearly does what you asked
and the AI cannot settle it either, the closest one is offered **as a suggestion**, with its
own label and a line saying it is not a sure match:

```
🔸 أقرب أمر موجود: *.ytv* — بينزّل فيديو يوتيوب
📌 الاستخدام: `.ytv <video title or URL>`
_ده أقرب أمر في الفهرس، مش متأكد إنه اللي انت عايزه — لو مش هو اكتب تفاصيل أكتر._
_🔎 من فهرس أوامر البوت (الـ AI مش متاح دلوقتي)_
```

A word that only happens to appear in some command's description is not enough to suggest
anything: for a request the bot cannot do, the answer is only the "no such command" message.

## Limits worth knowing

- Owner-only.
- The keyword pass knows the words written for it; anything worded very differently goes to
  the AI pass. Without a key the free tier can be busy — a free key from
  aistudio.google.com/apikey set with `.setvar GEMINI_API_KEY <key>` makes the second pass
  reliable. The first pass does not need a key.
- It answers with what the command does, not with a tutorial. `.details <command>` has the
  full usage lines and examples.
