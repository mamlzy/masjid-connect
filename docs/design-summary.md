# Masjid Connect design summary

Outcome of the design session on 15 December 2026, confirmed by the project owner. Domain terms are in [GLOSSARY.md](../GLOSSARY.md), the reasons for major decisions are in [docs/adr/](./adr/), and the visual reference is [prototypes/visual-direction.prototype.html](../prototypes/visual-direction.prototype.html).

## Goal

A volunteer website, as cheap to run as possible, for finding **Lectures** (Kajian) at mosques and other places: where, when, and who the **Speaker** (Pemateri) is. Target users: aged 17+, mostly on phones. The map covers all of Indonesia. Initial data entry focuses on Jabodetabek and Bandung.

## Domain model

### Place

- A specific point of type Masjid, Musholla, Gedung (building) or Ruang Terbuka (open space).
- Imported from OpenStreetMap or proposed by a **User** (drop pin).
- OSM import: the Musholla type is guessed from the name (Mushola/Surau/Langgar), re-import is monthly, and corrections from Users (through an **Edit Proposal**) win over OSM data.
- Places from the OSM import are **Verified** straight away.

### Lecture, Occurrence, Exception

- A **Lecture** always has a Place, and can have 0 to many Speakers.
- It is either a **Recurring Lecture** (weekly pattern, or monthly "Nth week" (pekan ke-N)) or a **One-off Lecture** (a specific date).
- The time is entered as an exact time (default) or "after prayer X" (ba'da sholat X). For "after prayer X", the estimated time is computed from the prayer times at the Place's location.
- Required fields: Place, pattern, time. Optional fields: Speaker, theme/book (tema/kitab), women only (muslimah) / men only (ikhwan) / general (umum), live link, notes, Place facilities.
- **Occurrences** are computed from the Lecture's pattern, never entered by hand.
- An **Exception** (cancelled, different Speaker, different time) applies to one Occurrence.
- An **Edit Proposal** is used for permanent changes.
- **Discontinued** happens only through a verified Edit Proposal, or is set directly by an Admin. There is no automatic expiry.
- Online-only lectures are **out of scope**. A live link is only extra information.
- Times are shown in the **Place's local time** with its zone label (e.g. "19:30 WITA"). If the User's time zone differs, the conversion is shown as small text, e.g. "(18:30 WIB)".
- Weeks start on Monday, and the seventh day is written **Ahad** (Sunday).

### Verification & anti-spam

- The flow is **Proposed** → ≥3 correct **Confirmations** from different accounts with a net score ≥ +3 (or Admin approval) → **Verified**. The threshold can be set by an Admin.
- Proposed data with a net score ≤ −3 becomes **Rejected**: hidden from the public and counted as a spam signal.
- A proposer can withdraw ("Tarik usulan") their own Lecture, Place, Exception or Edit Proposal while it is Proposed. It becomes **Withdrawn**:
  - it disappears everywhere Rejected data does, and cannot be brought back
  - it still counts towards the daily limit, but not as Rejected (On Hold) or as a contribution
  - a Place that still has a Lecture cannot be withdrawn
  - new Speakers by the same User are withdrawn with it, once no Lecture, Exception or pending Edit Proposal uses them
  - for both rules, a Proposed entry that is hidden only because its proposer is On Hold still counts, so nothing is missing if an Admin restores that account
- A proposer can correct ("Perbaiki usulan") their own Lecture or Place while it is Proposed. Once Verified, changes go through an Edit Proposal.
  - every field of the proposal form can change, except which Place a Lecture is at; the time zone of a Place follows its position
  - the change applies right away, and Confirmations start again from zero; a correction that changes nothing is refused and keeps them
  - a page opened before the correction can no longer confirm, approve or reject it: the User or Admin is told, and sees the new data first
  - validation and the duplicate check are the same as for a new entry, leaving out the item itself
  - it uses no daily limit, except for each new Speaker, and followers are not notified
  - new Speakers it leaves unused are withdrawn, by the same rule as above
- If a User enters data similar to an existing Proposed entry (same Place, same day, similar time), the system offers to give a Confirmation instead of creating a new entry.
- Proposed data stays public, labelled "Belum terverifikasi" (not yet verified). A "verified only" filter is available.
- An Exception is shown straight away as community information, provided that:
  - its proposer has ≥1 Verified Proposed entry, or is an Admin
  - its Occurrence is within the next 30 days
- Edit Proposals use the same threshold. Until verified, the old data stays visible together with an "ada usulan perubahan" (a change has been proposed) note.
- A new Speaker becomes Verified as soon as one of their Lectures is Verified, or when an Admin approves or enters them.
- **Admin entries** need no Confirmation:
  - a Lecture, Place, Exception or Edit Proposal submitted by an Admin is Verified right away (an Edit Proposal is applied), and so is any new Speaker in it; nothing enters the `/admin` queue
  - an Admin has no daily limit on Proposed entries, and may record an Exception without an earlier Verified entry
  - duplicate checks and the Community Photo limit still apply
  - followers are notified as usual, but the Admin gets no "Usulanmu terverifikasi" for their own entry
- Daily limits (Users only, except the photo limit):
  - 20 Proposed entries per day per account
  - accounts younger than 24 hours: 5 Proposed entries per day
  - 5 Community Photos per day
- An account goes **On Hold** if ≥3 of its Proposed entries are Rejected or ≥2 of its photos are removed by an Admin.

### Speaker

- Data: name, title, aliases, and an official link (optional).
- Gender is derived from the title: Ustadz/Syaikh/Kyai/Habib → male, Ustadzah/Syaikhah/Nyai → female. If the title is neutral, the form requires choosing a gender.
- Photo placeholder: a silhouette wearing a peci for men, a silhouette wearing a hijab for women. An initials avatar is used in tight spaces.
- Speaker photos uploaded by Users are shown only after an Admin approves them.
- Admins can merge duplicate Speakers.

### Photos

- **Archive Photos** come from Wikimedia Commons, through OSM tags.
- **Community Photos** are uploaded by Users, compressed to WebP (~300 KB) in the browser, shown straight away, and reviewed by an Admin if there is a **Report**.
- Google Places photos are not used (see ADR 0002).

### People & privacy

- Login is with Google only, through better-auth.
- Roles: **User** and **Admin**. The Place Manager (Pengurus Tempat, DKM) role is deferred.
- A public profile shows only the display name (editable, defaulting to the first name from Google), an initials avatar, and **Badges**. The Google photo is not shown.
- **Attendance** is private.

## Features (all released at once)

Bottom navigation: **Home · Map · Search · My Lectures · Profile** (Beranda · Peta · Cari · Kajianku · Profil).

- **Home** (variant A): next prayer, "sebentar lagi di dekatmu" (starting soon near you), and the list of today's lectures nearby.
- **Map** (variant B):
  - MapLibre + OpenFreeMap (Liberty style, recoloured to the green palette)
  - Places drawn as their own layer with pins and clusters; other POIs dimmed
  - a number on a cluster counts its Places with a Lecture matching the chips; a cluster without one is small, faded and unnumbered
  - a Place and address search box (Photon) above the filter chips; picking a result flies the map there
  - filter chips and a bottom sheet with the list of lectures
- **Search**: one typo-tolerant search box. Results are grouped into Speakers, Places and Lectures (title/theme/book), with the nearest sorted first.
- **My Lectures** (variant C): a timeline per day and per prayer time, holding Occurrences from the Speakers and Places the User **Follows**, with a "Saya hadir" (I attended) button.
- **Profile**: Attendance history, My Contributions and Badges, display name, chosen kabupaten/kota, light/dark/system theme, and notification settings.
- **Place detail**:
  - photos, Ikuti / Rute / Bagikan (Follow / Directions / Share) buttons, prayer times
  - lecture schedule per day Monday–Ahad, including Exceptions, with week navigation (see below)
  - a Confirmation button for Proposed data; its proposer can correct (Place and Lecture only) or withdraw it instead
  - the list of Speakers, Foto Jamaah / Foto Arsip (Community Photo / Archive Photo) tabs, an "Usulkan kajian" (propose a lecture) button
- **Speaker page**: profile and the week's Occurrences at every Place, with week navigation.
- **Week navigation** (Place, Speaker and My Lectures pages): previous/next week, the week's dates, and "Pekan ini" back to the current week, which is the default. On the Place and Speaker pages, an empty week offers the next non-cancelled Occurrence up to 120 days ahead ("Berikutnya: Sabtu, 9 Januari").
- **Lecture page** (the link people share):
  - schedule, Speakers, Place and upcoming Occurrences, with Share, Directions and calendar buttons
  - Confirmation buttons while the Lecture is Proposed; its proposer sees that it is waiting for Confirmations and can correct or withdraw it
  - a User lands here after proposing a Lecture
- **Saya hadir**: only for an Occurrence that is under way or over.
- **Share to WhatsApp**, with an automatically generated preview image.
- **Add to calendar**: a Google Calendar link and an .ics file.
- **Directions**: a deep link to Google Maps or Waze.
- **Filters**: women only, day, morning/afternoon/evening, has live stream.
- **Prayer times**: the `adhan` library, computed on the client.
- **PWA**: installable, and My Lectures still opens offline.
- **Badges** (counting only Verified contributions):

  | Badge | Requirement |
  |---|---|
  | Langkah Pertama | 1 verified Lecture |
  | Penunjuk Jalan | 1 verified new Place |
  | Mata Jamaah | 10 correct Confirmations |
  | Pencatat Majelis | 10 verified Lectures |
  | Juru Foto | 10 Community Photos without a Report |
  | Penjaga Kabar | 5 verified Exceptions |

- **Push notifications** (Web Push/VAPID):
  - kinds: a reminder 1 hour before a followed Occurrence, an Exception on a followed Occurrence, a schedule change (a followed Lecture permanently changes its pattern, time or regular Speakers, or is Discontinued), a new Lecture from a followed Speaker, and "Usulanmu terverifikasi" (your proposal is verified)
  - each kind can be turned off on its own
  - at most 3 notifications per day (WIB), priority Exception > schedule change > reminder > "Usulanmu terverifikasi" > new Lecture. Of those 3, "Usulanmu terverifikasi" and new Lecture together take at most 1, so 2 always remain for Exceptions, schedule changes and reminders. Anything over the limit is skipped, not postponed.
  - on iOS it only works after the PWA is installed
- **Fill from a poster**: OCR in the browser (tesseract.js), matched against day/date/time/"ba'da …" patterns and Speaker aliases. The result is always a filled-in form that the User must check before submitting.
- **Location**:
  - if location permission is denied, the User picks any Indonesian kabupaten/kota and the choice is saved: six shortcuts (Jakarta, Bogor, Depok, Tangerang, Bekasi, Bandung) plus a search field over the full list, which runs in the browser
  - prayer times and "today" follow the chosen area's time zone; Search sorts by distance from its centre
  - with GPS on, Home names the nearest kabupaten/kota ("Sekitar Surabaya")
  - the list is static, generated from OpenStreetMap (`pnpm cities:generate`). A centre is the administrative centre or main town where OSM has one; a small table names the capital where OSM marks none or the wrong one
  - every 14 days a small dismissible banner appears, with a guide to turning location on in the browser settings (browsers do not allow the permission popup to appear again after it was denied)
- **Admin panel** at `/admin`: verification queue, Reports, Speaker photo review, Speaker merging, On Hold status, and threshold settings.
- Language: Bahasa Indonesia only.

## Stack & infrastructure

- **Monorepo**: pnpm + Turborepo.
  - `apps/web`: TanStack Start + React
  - `apps/api`: Hono + oRPC (through `RPCHandler` from `@orpc/server/fetch`) + better-auth, running on `api.<domain>`
  - `packages/api`: oRPC router
  - `packages/db`: Drizzle + Postgres (`pg_trgm`, PostGIS)
  - `packages/ui`: shadcn with the **UI SDK** base (beta) and a custom style
- **Data fetching**: `@orpc/tanstack-query`.
- **Auth**: better-auth with Google login. The cookie is set on `.<domain>` (`crossSubDomainCookies`), and CORS allows only the web domain.
- **Tooling**: Oxc (oxlint + oxfmt) and Vitest. Test priorities: computing Occurrences from patterns, verification rules, Badges, and time zones.
- **Hosting**: Hostinger KVM 2, deployed with Coolify.
  - Postgres runs on the same VPS.
  - Photos are stored on the VPS disk, behind a `PhotoStorage` interface so they can move to R2 later.
  - Map tiles from OpenFreeMap. Its style URL is in one config; self-hosted Protomaps is the fallback.
  - Address search from public Photon, called straight from the browser. Its URL is in one config; self-hosted Photon is the fallback.
- **Name**: Masjid Connect. The `.com` or `.id` domain has not been bought yet.

## Visual design

- Mobile-first.
- Colours: **Hijau Daun** (leaf green, `#1E9E5A`), cream background `#F7F3EA`, a sparing gold accent (only for the Verified badge and Badges).
- Large rounded corners and soft shadows.
- Font: Plus Jakarta Sans.
- Thin geometric ornaments only in headers and empty states. No gradients.
- Dark mode follows the system setting, and can be forced from Profile.
- Avoid shadcn's default style, which feels stiff and "techy", and unnecessary explanatory text.

## Deliberately deferred

- Online-only lectures.
- The Place Manager (Pengurus Tempat, DKM) role.
- Postgres backup to R2 (the feature already exists in Coolify, it only needs turning on). The risk is recorded in ADR 0001.
