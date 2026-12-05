# Dataset CCTV untuk Proyek Kemacetan (Kopdess)

Aplikasi HTML ini bekerja pada tahap setelah persepsi: inputnya Volume (smp/jam), Kecepatan (km/jam), dan Kapasitas jalan.
Angka-angka itu nantinya dihasilkan oleh tahap persepsi (YOLO + ByteTrack) dari video CCTV. Berikut sumber yang bisa dipakai.

## 1. Sumber video CCTV Yogyakarta (untuk diambil rekamannya)

| Sumber | Isi | Catatan |
|---|---|---|
| [CCTV publik Kota Yogyakarta](https://cctv.jogjakota.go.id/) | Portal siaran langsung CCTV Pemkot | Bukan dataset berlabel; perlu direkam sendiri |
| [YouTube CCTV Pemkot Yogyakarta](https://www.youtube.com/@CCTVPemkotYogyakarta/streams) | Siaran langsung persimpangan Kota Yogyakarta | Mudah direkam untuk jam 16.00 sampai 19.00 |
| [CCTV Pemda DIY (mam.jogjaprov.go.id)](https://mam.jogjaprov.go.id/cctvs/b8d59078-0daf-4f3b-99a2-4f806262b787) | Kamera milik Pemda DIY | Tautan dari artikel Bisnis.com |
| [Open Data Kota Yogyakarta: jumlah kamera CCTV publik 2025](https://dataset.jogjakota.go.id/dataset/cf976a28-be29-4b2f-b7de-07a005fdf653/resource/c494aa97-f148-4398-852c-d50f806cb052) | 182 kamera, 97 di persimpangan/ruas jalan (XLSX/CSV) | Hanya jumlah per kategori, tanpa video atau volume |

## 2. Dataset berlabel untuk melatih deteksi kendaraan (YOLO)

| Dataset | Ukuran & kelas | Lisensi | Kecocokan |
|---|---|---|---|
| [cctv kendaraan (Roboflow, elfdoc)](https://universe.roboflow.com/elfdoc/cctv-kendaraan) | 760 gambar; motor, mobil, truk, ambulance, pemadam | CC BY 4.0 | Label Bahasa Indonesia, ada kelas motor |
| [dataaset_kendaraan (Roboflow, kadek-riyan)](https://universe.roboflow.com/kadek-riyan/dataaset_kendaraan) | 605 gambar; bus, motor, mobil, truk | CC BY 4.0 | Kelas paling sesuai untuk menghitung smp |
| [InaTRC (Mendeley Data)](https://data.mendeley.com/datasets/kddgphck3b/1) | 3.250 gambar CCTV tol Indonesia; 5 golongan kendaraan, format YOLO | Lihat halaman | CCTV asli Indonesia, tetapi jalan tol (tanpa motor) |
| [UA-DETRAC](https://arxiv.org/abs/1511.04136) | Video CCTV lalu lintas dengan label deteksi dan tracking | Akademik | Cocok untuk menguji ByteTrack, tetapi lokasinya di Tiongkok |
| CCTV Jogja label otomatis (dibuat sendiri, `training/05_label_otomatis.py`) | 450 frame latih dari 10 kamera Pemkot (malam) + 60 frame uji dari kamera Simpang Terban; label dari `yolov8m` | Mengikuti sumber video | Kondisi CCTV Jogja asli, tetapi label belum diperiksa manusia |

Rekomendasi: latih YOLO dengan dataset Roboflow yang punya kelas motor, mobil, bus, truk, lalu fine-tune dengan frame CCTV Jogja.
Model yang hanya dilatih Roboflow mendapat mAP50 0,178 di kamera CCTV Jogja yang tidak ikut dilatih; setelah fine-tune
dengan label otomatis naik menjadi 0,546 (rincian di [training/README.md](training/README.md), bagian 4).
Hasil hitungan kendaraan dikonversi ke smp/jam (ekivalen mobil penumpang) sebelum dimasukkan ke aplikasi.

Catatan: belum ada dataset publik yang langsung berisi volume (smp/jam) per simpang ATCS Yogyakarta. Data seperti itu perlu diminta ke Dishub DIY
atau dihitung sendiri dari rekaman CCTV. Karena itu data di dashboard aplikasi adalah data simulasi, kecuali contoh Simpang Kentungan 17.30 dari laporan
dan hasil hitungan CCTV Malioboro 18.35 di `training/hasil_atcs.csv` (1020 smp/jam, 11,2 km/jam, skor 81,9 Macet).

Cara memasukkan dataset dan melatih YOLO dengan Python ada di [training/README.md](training/README.md).
