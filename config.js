// config.js — dipakai semua halaman
const API_ENDPOINT = "https://script.google.com/macros/s/AKfycbwNb1jjM1yGeIss5qZ-1cEN9Oni4WdaKqTK5_iIlvxc4a6CszMsNBfOl9mZ8ovWWmtBCA/exec";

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
function requireLogin(idleMinutes = 30) {
  if (localStorage.getItem('loggedIn') !== 'true' || !localStorage.getItem('token')) {
    location.replace('login.html'); return false;
  }
  let t;
  const reset = () => { clearTimeout(t); t = setTimeout(logout, idleMinutes * 60 * 1000); };
  ['click', 'keydown', 'touchstart', 'scroll'].forEach(ev => addEventListener(ev, reset, { passive: true }));
  reset();
  return true;
}

// Debounce untuk filter/pencarian agar tidak lemot
const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
