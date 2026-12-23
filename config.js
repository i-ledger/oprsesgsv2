// config.js — dipakai semua halaman
const API_ENDPOINT = "https://script.google.com/macros/s/AKfycbxIh3GDGXAnatkGV4v1zqItW8k3wC4kDGizclOfbr7a3sET3FM1bBnWgm8A8kJ1qgMH/exec";

const $ = (s, r = document) => r.querySelector(s);

// Escape HTML: cegah XSS saat data sheet dimasukkan lewat innerHTML
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupiah = n => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');

function getAPIUrl(action, extra = '') {
  return `${API_ENDPOINT}?action=${action}&token=${encodeURIComponent(localStorage.getItem("token") || '')}${extra}`;
}
async function _json(res) {
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const d = await res.json();
  if (d && d.status === 'unauthorized') { logout(); throw new Error(d.message); }
  if (d && d.status === 'error') throw new Error(d.message);
  return d;
}
// POST ke GAS (text/plain = tanpa preflight CORS); token ikut di body
async function apiPost(action, body) {
  return _json(await fetch(API_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ...body, action, token: localStorage.getItem('token') }) }));
}
async function apiGet(action, extra = '') { return _json(await fetch(getAPIUrl(action, extra))); }

// Spinner & toast (butuh <div id="spin"><i></i></div> dan <div id="toast"></div>)
function spin(on) { const e = $('#spin'); if (e) e.classList.toggle('on', !!on); }
let _t;
function toast(msg) {
  const e = $('#toast'); if (!e) return alert(msg);
  e.textContent = msg; e.classList.add('on');
  clearTimeout(_t); _t = setTimeout(() => e.classList.remove('on'), 2800);
}

function logout() { localStorage.clear(); location.href = 'login.html'; }

// Wajib login + auto logout saat tidak aktif (timer di-reset tiap aktivitas, bukan hitung mundur tetap)
// Wajib login + auto logout setelah 5 menit tidak aktif
function requireLogin(idleMinutes = 5) {
  const token = localStorage.getItem('token');
  if (localStorage.getItem('loggedIn') !== 'true' || !token) {
    location.replace('login.html'); return false;
  }

  const KEY = 'last_activity';
  const BATAS = idleMinutes * 60 * 1000;
  const tanda = token.slice(-12); // agar catatan sesi lama tidak ikut terpakai
  let selesai = false, terakhirTulis = 0;

  const simpan = () => {
    terakhirTulis = Date.now();
    localStorage.setItem(KEY, tanda + '|' + terakhirTulis);
  };

  // true = sesi sudah berakhir
  const cek = () => {
    if (selesai) return true;
    const [s, t] = (localStorage.getItem(KEY) || '').split('|');
    const habis = s === tanda && Date.now() - Number(t) >= BATAS;
    if (habis || !localStorage.getItem('token')) { selesai = true; logout(); }
    return selesai;
  };

  if (cek()) return false; // sudah lewat batas saat halaman dibuka

  const aktif = () => {
    if (cek()) return;     // cek dulu, baru perpanjang
    if (Date.now() - terakhirTulis >= 1000) simpan();
  };

  ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'scroll'].forEach(ev =>
    addEventListener(ev, aktif, { capture: true, passive: true })
  );
  document.addEventListener('visibilitychange', cek);
  addEventListener('pageshow', cek);
  setInterval(cek, 5000);
  simpan();
  return true;
}

// Debounce untuk filter/pencarian agar tidak lemot
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
