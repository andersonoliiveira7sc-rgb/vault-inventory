import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normalizeCatalogText, parseIncomeValue } from '../src/brainrot-catalog.js';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = resolve(projectRoot, 'public/brainrots.json');
const statusPath = resolve(projectRoot, 'public/brainrots-sync-status.json');
const wikiApi = 'https://stealabrainrot.fandom.com/api.php';
const wikiPageBase = 'https://stealabrainrot.fandom.com/wiki/';
const requestHeaders = {
  Accept: 'application/json',
  'User-Agent': 'VaultInventoryBrainrotCatalog/1.0 (scheduled MediaWiki API sync)',
};

function decodeHtml(value) {
  return String(value ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#([0-9]{1,7});/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10)));
}

function htmlAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i'));
  return match ? decodeHtml(match[2]) : '';
}

function balancedTemplateBlocks(wikitext, templateName) {
  const opener = `{{${templateName}`;
  const blocks = [];
  let searchFrom = 0;
  while (searchFrom < wikitext.length) {
    const start = wikitext.indexOf(opener, searchFrom);
    if (start < 0) break;
    const afterName = wikitext[start + opener.length] ?? '';
    if (/[A-Za-z0-9_]/.test(afterName)) {
      searchFrom = start + opener.length;
      continue;
    }
    let depth = 0;
    let end = -1;
    for (let cursor = start; cursor < wikitext.length - 1; cursor += 1) {
      const pair = wikitext.slice(cursor, cursor + 2);
      if (pair === '{{') {
        depth += 1;
        cursor += 1;
      } else if (pair === '}}') {
        depth -= 1;
        cursor += 1;
        if (depth === 0) {
          end = cursor + 1;
          break;
        }
      }
    }
    if (end < 0) throw new Error(`O template ${templateName} não foi fechado corretamente.`);
    blocks.push(wikitext.slice(start, end));
    searchFrom = end;
  }
  return blocks;
}

export function parseBrainrotIndex(wikitext) {
  const tabber = wikitext.match(/<tabber>([\s\S]*?)<\/tabber>/i)?.[1];
  if (!tabber) throw new Error('A página Brainrots não contém as abas esperadas.');

  const entries = [];
  for (const section of tabber.split(/\|-\|/g)) {
    const category = section.match(/^\s*([^=\r\n]+?)\s*=\s*(?=\r?\n)/)?.[1]?.trim();
    if (!category) continue;
    const boxes = balancedTemplateBlocks(section, 'BrainrotBox');
    for (const box of boxes) {
      const name = box.match(/\|\s*name\s*=\s*([^|}\r\n]+)/i)?.[1]?.trim();
      if (name) entries.push({ name, category });
    }
  }

  if (entries.length < 100) throw new Error(`A página Brainrots expôs apenas ${entries.length} registros reconhecíveis.`);
  return entries;
}

export function parseBrainrotCardImages(html) {
  const cardPattern = /<div style="display:flex;flex-direction:column;align-items:center;width:150px[^>]*>[\s\S]*?(?=<div style="display:flex;flex-direction:column;align-items:center;width:150px|$)/gi;
  const cards = new Map();
  for (const match of html.matchAll(cardPattern)) {
    const card = match[0];
    const pageLink = [...card.matchAll(/<a\b[^>]*>/gi)]
      .map((entry) => entry[0])
      .find((tag) => /^\/wiki\//i.test(htmlAttribute(tag, 'href')));
    const title = htmlAttribute(pageLink ?? '', 'title');
    if (!title) continue;

    const imageTag = card.match(/<img\b[^>]*>/i)?.[0] ?? '';
    const imageUrl = htmlAttribute(imageTag, 'data-src') || htmlAttribute(imageTag, 'src');
    let validImageUrl = '';
    try {
      const parsed = new URL(imageUrl);
      if (parsed.protocol === 'https:' && parsed.hostname === 'static.wikia.nocookie.net') validImageUrl = parsed.href;
    } catch {
      validImageUrl = '';
    }
    cards.set(normalizeCatalogText(title), { title, imageUrl: validImageUrl });
  }
  return cards;
}

function balancedInfobox(wikitext) {
  const start = wikitext.search(/\{\{\s*Brainrot\s+Infobox\b/i);
  if (start < 0) return '';
  let depth = 0;
  for (let cursor = start; cursor < wikitext.length - 1; cursor += 1) {
    const pair = wikitext.slice(cursor, cursor + 2);
    if (pair === '{{') {
      depth += 1;
      cursor += 1;
    } else if (pair === '}}') {
      depth -= 1;
      cursor += 1;
      if (depth === 0) return wikitext.slice(start, cursor + 1);
    }
  }
  throw new Error('A infobox de Brainrot não foi fechada corretamente.');
}

function infoboxValue(infobox, field) {
  return infobox.match(new RegExp(`(?:^|\\|)\\s*${field}\\s*=\\s*([^|\\r\\n]*)`, 'i'))?.[1]?.replace(/\}\}\s*$/, '').trim() ?? '';
}

export function parseBrainrotInfobox(wikitext) {
  const infobox = balancedInfobox(wikitext);
  return {
    incomeRaw: infoboxValue(infobox, 'income'),
    rarity: infoboxValue(infobox, 'rarity'),
    status: infoboxValue(infobox, 'status'),
    imageFile: infoboxValue(infobox, 'image1'),
  };
}

function wikiPageUrl(title) {
  return `${wikiPageBase}${title.split(' ').map(encodeURIComponent).join('_')}`;
}

async function requestWiki(params) {
  const url = new URL(wikiApi);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers: requestHeaders, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`A API da wiki respondeu HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload.error) throw new Error(`A API da wiki retornou ${payload.error.code ?? 'um erro'}.`);
  return payload;
}

async function getBrainrotIndex() {
  const payload = await requestWiki({ action: 'parse', page: 'Brainrots', prop: 'wikitext|text', format: 'json' });
  const page = payload.parse;
  if (!page?.pageid || typeof page.wikitext?.['*'] !== 'string' || typeof page.text?.['*'] !== 'string') {
    throw new Error('A wiki não retornou o texto e o HTML da página Brainrots.');
  }
  return {
    entries: parseBrainrotIndex(page.wikitext['*']),
    images: parseBrainrotCardImages(page.text['*']),
  };
}

async function getBrainrotPages(titles) {
  const pages = new Map();
  for (let start = 0; start < titles.length; start += 40) {
    const batch = titles.slice(start, start + 40);
    const payload = await requestWiki({
      action: 'query',
      titles: batch.join('|'),
      prop: 'revisions',
      rvprop: 'content',
      rvslots: 'main',
      format: 'json',
      formatversion: '2',
    });
    for (const page of payload.query?.pages ?? []) {
      if (page.missing) continue;
      const wikitext = page.revisions?.[0]?.slots?.main?.content;
      if (typeof wikitext === 'string') pages.set(normalizeCatalogText(page.title), { ...page, wikitext });
    }
  }
  return pages;
}

async function getBrainrotImageFallbacks(pages, images) {
  const missingPages = [...pages.values()]
    .filter((page) => !images.get(normalizeCatalogText(page.title))?.imageUrl)
    .map((page) => ({ title: page.title, imageFile: parseBrainrotInfobox(page.wikitext).imageFile }))
    .filter((page) => page.imageFile);
  const files = [...new Set(missingPages.map(({ imageFile }) => imageFile))];
  const imageUrls = new Map();

  for (let start = 0; start < files.length; start += 40) {
    const batch = files.slice(start, start + 40);
    const payload = await requestWiki({
      action: 'query',
      titles: batch.map((file) => `File:${file}`).join('|'),
      prop: 'imageinfo',
      iiprop: 'url',
      format: 'json',
      formatversion: '2',
    });
    for (const page of payload.query?.pages ?? []) {
      const imageUrl = page.imageinfo?.[0]?.url;
      if (!imageUrl) continue;
      try {
        const url = new URL(imageUrl);
        if (url.protocol === 'https:' && url.hostname === 'static.wikia.nocookie.net') {
          imageUrls.set(normalizeCatalogText(page.title.replace(/^File:/i, '')), url.href);
        }
      } catch {
        continue;
      }
    }
  }

  return new Map(missingPages.flatMap(({ title, imageFile }) => {
    const imageUrl = imageUrls.get(normalizeCatalogText(imageFile));
    return imageUrl ? [[normalizeCatalogText(title), { title, imageUrl }]] : [];
  }));
}

export function buildBrainrotCatalog({ entries, images, pages, imageFallbacks = new Map(), syncedAt = new Date().toISOString() }) {
  const merged = new Map();
  for (const entry of entries) {
    const image = images.get(normalizeCatalogText(entry.name));
    const pageTitle = image?.title ?? entry.name;
    const key = normalizeCatalogText(pageTitle);
    const page = pages.get(key) ?? pages.get(normalizeCatalogText(entry.name));
    const details = parseBrainrotInfobox(page?.wikitext ?? '');
    const imageFallback = imageFallbacks.get(key);
    const existing = merged.get(key);
    if (existing) {
      if (!existing.categories.includes(entry.category)) existing.categories.push(entry.category);
      continue;
    }
    const pageId = Number.isInteger(page?.pageid) ? page.pageid : null;
    const income = parseIncomeValue(details.incomeRaw);
    merged.set(key, {
      id: pageId ? `brainrot:${pageId}` : `brainrot:${key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
      externalId: pageId,
      name: page?.title ?? pageTitle,
      categories: [entry.category],
      category: entry.category,
      rarity: details.rarity || entry.category,
      income,
      incomeRaw: details.incomeRaw,
      imageUrl: image?.imageUrl || imageFallback?.imageUrl || '',
      sourcePage: page?.title ?? pageTitle,
      sourceUrl: wikiPageUrl(page?.title ?? pageTitle),
      availability: details.status,
      available: !/removed|unobtainable/i.test(details.status),
      syncedAt,
    });
  }
  const brainrots = [...merged.values()].sort((left, right) => left.name.localeCompare(right.name, 'en'));
  if (brainrots.length < 100) throw new Error(`A extração encontrou apenas ${brainrots.length} Brainrots; o catálogo anterior foi preservado.`);
  return { source: wikiPageBase + 'Brainrots', syncedAt, brainrots };
}

async function readExistingJson(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJsonAtomically(filePath, value) {
  await mkdir(dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporaryPath, filePath);
}

export async function syncBrainrots({ root = projectRoot, now = () => new Date().toISOString() } = {}) {
  const catalogFile = resolve(root, 'public/brainrots.json');
  const statusFile = resolve(root, 'public/brainrots-sync-status.json');
  const existingCatalog = await readExistingJson(catalogFile, { brainrots: [], syncedAt: null });
  const attemptedAt = now();
  try {
    const index = await getBrainrotIndex();
    const titles = [...new Set(index.entries.map((entry) => index.images.get(normalizeCatalogText(entry.name))?.title ?? entry.name))];
    const pages = await getBrainrotPages(titles);
    const imageFallbacks = await getBrainrotImageFallbacks(pages, index.images);
    const catalog = buildBrainrotCatalog({ ...index, pages, imageFallbacks, syncedAt: attemptedAt });
    const missingIncome = catalog.brainrots.filter((entry) => entry.income === null).map(({ id, name }) => ({ id, name }));
    const missingIcons = catalog.brainrots.filter((entry) => !entry.imageUrl).map(({ id, name }) => ({ id, name }));
    const status = {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: attemptedAt,
      status: 'success',
      brainrotCount: catalog.brainrots.length,
      categoryCount: new Set(catalog.brainrots.flatMap((entry) => entry.categories)).size,
      missingIncomeCount: missingIncome.length,
      missingIncome,
      missingIconCount: missingIcons.length,
      missingIcons,
      error: null,
    };
    await writeJsonAtomically(catalogFile, catalog);
    await writeJsonAtomically(statusFile, status);
    return { catalog, status };
  } catch (error) {
    const oldEntries = Array.isArray(existingCatalog.brainrots) ? existingCatalog.brainrots : [];
    const status = {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: existingCatalog.syncedAt ?? null,
      status: 'error',
      brainrotCount: oldEntries.length,
      categoryCount: new Set(oldEntries.flatMap((entry) => entry.categories ?? [entry.category].filter(Boolean))).size,
      missingIncomeCount: null,
      missingIncome: [],
      missingIconCount: null,
      missingIcons: [],
      error: String(error?.message ?? 'Falha desconhecida ao sincronizar.').slice(0, 400),
    };
    await writeJsonAtomically(statusFile, status);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { catalog, status } = await syncBrainrots();
    console.log(`Catálogo sincronizado: ${status.brainrotCount} Brainrots em ${status.categoryCount} categorias.`);
    console.log(`Sem income na infobox: ${status.missingIncomeCount}.`);
    console.log(`Sem ícone na página: ${status.missingIconCount}.`);
    console.log(`Última sincronização: ${catalog.syncedAt}.`);
  } catch (error) {
    console.error(`Falha ao sincronizar Brainrots: ${error.message}`);
    process.exitCode = 1;
  }
}
