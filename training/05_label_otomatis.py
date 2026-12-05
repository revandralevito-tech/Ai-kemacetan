"""Langkah tambahan: buat dataset CCTV Jogja berlabel otomatis (pseudo-label) untuk fine-tune.

Model besar yang sudah akurat (yolov8m.pt, COCO) dipakai sebagai "guru" untuk melabeli frame
dari rekaman CCTV, lalu hasilnya disimpan dalam format YOLOv8 di data/raw/<nama>/ sehingga
ikut digabung oleh 02_gabung_dataset.py. Label otomatis tidak sebaik label manual; periksa
contohnya di Roboflow atau CVAT kalau ingin dataset yang lebih bersih.

Contoh:
    python 05_label_otomatis.py --youtube JUI1Wx4E25Q uvKSTjmFxG4 --detik 60
    python 05_label_otomatis.py --video rekaman/malioboro_1835.mp4 --interval 3
    python 05_label_otomatis.py --youtube heXWmGGHC9U --nama cctv_jogja_uji --folder data/uji --semua-test
"""
import argparse
import subprocess
import sys
from pathlib import Path

from importlib import import_module

hapus_folder = import_module("02_gabung_dataset").hapus_folder

AKAR = Path(__file__).parent
KELAS = ["motor", "mobil", "bus", "truk"]
# kelas COCO -> kelas dataset
PEMETAAN = {"motorcycle": "motor", "car": "mobil", "bus": "bus", "truck": "truk"}


def rekam_youtube(vid, detik, folder):
    """Rekam `detik` detik siaran langsung YouTube ke file mp4 (video saja)."""
    import imageio_ffmpeg

    keluar = folder / f"{vid}.mp4"
    if keluar.exists():
        return keluar
    url = subprocess.run([sys.executable, "-m", "yt_dlp", "-q", "--no-warnings", "-g", "-f", "232/231/best",
                          f"https://www.youtube.com/watch?v={vid}"],
                         capture_output=True, text=True).stdout.strip()
    if not url:
        print(f"[lewati] {vid}: siaran tidak bisa dibuka")
        return None
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-i", url,
                    "-t", str(detik), "-c", "copy", str(keluar)])
    return keluar if keluar.exists() else None


def ambil_frame(video, interval):
    import cv2

    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    langkah = max(1, round(fps * interval))
    i = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if i % langkah == 0:
            yield i, frame
        i += 1
    cap.release()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--youtube", nargs="*", default=[], help="id siaran YouTube yang direkam dulu")
    ap.add_argument("--video", nargs="*", default=[], help="file video yang sudah ada")
    ap.add_argument("--detik", type=int, default=60, help="durasi rekaman per siaran YouTube")
    ap.add_argument("--interval", type=float, default=2.0, help="ambil 1 frame tiap N detik")
    ap.add_argument("--guru", default="yolov8m.pt", help="model pelabel")
    ap.add_argument("--conf", type=float, default=0.25,
                    help="ambang keyakinan label; terlalu tinggi membuat kendaraan yang terlewat dianggap latar")
    ap.add_argument("--nama", default="cctv_jogja_otomatis", help="nama folder di data/raw")
    ap.add_argument("--folder", default=str(AKAR / "data" / "raw"),
                    help="folder induk dataset; pakai data/uji untuk set uji agar tidak ikut digabung")
    ap.add_argument("--valid-tiap", type=int, default=5, help="1 dari N frame masuk valid/")
    ap.add_argument("--semua-test", action="store_true", help="simpan semua frame ke test/ (untuk evaluasi)")
    a = ap.parse_args()

    import cv2
    import yaml
    from ultralytics import YOLO

    klip = AKAR / "rekaman" / "klip"
    klip.mkdir(parents=True, exist_ok=True)
    video = [Path(v) for v in a.video] + [p for p in (rekam_youtube(v, a.detik, klip) for v in a.youtube) if p]
    if not video:
        raise SystemExit("Tidak ada video untuk dilabeli.")

    out = Path(a.folder) / a.nama
    if out.exists():
        hapus_folder(out)
    guru = YOLO(a.guru)
    id_coco = [k for k, n in guru.names.items() if n in PEMETAAN]
    jumlah = {"train": 0, "valid": 0, "test": 0}
    kotak_total = {k: 0 for k in KELAS}

    for v in video:
        n_frame = 0
        for idx, frame in ambil_frame(v, a.interval):
            h, w = frame.shape[:2]
            r = guru.predict(frame, conf=a.conf, classes=id_coco, verbose=False)[0]
            baris = []
            for (cx, cy, bw, bh), c in zip(r.boxes.xywh.tolist(), r.boxes.cls.int().tolist()):
                kelas = PEMETAAN[guru.names[c]]
                kotak_total[kelas] += 1
                baris.append(f"{KELAS.index(kelas)} {cx / w:.6f} {cy / h:.6f} {bw / w:.6f} {bh / h:.6f}")
            if a.semua_test:
                split = "test"
            else:
                split = "valid" if n_frame % a.valid_tiap == a.valid_tiap - 1 else "train"
            (out / split / "images").mkdir(parents=True, exist_ok=True)
            (out / split / "labels").mkdir(parents=True, exist_ok=True)
            nama = f"{v.stem}_{idx:06d}"
            cv2.imwrite(str(out / split / "images" / f"{nama}.jpg"), frame)
            (out / split / "labels" / f"{nama}.txt").write_text("\n".join(baris) + ("\n" if baris else ""))
            jumlah[split] += 1
            n_frame += 1
        print(f"[label] {v.name}: {n_frame} frame")

    data_yaml = {"path": str(out.resolve()), "names": KELAS, "nc": len(KELAS),
                 "train": "test/images" if a.semua_test else "train/images",
                 "val": "test/images" if a.semua_test else "valid/images", "test": "test/images"}
    (out / "data.yaml").write_text(yaml.safe_dump(data_yaml, sort_keys=False))
    print(f"Selesai: {jumlah}, kotak per kelas: {kotak_total}. Dataset di {out}")
    print("Lanjut: python 02_gabung_dataset.py lalu python 03_train.py")


if __name__ == "__main__":
    main()
