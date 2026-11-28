-- Jalankan sekali di Supabase SQL Editor.
-- blinds_code menampung kode khusus Blinds.
-- product_code menampung kode manual untuk Jenis Produk: Lainnya.
ALTER TABLE public.measurement_openings
  ADD COLUMN IF NOT EXISTS blinds_code TEXT,
  ADD COLUMN IF NOT EXISTS product_code TEXT;
