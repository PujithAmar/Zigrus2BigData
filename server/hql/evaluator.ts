/**
 * Evaluator for the HiveQL subset this project needs.
 *
 * Executes parsed statements against an in-memory table store. This is the
 * local execution engine used by tests and the dev server; the same HQL
 * strings run unchanged against a real Hive cluster in Docker.
 */

import type {
  Statement, SelectStmt, SelectItem, Expr, FuncCall,
} from './ast.ts';
import { parseStatement } from './parser.ts';
import type { ResultSet, Cell } from '../../shared/types.ts';

export class HqlExecError extends Error {
  constructor(message: string) {
    super(`HQL execution error: ${message}`);
    this.name = 'HqlExecError';
  }
}

/** A column with its Hive type name. */
export interface ColumnDef {
  name: string;
  type: string;
}

/** In-memory table: rows are objects keyed by lowercase column name. */
export interface Table {
  name: string;
  columns: ColumnDef[];
  rows: Record<string, Cell>[];
}

/** The schema/data catalog the engine runs against. */
export interface Catalog {
  databases: Map<string, Map<string, Table>>;
}

export function createCatalog(): Catalog {
  return { databases: new Map() };
}

export function createDatabase(catalog: Catalog, name: string): Map<string, Table> {
  let db = catalog.databases.get(name.toLowerCase());
  if (!db) {
    db = new Map();
    catalog.databases.set(name.toLowerCase(), db);
  }
  return db;
}

export function getDatabase(catalog: Catalog, name: string): Map<string, Table> | undefined {
  return catalog.databases.get(name.toLowerCase());
}

export function createTable(
  catalog: Catalog,
  dbName: string,
  name: string,
  columns: ColumnDef[],
): Table {
  const db = createDatabase(catalog, dbName);
  const table: Table = { name, columns, rows: [] };
  db.set(name.toLowerCase(), table);
  return table;
}

export function findTable(catalog: Catalog, dbName: string, name: string): Table | undefined {
  const parts = name.split('.');
  const db = parts.length > 1 ? parts[0] : dbName;
  const tableName = parts.length > 1 ? parts[1] : name;
  return getDatabase(catalog, db)?.get(tableName.toLowerCase());
}

// ---------- Value helpers ----------

/** Coerce string literals to numbers when comparing with numbers. */
function toNumber(v: Cell): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v);
    return v.trim() !== '' && !Number.isNaN(n) ? n : null;
  }
  return null;
}

function compareCells(a: Cell, b: Cell): number {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : -1;
  if (b === null || b === undefined) return 1;
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) return na < nb ? -1 : na > nb ? 1 : 0;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function likeMatch(value: string, pattern: string): boolean {
  // Convert SQL LIKE pattern (% and _) to RegExp.
  let regex = '^';
  for (const ch of pattern) {
    if (ch === '%') regex += '.*';
    else if (ch === '_') regex += '.';
    else if ('\\^$.|*+?()[]{}'.includes(ch)) regex += `\\${ch}`;
    else regex += ch;
  }
  regex += '$';
  return new RegExp(regex, 'i').test(value);
}

// ---------- Expression evaluation ----------

function isAggregate(expr: Expr): boolean {
  if (expr.kind === 'func') return AGGREGATE_NAMES.has(expr.name.toUpperCase());
  if (expr.kind === 'binary') return isAggregate(expr.left) || isAggregate(expr.right);
  if (expr.kind === 'boolean') return isAggregate(expr.left) || isAggregate(expr.right);
  if (expr.kind === 'unary') return isAggregate(expr.operand);
  if (expr.kind === 'between') {
    return isAggregate(expr.expr) || isAggregate(expr.low) || isAggregate(expr.high);
  }
  if (expr.kind === 'in') return isAggregate(expr.expr) || expr.values.some(isAggregate);
  if (expr.kind === 'like') return isAggregate(expr.expr) || isAggregate(expr.pattern);
  if (expr.kind === 'isnull') return isAggregate(expr.expr);
  if (expr.kind === 'case') {
    return expr.whens.some((w) => isAggregate(w.when) || isAggregate(w.then)) ||
      (expr.else !== undefined && isAggregate(expr.else));
  }
  return false;
}

/** Evaluate a non-aggregate expression against a single row. */
function evalExpr(expr: Expr, row: Record<string, Cell>): Cell {
  switch (expr.kind) {
    case 'literal':
      return expr.value;

    case 'column': {
      const key = expr.name.toLowerCase();
      if (key in row) return row[key];
      throw new HqlExecError(`column '${expr.name}' not found in row`);
    }

    case 'binary': {
      const l = evalExpr(expr.left, row);
      const r = evalExpr(expr.right, row);
      switch (expr.op) {
        case '=': return compareCells(l, r) === 0;
        case '!=': return compareCells(l, r) !== 0;
        case '<': return compareCells(l, r) < 0;
        case '>': return compareCells(l, r) > 0;
        case '<=': return compareCells(l, r) <= 0;
        case '>=': return compareCells(l, r) >= 0;
        default: throw new HqlExecError('unsupported operator');
      }
      break;
    }

    case 'boolean': {
      const l = evalExpr(expr.left, row);
      const r = evalExpr(expr.right, row);
      if (expr.op === 'AND') return truthy(l) && truthy(r);
      return truthy(l) || truthy(r);
    }

    case 'unary':
      return !truthy(evalExpr(expr.operand, row));

    case 'between': {
      const v = evalExpr(expr.expr, row);
      const lo = evalExpr(expr.low, row);
      const hi = evalExpr(expr.high, row);
      const inRange = compareCells(v, lo) >= 0 && compareCells(v, hi) <= 0;
      return expr.negated ? !inRange : inRange;
    }

    case 'in': {
      const v = evalExpr(expr.expr, row);
      const found = expr.values.some((val) => compareCells(v, evalExpr(val, row)) === 0);
      return expr.negated ? !found : found;
    }

    case 'like': {
      const v = evalExpr(expr.expr, row);
      const p = evalExpr(expr.pattern, row);
      if (typeof v !== 'string' || typeof p !== 'string') return false;
      const matched = likeMatch(v, p);
      return expr.negated ? !matched : matched;
    }

    case 'isnull': {
      const v = evalExpr(expr.expr, row);
      const isNull = v === null || v === undefined;
      return expr.negated ? !isNull : isNull;
    }

    case 'case': {
      for (const w of expr.whens) {
        if (truthy(evalExpr(w.when, row))) return evalExpr(w.then, row);
      }
      return expr.else !== undefined ? evalExpr(expr.else, row) : null;
    }

    case 'func':
      return evalScalarFunc(expr, row);
  }
}

/** Scalar (non-aggregate) functions supported by the engine. */
function evalScalarFunc(expr: FuncCall, row: Record<string, Cell>, precomputed?: Cell[]): Cell {
  const args = precomputed ?? expr.args.map((a) => evalExpr(a, row));
  switch (expr.name) {
    case 'ROUND': {
      if (args.length < 1) throw new HqlExecError('ROUND expects at least 1 argument');
      const value = toNumber(args[0]);
      if (value === null) return null;
      const digits = args.length > 1 ? toNumber(args[1]) : 0;
      const d = digits === null ? 0 : Math.max(0, Math.min(10, digits));
      const factor = 10 ** d;
      return Number((Math.round(value * factor) / factor).toFixed(d));
    }
    case 'UPPER':
      return args[0] === null ? null : String(args[0]).toUpperCase();
    case 'LOWER':
      return args[0] === null ? null : String(args[0]).toLowerCase();
    case 'TRIM':
      return args[0] === null ? null : String(args[0]).trim();
    case 'CONCAT':
      return args.filter((a) => a !== null && a !== undefined).map(String).join('');
    case 'LENGTH':
      return args[0] === null ? null : String(args[0]).length;
    default:
      // Unknown functions that are not aggregates get treated as aggregates
      // only when referenced in an aggregation context; otherwise this errors.
      if (AGGREGATE_NAMES.has(expr.name)) {
        throw new HqlExecError(`aggregate function ${expr.name}() used outside of aggregation`);
      }
      throw new HqlExecError(`unknown function ${expr.name}()`);
  }
}

const AGGREGATE_NAMES = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX']);

function truthy(v: Cell): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v !== '' && v.toLowerCase() !== 'false' && v !== '0';
  return false;
}

// ---------- Aggregation ----------

interface GroupedRows {
  groups: Map<string, Record<string, Cell>[]>;
  groupKeys: string[][];
}

function groupRows(rows: Record<string, Cell>[], groupBy: Expr[]): GroupedRows {
  if (groupBy.length === 0) {
    return { groups: new Map([['', rows]]), groupKeys: [[]] };
  }
  const groups = new Map<string, Record<string, Cell>[]>();
  const groupKeys: string[][] = [];
  for (const row of rows) {
    const keyParts = groupBy.map((g) => String(evalExpr(g, row) ?? '∅'));
    const key = keyParts.join('');
    if (!groups.has(key)) {
      groups.set(key, []);
      groupKeys.push(keyParts);
    }
    groups.get(key)!.push(row);
  }
  return { groups, groupKeys };
}

function aggregateValue(
  fn: string,
  distinct: boolean | undefined,
  rows: Record<string, Cell>[],
  expr: Expr | null,
): Cell {
  const evalCol = (row: Record<string, Cell>) => expr ? evalExpr(expr, row) : 1;

  let values: Cell[];
  if (fn === 'COUNT' && expr === null) {
    // COUNT(*)
    return rows.length;
  }
  values = rows
    .map(evalCol)
    .filter((v): v is Cell => v !== null && v !== undefined);
  if (distinct) {
    const seen = new Set<string>();
    values = values.filter((v) => {
      const key = String(v);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  switch (fn) {
    case 'COUNT':
      return values.length;
    case 'SUM':
      return values.reduce<number>((acc, v) => acc + (toNumber(v) ?? 0), 0);
    case 'AVG': {
      if (values.length === 0) return null;
      const total = values.reduce<number>((acc, v) => acc + (toNumber(v) ?? 0), 0);
      return total / values.length;
    }
    case 'MIN':
      if (values.length === 0) return null;
      return values.reduce((a, b) => (compareCells(a, b) <= 0 ? a : b));
    case 'MAX':
      if (values.length === 0) return null;
      return values.reduce((a, b) => (compareCells(a, b) >= 0 ? a : b));
    default:
      throw new HqlExecError(`unsupported aggregate ${fn}`);
  }
}

// ---------- Statement execution ----------

function execSelect(stmt: SelectStmt, catalog: Catalog, defaultDb: string): ResultSet {
  const table = stmt.from ? findTable(catalog, defaultDb, stmt.from) : undefined;
  if (stmt.from && !table) throw new HqlExecError(`table '${stmt.from}' not found`);

  // FROM-less select: a single empty row, e.g. SELECT 'a', 'b'.
  let rows = stmt.from ? table!.rows : [{} as Record<string, Cell>];
  if (stmt.where) {
    rows = rows.filter((row) => truthy(evalExpr(stmt.where!, row)));
  }

  const hasAggregates = stmt.items.some((item) => isAggregate(item.expr)) ||
    (stmt.having ? isAggregate(stmt.having) : false);

  /**
 * Evaluate an expression in an aggregation context: aggregate functions are
 * computed from the group's rows, scalar functions wrap the aggregate result.
 */
function evalAggExpr(expr: Expr, rows: Record<string, Cell>[]): Cell {
  switch (expr.kind) {
    case 'func': {
      if (AGGREGATE_NAMES.has(expr.name)) {
        return aggregateValue(expr.name, expr.distinct, rows, expr.args[0] ?? null);
      }
      // Scalar function wrapping an aggregate: evaluate args in agg context.
      const argValues = expr.args.map((a) => evalAggExpr(a, rows));
      return evalScalarFunc(expr, rows[0] ?? {}, argValues);
    }
    case 'literal':
      return expr.value;
    case 'column': {
      const key = expr.name.toLowerCase();
      return rows[0]?.[key] ?? null;
    }
    case 'case': {
      // GROUP BY CASE: all rows in the group share the same CASE result.
      return evalExpr(expr, rows[0] ?? {});
    }
    default:
      throw new HqlExecError('unsupported expression in aggregate context');
  }
}

// Expand SELECT * into the full column list (only valid on plain selects).
  const expandedItems: SelectItem[] = (() => {
    if (!stmt.items.some((item) => item.expr.kind === 'column' && item.expr.name === '*')) {
      return stmt.items;
    }
    if (stmt.items.length !== 1) {
      throw new HqlExecError('SELECT * cannot be mixed with other columns');
    }
    if (!table) throw new HqlExecError(`table '${stmt.from}' not found`);
    return table.columns.map((c) => ({ expr: { kind: 'column', name: c.name } as Expr, alias: c.name }));
  })();

  let outRows: Cell[][];
  let outColumns: string[];

  if (hasAggregates || stmt.groupBy.length > 0) {
    // Aggregate path
    const { groups } = groupRows(rows, stmt.groupBy);
    outColumns = expandedItems.map((item) => item.alias ?? exprLabel(item.expr));
    outRows = [];
    for (const groupRowsList of groups.values()) {
      const out: Cell[] = [];
      for (const item of expandedItems) {
        if (hasAggregates) {
          out.push(evalAggExpr(item.expr, groupRowsList));
        } else {
          // GROUP BY without aggregates: take value from the first row of the group.
          out.push(groupRowsList[0] ? evalExpr(item.expr, groupRowsList[0]) : null);
        }
      }
      outRows.push(out);
    }

    // HAVING
    if (stmt.having) {
      const having = stmt.having;
      outRows = outRows.filter((row) => {
        // HAVING is evaluated per group; rebuild a synthetic row is complex, so
        // evaluate against the aggregate output using column aliases.
        const synthetic: Record<string, Cell> = {};
        stmt.items.forEach((item, i) => {
          const aliasKey = (item.alias ?? exprLabel(item.expr)).toLowerCase();
          synthetic[aliasKey] = row[i];
          // Also key by expression label so HAVING COUNT(*) resolves correctly.
          const labelKey = exprLabel(item.expr).toLowerCase();
          if (labelKey !== aliasKey) synthetic[labelKey] = row[i];
        });
        return truthy(evalHaving(having, synthetic));
      });
    }
  } else {
    // Plain projection path
    outColumns = expandedItems.map((item) => item.alias ?? exprLabel(item.expr));
    outRows = rows.map((row) => expandedItems.map((item) => evalExpr(item.expr, row)));
  }

  // DISTINCT
  if (stmt.distinct) {
    const seen = new Set<string>();
    outRows = outRows.filter((row) => {
      const key = JSON.stringify(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  // ORDER BY
  if (stmt.orderBy.length > 0) {
    const sortCols = stmt.orderBy.map((o) => {
      // Resolve the order expression to an output column: by alias first,
      // then by matching the select item's expression label.
      const orderLabel = exprLabel(o.expr).toLowerCase();
      let idx = -1;
      for (let i = 0; i < expandedItems.length; i++) {
        const item = expandedItems[i];
        const col = (item.alias ?? exprLabel(item.expr)).toLowerCase();
        if (col === orderLabel || (item.expr.kind === 'column' && item.expr.name.toLowerCase() === orderLabel)) {
          idx = i;
          break;
        }
      }
      return { idx, desc: o.desc };
    });
    outRows.sort((a, b) => {
      for (const { idx, desc } of sortCols) {
        if (idx < 0) continue;
        const cmp = compareCells(a[idx], b[idx]);
        if (cmp !== 0) return desc ? -cmp : cmp;
      }
      return 0;
    });
  }

  // LIMIT
  if (stmt.limit !== undefined) {
    outRows = outRows.slice(0, stmt.limit);
  }

  return { columns: outColumns, rows: outRows };
}

/** Evaluate HAVING, allowing aggregate references by resolved alias. */
function evalHaving(expr: Expr, synthetic: Record<string, Cell>): Cell {
  switch (expr.kind) {
    case 'column': {
      const key = expr.name.toLowerCase();
      if (key in synthetic) return synthetic[key];
      throw new HqlExecError(`HAVING references unknown column '${expr.name}'`);
    }
    case 'func': {
      // Re-aggregate from the already computed synthetic row.
      if (expr.name === 'COUNT' && expr.args.length === 0) {
        const v = synthetic['count'] ?? synthetic['count(*)'];
        return v === null || v === undefined ? 0 : Number(v);
      }
      const argKey = exprLabel(expr.args[0]).toLowerCase();
      const val = synthetic[argKey];
      switch (expr.name) {
        case 'AVG': return val === null ? null : Number(val);
        case 'MIN': return val;
        case 'MAX': return val;
        case 'SUM': return val === null ? 0 : Number(val);
        default: throw new HqlExecError(`unsupported aggregate in HAVING: ${expr.name}`);
      }
    }
    case 'binary': {
      const l = evalHaving(expr.left, synthetic);
      const r = evalHaving(expr.right, synthetic);
      switch (expr.op) {
        case '=': return compareCells(l, r) === 0;
        case '!=': return compareCells(l, r) !== 0;
        case '<': return compareCells(l, r) < 0;
        case '>': return compareCells(l, r) > 0;
        case '<=': return compareCells(l, r) <= 0;
        case '>=': return compareCells(l, r) >= 0;
        default: throw new HqlExecError('unsupported operator');
      }
      break;
    }
    case 'boolean': {
      const l = evalHaving(expr.left, synthetic);
      const r = evalHaving(expr.right, synthetic);
      return expr.op === 'AND' ? truthy(l) && truthy(r) : truthy(l) || truthy(r);
    }
    case 'unary':
      return !truthy(evalHaving(expr.operand, synthetic));
    case 'literal':
      return expr.value;
    default:
      throw new HqlExecError('unsupported expression in HAVING');
  }
}

function exprLabel(expr: Expr): string {
  switch (expr.kind) {
    case 'column': return expr.name;
    case 'func': {
      const args = expr.args.length === 0 ? '*' : expr.args.map(exprLabel).join(', ');
      return `${expr.name}(${args})`;
    }
    case 'literal': return String(expr.value);
    default: return 'expr';
  }
}

// ---------- Public API ----------

/**
 * Execute one HQL statement against the catalog.
 * Returns a ResultSet for queries, or undefined for DDL/DML statements.
 */
export function executeStatement(
  catalog: Catalog,
  sql: string,
  defaultDb = 'default',
): ResultSet | undefined {
  const stmt = parseStatement(sql);
  return executeAst(catalog, stmt, defaultDb);
}

export function executeAst(
  catalog: Catalog,
  stmt: Statement,
  defaultDb = 'default',
): ResultSet | undefined {
  switch (stmt.type) {
    case 'select':
      return execSelect(stmt, catalog, defaultDb);

    case 'create-table': {
      const db = createDatabase(catalog, defaultDb);
      if (db.has(stmt.name.toLowerCase()) && !stmt.ifNotExists) {
        throw new HqlExecError(`table '${stmt.name}' already exists`);
      }
      db.set(stmt.name.toLowerCase(), {
        name: stmt.name,
        columns: stmt.columns,
        rows: [],
      });
      return undefined;
    }

    case 'insert': {
      const target = findTable(catalog, defaultDb, stmt.table);
      if (!target) throw new HqlExecError(`table '${stmt.table}' not found`);
      const result = execSelect(stmt.select, catalog, defaultDb);
      if (!result) throw new HqlExecError('insert source returned no result set');
      const tableRows = result.rows.map((row) => {
        const obj: Record<string, Cell> = {};
        const used = new Array(result.columns.length).fill(false);
        // 1. Match source columns to target columns by name (case-insensitive).
        const nameMap = new Map<string, number>();
        result.columns.forEach((src, i) => nameMap.set(src.toLowerCase(), i));
        target.columns.forEach((col) => {
          const idx = nameMap.get(col.name.toLowerCase());
          if (idx !== undefined) {
            obj[col.name.toLowerCase()] = row[idx] ?? null;
            used[idx] = true;
          }
        });
        // 2. Fill remaining target columns positionally from unused sources.
        let cursor = 0;
        target.columns.forEach((col) => {
          if (!(col.name.toLowerCase() in obj)) {
            while (cursor < result.columns.length && used[cursor]) cursor++;
            obj[col.name.toLowerCase()] = row[cursor] ?? null;
            if (cursor < result.columns.length) used[cursor] = true;
            cursor++;
          }
        });
        return obj;
      });
      if (stmt.overwrite) target.rows = tableRows;
      else target.rows.push(...tableRows);
      return undefined;
    }

    case 'use':
      // In-memory engine tracks the current database via the caller; validate existence.
      if (!getDatabase(catalog, stmt.database)) {
        throw new HqlExecError(`database '${stmt.database}' does not exist`);
      }
      return undefined;

    case 'show-tables': {
      const db = getDatabase(catalog, defaultDb);
      const rows = db
        ? [...db.values()].map((t) => [t.name] as Cell[])
        : [];
      return { columns: ['table_name'], rows };
    }

    case 'describe': {
      const table = findTable(catalog, defaultDb, stmt.name);
      if (!table) throw new HqlExecError(`table '${stmt.name}' not found`);
      return {
        columns: ['col_name', 'data_type'],
        rows: table.columns.map((c) => [c.name, c.type] as Cell[]),
      };
    }
  }
}
