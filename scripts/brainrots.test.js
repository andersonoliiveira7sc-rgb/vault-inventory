import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import handler from '../api/brainrots.js';
import { buildBrainrotCatalog, parseBrainrotCardImages, parseBrainrotIndex, parseBrainrotInfobox } from './sync-brainrots.js';

const savedCatalog = JSON.parse(await readFile(new URL('../public/brainrots.json', import.meta.url), 'utf8'));
const generatedEntries = Array.from({ length: 100 }, (_, index) => `{{BrainrotBox|name=Brainrot ${index + 1}}}`).join('\n');
const indexWikitext = `<tabber>\n|-|Common=\n${generatedEntries}\n|-|OG=\n{{BrainrotBox|name=Featured Brainrot}}\n</tabber>`;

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

test('the Brainrots index parser discovers all tab categories and entries', () => {
  const entries = parseBrainrotIndex(indexWikitext);
  assert.equal(entries.length, 101);
  assert.equal(entries[0].category, 'Common');
  assert.deepEqual(entries.at(-1), { name: 'Featured Brainrot', category: 'OG' });
});

test('rendered cards map the wiki page title to its original lazy-loaded image', () => {
  const html = '<div style="display:flex;flex-direction:column;align-items:center;width:150px;padding:10px"><a href="/wiki/Brainrot_One" title="Brainrot One"><img src="data:image/gif;base64,abc" data-src="https://static.wikia.nocookie.net/stealabr/images/a/ab/One.png/revision/latest/scale-to-width-down/150" /></a></div>';
  const images = parseBrainrotCardImages(html);
  assert.equal(images.get('brainrot one')?.title, 'Brainrot One');
  assert.match(images.get('brainrot one')?.imageUrl, /One\.png/);
});

test('the Brainrot infobox parser reads income, rarity, and availability', () => {
  const infobox = parseBrainrotInfobox('{{Brainrot Infobox|image1=Name.png|income=1.2B|cost=10B|rarity=Secret|status=Obtainable ([[Red Carpet]])}}');
  assert.equal(infobox.incomeRaw, '1.2B');
  assert.equal(infobox.rarity, 'Secret');
  assert.equal(infobox.status, 'Obtainable ([[Red Carpet]])');
  assert.equal(infobox.imageFile, 'Name.png');
});

test('catalog records use wiki ids, parsed incomes, source metadata, and stable de-duplication', () => {
  const entries = [...parseBrainrotIndex(indexWikitext), { name: 'Brainrot 1', category: 'OG' }];
  const images = new Map([['brainrot 1', { title: 'Brainrot 1', imageUrl: 'https://static.wikia.nocookie.net/stealabr/images/a/ab/One.png' }]]);
  const pages = new Map([['brainrot 1', {
    title: 'Brainrot 1',
    pageid: 42,
    wikitext: '{{Brainrot Infobox|income=1.2B|rarity=Secret|status=Obtainable}}',
  }]]);
  const catalog = buildBrainrotCatalog({ entries, images, pages, syncedAt: '2026-11-02T00:00:00.000Z' });
  const record = catalog.brainrots.find((entry) => entry.name === 'Brainrot 1');
  assert.equal(catalog.brainrots.length, 101);
  assert.deepEqual(record.categories, ['Common', 'OG']);
  assert.equal(record.id, 'brainrot:42');
  assert.equal(record.income, 1_200_000_000);
  assert.equal(record.imageUrl, images.get('brainrot 1').imageUrl);
  assert.equal(record.sourceUrl, 'https://stealabrainrot.fandom.com/wiki/Brainrot_1');
});

test('catalog falls back to the original infobox image when a card image is unavailable', () => {
  const entries = [...parseBrainrotIndex(indexWikitext), { name: 'Brainrot With Infobox Image', category: 'Secret' }];
  const pages = new Map([['brainrot with infobox image', {
    title: 'Brainrot With Infobox Image',
    pageid: 101,
    wikitext: '{{Brainrot Infobox|image1=Brainrot.png|income=1M}}',
  }]]);
  const imageFallbacks = new Map([['brainrot with infobox image', {
    title: 'Brainrot With Infobox Image',
    imageUrl: 'https://static.wikia.nocookie.net/stealabr/images/a/ab/Brainrot.png/revision/latest',
  }]]);
  const catalog = buildBrainrotCatalog({ entries, images: new Map(), pages, imageFallbacks });
  const brainrot = catalog.brainrots.find((entry) => entry.name === 'Brainrot With Infobox Image');
  assert.equal(brainrot.imageUrl, imageFallbacks.get('brainrot with infobox image').imageUrl);
});

test('the published catalog covers the wiki entries and finds Garama regardless of case', () => {
  assert.ok(savedCatalog.brainrots.length >= 500);
  assert.ok(new Set(savedCatalog.brainrots.flatMap((entry) => entry.categories)).size >= 9);
  const response = apiGet({ q: 'GARAMA' });
  assert.equal(response.statusCode, 200);
  const record = response.body.brainrots.find((entry) => entry.name === 'Garama and Madundung');
  assert.equal(record?.income, 50_000_000);
  assert.equal(record?.rarity, 'Secret');
  assert.ok(record?.imageUrl);
});

test('the Brainrots API filters the complete catalog by category', () => {
  const response = apiGet({ category: 'OG' });
  assert.ok(response.body.brainrots.length > 0);
  assert.ok(response.body.brainrots.every((entry) => entry.categories.includes('OG')));
});
