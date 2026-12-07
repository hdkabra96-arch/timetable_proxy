import dotenv from 'dotenv';
import os from 'node:os';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  jwtSecret: string;
  corsOrigin: string;
  dataProvider: 'supabase' | 'local';
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  localDbPath: string;
}

const supabaseUrl = process.env.SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY?.trim() ?? '';
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const requestedMode = (process.env.DATA_PROVIDER?.trim() ?? 'auto').toLowerCase();

const hasSupabase = Boolean(supabaseUrl && supabaseServiceRoleKey);
if (requestedMode === 'supabase' && !hasSupabase) {
  throw new Error('DATA_PROVIDER=supabase requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to be set.');
}

const resolvedProvider: 'supabase' | 'local' =
  requestedMode === 'local' ? 'local' : hasSupabase ? 'supabase' : 'local';

export const config: AppConfig = {
  port: Number(process.env.PORT ?? 4050),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  jwtSecret: process.env.JWT_SECRET ?? 'schoolflow-dev-jwt-secret-change-in-production',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  dataProvider: resolvedProvider,
  supabaseUrl,
  supabaseAnonKey,
  supabaseServiceRoleKey,
  localDbPath: process.env.LOCAL_DB_PATH
    ? path.resolve(process.cwd(), process.env.LOCAL_DB_PATH)
    : process.env.VERCEL
      ? path.join(os.tmpdir(), 'schoolflow.db')
      : path.resolve(process.cwd(), '../data/schoolflow.db'),
};
