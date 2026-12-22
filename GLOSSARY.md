# Masjid Connect

A volunteer-run map for finding kajian (Islamic study) schedules at masjids and other places, and who teaches them.

Each term is written in Bahasa Indonesia, the language users see. `_English_` is the term's official name on the developer side: database, code, and developer docs ([ADR 0007](docs/adr/0007-indonesian-for-users-english-for-developers.md)).

## Tempat & Kajian

**Tempat**:
One specific point on the map where a **Kajian** is held: a Masjid, Musholla, Gedung (building), or Ruang Terbuka (open space). Always a concrete building or spot, never a wide area (e.g. "Masjid Diponegoro TMII", not "TMII").
_English_: Place
_Avoid_: Landmark, lokasi, location, venue

**Kajian**:
A series of religious study gatherings at one **Tempat**, either a **Kajian Rutin** or a **Kajian Sekali**.
_English_: Lecture
_Avoid_: Event, acara, pengajian (as a system term)

**Kajian Rutin**:
A **Kajian** that repeats on a weekly pattern (e.g. every Tuesday) or a monthly one (e.g. the 2nd Saturday).
_English_: Recurring Lecture

**Kajian Sekali**:
A **Kajian** held on a single date only, e.g. a tabligh akbar.
_English_: One-off Lecture
_Avoid_: Event

**Sesi**:
One concrete meeting of a **Kajian** on a given date, derived from the **Kajian Rutin** pattern (or the **Kajian Sekali** date), never entered by hand.
_English_: Occurrence
_Avoid_: Jadwal, pertemuan, session

**Perubahan**:
An exception for a single **Sesi** only: cancelled, a different **Pemateri**, or a different time. The **Kajian** pattern stays intact.
_English_: Exception
_Avoid_: Revisi, update, pengumuman, change

**Berhenti**:
Status of a **Kajian** that is no longer held, set by a **Verified** **Usulan Edit** or directly by an **Admin**. Hidden from the map. A Kajian never stops just because nobody confirmed it for a while.
_English_: Discontinued
_Avoid_: Kedaluwarsa, expired, nonaktif, inactive

**Ahad**:
The seventh day of the week (weeks start on Monday), following how kajian schedules are written.
_English_: Sunday
_Avoid_: Minggu

**Pemateri**:
A person who teaches a **Kajian**, with a title (Ustadz, Ustadzah, Syaikh, etc.) and name aliases so they are recognised however their name is written.
_English_: Speaker
_Avoid_: Ustadz (as a system term), pembicara, teacher

## Verifikasi

**Usulan**:
Status of data (**Tempat**, **Kajian**, **Pemateri**, **Perubahan**, or **Usulan Edit**) entered by a **Pengguna** that is not yet confirmed enough. It is still shown publicly, labelled "Belum terverifikasi".
_English_: Proposed
_Avoid_: Draft, pending

**Konfirmasi**:
A **Pengguna**'s vote that an **Usulan** is correct or incorrect. Entering the same data as an existing **Usulan** counts as a correct Konfirmasi.
_English_: Confirmation
_Avoid_: Vote, upvote, downvote

**Usulan Edit**:
A proposed permanent change to a **Terverifikasi** **Kajian** or **Tempat** (e.g. a new day, a new regular **Pemateri**, a corrected address). The old data stays in effect until the Usulan Edit is **Terverifikasi**.
_English_: Edit Proposal
_Avoid_: Perubahan (that is for one **Sesi** only)

**Ditolak**:
Status of an **Usulan** judged incorrect more often than correct; hidden from the public and counted as a spam signal against its proposer.
_English_: Rejected
_Avoid_: dihapus, deleted

**Ditarik**:
Status of an **Usulan** taken back by its own proposer before it was **Terverifikasi**; hidden from the public like **Ditolak**, but not a spam signal.
_English_: Withdrawn
_Avoid_: dibatalkan, cancelled, dihapus

**Terverifikasi**:
Status of data that has enough correct **Konfirmasi** from different accounts, was approved or entered by an **Admin**, or (for a **Tempat** only) came from the OpenStreetMap import. A **Pemateri** becomes Terverifikasi as soon as one of their **Kajian** does.
_English_: Verified
_Avoid_: Approved, real, valid

## Orang

**Pengguna**:
A signed-in person who can enter an **Usulan**, give a **Konfirmasi**, and upload a **Foto Jamaah**.
_English_: User
_Avoid_: member, kontributor, contributor

**Ikuti**:
A link from a **Pengguna** to a **Pemateri** or a **Tempat** that puts its **Sesi** into the Pengguna's **Kajianku**.
_English_: Follow
_Avoid_: subscribe, langganan

**Kajianku**:
A **Pengguna**'s personal timeline of upcoming **Sesi** from the **Pemateri** and **Tempat** they **Ikuti**, grouped by day and prayer time.
_English_: My Lectures
_Avoid_: feed, jadwalku

**Kehadiran**:
A **Pengguna**'s private record that they attended a **Sesi**; it can only be recorded for a Sesi that is under way or over, and it is not a **Konfirmasi**.
_English_: Attendance
_Avoid_: Check-in, absen

**Kontribusiku**:
A **Pengguna**'s own tally of **Terverifikasi** contributions and the **Lencana** they have earned.
_English_: My Contributions
_Avoid_: statistik, riwayat

**Lencana**:
An award for a **Pengguna** based on how many of their contributions are **Terverifikasi**; an **Usulan** that is not yet verified, is **Ditolak** or is **Ditarik** does not count.
_English_: Badge
_Avoid_: achievement, poin, points

**Admin**:
A site manager who can verify data directly, review **Laporan**, and manage **Ditahan** status.
_English_: Admin
_Avoid_: Moderator, superuser

## Foto

**Foto Arsip**:
A photo of a **Tempat** taken from an open archive (Wikimedia Commons), not uploaded by a user.
_English_: Archive Photo
_Avoid_: Foto Google, foto bawaan, default photo

**Foto Jamaah**:
A photo of a **Tempat** or of a kajian's atmosphere, uploaded by a **Pengguna**.
_English_: Community Photo
_Avoid_: Foto user, UGC, user photo

**Laporan**:
A **Pengguna**'s flag that a **Foto Jamaah** is inappropriate or spam, for an **Admin** to review.
_English_: Report
_Avoid_: flag

**Ditahan**:
Status of an account whose submissions are hidden from the public until an **Admin** reviews it, because its **Usulan** were repeatedly **Ditolak** or its **Foto Jamaah** repeatedly removed.
_English_: On Hold
_Avoid_: Banned, suspended
