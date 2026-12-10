/**
 * Shared types between the server (Hive engine / API) and the app.
 */

/** A single cell in a result set. Hive returns everything as text or number;
 *  the engine normalizes to string | number | boolean | null. */
export type Cell = string | number | boolean | null;

/** A result set as Hive/beekeeper would return it: column names plus rows. */
export interface ResultSet {
  columns: string[];
  rows: Cell[][];
}

/** How the server executes HQL. */
export type HiveMode = 'local' | 'hive';

/** The single database change primitive: every schema change is one of these. */
export interface Migration {
  /** Zero-padded version, e.g. "0001". Files are applied in order. */
  version: string;
  /** Human readable name, e.g. "create core tables". */
  name: string;
  /** Ordered list of HQL statements to execute. */
  statements: string[];
}
