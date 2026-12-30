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
      let numStr = '';
      let seenDot = false;
      while (i < s.length) {
        const c = s[i]!;
        if (c >= '0' && c <= '9') {
          numStr += c;
          i += 1;
        } else if ((c === '.' || c === ',') && !seenDot) {
          seenDot = true;
          numStr += '.';
          i += 1;
        } else {
          break;
        }
      }
      if (numStr === '.' || numStr.length === 0) return null;
      const val = Number(numStr);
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

      const endedWithPct = pos > rightStart && tokens[pos - 1]?.kind === 'pct';
      if (endedWithPct) {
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
    const first = parsePower();
    if (first === null) return null;
    let left: number = first;

    while (true) {
      const next = peek();
      if (!next || next.kind !== 'op' || (next.value !== '*' && next.value !== '/')) {
        break;
      }
      const op = next.value;
      consume();
      const right = parsePower();
      if (right === null) return null;
      if (op === '/' && Math.abs(right) < 1e-12) return null;
      left = op === '*' ? left * right : left / right;
      if (!Number.isFinite(left)) return null;
    }

    return left;
  }

  function parsePower(): number | null {
    const base = parseUnary();
    if (base === null) return null;

    const next = peek();
    if (next && next.kind === 'op' && next.value === '^') {
      consume();
      const exp = parsePower();
      if (exp === null) return null;
      const res = Math.pow(base, exp);
      return Number.isFinite(res) ? res : null;
    }

    return base;
  }

  function parseUnary(): number | null {
    const next = peek();
    if (next && next.kind === 'op' && (next.value === '+' || next.value === '-')) {
      consume();
      const val = parseUnary();
      if (val === null) return null;
      return next.value === '-' ? -val : val;
    }
    return parsePostfix();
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

export function detectInlineMath(lineText: string): MathEvaluation | null {
  const trimmed = lineText.trim();
  if (!trimmed) return null;

  let expr: string | null = null;
  let mode: 'prefix' | 'suffix' | null = null;

  if (trimmed.startsWith('=')) {
    expr = trimmed.slice(1).trim();
    mode = 'prefix';
  } else if (trimmed.endsWith('=')) {
    expr = trimmed.slice(0, -1).trim();
    mode = 'suffix';
  }

  if (!expr || !mode) return null;
  const value = evaluateMathExpression(expr);
  if (value === null) return null;

  const formatted = formatMathResult(value);
  const replacement = `${expr} = ${formatted}`;
  return { expression: expr, value, formatted, replacement };
}
