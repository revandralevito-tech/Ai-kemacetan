// Pemindai gambar CCTV: deteksi kendaraan langsung di browser dengan model YOLOv8 hasil training.
// Model ONNX dimuat dari model/kendaraan_model.js (dibuat oleh training/06_ekspor_web.py)
// dan dijalankan dengan onnxruntime-web, sehingga tidak butuh server Python.
(() => {
  if (typeof document === 'undefined') return;

  const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/';
  // Sama dengan training/04_hitung_kendaraan.py
  const EMP = { mobil: 1.0, bus: 1.3, truk: 1.3, motor: 0.5 };
  const PEMETAAN = { car: 'mobil', motorcycle: 'motor', bus: 'bus', truck: 'truk' };
  const URUTAN = ['motor', 'mobil', 'bus', 'truk'];
  const WARNA = { motor: '#1c7ed6', mobil: '#e8590c', bus: '#9c36b5', truk: '#c62d35' };
  const IOU = 0.7;      // ambang NMS, sama dengan default ultralytics
  const MAKS = 300;

  let sesi = null;
  let terakhir = null;  // { gambar, keluaran, lb, ms }: disimpan supaya geser ambang tidak perlu deteksi ulang

  function muatScript(src, pesan) {
    return new Promise((ok, gagal) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => gagal(new Error(pesan));
      document.head.appendChild(s);
    });
  }

  function muatModel() {
    if (!sesi) {
      sesi = (async () => {
        if (typeof ort === 'undefined')
          await muatScript(ORT + 'ort.min.js', 'onnxruntime-web gagal dimuat. Pemindai butuh koneksi internet.');
        if (!window.MODEL_KENDARAAN)
          await muatScript('model/kendaraan_model.js', 'File model/kendaraan_model.js belum ada. Jalankan: python training/06_ekspor_web.py');
        ort.env.wasm.wasmPaths = ORT;
        ort.env.wasm.numThreads = 1;  // multi-thread butuh header COOP/COEP yang tidak ada di file://
        const teks = atob(window.MODEL_KENDARAAN.onnx);
        const biner = new Uint8Array(teks.length);
        for (let i = 0; i < teks.length; i++) biner[i] = teks.charCodeAt(i);
        return ort.InferenceSession.create(biner, { executionProviders: ['wasm'] });
      })();
      sesi.catch(() => { sesi = null; });
    }
    return sesi;
  }

  // Letterbox seperti ultralytics: skala tanpa mengubah rasio, sisa diisi abu-abu 114.
  function letterbox(gambar, n) {
    const w = gambar.naturalWidth || gambar.width, h = gambar.naturalHeight || gambar.height;
    const r = Math.min(n / w, n / h);
    const nw = Math.round(w * r), nh = Math.round(h * r);
    const px = Math.round((n - nw) / 2 - 0.1), py = Math.round((n - nh) / 2 - 0.1);
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d');
    g.fillStyle = 'rgb(114,114,114)';
    g.fillRect(0, 0, n, n);
    g.drawImage(gambar, px, py, nw, nh);
    const piksel = g.getImageData(0, 0, n, n).data;
    const luas = n * n, data = new Float32Array(3 * luas);
    for (let i = 0; i < luas; i++) {
      data[i] = piksel[i * 4] / 255;
      data[luas + i] = piksel[i * 4 + 1] / 255;
      data[2 * luas + i] = piksel[i * 4 + 2] / 255;
    }
    return { tensor: new ort.Tensor('float32', data, [1, 3, n, n]), r, px, py, w, h };
  }

  function iou(a, b) {
    const iw = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
    const ih = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
    const irisan = iw * ih;
    return irisan / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - irisan);
  }

  // Keluaran YOLOv8: [1, 4 + jumlah kelas, 8400], tiap kolom = cx, cy, w, h, skor per kelas.
  function saring(keluaran, lb, ambang) {
    const [, baris, n] = keluaran.dims;
    const d = keluaran.data, nama = window.MODEL_KENDARAAN.kelas;
    const kandidat = [];
    for (let i = 0; i < n; i++) {
      let c = 0, skor = d[4 * n + i];
      for (let k = 1; k < baris - 4; k++) {
        const s = d[(4 + k) * n + i];
        if (s > skor) { skor = s; c = k; }
      }
      const kelas = PEMETAAN[nama[c]] || nama[c];
      if (skor < ambang || !(kelas in EMP)) continue;
      const cx = d[i], cy = d[n + i], bw = d[2 * n + i], bh = d[3 * n + i];
      kandidat.push({
        kelas, skor,
        x1: Math.max(0, (cx - bw / 2 - lb.px) / lb.r), y1: Math.max(0, (cy - bh / 2 - lb.py) / lb.r),
        x2: Math.min(lb.w, (cx + bw / 2 - lb.px) / lb.r), y2: Math.min(lb.h, (cy + bh / 2 - lb.py) / lb.r),
      });
    }
    kandidat.sort((a, b) => b.skor - a.skor);
    const terpilih = [];
    for (const k of kandidat) {
      if (terpilih.length >= MAKS) break;
      if (terpilih.every((t) => t.kelas !== k.kelas || iou(t, k) < IOU)) terpilih.push(k);
    }
    return terpilih;
  }

  function hitungJumlah(deteksi) {
    const jumlah = Object.fromEntries(URUTAN.map((k) => [k, 0]));
    for (const k of deteksi) jumlah[k.kelas]++;
    const smp = URUTAN.reduce((s, k) => s + jumlah[k] * EMP[k], 0);
    return { jumlah, total: deteksi.length, smp };
  }

  async function deteksi(gambar, ambang = 0.25) {
    const s = await muatModel();
    const lb = letterbox(gambar, window.MODEL_KENDARAAN.ukuran);
    const t0 = performance.now();
    const out = await s.run({ [s.inputNames[0]]: lb.tensor });
    return { gambar, keluaran: out[s.outputNames[0]], lb, ms: performance.now() - t0, ambang };
  }

  function gambarKotak(kanvas, gambar, lb, daftar) {
    kanvas.width = lb.w;
    kanvas.height = lb.h;
    const g = kanvas.getContext('2d');
    g.drawImage(gambar, 0, 0);
    const tebal = Math.max(2, Math.round(Math.max(lb.w, lb.h) / 400));
    const tinggi = tebal * 8;
    g.font = `600 ${tebal * 6}px system-ui, sans-serif`;
    g.textBaseline = 'middle';
    for (const k of daftar) {
      g.strokeStyle = g.fillStyle = WARNA[k.kelas];
      g.lineWidth = tebal;
      g.strokeRect(k.x1, k.y1, k.x2 - k.x1, k.y2 - k.y1);
      const label = `${k.kelas} ${fmt(k.skor)}`;
      const ly = k.y1 >= tinggi ? k.y1 - tinggi : k.y1;
      g.fillRect(k.x1 - tebal / 2, ly, g.measureText(label).width + tebal * 3, tinggi);
      g.fillStyle = '#fff';
      g.fillText(label, k.x1 + tebal, ly + tinggi / 2);
    }
  }

  function tampilkan() {
    const ambang = Number($('#ambang').value);
    $('#ambangNilai').textContent = fmt(ambang);
    if (!terakhir) return;
    const daftar = saring(terakhir.keluaran, terakhir.lb, ambang);
    gambarKotak($('#kanvasPindai'), terakhir.gambar, terakhir.lb, daftar);
    const { jumlah, total, smp } = hitungJumlah(daftar);
    $('#hitungPindai').innerHTML = URUTAN.map((k) => `<div class="hitung" style="--w:${WARNA[k]}">
        <span class="hitung-angka">${jumlah[k]}</span><span class="hitung-label"><i></i>${k}</span></div>`).join('')
      + `<div class="hitung total"><span class="hitung-angka">${total}</span>
        <span class="hitung-label">total kendaraan · setara ${fmt(smp, 1)} mobil</span></div>`;
    $('#pindaiHasil').hidden = false;
    $('#pemindai').classList.add('ada-hasil');
    $('#pindaiInfo').textContent = total
      ? `Ditemukan ${total} kendaraan. Ganti foto kapan saja.`
      : 'Tidak ada kendaraan yang terdeteksi. Coba turunkan keyakinan minimum di pengaturan lanjutan.';
  }

  async function pindai(berkas) {
    if (!berkas || !berkas.type.startsWith('image/')) {
      $('#pindaiInfo').textContent = 'Pilih file gambar (JPG atau PNG).';
      return;
    }
    if (window.bukaTab) window.bukaTab('scan');
    $('#pemindai').classList.add('memuat');
    $('#pindaiInfo').textContent = sesi ? 'Mencari kendaraan...' : 'Menyiapkan pendeteksi (pertama kali butuh beberapa detik)...';
    try {
      const gambar = await createImageBitmap(berkas);
      terakhir = await deteksi(gambar);
      tampilkan();
    } catch (e) {
      $('#pindaiInfo').textContent = `Gagal: ${e.message}`;
    }
    $('#pemindai').classList.remove('memuat');
  }

  // Untuk pengujian dari konsol: await Pemindai.uji(gambar, 0.25)
  window.Pemindai = {
    async uji(gambar, ambang = 0.25) {
      const r = await deteksi(gambar, ambang);
      const daftar = saring(r.keluaran, r.lb, ambang);
      return { ...hitungJumlah(daftar), daftar, ms: r.ms };
    },
  };

  document.addEventListener('DOMContentLoaded', () => {
    $('#fileGambar').addEventListener('change', (e) => { pindai(e.target.files[0]); e.target.value = ''; });
    $('#ambang').addEventListener('input', tampilkan);
    const panel = $('#pemindai');
    panel.addEventListener('dragover', (e) => { e.preventDefault(); panel.classList.add('seret'); });
    panel.addEventListener('dragleave', () => panel.classList.remove('seret'));
    panel.addEventListener('drop', (e) => {
      e.preventDefault();
      panel.classList.remove('seret');
      pindai(e.dataTransfer.files[0]);
    });
    // Tempel tangkapan layar CCTV langsung dengan Ctrl+V
    document.addEventListener('paste', (e) => {
      const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
      if (item) pindai(item.getAsFile());
    });
  });
})();
