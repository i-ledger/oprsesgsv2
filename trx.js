// trx.js — tabel transaksi bersama (Buku Besar & Master Data Bukti TF)
const TRX = { all: [], pt: '', o: {} };
const p2 = n => ('0' + n).slice(-2);
const dtf = v => { const d = new Date(v); return isNaN(d) ? String(v ?? '') : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const driveId = u => { const m = String(u || '').match(/\/d\/([\w-]{10,})/) || String(u || '').match(/[?&]id=([\w-]{10,})/); return m ? m[1] : null; };
const isDrive = u => /^https:\/\/drive\.google\.com\//.test(String(u || ''));
// kompatibel dgn header lama (nama/uraian/pos/foto) maupun baru (Keterangan Pembayaran/Nama Pangkalan/Nama PT/Foto Nota)
const trxNorm = (r, i) => ({ row: r.row || i + 2, ts: r.timestamp, ket: r.keteranganpembayaran ?? r.nama ?? '', pang: r.namapangkalan ?? r.uraian ?? '',
  pt: r.namapt ?? r.pos ?? '', nominal: Number(r.nominal) || 0, foto: r.fotonota ?? r.foto ?? '', bayar: r.pembayaran ?? '', bukti: r.buktitransfer ?? '' });
const trxView = () => { const q = $('#q').value.trim().toLowerCase(); return TRX.all.filter(x => (!TRX.pt || x.pt === TRX.pt) && (!q || (x.ket + ' ' + x.pang + ' ' + x.pt).toLowerCase().includes(q))); };

function trxRender() {
  const v = trxView(); let tot = 0;
  const img = (u, alt, empty) => isDrive(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener"><img class="th" loading="lazy" alt="${alt}" src="https://drive.google.com/thumbnail?id=${driveId(u)}&sz=w200"></a>` : `<span class="sub">${empty}</span>`;
  $('#tb').innerHTML = v.map(x => {
    tot += x.nominal;
    return `<tr><td>${esc(dtf(x.ts))}</td><td>${esc(x.ket)}</td><td>${esc(x.pang)}</td><td>${esc(x.pt)}</td><td class="num">${x.nominal ? rupiah(x.nominal) : ''}</td><td>${img(x.foto, 'Foto nota', '-')}</td><td>${esc(x.bayar)}</td><td>${img(x.bukti, 'Bukti serah terima', 'Via transfer')}</td>` +
      (TRX.o.edit ? `<td><div class="row" style="flex-wrap:nowrap"><button class="btn ghost sm" data-a="e" data-r="${x.row}">Ubah</button><button class="btn bad sm" data-a="d" data-r="${x.row}">Hapus</button></div></td>` : '') + '</tr>';
  }).join('') || `<tr><td colspan="9" class="sub" style="text-align:center;padding:24px">Tidak ada data</td></tr>`;
  $('#tot').textContent = rupiah(tot); $('#cnt').textContent = `${v.length} transaksi`;
  return v;
}
async function trxLoad() {
  spin(true);
  try {
    const s = $('#s').value, e = $('#e').value;
    const d = await apiGet('transaksi', (s ? `&start=${s}T00:00:00` : '') + (e ? `&end=${e}T23:59:59` : ''));
    TRX.all = (Array.isArray(d) ? d : []).map(trxNorm); trxRender();
  } catch (err) { toast('Gagal memuat: ' + err.message); } finally { spin(false); }
}
function trxInit(o = {}) {
  if (!requireLogin()) return; TRX.o = o;
  document.title = o.title + ' — i-Operasional';
  document.head.insertAdjacentHTML('beforeend', '<style>.layout{display:grid;grid-template-columns:230px minmax(0,1fr);gap:16px;align-items:start}.pts{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:70vh;overflow:auto}.pts li{padding:8px 10px;border-radius:8px;cursor:pointer;font-weight:600}.pts li:hover{background:var(--soft)}.pts li.on{background:var(--pri);color:#fff}img.th{width:44px;height:44px;object-fit:cover;border-radius:8px;display:block}@media(max-width:800px){.layout{grid-template-columns:1fr}.pts{flex-direction:row;flex-wrap:wrap;max-height:none}.pts li{border:1px solid var(--line)}}</style>');
  $('#app').innerHTML = `<header class="bar"><div><h1>${esc(o.title)}</h1><div class="sub" id="cnt"></div></div><a class="btn ghost" href="dashboard.html">Dashboard</a></header>
  <div class="layout"><aside class="card" style="padding:14px"><div class="sub" style="font-weight:700;margin-bottom:8px">NAMA PT</div><ul id="pts" class="pts"><li class="on" data-pt="">Semua PT</li></ul></aside>
  <main class="grid" style="min-width:0"><section class="card"><div class="row"><div class="grow"><label>Mulai</label><input type="date" id="s"></div><div class="grow"><label>Selesai</label><input type="date" id="e"></div>
  <div class="grow" style="flex:2 1 200px"><label>Cari</label><input id="q" placeholder="Pangkalan, keterangan…"></div></div>
  <div class="row" style="margin-top:12px"><button class="btn" id="fl">Tampilkan</button><button class="btn ghost" id="rs">Bulan ini</button>${o.extra || ''}</div></section>
  <div class="tablebox"><table><thead><tr><th>Timestamp</th><th>Keterangan</th><th>Nama Pangkalan</th><th>Nama PT</th><th class="num">Nominal</th><th>Foto Nota</th><th>Pembayaran</th><th>Bukti Serah Terima</th>${o.edit ? '<th>Aksi</th>' : ''}</tr></thead>
  <tbody id="tb"></tbody><tfoot><tr><td colspan="4">TOTAL NOMINAL</td><td class="num" id="tot">Rp 0</td><td colspan="${o.edit ? 4 : 3}"></td></tr></tfoot></table></div></main></div>`;
  const month = () => { const n = new Date(); $('#s').value = iso(new Date(n.getFullYear(), n.getMonth(), 1)); $('#e').value = iso(n); };
  month();
  $('#fl').onclick = trxLoad;
  $('#rs').onclick = () => { month(); $('#q').value = ''; TRX.pt = ''; [...$('#pts').children].forEach((x, i) => x.classList.toggle('on', i === 0)); trxLoad(); };
  $('#q').addEventListener('input', debounce(trxRender, 200));
  $('#pts').onclick = e => { const li = e.target.closest('li'); if (!li) return; TRX.pt = li.dataset.pt; [...$('#pts').children].forEach(x => x.classList.toggle('on', x === li)); trxRender(); };
  $('#tb').addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b && o.onAction) o.onAction(b.dataset.a, TRX.all.find(x => String(x.row) === b.dataset.r)); });
  apiGet('namapos').then(a => { $('#pts').insertAdjacentHTML('beforeend', a.map(p => `<li data-pt="${esc(p.nama_pos)}">${esc(p.nama_pos)}</li>`).join('')); }).catch(() => {});
  trxLoad();
}
