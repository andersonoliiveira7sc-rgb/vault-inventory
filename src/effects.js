export function snapshotEffect(effect) {
  return {
    id: String(effect.id ?? ''),
    name: String(effect.name ?? ''),
    iconUrl: typeof effect.iconUrl === 'string' ? effect.iconUrl : null,
    iconFile: String(effect.iconFile ?? ''),
    categories: Array.isArray(effect.categories) ? effect.categories.map(String) : [],
    multiplier: Number.isFinite(Number(effect.multiplier)) ? Number(effect.multiplier) : 1,
    multiplierRaw: String(effect.multiplierRaw ?? `x${Number.isFinite(Number(effect.multiplier)) ? Number(effect.multiplier) : 1}`),
    sourcePage: String(effect.sourcePage ?? ''),
    sourceUrl: String(effect.sourceUrl ?? ''),
  };
}

export function normalizeEffectSnapshots(entries, catalog = []) {
  if (!Array.isArray(entries)) return [];
  const seen = new Set();
  return entries.map((entry) => {
    if (typeof entry === 'string') {
      const current = catalog.find((effect) => effect.id === entry);
      return current ? snapshotEffect(current) : { id: entry, name: entry, iconUrl: null, categories: [] };
    }
    if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string') return null;
    const current = catalog.find((effect) => effect.id === entry.id);
    return snapshotEffect(current ?? entry);
  }).filter((effect) => effect && effect.id && !seen.has(effect.id) && seen.add(effect.id));
}

export function parseEffectSelection(value, catalog = []) {
  let parsed;
  try { parsed = JSON.parse(value || '[]'); } catch { parsed = []; }
  return normalizeEffectSnapshots(parsed, catalog);
}

export function effectsForItem(item, catalog = []) {
  return normalizeEffectSnapshots(item?.effects, catalog);
}
