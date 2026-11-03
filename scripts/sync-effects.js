import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = resolve(projectRoot, 'public/effects.json');
const statusPath = resolve(projectRoot, 'public/effects-sync-status.json');
const wikiApi = 'https://stealabrainrot.fandom.com/api.php';
const wikiPageBase = 'https://stealabrainrot.fandom.com/wiki/';
const requestHeaders = {
  Accept: 'application/json',
  'User-Agent': 'VaultInventoryEffectsCatalog/1.0 (scheduled MediaWiki API sync)',
};

function parseText(page) {
  const wikitext = page?.parse?.wikitext;
  return typeof wikitext === 'string' ? wikitext : wikitext?.['*'] ?? '';
}

function safeDecodeLuaString(value) {
  return String(value ?? '')
    .replace(/\\([\\"'nrt])/g, (_, escaped) => {
      const map = {
        '\\': '\\',
        '"': '"',
        "'": "'",
        n: '\n',
        r: '\r',
        t: '\t',
      };
      return map[escaped] ?? escaped;
    })
    .replace(/\\u\{?([0-9a-fA-F]{1,6})\}?/g, (_, codePointHex) => {
      const codePoint = Number.parseInt(codePointHex, 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : '';
    })
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, codePointHex) => {
      const codePoint = Number.parseInt(codePointHex, 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : '';
    });
}

function luaKey(rawKey) {
  const quoted = rawKey.match(/^\[(["'])([\s\S]*)\1\]$/);
  return quoted ? safeDecodeLuaString(quoted[2]) : rawKey;
}

export function parseTraitModule(wikitext) {
  const traits = new Map();
  const entryPattern = /^\s*(\[["'][^\r\n]+?["']\]|[A-Za-z0-9_]+)\s*=\s*\{([^}\r\n]*)\}\s*[,;]?\s*$/gm;
  for (const match of wikitext.matchAll(entryPattern)) {
    const key = luaKey(match[1].trim());
    const file = match[2].match(/\bfile\s*=\s*"((?:\\.|[^"])*)"/)?.[1];
    const name = match[2].match(/\blabel\s*=\s*"((?:\\.|[^"])*)"/)?.[1];
    const rawMultiplier = match[2].match(/\bmult\s*=\s*"((?:\\.|[^"])*)"/)?.[1];
    if (!key || !file || !name) continue;
    const multiplier = Number.parseFloat(safeDecodeLuaString(rawMultiplier ?? '1'));
    traits.set(key.toLocaleLowerCase('en-US'), {
      id: `trait:${key}`,
      key,
      name: safeDecodeLuaString(name),
      file: safeDecodeLuaString(file),
      multiplier: Number.isFinite(multiplier) ? multiplier : 1,
      multiplierRaw: `x${Number.isFinite(multiplier) ? multiplier : 1}`,
    });
  }
  return traits;
}

function transclusionTabs(wikitext) {
  const tabber = wikitext.match(/<tabber>([\s\S]*?)<\/tabber>/i)?.[1] ?? wikitext;
  return tabber.split(/\|-\|/g).flatMap((section) => {
    const page = section.match(/\{\{\s*:\s*(Traits\/[^}|]+?)\s*\}\}/i)?.[1]?.trim();
    if (!page) return [];
    const name = section.match(/^\s*([^=\r\n]+?)\s*=\s*(?=\r?\n)/)?.[1]?.trim();
    if (!name) throw new Error(`A aba vinculada a ${page} não tem nome.`);
    return [{ page, name }];
  });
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
    if (end < 0) throw new Error(`Template ${templateName} não foi fechado corretamente.`);
    blocks.push(wikitext.slice(start, end));
    searchFrom = end;
  }
  return blocks;
}

function traitKeyFromRow(row) {
  return row.match(/^\s*\|\s*trait\s*=\s*([^\r\n|]+)/im)?.[1]?.trim() ?? '';
}

function rowsForCategory(pageText, page, mainCategory) {
  const tabber = pageText.match(/<tabber>([\s\S]*?)<\/tabber>/i)?.[1];
  if (!tabber) {
    return balancedTemplateBlocks(pageText, 'TraitsRow').map((row) => ({
      key: traitKeyFromRow(row),
      category: mainCategory,
    })).filter((row) => row.key);
  }

  return tabber.split(/\|-\|/g).flatMap((section) => {
    const season = section.match(/^\s*([^=\r\n]+?)\s*=\s*(?=\r?\n)/)?.[1]?.trim();
    if (!season) return [];
    return balancedTemplateBlocks(section, 'TraitsRow').map((row) => ({
      key: traitKeyFromRow(row),
      category: `${mainCategory} / ${season}`,
    })).filter((row) => row.key);
  });
}

async function requestWiki(params) {
  const url = new URL(wikiApi);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers: requestHeaders, signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`A API da wiki respondeu HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload.error) throw new Error(`A API da wiki retornou ${payload.error.code ?? 'um erro'}.`);
  return payload;
}

async function getParsedPage(page) {
  const payload = await requestWiki({ action: 'parse', page, prop: 'wikitext', format: 'json' });
  const text = parseText(payload);
  if (!payload.parse?.pageid || !text) throw new Error(`A página ${page} está ausente ou vazia na wiki.`);
  return text;
}

function sourceUrl(page) {
  return wikiPageBase + page.split('/').map(encodeURIComponent).join('/');
}

function imageFileKey(filename) {
  return String(filename ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US');
}

async function imageUrlsFor(files) {
  const urls = new Map();
  for (let start = 0; start < files.length; start += 40) {
    const batch = files.slice(start, start + 40);
    const payload = await requestWiki({
      action: 'query',
      titles: batch.map((file) => `File:${file}`).join('|'),
      prop: 'imageinfo',
      iiprop: 'url',
      format: 'json',
    });
    for (const page of Object.values(payload.query?.pages ?? {})) {
      const file = page.title?.replace(/^File:/i, '');
      const imageUrl = page.imageinfo?.[0]?.url ?? null;
      let validUrl = null;
      if (imageUrl) {
        try {
          const parsedUrl = new URL(imageUrl);
          if (parsedUrl.protocol === 'https:' && parsedUrl.hostname === 'static.wikia.nocookie.net') validUrl = parsedUrl.href;
        } catch {
          validUrl = null;
        }
      }
      if (file) urls.set(imageFileKey(file), validUrl);
    }
  }
  return urls;
}

export function buildEffectCatalog({ rootWikitext, moduleWikitext, categoryWikitexts, imageUrls, syncedAt = new Date().toISOString() }) {
  const tabs = transclusionTabs(rootWikitext);
  if (tabs.length < 4) throw new Error(`A wiki expôs apenas ${tabs.length} categorias; o catálogo anterior foi preservado.`);

  const traits = parseTraitModule(moduleWikitext);
  if (traits.size < 20) throw new Error(`O módulo de traits expôs apenas ${traits.size} efeitos; o catálogo anterior foi preservado.`);

  const merged = new Map();
  for (const tab of tabs) {
    const pageText = categoryWikitexts.get(tab.page);
    if (!pageText) throw new Error(`Não foi possível carregar a categoria ${tab.name}.`);
    const rows = rowsForCategory(pageText, tab.page, tab.name);
    if (!rows.length) throw new Error(`A categoria ${tab.name} não contém efeitos reconhecíveis.`);
    for (const row of rows) {
      const trait = traits.get(row.key.toLocaleLowerCase('en-US'));
      if (!trait) throw new Error(`O identificador ${row.key} de ${tab.name} não tem nome oficial no módulo da wiki.`);
      const id = trait.id;
      const existing = merged.get(id);
      if (existing) {
        if (!existing.categories.includes(row.category)) existing.categories.push(row.category);
        if (!existing.sourcePages.includes(tab.page)) existing.sourcePages.push(tab.page);
        continue;
      }
      const entry = {
        id,
        name: trait.name,
        wikiKey: trait.key,
        iconFile: trait.file,
        multiplier: trait.multiplier,
        multiplierRaw: trait.multiplierRaw,
        iconUrl: imageUrls.get(imageFileKey(trait.file)) ?? null,
        categories: [row.category],
        sourcePage: tab.page,
        sourcePages: [tab.page],
        sourceUrl: sourceUrl(tab.page),
        sourceIconUrl: sourceUrl(`File:${trait.file}`),
      };
      merged.set(id, entry);
    }
  }

  const effects = [...merged.values()].sort((left, right) => left.name.localeCompare(right.name, 'en'));
  if (effects.length < 50) throw new Error(`A extração encontrou apenas ${effects.length} efeitos; o catálogo anterior foi preservado.`);
  return { source: wikiPageBase + 'Traits', syncedAt, effects };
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

export async function syncCatalog({ root = projectRoot, fetchPage = getParsedPage, fetchImages = imageUrlsFor, now = () => new Date().toISOString() } = {}) {
  const catalogFile = resolve(root, 'public/effects.json');
  const statusFile = resolve(root, 'public/effects-sync-status.json');
  const existingCatalog = await readExistingJson(catalogFile, { effects: [], syncedAt: null });
  const attemptedAt = now();
  try {
    const rootWikitext = await fetchPage('Traits');
    const tabs = transclusionTabs(rootWikitext);
    const moduleWikitext = await fetchPage('Module:Trait');
    const categoryEntries = await Promise.all(tabs.map(async (tab) => [tab.page, await fetchPage(tab.page)]));
    const categoryWikitexts = new Map(categoryEntries);
    const moduleTraits = parseTraitModule(moduleWikitext);
    const files = [...new Set([...categoryWikitexts.values()].flatMap((text) => balancedTemplateBlocks(text, 'TraitsRow').map(traitKeyFromRow).filter(Boolean).map((key) => moduleTraits.get(key.toLocaleLowerCase('en-US'))?.file).filter(Boolean)))];
    const imageUrls = await fetchImages(files);
    const catalog = buildEffectCatalog({ rootWikitext, moduleWikitext, categoryWikitexts, imageUrls, syncedAt: attemptedAt });
    const missingIcons = catalog.effects.filter((effect) => !effect.iconUrl).map(({ id, name, iconFile }) => ({ id, name, iconFile }));
    const status = {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: catalog.syncedAt,
      status: 'success',
      effectCount: catalog.effects.length,
      categoryCount: new Set(catalog.effects.flatMap((effect) => effect.categories)).size,
      missingIconCount: missingIcons.length,
      missingIcons,
      error: null,
    };
    await writeJsonAtomically(catalogFile, catalog);
    await writeJsonAtomically(statusFile, status);
    return { catalog, status };
  } catch (error) {
    const status = {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: existingCatalog.syncedAt ?? null,
      status: 'error',
      effectCount: Array.isArray(existingCatalog.effects) ? existingCatalog.effects.length : 0,
      categoryCount: new Set((existingCatalog.effects ?? []).flatMap((effect) => effect.categories ?? [])).size,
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
    const { catalog, status } = await syncCatalog();
    console.log(`Catálogo sincronizado: ${status.effectCount} efeitos em ${status.categoryCount} categorias.`);
    console.log(`Ícones sem arquivo disponível: ${status.missingIconCount}.`);
    console.log(`Última sincronização: ${catalog.syncedAt}.`);
  } catch (error) {
    console.error(`Falha ao sincronizar os efeitos: ${error.message}`);
    process.exitCode = 1;
  }
}
