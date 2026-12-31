-- Selomukti Digital Printing - Sistem Informasi Pengelolaan Pesanan & Pemantauan Produksi
-- Skema database Supabase (Postgres). Jalankan di SQL Editor Supabase project Anda.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Tabel user (login) — role: desainer, produksi, admin
CREATE TABLE IF NOT EXISTS md_user (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('desainer','produksi','admin')),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Tabel pelanggan
CREATE TABLE IF NOT EXISTS md_pelanggan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  alamat TEXT,
  no_telp TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Tabel pesanan (alur produksi: 01 belum diproses -> 02 sedang dikerjakan -> 03 selesai)
CREATE TABLE IF NOT EXISTS md_pesanan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nomor_pesanan TEXT UNIQUE NOT NULL,
  nama_pelanggan TEXT NOT NULL,
  kontak TEXT,
  jenis_layanan TEXT,
  ukuran TEXT,
  jumlah INTEGER DEFAULT 0,
  harga_total REAL DEFAULT 0,
  catatan TEXT,
  prioritas TEXT DEFAULT 'normal',
  status_alur TEXT DEFAULT '01',
  created_at TIMESTAMPTZ DEFAULT now(),
  deadline DATE,
  jam_pengambilan TEXT
);

-- Tabel produksi (pencatatan langkah produksi per pesanan)
CREATE TABLE IF NOT EXISTS md_produksi (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pesanan_id UUID REFERENCES md_pesanan(id) ON DELETE CASCADE,
  current_step TEXT DEFAULT '01',
  catatan TEXT,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Seed default users (password: admin123 / desainer123 / produksi123)
INSERT INTO md_user (username, password_hash, role) VALUES
  ('admin',     crypt('admin123',     gen_salt('bf')), 'admin'),
  ('desainer',  crypt('desainer123',  gen_salt('bf')), 'desainer'),
  ('produksi',  crypt('produksi123',  gen_salt('bf')), 'produksi')
ON CONFLICT (username) DO NOTHING;

-- Index untuk query cepat
CREATE INDEX IF NOT EXISTS idx_md_pesanan_status ON md_pesanan(status_alur);
CREATE INDEX IF NOT EXISTS idx_md_pesanan_created ON md_pesanan(created_at);
CREATE INDEX IF NOT EXISTS idx_md_produksi_pesanan ON md_produksi(pesanan_id);
