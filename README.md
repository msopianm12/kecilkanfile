# KecilkanFile by Muso.Id

Kompres **PDF, Word (`.docx`), PPT (`.pptx`), dan gambar (`JPG`, `PNG`, `WebP`)** langsung di browser — **100% lokal, tanpa upload ke server**.

[![Live Demo](https://img.shields.io/badge/Live-kecilkanfile.vercel.app-FF5C1A?style=for-the-badge)](https://kecilkanfile.vercel.app)
[![Privacy](https://img.shields.io/badge/Privasi-100%25%20Lokal-6EE7B7?style=for-the-badge&labelColor=18181B)](#keamanan--privasi)
[![Zero Backend](https://img.shields.io/badge/Backend-None%20(Static)-FFE047?style=for-the-badge&labelColor=18181B)](#arsitektur)

---

## Tampilan

### Halaman Utama (Hero & Dropzone)
![Tampilan Hero KecilkanFile](docs/screenshots/hero.png)

### Mode Kompresi & FAQ
![Mode Kompresi dan FAQ KecilkanFile](docs/screenshots/modes-faq.png)

---

## Fitur Utama

- **100% Client-Side & Privat** — File tidak pernah dikirim ke server mana pun. Semua proses kompres, pratinjau, dan arsip ZIP berjalan langsung di perangkat pengguna.
- **3 Mode Kompresi**:
  - **Otomatis** *(default)* — Sekali klik, ukuran menyusut dengan kualitas visual tetap seimbang.
  - **Kustom** — Cukup tentukan target ukuran per file (`MB`/`KB`), kualitas dioptimalkan otomatis di balik layar tanpa slider yang membingungkan.
  - **Lossless** — Kualitas gambar asli tetap utuh & metadata dibersihkan (penurunan ukuran biasanya lebih kecil).
- **Kompresi Cerdas per Format**:
  - **PDF**: Mengompres gambar tertanam *in-place* (teks tetap bisa diseleksi, hyperlink, font, dan vektor tetap utuh) + *garbage collection* objek yatim.
  - **Word & PPT (`.docx`, `.pptx`)**: Arsip dibuka sekali, media duplikat di-encode sekali, struktur dokumen tetap dapat diedit.
  - **Gambar (`JPG`, `PNG`, `WebP`)**: Diproses via `OffscreenCanvas` & Web Worker + pembersihan metadata EXIF.
- **Antrean, Pratinjau & Unduh ZIP** — Cek hasil sebelum unduh, nama hasil otomatis berakhiran `-compress`, dan dukungan batch hingga 20 file dalam sekali ZIP.
- **Dark Mode & Responsif** — Tema terang/gelap tersimpan otomatis, nyaman di desktop maupun mobile.

---

## Struktur Folder

```text
kecilkanfile/
├── index.html                  # Markup utama + SEO/Open Graph meta tags
├── README.md
├── vercel.json                 # Security headers & cache aset statis
├── robots.txt
├── sitemap.xml
├── .gitignore
├── docs/
│   └── screenshots/
│       ├── hero.png            # Screenshot landing page & dropzone
│       └── modes-faq.png       # Screenshot mode kompresi & FAQ
└── assets/
    ├── favicon.svg             # Favicon ikon Neo-Tactile
    ├── css/
    │   └── style.css           # Styling tema terang/gelap & animasi
    ├── img/
    │   ├── pantai.jpg          # Gambar sampel playground (lazy-loaded)
    │   └── perpus.jpg          # Gambar sampel playground (lazy-loaded)
    ├── js/
    │   ├── bootstrap.js        # Inisialisasi tema & splash sebelum render
    │   └── app.js              # Logika UI, validasi, & mesin kompresi
    ├── jszip.min.js            # Lazy-loaded: arsip ZIP, DOCX, PPTX
    ├── pdf-lib.min.js          # Lazy-loaded: manipulasi PDF in-place
    ├── pdf.min.js              # Lazy-loaded: render & pratinjau PDF
    └── pdf.worker.min.js       # Web Worker untuk pdf.js
```

---

## Arsitektur

Aplikasi ini sepenuhnya statis (**HTML, CSS, dan Vanilla JavaScript** tanpa framework & tanpa backend):

- **Pustaka lokal (lazy-loaded)**: `pdf.js`, `pdf-lib`, dan `JSZip` disimpan di `assets/` dan baru dimuat saat format terkait dibutuhkan.
- **Gambar playground terpisah**: disimpan sebagai `.jpg` di `assets/img/` dengan `loading="lazy"` (bukan base64 di dalam JS).
- **Satu-satunya request eksternal**: Google Fonts (`Plus Jakarta Sans`).
- **Deploy**: GitHub → Vercel (otomatis terhubung ke [kecilkanfile.vercel.app](https://kecilkanfile.vercel.app)).

---

## Keamanan & Privasi

- **Validasi *magic bytes*** (memeriksa isi header file `%PDF-`, JPEG, PNG, WebP, dan ZIP — bukan sekadar ekstensi nama file).
- **Batas keamanan anti-hang & anti-ZIP-bomb**: maks. `200 MB`/file, `20` file/batch, `500` halaman PDF, `3.000` entri ZIP, `600 MB` hasil ekstrak, `500` media, dan `60 MP` gambar.
- **Pembersihan memori**: `URL.revokeObjectURL()` dipanggil saat file dihapus atau pratinjau ditutup.
- **Sanitasi HTML**: Nama file dan label di-escape sebelum dirender.
- **HTTP security headers**: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, dan `Permissions-Policy` melalui `vercel.json`.

---

## Menjalankan Secara Lokal

Tidak perlu `npm install` atau proses build. Cukup jalankan server statis sederhana:

```bash
git clone https://github.com/msopianm12/kecilkanfile.git
cd kecilkanfile

# Pilih salah satu:
python3 -m http.server 8000
# atau
npx serve .
```

Lalu buka `http://localhost:8000` di browser. *(Catatan: jalankan lewat HTTP server, jangan buka `index.html` langsung via `file://`, supaya Web Worker PDF dapat dimuat dengan benar.)*

---

## Kontribusi & Kontak

Dibangun oleh **Muhamad Sopian Maulana (Muso)** — [Muso.Id](https://kecilkanfile.vercel.app).

Menemukan bug atau punya ide fitur? Silakan buka [Issue](https://github.com/msopianm12/kecilkanfile/issues) di repositori ini.
