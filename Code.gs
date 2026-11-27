/**
 * i-Operasional — 1 spreadsheet, 1 backend.
 * Sheet yang dibutuhkan di spreadsheet ini:
 *  MasterAdmin (login: A=email, B=password, C=nama_pt, F=id_unik)
 *  POS, namakaryawan, db_pangkalan, BG, Brimola_Agen, Transaksi (atau Bukti_TF)
 *  i-shiping, MASTER_SA, JH, SPBE
 */
const SPREADSHEET_ID = '1L7U9d1zsKW2JStnG5ERifK7tw693M_iPEJFHbxu1RBw';
const FOLDER_ID_NOTA = '1S_j1qPkMdlGwiXprUDX3jzAkgIbG92NW';
const FOLDER_ID_BUKTI = '1hEVHUXM9z_6FOIcRZ3sq1deC03XD36ws';
const TZ = 'Asia/Jakarta';
const SESSION_SECONDS = 6 * 3600;
const SH = { ISHIP: 'i-shiping', BRIM: 'Brimola_Agen', BUKTI: 'Transaksi|Bukti_TF', MASTER: 'MASTER_SA', DB: 'db_pangkalan|DB Pangkalan', JH: 'JH', SPBE: 'SPBE', ADMIN: 'MasterAdmin' };
const WRITABLE = ['POS', 'namakaryawan', 'db_pangkalan', 'Brimola_Agen'];   // MasterAdmin & sheet rekap TIDAK bisa diubah lewat API
const READABLE = WRITABLE.concat(['BG', 'Transaksi']);

/* ===== HELPERS ===== */
let _ss = null; const _m = {};
const ss_ = () => _ss || (_ss = SpreadsheetApp.openById(SPREADSHEET_ID));
const norm = s => String(s == null ? '' : s).trim();
const num = v => Number(v) || 0;
const pad2 = n => ('0' + n).slice(-2);
const DATE_RE = /^\d{2}\/\d{2}\/\d{4}$/;
const jsonOut = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const err_ = m => ({ status: 'error', message: m });

function sheet_(names) {
  const all = ss_().getSheets();
  for (const name of String(names).split('|')) {
    const l = name.toLowerCase();
    const s = all.find(x => x.getName() === name) || all.find(x => x.getName().toLowerCase() === l);
    if (s) return s;
  }
  return null;
}
function values_(names) {
  const k = 'V:' + names;
  if (_m[k]) return _m[k];
  const sh = sheet_(names);
  return _m[k] = sh ? sh.getDataRange().getValues() : [];
}
function dstr_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) return isNaN(v) ? '' : Utilities.formatDate(v, TZ, 'dd/MM/yyyy');
  const s = String(v).trim(), m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (m) return pad2(m[1]) + '/' + pad2(m[2]) + '/' + m[3];
  const d = new Date(s);
  return isNaN(d) ? s : Utilities.formatDate(d, TZ, 'dd/MM/yyyy');
}
function parseTanggal(v) {
  const s = dstr_(v); if (!DATE_RE.test(s)) return null;
  const a = s.split('/'); return new Date(+a[2], +a[1] - 1, +a[0]);
}
const dkey_ = s => { const a = s.split('/'); return a[2] * 10000 + a[1] * 100 + +a[0]; };
// header: huruf besar, tanpa spasi/underscore ("Nama PT" == "nama_pt" == "NAMAPT"); header tanggal dinormalisasi
function hkey_(h) {
  if (h instanceof Date) return dstr_(h);
  const s = norm(h);
  if (/^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}$/.test(s) || /^\d{4}-\d{2}-\d{2}/.test(s)) return dstr_(s);
  return s.toUpperCase().replace(/[\s_]+/g, '');
}
function table_(names) {
  const k = 'T:' + names;
  if (_m[k]) return _m[k];
  const v = values_(names);
  if (!v.length) return _m[k] = [];
  const h = v[0].map(hkey_);
  return _m[k] = v.slice(1).map(r => { const o = {}; h.forEach((key, i) => { if (key) o[key] = r[i]; }); return o; });
}
const f_ = (r, ...ks) => { for (const k of ks) if (r[k] !== undefined && r[k] !== '') return r[k]; return ''; };
const PT = r => norm(f_(r, 'NAMAPT', 'POS'));
const PANG = r => norm(f_(r, 'NAMAPANGKALAN', 'URAIAN'));

/* ===== AUTH (token sesi, server-side) ===== */
function login_(b) {
  const id = norm(b.identifier), pw = String(b.password || ''), c = CacheService.getScriptCache(), fk = 'F:' + id.toLowerCase();
  if (num(c.get(fk)) >= 5) return err_('Terlalu banyak percobaan. Coba lagi 10 menit lagi.');
  const u = values_(SH.ADMIN).slice(1).find(r => id && (norm(r[0]).toLowerCase() === id.toLowerCase() || norm(r[5]) === id) && String(r[1]) === pw);
  if (!u) { c.put(fk, String(num(c.get(fk)) + 1), 600); return err_('Login gagal'); }
  c.remove(fk);
  const token = Utilities.getUuid() + Utilities.getUuid();
  c.put('S:' + token, JSON.stringify({ nama_pt: u[2] }), SESSION_SECONDS);
  return { status: 'success', token, nama_pt: u[2] };
}
const authed_ = t => !!t && !!CacheService.getScriptCache().get('S:' + t);

/* ===== MASTER DATA ===== */
function db_() {
  if (_m.db) return _m.db;
  const idx = {}, byPang = {};
  table_(SH.DB).forEach(d => {
    const p = PANG(d), t = PT(d); if (!p || !t) return;
    const o = { do_owned: num(f_(d, 'DOYANGDIMILIKI', 'DO')), harga_tabung: num(f_(d, 'HARGATBG', 'HARGAREFILL')), harga_bagi_hasil: num(f_(d, 'HARGABAGIHASIL')) };
    idx[t + '|' + p] = o; if (!byPang[p]) byPang[p] = o;
  });
  return _m.db = { idx, byPang };
}
function price_(pt, pang) {
  const d = db_();
  return (pt && pt !== 'ALL' && d.idx[norm(pt) + '|' + norm(pang)]) || d.byPang[norm(pang)] || { do_owned: 0, harga_tabung: 0, harga_bagi_hasil: 0 };
}
function parsePang_(p) {
  if (!p || String(p).toUpperCase() === 'ALL') return null;
  const l = String(p).split(',').map(norm).filter(Boolean); return l.length ? new Set(l) : null;
}
function pairs_() {
  if (_m.pairs) return _m.pairs;
  const seen = {}, out = [];
  let rows = table_(SH.MASTER); if (!rows.length) rows = table_(SH.ISHIP);
  rows.forEach(r => { const t = PT(r), p = PANG(r); if (t && p && !seen[t + '|' + p]) { seen[t + '|' + p] = 1; out.push({ pt: t, pang: p }); } });
  out.sort((a, b) => a.pt.localeCompare(b.pt) || a.pang.localeCompare(b.pang));
  return _m.pairs = out;
}
const getPTs = () => [...new Set(pairs_().map(x => x.pt))].sort();
const getPangkalanByPT = pt => [...new Set(pairs_().filter(x => pt === 'ALL' || x.pt === norm(pt)).map(x => x.pang))].sort();
function getDOInfo(pt, pangParam) {
  const set = parsePang_(pangParam); let s = 0; const tbg = new Set(), bg = new Set();
  Object.keys(db_().idx).forEach(k => {
    const [t, p] = k.split('|'); if ((pt !== 'ALL' && t !== norm(pt)) || (set && !set.has(p))) return;
    const o = db_().idx[k]; s += o.do_owned; tbg.add(o.harga_tabung); bg.add(o.harga_bagi_hasil);
  });
  return { do_owned: s, harga_tabung: tbg.size === 1 ? [...tbg][0] : null, harga_bagi_hasil: bg.size === 1 ? [...bg][0] : null };
}

/* ===== REKAP HARIAN ===== */
function getRekap(p) {
  const pt = p.pt || 'ALL', month = +p.month, year = +p.year, setP = parsePang_(p.pangkalan);
  const okPT = v => pt === 'ALL' || norm(v) === norm(pt), okP = v => !!norm(v) && (!setP || setP.has(norm(v)));
  const inP = d => { const a = d.split('/'); return +a[1] === month && +a[2] === year; };
  const days = {};
  const day = k => days[k] || (days[k] = { laporan_pengiriman: 0, retur: 0, dikirim: new Set(), master_sa: 0, bukti_transfer: 0, bagi_hasil: 0, ship: {}, msa: {}, agen: {} });

  table_(SH.ISHIP).forEach(r => {
    const d = dstr_(r.TIMESTAMP); if (!d || !inP(d) || !okPT(PT(r)) || !okP(PANG(r))) return;
    const o = day(d), q = num(r.JUMLAHPENGIRIMAN), pg = PANG(r);
    o.laporan_pengiriman += q; o.retur += num(r.RETUR);
    if (norm(r.NAMADRIVER)) o.dikirim.add(norm(r.NAMADRIVER));
    o.ship[pg] = (o.ship[pg] || 0) + q;
  });
  table_(SH.MASTER).forEach(r => {
    if (!okPT(PT(r)) || !okP(PANG(r))) return; const pg = PANG(r);
    for (const k in r) { if (!DATE_RE.test(k) || !inP(k)) continue; const v = num(r[k]), o = day(k); o.msa[pg] = (o.msa[pg] || 0) + v; o.master_sa += v; }
  });
  table_(SH.BRIM).forEach(b => {
    const d = dstr_(f_(b, 'TANGGAL', 'TIMESTAMP')); if (!DATE_RE.test(d) || !inP(d) || !okPT(PT(b)) || !okP(PANG(b))) return;
    day(d).agen[PANG(b)] = true;
  });
  table_(SH.BUKTI).forEach(b => {
    const d = dstr_(b.TIMESTAMP); if (!d || !inP(d) || !okPT(PT(b)) || !okP(PANG(b))) return;
    const ket = norm(f_(b, 'KETERANGANPEMBAYARAN', 'NAMA')).toLowerCase(), nom = num(b.NOMINAL), o = day(d);
    if (ket.includes('diluar')) o.bukti_transfer += nom; if (ket.includes('bagi')) o.bagi_hasil += nom;
  });

  const rows = [], dim = new Date(year, month, 0).getDate();
  for (let i = 1; i <= dim; i++) {
    const k = pad2(i) + '/' + pad2(month) + '/' + year, o = days[k];
    const row = { tanggal: k, laporan_pengiriman: 0, retur: 0, dikirim: '', master_sa: 0, pengiriman: 0, nominal_harus_dibayar: 0, brimola_oleh: '', bayar_lewat_brimola: 0, bukti_transfer: 0, bagi_hasil: 0 };
    if (o) {
      let nominal = 0; Object.keys(o.ship).forEach(pg => nominal += o.ship[pg] * price_(pt, pg).harga_tabung);
      let bayar = 0; const oleh = [];
      Object.keys(o.msa).forEach(pg => { if (o.agen[pg]) oleh.push(pg + ':AGEN'); else { oleh.push(pg + ':PANGKALAN'); bayar += o.msa[pg] * price_(pt, pg).harga_tabung; } });
      Object.assign(row, { laporan_pengiriman: o.laporan_pengiriman, pengiriman: o.laporan_pengiriman, retur: o.retur, dikirim: [...o.dikirim].join('; '), master_sa: o.master_sa, nominal_harus_dibayar: nominal, brimola_oleh: o.master_sa > 0 ? oleh.join('; ') : '', bayar_lewat_brimola: o.master_sa > 0 ? bayar : 0, bukti_transfer: o.bukti_transfer, bagi_hasil: o.bagi_hasil });
    }
    rows.push(row);
  }
  const info = getDOInfo(pt, p.pangkalan || 'ALL');
  return Object.assign({ rows, total_penerimaan: rows.reduce((s, x) => s + x.pengiriman, 0) }, info);
}

/* ===== REKAP SEMUA PANGKALAN ===== */
function getRekapSemuaPangkalan(p) {
  const month = +p.month, year = +p.year, t0 = new Date();
  const endDay = (month === t0.getMonth() + 1 && year === t0.getFullYear()) ? t0.getDate() : new Date(year, month, 0).getDate();
  const inP = d => { const a = d.split('/'); return +a[1] === month && +a[2] === year; };
  const agen = new Set();
  table_(SH.BRIM).forEach(b => { const d = dstr_(f_(b, 'TANGGAL', 'TIMESTAMP')); if (d) agen.add(PT(b) + '|' + PANG(b) + '|' + d); });
  const ship = {}, bukti = {}, jadwal = {};
  table_(SH.ISHIP).forEach(r => { const d = dstr_(r.TIMESTAMP); if (!d || !inP(d)) return; const k = PT(r) + '|' + PANG(r); ship[k] = (ship[k] || 0) + num(r.JUMLAHPENGIRIMAN); });
  table_(SH.BUKTI).forEach(b => {
    const d = dstr_(b.TIMESTAMP); if (!d || !inP(d)) return;
    const k = PT(b) + '|' + PANG(b), o = bukti[k] || (bukti[k] = { luar: 0, bagi: 0 }), ket = norm(f_(b, 'KETERANGANPEMBAYARAN', 'NAMA')).toLowerCase(), nom = num(b.NOMINAL);
    if (ket.includes('diluar')) o.luar += nom; else if (ket.includes('bagi')) o.bagi += nom;
  });
  table_(SH.MASTER).forEach(r => {
    const t = PT(r), pg = PANG(r); if (!t || !pg) return; const k = t + '|' + pg;
    for (const c in r) { if (!DATE_RE.test(c) || !inP(c) || +c.slice(0, 2) > endDay) continue; const v = num(r[c]); if (v > 0 && !agen.has(k + '|' + c)) jadwal[k] = (jadwal[k] || 0) + v; }
  });
  return { rows: pairs_().map(x => {
    const k = x.pt + '|' + x.pang, pr = price_(x.pt, x.pang), pen = ship[k] || 0, brim = (jadwal[k] || 0) * pr.harga_tabung, b = bukti[k] || { luar: 0, bagi: 0 };
    return { nama_pt: x.pt, nama_pangkalan: x.pang, penerimaan: pen, total_brimola: brim, total_luar_brimola: b.luar, total_bagi_hasil: b.bagi,
      sisa_refill: pen * pr.harga_tabung - brim - b.luar, sisa_bagi_hasil: (pen - pr.do_owned) * pr.harga_bagi_hasil - b.bagi };
  }) };
}

/* ===== REKAP GABUNGAN ===== */
function getRekapGabungan(p) {
  const month = +p.month, year = +p.year, start = p.startDate ? parseTanggal(p.startDate) : null, end = p.endDate ? parseTanggal(p.endDate) : null;
  const inR = d => d && (start && end ? d >= start && d <= end : d.getMonth() + 1 === month && d.getFullYear() === year);
  const dSA = values_(SH.MASTER), dJH = values_(SH.JH), dIS = values_(SH.ISHIP), dSP = values_(SH.SPBE);
  if (!dSA.length || !dJH.length || !dIS.length || !dSP.length) return err_('Salah satu sheet tidak ditemukan.');
  const hmap = (row, from) => { const m = {}; row.forEach((h, i) => { if (i < from) return; const s = dstr_(h); if (DATE_RE.test(s) && inR(parseTanggal(s))) m[s] = i; }); return m; };
  const mSA = hmap(dSA[0], 2), mSP = hmap(dSP[0], 1);
  const pivot = (data, cP, cT, cQ) => { const out = {}; for (let i = 1; i < data.length; i++) { const r = data[i], ts = parseTanggal(r[0]); if (!r[cP] || !inR(ts)) continue; const t = dstr_(ts), key = r[cP] + '|' + r[cT], o = out[key] || (out[key] = {}); o[t] = (o[t] || 0) + num(r[cQ]); } return out; };
  const pJH = pivot(dJH, 3, 5, 4), pIS = pivot(dIS, 2, 3, 4);
  const set = new Set(Object.keys(mSA)); [pJH, pIS].forEach(pv => Object.keys(pv).forEach(k => Object.keys(pv[k]).forEach(t => set.add(t))));
  const tanggalSet = [...set].sort((a, b) => dkey_(a) - dkey_(b)), result = [];
  for (let i = 1; i < dSA.length; i++) {
    const pang = dSA[i][0], pt = dSA[i][1]; if (!pang) continue; const key = pang + '|' + pt, data = {};
    tanggalSet.forEach(t => data[t] = { SA: mSA[t] !== undefined ? num(dSA[i][mSA[t]]) : 0, JH: (pJH[key] && pJH[key][t]) || 0, IS: (pIS[key] && pIS[key][t]) || 0 });
    result.push({ namaPangkalan: pang, namaPT: pt, data });
  }
  const spbe = [], totalSPBE = {}; tanggalSet.forEach(t => totalSPBE[t] = 0);
  for (let i = 1; i < dSP.length; i++) {
    if (!dSP[i][0]) continue; const data = {};
    tanggalSet.forEach(t => { const v = mSP[t] !== undefined ? num(dSP[i][mSP[t]]) : 0; data[t] = v; totalSPBE[t] += v; });
    spbe.push({ namaSPBE: dSP[i][0], namaPT: dSP[i][1] || '', data });
  }
  return { status: 'ok', info: { tanggalSet, result, spbe, totalSPBE, month, year } };
}

/* ===== CRUD SHEET ===== */
function rowsObj_(name, sep) {
  const v = values_(name); if (!v.length) return null;
  const h = v[0];
  return v.slice(1).map(r => { const o = {}; h.forEach((x, i) => { if (x) o[String(x).toLowerCase().replace(/\s/g, sep)] = r[i]; }); return o; });
}
function col_(name, n) { const v = values_(name).slice(1); return v.map(r => r.slice(0, n)); }

function read_(q) {
  const a = q.action;
  if (a === 'pos' || a === 'daftarpos') return col_('POS', 2).map((r, i) => Object.assign({ uraian: r[0], pos: r[1] }, a === 'daftarpos' ? { index: i } : {}));
  if (a === 'nama') return col_('namakaryawan', 1).map(r => r[0]).filter(String);
  if (a === 'namapos') return [...new Set(col_('POS', 2).map(r => norm(r[1])).filter(Boolean))].map(n => ({ nama_pos: n }));
  if (a === 'db_pangkalan' || a === 'BG' || a === 'Brimola_Agen') return rowsObj_(a, '_') || err_("Sheet '" + a + "' tidak ditemukan");
  if (a === 'transaksi') {
    const s = q.start ? new Date(q.start) : null, e = q.end ? new Date(q.end) : null;
    return (rowsObj_('Transaksi', '') || []).filter(r => { const t = new Date(r.timestamp); return (!s || t >= s) && (!e || t <= e); });
  }
  if (a === 'get') return READABLE.indexOf(q.sheet) < 0 ? err_('Sheet tidak diizinkan') : (rowsObj_(q.sheet, '') || err_("Sheet '" + q.sheet + "' tidak ditemukan"));
  return null;
}

function write_(b) {
  const { action, sheet, payload } = b;
  if (WRITABLE.indexOf(sheet) < 0) return err_('Sheet tidak diizinkan');
  const sh = sheet_(sheet); if (!sh) return err_("Sheet '" + sheet + "' tidak ditemukan");
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (action === 'add') { if (!Array.isArray(payload.values)) return err_('values tidak valid'); sh.appendRow(payload.values); }
    else if (action === 'addMany') {
      const rs = (payload.rows || []).filter(Array.isArray); if (!rs.length) return err_('Tidak ada data');
      const w = Math.max.apply(null, rs.map(r => r.length));
      sh.getRange(sh.getLastRow() + 1, 1, rs.length, w).setValues(rs.map(r => r.concat(Array(w - r.length).fill(''))));
    }
    else if (action === 'edit' || action === 'delete') {
      const row = +payload.row; if (!Number.isInteger(row) || row < 2 || row > sh.getLastRow()) return err_('Baris tidak valid');
      if (action === 'edit') sh.getRange(row, 1, 1, payload.values.length).setValues([payload.values]); else sh.deleteRow(row);
    } else return err_('Action tidak valid');
    bump_(); return { status: 'success' };
  } finally { lock.releaseLock(); }
}

function addTransaksi_(payload) {
  const { nama, uraian, pos, nominal, pembayaran, fotoNota, fotoBukti } = payload || {};
  if (!nama || !uraian || !nominal || !fotoNota) return err_('Data transaksi tidak lengkap');
  if (String(fotoNota).length > 9e6 || String(fotoBukti || '').length > 9e6) return err_('Foto terlalu besar (maks ±6 MB)');
  if (pembayaran === 'Cash' && !fotoBukti) return err_('Bukti Cash wajib diunggah');
  const sh = sheet_('Transaksi|Bukti_TF'); if (!sh) return err_('Sheet Transaksi tidak ditemukan');
  const now = new Date(), ts = Utilities.formatDate(now, TZ, 'dd-MM-yyyy_HH.mm.ss');
  const clean = s => String(s || '').replace(/[^\w\s.-]/g, '').replace(/\s+/g, '_');
  const nom = String(nominal).replace(/[^\d]/g, ''), base = ts + '_' + clean(uraian) + '_' + clean(pos) + '_' + nom;
  const save = (folderId, b64, suffix) => {
    if (!b64) return '';
    const f = DriveApp.getFolderById(folderId).createFile(Utilities.newBlob(Utilities.base64Decode(b64), MimeType.JPEG, base + suffix));
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return 'https://drive.google.com/uc?export=view&id=' + f.getId();
  };
  const foto = save(FOLDER_ID_NOTA, fotoNota, '_nota.jpg'), bukti = save(FOLDER_ID_BUKTI, fotoBukti, '_bukti.jpg');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { sh.appendRow([now, nama, uraian, pos, Number(nom), foto, pembayaran || '', bukti]); } finally { lock.releaseLock(); }
  bump_(); return { status: 'success', foto, bukti };
}

function image_(id) {
  const f = DriveApp.getFileById(id), ok = [FOLDER_ID_NOTA, FOLDER_ID_BUKTI], ps = f.getParents();
  let allowed = false; while (ps.hasNext()) if (ok.indexOf(ps.next().getId()) >= 0) allowed = true;
  if (!allowed) return err_('File tidak diizinkan');
  const b = f.getBlob(); return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
}

/* ===== CACHE (90 dtk; otomatis dibersihkan saat ada tulis data) ===== */
const bump_ = () => CacheService.getScriptCache().put('VER', String(Date.now()), SESSION_SECONDS);
function cached_(q, fn) {
  const p = Object.assign({}, q); ['callback', 'token', '_'].forEach(k => delete p[k]);
  if (p.nocache) return fn();
  const c = CacheService.getScriptCache(), ver = c.get('VER') || '0';
  const key = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, ver + JSON.stringify(p)));
  const hit = c.get(key); if (hit) return JSON.parse(hit);
  const r = fn(); try { c.put(key, JSON.stringify(r), 90); } catch (e) {} return r;
}

/* ===== ROUTER ===== */
function route_(q, body) {
  if (q.action === 'loginPT') return login_(body || q);
  if (!authed_(q.token)) return { status: 'unauthorized', message: 'Sesi habis, silakan login ulang' };
  const now = new Date(), month = +q.month || now.getMonth() + 1, year = +q.year || now.getFullYear();
  if (body) {
    if (body.action === 'addTransaksi') return addTransaksi_(body.payload);
    return write_(body);
  }
  switch (q.action) {
    case 'getImageBase64': return q.id ? image_(q.id) : err_('Missing id');
    case 'getPTs': return cached_(q, getPTs);
    case 'getPangkalan': return cached_(q, () => getPangkalanByPT(q.pt || 'ALL'));
    case 'getDOInfo': return cached_(q, () => getDOInfo(q.pt || 'ALL', q.pangkalan || 'ALL'));
    case 'getRekap': return cached_(q, () => getRekap({ pt: q.pt, pangkalan: q.pangkalan, month, year }));
    case 'getRekapSemuaPangkalan': return cached_(q, () => getRekapSemuaPangkalan({ month, year }));
    case 'getRekapGabungan': return cached_(q, () => getRekapGabungan({ month, year, startDate: q.startDate, endDate: q.endDate }));
  }
  const r = read_(q);
  return r === null ? err_('Invalid action') : r;
}

function doGet(e) {
  const q = (e && e.parameter) || {}; let res;
  try { res = route_(q, null); } catch (x) { res = err_(x.message); }
  const json = JSON.stringify(res);
  if (q.callback && /^[A-Za-z_$][\w$.]*$/.test(q.callback)) return ContentService.createTextOutput(q.callback + '(' + json + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  const q = (e && e.parameter) || {}; let res;
  try { const body = JSON.parse(e.postData.contents); if (body.token) q.token = body.token; q.action = q.action || body.action; res = route_(q, body); }
  catch (x) { res = err_(x.message); }
  return jsonOut(res);
}
