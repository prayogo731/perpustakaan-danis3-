/* Dashboard admin, pengaturan, dan dashboard anggota. */
const statCard = (icon, value, label) =>
  `<div class="stat"><i class="fa-solid ${icon}"></i><strong>${esc(value)}</strong><span>${label}</span></div>`;

async function renderAdminDashboard() {
  setTitle('Dashboard');
  const [s, latest] = await Promise.all([
    q(db.rpc('admin_stats')),
    q(db.from('loans').select('*, books(title), member:profiles!loans_member_id_fkey(full_name,email)')
      .order('requested_at', { ascending: false }).limit(5))
  ]);
  if (location.hash === '#pengaturan') return;
  $('#content').innerHTML = `
    <div class="stats">
      ${statCard('fa-book', s.books, 'Total buku (judul)')}
      ${statCard('fa-users', s.members, 'Total anggota')}
      ${statCard('fa-hand-holding', s.loans, 'Total peminjaman')}
      ${statCard('fa-circle-check', s.available, 'Eksemplar tersedia')}
      ${statCard('fa-book-open', s.borrowed, 'Sedang dipinjam')}
      ${statCard('fa-hourglass-half', s.pending, 'Menunggu persetujuan')}
      ${statCard('fa-box', s.approved, 'Disetujui, belum diambil')}
      ${statCard('fa-triangle-exclamation', s.overdue, 'Terlambat')}
    </div>
    <section class="panel"><h2>Permintaan terbaru</h2>
      ${latest.length ? `<div class="table-wrap"><table class="responsive">
        <thead><tr><th>Anggota</th><th>Buku</th><th>Diajukan</th><th>Status</th></tr></thead><tbody>
        ${latest.map((l) => `<tr><td data-label="Anggota">${esc(l.member?.full_name || l.member?.email)}</td>
          <td data-label="Buku">${esc(l.books?.title)}</td><td data-label="Diajukan">${fmtDate(l.requested_at)}</td>
          <td data-label="Status">${badge(l.status)}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="empty">Belum ada peminjaman.</p>'}
      <p style="margin-top:.8rem"><a href="loans.html">Kelola peminjaman &rarr;</a></p>
    </section>`;
}

async function renderSettings() {
  setTitle('Pengaturan');
  const [settings, categories] = await Promise.all([
    q(db.from('app_settings').select('*').eq('id', 1).single()),
    q(db.from('categories').select('id,name').order('name'))
  ]);
  if (location.hash !== '#pengaturan') return;
  $('#content').innerHTML = `
    <section class="panel"><h2>Aturan peminjaman</h2>
      <form id="settingsForm" class="form-grid" novalidate>
        <label>Lama peminjaman (hari)<input type="number" name="loan_days" min="1" max="90" value="${settings.loan_days}" required></label>
        <label>Maksimal pinjaman aktif per anggota<input type="number" name="max_active_loans" min="1" max="20" value="${settings.max_active_loans}" required></label>
        <div class="full"><button class="btn btn-primary">Simpan aturan</button></div>
      </form></section>
    <section class="panel"><h2>Kategori buku</h2>
      <form id="categoryForm" class="toolbar" novalidate>
        <input name="name" maxlength="60" placeholder="Nama kategori baru" aria-label="Nama kategori baru">
        <button class="btn btn-primary"><i class="fa-solid fa-plus"></i> Tambah</button>
      </form>
      <div class="chips">${categories.map((c) => `<span class="chip">${esc(c.name)}
        <button type="button" data-edit="${c.id}" data-name="${esc(c.name)}" aria-label="Ubah ${esc(c.name)}"><i class="fa-solid fa-pen"></i></button>
        <button type="button" data-del="${c.id}" data-name="${esc(c.name)}" aria-label="Hapus ${esc(c.name)}"><i class="fa-solid fa-trash"></i></button>
      </span>`).join('') || '<span class="muted">Belum ada kategori.</span>'}</div></section>
    <section class="panel"><h2>Profil saya</h2><div id="profileBox"></div></section>`;

  $('#settingsForm').onsubmit = (e) => {
    e.preventDefault();
    const form = e.target;
    const days = Number(form.loan_days.value), max = Number(form.max_active_loans.value);
    if (!Number.isInteger(days) || days < 1 || days > 90) return toast('Lama peminjaman harus 1-90 hari.', 'error');
    if (!Number.isInteger(max) || max < 1 || max > 20) return toast('Maksimal pinjaman harus 1-20.', 'error');
    withBusy($('button', form), async () => {
      await q(db.from('app_settings').update({ loan_days: days, max_active_loans: max }).eq('id', 1).select().single());
      toast('Aturan peminjaman disimpan.');
    });
  };
  $('#categoryForm').onsubmit = (e) => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    if (!name) return toast('Nama kategori wajib diisi.', 'error');
    withBusy($('button', e.target), async () => {
      await q(db.from('categories').insert({ name }));
      toast('Kategori ditambahkan.');
      await renderSettings();
    });
  };
  $('.chips').onclick = async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const { edit, del, name } = btn.dataset;
    if (edit) {
      const dlg = openModal('Ubah kategori', `<form novalidate><label>Nama kategori<input name="name" maxlength="60" value="${esc(name)}"></label>
        <div class="modal-actions"><button class="btn btn-primary">Simpan</button></div></form>`);
      $('form', dlg).onsubmit = (ev) => {
        ev.preventDefault();
        const value = ev.target.elements.name.value.trim();
        if (!value) return toast('Nama kategori wajib diisi.', 'error');
        withBusy($('button', ev.target), async () => {
          await q(db.from('categories').update({ name: value }).eq('id', edit).select().single());
          dlg.close(); toast('Kategori diperbarui.'); await renderSettings();
        });
      };
    } else if (await confirmDialog(`Hapus kategori "${name}"?`, { danger: true }) !== null) {
      withBusy(btn, async () => {
        await q(db.from('categories').delete().eq('id', del).select().single());
        toast('Kategori dihapus.'); await renderSettings();
      });
    }
  };
  renderProfileForm($('#profileBox'));
}

async function renderMemberDashboard() {
  setTitle('Dashboard');
  const [loans, books] = await Promise.all([
    fetchAll(() => db.from('loans').select('*, books(title)').eq('member_id', currentUser.id).order('requested_at', { ascending: false })),
    fetchAll(() => db.from('books').select('stock').order('id'))
  ]);
  if (location.hash === '#profil') return;
  const count = (s) => loans.filter((l) => l.status === s).length;
  const active = loans.filter((l) => ['pending', 'approved', 'borrowed'].includes(l.status));
  $('#content').innerHTML = `
    <div class="stats">
      ${statCard('fa-book', books.filter((b) => b.stock > 0).length, 'Judul tersedia')}
      ${statCard('fa-hourglass-half', count('pending'), 'Menunggu persetujuan')}
      ${statCard('fa-book-open', count('borrowed'), 'Sedang dipinjam')}
      ${statCard('fa-rotate-left', count('returned'), 'Sudah dikembalikan')}
      ${statCard('fa-triangle-exclamation', loans.filter((l) => l.status === 'borrowed' && lateDays(l) > 0).length, 'Terlambat')}
    </div>
    <section class="panel"><h2>Status peminjaman aktif</h2>
      ${active.length ? `<div class="table-wrap"><table class="responsive"><thead><tr><th>Buku</th><th>Status</th><th>Jatuh tempo</th></tr></thead><tbody>
        ${active.map((l) => `<tr><td data-label="Buku">${esc(l.books?.title)}</td><td data-label="Status">${badge(l.status)}</td>
          <td data-label="Jatuh tempo">${fmtDate(l.due_date)}${lateDays(l) ? ` <span class="badge b-off">Terlambat ${lateDays(l)} hari</span>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="empty">Belum ada peminjaman aktif.</p>'}
      <p style="margin-top:.8rem"><a href="books.html">Lihat katalog buku &rarr;</a></p>
    </section>`;
}

initPage(async () => {
  const route = async () => {
    if (currentUser.role === 'admin') return location.hash === '#pengaturan' ? renderSettings() : renderAdminDashboard();
    if (location.hash === '#profil') {
      setTitle('Profil Saya');
      $('#content').innerHTML = '<section class="panel"><div id="profileBox"></div></section>';
      return renderProfileForm($('#profileBox'));
    }
    return renderMemberDashboard();
  };
  addEventListener('hashchange', () => route().catch(showError));
  await route();
});
