export interface TreemapInput {
  id: string;
  value: number;
}

export interface TreemapRect<T extends TreemapInput = TreemapInput> {
  item: T;
  x: number;
  y: number;
  w: number;
  h: number;
}

function worstAspect(row: number[], shortSide: number, totalArea: number, sumRow: number): number {
  if (row.length === 0 || shortSide <= 0 || sumRow <= 0 || totalArea <= 0) return Infinity;
  const s = sumRow;
  const rMax = Math.max(...row);
  const rMin = Math.min(...row);
  const sideSq = shortSide * shortSide;
  const term1 = (sideSq * rMax) / (s * s);
  const term2 = (s * s) / (sideSq * rMin);
  return Math.max(term1, term2);
}

/**
 * Computes a squarified treemap layout (Bruls, Huizing, van Wijk) in normalized coordinates.
 * Guarantees crisp rectangular tiles with low aspect ratios and zero overlaps.
 */
export function computeSquarifiedTreemap<T extends TreemapInput>(
  items: T[],
  width: number,
  height: number
): TreemapRect<T>[] {
  if (items.length === 0 || width <= 0 || height <= 0) return [];

  const sanitized = items
    .map((item) => ({ item, val: Number.isFinite(item.value) && item.value > 0 ? item.value : 0.01 }))
    .sort((a, b) => b.val - a.val);

  const totalVal = sanitized.reduce((acc, s) => acc + s.val, 0);
  if (totalVal <= 0) return [];

  const totalArea = width * height;
  const scaled = sanitized.map((s) => ({
    item: s.item,
    area: (s.val / totalVal) * totalArea,
  }));

  const rects: TreemapRect<T>[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  let idx = 0;

  while (idx < scaled.length) {
    const horizontal = w >= h;
    const shortSide = horizontal ? h : w;
    if (shortSide <= 0) break;

    const row: Array<{ item: T; area: number }> = [];
    let rowAreas: number[] = [];
    let sumRow = 0;

    while (idx < scaled.length) {
      const next = scaled[idx];
      const newAreas = [...rowAreas, next.area];
      const newSum = sumRow + next.area;

      if (
        row.length === 0 ||
        worstAspect(newAreas, shortSide, totalArea, newSum) <=
          worstAspect(rowAreas, shortSide, totalArea, sumRow)
      ) {
        row.push(next);
        rowAreas = newAreas;
        sumRow = newSum;
        idx++;
      } else {
        break;
      }
    }

    const rowThickness = sumRow / shortSide;
    if (horizontal) {
      let cy = y;
      for (const cell of row) {
        const ch = rowThickness > 0 ? cell.area / rowThickness : 0;
        rects.push({ item: cell.item, x, y: cy, w: rowThickness, h: ch });
        cy += ch;
      }
      x += rowThickness;
      w = Math.max(0, w - rowThickness);
    } else {
      let cx = x;
      for (const cell of row) {
        const cw = rowThickness > 0 ? cell.area / rowThickness : 0;
        rects.push({ item: cell.item, x: cx, y, w: cw, h: rowThickness });
        cx += cw;
      }
      y += rowThickness;
      h = Math.max(0, h - rowThickness);
    }
  }

  return rects;
}
