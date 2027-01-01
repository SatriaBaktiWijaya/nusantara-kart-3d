# 🏁 Nusantara Kart 3D

Game balapan arcade 3D bertema Indonesia bergaya Mario Kart yang dibangun dengan **React Three Fiber (R3F)**, **Three.js**, **Drei**, **Postprocessing**, **Zustand**, dan **Web Audio API**.

## 🚗 Kendaraan Ikonik Indonesia
1. **Bajaj Oranye** — Roda 3 legendaris Jakarta, super lincah & belok tajam.
2. **Yamaha RX-King "Raja Jalanan"** — Motor 2-tak ikonik dengan akselerasi & top speed tinggi.
3. **Angkot Ngebut** — Mikrolet biru-kuning stabil lengkap dengan papan trayek.
4. **Kijang Kotak 90-an** — Mobil keluarga klasik sejuta umat, seimbang di segala medan.
5. **Vespa Klasik PX** — Skuter retro jagoan *drift* & *mini-turbo*.
6. **Truk Oleng Canter** — Truk Pantura bertenaga besar dengan klakson telolet.

## 🗺️ 3 Sirkuit Nusantara
- **Sirkuit Gapura Nusantara** — Jalanan kota dengan Gapura 17 Agustus, Warung Pecel Lele, umbul-umbul, dan jembatan layang.
- **Pantai Dewata Bali** — Pesisir tropis dengan Candi Bentar, pohon kelapa, bale bengong, dan laut biru beranimasi.
- **Puncak Kebun Teh** — Lintasan pegunungan berkelok di tengah hamparan kebun teh hijau berkabut.

## ✨ Fitur Utama
- **3 Mode Kamera (`C`)**:
  - **TPP (Third-Person Chase Cam)** dengan *drift look-ahead* & efek FOV boost.
  - **FPP (First-Person Cockpit Cam)** dengan interior 3D khusus per kendaraan (setir/stang berputar, jarum spidometer hidup, *banking roll* saat belok).
  - **Hood / Kap Mesin Cam** untuk sensasi kecepatan rendah.
- **Dinamika Berkendara & Fisika Arcade**:
  - **Weight Transfer** (*nose-dive* saat rem, *squat* saat akselerasi/boost, *body roll* keluar pada mobil/truk & *lean* ke dalam pada RX-King/Vespa).
  - **Tire Slip & Counter-Steer**: *slip angle* lebih licin saat hujan, asap/cipratan ban belakang, serta *counter-steer* fisik + visual roda depan saat *drift*.
  - **3-Tier Drift Mini-Turbo**: Tekan `Space` / `Shift` sambil berbelok untuk mengumpulkan percikan **Biru → Oranye → Ungu**, lalu lepaskan untuk semburan turbo!
- **Visual, Shader & Cuaca Dinamis (`G`)**:
  - **Sesi Cuaca (`Cerah` / `Senja` / `Hujan Basah`)**: Hujan 3D (`InstancedMesh`), jalanan basah, dan **Planar Reflection (`MeshReflectorMaterial`)** aktif khusus pada sesi hujan.
  - **Tekstur PBR Prosedural**: *Worn Asphalt* (kering & basah), *Weathered Brick*, *Tropical Dirt*, *Bali Carved Stone*, dan *Wood Planks* lengkap dengan `bumpMap` & `roughnessMap`.
  - **Geometri Detail & Clear Coat**: Geometri *beveled/extruded* pada seluruh 6 kendaraan dengan lapisan cat **Clear Coat** (`MeshPhysicalMaterial`).
  - **Custom GLSL Shaders & Post-Processing**: **Atmospheric Scattering** (*Rayleigh + Mie*), **GPU Particles**, **Speed Motion Blur**, **Volumetric Fog**, **Volumetric Light** (*sun shafts* & sorot lampu), **Emissive Bloom**, dan **Color Grading** (`ACES_FILMIC`).
- **Power-Up Khas Indonesia (`E` / `F` / `Enter`)**:
  - ☕ **Kopi Tubruk Turbo** — Semburan nitro instan.
  - 🍌 **Kulit Pisang Goreng** — Jebakan licin di belakang kendaraan.
  - 📯 **Klakson Telolet Basuri** — Gelombang kejut melumpuhkan lawan di sekitar.
  - 🧨 **Petasan Banting** — Proyektil pengejar lawan di depan.
  - 🧪 **Jamu Kuat Super** — Kebal + *boost* selama 6 detik.
- **Pencahayaan & Post-Processing**: Bayangan matahari dinamis mengikuti pemain, langit prosedural, *Bloom* & *Vignette* dengan opsi kualitas grafis.
- **Procedural Web Audio Synthesizer**: Suara mesin berbeda tiap kendaraan (2-tak RX-King vs diesel Truk Oleng), melodi Klakson Telolet Basuri, dan BGM gamelan pentatonik chiptune.

## 🎮 Kontrol
| Tombol | Aksi |
| --- | --- |
| `W / A / S / D` atau `Panah` | Gas, Rem/Mundur, Belok |
| `Space` atau `Shift` | Lompat & *Drift* (tahan untuk Mini-Turbo) |
| `E` / `F` / `Enter` | Gunakan *Power-Up* |
| `C` | Ganti Kamera (TPP / FPP / Kap Mesin) |
| `B` / `V` | Lihat ke Belakang |
| `R` | Reset ke Tengah Lintasan |
| `P` / `Esc` | Jeda (*Pause*) |
| `M` | Bisu / Nyalakan Audio |

## 🚀 Menjalankan Secara Lokal
```bash
npm install
npm run dev
```

## 🏗️ Build Produksi
```bash
npm run build
```
