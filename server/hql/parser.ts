/**
 * Recursive-descent parser for the HiveQL subset this project needs.
 *
 * Grammar (informal):
 *   statement := selectStmt | createTableStmt | insertStmt | useStmt
 *               | showTablesStmt | describeStmt
 *   selectStmt := SELECT [DISTINCT] selectItem (',' selectItem)*
 *                 FROM table
 *                 [WHERE expr]
 *                 [GROUP BY expr (',' expr)*]
 *                 [HAVING expr]
 *                 [ORDER BY orderItem (',' orderItem)*]
 *                 [LIMIT number]
 *   expr       := orExpr
 *   orExpr     := andExpr (OR andExpr)*
 *   andExpr    := notExpr (AND notExpr)*
 *   notExpr    := NOT notExpr | comparisonExpr
 *   comparisonExpr := primary [ (= | != | <> | < | > | <= | >=) primary
 *                               | BETWEEN primary AND primary
 *                               | IN '(' expr (',' expr)* ')'
 *                               | LIKE primary
 *                               | IS [NOT] NULL ]
 *   primary    := literal | columnRef | funcCall | '(' expr ')' | CASE ... END
 */

import type {
  Statement, SelectStmt, SelectItem, Expr, CreateTableStmt, InsertStmt,
} from './ast.ts';
import { tokenize, type Token } from './lexer.ts';

export class HqlParseError extends Error {
  constructor(message: string, token: Token) {
    super(`HQL parse error at line ${token.line}, column ${token.col}: ${message}`);
    this.name = 'HqlParseError';
  }
}

const AGGREGATES = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX']);

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private next(): Token {
    return this.tokens[this.pos++];
  }

  private at(type: Token['type'], value?: string): boolean {
    const t = this.peek();
    if (t.type !== type) return false;
    if (value !== undefined && t.value !== value) return false;
    return true;
  }

  private atKeyword(...keywords: string[]): boolean {
    const t = this.peek();
    return t.type === 'keyword' && keywords.includes(t.value);
  }

  private eatKeyword(kw: string): void {
    if (!this.atKeyword(kw)) {
      const t = this.peek();
      throw new HqlParseError(`expected keyword ${kw} but found '${t.value || 'end of input'}'`, t);
    }
    this.next();
  }

  private eatPunct(p: string): void {
    if (!this.at('punct', p)) {
      const t = this.peek();
      throw new HqlParseError(`expected '${p}' but found '${t.value || 'end of input'}'`, t);
    }
    this.next();
  }

  private eatIdent(): string {
    const t = this.peek();
    if (t.type !== 'ident') {
      throw new HqlParseError(`expected identifier but found '${t.value || 'end of input'}'`, t);
    }
    this.next();
    return t.value;
  }

  parse(): Statement {
    const stmt = this.parseStatement();
    if (!this.at('eof')) {
      this.eatPunct(';');
      if (!this.at('eof')) {
        throw new HqlParseError(`unexpected trailing input after statement`, this.peek());
      }
    }
    return stmt;
  }

  private parseStatement(): Statement {
    const t = this.peek();
    if (t.type === 'keyword') {
      if (t.value === 'SELECT') return this.parseSelect();
      if (t.value === 'CREATE') return this.parseCreateTable();
      if (t.value === 'INSERT') return this.parseInsert();
      if (t.value === 'USE') return this.parseUse();
      if (t.value === 'SHOW') return this.parseShowTables();
      if (t.value === 'DESCRIBE' || t.value === 'DESC') return this.parseDescribe();
    }
    throw new HqlParseError(`expected a statement but found '${t.value || 'end of input'}'`, t);
  }

  // ---------- SELECT ----------

  private parseSelect(): SelectStmt {
    this.eatKeyword('SELECT');
    const distinct = this.atKeyword('DISTINCT');
    if (distinct) this.next();

    const items = this.parseSelectItems();

    // FROM is optional: a constant-only SELECT ('a', 'b') is a single-row query.
    let from: string;
    if (this.atKeyword('FROM')) {
      this.next();
      from = this.parseTableName();
    } else {
      from = '';
    }

    let where: Expr | undefined;
    if (this.atKeyword('WHERE')) {
      this.next();
      where = this.parseExpr();
    }

    const groupBy: Expr[] = [];
    if (this.atKeyword('GROUP')) {
      this.eatKeyword('GROUP');
      this.eatKeyword('BY');
      groupBy.push(this.parseExpr());
      while (this.at('punct', ',')) {
        this.next();
        groupBy.push(this.parseExpr());
      }
    }

    let having: Expr | undefined;
    if (this.atKeyword('HAVING')) {
      this.next();
      having = this.parseExpr();
    }

    const orderBy: Array<{ expr: Expr; desc: boolean }> = [];
    if (this.atKeyword('ORDER')) {
      this.eatKeyword('ORDER');
      this.eatKeyword('BY');
      orderBy.push(this.parseOrderItem());
      while (this.at('punct', ',')) {
        this.next();
        orderBy.push(this.parseOrderItem());
      }
    }

    let limit: number | undefined;
    if (this.atKeyword('LIMIT')) {
      this.next();
      const t = this.peek();
      if (t.type !== 'number') throw new HqlParseError('expected number after LIMIT', t);
      limit = Number(this.next().value);
    }

    return { type: 'select', distinct, items, from, where, groupBy, having, orderBy, limit };
  }

  private parseSelectItems(): SelectItem[] {
    const items: SelectItem[] = [];
    if (this.at('punct', '*')) {
      this.next();
      items.push({ expr: { kind: 'column', name: '*' } });
      return items;
    }
    items.push(this.parseSelectItem());
    while (this.at('punct', ',')) {
      this.next();
      items.push(this.parseSelectItem());
    }
    return items;
  }

  private parseSelectItem(): SelectItem {
    const expr = this.parseExpr();
    let alias: string | undefined;
    if (this.atKeyword('AS')) {
      this.next();
      alias = this.eatIdent();
    } else if (this.at('ident')) {
      // Bare alias: SELECT col alias
      alias = this.eatIdent();
    }
    return { expr, alias };
  }

  private parseOrderItem(): { expr: Expr; desc: boolean } {
    const expr = this.parseExpr();
    let desc = false;
    if (this.atKeyword('DESC')) {
      this.next();
      desc = true;
    } else if (this.atKeyword('ASC')) {
      this.next();
    }
    return { expr, desc };
  }

  private parseTableName(): string {
    let name = this.eatIdent();
    while (this.at('punct', '.')) {
      this.next();
      name += `.${this.eatIdent()}`;
    }
    return name;
  }

  // ---------- CREATE TABLE ----------

  private parseCreateTable(): CreateTableStmt {
    this.eatKeyword('CREATE');
    this.eatKeyword('TABLE');
    let ifNotExists = false;
    if (this.atKeyword('IF')) {
      this.eatKeyword('IF');
      this.eatKeyword('NOT');
      this.eatKeyword('EXISTS');
      ifNotExists = true;
    }
    const name = this.parseTableName();
    this.eatPunct('(');
    const columns: Array<{ name: string; type: string }> = [];
    for (;;) {
      const colName = this.eatIdent();
      const typeName = this.eatIdent();
      columns.push({ name: colName, type: typeName });
      if (!this.at('punct', ',')) break;
      this.next(); // consume ','
      if (this.atKeyword('COMMENT') || this.at('punct', ')')) break;
    }
    this.eatPunct(')');

    let comment: string | undefined;
    if (this.atKeyword('COMMENT')) {
      this.eatKeyword('COMMENT');
      const t = this.peek();
      if (t.type !== 'string') throw new HqlParseError('expected string after COMMENT', t);
      comment = this.next().value;
    }
    return { type: 'create-table', ifNotExists, name, columns, comment };
  }

  // ---------- INSERT ----------

  private parseInsert(): InsertStmt {
    this.eatKeyword('INSERT');
    const overwrite = this.atKeyword('OVERWRITE');
    if (overwrite) this.next();
    if (this.atKeyword('INTO')) this.next();
    this.eatKeyword('TABLE');
    const table = this.eatIdent();
    return { type: 'insert', overwrite, table, select: this.parseSelect() };
  }

  // ---------- USE / SHOW / DESCRIBE ----------

  private parseUse(): Statement {
    this.eatKeyword('USE');
    const database = this.eatIdent();
    return { type: 'use', database };
  }

  private parseShowTables(): Statement {
    this.eatKeyword('SHOW');
    this.eatKeyword('TABLES');
    return { type: 'show-tables' };
  }

  private parseDescribe(): Statement {
    this.next(); // DESCRIBE or DESC
    return { type: 'describe', name: this.eatIdent() };
  }

  // ---------- Expressions ----------

  parseExpr(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.atKeyword('OR')) {
      this.next();
      const right = this.parseAnd();
      left = { kind: 'boolean', op: 'OR', left, right };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseNot();
    while (this.atKeyword('AND')) {
      this.next();
      const right = this.parseNot();
      left = { kind: 'boolean', op: 'AND', left, right };
    }
    return left;
  }

  private parseNot(): Expr {
    if (this.atKeyword('NOT')) {
      this.next();
      return { kind: 'unary', op: 'NOT', operand: this.parseNot() };
    }
    return this.parseComparison();
  }

  private parseComparison(): Expr {
    const left = this.parsePrimary();

    if (this.at('op')) {
      const op = this.next().value as '=' | '!=' | '<' | '>' | '<=' | '>=';
      const right = this.parsePrimary();
      return { kind: 'binary', op, left, right };
    }

    if (this.atKeyword('BETWEEN')) {
      this.next();
      const low = this.parsePrimary();
      this.eatKeyword('AND');
      const high = this.parsePrimary();
      return { kind: 'between', expr: left, low, high, negated: false };
    }

    if (this.atKeyword('IN')) {
      this.next();
      this.eatPunct('(');
      const values: Expr[] = [];
      values.push(this.parseExpr());
      while (this.at('punct', ',')) {
        this.next();
        values.push(this.parseExpr());
      }
      this.eatPunct(')');
      return { kind: 'in', expr: left, values, negated: false };
    }

    if (this.atKeyword('LIKE')) {
      this.next();
      const pattern = this.parsePrimary();
      return { kind: 'like', expr: left, pattern, negated: false };
    }

    if (this.atKeyword('IS')) {
      this.eatKeyword('IS');
      let negated = false;
      if (this.atKeyword('NOT')) {
        this.next();
        negated = true;
      }
      this.eatKeyword('NULL');
      return { kind: 'isnull', expr: left, negated };
    }

    return left;
  }

  private parsePrimary(): Expr {
    const t = this.peek();

    if (t.type === 'number') {
      this.next();
      return { kind: 'literal', value: Number(t.value) };
    }

    if (t.type === 'string') {
      this.next();
      return { kind: 'literal', value: t.value };
    }

    if (t.type === 'keyword' && t.value === 'NULL') {
      this.next();
      return { kind: 'literal', value: null };
    }

    if (t.type === 'keyword' && t.value === 'CASE') {
      return this.parseCase();
    }

    if (t.type === 'keyword' && AGGREGATES.has(t.value)) {
      this.next();
      return this.parseFuncCall(t.value);
    }

    // Identifier: column ref, function call, or qualified column
    if (t.type === 'ident') {
      this.next();
      if (this.at('punct', '(')) {
        return this.parseFuncCall(t.value);
      }
      // Qualified name: col or table.col
      if (this.at('punct', '.')) {
        this.next();
        const col = this.eatIdent();
        return { kind: 'column', name: col, table: t.value };
      }
      return { kind: 'column', name: t.value };
    }

    if (t.type === 'punct' && t.value === '(') {
      this.next();
      const expr = this.parseExpr();
      this.eatPunct(')');
      return expr;
    }

    if (t.type === 'op' && t.value === '-') {
      throw new HqlParseError('negative numbers are not supported; use a literal', t);
    }

    throw new HqlParseError(`unexpected token '${t.value || 'end of input'}'`, t);
  }

  private parseFuncCall(name: string): Expr {
    this.eatPunct('(');
    let distinct = false;
    let star = false;
    const args: Expr[] = [];

    if (this.at('punct', '*')) {
      this.next();
      star = true;
    } else if (this.atKeyword('DISTINCT')) {
      this.next();
      distinct = true;
      args.push(this.parsePrimary());
    } else if (!this.at('punct', ')')) {
      args.push(this.parseExpr());
    }
    while (this.at('punct', ',')) {
      this.next();
      if (this.atKeyword('DISTINCT')) {
        this.next();
        distinct = true;
      }
      args.push(this.parseExpr());
    }
    this.eatPunct(')');

    if (star) {
      if (name !== 'COUNT') {
        throw new HqlParseError(`${name}(*) is not supported`, this.peek());
      }
      return { kind: 'func', name, args: [], distinct };
    }
    return { kind: 'func', name, args, distinct };
  }

  private parseCase(): Expr {
    this.eatKeyword('CASE');
    const whens: Array<{ when: Expr; then: Expr }> = [];
    whens.push(this.parseCaseWhen());
    while (this.atKeyword('WHEN')) {
      whens.push(this.parseCaseWhen());
    }
    let elseExpr: Expr | undefined;
    if (this.atKeyword('ELSE')) {
      this.eatKeyword('ELSE');
      elseExpr = this.parsePrimary();
    }
    this.eatKeyword('END');
    return { kind: 'case', whens, else: elseExpr };
  }

  private parseCaseWhen(): { when: Expr; then: Expr } {
    this.eatKeyword('WHEN');
    const when = this.parseExpr();
    this.eatKeyword('THEN');
    const then = this.parsePrimary();
    return { when, then };
  }
}

/** Parse one HQL statement (a trailing ';' is optional). */
export function parseStatement(sql: string): Statement {
  const parser = new Parser(tokenize(sql));
  return parser.parse();
}
