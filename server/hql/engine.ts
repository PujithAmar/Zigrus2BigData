/**
 * HQL execution facade.
 *
 * Wraps either the local in-process engine or the beekeeper-backed Hive
 * client behind one interface, so the API layer is identical in both modes.
 * The HQL strings are shared, so local and cluster results stay in sync.
 */

import {
  createCatalog, createDatabase, executeAst, type Catalog, type Table,
} from './evaluator.ts';
import { parseStatement } from './parser.ts';
import type { ResultSet, HiveMode } from '../../shared/types.ts';
import { runBeekeeper, type BeekeeperConfig } from '../hive/beekeeper.ts';

/** Uniform executor interface used by the API layer. */
export interface HqlExecutor {
  execute(hql: string): Promise<ResultSet | undefined>;
  database: string;
}

/** Local in-memory engine with full DDL/DML support (tests, dev). */
export class HiveEngine implements HqlExecutor {
  readonly catalog: Catalog;
  private currentDb = 'default';

  constructor() {
    this.catalog = createCatalog();
    createDatabase(this.catalog, 'default');
  }

  get database(): string {
    return this.currentDb;
  }

  use(database: string): void {
    if (!this.catalog.databases.has(database.toLowerCase())) {
      throw new Error(`database '${database}' does not exist`);
    }
    this.currentDb = database;
  }

  table(name: string): Table | undefined {
    const parts = name.split('.');
    const db = parts.length > 1 ? parts[0] : this.currentDb;
    const t = parts.length > 1 ? parts[1] : name;
    return this.catalog.databases.get(db.toLowerCase())?.get(t.toLowerCase());
  }

  async execute(sql: string): Promise<ResultSet | undefined> {
    const stmt = parseStatement(sql);
    return executeAst(this.catalog, stmt, this.currentDb);
  }

  /** Insert parsed rows into a table (loader path). */
  insertRows(tableName: string, rows: Record<string, ResultSet['rows'][number][number]>[]): void {
    const table = this.table(tableName);
    if (!table) throw new Error(`table '${tableName}' does not exist`);
    table.rows.push(...rows);
  }
}

/** Executor that runs HQL against a real HiveServer2 via beekeeper. */
export class BeekeeperExecutor implements HqlExecutor {
  readonly database = 'default';
  private config: BeekeeperConfig;

  constructor(config: BeekeeperConfig) {
    this.config = config;
  }

  async execute(hql: string): Promise<ResultSet | undefined> {
    // Beekeeper runs one statement per call; the migration runner and
    // loader must send single statements.
    return runBeekeeper(this.config, hql);
  }
}

/** Factory: build the executor for the requested mode. */
export function createExecutor(
  mode: HiveMode,
  hiveConfig?: BeekeeperConfig,
): HqlExecutor {
  if (mode === 'hive') {
    if (!hiveConfig) throw new Error('HIVE_MODE=hive requires a Hive connection config');
    return new BeekeeperExecutor(hiveConfig);
  }
  return new HiveEngine();
}
