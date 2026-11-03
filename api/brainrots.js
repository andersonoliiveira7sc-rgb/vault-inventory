import brainrots from '../public/brainrots.json' with { type: 'json' };
import syncStatus from '../public/brainrots-sync-status.json' with { type: 'json' };

function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en-US').trim();
}

export default function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'Method not allowed.' });
  }
  const { q = '', category = '', id = '' } = request.query ?? {};
  let entries = brainrots.brainrots ?? [];
  if (id) entries = entries.filter((entry) => entry.id === id);
  if (category) {
    const target = normalize(category);
    entries = entries.filter((entry) => normalize(entry.category) === target
      || normalize(entry.rarity) === target
      || entry.categories?.some((entryCategory) => normalize(entryCategory) === target));
  }
  if (q) {
    const query = normalize(q);
    entries = entries.filter((entry) => normalize([entry.name, entry.category, entry.rarity, ...(entry.categories ?? [])].join(' ')).includes(query));
  }
  response.setHeader('Cache-Control', 'public, max-age=120, s-maxage=120, stale-while-revalidate=300');
  return response.status(200).json({ syncedAt: brainrots.syncedAt, syncStatus, total: entries.length, brainrots: entries });
}
