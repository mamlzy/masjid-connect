# Komponen shadcn memakai base UI SDK (beta) dengan style custom

`packages/ui` dibuat dengan `shadcn init --base ui-sdk`, memakai `@ui-sdk/core` dari Vercel Labs (masih beta saat ADR ini ditulis), bukan base default Base UI atau Radix. Pemilihan ini atas preferensi pemilik proyek. Yang diambil dari shadcn hanya struktur komponennya yang reusable. Tampilan default shadcn dibuang dan diganti token visual sendiri (Hijau Daun, latar krem, sudut membulat besar), karena gaya default-nya dinilai terlalu kaku dan "techy" untuk target pengguna.

## Consequences

Kemungkinan ada bug atau perubahan API khas versi beta. Jika UI SDK bermasalah serius, opsi migrasinya adalah base Base UI, karena aturan UI SDK di skill shadcn mengikuti aturan Base UI.
