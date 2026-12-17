-- =====================================================================
--  PERPUSTAKAAN DIGITAL - Skema Database Supabase (PostgreSQL)
--  Jalankan SELURUH file ini di Supabase > SQL Editor > New query > Run.
--  Aman dijalankan ulang (data yang sudah ada tidak dihapus).
-- =====================================================================
begin;

-- ---------- TABEL ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  member_code bigint generated always as identity unique,
  full_name   text not null default '' check (char_length(full_name) <= 100),
  email       text not null,
  phone       text not null default '' check (char_length(phone) <= 20),
  address     text not null default '' check (char_length(address) <= 300),
  role        text not null default 'member' check (role in ('admin','member')),
  is_active   boolean not null default true,
  joined_at   date not null default ((now() at time zone 'Asia/Jakarta')::date),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.books (
  id             uuid primary key default gen_random_uuid(),
  book_code      bigint generated always as identity unique,
  title          text not null check (char_length(btrim(title)) between 1 and 200),
  author         text not null check (char_length(btrim(author)) between 1 and 150),
  publisher      text not null default '' check (char_length(publisher) <= 150),
  published_year int check (published_year between 1000 and 2100),
  category_id    uuid references public.categories(id) on delete restrict,
  isbn           text unique check (isbn ~ '^[0-9Xx -]{10,20}$'),
  stock          int not null default 0 check (stock >= 0),   -- eksemplar yang TERSEDIA di rak
  description    text not null default '' check (char_length(description) <= 3000),
  cover_path     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Satu baris peminjaman = satu buku, sehingga tabel loan_items tidak diperlukan.
create table if not exists public.loans (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references public.profiles(id) on delete restrict,
  book_id      uuid not null references public.books(id) on delete restrict,
  status       text not null default 'pending'
               check (status in ('pending','approved','rejected','borrowed','returned')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by uuid references public.profiles(id) on delete set null,
  loan_date    date,
  due_date     date,
  return_date  date,
  late_days    int not null default 0 check (late_days >= 0),
  notes        text not null default '' check (char_length(notes) <= 300),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (status not in ('borrowed','returned') or (loan_date is not null and due_date is not null)),
  check (status <> 'returned' or return_date is not null)
);

create table if not exists public.app_settings (
  id               int primary key default 1 check (id = 1),
  loan_days        int not null default 7 check (loan_days between 1 and 90),
  max_active_loans int not null default 3 check (max_active_loans between 1 and 20),
  updated_at       timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict do nothing;

-- ---------- INDEX ----------
create unique index if not exists categories_name_uq on public.categories (lower(btrim(name)));
create index if not exists books_category_idx on public.books (category_id);
create index if not exists books_title_idx    on public.books (title);
create index if not exists loans_member_idx   on public.loans (member_id);
create index if not exists loans_book_idx     on public.loans (book_id);
create index if not exists loans_status_idx   on public.loans (status);
-- Anggota tidak bisa punya dua permintaan/pinjaman aktif untuk buku yang sama
create unique index if not exists loans_one_active_uq on public.loans (member_id, book_id)
  where status in ('pending','approved','borrowed');

-- ---------- FUNGSI BANTU ----------
create or replace function public.today_wib() returns date
language sql stable set search_path = '' as
$$ select (now() at time zone 'Asia/Jakarta')::date $$;

-- SECURITY DEFINER mencegah rekursi RLS pada tabel profiles
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles
                  where id = auth.uid() and role = 'admin' and is_active) $$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = auth.uid() and is_active) $$;

-- ---------- TRIGGER ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as
$$ begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','categories','books','loans','app_settings'] loop
    execute format('drop trigger if exists trg_updated_at on public.%I', t);
    execute format('create trigger trg_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- Buat profil otomatis saat registrasi. Role SELALU 'member'.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  insert into public.profiles (id, email, full_name, phone, address)
  values (new.id, coalesce(new.email,''),
          left(coalesce(new.raw_user_meta_data->>'full_name',''), 100),
          left(coalesce(new.raw_user_meta_data->>'phone',''), 20),
          left(coalesce(new.raw_user_meta_data->>'address',''), 300))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Profil untuk akun yang sudah ada sebelum SQL ini dijalankan
insert into public.profiles (id, email, full_name)
select id, coalesce(email,''), left(coalesce(raw_user_meta_data->>'full_name',''),100)
from auth.users on conflict (id) do nothing;

create or replace function public.protect_profile() returns trigger
language plpgsql security definer set search_path = '' as
$$
begin
  if auth.uid() is null then return new; end if;  -- SQL Editor (pemilik project)
  if not public.is_admin() and (new.role, new.is_active, new.email, new.joined_at)
       is distinct from (old.role, old.is_active, old.email, old.joined_at) then
    raise exception 'Anda tidak diizinkan mengubah data tersebut.';
  end if;
  if old.id = auth.uid() and old.is_active and not new.is_active then
    raise exception 'Anda tidak dapat menonaktifkan akun sendiri.';
  end if;
  return new;
end $$;

drop trigger if exists trg_protect_profile on public.profiles;
create trigger trg_protect_profile before update on public.profiles
for each row execute function public.protect_profile();

-- ---------- FUNGSI PEMINJAMAN & PENGEMBALIAN ----------
create or replace function public.request_loan(p_book_id uuid) returns uuid
language plpgsql security definer set search_path = '' as
$$
declare v_uid uuid := auth.uid(); v_stock int; v_max int; v_id uuid;
begin
  -- kunci profil agar dua klik bersamaan tidak melewati batas pinjaman
  perform 1 from public.profiles where id = v_uid and is_active and role = 'member' for update;
  if not found then raise exception 'Hanya anggota aktif yang dapat mengajukan peminjaman.'; end if;

  select stock into v_stock from public.books where id = p_book_id;
  if not found then raise exception 'Buku tidak ditemukan.'; end if;
  if v_stock < 1 then raise exception 'Stok buku sedang habis.'; end if;

  if exists (select 1 from public.loans where member_id = v_uid and book_id = p_book_id
             and status in ('pending','approved','borrowed')) then
    raise exception 'Anda sudah memiliki permintaan atau pinjaman aktif untuk buku ini.';
  end if;

  select max_active_loans into v_max from public.app_settings where id = 1;
  if (select count(*) from public.loans where member_id = v_uid
      and status in ('pending','approved','borrowed')) >= v_max then
    raise exception 'Batas % pinjaman aktif sudah tercapai.', v_max;
  end if;

  insert into public.loans (member_id, book_id) values (v_uid, p_book_id) returning id into v_id;
  return v_id;
end $$;

-- Menunggu -> Disetujui. Stok baru berkurang di sini.
create or replace function public.approve_loan(p_loan_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare l public.loans%rowtype;
begin
  if not public.is_admin() then raise exception 'Akses ditolak: khusus admin.'; end if;
  select * into l from public.loans where id = p_loan_id for update;
  if not found then raise exception 'Data peminjaman tidak ditemukan.'; end if;
  if l.status <> 'pending' then raise exception 'Permintaan ini sudah diproses.'; end if;
  if not exists (select 1 from public.profiles where id = l.member_id and is_active) then
    raise exception 'Akun anggota sedang nonaktif.';
  end if;

  update public.books set stock = stock - 1 where id = l.book_id and stock > 0;
  if not found then raise exception 'Stok buku habis, permintaan tidak dapat disetujui.'; end if;

  update public.loans set status = 'approved', processed_at = now(), processed_by = auth.uid()
  where id = p_loan_id;
end $$;

-- Menunggu/Disetujui -> Ditolak (stok dikembalikan bila sudah sempat disetujui)
create or replace function public.reject_loan(p_loan_id uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as
$$
declare l public.loans%rowtype;
begin
  if not public.is_admin() then raise exception 'Akses ditolak: khusus admin.'; end if;
  select * into l from public.loans where id = p_loan_id for update;
  if not found then raise exception 'Data peminjaman tidak ditemukan.'; end if;
  if l.status not in ('pending','approved') then raise exception 'Permintaan ini sudah diproses.'; end if;

  if l.status = 'approved' then
    update public.books set stock = stock + 1 where id = l.book_id;
  end if;
  update public.loans set status = 'rejected', processed_at = now(), processed_by = auth.uid(),
         notes = left(coalesce(p_reason,''), 300)
  where id = p_loan_id;
end $$;

-- Disetujui -> Sedang dipinjam. Tanggal pinjam & jatuh tempo otomatis.
create or replace function public.handover_loan(p_loan_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
declare l public.loans%rowtype; v_days int;
begin
  if not public.is_admin() then raise exception 'Akses ditolak: khusus admin.'; end if;
  select * into l from public.loans where id = p_loan_id for update;
  if not found then raise exception 'Data peminjaman tidak ditemukan.'; end if;
  if l.status <> 'approved' then raise exception 'Hanya pinjaman berstatus Disetujui yang dapat diserahkan.'; end if;
  if not exists (select 1 from public.profiles where id = l.member_id and is_active) then
    raise exception 'Akun anggota sedang nonaktif.';
  end if;

  select loan_days into v_days from public.app_settings where id = 1;
  update public.loans set status = 'borrowed', loan_date = public.today_wib(),
         due_date = public.today_wib() + v_days, processed_at = now(), processed_by = auth.uid()
  where id = p_loan_id;
end $$;

-- Sedang dipinjam -> Dikembalikan. Stok bertambah, keterlambatan dihitung.
create or replace function public.return_loan(p_loan_id uuid) returns int
language plpgsql security definer set search_path = '' as
$$
declare l public.loans%rowtype; v_late int;
begin
  if not public.is_admin() then raise exception 'Akses ditolak: khusus admin.'; end if;
  select * into l from public.loans where id = p_loan_id for update;
  if not found then raise exception 'Data peminjaman tidak ditemukan.'; end if;
  if l.status <> 'borrowed' then raise exception 'Pinjaman ini tidak sedang dipinjam atau sudah dikembalikan.'; end if;

  v_late := greatest(public.today_wib() - l.due_date, 0);
  update public.loans set status = 'returned', return_date = public.today_wib(),
         late_days = v_late, processed_at = now(), processed_by = auth.uid()
  where id = p_loan_id;
  update public.books set stock = stock + 1 where id = l.book_id;
  return v_late;
end $$;

create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = '' as
$$
begin
  if not public.is_admin() then raise exception 'Akses ditolak: khusus admin.'; end if;
  return json_build_object(
    'books',     (select count(*) from public.books),
    'members',   (select count(*) from public.profiles where role = 'member'),
    'loans',     (select count(*) from public.loans),
    'available', (select coalesce(sum(stock),0) from public.books),
    'borrowed',  (select count(*) from public.loans where status = 'borrowed'),
    'approved',  (select count(*) from public.loans where status = 'approved'),
    'pending',   (select count(*) from public.loans where status = 'pending'),
    'overdue',   (select count(*) from public.loans where status = 'borrowed' and due_date < public.today_wib())
  );
end $$;

-- Hapus anggota permanen (hanya bila belum punya riwayat peminjaman)
create or replace function public.delete_member(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as
$$
begin
  if not public.is_admin() then raise exception 'Akses ditolak: khusus admin.'; end if;
  if not exists (select 1 from public.profiles where id = p_member_id and role = 'member') then
    raise exception 'Anggota tidak ditemukan atau akun tersebut adalah admin.';
  end if;
  if exists (select 1 from public.loans where member_id = p_member_id) then
    raise exception 'Anggota memiliki riwayat peminjaman. Nonaktifkan saja akunnya.';
  end if;
  delete from auth.users where id = p_member_id;
end $$;

-- ---------- ROW LEVEL SECURITY ----------
alter table public.profiles     enable row level security;
alter table public.categories   enable row level security;
alter table public.books        enable row level security;
alter table public.loans        enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using ((id = auth.uid() and public.is_active_user()) or public.is_admin())
  with check ((id = auth.uid() and public.is_active_user()) or public.is_admin());

drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories for select to authenticated
  using (public.is_active_user());
drop policy if exists categories_admin on public.categories;
create policy categories_admin on public.categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists books_select on public.books;
create policy books_select on public.books for select to authenticated
  using (public.is_active_user());
drop policy if exists books_admin on public.books;
create policy books_admin on public.books for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- loans: hanya SELECT. Semua perubahan wajib lewat fungsi di atas.
drop policy if exists loans_select on public.loans;
create policy loans_select on public.loans for select to authenticated
  using ((member_id = auth.uid() and public.is_active_user()) or public.is_admin());

drop policy if exists settings_select on public.app_settings;
create policy settings_select on public.app_settings for select to authenticated
  using (public.is_active_user());
drop policy if exists settings_update on public.app_settings;
create policy settings_update on public.app_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- HAK AKSES DATA API (wajib di project Supabase baru) ----------
grant usage on schema public to anon, authenticated;
revoke all on public.profiles, public.categories, public.books, public.loans, public.app_settings
  from anon, authenticated;
grant select on public.profiles, public.loans, public.app_settings to authenticated;
grant update (full_name, phone, address, is_active, joined_at) on public.profiles to authenticated;
grant select, insert, update, delete on public.categories, public.books to authenticated;
grant update (loan_days, max_active_loans) on public.app_settings to authenticated;

revoke execute on function
  public.is_admin(), public.is_active_user(), public.request_loan(uuid), public.approve_loan(uuid),
  public.reject_loan(uuid,text), public.handover_loan(uuid), public.return_loan(uuid),
  public.admin_stats(), public.delete_member(uuid), public.handle_new_user(), public.protect_profile()
  from public, anon, authenticated;
grant execute on function
  public.is_admin(), public.is_active_user(), public.request_loan(uuid), public.approve_loan(uuid),
  public.reject_loan(uuid,text), public.handover_loan(uuid), public.return_loan(uuid),
  public.admin_stats(), public.delete_member(uuid)
  to authenticated;

-- ---------- STORAGE (cover buku) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers','covers', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists covers_admin_select on storage.objects;
create policy covers_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'covers' and public.is_admin());
drop policy if exists covers_admin_insert on storage.objects;
create policy covers_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'covers' and public.is_admin());
drop policy if exists covers_admin_delete on storage.objects;
create policy covers_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and public.is_admin());

-- ---------- KATEGORI AWAL (boleh diubah/dihapus dari menu Pengaturan) ----------
insert into public.categories (name)
select v from (values ('Fiksi'),('Non-Fiksi'),('Teknologi'),('Sains'),('Sejarah'),('Pendidikan')) as s(v)
where not exists (select 1 from public.categories);

commit;

notify pgrst, 'reload schema';
