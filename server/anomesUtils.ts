export function parseAnomesList(raw?: string): string[] {
  if (!raw || raw === 'ALL') return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw).split(',')) {
    const clean = part.trim();
    if (!clean || clean === 'ALL' || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function parseMonthNums(raw?: string): number[] {
  const list = parseAnomesList(raw);
  return Array.from(
    new Set(
      list
        .map((m) => Number(m.split('/')[1]))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 12)
        .map((n) => Math.trunc(n))
    )
  ).sort((a, b) => a - b);
}
