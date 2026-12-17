/* Peminjaman, pengembalian, riwayat anggota, dan laporan admin. */
let loans = [];
const admin = () => currentUser.role === 'admin';
const returnsView = () => admin() && PAGE === 'loans' && location.hash === '#pengembalian';

async function loadLoans() {
  loans = await fetchAll(() => {
    let query = db.from('loans').select('*, books(title, author), member:profiles!loans_member_id_fkey(full_name, email, member_code)')
      .order('requested_at', { ascending: false }).order('id');
    if (!admin()) query = query.eq('member_id', currentUser.id);
    return query;
  });
}

const memberName = (l) => l.member?.full_name || l.member?.email || '-';
const lateBadge = (l) => lateDays(l) ? `<span class="badge b-off">Terlambat ${lateDays(l)} hari</span>`
  : (l.status === 'returned' ? 'Tepat waktu' : '-');

function actions(l) {
  if (!admin() || PAGE === 'history') return '';
  const b = (act, cls, text) => `<button class="btn ${cls} btn-sm" data-act="${act}" data-id="${l.id}">${text}</button>`;
  if (l.status === 'pending') return b('approve', 'btn-success', 'Setujui') + b('reject', 'btn-danger', 'Tolak');
  if (l.status === 'approved') return b('handover', 'btn-primary', 'Serahkan buku') + b('reject', 'btn-danger', 'Batalkan');
  if (l.status === 'borrowed') return b('return', 'btn-primary', 'Kembalikan');
  return '';
}

function filtered() {
  const term = $('#search').value.trim().toLowerCase();
  const status = $('#status').value;
  const from = $('#from')?.value, to = $('#to')?.value;
  return loans.filter((l) => {
    const requested = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(l.requested_at));
    return [l.books?.title, memberName(l), l.member?.email].join(' ').toLowerCase().includes(term)
      && (!status || (status === 'late' ? lateDays(l) > 0 : l.status === status))
      && (!from || requested >= from) && (!to || requested <= to);
  });
}

function renderTable() {
  const list = filtered();
  const showActions = admin() && PAGE === 'loans';
  if ($('#summary')) {
    const n = (s) => list.filter((l) => l.status === s).length;
    $('#summary').innerHTML = [['Total', list.length], ['Menunggu', n('pending')], ['Disetujui', n('approved')], ['Dipinjam', n('borrowed')],
      ['Dikembalikan', n('returned')], ['Ditolak', n('rejected')], ['Terlambat', list.filter((l) => lateDays(l) > 0).length]]
      .map(([label, value]) => `<div class="stat"><strong>${value}</strong><span>${label}</span></div>`).join('');
  }
  $('#list').innerHTML = list.length ? `<div class="table-wrap"><table class="responsive"><thead><tr>
    ${admin() ? '<th>Anggota</th>' : ''}<th>Buku</th><th>Diajukan</th><th>Tgl pinjam</th><th>Jatuh tempo</th><th>Tgl kembali</th>
    <th>Status</th><th>Keterlambatan</th>${showActions ? '<th>Aksi</th>' : ''}</tr></thead><tbody>
    ${list.map((l) => `<tr>${admin() ? `<td data-label="Anggota">${esc(memberName(l))}</td>` : ''}
      <td data-label="Buku">${esc(l.books?.title)}</td><td data-label="Diajukan">${fmtDate(l.requested_at)}</td>
      <td data-label="Tgl pinjam">${fmtDate(l.loan_date)}</td><td data-label="Jatuh tempo">${fmtDate(l.due_date)}</td>
      <td data-label="Tgl kembali">${fmtDate(l.return_date)}</td>
      <td data-label="Status"><div>${badge(l.status)}${l.notes ? `<div class="muted">${esc(l.notes)}</div>` : ''}</div></td>
      <td data-label="Keterlambatan">${lateBadge(l)}</td>
      ${showActions ? `<td data-label="Aksi"><div class="actions">${actions(l) || '-'}</div></td>` : ''}</tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Belum ada data.</p>';
}

function exportCsv() {
  const list = filtered();
  if (!list.length) return toast('Tidak ada data untuk diekspor.', 'error');
  // awalan ' mencegah teks dijalankan sebagai rumus di Excel
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const rows = [['Anggota', 'Email', 'Buku', 'Diajukan', 'Tgl Pinjam', 'Jatuh Tempo', 'Tgl Kembali', 'Status', 'Hari Terlambat'],
    ...list.map((l) => [memberName(l), l.member?.email, l.books?.title, l.requested_at.slice(0, 10), l.loan_date, l.due_date, l.return_date, STATUS[l.status], lateDays(l)])];
  const blob = new Blob(['﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `laporan-peminjaman-${todayWIB()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Laporan CSV diunduh.');
}

function renderPage() {
  const returns = returnsView();
  const report = admin() && PAGE === 'history';
  setTitle(PAGE === 'history' ? (admin() ? 'Laporan' : 'Riwayat Peminjaman')
    : returns ? 'Data Pengembalian' : admin() ? 'Data Peminjaman' : 'Peminjaman Saya');

  // Pilihan status sesuai halaman
  let options = Object.keys(STATUS);
  if (returns) options = ['borrowed', 'returned'];
  else if (PAGE === 'history' && !admin()) options = ['returned', 'rejected', 'borrowed', 'approved', 'pending'];
  else if (PAGE === 'loans' && !admin()) options = ['pending', 'approved', 'borrowed', 'rejected'];

  $('#content').innerHTML = `<div class="toolbar">
      <input type="search" id="search" aria-label="Cari" placeholder="${admin() ? 'Cari anggota atau buku...' : 'Cari judul buku...'}">
      <select id="status" aria-label="Filter status"><option value="">Semua status</option>
        ${options.map((s) => `<option value="${s}">${STATUS[s]}</option>`).join('')}<option value="late">Terlambat</option></select>
      ${report ? `<label>Dari<input type="date" id="from"></label><label>Sampai<input type="date" id="to"></label>
        <button class="btn btn-outline" id="csv"><i class="fa-solid fa-file-csv"></i> Unduh CSV</button>
        <button class="btn btn-outline" id="print"><i class="fa-solid fa-print"></i> Cetak</button>` : ''}
    </div>${report ? '<div class="stats" id="summary"></div>' : ''}<section class="panel" id="list"></section>`;

  // Data awal per halaman
  if (returns) $('#status').value = 'borrowed';
  ['#search', '#status', '#from', '#to'].forEach((s) => $(s) && ($(s).oninput = renderScoped));
  if (report) { $('#csv').onclick = exportCsv; $('#print').onclick = () => print(); }
  renderScoped();
}

/* Batasi data sesuai halaman, lalu tampilkan. */
let allLoans = [];
function renderScoped() {
  let scope = allLoans;
  if (returnsView()) scope = allLoans.filter((l) => l.status === 'borrowed' || l.status === 'returned');
  else if (PAGE === 'loans' && !admin()) scope = allLoans.filter((l) => l.status !== 'returned');
  loans = scope;
  renderTable();
}

async function reload() { await loadLoans(); allLoans = loans; renderScoped(); }

const ACTIONS = {
  approve:  { rpc: 'approve_loan',  ask: 'Setujui permintaan ini? Stok akan berkurang 1.', done: 'Peminjaman disetujui.' },
  reject:   { rpc: 'reject_loan',   ask: 'Tolak / batalkan peminjaman ini?', done: 'Peminjaman ditolak.' },
  handover: { rpc: 'handover_loan', ask: 'Buku sudah diserahkan ke anggota?', done: 'Status menjadi Sedang dipinjam.' },
  return:   { rpc: 'return_loan',   ask: 'Proses pengembalian buku ini?', done: 'Buku berhasil dikembalikan.' }
};

initPage(async () => {
  await loadLoans();
  allLoans = loans;
  renderPage();
  addEventListener('hashchange', renderPage);
  $('#content').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const action = ACTIONS[btn.dataset.act];
    const isReject = btn.dataset.act === 'reject';
    const answer = await confirmDialog(action.ask, { askReason: isReject, danger: isReject });
    if (answer === null) return;
    withBusy(btn, async () => {
      const args = { p_loan_id: btn.dataset.id };
      if (isReject) args.p_reason = answer;
      try {
        const result = await q(db.rpc(action.rpc, args));
        toast(btn.dataset.act === 'return' && result > 0 ? `Buku dikembalikan. Terlambat ${result} hari.` : action.done);
      } finally {
        await reload();   // segarkan juga bila gagal (misalnya sudah diproses admin lain)
      }
    });
  });
});
