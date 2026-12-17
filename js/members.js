/* Manajemen anggota (admin). */
let members = [];

async function loadMembers() {
  members = await fetchAll(() => db.from('profiles').select('*').eq('role', 'member').order('full_name').order('id'));
}

function renderMembers() {
  const term = $('#search').value.trim().toLowerCase();
  const state = $('#state').value;
  const list = members.filter((m) =>
    [m.full_name, m.email, m.phone, m.address, memberCode(m.member_code)].join(' ').toLowerCase().includes(term) &&
    (!state || String(m.is_active) === state));
  $('#list').innerHTML = list.length ? `<div class="table-wrap"><table class="responsive">
    <thead><tr><th>ID</th><th>Nama</th><th>Email</th><th>Telepon</th><th>Bergabung</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
    ${list.map((m) => `<tr><td data-label="ID">${memberCode(m.member_code)}</td><td data-label="Nama">${esc(m.full_name || '-')}</td>
      <td data-label="Email">${esc(m.email)}</td><td data-label="Telepon">${esc(m.phone || '-')}</td>
      <td data-label="Bergabung">${fmtDate(m.joined_at)}</td>
      <td data-label="Status"><span class="badge ${m.is_active ? 'b-on' : 'b-off'}">${m.is_active ? 'Aktif' : 'Nonaktif'}</span></td>
      <td data-label="Aksi"><div class="actions">
        <button class="btn btn-outline btn-sm" data-act="detail" data-id="${m.id}" aria-label="Detail"><i class="fa-solid fa-eye"></i></button>
        <button class="btn btn-outline btn-sm" data-act="edit" data-id="${m.id}" aria-label="Edit"><i class="fa-solid fa-pen"></i></button>
        <button class="btn btn-outline btn-sm" data-act="toggle" data-id="${m.id}">${m.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
        <button class="btn btn-danger btn-sm" data-act="delete" data-id="${m.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button>
      </div></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Tidak ada anggota yang ditemukan.</p>';
}

async function detailMember(m) {
  const loans = await q(db.from('loans').select('*, books(title)').eq('member_id', m.id).order('requested_at', { ascending: false }).limit(20));
  openModal('Detail anggota', `<dl>
    <dt>ID anggota</dt><dd>${memberCode(m.member_code)}</dd><dt>Nama lengkap</dt><dd>${esc(m.full_name || '-')}</dd>
    <dt>Email</dt><dd>${esc(m.email)}</dd><dt>Telepon</dt><dd>${esc(m.phone || '-')}</dd>
    <dt>Alamat</dt><dd>${esc(m.address || '-')}</dd><dt>Bergabung</dt><dd>${fmtDate(m.joined_at)}</dd>
    <dt>Status</dt><dd>${m.is_active ? 'Aktif' : 'Nonaktif'}</dd></dl>
    <h2 style="margin:1rem 0 .5rem">20 peminjaman terakhir</h2>
    ${loans.length ? loans.map((l) => `<p>${esc(l.books?.title)} ${badge(l.status)} <span class="muted">${fmtDate(l.requested_at)}</span></p>`).join('') : '<p class="muted">Belum ada peminjaman.</p>'}`);
}

function editMember(m) {
  const dlg = openModal('Ubah data anggota', `<form novalidate>
    <label>Nama lengkap<input name="full_name" maxlength="100" value="${esc(m.full_name)}"></label>
    <label>Email (dikelola Supabase Auth)<input value="${esc(m.email)}" disabled></label>
    <label>Nomor telepon<input name="phone" type="tel" maxlength="20" value="${esc(m.phone)}"></label>
    <label>Alamat<textarea name="address" rows="2" maxlength="300">${esc(m.address)}</textarea></label>
    <label>Tanggal bergabung<input name="joined_at" type="date" value="${esc(m.joined_at)}"></label>
    <div class="modal-actions"><button type="button" class="btn btn-outline" data-close>Batal</button><button type="submit" class="btn btn-primary">Simpan</button></div></form>`);
  $('form', dlg).onsubmit = (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const data = { full_name: f.full_name.value.trim(), phone: f.phone.value.trim(), address: f.address.value.trim(), joined_at: f.joined_at.value };
    if (data.full_name.length < 3) return toast('Nama lengkap minimal 3 karakter.', 'error');
    if (data.phone && !/^\+?[0-9 -]{8,20}$/.test(data.phone)) return toast('Nomor telepon harus 8-20 digit.', 'error');
    if (!data.joined_at) return toast('Tanggal bergabung wajib diisi.', 'error');
    withBusy($('[type=submit]', e.target), async () => {
      await q(db.from('profiles').update(data).eq('id', m.id).select('id').single());
      dlg.close(); toast('Data anggota diperbarui.');
      await loadMembers(); renderMembers();
    });
  };
}

initPage(async () => {
  setTitle('Data Anggota');
  await loadMembers();
  $('#content').innerHTML = `<div class="toolbar">
      <input type="search" id="search" placeholder="Cari nama, email, telepon, ID..." aria-label="Cari anggota">
      <select id="state" aria-label="Filter status"><option value="">Semua status</option><option value="true">Aktif</option><option value="false">Nonaktif</option></select>
    </div><p class="muted">Anggota baru mendaftar sendiri melalui halaman Registrasi.</p><section class="panel" id="list"></section>`;
  $('#search').oninput = renderMembers;
  $('#state').onchange = renderMembers;
  $('#list').onclick = async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const m = members.find((x) => x.id === btn.dataset.id);
    const act = btn.dataset.act;
    if (act === 'detail') return withBusy(btn, () => detailMember(m));
    if (act === 'edit') return editMember(m);
    const message = act === 'delete' ? `Hapus permanen akun ${m.email}?`
      : `${m.is_active ? 'Nonaktifkan' : 'Aktifkan'} akun ${m.email}?`;
    if (await confirmDialog(message, { danger: act === 'delete' || m.is_active }) === null) return;
    withBusy(btn, async () => {
      if (act === 'delete') await q(db.rpc('delete_member', { p_member_id: m.id }));
      else await q(db.from('profiles').update({ is_active: !m.is_active }).eq('id', m.id).select('id').single());
      toast(act === 'delete' ? 'Anggota dihapus.' : 'Status anggota diperbarui.');
      await loadMembers(); renderMembers();
    });
  };
  renderMembers();
});
