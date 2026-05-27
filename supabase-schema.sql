-- ─────────────────────────────────────────────────────────────────────────────
--  FamilyCash — Schema de Supabase
--  Ejecutá esto en: Supabase → SQL Editor → New query
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Tabla de usuarios (miembros de la familia) ────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id           UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  phone_number TEXT UNIQUE NOT NULL,        -- ej: "whatsapp:+5491123456789"
  user_name    TEXT NOT NULL DEFAULT 'Usuario',
  avatar       TEXT DEFAULT '👤',
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ── Tabla de gastos ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS expenses (
  id           UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  description  TEXT NOT NULL,
  amount       NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  category     TEXT NOT NULL DEFAULT 'other',
  phone_number TEXT NOT NULL,               -- quién cargó el gasto
  user_name    TEXT,
  expense_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source       TEXT DEFAULT 'manual',       -- 'manual' | 'whatsapp'
  created_at   TIMESTAMPTZ DEFAULT NOW(),

  -- Categorías válidas
  CONSTRAINT valid_category CHECK (
    category IN (
      'food', 'transport', 'health', 'education',
      'entertainment', 'home', 'clothing', 'services', 'other'
    )
  )
);

-- ── Tabla de presupuestos mensuales ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS budgets (
  id       UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  category TEXT NOT NULL,
  amount   NUMERIC(12, 2) NOT NULL DEFAULT 0,
  month    TEXT NOT NULL,                   -- ej: "2026-05"
  UNIQUE (category, month)
);

-- ── Índices para acelerar consultas ──────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_expenses_phone    ON expenses (phone_number);
CREATE INDEX IF NOT EXISTS idx_expenses_date     ON expenses (expense_date);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses (category);

-- ── Datos iniciales: presupuesto de mayo 2026 ─────────────────────────────────
INSERT INTO budgets (category, amount, month) VALUES
  ('food',          40000, '2026-05'),
  ('transport',     15000, '2026-05'),
  ('health',        10000, '2026-05'),
  ('education',     20000, '2026-05'),
  ('entertainment',  8000, '2026-05'),
  ('home',          25000, '2026-05'),
  ('clothing',      10000, '2026-05'),
  ('services',      12000, '2026-05'),
  ('other',          5000, '2026-05')
ON CONFLICT (category, month) DO NOTHING;

-- ── Vista útil: gastos del mes actual con nombre de usuario ───────────────────
CREATE OR REPLACE VIEW expenses_this_month AS
  SELECT
    e.id,
    e.description,
    e.amount,
    e.category,
    e.user_name,
    e.expense_date,
    e.source,
    u.user_name AS user_display_name,
    u.avatar
  FROM expenses e
  LEFT JOIN users u ON u.phone_number = e.phone_number
  WHERE date_trunc('month', e.expense_date) = date_trunc('month', NOW());
