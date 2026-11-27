// crud.js — halaman tabel + tambah/ubah/hapus (generik, filter di sisi klien = cepat)
const pad2 = n => ('0' + n).slice(-2);
const fmtDate = v => {
  if (!v || v === '-') return '-';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(v)) return v;
  const d = new Date(v); return isNaN(d) ? esc(v) : `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const fmtDT = v => { const d = new Date(v); return isNaN(d) ? esc(v) : `${fmtDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fmtRp = v => (v === '' || v == null) ? '-' : rupiah(v);

function crudPage(c) {
  if (!requireLogin()) return;
  document.title = c.title + ' — i-Operasional';
  const ro = !!c.readOnly, W = c.cols.filter(x => !x.noWrite);
  let data = [], edit = -1; const maps = {}, hints = {};
  const toDMY = v => v.split('-').reverse().join('/');
  const toISO = v => {
    if (!v || v === '-') return '';
    const m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    const d = new Date(v); return isNaN(d) ? '' : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };
  $('#app').innerHTML = `
    <header class="bar"><div><h1>${esc(c.title)}</h1><div class="sub" id="cnt"></div></div>
      <div class="row">${ro ? '' : '<button class="btn" id="add">+ Tambah</button>'}
      ${c.import && !ro ? '<label class="btn ghost" style="margin:0;cursor:pointer">Import Excel<input id="xl" type="file" accept=".xlsx,.xls" hidden></label>' : ''}
      <a class="btn ghost" href="dashboard.html">Dashboard</a></div></header>
    <input id="q" placeholder="Cari…" style="margin-bottom:12px">
    <div class="tablebox"><table><thead><tr><th>No</th>${c.cols.map(x => `<th>${esc(x.label)}</th>`).join('')}${ro ? '' : '<th>Aksi</th>'}</tr></thead><tbody id="tb"></tbody></table></div>
    <dialog id="dlg"><form id="fm" class="grid"><h1 id="dt"></h1><div id="ff" class="grid"></div>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" id="cx">Batal</button><button class="btn" id="sv">Simpan</button></div></form></dialog>`;
  const tb = $('#tb'), dlg = $('#dlg');

  function render() {
    const q = $('#q').value.trim().toLowerCase(); let n = 0, html = '';
    data.forEach((r, i) => {
      if (q && !c.cols.some(x => String(r[x.k] ?? '').toLowerCase().includes(q))) return;
      n++;
      html += `<tr><td>${i + 1}</td>${c.cols.map(x => `<td>${x.mask ? '••••••' : x.fmt ? x.fmt(r[x.k], r) : esc(r[x.k])}</td>`).join('')}` +
        (ro ? '' : `<td class="row" style="flex-wrap:nowrap"><button class="btn ghost sm" data-a="e" data-i="${i}">Ubah</button><button class="btn bad sm" data-a="d" data-i="${i}">Hapus</button></td>`) + '</tr>';
    });
    tb.innerHTML = html || `<tr><td colspan="${c.cols.length + 2}" class="sub" style="text-align:center;padding:24px">Tidak ada data</td></tr>`;
    $('#cnt').textContent = `${n} dari ${data.length} data`;
  }
  async function load() {
    spin(true);
    try { const d = await apiGet(c.read, c.readExtra || ''); data = Array.isArray(d) ? d : []; render(); }
    catch (e) { toast('Gagal memuat: ' + e.message); } finally { spin(false); }
  }
  function openForm(i) {
    edit = i; const r = i >= 0 ? data[i] : {};
    $('#dt').textContent = (i >= 0 ? 'Ubah ' : 'Tambah ') + c.title;
    $('#ff').innerHTML = W.filter(x => !x.auto).map(x => {
      const v = x.type === 'date' ? toISO(r[x.k]) : (r[x.k] ?? '');
      const list = c.lookup && c.lookup.from === x.k ? ' list="dl"' : '';
      return `<div><label for="f_${x.k}">${esc(x.label)}${x.req ? ' *' : ''}</label><input id="f_${x.k}" type="${x.type || 'text'}"${list}${x.ro ? ' readonly' : ''} value="${esc(v)}" autocomplete="off">${c.hint && c.hint.from === x.k ? '<div class="hint" id="hint"></div>' : ''}</div>`;
    }).join('') + (c.lookup ? `<datalist id="dl">${Object.keys(maps).map(k => `<option value="${esc(k)}">`).join('')}</datalist>` : '');
    if (c.lookup) $('#f_' + c.lookup.from).addEventListener('input', e => { const t = $('#f_' + c.lookup.to); if (t) t.value = maps[e.target.value.trim().toUpperCase()] || maps[e.target.value] || ''; });
    if (c.hint) $('#f_' + c.hint.from).addEventListener('input', e => { const h = hints[e.target.value.trim().toUpperCase()]; $('#hint').textContent = h ? c.hint.show(h) : ''; });
    dlg.showModal();
  }
  $('#q').addEventListener('input', debounce(render, 200));
  $('#cx').onclick = () => dlg.close();
  if (!ro) {
    $('#add').onclick = () => openForm(-1);
    tb.addEventListener('click', async e => {
      const b = e.target.closest('button[data-a]'); if (!b) return; const i = +b.dataset.i;
      if (b.dataset.a === 'e') return openForm(i);
      if (!confirm('Yakin hapus data ini?')) return;
      spin(true);
      try { await apiPost('delete', { sheet: c.sheet, payload: { row: i + 2 } }); await load(); toast('Terhapus'); }
      catch (err) { toast('Gagal hapus: ' + err.message); } finally { spin(false); }
    });
    $('#fm').onsubmit = async e => {
      e.preventDefault();
      const vals = W.map(x => {
        if (x.auto) return ''; let v = ($('#f_' + x.k).value || '').trim();
        if (x.type === 'date') v = v ? toDMY(v) : '-';
        return x.up ? v.toUpperCase() : v;
      });
      const miss = W.find((x, i) => x.req && !vals[i]); if (miss) return toast(miss.label + ' wajib diisi');
      const out = c.beforeSave ? c.beforeSave(vals) : vals, bad = c.validate && c.validate(out); if (bad) return toast(bad);
      $('#sv').disabled = true; spin(true);
      try {
        await apiPost(edit < 0 ? 'add' : 'edit', { sheet: c.sheet, payload: edit < 0 ? { values: out } : { row: edit + 2, values: out } });
        dlg.close(); await load(); toast('Tersimpan');
      } catch (err) { toast('Gagal simpan: ' + err.message); } finally { $('#sv').disabled = false; spin(false); }
    };
    if (c.import) $('#xl').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return; spin(true);
      try {
        if (!window.XLSX) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.17.4/xlsx.full.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
        const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 })
          .filter(r => r[0] && r[1] && !/^(uraian|nama pangkalan)$/i.test(String(r[0]).trim()))
          .map(r => W.map((x, i) => x.up ? String(r[i] ?? '').trim().toUpperCase() : String(r[i] ?? '').trim()));
        if (!rows.length) throw new Error('File kosong / format kolom salah');
        await apiPost('addMany', { sheet: c.sheet, payload: { rows } }); await load(); toast(rows.length + ' baris diimpor');
      } catch (err) { toast('Import gagal: ' + err.message); } finally { spin(false); e.target.value = ''; }
    });
  }
  if (c.lookup) apiGet(c.lookup.read).then(a => a.forEach(r => maps[String(r.uraian).toUpperCase()] = r.pos)).catch(() => {});
  if (c.hint) apiGet(c.hint.read).then(a => a.forEach(r => hints[String(r[c.hint.key]).toUpperCase()] = r)).catch(() => {});
  load();
}
