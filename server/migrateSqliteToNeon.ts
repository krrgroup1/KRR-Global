import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  ALL_MANAGED_TABLES,
  getBackupRoot,
  getDefaultSqlitePath,
  initializeSchemaOnExecutor,
  isPostgresUrl,
  toPostgresPlaceholders,
} from './db.ts';

export interface TableMigrationStat {
  table: string;
  sqliteRows: number;
  migratedRows: number;
  neonTotalRows: number;
  matched: boolean;
}

export interface MigrationReport {
  runId: string;
  status: 'completed' | 'failed';
  backupPath: string;
  backupChecksumSha256: string;
  startedAt: string;
  completedAt: string;
  tables: TableMigrationStat[];
  totalSqliteRows: number;
  totalNeonRows: number;
  reconciled: boolean;
  errorMessage?: string;
}

export async function runSqliteToNeonMigration(
  targetNeonUrl?: string,
  executedBy = 'system_cli'
): Promise<MigrationReport> {
  const startedAt = new Date().toISOString();
  const runId = `mig_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const sqlitePath = getDefaultSqlitePath();
  const pgUrl = (targetNeonUrl || process.env.DATABASE_URL || '').trim();

  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite source file not found at ${sqlitePath}`);
  }
  if (!isPostgresUrl(pgUrl)) {
    throw new Error('Target Neon DATABASE_URL must be a valid PostgreSQL connection string (postgresql://...).');
  }

  // Stage 1: Create verified pre-migration SQLite backup (NEVER delete SQLite)
  const backupFileName = `pre_neon_migration_${Date.now()}.db`;
  const backupPath = path.join(getBackupRoot(), backupFileName);
  fs.copyFileSync(sqlitePath, backupPath);
  const backupChecksum = crypto.createHash('sha256').update(fs.readFileSync(backupPath)).digest('hex');

  const sqliteDb = new DatabaseSync(sqlitePath, { readOnly: true });
  const pool = new Pool({
    connectionString: pgUrl,
    ssl:
      pgUrl.includes('sslmode=require') || pgUrl.includes('neon.tech')
        ? { rejectUnauthorized: false }
        : undefined,
  });

  const stats: TableMigrationStat[] = [];
  let totalSqliteRows = 0;
  let totalNeonRows = 0;

  try {
    // Stage 2: Ensure PostgreSQL schema exists
    const pgExec = {
      async queryAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
        return (await pool.query(toPostgresPlaceholders(sql), params)).rows as T[];
      },
      async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
        return ((await pool.query(toPostgresPlaceholders(sql), params)).rows[0] as T) || undefined;
      },
      async execute(sql: string, params: any[] = []): Promise<{ changes: number }> {
        const res = await pool.query(toPostgresPlaceholders(sql), params);
        return { changes: res.rowCount ?? 0 };
      },
      async execRaw(sql: string): Promise<void> {
        await pool.query(sql);
      },
    };
    await initializeSchemaOnExecutor(pgExec, 'neon_postgres');

    // Stage 3: Topological table copy inside PostgreSQL transaction with idempotent ON CONFLICT DO NOTHING
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const table of ALL_MANAGED_TABLES) {
        if (table === 'migration_runs') continue;
        let sqliteRows: any[] = [];
        try {
          sqliteRows = sqliteDb.prepare(`SELECT * FROM ${table}`).all() as any[];
        } catch {
          sqliteRows = [];
        }

        let inserted = 0;
        if (sqliteRows.length > 0) {
          const columns = Object.keys(sqliteRows[0]);
          const colList = columns.join(', ');
          const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
          const sql = `INSERT INTO ${table} (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;

          for (const row of sqliteRows) {
            const values = columns.map((c) => row[c]);
            const r = await client.query(sql, values);
            inserted += r.rowCount ?? 0;
          }
        }

        const countRes = await client.query(`SELECT CAST(COUNT(*) AS INTEGER) as cnt FROM ${table}`);
        const neonTotal = Number(countRes.rows[0]?.cnt || 0);
        totalSqliteRows += sqliteRows.length;
        totalNeonRows += neonTotal;

        stats.push({
          table,
          sqliteRows: sqliteRows.length,
          migratedRows: inserted,
          neonTotalRows: neonTotal,
          matched: neonTotal >= sqliteRows.length,
        });
      }

      const completedAt = new Date().toISOString();
      const allMatched = stats.every((s) => s.matched);

      await client.query(
        `INSERT INTO migration_runs (id, source_engine, target_engine, status, backup_path, reconciliation_json, executed_by, started_at, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          runId,
          'sqlite_preview',
          'neon_postgres',
          allMatched ? 'completed' : 'completed_with_warnings',
          backupPath,
          JSON.stringify(stats),
          executedBy,
          startedAt,
          completedAt,
        ]
      );

      await client.query('COMMIT');

      return {
        runId,
        status: 'completed',
        backupPath,
        backupChecksumSha256: backupChecksum,
        startedAt,
        completedAt,
        tables: stats,
        totalSqliteRows,
        totalNeonRows,
        reconciled: allMatched,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } finally {
    sqliteDb.close();
    await pool.end();
  }
}

// CLI execution entrypoint: `npm run migrate:neon`
const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename || '');
if (isCli) {
  runSqliteToNeonMigration(process.env.DATABASE_URL, 'cli_operator')
    .then((report) => {
      console.log('SQLite -> Neon Migration Report:', JSON.stringify(report, null, 2));
      process.exit(report.reconciled ? 0 : 1);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
