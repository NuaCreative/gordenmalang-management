-- =========================================================
-- MIGRASI: Kode Gorden, Kode Vitrase, dan Rel (halaman Pengukuran)
-- Jalankan SEKALI di Supabase > SQL Editor.
-- Aman dijalankan ulang (memakai IF NOT EXISTS).
-- Data lama tidak diubah.
-- =========================================================

alter table public.measurement_rooms
    add column if not exists default_curtain_code text,
    add column if not exists default_vitrase_code text,
    add column if not exists default_rail text;

alter table public.measurement_openings
    add column if not exists curtain_code text,
    add column if not exists vitrase_code text,
    add column if not exists rail text;

-- Muat ulang cache skema API agar kolom baru langsung terbaca
notify pgrst, 'reload schema';