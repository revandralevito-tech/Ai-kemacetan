"""Langkah 4: hitung volume (smp/jam) dan kecepatan dari video CCTV, lalu nilai kemacetannya.

Alur: YOLO (deteksi) -> ByteTrack (pelacakan) -> hitung kendaraan yang melewati garis
-> konversi ke smp/jam -> estimasi kecepatan -> fuzzy Mamdani -> simpan ke hasil_atcs.csv.

Contoh:
    python 04_hitung_kendaraan.py --video rekaman/kentungan_1730.mp4 --lokasi kentungan\
        --waktu 17:30 --garis 0.6 --meter-per-pixel 0.05

hasil_atcs.csv bisa diimpor ke aplikasi HTML lewat bagian "Impor hasil hitungan CCTV".
"""
import argparse
import csv
import math
from collections import defaultdict
from pathlib import Path

from fuzzy_kemacetan import inferensi

AKAR = Path(__file__).parent

# Ekivalen mobil penumpang (emp), nilai simpang tak bersinyal MKJI 1997.
EMP = {"mobil": 1.0, "bus": 1.3, "truk": 1.3, "motor": 0.5}

# Nama kelas model COCO (mis. yolov8n.pt) dipetakan ke kelas aplikasi;
PEMETAAN = {"car": "mobil", "motorcycle": "motor", "bus": "bus", "truck": "truk"}

# Kapasitas (smp/jam) sama dengan aplikasi HTML; ganti dengan data Dishub kalau ada.
KAPASITAS = {"malioboro": 1600, "amplaz": 3000, "kentungan": 2400,
             "monjali": 2800, "jombor": 2600, "kaliurang": 2200}


class PenghitungGaris:
    """Menghitung track yang memotong garis horizontal y = garis_y (dalam piksel)."""

    def __init__(self, garis_y):
        self.garis_y = garis_y
        self.y_terakhir = {}
        self.sudah = set()
        self.jumlah = defaultdict(int)

    def update(self, track_id, kelas, y):
        y_lama = self.y_terakhir.get(track_id)
        self.y_terakhir[track_id] = y
        if y_lama is None or track_id in self.sudah:
            return False
        if (y_lama - self.garis_y) * (y - self.garis_y) <= 0 and y_lama != y:
            self.sudah.add(track_id)
            self.jumlah[kelas] += 1
            return True
        return False


class PengukurKecepatan:
    """Kecepatan rata-rata dari perpindahan titik tengah tiap track."""

    def __init__(self, meter_per_pixel, min_detik=0.5):
        self.mpp = meter_per_pixel
        self.min_detik = min_detik
        self.awal = {}
        self.akhir = {}

    def update(self, track_id, t, x, y):
        self.awal.setdefault(track_id, (t, x, y))
        self.akhir[track_id] = (t, x, y)

    def rata_rata_kmh(self, hanya=None):
        """Median kecepatan; `hanya` membatasi ke track tertentu (mis. yang melewati garis),
        supaya kendaraan parkir atau antre tidak menarik median ke bawah."""
        hasil = []
        for tid, (t0, x0, y0) in self.awal.items():
            if hanya is not None and tid not in hanya:
                continue
            t1, x1, y1 = self.akhir[tid]
            if t1 - t0 >= self.min_detik:
                hasil.append(math.hypot(x1 - x0, y1 - y0) * self.mpp / (t1 - t0) * 3.6)
        if not hasil:
            return None
        hasil.sort()
        return hasil[len(hasil) // 2]  # median, tahan terhadap track yang meleset


def ke_smp_per_jam(jumlah, durasi_detik):
    smp = sum(EMP.get(k, 1.0) * n for k, n in jumlah.items())
    return smp * 3600 / durasi_detik


def simpan_csv(path, baris):
    baru = not path.exists()
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(baris))
        if baru:
            w.writeheader()
        w.writerow(baris)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True, help="file video rekaman CCTV")
    ap.add_argument("--model", default=str(AKAR / "models" / "kendaraan.pt"))
    ap.add_argument("--lokasi", required=True, help="id lokasi (mis. kentungan) atau nama lokasi baru")
    ap.add_argument("--waktu", required=True, help="jam pengamatan, mis. 17:30")
    ap.add_argument("--kapasitas", type=float, help="kapasitas smp/jam; default dari tabel KAPASITAS")
    ap.add_argument("--garis", type=float, default=0.6, help="posisi garis hitung, 0 (atas) sampai 1 (bawah)")
    ap.add_argument("--meter-per-pixel", type=float, help="kalibrasi jarak; tanpa ini isi --kecepatan manual")
    ap.add_argument("--kecepatan", type=float, help="kecepatan km/jam manual (mis. dari data ATCS)")
    ap.add_argument("--maks-detik", type=float, help="batasi durasi video yang diproses")
    ap.add_argument("--conf", type=float, default=0.35)
    ap.add_argument("--tampilkan", action="store_true", help="tampilkan jendela video saat diproses")
    ap.add_argument("--keluaran", default=str(AKAR / "hasil_atcs.csv"))
    a = ap.parse_args()

    kapasitas = a.kapasitas or KAPASITAS.get(a.lokasi)
    if not kapasitas:
        ap.error(f"Kapasitas untuk '{a.lokasi}' tidak diketahui; isi --kapasitas")
    if a.meter_per_pixel is None and a.kecepatan is None:
        ap.error("Isi --meter-per-pixel (untuk estimasi kecepatan) atau --kecepatan")

    import cv2
    from ultralytics import YOLO

    cap = cv2.VideoCapture(a.video)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    tinggi = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    cap.release()

    model = YOLO(a.model)
    hitung = PenghitungGaris(a.garis * tinggi)
    ukur = PengukurKecepatan(a.meter_per_pixel or 0)
    frame_ke = 0

    for hasil in model.track(source=a.video, stream=True, persist=True, tracker="bytetrack.yaml",
                             conf=a.conf, verbose=False):
        t = frame_ke / fps
        frame_ke += 1
        if a.maks_detik and t > a.maks_detik:
            break
        kotak = hasil.boxes
        if kotak is not None and kotak.id is not None:
            for (x1, y1, x2, y2), tid, cls in zip(kotak.xyxy.tolist(), kotak.id.int().tolist(), kotak.cls.int().tolist()):
                kelas = PEMETAAN.get(model.names[cls], model.names[cls])
                if kelas not in EMP:
                    continue
                cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
                hitung.update(tid, kelas, cy)
                ukur.update(tid, t, cx, cy)
        if a.tampilkan:
            img = hasil.plot()
            cv2.line(img, (0, int(hitung.garis_y)), (img.shape[1], int(hitung.garis_y)), (0, 0, 255), 2)
            cv2.putText(img, str(dict(hitung.jumlah)), (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)
            cv2.imshow("Hitung kendaraan", img)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break
    if a.tampilkan:
        cv2.destroyAllWindows()

    durasi = frame_ke / fps
    if durasi <= 0:
        raise SystemExit("Video kosong atau tidak terbaca.")
    volume = ke_smp_per_jam(hitung.jumlah, durasi)
    kecepatan = a.kecepatan if a.kecepatan is not None else ukur.rata_rata_kmh(hanya=hitung.sudah)
    if kecepatan is None:
        raise SystemExit("Kecepatan tidak bisa diestimasi (track terlalu pendek). Isi --kecepatan manual.")

    h = inferensi(volume, kecepatan, kapasitas)
    print(f"Durasi {durasi:.0f} detik, kendaraan melewati garis: {dict(hitung.jumlah)}")
    print(f"Volume = {volume:.0f} smp/jam, kecepatan = {kecepatan:.1f} km/jam, DS = {h['ds']}")
    if h["skor"] is None:
        print("Tidak ada aturan fuzzy yang aktif untuk kombinasi ini.")
    else:
        print(f"Skor = {h['skor']:.1f} -> {h['kategori'].upper()} ({h['penyebab']})")

    simpan_csv(Path(a.keluaran), {
        "lokasi": a.lokasi, "waktu": a.waktu, "volume": round(volume), "kecepatan": round(kecepatan, 1),
        "kapasitas": round(kapasitas), "skor": "" if h["skor"] is None else round(h["skor"], 1),
        "kategori": h["kategori"] or "",
    })
    print(f"Ditambahkan ke {a.keluaran}")


if __name__ == "__main__":
    main()
