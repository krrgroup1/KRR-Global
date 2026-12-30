import type { VcWhiteboardObject } from './vcTypes.ts';

export const WB_LOGICAL_W = 2400;
export const WB_LOGICAL_H = 1500;

/**
 * Safe recursive-descent mathematical expression evaluator for y = f(x).
 * Strictly avoids eval() and new Function() to prevent code injection.
 * Supports: + - * / ^ ( ), numbers, x, pi, e, sin, cos, tan, sqrt, abs, log, ln, exp, floor, ceil.
 */
export function evaluateMathExpr(rawExpr: string, xVal: number): number | null {
  const cleaned = String(rawExpr || '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');

  if (!cleaned || cleaned.length > 160) return null;
  if (!/^[0-9a-z+\-*/^().,]+$/.test(cleaned)) return null;

  let pos = 0;

  const peek = () => cleaned[pos] || '';
  const consume = () => cleaned[pos++] || '';

  const parseNumberOrIdent = (): number => {
    const start = pos;
    if ((peek() >= '0' && peek() <= '9') || peek() === '.') {
      let seenDot = false;
      while ((peek() >= '0' && peek() <= '9') || (!seenDot && peek() === '.')) {
        if (peek() === '.') seenDot = true;
        consume();
      }
      const n = Number(cleaned.slice(start, pos));
      return Number.isFinite(n) ? n : NaN;
    }

    if (peek() >= 'a' && peek() <= 'z') {
      while (peek() >= 'a' && peek() <= 'z') consume();
      const ident = cleaned.slice(start, pos);

      if (ident === 'x') return xVal;
      if (ident === 'pi') return Math.PI;
      if (ident === 'e') return Math.E;

      if (peek() === '(') {
        consume();
        const arg = parseExpression();
        if (peek() === ')') consume();
        switch (ident) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'sqrt':
            return arg < 0 ? NaN : Math.sqrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'log':
            return arg <= 0 ? NaN : Math.log10(arg);
          case 'ln':
            return arg <= 0 ? NaN : Math.log(arg);
          case 'exp':
            return Math.exp(arg);
          case 'floor':
            return Math.floor(arg);
          case 'ceil':
            return Math.ceil(arg);
          default:
            return NaN;
        }
      }
      return NaN;
    }
    return NaN;
  };

  const parsePrimary = (): number => {
    if (peek() === '(') {
      consume();
      const val = parseExpression();
      if (peek() === ')') consume();
      return val;
    }
    return parseNumberOrIdent();
  };

  const parseUnary = (): number => {
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePower = (): number => {
    let base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (pos < cleaned.length) {
      const ch = peek();
      if (ch === '*') {
        consume();
        left *= parsePower();
      } else if (ch === '/') {
        consume();
        const right = parsePower();
        left = right === 0 ? NaN : left / right;
      } else if (ch === '(' || ch === 'x' || (ch >= 'a' && ch <= 'z')) {
        // Implicit multiplication (e.g., 2x or 3sin(x))
        left *= parsePower();
      } else {
        break;
      }
    }
    return left;
  };

  const parseExpression = (): number => {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  try {
    const val = parseExpression();
    if (pos !== cleaned.length || !Number.isFinite(val)) return null;
    return val;
  } catch {
    return null;
  }
}

export function buildGraphPlotPoints(
  expr: string,
  cx: number,
  cy: number,
  spanPx: number,
  domainHalf = 10,
  steps = 220
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  const scale = spanPx / (domainHalf * 2);
  for (let i = 0; i <= steps; i++) {
    const mathX = -domainHalf + (i / steps) * (domainHalf * 2);
    const mathY = evaluateMathExpr(expr, mathX);
    if (mathY === null || Math.abs(mathY) > domainHalf * 2.5) continue;
    const px = cx + mathX * scale;
    const py = cy - mathY * scale;
    pts.push({ x: Math.round(px * 10) / 10, y: Math.round(py * 10) / 10 });
  }
  return pts;
}

export function computeDimensionLabel(x1: number, y1: number, x2: number, y2: number, pxPerCm = 38): string {
  const distPx = Math.hypot(x2 - x1, y2 - y1);
  const cm = distPx / pxPerCm;
  if (cm >= 100) return `${(cm / 100).toFixed(2)} m`;
  return `${cm.toFixed(1)} cm`;
}

export function computeAngleDegrees(
  a: { x: number; y: number },
  v: { x: number; y: number },
  b: { x: number; y: number }
): number {
  const ax = a.x - v.x;
  const ay = a.y - v.y;
  const bx = b.x - v.x;
  const by = b.y - v.y;
  const magA = Math.hypot(ax, ay);
  const magB = Math.hypot(bx, by);
  if (magA < 0.001 || magB < 0.001) return 0;
  const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (magA * magB)));
  return Math.round(((Math.acos(cos) * 180) / Math.PI) * 10) / 10;
}

export interface WbBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export function getObjectBounds(o: VcWhiteboardObject): WbBounds {
  if (Array.isArray(o.points) && o.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of o.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(8, (o.width || 2) * 1.5);
    return {
      minX: minX - pad,
      minY: minY - pad,
      maxX: maxX + pad,
      maxY: maxY + pad,
      width: maxX - minX + pad * 2,
      height: maxY - minY + pad * 2,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
  }
  if (o.type === 'text' || o.type === 'formula') {
    const x = o.x1 ?? 0;
    const y = o.y1 ?? 0;
    const fs = o.fontSize || (o.type === 'formula' ? 38 : 32);
    const lines = String(o.text || '').split('\n');
    const maxLen = Math.max(4, ...lines.map((l) => l.length));
    const w = maxLen * fs * 0.62;
    const h = lines.length * fs * 1.3;
    return {
      minX: x - 6,
      minY: y - fs,
      maxX: x + w + 6,
      maxY: y - fs + h + 8,
      width: w + 12,
      height: h + 8,
      cx: x + w / 2,
      cy: y - fs + h / 2,
    };
  }
  const x1 = o.x1 ?? 0;
  const y1 = o.y1 ?? 0;
  const x2 = o.x2 ?? x1 + 120;
  const y2 = o.y2 ?? y1 + 80;
  const minX = Math.min(x1, x2);
  const minY = Math.min(y1, y2);
  const maxX = Math.max(x1, x2);
  const maxY = Math.max(y1, y2);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(12, maxX - minX),
    height: Math.max(12, maxY - minY),
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function hitTestObject(o: VcWhiteboardObject, x: number, y: number, tol = 18): boolean {
  const b = getObjectBounds(o);
  return x >= b.minX - tol && x <= b.maxX + tol && y >= b.minY - tol && y <= b.maxY + tol;
}

export function translateObject(o: VcWhiteboardObject, dx: number, dy: number): VcWhiteboardObject {
  const next: VcWhiteboardObject = { ...o };
  if (Array.isArray(o.points)) {
    next.points = o.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
  }
  if (o.x1 !== undefined) next.x1 = o.x1 + dx;
  if (o.y1 !== undefined) next.y1 = o.y1 + dy;
  if (o.x2 !== undefined) next.x2 = o.x2 + dx;
  if (o.y2 !== undefined) next.y2 = o.y2 + dy;
  return next;
}

export function resizeObjectFromCorner(
  o: VcWhiteboardObject,
  orig: VcWhiteboardObject,
  dx: number,
  dy: number
): VcWhiteboardObject {
  if (Array.isArray(orig.points) && orig.points.length > 0) {
    const ob = getObjectBounds(orig);
    const sx = Math.max(0.2, (ob.width + dx) / Math.max(12, ob.width));
    const sy = Math.max(0.2, (ob.height + dy) / Math.max(12, ob.height));
    return {
      ...o,
      points: orig.points.map((p) => ({
        ...p,
        x: ob.minX + (p.x - ob.minX) * sx,
        y: ob.minY + (p.y - ob.minY) * sy,
      })),
    };
  }
  if (orig.type === 'text' || orig.type === 'formula') {
    const nextSize = Math.max(16, Math.min(120, Math.round((orig.fontSize || 32) + dy * 0.35)));
    return { ...o, fontSize: nextSize };
  }
  const next: VcWhiteboardObject = {
    ...o,
    x2: (orig.x2 ?? (orig.x1 ?? 0) + 100) + dx,
    y2: (orig.y2 ?? (orig.y1 ?? 0) + 100) + dy,
  };
  if (next.type === 'dimension' && next.x1 !== undefined && next.y1 !== undefined && next.x2 !== undefined && next.y2 !== undefined) {
    next.dimLabel = computeDimensionLabel(next.x1, next.y1, next.x2, next.y2);
  }
  return next;
}

export function makeObjId(prefix = 'obj'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface WbTemplateDef {
  id: string;
  category: 'math' | 'technical' | 'primary';
  labelEn: string;
  labelFr: string;
  recommendedBg?: 'blank' | 'grid' | 'dotted' | 'lined' | 'graph' | 'axis' | 'isometric' | 'tracing' | 'blueprint';
  build: (userId: string) => VcWhiteboardObject[];
}

export const WB_TEMPLATES: WbTemplateDef[] = [
  {
    id: 'coord_plane',
    category: 'math',
    labelEn: 'Coordinate Plane (Labeled X/Y)',
    labelFr: 'Plan cartésien (Axes X/Y)',
    recommendedBg: 'graph',
    build: (userId) => [
      { id: makeObjId('ax'), type: 'arrow', color: '#0f172a', width: 4, x1: 420, y1: 750, x2: 1980, y2: 750, createdBy: userId },
      { id: makeObjId('ay'), type: 'arrow', color: '#0f172a', width: 4, x1: 1200, y1: 1320, x2: 1200, y2: 180, createdBy: userId },
      { id: makeObjId('lx'), type: 'text', color: '#1d4ed8', width: 2, x1: 1995, y1: 760, text: 'x', fontSize: 40, createdBy: userId },
      { id: makeObjId('ly'), type: 'text', color: '#1d4ed8', width: 2, x1: 1215, y1: 175, text: 'y', fontSize: 40, createdBy: userId },
      { id: makeObjId('lo'), type: 'text', color: '#0f172a', width: 2, x1: 1165, y1: 790, text: 'O', fontSize: 32, createdBy: userId },
    ],
  },
  {
    id: 'right_triangle_proof',
    category: 'math',
    labelEn: 'Pythagoras Right Triangle',
    labelFr: 'Triangle rectangle (Pythagore)',
    recommendedBg: 'grid',
    build: (userId) => [
      {
        id: makeObjId('tri'),
        type: 'polygon',
        color: '#1d4ed8',
        width: 5,
        fillColor: '#dbeafe',
        opacity: 0.55,
        points: [
          { x: 750, y: 1080 },
          { x: 1450, y: 1080 },
          { x: 750, y: 520 },
        ],
        createdBy: userId,
      },
      { id: makeObjId('sq'), type: 'rect', color: '#dc2626', width: 3, x1: 750, y1: 1030, x2: 800, y2: 1080, createdBy: userId },
      { id: makeObjId('la'), type: 'text', color: '#0f172a', width: 2, x1: 680, y1: 810, text: 'a', fontSize: 42, createdBy: userId },
      { id: makeObjId('lb'), type: 'text', color: '#0f172a', width: 2, x1: 1090, y1: 1135, text: 'b', fontSize: 42, createdBy: userId },
      { id: makeObjId('lc'), type: 'text', color: '#1d4ed8', width: 2, x1: 1130, y1: 775, text: 'c', fontSize: 42, createdBy: userId },
      { id: makeObjId('fm'), type: 'formula', color: '#0f172a', width: 2, x1: 1580, y1: 680, text: 'c² = a² + b²', fontSize: 48, createdBy: userId },
    ],
  },
  {
    id: 'tech_title_block',
    category: 'technical',
    labelEn: 'Drawing Sheet Frame + Title Block',
    labelFr: 'Cadre de dessin + Cartouche',
    recommendedBg: 'grid',
    build: (userId) => [
      { id: makeObjId('fr'), type: 'rect', color: '#0f172a', width: 6, x1: 90, y1: 80, x2: 2310, y2: 1420, createdBy: userId },
      { id: makeObjId('tb'), type: 'rect', color: '#0f172a', width: 4, x1: 1500, y1: 1210, x2: 2310, y2: 1420, fillColor: '#f8fafc', createdBy: userId },
      { id: makeObjId('tb1'), type: 'line', color: '#0f172a', width: 2, x1: 1500, y1: 1280, x2: 2310, y2: 1280, createdBy: userId },
      { id: makeObjId('tb2'), type: 'line', color: '#0f172a', width: 2, x1: 1500, y1: 1350, x2: 2310, y2: 1350, createdBy: userId },
      { id: makeObjId('tb3'), type: 'line', color: '#0f172a', width: 2, x1: 1920, y1: 1280, x2: 1920, y2: 1420, createdBy: userId },
      { id: makeObjId('tt1'), type: 'text', color: '#0f172a', width: 2, x1: 1525, y1: 1255, text: 'PROJECT / DESSIN:', fontSize: 28, createdBy: userId },
      { id: makeObjId('tt2'), type: 'text', color: '#0f172a', width: 2, x1: 1525, y1: 1325, text: 'SCALE: 1:50', fontSize: 26, createdBy: userId },
      { id: makeObjId('tt3'), type: 'text', color: '#0f172a', width: 2, x1: 1945, y1: 1325, text: 'UNIT: cm / mm', fontSize: 26, createdBy: userId },
      { id: makeObjId('tt4'), type: 'text', color: '#0f172a', width: 2, x1: 1525, y1: 1395, text: 'CLASS / CLASSE:', fontSize: 26, createdBy: userId },
      { id: makeObjId('tt5'), type: 'text', color: '#0f172a', width: 2, x1: 1945, y1: 1395, text: 'DATE:', fontSize: 26, createdBy: userId },
    ],
  },
  {
    id: 'floor_plan_starter',
    category: 'technical',
    labelEn: 'Building Plan Starter (Walls/Door/Window)',
    labelFr: 'Plan de bâtiment (Murs/Porte/Fenêtre)',
    recommendedBg: 'blueprint',
    build: (userId) => [
      { id: makeObjId('wl'), type: 'rect', color: '#e2e8f0', width: 10, x1: 520, y1: 360, x2: 1880, y2: 1120, createdBy: userId },
      { id: makeObjId('pt'), type: 'line', color: '#e2e8f0', width: 8, x1: 1200, y1: 360, x2: 1200, y2: 1120, createdBy: userId },
      // Door opening symbol
      { id: makeObjId('dr'), type: 'line', color: '#38bdf8', width: 5, x1: 860, y1: 1120, x2: 860, y2: 1010, createdBy: userId },
      { id: makeObjId('drc'), type: 'circle', color: '#38bdf8', width: 3, dashed: true, x1: 750, y1: 1010, x2: 970, y2: 1230, createdBy: userId },
      // Window marks
      { id: makeObjId('wn1'), type: 'rect', color: '#fbbf24', width: 5, x1: 760, y1: 348, x2: 980, y2: 372, createdBy: userId },
      { id: makeObjId('wn2'), type: 'rect', color: '#fbbf24', width: 5, x1: 1460, y1: 348, x2: 1680, y2: 372, createdBy: userId },
      // Dimension lines
      { id: makeObjId('dm1'), type: 'dimension', color: '#93c5fd', width: 3, x1: 520, y1: 270, x2: 1880, y2: 270, dimLabel: '12.00 m', createdBy: userId },
      { id: makeObjId('dm2'), type: 'dimension', color: '#93c5fd', width: 3, x1: 420, y1: 360, x2: 420, y2: 1120, dimLabel: '6.80 m', createdBy: userId },
      { id: makeObjId('rm1'), type: 'text', color: '#ffffff', width: 2, x1: 740, y1: 740, text: 'CLASSROOM / SALLE A', fontSize: 30, createdBy: userId },
      { id: makeObjId('rm2'), type: 'text', color: '#ffffff', width: 2, x1: 1410, y1: 740, text: 'WORKSHOP / ATELIER', fontSize: 30, createdBy: userId },
    ],
  },
  {
    id: 'construction_stamps',
    category: 'technical',
    labelEn: 'Construction Symbol Stamps',
    labelFr: 'Symboles construction (Poteau/Escalier)',
    recommendedBg: 'grid',
    build: (userId) => [
      { id: makeObjId('c1'), type: 'rect', color: '#0f172a', width: 4, fillColor: '#475569', x1: 380, y1: 320, x2: 460, y2: 400, createdBy: userId },
      { id: makeObjId('c1l'), type: 'text', color: '#0f172a', width: 2, x1: 340, y1: 455, text: 'Column / Poteau', fontSize: 26, createdBy: userId },
      { id: makeObjId('bm'), type: 'rect', color: '#0f172a', width: 4, dashed: true, x1: 680, y1: 340, x2: 960, y2: 385, createdBy: userId },
      { id: makeObjId('bml'), type: 'text', color: '#0f172a', width: 2, x1: 720, y1: 455, text: 'Beam / Poutre', fontSize: 26, createdBy: userId },
      // Stairs
      { id: makeObjId('st0'), type: 'rect', color: '#0f172a', width: 4, x1: 1120, y1: 270, x2: 1480, y2: 420, createdBy: userId },
      { id: makeObjId('st1'), type: 'line', color: '#0f172a', width: 2, x1: 1180, y1: 270, x2: 1180, y2: 420, createdBy: userId },
      { id: makeObjId('st2'), type: 'line', color: '#0f172a', width: 2, x1: 1240, y1: 270, x2: 1240, y2: 420, createdBy: userId },
      { id: makeObjId('st3'), type: 'line', color: '#0f172a', width: 2, x1: 1300, y1: 270, x2: 1300, y2: 420, createdBy: userId },
      { id: makeObjId('st4'), type: 'line', color: '#0f172a', width: 2, x1: 1360, y1: 270, x2: 1360, y2: 420, createdBy: userId },
      { id: makeObjId('st5'), type: 'line', color: '#0f172a', width: 2, x1: 1420, y1: 270, x2: 1420, y2: 420, createdBy: userId },
      { id: makeObjId('sta'), type: 'arrow', color: '#dc2626', width: 4, x1: 1140, y1: 345, x2: 1460, y2: 345, createdBy: userId },
      { id: makeObjId('stl'), type: 'text', color: '#0f172a', width: 2, x1: 1180, y1: 455, text: 'Stairs / Escalier', fontSize: 26, createdBy: userId },
    ],
  },
  {
    id: 'counting_circles',
    category: 'primary',
    labelEn: 'Counting Circles (1–10)',
    labelFr: 'Cercles de comptage (1–10)',
    recommendedBg: 'blank',
    build: (userId) => {
      const palette = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'];
      const objs: VcWhiteboardObject[] = [
        { id: makeObjId('ttl'), type: 'text', color: '#0f172a', width: 2, x1: 720, y1: 220, text: 'Count the Circles! / Comptez les cercles !', fontSize: 52, createdBy: userId },
      ];
      for (let i = 0; i < 10; i++) {
        const col = i % 5;
        const row = Math.floor(i / 5);
        const x = 420 + col * 330;
        const y = 390 + row * 380;
        objs.push({
          id: makeObjId(`cc${i}`),
          type: 'circle',
          color: '#0f172a',
          fillColor: palette[col],
          width: 6,
          x1: x,
          y1: y,
          x2: x + 210,
          y2: y + 210,
          createdBy: userId,
        });
        objs.push({
          id: makeObjId(`cn${i}`),
          type: 'text',
          color: '#ffffff',
          width: 2,
          x1: x + (i === 9 ? 72 : 88),
          y1: y + 125,
          text: String(i + 1),
          fontSize: 64,
          createdBy: userId,
        });
      }
      return objs;
    },
  },
  {
    id: 'tracing_vowels',
    category: 'primary',
    labelEn: 'Handwriting & Vowel Tracing (A E I O U)',
    labelFr: 'Écriture & Voyelles (A E I O U)',
    recommendedBg: 'tracing',
    build: (userId) => [
      { id: makeObjId('trh'), type: 'text', color: '#059669', width: 2, x1: 220, y1: 185, text: 'Trace the Letters / Tracez les lettres', fontSize: 48, createdBy: userId },
      { id: makeObjId('tr1'), type: 'text', color: '#94a3b8', width: 2, x1: 220, y1: 420, text: 'A   a     E   e     I   i     O   o     U   u', fontSize: 96, createdBy: userId },
      { id: makeObjId('tr2'), type: 'text', color: '#94a3b8', width: 2, x1: 220, y1: 720, text: '1   2   3   4   5   6   7   8   9   10', fontSize: 92, createdBy: userId },
      { id: makeObjId('tr3'), type: 'text', color: '#94a3b8', width: 2, x1: 220, y1: 1020, text: 'BA   BE   BI   BO   BU', fontSize: 88, createdBy: userId },
    ],
  },
];
