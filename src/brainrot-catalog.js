export function normalizeCatalogText(value = '') {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en-US').replace(/\s+/g, ' ').trim();
}

export function parseIncomeValue(rawValue) {
  const sanitized = String(rawValue ?? '').replace(/\s+/g, '').replace(/,/g, '.');
  const match = sanitized.match(/(?:\$)?([0-9]+(?:\.[0-9]+)?)\s*([KMBT])?(?:\/s)?/i);
  if (!match) {
    const fallback = Number.parseFloat(sanitized.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(fallback) ? fallback : null;
  }
  const amount = Number.parseFloat(match[1]);
  const scale = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[String(match[2] ?? '').toLowerCase()] ?? 1;
  return Number((amount * scale).toFixed(10));
}

export function formatIncomeValue(value) {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric) || numeric <= 0) return '—';
  if (numeric >= 1e12) return `$${(numeric / 1e12).toFixed(2)}T/s`;
  if (numeric >= 1e9) return `$${(numeric / 1e9).toFixed(2)}B/s`;
  if (numeric >= 1e6) return `$${(numeric / 1e6).toFixed(2)}M/s`;
  if (numeric >= 1e3) return `$${(numeric / 1e3).toFixed(2)}K/s`;
  return `$${numeric.toFixed(0)}/s`;
}

export function formatCompactIncome(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return '—';
  if (numeric >= 1e9) return `${Math.floor(numeric / 1e8) / 10}B`;
  const scale = numeric >= 1e6 ? 1e6 : numeric >= 1e3 ? 1e3 : 1;
  const suffix = scale === 1e6 ? 'M' : scale === 1e3 ? 'K' : '';
  const amount = numeric / scale;
  const precision = suffix === 'M' && Number(amount.toFixed(2)) >= 1000 ? 6 : 2;
  return `${Number(amount.toFixed(precision))}${suffix}`;
}

export function buildBrainrotCatalog(entries = []) {
  return Array.isArray(entries)
    ? entries.map((entry) => ({
      id: String(entry.id ?? entry.name ?? '').trim() || `brainrot:${Math.random().toString(16).slice(2)}`,
      externalId: entry.externalId ?? null,
      name: String(entry.name ?? 'Sem nome').trim(),
      category: String(entry.category ?? 'Sem categoria').trim() || 'Sem categoria',
      categories: Array.isArray(entry.categories) ? entry.categories.map(String) : [String(entry.category ?? 'Sem categoria')],
      income: entry.income !== null && entry.income !== undefined && entry.income !== '' && Number.isFinite(Number(entry.income))
        ? Number(entry.income)
        : parseIncomeValue(entry.incomeRaw ?? entry.baseIncome ?? ''),
      incomeRaw: String(entry.incomeRaw ?? entry.baseIncome ?? entry.income ?? '').trim() || '',
      imageUrl: typeof entry.imageUrl === 'string' ? entry.imageUrl : '',
      sourceUrl: typeof entry.sourceUrl === 'string' ? entry.sourceUrl : '',
      sourcePage: typeof entry.sourcePage === 'string' ? entry.sourcePage : '',
      rarity: String(entry.rarity ?? entry.category ?? '').trim() || 'Sem categoria',
      availability: typeof entry.availability === 'string' ? entry.availability : '',
      available: entry.available !== false,
      syncedAt: entry.syncedAt ?? new Date().toISOString(),
    })).filter((entry) => entry.name)
    : [];
}

export function buildMutationCatalog(entries = [], catalog = []) {
  return Array.isArray(entries)
    ? entries.map((entry) => {
      const current = catalog.find((mutation) => mutation.id === entry.id) ?? entry;
      return {
        id: String(current.id ?? current.name ?? '').trim() || `mutation:${Math.random().toString(16).slice(2)}`,
        name: String(current.name ?? 'Sem nome').trim(),
        category: String(current.category ?? 'Geral').trim() || 'Geral',
        categories: Array.isArray(current.categories) ? current.categories.map(String) : [String(current.category ?? 'Geral')],
        multiplier: Number.isFinite(Number(current.multiplier)) ? Number(current.multiplier) : 1,
        multiplierRaw: String(current.multiplierRaw ?? current.multiplier ?? '1').trim() || '1',
        imageUrl: typeof current.imageUrl === 'string' ? current.imageUrl : '',
        sourceUrl: typeof current.sourceUrl === 'string' ? current.sourceUrl : '',
        sourcePage: typeof current.sourcePage === 'string' ? current.sourcePage : '',
        syncedAt: current.syncedAt ?? new Date().toISOString(),
      };
    }).filter((entry) => entry.name)
    : [];
}

export function calculateItemIncome({ brainrotIncome = 0, effects = [], mutations = [] } = {}) {
  let total = Number(brainrotIncome) || 0;
  if (!total) return 0;
  const effectMultiplier = effects.reduce((sum, effect) => {
    const multiplier = Number(effect?.multiplier ?? effect?.value ?? 1);
    return sum + (Number.isFinite(multiplier) ? multiplier : 1);
  }, 0);
  const mutationMultiplier = mutations.reduce((product, mutation) => {
    const multiplier = Number(mutation?.multiplier ?? mutation?.value ?? 1);
    return product * (Number.isFinite(multiplier) ? multiplier : 1);
  }, 1);
  return total * (effectMultiplier + mutationMultiplier);
}
