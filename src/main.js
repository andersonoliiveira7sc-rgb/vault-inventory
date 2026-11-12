import readXlsxFile from 'read-excel-file/browser';
import { createClient } from '@supabase/supabase-js';
import { baseIncomeForTarget, buildBrainrotCatalog, buildMutationCatalog, calculateItemIncome, formatCompactIncome, formatIncomeValue, normalizeCatalogText, parseIncomeValue } from './brainrot-catalog.js';
import { effectsForItem, normalizeEffectSnapshots, parseEffectSelection } from './effects.js';
import { buildRegistrationTimeMap, earliestRegistrationTimestamp, registrationTimestamp, sortByRegistration } from './registration-order.js';
import './style.css';
import './brainrot-picker.css';
import './inventory-enhancements.css';

const STORAGE_KEY = 'vault-inventory-v1';
const LOCAL_INVENTORY_OWNER_KEY = 'vault-inventory-cloud-owner-v1';
const rebirthOptions = Array.from({ length: 10 }, (_, index) => {
  const rebirth = index + 10;
  return { value: rebirth, label: `✅ CONTA REBIRTH/RENASCIMENTO ${rebirth} [SEM SKINS]` };
});
const publicationOptions = [
  { value: 'ggmax', emoji: '🔵', label: 'Publicada no GGMAX' },
  { value: 'eldorado', emoji: '🟡', label: 'Publicada na Eldorado' },
  { value: 'both', emoji: '⚪', label: 'Publicada em ambas as plataformas' },
];
const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  box: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 8 9 5 9-5"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/>',
  spark: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3Z"/><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z"/>',
  game: '<path d="M6 11h4m-2-2v4m7-1h.01M18 10h.01"/><path d="M6 7h12a4 4 0 0 1 3.8 5.3l-1.2 4A2.5 2.5 0 0 1 16.2 18L14 16H10l-2.2 2a2.5 2.5 0 0 1-4.4-1.7l-1.2-4A4 4 0 0 1 6 7Z"/>',
};

const icon = (name, className = '') => `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const sampleData = {
  accounts: [],
  accountCategories: [],
  accountCategoryOrder: [],
  rebirthAccountCategories: [],
  rebirthItemsAccountOrder: [],
  items: [],
  itemAccounts: [],
  customEmojiOptions: [],
  rebirthAccountNotesClearedV1: false,
  history: [],
  profitPanels: Array.from({ length: 2 }, () => ({
    title: 'Título editável',
    rows: Array.from({ length: 10 }, (_, index) => ({ rebirth: index + 10, dollar: '', real: '', fee: '' })),
  })),
  usdBrlRate: null,
  usdBrlTimestamp: '',
  usdBrlProvider: '',
};

function loadData() {
  const stored = localStorage.getItem(STORAGE_KEY);
  try {
    const parsed = stored ? JSON.parse(stored) : structuredClone(sampleData);
    if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.items) || !Array.isArray(parsed.history)) {
      throw new Error('O formato salvo não é válido.');
    }
    parsed.accountCategories = Array.isArray(parsed.accountCategories)
      ? [...new Set(parsed.accountCategories.filter((category) => typeof category === 'string').map((category) => category.trim()).filter((category) => category && !isRebirthItemsCategory(category)))]
      : [];
    parsed.accountCategoryOrder = Array.isArray(parsed.accountCategoryOrder)
      ? [...new Set(parsed.accountCategoryOrder.filter((category) => typeof category === 'string' && parsed.accountCategories.includes(category)))]
      : [];
    parsed.accountCategoryOrder.push(...parsed.accountCategories.filter((category) => !parsed.accountCategoryOrder.includes(category)));
    parsed.rebirthAccountCategories = Array.isArray(parsed.rebirthAccountCategories)
      ? [...new Set(parsed.rebirthAccountCategories.filter((category) => typeof category === 'string' && parsed.accountCategories.includes(category)))]
      : [];
    parsed.rebirthItemsAccountOrder = Array.isArray(parsed.rebirthItemsAccountOrder)
      ? [...new Set(parsed.rebirthItemsAccountOrder.filter((id) => typeof id === 'string' && parsed.accounts.some((account) => account.id === id && isRebirthItemsAccount(account))))]
      : [];
    parsed.customEmojiOptions = Array.isArray(parsed.customEmojiOptions)
      ? parsed.customEmojiOptions.filter((option) => option && typeof option.emoji === 'string' && typeof option.name === 'string').map((option) => ({ emoji: option.emoji, name: option.name.trim() })).filter((option) => option.emoji && option.name)
      : [];
    parsed.rebirthAccountNotesClearedV1 = parsed.rebirthAccountNotesClearedV1 === true;
    parsed.profitPanels = Array.from({ length: 2 }, (_, panelIndex) => {
      const savedPanel = parsed.profitPanels?.[panelIndex] ?? sampleData.profitPanels[panelIndex];
      return {
        title: typeof savedPanel.title === 'string' ? savedPanel.title : 'Título editável',
        rows: Array.from({ length: 10 }, (_, rowIndex) => {
          const savedRow = savedPanel.rows?.[rowIndex] ?? {};
          return { rebirth: savedRow.rebirth ?? rowIndex + 10, dollar: String(savedRow.dollar ?? ''), real: String(savedRow.real ?? ''), fee: String(savedRow.fee ?? '') };
        }),
      };
    });
    parsed.usdBrlRate = Number.isFinite(Number(parsed.usdBrlRate)) && Number(parsed.usdBrlRate) > 0 ? Number(parsed.usdBrlRate) : null;
    parsed.usdBrlTimestamp = typeof parsed.usdBrlTimestamp === 'string' ? parsed.usdBrlTimestamp : '';
    parsed.usdBrlProvider = parsed.usdBrlProvider === 'wise' ? 'wise' : '';
    if (!parsed.usdBrlProvider) {
      parsed.usdBrlRate = null;
      parsed.usdBrlTimestamp = '';
    }
    parsed.itemAccounts = Array.isArray(parsed.itemAccounts)
      ? parsed.itemAccounts.filter((account) => account && typeof account === 'object').map((account) => ({
        ...account,
        id: account.id ?? makeId(),
        nick: String(account.nick ?? account.name ?? ''),
        password: String(account.password ?? ''),
        email: String(account.email ?? ''),
        note: String(account.note ?? ''),
        customCategory: String(account.customCategory ?? ''),
        categoryRebirth: Number.isInteger(Number(account.categoryRebirth)) ? Number(account.categoryRebirth) : null,
      }))
      : [];
    parsed.accounts = parsed.accounts.map((account) => {
      const rebirth = Number(account.categoryRebirth ?? account.rebirth);
      const nick = account.nick ?? account.name ?? '';
      const rebirthItemsAccount = Boolean(account.rebirthItemsAccount || isRebirthItemsCategory(account.customCategory));
      return {
        ...account,
        name: nick,
        nick,
        email: account.email ?? '',
        password: account.password ?? '',
        categoryRebirth: Number.isInteger(rebirth) && rebirth >= 10 && rebirth <= 19 ? rebirth : null,
        rebirth: Number.isFinite(rebirth) ? rebirth : 0,
        note: account.note ?? '',
        customCategory: rebirthItemsAccount ? '' : typeof account.customCategory === 'string' ? account.customCategory : '',
        rebirthItemsAccount,
      };
    });
    return parsed;
  } catch (error) {
    console.error('Não foi possível carregar os dados salvos.', error);
    return structuredClone(sampleData);
  }
}

let data = loadData();
let cachedRegistrationHistory = null;
let cachedRegistrationTimes = new Map();
function registrationTimes() {
  if (cachedRegistrationHistory !== data.history) {
    cachedRegistrationHistory = data.history;
    cachedRegistrationTimes = buildRegistrationTimeMap([...data.accounts, ...data.items, ...data.itemAccounts], data.history);
  }
  return cachedRegistrationTimes;
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = supabaseUrl && supabasePublishableKey ? createClient(supabaseUrl, supabasePublishableKey) : null;
let page = 'dashboard';
let searchTerm = '';
let modal = null;
let toastTimer;
let selectedRebirth = null;
let selectedAccountCategory = null;
let accountCategoryInputOpen = false;
let rebirthVerificationFilter = 'all';
const revealedPasswords = new Set();
const expandedItemAccounts = new Set();
let itemAccountGroups = new Map();
let effectCatalog = [];
let effectCatalogSyncStatus = null;
let effectCatalogLoading = true;
let effectCatalogLoadError = '';
let brainrotCatalog = [];
let brainrotCatalogSyncStatus = null;
let brainrotCatalogLoadError = '';
let mutationCatalog = [];
let mutationCatalogSyncStatus = null;
let mutationCatalogLoadError = '';
let currentUser = null;
let cloudReady = false;
let authMessage = '';
let syncTimer = null;
let cloudSyncPromise = null;
let cloudSyncRequested = false;
let activationTask = null;
let inventoryChannel = null;

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  if (!currentUser || !cloudReady || !supabase) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncCloudData, 300);
}

function hasInventoryData(inventory = data) {
  const hasRecords = inventory.accounts?.length || inventory.items?.length || inventory.history?.length || inventory.itemAccounts?.length || inventory.accountCategories?.length || inventory.customEmojiOptions?.length;
  const hasProfitEdits = inventory.profitPanels?.some((panel, panelIndex) => panel.title !== sampleData.profitPanels[panelIndex]?.title || panel.rows?.some((row) => row.dollar || row.real || row.fee));
  return Boolean(hasRecords || hasProfitEdits);
}

function syncCloudData() {
  if (!currentUser || !cloudReady || !supabase) return Promise.resolve();
  cloudSyncRequested = true;
  if (cloudSyncPromise) return cloudSyncPromise;

  cloudSyncPromise = (async () => {
    while (cloudSyncRequested && currentUser && cloudReady && supabase) {
      cloudSyncRequested = false;
      const { error } = await supabase.from('user_inventory').upsert({
        user_id: currentUser.id,
        payload: structuredClone(data),
        updated_at: new Date().toISOString(),
      });
      if (error) {
        console.error('Falha ao sincronizar o inventário.', error);
        showToast('Não foi possível sincronizar. Confira sua conexão e tente novamente.', true);
        break;
      }
    }
  })().finally(() => {
    cloudSyncPromise = null;
    if (cloudSyncRequested && currentUser && cloudReady) void syncCloudData();
  });
  return cloudSyncPromise;
}

function subscribeToInventory(userId) {
  if (!supabase) return;
  if (inventoryChannel) supabase.removeChannel(inventoryChannel);
  inventoryChannel = supabase.channel(`inventory-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_inventory', filter: `user_id=eq.${userId}` }, (event) => {
      if (!cloudReady || modal || !event.new?.payload) return;
      if (syncTimer || cloudSyncPromise || cloudSyncRequested) return;
      const incoming = JSON.stringify(event.new.payload);
      if (incoming === JSON.stringify(data)) return;
      localStorage.setItem(STORAGE_KEY, incoming);
      data = loadData();
      render();
    })
    .subscribe();
}

function renderAuthPage(isLoading = false) {
  const configured = Boolean(supabase);
  const title = isLoading ? 'Carregando inventário' : 'Entrar no Estoque Brainrots';
  const setupMessage = !configured
    ? 'A conexão com o Supabase ainda não está configurada. Adicione VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY às variáveis do projeto.'
    : authMessage;
  document.querySelector('#app').innerHTML = `<main class="auth-screen"><section class="auth-card"><div class="eyebrow"><span class="live-dot"></span> ESTOQUE BRAINROTS</div><h1>${title}</h1>${isLoading ? '<p>Buscando inventário na nuvem...</p>' : `<p>Acesse seu inventário pessoal.</p>${setupMessage ? `<div class="auth-message" role="alert">${escapeHtml(setupMessage)}</div>` : ''}${configured ? `<form id="auth-form"><label>E-mail<input name="email" type="email" autocomplete="username" required placeholder="voce@exemplo.com"></label><label>Senha<input name="password" type="password" autocomplete="current-password" required placeholder="Sua senha"></label><button class="button button-primary" type="submit">Entrar</button></form>` : ''}`}<small>Somente o usuário autorizado pode acessar este inventário.</small></section></main>`;
}

async function activateSession(session) {
  if (!session) {
    currentUser = null;
    cloudReady = false;
    activationTask = null;
    authMessage = '';
    renderAuthPage();
    return;
  }
  if (currentUser?.id === session.user.id && (cloudReady || activationTask)) return activationTask;
  currentUser = session.user;
  cloudReady = false;
  renderAuthPage(true);
  activationTask = (async () => {
    const localSnapshot = localStorage.getItem(STORAGE_KEY);
    const { data: savedInventory, error } = await supabase
      .from('user_inventory')
      .select('payload')
      .eq('user_id', currentUser.id)
      .maybeSingle();
    if (error) {
      console.error('Não foi possível carregar o inventário da nuvem.', error);
      authMessage = error.code === '42P01' || error.code === 'PGRST205'
        ? 'A tabela do inventário ainda não foi criada. Execute o arquivo supabase/schema.sql no SQL Editor do Supabase e tente entrar novamente.'
        : 'Não foi possível acessar o banco. Confira a configuração e tente novamente.';
      currentUser = null;
      renderAuthPage();
      return;
    }
    const localOwner = localStorage.getItem(LOCAL_INVENTORY_OWNER_KEY);
    const localCanMigrate = Boolean(localSnapshot && hasInventoryData() && (!localOwner || localOwner === currentUser.id));
    if (savedInventory?.payload && !(localCanMigrate && !hasInventoryData(savedInventory.payload))) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedInventory.payload));
      localStorage.setItem(LOCAL_INVENTORY_OWNER_KEY, currentUser.id);
      data = loadData();
    } else if (localCanMigrate) {
      const { error: migrationError } = await supabase.from('user_inventory').upsert({
        user_id: currentUser.id,
        payload: data,
        updated_at: new Date().toISOString(),
      });
      if (migrationError) {
        console.error('Não foi possível migrar os dados deste navegador.', migrationError);
        authMessage = 'Não foi possível copiar os dados deste navegador para a nuvem. Tente novamente.';
        currentUser = null;
        renderAuthPage();
        return;
      }
      localStorage.setItem(LOCAL_INVENTORY_OWNER_KEY, currentUser.id);
    } else if (!localSnapshot || !hasInventoryData()) {
      localStorage.setItem(LOCAL_INVENTORY_OWNER_KEY, currentUser.id);
    } else {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(LOCAL_INVENTORY_OWNER_KEY, currentUser.id);
      data = loadData();
    }
    cloudReady = true;
    if (!data.rebirthAccountNotesClearedV1) {
      data.accounts = data.accounts.map((account) => isRebirthItemsAccount(account) && account.note ? { ...account, note: '' } : account);
      data.rebirthAccountNotesClearedV1 = true;
      persist();
    }
    authMessage = '';
    render();
    subscribeToInventory(currentUser.id);
    refreshUsdBrlRate();
  })();
  await activationTask;
  activationTask = null;
}

async function initializeCloudApp() {
  if (!supabase) {
    renderAuthPage();
    return;
  }
  supabase.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => activateSession(session), 0);
  });
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) {
    authMessage = 'Não foi possível verificar sua sessão. Atualize a página e tente novamente.';
    renderAuthPage();
    return;
  }
  await activateSession(session);
}

function accountCategories() {
  return data.accountCategories;
}

function accountTypeOptions(selectedType = '') {
  return `<option value="" disabled ${selectedType ? '' : 'selected'}>Selecione uma op&ccedil;&atilde;o</option>${rebirthOptions.map((option) => `<option value="rebirth:${option.value}" ${selectedType === `rebirth:${option.value}` ? 'selected' : ''}>${option.label}</option>`).join('')}${accountCategories().map((category) => `<option value="custom:${escapeHtml(category)}" ${selectedType === `custom:${category}` ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('')}`;
}

function accountCategoryPage(category) {
  return data.rebirthAccountCategories?.includes(category) ? 'accounts' : 'accounts-items';
}

function orderedAccountCategories(categories = accountCategories()) {
  const order = new Map((data.accountCategoryOrder ?? []).map((category, index) => [category, index]));
  return [...categories].sort((left, right) => (order.get(left) ?? Number.MAX_SAFE_INTEGER) - (order.get(right) ?? Number.MAX_SAFE_INTEGER));
}

function moveAccountCategory(category, direction) {
  const categories = orderedAccountCategories(accountCategories().filter((entry) => !isRebirthItemsCategory(entry) && accountCategoryPage(entry) === page));
  const index = categories.indexOf(category);
  const targetIndex = index + direction;
  if (index < 0 || targetIndex < 0 || targetIndex >= categories.length) return false;
  [categories[index], categories[targetIndex]] = [categories[targetIndex], categories[index]];
  const movedCategories = new Set(categories);
  let nextCategoryIndex = 0;
  data.accountCategoryOrder = orderedAccountCategories().map((entry) => movedCategories.has(entry) ? categories[nextCategoryIndex++] : entry);
  return true;
}

function orderedRebirthItemsAccounts(accounts = data.accounts.filter(isRebirthItemsAccount)) {
  const order = new Map((data.rebirthItemsAccountOrder ?? []).map((id, index) => [id, index]));
  return [...accounts].sort((left, right) => {
    const leftOrder = order.get(left.id) ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = order.get(right.id) ?? Number.MAX_SAFE_INTEGER;
    return leftOrder - rightOrder || data.accounts.indexOf(left) - data.accounts.indexOf(right);
  });
}

function moveRebirthItemsAccount(accountId, direction, visibleAccounts) {
  const accounts = orderedRebirthItemsAccounts();
  const visibleAccountIds = visibleAccounts.map((account) => account.id);
  const visibleIndex = visibleAccountIds.indexOf(accountId);
  const targetVisibleIndex = visibleIndex + direction;
  if (visibleIndex < 0 || targetVisibleIndex < 0 || targetVisibleIndex >= visibleAccountIds.length) return false;

  const order = accounts.map((account) => account.id);
  const currentIndex = order.indexOf(accountId);
  const targetIndex = order.indexOf(visibleAccountIds[targetVisibleIndex]);
  if (currentIndex < 0 || targetIndex < 0) return false;
  [order[currentIndex], order[targetIndex]] = [order[targetIndex], order[currentIndex]];
  data.rebirthItemsAccountOrder = order;
  return true;
}

function accountFor(item) {
  return data.accounts.find((account) => account.id === item.accountId);
}

function itemAccountNick(item) {
  const account = accountFor(item);
  return item.accountNick ?? item.nick ?? account?.nick ?? account?.name ?? 'Conta sem nick';
}

function itemAccountPassword(item) {
  const account = accountFor(item);
  return item.accountPassword ?? item.password ?? account?.password ?? '';
}

function itemAccountEmail(item) {
  const account = accountFor(item);
  return item.accountEmail ?? item.email ?? account?.email ?? '';
}

function itemAccountNote(item) {
  const account = accountFor(item);
  return item.accountNote ?? item.note ?? account?.note ?? '';
}

function itemAccountCustomCategory(item) {
  const account = accountFor(item);
  const itemAccount = data.itemAccounts.find((entry) => entry.id === item.itemAccountId);
  return item.customCategory ?? itemAccount?.customCategory ?? account?.customCategory ?? '';
}

function itemAccountRebirth(item) {
  const account = accountFor(item);
  const itemAccount = data.itemAccounts.find((entry) => entry.id === item.itemAccountId);
  const rebirth = Number(item.categoryRebirth ?? item.rebirth ?? itemAccount?.categoryRebirth ?? account?.categoryRebirth);
  return Number.isInteger(rebirth) && rebirth >= 10 && rebirth <= 19 ? rebirth : '';
}

function itemAccountGroupKey(item) {
  const savedAccount = data.itemAccounts.find((account) => account.id === item.itemAccountId);
  const source = savedAccount ?? item;
  return JSON.stringify([
    itemAccountNick(source).trim().toLocaleLowerCase('pt-BR'),
    itemAccountPassword(source),
    itemAccountRebirth(source),
    itemAccountCustomCategory(source),
  ]);
}

function itemAccountCreatedAt(groupKey, account = null, additionalItem = null) {
  const items = data.items.filter((item) => itemAccountGroupKey(item) === groupKey);
  if (additionalItem && !items.some((item) => item.id === additionalItem.id)) items.push(additionalItem);
  const timestamps = [
    earliestRegistrationTimestamp(items, registrationTimes()),
    account ? registrationTimestamp(account, registrationTimes()) : null,
  ].filter((timestamp) => timestamp !== null);
  return timestamps.length ? Math.min(...timestamps) : Date.now();
}

function itemSpaceCapacity(rebirth) {
  const value = Number(rebirth);
  return Number.isInteger(value) && value >= 10 && value <= 19 ? value + 9 : 0;
}

function normalizedSearch(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}

function selectedEffectsFromValue(value = '') {
  return parseEffectSelection(value, effectCatalog);
}

function safeEffectIconUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'static.wikia.nocookie.net' ? url.href : '';
  } catch {
    return '';
  }
}

function brainrotPreviewImageUrl(brainrot) {
  const imageUrl = safeEffectIconUrl(brainrot?.imageUrl);
  if (!imageUrl) return '';
  const url = new URL(imageUrl);
  url.pathname = url.pathname.replace(/\/revision\/latest\/scale-to-(?:width|height)-down\/\d+/i, '/revision/latest');
  url.searchParams.set('format', 'png');
  return url.href;
}

function effectImageMarkup(effect, className = '') {
  const iconUrl = safeEffectIconUrl(effect.iconUrl);
  const isModifierSuggestionIcon = className === 'modifier-search-icon';
  const slotStyle = isModifierSuggestionIcon
    ? ' style="box-sizing:border-box;flex:0 0 32px;width:32px;height:32px;max-width:32px;max-height:32px"'
    : '';
  const imageStyle = isModifierSuggestionIcon
    ? ' style="display:block;box-sizing:border-box;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain"'
    : '';
  const image = iconUrl
    ? `<img class="effect-icon-image" src="${escapeHtml(iconUrl)}" alt="" loading="lazy" decoding="async"${imageStyle}><span class="effect-icon-unavailable" hidden aria-label="Ícone indisponível">?</span>`
    : '<span class="effect-icon-unavailable" aria-label="Ícone indisponível">?</span>';
  return `<span class="effect-image-slot ${className}"${slotStyle} title="${escapeHtml(effect.iconUrl ? effect.name : `${effect.name} — ícone indisponível`)}">${image}</span>`;
}

function selectedModifiers(effects, mutations, order = []) {
  const entries = [
    ...mutations.map((entry) => ({ type: 'mutation', entry })),
    ...effects.map((entry) => ({ type: 'effect', entry })),
  ];
  const byKey = new Map(entries.map((modifier) => [`${modifier.type}:${modifier.entry.id}`, modifier]));
  const orderRank = new Map();
  for (const [index, modifier] of (Array.isArray(order) ? order : []).entries()) {
    const key = `${modifier?.type}:${modifier?.id}`;
    if (byKey.has(key) && !orderRank.has(key)) orderRank.set(key, index);
  }
  return entries
    .sort((left, right) => {
      if (left.type !== right.type) return left.type === 'mutation' ? -1 : 1;
      const leftRank = orderRank.get(`${left.type}:${left.entry.id}`) ?? Number.MAX_SAFE_INTEGER;
      const rightRank = orderRank.get(`${right.type}:${right.entry.id}`) ?? Number.MAX_SAFE_INTEGER;
      return leftRank - rightRank;
    });
}

function modifierMultiplier(modifier) {
  const value = Number(modifier.entry.multiplier ?? modifier.entry.value ?? 1);
  return Number.isFinite(value) ? value : 1;
}

function renderModifierIcons(modifiers, size = 'large', interactive = true) {
  return modifiers.map(({ type, entry }) => {
    const image = type === 'mutation' ? mutationImageMarkup(entry) : effectImageMarkup(entry, 'effect-icon-small');
    const multiplier = modifierMultiplier({ entry });
    const label = `${type === 'mutation' ? 'MUTAÇÃO' : 'EFEITO'}: ${entry.name} · X${multiplier}`;
    return interactive
      ? `<button type="button" class="modifier-icon modifier-icon-${size}" data-remove-modifier-type="${type}" data-remove-modifier-id="${escapeHtml(entry.id)}" title="${escapeHtml(label)}" aria-label="REMOVER ${escapeHtml(label)}">${image}<span class="modifier-icon-remove" aria-hidden="true">×</span></button>`
      : `<span class="modifier-icon-display modifier-icon-${size}" title="${escapeHtml(label)}">${image}</span>`;
  }).join('');
}

function renderModifierPreview(brainrot, brainrotName, baseIncome, effects, mutations, order) {
  const modifiers = selectedModifiers(effects, mutations, order);
  const totalIncome = calculateItemIncome({ brainrotIncome: baseIncome, effects, mutations });
  const income = `<span class="brainrot-preview-income-wrap">[<button type="button" class="brainrot-preview-income" data-edit-preview-income aria-label="Editar income calculado" title="Clique para editar o income calculado">${totalIncome ? formatCompactIncome(totalIncome) : 'editar'}</button>]</span>`;
  const imageUrl = brainrotPreviewImageUrl(brainrot);
  return `<aside class="item-preview" data-item-preview aria-label="PRÉVIA DO BRAINROT">
    <div class="modifier-selected" aria-label="MODIFICADORES SELECIONADOS">${renderModifierIcons(modifiers)}</div>
    <div class="brainrot-preview-image-wrap">${imageUrl
      ? `<img class="brainrot-preview-image" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(brainrotName)}" decoding="async"><span class="brainrot-preview-unavailable" hidden>${icon('game')}<span>IMAGEM INDISPONÍVEL</span></span>`
      : `<span class="brainrot-preview-unavailable">${icon('game')}<span>IMAGEM INDISPONÍVEL</span></span>`}</div>
    <div class="brainrot-preview-footer"><div class="brainrot-preview-caption"><strong>${escapeHtml(String(brainrotName || 'SELECIONE UM BRAINROT').toLocaleUpperCase('pt-BR'))}${income}</strong>${modifiers.length ? `<span class="brainrot-preview-caption-modifiers">- ${renderModifierIcons(modifiers, 'preview', false)}</span>` : ''}</div><button type="button" class="brainrot-preview-save" data-save-brainrot-preview>Salvar</button></div>
  </aside>`;
}

function previewCanvasRect(element, previewBounds) {
  const bounds = element.getBoundingClientRect();
  return {
    x: bounds.left - previewBounds.left,
    y: bounds.top - previewBounds.top,
    width: bounds.width,
    height: bounds.height,
  };
}

function drawPreviewText(context, textNode, previewBounds) {
  const text = textNode.textContent;
  if (!text.trim()) return;
  const style = getComputedStyle(textNode.parentElement);
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  context.fillStyle = style.color;
  context.textBaseline = 'alphabetic';
  if ('letterSpacing' in context && style.letterSpacing !== 'normal') context.letterSpacing = style.letterSpacing;

  const range = document.createRange();
  let offset = 0;
  for (const character of text) {
    const start = offset;
    offset += character.length;
    range.setStart(textNode, start);
    range.setEnd(textNode, offset);
    const bounds = range.getBoundingClientRect();
    if (!bounds.width && !bounds.height) continue;

    let renderedCharacter = character;
    if (style.textTransform === 'uppercase') renderedCharacter = character.toLocaleUpperCase('pt-BR');
    else if (style.textTransform === 'lowercase') renderedCharacter = character.toLocaleLowerCase('pt-BR');
    if (!renderedCharacter.trim()) continue;

    const metrics = context.measureText(renderedCharacter);
    const baseline = bounds.top - previewBounds.top + (bounds.height - metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2 + metrics.actualBoundingBoxAscent;
    context.fillText(renderedCharacter, bounds.left - previewBounds.left, baseline);
  }
  if ('letterSpacing' in context && style.letterSpacing !== 'normal') context.letterSpacing = '0px';
}

function drawPreviewControlText(context, element, rect) {
  const style = getComputedStyle(element);
  const text = element.value || element.placeholder;
  if (!text) return;
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  context.fillStyle = style.color;
  context.textBaseline = 'alphabetic';
  const metrics = context.measureText(text);
  const baseline = rect.y + (rect.height - metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2 + metrics.actualBoundingBoxAscent;
  context.fillText(text, rect.x + (Number.parseFloat(style.paddingLeft) || 0), baseline, Math.max(0, rect.width - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0)));
}

async function previewSvgToBitmap(element) {
  const clone = element.cloneNode(true);
  const style = getComputedStyle(element);
  if (!clone.hasAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('style', `color:${style.color};width:${element.getBoundingClientRect().width}px;height:${element.getBoundingClientRect().height}px`);
  const markup = new XMLSerializer().serializeToString(clone);
  return createImageBitmap(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
}

async function drawPreviewElement(context, element, previewBounds, imageBitmaps) {
  if (element.hidden) return;
  const style = getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return;

  const rect = previewCanvasRect(element, previewBounds);
  if (!rect.width && !rect.height) return;
  context.save();
  const opacity = Number(style.opacity);
  context.globalAlpha *= Number.isFinite(opacity) ? opacity : 1;

  if (element instanceof HTMLImageElement) {
    const bitmap = imageBitmaps.get(element);
    if (bitmap) {
      const fit = style.objectFit;
      const scale = fit === 'cover'
        ? Math.max(rect.width / bitmap.width, rect.height / bitmap.height)
        : Math.min(rect.width / bitmap.width, rect.height / bitmap.height);
      const width = fit === 'fill' ? rect.width : bitmap.width * scale;
      const height = fit === 'fill' ? rect.height : bitmap.height * scale;
      context.drawImage(bitmap, rect.x + (rect.width - width) / 2, rect.y + (rect.height - height) / 2, width, height);
    }
    context.restore();
    return;
  }

  if (element instanceof SVGElement) {
    const bitmap = await previewSvgToBitmap(element);
    try {
      context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height);
    } finally {
      bitmap.close();
    }
    context.restore();
    return;
  }

  if (element.classList.contains('brainrot-preview-footer')) {
    const caption = element.querySelector('.brainrot-preview-caption');
    if (caption) {
      const captionRect = previewCanvasRect(caption, previewBounds);
      context.translate((previewBounds.width - captionRect.width) / 2 - captionRect.x, 0);
      await drawPreviewElement(context, caption, previewBounds, imageBitmaps);
    }
    context.restore();
    return;
  }
  if (element.classList.contains('brainrot-preview-save')) {
    context.restore();
    return;
  }

  const radius = Number.parseFloat(style.borderTopLeftRadius) || 0;
  const borderWidth = Math.max(
    Number.parseFloat(style.borderTopWidth) || 0,
    Number.parseFloat(style.borderRightWidth) || 0,
    Number.parseFloat(style.borderBottomWidth) || 0,
    Number.parseFloat(style.borderLeftWidth) || 0,
  );
  const path = () => {
    if (typeof context.roundRect === 'function') context.roundRect(rect.x, rect.y, rect.width, rect.height, radius);
    else context.rect(rect.x, rect.y, rect.width, rect.height);
  };
  if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent') {
    context.fillStyle = style.backgroundColor;
    context.beginPath();
    path();
    context.fill();
  }
  if (borderWidth && style.borderTopStyle !== 'none') {
    context.strokeStyle = style.borderTopColor;
    context.lineWidth = borderWidth;
    context.beginPath();
    if (typeof context.roundRect === 'function') context.roundRect(rect.x + borderWidth / 2, rect.y + borderWidth / 2, rect.width - borderWidth, rect.height - borderWidth, radius);
    else context.rect(rect.x + borderWidth / 2, rect.y + borderWidth / 2, rect.width - borderWidth, rect.height - borderWidth);
    context.stroke();
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    drawPreviewControlText(context, element, rect);
    context.restore();
    return;
  }

  for (const child of element.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) drawPreviewText(context, child, previewBounds);
    else if (child instanceof Element) {
      if (child.classList.contains('modifier-icon-remove')) continue;
      await drawPreviewElement(context, child, previewBounds, imageBitmaps);
    }
  }
  context.restore();
}

async function downloadBrainrotPreview(button) {
  const preview = button.closest('[data-item-preview]');
  if (!preview) return;
  if (button.dataset.saving === 'true') return;
  button.dataset.saving = 'true';
  const imageBitmaps = new Map();
  try {
    const directorySelection = typeof window.showDirectoryPicker === 'function'
      ? window.showDirectoryPicker({ mode: 'readwrite' })
      : null;
    const bounds = preview.getBoundingClientRect();
    if (!bounds.width || !bounds.height) throw new Error('O preview não está visível para salvar.');

    const images = [...preview.querySelectorAll('img')].filter((image) => !image.hidden);
    await Promise.all(images.map(async (image) => {
      const response = await fetch(image.currentSrc || image.src, { mode: 'cors' });
      if (!response.ok) throw new Error(`Não foi possível carregar uma imagem do preview (HTTP ${response.status}).`);
      imageBitmaps.set(image, await createImageBitmap(await response.blob()));
    }));

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(bounds.width * scale);
    canvas.height = Math.ceil(bounds.height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível preparar a imagem para download.');
    context.scale(scale, scale);
    await drawPreviewElement(context, preview, bounds, imageBitmaps);
    const png = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Não foi possível gerar o arquivo PNG.')), 'image/png');
    });
    const name = preview.querySelector('.brainrot-preview-caption strong')?.textContent?.trim() || 'brainrot';
    const fileName = `${name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, '-').toLocaleLowerCase('pt-BR') || 'brainrot'}.png`;
    if (directorySelection) {
      const directory = await directorySelection;
      const file = await directory.getFileHandle(fileName, { create: true });
      const writable = await file.createWritable();
      await writable.write(png);
      await writable.close();
    } else {
      const downloadUrl = URL.createObjectURL(png);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    }
    showToast('Imagem do brainrot salva no computador.');
  } catch (error) {
    if (error.name === 'AbortError') return;
    console.error('Não foi possível salvar a imagem do brainrot.', error);
    showToast(error.message || 'Não foi possível salvar a imagem do brainrot.', true);
  } finally {
    for (const bitmap of imageBitmaps.values()) bitmap.close();
    delete button.dataset.saving;
  }
}

function renderModifierCopyRow(brainrotName, baseIncome, effects, mutations, order) {
  const modifiers = selectedModifiers(effects, mutations, order);
  const totalIncome = calculateItemIncome({ brainrotIncome: baseIncome, effects, mutations });
  const income = totalIncome ? ` [${formatCompactIncome(totalIncome)}]` : '';
  const presentation = `${String(brainrotName || 'SELECIONE UM BRAINROT').toLocaleUpperCase('pt-BR')}${income}${modifiers.length ? ` - ${modifiers.map(({ entry }) => entry.name.toLocaleUpperCase('pt-BR')).join('/')}` : ''}`;
  return `<div class="modifier-copy-row" data-modifier-copy-wrap><strong class="modifier-presentation" aria-label="APRESENTAÇÃO DO BRAINROT">${escapeHtml(presentation)}</strong><button class="modifier-copy-button" type="button" data-copy-modifier-presentation aria-label="Copiar apresentação" title="Copiar apresentação">${icon('copy')}</button></div>`;
}

async function copyModifierPresentation(button) {
  const presentation = button.closest('form')?.querySelector('.modifier-presentation')?.textContent?.trim();
  if (!presentation) {
    showToast('Não há apresentação para copiar.', true);
    return;
  }
  try {
    if (!navigator.clipboard?.writeText) throw new Error('A cópia não está disponível neste navegador.');
    await navigator.clipboard.writeText(presentation);
    button.innerHTML = icon('check');
    button.classList.add('copied');
    button.setAttribute('aria-label', 'Apresentação copiada');
    button.title = 'Copiado';
    setTimeout(() => {
      if (!button.isConnected) return;
      button.innerHTML = icon('copy');
      button.classList.remove('copied');
      button.setAttribute('aria-label', 'Copiar apresentação');
      button.title = 'Copiar apresentação';
    }, 1800);
    showToast('Apresentação copiada.');
  } catch (error) {
    console.error('Não foi possível copiar a apresentação.', error);
    showToast(error.message || 'Não foi possível copiar a apresentação.', true);
  }
}

function renderModifierPicker(effects = [], mutations = [], order = []) {
  const selectedEffects = normalizeEffectSnapshots(effects, effectCatalog);
  const selectedMutations = buildMutationCatalog(mutations, mutationCatalog);
  const modifiers = selectedModifiers(selectedEffects, selectedMutations, order);
  return `<div class="modifier-picker" data-modifier-picker>
    <input id="modifier-search" type="search" autocomplete="off" placeholder="PESQUISAR MUTAÇÃO OU EFEITO..." aria-label="PESQUISAR MUTAÇÃO OU EFEITO" aria-controls="modifier-suggestions" aria-expanded="false">
    <div id="modifier-suggestions" class="effect-suggestions modifier-suggestions" role="listbox" hidden></div>
    <input name="effects" type="hidden" value="${escapeHtml(JSON.stringify(selectedEffects))}">
    <input name="mutations" type="hidden" value="${escapeHtml(JSON.stringify(selectedMutations))}">
    <input name="modifierOrder" type="hidden" value="${escapeHtml(JSON.stringify(modifiers.map(({ type, entry }) => ({ type, id: entry.id }))))}">
  </div>`;
}

function updateModifierSummary(form) {
  const picker = form.querySelector('[data-modifier-picker]');
  if (!picker) return;
  const effects = selectedEffectsFromValue(picker.querySelector('input[name="effects"]').value);
  const mutations = selectedMutationsFromValue(picker.querySelector('input[name="mutations"]').value);
  const order = modifierOrderFromValue(picker.querySelector('input[name="modifierOrder"]').value);
  const selectedBrainrot = selectedBrainrotFromValue(form.querySelector('input[name="brainrot"]').value || '');
  const brainrotName = selectedBrainrot?.name ?? form.querySelector('#brainrot-search').value.trim();
  const baseIncome = Number(form.querySelector('input[name="brainrotIncome"]').value) || 0;
  form.querySelector('[data-item-preview]').outerHTML = renderModifierPreview(selectedBrainrot, brainrotName, baseIncome, effects, mutations, order);
  form.querySelector('[data-modifier-copy-wrap]').outerHTML = renderModifierCopyRow(brainrotName, baseIncome, effects, mutations, order);
}

function startPreviewIncomeEdit(button) {
  const form = button.closest('form');
  const wrapper = button.closest('.brainrot-preview-income-wrap');
  if (!form || !wrapper) return;
  const effects = selectedEffectsFromValue(form.querySelector('input[name="effects"]').value);
  const mutations = selectedMutationsFromValue(form.querySelector('input[name="mutations"]').value);
  const baseIncome = Number(form.querySelector('input[name="brainrotIncome"]').value) || 0;
  const currentIncome = calculateItemIncome({ brainrotIncome: baseIncome, effects, mutations });
  wrapper.innerHTML = `<input type="text" inputmode="decimal" autocomplete="off" data-preview-income-input aria-label="Income calculado desejado" placeholder="Ex.: 1.3B" value="${currentIncome ? String(currentIncome) : ''}"><button type="button" class="preview-income-save" data-save-preview-income>Salvar</button><button type="button" class="preview-income-cancel" data-cancel-preview-income>Cancelar</button>`;
  const input = wrapper.querySelector('[data-preview-income-input]');
  input.focus();
  input.select();
}

function savePreviewIncome(button) {
  const form = button.closest('form');
  const input = form?.querySelector('[data-preview-income-input]');
  if (!form || !input) return;
  const targetIncome = parseIncomeValue(input.value);
  const effects = selectedEffectsFromValue(form.querySelector('input[name="effects"]').value);
  const mutations = selectedMutationsFromValue(form.querySelector('input[name="mutations"]').value);
  const baseIncome = targetIncome === null ? null : baseIncomeForTarget(targetIncome, effects, mutations);
  if (baseIncome === null) {
    showToast('Informe um income válido, por exemplo 1.3B ou 850M.', true);
    input.focus();
    return;
  }
  form.querySelector('input[name="brainrotIncome"]').value = String(baseIncome);
  updateModifierSummary(form);
}

function cancelPreviewIncomeEdit(button) {
  const form = button.closest('form');
  if (form) updateModifierSummary(form);
}

function updateModifierPicker(picker, query = '') {
  const normalizedQuery = normalizeCatalogText(query);
  const effects = selectedEffectsFromValue(picker.querySelector('input[name="effects"]').value);
  const mutations = selectedMutationsFromValue(picker.querySelector('input[name="mutations"]').value);
  const order = modifierOrderFromValue(picker.querySelector('input[name="modifierOrder"]').value);
  const selectedIds = new Set(selectedModifiers(effects, mutations, order).map(({ type, entry }) => `${type}:${entry.id}`));
  const selectedModifiersForSearch = selectedModifiers(effects, mutations, order);
  const matches = [
    ...mutationCatalog.filter((entry) => !selectedIds.has(`mutation:${entry.id}`)
      && (!normalizedQuery || normalizeCatalogText([entry.name, entry.category, ...(entry.categories ?? [])].join(' ')).includes(normalizedQuery)))
      .map((entry) => ({ type: 'mutation', entry })),
    ...effectCatalog.filter((entry) => !normalizedQuery || normalizeCatalogText([entry.name, ...entry.categories].join(' ')).includes(normalizedQuery))
      .map((entry) => ({ type: 'effect', entry })),
  ].slice(0, 10);
  const suggestions = picker.querySelector('.modifier-suggestions');
  if (matches.length) {
    suggestions.innerHTML = matches.map(({ type, entry }) => {
      const image = type === 'mutation'
        ? effectImageMarkup({ ...entry, iconUrl: entry.iconUrl ?? entry.imageUrl }, 'modifier-search-icon')
        : effectImageMarkup(entry, 'modifier-search-icon');
      const detail = type === 'mutation'
        ? `${entry.category} · ${entry.multiplierRaw || `X${entry.multiplier}`}`
        : (entry.categories ?? []).join(' · ');
      return `<button type="button" class="effect-suggestion" role="option" data-select-modifier-type="${type}" data-select-modifier-id="${escapeHtml(entry.id)}">${image}<span class="effect-suggestion-copy"><strong>${escapeHtml(type === 'mutation' ? `MUTAÇÃO · ${entry.name}` : `EFEITO · ${entry.name}`)}</strong><small>${escapeHtml(detail)}</small></span></button>`;
    }).join('');
    suggestions.hidden = !normalizedQuery;
  } else {
    const alreadySelected = selectedModifiersForSearch.some(({ entry }) => normalizeCatalogText(entry.name).includes(normalizedQuery));
    const message = normalizedQuery
      ? alreadySelected ? 'ESTE MODIFICADOR JÁ ESTÁ SELECIONADO.' : 'NENHUMA MUTAÇÃO OU EFEITO ENCONTRADO.'
      : 'DIGITE PARA PESQUISAR.';
    suggestions.innerHTML = `<div class="effect-search-empty">${message}</div>`;
    suggestions.hidden = !normalizedQuery;
  }
  picker.querySelector('#modifier-search').setAttribute('aria-expanded', String(!suggestions.hidden));
}

function updateModifierSelection(picker, type, id, remove = false) {
  let effects = selectedEffectsFromValue(picker.querySelector('input[name="effects"]').value);
  let mutations = selectedMutationsFromValue(picker.querySelector('input[name="mutations"]').value);
  let order = modifierOrderFromValue(picker.querySelector('input[name="modifierOrder"]').value);
  if (!remove && type === 'mutation' && mutations.some((entry) => entry.id === id)) {
    updateModifierPicker(picker);
    return;
  }
  if (remove) {
    if (type === 'effect') {
      const effectIndex = effects.findIndex((entry) => entry.id === id);
      if (effectIndex >= 0) effects.splice(effectIndex, 1);
      if (!effects.some((entry) => entry.id === id)) order = order.filter((entry) => entry.type !== type || entry.id !== id);
    } else {
      mutations = mutations.filter((entry) => entry.id !== id);
      order = order.filter((entry) => entry.type !== type || entry.id !== id);
    }
  } else if (type === 'effect') {
    const selected = effectCatalog.find((entry) => entry.id === id);
    if (selected && !effects.some((entry) => entry.id === id)) {
      effects.push(selected);
      order.push({ type, id });
    }
  } else {
    const selected = mutationCatalog.find((entry) => entry.id === id);
    if (selected && !mutations.some((entry) => entry.id === id)) {
      mutations = [selected];
      order = order.filter((entry) => entry.type !== 'mutation');
      order.push({ type, id });
    }
  }
  effects = normalizeEffectSnapshots(effects, effectCatalog);
  mutations = buildMutationCatalog(mutations, mutationCatalog);
  const modifiers = selectedModifiers(effects, mutations, order);
  picker.querySelector('input[name="effects"]').value = JSON.stringify(effects);
  picker.querySelector('input[name="mutations"]').value = JSON.stringify(mutations);
  picker.querySelector('input[name="modifierOrder"]').value = JSON.stringify(modifiers.map(({ type: modifierType, entry }) => ({ type: modifierType, id: entry.id })));
  const search = picker.querySelector('#modifier-search');
  search.value = '';
  updateModifierPicker(picker);
  updateModifierSummary(picker.closest('form'));
  search.focus();
}

function itemLabel(item) {
  const effects = effectsForItem(item, effectCatalog);
  const mutations = selectedMutationsFromValue(JSON.stringify(item.mutations ?? []));
  const brainrotIncome = Number(item.brainrotIncome ?? item.brainrot?.income ?? 0);
  const totalIncome = calculateItemIncome({
    brainrotIncome,
    effects,
    mutations,
  });
  const incomeDisplay = totalIncome ? ` [${escapeHtml(formatCompactIncome(totalIncome))}]` : '';
  const modifiers = selectedModifiers(effects, mutations, item.modifierOrder);
  const modifierDisplay = modifiers.length
    ? ` <span class="item-modifiers">- <span class="modifier-preview-icons">${renderModifierIcons(modifiers, 'preview', false)}</span></span>`
    : '';
  return `<span class="item-label-upper">${escapeHtml(item.brainrotName || item.brainrot?.name || item.name)}${incomeDisplay}${modifierDisplay}</span>`;
}

async function loadBrainrotCatalog() {
  try {
    let payload = null;
    const apiResponse = await fetch('/api/brainrots', { headers: { Accept: 'application/json' } });
    if (apiResponse.ok) payload = await apiResponse.json();
    if (!Array.isArray(payload?.brainrots)) {
      const [catalogResponse, statusResponse] = await Promise.all([
        fetch('/brainrots.json', { cache: 'no-cache' }),
        fetch('/brainrots-sync-status.json', { cache: 'no-cache' }),
      ]);
      if (!catalogResponse.ok) throw new Error('Não foi possível carregar o catálogo de Brainrots.');
      payload = await catalogResponse.json();
      if (statusResponse.ok) payload.syncStatus = await statusResponse.json();
    }
    if (!Array.isArray(payload.brainrots) || payload.brainrots.length < 100) throw new Error('O catálogo de Brainrots está incompleto.');
    brainrotCatalog = buildBrainrotCatalog(Array.isArray(payload?.brainrots) ? payload.brainrots : []);
    brainrotCatalogSyncStatus = payload.syncStatus ?? null;
    brainrotCatalogLoadError = '';
    const picker = document.querySelector('[data-brainrot-picker]');
    if (picker) {
      updateBrainrotPicker(picker, selectedBrainrotFromValue(picker.querySelector('input[name="brainrot"]').value), picker.querySelector('#brainrot-search').value);
      updateModifierSummary(picker.closest('form'));
    }
  } catch (error) {
    console.warn('Catálogo de Brainrots indisponível.', error);
    brainrotCatalogLoadError = error.message || 'Não foi possível carregar o catálogo de Brainrots.';
  }
}

async function loadMutationCatalog() {
  try {
    let payload = null;
    let apiError = null;
    try {
      const apiResponse = await fetch('/api/mutations', { headers: { Accept: 'application/json' } });
      if (apiResponse.ok) payload = await apiResponse.json();
      else apiError = new Error(`A API de mutações respondeu HTTP ${apiResponse.status}.`);
    } catch (error) {
      apiError = error;
    }
    if (!Array.isArray(payload?.mutations)) {
      if (apiError) console.warn('API de mutações indisponível; carregando catálogo local.', apiError);
      const [catalogResponse, statusResponse] = await Promise.all([
        fetch('/mutations.json', { cache: 'no-cache' }),
        fetch('/mutations-sync-status.json', { cache: 'no-cache' }),
      ]);
      if (!catalogResponse.ok) throw new Error('Não foi possível carregar o catálogo local de mutações.');
      payload = await catalogResponse.json();
      if (statusResponse.ok) payload.syncStatus = await statusResponse.json();
    }
    if (!Array.isArray(payload.mutations) || payload.mutations.length < 10) throw new Error('O catálogo de mutações está incompleto.');
    mutationCatalog = buildMutationCatalog(payload.mutations);
    mutationCatalogSyncStatus = payload.syncStatus ?? null;
    mutationCatalogLoadError = '';
    const picker = document.querySelector('[data-modifier-picker]');
    if (picker) {
      updateModifierPicker(picker, picker.querySelector('#modifier-search').value);
      updateModifierSummary(picker.closest('form'));
    } else if (currentUser && cloudReady) render();
  } catch (error) {
    console.warn('Catálogo de mutações indisponível.', error);
    mutationCatalogLoadError = error.message || 'Não foi possível carregar o catálogo de mutações.';
  }
}

async function loadEffectCatalog() {
  let cached = null;
  try {
    cached = JSON.parse(localStorage.getItem('vault-effects-catalog-v1') ?? 'null');
    if (Array.isArray(cached?.effects)) {
      effectCatalog = cached.effects;
      effectCatalogSyncStatus = cached.syncStatus ?? null;
    }
  } catch {
    cached = null;
  }

  try {
    let payload = null;
    let apiError = null;
    try {
      const apiResponse = await fetch('/api/effects', { headers: { Accept: 'application/json' } });
      if (apiResponse.ok) payload = await apiResponse.json();
      else apiError = new Error(`A API de efeitos respondeu HTTP ${apiResponse.status}.`);
    } catch (error) {
      apiError = error;
    }
    if (!Array.isArray(payload?.effects)) {
      if (apiError) console.warn('API de efeitos indisponível; carregando catálogo local.', apiError);
      const [catalogResponse, statusResponse] = await Promise.all([
        fetch('/effects.json', { cache: 'no-cache' }),
        fetch('/effects-sync-status.json', { cache: 'no-cache' }),
      ]);
      if (!catalogResponse.ok) throw new Error('Não foi possível carregar o catálogo local de efeitos.');
      payload = await catalogResponse.json();
      if (statusResponse.ok) payload.syncStatus = await statusResponse.json();
    }
    if (!Array.isArray(payload.effects) || payload.effects.length < 20) throw new Error('O catálogo de efeitos está incompleto.');
    effectCatalog = payload.effects.filter((effect) => effect && typeof effect.id === 'string' && typeof effect.name === 'string');
    effectCatalogSyncStatus = payload.syncStatus ?? null;
    effectCatalogLoadError = '';
    localStorage.setItem('vault-effects-catalog-v1', JSON.stringify({ effects: effectCatalog, syncStatus: effectCatalogSyncStatus }));
  } catch (error) {
    effectCatalogLoadError = error.message || 'Não foi possível carregar o catálogo de efeitos.';
    if (!effectCatalog.length && Array.isArray(cached?.effects)) effectCatalog = cached.effects;
  } finally {
    effectCatalogLoading = false;
    const picker = document.querySelector('[data-modifier-picker]');
    if (picker) {
      updateModifierPicker(picker, picker.querySelector('#modifier-search').value);
      updateModifierSummary(picker.closest('form'));
    }
    else if (currentUser && cloudReady) render();
  }
}

function rebirthLabel(account) {
  if (account.customCategory) return account.customCategory;
  const value = account.categoryRebirth ?? account.rebirth;
  if (value === null || value === undefined || value === 0) return 'Rebirth não informado';
  return rebirthOptions.find((option) => option.value === Number(value))?.label ?? `Conta anterior · Rebirth ${value}`;
}

function itemStatus(item) {
  return item.quantity <= item.minStock ? 'restock' : item.status;
}

function hasPublicationColor(status) {
  return publicationOptions.some((option) => option.value === status);
}

function dashboardStockItems() {
  return data.items.filter((item) => {
    const account = accountFor(item);
    if (isRebirthItemsAccount(account)) return false;
    const itemIsMarked = publicationOptions.some((option) => option.value === item.publicationStatus);
    const accountIsMarked = Boolean(itemAccountCustomCategory(item)) && publicationOptions.some((option) => option.value === account?.publicationStatus);
    return itemIsMarked || accountIsMarked;
  });
}

function statusBadge(item) {
  const status = itemStatus(item);
  const labels = { listed: 'Anunciado', unlisted: 'Não anunciado', restock: 'Repor estoque' };
  return `<span class="status status-${status}"><span></span>${labels[status]}</span>`;
}

function relativeTime(timestamp) {
  const minutes = Math.max(1, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours}h`;
  return `há ${Math.floor(hours / 24)} dia${Math.floor(hours / 24) > 1 ? 's' : ''}`;
}

function randomString(alphabet, length) {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Geração segura indisponível neste navegador.');
  const limit = Math.floor(256 / alphabet.length) * alphabet.length;
  let result = '';
  while (result.length < length) {
    const bytes = new Uint8Array((length - result.length) * 2);
    globalThis.crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte < limit) result += alphabet[byte % alphabet.length];
      if (result.length === length) break;
    }
  }
  return result;
}

function addHistory(text, detail, type = 'stock', snapshot = undefined) {
  cachedRegistrationHistory = null;
  data.history.unshift({
    id: makeId(),
    text,
    detail,
    type,
    time: Date.now(),
    ...(snapshot === undefined ? {} : { snapshot: structuredClone(snapshot) }),
  });
}

function filteredItems() {
  const query = normalizeSearchText(searchTerm);
  const items = query ? data.items.filter((item) => {
    const account = accountFor(item);
    const value = String(item.value ?? '').trim();
    const effectText = effectsForItem(item, effectCatalog).flatMap((effect) => [effect.name, ...effect.categories]).join(' ');
    const searchableText = [item.name, value ? `[${value}]` : '', effectText, item.accountNick, item.accountEmail, item.accountNote, account?.name, account?.email, account?.game, rebirthLabel(account ?? {})].join(' ');
    return normalizeSearchText(searchableText).includes(query);
  }) : data.items;
  return sortByRegistration(items, registrationTimes(), 'oldest-first');
}

function normalizeSearchText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
}

function selectedBrainrotFromValue(value = '') {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && parsed.id) return brainrotCatalog.find((entry) => entry.id === parsed.id) ?? parsed;
  } catch {
    return null;
  }
  return null;
}

function selectedMutationsFromValue(value = '') {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const unique = parsed.filter((entry) => {
      if (!entry?.id || seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
    return buildMutationCatalog(unique.slice(0, 1), mutationCatalog);
  } catch {
    return [];
  }
}

function modifierOrderFromValue(value = '') {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((entry) => ['effect', 'mutation'].includes(entry?.type) && typeof entry.id === 'string')
      : [];
  } catch {
    return [];
  }
}

function renderBrainrotPicker(selected, initialName = '') {
  const item = selected && typeof selected === 'object' ? selected : null;
  return `<div class="brainrot-picker" data-brainrot-picker>
    <input id="brainrot-search" name="brainrotSearch" type="search" required autocomplete="off" placeholder="Pesquisar Brainrot..." aria-label="Pesquisar Brainrot" aria-controls="brainrot-suggestions" aria-expanded="false" value="${escapeHtml(item?.name ?? initialName)}">
    <div id="brainrot-suggestions" class="effect-suggestions brainrot-suggestions" role="listbox" hidden></div>
    <input name="brainrot" type="hidden" value="${escapeHtml(JSON.stringify(item))}">
  </div>`;
}

function updateBrainrotPicker(picker, selected = null, query = '') {
  const normalizedQuery = normalizeCatalogText(query);
  const current = selected || selectedBrainrotFromValue(picker.querySelector('input[name="brainrot"]').value || '');
  const matches = brainrotCatalog.filter((entry) => (
    !current || entry.id !== current.id
  ) && (!normalizedQuery || normalizeCatalogText([entry.name, entry.category, entry.rarity, ...(entry.categories ?? [])].join(' ')).includes(normalizedQuery))).slice(0, 8);
  const suggestions = picker.querySelector('.brainrot-suggestions');
  if (matches.length) {
    suggestions.innerHTML = matches.map((entry) => `<button type="button" class="effect-suggestion" role="option" data-select-brainrot="${escapeHtml(entry.id)}"><span class="effect-chip-copy"><strong>${escapeHtml(entry.name)}</strong><small>${escapeHtml(entry.category || entry.rarity || 'Categoria não informada')} · ${escapeHtml(entry.income ? entry.incomeRaw || `${entry.income}` : 'Income não informado')}</small></span></button>`).join('');
    suggestions.hidden = !normalizedQuery;
  } else {
    suggestions.innerHTML = `<div class="effect-search-empty">${escapeHtml(normalizedQuery ? 'Nenhum Brainrot encontrado.' : 'Digite para pesquisar Brainrots.')}</div>`;
    suggestions.hidden = !normalizedQuery;
  }
  picker.querySelector('#brainrot-search').setAttribute('aria-expanded', String(!suggestions.hidden));
}

function selectBrainrot(picker, id) {
  const selected = brainrotCatalog.find((entry) => entry.id === id);
  if (!selected) return;
  picker.querySelector('input[name="brainrot"]').value = JSON.stringify(selected);
  picker.closest('form').querySelector('input[name="brainrotIncome"]').value = String(selected.income ?? '');
  picker.querySelector('#brainrot-search').value = selected.name;
  updateBrainrotPicker(picker, selected, '');
  updateModifierSummary(picker.closest('form'));
}

function mutationImageMarkup(mutation) {
  return effectImageMarkup({ ...mutation, iconUrl: mutation.iconUrl ?? mutation.imageUrl }, 'effect-icon-small');
}

function accountMatchesSearch(account, query = normalizeSearchText(searchTerm)) {
  const fields = [...Object.values(account), rebirthLabel(account)];
  return normalizeSearchText(fields.join(' ')).includes(query);
}

function renderSearchItem(item) {
  const account = accountFor(item);
  const category = escapeHtml(itemAccountCustomCategory(item) || (itemAccountRebirth(item) ? `Rebirth ${itemAccountRebirth(item)}` : 'Categoria não informada'));
  const publicationStatus = publicationOptions.find((option) => option.value === item.publicationStatus)?.value ?? '';
  const buttons = publicationOptions.map((option) => `<button type="button" class="publication-dot-button publication-dot-${option.value} ${publicationStatus === option.value ? 'selected' : ''}" data-item-publication-status="${option.value}" data-item-id="${item.id}" aria-label="${option.label}" aria-pressed="${publicationStatus === option.value}" title="${option.label}"></button>`).join('');
  return `<li class="item-publication-${publicationStatus || 'none'} search-item-result"><div class="search-item-copy"><span class="item-account-label">${itemLabel(item)}</span><small>Conta: ${escapeHtml(itemAccountNick(item))} · Categoria: ${account ? escapeHtml(rebirthLabel(account)) : category}</small></div><span class="item-publication-buttons" aria-label="Status de publica&ccedil;&atilde;o">${buttons}</span><span class="item-row-actions"><button class="icon-button row-edit" data-edit-item="${item.id}" aria-label="Editar ${escapeHtml(item.name)}">${icon('edit')}</button><button class="icon-button row-delete" data-delete-item="${item.id}" aria-label="Excluir ${escapeHtml(item.name)}">${icon('trash')}</button></span></li>`;
}

function renderSearchResults() {
  const query = normalizeSearchText(searchTerm);
  const accounts = sortByRegistration(data.accounts.filter((account) => accountMatchesSearch(account, query)), registrationTimes());
  const items = sortByRegistration(data.items.filter((item) => {
    const account = accountFor(item);
    const effectText = effectsForItem(item, effectCatalog).flatMap((effect) => [effect.name, ...effect.categories]);
    return normalizeSearchText([...Object.values(item), ...Object.values(account ?? {}), ...effectText].join(' ')).includes(query);
  }), registrationTimes());
  const empty = '<div class="empty-state"><strong>Nenhum cadastro encontrado</strong><span>Confira o texto digitado ou tente outro termo.</span></div>';
  return `<section class="welcome-row"><div><div class="eyebrow"><span class="live-dot"></span> BUSCA GLOBAL</div><h1>Resultados da busca</h1><p>Resultados para “${escapeHtml(searchTerm)}” em contas e itens cadastrados.</p></div></section><section class="panel search-results-panel"><div class="panel-heading"><div><h2>Contas</h2><p>${accounts.length} resultado(s)</p></div></div>${accounts.length ? `<section class="account-grid">${accounts.map((account) => renderManagedAccountCard(account, isRebirthItemsAccount(account))).join('')}</section>` : empty}</section><section class="panel search-results-panel"><div class="panel-heading"><div><h2>Itens</h2><p>${items.length} resultado(s)</p></div></div>${items.length ? `<ul class="item-account-items search-item-results">${items.map(renderSearchItem).join('')}</ul>` : empty}</section>`;
}

function renderTable(items, compact = false) {
  if (!items.length) return `<div class="empty-state">${icon('search')}<strong>Nenhum item encontrado</strong><span>Tente outro termo ou cadastre um novo item.</span></div>`;
  return `<div class="table-wrap"><table><thead><tr><th>Item</th><th>Conta</th><th></th></tr></thead><tbody>${items.map((item) => {
    return `<tr>
      <td><span class="account-name">${itemLabel(item)}</span></td>
      <td><span class="account-name">${escapeHtml(itemAccountNick(item))}</span></td>
      <td><button class="icon-button row-edit" data-edit-item="${item.id}" aria-label="Editar ${escapeHtml(item.name)}">${icon('more')}</button></td>
    </tr>`;
  }).join('')}</tbody></table></div>`;
}

function renderDashboard() {
  const listed = data.items.filter((item) => itemStatus(item) === 'listed').length;
  const coloredStockItems = dashboardStockItems();
  const totalUnits = coloredStockItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const restock = data.items.filter((item) => itemStatus(item) === 'restock').length;
  const ggmaxProfit = panelProfitSummary(1);
  const visible = sortByRegistration(filteredItems(), registrationTimes(), 'newest-first').slice(0, 5);
  const rebirthAccounts = sortByRegistration(data.accounts.filter((account) => !account.customCategory && !isRebirthItemsAccount(account) && rebirthOptions.some((option) => Number(account.categoryRebirth) === option.value)), registrationTimes());
  const rebirthCounts = rebirthOptions.map((option) => ({ rebirth: option.value, count: rebirthAccounts.filter((account) => Number(account.categoryRebirth) === option.value).length }));
  const maxCount = Math.max(1, ...rebirthCounts.map((entry) => entry.count));
  const rebirthBrainrotAccounts = sortByRegistration(data.accounts.filter(isRebirthItemsAccount), registrationTimes());
  return `<section class="welcome-row"><div><h1>Visão Geral</h1></div></section>
    <section class="stats-grid">
      <article class="stat-card"><div class="stat-top"><span class="stat-icon blue">${icon('users')}</span><span class="stat-caption">CONTAS</span></div><div class="stat-value">${rebirthAccounts.length}<span class="stat-unit"> contas</span></div><div class="stat-foot"><span class="positive">●</span> organizadas por Rebirth</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon green">${icon('box')}</span><span class="stat-caption">ITENS EM ESTOQUE</span></div><div class="stat-value">${totalUnits}<span class="stat-unit"> unidades</span></div><div class="stat-foot">${coloredStockItems.length} tipos de itens cadastrados</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon amber stat-dollar-icon">$</span><span class="stat-caption">LUCRO ELDORADO | PAINEL 1</span></div><div class="stat-value"><output data-dashboard-profit-total="0">${dashboardDollarProfit(0)}</output></div><div class="stat-subvalue"><output data-dashboard-profit-real-total="0">${dashboardConvertedProfit(0)}</output></div><div class="stat-foot">Estimativa convertida pela cotação Wise USD/BRL</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon blue stat-dollar-icon">$</span><span class="stat-caption">LUCRO GGMAX | PAINEL 2</span></div><div class="stat-value"><output data-dashboard-profit-total="1">${ggmaxProfit}</output></div><div class="stat-foot">Estimativa baseada nos valores cadastrados</div></article>
    </section>
    <section class="dashboard-grid">
      <article class="panel inventory-panel"><div class="panel-heading"><div><h2>${searchTerm ? 'Resultados da pesquisa' : 'Itens recentes'}</h2><p>${searchTerm ? `${filteredItems().length} resultado(s) encontrados` : 'Visão rápida do seu inventário'}</p></div><button class="text-button" data-page="items">Ver todos ${icon('arrow')}</button></div>${renderTable(visible, true)}</article>
      <article class="panel rebirth-panel"><div class="panel-heading"><div><h2>Contas por Rebirth</h2><p>Distribuição da sua coleção</p></div><span class="heading-icon">${icon('game')}</span></div><div class="rebirth-list">${rebirthCounts.length ? rebirthCounts.slice(0, 5).map(({ rebirth, count }) => {
        return `<div class="rebirth-row"><div class="rebirth-label"><span>Rebirth ${rebirth}</span><strong>${count}</strong></div><div class="progress-track"><span style="width:${Math.max(12, count / maxCount * 100)}%"></span></div></div>`;
      }).join('') : '<div class="empty-inline">Cadastre contas para ver a distribuição.</div>'}</div><button class="secondary-button full-button" data-page="accounts">Gerenciar contas ${icon('arrow')}</button></article>
    </section>
    ${rebirthBrainrotAccounts.length ? `<section class="panel brainrot-accounts-panel"><div class="panel-heading"><div><h2>Contas com Brainrots para Renascimento/Rebirth</h2><p>${rebirthBrainrotAccounts.length} contas · listadas individualmente</p></div></div><section class="account-grid">${rebirthBrainrotAccounts.map((account) => renderManagedAccountCard(account, true)).join('')}</section></section>` : ''}
    <section class="panel activity-panel"><div class="panel-heading"><div><h2>Atividade recente</h2><p>Últimas movimentações do inventário</p></div><button class="text-button" data-page="history">Ver histórico ${icon('arrow')}</button></div>${renderHistory(data.history.slice(0, 4))}</section>`;
}

function isRebirthItemsCategory(category) {
  const normalized = normalizedSearch(category);
  return normalized.includes('brainrot') && (normalized.includes('renascimento') || normalized.includes('rebirth'));
}

function isRebirthItemsAccount(account) {
  return Boolean(account?.rebirthItemsAccount || isRebirthItemsCategory(account?.customCategory));
}

function rebirthAccountUnitCount(account) {
  const items = data.items.filter((item) => item.accountId === account.id);
  return Math.min(10, items.reduce((sum, item) => sum + Number(item.quantity), 0) + Math.max(0, Number(account.rebirthUnits) || 0));
}

function renderManagedAccountCard(account, showUnitAdjustments = false) {
  const items = data.items.filter((item) => item.accountId === account.id);
  const units = rebirthAccountUnitCount(account);
  const unitStatus = units >= 7 ? 'units-ok' : units >= 4 ? 'units-attention' : 'units-urgent';
  const passwordVisible = revealedPasswords.has(account.id);
  const publicationStatus = publicationOptions.find((option) => option.value === account.publicationStatus)?.value ?? '';
  const accountLabel = isRebirthItemsAccount(account) ? '' : `<span class="account-category-label">${escapeHtml(account.customCategory || rebirthLabel(account))}</span>`;
  const itemSummary = items.length || units ? `${items.length} itens · ${units} un.` : '';
  return `<article class="account-card ${showUnitAdjustments ? `rebirth-items-account ${unitStatus}` : ''} publication-${publicationStatus || 'none'}">${showUnitAdjustments && units === 10 ? '<span class="rebirth-complete-badge" role="img" aria-label="10 unidades completas" title="10 unidades completas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg></span>' : ''}<div class="account-card-top">${accountLabel}<div class="account-card-actions"><button class="icon-button" data-edit-account="${account.id}" aria-label="Editar conta">${icon('more')}</button>${showUnitAdjustments ? `<button class="icon-button account-delete-button" data-delete-account="${account.id}" aria-label="Excluir conta" title="Excluir cartão">${icon('trash')}</button>` : ''}</div></div>${showUnitAdjustments ? `<input class="rebirth-card-title" type="text" maxlength="80" placeholder="ADICIONAR TITULO" aria-label="Titulo do cartao" data-rebirth-card-title="${account.id}" value="${escapeHtml(account.cardTitle ?? '')}">` : ''}<h3>${escapeHtml(account.nick)}</h3><div class="credential-list"><div><span>Senha</span><strong>${passwordVisible ? escapeHtml(account.password || 'Não informada') : '••••••••'}</strong><button class="password-toggle" data-toggle-password="${account.id}">${passwordVisible ? 'Ocultar' : 'Mostrar'}</button></div>${account.email ? `<div><span>E-mail</span><strong>${escapeHtml(account.email)}</strong></div>` : ''}${account.note ? `<div><span>Observação</span><strong>${escapeHtml(account.note)}</strong></div>` : ''}</div><div class="account-card-footer"><span>${showUnitAdjustments ? `${units} un.` : itemSummary}</span>${showUnitAdjustments ? `<div class="unit-adjust-controls" aria-label="Ajustar unidades"><button type="button" data-adjust-rebirth-units="-1" data-account-id="${account.id}" aria-label="Remover uma unidade">−</button><strong>${units}</strong><button type="button" data-adjust-rebirth-units="1" data-account-id="${account.id}" aria-label="Adicionar uma unidade">+</button></div>` : `<div class="publication-buttons">${publicationOptions.map((option) => `<button type="button" class="publication-button ${publicationStatus === option.value ? 'selected' : ''}" data-publication-status="${option.value}" data-account-id="${account.id}" aria-label="${option.label}" aria-pressed="${publicationStatus === option.value}" title="${option.label}">${option.emoji}</button>`).join('')}</div>`}</div></article>`;
}

function renderRebirthItemsAccountCard(account, index, accounts) {
  const orderControls = `<div class="rebirth-account-order" aria-label="Mover cartão de ${escapeHtml(account.nick)}"><button type="button" data-move-rebirth-account="${escapeHtml(account.id)}" data-account-direction="-1" aria-label="Mover ${escapeHtml(account.nick)} para cima" title="Mover para cima" ${index === 0 ? 'disabled' : ''}>↑</button><button type="button" data-move-rebirth-account="${escapeHtml(account.id)}" data-account-direction="1" aria-label="Mover ${escapeHtml(account.nick)} para baixo" title="Mover para baixo" ${index === accounts.length - 1 ? 'disabled' : ''}>↓</button></div>`;
  return renderManagedAccountCard(account, true).replace('<div class="account-card-top">', `<div class="account-card-top">${orderControls}`);
}

function parsePanelNumber(value) {
  let normalized = String(value ?? '').replace(/[^\d,.-]/g, '');
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.lastIndexOf(',') > normalized.lastIndexOf('.')
      ? normalized.replace(/\./g, '').replace(',', '.')
      : normalized.replace(/,/g, '');
  } else {
    normalized = normalized.replace(',', '.');
  }
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function panelProfit(row) {
  if (!String(row.real ?? '').trim()) return null;
  const value = parsePanelNumber(row.real);
  if (value === null) return null;
  const fee = parsePanelNumber(row.fee) ?? 0;
  return value * (1 - fee / 100);
}

function panelDollarProfit(row) {
  if (!String(row.dollar ?? '').trim()) return null;
  const value = parsePanelNumber(row.dollar);
  if (value === null) return null;
  const fee = parsePanelNumber(row.fee) ?? 0;
  return value * (1 - fee / 100);
}

function panelUnitCount(row) {
  return data.accounts.filter((account) => !account.customCategory && !isRebirthItemsAccount(account) && Number(account.categoryRebirth) === Number(row.rebirth)).length;
}

function panelProfitTotals(panelIndex) {
  const panel = data.profitPanels[panelIndex];
  const totals = { dollar: 0, real: 0, hasDollar: false, hasReal: false };
  if (!panel) return totals;
  panel.rows.forEach((row) => {
    const units = panelUnitCount(row);
    const dollarProfit = panelDollarProfit(row);
    const realProfit = panelProfit(row);
    if (dollarProfit !== null) {
      totals.dollar += dollarProfit * units;
      totals.hasDollar = true;
    }
    if (realProfit !== null) {
      totals.real += realProfit * units;
      totals.hasReal = true;
    }
  });
  return totals;
}

function panelProfitSummary(panelIndex) {
  const totals = panelProfitTotals(panelIndex);
  const values = [];
  if (totals.hasDollar) values.push(totals.dollar.toLocaleString('pt-BR', { style: 'currency', currency: 'USD' }));
  if (totals.hasReal) values.push(panelTotalLabel(totals.real));
  return values.length ? values.join(' · ') : '-';
}

function dashboardDollarProfit(panelIndex) {
  const totals = panelProfitTotals(panelIndex);
  return totals.hasDollar ? totals.dollar.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '-';
}

function dashboardConvertedProfit(panelIndex) {
  const totals = panelProfitTotals(panelIndex);
  if (!totals.hasDollar) return '—';
  return data.usdBrlRate ? panelTotalLabel(totals.dollar * data.usdBrlRate) : 'Cotação Wise indisponível';
}

function refreshDashboardProfitTotals() {
  [0, 1].forEach((panelIndex) => {
    const output = document.querySelector(`[data-dashboard-profit-total="${panelIndex}"]`);
    if (output) output.textContent = panelIndex === 0 ? dashboardDollarProfit(panelIndex) : panelProfitSummary(panelIndex);
    const convertedOutput = document.querySelector(`[data-dashboard-profit-real-total="${panelIndex}"]`);
    if (convertedOutput) convertedOutput.textContent = dashboardConvertedProfit(panelIndex);
  });
}

function formatPanelReal(value) {
  return value === null ? '—' : value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function panelProfitLabel(row) {
  const profit = panelProfit(row);
  return profit === null ? '-' : formatPanelReal(profit);
}

function panelDollarProfitLabel(row) {
  const value = panelDollarProfit(row);
  return value === null ? '-' : value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}
function panelTotalLabel(value, currency = 'BRL') {
  return value === null ? '-' : value.toLocaleString(currency === 'USD' ? 'en-US' : 'pt-BR', { style: 'currency', currency });
}
function refreshProfitRowOutputs(panelIndex, rowIndex) {
  const row = data.profitPanels[panelIndex]?.rows[rowIndex];
  if (!row) return;
  const key = `${panelIndex}-${rowIndex}`;
  const dollar = panelDollarProfit(row);
  const real = panelProfit(row);
  const units = panelUnitCount(row);
  const updates = [
    [`[data-profit-dollar-output="${key}"]`, panelDollarProfitLabel(row)],
    [`[data-profit-output="${key}"]`, panelProfitLabel(row)],
    [`[data-profit-units="${key}"]`, String(units)],
    [`[data-profit-dollar-total="${key}"]`, panelTotalLabel(dollar === null ? null : dollar * units, 'USD')],
    [`[data-profit-total="${key}"]`, panelTotalLabel(real === null ? null : real * units)],
  ];
  updates.forEach(([selector, value]) => {
    const output = document.querySelector(selector);
    if (output) output.textContent = value;
  });
  refreshDashboardProfitTotals();
}

function renderProfitPanels() {
  const rateText = data.usdBrlRate
    ? `Cota&ccedil;&atilde;o Wise: 1 USD = ${formatPanelReal(data.usdBrlRate)}${data.usdBrlTimestamp ? ` · ${escapeHtml(data.usdBrlTimestamp)}` : ''}`
    : 'Buscando cota&ccedil;&atilde;o USD/BRL da Wise...';
  return `<section class="profit-panels-grid">${data.profitPanels.map((panel, panelIndex) => `<article class="panel profit-panel"><div class="profit-panel-heading"><input type="text" maxlength="100" aria-label="T?tulo do painel ${panelIndex + 1}" data-profit-title="${panelIndex}" value="${escapeHtml(panel.title)}"><span>PAINEL ${panelIndex + 1}</span></div><p class="profit-rate" data-usd-rate-status>${rateText}</p><div class="profit-table-wrap"><table class="profit-table"><thead><tr><th>Rebirth</th><th>Valor d?lar</th><th>Valor real</th><th>Taxa (%)</th><th>Lucro (US$)</th><th>Lucro (R$)</th><th>Unidades</th><th>Lucro total (US$)</th><th>Lucro total (R$)</th></tr></thead><tbody>${panel.rows.map((row, rowIndex) => {
    const units = panelUnitCount(row);
    const usd = panelDollarProfit(row);
    const brl = panelProfit(row);
    return `<tr><td><input type="number" min="0" step="1" aria-label="Rebirth da linha ${rowIndex + 1}" data-profit-panel="${panelIndex}" data-profit-row="${rowIndex}" data-profit-field="rebirth" value="${escapeHtml(row.rebirth)}"></td><td><label class="profit-money-input"><span>$</span><input type="text" inputmode="decimal" aria-label="Valor em d?lar, Rebirth ${escapeHtml(row.rebirth)}" data-profit-panel="${panelIndex}" data-profit-row="${rowIndex}" data-profit-field="dollar" value="${escapeHtml(row.dollar)}"></label></td><td><label class="profit-money-input"><span>R$</span><input type="text" inputmode="decimal" aria-label="Valor em reais, Rebirth ${escapeHtml(row.rebirth)}" data-profit-panel="${panelIndex}" data-profit-row="${rowIndex}" data-profit-field="real" value="${escapeHtml(row.real)}"></label></td><td><label class="profit-money-input"><input type="text" inputmode="decimal" aria-label="Taxa em porcentagem, Rebirth ${escapeHtml(row.rebirth)}" placeholder="%" data-profit-panel="${panelIndex}" data-profit-row="${rowIndex}" data-profit-field="fee" value="${escapeHtml(row.fee)}"><span>%</span></label></td><td><output data-profit-dollar-output="${panelIndex}-${rowIndex}">${panelDollarProfitLabel(row)}</output></td><td><output data-profit-output="${panelIndex}-${rowIndex}">${panelProfitLabel(row)}</output></td><td><output data-profit-units="${panelIndex}-${rowIndex}">${units}</output></td><td><output data-profit-dollar-total="${panelIndex}-${rowIndex}">${panelTotalLabel(usd === null ? null : usd * units, 'USD')}</output></td><td><output data-profit-total="${panelIndex}-${rowIndex}">${panelTotalLabel(brl === null ? null : brl * units)}</output></td></tr>`;
  }).join('')}</tbody></table></div></article>`).join('')}</section>`;
}

async function refreshUsdBrlRate() {
  try {
    const response = await fetch('/api/usd-brl-rate', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`A consulta da cotação respondeu com HTTP ${response.status}.`);
    const quote = await response.json();
    if (!Number.isFinite(Number(quote.value)) || Number(quote.value) <= 0) throw new Error('A Wise retornou uma cotação inválida.');
    data.usdBrlRate = Number(quote.value);
    data.usdBrlTimestamp = quote.time !== null && quote.time !== undefined && Number.isFinite(Number(quote.time))
      ? new Date(Number(quote.time)).toLocaleString('pt-BR')
      : '';
    data.usdBrlProvider = 'wise';
    persist();
    document.querySelectorAll('[data-usd-rate-status]').forEach((element) => {
      element.textContent = `Cotação Wise: 1 USD = ${formatPanelReal(data.usdBrlRate)}${data.usdBrlTimestamp ? ` · ${data.usdBrlTimestamp}` : ''}`;
    });
    data.profitPanels.forEach((panel, panelIndex) => panel.rows.forEach((row, rowIndex) => refreshProfitRowOutputs(panelIndex, rowIndex)));
    refreshDashboardProfitTotals();
  } catch (error) {
    console.warn('Não foi possível atualizar a cotação USD/BRL.', error);
    document.querySelectorAll('[data-usd-rate-status]').forEach((element) => {
      element.textContent = data.usdBrlRate ? `Cotação Wise salva: 1 USD = ${formatPanelReal(data.usdBrlRate)} · não foi possível atualizar agora.` : 'Cotação Wise indisponível; os valores em dólar não podem ser convertidos no momento.';
    });
    refreshDashboardProfitTotals();
  }
}

function renderAccounts() {
  const query = searchTerm.trim().toLocaleLowerCase('pt-BR');
  const matchesQuery = (account) => [account.nick, account.email, account.note, account.customCategory, rebirthLabel(account)].some((value) => String(value ?? '').toLocaleLowerCase('pt-BR').includes(query));
  const accounts = sortByRegistration(data.accounts.filter(matchesQuery).filter((account) => ['accounts-items', 'items-rebirth'].includes(page)
    || (selectedAccountCategory !== null ? account.customCategory === selectedAccountCategory : !account.customCategory && !isRebirthItemsAccount(account))), registrationTimes());
  const groupedAccounts = sortByRegistration(selectedAccountCategory !== null
    ? accounts.filter((account) => account.customCategory === selectedAccountCategory)
    : selectedRebirth === 'legacy'
      ? accounts.filter((account) => !account.customCategory && !rebirthOptions.some((option) => option.value === Number(account.categoryRebirth)))
      : accounts.filter((account) => Number(account.categoryRebirth) === Number(selectedRebirth)), registrationTimes());
  const accountTitle = selectedAccountCategory ?? (selectedRebirth === 'legacy'
    ? 'Contas anteriores'
    : rebirthOptions.find((option) => option.value === Number(selectedRebirth))?.label);
  const bulkAccount = typeof selectedRebirth === 'number' || selectedAccountCategory !== null;
  const bulkAccountAction = bulkAccount ? 'data-bulk-account' : '';
  const visibleCustomCategories = orderedAccountCategories(accountCategories().filter((category) => !isRebirthItemsCategory(category)
    && (page === 'accounts' ? data.rebirthAccountCategories.includes(category) : page === 'accounts-items' && !data.rebirthAccountCategories.includes(category))));
  const customCategoryCards = visibleCustomCategories.map((category) => {
    const categoryAccounts = data.accounts.filter((account) => account.customCategory === category);
    const count = categoryAccounts.length;
    const unpublishedAccounts = categoryAccounts.filter((account) => !hasPublicationColor(account.publicationStatus)).length;
    const categoryIndex = visibleCustomCategories.indexOf(category);
    const orderControls = page === 'accounts-items'
      ? `<div class="custom-category-order"><button type="button" data-move-account-category="${escapeHtml(category)}" data-category-direction="-1" aria-label="Mover ${escapeHtml(category)} para cima" title="Mover para cima" ${categoryIndex === 0 ? 'disabled' : ''}>↑</button><button type="button" data-move-account-category="${escapeHtml(category)}" data-category-direction="1" aria-label="Mover ${escapeHtml(category)} para baixo" title="Mover para baixo" ${categoryIndex === visibleCustomCategories.length - 1 ? 'disabled' : ''}>↓</button></div>`
      : '';
    const categoryPage = accountCategoryPage(category);
    return `<article class="custom-category-card"><button type="button" class="rebirth-option-card custom-category-open" data-open-account-category="${escapeHtml(category)}" data-category-page="${categoryPage}"><span class="rebirth-option-label">${escapeHtml(category)}</span><span class="rebirth-option-count">${count}<small> ${count === 1 ? 'conta' : 'contas'}</small></span><span class="account-unpublished-count"><strong>${unpublishedAccounts}</strong> ${unpublishedAccounts === 1 ? 'conta' : 'contas'} fora de an&uacute;ncio</span><span class="rebirth-option-action">Ver cadastros ${icon('arrow')}</span></button><button type="button" class="icon-button custom-category-delete" data-delete-account-category="${escapeHtml(category)}" aria-label="Remover categoria ${escapeHtml(category)}" title="Remover categoria">${icon('trash')}</button>${orderControls}</article>`;
  }).join('');
  const categoryCreatorPanel = accountCategoryInputOpen && !selectedAccountCategory && ['accounts', 'accounts-items'].includes(page)
    ? `<section class="category-creator-panel" aria-labelledby="category-creator-title"><div class="category-creator-heading"><span class="category-creator-icon">${icon('plus')}</span><div><h2 id="category-creator-title">Criar categoria personalizada</h2><p>${page === 'accounts' ? 'Escolha um nome para organizar suas contas.' : 'Escolha um nome para organizar suas contas com itens.'}</p></div></div><label class="category-creator-field">Nome da categoria<input data-account-category-name type="text" maxlength="80" aria-label="Nome da categoria" placeholder="Ex.: Contas especiais"></label><div class="category-creator-actions"><button type="button" class="secondary-button" data-cancel-account-category>Cancelar</button><button type="button" class="button button-primary" data-create-account-category>${icon('plus')} Criar categoria</button></div></section>`
    : '';
  if (page === 'accounts-items' || page === 'items-rebirth') {
    const categoryAccounts = accounts
      .filter((account) => page === 'items-rebirth' ? isRebirthItemsAccount(account) : account.customCategory && !isRebirthItemsAccount(account));
    const customAccounts = (page === 'items-rebirth'
      ? orderedRebirthItemsAccounts(categoryAccounts)
      : sortByRegistration(categoryAccounts, registrationTimes()))
      .filter((account) => page !== 'items-rebirth'
        || rebirthVerificationFilter === 'all'
        || (rebirthVerificationFilter === 'verified' ? rebirthAccountUnitCount(account) === 10 : rebirthAccountUnitCount(account) < 10));
    const grouped = selectedAccountCategory ? customAccounts.filter((account) => account.customCategory === selectedAccountCategory) : [];
    const pageTitle = page === 'items-rebirth' ? 'Brainrots Para Rebirth' : 'Contas com Itens';
    const verificationFilter = page === 'items-rebirth'
      ? `<label class="rebirth-verification-filter">Verifica&ccedil;&atilde;o<select id="rebirth-verification-filter"><option value="all" ${rebirthVerificationFilter === 'all' ? 'selected' : ''}>Todas as contas</option><option value="verified" ${rebirthVerificationFilter === 'verified' ? 'selected' : ''}>Verificadas · 10 unidades</option><option value="unverified" ${rebirthVerificationFilter === 'unverified' ? 'selected' : ''}>N&atilde;o verificadas</option></select></label>`
      : '';
    const primaryAction = selectedAccountCategory || (page === 'accounts-items' && accountCategoryInputOpen)
      ? ''
      : `<button class="button button-primary" data-action="${page === 'accounts-items' ? 'add-category' : 'add-account'}" ${page === 'items-rebirth' ? 'data-rebirth-items-account' : ''}>${icon('plus')} ${page === 'accounts-items' ? 'Nova categoria' : 'Nova conta'}</button>`;
    return `<section class="welcome-row"><div><h1>${pageTitle}</h1></div>${primaryAction}</section>${categoryCreatorPanel}${selectedAccountCategory ? `<div class="page-toolbar"><button class="text-button" data-back-rebirth>${icon('chevron')} Todas as categorias</button><span class="result-count">${grouped.length} contas · ${escapeHtml(selectedAccountCategory)}</span>${verificationFilter}<button class="secondary-button" data-action="add-account" data-bulk-account>${icon('plus')} Nova conta</button></div><section class="account-grid">${grouped.map((account, index) => page === 'items-rebirth' ? renderRebirthItemsAccountCard(account, index, grouped) : renderManagedAccountCard(account)).join('')}</section>` : `<div class="page-toolbar"><span class="result-count">${customAccounts.length} contas cadastradas</span>${verificationFilter}</div>${page === 'items-rebirth' ? `<section class="account-grid">${customAccounts.map((account, index) => renderRebirthItemsAccountCard(account, index, customAccounts)).join('')}</section>` : `<section class="rebirth-options-grid">${customCategoryCards || '<div class="empty-state"><strong>Nenhuma categoria personalizada</strong></div>'}</section>`}`}`;
  }
  return `<section class="welcome-row"><div><h1>Contas Rebirth</h1></div>${selectedRebirth === null && selectedAccountCategory === null && !accountCategoryInputOpen ? `<button class="button button-primary" data-action="add-category">${icon('plus')} Nova categoria</button>` : ''}</section>${categoryCreatorPanel}
    ${selectedRebirth === null && selectedAccountCategory === null ? `<div class="page-toolbar"><span class="result-count">${accounts.length} conta${accounts.length === 1 ? '' : 's'} cadastrada${accounts.length === 1 ? '' : 's'}</span><span class="toolbar-filter">${icon('game')} Selecione uma categoria para ver as contas</span></div>
    <section class="rebirth-options-grid">${rebirthOptions.map((option) => {
      const categoryAccounts = accounts.filter((account) => Number(account.categoryRebirth) === option.value);
      const count = categoryAccounts.length;
      const unpublishedAccounts = categoryAccounts.filter((account) => !hasPublicationColor(account.publicationStatus)).length;
      return `<button class="rebirth-option-card" data-rebirth-category="${option.value}"><span class="rebirth-option-label">${option.label}</span><span class="rebirth-option-count">${count}<small> ${count === 1 ? 'conta cadastrada' : 'contas cadastradas'}</small></span><span class="account-unpublished-count"><strong>${unpublishedAccounts}</strong> ${unpublishedAccounts === 1 ? 'conta' : 'contas'} fora de an&uacute;ncio</span><span class="rebirth-option-action">Ver cadastros ${icon('arrow')}</span></button>`;
    }).join('')}</section>${customCategoryCards ? `<section class="rebirth-options-grid">${customCategoryCards}</section>` : ''}${renderProfitPanels()}` :
    `<div class="page-toolbar"><button class="text-button" data-back-rebirth>${icon('chevron')} Todas as categorias</button><span class="result-count">${groupedAccounts.length} conta${groupedAccounts.length === 1 ? '' : 's'} · ${escapeHtml(accountTitle ?? '')}</span>${groupedAccounts.length ? `<button class="secondary-button" data-action="add-account" ${bulkAccountAction}>${icon('plus')} Nova conta</button>` : ''}</div>
    ${groupedAccounts.length ? `<section class="account-grid">${groupedAccounts.map((account) => {
      const passwordVisible = revealedPasswords.has(account.id);
      const publicationStatus = publicationOptions.find((option) => option.value === account.publicationStatus)?.value ?? '';
      return `<article class="account-card publication-${publicationStatus || 'none'}"><div class="account-card-top"><span class="account-category-label">${escapeHtml(rebirthLabel(account))}</span><button class="icon-button" data-edit-account="${account.id}" aria-label="Editar conta">${icon('more')}</button></div><h3>${escapeHtml(account.nick)}</h3><div class="credential-list"><div><span>Senha</span><strong>${passwordVisible ? escapeHtml(account.password || 'Não informada') : '••••••••'}</strong><button class="password-toggle" data-toggle-password="${account.id}">${passwordVisible ? 'Ocultar' : 'Mostrar'}</button></div>${account.email ? `<div><span>E-mail</span><strong>${escapeHtml(account.email)}</strong></div>` : ''}${account.note ? `<div><span>Observação</span><strong>${escapeHtml(account.note)}</strong></div>` : ''}</div><div class="account-card-footer"><div class="publication-buttons" aria-label="Status de publicação">${publicationOptions.map((option) => `<button type="button" class="publication-button ${publicationStatus === option.value ? 'selected' : ''}" data-publication-status="${option.value}" data-account-id="${account.id}" aria-label="${option.label}" aria-pressed="${publicationStatus === option.value}" title="${option.label}">${option.emoji}</button>`).join('')}</div></div></article>`;
    }).join('')}</section>` : `<div class="empty-state large-empty">${icon('users')}<strong>Nenhum cadastro nesta categoria</strong><span>Adicione uma conta para esta categoria.</span><button class="button button-primary" data-action="add-account" ${bulkAccountAction}>${icon('plus')} Nova conta</button></div>`}`}`;
}

function renderItemRow(item) {
  const publicationStatus = publicationOptions.find((option) => option.value === item.publicationStatus)?.value ?? '';
  const publicationButtons = publicationOptions.map((option) => `<button type="button" class="publication-dot-button publication-dot-${option.value} ${publicationStatus === option.value ? 'selected' : ''}" data-item-publication-status="${option.value}" data-item-id="${item.id}" aria-label="${option.label}" aria-pressed="${publicationStatus === option.value}" title="${option.label}"></button>`).join('');
  return `<li class="item-publication-${publicationStatus || 'none'}"><span class="item-account-label">${itemLabel(item)}</span><span class="item-publication-buttons" aria-label="Status de publicação">${publicationButtons}</span><span class="item-row-actions"><button class="icon-button row-move" data-move-item="${item.id}" aria-label="Mover ${escapeHtml(item.name)} para outra conta" title="Mover para outra conta">${icon('arrow')}</button><button class="icon-button row-edit" data-edit-item="${item.id}" aria-label="Editar ${escapeHtml(item.name)}">${icon('edit')}</button><button class="icon-button row-delete" data-delete-item="${item.id}" aria-label="Excluir ${escapeHtml(item.name)}">${icon('trash')}</button></span></li>`;
}

function itemAccountDestinations(excludedGroupKey = '') {
  const destinations = new Map();
  for (const account of data.itemAccounts) {
    const groupKey = itemAccountGroupKey(account);
    if (groupKey === excludedGroupKey) continue;
    destinations.set(groupKey, {
      id: account.id,
      groupKey,
      nick: account.nick,
      password: account.password,
      email: account.email,
      note: account.note,
      categoryRebirth: account.categoryRebirth,
      customCategory: account.customCategory,
    });
  }
  for (const item of data.items) {
    const groupKey = itemAccountGroupKey(item);
    if (groupKey === excludedGroupKey || destinations.has(groupKey)) continue;
    destinations.set(groupKey, {
      id: null,
      groupKey,
      nick: itemAccountNick(item),
      password: itemAccountPassword(item),
      email: itemAccountEmail(item),
      note: itemAccountNote(item),
      categoryRebirth: itemAccountRebirth(item),
      customCategory: itemAccountCustomCategory(item),
    });
  }
  return [...destinations.values()].sort((left, right) => left.nick.localeCompare(right.nick, 'pt-BR'));
}

function renderItemAccountGroup(key, group) {
  const expanded = expandedItemAccounts.has(key) || Boolean(searchTerm.trim());
  const passwordVisible = revealedPasswords.has(key);
  const spaceCapacity = itemSpaceCapacity(group.categoryRebirth);
  const remainingSpaces = spaceCapacity ? Math.max(0, spaceCapacity - group.usedSpaces) : null;
  const spaces = remainingSpaces === null ? '' : `<div class="item-account-meta item-account-space"><span>Espa&ccedil;o</span><strong>${remainingSpaces}</strong></div>`;
  const unpublishedItems = group.items.filter((item) => !hasPublicationColor(item.publicationStatus)).length;
  const unpublishedCount = `<div class="item-account-unpublished"><strong>${unpublishedItems}</strong><span>${unpublishedItems === 1 ? 'item' : 'itens'} fora de an&uacute;ncio</span></div>`;
  const email = group.email ? `<div class="item-account-meta"><span>E-mail</span><strong>${escapeHtml(group.email)}</strong></div>` : '';
  const note = group.note ? `<div class="item-account-meta"><span>Observa&ccedil;&atilde;o</span><strong>${escapeHtml(group.note)}</strong></div>` : '';
  const rows = expanded ? `<ul class="item-account-items">${sortByRegistration(group.items, registrationTimes()).map(renderItemRow).join('')}</ul>` : '';
  const rebirth = rebirthOptions.find((option) => option.value === Number(group.categoryRebirth));
  const rebirthLabel = group.customCategory || rebirth?.label || 'Rebirth n\u00e3o informado';
  const deleteButton = `<button type="button" class="icon-button item-account-delete-button" data-delete-item-account="${escapeHtml(group.itemAccountId ?? key)}" aria-label="Excluir conta" title="Excluir conta e itens">${icon('trash')}</button>`;
  const emptyMessage = expanded && !group.items.length ? '<li class="item-account-empty">Nenhum item cadastrado nesta conta.</li>' : '';
  return `<article class="item-account-card"><div class="item-account-rebirth">${escapeHtml(rebirthLabel)}</div><header class="item-account-header"><div class="item-account-identity"><span class="item-account-caption">CONTA</span><h3>${escapeHtml(group.nick)}</h3><div class="item-account-password"><span>Senha</span><strong>${passwordVisible ? escapeHtml(group.password || 'N&atilde;o informada') : '&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;'}</strong><button type="button" class="password-toggle" data-reveal-item-password="${escapeHtml(key)}">${passwordVisible ? 'Ocultar' : 'Mostrar'}</button></div></div><div class="item-account-details">${email}${note}${spaces}${unpublishedCount}</div><div class="item-account-controls"><button type="button" class="secondary-button item-add-button" data-add-item-account="${escapeHtml(key)}">${icon('plus')} Adicionar item</button><button type="button" class="secondary-button item-expand-button" data-toggle-item-account="${escapeHtml(key)}" aria-expanded="${expanded}">${expanded ? 'Recolher' : 'Expandir'} ${icon('chevron')}</button>${deleteButton}</div></header>${rows ? rows.replace('<ul class="item-account-items">', `<ul class="item-account-items">${emptyMessage}`) : ''}</article>`;
}

function renderItems() {
  const items = filteredItems();
  const groups = new Map();
  const itemCountsByAccount = new Map();
  const itemRegistrationTimes = new Map();
  itemAccountGroups = groups;
  for (const item of data.items) {
    const key = itemAccountGroupKey(item);
    itemCountsByAccount.set(key, (itemCountsByAccount.get(key) ?? 0) + 1);
    const timestamp = registrationTimestamp(item, registrationTimes());
    if (timestamp !== null && (!itemRegistrationTimes.has(key) || timestamp < itemRegistrationTimes.get(key))) {
      itemRegistrationTimes.set(key, timestamp);
    }
  }
  const groupCreatedAt = (key, account = null) => {
    const timestamps = [
      itemRegistrationTimes.get(key),
      account ? registrationTimestamp(account, registrationTimes()) : null,
    ].filter((timestamp) => timestamp !== null && timestamp !== undefined);
    return timestamps.length ? Math.min(...timestamps) : undefined;
  };
  const activeQuery = normalizeSearchText(searchTerm);
  for (const account of data.itemAccounts) {
    const key = itemAccountGroupKey(account);
    if (activeQuery && !normalizeSearchText([account.nick, account.email, account.note, rebirthLabel(account)].join(' ')).includes(activeQuery)) continue;
    groups.set(key, { itemAccountId: account.id, createdAt: groupCreatedAt(key, account), nick: account.nick, password: account.password, email: account.email, note: account.note, categoryRebirth: account.categoryRebirth, customCategory: account.customCategory, usedSpaces: itemCountsByAccount.get(key) ?? 0, items: [] });
  }
  for (const item of items) {
    const nick = itemAccountNick(item);
    const password = itemAccountPassword(item);
    const categoryRebirth = itemAccountRebirth(item);
    const key = itemAccountGroupKey(item);
    if (!groups.has(key)) groups.set(key, { itemAccountId: item.itemAccountId ?? null, createdAt: groupCreatedAt(key), nick, password, email: itemAccountEmail(item), note: itemAccountNote(item), categoryRebirth, customCategory: itemAccountCustomCategory(item), usedSpaces: itemCountsByAccount.get(key) ?? 0, items: [] });
    const group = groups.get(key);
    group.email ||= itemAccountEmail(item);
    group.note ||= itemAccountNote(item);
    group.items.push(item);
  }
  const accountCards = sortByRegistration([...groups.values()], registrationTimes())
    .map((group) => renderItemAccountGroup(itemAccountGroupKey(group), group)).join('');
  const emptyState = `<div class="empty-state">${icon('box')}<strong>${searchTerm ? 'Nenhum item encontrado' : 'Nenhum item cadastrado'}</strong><span>${searchTerm ? 'Tente outro termo ou limpe a pesquisa.' : 'Cadastre uma conta para organizar seus brainrots.'}</span>${!searchTerm ? `<button class="button button-primary" data-action="add-item">${icon('plus')} Novo item</button>` : ''}</div>`;
  return `<section class="welcome-row"><div><div class="eyebrow"><span class="live-dot"></span> SEUS ITENS</div><h1>Brainrots</h1></div><button class="button button-primary" data-action="add-item">${icon('plus')} Novo item</button></section>
    <section class="panel full-table-panel"><div class="panel-heading"><div><h2>Itens cadastrados</h2><p>${items.length} item(ns) em ${groups.size} conta(s)</p></div></div>
      ${groups.size ? `<div class="item-account-list">${accountCards}</div>` : emptyState}
    </section>`;
}

function renderHistory(history = data.history) {
  if (!history.length) return '<div class="empty-inline">As alterações realizadas aparecerão aqui.</div>';
  const types = { listed: 'history-green', stock: 'history-blue', account: 'history-teal', warning: 'history-amber' };
  return `<div class="history-list">${history.map((entry) => {
    const timestamp = new Date(entry.time);
    const validTimestamp = !Number.isNaN(timestamp.getTime());
    const exactTime = validTimestamp ? timestamp.toLocaleString('pt-BR') : '';
    const isoTime = validTimestamp ? timestamp.toISOString() : '';
    const relative = validTimestamp ? relativeTime(entry.time) : 'hor&aacute;rio indispon&iacute;vel';
    const snapshot = entry.snapshot === undefined ? '' : `<details class="history-details"><summary>Ver informa&ccedil;&otilde;es completas</summary><pre>${escapeHtml(JSON.stringify(entry.snapshot, null, 2))}</pre></details>`;
    return `<div class="history-row"><span class="history-icon ${types[entry.type] ?? 'history-blue'}">${icon(entry.type === 'account' ? 'users' : entry.type === 'warning' ? 'clock' : entry.type === 'listed' ? 'upload' : 'box')}</span><div class="history-copy"><strong>${escapeHtml(entry.text)}</strong><span>${escapeHtml(entry.detail)}</span>${snapshot}</div><time datetime="${escapeHtml(isoTime)}" title="${escapeHtml(exactTime)}">${relative}</time></div>`;
  }).join('')}</div>`;
}

function renderHistoryPage() {
  return `<section class="welcome-row"><div><div class="eyebrow"><span class="live-dot"></span> RASTREABILIDADE</div><h1>Histórico</h1><p>Acompanhe as alterações feitas no seu inventário.</p></div></section><section class="panel activity-panel history-page"><div class="panel-heading"><div><h2>Todas as atividades</h2><p>${data.history.length} registro(s) salvo(s)</p></div><span class="heading-icon">${icon('clock')}</span></div>${renderHistory()}</section>`;
}

function renderBulkAccountEntry(index) {
  const label = index + 1;
  return `<fieldset class="bulk-account-entry" data-account-entry><legend>Conta ${label}</legend><button type="button" class="icon-button bulk-account-remove" data-remove-account-entry aria-label="Remover conta ${label}" ${index === 0 ? 'hidden' : ''}>${icon('trash')}</button><div class="credential-fields-grid"><label>Nick<input data-account-field="nick" required maxlength="60" autocomplete="username" placeholder="Nick da conta"></label><label>Senha (opcional)<span class="password-input-wrap"><input data-account-field="password" type="password" maxlength="120" autocomplete="new-password" placeholder="Senha da conta"><button type="button" class="password-input-toggle" data-toggle-form-password aria-pressed="false">Mostrar</button></span></label></div><button type="button" class="generate-credentials" data-generate-credentials>${icon('spark')} Gerar nick e senha aleat&oacute;rios</button><label>E-mail (opcional)<input data-account-field="email" type="text" maxlength="120" placeholder="E-mail ou identificador"></label><label>Observa&ccedil;&atilde;o (opcional)<input data-account-field="note" maxlength="200" placeholder="Anota&ccedil;&otilde;es sobre a conta"></label></fieldset>`;
}

function renderAccountForm(editing, bulkAccount, selectedType, rebirthItems = false) {
  const options = accountTypeOptions(selectedType);
  const fields = bulkAccount
    ? `<div class="account-form-fields" data-account-fields><div class="bulk-account-list" data-bulk-account-list data-next-index="1">${renderBulkAccountEntry(0)}</div><button type="button" class="secondary-button bulk-account-add" data-add-account-entry>${icon('plus')} Adicionar outra conta</button></div>`
    : `<div class="account-form-fields" data-account-fields ${editing || rebirthItems ? '' : 'hidden'}><div class="credential-fields-grid"><label>Nick<input name="nick" required maxlength="60" autocomplete="username" placeholder="Nick da conta" value="${escapeHtml(editing?.nick ?? editing?.name ?? '')}"></label><label>Senha (opcional)<span class="password-input-wrap"><input name="password" type="password" maxlength="120" autocomplete="new-password" placeholder="Senha da conta" value="${escapeHtml(editing?.password ?? '')}"><button type="button" class="password-input-toggle" data-toggle-form-password aria-pressed="false">Mostrar</button></span></label></div><button type="button" class="generate-credentials" data-generate-credentials>${icon('spark')} Gerar nick e senha aleat&oacute;rios</button><label>E-mail (opcional)<input name="email" type="text" maxlength="120" placeholder="E-mail ou identificador" value="${escapeHtml(editing?.email ?? '')}"></label><label>Observa&ccedil;&atilde;o (opcional)<input name="note" maxlength="200" placeholder="Anota&ccedil;&otilde;es sobre a conta" value="${escapeHtml(editing?.note ?? '')}"></label></div>`;
  return `${rebirthItems ? '' : `<label>Tipo da conta<select name="accountType" required>${options}</select></label>`}${fields}`;
}

function renderMoveItemModal(item) {
  const sourceGroupKey = itemAccountGroupKey(item);
  const destinations = itemAccountDestinations(sourceGroupKey);
  const options = destinations.map((destination) => {
    const token = destination.id ?? destination.groupKey;
    const category = destination.customCategory || (destination.categoryRebirth ? `Rebirth ${destination.categoryRebirth}` : 'Categoria não informada');
    return `<option value="${escapeHtml(token)}">${escapeHtml(destination.nick)} · ${escapeHtml(category)}</option>`;
  }).join('');
  return `<div class="modal-backdrop" data-close-modal><section class="modal move-item-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-heading"><div><span class="modal-kicker">GERENCIAMENTO DE ITENS</span><h2 id="modal-title">Mover Brainrot</h2></div><button class="icon-button" data-close-modal aria-label="Fechar">${icon('close')}</button></div><form id="move-item-form" data-move-item-id="${escapeHtml(item.id)}"><p class="move-item-description">Selecione a conta de destino para <strong>${escapeHtml(item.brainrotName || item.name)}</strong>. Os demais dados do Brainrot ser&atilde;o preservados.</p>${destinations.length ? `<label>Conta de destino<select name="destination" required><option value="" selected disabled>Selecione uma conta</option>${options}</select></label>` : '<div class="empty-inline">N&atilde;o h&aacute; outra conta cadastrada para receber este Brainrot.</div>'}<div class="modal-actions"><button type="button" class="secondary-button" data-close-modal>Cancelar</button><button type="submit" class="button button-primary" ${destinations.length ? '' : 'disabled'}>Mover item</button></div></form></section></div>`;
}

function renderNewItemAccountForm() {
  return `<label>Tipo da conta<select name="accountType" required>${accountTypeOptions()}</select></label><div class="credential-fields-grid"><label>Nick da conta<input name="nick" required maxlength="60" autocomplete="username" placeholder="Ex.: MAG0BRUX0"></label><label>Senha da conta (opcional)<span class="password-input-wrap"><input name="password" type="password" maxlength="120" autocomplete="new-password" placeholder="Senha da conta"><button type="button" class="password-input-toggle" data-toggle-form-password aria-pressed="false">Mostrar</button></span></label></div><div class="credential-fields-grid item-account-optional-fields"><label>E-mail (opcional)<input name="email" type="text" maxlength="120" placeholder="E-mail ou identificador"></label><label>Observa&ccedil;&atilde;o (opcional)<input name="note" maxlength="200" placeholder="Observa&ccedil;&atilde;o da conta"></label></div>`;
}

function renderModal() {
  if (!modal) return '';
  if (modal.kind === 'move-item') {
    const item = data.items.find((record) => record.id === modal.id);
    return item ? renderMoveItemModal(item) : '';
  }
  const isItemAccount = modal.kind === 'item-account';
  const isAccount = modal.kind === 'account';
  const bulkAccount = isAccount && modal.bulk === true;
  const editing = modal.id ? (isItemAccount ? data.itemAccounts.find((record) => record.id === modal.id) : isAccount ? data.accounts.find((record) => record.id === modal.id) : data.items.find((record) => record.id === modal.id)) : null;
  const rebirthItems = isAccount && Boolean(modal.rebirthItems || isRebirthItemsAccount(editing));
  const selectedCategory = editing?.categoryRebirth ?? modal.categoryRebirth;
  const selectedAccountType = isAccount
    ? editing?.customCategory
      ? `custom:${editing.customCategory}`
      : modal.accountCategory
        ? `custom:${modal.accountCategory}`
        : Number.isInteger(Number(selectedCategory)) && Number(selectedCategory) >= 10 && Number(selectedCategory) <= 19
          ? `rebirth:${Number(selectedCategory)}`
          : ''
    : '';
  const editingItemAccount = editing && !isAccount && !isItemAccount ? accountFor(editing) : null;
  const itemAccount = !isAccount && !isItemAccount ? (editing ? {
    nick: itemAccountNick(editing),
    password: itemAccountPassword(editing),
    email: itemAccountEmail(editing),
    note: itemAccountNote(editing),
    categoryRebirth: itemAccountRebirth(editing),
    customCategory: itemAccountCustomCategory(editing),
  } : modal.account ?? {}) : {};
  const itemRebirthField = itemAccount.customCategory && !itemAccount.categoryRebirth
    ? `<input type="hidden" name="categoryRebirth" value=""><input type="hidden" name="customCategory" value="${escapeHtml(itemAccount.customCategory)}">`
    : `<label>Tipo da conta<select name="categoryRebirth" required><option value="" disabled ${itemAccount.categoryRebirth ? '' : 'selected'}>Selecione uma op&ccedil;&atilde;o</option>${rebirthOptions.map((option) => `<option value="${option.value}" ${Number(itemAccount.categoryRebirth) === option.value ? 'selected' : ''}>${option.label}</option>`).join('')}</select></label>`;
  const selectedEffects = !isAccount && !isItemAccount && editing ? effectsForItem(editing, effectCatalog) : [];
  const selectedMutations = !isAccount && !isItemAccount && editing
    ? selectedMutationsFromValue(JSON.stringify(editing.mutations ?? []))
    : [];
  const selectedBrainrot = (editing?.brainrotId ? brainrotCatalog.find((entry) => entry.id === editing.brainrotId) : null) ?? editing?.brainrot ?? null;
  const title = editing ? `Editar ${isAccount || isItemAccount ? 'conta' : 'item'}` : bulkAccount ? 'Novas contas' : `Nova ${isAccount || isItemAccount ? 'conta' : 'item'}`;
  const brainrotName = selectedBrainrot?.name ?? editing?.brainrotName ?? editing?.name ?? '';
  const brainrotIncome = Number(editing?.brainrotIncome ?? selectedBrainrot?.income ?? 0);
  const itemEditorMarkup = `<div class="item-editor-layout">
    <div class="item-editor-fields">${itemRebirthField}
      <div class="credential-fields-grid"><label>Nick da conta<input name="accountNick" required maxlength="60" autocomplete="username" placeholder="Ex.: MAG0BRUX0" value="${escapeHtml(editing?.accountNick ?? itemAccount.nick ?? editingItemAccount?.nick ?? editingItemAccount?.name ?? '')}"></label><label>Senha da conta (opcional)<span class="password-input-wrap"><input name="accountPassword" type="password" maxlength="120" autocomplete="new-password" placeholder="Senha da conta" value="${escapeHtml(editing?.accountPassword ?? itemAccount.password ?? editingItemAccount?.password ?? '')}"><button type="button" class="password-input-toggle" data-toggle-form-password aria-pressed="false">Mostrar</button></span></label></div>
      <div class="credential-fields-grid item-account-optional-fields"><label>E-mail (opcional)<input name="accountEmail" type="text" maxlength="120" placeholder="E-mail ou identificador" value="${escapeHtml(editing?.accountEmail ?? itemAccount.email ?? editingItemAccount?.email ?? '')}"></label><label>Observa&ccedil;&atilde;o (opcional)<input name="accountNote" maxlength="200" placeholder="Observa&ccedil;&atilde;o da conta" value="${escapeHtml(editing?.accountNote ?? itemAccount.note ?? editingItemAccount?.note ?? '')}"></label></div>
      <div class="item-form-grid"><label>BRAINROT${renderBrainrotPicker(selectedBrainrot, editing?.brainrotName ?? editing?.name ?? '')}</label><label>INCOME BASE / S<input name="brainrotIncome" type="number" min="0" step="any" placeholder="INCOME BASE / S" value="${escapeHtml(String(editing?.brainrotIncome ?? selectedBrainrot?.income ?? ''))}"></label><label class="modifier-field">MUTAÇÕES E EFEITOS${renderModifierPicker(selectedEffects, selectedMutations, editing?.modifierOrder ?? [])}</label></div>
      ${renderModifierCopyRow(brainrotName, brainrotIncome, selectedEffects, selectedMutations, editing?.modifierOrder ?? [])}
    </div>
    ${renderModifierPreview(selectedBrainrot, brainrotName, brainrotIncome, selectedEffects, selectedMutations, editing?.modifierOrder ?? [])}
  </div>`;
  return `<div class="modal-backdrop" data-close-modal><section class="modal ${!isAccount && !isItemAccount ? 'item-editor-modal' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-heading"><div><span class="modal-kicker">${isAccount ? 'GERENCIAMENTO DE CONTAS' : 'GERENCIAMENTO DE ITENS'}</span><h2 id="modal-title">${title}</h2></div><button class="icon-button" data-close-modal aria-label="Fechar">${icon('close')}</button></div>
    <form id="record-form" data-kind="${isItemAccount ? 'item-account' : isAccount ? 'account' : 'item'}" data-id="${editing?.id ?? ''}" data-bulk="${bulkAccount}" data-rebirth-items="${rebirthItems}">
      ${isItemAccount ? renderNewItemAccountForm() : isAccount ? renderAccountForm(editing, bulkAccount, selectedAccountType, rebirthItems) : itemEditorMarkup}
      <div class="modal-actions">${editing ? `<button type="button" class="danger-button" data-delete-${isAccount ? 'account' : 'item'}="${editing.id}">${icon('trash')} Excluir</button>` : '<span></span>'}<button type="button" class="secondary-button" data-close-modal>Cancelar</button><button type="submit" class="button button-primary">${editing ? 'Salvar alteracoes' : 'Cadastrar'}</button></div>
    </form></section></div>`;
}

function render() {
  if (!currentUser || !cloudReady) {
    renderAuthPage(Boolean(currentUser && !cloudReady));
    return;
  }
  const pages = { dashboard: renderDashboard, search: renderSearchResults, accounts: renderAccounts, 'accounts-items': renderAccounts, 'items-rebirth': renderAccounts, items: renderItems, history: renderHistoryPage };
  const currentPage = pages[page]();
  const navItems = [['dashboard', 'Visão Geral', 'grid'], ['accounts', 'Contas Rebirth', 'users'], ['accounts-items', 'Contas com Itens', 'users'], ['items-rebirth', 'Brainrots Para Rebirth', 'game'], ['items', 'Brainrots', 'box'], ['history', 'Histórico', 'clock']];
  document.querySelector('#app').innerHTML = `<div class="app-shell"><aside class="sidebar"><div class="workspace-label">ESPAÇO DE TRABALHO</div><nav class="primary-nav">${navItems.map(([id, label, symbol]) => `<button class="nav-link ${page === id ? 'active' : ''}" data-page="${id}" aria-label="${label}">${icon(symbol)}<span>${label}</span></button>`).join('')}</nav></aside>
    <main class="main-area"><header class="topbar"><div class="breadcrumb"><span>Espaço de trabalho</span>${icon('chevron')}<strong>${page === 'search' ? 'Busca global' : navItems.find(([id]) => id === page)?.[1] ?? 'Visão Geral'}</strong></div><div class="topbar-actions"><label class="search-box">${icon('search')}<input id="global-search" type="search" placeholder="Buscar itens, contas..." value="${escapeHtml(searchTerm)}"><kbd>Ctrl K</kbd></label><button type="button" class="secondary-button auth-sign-out" data-sign-out>Sair</button></div></header><div class="content-area">${currentPage}</div></main></div>${renderModal()}<div class="toast" role="status"></div>`;
}

function showToast(message, isError = false) {
  const toast = document.querySelector('.toast');
  toast.textContent = message;
  toast.className = `toast visible ${isError ? 'toast-error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
}

function createAccountCategory(input) {
  const category = input.value.trim();
  if (!category) {
    showToast('Digite o nome da categoria.', true);
    input.focus();
    return;
  }
  const existing = accountCategories().find((entry) => normalizedSearch(entry) === normalizedSearch(category));
  if (existing) {
    showToast('Essa categoria já existe.');
    input.focus();
    return;
  }
  data.accountCategories.push(category);
  data.accountCategoryOrder.push(category);
  if (page === 'accounts' && !isRebirthItemsCategory(category)) data.rebirthAccountCategories.push(category);
  addHistory('Categoria criada', category, 'account', { categoria: category, ordem: structuredClone(data.accountCategoryOrder) });
  if (isRebirthItemsCategory(category)) page = 'items-rebirth';
  accountCategoryInputOpen = false;
  persist();
  render();
  showToast('Categoria criada.');
}

function openModal(kind, id = null, options = {}) {
  modal = { kind, id, ...options };
  render();
  document.querySelector(options.bulk
    ? '.modal [data-account-field="nick"]'
    : options.rebirthItems
      ? '.modal input[name="nick"]'
      : kind === 'account'
        ? '.modal select[name="accountType"]'
        : kind === 'move-item'
          ? '.modal select[name="destination"]'
          : '.modal input')?.focus();
}

function moveItemToAccount(itemId, destinationToken) {
  const item = data.items.find((record) => record.id === itemId);
  if (!item) {
    showToast('Não foi possível localizar o Brainrot para mover.', true);
    return;
  }
  const sourceGroupKey = itemAccountGroupKey(item);
  const destination = itemAccountDestinations(sourceGroupKey)
    .find((entry) => (entry.id ?? entry.groupKey) === destinationToken);
  if (!destination) {
    showToast('A conta de destino não está mais disponível. Atualize a página e tente novamente.', true);
    return;
  }
  let destinationAccount = destination.id
    ? data.itemAccounts.find((account) => account.id === destination.id)
    : null;
  if (!destinationAccount) {
    destinationAccount = {
      id: makeId(),
      createdAt: itemAccountCreatedAt(destination.groupKey),
      nick: destination.nick,
      password: destination.password,
      email: destination.email,
      note: destination.note,
      categoryRebirth: destination.categoryRebirth,
      customCategory: destination.customCategory,
    };
    data.itemAccounts.unshift(destinationAccount);
  }
  const source = {
    nick: itemAccountNick(item),
    password: itemAccountPassword(item),
    email: itemAccountEmail(item),
    note: itemAccountNote(item),
    categoryRebirth: itemAccountRebirth(item),
    customCategory: itemAccountCustomCategory(item),
  };
  const previous = structuredClone(item);
  const updatedItem = {
    ...item,
    itemAccountId: destinationAccount.id,
    accountNick: destinationAccount.nick,
    accountPassword: destinationAccount.password,
    accountEmail: destinationAccount.email,
    accountNote: destinationAccount.note,
    categoryRebirth: destinationAccount.categoryRebirth ?? null,
    customCategory: destinationAccount.customCategory ?? '',
  };
  delete updatedItem.accountId;
  const index = data.items.findIndex((record) => record.id === itemId);
  data.items[index] = updatedItem;
  addHistory(
    `Brainrot movido: ${updatedItem.brainrotName || updatedItem.name}`,
    `${source.nick} → ${destinationAccount.nick}`,
    'stock',
    { origem: source, destino: structuredClone(destinationAccount), itemAnterior: previous, itemAtualizado: structuredClone(updatedItem) },
  );
  modal = null;
  persist();
  render();
  showToast('Brainrot movido para a outra conta.');
}

function deleteRecord(kind, id) {
  let confirmationMessage;
  if (kind === 'item-account') {
    const savedAccount = data.itemAccounts.find((account) => account.id === id);
    const groupKey = savedAccount ? itemAccountGroupKey(savedAccount) : id;
    const linkedItems = data.items.filter((item) => (savedAccount && item.itemAccountId === savedAccount.id) || itemAccountGroupKey(item) === groupKey);
    confirmationMessage = `Excluir a conta de itens "${savedAccount?.nick ?? 'Conta'}" e seus ${linkedItems.length} item(ns)?`;
  } else if (kind === 'account') {
    const account = data.accounts.find((record) => record.id === id);
    const linkedItems = data.items.filter((item) => item.accountId === id);
    confirmationMessage = `Excluir a conta "${account?.nick ?? account?.name ?? 'Conta'}" e seus ${linkedItems.length} item(ns) vinculados?`;
  } else {
    const item = data.items.find((record) => record.id === id);
    confirmationMessage = `Excluir o item "${item?.name ?? 'Item'}"?`;
  }
  if (!window.confirm(`${confirmationMessage}\n\nEsta ação não pode ser desfeita.`)) return;

  if (kind === 'item-account') {
    const savedAccount = data.itemAccounts.find((account) => account.id === id);
    const groupKey = savedAccount ? itemAccountGroupKey(savedAccount) : id;
    const linkedItems = data.items.filter((item) => (savedAccount && item.itemAccountId === savedAccount.id) || itemAccountGroupKey(item) === groupKey);
    data.items = data.items.filter((item) => !linkedItems.includes(item));
    data.itemAccounts = data.itemAccounts.filter((account) => account.id !== savedAccount?.id && itemAccountGroupKey(account) !== groupKey);
    addHistory('Conta de itens removida', `${savedAccount?.nick ?? 'Conta'} · ${linkedItems.length} item(ns) removido(s)`, 'account', { conta: savedAccount ?? null, itens: structuredClone(linkedItems) });
  } else if (kind === 'account') {
    const linkedItems = data.items.filter((item) => item.accountId === id);
    const account = data.accounts.find((record) => record.id === id);
    data.items = data.items.filter((item) => item.accountId !== id);
    data.accounts = data.accounts.filter((record) => record.id !== id);
    addHistory('Conta removida', `${account?.name ?? 'Conta'} · ${linkedItems.length} item(ns) removido(s)`, 'account', { conta: account ?? null, itens: structuredClone(linkedItems) });
  } else {
    const item = data.items.find((record) => record.id === id);
    const account = item && accountFor(item);
    if (item) {
      const groupKey = itemAccountGroupKey(item);
      let savedAccount = data.itemAccounts.find((entry) => entry.id === item.itemAccountId || itemAccountGroupKey(entry) === groupKey);
      if (!savedAccount) {
        savedAccount = { id: makeId(), createdAt: itemAccountCreatedAt(groupKey), nick: itemAccountNick(item), password: itemAccountPassword(item), email: itemAccountEmail(item), note: itemAccountNote(item), categoryRebirth: itemAccountRebirth(item) || null, customCategory: itemAccountCustomCategory(item) };
        data.itemAccounts.push(savedAccount);
      }
      data.items = data.items.map((entry) => itemAccountGroupKey(entry) === groupKey ? { ...entry, itemAccountId: savedAccount.id } : entry);
    }
    data.items = data.items.filter((record) => record.id !== id);
    addHistory('Item removido', `${item?.name ?? 'Item'} · ${account?.name ?? (item ? itemAccountNick(item) : 'Conta')}`, 'warning', { item: item ?? null, conta: account ?? null });
  }
  modal = null;
  persist();
  render();
  showToast(`${kind === 'account' || kind === 'item-account' ? 'Conta' : 'Item'} removido com sucesso.`);
}

function saveForm(form) {
  const values = Object.fromEntries(new FormData(form));
  const isItemAccount = form.dataset.kind === 'item-account';
  const isAccount = form.dataset.kind === 'account';
  const id = form.dataset.id;
  if (isItemAccount) {
    const nick = values.nick.trim();
    const accountType = String(values.accountType ?? '');
    const isCustomType = accountType.startsWith('custom:');
    const rebirth = accountType.startsWith('rebirth:') ? Number(accountType.slice('rebirth:'.length)) : null;
    if ((!isCustomType && !rebirthOptions.some((option) => option.value === rebirth))
      || (isCustomType && !accountCategories().includes(accountType.slice('custom:'.length)))) {
      showToast('Selecione uma categoria válida para a conta.', true);
      form.elements.accountType.focus();
      return;
    }
    const customCategory = isCustomType ? accountType.slice('custom:'.length) : '';
    const record = {
      id: makeId(),
      createdAt: Date.now(),
      nick,
      password: values.password,
      email: (values.email ?? '').trim(),
      note: (values.note ?? '').trim(),
      categoryRebirth: rebirth,
      customCategory,
    };
    data.itemAccounts.unshift(record);
    expandedItemAccounts.add(itemAccountGroupKey(record));
    addHistory('Nova conta cadastrada', `${record.nick} · ${customCategory || `Rebirth ${rebirth}`}`, 'account', { conta: structuredClone(record) });
    page = 'items';
    searchTerm = '';
  } else if (isAccount) {
    const rebirthItems = form.dataset.rebirthItems === 'true';
    const isCustomType = !rebirthItems && String(values.accountType ?? '').startsWith('custom:');
    const customCategory = rebirthItems ? '' : isCustomType ? String(values.accountType).slice('custom:'.length) : '';
    const categoryRebirth = rebirthItems ? null : isCustomType
      ? data.accounts.find((account) => account.id === id)?.categoryRebirth ?? null
      : Number(String(values.accountType ?? '').slice('rebirth:'.length));
    const rebirth = categoryRebirth ?? 0;
    if (form.dataset.bulk === 'true') {
      const createdAt = Date.now();
      const records = [...form.querySelectorAll('[data-account-entry]')].map((entry, index) => {
        const field = (name) => entry.querySelector(`[data-account-field="${name}"]`).value.trim();
        const nick = field('nick');
        return {
          id: makeId(),
          createdAt: createdAt + index,
          name: nick,
          nick,
          password: entry.querySelector('[data-account-field="password"]').value,
          email: field('email'),
          categoryRebirth,
          rebirth,
          note: field('note'),
          customCategory,
          rebirthItemsAccount: rebirthItems,
        };
      });
      data.accounts.push(...records);
      addHistory(
        records.length === 1 ? 'Nova conta cadastrada' : `${records.length} novas contas cadastradas`,
        `${records.slice(0, 3).map((record) => record.nick).join(', ')}${records.length > 3 ? ', ...' : ''} · ${customCategory || (rebirthItems ? 'Itens para Rebirth' : `Rebirth ${categoryRebirth}`)}`,
        'account',
        { contas: structuredClone(records) },
      );
      selectedAccountCategory = records[0]?.customCategory || null;
      selectedRebirth = selectedAccountCategory ? null : categoryRebirth;
      searchTerm = '';
      page = rebirthItems ? 'items-rebirth' : customCategory ? (isRebirthItemsCategory(customCategory) ? 'items-rebirth' : accountCategoryPage(customCategory)) : 'accounts';
    } else {
      const nick = values.nick.trim();
      const previous = data.accounts.find((account) => account.id === id);
      const record = { ...previous, id: id || makeId(), createdAt: previous ? previous.createdAt ?? registrationTimestamp(previous, registrationTimes()) : Date.now(), name: nick, nick, password: values.password, email: (values.email ?? '').trim(), categoryRebirth, rebirth, note: (values.note ?? '').trim(), customCategory, rebirthItemsAccount: rebirthItems };
      const index = data.accounts.findIndex((account) => account.id === id);
      if (index >= 0) {
        const previous = structuredClone(data.accounts[index]);
        data.accounts[index] = record;
        addHistory('Conta atualizada', `${record.nick} · ${customCategory || (rebirthItems ? 'Itens para Rebirth' : `Rebirth ${categoryRebirth}`)}`, 'account', { antes: previous, depois: structuredClone(record) });
      } else {
        data.accounts.push(record);
        addHistory('Nova conta cadastrada', `${record.nick} · ${customCategory || (rebirthItems ? 'Itens para Rebirth' : `Rebirth ${categoryRebirth}`)}`, 'account', { conta: structuredClone(record) });
      }
      selectedAccountCategory = record.customCategory || null;
      selectedRebirth = selectedAccountCategory ? null : categoryRebirth;
      searchTerm = '';
      page = rebirthItems ? 'items-rebirth' : customCategory ? (isRebirthItemsCategory(customCategory) ? 'items-rebirth' : accountCategoryPage(customCategory)) : 'accounts';
    }
  } else {
    const previous = data.items.find((item) => item.id === id);
    const accountId = previous?.accountId;
    const selectedBrainrot = selectedBrainrotFromValue(values.brainrot ?? '');
    const selectedMutations = selectedMutationsFromValue(values.mutations ?? '');
    const modifierOrder = modifierOrderFromValue(values.modifierOrder ?? '');
    const brainrotName = selectedBrainrot?.name ?? String(values.brainrotSearch ?? '').trim();
    const rawBrainrotIncome = values.brainrotIncome !== undefined ? String(values.brainrotIncome).trim() : '';
    const brainrotIncome = rawBrainrotIncome ? Number(rawBrainrotIncome) : Number(selectedBrainrot?.income ?? previous?.brainrotIncome ?? 0);
    const record = {
      ...previous,
      id: id || makeId(),
      createdAt: previous ? previous.createdAt ?? registrationTimestamp(previous, registrationTimes()) : Date.now(),
      name: brainrotName,
      categoryRebirth: values.categoryRebirth ? Number(values.categoryRebirth) : null,
      customCategory: values.customCategory ?? itemAccountCustomCategory(previous ?? {}),
      value: previous?.value ?? '',
      effects: selectedEffectsFromValue(values.effects ?? ''),
      brainrot: selectedBrainrot,
      brainrotId: selectedBrainrot?.id ?? '',
      brainrotName,
      brainrotIncome: Number.isFinite(brainrotIncome) ? brainrotIncome : 0,
      brainrotIncomeRaw: rawBrainrotIncome || selectedBrainrot?.incomeRaw || '',
      mutations: selectedMutations,
      modifierOrder,
      accountNick: values.accountNick.trim(),
      accountPassword: values.accountPassword,
      accountEmail: (values.accountEmail ?? '').trim(),
      accountNote: (values.accountNote ?? '').trim(),
      ...(accountId ? { accountId } : {}),
      quantity: previous?.quantity ?? 1,
      minStock: previous?.minStock ?? 0,
      status: previous?.status ?? 'unlisted',
    };
    const profileKey = itemAccountGroupKey(record);
    let itemAccount = previous?.itemAccountId ? data.itemAccounts.find((entry) => entry.id === previous.itemAccountId) : null;
    itemAccount ??= data.itemAccounts.find((entry) => itemAccountGroupKey(entry) === profileKey);
    if (!itemAccount) {
      itemAccount = { id: makeId(), createdAt: itemAccountCreatedAt(profileKey, null, record), nick: record.accountNick, password: record.accountPassword, email: record.accountEmail, note: record.accountNote, categoryRebirth: record.categoryRebirth, customCategory: record.customCategory };
      data.itemAccounts.push(itemAccount);
    } else {
      Object.assign(itemAccount, { nick: record.accountNick, password: record.accountPassword, email: record.accountEmail, note: record.accountNote, categoryRebirth: record.categoryRebirth, customCategory: record.customCategory });
    }
    record.itemAccountId = itemAccount.id;
    const effectNames = record.effects.map((effect) => effect.name).join(', ');
    const mutationNames = record.mutations?.map((mutation) => mutation.name).join(', ') ?? '';
    const itemHistoryDetail = `${itemAccountNick(record)} · ${record.name}${record.value ? ` [${record.value}]` : ''}${record.brainrotName ? ` · Brainrot: ${record.brainrotName}` : ''}${effectNames ? ` · Efeitos: ${effectNames}` : ''}${mutationNames ? ` · Mutações: ${mutationNames}` : ''}`;
    const index = data.items.findIndex((item) => item.id === id);
    if (index >= 0) {
      data.items[index] = record;
      addHistory(`Item atualizado: ${record.name}`, itemHistoryDetail, 'stock', { antes: structuredClone(previous), depois: structuredClone(record) });
    } else {
      data.items.unshift(record);
      addHistory('Novo item cadastrado', itemHistoryDetail, 'stock', { item: structuredClone(record) });
    }
  }
  modal = null;
  persist();
  render();
  showToast(form.dataset.bulk === 'true' ? 'Contas salvas com sucesso.' : `${isAccount || isItemAccount ? 'Conta' : 'Item'} salvo com sucesso.`);
}

function normalizeHeader(value) {
  return String(value ?? '').replace(/^\uFEFF/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}

function parseCsv(text) {
  const records = [];
  let commas = 0;
  let semicolons = 0;
  let inHeaderQuote = false;
  for (let index = 0; index < text.length && text[index] !== '\n' && text[index] !== '\r'; index += 1) {
    if (text[index] === '"' && text[index + 1] === '"' && inHeaderQuote) {
      index += 1;
    } else if (text[index] === '"') {
      inHeaderQuote = !inHeaderQuote;
    } else if (!inHeaderQuote && text[index] === ',') {
      commas += 1;
    } else if (!inHeaderQuote && text[index] === ';') {
      semicolons += 1;
    }
  }
  const delimiter = semicolons > commas ? ';' : ',';
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.length === 0) {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      row.push(cell);
      records.push(row);
      row = [];
      cell = '';
      if (char === '\r' && text[index + 1] === '\n') index += 1;
    } else {
      cell += char;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    records.push(row);
  }
  const headers = (records.shift() ?? []).map(normalizeHeader);
  return records.filter((record) => record.some((value) => value.trim())).map((record) => Object.fromEntries(headers.map((header, index) => [header, record[index] ?? ''])));
}

async function importSpreadsheet(file) {
  try {
    let rows;
    if (file.name.toLocaleLowerCase('pt-BR').endsWith('.csv')) {
      rows = parseCsv(await file.text());
    } else {
      const [sheet] = await readXlsxFile(file);
      const [rawHeaders, ...values] = sheet?.data ?? [];
      if (!rawHeaders) throw new Error('A planilha não possui abas ou cabeçalho.');
      const headers = rawHeaders.map(normalizeHeader);
      rows = values.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])));
    }
    if (!rows.length) throw new Error('A primeira aba está vazia.');
    let imported = 0;
    let skipped = 0;
    const createdAccounts = [];
    const relatedAccounts = new Map();
    const importedItems = [];
    const importTime = Date.now();
    for (const raw of rows) {
      const row = Object.fromEntries(Object.entries(raw).map(([key, value]) => [normalizeHeader(key), value]));
      const name = String(row.item ?? row.nome ?? row['nome do item'] ?? row.produto ?? '').trim();
      if (!name) {
        skipped += 1;
        continue;
      }
      const accountName = String(row.conta ?? row.account ?? 'Conta importada').trim() || 'Conta importada';
      let account = data.accounts.find((record) => normalizeHeader(record.nick ?? record.name) === normalizeHeader(accountName));
      if (!account) {
        const rebirth = Number(row.rebirth) || 0;
        account = { id: makeId(), createdAt: importTime + imported, name: accountName, nick: accountName, email: '', password: '', game: String(row.jogo ?? row.game ?? 'Não informado').trim() || 'Não informado', categoryRebirth: Number.isInteger(rebirth) && rebirth >= 10 && rebirth <= 19 ? rebirth : null, rebirth, note: 'Criada durante importação' };
        data.accounts.push(account);
        createdAccounts.push(account);
      }
      relatedAccounts.set(account.id, account);
      const quantity = Math.max(0, Number(row.quantidade ?? row.quantity ?? row.estoque ?? 1) || 0);
      const minStock = Math.max(0, Number(row['estoque minimo'] ?? row['min stock'] ?? row.reposicao ?? 1) || 0);
      const rawStatus = normalizeHeader(row.status ?? '');
      const importedItem = {
        id: makeId(),
        createdAt: importTime + imported,
        name,
        category: String(row.categoria ?? row.category ?? 'Outro').trim() || 'Outro',
        rarity: String(row.raridade ?? row.rarity ?? 'Comum').trim() || 'Comum',
        accountId: account.id,
        quantity,
        minStock,
        status: rawStatus.includes('anunciado') && !rawStatus.includes('nao') ? 'listed' : 'unlisted',
      };
      data.items.push(importedItem);
      importedItems.push(importedItem);
      imported += 1;
    }
    if (!imported) throw new Error('Nenhuma linha válida. Informe uma coluna Nome ou Item.');
    addHistory('Planilha importada', `${imported} item(ns) · ${file.name}${skipped ? ` · ${skipped} linha(s) ignorada(s)` : ''}`, 'stock', {
      arquivo: file.name,
      contasCriadas: structuredClone(createdAccounts),
      contasRelacionadas: structuredClone([...relatedAccounts.values()]),
      itensImportados: structuredClone(importedItems),
      linhasIgnoradas: skipped,
    });
    persist();
    page = 'items';
    searchTerm = '';
    render();
    showToast(`${imported} item(ns) importado(s)${skipped ? ` · ${skipped} linha(s) ignorada(s)` : ''}.`);
  } catch (error) {
    console.error('Falha ao importar planilha.', error);
    showToast(`Não foi possível importar: ${error.message}`, true);
  }
}

document.querySelector('#app').addEventListener('click', (event) => {
  const target = event.target.closest('button, a, [data-close-modal]');
  if (!target) return;
  if (target.hasAttribute('data-edit-preview-income')) {
    startPreviewIncomeEdit(target);
    return;
  }
  if (target.hasAttribute('data-save-preview-income')) {
    savePreviewIncome(target);
    return;
  }
  if (target.hasAttribute('data-save-brainrot-preview')) {
    downloadBrainrotPreview(target);
    return;
  }
  if (target.hasAttribute('data-cancel-preview-income')) {
    cancelPreviewIncomeEdit(target);
    return;
  }
  if (target.hasAttribute('data-copy-modifier-presentation')) {
    copyModifierPresentation(target);
    return;
  }
  if (target.hasAttribute('data-sign-out')) {
    if (supabase) {
      clearTimeout(syncTimer);
      syncCloudData().finally(() => supabase.auth.signOut());
    }
    return;
  }
  if (target.matches('[data-close-modal]')) {
    if (target.classList.contains('modal-backdrop') && event.target !== target) return;
    modal = null;
    render();
    return;
  }
  if (target.dataset.page) {
    revealedPasswords.clear();
    page = target.dataset.page;
    accountCategoryInputOpen = false;
    searchTerm = '';
    if (['accounts', 'accounts-items', 'items-rebirth'].includes(page)) {
      selectedRebirth = null;
      selectedAccountCategory = null;
    }
    render();
    return;
  }
  if (target.dataset.action === 'add-account') {
    const bulk = target.hasAttribute('data-bulk-account');
    if (target.hasAttribute('data-rebirth-items-account')) return openModal('account', null, { rebirthItems: true });
    return openModal('account', null, bulk ? { bulk: true, categoryRebirth: selectedRebirth, accountCategory: selectedAccountCategory ?? '' } : {});
  }
  if (target.dataset.action === 'add-category') {
    accountCategoryInputOpen = true;
    render();
    document.querySelector('[data-account-category-name]')?.focus();
    return;
  }
  if (target.hasAttribute('data-create-account-category')) {
    const input = document.querySelector('[data-account-category-name]');
    if (input) createAccountCategory(input);
    return;
  }
  if (target.hasAttribute('data-cancel-account-category')) {
    accountCategoryInputOpen = false;
    render();
    return;
  }
  if (target.dataset.action === 'add-item') return openModal('item-account');
  if (target.hasAttribute('data-delete-account-category')) {
    const category = target.dataset.deleteAccountCategory;
    const linkedAccounts = data.accounts.filter((account) => account.customCategory === category);
    if (!window.confirm(`Remover a categoria “${category}”?${linkedAccounts.length ? ` ${linkedAccounts.length} conta(s) ficarão sem categoria personalizada.` : ''}`)) return;
    const previousOrder = structuredClone(data.accountCategoryOrder);
    data.accountCategories = data.accountCategories.filter((entry) => entry !== category);
    data.accountCategoryOrder = data.accountCategoryOrder.filter((entry) => entry !== category);
    data.rebirthAccountCategories = data.rebirthAccountCategories.filter((entry) => entry !== category);
    data.accounts = data.accounts.map((account) => account.customCategory === category ? { ...account, customCategory: '' } : account);
    addHistory('Categoria removida', `${category} · ${linkedAccounts.length} conta(s) atualizada(s)`, 'account', {
      categoria: category,
      contas: structuredClone(linkedAccounts),
      ordemAntes: previousOrder,
      ordemDepois: structuredClone(data.accountCategoryOrder),
    });
    if (selectedAccountCategory === category) selectedAccountCategory = null;
    persist();
    render();
    showToast('Categoria removida.');
    return;
  }
  if (target.hasAttribute('data-open-account-category')) {
    revealedPasswords.clear();
    accountCategoryInputOpen = false;
    page = target.dataset.categoryPage || 'accounts-items';
    selectedAccountCategory = target.dataset.openAccountCategory;
    selectedRebirth = null;
    render();
    return;
  }
  if (target.hasAttribute('data-move-account-category')) {
    const category = target.dataset.moveAccountCategory;
    const direction = Number(target.dataset.categoryDirection);
    const previousOrder = structuredClone(data.accountCategoryOrder);
    if (moveAccountCategory(category, direction)) {
      addHistory('Ordem das categorias alterada', `${category} movida ${direction < 0 ? 'para cima' : 'para baixo'}`, 'account', { ordemAntes: previousOrder, ordemDepois: structuredClone(data.accountCategoryOrder) });
      persist();
      render();
    }
    return;
  }
  if (target.hasAttribute('data-move-rebirth-account')) {
    const accountId = target.dataset.moveRebirthAccount;
    const direction = Number(target.dataset.accountDirection);
    const visibleAccounts = orderedRebirthItemsAccounts().filter((account) => rebirthVerificationFilter === 'all'
      || (rebirthVerificationFilter === 'verified' ? rebirthAccountUnitCount(account) === 10 : rebirthAccountUnitCount(account) < 10));
    const displayedAccounts = selectedAccountCategory
      ? visibleAccounts.filter((account) => account.customCategory === selectedAccountCategory)
      : visibleAccounts;
    const account = data.accounts.find((entry) => entry.id === accountId);
    const previousOrder = structuredClone(data.rebirthItemsAccountOrder);
    if (account && moveRebirthItemsAccount(accountId, direction, displayedAccounts)) {
      addHistory('Ordem dos cartões para Rebirth alterada', `${account.nick} movido ${direction < 0 ? 'para cima' : 'para baixo'}`, 'account', {
        ordemAntes: previousOrder,
        ordemDepois: structuredClone(data.rebirthItemsAccountOrder),
      });
      persist();
      render();
    }
    return;
  }
  if (target.hasAttribute('data-add-account-entry')) {
    const list = target.closest('form').querySelector('[data-bulk-account-list]');
    const index = Number(list.dataset.nextIndex);
    list.insertAdjacentHTML('beforeend', renderBulkAccountEntry(index));
    list.dataset.nextIndex = String(index + 1);
    list.lastElementChild.querySelector('[data-account-field="nick"]').focus();
    return;
  }
  if (target.hasAttribute('data-remove-account-entry')) {
    const list = target.closest('[data-bulk-account-list]');
    target.closest('[data-account-entry]').remove();
    const entries = [...list.querySelectorAll('[data-account-entry]')];
    entries.forEach((entry, index) => {
      entry.querySelector('legend').textContent = `Conta ${index + 1}`;
      const removeButton = entry.querySelector('[data-remove-account-entry]');
      removeButton.hidden = index === 0;
      removeButton.setAttribute('aria-label', `Remover conta ${index + 1}`);
    });
    return;
  }
  if (target.dataset.selectModifierType && target.dataset.selectModifierId) {
    const picker = target.closest('[data-modifier-picker]');
    updateModifierSelection(picker, target.dataset.selectModifierType, target.dataset.selectModifierId);
    return;
  }
  if (target.dataset.removeModifierType && target.dataset.removeModifierId) {
    const picker = target.closest('form')?.querySelector('[data-modifier-picker]');
    updateModifierSelection(picker, target.dataset.removeModifierType, target.dataset.removeModifierId, true);
    return;
  }
  if (target.dataset.selectBrainrot) {
    const picker = target.closest('[data-brainrot-picker]');
    selectBrainrot(picker, target.dataset.selectBrainrot);
    return;
  }
  if (target.dataset.addItemAccount) {
    const account = itemAccountGroups.get(target.dataset.addItemAccount);
    if (!account) {
      showToast('N\u00e3o foi poss\u00edvel localizar essa conta. Atualize a lista e tente novamente.', true);
      return;
    }
    expandedItemAccounts.add(target.dataset.addItemAccount);
    modal = { kind: 'item', account };
    render();
    document.querySelector('.modal input[name="brainrotSearch"]')?.focus();
    return;
  }
  if (target.dataset.toggleItemAccount) {
    const key = target.dataset.toggleItemAccount;
    if (expandedItemAccounts.has(key)) expandedItemAccounts.delete(key);
    else expandedItemAccounts.add(key);
    render();
    return;
  }
  if (target.dataset.revealItemPassword) {
    const key = target.dataset.revealItemPassword;
    if (revealedPasswords.has(key)) revealedPasswords.delete(key);
    else revealedPasswords.add(key);
    render();
    return;
  }
  if (target.dataset.editAccount) return openModal('account', target.dataset.editAccount);
  if (target.dataset.editItem) return openModal('item', target.dataset.editItem);
  if (target.dataset.moveItem) return openModal('move-item', target.dataset.moveItem);
  if (target.dataset.deleteAccount) return deleteRecord('account', target.dataset.deleteAccount);
  if (target.dataset.deleteItemAccount) return deleteRecord('item-account', target.dataset.deleteItemAccount);
  if (target.dataset.deleteItem) return deleteRecord('item', target.dataset.deleteItem);
  if (target.hasAttribute('data-rebirth-category')) {
    revealedPasswords.clear();
    selectedRebirth = Number(target.dataset.rebirthCategory);
    render();
    return;
  }
  if (target.hasAttribute('data-rebirth-legacy')) {
    revealedPasswords.clear();
    selectedRebirth = 'legacy';
    render();
    return;
  }
  if (target.hasAttribute('data-back-rebirth')) {
    revealedPasswords.clear();
    selectedRebirth = null;
    selectedAccountCategory = null;
    render();
    return;
  }
  if (target.dataset.togglePassword) {
    if (revealedPasswords.has(target.dataset.togglePassword)) revealedPasswords.delete(target.dataset.togglePassword);
    else revealedPasswords.add(target.dataset.togglePassword);
    render();
    return;
  }
  if (target.dataset.toggleItemPassword) {
    const key = target.dataset.toggleItemPassword;
    if (revealedPasswords.has(key)) revealedPasswords.delete(key);
    else revealedPasswords.add(key);
    render();
    return;
  }
  if (target.dataset.adjustRebirthUnits && target.dataset.accountId) {
    const account = data.accounts.find((record) => record.id === target.dataset.accountId);
    if (!account) return;
    const before = structuredClone(account);
    account.rebirthUnits = Math.max(0, Math.min(10, (Number(account.rebirthUnits) || 0) + Number(target.dataset.adjustRebirthUnits)));
    addHistory('Unidades de Rebirth atualizadas', `${account.nick} · ${rebirthAccountUnitCount(account)} unidades`, 'account', { antes: before, depois: structuredClone(account) });
    persist();
    render();
    return;
  }
  if (target.dataset.itemPublicationStatus && target.dataset.itemId) {
    const item = data.items.find((record) => record.id === target.dataset.itemId);
    if (!item) return;
    const before = structuredClone(item);
    const option = publicationOptions.find((entry) => entry.value === target.dataset.itemPublicationStatus);
    if (!option) return;
    item.publicationStatus = item.publicationStatus === option.value ? '' : option.value;
    addHistory(
      item.publicationStatus ? `Status de publicação atualizado: ${item.name}` : `Status de publicação removido: ${item.name}`,
      item.publicationStatus ? option.label : 'Sem plataforma marcada',
      'listed',
      { antes: before, depois: structuredClone(item) },
    );
    persist();
    render();
    return;
  }
  if (target.dataset.publicationStatus && target.dataset.accountId) {
    const account = data.accounts.find((record) => record.id === target.dataset.accountId);
    if (!account) return;
    const before = structuredClone(account);
    const option = publicationOptions.find((entry) => entry.value === target.dataset.publicationStatus);
    if (!option) return;
    account.publicationStatus = account.publicationStatus === option.value ? '' : option.value;
    addHistory(
      account.publicationStatus ? `Status de publicação atualizado: ${account.nick}` : `Status de publicação removido: ${account.nick}`,
      account.publicationStatus ? option.label : 'Sem plataforma marcada',
      'account',
      { antes: before, depois: structuredClone(account) },
    );
    persist();
    render();
    return;
  }
  if (target.hasAttribute('data-toggle-form-password')) {
    const input = target.closest('label').querySelector('input[name="password"], input[name="accountPassword"]');
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    target.textContent = visible ? 'Ocultar' : 'Mostrar';
    target.setAttribute('aria-pressed', String(visible));
    return;
  }
  if (target.hasAttribute('data-generate-credentials')) {
    try {
      const entry = target.closest('[data-account-entry]');
      const nickInput = entry?.querySelector('[data-account-field="nick"]') ?? target.closest('form').elements.nick;
      const passwordInput = entry?.querySelector('[data-account-field="password"]') ?? target.closest('form').elements.password;
      nickInput.value = randomString('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 7);
      passwordInput.value = randomString('0123456789', 8);
      showToast('Nick e senha gerados.');
    } catch (error) {
      console.error('Não foi possível gerar as credenciais.', error);
      showToast(error.message, true);
    }
  }
});

document.querySelector('#app').addEventListener('keydown', (event) => {
  if (!event.target.matches('[data-preview-income-input]')) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    const button = event.target.closest('.brainrot-preview-income-wrap')?.querySelector('[data-save-preview-income]');
    if (button) savePreviewIncome(button);
  } else if (event.key === 'Escape') {
    const button = event.target.closest('.brainrot-preview-income-wrap')?.querySelector('[data-cancel-preview-income]');
    if (button) cancelPreviewIncomeEdit(button);
  }
});

document.querySelector('#app').addEventListener('submit', (event) => {
  if (event.target.matches('#move-item-form')) {
    event.preventDefault();
    moveItemToAccount(event.target.dataset.moveItemId, event.target.elements.destination.value);
    return;
  }
  if (event.target.matches('#auth-form')) {
    event.preventDefault();
    const form = event.target;
    if (!form.reportValidity() || !supabase) return;
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = 'Aguarde...';
    (async () => {
      const result = await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (result.data.session) {
        await activateSession(result.data.session);
      }
    })().catch((error) => {
      console.error('Falha na autenticação.', error);
      authMessage = error.message || 'Não foi possível entrar. Confira o e-mail e a senha.';
      renderAuthPage();
    });
    return;
  }
  if (event.target.matches('#record-form')) {
    event.preventDefault();
    if (event.target.reportValidity()) saveForm(event.target);
  }
});

document.querySelector('#app').addEventListener('input', (event) => {
  if (event.target.dataset.rebirthCardTitle !== undefined) {
    const account = data.accounts.find((entry) => entry.id === event.target.dataset.rebirthCardTitle);
    if (account) { account.cardTitle = event.target.value.toLocaleUpperCase('pt-BR'); persist(); }
    return;
  }
  if (event.target.dataset.profitTitle !== undefined) {
    data.profitPanels[Number(event.target.dataset.profitTitle)].title = event.target.value;
    persist();
    return;
  }
  if (event.target.dataset.profitField) {
    const panelIndex = Number(event.target.dataset.profitPanel);
    const rowIndex = Number(event.target.dataset.profitRow);
    const row = data.profitPanels[panelIndex]?.rows[rowIndex];
    if (!row) return;
    const field = event.target.dataset.profitField;
    row[field] = event.target.value;
    if (event.target.value.trim() && field === 'dollar') {
      row.real = '';
      document.querySelector(`[data-profit-panel="${panelIndex}"][data-profit-row="${rowIndex}"][data-profit-field="real"]`).value = '';
    } else if (event.target.value.trim() && field === 'real') {
      row.dollar = '';
      document.querySelector(`[data-profit-panel="${panelIndex}"][data-profit-row="${rowIndex}"][data-profit-field="dollar"]`).value = '';
    }
    refreshProfitRowOutputs(panelIndex, rowIndex);
    persist();
    return;
  }
  if (event.target.id === 'modifier-search') {
    updateModifierPicker(event.target.closest('[data-modifier-picker]'), event.target.value);
    return;
  }
  if (event.target.name === 'brainrotIncome') {
    updateModifierSummary(event.target.form);
    return;
  }
  if (event.target.id === 'brainrot-search') {
    const picker = event.target.closest('[data-brainrot-picker]');
    const selected = selectedBrainrotFromValue(picker.querySelector('input[name="brainrot"]').value || '');
    if (selected && normalizeCatalogText(event.target.value) !== normalizeCatalogText(selected.name)) {
      picker.querySelector('input[name="brainrot"]').value = '';
      picker.closest('form').querySelector('input[name="brainrotIncome"]').value = '';
    }
    updateBrainrotPicker(picker, null, event.target.value);
    updateModifierSummary(picker.closest('form'));
    return;
  }
  if (event.target.id !== 'global-search') return;
  const start = event.target.selectionStart;
  searchTerm = event.target.value;
  revealedPasswords.clear();
  page = searchTerm.trim() ? 'search' : 'dashboard';
  const selection = start;
  render();
  const input = document.querySelector('#global-search');
  input.focus();
  input.setSelectionRange(selection, selection);
});

document.querySelector('#app').addEventListener('change', (event) => {
  if (event.target.dataset.profitTitle !== undefined) {
    const panelIndex = Number(event.target.dataset.profitTitle);
    const before = JSON.parse(event.target.dataset.originalProfitPanel ?? 'null');
    const panel = data.profitPanels[panelIndex];
    if (panel && before && before.title !== panel.title) {
      addHistory('Título do painel de lucro atualizado', `Painel ${panelIndex + 1}`, 'stock', { antes: before, depois: structuredClone(panel) });
      persist();
    }
    return;
  }
  if (event.target.dataset.profitField) {
    const panelIndex = Number(event.target.dataset.profitPanel);
    const before = JSON.parse(event.target.dataset.originalProfitPanel ?? 'null');
    const panel = data.profitPanels[panelIndex];
    if (panel && before && JSON.stringify(before) !== JSON.stringify(panel)) {
      addHistory('Valores do painel de lucro atualizados', `Painel ${panelIndex + 1} · Rebirth ${panel.rows[Number(event.target.dataset.profitRow)]?.rebirth ?? ''}`, 'stock', { antes: before, depois: structuredClone(panel) });
      persist();
    }
    return;
  }
  if (event.target.dataset.rebirthCardTitle !== undefined) {
    const account = data.accounts.find((entry) => entry.id === event.target.dataset.rebirthCardTitle);
    if (account && event.target.dataset.originalValue !== account.cardTitle) {
      const before = { ...structuredClone(account), cardTitle: event.target.dataset.originalValue ?? '' };
      addHistory('Título do cartão atualizado', account.nick, 'account', { antes: before, depois: structuredClone(account) });
      persist();
    }
    return;
  }
  if (event.target.id === 'rebirth-verification-filter') {
    rebirthVerificationFilter = event.target.value;
    render();
    return;
  }
  if (event.target.name === 'accountType' && event.target.form.dataset.kind === 'account') {
    const fields = event.target.form.querySelector('[data-account-fields]');
    fields.hidden = !event.target.value;
    if (event.target.value) fields.querySelector('input[name="nick"], [data-account-field="nick"]')?.focus();
    return;
  }
  if (event.target.id === 'file-input' && event.target.files?.[0]) {
    importSpreadsheet(event.target.files[0]);
    event.target.value = '';
  }
});

document.querySelector('#app').addEventListener('focusin', (event) => {
  if (event.target.dataset.profitTitle !== undefined || event.target.dataset.profitField) {
    const panelIndex = Number(event.target.dataset.profitPanel ?? event.target.dataset.profitTitle);
    event.target.dataset.originalProfitPanel = JSON.stringify(data.profitPanels[panelIndex]);
    return;
  }
  if (event.target.dataset.rebirthCardTitle !== undefined) {
    event.target.dataset.originalValue = event.target.value;
    return;
  }
  if (event.target.id === 'brainrot-search') {
    const picker = event.target.closest('[data-brainrot-picker]');
    updateBrainrotPicker(picker, selectedBrainrotFromValue(picker.querySelector('input[name="brainrot"]').value || ''), event.target.value);
    return;
  }
  if (event.target.id === 'modifier-search') updateModifierPicker(event.target.closest('[data-modifier-picker]'), event.target.value);
});

document.querySelector('#app').addEventListener('error', (event) => {
  if (event.target.matches('.effect-icon-image')) {
    event.target.hidden = true;
    event.target.parentElement.querySelector('.effect-icon-unavailable')?.removeAttribute('hidden');
    return;
  }
  if (event.target.matches('.brainrot-preview-image')) {
    event.target.hidden = true;
    event.target.parentElement.querySelector('.brainrot-preview-unavailable')?.removeAttribute('hidden');
  }
}, true);

document.querySelector('#app').addEventListener('pointerdown', (event) => {
  if (event.target.closest('.brainrot-suggestions [data-select-brainrot], .modifier-suggestions [data-select-modifier-type]')) event.preventDefault();
});

document.querySelector('#app').addEventListener('keydown', (event) => {
  if (event.target.matches('[data-account-category-name]')) {
    if (event.key === 'Enter') {
      event.preventDefault();
      createAccountCategory(event.target);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      accountCategoryInputOpen = false;
      render();
      document.querySelector('[data-action="add-category"]')?.focus();
    }
    return;
  }
  if (event.target.id === 'brainrot-search') {
    const picker = event.target.closest('[data-brainrot-picker]');
    const suggestions = picker.querySelector('.brainrot-suggestions');
    if (event.key === 'Enter' && !suggestions.hidden) {
      const option = suggestions.querySelector('[data-select-brainrot]');
      if (option) {
        event.preventDefault();
        selectBrainrot(picker, option.dataset.selectBrainrot);
      }
    }
    if (event.key === 'ArrowDown' && !suggestions.hidden) {
      const option = suggestions.querySelector('[data-select-brainrot]');
      if (option) {
        event.preventDefault();
        option.focus();
      }
    }
    if (event.key === 'Escape' && !suggestions.hidden) {
      event.preventDefault();
      suggestions.hidden = true;
      event.target.setAttribute('aria-expanded', 'false');
    }
  }
  if (event.target.id === 'modifier-search') {
    const picker = event.target.closest('[data-modifier-picker]');
    const suggestions = picker.querySelector('.modifier-suggestions');
    if (event.key === 'Enter' && !suggestions.hidden) {
      const option = suggestions.querySelector('[data-select-modifier-type]');
      if (option) {
        event.preventDefault();
        option.click();
      }
    }
    if (event.key === 'ArrowDown' && !suggestions.hidden) {
      const option = suggestions.querySelector('[data-select-modifier-type]');
      if (option) {
        event.preventDefault();
        option.focus();
      }
    }
    if (event.key === 'Escape' && !suggestions.hidden) {
      event.preventDefault();
      suggestions.hidden = true;
      event.target.setAttribute('aria-expanded', 'false');
    }
  }
  if (event.key === 'Escape' && modal) {
    modal = null;
    render();
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    document.querySelector('#global-search')?.focus();
  }
});

renderAuthPage();
initializeCloudApp();
loadEffectCatalog();
loadBrainrotCatalog();
loadMutationCatalog();
