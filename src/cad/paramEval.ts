/**
 * Safe Zero-eval() Parametric Math & #variable Expression Evaluator (Onshape-style).
 * Supports numbers, #variable references, + - * / ^ ( ) and min/max/abs/round/sqrt/pi.
 */

import type { CadParamValue, CadVariable } from './types';

type Token =
  | { type: 'num'; val: number }
  | { type: 'id'; val: string }
  | { type: 'op'; val: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expr.trim();
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < s.length && /[0-9.]/.test(s[i])) {
        numStr += s[i++];
      }
      const n = Number(numStr);
      tokens.push({ type: 'num', val: Number.isFinite(n) ? n : 0 });
      continue;
    }
    if (ch === '#' || /[a-zA-Z_]/.test(ch)) {
      let id = '';
      if (ch === '#') {
        id = '#';
        i++;
      }
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      tokens.push({ type: 'id', val: id });
      continue;
    }
    i++;
  }
  return tokens;
}

export function evaluateNumericExpr(
  raw: CadParamValue | undefined,
  variables: CadVariable[],
  fallback = 0
): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const directNum = Number(trimmed);
  if (Number.isFinite(directNum)) return directNum;

  const varMap = new Map<string, number>();
  for (const v of variables) {
    const clean = v.name.trim().toLowerCase();
    varMap.set(clean, v.value);
    varMap.set(`#${clean}`, v.value);
  }
  varMap.set('pi', Math.PI);

  const tokens = tokenize(trimmed);
  if (tokens.length === 0) return fallback;

  let pos = 0;
  const peek = (): Token | undefined => tokens[pos];
  const next = (): Token | undefined => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { val: string }).val.match(/^[+-]$/)) {
      const op = (next() as { val: string }).val;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek() as { val: string }).val.match(/^[*/]$/)) {
      const op = (next() as { val: string }).val;
      const right = parsePower();
      if (op === '*') left *= right;
      else left = Math.abs(right) < 1e-9 ? left : left / right;
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { val: string }).val === '^') {
      next();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && (peek() as { val: string }).val === '-') {
      next();
      return -parseUnary();
    }
    if (peek()?.type === 'op' && (peek() as { val: string }).val === '+') {
      next();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) return fallback;
    if (tok.type === 'num') {
      next();
      return tok.val;
    }
    if (tok.type === 'lparen') {
      next();
      const val = parseExpression();
      if (peek()?.type === 'rparen') next();
      return val;
    }
    if (tok.type === 'id') {
      next();
      const lower = tok.val.toLowerCase();
      if (peek()?.type === 'lparen') {
        next();
        const args: number[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            next();
            args.push(parseExpression());
          }
        }
        if (peek()?.type === 'rparen') next();
        if (lower === 'min') return args.length ? Math.min(...args) : 0;
        if (lower === 'max') return args.length ? Math.max(...args) : 0;
        if (lower === 'abs') return Math.abs(args[0] ?? 0);
        if (lower === 'round') return Math.round(args[0] ?? 0);
        if (lower === 'floor') return Math.floor(args[0] ?? 0);
        if (lower === 'ceil') return Math.ceil(args[0] ?? 0);
        if (lower === 'sqrt') return Math.sqrt(Math.max(0, args[0] ?? 0));
        return args[0] ?? fallback;
      }
      if (varMap.has(lower)) return varMap.get(lower)!;
      return fallback;
    }
    next();
    return fallback;
  }

  try {
    const result = parseExpression();
    return Number.isFinite(result) ? result : fallback;
  } catch {
    return fallback;
  }
}

export function clampNum(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));
}
