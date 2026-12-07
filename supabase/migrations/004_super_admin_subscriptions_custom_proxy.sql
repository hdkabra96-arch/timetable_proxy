-- ============================================================
-- SchoolFlow Migration 004:
-- 1. Super Admin role & nullable school_id for platform owner
-- 2. Subscription Plans, School Subscriptions (7-day trial, monthly, annual), Payments
-- 3. Custom Principal Proxy Rules JSONB column
-- ============================================================

-- Allow super_admin role
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_code_check;
ALTER TABLE roles ADD CONSTRAINT roles_code_check CHECK (code IN ('super_admin', 'principal', 'timetable_admin', 'teacher'));

INSERT INTO roles (code, name, description, permissions) VALUES
  ('super_admin', 'Platform Super Admin', 'Full cross-school platform control, subscriptions, trials, and global activity monitoring', '["platform:*"]'::jsonb)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE users ALTER COLUMN school_id DROP NOT NULL;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_code_check;
ALTER TABLE users ADD CONSTRAINT users_role_code_check CHECK (role_code IN ('super_admin', 'principal', 'timetable_admin', 'teacher'));

-- Subscription Plans (managed exclusively by Super Admin)
CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('trial', 'monthly', 'annual')),
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  price_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  max_teachers INTEGER NOT NULL DEFAULT 200,
  max_classes INTEGER NOT NULL DEFAULT 100,
  description TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- School Subscriptions (7-day trial by default, then monthly / annual managed by Super Admin)
CREATE TABLE IF NOT EXISTS school_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES schools(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES subscription_plans(id) ON DELETE SET NULL,
  plan_code TEXT NOT NULL DEFAULT 'trial_7d',
  plan_name TEXT NOT NULL DEFAULT '7-Day Free Trial',
  billing_cycle TEXT NOT NULL DEFAULT 'trial' CHECK (billing_cycle IN ('trial', 'monthly', 'annual')),
  status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'expired', 'suspended')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trial_ends_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT DEFAULT '',
  managed_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Subscription Payment Ledger
CREATE TABLE IF NOT EXISTS subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES school_subscriptions(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES subscription_plans(id) ON DELETE SET NULL,
  amount NUMERIC(10,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer',
  reference_no TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'refunded')),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT DEFAULT '',
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Custom Principal Proxy Rules
ALTER TABLE proxy_rules ADD COLUMN IF NOT EXISTS custom_rules JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Unique email for platform-level users (where school_id IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_platform_email ON users (LOWER(email)) WHERE school_id IS NULL;

-- Enable RLS on platform billing tables (only backend service/secret key accesses them; schools cannot query via anon key)
ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
