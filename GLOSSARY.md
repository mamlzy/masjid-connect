# Masjid Connect

Peta sukarela untuk menemukan jadwal kajian di masjid dan tempat lain, beserta siapa pematerinya.

## Tempat & Kajian

**Tempat**:
Satu titik spesifik di peta tempat kajian diadakan, berjenis Masjid, Musholla, Gedung, atau Ruang Terbuka. Selalu bangunan/titik konkret, bukan kawasan luas (misal "Masjid Diponegoro TMII", bukan "TMII").
_Avoid_: Landmark, lokasi, venue

**Kajian**:
Rangkaian majelis ilmu di satu **Tempat**, berupa **Kajian Rutin** atau **Kajian Sekali**.
_Avoid_: Event, acara, pengajian (sebagai istilah sistem)

**Kajian Rutin**:
**Kajian** yang berulang mengikuti pola mingguan (misal tiap Selasa) atau bulanan (misal Sabtu pekan ke-2).

**Kajian Sekali**:
**Kajian** yang hanya diadakan pada satu tanggal tertentu, misal tabligh akbar.
_Avoid_: Event

**Sesi**:
Satu pertemuan konkret sebuah **Kajian** pada tanggal tertentu, diturunkan dari pola **Kajian Rutin** (atau tanggal **Kajian Sekali**), bukan diisi manual.
_Avoid_: Jadwal, pertemuan, occurrence

**Perubahan**:
Pengecualian untuk satu **Sesi** saja: libur, ganti **Pemateri**, atau ganti jam. Pola **Kajian** tetap utuh.
_Avoid_: Revisi, update, pengumuman

**Berhenti**:
Status **Kajian** yang sudah tidak diadakan lagi, ditetapkan lewat **Usulan Edit** yang terverifikasi atau langsung oleh **Admin**. Disembunyikan dari peta. Kajian tidak pernah berhenti hanya karena lama tidak dikonfirmasi.
_Avoid_: Kedaluwarsa, expired, nonaktif

**Ahad**:
Nama hari ketujuh dalam pekan (pekan dimulai Senin), mengikuti kebiasaan penulisan jadwal kajian.
_Avoid_: Minggu

**Pemateri**:
Orang yang mengisi **Kajian**, dengan gelar (Ustadz, Ustadzah, Syaikh, dll.) dan alias nama agar dikenali meski ditulis berbeda.
_Avoid_: Ustadz (sebagai istilah sistem), pembicara, speaker

## Verifikasi

**Usulan**:
Status data (**Kajian** atau **Tempat**) yang diisi **Pengguna** dan belum cukup dikonfirmasi. Tetap tampil ke publik dengan label "Belum terverifikasi".
_Avoid_: Draft, pending

**Konfirmasi**:
Suara dari **Pengguna** bahwa sebuah **Usulan** benar atau tidak sesuai. Mengisi data yang sama dengan **Usulan** yang sudah ada dihitung sebagai Konfirmasi benar.
_Avoid_: Vote, upvote, downvote

**Usulan Edit**:
Usulan perubahan permanen pada **Kajian** yang sudah **Terverifikasi** (misal pindah hari, ganti **Pemateri** tetap). Data lama tetap berlaku sampai Usulan Edit terverifikasi.
_Avoid_: Perubahan (itu khusus satu **Sesi**)

**Ditolak**:
Status **Usulan** yang lebih banyak dinilai tidak sesuai daripada benar; disembunyikan dari publik dan menjadi sinyal spam bagi pengusulnya.
_Avoid_: Rejected, dihapus

**Terverifikasi**:
Status data yang sudah cukup **Konfirmasi** benar dari akun berbeda, disetujui **Admin**, atau berasal dari import OpenStreetMap (khusus **Tempat**). **Pemateri** menjadi Terverifikasi begitu salah satu **Kajian**-nya Terverifikasi.
_Avoid_: Approved, real, valid

## Orang

**Pengguna**:
Orang yang login dan bisa mengisi **Usulan**, memberi **Konfirmasi**, dan mengunggah **Foto Jamaah**.
_Avoid_: User, member, kontributor

**Ikuti**:
Hubungan antara **Pengguna** dan **Pemateri** yang membuat **Sesi** milik Pemateri itu muncul di daftar "Kajianku".
_Avoid_: Follow, subscribe, langganan

**Kehadiran**:
Catatan pribadi **Pengguna** bahwa ia menghadiri sebuah **Sesi**; hanya bisa dicatat untuk Sesi yang sedang atau sudah berlangsung, dan bukan bentuk **Konfirmasi**.
_Avoid_: Check-in, absen

**Lencana**:
Penghargaan untuk **Pengguna** berdasarkan jumlah kontribusinya yang **Terverifikasi**; **Usulan** yang belum terverifikasi atau **Ditolak** tidak dihitung.
_Avoid_: Badge, achievement, poin

**Admin**:
Pengelola situs yang bisa langsung memverifikasi data, meninjau **Laporan**, dan mengatur status **Ditahan**.
_Avoid_: Moderator, superuser

## Foto

**Foto Arsip**:
Foto sebuah **Tempat** yang diambil dari arsip terbuka (Wikimedia Commons), bukan diunggah pengguna.
_Avoid_: Foto Google, foto bawaan

**Foto Jamaah**:
Foto sebuah **Tempat** atau suasana kajian yang diunggah oleh **Pengguna**.
_Avoid_: Foto user, UGC

**Laporan**:
Tanda dari **Pengguna** bahwa sebuah **Foto Jamaah** tidak pantas atau spam, untuk ditinjau **Admin**.
_Avoid_: Report, flag

**Ditahan**:
Status akun yang unggahannya disembunyikan dari publik sampai ditinjau **Admin**, karena berulang kali unggahannya dihapus.
_Avoid_: Banned, suspended
