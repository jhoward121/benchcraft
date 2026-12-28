/**
 * BenchCraft Live Neon -> Cloudflare D1 Migration Script
 *
 * Reverses scripts/migrate-d1-to-neon.ts. Migrates production data from
 * Neon PostgreSQL back to Cloudflare D1 for all three environments.
 *
 * Prerequisites:
 *   - CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set (for `cf d1` auth)
 *   - DATABASE_URL set (Neon PostgreSQL connection string, from .secrets)
 *
 * Usage:
 *   $env:DATABASE_URL="postgresql://..."
 *   $env:CLOUDFLARE_API_TOKEN="..."
 *   $env:CLOUDFLARE_ACCOUNT_ID="..."
 *   npx tsx scripts/migrate-neon-to-d1.ts
 *
 * What it does:
 *   1. Exports all 22 live tables from Neon PostgreSQL via @neondatabase/serverless.
 *   2. Applies deploy/cloudflare/schema.sql to each target D1 database.
 *   3. Inserts every row in foreign-key dependency order preserving exact primary keys.
 *   4. Resets AUTOINCREMENT sequences so future inserts continue seamlessly.
 *   5. Verifies exact row count parity table-by-table between Neon and D1.
 */

import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { neon } from '@neondatabase/serverless';

const PROD_D1_DATABASE_ID = '645a1813-2baf-434b-98ba-05fe7098d415'; // benchcraft-db
const DEV_D1_DATABASE_ID = '9a1b86ea-e61c-4a57-b65e-df787f612131'; // benchcraft-db-dev
const TEST_D1_DATABASE_ID = 'd26f9848-be92-4fc7-9f53-646d9fcbdaa5'; // benchcraft-db-test

const TABLES_IN_FK_ORDER = [
  { name: 'topics', pkCols: ['id'], hasSerialId: true },
  { name: 'content_items', pkCols: ['id'], hasSerialId: true },
  { name: 'affiliate_offers', pkCols: ['id'], hasSerialId: true },
  { name: 'ad_campaigns', pkCols: ['id'], hasSerialId: true },
  { name: 'content_ad_matches', pkCols: ['id'], hasSerialId: true },
  { name: 'ad_events', pkCols: ['id'], hasSerialId: true },
  { name: 'automation_runs', pkCols: ['id'], hasSerialId: true },
  { name: 'settings', pkCols: ['key'], hasSerialId: false },
  { name: 'contact_messages', pkCols: ['id'], hasSerialId: true },
  { name: 'community_rooms', pkCols: ['id'], hasSerialId: true },
  { name: 'community_messages', pkCols: ['id'], hasSerialId: true },
  { name: 'community_users', pkCols: ['discord_user_id'], hasSerialId: false },
  { name: 'community_media', pkCols: ['id'], hasSerialId: false },
  { name: 'community_events', pkCols: ['id'], hasSerialId: true },
  { name: 'spotlight_channels', pkCols: ['id'], hasSerialId: true },
  { name: 'spotlight_videos', pkCols: ['id'], hasSerialId: true },
  { name: 'creator_profiles', pkCols: ['channel_row_id'], hasSerialId: false },
  { name: 'creator_channel_owners', pkCols: ['channel_row_id', 'discord_user_id'], hasSerialId: false },
  { name: 'creator_claim_requests', pkCols: ['id'], hasSerialId: true },
  { name: 'creator_posts', pkCols: ['id'], hasSerialId: true },
  { name: 'channel_suggestions', pkCols: ['id'], hasSerialId: true },
  { name: 'page_visits', pkCols: ['id'], hasSerialId: true },
] as const;

type NeonRow = Record<string, unknown>;

function splitSqlStatements(sqlFile: string): string[] {
  return sqlFile
    .split(/;\s*(?:\r?\n|$)/)
    .map((chunk) =>
      chunk
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim()
    )
    .filter((s) => s.length > 0);
}

function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) {
    return process.env.DATABASE_URL.trim();
  }
  const secretsPath = path.resolve(process.cwd(), '.secrets');
  if (fs.existsSync(secretsPath)) {
    const lines = fs.readFileSync(secretsPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*DATABASE_URL\s*=\s*(.+?)\s*$/);
      if (m && m[1]) {
        return m[1].replace(/^["']|["']$/g, '').trim();
      }
    }
  }
  return '';
}

function escapeSqlString(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  const s = String(val);
  return `'${s.replace(/'/g, "''")}'`;
}

function runLiveD1SqlStatements(
  sqlStatements: string[],
  databaseId: string
): Array<Array<NeonRow>> {
  if (sqlStatements.length === 0) return [];

  // Write SQL statements as a batch JSON file to avoid Windows command-line
  // length limits (~32K chars) that --sql hits when a single INSERT contains
  // large binary/base64 content (e.g. community_media.data_base64).
  const batch = sqlStatements.map((sql) => ({ sql }));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'benchcraft-d1-batch-'));
  const batchPath = path.join(tmpDir, 'batch.json');
  fs.writeFileSync(batchPath, JSON.stringify(batch), 'utf8');

  const localCfScript = path.resolve(process.cwd(), 'node_modules', 'cf', 'bin', 'cf');
  const raw = fs.existsSync(localCfScript)
    ? execFileSync(
        process.execPath,
        [localCfScript, 'd1', 'query', databaseId, '-q', '--batch', `@${batchPath}`],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: false }
      )
    : execFileSync(
        process.platform === 'win32' ? 'npx.cmd' : 'npx',
        ['cf', 'd1', 'query', databaseId, '-q', '--batch', `@${batchPath}`],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' }
      );
  fs.rmSync(tmpDir, { recursive: true, force: true });

  const firstBracket = raw.indexOf('[');
  const firstBrace = raw.indexOf('{');
  const start =
    firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)
      ? firstBracket
      : firstBrace;
  if (start === -1) {
    throw new Error(`Unexpected cf d1 query output (no JSON): ${raw.slice(0, 300)}`);
  }
  const parsed = JSON.parse(raw.slice(start)) as
    | Array<{ results?: NeonRow[] }>
    | { result?: Array<{ results?: NeonRow[] }>; results?: NeonRow[] };
  if (Array.isArray(parsed)) {
    return parsed.map((block) => block?.results || []);
  }
  if (Array.isArray(parsed.result)) {
    return parsed.result.map((block) => block?.results || []);
  }
  if (Array.isArray(parsed.results)) {
    return [parsed.results];
  }
  return [];
}

function applySchemaToD1(databaseId: string): void {
  const schemaPath = path.resolve(process.cwd(), 'deploy/cloudflare/schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  const ddlStmts = splitSqlStatements(schemaSql);
  console.log(`  Applying ${ddlStmts.length} DDL statements to D1 database ${databaseId}...`);
  // Execute DDL in batches to avoid hitting D1 response limits
  const batchSize = 10;
  for (let i = 0; i < ddlStmts.length; i += batchSize) {
    const batch = ddlStmts.slice(i, i + batchSize);
    runLiveD1SqlStatements(batch, databaseId);
  }
  console.log('  Schema applied successfully.');
}

function clearD1Data(databaseId: string): void {
  // Delete in reverse FK order to respect foreign key constraints
  const TABLES_IN_REVERSE_FK_ORDER = [...TABLES_IN_FK_ORDER].reverse();
  console.log(`  Clearing existing data from D1 database ${databaseId}...`);
  for (const tbl of TABLES_IN_REVERSE_FK_ORDER) {
    runLiveD1SqlStatements([`DELETE FROM "${tbl.name}"`], databaseId);
  }
  // Reset all AUTOINCREMENT sequences
  const resetSeqs = TABLES_IN_FK_ORDER.filter((t) => t.hasSerialId).map(
    (t) => `DELETE FROM sqlite_sequence WHERE name = '${t.name}'`
  );
  if (resetSeqs.length > 0) {
    runLiveD1SqlStatements(resetSeqs, databaseId);
  }
  console.log('  Existing data cleared.');
}

async function exportAllTablesFromNeon(): Promise<Record<string, NeonRow[]>> {
  const databaseUrl = loadDatabaseUrl();
  if (!databaseUrl) {
    console.error('ERROR: Set DATABASE_URL to your Neon PostgreSQL connection string first.');
    process.exit(1);
  }

  const sql = neon(databaseUrl, { fullResults: true });
  const exported: Record<string, NeonRow[]> = {};

  console.log('  [1/5] Counting rows across all Neon tables...');
  for (const tbl of TABLES_IN_FK_ORDER) {
    const res = await sql.query(`SELECT COUNT(*) AS cnt FROM "${tbl.name}"`);
    const cnt = Number((res.rows[0] as { cnt?: string | number })?.cnt || 0);
    exported[tbl.name] = [];
    console.log(`    Neon ${tbl.name}: ${cnt} rows`);
  }

  console.log('  [2/5] Exporting all rows from Neon...');
  for (const tbl of TABLES_IN_FK_ORDER) {
    const res = await sql.query(`SELECT * FROM "${tbl.name}"`);
    const rows = (res.rows as NeonRow[]) || [];
    exported[tbl.name] = rows;
    console.log(`    Neon ${tbl.name}: ${rows.length} rows exported`);
  }

  return exported;
}

function insertRowsIntoD1(
  tbl: { name: string; pkCols: readonly string[]; hasSerialId: boolean },
  rows: NeonRow[],
  databaseId: string
): void {
  if (rows.length === 0) {
    console.log(`    D1 ${tbl.name}: 0 rows (skipped)`);
    return;
  }

  const sample = rows[0];
  const cols = Object.keys(sample);
  const pkList = tbl.pkCols.join(', ');

  // Tables with very large blob/text columns (e.g. community_media.data_base64)
  // cannot be inserted in one SQL statement because D1 rejects statements that
  // exceed its per-statement size limit (SQLITE_TOOBIG).  For those we insert
  // without the blob column, then update it in small chunks.
  const LARGE_BLOB_COL: Record<string, string> = {
    community_media: 'data_base64',
  };
  const blobCol = LARGE_BLOB_COL[tbl.name];
  const insertCols = blobCol ? cols.filter((c) => c !== blobCol) : cols;
  const insertColList = insertCols.join(', ');
  // NOT NULL blob columns must have a value on INSERT; seed with empty string,
  // then append chunks via UPDATE ... SET col = col || chunk below.
  const insertWithBlobSeed = blobCol
    ? [...insertCols, blobCol]
    : insertCols;
  const insertWithBlobSeedList = insertWithBlobSeed.join(', ');

  // Upsert: on conflict with existing primary key, update all non-PK columns
  // (excluding the blob column, which we handle separately below)
  const nonPkCols = cols.filter((c) => !tbl.pkCols.includes(c));
  const updateNonPkCols = blobCol
    ? nonPkCols.filter((c) => c !== blobCol)
    : nonPkCols;
  const updateSet = updateNonPkCols.map((c) => `"${c}" = excluded."${c}"`).join(', ');

  const batchSize =
    tbl.name === 'content_items' ? 5
    : tbl.name === 'content_ad_matches' ? 10
    : tbl.name === 'spotlight_videos' ? 25
    : tbl.name === 'affiliate_offers' ? 10
    : tbl.name === 'ad_campaigns' ? 10
    : tbl.name === 'automation_runs' ? 10
    : tbl.name === 'ad_events' ? 10
    : tbl.name === 'community_media' ? 1
    : 20;
  let inserted = 0;

  for (let i = 0; i < rows.length; i += batchSize) {
    const slice = rows.slice(i, i + batchSize);
    const statements: string[] = [];
    for (const row of slice) {
      const baseValues = insertCols.map((c) => escapeSqlString(row[c]));
      const values = blobCol
        ? [...baseValues, "''"].join(', ')
        : baseValues.join(', ');
      statements.push(
        `INSERT INTO "${tbl.name}" (${insertWithBlobSeedList}) VALUES (${values})
         ON CONFLICT (${pkList}) DO UPDATE SET ${updateSet}`
      );
    }
    runLiveD1SqlStatements(statements, databaseId);
    inserted += slice.length;
  }

  // Write large blob columns in small chunks to stay under D1's statement size limit
  if (blobCol) {
    const pkCol = tbl.pkCols[0];
    const chunkSize = 8000;
    console.log(`    Writing ${blobCol} in ${chunkSize}-byte chunks...`);
    for (const row of rows) {
      const blobVal = String(row[blobCol] || '');
      if (blobVal.length === 0) continue;
      const pkVal = String(row[pkCol]);
      let offset = 0;
      while (offset < blobVal.length) {
        const chunk = blobVal.slice(offset, offset + chunkSize);
        const sql =
          `UPDATE "${tbl.name}" SET "${blobCol}" = "${blobCol}" || ${escapeSqlString(chunk)} WHERE "${pkCol}" = ${escapeSqlString(pkVal)}`;
        runLiveD1SqlStatements([sql], databaseId);
        offset += chunkSize;
      }
    }
  }

  // Reset AUTOINCREMENT sequence so future inserts continue seamlessly
  if (tbl.hasSerialId) {
    const pkCol = tbl.pkCols[0];
    runLiveD1SqlStatements(
      [`DELETE FROM sqlite_sequence WHERE name = '${tbl.name}';` +
       `INSERT INTO sqlite_sequence (name, seq) VALUES ('${tbl.name}', COALESCE((SELECT MAX("${pkCol}") FROM "${tbl.name}"), 0));`],
      databaseId
    );
  }

  // Verify row count
  const countRes = runLiveD1SqlStatements([`SELECT COUNT(*) AS cnt FROM "${tbl.name}"`], databaseId);
  const d1Cnt = Number(countRes[0]?.[0]?.cnt || 0);
  console.log(`    [MIGRATED] ${tbl.name}: Neon=${rows.length} -> D1=${d1Cnt}`);

  if (d1Cnt !== rows.length) {
    console.error(`    WARNING: Row count mismatch for ${tbl.name}! Neon=${rows.length}, D1=${d1Cnt}`);
  }
}

async function main() {
  const exportOnlyIdx = process.argv.indexOf('--export-only');
  const fromDirIdx = process.argv.indexOf('--from-dir');
  const targetIdx = process.argv.indexOf('--target');
  const target = targetIdx !== -1 && process.argv[targetIdx + 1] ? process.argv[targetIdx + 1] : 'all';
  const dumpDir =
    fromDirIdx !== -1 && process.argv[fromDirIdx + 1]
      ? process.argv[fromDirIdx + 1]
      : null;

  // Step 1: Load rows either from cached JSON export or directly from live Neon
  let exported: Record<string, NeonRow[]> = {};

  if (fromDirIdx !== -1 && dumpDir) {
    console.log(`Reading exported Neon snapshot from ${dumpDir}...`);
    for (const tbl of TABLES_IN_FK_ORDER) {
      const p = path.join(dumpDir, `${tbl.name}.json`);
      exported[tbl.name] = fs.existsSync(p) ? (JSON.parse(fs.readFileSync(p, 'utf8')) as NeonRow[]) : [];
      console.log(`  loaded ${tbl.name}: ${exported[tbl.name].length} rows`);
    }
  } else {
    console.log('Exporting all tables from live Neon PostgreSQL...');
    if (dumpDir) fs.mkdirSync(dumpDir, { recursive: true });
    exported = await exportAllTablesFromNeon();
    for (const tbl of TABLES_IN_FK_ORDER) {
      const rows = exported[tbl.name] || [];
      console.log(`  Neon ${tbl.name}: ${rows.length} rows`);
      if (dumpDir) {
        fs.writeFileSync(path.join(dumpDir, `${tbl.name}.json`), JSON.stringify(rows, null, 2));
      }
    }
  }

  if (exportOnlyIdx !== -1) {
    console.log('Export-only mode complete.');
    return;
  }

  // Determine target databases
  const targets: Array<{ label: string; id: string }> = [];
  if (target === 'all' || target === 'prod') {
    targets.push({ label: 'PRODUCTION (benchcraft-db)', id: PROD_D1_DATABASE_ID });
  }
  if (target === 'all' || target === 'dev') {
    targets.push({ label: 'DEV (benchcraft-db-dev)', id: DEV_D1_DATABASE_ID });
  }
  if (target === 'all' || target === 'test') {
    targets.push({ label: 'TEST (benchcraft-db-test)', id: TEST_D1_DATABASE_ID });
  }

  if (targets.length === 0) {
    console.error(`ERROR: Unknown target "${target}". Use: all, prod, dev, or test.`);
    process.exit(1);
  }

  for (const tgt of targets) {
    console.log(`\n========================================`);
    console.log(`Migrating to ${tgt.label} (${tgt.id})`);
    console.log(`========================================\n`);

    // Step 2: Apply D1 schema
    applySchemaToD1(tgt.id);

    // Step 2b: Clear existing data so Neon is authoritative (D1 may have worker-seeded rows)
    clearD1Data(tgt.id);

    // Step 3: Insert rows table-by-table in FK order
    console.log(`\nImporting rows into ${tgt.label} D1...`);
    for (const tbl of TABLES_IN_FK_ORDER) {
      const rows = exported[tbl.name] || [];
      insertRowsIntoD1(tbl, rows, tgt.id);
    }

    console.log(`\n=== ${tgt.label} MIGRATION COMPLETE ===\n`);
  }

  console.log('========================================');
  console.log('NEON TO D1 MIGRATION FULLY COMPLETE');
  console.log('========================================');
  console.log('\nNext steps:');
  console.log('  1. Remove DATABASE_URL from Cloudflare environment variables for all environments');
  console.log('     (prod, dev, test) so the worker falls back to the D1 binding.');
  console.log('  2. Deploy the worker code to dev and test via GitHub Actions:');
  console.log('     https://github.com/jhoward121/benchcraft/actions/workflows/ci-cd.yml');
  console.log('     - environment=dev, ref=(empty for main)');
  console.log('     - environment=test, ref=(empty for main)');
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
