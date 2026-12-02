/**
 * Split an integer amount across weights so the parts always add up exactly
 * (largest-remainder method). Used to spread an order-level discount or tax
 * over its lines without losing or inventing a cent to rounding.
 */
export function allocate(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (total === 0 || sum === 0) return weights.map(() => 0);

  const exact = weights.map((w) => (total * Math.max(0, w)) / sum);
  const parts = exact.map(Math.floor);
  let remainder = total - parts.reduce((a, b) => a + b, 0);

  // Hand out the leftover cents to the largest fractional parts (ties: earlier lines).
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (remainder <= 0) break;
    if (weights[index]! <= 0) continue;
    parts[index]! += 1;
    remainder -= 1;
  }
  return parts;
}
