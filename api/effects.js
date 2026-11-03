import catalog from '../public/effects.json' with { type: 'json' };
import syncStatus from '../public/effects-sync-status.json' with { type: 'json' };

function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en-US').trim();
}

export default function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  const { q = '', category = '', id = '' } = request.query ?? {};
  let effects = catalog.effects;
  if (id) effects = effects.filter((effect) => effect.id === id);
  if (category) {
    const queryCategory = normalize(category);
    effects = effects.filter((effect) => effect.categories.some((entry) => normalize(entry) === queryCategory));
  }
  if (q) {
    const query = normalize(q);
    effects = effects.filter((effect) => normalize([effect.name, ...effect.categories].join(' ')).includes(query));
  }

  response.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
  return response.status(200).json({
    syncedAt: catalog.syncedAt,
    syncStatus,
    total: effects.length,
    effects,
  });
}
