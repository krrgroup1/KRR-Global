import { DatabaseSync } from 'node:sqlite';
import { Pool, type PoolClient } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as pgSchema from '../src/db/schema.ts';
import fs from 'fs';
import path from 'path';

export type DatabaseEngineType = 'neon_postgres' | 'sqlite_preview';

export interface DbExecutor {
  queryAll<T = any>(sql: string, params?: any[]): Promise<T[]>;
  queryOne<T = any>(sql: string, params?: any[]): Promise<T | undefined>;
  execute(sql: string, params?: any[]): Promise<{ changes: number }>;
  execRaw(sql: string): Promise<void>;
}

const BASE_WRITABLE_DIR =
  process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME
    ? path.join('/tmp', 'krr-global')
    : process.cwd();

const DATA_DIR = path.join(BASE_WRITABLE_DIR, 'data');
const UPLOAD_ROOT = path.join(BASE_WRITABLE_DIR, 'uploads');
const BACKUP_ROOT = path.join(BASE_WRITABLE_DIR, 'backups');

for (const dir of [DATA_DIR, UPLOAD_ROOT, BACKUP_ROOT]) {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch {
    // Read-only filesystem guard for serverless runtimes (cloud storage + Neon PostgreSQL used instead)
  }
}

export function getUploadRoot(): string {
  return UPLOAD_ROOT;
}

export function getBackupRoot(): string {
  return BACKUP_ROOT;
}

export function getDataDir(): string {
  return DATA_DIR;
}

export function isPostgresUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://');
}

export function getDefaultSqlitePath(): string {
  const raw = process.env.SQLITE_BACKUP_PATH || process.env.DATABASE_URL || '';
  if (raw && !isPostgresUrl(raw)) {
    return path.resolve(process.cwd(), raw.replace(/^file:/, ''));
  }
  return path.join(DATA_DIR, 'krr_smis.db');
}

/**
 * Converts SQLite-style `?` parameter placeholders to PostgreSQL `$1, $2, ...`
 * safely skipping `?` characters inside single-quoted SQL literals.
 */
export function toPostgresPlaceholders(sql: string): string {
  let out = '';
  let index = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      out += `$${index++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function buildPgPool(connString: string): Pool {
  const lower = connString.toLowerCase();
  const isServerless = process.env.VERCEL === '1';
  const useSsl =
    lower.includes('sslmode=require') ||
    lower.includes('neon.tech') ||
    lower.includes('supabase.') ||
    process.env.PGSSL === 'true';

  const pool = new Pool({
    connectionString: connString,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    max: Number(process.env.PG_POOL_MAX || (isServerless ? 3 : 10)),
    idleTimeoutMillis: isServerless ? 10_000 : 30_000,
    connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS || 15_000),
    keepAlive: true,
  });

  // Prevent unhandled EventEmitter crashes when Neon drops idle serverless sockets
  pool.on('error', (err) => {
    console.warn('[PG POOL] Idle client error:', err?.message || err);
  });

  return pool;
}

let activeEngine: DatabaseEngineType | null = null;
let pgPool: Pool | null = null;
let drizzleInstance: NodePgDatabase<typeof pgSchema> | null = null;
let sqliteInstance: DatabaseSync | null = null;
let initPromise: Promise<void> | null = null;
let lastDbError: string | null = null;

export function getActiveEngine(): DatabaseEngineType {
  if (activeEngine) return activeEngine;
  const dbUrl = process.env.DATABASE_URL?.trim() || '';
  if (isPostgresUrl(dbUrl)) {
    activeEngine = 'neon_postgres';
    return activeEngine;
  }
  const isProd = process.env.NODE_ENV === 'production';
  const strictNeon = process.env.REQUIRE_NEON === 'true';
  const allowPreviewSqlite = process.env.ALLOW_SQLITE_PREVIEW === 'true';
  if ((isProd || strictNeon) && !allowPreviewSqlite) {
    throw new Error(
      'PRODUCTION DATABASE ERROR: DATABASE_URL must be configured as a Neon PostgreSQL connection string (postgresql://...). Silent SQLite fallback is disabled in production.'
    );
  }
  activeEngine = 'sqlite_preview';
  return activeEngine;
}

export async function initializeDatabase(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const engine = getActiveEngine();
    if (engine === 'neon_postgres') {
      try {
        const dbUrl = process.env.DATABASE_URL!.trim();
        pgPool = buildPgPool(dbUrl);
        drizzleInstance = drizzle(pgPool, { schema: pgSchema });
        await pgPool.query('SELECT 1');
        await initializeSchemaOnExecutor(createPgExecutor(pgPool), 'neon_postgres');
        lastDbError = null;
      } catch (err: any) {
        lastDbError = err?.message || 'Failed to connect to Neon PostgreSQL';
        const deadPool = pgPool;
        pgPool = null;
        drizzleInstance = null;
        activeEngine = null;
        initPromise = null;
        if (deadPool) deadPool.end().catch(() => {});
        throw err;
      }
    } else {
      try {
        const sqlitePath = getDefaultSqlitePath();
        sqliteInstance = new DatabaseSync(sqlitePath);
        sqliteInstance.exec('PRAGMA journal_mode = WAL;');
        sqliteInstance.exec('PRAGMA foreign_keys = ON;');
        await initializeSchemaOnExecutor(createSqliteExecutor(sqliteInstance), 'sqlite_preview');
        lastDbError = null;
      } catch (err: any) {
        lastDbError = err?.message || 'Failed to initialize SQLite preview database';
        sqliteInstance = null;
        activeEngine = null;
        initPromise = null;
        throw err;
      }
    }
  })();
  return initPromise;
}

export function getDrizzle(): NodePgDatabase<typeof pgSchema> | null {
  return drizzleInstance;
}

export function getPgPool(): Pool | null {
  return pgPool;
}

export function getSqliteInstance(): DatabaseSync | null {
  return sqliteInstance;
}

function createPgExecutor(runner: Pool | PoolClient): DbExecutor {
  return {
    async queryAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
      const res = await runner.query(toPostgresPlaceholders(sql), params);
      return res.rows as T[];
    },
    async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
      const res = await runner.query(toPostgresPlaceholders(sql), params);
      return (res.rows[0] as T) || undefined;
    },
    async execute(sql: string, params: any[] = []): Promise<{ changes: number }> {
      const res = await runner.query(toPostgresPlaceholders(sql), params);
      return { changes: res.rowCount ?? 0 };
    },
    async execRaw(sql: string): Promise<void> {
      await runner.query(sql);
    },
  };
}

function createSqliteExecutor(db: DatabaseSync): DbExecutor {
  return {
    async queryAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
      return db.prepare(sql).all(...params) as T[];
    },
    async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
      return db.prepare(sql).get(...params) as T | undefined;
    },
    async execute(sql: string, params: any[] = []): Promise<{ changes: number }> {
      const info = db.prepare(sql).run(...params);
      return { changes: Number(info.changes || 0) };
    },
    async execRaw(sql: string): Promise<void> {
      db.exec(sql);
    },
  };
}

export function getDbExecutor(): DbExecutor {
  const engine = getActiveEngine();
  if (engine === 'neon_postgres') {
    if (!pgPool) throw new Error('Neon PostgreSQL pool not initialized. Call initializeDatabase() first.');
    return createPgExecutor(pgPool);
  }
  if (!sqliteInstance) {
    throw new Error('SQLite preview store not initialized. Call initializeDatabase() first.');
  }
  return createSqliteExecutor(sqliteInstance);
}

export async function dbQueryAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  return getDbExecutor().queryAll<T>(sql, params);
}

export async function dbQueryOne<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
  return getDbExecutor().queryOne<T>(sql, params);
}

export async function dbExecute(sql: string, params: any[] = []): Promise<{ changes: number }> {
  return getDbExecutor().execute(sql, params);
}

export async function runInTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  const engine = getActiveEngine();
  if (engine === 'neon_postgres') {
    if (!pgPool) throw new Error('Neon PostgreSQL pool not initialized.');
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(createPgExecutor(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    if (!sqliteInstance) throw new Error('SQLite preview store not initialized.');
    sqliteInstance.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn(createSqliteExecutor(sqliteInstance));
      sqliteInstance.exec('COMMIT;');
      return result;
    } catch (err) {
      sqliteInstance.exec('ROLLBACK;');
      throw err;
    }
  }
}

export async function testNeonConnection(customConnectionString?: string): Promise<{
  connected: boolean;
  provider: string;
  version: string;
  latencyMs: number;
  hostMasked: string;
  error?: string;
}> {
  const targetUrl = (customConnectionString || process.env.DATABASE_URL || '').trim();
  if (!isPostgresUrl(targetUrl)) {
    return {
      connected: false,
      provider: 'Neon PostgreSQL',
      version: 'Not configured',
      latencyMs: 0,
      hostMasked: 'Not configured',
      error: 'DATABASE_URL is not set to a PostgreSQL (postgresql://...) connection string.',
    };
  }

  let hostMasked = 'postgres-host';
  try {
    const parsed = new URL(targetUrl);
    hostMasked = parsed.hostname;
  } catch {
    hostMasked = 'configured-host';
  }

  const start = Date.now();
  const tempPool = buildPgPool(targetUrl);
  try {
    const res = await tempPool.query('SELECT version() as ver');
    const verText = String(res.rows[0]?.ver || 'PostgreSQL');
    return {
      connected: true,
      provider: hostMasked.includes('neon.tech') ? 'Neon Serverless PostgreSQL' : 'PostgreSQL',
      version: verText.split(',')[0],
      latencyMs: Date.now() - start,
      hostMasked,
    };
  } catch (err: any) {
    return {
      connected: false,
      provider: 'Neon PostgreSQL',
      version: 'Connection failed',
      latencyMs: Date.now() - start,
      hostMasked,
      error: err?.message || 'Unable to connect to PostgreSQL',
    };
  } finally {
    await tempPool.end().catch(() => {});
  }
}

export async function getDatabaseDiagnostics(): Promise<{
  activeEngine: DatabaseEngineType;
  neonConfigured: boolean;
  neonConnected: boolean;
  strictProductionMode: boolean;
  postgresVersion: string | null;
  poolStats: { totalCount: number; idleCount: number; waitingCount: number } | null;
  sqliteSourceExists: boolean;
  lastError: string | null;
}> {
  const engine = getActiveEngine();
  const dbUrl = process.env.DATABASE_URL?.trim() || '';
  const neonConfigured = isPostgresUrl(dbUrl);
  let neonConnected = false;
  let postgresVersion: string | null = null;
  let poolStats: { totalCount: number; idleCount: number; waitingCount: number } | null = null;

  if (engine === 'neon_postgres' && pgPool) {
    try {
      const r = await pgPool.query('SELECT version() as ver');
      neonConnected = true;
      postgresVersion = String(r.rows[0]?.ver || '').split(',')[0];
      poolStats = {
        totalCount: pgPool.totalCount,
        idleCount: pgPool.idleCount,
        waitingCount: pgPool.waitingCount,
      };
    } catch (err: any) {
      lastDbError = err?.message || 'Pool query error';
    }
  }

  return {
    activeEngine: engine,
    neonConfigured,
    neonConnected,
    strictProductionMode: process.env.NODE_ENV === 'production' || process.env.REQUIRE_NEON === 'true',
    postgresVersion,
    poolStats,
    sqliteSourceExists: fs.existsSync(getDefaultSqlitePath()),
    lastError: lastDbError,
  };
}

export const ALL_MANAGED_TABLES = [
  'schools',
  'school_configs',
  'duty_posts',
  'roles',
  'role_permissions',
  'platform_super_admins',
  'users',
  'sessions',
  'password_reset_tokens',
  'login_history',
  'staff',
  'staff_attendance',
  'staff_leave_requests',
  'payroll_records',
  'academic_years',
  'academic_periods',
  'departments',
  'class_levels',
  'class_sections',
  'subjects',
  'guardians',
  'students',
  'student_guardians',
  'admissions',
  'timetables',
  'student_attendance',
  'lesson_plans',
  'assignments',
  'examinations',
  'student_results',
  'payment_methods',
  'saas_plans',
  'saas_subscriptions',
  'fee_structures',
  'invoices',
  'payments',
  'disciplinary_cases',
  'security_rosters',
  'visitor_logs',
  'pickup_authorizations',
  'security_incidents',
  'library_books',
  'library_loans',
  'inventory_items',
  'purchase_requests',
  'transport_routes',
  'files',
  'documents',
  'certificates',
  'approvals',
  'announcements',
  'internal_messages',
  'notifications',
  'meetings',
  'tasks',
  'audit_logs',
  'public_site_config',
  'public_pages',
  'public_articles',
  'contact_inquiries',
  'infrastructure_settings',
  'migration_runs',
  'cloud_backups',
  'payment_webhook_events',
  'installment_plans',
  'installment_items',
  'payment_reminders',
  'parent_portal_configs',
  'parent_link_requests',
  'document_requests',
  'report_booklet_scans',
  'report_card_templates',
  'signatory_authorities',
  'issued_report_cards',
  'education_systems',
  'education_types',
  'academic_programmes',
  'academic_sections',
  'academic_subsections',
  'technical_trades',
  'subject_equivalencies',
  'class_subject_allocations',
  'student_subject_registrations',
  'fee_categories',
  'receipt_templates',
  'supported_languages',
  'translation_keys',
  'school_translations',
  'supported_currencies',
  'exchange_rates',
  'school_grading_scales',
  'grading_bands',
  'competency_remarks',
  'performance_level_descriptions',
  'teacher_comment_categories',
  'teacher_comments',
  'school_report_assets',
  'report_card_programme_cards',
  'report_card_conduct_criteria',
  'report_card_versions',
  'subscription_notifications',
  'developer_accounts',
  'developer_apps',
  'api_products',
  'api_plans',
  'api_licenses',
  'api_keys',
  'api_usage_logs',
  'api_webhooks',
  'api_webhook_deliveries',
] as const;

export async function getTableCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const t of ALL_MANAGED_TABLES) {
    try {
      const row = await dbQueryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM ${t}`);
      counts[t] = Number(row?.c || 0);
    } catch {
      counts[t] = 0;
    }
  }
  return counts;
}

export const CORE_SCHEMA_VERSION = '2026-12-22-v2';

export async function initializeSchemaOnExecutor(
  exec: DbExecutor,
  engine: DatabaseEngineType
): Promise<void> {
  // Fast-path: 1 single query check avoids 120+ DDL/ALTER round-trips on every serverless cold start
  try {
    const meta = await exec.queryOne<{ version: string }>(
      `SELECT version FROM _krr_schema_meta WHERE id = 'core'`
    );
    if (meta?.version === CORE_SCHEMA_VERSION) {
      return;
    }
  } catch {
    // Table does not exist yet — proceed with full schema initialization
  }

  const numType = engine === 'neon_postgres' ? 'DOUBLE PRECISION' : 'REAL';
  const ddl = `
    CREATE TABLE IF NOT EXISTS _krr_schema_meta (
      id TEXT PRIMARY KEY,
      version TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schools (
      id TEXT PRIMARY KEY,
      tenant_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      motto TEXT DEFAULT '',
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      website TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      established_year INTEGER DEFAULT 2020,
      country TEXT NOT NULL DEFAULT 'CM',
      region TEXT DEFAULT '',
      division TEXT DEFAULT '',
      ministry_labels_json TEXT NOT NULL DEFAULT '{}',
      default_language TEXT NOT NULL DEFAULT 'en',
      allowed_languages_json TEXT NOT NULL DEFAULT '["en","fr"]',
      report_card_language_mode TEXT NOT NULL DEFAULT 'bilingual',
      default_currency TEXT NOT NULL DEFAULT 'XAF',
      currency_display_format TEXT NOT NULL DEFAULT 'FCFA',
      allowed_currencies_json TEXT NOT NULL DEFAULT '["XAF","USD","EUR"]',
      multi_currency_enabled INTEGER NOT NULL DEFAULT 0,
      decimal_precision INTEGER NOT NULL DEFAULT 0,
      locale TEXT NOT NULL DEFAULT 'fr-CM',
      is_initialized INTEGER NOT NULL DEFAULT 1,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS school_configs (
      school_id TEXT PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
      version INTEGER NOT NULL DEFAULT 1,
      modules_json TEXT NOT NULL,
      complete_config_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS duty_posts (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      department_scope TEXT DEFAULT 'all',
      target_portal TEXT NOT NULL,
      fallback_portal TEXT NOT NULL DEFAULT 'portal_admin',
      route_slug TEXT DEFAULT '',
      is_portal_enabled INTEGER NOT NULL DEFAULT 1,
      allow_direct_login INTEGER NOT NULL DEFAULT 1,
      branding_override_json TEXT NOT NULL DEFAULT '{}',
      sort_order INTEGER NOT NULL DEFAULT 10,
      is_system INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (school_id, code)
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      duty_post_code TEXT,
      hierarchy_level INTEGER NOT NULL DEFAULT 50,
      is_system INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (school_id, code)
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      module_key TEXT NOT NULL,
      actions_json TEXT NOT NULL,
      UNIQUE (role_id, module_key)
    );

    CREATE TABLE IF NOT EXISTS platform_super_admins (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      designation TEXT NOT NULL DEFAULT 'Platform System Developer',
      status TEXT NOT NULL DEFAULT 'active',
      email_verified INTEGER NOT NULL DEFAULT 1,
      is_initialized INTEGER NOT NULL DEFAULT 1,
      activated_at TEXT,
      last_login_at TEXT,
      added_by TEXT NOT NULL DEFAULT 'system_bootstrap',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      username TEXT,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      duty_post_code TEXT NOT NULL,
      additional_roles_json TEXT NOT NULL DEFAULT '[]',
      custom_permissions_json TEXT NOT NULL DEFAULT '[]',
      denied_permissions_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      must_change_password INTEGER NOT NULL DEFAULT 0,
      email_verified INTEGER NOT NULL DEFAULT 1,
      verification_token_hash TEXT,
      linked_staff_id TEXT,
      linked_student_id TEXT,
      linked_guardian_id TEXT,
      avatar_url TEXT,
      last_login_at TEXT,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      school_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      school_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      requested_by TEXT,
      purpose TEXT NOT NULL DEFAULT 'password_reset',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_history (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      user_id TEXT,
      email TEXT NOT NULL,
      success INTEGER NOT NULL,
      reason TEXT DEFAULT '',
      ip_address TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      employee_code TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT DEFAULT '',
      category TEXT NOT NULL,
      duty_post_code TEXT NOT NULL,
      department TEXT DEFAULT 'General',
      qualification TEXT DEFAULT '',
      contract_type TEXT NOT NULL DEFAULT 'full_time',
      hire_date TEXT NOT NULL,
      salary_amount ${numType} NOT NULL DEFAULT 0,
      salary_currency TEXT NOT NULL DEFAULT 'XAF',
      bank_account_masked TEXT DEFAULT '',
      assigned_classes_json TEXT NOT NULL DEFAULT '[]',
      assigned_subjects_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      is_archived INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (school_id, employee_code)
    );

    CREATE TABLE IF NOT EXISTS staff_attendance (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      attendance_date TEXT NOT NULL,
      check_in_time TEXT,
      check_out_time TEXT,
      status TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_leave_requests (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      leave_type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT NOT NULL,
      substitute_staff_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      review_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payroll_records (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      staff_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      pay_period TEXT NOT NULL,
      gross_amount ${numType} NOT NULL,
      deductions_amount ${numType} NOT NULL,
      net_amount ${numType} NOT NULL,
      currency TEXT NOT NULL DEFAULT 'XAF',
      status TEXT NOT NULL DEFAULT 'pending',
      approved_by TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'upcoming',
      is_closed INTEGER NOT NULL DEFAULT 0,
      closed_at TEXT,
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS academic_periods (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      academic_year_id TEXT NOT NULL,
      name TEXT NOT NULL,
      period_type TEXT NOT NULL DEFAULT 'term',
      sequence_order INTEGER NOT NULL DEFAULT 1,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'upcoming',
      weight_percentage ${numType} DEFAULT 50
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      head_name TEXT DEFAULT '',
      head_staff_id TEXT,
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS class_levels (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      numeric_level INTEGER NOT NULL DEFAULT 1,
      education_system_id TEXT,
      education_type_id TEXT,
      programme_id TEXT,
      section_id TEXT,
      subsection_id TEXT,
      trade_id TEXT,
      promotion_rule_json TEXT DEFAULT '{}',
      is_archived INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS class_sections (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      class_level_id TEXT NOT NULL,
      name TEXT NOT NULL,
      stream_name TEXT DEFAULT 'General',
      room_number TEXT DEFAULT '',
      capacity INTEGER NOT NULL DEFAULT 35,
      max_enrollment INTEGER NOT NULL DEFAULT 45,
      class_teacher_id TEXT,
      class_teacher_name TEXT DEFAULT '',
      academic_year_id TEXT,
      education_system_id TEXT,
      education_type_id TEXT,
      programme_id TEXT,
      section_id TEXT,
      subsection_id TEXT,
      trade_id TEXT,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      code TEXT DEFAULT '',
      name TEXT NOT NULL,
      department TEXT DEFAULT 'General',
      category TEXT NOT NULL DEFAULT 'core',
      is_compulsory INTEGER NOT NULL DEFAULT 1,
      default_coefficient ${numType} NOT NULL DEFAULT 1,
      pass_mark_percentage ${numType} NOT NULL DEFAULT 50,
      education_system_id TEXT,
      education_type_id TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      theory_practical_type TEXT NOT NULL DEFAULT 'theory',
      weekly_hours ${numType},
      total_hours ${numType},
      course_duration TEXT DEFAULT '',
      is_archived INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS guardians (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      occupation TEXT DEFAULT '',
      address TEXT DEFAULT '',
      user_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      admission_number TEXT NOT NULL,
      first_name TEXT NOT NULL,
      middle_name TEXT DEFAULT '',
      last_name TEXT NOT NULL,
      gender TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      place_of_birth TEXT DEFAULT '',
      is_repeater INTEGER NOT NULL DEFAULT 0,
      unique_identifier TEXT DEFAULT '',
      preferred_report_language TEXT DEFAULT '',
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      blood_group TEXT DEFAULT 'O+',
      medical_notes TEXT DEFAULT '',
      emergency_contact TEXT DEFAULT '',
      enrollment_date TEXT NOT NULL,
      current_class_level_id TEXT NOT NULL,
      current_section_id TEXT NOT NULL,
      current_academic_year_id TEXT NOT NULL,
      education_system_id TEXT,
      education_type_id TEXT,
      programme_id TEXT,
      section_id TEXT,
      subsection_id TEXT,
      trade_id TEXT,
      student_category TEXT NOT NULL DEFAULT 'standard',
      lifecycle_stage TEXT NOT NULL DEFAULT 'enrolled',
      status TEXT NOT NULL DEFAULT 'active',
      photo_url TEXT DEFAULT '',
      user_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (school_id, admission_number)
    );

    CREATE TABLE IF NOT EXISTS student_guardians (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      guardian_id TEXT NOT NULL,
      relationship TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 1,
      UNIQUE (student_id, guardian_id)
    );

    CREATE TABLE IF NOT EXISTS admissions (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      application_number TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      gender TEXT NOT NULL,
      target_class_level_id TEXT NOT NULL,
      guardian_name TEXT NOT NULL,
      guardian_email TEXT NOT NULL,
      guardian_phone TEXT NOT NULL,
      entrance_score ${numType},
      stage TEXT NOT NULL DEFAULT 'submitted',
      notes TEXT DEFAULT '',
      reviewed_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timetables (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      class_section_id TEXT NOT NULL,
      day_of_week TEXT NOT NULL,
      period_number INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      teacher_staff_id TEXT NOT NULL,
      room_number TEXT DEFAULT '',
      academic_year_id TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_attendance (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      class_section_id TEXT NOT NULL,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (school_id, student_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS lesson_plans (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      teacher_staff_id TEXT NOT NULL,
      teacher_name TEXT NOT NULL,
      class_section_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      title TEXT NOT NULL,
      week_label TEXT NOT NULL,
      objectives TEXT NOT NULL,
      content_summary TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'submitted',
      reviewed_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      title TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      class_section_id TEXT NOT NULL,
      teacher_staff_id TEXT NOT NULL,
      due_date TEXT NOT NULL,
      max_score ${numType} NOT NULL DEFAULT 100,
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS examinations (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      name TEXT NOT NULL,
      academic_year_id TEXT NOT NULL,
      period_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      class_level_id TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      hall_name TEXT NOT NULL,
      invigilator_name TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled'
    );

    CREATE TABLE IF NOT EXISTS student_results (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      class_section_id TEXT NOT NULL,
      academic_year_id TEXT NOT NULL,
      period_id TEXT NOT NULL,
      education_system_id TEXT,
      programme_id TEXT,
      trade_id TEXT,
      allocation_id TEXT,
      ca_score ${numType} NOT NULL DEFAULT 0,
      exam_score ${numType} NOT NULL DEFAULT 0,
      theory_score ${numType},
      practical_score ${numType},
      workshop_score ${numType},
      project_score ${numType},
      oral_score ${numType},
      total_score ${numType} NOT NULL DEFAULT 0,
      max_score ${numType} NOT NULL DEFAULT 100,
      coefficient ${numType} NOT NULL DEFAULT 1,
      grade_letter TEXT NOT NULL,
      gpa_point ${numType} NOT NULL DEFAULT 0,
      competency_remark TEXT DEFAULT '',
      manual_grade_override TEXT DEFAULT '',
      override_reason TEXT DEFAULT '',
      override_by TEXT DEFAULT '',
      override_at TEXT,
      teacher_remarks TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      submitted_by TEXT,
      approved_by TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE (school_id, student_id, subject_id, academic_year_id, period_id)
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL DEFAULT 'global',
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      provider_type TEXT NOT NULL DEFAULT 'mobile_money',
      account_name TEXT NOT NULL DEFAULT 'KRR Global',
      account_number TEXT NOT NULL DEFAULT '',
      ussd_code TEXT DEFAULT '',
      instructions TEXT DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'XAF',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      is_system INTEGER NOT NULL DEFAULT 0,
      display_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (school_id, code)
    );

    CREATE TABLE IF NOT EXISTS saas_plans (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      tagline TEXT DEFAULT '',
      target_audience TEXT DEFAULT '',
      monthly_price ${numType} NOT NULL DEFAULT 0,
      quarterly_price ${numType} NOT NULL DEFAULT 0,
      annual_price ${numType} NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'XAF',
      trial_days INTEGER NOT NULL DEFAULT 14,
      max_students INTEGER NOT NULL DEFAULT 500,
      max_staff INTEGER NOT NULL DEFAULT 60,
      storage_limit_gb INTEGER NOT NULL DEFAULT 25,
      features_json TEXT NOT NULL DEFAULT '[]',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saas_subscriptions (
      id TEXT PRIMARY KEY,
      school_id TEXT,
      school_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      custom_duration_days INTEGER,
      amount ${numType} NOT NULL,
      currency TEXT NOT NULL DEFAULT 'XAF',
      invoice_number TEXT DEFAULT '',
      receipt_number TEXT DEFAULT '',
      verification_code TEXT DEFAULT '',
      payment_method_code TEXT NOT NULL,
      payment_method_name TEXT NOT NULL,
      transaction_ref TEXT NOT NULL,
      payer_phone TEXT NOT NULL,
      payer_name TEXT NOT NULL,
      proof_notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending_verification',
      verified_by TEXT,
      verified_at TEXT,
      rejection_reason TEXT,
      starts_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fee_structures (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      name TEXT NOT NULL,
      class_level_id TEXT NOT NULL,
      academic_year_id TEXT NOT NULL,
      education_system_id TEXT,
      education_type_id TEXT,
      programme_id TEXT,
      section_id TEXT,
      subsection_id TEXT,
      trade_id TEXT,
      fee_category_id TEXT,
      registration_fee ${numType} NOT NULL DEFAULT 0,
      re_registration_fee ${numType} NOT NULL DEFAULT 0,
      tuition_amount ${numType} NOT NULL,
      lab_fee ${numType} NOT NULL DEFAULT 0,
      exam_fee ${numType} NOT NULL DEFAULT 0,
      practical_fee ${numType} NOT NULL DEFAULT 0,
      workshop_fee ${numType} NOT NULL DEFAULT 0,
      development_fee ${numType} NOT NULL DEFAULT 0,
      library_fee ${numType} NOT NULL DEFAULT 0,
      transport_fee ${numType} NOT NULL DEFAULT 0,
      other_fees ${numType} NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'XAF',
      installments_allowed INTEGER NOT NULL DEFAULT 1,
      installment_policy_json TEXT DEFAULT '{}',
      grace_period_days INTEGER NOT NULL DEFAULT 7,
      late_fee_amount ${numType} NOT NULL DEFAULT 0,
      due_date TEXT DEFAULT '',
      student_category TEXT NOT NULL DEFAULT 'all',
      status TEXT NOT NULL DEFAULT 'published',
      published_at TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL UNIQUE,
      student_id TEXT NOT NULL,
      academic_year_id TEXT NOT NULL,
      period_id TEXT,
      description TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal ${numType} NOT NULL,
      discount_total ${numType} NOT NULL DEFAULT 0,
      total_amount ${numType} NOT NULL,
      paid_amount ${numType} NOT NULL DEFAULT 0,
      balance_amount ${numType} NOT NULL,
      currency TEXT NOT NULL DEFAULT 'XAF',
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'issued',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      receipt_number TEXT NOT NULL UNIQUE,
      invoice_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      entry_type TEXT NOT NULL DEFAULT 'payment',
      parent_payment_id TEXT,
      amount ${numType} NOT NULL,
      currency TEXT NOT NULL DEFAULT 'XAF',
      payment_method TEXT NOT NULL,
      reference_code TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      recorded_by_user_id TEXT NOT NULL,
      recorded_by_name TEXT NOT NULL,
      verified_by_user_id TEXT,
      approval_status TEXT NOT NULL DEFAULT 'approved',
      provider_status TEXT NOT NULL DEFAULT 'confirmed',
      provider_tx_id TEXT DEFAULT '',
      verification_code TEXT DEFAULT '',
      duplicate_print_count INTEGER NOT NULL DEFAULT 0,
      rejection_reason TEXT DEFAULT '',
      bursar_signatory_name TEXT DEFAULT '',
      bursar_signatory_title TEXT DEFAULT '',
      bursar_signature_data_url TEXT DEFAULT '',
      fee_category_label TEXT DEFAULT '',
      previous_balance ${numType} DEFAULT 0,
      remaining_balance ${numType} DEFAULT 0,
      receipt_template_snapshot_json TEXT DEFAULT '{}',
      approved_at TEXT,
      submitted_by_user_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS disciplinary_cases (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      case_number TEXT NOT NULL UNIQUE,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      incident_date TEXT NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL,
      description TEXT NOT NULL,
      investigation_notes TEXT DEFAULT '',
      hearing_date TEXT,
      sanction TEXT DEFAULT '',
      suspension_recommended INTEGER NOT NULL DEFAULT 0,
      parent_notified INTEGER NOT NULL DEFAULT 0,
      confidentiality TEXT NOT NULL DEFAULT 'restricted',
      status TEXT NOT NULL DEFAULT 'open',
      reported_by TEXT NOT NULL,
      handled_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_rosters (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      staff_name TEXT NOT NULL,
      post_location TEXT NOT NULL,
      shift_name TEXT NOT NULL,
      shift_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled'
    );

    CREATE TABLE IF NOT EXISTS visitor_logs (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      badge_number TEXT NOT NULL,
      visitor_name TEXT NOT NULL,
      id_type TEXT NOT NULL,
      id_number_masked TEXT NOT NULL,
      phone TEXT DEFAULT '',
      purpose TEXT NOT NULL,
      host_name TEXT NOT NULL,
      vehicle_plate TEXT DEFAULT '',
      check_in_at TEXT NOT NULL,
      check_out_at TEXT,
      status TEXT NOT NULL DEFAULT 'checked_in',
      recorded_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pickup_authorizations (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      authorized_person_name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      id_verified INTEGER NOT NULL DEFAULT 1,
      departure_reason TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      approved_by TEXT NOT NULL,
      gate_verified_by TEXT,
      status TEXT NOT NULL DEFAULT 'approved'
    );

    CREATE TABLE IF NOT EXISTS security_incidents (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      incident_type TEXT NOT NULL,
      title TEXT NOT NULL,
      location TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'low',
      details TEXT NOT NULL,
      reported_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS library_books (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      isbn TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      category TEXT NOT NULL,
      total_copies INTEGER NOT NULL DEFAULT 1,
      available_copies INTEGER NOT NULL DEFAULT 1,
      shelf_location TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS library_loans (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      book_id TEXT NOT NULL,
      book_title TEXT NOT NULL,
      borrower_id TEXT NOT NULL,
      borrower_name TEXT NOT NULL,
      borrower_type TEXT NOT NULL DEFAULT 'student',
      loan_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      returned_date TEXT,
      fine_amount ${numType} NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      item_code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      reorder_threshold INTEGER NOT NULL DEFAULT 10,
      unit_cost ${numType} NOT NULL DEFAULT 0,
      location TEXT NOT NULL,
      condition_status TEXT NOT NULL DEFAULT 'good',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchase_requests (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      estimated_cost ${numType} NOT NULL,
      department TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      approved_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transport_routes (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      route_code TEXT NOT NULL,
      route_name TEXT NOT NULL,
      vehicle_number TEXT NOT NULL,
      driver_name TEXT NOT NULL,
      driver_phone TEXT DEFAULT '',
      capacity INTEGER NOT NULL DEFAULT 30,
      assigned_students INTEGER NOT NULL DEFAULT 0,
      stops_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      storage_provider TEXT NOT NULL,
      storage_bucket TEXT NOT NULL,
      object_key TEXT NOT NULL,
      public_url TEXT,
      mime_type TEXT NOT NULL,
      file_extension TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      checksum_sha256 TEXT NOT NULL,
      owner_user_id TEXT NOT NULL,
      entity_type TEXT NOT NULL DEFAULT 'general',
      entity_id TEXT DEFAULT '',
      access_level TEXT NOT NULL DEFAULT 'private',
      retention_status TEXT NOT NULL DEFAULT 'active',
      verification_status TEXT NOT NULL DEFAULT 'verified',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      registry_number TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      access_level TEXT NOT NULL DEFAULT 'internal',
      version INTEGER NOT NULL DEFAULT 1,
      file_id TEXT,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      storage_provider TEXT DEFAULT 'local_confined',
      storage_path TEXT,
      approval_status TEXT NOT NULL DEFAULT 'approved',
      uploaded_by TEXT NOT NULL,
      approved_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      certificate_number TEXT NOT NULL UNIQUE,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      certificate_type TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      issued_by TEXT NOT NULL,
      authorized_by TEXT,
      status TEXT NOT NULL DEFAULT 'issued',
      remarks TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      approval_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      target_role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      decision_by TEXT,
      decision_notes TEXT,
      created_at TEXT NOT NULL,
      decided_at TEXT
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'all',
      priority TEXT NOT NULL DEFAULT 'normal',
      published_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS internal_messages (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      sender_user_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      recipient_role_or_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      target_user_id TEXT,
      target_role TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'system',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      title TEXT NOT NULL,
      meeting_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      location TEXT NOT NULL,
      organizer_name TEXT NOT NULL,
      attendees_summary TEXT NOT NULL,
      agenda TEXT DEFAULT '',
      minutes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled'
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      title TEXT NOT NULL,
      assigned_to_role TEXT NOT NULL,
      assigned_by TEXT NOT NULL,
      due_date TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      details TEXT NOT NULL,
      previous_state_json TEXT,
      new_state_json TEXT,
      ip_address TEXT DEFAULT '',
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS public_site_config (
      id TEXT PRIMARY KEY,
      brand_name TEXT NOT NULL DEFAULT 'KRR Global',
      tagline TEXT NOT NULL,
      domain TEXT NOT NULL DEFAULT 'https://krrglobal.online',
      support_email TEXT NOT NULL DEFAULT 'kreboya603@gmail.com',
      support_phone TEXT NOT NULL DEFAULT '+237 670 000 000',
      headquarters_address TEXT NOT NULL,
      seo_title TEXT NOT NULL,
      seo_description TEXT NOT NULL,
      seo_keywords TEXT NOT NULL,
      adsense_enabled INTEGER NOT NULL DEFAULT 0,
      adsense_publisher_id TEXT DEFAULT '',
      ads_txt_content TEXT DEFAULT '',
      hero_title TEXT NOT NULL,
      hero_subtitle TEXT NOT NULL,
      hero_cta_label TEXT NOT NULL DEFAULT 'Subscribe School',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS public_pages (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      meta_description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'editorial',
      body_markdown TEXT NOT NULL,
      is_published INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS public_articles (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      content_body TEXT NOT NULL,
      author_name TEXT NOT NULL,
      read_minutes INTEGER NOT NULL DEFAULT 5,
      cover_image_url TEXT DEFAULT '',
      is_published INTEGER NOT NULL DEFAULT 1,
      published_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      school_name TEXT DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS infrastructure_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_by TEXT DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS migration_runs (
      id TEXT PRIMARY KEY,
      source_engine TEXT NOT NULL,
      target_engine TEXT NOT NULL,
      status TEXT NOT NULL,
      backup_path TEXT DEFAULT '',
      reconciliation_json TEXT NOT NULL,
      error_message TEXT,
      executed_by TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS cloud_backups (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      backup_type TEXT NOT NULL,
      storage_provider TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      checksum_sha256 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_webhook_events (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      event_id TEXT NOT NULL UNIQUE,
      transaction_ref TEXT NOT NULL,
      signature_valid INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS installment_plans (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      invoice_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      plan_title TEXT NOT NULL,
      total_amount ${numType} NOT NULL,
      currency TEXT NOT NULL DEFAULT 'XAF',
      installment_count INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS installment_items (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      invoice_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      sequence_number INTEGER NOT NULL,
      label TEXT NOT NULL,
      amount_due ${numType} NOT NULL,
      amount_paid ${numType} NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      grace_days INTEGER NOT NULL DEFAULT 7,
      status TEXT NOT NULL DEFAULT 'pending',
      last_reminder_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_reminders (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      installment_id TEXT NOT NULL,
      invoice_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      guardian_id TEXT,
      recipient_email TEXT DEFAULT '',
      recipient_phone TEXT DEFAULT '',
      channel TEXT NOT NULL,
      rule_key TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      message_body TEXT NOT NULL,
      error_details TEXT DEFAULT '',
      attempt_count INTEGER NOT NULL DEFAULT 0,
      sent_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parent_portal_configs (
      school_id TEXT PRIMARY KEY,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      allow_self_registration INTEGER NOT NULL DEFAULT 1,
      require_manual_link_approval INTEGER NOT NULL DEFAULT 1,
      allow_partial_installments INTEGER NOT NULL DEFAULT 1,
      allow_report_card_download INTEGER NOT NULL DEFAULT 1,
      require_fee_clearance_for_reports INTEGER NOT NULL DEFAULT 0,
      allow_document_requests INTEGER NOT NULL DEFAULT 1,
      allow_booklet_scan INTEGER NOT NULL DEFAULT 1,
      grace_period_days INTEGER NOT NULL DEFAULT 7,
      reminder_offsets_json TEXT NOT NULL DEFAULT '[30,14,7,3,0,-3]',
      terms_text TEXT DEFAULT '',
      privacy_text TEXT DEFAULT '',
      updated_by TEXT DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parent_link_requests (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      guardian_user_id TEXT NOT NULL,
      guardian_id TEXT NOT NULL,
      guardian_name TEXT NOT NULL,
      guardian_email TEXT NOT NULL,
      guardian_phone TEXT NOT NULL,
      student_id TEXT,
      admission_number TEXT NOT NULL,
      date_of_birth_provided TEXT DEFAULT '',
      relationship TEXT NOT NULL DEFAULT 'guardian',
      verification_method TEXT NOT NULL DEFAULT 'admission_and_dob',
      verification_score INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending_approval',
      reviewed_by TEXT,
      review_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_requests (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      request_number TEXT NOT NULL UNIQUE,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      guardian_user_id TEXT NOT NULL,
      guardian_name TEXT NOT NULL,
      document_type TEXT NOT NULL,
      purpose TEXT NOT NULL,
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'submitted',
      fulfilled_file_id TEXT,
      handled_by TEXT,
      resolution_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_booklet_scans (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      student_id TEXT,
      admission_id TEXT,
      uploaded_by_user_id TEXT NOT NULL,
      uploaded_by_name TEXT NOT NULL,
      file_id TEXT,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      extracted_json TEXT NOT NULL DEFAULT '{}',
      ocr_confidence ${numType} NOT NULL DEFAULT 0,
      matched_student_id TEXT,
      preliminary_assessment_json TEXT NOT NULL DEFAULT '{}',
      flags_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'document_uploaded',
      reviewed_by TEXT,
      review_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_card_templates (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      page_size TEXT NOT NULL DEFAULT 'A4',
      orientation TEXT NOT NULL DEFAULT 'portrait',
      primary_color TEXT NOT NULL DEFAULT '#1e3a8a',
      accent_color TEXT NOT NULL DEFAULT '#0f172a',
      header_text TEXT DEFAULT '',
      footer_text TEXT DEFAULT 'Official Academic Transcript & Terminal Report Card',
      watermark_text TEXT DEFAULT 'OFFICIAL RECORD',
      show_logo INTEGER NOT NULL DEFAULT 1,
      show_motto INTEGER NOT NULL DEFAULT 1,
      show_photo INTEGER NOT NULL DEFAULT 1,
      show_qr_code INTEGER NOT NULL DEFAULT 1,
      show_conduct INTEGER NOT NULL DEFAULT 1,
      show_class_position INTEGER NOT NULL DEFAULT 1,
      columns_json TEXT NOT NULL DEFAULT '["subject","coefficient","ca","exam","total","grade","remarks"]',
      signature_slots_json TEXT NOT NULL DEFAULT '["class_teacher","vice_principal","principal"]',
      cover_config_json TEXT NOT NULL DEFAULT '{}',
      back_cover_config_json TEXT NOT NULL DEFAULT '{}',
      page_order_json TEXT NOT NULL DEFAULT '["front_cover","academic_evaluation","grading_reference","teacher_comments_bank","conduct_and_signatures","back_cover"]',
      included_pages_json TEXT NOT NULL DEFAULT '["front_cover","academic_evaluation","grading_reference","teacher_comments_bank","conduct_and_signatures","back_cover"]',
      language_mode TEXT NOT NULL DEFAULT 'bilingual',
      max_mark_scale ${numType} NOT NULL DEFAULT 20,
      rounding_precision INTEGER NOT NULL DEFAULT 2,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS signatory_authorities (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      role_slot TEXT NOT NULL,
      signatory_user_id TEXT,
      signatory_name TEXT NOT NULL,
      official_title TEXT NOT NULL,
      signature_data_url TEXT NOT NULL,
      is_authorized INTEGER NOT NULL DEFAULT 1,
      valid_from TEXT NOT NULL,
      valid_until TEXT,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS issued_report_cards (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      verification_code TEXT NOT NULL UNIQUE,
      student_id TEXT NOT NULL,
      student_name TEXT NOT NULL,
      admission_number TEXT NOT NULL,
      class_level_name TEXT NOT NULL,
      section_name TEXT NOT NULL,
      academic_year_id TEXT NOT NULL,
      period_id TEXT NOT NULL,
      template_id TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'bilingual',
      template_snapshot_json TEXT NOT NULL,
      results_snapshot_json TEXT NOT NULL,
      attendance_snapshot_json TEXT NOT NULL,
      grading_scale_snapshot_json TEXT NOT NULL DEFAULT '{}',
      competency_remarks_snapshot_json TEXT NOT NULL DEFAULT '[]',
      comment_bank_snapshot_json TEXT NOT NULL DEFAULT '{}',
      conduct_evaluations_json TEXT NOT NULL DEFAULT '[]',
      selected_comment_ids_json TEXT NOT NULL DEFAULT '[]',
      currency_snapshot_json TEXT NOT NULL DEFAULT '{}',
      assets_snapshot_json TEXT NOT NULL DEFAULT '{}',
      conduct_remark TEXT DEFAULT 'Exemplary conduct and active participation.',
      promotion_decision TEXT DEFAULT 'Promoted',
      next_class_name TEXT DEFAULT '',
      weighted_average ${numType} NOT NULL DEFAULT 0,
      class_position_label TEXT DEFAULT '',
      class_teacher_comment TEXT DEFAULT '',
      principal_remark TEXT DEFAULT '',
      signatures_applied_json TEXT NOT NULL DEFAULT '[]',
      pdf_file_id TEXT,
      parent_version_id TEXT,
      amendment_reason TEXT DEFAULT '',
      is_superseded INTEGER NOT NULL DEFAULT 0,
      workflow_status TEXT NOT NULL DEFAULT 'draft',
      approved_by_user_id TEXT,
      approved_by_name TEXT,
      approved_at TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS education_systems (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      description TEXT DEFAULT '',
      report_language TEXT NOT NULL DEFAULT 'en',
      promotion_pass_average ${numType} NOT NULL DEFAULT 50,
      grading_scale_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS education_types (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      education_system_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academic_programmes (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      education_system_id TEXT NOT NULL,
      education_type_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      description TEXT DEFAULT '',
      report_format TEXT NOT NULL DEFAULT 'anglophone_general',
      assessment_config_json TEXT NOT NULL DEFAULT '{}',
      grading_scale_json TEXT NOT NULL DEFAULT '[]',
      promotion_pass_average ${numType} NOT NULL DEFAULT 50,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academic_sections (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      programme_id TEXT NOT NULL,
      education_system_id TEXT NOT NULL,
      education_type_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academic_subsections (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      section_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS technical_trades (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      education_system_id TEXT NOT NULL,
      education_type_id TEXT NOT NULL,
      programme_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      description TEXT DEFAULT '',
      facilities_required TEXT DEFAULT '',
      equipment_required TEXT DEFAULT '',
      assessment_weights_json TEXT NOT NULL DEFAULT '{"theory":40,"practical":40,"ca":20}',
      grading_scale_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subject_equivalencies (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      equivalent_subject_id TEXT NOT NULL,
      mapping_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS class_subject_allocations (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      academic_year_id TEXT NOT NULL,
      education_system_id TEXT NOT NULL,
      education_type_id TEXT NOT NULL,
      programme_id TEXT NOT NULL,
      section_id TEXT,
      subsection_id TEXT,
      trade_id TEXT,
      class_level_id TEXT NOT NULL,
      class_section_id TEXT,
      subject_id TEXT NOT NULL,
      subject_code_override TEXT DEFAULT '',
      coefficient ${numType} NOT NULL DEFAULT 1,
      weekly_hours ${numType},
      total_hours ${numType},
      course_duration TEXT DEFAULT '',
      theory_hours ${numType},
      practical_hours ${numType},
      is_compulsory INTEGER NOT NULL DEFAULT 1,
      classification TEXT NOT NULL DEFAULT 'theory',
      category TEXT NOT NULL DEFAULT 'core',
      assessment_method TEXT NOT NULL DEFAULT 'ca_exam',
      ca_weight ${numType} NOT NULL DEFAULT 30,
      exam_weight ${numType} NOT NULL DEFAULT 70,
      theory_weight ${numType} NOT NULL DEFAULT 100,
      practical_weight ${numType} NOT NULL DEFAULT 0,
      workshop_weight ${numType} NOT NULL DEFAULT 0,
      project_weight ${numType} NOT NULL DEFAULT 0,
      oral_weight ${numType} NOT NULL DEFAULT 0,
      grading_scale_json TEXT DEFAULT '[]',
      effective_from TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_subject_registrations (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      academic_year_id TEXT NOT NULL,
      class_level_id TEXT NOT NULL,
      class_section_id TEXT,
      subject_id TEXT NOT NULL,
      allocation_id TEXT,
      registration_type TEXT NOT NULL DEFAULT 'compulsory',
      status TEXT NOT NULL DEFAULT 'registered',
      authorized_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fee_categories (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      category_type TEXT NOT NULL DEFAULT 'tuition',
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS receipt_templates (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      name TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      receipt_title TEXT NOT NULL DEFAULT 'OFFICIAL TUITION PAYMENT RECEIPT',
      number_prefix TEXT NOT NULL DEFAULT 'RCP',
      page_size TEXT NOT NULL DEFAULT 'A4',
      primary_color TEXT NOT NULL DEFAULT '#1e3a8a',
      accent_color TEXT NOT NULL DEFAULT '#0f172a',
      header_text TEXT DEFAULT 'OFFICE OF THE SCHOOL BURSAR — OFFICIAL PAYMENT RECEIPT',
      footer_text TEXT DEFAULT 'Verify receipt authenticity via QR code or institutional ledger reference.',
      show_logo INTEGER NOT NULL DEFAULT 1,
      show_motto INTEGER NOT NULL DEFAULT 1,
      show_contacts INTEGER NOT NULL DEFAULT 1,
      show_qr_code INTEGER NOT NULL DEFAULT 1,
      show_signature INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      version INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS supported_languages (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      native_name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS translation_keys (
      id TEXT PRIMARY KEY,
      key_name TEXT NOT NULL UNIQUE,
      namespace TEXT NOT NULL DEFAULT 'report_card',
      en_text TEXT NOT NULL,
      fr_text TEXT NOT NULL,
      context_note TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS school_translations (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      language_code TEXT NOT NULL,
      key_name TEXT NOT NULL,
      translated_text TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (school_id, language_code, key_name)
    );

    CREATE TABLE IF NOT EXISTS supported_currencies (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      display_format TEXT NOT NULL DEFAULT 'FCFA',
      decimal_precision INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_default_cameroon INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS exchange_rates (
      id TEXT PRIMARY KEY,
      base_currency TEXT NOT NULL,
      target_currency TEXT NOT NULL,
      rate ${numType} NOT NULL,
      effective_date TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (base_currency, target_currency)
    );

    CREATE TABLE IF NOT EXISTS school_grading_scales (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      name TEXT NOT NULL,
      education_system_id TEXT,
      max_mark ${numType} NOT NULL DEFAULT 20,
      pass_mark ${numType} NOT NULL DEFAULT 10,
      rounding_precision INTEGER NOT NULL DEFAULT 2,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS grading_bands (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      scale_id TEXT NOT NULL,
      min_mark ${numType} NOT NULL,
      max_mark ${numType} NOT NULL,
      min_inclusive INTEGER NOT NULL DEFAULT 1,
      max_inclusive INTEGER NOT NULL DEFAULT 0,
      grade_letter TEXT NOT NULL,
      gpa_point ${numType} NOT NULL DEFAULT 0,
      en_remark TEXT NOT NULL,
      fr_remark TEXT NOT NULL,
      performance_level TEXT NOT NULL DEFAULT 'LEVEL II',
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS competency_remarks (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      scale_id TEXT NOT NULL,
      code TEXT NOT NULL,
      en_label TEXT NOT NULL,
      fr_label TEXT NOT NULL,
      min_mark ${numType} NOT NULL,
      max_mark ${numType} NOT NULL,
      min_inclusive INTEGER NOT NULL DEFAULT 1,
      max_inclusive INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS performance_level_descriptions (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      scale_id TEXT NOT NULL,
      level_code TEXT NOT NULL,
      en_title TEXT NOT NULL,
      fr_title TEXT NOT NULL,
      min_mark ${numType} NOT NULL,
      max_mark ${numType} NOT NULL,
      en_description TEXT NOT NULL,
      fr_description TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS teacher_comment_categories (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      code TEXT NOT NULL,
      en_name TEXT NOT NULL,
      fr_name TEXT NOT NULL,
      comment_group TEXT NOT NULL DEFAULT 'academic',
      entry_type TEXT NOT NULL DEFAULT 'comment',
      sort_order INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS teacher_comments (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      code TEXT NOT NULL,
      en_text TEXT NOT NULL,
      fr_text TEXT NOT NULL,
      severity_tag TEXT DEFAULT 'neutral',
      sort_order INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS school_report_assets (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      label TEXT NOT NULL,
      file_id TEXT,
      asset_url TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'image/png',
      is_active INTEGER NOT NULL DEFAULT 1,
      uploaded_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_card_programme_cards (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      code TEXT NOT NULL,
      en_title TEXT NOT NULL,
      fr_title TEXT NOT NULL,
      en_subtitle TEXT DEFAULT '',
      fr_subtitle TEXT DEFAULT '',
      en_description TEXT NOT NULL,
      fr_description TEXT NOT NULL,
      linked_trade_id TEXT,
      linked_programme_id TEXT,
      image_asset_id TEXT,
      image_url TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_card_conduct_criteria (
      id TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      code TEXT NOT NULL,
      en_label TEXT NOT NULL,
      fr_label TEXT NOT NULL,
      max_rating INTEGER NOT NULL DEFAULT 5,
      weight ${numType} NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS report_card_versions (
      id TEXT PRIMARY KEY,
      report_card_id TEXT NOT NULL,
      school_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      pdf_file_id TEXT,
      docx_file_id TEXT,
      status TEXT NOT NULL,
      amendment_reason TEXT DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscription_notifications (
      id TEXT PRIMARY KEY,
      subscription_id TEXT NOT NULL,
      school_id TEXT,
      school_name TEXT DEFAULT '',
      recipient_email TEXT NOT NULL,
      rule_key TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'bilingual',
      subject TEXT NOT NULL,
      message_body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempt_count INTEGER NOT NULL DEFAULT 1,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      last_attempt_at TEXT,
      error_details TEXT DEFAULT '',
      next_retry_at TEXT,
      sent_at TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(subscription_id, rule_key, scheduled_date)
    );

    CREATE TABLE IF NOT EXISTS developer_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      school_id TEXT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      company_name TEXT DEFAULT 'Independent Developer',
      website_url TEXT DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'verified',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS developer_apps (
      id TEXT PRIMARY KEY,
      developer_id TEXT NOT NULL,
      app_name TEXT NOT NULL,
      description TEXT DEFAULT '',
      environment TEXT NOT NULL DEFAULT 'sandbox',
      target_school_id TEXT,
      callback_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_products (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      fr_name TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      fr_description TEXT NOT NULL DEFAULT '',
      endpoint_pattern TEXT NOT NULL,
      required_scopes_json TEXT NOT NULL DEFAULT '[]',
      category TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_plans (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      fr_name TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      fr_description TEXT NOT NULL DEFAULT '',
      monthly_price ${numType} NOT NULL DEFAULT 0,
      annual_price ${numType} NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'XAF',
      monthly_quota INTEGER NOT NULL DEFAULT 10000,
      rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
      burst_limit INTEGER NOT NULL DEFAULT 20,
      included_products_json TEXT NOT NULL DEFAULT '[]',
      included_scopes_json TEXT NOT NULL DEFAULT '[]',
      requires_approval INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_licenses (
      id TEXT PRIMARY KEY,
      developer_id TEXT NOT NULL,
      app_id TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      amount ${numType} NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'XAF',
      payment_method_code TEXT DEFAULT 'momo',
      transaction_ref TEXT DEFAULT '',
      payer_phone TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending_approval',
      monthly_quota INTEGER NOT NULL DEFAULT 2500,
      quota_used INTEGER NOT NULL DEFAULT 0,
      rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
      burst_limit INTEGER NOT NULL DEFAULT 20,
      allowed_products_json TEXT NOT NULL DEFAULT '[]',
      allowed_scopes_json TEXT NOT NULL DEFAULT '[]',
      verified_by TEXT,
      starts_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      app_id TEXT NOT NULL,
      license_id TEXT NOT NULL,
      developer_id TEXT NOT NULL,
      environment TEXT NOT NULL DEFAULT 'test',
      label TEXT NOT NULL DEFAULT 'Primary Key',
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scopes_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      expires_at TEXT,
      last_used_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_usage_logs (
      id TEXT PRIMARY KEY,
      api_key_id TEXT NOT NULL,
      license_id TEXT NOT NULL,
      developer_id TEXT NOT NULL,
      app_id TEXT NOT NULL,
      school_id TEXT,
      endpoint TEXT NOT NULL,
      method TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      request_ip TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_webhooks (
      id TEXT PRIMARY KEY,
      app_id TEXT NOT NULL,
      endpoint_url TEXT NOT NULL,
      events_json TEXT NOT NULL DEFAULT '[]',
      secret_hash TEXT NOT NULL,
      secret_preview TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_webhook_deliveries (
      id TEXT PRIMARY KEY,
      webhook_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      signature_header TEXT NOT NULL DEFAULT '',
      response_status INTEGER,
      response_body TEXT DEFAULT '',
      attempt_count INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending',
      delivered_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id);
    CREATE INDEX IF NOT EXISTS idx_students_school ON students(school_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_school ON invoices(school_id);
    CREATE INDEX IF NOT EXISTS idx_payments_school ON payments(school_id);
    CREATE INDEX IF NOT EXISTS idx_audit_school_ts ON audit_logs(school_id, timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_installment_items_due ON installment_items(school_id, due_date);
    CREATE INDEX IF NOT EXISTS idx_payment_reminders_key ON payment_reminders(installment_id, channel, rule_key);
    CREATE INDEX IF NOT EXISTS idx_issued_reports_student ON issued_report_cards(school_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_csa_school_year ON class_subject_allocations(school_id, academic_year_id);
    CREATE INDEX IF NOT EXISTS idx_ssr_student ON student_subject_registrations(school_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_trades_school ON technical_trades(school_id);
    CREATE INDEX IF NOT EXISTS idx_fee_struct_school ON fee_structures(school_id, academic_year_id);
    CREATE INDEX IF NOT EXISTS idx_grading_bands_scale ON grading_bands(school_id, scale_id);
    CREATE INDEX IF NOT EXISTS idx_report_versions_card ON report_card_versions(school_id, report_card_id);
    CREATE INDEX IF NOT EXISTS idx_api_usage_dev ON api_usage_logs(developer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_api_licenses_dev ON api_licenses(developer_id, status);
    CREATE INDEX IF NOT EXISTS idx_sub_notifs_sub ON subscription_notifications(subscription_id, created_at);
  `;

  await exec.execRaw(ddl);
  await runSafeColumnMigrations(exec, engine);
}

async function runSafeColumnMigrations(exec: DbExecutor, engine: DatabaseEngineType): Promise<void> {
  const numPg = 'DOUBLE PRECISION';
  const numSqlite = 'REAL';

  const paymentNewCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'approval_status', pgDef: "TEXT NOT NULL DEFAULT 'approved'", sqliteDef: "TEXT NOT NULL DEFAULT 'approved'" },
    { name: 'provider_status', pgDef: "TEXT NOT NULL DEFAULT 'confirmed'", sqliteDef: "TEXT NOT NULL DEFAULT 'confirmed'" },
    { name: 'provider_tx_id', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'verification_code', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'duplicate_print_count', pgDef: 'INTEGER NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'rejection_reason', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'bursar_signatory_name', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'bursar_signatory_title', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'bursar_signature_data_url', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'fee_category_label', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'previous_balance', pgDef: `${numPg} DEFAULT 0`, sqliteDef: `${numSqlite} DEFAULT 0` },
    { name: 'remaining_balance', pgDef: `${numPg} DEFAULT 0`, sqliteDef: `${numSqlite} DEFAULT 0` },
    { name: 'receipt_template_snapshot_json', pgDef: "TEXT DEFAULT '{}'", sqliteDef: "TEXT DEFAULT '{}'" },
    { name: 'approved_at', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'submitted_by_user_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
  ];

  const saasPlanCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'quarterly_price', pgDef: 'DOUBLE PRECISION NOT NULL DEFAULT 0', sqliteDef: 'REAL NOT NULL DEFAULT 0' },
    { name: 'trial_days', pgDef: 'INTEGER NOT NULL DEFAULT 14', sqliteDef: 'INTEGER NOT NULL DEFAULT 14' },
  ];

  const saasSubCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'custom_duration_days', pgDef: 'INTEGER', sqliteDef: 'INTEGER' },
    { name: 'invoice_number', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'receipt_number', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'verification_code', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
  ];

  const academicYearCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'is_closed', pgDef: 'INTEGER NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'closed_at', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'archived_at', pgDef: 'TEXT', sqliteDef: 'TEXT' },
  ];

  const classLevelCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'education_system_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'education_type_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'programme_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'section_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'subsection_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'trade_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'promotion_rule_json', pgDef: "TEXT DEFAULT '{}'", sqliteDef: "TEXT DEFAULT '{}'" },
    { name: 'is_archived', pgDef: 'INTEGER NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
  ];

  const classSectionCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'max_enrollment', pgDef: 'INTEGER NOT NULL DEFAULT 45', sqliteDef: 'INTEGER NOT NULL DEFAULT 45' },
    { name: 'education_system_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'education_type_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'programme_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'section_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'subsection_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'trade_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
  ];

  const subjectCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'education_system_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'education_type_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'language', pgDef: "TEXT NOT NULL DEFAULT 'en'", sqliteDef: "TEXT NOT NULL DEFAULT 'en'" },
    { name: 'theory_practical_type', pgDef: "TEXT NOT NULL DEFAULT 'theory'", sqliteDef: "TEXT NOT NULL DEFAULT 'theory'" },
    { name: 'weekly_hours', pgDef: numPg, sqliteDef: numSqlite },
    { name: 'total_hours', pgDef: numPg, sqliteDef: numSqlite },
    { name: 'course_duration', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'is_archived', pgDef: 'INTEGER NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
  ];

  const schoolCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'country', pgDef: "TEXT NOT NULL DEFAULT 'CM'", sqliteDef: "TEXT NOT NULL DEFAULT 'CM'" },
    { name: 'region', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'division', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'ministry_labels_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
    { name: 'default_language', pgDef: "TEXT NOT NULL DEFAULT 'en'", sqliteDef: "TEXT NOT NULL DEFAULT 'en'" },
    { name: 'allowed_languages_json', pgDef: "TEXT NOT NULL DEFAULT '[\"en\",\"fr\"]'", sqliteDef: "TEXT NOT NULL DEFAULT '[\"en\",\"fr\"]'" },
    { name: 'report_card_language_mode', pgDef: "TEXT NOT NULL DEFAULT 'bilingual'", sqliteDef: "TEXT NOT NULL DEFAULT 'bilingual'" },
    { name: 'default_currency', pgDef: "TEXT NOT NULL DEFAULT 'XAF'", sqliteDef: "TEXT NOT NULL DEFAULT 'XAF'" },
    { name: 'currency_display_format', pgDef: "TEXT NOT NULL DEFAULT 'FCFA'", sqliteDef: "TEXT NOT NULL DEFAULT 'FCFA'" },
    { name: 'allowed_currencies_json', pgDef: "TEXT NOT NULL DEFAULT '[\"XAF\",\"USD\",\"EUR\"]'", sqliteDef: "TEXT NOT NULL DEFAULT '[\"XAF\",\"USD\",\"EUR\"]'" },
    { name: 'multi_currency_enabled', pgDef: 'INTEGER NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'decimal_precision', pgDef: 'INTEGER NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'locale', pgDef: "TEXT NOT NULL DEFAULT 'fr-CM'", sqliteDef: "TEXT NOT NULL DEFAULT 'fr-CM'" },
    { name: 'is_initialized', pgDef: 'INTEGER NOT NULL DEFAULT 1', sqliteDef: 'INTEGER NOT NULL DEFAULT 1' },
  ];

  const dutyPostCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'route_slug', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'is_portal_enabled', pgDef: 'INTEGER NOT NULL DEFAULT 1', sqliteDef: 'INTEGER NOT NULL DEFAULT 1' },
    { name: 'allow_direct_login', pgDef: 'INTEGER NOT NULL DEFAULT 1', sqliteDef: 'INTEGER NOT NULL DEFAULT 1' },
    { name: 'branding_override_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
    { name: 'sort_order', pgDef: 'INTEGER NOT NULL DEFAULT 10', sqliteDef: 'INTEGER NOT NULL DEFAULT 10' },
  ];

  const platformSuperAdminCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'email_verified', pgDef: 'INTEGER NOT NULL DEFAULT 1', sqliteDef: 'INTEGER NOT NULL DEFAULT 1' },
    { name: 'is_initialized', pgDef: 'INTEGER NOT NULL DEFAULT 1', sqliteDef: 'INTEGER NOT NULL DEFAULT 1' },
    { name: 'activated_at', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'last_login_at', pgDef: 'TEXT', sqliteDef: 'TEXT' },
  ];

  const resetTokenCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'purpose', pgDef: "TEXT NOT NULL DEFAULT 'password_reset'", sqliteDef: "TEXT NOT NULL DEFAULT 'password_reset'" },
    { name: 'metadata_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
  ];

  const studentCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'place_of_birth', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'is_repeater', pgDef: 'INTEGER NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'unique_identifier', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'preferred_report_language', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'education_system_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'education_type_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'programme_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'section_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'subsection_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'trade_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'student_category', pgDef: "TEXT NOT NULL DEFAULT 'standard'", sqliteDef: "TEXT NOT NULL DEFAULT 'standard'" },
  ];

  const studentResultCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'max_score', pgDef: `${numPg} NOT NULL DEFAULT 100`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 100` },
    { name: 'competency_remark', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'manual_grade_override', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'override_reason', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'override_by', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'override_at', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'education_system_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'programme_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'trade_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'allocation_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'theory_score', pgDef: numPg, sqliteDef: numSqlite },
    { name: 'practical_score', pgDef: numPg, sqliteDef: numSqlite },
    { name: 'workshop_score', pgDef: numPg, sqliteDef: numSqlite },
    { name: 'project_score', pgDef: numPg, sqliteDef: numSqlite },
    { name: 'oral_score', pgDef: numPg, sqliteDef: numSqlite },
  ];

  const reportTemplateCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'cover_config_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
    { name: 'back_cover_config_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
    { name: 'page_order_json', pgDef: "TEXT NOT NULL DEFAULT '[\"front_cover\",\"academic_evaluation\",\"grading_reference\",\"teacher_comments_bank\",\"conduct_and_signatures\",\"back_cover\"]'", sqliteDef: "TEXT NOT NULL DEFAULT '[\"front_cover\",\"academic_evaluation\",\"grading_reference\",\"teacher_comments_bank\",\"conduct_and_signatures\",\"back_cover\"]'" },
    { name: 'included_pages_json', pgDef: "TEXT NOT NULL DEFAULT '[\"front_cover\",\"academic_evaluation\",\"grading_reference\",\"teacher_comments_bank\",\"conduct_and_signatures\",\"back_cover\"]'", sqliteDef: "TEXT NOT NULL DEFAULT '[\"front_cover\",\"academic_evaluation\",\"grading_reference\",\"teacher_comments_bank\",\"conduct_and_signatures\",\"back_cover\"]'" },
    { name: 'language_mode', pgDef: "TEXT NOT NULL DEFAULT 'bilingual'", sqliteDef: "TEXT NOT NULL DEFAULT 'bilingual'" },
    { name: 'max_mark_scale', pgDef: `${numPg} NOT NULL DEFAULT 20`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 20` },
    { name: 'rounding_precision', pgDef: 'INTEGER NOT NULL DEFAULT 2', sqliteDef: 'INTEGER NOT NULL DEFAULT 2' },
  ];

  const issuedReportCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'language', pgDef: "TEXT NOT NULL DEFAULT 'bilingual'", sqliteDef: "TEXT NOT NULL DEFAULT 'bilingual'" },
    { name: 'grading_scale_snapshot_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
    { name: 'competency_remarks_snapshot_json', pgDef: "TEXT NOT NULL DEFAULT '[]'", sqliteDef: "TEXT NOT NULL DEFAULT '[]'" },
    { name: 'comment_bank_snapshot_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
    { name: 'conduct_evaluations_json', pgDef: "TEXT NOT NULL DEFAULT '[]'", sqliteDef: "TEXT NOT NULL DEFAULT '[]'" },
    { name: 'selected_comment_ids_json', pgDef: "TEXT NOT NULL DEFAULT '[]'", sqliteDef: "TEXT NOT NULL DEFAULT '[]'" },
    { name: 'currency_snapshot_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
    { name: 'assets_snapshot_json', pgDef: "TEXT NOT NULL DEFAULT '{}'", sqliteDef: "TEXT NOT NULL DEFAULT '{}'" },
    { name: 'pdf_file_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'parent_version_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'amendment_reason', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'is_superseded', pgDef: 'INTEGER NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'docx_file_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
  ];

  const reportVersionCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'docx_file_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
  ];

  const feeStructureCols: Array<{ name: string; pgDef: string; sqliteDef: string }> = [
    { name: 'education_system_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'education_type_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'programme_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'section_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'subsection_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'trade_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'fee_category_id', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'registration_fee', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 're_registration_fee', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 'exam_fee', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 'practical_fee', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 'workshop_fee', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 'development_fee', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 'library_fee', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 'transport_fee', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 'installment_policy_json', pgDef: "TEXT DEFAULT '{}'", sqliteDef: "TEXT DEFAULT '{}'" },
    { name: 'grace_period_days', pgDef: 'INTEGER NOT NULL DEFAULT 7', sqliteDef: 'INTEGER NOT NULL DEFAULT 7' },
    { name: 'late_fee_amount', pgDef: `${numPg} NOT NULL DEFAULT 0`, sqliteDef: `${numSqlite} NOT NULL DEFAULT 0` },
    { name: 'due_date', pgDef: "TEXT DEFAULT ''", sqliteDef: "TEXT DEFAULT ''" },
    { name: 'student_category', pgDef: "TEXT NOT NULL DEFAULT 'all'", sqliteDef: "TEXT NOT NULL DEFAULT 'all'" },
    { name: 'status', pgDef: "TEXT NOT NULL DEFAULT 'published'", sqliteDef: "TEXT NOT NULL DEFAULT 'published'" },
    { name: 'published_at', pgDef: 'TEXT', sqliteDef: 'TEXT' },
    { name: 'version', pgDef: 'INTEGER NOT NULL DEFAULT 1', sqliteDef: 'INTEGER NOT NULL DEFAULT 1' },
  ];

  const migrations: Array<[string, Array<{ name: string; pgDef: string; sqliteDef: string }>]> = [
    ['schools', schoolCols],
    ['duty_posts', dutyPostCols],
    ['platform_super_admins', platformSuperAdminCols],
    ['password_reset_tokens', resetTokenCols],
    ['payments', paymentNewCols],
    ['saas_plans', saasPlanCols],
    ['saas_subscriptions', saasSubCols],
    ['academic_years', academicYearCols],
    ['class_levels', classLevelCols],
    ['class_sections', classSectionCols],
    ['subjects', subjectCols],
    ['students', studentCols],
    ['student_results', studentResultCols],
    ['fee_structures', feeStructureCols],
    ['report_card_templates', reportTemplateCols],
    ['issued_report_cards', issuedReportCols],
    ['report_card_versions', reportVersionCols],
  ];

  if (engine === 'neon_postgres') {
    // Batch all ALTER TABLE statements into a single multi-statement round-trip
    const alterStatements: string[] = [];
    for (const [tableName, cols] of migrations) {
      for (const col of cols) {
        alterStatements.push(`ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS ${col.name} ${col.pgDef};`);
      }
    }
    if (alterStatements.length > 0) {
      await exec.execRaw(alterStatements.join('\n'));
    }
  } else {
    const ensureSqliteCols = async (tableName: string, cols: Array<{ name: string; sqliteDef: string }>) => {
      const existing = await exec.queryAll<{ name: string }>(`PRAGMA table_info(${tableName});`);
      const existingNames = new Set(existing.map((r) => r.name));
      for (const col of cols) {
        if (!existingNames.has(col.name)) {
          await exec.execRaw(`ALTER TABLE ${tableName} ADD COLUMN ${col.name} ${col.sqliteDef};`);
        }
      }
    };
    for (const [tableName, cols] of migrations) {
      await ensureSqliteCols(tableName, cols);
    }
  }

  // Reconcile any pre-existing empty draft marketplace/notification tables created before column alignment
  const emptyTableColumnChecks: Array<{ table: string; expectedCol: string; recreateSql: string }> = [
    {
      table: 'subscription_notifications',
      expectedCol: 'max_attempts',
      recreateSql: `DROP TABLE subscription_notifications; CREATE TABLE subscription_notifications (id TEXT PRIMARY KEY, subscription_id TEXT NOT NULL, school_id TEXT, school_name TEXT DEFAULT '', recipient_email TEXT NOT NULL, rule_key TEXT NOT NULL, scheduled_date TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'bilingual', subject TEXT NOT NULL, message_body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempt_count INTEGER NOT NULL DEFAULT 1, max_attempts INTEGER NOT NULL DEFAULT 3, last_attempt_at TEXT, error_details TEXT DEFAULT '', next_retry_at TEXT, sent_at TEXT, created_at TEXT NOT NULL, UNIQUE(subscription_id, rule_key, scheduled_date));`,
    },
    {
      table: 'developer_accounts',
      expectedCol: 'full_name',
      recreateSql: `DROP TABLE developer_accounts; CREATE TABLE developer_accounts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, school_id TEXT, full_name TEXT NOT NULL, email TEXT NOT NULL, company_name TEXT DEFAULT 'Independent Developer', website_url TEXT DEFAULT '', verification_status TEXT NOT NULL DEFAULT 'verified', status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`,
    },
    {
      table: 'developer_apps',
      expectedCol: 'app_name',
      recreateSql: `DROP TABLE developer_apps; CREATE TABLE developer_apps (id TEXT PRIMARY KEY, developer_id TEXT NOT NULL, app_name TEXT NOT NULL, description TEXT DEFAULT '', environment TEXT NOT NULL DEFAULT 'sandbox', target_school_id TEXT, callback_url TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`,
    },
    {
      table: 'api_products',
      expectedCol: 'fr_name',
      recreateSql: `DROP TABLE api_products; CREATE TABLE api_products (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, fr_name TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', fr_description TEXT NOT NULL DEFAULT '', endpoint_pattern TEXT NOT NULL, required_scopes_json TEXT NOT NULL DEFAULT '[]', category TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);`,
    },
    {
      table: 'api_plans',
      expectedCol: 'fr_name',
      recreateSql: `DROP TABLE api_plans; CREATE TABLE api_plans (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, fr_name TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', fr_description TEXT NOT NULL DEFAULT '', monthly_price ${engine === 'neon_postgres' ? numPg : numSqlite} NOT NULL DEFAULT 0, annual_price ${engine === 'neon_postgres' ? numPg : numSqlite} NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'XAF', monthly_quota INTEGER NOT NULL DEFAULT 10000, rate_limit_per_min INTEGER NOT NULL DEFAULT 60, burst_limit INTEGER NOT NULL DEFAULT 20, included_products_json TEXT NOT NULL DEFAULT '[]', included_scopes_json TEXT NOT NULL DEFAULT '[]', requires_approval INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);`,
    },
    {
      table: 'api_licenses',
      expectedCol: 'monthly_quota',
      recreateSql: `DROP TABLE api_licenses; CREATE TABLE api_licenses (id TEXT PRIMARY KEY, developer_id TEXT NOT NULL, app_id TEXT NOT NULL, plan_id TEXT NOT NULL, billing_cycle TEXT NOT NULL DEFAULT 'monthly', amount ${engine === 'neon_postgres' ? numPg : numSqlite} NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'XAF', payment_method_code TEXT DEFAULT 'momo', transaction_ref TEXT DEFAULT '', payer_phone TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending_approval', monthly_quota INTEGER NOT NULL DEFAULT 2500, quota_used INTEGER NOT NULL DEFAULT 0, rate_limit_per_min INTEGER NOT NULL DEFAULT 60, burst_limit INTEGER NOT NULL DEFAULT 20, allowed_products_json TEXT NOT NULL DEFAULT '[]', allowed_scopes_json TEXT NOT NULL DEFAULT '[]', verified_by TEXT, starts_at TEXT, expires_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`,
    },
    {
      table: 'api_keys',
      expectedCol: 'label',
      recreateSql: `DROP TABLE api_keys; CREATE TABLE api_keys (id TEXT PRIMARY KEY, app_id TEXT NOT NULL, license_id TEXT NOT NULL, developer_id TEXT NOT NULL, environment TEXT NOT NULL DEFAULT 'test', label TEXT NOT NULL DEFAULT 'Primary Key', key_prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, scopes_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'active', expires_at TEXT, last_used_at TEXT, revoked_at TEXT, created_at TEXT NOT NULL);`,
    },
    {
      table: 'api_usage_logs',
      expectedCol: 'status_code',
      recreateSql: `DROP TABLE api_usage_logs; CREATE TABLE api_usage_logs (id TEXT PRIMARY KEY, api_key_id TEXT NOT NULL, license_id TEXT NOT NULL, developer_id TEXT NOT NULL, app_id TEXT NOT NULL, school_id TEXT, endpoint TEXT NOT NULL, method TEXT NOT NULL, status_code INTEGER NOT NULL, latency_ms INTEGER NOT NULL DEFAULT 0, request_ip TEXT DEFAULT '', created_at TEXT NOT NULL);`,
    },
    {
      table: 'api_webhooks',
      expectedCol: 'endpoint_url',
      recreateSql: `DROP TABLE api_webhooks; CREATE TABLE api_webhooks (id TEXT PRIMARY KEY, app_id TEXT NOT NULL, endpoint_url TEXT NOT NULL, events_json TEXT NOT NULL DEFAULT '[]', secret_hash TEXT NOT NULL, secret_preview TEXT NOT NULL DEFAULT '', is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`,
    },
    {
      table: 'api_webhook_deliveries',
      expectedCol: 'signature_header',
      recreateSql: `DROP TABLE api_webhook_deliveries; CREATE TABLE api_webhook_deliveries (id TEXT PRIMARY KEY, webhook_id TEXT NOT NULL, event_type TEXT NOT NULL, payload_json TEXT NOT NULL, signature_header TEXT NOT NULL DEFAULT '', response_status INTEGER, response_body TEXT DEFAULT '', attempt_count INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'pending', delivered_at TEXT, created_at TEXT NOT NULL);`,
    },
  ];

  if (engine === 'neon_postgres') {
    const tableList = emptyTableColumnChecks.map((c) => `'${c.table}'`).join(', ');
    const allCols = await exec.queryAll<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN (${tableList})`
    );
    const colMap = new Set(allCols.map((r) => `${r.table_name}.${r.column_name}`));
    for (const check of emptyTableColumnChecks) {
      if (!colMap.has(`${check.table}.${check.expectedCol}`)) {
        const cnt = await exec.queryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM ${check.table}`);
        if (Number(cnt?.c || 0) === 0) {
          await exec.execRaw(check.recreateSql);
        }
      }
    }
  } else {
    for (const check of emptyTableColumnChecks) {
      const cols = await exec.queryAll<{ name: string }>(`PRAGMA table_info(${check.table});`);
      const hasExpected = cols.some((c) => c.name === check.expectedCol);
      if (!hasExpected) {
        const cnt = await exec.queryOne<{ c: number | string }>(`SELECT CAST(COUNT(*) AS INTEGER) as c FROM ${check.table}`);
        if (Number(cnt?.c || 0) === 0) {
          await exec.execRaw(check.recreateSql);
        }
      }
    }
  }

  // Stamp schema version so subsequent serverless cold starts complete in 1 single query
  const now = new Date().toISOString();
  await exec.execute(
    `INSERT INTO _krr_schema_meta (id, version, updated_at)
     VALUES ('core', ?, ?)
     ON CONFLICT (id) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at`,
    [CORE_SCHEMA_VERSION, now]
  );
}
