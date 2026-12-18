/**
 * Neon Serverless PostgreSQL Adapter for BenchCraft Cloudflare Worker
 *
 * Implements the exact D1Database / D1PreparedStatement interface over Neon's
 * HTTP Serverless driver (`@neondatabase/serverless`) so Cloudflare Workers run
 * natively against Neon PostgreSQL with zero row-read/write limits and atomic
 * HTTP transactions for batched writes.
 */

import { neon } from '@neondatabase/serverless';

export interface CompatPreparedStatement {
  bind(...values: unknown[]): CompatPreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number; last_row_id: number } }>;
}

export interface CompatDatabase {
  prepare(query: string): CompatPreparedStatement;
  batch<T = Record<string, unknown>>(
    statements: CompatPreparedStatement[]
  ): Promise<Array<{ results: T[]; meta: { changes: number; last_row_id: number } }>>;
}

const PG_NOW_TEXT = `to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`;

// Tables whose primary key is NOT a numeric `id` column
const NO_NUMERIC_ID_TABLES = new Set([
  'settings',
  'community_users',
  'community_media',
  'creator_profiles',
  'creator_channel_owners',
]);

/**
 * Safely rewrite ROUND(expr, scale) -> ROUND(CAST((expr) AS numeric), scale)::double precision
 * outside single-quoted string literals (PostgreSQL requires numeric for 2-arg ROUND).
 */
function rewritePostgresRound(sql: string): string {
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    // Preserve single-quoted SQL string literals verbatim
    if (ch === "'") {
      out += ch;
      i++;
      while (i < len) {
        out += sql[i];
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out += sql[i + 1];
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Detect ROUND( outside identifiers
    if (
      (ch === 'R' || ch === 'r') &&
      sql.slice(i, i + 6).toUpperCase() === 'ROUND(' &&
      (i === 0 || !/[a-zA-Z0-9_]/.test(sql[i - 1]))
    ) {
      let depth = 1;
      let j = i + 6;
      let commaPos = -1;
      let inStr = false;
      while (j < len && depth > 0) {
        const c = sql[j];
        if (inStr) {
          if (c === "'") {
            if (sql[j + 1] === "'") {
              j += 2;
              continue;
            }
            inStr = false;
          }
        } else {
          if (c === "'") inStr = true;
          else if (c === '(') depth++;
          else if (c === ')') depth--;
          else if (c === ',' && depth === 1 && commaPos === -1) commaPos = j;
        }
        j++;
      }

      if (depth === 0 && commaPos !== -1) {
        const firstArg = rewritePostgresRound(sql.slice(i + 6, commaPos).trim());
        const secondArg = sql.slice(commaPos + 1, j - 1).trim();
        out += `ROUND(CAST((${firstArg}) AS numeric), ${secondArg})::double precision`;
        i = j;
        continue;
      }
    }

    out += ch;
    i++;
  }
  return out;
}

/**
 * Translate SQLite-flavored SQL queries used by BenchCraft into valid PostgreSQL SQL.
 * Pure, deterministic, string-literal-aware, and thoroughly tested against every query in worker.ts.
 */
export function translateSqliteToPostgres(
  rawSql: string,
  options: { appendReturningId?: boolean } = {}
): { sql: string; hasReturningId: boolean } {
  let sql = rawSql.trim();
  const hasTrailingSemi = sql.endsWith(';');
  if (hasTrailingSemi) sql = sql.slice(0, -1).trim();

  // 1. DDL adjustments (for any runtime CREATE TABLE IF NOT EXISTS)
  sql = sql.replace(/\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b/gi, 'BIGSERIAL PRIMARY KEY');

  // 2. datetime('now', '-N unit') -> to_char((NOW() - INTERVAL 'N unit') AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
  sql = sql.replace(
    /\bdatetime\s*\(\s*'now'\s*,\s*'([+-]?\d+\s+(?:second|minute|hour|day|month|year)s?)'\s*\)/gi,
    (_m, offset: string) => {
      const clean = offset.trim();
      const sign = clean.startsWith('-') ? '-' : '+';
      const qty = clean.replace(/^[+-]/, '').trim();
      return `to_char((NOW() ${sign} INTERVAL '${qty}') AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`;
    }
  );

  // 3. datetime('now') -> UTC YYYY-MM-DD HH:MM:SS text matching SQLite format
  sql = sql.replace(/\bdatetime\s*\(\s*'now'\s*\)/gi, PG_NOW_TEXT);

  // 4. INSERT OR IGNORE INTO -> INSERT INTO ... ON CONFLICT DO NOTHING
  let addedOnConflictNothing = false;
  if (/^INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(sql)) {
    sql = sql.replace(/^INSERT\s+OR\s+IGNORE\s+INTO\b/i, 'INSERT INTO');
    if (!/\bON\s+CONFLICT\b/i.test(sql)) {
      addedOnConflictNothing = true;
    }
  }

  // 5. Rewrite 2-argument ROUND(x, n) for PostgreSQL numeric cast
  sql = rewritePostgresRound(sql);

  // 6. Outside string literals: convert ? -> $1, $2, ... and LIKE -> ILIKE (SQLite LIKE is case-insensitive)
  let out = '';
  let paramIdx = 0;
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      i++;
      while (i < sql.length) {
        out += sql[i];
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out += sql[i + 1];
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '?') {
      paramIdx++;
      out += `$${paramIdx}`;
      i++;
      continue;
    }

    // Replace standalone LIKE with ILIKE (avoid touching ILIKE or NOT LIKE inside words)
    if (
      (ch === 'L' || ch === 'l') &&
      sql.slice(i, i + 4).toUpperCase() === 'LIKE' &&
      (i === 0 || !/[a-zA-Z0-9_]/.test(sql[i - 1])) &&
      (i + 4 >= sql.length || !/[a-zA-Z0-9_]/.test(sql[i + 4]))
    ) {
      out += 'ILIKE';
      i += 4;
      continue;
    }

    out += ch;
    i++;
  }
  sql = out;

  if (addedOnConflictNothing) {
    sql = `${sql} ON CONFLICT DO NOTHING`;
  }

  // 7. Append RETURNING id on INSERT statements targeting numeric-id tables when requested
  let hasReturningId = false;
  if (options.appendReturningId && /^INSERT\s+INTO\b/i.test(sql) && !/\bRETURNING\b/i.test(sql)) {
    const tblMatch = sql.match(/^INSERT\s+INTO\s+"?([a-zA-Z0-9_]+)"?/i);
    const tblName = tblMatch?.[1]?.toLowerCase() || '';
    if (tblName && !NO_NUMERIC_ID_TABLES.has(tblName)) {
      sql = `${sql} RETURNING id`;
      hasReturningId = true;
    }
  }

  return { sql, hasReturningId };
}

class NeonPreparedStatement implements CompatPreparedStatement {
  readonly rawSql: string;
  readonly boundParams: unknown[];
  private readonly executeSingle: (
    rawSql: string,
    params: unknown[],
    wantReturningId: boolean
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number; hasReturningId: boolean }>;

  constructor(
    rawSql: string,
    executeSingle: NeonPreparedStatement['executeSingle'],
    boundParams: unknown[] = []
  ) {
    this.rawSql = rawSql;
    this.executeSingle = executeSingle;
    this.boundParams = boundParams;
  }

  bind(...values: unknown[]): CompatPreparedStatement {
    return new NeonPreparedStatement(
      this.rawSql,
      this.executeSingle,
      values.map((v) => (v === undefined ? null : v))
    );
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[] }> {
    const { rows } = await this.executeSingle(this.rawSql, this.boundParams, false);
    return { results: rows as T[] };
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const { rows } = await this.executeSingle(this.rawSql, this.boundParams, false);
    if (!rows || rows.length === 0) return null;
    if (colName !== undefined) {
      return (rows[0][colName] ?? null) as T | null;
    }
    return rows[0] as T;
  }

  async run(): Promise<{ meta: { changes: number; last_row_id: number } }> {
    const { rows, rowCount, hasReturningId } = await this.executeSingle(
      this.rawSql,
      this.boundParams,
      true
    );
    const lastRowId =
      hasReturningId && rows.length > 0 && rows[0].id !== undefined ? Number(rows[0].id) : 0;
    return {
      meta: {
        changes: Number.isFinite(rowCount) ? rowCount : rows.length,
        last_row_id: Number.isFinite(lastRowId) ? lastRowId : 0,
      },
    };
  }
}

// PostgreSQL OIDs returned as strings by pg/@neondatabase/serverless that SQLite/D1 returns as numbers:
// 20 = int8 (BIGINT, BIGSERIAL, COUNT(*), SUM(int)), 1700 = numeric (DECIMAL/NUMERIC)
const PG_NUMERIC_STRING_OIDS = new Set([20, 1700]);

function coerceNumericPgRows(
  rows: Record<string, unknown>[],
  fields?: Array<{ name?: string; dataTypeID?: number }>
): Record<string, unknown>[] {
  if (!rows.length || !Array.isArray(fields) || fields.length === 0) return rows;
  const numericCols: string[] = [];
  for (const f of fields) {
    if (f?.name && typeof f.dataTypeID === 'number' && PG_NUMERIC_STRING_OIDS.has(f.dataTypeID)) {
      numericCols.push(f.name);
    }
  }
  if (numericCols.length === 0) return rows;
  for (const row of rows) {
    for (const col of numericCols) {
      const val = row[col];
      if (typeof val === 'string' && val !== '') {
        const num = Number(val);
        if (Number.isFinite(num) && Math.abs(num) <= Number.MAX_SAFE_INTEGER) {
          row[col] = num;
        }
      }
    }
  }
  return rows;
}

/**
 * Create a D1-compatible database client backed by Neon Serverless PostgreSQL over HTTP.
 */
export function createNeonD1Adapter(connectionString: string): CompatDatabase {
  const sql = neon(connectionString, { fullResults: true });

  const executeSingle = async (
    rawSql: string,
    params: unknown[],
    wantReturningId: boolean
  ): Promise<{ rows: Record<string, unknown>[]; rowCount: number; hasReturningId: boolean }> => {
    const { sql: pgSql, hasReturningId } = translateSqliteToPostgres(rawSql, {
      appendReturningId: wantReturningId,
    });
    const res = await sql.query(pgSql, params);
    const rawRows = (Array.isArray(res.rows) ? res.rows : []) as Record<string, unknown>[];
    const rows = coerceNumericPgRows(
      rawRows,
      (res as { fields?: Array<{ name?: string; dataTypeID?: number }> }).fields
    );
    const rowCount = typeof res.rowCount === 'number' ? res.rowCount : rows.length;
    return { rows, rowCount, hasReturningId };
  };

  return {
    prepare(query: string): CompatPreparedStatement {
      return new NeonPreparedStatement(query, executeSingle);
    },

    async batch<T = Record<string, unknown>>(
      statements: CompatPreparedStatement[]
    ): Promise<Array<{ results: T[]; meta: { changes: number; last_row_id: number } }>> {
      if (statements.length === 0) return [];
      const translated = statements.map((stmt) => {
        const s = stmt as NeonPreparedStatement;
        const t = translateSqliteToPostgres(s.rawSql, { appendReturningId: true });
        return { pgSql: t.sql, params: s.boundParams, hasReturningId: t.hasReturningId };
      });

      const txResults = await sql.transaction((txn) =>
        translated.map((item) => txn.query(item.pgSql, item.params))
      );

      return txResults.map((res, idx) => {
        const rawRows = (Array.isArray(res.rows) ? res.rows : []) as Record<string, unknown>[];
        const rows = coerceNumericPgRows(
          rawRows,
          (res as { fields?: Array<{ name?: string; dataTypeID?: number }> }).fields
        );
        const rowCount = typeof res.rowCount === 'number' ? res.rowCount : rows.length;
        const lastRowId =
          translated[idx].hasReturningId && rows.length > 0 && rows[0].id !== undefined
            ? Number(rows[0].id)
            : 0;
        return {
          results: rows as T[],
          meta: {
            changes: Number.isFinite(rowCount) ? rowCount : rows.length,
            last_row_id: Number.isFinite(lastRowId) ? lastRowId : 0,
          },
        };
      });
    },
  };
}
