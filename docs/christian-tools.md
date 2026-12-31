# Religion mode and Christian tools

`𝐔𝐀𝟎𝟕` ships both sides: the Islamic commands that were always there, and a Christian
set built on the Arabic Bible, the Coptic Synaxarium and the Agpeya.

[← Back to the README](../README.md) · [All docs](./README.md)

## Religion mode

| Command | What it does |
|---|---|
| `.religion` | Shows the mode of this session |
| `.religion christian` | Christian mode: the Christian commands work, the Islamic ones answer with a short polite note |
| `.religion muslim` | Islamic mode (the default): the reverse |

The mode is stored with the bot's other settings (`core/settings.js`), so it persists
per session. A session that never runs `.religion` stays **muslim**, exactly as before.

## Christian commands (Christian mode)

| Command | What it does |
|---|---|
| `.verse` (`.اية`) | Verse of the day, Arabic Van Dyck |
| `.verse يوحنا 3:16` | That verse, or a range: `.verse مز 23:1-6`, `.verse 1 كورنثوس 13:4-7`, `.verse John 3:16` (Arabic and English names and abbreviations) |
| `.psalm` (`.مزمور`) | Psalm of the day, or one psalm: `.psalm 23` |
| `.saint` (`.قديس`) | Today's Coptic Synaxarium commemorations |
| `.prayer` (`.صلاة`) | Prayer of the day from the Coptic Agpeya |
| `.coptic` (`.قبطي`) | Today's Coptic date next to the Gregorian one |
| `.psalms` (`.مزامير`) | The whole Book of Psalms as a text document |
| `.gospel` (`.انجيل`) | The four Gospels as a text document |
| `.book تكوين` (`.bible`) | Any of the 66 books as a text document; no name (or an unknown one) lists the books |
| `.deutero` (`.قانونية`) | The deuterocanonical books (طوبيا، يهوديت، الحكمة، سيراخ، باروخ، المكابيين، تتمة أستير ودانيال، المزمور 151); a name sends that book. They also answer `.book طوبيا` |

`.book` keeps its old job: a name that is not a book of the Bible still goes to the
normal book search. `.bible` is the version that is always the Bible.

Long psalms (Psalm 119, for example) are sent as a text document instead of a message.

## Quran documents

| Command | What it does |
|---|---|
| `.quran` | List of the 114 surahs |
| `.quran 36` · `.quran يس` | That surah as a text document |
| `.quran 2:255` · `.quran البقرة 255` | Verse lookup in Arabic and English, exactly as before |
| `.mushaf` · `.quran all` | The complete Quran as one text document |

## Sources

All content is bundled in the repo, so none of these commands needs the network:

- Bible, Gospels, every book: **Arabic Van Dyck (1865)**, the 66-book canon — `api.getbible.net/v2/arabicsv.json`
- Synaxarium: **Coptic Orthodox Synaxarium, Arabic** — `copticchurch.net/synaxarium/ar/`
- Prayers: **Coptic Agpeya, Morning Hour** — `st-takla.org/Agpeya/Agbeya_01_Prime_.html`
- Quran: **Tanzil Uthmani text** — `api.alquran.cloud/v1/quran/quran-uthmani`

The deuterocanonical books are a separate set (`assets/christian/deutero.json`, from
St-Takla.org) and are always marked الأسفار القانونية الثانية. The generator is
`scripts/build-christian-data.mjs`; per-file details, including the page for every
deuterocanonical book, are in
[`assets/christian/SOURCES.md`](../assets/christian/SOURCES.md).
