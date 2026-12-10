/**
 * Lexer for the HiveQL subset this project needs.
 *
 * Supports: identifiers (bare and backtick-quoted), string literals
 * (single-quoted, '' escapes), numbers, comparison/boolean operators,
 * punctuation, and -- / /* *\/ comments. Everything else is out of scope.
 */

export type TokenType =
  | 'ident'
  | 'string'
  | 'number'
  | 'punct'
  | 'op'
  | 'keyword'
  | 'eof';

export interface Token {
  type: TokenType;
  value: string;
  /** 1-based line, 1-based column. */
  line: number;
  col: number;
}

export class HqlLexError extends Error {
  constructor(message: string, line: number, col: number) {
    super(`HQL lex error at line ${line}, column ${col}: ${message}`);
    this.name = 'HqlLexError';
  }
}

/** Keyword set (uppercase). Matched case-insensitively. */
const KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'GROUP', 'BY', 'ORDER', 'LIMIT',
  'AND', 'OR', 'NOT', 'IN', 'LIKE', 'BETWEEN', 'IS', 'NULL',
  'AS', 'DISTINCT', 'INSERT', 'OVERWRITE', 'INTO', 'TABLE',
  'CREATE', 'DATABASE', 'IF', 'NOT', 'EXISTS', 'USE',
  'SHOW', 'TABLES', 'DESCRIBE', 'DESC', 'ASC',
  'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COMMENT',
  'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'HAVING',
]);

const OPERATORS = ['<=', '>=', '!=', '<>', '=', '<', '>'];
const PUNCT = ['(', ')', ',', '*', '.', ';'];

export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const len = input.length;

  const advance = (n = 1) => {
    for (let k = 0; k < n; k++) {
      if (input[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < len) {
    const ch = input[i];

    // Whitespace
    if (/\s/.test(ch)) {
      advance();
      continue;
    }

    // Line comment
    if (ch === '-' && input[i + 1] === '-') {
      while (i < len && input[i] !== '\n') advance();
      continue;
    }

    // Block comment
    if (ch === '/' && input[i + 1] === '*') {
      advance(2);
      while (i < len && !(input[i] === '*' && input[i + 1] === '/')) advance();
      if (i >= len) throw new HqlLexError('unterminated block comment', line, col);
      advance(2);
      continue;
    }

    // String literal
    if (ch === "'") {
      const startLine = line;
      const startCol = col;
      advance();
      let value = '';
      while (i < len && input[i] !== "'") {
        if (input[i] === '\\' && i + 1 < len && input[i + 1] === "'") {
          value += "'";
          advance(2);
        } else {
          value += input[i];
          advance();
        }
      }
      if (i >= len) throw new HqlLexError('unterminated string literal', startLine, startCol);
      advance();
      tokens.push({ type: 'string', value, line, col: startCol });
      continue;
    }

    // Backtick-quoted identifier
    if (ch === '`') {
      const startLine = line;
      const startCol = col;
      advance();
      let value = '';
      while (i < len && input[i] !== '`') {
        value += input[i];
        advance();
      }
      if (i >= len) throw new HqlLexError('unterminated quoted identifier', startLine, startCol);
      advance();
      tokens.push({ type: 'ident', value, line, col: startCol });
      continue;
    }

    // Number
    if (/[0-9]/.test(ch)) {
      const startCol = col;
      let value = '';
      while (i < len && /[0-9.]/.test(input[i])) {
        value += input[i];
        advance();
      }
      tokens.push({ type: 'number', value, line, col: startCol });
      continue;
    }

    // Identifier or keyword (letters, digits, underscore)
    if (/[A-Za-z_]/.test(ch)) {
      const startCol = col;
      let value = '';
      while (i < len && /[A-Za-z0-9_]/.test(input[i])) {
        value += input[i];
        advance();
      }
      const upper = value.toUpperCase();
      if (KEYWORDS.has(upper)) {
        tokens.push({ type: 'keyword', value: upper, line, col: startCol });
      } else {
        tokens.push({ type: 'ident', value, line, col: startCol });
      }
      continue;
    }

    // Operators (two chars first)
    const two = input.slice(i, i + 2);
    if (OPERATORS.includes(two)) {
      tokens.push({ type: 'op', value: two, line, col });
      advance(2);
      continue;
    }
    if (OPERATORS.includes(ch)) {
      tokens.push({ type: 'op', value: ch, line, col });
      advance();
      continue;
    }

    // Punctuation
    if (PUNCT.includes(ch)) {
      tokens.push({ type: 'punct', value: ch, line, col });
      advance();
      continue;
    }

    throw new HqlLexError(`unexpected character '${ch}'`, line, col);
  }

  tokens.push({ type: 'eof', value: '', line, col });
  return tokens;
}
