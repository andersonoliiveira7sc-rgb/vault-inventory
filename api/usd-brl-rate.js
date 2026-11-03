const WISE_RATE_URL = 'https://wise.com/rates/live?source=USD&target=BRL';

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const upstream = await fetch(WISE_RATE_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) throw new Error(`Wise respondeu com HTTP ${upstream.status}.`);
    const quote = await upstream.json();
    const value = Number(quote.value);
    if (quote.source !== 'USD' || quote.target !== 'BRL' || !Number.isFinite(value) || value <= 0) {
      throw new Error('Wise retornou uma cotação USD/BRL inválida.');
    }

    response.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    return response.status(200).json({
      source: quote.source,
      target: quote.target,
      value,
      time: Number.isFinite(Number(quote.time)) ? Number(quote.time) : null,
    });
  } catch (error) {
    console.error('Não foi possível obter a cotação USD/BRL da Wise.', error);
    return response.status(502).json({ error: 'Não foi possível consultar a cotação USD/BRL da Wise.' });
  }
}
