import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/usd-brl-rate.js';

function createResponse() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('the Wise rate endpoint only accepts GET requests', async () => {
  const response = createResponse();
  await handler({ method: 'POST' }, response);
  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.Allow, 'GET');
});

test('the Wise rate endpoint returns a validated USD/BRL quote', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://wise.com/rates/live?source=USD&target=BRL');
    assert.equal(options.headers.Accept, 'application/json');
    return { ok: true, json: async () => ({ source: 'USD', target: 'BRL', value: 5.4, time: 1234 }) };
  };
  try {
    const response = createResponse();
    await handler({ method: 'GET' }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, { source: 'USD', target: 'BRL', value: 5.4, time: 1234 });
    assert.match(response.headers['Cache-Control'], /s-maxage=300/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the Wise rate endpoint reports invalid upstream data without returning a quote', async () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ source: 'EUR', target: 'BRL', value: 5.4 }) });
  console.error = () => {};
  try {
    const response = createResponse();
    await handler({ method: 'GET' }, response);
    assert.equal(response.statusCode, 502);
    assert.equal(response.body.error, 'Não foi possível consultar a cotação USD/BRL da Wise.');
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
});
