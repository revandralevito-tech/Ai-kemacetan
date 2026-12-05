# Panduan dataset dan training (Python)

Folder ini berisi tahap **persepsi** dari laporan: CCTV, lalu YOLO + ByteTrack, menghasilkan V, kecepatan, dan DS.
Hasilnya (`hasil_atcs.csv`) diimpor ke aplikasi HTML untuk dinilai dengan fuzzy Mamdani.

```
01_unduh_dataset.py   -> data/raw/            unduh dataset Roboflow (format YOLOv8)
02_gabung_dataset.py  -> data/gabungan/       satukan kelas jadi motor, mobil, bus, truk
03_train.py           -> models/kendaraan.pt  latih YOLOv8
04_hitung_kendaraan.py -> hasil_atcs.csv      hitung smp/jam dan kecepatan dari video CCTV
05_label_otomatis.py  -> data/raw/, data/uji/ label otomatis frame CCTV Jogja dengan yolov8m (untuk fine-tune)
06_ekspor_web.py      -> ../model/kendaraan_model.js  ekspor model ke ONNX untuk pemindai gambar di aplikasi HTML
fuzzy_kemacetan.py                            mesin fuzzy yang sama dengan aplikasi HTML
```

## 1. Persiapan

Butuh Python 3.9 atau lebih baru (sudah dicoba di 3.14).

```bash
cd training
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Cek mesin fuzzy dengan contoh dari laporan (harus keluar skor 77,8 MACET):

```bash
python fuzzy_kemacetan.py 1800 12 2400
```

Basis aturan berisi R1 sampai R5 dari laporan, ditambah R6 sampai R11 sebagai pelengkap supaya setiap kombinasi
volume dan kecepatan punya kesimpulan (sebelumnya ada input yang tidak mengaktifkan aturan apa pun). Aturan tambahan
tidak mengubah contoh trace laporan. Nilai di atas batas grafik (volume > 3000, kecepatan > 80, DS > 1,5) dihitung
sebagai anggota penuh himpunan tertinggi.

## 2. Memasukkan dataset

**Cara A, otomatis (API key Roboflow):**
1. Daftar gratis di roboflow.com, buka Settings, lalu API Keys, dan salin Private API Key.
2. Jalankan:
   ```bash
   export ROBOFLOW_API_KEY=isi_key_kamu        # Windows: set ROBOFLOW_API_KEY=isi_key_kamu
   python 01_unduh_dataset.py
   ```
   Kalau muncul error versi tidak ditemukan, buka halaman dataset dan ubah angka versi di `DATASETS`.

**Cara B, manual:**
1. Buka [dataaset_kendaraan](https://universe.roboflow.com/kadek-riyan/dataaset_kendaraan) dan [cctv kendaraan](https://universe.roboflow.com/elfdoc/cctv-kendaraan).
2. Klik **Download Dataset**, pilih format **YOLOv8**, unduh zip.
3. Ekstrak ke `data/raw/<nama_dataset>/` sehingga ada `data.yaml`, `train/`, `valid/`.

**Dataset sendiri dari CCTV Jogja (disarankan untuk akurasi):** ambil frame dari rekaman (langkah 4), unggah ke Roboflow,
beri label motor/mobil/bus/truk, unduh sebagai YOLOv8, lalu taruh di `data/raw/` juga.

**Cara C, label otomatis (tanpa melabeli manual):** `05_label_otomatis.py` merekam beberapa siaran CCTV, mengambil
1 frame tiap beberapa detik, dan melabelinya dengan `yolov8m.pt` sebagai "guru". Hasilnya masuk `data/raw/` dan ikut digabung.
Simpan satu kamera yang **tidak** dipakai training sebagai set uji di `data/uji/`, supaya akurasi di CCTV asli bisa diukur:

```bash
# set uji (kamera Simpang Terban V. Barat), tidak ikut digabung
python 05_label_otomatis.py --youtube heXWmGGHC9U --detik 120 --nama cctv_jogja_uji --folder data/uji --semua-test
# data latih dari kamera lain dan dari rekaman langkah 4
python 05_label_otomatis.py --youtube uvKSTjmFxG4 D_R5EpqQIpo yNrXqq-rQSY Ck45cxJAh-s 26VaIeuYr2c \
    BdPvBNLy5kc UTR-nG4SK7E UJY8kI0VmXk ghJg364QRkQ --detik 60 --interval 2
python 05_label_otomatis.py --video rekaman/malioboro_1835.mp4 --interval 5 --nama cctv_malioboro_otomatis
```

Label otomatis hanya sebaik model gurunya: kendaraan yang dilewatkan `yolov8m` ikut dianggap latar. Cek beberapa
gambar, dan perbaiki di Roboflow/CVAT kalau ingin dataset yang lebih bersih. Rekam juga siang hari supaya model tidak
hanya mengenal kondisi malam.

Lalu gabungkan semuanya:

```bash
python 02_gabung_dataset.py
```

Kelas dengan nama berbeda (misalnya `car`, `ambulance`, `pemadam`) dipetakan lewat `PEMETAAN` di skrip itu.
Kelas yang tidak dikenal dibuang dan namanya ditampilkan di terminal.

## 3. Training

```bash
python 03_train.py --epochs 50
```

Bobot terbaik disalin ke `models/kendaraan.pt` (model sebelumnya disimpan sebagai `models/kendaraan_sebelumnya.pt`),
dan nilai mAP50 dicetak di akhir, termasuk mAP50 di set uji CCTV kalau `data/uji/cctv_jogja_uji` ada.
Grafik loss dan contoh prediksi ada di `runs/<nama>/` (default `runs/kendaraan/`).

Untuk fine-tune model yang sudah ada dengan data CCTV Jogja (Cara C), lanjutkan dari bobot lama:

```bash
python 03_train.py --model models/kendaraan.pt --epochs 15 --nama kendaraan_jogja
```

Mulai dari bobot lama butuh epoch lebih sedikit dibanding melatih dari `yolov8n.pt`.
Model asli dari dataset Roboflow saja dicadangkan di `models/kendaraan_roboflow.pt`.
Kalau laptop tidak punya GPU NVIDIA, pakai `--model yolov8n.pt --epochs 30` atau jalankan di Google Colab:

```python
# Di Colab: Runtime > Change runtime type > T4 GPU, lalu unggah folder training (zip) dan:
!unzip -q training.zip && cd training && pip install -q -r requirements.txt
%cd training
!ROBOFLOW_API_KEY=isi_key_kamu python 01_unduh_dataset.py
!python 02_gabung_dataset.py
!python 03_train.py --epochs 50 --device 0
from google.colab import files; files.download('models/kendaraan.pt')
```

## 4. Rekam CCTV dan hitung kendaraan

Rekam siaran CCTV (misalnya dari YouTube CCTV Pemkot Yogyakarta) selama 10 sampai 15 menit di jam 16.00 sampai 19.00.
Daftar siaran: `yt-dlp --flat-playlist --print "%(id)s %(title)s" "https://www.youtube.com/@cctvpemkotyogyakarta/streams"`.
Kamera Pemkot hanya mencakup Kota Yogyakarta; Kentungan, Monjali, Jombor, dan Jalan Kaliurang (Sleman) tidak ada di sana.
Untuk lokasi `malioboro`, kamera **MARGO UTOMO - UTARA TETEG** (`JUI1Wx4E25Q`) sudah dicoba dan gambarnya jelas;
kamera **SIMPANG TUGU** berkabut di malam hari dan tidak layak dihitung.

Kalau `ffmpeg` belum terpasang, pakai versi portabel dari pip (`pip install imageio-ffmpeg`), lalu
`python -c "import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())"` untuk melihat lokasi programnya.
Siaran langsung YouTube hanya menyediakan format video saja, jadi pilih formatnya dengan `-f 232/231/best` (720p/480p):

```bash
mkdir -p rekaman
ffmpeg -i "$(yt-dlp -g -f 232/231/best 'https://www.youtube.com/watch?v=JUI1Wx4E25Q')" -t 900 -c copy rekaman/malioboro_1835.mp4
```

Lalu hitung:

```bash
python 04_hitung_kendaraan.py --video rekaman/malioboro_1835.mp4 --model yolov8m.pt --conf 0.25 \
    --lokasi malioboro --waktu 18:35 --garis 0.6 --meter-per-pixel 0.018 --maks-detik 600
```

**Pilihan model.** `yolov8m.pt` (COCO, diunduh otomatis oleh ultralytics) mendeteksi mobil dan motor di CCTV Jogja
dengan benar; nama kelasnya (`car`, `motorcycle`, `bus`, `truck`) dipetakan otomatis lewat `PEMETAAN` di skrip.
Tanpa GPU, `yolov8m.pt` butuh sekitar 8 menit proses per 1 menit video, jadi `--maks-detik 600` membatasi ke 10 menit pertama.
`yolov8n.pt` lebih cepat tetapi sering membaca pengendara motor sebagai `person` saja.

Model hasil fine-tune Cara C (`--model models/kendaraan.pt`) sekitar 5 kali lebih cepat dan hasilnya mendekati `yolov8m.pt`:

| Model | mAP50 set uji Terban | Malioboro 18.35 (10 menit) | Lama proses (CPU) |
|---|---|---|---|
| `models/kendaraan_roboflow.pt` (Roboflow saja) | 0,178 | sebagian besar motor terlewat | - |
| `yolov8m.pt` | (guru) | 1020 smp/jam, 11,2 km/jam, skor 81,9 Macet | 80 menit |
| `models/kendaraan.pt` (fine-tune 15 epoch) | 0,546 | 1102 smp/jam, 11,7 km/jam, skor 79,9 Macet | 16 menit |

mAP set uji dihitung terhadap label `yolov8m`, jadi mengukur kedekatan dengan guru, bukan dengan label manusia.
Untuk memastikan hitungan mana yang lebih tepat, hitung manual 1 sampai 2 menit rekaman dan bandingkan.

Parameter penting:
- `--garis`: posisi garis hitung (0 = atas layar, 1 = bawah). Pilih posisi yang dilewati semua kendaraan; pakai `--tampilkan` untuk melihatnya.
- `--meter-per-pixel`: kalibrasi kecepatan. Ukur benda yang panjangnya diketahui di video (misalnya marka jalan putus-putus),
  lalu bagi panjang meternya dengan panjang pikselnya. Kamera CCTV miring, jadi angka ini perkiraan; kalau ada data kecepatan dari ATCS, pakai `--kecepatan` saja.
  Untuk kamera Margo Utomo, 0,018 diperkirakan dari lebar jalur kanan (sekitar 600 piksel untuk 3 lajur x 3,5 m) di posisi garis hitung.
  Kecepatan hanya dihitung dari kendaraan yang melewati garis hitung, sehingga kendaraan parkir atau antre tidak ikut.
- `--kapasitas`: kapasitas jalan smp/jam. Default sama dengan aplikasi; ganti dengan data Dishub kalau ada.
- `--lokasi`: id lokasi aplikasi (`malioboro`, `amplaz`, `kentungan`, `monjali`, `jombor`, `kaliurang`) atau nama lokasi baru.

Volume dihitung sebagai jumlah kendaraan yang melewati garis dikali emp (mobil 1,0; bus dan truk 1,3; motor 0,5),
lalu dikonversi ke per jam. Nilai emp bisa diubah di `EMP`.
Setiap kali dijalankan, satu baris ditambahkan ke `hasil_atcs.csv`.

## 5. Masukkan hasil ke aplikasi HTML

Buka `index.html`, lalu di tab **Kondisi Jalan** klik **Impor CSV** dan pilih `hasil_atcs.csv`.
Setiap baris muncul sebagai kartu di bagian "Dari data CCTV kamu". Klik kartu untuk melihat detailnya, lalu
**Lihat perhitungan fuzzy** untuk trace lengkapnya (trace, grafik keanggotaan, dan basis aturan juga bisa
ditampilkan lewat saklar **Mode teknis** di bagian bawah halaman).
Coba dulu dengan `contoh_hasil_atcs.csv` kalau belum punya rekaman.

## 6. Pemindai gambar di aplikasi HTML

Tab **Scan Foto CCTV** di `index.html` mendeteksi kendaraan dari satu gambar langsung di browser
(onnxruntime-web, butuh internet untuk memuat pustakanya). Modelnya diambil dari `model/kendaraan_model.js`;
setiap kali `models/kendaraan.pt` dilatih ulang, perbarui file itu dengan:

```bash
python 06_ekspor_web.py
```

Pilih gambar, seret ke panel, atau tempel tangkapan layar dengan Ctrl+V. Hasilnya berupa kotak deteksi, jumlah per
kelas, dan smp di dalam gambar. Satu gambar tidak bisa memberi volume per jam atau kecepatan; untuk itu tetap pakai langkah 4.
