/* =====================================================
   KONFIGURASI SUPABASE - ganti dua nilai di bawah ini.
   Gunakan Publishable key (sb_publishable_...) atau anon key.
   JANGAN PERNAH memakai secret / service_role key di sini.
   ===================================================== */
const SUPABASE_URL = 'https://jjbnephcqgaemjzrjwjr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LyyBOhw4gW5quZ1rfmSRPg_Dy9qcyvv';

/* ---------- Klien ---------- */
function isSecretKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  try {
    const payload = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).role === 'service_role';
  } catch { return false; }
}

let configError = '';
if (!window.supabase) configError = 'Library Supabase gagal dimuat. Periksa koneksi internet Anda, lalu muat ulang.';
else if (SUPABASE_URL.includes('GANTI') || SUPABASE_KEY.includes('GANTI')) configError = 'Konfigurasi belum diisi. Buka file js/supabase.js lalu masukkan Project URL dan Publishable Key.';
else if (isSecretKey(SUPABASE_KEY)) configError = 'BERBAHAYA: Anda memasukkan secret/service_role key. Ganti dengan Publishable Key, lalu buat ulang (rotate) key rahasia tersebut.';

let db = null;
if (!configError) {
  try {
    db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true }
    });
  } catch (e) { configError = 'Konfigurasi Supabase tidak valid: ' + e.message; }
}

/* ---------- Utilitas ---------- */
const STATUS = {
  pending: 'Menunggu persetujuan', approved: 'Disetujui', rejected: 'Ditolak',
  borrowed: 'Sedang dipinjam', returned: 'Dikembalikan'
};

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayWIB = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '-';
const memberCode = (n) => 'AGT-' + String(n).padStart(5, '0');
const bookCode = (n) => 'BK-' + String(n).padStart(5, '0');
const lateDays = (loan) => loan.status === 'returned' ? loan.late_days
  : loan.status === 'borrowed' ? Math.max(0, Math.round((Date.parse(todayWIB()) - Date.parse(loan.due_date)) / 864e5)) : 0;
const badge = (status) => `<span class="badge b-${status}">${STATUS[status]}</span>`;
const coverUrl = (path) => db.storage.from('covers').getPublicUrl(path).data.publicUrl;
const coverHtml = (book) => book.cover_path
  ? `<img class="cover" src="${esc(coverUrl(book.cover_path))}" alt="Cover ${esc(book.title)}" loading="lazy">`
  : '<div class="cover"><i class="fa-solid fa-book"></i></div>';

function errorMessage(err) {
  const msg = err?.message || String(err);
  const code = err?.code;
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Tidak dapat terhubung ke server. Periksa internet dan Project URL.';
  if (/Invalid login credentials/i.test(msg)) return 'Email atau password salah.';
  if (/Email not confirmed/i.test(msg)) return 'Email belum dikonfirmasi. Periksa kotak masuk Anda.';
  if (/already registered|already been registered/i.test(msg)) return 'Email sudah terdaftar.';
  if (/rate limit/i.test(msg)) return 'Terlalu banyak percobaan. Coba lagi beberapa saat.';
  if (/JWT expired|Invalid API key/i.test(msg)) return 'Sesi atau API key tidak valid. Silakan login ulang dan periksa konfigurasi.';
  if (code === '23505') return /isbn/i.test(msg) ? 'ISBN sudah digunakan buku lain.' : 'Data yang sama sudah ada.';
  if (code === '23503') return 'Data ini masih dipakai (misalnya ada riwayat peminjaman), sehingga tidak dapat dihapus.';
  if (code === '23514') return 'Data tidak memenuhi aturan validasi.';
  if (code === '42501') return 'Anda tidak memiliki izin untuk tindakan ini.';
  if (code === 'PGRST205' || code === 'PGRST202' || code === '42P01') return 'Database belum disiapkan. Jalankan database/supabase.sql di SQL Editor.';
  return msg;
}

/** Jalankan query Supabase; lempar error bila gagal. */
async function q(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}
/** Ambil seluruh baris (Supabase membatasi 1000 baris per permintaan). */
async function fetchAll(makeQuery) {
  const rows = [];
  for (;;) {
    const part = await q(makeQuery().range(rows.length, rows.length + 999));
    rows.push(...part);
    if (part.length < 1000) return rows;
  }
}

function toast(message, type = 'success') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  // dialog modal berada di lapisan teratas, jadi notifikasi dipindah ke dalamnya
  (document.querySelector('dialog[open]') || document.body).append(box);
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = message;
  box.append(el);
  setTimeout(() => el.remove(), 4500);
}
const showError = (err) => { console.warn(err); toast(errorMessage(err), 'error'); };

function openModal(title, bodyHtml) {
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<div class="modal-head"><h2>${esc(title)}</h2>
    <button type="button" class="btn btn-outline btn-sm" data-close aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="modal-body">${bodyHtml}</div>`;
  document.body.append(dlg);
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) dlg.close(); });
  dlg.addEventListener('close', () => { const t = $('#toasts', dlg); if (t) document.body.append(t); dlg.remove(); });
  dlg.showModal();
  return dlg;
}

/** Dialog konfirmasi. Mengembalikan null bila batal, atau isi catatan (string) bila setuju. */
function confirmDialog(message, { danger = false, askReason = false, okText = 'Ya, lanjutkan' } = {}) {
  return new Promise((resolve) => {
    const dlg = openModal('Konfirmasi', `<p>${esc(message)}</p>
      ${askReason ? '<label style="margin-top:.8rem">Alasan (opsional)<input name="reason" maxlength="300"></label>' : ''}
      <div class="modal-actions"><button type="button" class="btn btn-outline" data-close>Batal</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okText)}</button></div>`);
    let result = null;
    $('[data-ok]', dlg).addEventListener('click', () => { result = $('[name=reason]', dlg)?.value.trim() ?? ''; dlg.close(); });
    dlg.addEventListener('close', () => resolve(result));
  });
}

/** Cegah klik ganda selama proses berjalan. */
async function withBusy(button, fn) {
  if (button.disabled) return;
  button.disabled = true;
  try { await fn(); } catch (e) { showError(e); } finally { button.disabled = false; }
}
