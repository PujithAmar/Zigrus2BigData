/**
 * Abstract syntax tree for the HiveQL subset this project needs.
 */

// ---------- Expressions ----------

export type Expr =
  | LiteralExpr
  | ColumnRef
  | BinaryExpr
  | BooleanExpr
  | UnaryExpr
  | FuncCall
  | BetweenExpr
  | InExpr
  | LikeExpr
  | IsNullExpr
  | CaseExpr;

export interface BooleanExpr {
  kind: 'boolean';
  op: 'AND' | 'OR';
  left: Expr;
  right: Expr;
}

export interface LiteralExpr {
  kind: 'literal';
  value: string | number | boolean | null;
}

export interface ColumnRef {
  kind: 'column';
  /** Column name, or table-qualified name without the table part. */
  name: string;
  /** Optional table qualifier, kept for display only. */
  table?: string;
}

export interface BinaryExpr {
  kind: 'binary';
  op: '=' | '!=' | '<' | '>' | '<=' | '>=';
  left: Expr;
  right: Expr;
}

export interface UnaryExpr {
  kind: 'unary';
  op: 'NOT';
  operand: Expr;
}

export interface FuncCall {
  kind: 'func';
  name: string;
  args: Expr[];
  /** Present for COUNT(DISTINCT col). */
  distinct?: boolean;
}

export interface BetweenExpr {
  kind: 'between';
  expr: Expr;
  low: Expr;
  high: Expr;
  negated: boolean;
}

export interface InExpr {
  kind: 'in';
  expr: Expr;
  values: Expr[];
  negated: boolean;
}

export interface LikeExpr {
  kind: 'like';
  expr: Expr;
  pattern: Expr;
  negated: boolean;
}

export interface IsNullExpr {
  kind: 'isnull';
  expr: Expr;
  negated: boolean;
}

export interface CaseExpr {
  kind: 'case';
  whens: Array<{ when: Expr; then: Expr }>;
  else?: Expr;
}

// ---------- Select items ----------

export interface SelectItem {
  expr: Expr;
  alias?: string;
}

// ---------- Statements ----------

export interface SelectStmt {
  type: 'select';
  distinct: boolean;
  items: SelectItem[];
  from: string;
  where?: Expr;
  groupBy: Expr[];
  having?: Expr;
  orderBy: Array<{ expr: Expr; desc: boolean }>;
  limit?: number;
}

export interface CreateTableStmt {
  type: 'create-table';
  ifNotExists: boolean;
  name: string;
  columns: Array<{ name: string; type: string }>;
  comment?: string;
}

export interface InsertStmt {
  type: 'insert';
  overwrite: boolean;
  table: string;
  select: SelectStmt;
}

export interface UseStmt {
  type: 'use';
  database: string;
}

export interface ShowTablesStmt {
  type: 'show-tables';
}

export interface DescribeStmt {
  type: 'describe';
  name: string;
}

export type Statement =
  | SelectStmt
  | CreateTableStmt
  | InsertStmt
  | UseStmt
  | ShowTablesStmt
  | DescribeStmt;
