"""Langkah 2: gabungkan beberapa dataset YOLO menjadi satu dengan 4 kelas yang sama.

Setiap dataset Roboflow punya nama kelas sendiri. Skrip ini memetakan semuanya ke
KELAS di bawah, membuang kelas yang tidak dipetakan, lalu menulis data/gabungan/data.yaml.
    python 02_gabung_dataset.py
"""
import os
import shutil
import stat
import time
from pathlib import Path

import yaml

KELAS = ["motor", "mobil", "bus", "truk"]

# nama kelas asli (huruf kecil) -> nama kelas gabungan. Kelas yang tidak ada di sini dibuang.
PEMETAAN = {
    "motor": "motor", "motorcycle": "motor", "sepeda motor": "motor",
    "mobil": "mobil", "car": "mobil", "ambulance": "mobil",
    "bus": "bus",
    "truk": "truk", "truck": "truk", "pemadam": "truk",
}

AKAR = Path(__file__).parent / "data"
RAW = AKAR / "raw"
OUT = AKAR / "gabungan"
SPLIT = {"train": "train", "valid": "val", "test": "test"}
EKSTENSI = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


def _buka_kunci(fungsi, path, _):
    # OneDrive menandai folder sebagai ReadOnly; Windows menolak menghapusnya sebelum atribut dicabut.
    os.chmod(path, stat.S_IWRITE)
    fungsi(path)


def hapus_folder(p):
    """rmtree yang tahan folder ReadOnly OneDrive dan kunci sesaat dari antivirus/sinkronisasi."""
    for _ in range(5):
        try:
            shutil.rmtree(p, onerror=_buka_kunci)
            return
        except PermissionError:
            time.sleep(2)
    shutil.rmtree(p, onerror=_buka_kunci)


def remap_label(teks, peta_id):
    """Ubah isi file label YOLO; baris dengan kelas yang tidak dipetakan dibuang."""
    hasil = []
    for baris in teks.splitlines():
        bagian = baris.split()
        if not bagian:
            continue
        lama = int(bagian[0])
        if lama in peta_id:
            hasil.append(" ".join([str(peta_id[lama])] + bagian[1:]))
    return "\n".join(hasil) + ("\n" if hasil else "")


def peta_kelas(names):
    if isinstance(names, dict):
        names = [names[k] for k in sorted(names)]
    peta = {}
    for i, n in enumerate(names):
        tujuan = PEMETAAN.get(str(n).strip().lower())
        if tujuan:
            peta[i] = KELAS.index(tujuan)
        else:
            print(f"    kelas '{n}' dibuang (tambahkan ke PEMETAAN kalau perlu)")
    return peta


def main():
    if not RAW.exists() or not any(RAW.iterdir()):
        raise SystemExit("Folder data/raw kosong. Jalankan 01_unduh_dataset.py dulu.")
    if OUT.exists():
        hapus_folder(OUT)
    jumlah = {s: 0 for s in SPLIT.values()}

    for ds in sorted(p for p in RAW.iterdir() if p.is_dir()):
        cfg = ds / "data.yaml"
        if not cfg.exists():
            print(f"[lewati] {ds.name}: tidak ada data.yaml")
            continue
        print(f"[proses] {ds.name}")
        peta = peta_kelas(yaml.safe_load(cfg.read_text())["names"])
        for asal, tujuan in SPLIT.items():
            folder_img = ds / asal / "images"
            if not folder_img.exists():
                continue
            (OUT / tujuan / "images").mkdir(parents=True, exist_ok=True)
            (OUT / tujuan / "labels").mkdir(parents=True, exist_ok=True)
            for img in folder_img.iterdir():
                if img.suffix.lower() not in EKSTENSI:
                    continue
                nama = f"{ds.name}__{img.name}"
                shutil.copy2(img, OUT / tujuan / "images" / nama)
                lbl = ds / asal / "labels" / (img.stem + ".txt")
                isi = remap_label(lbl.read_text(), peta) if lbl.exists() else ""
                (OUT / tujuan / "labels" / (Path(nama).stem + ".txt")).write_text(isi)
                jumlah[tujuan] += 1

    if not jumlah["val"]:
        raise SystemExit("Tidak ada data validasi (folder valid/). Cek struktur dataset.")
    data_yaml = {"path": str(OUT.resolve()), "train": "train/images", "val": "val/images",
                 "names": {i: n for i, n in enumerate(KELAS)}}
    if jumlah["test"]:
        data_yaml["test"] = "test/images"
    (OUT / "data.yaml").write_text(yaml.safe_dump(data_yaml, sort_keys=False, allow_unicode=True))
    print(f"Selesai: {jumlah}. File konfigurasi: {OUT / 'data.yaml'}")
    print("Lanjut: python 03_train.py")


if __name__ == "__main__":
    main()
