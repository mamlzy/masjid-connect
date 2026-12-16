# Indonesian for users, English for developers

Masjid Connect is used by Indonesians, but we want developers who do not speak Indonesian to be able to read and work on it. So everything a user sees is in Bahasa Indonesia, and everything a developer sees is in English: the database (tables, columns, enums and their values, index and constraint names, JSON keys and values), code identifiers, file, folder and package names, API paths and oRPC procedure names, scripts, env vars, storage keys, code comments, docs, ADRs, issues and commits. `GLOSSARY.md` is the bridge between the two: each Indonesian domain term has one official English name, which is the only name used on the developer side.

The line follows what a user can see, not where the code lives. These stay in Indonesian: UI text, push notification text, `.ics` and share-image content, user-facing error messages, and **web page paths and query parameters** (`/tempat/$id`, `/kajian/$id`, `/peta?kota=…`). Those paths are kept for SEO and for links people share, so TanStack route file names stay in Indonesian too, while the code inside them is in English. English enum values reach the UI only through label maps (`mosque` → "Masjid").

## Considered Options

- **All Indonesian (the original state).** It matched the product language, but it locked out non-Indonesian contributors and made the code harder to search for anyone who did not already know the domain.
- **English database only, Indonesian code.** We rejected this because it adds a translation layer between Drizzle identifiers and SQL names, which is the most confusing option of all.
- **English URLs too.** We rejected this because Indonesian paths rank better for Indonesian searches and read naturally when shared.

## Consequences

- Islamic and Indonesian proper names stay as names: `maghrib`, `musalla`, `WIB`/`WITA`/`WIT`, city IDs, and titles such as Ustadz. Where a standard English transliteration exists, we use it (`fajr`, `dhuhr`, `asr`, `isha`).
- The glossary's **Sesi** is `Occurrence` in English, so it does not collide with the auth `sessions` table.
