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
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  const unit = units.find(([scale]) => numeric >= scale);
  if (!unit) return String(Math.floor(numeric));
  const [scale, suffix] = unit;
  return `${Math.floor((numeric / scale) * 10) / 10}${suffix}`;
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
  const total = Number(brainrotIncome) || 0;
  if (!total) return 0;
  const effectMultiplier = effects.reduce((sum, effect) => {
    const multiplier = Number(effect?.multiplier ?? effect?.value ?? 1);
    return sum + (Number.isFinite(multiplier) ? multiplier : 1);
  }, 0);
  // The game allows one mutation; each trait adds its multiplier to it.
  const mutation = mutations[0];
  const rawMutationMultiplier = Number(mutation?.multiplier ?? mutation?.value ?? 1);
  const mutationMultiplier = Number.isFinite(rawMutationMultiplier) ? rawMutationMultiplier : 1;
  return total * (effectMultiplier + mutationMultiplier);
}

export function baseIncomeForTarget(targetIncome, effects = [], mutations = []) {
  const target = Number(targetIncome);
  if (!Number.isFinite(target) || target < 0) return null;
  const multiplier = calculateItemIncome({ brainrotIncome: 1, effects, mutations });
  return multiplier > 0 ? target / multiplier : null;
}
