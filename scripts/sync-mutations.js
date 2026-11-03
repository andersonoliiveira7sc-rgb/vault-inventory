import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wikiApi = 'https://stealabrainrot.fandom.com/api.php';
const wikiPageBase = 'https://stealabrainrot.fandom.com/wiki/';
const requestHeaders = {
  Accept: 'application/json',
  'User-Agent': 'VaultInventoryMutationCatalog/1.0 (scheduled MediaWiki API sync)',
};

function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en-US').trim();
}

function wikiPageUrl(title) {
  return `${wikiPageBase}${title.split(' ').map(encodeURIComponent).join('_')}`;
}

function fileKey(filename) {
  return normalize(filename).replace(/[_\s]+/g, ' ');
}

function mutationSlug(name) {
  return normalize(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function rowsFromTable(table) {
  return table.split(/^\|-[ \t]*$/m).slice(1).map((row) => row.replace(/\r?\n\|\}[\s\S]*$/, '').trim()).filter(Boolean);
}

function parseMultiplier(row) {
  const firstCell = row.split(/\r?\n\|/, 1)[0];
  const match = firstCell.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const multiplier = Number(match[1]);
  return Number.isFinite(multiplier) ? { multiplier, multiplierRaw: `x${match[1]}` } : null;
}

export function parseMutationPage(wikitext) {
  const gallery = wikitext.match(/<gallery\b[^>]*>([\s\S]*?)<\/gallery>/i)?.[1];
  if (!gallery) throw new Error('A página Mutations não contém a galeria de ícones esperada.');

  const mutationsByFile = new Map();
  for (const line of gallery.split(/\r?\n/)) {
    const [rawFile, rawName] = line.split('|');
    const file = rawFile?.trim();
    const name = rawName?.trim();
    if (!file || !name || !/\.(?:png|jpe?g|gif|webp)$/i.test(file)) continue;
    mutationsByFile.set(fileKey(file), {
      name,
      iconFile: file,
      categories: [],
      multiplier: null,
      multiplierRaw: '',
    });
  }

  const tables = [...wikitext.matchAll(/\{\|[\s\S]*?\r?\n\|\}/g)];
  for (const tableMatch of tables) {
    const category = tableMatch[0].match(/===\s*'''([^']+)'''\s*===/)?.[1]?.trim() ?? '';
    if (!category) continue;

    for (const row of rowsFromTable(tableMatch[0])) {
      const iconFile = row.match(/\[\[\s*File\s*:\s*([^|\]]+)/i)?.[1]?.trim();
      if (!iconFile) continue;
      const key = fileKey(iconFile);
      const mutation = mutationsByFile.get(key);
      const nameFromRow = row.match(/\{\{\s*MutationText\s*\|\s*Mutation\s*=\s*([^|}\r\n]+)/i)?.[1]?.trim();
      const name = mutation?.name ?? nameFromRow;
      if (!name) continue;
      const parsedMultiplier = parseMultiplier(row);
      const entry = mutation ?? {
        name,
        iconFile,
        categories: [],
        multiplier: null,
        multiplierRaw: '',
      };
      if (!parsedMultiplier) throw new Error(`O multiplicador de ${name} não foi reconhecido na wiki.`);
      entry.multiplier = parsedMultiplier.multiplier;
      entry.multiplierRaw = parsedMultiplier.multiplierRaw;
      if (!entry.categories.includes(category)) entry.categories.push(category);
      mutationsByFile.set(key, entry);
    }
  }

  const mutations = [...mutationsByFile.values()];
  if (mutations.length < 10 || mutations.some((mutation) => !mutation.multiplier || !mutation.categories.length)) {
    const incomplete = mutations.filter((mutation) => !mutation.multiplier || !mutation.categories.length)
      .map((mutation) => `${mutation.name} (multiplier: ${mutation.multiplierRaw || 'missing'}; categories: ${mutation.categories.join(', ') || 'missing'})`);
    throw new Error(`A página Mutations expôs ${mutations.length} registros, mas faltam dados para: ${incomplete.join(', ')}.`);
  }
  return mutations.sort((left, right) => left.name.localeCompare(right.name, 'en'));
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

async function getMutationPage() {
  const payload = await requestWiki({ action: 'parse', page: 'Mutations', prop: 'wikitext', format: 'json' });
  const wikitext = payload.parse?.wikitext?.['*'];
  if (!payload.parse?.pageid || typeof wikitext !== 'string') {
    throw new Error('A wiki não retornou o texto da página Mutations.');
  }
  return { pageId: payload.parse.pageid, wikitext };
}

async function imageUrlsFor(files) {
  const urls = new Map();
  for (let start = 0; start < files.length; start += 40) {
    const payload = await requestWiki({
      action: 'query',
      titles: files.slice(start, start + 40).map((file) => `File:${file}`).join('|'),
      prop: 'imageinfo',
      iiprop: 'url',
      format: 'json',
    });
    for (const page of Object.values(payload.query?.pages ?? {})) {
      const filename = page.title?.replace(/^File:/i, '');
      const imageUrl = page.imageinfo?.[0]?.url;
      if (!filename || !imageUrl) continue;
      try {
        const parsed = new URL(imageUrl);
        if (parsed.protocol === 'https:' && parsed.hostname === 'static.wikia.nocookie.net') {
          urls.set(fileKey(filename), parsed.href);
        }
      } catch {
        continue;
      }
    }
  }
  return urls;
}

export function buildMutationCatalog({ entries, imageUrls, pageId, syncedAt = new Date().toISOString() }) {
  const mutations = entries.map((entry) => ({
    id: `mutation:${mutationSlug(entry.name)}`,
    name: entry.name,
    category: entry.categories.join(' / ') || 'Geral',
    categories: [...entry.categories],
    multiplier: entry.multiplier,
    multiplierRaw: entry.multiplierRaw,
    imageUrl: imageUrls.get(fileKey(entry.iconFile)) ?? '',
    iconFile: entry.iconFile,
    sourceUrl: wikiPageUrl('Mutations'),
    sourcePage: 'Mutations',
    sourcePageId: pageId,
    syncedAt,
  }));
  if (mutations.length < 10 || new Set(mutations.map((entry) => entry.id)).size !== mutations.length) {
    throw new Error('O catálogo de Mutations está incompleto ou contém identificadores duplicados.');
  }
  return { source: wikiPageUrl('Mutations'), syncedAt, mutations };
}

async function readJson(filePath, fallback) {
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

export async function syncMutationCatalog({
  root = projectRoot,
  fetchPage = getMutationPage,
  fetchImages = imageUrlsFor,
  now = () => new Date().toISOString(),
} = {}) {
  const catalogPath = resolve(root, 'public/mutations.json');
  const statusPath = resolve(root, 'public/mutations-sync-status.json');
  const existingCatalog = await readJson(catalogPath, { mutations: [], syncedAt: null });
  const attemptedAt = now();
  try {
    const { pageId, wikitext } = await fetchPage();
    const entries = parseMutationPage(wikitext);
    const imageUrls = await fetchImages(entries.map((entry) => entry.iconFile));
    const catalog = buildMutationCatalog({ entries, imageUrls, pageId, syncedAt: attemptedAt });
    const missingIcons = catalog.mutations.filter((mutation) => !mutation.imageUrl)
      .map(({ id, name, iconFile }) => ({ id, name, iconFile }));
    const status = {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: attemptedAt,
      status: 'success',
      mutationCount: catalog.mutations.length,
      categoryCount: new Set(catalog.mutations.flatMap((mutation) => mutation.categories)).size,
      missingIconCount: missingIcons.length,
      missingIcons,
      error: null,
    };
    await writeJsonAtomically(catalogPath, catalog);
    await writeJsonAtomically(statusPath, status);
    return { catalog, status };
  } catch (error) {
    const status = {
      lastAttemptAt: attemptedAt,
      lastSuccessAt: existingCatalog.syncedAt ?? null,
      status: 'error',
      mutationCount: Array.isArray(existingCatalog.mutations) ? existingCatalog.mutations.length : 0,
      categoryCount: new Set((existingCatalog.mutations ?? []).flatMap((mutation) => mutation.categories ?? [])).size,
      missingIconCount: null,
      missingIcons: [],
      error: String(error?.message ?? 'Falha desconhecida ao sincronizar.').slice(0, 400),
    };
    await writeJsonAtomically(statusPath, status);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { catalog, status } = await syncMutationCatalog();
    console.log(`Catálogo sincronizado: ${status.mutationCount} mutações em ${status.categoryCount} categorias.`);
    console.log(`Ícones sem arquivo disponível: ${status.missingIconCount}.`);
    console.log(`Última sincronização: ${catalog.syncedAt}.`);
  } catch (error) {
    console.error(`Falha ao sincronizar as mutações: ${error.message}`);
    process.exitCode = 1;
  }
}
