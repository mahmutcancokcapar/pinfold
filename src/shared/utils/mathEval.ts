export interface MathEvaluation {
  expression: string;
  value: number;
  formatted: string;
  replacement: string;
}

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { kind: 'pct' }
  | { kind: 'lparen' }
  | { kind: 'rparen' };

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  const s = input.replace(/×/g, '*').replace(/÷/g, '/');

  while (i < s.length) {
    const ch = s[i]!;
    if (ch === ' ' || ch === '\t') {
      i += 1;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.' || ch === ',') {
      let rawNum = '';
      while (i < s.length) {
        const c = s[i]!;
        if ((c >= '0' && c <= '9') || c === '.' || c === ',') {
          rawNum += c;
          i += 1;
        } else {
          break;
        }
      }
      const lastDot = rawNum.lastIndexOf('.');
      const lastComma = rawNum.lastIndexOf(',');
      let normalized = rawNum;
      if (lastDot !== -1 && lastComma !== -1) {
        if (lastComma > lastDot) {
          normalized = rawNum.replace(/\./g, '').replace(',', '.');
        } else {
          normalized = rawNum.replace(/,/g, '');
        }
      } else if (lastComma !== -1) {
        const parts = rawNum.split(',');
        if (parts.length > 2) return null;
        normalized = rawNum.replace(',', '.');
      } else if (lastDot !== -1) {
        const parts = rawNum.split('.');
        if (parts.length > 2) {
          if (parts.slice(1).every((p) => p.length === 3)) {
            normalized = parts.join('');
          } else {
            return null;
          }
        }
      }
      if (normalized === '.' || normalized.length === 0) return null;
      const val = Number(normalized);
      if (!Number.isFinite(val)) return null;
      tokens.push({ kind: 'num', value: val });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ kind: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '%') {
      tokens.push({ kind: 'pct' });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' });
      i += 1;
      continue;
    }

    return null;
  }

  return tokens;
}

export function evaluateMathExpression(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/[+\-*/^%×÷]/.test(trimmed)) return null;

  const rawTokens = tokenize(trimmed);
  if (!rawTokens || rawTokens.length === 0) return null;
  const tokens: Token[] = rawTokens;

  let pos = 0;
  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  function parseAddSub(): number | null {
    const first = parseMulDiv();
    if (first === null) return null;
    let left: number = first;

    while (true) {
      const next = peek();
      if (!next || next.kind !== 'op' || (next.value !== '+' && next.value !== '-')) {
        break;
      }
      const op = next.value;
      consume();
      const rightStart = pos;
      const right = parseMulDiv();
      if (right === null) return null;

      const simplePct =
        pos - rightStart === 2 &&
        tokens[rightStart]?.kind === 'num' &&
        tokens[rightStart + 1]?.kind === 'pct';
      if (simplePct) {
        const pctAmount: number = left * right;
        left = op === '+' ? left + pctAmount : left - pctAmount;
      } else {
        left = op === '+' ? left + right : left - right;
      }
      if (!Number.isFinite(left)) return null;
    }

    return left;
  }

  function parseMulDiv(): number | null {
    const first = parseUnary();
    if (first === null) return null;
    let left: number = first;

    while (true) {
      const next = peek();
      if (!next || next.kind !== 'op' || (next.value !== '*' && next.value !== '/')) {
        break;
      }
      const op = next.value;
      consume();
      const right = parseUnary();
      if (right === null) return null;
      if (op === '/' && right === 0) return null;
      left = op === '*' ? left * right : left / right;
      if (!Number.isFinite(left)) return null;
    }

    return left;
  }

  function parseUnary(): number | null {
    const next = peek();
    if (next && next.kind === 'op' && (next.value === '+' || next.value === '-')) {
      consume();
      const val = parseUnary();
      if (val === null) return null;
      return next.value === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number | null {
    const base = parsePostfix();
    if (base === null) return null;

    const next = peek();
    if (next && next.kind === 'op' && next.value === '^') {
      consume();
      const exp = parseUnary();
      if (exp === null) return null;
      const res = Math.pow(base, exp);
      return Number.isFinite(res) ? res : null;
    }

    return base;
  }

  function parsePostfix(): number | null {
    let val = parsePrimary();
    if (val === null) return null;
    while (peek()?.kind === 'pct') {
      consume();
      val /= 100;
    }
    return val;
  }

  function parsePrimary(): number | null {
    const next = peek();
    if (!next) return null;
    if (next.kind === 'num') {
      consume();
      return next.value;
    }
    if (next.kind === 'lparen') {
      consume();
      const inner = parseAddSub();
      if (inner === null) return null;
      if (peek()?.kind !== 'rparen') return null;
      consume();
      return inner;
    }
    return null;
  }

  const result = parseAddSub();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

export function formatMathResult(value: number): string {
  if (Math.abs(value) < 1e-10) return '0';
  const rounded = Number(value.toFixed(6));
  return String(rounded);
}

const DATE_LIKE_RE = /^\d{4}-\d{1,2}-\d{1,2}$|^\d{1,2}-\d{1,2}-\d{4}$/;

export function detectInlineMath(lineText: string): MathEvaluation | null {
  const trimmed = lineText.trim();
  if (!trimmed) return null;

  let expr: string | null = null;
  let explicit = false;

  if (trimmed.startsWith('=')) {
    expr = trimmed.slice(1).trim();
    explicit = true;
  } else if (trimmed.endsWith('=')) {
    expr = trimmed.slice(0, -1).trim();
    explicit = true;
  } else if (!trimmed.includes('=')) {
    if (DATE_LIKE_RE.test(trimmed)) return null;
    expr = trimmed;
  }

  if (!expr) return null;
  if (!explicit && !/\d/.test(expr)) return null;
  const value = evaluateMathExpression(expr);
  if (value === null) return null;

  const formatted = formatMathResult(value);
  const replacement = `${expr} = ${formatted}`;
  return { expression: expr, value, formatted, replacement };
}
