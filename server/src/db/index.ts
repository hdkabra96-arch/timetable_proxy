import { config } from '../config.js';
import type { DatabaseAdapter } from './adapter.js';
import { SqliteAdapter } from './sqliteAdapter.js';
import { SupabaseAdapter } from './supabaseAdapter.js';

let activeAdapter: DatabaseAdapter | null = null;

export async function getDb(): Promise<DatabaseAdapter> {
  if (activeAdapter) return activeAdapter;

  if (config.dataProvider === 'supabase') {
    activeAdapter = new SupabaseAdapter(config.supabaseUrl, config.supabaseServiceRoleKey);
  } else {
    activeAdapter = new SqliteAdapter(config.localDbPath);
  }
  await activeAdapter.init();
  return activeAdapter;
}

export function setDbForTesting(adapter: DatabaseAdapter): void {
  activeAdapter = adapter;
}
