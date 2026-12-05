"""Langkah 1: unduh dataset kendaraan dari Roboflow Universe dalam format YOLOv8.

Butuh API key Roboflow (gratis): roboflow.com -> Settings -> API Keys.
    export ROBOFLOW_API_KEY=xxxxx          (Windows: set ROBOFLOW_API_KEY=xxxxx)
    python 01_unduh_dataset.py

Kalau tidak mau pakai API key: buka halaman dataset, klik "Download Dataset",
pilih format "YOLOv8", lalu ekstrak zip-nya ke data/raw/<nama_dataset>/.
"""
import os
import sys
from pathlib import Path

# (workspace, project, versi) dari URL universe.roboflow.com/<workspace>/<project>.
# Cek nomor versi terbaru di halaman dataset, lalu ubah kalau berbeda.
DATASETS = [
    ("kadek-riyan", "dataaset_kendaraan", 1),
    ("elfdoc", "cctv-kendaraan", 1),
]

RAW = Path(__file__).parent / "data" / "raw"


def main():
    key = os.environ.get("ROBOFLOW_API_KEY")
    if not key:
        sys.exit("ROBOFLOW_API_KEY belum diisi. Lihat petunjuk di bagian atas file ini.")
    from roboflow import Roboflow

    rf = Roboflow(api_key=key)
    RAW.mkdir(parents=True, exist_ok=True)
    for workspace, project, versi in DATASETS:
        tujuan = RAW / project
        if tujuan.exists():
            print(f"[lewati] {tujuan} sudah ada")
            continue
        print(f"[unduh] {workspace}/{project} versi {versi}")
        rf.workspace(workspace).project(project).version(versi).download("yolov8", location=str(tujuan))
    print("Selesai. Lanjut: python 02_gabung_dataset.py")


if __name__ == "__main__":
    main()
