/* Autentikasi, pengecekan role, dan kerangka halaman (sidebar). */
const ROOT = document.body.dataset.access ? '../' : '';   // halaman di folder pages/
const PAGE = document.body.dataset.page;
let currentUser = null;   // baris dari tabel profiles
let leaving = false;

const homeFor = (role) => ROOT + (role === 'admin' ? 'pages/admin.html' : 'pages/anggota.html');
function go(url) { leaving = true; window.location.replace(url); }

const MENU = {
  admin: [
    ['admin.html', 'fa-gauge', 'Dashboard'], ['books.html', 'fa-book', 'Data Buku'],
    ['members.html', 'fa-users', 'Data Anggota'], ['loans.html', 'fa-hand-holding', 'Data Peminjaman'],
    ['loans.html#pengembalian', 'fa-rotate-left', 'Data Pengembalian'], ['history.html', 'fa-chart-column', 'Laporan'],
    ['admin.html#pengaturan', 'fa-gear', 'Pengaturan']
  ],
  member: [
    ['anggota.html', 'fa-gauge', 'Dashboard'], ['books.html', 'fa-book', 'Katalog Buku'],
    ['loans.html', 'fa-hand-holding', 'Peminjaman Saya'], ['history.html', 'fa-clock-rotate-left', 'Riwayat Peminjaman'],
    ['anggota.html#profil', 'fa-user', 'Profil Saya']
  ]
};

function fatal(message, canLogout) {
  const box = document.getElementById('app') || $('main');
  box.className = 'splash';
  box.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i><p>${esc(message)}</p>
    <button class="btn btn-primary" id="retry">Coba lagi</button>
    ${canLogout ? '<button class="btn btn-outline" id="forceOut">Logout</button>' : ''}`;
  $('#retry').onclick = () => location.reload();
  if (canLogout) $('#forceOut').onclick = logout;
}

async function logout() {
  const { error } = await db.auth.signOut({ scope: 'local' });
  if (error) return showError(error);
  go(ROOT + 'login.html');
}

/** Sesi tersimpan + profil. Mengembalikan null bila belum login. */
async function loadUser() {
  const { data, error } = await db.auth.getSession();
  if (error) throw error;
  if (!data.session) return null;
  const profile = await q(db.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle());
  if (!profile) throw new Error('Profil akun tidak ditemukan. Pastikan database/supabase.sql sudah dijalankan.');
  return profile;
}

async function rejectInactive() {
  await db.auth.signOut({ scope: 'local' });
  sessionStorage.setItem('authMessage', 'Akun Anda dinonaktifkan. Hubungi admin perpustakaan.');
}

function renderShell(title) {
  const current = location.pathname.split('/').pop();
  const links = MENU[currentUser.role].map(([href, icon, label]) =>
    `<a href="${href}" data-href="${href}"><i class="fa-solid ${icon}"></i>${label}</a>`).join('');
  const app = $('#app');
  app.className = '';
  app.innerHTML = `
    <aside class="sidebar">
      <div class="brand"><i class="fa-solid fa-book-open-reader"></i><span>PERPUSTAKAAN<br>DIGITAL</span></div>
      <nav>${links}<button type="button" id="logoutBtn"><i class="fa-solid fa-right-from-bracket"></i>Logout</button></nav>
    </aside>
    <div class="backdrop"></div>
    <div class="main">
      <header class="topbar">
        <button type="button" class="btn btn-outline menu-btn" aria-label="Buka menu"><i class="fa-solid fa-bars"></i></button>
        <h1 id="pageTitle">${esc(title)}</h1>
        <div class="who"><strong>${esc(currentUser.full_name || currentUser.email)}</strong><br>
          <span class="muted">${currentUser.role === 'admin' ? 'Admin' : 'Anggota'}</span></div>
      </header>
      <main class="content" id="content"></main>
    </div>`;
  const markActive = () => app.querySelectorAll('[data-href]').forEach((a) => {
    a.classList.toggle('active', a.dataset.href === current + location.hash);
  });
  markActive();
  addEventListener('hashchange', () => { markActive(); document.body.classList.remove('menu-open'); });
  $('.menu-btn').onclick = () => document.body.classList.toggle('menu-open');
  $('.backdrop').onclick = () => document.body.classList.remove('menu-open');
  $('#logoutBtn').onclick = logout;
}
const setTitle = (t) => { $('#pageTitle').textContent = t; document.title = t + ' - Perpustakaan Digital'; };

/** Dipanggil oleh setiap halaman dashboard. */
async function initPage(render) {
  if (configError) return fatal(configError);
  try {
    const user = await loadUser();
    if (!user) return go(ROOT + 'login.html');
    if (!user.is_active) { await rejectInactive(); return go(ROOT + 'login.html'); }
    const access = document.body.dataset.access;
    if (access !== 'any' && access !== user.role) return go(homeFor(user.role));
    currentUser = user;
  } catch (e) {
    // Jangan redirect saat gagal memuat: inilah penyebab umum redirect berulang.
    console.warn(e);
    return fatal(errorMessage(e), true);
  }
  db.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && !leaving) go(ROOT + 'login.html');
  });
  renderShell('Memuat...');
  try { await render(); } catch (e) { showError(e); $('#content').innerHTML = `<div class="alert">${esc(errorMessage(e))}</div>`; }
}

/* ---------- Login & Registrasi ---------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function formMsg(text, type = '') {
  const el = $('#formMsg');
  el.textContent = text;
  el.className = 'alert ' + type;
  el.hidden = !text;
}

async function initAuthPage() {
  const form = $('#loginForm') || $('#registerForm');
  const button = $('button[type=submit]', form);
  if (configError) { formMsg(configError); button.disabled = true; form.onsubmit = (e) => e.preventDefault(); return; }

  const saved = sessionStorage.getItem('authMessage');
  if (saved) { formMsg(saved); sessionStorage.removeItem('authMessage'); }

  form.onsubmit = async (e) => {
    e.preventDefault();
    formMsg('');
    const f = Object.fromEntries(new FormData(form));
    const email = f.email.trim().toLowerCase();
    const isRegister = form.id === 'registerForm';

    if (!EMAIL_RE.test(email)) return formMsg('Masukkan alamat email yang valid.');
    if (!f.password) return formMsg('Password wajib diisi.');
    if (isRegister) {
      if (f.full_name.trim().length < 3) return formMsg('Nama lengkap minimal 3 karakter.');
      if (!/^\+?[0-9 -]{8,20}$/.test(f.phone.trim())) return formMsg('Nomor telepon harus 8-20 digit.');
      if (f.address.trim().length < 5) return formMsg('Alamat minimal 5 karakter.');
      if (f.password.length < 8) return formMsg('Password minimal 8 karakter.');
      if (f.password !== f.confirm) return formMsg('Konfirmasi password tidak sama.');
    }

    button.disabled = true;
    try {
      if (isRegister) {
        const data = await q(db.auth.signUp({
          email, password: f.password,
          options: { data: { full_name: f.full_name.trim(), phone: f.phone.trim(), address: f.address.trim() } }
        }));
        if (!data.session) {
          if (data.user?.identities?.length === 0) return formMsg('Email sudah terdaftar.');
          form.reset();
          return formMsg('Registrasi berhasil. Cek email Anda untuk konfirmasi, lalu login.', 'success');
        }
      } else {
        await q(db.auth.signInWithPassword({ email, password: f.password }));
      }
      const user = await loadUser();
      if (!user.is_active) { await rejectInactive(); sessionStorage.removeItem('authMessage'); return formMsg('Akun Anda dinonaktifkan. Hubungi admin perpustakaan.'); }
      go(homeFor(user.role));
    } catch (err) {
      formMsg(errorMessage(err));
    } finally {
      button.disabled = false;
    }
  };

  // Sudah login? langsung ke dashboard
  try {
    const user = await loadUser();
    if (user?.is_active) go(homeFor(user.role));
    else if (user) { await rejectInactive(); }
  } catch (e) { formMsg(errorMessage(e)); }
}

if (PAGE === 'login' || PAGE === 'register') initAuthPage();
if (PAGE === 'index') {
  (async () => {
    if (configError) return fatal(configError);
    try {
      const user = await loadUser();
      if (user && !user.is_active) await rejectInactive();
      go(user?.is_active ? homeFor(user.role) : 'login.html');
    } catch (e) { fatal(errorMessage(e), true); }
  })();
}
