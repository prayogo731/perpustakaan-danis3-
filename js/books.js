/* Data Buku (admin) dan Katalog Buku (anggota). */
let books = [], categories = [], myActive = new Set();
const isAdmin = () => currentUser.role === 'admin';

async function loadBooks() {
  [books, categories] = await Promise.all([
    fetchAll(() => db.from('books').select('*, categories(name)').order('title').order('id')),
    q(db.from('categories').select('id,name').order('name'))
  ]);
  if (!isAdmin()) {
    const rows = await q(db.from('loans').select('book_id').eq('member_id', currentUser.id).in('status', ['pending', 'approved', 'borrowed']));
    myActive = new Set(rows.map((r) => r.book_id));
  }
}

function borrowButton(b) {
  if (myActive.has(b.id)) return '<button class="btn btn-outline btn-sm" disabled>Sudah diajukan</button>';
  if (b.stock < 1) return '<button class="btn btn-outline btn-sm" disabled>Stok habis</button>';
  return `<button class="btn btn-primary btn-sm" data-borrow="${b.id}">Pinjam</button>`;
}

function renderList() {
  const term = $('#search').value.trim().toLowerCase();
  const cat = $('#category').value;
  const list = books.filter((b) => {
    // anggota mencari berdasarkan judul; admin juga bisa penulis, penerbit, ISBN, ID
    const hay = isAdmin() ? [b.title, b.author, b.publisher, b.isbn, bookCode(b.book_code)].join(' ') : b.title;
    return hay.toLowerCase().includes(term) && (!cat || b.category_id === cat);
  });
  const box = $('#list');
  if (!list.length) { box.innerHTML = '<div class="panel empty">Tidak ada buku yang ditemukan.</div>'; return; }

  if (isAdmin()) {
    box.innerHTML = `<div class="panel table-wrap"><table class="responsive">
      <thead><tr><th>Cover</th><th>ID</th><th>Judul</th><th>Penulis</th><th>Kategori</th><th>Stok</th><th>Aksi</th></tr></thead><tbody>
      ${list.map((b) => `<tr>
        <td data-label="Cover">${coverHtml(b)}</td><td data-label="ID">${bookCode(b.book_code)}</td>
        <td data-label="Judul">${esc(b.title)}</td><td data-label="Penulis">${esc(b.author)}</td>
        <td data-label="Kategori">${esc(b.categories?.name || '-')}</td><td data-label="Stok">${b.stock}</td>
        <td data-label="Aksi"><div class="actions">
          <button class="btn btn-outline btn-sm" data-detail="${b.id}" aria-label="Detail"><i class="fa-solid fa-eye"></i></button>
          <button class="btn btn-outline btn-sm" data-edit="${b.id}" aria-label="Edit"><i class="fa-solid fa-pen"></i></button>
          <button class="btn btn-danger btn-sm" data-delete="${b.id}" aria-label="Hapus"><i class="fa-solid fa-trash"></i></button>
        </div></td></tr>`).join('')}
      </tbody></table></div>`;
  } else {
    box.innerHTML = `<div class="book-grid">${list.map((b) => `<article class="book-card">
      ${coverHtml(b)}<div class="info"><strong>${esc(b.title)}</strong><span class="muted">${esc(b.author)}</span>
      <span class="muted">${esc(b.categories?.name || 'Tanpa kategori')} &middot; Stok ${b.stock}</span>
      <div class="actions"><button class="btn btn-outline btn-sm" data-detail="${b.id}">Detail</button>${borrowButton(b)}</div></div>
    </article>`).join('')}</div>`;
  }
}

function showDetail(b) {
  openModal('Detail buku', `<div class="detail">${coverHtml(b)}<div>
    <h2>${esc(b.title)}</h2>
    <dl><dt>ID buku</dt><dd>${bookCode(b.book_code)}</dd><dt>Penulis</dt><dd>${esc(b.author)}</dd>
    <dt>Penerbit</dt><dd>${esc(b.publisher || '-')}</dd><dt>Tahun terbit</dt><dd>${b.published_year || '-'}</dd>
    <dt>Kategori</dt><dd>${esc(b.categories?.name || '-')}</dd><dt>ISBN</dt><dd>${esc(b.isbn || '-')}</dd>
    <dt>Stok tersedia</dt><dd>${b.stock}</dd></dl>
    <p>${esc(b.description || 'Belum ada deskripsi.')}</p>
    ${isAdmin() ? '' : `<div class="modal-actions">${borrowButton(b)}</div>`}
  </div></div>`).addEventListener('click', (e) => {
    const btn = e.target.closest('[data-borrow]');
    if (btn) borrow(btn, b, btn.closest('dialog'));
  });
}

async function borrow(button, b, dialog) {
  if (await confirmDialog(`Ajukan peminjaman buku "${b.title}"?`, { okText: 'Ajukan' }) === null) return;
  withBusy(button, async () => {
    await q(db.rpc('request_loan', { p_book_id: b.id }));
    dialog?.close();
    toast('Permintaan terkirim. Menunggu persetujuan admin.');
    await loadBooks(); renderList();
  });
}

function bookForm(b) {
  const v = (key) => esc(b?.[key] ?? '');
  const dlg = openModal(b ? 'Edit buku' : 'Tambah buku', `<form novalidate><div class="form-grid">
    ${b ? `<label class="full">ID buku<input value="${bookCode(b.book_code)}" disabled></label>` : ''}
    <label class="full">Judul buku *<input name="title" maxlength="200" value="${v('title')}"></label>
    <label>Penulis *<input name="author" maxlength="150" value="${v('author')}"></label>
    <label>Penerbit *<input name="publisher" maxlength="150" value="${v('publisher')}"></label>
    <label>Tahun terbit *<input type="number" name="published_year" min="1000" value="${v('published_year')}"></label>
    <label>Kategori *<select name="category_id"><option value="">Pilih kategori</option>
      ${categories.map((c) => `<option value="${c.id}" ${b?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label>ISBN<input name="isbn" maxlength="20" value="${v('isbn')}"></label>
    <label>Stok tersedia *<input type="number" name="stock" min="0" step="1" value="${b ? b.stock : 1}"></label>
    <label class="full">Deskripsi<textarea name="description" rows="3" maxlength="3000">${v('description')}</textarea></label>
    <label class="full">Cover buku (JPG/PNG/WEBP, maks. 2 MB)<input type="file" name="cover" accept="image/jpeg,image/png,image/webp"></label>
    </div><div class="modal-actions"><button type="button" class="btn btn-outline" data-close>Batal</button>
    <button type="submit" class="btn btn-primary">Simpan</button></div></form>`);

  $('form', dlg).onsubmit = (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const data = {
      title: f.title.value.trim(), author: f.author.value.trim(), publisher: f.publisher.value.trim(),
      published_year: Number(f.published_year.value), category_id: f.category_id.value,
      isbn: f.isbn.value.trim() || null, description: f.description.value.trim()
    };
    const stock = Number(f.stock.value);
    const file = f.cover.files[0];
    const maxYear = new Date().getFullYear() + 1;
    if (!data.title || !data.author || !data.publisher) return toast('Judul, penulis, dan penerbit wajib diisi.', 'error');
    if (!Number.isInteger(data.published_year) || data.published_year < 1000 || data.published_year > maxYear) return toast(`Tahun terbit harus 1000-${maxYear}.`, 'error');
    if (!data.category_id) return toast('Pilih kategori. Tambahkan di menu Pengaturan bila belum ada.', 'error');
    if (data.isbn && !/^[0-9Xx -]{10,20}$/.test(data.isbn)) return toast('ISBN harus 10-20 karakter (angka, X, spasi, atau strip).', 'error');
    if (f.stock.value === '' || !Number.isInteger(stock) || stock < 0) return toast('Stok harus bilangan bulat 0 atau lebih.', 'error');
    if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast('Cover harus JPG, PNG, atau WEBP.', 'error');
    if (file && file.size > 2 * 1024 * 1024) return toast('Ukuran cover maksimal 2 MB.', 'error');

    withBusy($('[type=submit]', e.target), async () => {
      let newPath = null;
      if (file) {
        newPath = `${crypto.randomUUID()}.${file.type.split('/')[1].replace('jpeg', 'jpg')}`;
        await q(db.storage.from('covers').upload(newPath, file, { contentType: file.type }));
        data.cover_path = newPath;
      }
      try {
        if (b) {
          // Stok hanya dikirim bila diubah, dan ditolak bila sudah berubah oleh peminjaman.
          let query = db.from('books');
          if (stock !== b.stock) data.stock = stock;
          query = query.update(data).eq('id', b.id);
          if (stock !== b.stock) query = query.eq('stock', b.stock);
          const rows = await q(query.select('id'));
          if (!rows.length) throw new Error('Stok atau data buku berubah saat Anda mengedit. Tutup form lalu buka kembali.');
        } else {
          await q(db.from('books').insert({ ...data, stock }));
        }
      } catch (err) {
        if (newPath) await db.storage.from('covers').remove([newPath]);
        throw err;
      }
      if (newPath && b?.cover_path) await db.storage.from('covers').remove([b.cover_path]);
      dlg.close();
      toast(b ? 'Buku berhasil diperbarui.' : 'Buku berhasil ditambahkan.');
      await loadBooks(); renderList();
    });
  };
}

async function deleteBook(button, b) {
  if (await confirmDialog(`Hapus buku "${b.title}"? Tindakan ini tidak dapat dibatalkan.`, { danger: true, okText: 'Hapus' }) === null) return;
  withBusy(button, async () => {
    await q(db.from('books').delete().eq('id', b.id).select('id').single());
    if (b.cover_path) await db.storage.from('covers').remove([b.cover_path]);
    toast('Buku berhasil dihapus.');
    await loadBooks(); renderList();
  });
}

initPage(async () => {
  setTitle(isAdmin() ? 'Data Buku' : 'Katalog Buku');
  await loadBooks();
  $('#content').innerHTML = `<div class="toolbar">
      <input type="search" id="search" aria-label="Cari buku" placeholder="${isAdmin() ? 'Cari judul, penulis, ISBN...' : 'Cari judul buku...'}">
      <select id="category" aria-label="Filter kategori"><option value="">Semua kategori</option>
        ${categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
      ${isAdmin() ? '<button class="btn btn-primary" id="addBook"><i class="fa-solid fa-plus"></i> Tambah Buku</button>' : ''}
    </div><div id="list"></div>`;
  $('#search').oninput = renderList;
  $('#category').onchange = renderList;
  if (isAdmin()) $('#addBook').onclick = () => bookForm(null);
  $('#list').onclick = (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const find = (id) => books.find((b) => b.id === id);
    const { detail, edit, borrow: borrowId } = btn.dataset;
    if (detail) showDetail(find(detail));
    else if (edit) bookForm(find(edit));
    else if (btn.dataset.delete) deleteBook(btn, find(btn.dataset.delete));
    else if (borrowId) borrow(btn, find(borrowId));
  };
  renderList();
});
