"""Mesin fuzzy Mamdani yang sama persis dengan script.js di aplikasi HTML.

Pakai dari terminal:
    python fuzzy_kemacetan.py 1800 12 2400
atau impor dari skrip lain:
    from fuzzy_kemacetan import inferensi
"""
import sys

MF = {
    "volume": {"rendah": (0, 0, 400, 1000), "sedang": (400, 1000, 1200, 2200), "tinggi": (1200, 2200, 3000, 3000)},
    "kecepatan": {"lambat": (0, 0, 10, 20), "sedang": (10, 20, 30, 40), "cepat": (30, 40, 80, 80)},
    "ds": {"rendah": (0, 0, 0.2, 0.4), "sedang": (0.2, 0.4, 0.4, 0.9), "tinggi": (0.4, 0.9, 1.5, 1.5)},
    "macet": {"rendah": (0, 0, 10, 34), "sedang": (34, 50, 50, 66), "tinggi": (66, 90, 100, 100)},
}

RULES = [
    ("R1", [("volume", "tinggi"), ("kecepatan", "lambat")], "tinggi", "Volume kendaraan tinggi dan kecepatan lambat"),
    ("R2", [("ds", "tinggi"), ("kecepatan", "lambat")], "tinggi", "Jalan jenuh (DS tinggi) dan kecepatan lambat"),
    ("R3", [("volume", "sedang"), ("kecepatan", "sedang")], "sedang", "Volume kendaraan sedang dan kecepatan sedang"),
    ("R4", [("ds", "sedang"), ("kecepatan", "sedang")], "sedang", "Kejenuhan jalan sedang dan kecepatan sedang"),
    ("R5", [("volume", "rendah"), ("kecepatan", "cepat")], "rendah", "Volume kendaraan rendah dan kecepatan cepat"),
    # R6-R11 pelengkap agar semua kombinasi volume x kecepatan punya aturan.
    ("R6", [("volume", "rendah"), ("kecepatan", "lambat")], "sedang", "Kecepatan lambat walau volume rendah (hambatan samping)"),
    ("R7", [("volume", "sedang"), ("kecepatan", "lambat")], "tinggi", "Volume kendaraan sedang dan kecepatan lambat"),
    ("R8", [("volume", "rendah"), ("kecepatan", "sedang")], "rendah", "Volume kendaraan rendah dan kecepatan sedang"),
    ("R9", [("volume", "tinggi"), ("kecepatan", "sedang")], "sedang", "Volume kendaraan tinggi dan kecepatan sedang"),
    ("R10", [("volume", "sedang"), ("kecepatan", "cepat")], "rendah", "Volume kendaraan sedang dan kecepatan cepat"),
    ("R11", [("volume", "tinggi"), ("kecepatan", "cepat")], "sedang", "Volume kendaraan tinggi tetapi kecepatan cepat"),
]


def trap(x, p):
    a, b, c, d = p
    # Bahu kiri/kanan: nilai di luar rentang grafik tetap 1, bukan 0.
    if (a == b and x <= a) or (c == d and x >= d):
        return 1.0
    if x < a or x > d:
        return 0.0
    if b <= x <= c:
        return 1.0
    if x < b:
        return 1.0 if b == a else (x - a) / (b - a)
    return 1.0 if d == c else (d - x) / (d - c)


def kategori(skor):
    s = round(skor)
    if s <= 33:
        return "Lancar"
    if s <= 66:
        return "Padat"
    return "Macet"


def inferensi(volume, kecepatan, kapasitas):
    ds = round(volume / kapasitas, 2)
    nilai = {"volume": volume, "kecepatan": kecepatan, "ds": ds}
    mu = {v: {h: round(trap(nilai[v], p), 2) for h, p in MF[v].items()} for v in nilai}

    aturan = []
    for rid, syarat, then, sebab in RULES:
        alpha = min(mu[v][h] for v, h in syarat)
        aturan.append({"id": rid, "alpha": alpha, "then": then, "sebab": sebab})

    agregasi = {"rendah": 0.0, "sedang": 0.0, "tinggi": 0.0}
    for r in aturan:
        agregasi[r["then"]] = max(agregasi[r["then"]], r["alpha"])

    pembilang = penyebut = 0.0
    for i in range(1001):
        z = i / 10
        m = max(min(a, trap(z, MF["macet"][h])) for h, a in agregasi.items())
        pembilang += z * m
        penyebut += m

    if penyebut == 0:
        return {"ds": ds, "mu": mu, "aturan": aturan, "agregasi": agregasi, "skor": None, "kategori": None, "penyebab": None}
    skor = pembilang / penyebut
    terkuat = max(aturan, key=lambda r: r["alpha"])
    return {"ds": ds, "mu": mu, "aturan": aturan, "agregasi": agregasi,
            "skor": skor, "kategori": kategori(skor), "penyebab": terkuat["sebab"]}


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("Pakai: python fuzzy_kemacetan.py <volume smp/jam> <kecepatan km/jam> <kapasitas smp/jam>")
    v, s, c = map(float, sys.argv[1:])
    h = inferensi(v, s, c)
    print(f"DS = {h['ds']}")
    for var, d in h["mu"].items():
        print(f"  {var}: " + ", ".join(f"{k}={val}" for k, val in d.items()))
    for r in h["aturan"]:
        print(f"  {r['id']}: alpha={r['alpha']} -> Macet {r['then'].upper()}")
    if h["skor"] is None:
        print("Tidak ada aturan yang aktif untuk input ini.")
    else:
        print(f"Skor = {h['skor']:.1f} -> {h['kategori'].upper()} ({h['penyebab']})")