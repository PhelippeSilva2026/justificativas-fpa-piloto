export function formatBrlMm(value: number): string {
  const num = Number(value) || 0;
  const mm = num / 1_000_000;
  const abs = Math.abs(mm);
  const formatted = abs.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return mm < 0 ? `-R$ ${formatted} MM` : `R$ ${formatted} MM`;
}

export function formatBrlExact(value: number): string {
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-R$ ${formatted}` : `R$ ${formatted}`;
}

export function formatBrlCompact(value: number): string {
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}R$ ${(abs / 1_000_000_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} Bi`;
  }
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} MM`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${(abs / 1_000).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} k`;
  }
  return formatBrlExact(num);
}

export function formatInt(value: number): string {
  return Math.trunc(Number(value) || 0).toLocaleString('pt-BR');
}
