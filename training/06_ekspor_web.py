"""Langkah 6: ekspor model ke ONNX untuk pemindai gambar di aplikasi HTML.

    python 06_ekspor_web.py                                (default: models/kendaraan.pt)
    python 06_ekspor_web.py --model models/kendaraan_roboflow.pt

Model ditulis sebagai base64 di ../model/kendaraan_model.js. Browser memblokir fetch file lokal
saat index.html dibuka langsung (file://), tetapi tetap mengizinkan <script>, jadi aplikasi
bisa dipakai tanpa server.
"""
import argparse
import base64
import json
from pathlib import Path

from ultralytics import YOLO

AKAR = Path(__file__).parent
KELUARAN = AKAR.parent / "model" / "kendaraan_model.js"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=str(AKAR / "models" / "kendaraan.pt"))
    ap.add_argument("--imgsz", type=int, default=640)
    a = ap.parse_args()

    model = YOLO(a.model)
    kelas = [model.names[i] for i in sorted(model.names)]
    onnx = Path(model.export(format="onnx", imgsz=a.imgsz, opset=12, simplify=True))

    KELUARAN.parent.mkdir(exist_ok=True)
    isi = base64.b64encode(onnx.read_bytes()).decode("ascii")
    KELUARAN.write_text(
        "// Dibuat oleh training/06_ekspor_web.py dari " + Path(a.model).name + ". Jangan diedit manual.\n"
        f"window.MODEL_KENDARAAN = {{ kelas: {json.dumps(kelas)}, ukuran: {a.imgsz}, onnx: \"{isi}\" }};\n",
        encoding="ascii")
    print(f"Kelas: {kelas}")
    print(f"Tersimpan di {KELUARAN} ({KELUARAN.stat().st_size / 1e6:.1f} MB). Buka index.html, tab Scan Foto CCTV.")


if __name__ == "__main__":
    main()
