/**
 * Migration runner.
 *
 * Applies numbered .hql migration files in order against the engine and
 * records each applied migration in the schema_migrations table. The same
 * runner drives the Docker/Hive bootstrap, so local and cluster schemas
 * are guaranteed to be identical.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { HiveEngine } from '../hql/engine.ts';

export interface AppliedMigration {
  version: string;
  name: string;
}

/** Parse a migration file name like "0001_create_zomato_tables.hql". */
export function parseMigrationFilename(filename: string): { version: string; name: string } | null {
  const base = basename(filename);
  if (!base.endsWith('.hql')) return null;
  const match = base.match(/^(\d{4})_([a-z0-9_]+)\.hql$/i);
  if (!match) return null;
  return { version: match[1], name: match[2] };
}

/** Split a .hql file into individual statements on ';' boundaries. */
export function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      current += ch;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        current += '*/';
        i++;
      } else {
        current += ch;
      }
      continue;
    }
    if (!inString && ch === '-' && next === '-') {
      inLineComment = true;
      current += ch;
      continue;
    }
    if (!inString && ch === '/' && next === '*') {
      inBlockComment = true;
      current += ch;
      continue;
    }
    if (ch === "'") {
      inString = !inString;
      current += ch;
      continue;
    }
    if (ch === ';' && !inString) {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

/** Migrations already recorded in the schema_migrations table. */
export function appliedMigrations(engine: HiveEngine): AppliedMigration[] {
  const table = engine.table('schema_migrations');
  if (!table) return [];
  return table.rows.map((row) => ({
    version: String(row.version ?? ''),
    name: String(row.name ?? ''),
  }));
}

/**
 * Apply every migration file in the given directory that is not yet applied.
 * Returns the list of migrations applied in this run.
 */
export function runMigrations(engine: HiveEngine, migrationsDir: string): AppliedMigration[] {
  const applied = new Set(appliedMigrations(engine).map((m) => m.version));
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.hql'))
    .map((f) => ({ file: f, meta: parseMigrationFilename(f)! }))
    .filter((f) => f.meta !== null)
    .sort((a, b) => a.meta.version.localeCompare(b.meta.version));

  const newlyApplied: AppliedMigration[] = [];
  for (const { file, meta } of files) {
    if (applied.has(meta.version)) continue;
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    for (const statement of splitStatements(sql)) {
      engine.execute(statement);
    }
    // Record the migration itself.
    engine.execute(
      `INSERT OVERWRITE TABLE schema_migrations SELECT '${meta.version}', '${meta.name}', '${new Date().toISOString()}'`,
    );
    newlyApplied.push(meta);
  }
  return newlyApplied;
}
