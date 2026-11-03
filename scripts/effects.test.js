import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import handler from '../api/effects.js';
import { effectsForItem, normalizeEffectSnapshots } from '../src/effects.js';
import { buildEffectCatalog, parseTraitModule, syncCatalog } from './sync-effects.js';
import { baseIncomeForTarget, buildMutationCatalog, calculateItemIncome, formatCompactIncome, formatIncomeValue, parseIncomeValue } from '../src/brainrot-catalog.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const catalog = JSON.parse(await readFile(join(root, 'public/effects.json'), 'utf8'));
const mutationCatalog = JSON.parse(await readFile(join(root, 'public/mutations.json'), 'utf8'));
const syncStatus = JSON.parse(await readFile(join(root, 'public/effects-sync-status.json'), 'utf8'));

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

test('the synchronized catalog covers every top-level tab and seasonal subcategory', () => {
  const categories = new Set(catalog.effects.flatMap((effect) => effect.categories));
  assert.ok(catalog.effects.length >= 100);
  for (const category of ['OG', 'AA Exclusive', 'Rituals', 'Weather']) assert.ok(categories.has(category), `missing ${category}`);
  assert.ok([...categories].some((category) => category.startsWith('Country /')), 'missing country subcategories');
  for (const season of ['Christmas', 'Halloween', 'Easter', 'Milestones', 'Eid', 'Mutation', 'Bees', 'Other']) assert.ok(categories.has(`Seasonal / ${season}`), `missing Seasonal / ${season}`);
  assert.equal(new Set(catalog.effects.map((effect) => effect.id)).size, catalog.effects.length);
});

test('Paint and Strawberry use their wiki names and original image files', () => {
  const paint = catalog.effects.find((effect) => effect.name === 'Paint');
  const strawberry = catalog.effects.find((effect) => effect.name === 'Strawberry');
  assert.equal(paint?.iconFile, 'Chicleteirabicicleteira.png');
  assert.equal(strawberry?.iconFile, 'Strawberry.png');
  assert.equal(paint?.multiplier, 5);
  assert.equal(strawberry?.multiplier, 8);
  for (const effect of [paint, strawberry]) {
    assert.ok(effect?.iconUrl);
    const url = new URL(effect.iconUrl);
    assert.equal(url.hostname, 'static.wikia.nocookie.net');
    assert.ok(decodeURIComponent(url.pathname).toLowerCase().includes(`/${effect.iconFile.toLowerCase()}/revision/`));
  }
});

test('effects with underscored wiki filenames resolve canonical icon titles', () => {
  for (const name of ['Burger', 'John Pork', '1 Year']) {
    const effect = catalog.effects.find((entry) => entry.name === name);
    assert.ok(effect?.iconUrl, `${name} icon should resolve`);
    assert.equal(new URL(effect.iconUrl).hostname, 'static.wikia.nocookie.net');
  }
  const burger = catalog.effects.find((effect) => effect.name === 'Burger');
  assert.equal(burger.iconFile, 'Burger_Trait.png');
  assert.ok(apiGet({ q: 'BURG' }).body.effects.some((effect) => effect.id === burger.id));
});

test('saved effect selections inherit current wiki multipliers from the catalog', () => {
  const paint = catalog.effects.find((effect) => effect.name === 'Paint');
  const effects = effectsForItem({ effects: [{ id: paint.id, name: paint.name, multiplier: 999 }] }, catalog.effects);
  assert.equal(effects[0].multiplier, paint.multiplier);
  assert.equal(calculateItemIncome({ brainrotIncome: 50000000, effects, mutations: [] }), 300000000);
});

test('saved mutation selections inherit current wiki multipliers from the catalog', () => {
  const cyber = mutationCatalog.mutations.find((mutation) => mutation.name === 'Cyber');
  const mutations = buildMutationCatalog([{ id: cyber.id, name: cyber.name, multiplier: 3 }], mutationCatalog.mutations);
  assert.equal(mutations[0].multiplier, cyber.multiplier);
  assert.equal(calculateItemIncome({
    brainrotIncome: 175000000,
    effects: [{ multiplier: 4.5 }, { multiplier: 4.5 }],
    mutations,
  }), 3500000000);
});

test('income follows the wiki stacking rule for one mutation and multiple traits', () => {
  const cyber = mutationCatalog.mutations.find((mutation) => mutation.name === 'Cyber');
  const fire = catalog.effects.find((effect) => effect.name === 'Fire');
  const nyan = catalog.effects.find((effect) => effect.name === 'Nyan');
  assert.equal(calculateItemIncome({ brainrotIncome: 65000000, effects: [fire], mutations: [cyber] }), 1040000000);
  assert.equal(calculateItemIncome({ brainrotIncome: 65000000, effects: [fire, nyan], mutations: [cyber] }), 1365000000);
  assert.equal(calculateItemIncome({
    brainrotIncome: 65000000,
    effects: [fire],
    mutations: [cyber, { multiplier: 7 }],
  }), 1040000000);
});

test('the same trait can be selected multiple times and contributes each multiplier', () => {
  const fire = catalog.effects.find((effect) => effect.name === 'Fire');
  const cyber = mutationCatalog.mutations.find((mutation) => mutation.name === 'Cyber');
  const effects = normalizeEffectSnapshots([
    { id: fire.id, name: fire.name },
    { id: fire.id, name: fire.name },
  ], catalog.effects);

  assert.equal(effects.length, 2);
  assert.equal(calculateItemIncome({ brainrotIncome: 65000000, effects, mutations: [cyber] }), 1365000000);
});

test('a manually edited preview income adjusts the base income for selected modifiers', () => {
  const fire = catalog.effects.find((effect) => effect.name === 'Fire');
  const nyan = catalog.effects.find((effect) => effect.name === 'Nyan');
  const cyber = mutationCatalog.mutations.find((mutation) => mutation.name === 'Cyber');
  const targetIncome = parseIncomeValue('1.3B');
  const baseIncome = baseIncomeForTarget(targetIncome, [fire, nyan], [cyber]);

  assert.equal(baseIncome, 1300000000 / 21);
  assert.equal(calculateItemIncome({ brainrotIncome: baseIncome, effects: [fire, nyan], mutations: [cyber] }), targetIncome);
  assert.equal(baseIncomeForTarget(-1, [fire], [cyber]), null);
});

test('the API searches partial names case-insensitively and filters categories', () => {
  const paint = apiGet({ q: 'paint' });
  assert.equal(paint.statusCode, 200);
  assert.ok(paint.body.effects.some((effect) => effect.name === 'Paint'));
  assert.ok(paint.body.total < catalog.effects.length);

  const strawberry = apiGet({ q: 'STRAWBERRY' });
  assert.deepEqual(strawberry.body.effects.map((effect) => effect.name), ['Strawberry']);

  const seasonal = apiGet({ category: 'Seasonal / Christmas' });
  assert.ok(seasonal.body.effects.length > 0);
  assert.ok(seasonal.body.effects.every((effect) => effect.categories.includes('Seasonal / Christmas')));
});

test('missing original icons are reported without substituting another image', () => {
  assert.equal(syncStatus.status, 'success');
  assert.equal(syncStatus.effectCount, catalog.effects.length);
  const missingIds = new Set(syncStatus.missingIcons.map((entry) => entry.id));
  for (const effect of catalog.effects.filter((entry) => !entry.iconUrl)) {
    assert.ok(missingIds.has(effect.id));
    assert.ok(effect.iconFile);
  }
  assert.equal(syncStatus.missingIconCount, missingIds.size);
});

test('a failed wiki fetch retains the last valid catalog and records the failed attempt', async () => {
  const temporaryRoot = await mkdtemp(join(os.tmpdir(), 'effects-sync-'));
  const publicDirectory = join(temporaryRoot, 'public');
  await mkdir(publicDirectory, { recursive: true });
  const oldCatalog = { source: 'test', syncedAt: '2026-01-01T00:00:00.000Z', effects: [{ id: 'old', name: 'Old', categories: ['OG'], iconUrl: null }] };
  await writeFile(join(publicDirectory, 'effects.json'), JSON.stringify(oldCatalog));
  try {
    await assert.rejects(syncCatalog({
      root: temporaryRoot,
      now: () => '2026-01-02T00:00:00.000Z',
      fetchPage: async () => { throw new Error('wiki unavailable'); },
    }), /wiki unavailable/);
    const afterFailure = JSON.parse(await readFile(join(publicDirectory, 'effects.json'), 'utf8'));
    const failedStatus = JSON.parse(await readFile(join(publicDirectory, 'effects-sync-status.json'), 'utf8'));
    assert.deepEqual(afterFailure, oldCatalog);
    assert.equal(failedStatus.status, 'error');
    assert.equal(failedStatus.lastSuccessAt, oldCatalog.syncedAt);
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});

test('the official trait module parser retains its label and original image filename', () => {
  const traits = parseTraitModule('paint = {file="Paint.png", class="paint", mult="5", label="Paint"},\n[":3"] = {file="3.png", class="cute", mult="4.5", label=":3"};');
  assert.equal(traits.get('paint')?.name, 'Paint');
  assert.equal(traits.get('paint')?.file, 'Paint.png');
  assert.equal(traits.get('paint')?.multiplier, 5);
  assert.equal(traits.get(':3')?.multiplier, 4.5);
  assert.equal(traits.get(':3')?.name, ':3');
});

test('duplicate trait entries across categories keep both categories and resolve canonical image filenames', () => {
  const keys = ['paint', 'burger', ...Array.from({ length: 49 }, (_, index) => `effect${index + 1}`)];
  const moduleWikitext = keys.map((key) => {
    const label = key === 'paint' ? 'Paint' : key === 'burger' ? 'Burger' : key.replace(/^./, (character) => character.toUpperCase());
    const fileName = key === 'burger' ? 'Burger_Trait.png' : `${label}.png`;
    return `${key} = {file="${fileName}", class="${key}", mult="1", label="${label}"};`;
  }).join('\n');
  const categoryWikitexts = new Map([
    ['Traits/OG', keys.map((key) => `{{TraitsRow\n|trait = ${key}\n}}`).join('\n')],
    ['Traits/AA Exclusive', keys.map((key) => `{{TraitsRow\n|trait = ${key}\n}}`).join('\n')],
    ['Traits/Rituals', keys.map((key) => `{{TraitsRow\n|trait = ${key}\n}}`).join('\n')],
    ['Traits/Country', keys.map((key) => `{{TraitsRow\n|trait = ${key}\n}}`).join('\n')],
  ]);
  const imageUrls = new Map(keys.map((key) => {
    const label = key === 'paint' ? 'Paint' : key === 'burger' ? 'Burger' : key.replace(/^./, (character) => character.toUpperCase());
    const fileName = key === 'burger' ? 'Burger Trait.png' : `${label}.png`;
    return [fileName.replace(/_/g, ' ').toLocaleLowerCase('en-US'), `https://static.wikia.nocookie.net/test/${fileName}/revision/latest`];
  }));
  const catalog = buildEffectCatalog({
    rootWikitext: '<tabber>\nOG=\n{{:Traits/OG}}\n|-|\nAA Exclusive=\n{{:Traits/AA Exclusive}}\n|-|\nRituals=\n{{:Traits/Rituals}}\n|-|\nCountry=\n{{:Traits/Country}}\n</tabber>',
    moduleWikitext,
    categoryWikitexts,
    imageUrls,
  });
  const paint = catalog.effects.find((effect) => effect.name === 'Paint');
  const burger = catalog.effects.find((effect) => effect.name === 'Burger');
  assert.ok(paint);
  assert.ok(burger?.iconUrl);
  assert.deepEqual(paint.categories, ['OG', 'AA Exclusive', 'Rituals', 'Country']);
  assert.deepEqual(paint.sourcePages, ['Traits/OG', 'Traits/AA Exclusive', 'Traits/Rituals', 'Traits/Country']);
});

test('the income parser and calculator handle wiki shorthand values', () => {
  assert.equal(parseIncomeValue('$50M/s'), 50000000);
  assert.equal(parseIncomeValue('$1.2B/s'), 1200000000);
  assert.equal(calculateItemIncome({ brainrotIncome: 50000000, effects: [{ multiplier: 5 }, { multiplier: 5 }], mutations: [{ multiplier: 2 }] }), 600000000);
  assert.equal(formatCompactIncome(999900000), '999.9M');
  assert.equal(formatCompactIncome(999999999), '999.9M');
  assert.equal(formatCompactIncome(81250000), '81.2M');
  assert.equal(formatCompactIncome(1299), '1.2K');
  assert.equal(formatCompactIncome(999), '999');
  assert.equal(formatCompactIncome(1000000000), '1B');
  assert.equal(formatCompactIncome(1100000000), '1.1B');
  assert.equal(formatCompactIncome(1200000000), '1.2B');
  assert.equal(formatCompactIncome(3675000000), '3.6B');
  assert.equal(formatCompactIncome(3700000000), '3.7B');
  assert.equal(formatCompactIncome(1000000000000), '1T');
  assert.equal(formatCompactIncome(1250000000000), '1.2T');
  assert.equal(formatIncomeValue(150000000), '$150.00M/s');
});
