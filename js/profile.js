/* Form profil pengguna yang sedang login. */
function renderProfileForm(container) {
  const u = currentUser;
  container.innerHTML = `
    <form id="profileForm" class="form-grid" novalidate>
      <label>${u.role === 'admin' ? 'ID akun' : 'ID anggota'}<input value="${memberCode(u.member_code)}" disabled></label>
      <label>Tanggal bergabung<input value="${fmtDate(u.joined_at)}" disabled></label>
      <label>Nama lengkap<input name="full_name" maxlength="100" value="${esc(u.full_name)}" required></label>
      <label>Email<input value="${esc(u.email)}" disabled></label>
      <label>Nomor telepon<input type="tel" name="phone" maxlength="20" value="${esc(u.phone)}"></label>
      <label class="full">Alamat<textarea name="address" rows="2" maxlength="300">${esc(u.address)}</textarea></label>
      <div class="full"><button class="btn btn-primary">Simpan profil</button></div>
    </form>
    <h2 style="margin:1.4rem 0 .8rem">Ganti password</h2>
    <form id="passwordForm" class="form-grid" novalidate>
      <label>Password baru<input type="password" name="password" autocomplete="new-password"></label>
      <label>Ulangi password baru<input type="password" name="confirm" autocomplete="new-password"></label>
      <div class="full"><button class="btn btn-outline">Ubah password</button></div>
    </form>`;

  $('#profileForm', container).onsubmit = (e) => {
    e.preventDefault();
    const form = e.target;
    const data = {
      full_name: form.full_name.value.trim(),
      phone: form.phone.value.trim(),
      address: form.address.value.trim()
    };
    if (data.full_name.length < 3) return toast('Nama lengkap minimal 3 karakter.', 'error');
    if (data.phone && !/^\+?[0-9 -]{8,20}$/.test(data.phone)) return toast('Nomor telepon harus 8-20 digit.', 'error');
    withBusy($('button', form), async () => {
      currentUser = await q(db.from('profiles').update(data).eq('id', u.id).select().single());
      $('.who strong').textContent = currentUser.full_name;
      toast('Profil berhasil disimpan.');
    });
  };

  $('#passwordForm', container).onsubmit = (e) => {
    e.preventDefault();
    const form = e.target;
    const password = form.password.value;
    if (password.length < 8) return toast('Password minimal 8 karakter.', 'error');
    if (password !== form.confirm.value) return toast('Konfirmasi password tidak sama.', 'error');
    withBusy($('button', form), async () => {
      await q(db.auth.updateUser({ password }));
      form.reset();
      toast('Password berhasil diubah.');
    });
  };
}
