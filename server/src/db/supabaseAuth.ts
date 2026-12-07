import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoleCode } from '@schoolflow/shared';
import { config } from '../config.js';
import type { DatabaseAdapter } from './adapter.js';

let adminClient: SupabaseClient | null = null;
let anonClient: SupabaseClient | null = null;

function isSupabaseAuthEnabled(providerName?: 'supabase' | 'local'): boolean {
  if (process.env.NODE_ENV === 'test') return false;
  if (providerName && providerName !== 'supabase') return false;
  return config.dataProvider === 'supabase' && Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}

function getAdminAuthClient(): SupabaseClient | null {
  if (!isSupabaseAuthEnabled()) return null;
  if (!adminClient) {
    adminClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return adminClient;
}

function getAnonAuthClient(): SupabaseClient | null {
  if (!isSupabaseAuthEnabled()) return null;
  const key = config.supabaseAnonKey || config.supabaseServiceRoleKey;
  if (!anonClient) {
    anonClient = createClient(config.supabaseUrl, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return anonClient;
}

async function findSupabaseAuthUserByEmail(client: SupabaseClient, email: string): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  let page = 1;
  const perPage = 200;
  while (page <= 20) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage });
    if (error || !data?.users?.length) break;
    const match = data.users.find((u) => u.email?.toLowerCase() === normalized);
    if (match) return match.id;
    if (data.users.length < perPage) break;
    page += 1;
  }
  return null;
}

export interface SupabaseAuthSyncInput {
  email: string;
  password?: string;
  full_name?: string;
  role_code?: RoleCode | string;
  school_id?: string | null;
  existingAuthUserId?: string | null;
  providerName?: 'supabase' | 'local';
}

/**
 * Ensures a matching user exists in Supabase Authentication (auth.users) and returns its UUID.
 * Safe no-op in local SQLite mode.
 */
export async function ensureSupabaseAuthUser(input: SupabaseAuthSyncInput): Promise<string | null> {
  if (!isSupabaseAuthEnabled(input.providerName)) return null;
  const client = getAdminAuthClient();
  if (!client) return null;

  const email = input.email.trim().toLowerCase();
  const user_metadata = {
    full_name: input.full_name ?? '',
    role_code: input.role_code ?? '',
    school_id: input.school_id ?? null,
  };

  try {
    if (input.existingAuthUserId) {
      const updatePayload: {
        email?: string;
        password?: string;
        email_confirm?: boolean;
        user_metadata?: Record<string, unknown>;
      } = {
        email,
        email_confirm: true,
        user_metadata,
      };
      if (input.password) updatePayload.password = input.password;
      const { data, error } = await client.auth.admin.updateUserById(input.existingAuthUserId, updatePayload);
      if (!error && data.user) return data.user.id;
    }

    if (!input.password) {
      return await findSupabaseAuthUserByEmail(client, email);
    }

    const { data, error } = await client.auth.admin.createUser({
      email,
      password: input.password,
      email_confirm: true,
      user_metadata,
    });

    if (!error && data.user) {
      return data.user.id;
    }

    // If user already exists in auth.users, look up by email and sync metadata/password
    const existingId = await findSupabaseAuthUserByEmail(client, email);
    if (existingId) {
      await client.auth.admin.updateUserById(existingId, {
        password: input.password,
        email_confirm: true,
        user_metadata,
      });
      return existingId;
    }

    if (error) {
      console.warn(`[SupabaseAuth] Could not provision ${email}: ${error.message}`);
    }
    return null;
  } catch (err) {
    console.warn(`[SupabaseAuth] Error syncing ${email}:`, err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Ensures an existing public.users row is provisioned in Supabase Auth and has auth_user_id linked.
 */
export async function syncPublicUserToSupabaseAuth(
  db: DatabaseAdapter,
  user: {
    id: string;
    email: string;
    full_name: string;
    role_code: RoleCode;
    school_id: string | null;
    auth_user_id?: string | null;
  },
  password?: string,
): Promise<string | null> {
  if (!isSupabaseAuthEnabled(db.providerName)) return null;

  const authUserId = await ensureSupabaseAuthUser({
    email: user.email,
    password,
    full_name: user.full_name,
    role_code: user.role_code,
    school_id: user.school_id,
    existingAuthUserId: user.auth_user_id,
    providerName: db.providerName,
  });

  if (authUserId && authUserId !== user.auth_user_id) {
    const takenBy = await db.getUserByAuthId(authUserId);
    if (!takenBy || takenBy.id === user.id) {
      await db.linkAuthUserId(user.id, authUserId);
    }
  }
  return authUserId;
}

export interface SupabaseAuthSessionResult {
  access_token: string;
  refresh_token: string;
  user_id: string;
}

/**
 * Signs in with Supabase Auth using email/password so Supabase Auth sessions & audit timestamps stay in sync.
 */
export async function signInWithSupabaseAuth(
  email: string,
  password: string,
  providerName?: 'supabase' | 'local',
): Promise<SupabaseAuthSessionResult | null> {
  if (!isSupabaseAuthEnabled(providerName)) return null;
  const client = getAnonAuthClient();
  if (!client) return null;

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error || !data.session || !data.user) {
      return null;
    }
    return {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      user_id: data.user.id,
    };
  } catch {
    return null;
  }
}
