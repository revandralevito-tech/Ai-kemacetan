/* =========================================================
   Sistem Fuzzy Mamdani Penentu Tingkat Kemacetan (Kopdess)
   Alur: Input -> Pra-pemrosesan (DS) -> Fuzzifikasi ->
         Inferensi (MIN/MAX) -> Defuzzifikasi (centroid) -> Keputusan & Aksi
   ========================================================= */

// ---------- Fungsi keanggotaan (trapesium: a, b, c, d) ----------
// Batas dipilih agar contoh trace dokumen (Simpang Kentungan) menghasilkan
// derajat keanggotaan yang sama persis dengan Bagian 4 laporan.
const MF = {
  volume: {
    label: 'Volume (smp/jam)', min: 0, max: 3000,
    sets: {
      rendah: [0, 0, 400, 1000],
      sedang: [400, 1000, 1200, 2200],
      tinggi: [1200, 2200, 3000, 3000]
    }
  },
  kecepatan: {
    label: 'Kecepatan (km/jam)', min: 0, max: 80,
    sets: {
      lambat: [0, 0, 10, 20],
      sedang: [10, 20, 30, 40],
      cepat: [30, 40, 80, 80]
    }
  },
  ds: {
    label: 'Derajat Kejenuhan (DS)', min: 0, max: 1.5,
    sets: {
      rendah: [0, 0, 0.2, 0.4],
      sedang: [0.2, 0.4, 0.4, 0.9],
      tinggi: [0.4, 0.9, 1.5, 1.5]
    }
  },
  macet: {
    label: 'Tingkat Kemacetan (0-100)', min: 0, max: 100,
    sets: {
      rendah: [0, 0, 10, 34],
      sedang: [34, 50, 50, 66],
      tinggi: [66, 90, 100, 100]
    }
  }
};

// ---------- Basis aturan (R1-R5 sesuai dokumen) ----------
const RULES = [
  { id: 'R1', if: [['volume', 'tinggi'], ['kecepatan', 'lambat']], then: 'tinggi',
    sebab: 'Volume kendaraan tinggi dan kecepatan lambat' },
  { id: 'R2', if: [['ds', 'tinggi'], ['kecepatan', 'lambat']], then: 'tinggi',
    sebab: 'Jalan jenuh (DS tinggi) dan kecepatan lambat' },
  { id: 'R3', if: [['volume', 'sedang'], ['kecepatan', 'sedang']], then: 'sedang',
    sebab: 'Volume kendaraan sedang dan kecepatan sedang' },
  { id: 'R4', if: [['ds', 'sedang'], ['kecepatan', 'sedang']], then: 'sedang',
    sebab: 'Kejenuhan jalan sedang dan kecepatan sedang' },
  { id: 'R5', if: [['volume', 'rendah'], ['kecepatan', 'cepat']], then: 'rendah',
    sebab: 'Volume kendaraan rendah dan kecepatan cepat' },
  // R6-R11 pelengkap agar semua kombinasi volume x kecepatan punya aturan.
  { id: 'R6', if: [['volume', 'rendah'], ['kecepatan', 'lambat']], then: 'sedang',
    sebab: 'Kecepatan lambat walau volume rendah (hambatan samping)' },
  { id: 'R7', if: [['volume', 'sedang'], ['kecepatan', 'lambat']], then: 'tinggi',
    sebab: 'Volume kendaraan sedang dan kecepatan lambat' },
  { id: 'R8', if: [['volume', 'rendah'], ['kecepatan', 'sedang']], then: 'rendah',
    sebab: 'Volume kendaraan rendah dan kecepatan sedang' },
  { id: 'R9', if: [['volume', 'tinggi'], ['kecepatan', 'sedang']], then: 'sedang',
    sebab: 'Volume kendaraan tinggi dan kecepatan sedang' },
  { id: 'R10', if: [['volume', 'sedang'], ['kecepatan', 'cepat']], then: 'rendah',
    sebab: 'Volume kendaraan sedang dan kecepatan cepat' },
  { id: 'R11', if: [['volume', 'tinggi'], ['kecepatan', 'cepat']], then: 'sedang',
    sebab: 'Volume kendaraan tinggi tetapi kecepatan cepat' }
];

const VAR_NAMA = { volume: 'Volume', kecepatan: 'Kecepatan', ds: 'DS' };

// ---------- Data lokasi (titik rawan dari dokumen) ----------
// Kapasitas & data sore hari adalah DATA SIMULASI, kecuali Simpang Kentungan 17.30
// yang diambil dari contoh trace dokumen. Rute alternatif selain Kentungan
// adalah usulan dan perlu diverifikasi kelompok.
const LOKASI = [
  { id: 'malioboro', nama: 'Jalan Malioboro', kapasitas: 1600,
    rute: 'Jl. Mataram atau Jl. Abu Bakar Ali menuju Jl. Mayor Suryotomo',
    data: { '16:00': [900, 22], '17:00': [1250, 14], '17:30': [1400, 10], '18:00': [1500, 8], '19:00': [1350, 11] } },
  { id: 'amplaz', nama: 'Ambarukmo Plaza, Jalan Solo', kapasitas: 3000,
    rute: 'Jl. Affandi (Gejayan) lalu Ring Road Utara, atau Jl. Kusumanegara',
    data: { '16:00': [1500, 28], '17:00': [2100, 18], '17:30': [2500, 13], '18:00': [2600, 11], '19:00': [1900, 20] } },
  { id: 'kentungan', nama: 'Simpang Kentungan, Ring Road Utara', kapasitas: 2400,
    rute: 'Jalan Kaliurang atau Ring Road melalui kawasan Monjali',
    data: { '16:00': [1300, 24], '17:00': [1650, 15], '17:30': [1800, 12], '18:00': [1750, 13], '19:00': [1200, 26] } },
  { id: 'monjali', nama: 'Monjali, Ring Road Utara', kapasitas: 2800,
    rute: 'Jl. Magelang lalu Jl. AM Sangaji, atau Jalan Kaliurang',
    data: { '16:00': [1400, 30], '17:00': [1900, 19], '17:30': [2200, 15], '18:00': [2300, 13], '19:00': [1700, 24] } },
  { id: 'jombor', nama: 'Simpang Jombor', kapasitas: 2600,
    rute: 'Ring Road Barat melalui Demak Ijo, atau Jl. Tentara Pelajar',
    data: { '16:00': [700, 42], '17:00': [1800, 17], '17:30': [2100, 12], '18:00': [2000, 14], '19:00': [1500, 23] } },
  { id: 'kaliurang', nama: 'Jalan Kaliurang', kapasitas: 2200,
    rute: 'Jl. Affandi (Gejayan) atau Jl. Palagan Tentara Pelajar',
    data: { '16:00': [1100, 25], '17:00': [1500, 16], '17:30': [1700, 13], '18:00': [1800, 11], '19:00': [1300, 22] } }
];
const SLOT_WAKTU = ['16:00', '17:00', '17:30', '18:00', '19:00'];

// ---------- Mesin fuzzy ----------
function trap(x, [a, b, c, d]) {
  // Bahu kiri/kanan: nilai di luar rentang grafik tetap 1, bukan 0.
  if ((a === b && x <= a) || (c === d && x >= d)) return 1;
  if (x < a || x > d) return 0;
  if (x >= b && x <= c) return 1;
  if (x < b) return b === a ? 1 : (x - a) / (b - a);
  return d === c ? 1 : (d - x) / (d - c);
}

const r2 = (x) => Math.round(x * 100) / 100;

function fuzzifikasi(nama, x) {
  const hasil = {};
  for (const [himpunan, p] of Object.entries(MF[nama].sets)) hasil[himpunan] = r2(trap(x, p));
  return hasil;
}

function kategori(skor) {
  const s = Math.round(skor);
  if (s <= 33) return { label: 'Lancar', kelas: 'lancar' };
  if (s <= 66) return { label: 'Padat', kelas: 'padat' };
  return { label: 'Macet', kelas: 'macet' };
}

function inferensi({ volume, kecepatan, kapasitas }) {
  // 1-2. Input & pra-pemrosesan
  const ds = volume / kapasitas;
  const dsBulat = r2(ds);

  // 3. Fuzzifikasi
  const mu = {
    volume: fuzzifikasi('volume', volume),
    kecepatan: fuzzifikasi('kecepatan', kecepatan),
    ds: fuzzifikasi('ds', dsBulat)
  };

  // 4. Evaluasi aturan (AND = MIN)
  const aturan = RULES.map((r) => {
    const nilai = r.if.map(([v, h]) => mu[v][h]);
    return { ...r, nilai, alpha: Math.min(...nilai) };
  });

  // 5. Agregasi (MAX per himpunan output)
  const agregasi = { rendah: 0, sedang: 0, tinggi: 0 };
  for (const r of aturan) agregasi[r.then] = Math.max(agregasi[r.then], r.alpha);

  // 6. Defuzzifikasi centroid (diskretisasi 0..100, langkah 0,1)
  let pembilang = 0, penyebut = 0;
  const kurva = [];
  for (let i = 0; i <= 1000; i++) {
    const z = i / 10;
    let m = 0;
    for (const [h, a] of Object.entries(agregasi)) m = Math.max(m, Math.min(a, trap(z, MF.macet.sets[h])));
    kurva.push([z, m]);
    pembilang += z * m;
    penyebut += m;
  }
  const adaAturan = penyebut > 0;
  const skor = adaAturan ? pembilang / penyebut : null;

  // 7. Keputusan & faktor penyebab utama (aturan dengan alpha terbesar)
  const terkuat = aturan.reduce((a, b) => (b.alpha > a.alpha ? b : a));
  return {
    ds, dsBulat, mu, aturan, agregasi, kurva, skor, adaAturan,
    kategori: adaAturan ? kategori(skor) : null,
    penyebab: adaAturan ? terkuat : null
  };
}

// ---------- Helper tampilan ----------
const $ = (s) => document.querySelector(s);
const fmt = (x, d = 2) => Number(x).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: d });
const jamTeks = (t) => t.replace(':', '.');
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const HIMPUNAN_WARNA = ['--c1', '--c2', '--c3'];

function siapkanKanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function gambarMF(canvas, nama, nilai, agregasi, kurva, skor) {
  const { ctx, w, h } = siapkanKanvas(canvas);
  const def = MF[nama];
  const pad = { l: 28, r: 20, t: 22, b: 22 };
  const X = (x) => pad.l + ((x - def.min) / (def.max - def.min)) * (w - pad.l - pad.r);
  const Y = (y) => h - pad.b - y * (h - pad.t - pad.b);
  const garis = cssVar('--border'), teks = cssVar('--muted');

  ctx.strokeStyle = garis; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(w - pad.r, Y(0)); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(pad.l, Y(1)); ctx.stroke();
  ctx.fillStyle = teks; ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'right'; ctx.fillText('1', pad.l - 6, Y(1) + 4); ctx.fillText('0', pad.l - 6, Y(0) + 4);
  ctx.textAlign = 'center';
  for (let i = 0; i <= 4; i++) {
    const v = def.min + (i / 4) * (def.max - def.min);
    ctx.fillText(fmt(v), X(v), h - 6);
  }

  // area agregasi (khusus output)
  if (kurva) {
    ctx.fillStyle = cssVar('--accent-soft');
    ctx.beginPath(); ctx.moveTo(X(0), Y(0));
    for (const [z, m] of kurva) ctx.lineTo(X(z), Y(m));
    ctx.lineTo(X(100), Y(0)); ctx.closePath(); ctx.fill();
  }

  const nama2 = Object.keys(def.sets);
  nama2.forEach((hm, i) => {
    const [a, b, c, d] = def.sets[hm];
    ctx.strokeStyle = cssVar(HIMPUNAN_WARNA[i]); ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(X(a), Y(a === b ? 1 : 0)); ctx.lineTo(X(b), Y(1)); ctx.lineTo(X(c), Y(1)); ctx.lineTo(X(d), Y(d === c ? 1 : 0));
    ctx.stroke();
    ctx.fillStyle = cssVar(HIMPUNAN_WARNA[i]);
    ctx.fillText(hm, X((b + c) / 2), pad.t - 8);
  });

  const marker = kurva ? skor : nilai;
  if (marker != null) {
    ctx.strokeStyle = cssVar('--text'); ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(X(marker), Y(0)); ctx.lineTo(X(marker), Y(1.05)); ctx.stroke();
    ctx.setLineDash([]);
  }
}

// ---------- Bahasa sehari-hari untuk pengguna awam ----------
// Penjelasan aturan terkuat (faktor penyebab) tanpa istilah fuzzy.
const PENJELASAN = {
  R1: 'Kendaraan sangat banyak dan bergerak lambat.',
  R2: 'Jalan hampir penuh dan kendaraan bergerak lambat.',
  R3: 'Kendaraan cukup ramai dengan kecepatan sedang.',
  R4: 'Jalan mulai terisi dan kendaraan melaju sedang.',
  R5: 'Jalan sepi dan kendaraan melaju lancar.',
  R6: 'Kendaraan sedikit tetapi bergerak lambat, mungkin ada hambatan di pinggir jalan.',
  R7: 'Kendaraan cukup ramai dan bergerak lambat.',
  R8: 'Jalan cukup sepi dengan kecepatan sedang.',
  R9: 'Kendaraan sangat banyak tetapi masih bisa melaju sedang.',
  R10: 'Kendaraan cukup ramai tetapi masih melaju kencang.',
  R11: 'Kendaraan sangat banyak tetapi masih melaju kencang.'
};
const SARAN = {
  lancar: ['Aman dilewati', 'Perjalanan diperkirakan lancar. Silakan melintas seperti biasa.'],
  padat: ['Siapkan waktu lebih', 'Jalan ramai. Berangkat lebih awal atau pertimbangkan rute lain.'],
  macet: ['Sebaiknya hindari dulu', 'Kendaraan tersendat. Gunakan rute alternatif kalau memungkinkan.']
};

const ikon = (nama) => `<svg aria-hidden="true"><use href="#i-${nama}"/></svg>`;

function gauge(skor, kelas) {
  const p = Math.max(0, Math.min(100, skor)) / 100;
  const len = Math.PI * 80;
  return `<div class="gauge ${kelas}">
    <svg viewBox="0 0 200 116" role="img" aria-label="Skor kemacetan ${fmt(skor, 0)} dari 100">
      <path d="M20 100 A80 80 0 0 1 180 100" class="g-jalur"/>
      <path d="M20 100 A80 80 0 0 1 180 100" class="g-isi" style="--len:${len};--off:${len * (1 - p)}"/>
    </svg>
    <div class="g-teks"><span class="g-angka">${fmt(skor, 0)}</span><span class="g-label">skor macet dari 100</span></div>
    <div class="g-legenda"><span class="lancar">Lancar</span><span class="padat">Padat</span><span class="macet">Macet</span></div>
  </div>`;
}

// info: { nama, waktu, volume, kecepatan, kapasitas, lokasi }
function htmlHasil(r, info) {
  if (!r.adaAturan) {
    return `<div class="hasil-kosong">${ikon('info')}<p><b>Belum bisa disimpulkan.</b> Kombinasi angka ini tidak tercakup aturan mana pun (R1 sampai R11).</p></div>`;
  }
  const k = r.kategori;
  const terisi = Math.round(r.dsBulat * 100);
  const [judulSaran, teksSaran] = SARAN[k.kelas];
  const rute = k.kelas !== 'lancar'
    ? `<p class="rute">${ikon('rute')}<span><b>Rute alternatif:</b> ${info.lokasi ? info.lokasi.rute : 'belum ada data rute untuk lokasi ini.'}</span></p>` : '';
  return `
    <div class="hasil-kepala">
      <div>
        <p class="hasil-lokasi">${ikon('pin')}${esc(info.nama)}</p>
        <p class="redup">${ikon('jam')}Pukul ${jamTeks(info.waktu)} WIB</p>
      </div>
      <span class="status besar ${k.kelas}">${k.label}</span>
    </div>
    ${gauge(r.skor, k.kelas)}
    <p class="alasan">${PENJELASAN[r.penyebab.id]}</p>
    <div class="statistik">
      <div><span class="stat-angka">${fmt(info.kecepatan, 0)}<small>km/jam</small></span><span class="stat-label">Kecepatan rata-rata</span></div>
      <div><span class="stat-angka">${terisi}<small>%</small></span><span class="stat-label">Jalan terisi</span>
        <span class="stat-bar"><i style="width:${Math.min(100, terisi)}%"></i></span></div>
      <div><span class="stat-angka">${fmt(info.volume, 0)}</span><span class="stat-label">Kendaraan per jam</span></div>
    </div>
    <div class="saran ${k.kelas}"><b>${judulSaran}</b><p>${teksSaran}</p>${rute}</div>`;
}

function htmlLinimasa(lokasi, slotAktif) {
  const data = SLOT_WAKTU.map((t) => {
    const [v, s] = lokasi.data[t];
    return { t, r: inferensi({ volume: v, kecepatan: s, kapasitas: lokasi.kapasitas }) };
  });
  const terbaik = data.reduce((a, b) => (b.r.skor < a.r.skor ? b : a));
  return `<div class="linimasa">
    <h3>Kapan sebaiknya lewat?</h3>
    <div class="batang-grup">${data.map((d) => `
      <button type="button" class="batang ${d.r.kategori.kelas} ${d.t === slotAktif ? 'aktif' : ''}" data-slot="${d.t}"
        aria-label="Pukul ${jamTeks(d.t)}: ${d.r.kategori.label}, skor ${fmt(d.r.skor, 0)}">
        <span class="batang-area"><span class="batang-isi" style="height:${Math.max(6, d.r.skor)}%"></span></span>
        <span class="batang-jam">${jamTeks(d.t)}</span>
      </button>`).join('')}
    </div>
    <p class="redup kecil">Paling lancar sekitar pukul <b>${jamTeks(terbaik.t)} WIB</b> (${terbaik.r.kategori.label.toLowerCase()}). Ketuk batang untuk melihat jam lain.</p>
  </div>`;
}

function htmlKartu(info, r, attr) {
  const k = r.kategori || { label: '?', kelas: 'kosong' };
  const skor = r.adaAturan ? Math.round(r.skor) : 0;
  return `<button class="kartu ${k.kelas}" type="button" ${attr}>
    <span class="cincin" style="--p:${skor}"><b>${r.adaAturan ? skor : '-'}</b></span>
    <span class="kartu-teks">
      <span class="kartu-nama">${esc(info.nama)}</span>
      <span class="status ${k.kelas}">${k.label}</span>
      <span class="kartu-angka">${fmt(info.kecepatan, 0)} km/jam · terisi ${Math.round(r.dsBulat * 100)}%</span>
    </span>
    <span class="kartu-panah" aria-hidden="true">›</span>
  </button>`;
}

// ---------- Mode teknis: trace dan grafik untuk hasil terakhir ----------
let hasilTerakhir = null;

function setTerakhir(r, info) {
  hasilTerakhir = { r, volume: info.volume, kecepatan: info.kecepatan, kapasitas: info.kapasitas };
  renderTrace(r, { ...info, namaLokasi: esc(info.nama) });
  $('#teknisJudul').textContent = `${info.nama}, pukul ${jamTeks(info.waktu)} WIB`;
  if (!$('#teknis').hidden) gambarSemua();
}

function renderTrace(r, inp) {
  const muBaris = (nama) => Object.entries(r.mu[nama])
    .map(([h, v]) => `<span class="${v > 0 ? 'aktif' : 'nol'}">μ<sub>${h}</sub> = ${fmt(v)}</span>`).join('');
  const aturanBaris = r.aturan.map((a) => `
    <tr class="${a.alpha > 0 ? 'aktif' : 'nol'}">
      <td><b>${a.id}</b></td>
      <td>IF ${a.if.map(([v, h]) => `${VAR_NAMA[v]} <b>${h.toUpperCase()}</b>`).join(' AND ')}</td>
      <td>min(${a.nilai.map((n) => fmt(n)).join('; ')}) = <b>${fmt(a.alpha)}</b></td>
      <td>Macet <b>${a.then.toUpperCase()}</b></td>
    </tr>`).join('');
  const agregBaris = ['tinggi', 'sedang', 'rendah'].map((h) => {
    const n = r.aturan.filter((a) => a.then === h).map((a) => fmt(a.alpha));
    return `<li>Macet <b>${h.toUpperCase()}</b> = max(${n.join('; ')}) = <b>${fmt(r.agregasi[h])}</b></li>`;
  }).join('');

  $('#trace').innerHTML = `
    <li><h4>Input</h4><p>Volume (V) = <b>${fmt(inp.volume)} smp/jam</b>, kecepatan = <b>${fmt(inp.kecepatan)} km/jam</b>, kapasitas (C) = <b>${fmt(inp.kapasitas)} smp/jam</b>.</p></li>
    <li><h4>Pra-pemrosesan</h4><p>DS = V / C = ${fmt(inp.volume)} / ${fmt(inp.kapasitas)} = <b>${fmt(r.dsBulat)}</b></p></li>
    <li><h4>Fuzzifikasi</h4>
      <div class="mu"><b>Volume:</b> ${muBaris('volume')}</div>
      <div class="mu"><b>Kecepatan:</b> ${muBaris('kecepatan')}</div>
      <div class="mu"><b>DS:</b> ${muBaris('ds')}</div></li>
    <li><h4>Evaluasi aturan (MIN untuk AND)</h4>
      <div class="tabel-wrap"><table><thead><tr><th>Aturan</th><th>Kondisi</th><th>α</th><th>Kesimpulan</th></tr></thead><tbody>${aturanBaris}</tbody></table></div></li>
    <li><h4>Agregasi output (MAX)</h4><ul>${agregBaris}</ul></li>
    <li><h4>Defuzzifikasi (centroid)</h4>
      <p>${r.adaAturan ? `z* = Σ z·μ(z) / Σ μ(z) = <b>${fmt(r.skor, 1)}</b> pada skala 0 sampai 100.` : 'Tidak ada aturan aktif, area agregasi kosong.'}</p>
      <canvas class="grafik" data-mf="macet" aria-label="Grafik agregasi output dan titik centroid"></canvas></li>
    <li><h4>Keputusan</h4><p>0 sampai 33 = Lancar, 34 sampai 66 = Padat, 67 sampai 100 = Macet.
      ${r.adaAturan ? `Skor ${fmt(Math.round(r.skor))} maka kondisi <b>${r.kategori.label.toUpperCase()}</b>.` : ''}</p></li>
    <li><h4>Aksi / output akhir</h4><p>${r.adaAturan
      ? `Notifikasi: <b>"${inp.namaLokasi}: ${r.kategori.label.toUpperCase()}, pukul ${jamTeks(inp.waktu)} WIB."</b> Faktor penyebab: ${r.penyebab.sebab} (${r.penyebab.id}, α = ${fmt(r.penyebab.alpha)}).${r.kategori.kelas !== 'lancar' && inp.lokasi ? ` Rute alternatif: ${inp.lokasi.rute}.` : ''}`
      : 'Tidak ada notifikasi.'}</p></li>`;
}

function gambarSemua() {
  if (!hasilTerakhir || $('#teknis').hidden) return;
  const { r, volume, kecepatan } = hasilTerakhir;
  gambarMF($('#mf-volume'), 'volume', volume);
  gambarMF($('#mf-kecepatan'), 'kecepatan', kecepatan);
  gambarMF($('#mf-ds'), 'ds', r.dsBulat);
  const c = document.querySelector('canvas[data-mf="macet"]');
  if (c) gambarMF(c, 'macet', null, r.agregasi, r.kurva, r.skor);
}

function aturTeknis(tampil) {
  $('#teknis').hidden = !tampil;
  $('#modeTeknis').checked = tampil;
  simpan('teknis', tampil ? '1' : '0');
  if (tampil) gambarSemua();
}

// ---------- Penyimpanan kecil per pengguna (boleh gagal) ----------
function simpan(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* mode privat */ } }
function ambil(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

// ---------- Tab ----------
function bukaTab(nama) {
  document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === nama)));
  document.querySelectorAll('.tab-panel').forEach((p) => { p.hidden = p.id !== `tab-${nama}`; });
  simpan('tab', nama);
}
if (typeof window !== 'undefined') window.bukaTab = bukaTab;  // dipakai pemindai.js saat gambar ditempel

// ---------- Dashboard ----------
let slotAktif = '17:30';

function infoLokasi(l, slot) {
  const [volume, kecepatan] = l.data[slot];
  return { nama: l.nama, waktu: slot, volume, kecepatan, kapasitas: l.kapasitas, lokasi: l, linimasa: true };
}

function renderDashboard() {
  $('#slotChips').innerHTML = SLOT_WAKTU.map((t) =>
    `<button type="button" class="chip" role="radio" aria-checked="${t === slotAktif}" data-slot="${t}">${jamTeks(t)}</button>`).join('');
  const jumlah = { lancar: 0, padat: 0, macet: 0 };
  $('#dashboard').innerHTML = LOKASI.map((l) => {
    const info = infoLokasi(l, slotAktif);
    const r = inferensi(info);
    if (r.kategori) jumlah[r.kategori.kelas]++;
    return htmlKartu(info, r, `data-id="${l.id}"`);
  }).join('');
  $('#ringkasStatus').innerHTML = `Pukul ${jamTeks(slotAktif)} WIB: `
    + ['macet', 'padat', 'lancar'].map((k) => `<span class="hitung-status ${k}">${jumlah[k]} ${k}</span>`).join(' ');
}

// ---------- Detail lokasi ----------
let detailInfo = null;

function bukaDetail(info) {
  detailInfo = info;
  const r = inferensi(info);
  setTerakhir(r, info);
  $('#detailIsi').innerHTML = htmlHasil(r, info)
    + (info.linimasa ? htmlLinimasa(info.lokasi, info.waktu) : '')
    + `<button type="button" class="tombol teks" data-aksi="teknis">${ikon('kode')}Lihat perhitungan fuzzy</button>`;
  const d = $('#detail');
  if (!d.open) d.showModal();
}

// ---------- Cek sendiri ----------
function sinkronGeser() {
  $('#volumeGeser').value = $('#volume').value;
  $('#kecepatanGeser').value = $('#kecepatan').value;
  $('#volumeNilai').textContent = `${fmt($('#volume').value || 0, 0)} kendaraan`;
  $('#kecepatanNilai').textContent = `${fmt($('#kecepatan').value || 0, 1)} km/jam`;
}

function hitung() {
  const volume = parseFloat($('#volume').value);
  const kecepatan = parseFloat($('#kecepatan').value);
  const kapasitas = parseFloat($('#kapasitas').value);
  const waktu = $('#waktu').value || '17:30';
  const lokasi = LOKASI.find((l) => l.id === $('#lokasi').value);
  const nama = lokasi ? lokasi.nama : ($('#namaKustom').value.trim() || 'Lokasi lain');
  sinkronGeser();

  const err = [];
  if (!(volume >= 0)) err.push('Jumlah kendaraan harus angka 0 atau lebih.');
  if (!(kecepatan >= 0)) err.push('Kecepatan harus angka 0 atau lebih.');
  if (!(kapasitas > 0)) err.push('Kapasitas jalan harus lebih dari 0.');
  $('#error').textContent = err.join(' ');
  if (err.length) return;

  const [hh, mm] = waktu.split(':').map(Number);
  const menit = hh * 60 + mm;
  $('#peringatanWaktu').hidden = menit >= 16 * 60 && menit <= 19 * 60;

  const info = { nama, waktu, volume, kecepatan, kapasitas, lokasi };
  const r = inferensi(info);
  $('#hasil').innerHTML = htmlHasil(r, info);
  setTerakhir(r, info);
}

function muatLokasi(id, slot) {
  const l = LOKASI.find((x) => x.id === id);
  if (!l) return;
  $('#lokasi').value = id;
  $('#namaKustomWrap').hidden = true;
  $('#waktu').value = slot;
  $('#volume').value = l.data[slot][0];
  $('#kecepatan').value = l.data[slot][1];
  $('#kapasitas').value = l.kapasitas;
  hitung();
}

// ---------- Inisialisasi ----------
// Dijaga agar file ini tetap bisa di-require dari Node.js (tanpa DOM) untuk pengujian.
const adaDom = typeof document !== 'undefined';
if (adaDom) {
  const tema = ambil('tema');
  if (tema) document.documentElement.dataset.theme = tema;
}
if (adaDom) document.addEventListener('DOMContentLoaded', () => {
  $('#lokasi').innerHTML = LOKASI.map((l) => `<option value="${l.id}">${l.nama}</option>`).join('') +
    '<option value="kustom">Lokasi lain</option>';

  // Tab
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => bukaTab(b.dataset.tab)));
  const tabAwal = (location.hash || '').slice(1);
  bukaTab(['kondisi', 'cek', 'scan'].includes(tabAwal) ? tabAwal : (ambil('tab') || 'kondisi'));

  // Tema
  $('#temaBtn').addEventListener('click', () => {
    const gelap = (document.documentElement.dataset.theme
      || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
    document.documentElement.dataset.theme = gelap ? 'light' : 'dark';
    simpan('tema', document.documentElement.dataset.theme);
    gambarSemua();
  });

  // Dashboard
  $('#slotChips').addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (c) { slotAktif = c.dataset.slot; renderDashboard(); }
  });
  $('#dashboard').addEventListener('click', (e) => {
    const k = e.target.closest('.kartu');
    if (k) bukaDetail(infoLokasi(LOKASI.find((l) => l.id === k.dataset.id), slotAktif));
  });

  // Detail
  const dlg = $('#detail');
  dlg.querySelector('.tutup').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const b = e.target.closest('.batang');
    if (b && detailInfo && detailInfo.lokasi) { bukaDetail(infoLokasi(detailInfo.lokasi, b.dataset.slot)); return; }
    if (e.target.closest('[data-aksi="teknis"]')) {
      dlg.close();
      aturTeknis(true);
      $('#teknis').scrollIntoView({ behavior: 'smooth' });
    }
  });

  // Cek sendiri
  $('#lokasi').addEventListener('change', (e) => {
    const kustom = e.target.value === 'kustom';
    $('#namaKustomWrap').hidden = !kustom;
    if (kustom) return hitung();
    const l = LOKASI.find((x) => x.id === e.target.value);
    const slot = SLOT_WAKTU.includes($('#waktu').value) ? $('#waktu').value : '17:30';
    muatLokasi(l.id, slot);
  });
  $('#volumeGeser').addEventListener('input', (e) => { $('#volume').value = e.target.value; hitung(); });
  $('#kecepatanGeser').addEventListener('input', (e) => { $('#kecepatan').value = e.target.value; hitung(); });
  ['#volume', '#kecepatan', '#kapasitas', '#waktu', '#namaKustom'].forEach((s) => $(s).addEventListener('input', hitung));
  $('#form').addEventListener('submit', (e) => { e.preventDefault(); hitung(); });
  $('#contoh').addEventListener('click', () => muatLokasi('kentungan', '17:30'));

  // Mode teknis
  $('#modeTeknis').addEventListener('change', (e) => aturTeknis(e.target.checked));
  window.addEventListener('resize', gambarSemua);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', gambarSemua);

  renderDashboard();
  muatLokasi('kentungan', '17:30');
  aturTeknis(ambil('teknis') === '1');
});


// ---------- Impor CSV hasil skrip Python ----------
let barisCsv = [];

function parseCsv(teks) {
  const baris = teks.replace(/\r/g, '').split('\n').filter((b) => b.trim());
  if (baris.length < 2) throw new Error('File CSV kosong atau hanya berisi header.');
  const header = baris[0].split(',').map((h) => h.trim().toLowerCase());
  const wajib = ['lokasi', 'waktu', 'volume', 'kecepatan', 'kapasitas'];
  const kurang = wajib.filter((w) => !header.includes(w));
  if (kurang.length) throw new Error(`Kolom ${kurang.join(', ')} tidak ditemukan di header CSV.`);
  const idx = Object.fromEntries(wajib.map((w) => [w, header.indexOf(w)]));
  const hasil = [];
  let dilewati = 0;
  for (const b of baris.slice(1)) {
    const k = b.split(',').map((x) => x.trim());
    const d = {
      lokasi: k[idx.lokasi], waktu: k[idx.waktu],
      volume: parseFloat(k[idx.volume]), kecepatan: parseFloat(k[idx.kecepatan]), kapasitas: parseFloat(k[idx.kapasitas])
    };
    if (!d.lokasi || !(d.volume >= 0) || !(d.kecepatan >= 0) || !(d.kapasitas > 0)) { dilewati++; continue; }
    hasil.push(d);
  }
  return { hasil, dilewati };
}

function cariLokasi(teks) {
  const t = teks.toLowerCase();
  return LOKASI.find((l) => l.id === t || l.nama.toLowerCase() === t);
}

function infoCsv(d) {
  const l = cariLokasi(d.lokasi);
  const waktu = /^\d{1,2}[:.]\d{2}$/.test(d.waktu || '') ? d.waktu.replace('.', ':').padStart(5, '0') : '17:30';
  return { nama: l ? l.nama : d.lokasi, waktu, volume: d.volume, kecepatan: d.kecepatan, kapasitas: d.kapasitas, lokasi: l };
}

function renderCsv() {
  $('#kartuCsv').innerHTML = barisCsv.map((d, i) => {
    const info = infoCsv(d);
    return htmlKartu(info, inferensi(info), `data-i="${i}"`);
  }).join('');
  $('#csvWrap').hidden = barisCsv.length === 0;
}

if (adaDom) document.addEventListener('DOMContentLoaded', () => {
  $('#fileCsv').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then((teks) => {
      try {
        const { hasil, dilewati } = parseCsv(teks);
        barisCsv = hasil;
        $('#csvInfo').textContent = `${hasil.length} data dimuat dari ${f.name}` + (dilewati ? `, ${dilewati} baris dilewati karena tidak lengkap.` : '.');
      } catch (err) {
        barisCsv = [];
        $('#csvInfo').textContent = err.message;
      }
      renderCsv();
      if (barisCsv.length) $('#csvWrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });
  $('#kartuCsv').addEventListener('click', (e) => {
    const k = e.target.closest('.kartu');
    if (k) bukaDetail(infoCsv(barisCsv[+k.dataset.i]));
  });
});

// Ekspor untuk pengujian di Node.js
if (typeof module !== 'undefined') module.exports = { inferensi, MF, RULES, LOKASI, SLOT_WAKTU };
