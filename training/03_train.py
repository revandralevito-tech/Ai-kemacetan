"""Langkah 3: latih YOLOv8 untuk mendeteksi motor, mobil, bus, dan truk.

    python 03_train.py                    (default: yolov8n, 50 epoch)
    python 03_train.py --epochs 100 --model yolov8s.pt --batch 8
    python 03_train.py --model models/kendaraan.pt --epochs 15 --nama kendaraan_jogja   (fine-tune)

Tanpa GPU, training tetap jalan tetapi lambat. Google Colab (GPU T4 gratis) lebih cepat;
lihat README.md bagian Colab.
"""
import argparse
import shutil
from pathlib import Path

from ultralytics import YOLO

AKAR = Path(__file__).parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(AKAR / "data" / "gabungan" / "data.yaml"))
    ap.add_argument("--model", default="yolov8n.pt", help="bobot awal pretrained (yolov8n/s/m.pt)")
    ap.add_argument("--epochs", type=int, default=50)
    ap.add_argument("--imgsz", type=int, default=640)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--device", default=None, help="0 untuk GPU pertama, cpu untuk CPU; kosong = otomatis")
    ap.add_argument("--nama", default="kendaraan", help="nama folder hasil di runs/")
    ap.add_argument("--uji", default=str(AKAR / "data" / "uji" / "cctv_jogja_uji" / "data.yaml"),
                    help="set uji CCTV yang tidak ikut training (dibuat oleh 05_label_otomatis.py)")
    a = ap.parse_args()

    model = YOLO(a.model)
    model.train(data=a.data, epochs=a.epochs, imgsz=a.imgsz, batch=a.batch, device=a.device,
                project=str(AKAR / "runs"), name=a.nama, exist_ok=True, patience=15)

    best = AKAR / "runs" / a.nama / "weights" / "best.pt"
    metrik = YOLO(str(best)).val(data=a.data)
    print(f"mAP50 = {metrik.box.map50:.3f}, mAP50-95 = {metrik.box.map:.3f}")
    if Path(a.uji).exists():
        uji = YOLO(str(best)).val(data=a.uji, split="test")
        print(f"Set uji CCTV: mAP50 = {uji.box.map50:.3f}, mAP50-95 = {uji.box.map:.3f}")

    (AKAR / "models").mkdir(exist_ok=True)
    lama = AKAR / "models" / "kendaraan.pt"
    if lama.exists():
        shutil.copy2(lama, AKAR / "models" / "kendaraan_sebelumnya.pt")
    shutil.copy2(best, lama)
    print(f"Model tersimpan di {AKAR / 'models' / 'kendaraan.pt'}. Lanjut: python 04_hitung_kendaraan.py")


if __name__ == "__main__":
    main()
