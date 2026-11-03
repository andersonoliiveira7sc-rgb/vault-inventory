import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import handler from '../api/mutations.js';
import { buildMutationCatalog, parseMutationPage, syncMutationCatalog } from './sync-mutations.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const catalog = JSON.parse(await readFile(join(root, 'public/mutations.json'), 'utf8'));
const syncStatus = JSON.parse(await readFile(join(root, 'public/mutations-sync-status.json'), 'utf8'));

function apiGet(query) {
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  handler({ method: 'GET', query }, response);
  return response;
}

function mutationRow(name, multiplier, filename) {
  return `|-\n|{{MutationText|Mutation=${name}|Text=${multiplier}x}}\n|{{MutationText|Mutation=${name}}}\n| Notes\n|[[File:${filename}|thumb]]`;
}

const fixtureNames = Array.from({ length: 12 }, (_, index) => `Mutation ${index + 1}`);
const fixtureGallery = fixtureNames.map((name, index) => `Icon ${index + 1}.png|${name}`).join('\n');
const fixtureRows = fixtureNames.map((name, index) => mutationRow(name, index + 1, `Icon ${index + 1}.png`));
const fixtureWikitext = `{{Character|image1=\n<gallery>\n${fixtureGallery}\n</gallery>\n}}\n{| class="fandom-table"\n|+==='''Permanent'''===\n${fixtureRows.slice(0, 4).join('\n')}\n|}\n{| class="fandom-table"\n|+==='''Limited'''===\n${fixtureRows.slice(4).join('\n')}\n|}`;

test('the mutation parser discovers names, multipliers, icons, and wiki categories', () => {
  const parsed = parseMutationPage(fixtureWikitext);
  assert.equal(parsed.length, 12);
  assert.deepEqual(parsed[0].categories, ['Permanent']);
  assert.deepEqual(parsed.at(-1).categories, ['Limited']);
  assert.equal(parsed.find((entry) => entry.name === 'Mutation 12')?.multiplier, 12);
});

test('the published catalog includes every mutation and synchronized wiki icon', () => {
  assert.equal(catalog.mutations.length, 16);
  assert.equal(syncStatus.status, 'success');
  assert.equal(syncStatus.mutationCount, catalog.mutations.length);
  assert.equal(syncStatus.missingIconCount, 0);
  const expected = [
    ['Gold', 1.25],
    ['Diamond', 1.5],
    ['Phantom', 12],
    ['Crystal', 13],
    ['Eclipse', 14],
  ];
  for (const [name, multiplier] of expected) {
    const mutation = catalog.mutations.find((entry) => entry.name === name);
    assert.equal(mutation?.multiplier, multiplier);
    assert.ok(mutation?.imageUrl);
  }
  assert.deepEqual(catalog.mutations.find((entry) => entry.name === 'Gold')?.categories, ['Permanent']);
});

test('the API searches mutation names and categories and returns sync status', () => {
  const result = apiGet({ q: 'CRYSTAL' });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.body.mutations.map((entry) => entry.name), ['Crystal']);
  assert.equal(result.body.syncStatus.status, 'success');
  const limited = apiGet({ category: 'Limited' });
  assert.ok(limited.body.mutations.length > 0);
  assert.ok(limited.body.mutations.every((entry) => entry.categories.includes('Limited')));
});

test('catalog records preserve original icon URLs and source information', () => {
  const imageUrls = new Map([['icon 1.png', 'https://static.wikia.nocookie.net/test/Icon_1.png/revision/latest']]);
  const result = buildMutationCatalog({
    entries: parseMutationPage(fixtureWikitext),
    imageUrls,
    pageId: 20949,
    syncedAt: '2026-11-02T00:00:00.000Z',
  });
  assert.equal(result.mutations[0].sourcePageId, 20949);
  assert.equal(result.mutations[0].imageUrl, imageUrls.get('icon 1.png'));
  assert.equal(result.mutations[0].sourceUrl, 'https://stealabrainrot.fandom.com/wiki/Mutations');
});

test('a failed wiki sync retains the last valid mutation catalog', async () => {
  const temporaryRoot = await mkdtemp(join(os.tmpdir(), 'mutations-sync-'));
  const publicDirectory = join(temporaryRoot, 'public');
  await mkdir(publicDirectory, { recursive: true });
  const oldCatalog = { source: 'test', syncedAt: '2026-01-01T00:00:00.000Z', mutations: [{ id: 'old', name: 'Old', categories: ['Limited'] }] };
  await writeFile(join(publicDirectory, 'mutations.json'), JSON.stringify(oldCatalog));
  try {
    await assert.rejects(syncMutationCatalog({
      root: temporaryRoot,
      now: () => '2026-01-02T00:00:00.000Z',
      fetchPage: async () => { throw new Error('wiki unavailable'); },
    }), /wiki unavailable/);
    assert.deepEqual(JSON.parse(await readFile(join(publicDirectory, 'mutations.json'), 'utf8')), oldCatalog);
    const failedStatus = JSON.parse(await readFile(join(publicDirectory, 'mutations-sync-status.json'), 'utf8'));
    assert.equal(failedStatus.status, 'error');
    assert.equal(failedStatus.lastSuccessAt, oldCatalog.syncedAt);
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
