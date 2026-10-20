import readXlsxFile from 'read-excel-file/browser';
import './style.css';

const STORAGE_KEY = 'vault-inventory-v1';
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
  trash: '<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/>',
  spark: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2L12 3Z"/><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z"/>',
  game: '<path d="M6 11h4m-2-2v4m7-1h.01M18 10h.01"/><path d="M6 7h12a4 4 0 0 1 3.8 5.3l-1.2 4A2.5 2.5 0 0 1 16.2 18L14 16H10l-2.2 2a2.5 2.5 0 0 1-4.4-1.7l-1.2-4A4 4 0 0 1 6 7Z"/>',
};

const icon = (name, className = '') => `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const sampleData = {
  accounts: [
    { id: 'acc-1', name: 'Dragão Azul', game: 'King Legacy', rebirth: 12, note: 'Conta principal' },
    { id: 'acc-2', name: 'Shadow Hunter', game: 'Blox Fruits', rebirth: 8, note: '' },
    { id: 'acc-3', name: 'Neon Samurai', game: 'King Legacy', rebirth: 5, note: '' },
    { id: 'acc-4', name: 'Pixel Warrior', game: 'Anime Adventures', rebirth: 3, note: 'Itens para troca' },
  ],
  items: [
    { id: 'item-1', name: 'Dragon Fruit', category: 'Fruta', rarity: 'Lendário', accountId: 'acc-1', quantity: 3, minStock: 1, status: 'listed' },
    { id: 'item-2', name: 'Katana Sombria', category: 'Arma', rarity: 'Épico', accountId: 'acc-1', quantity: 1, minStock: 2, status: 'unlisted' },
    { id: 'item-3', name: 'Phoenix Fruit', category: 'Fruta', rarity: 'Raro', accountId: 'acc-2', quantity: 5, minStock: 2, status: 'listed' },
    { id: 'item-4', name: 'Aura Celestial', category: 'Acessório', rarity: 'Lendário', accountId: 'acc-2', quantity: 2, minStock: 1, status: 'unlisted' },
    { id: 'item-5', name: 'Espada Lunar', category: 'Arma', rarity: 'Mítico', accountId: 'acc-3', quantity: 1, minStock: 1, status: 'listed' },
    { id: 'item-6', name: 'Gema de Energia', category: 'Material', rarity: 'Comum', accountId: 'acc-4', quantity: 8, minStock: 3, status: 'listed' },
    { id: 'item-7', name: 'Capa do Vazio', category: 'Acessório', rarity: 'Épico', accountId: 'acc-3', quantity: 1, minStock: 2, status: 'unlisted' },
  ],
  history: [
    { id: 'h1', text: 'Dragon Fruit foi anunciado', detail: 'Dragão Azul · King Legacy', time: Date.now() - 1000 * 60 * 18, type: 'listed' },
    { id: 'h2', text: 'Estoque atualizado: Gema de Energia', detail: 'Pixel Warrior · 8 unidades', time: Date.now() - 1000 * 60 * 60 * 2, type: 'stock' },
    { id: 'h3', text: 'Nova conta cadastrada', detail: 'Neon Samurai · King Legacy', time: Date.now() - 1000 * 60 * 60 * 5, type: 'account' },
    { id: 'h4', text: 'Katana Sombria precisa de reposição', detail: 'Dragão Azul · estoque abaixo do mínimo', time: Date.now() - 1000 * 60 * 60 * 24, type: 'warning' },
  ],
};

function loadData() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return structuredClone(sampleData);
  try {
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.items) || !Array.isArray(parsed.history)) {
      throw new Error('O formato salvo não é válido.');
    }
    return parsed;
  } catch (error) {
    console.error('Não foi possível carregar os dados salvos.', error);
    return structuredClone(sampleData);
  }
}

let data = loadData();
let page = 'dashboard';
let searchTerm = '';
let modal = null;
let toastTimer;

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function accountFor(item) {
  return data.accounts.find((account) => account.id === item.accountId);
}

function itemStatus(item) {
  return item.quantity <= item.minStock ? 'restock' : item.status;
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

function addHistory(text, detail, type = 'stock') {
  data.history.unshift({ id: makeId(), text, detail, type, time: Date.now() });
  data.history = data.history.slice(0, 30);
}

function filteredItems() {
  const query = searchTerm.trim().toLocaleLowerCase('pt-BR');
  if (!query) return data.items;
  return data.items.filter((item) => {
    const account = accountFor(item);
    return [item.name, item.category, item.rarity, account?.name, account?.game, `rebirth ${account?.rebirth}`]
      .some((field) => String(field ?? '').toLocaleLowerCase('pt-BR').includes(query));
  });
}

function renderTable(items, compact = false) {
  if (!items.length) return `<div class="empty-state">${icon('search')}<strong>Nenhum item encontrado</strong><span>Tente outro termo ou cadastre um novo item.</span></div>`;
  return `<div class="table-wrap"><table><thead><tr><th>Item</th><th>Conta</th><th>Estoque</th><th>Status</th><th></th></tr></thead><tbody>${items.map((item) => {
    const account = accountFor(item);
    return `<tr>
      <td><div class="item-cell"><span class="item-avatar ${item.category.toLowerCase().replaceAll(' ', '-')}">${icon(item.category === 'Fruta' ? 'spark' : item.category === 'Arma' ? 'game' : 'box')}</span><span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.rarity)} · ${escapeHtml(item.category)}</small></span></div></td>
      <td><span class="account-name">${escapeHtml(account?.name ?? 'Conta removida')}</span><small class="account-sub">${escapeHtml(account?.game ?? '')} · R${account?.rebirth ?? 0}</small></td>
      <td><span class="stock-count ${itemStatus(item) === 'restock' ? 'stock-low' : ''}">${item.quantity} <small>un.</small></span></td>
      <td>${statusBadge(item)}</td>
      <td><button class="icon-button row-edit" data-edit-item="${item.id}" aria-label="Editar ${escapeHtml(item.name)}">${icon('more')}</button></td>
    </tr>`;
  }).join('')}</tbody></table></div>`;
}

function renderDashboard() {
  const listed = data.items.filter((item) => itemStatus(item) === 'listed').length;
  const totalUnits = data.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const restock = data.items.filter((item) => itemStatus(item) === 'restock').length;
  const visible = filteredItems().slice(0, 5);
  const rebirthCounts = [...new Set(data.accounts.map((account) => Number(account.rebirth)))].sort((a, b) => b - a);
  const maxCount = Math.max(1, ...rebirthCounts.map((rebirth) => data.accounts.filter((account) => Number(account.rebirth) === rebirth).length));
  return `<section class="welcome-row"><div><div class="eyebrow"><span class="live-dot"></span> SEU INVENTÁRIO, EM UM SÓ LUGAR</div><h1>Visão geral</h1><p>Acompanhe suas contas e mantenha seus itens sempre organizados.</p></div><button class="button button-primary" data-action="add-item">${icon('plus')} Novo item</button></section>
    <section class="stats-grid">
      <article class="stat-card"><div class="stat-top"><span class="stat-icon blue">${icon('users')}</span><span class="stat-caption">CONTAS</span></div><div class="stat-value">${data.accounts.length}<span class="stat-unit"> contas</span></div><div class="stat-foot"><span class="positive">●</span> em ${new Set(data.accounts.map((a) => a.game)).size} jogos diferentes</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon green">${icon('box')}</span><span class="stat-caption">ITENS EM ESTOQUE</span></div><div class="stat-value">${totalUnits}<span class="stat-unit"> unidades</span></div><div class="stat-foot">${data.items.length} tipos de itens cadastrados</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon teal">${icon('upload')}</span><span class="stat-caption">ANUNCIADOS</span></div><div class="stat-value">${listed}<span class="stat-unit"> itens</span></div><div class="stat-foot"><span class="status-dot status-dot-green"></span> disponíveis para negociação</div></article>
      <article class="stat-card"><div class="stat-top"><span class="stat-icon amber">${icon('clock')}</span><span class="stat-caption">PRECISAM DE ATENÇÃO</span></div><div class="stat-value">${restock}<span class="stat-unit"> itens</span></div><div class="stat-foot">${restock ? 'Estoque no mínimo ou abaixo dele' : 'Tudo em dia por aqui'}</div></article>
    </section>
    <section class="dashboard-grid">
      <article class="panel inventory-panel"><div class="panel-heading"><div><h2>${searchTerm ? 'Resultados da pesquisa' : 'Itens recentes'}</h2><p>${searchTerm ? `${filteredItems().length} resultado(s) encontrados` : 'Visão rápida do seu inventário'}</p></div><button class="text-button" data-page="items">Ver todos ${icon('arrow')}</button></div>${renderTable(visible, true)}</article>
      <article class="panel rebirth-panel"><div class="panel-heading"><div><h2>Contas por Rebirth</h2><p>Distribuição da sua coleção</p></div><span class="heading-icon">${icon('game')}</span></div><div class="rebirth-list">${rebirthCounts.length ? rebirthCounts.slice(0, 5).map((rebirth) => {
        const count = data.accounts.filter((account) => Number(account.rebirth) === rebirth).length;
        return `<div class="rebirth-row"><div class="rebirth-label"><span>Rebirth ${rebirth}</span><strong>${count}</strong></div><div class="progress-track"><span style="width:${Math.max(12, count / maxCount * 100)}%"></span></div></div>`;
      }).join('') : '<div class="empty-inline">Cadastre contas para ver a distribuição.</div>'}</div><button class="secondary-button full-button" data-page="accounts">Gerenciar contas ${icon('arrow')}</button></article>
    </section>
    <section class="panel activity-panel"><div class="panel-heading"><div><h2>Atividade recente</h2><p>Últimas movimentações do inventário</p></div><button class="text-button" data-page="history">Ver histórico ${icon('arrow')}</button></div>${renderHistory(data.history.slice(0, 4))}</section>`;
}

function renderAccounts() {
  const query = searchTerm.trim().toLocaleLowerCase('pt-BR');
  const accounts = data.accounts.filter((account) => [account.name, account.game, `rebirth ${account.rebirth}`].some((value) => value.toLocaleLowerCase('pt-BR').includes(query)));
  const sorted = [...accounts].sort((a, b) => Number(b.rebirth) - Number(a.rebirth));
  return `<section class="welcome-row"><div><div class="eyebrow"><span class="live-dot"></span> SUAS CONTAS</div><h1>Contas de jogo</h1><p>Organize seus perfis por jogo e nível de Rebirth.</p></div><button class="button button-primary" data-action="add-account">${icon('plus')} Nova conta</button></section>
    <div class="page-toolbar"><span class="result-count">${accounts.length} conta${accounts.length === 1 ? '' : 's'} cadastrada${accounts.length === 1 ? '' : 's'}</span><span class="toolbar-filter">${icon('game')} Ordenadas por Rebirth</span></div>
    ${sorted.length ? `<section class="account-grid">${sorted.map((account) => {
      const items = data.items.filter((item) => item.accountId === account.id);
      const units = items.reduce((sum, item) => sum + Number(item.quantity), 0);
      return `<article class="account-card"><div class="account-card-top"><span class="account-avatar">${escapeHtml(account.name.slice(0, 1).toUpperCase())}</span><button class="icon-button" data-edit-account="${account.id}" aria-label="Editar conta">${icon('more')}</button></div><h3>${escapeHtml(account.name)}</h3><p class="account-game">${escapeHtml(account.game)}</p><div class="account-meta"><span class="rebirth-pill">R${Number(account.rebirth)} <small>REBIRTH</small></span><span>${items.length} itens · ${units} un.</span></div>${account.note ? `<p class="account-note">${escapeHtml(account.note)}</p>` : ''}<div class="account-card-footer"><span>Inventário</span><span>${items.length} ${items.length === 1 ? 'item' : 'itens'}</span></div><div class="mini-progress"><span style="width:${Math.min(100, Math.max(10, units * 8))}%"></span></div><button class="card-action" data-account-items="${account.id}">Ver itens da conta ${icon('arrow')}</button></article>`;
    }).join('')}</section>` : `<div class="empty-state large-empty">${icon('users')}<strong>Nenhuma conta encontrada</strong><span>Cadastre uma conta para começar a organizar seus itens.</span><button class="button button-primary" data-action="add-account">${icon('plus')} Nova conta</button></div>`}`;
}

function renderItems() {
  const items = filteredItems();
  return `<section class="welcome-row"><div><div class="eyebrow"><span class="live-dot"></span> CONTROLE DE ESTOQUE</div><h1>Todos os itens</h1><p>Encontre, atualize e acompanhe cada item do seu inventário.</p></div><button class="button button-primary" data-action="add-item">${icon('plus')} Novo item</button></section>
    <section class="panel full-table-panel"><div class="panel-heading"><div><h2>Inventário completo</h2><p>${items.length} resultado(s) · status calculado pelo estoque mínimo</p></div><button class="secondary-button" data-action="import">${icon('upload')} Importar planilha</button></div>${renderTable(items)}</section>`;
}

function renderHistory(history = data.history) {
  if (!history.length) return '<div class="empty-inline">As alterações realizadas aparecerão aqui.</div>';
  const types = { listed: 'history-green', stock: 'history-blue', account: 'history-teal', warning: 'history-amber' };
  return `<div class="history-list">${history.map((entry) => `<div class="history-row"><span class="history-icon ${types[entry.type] ?? 'history-blue'}">${icon(entry.type === 'account' ? 'users' : entry.type === 'warning' ? 'clock' : entry.type === 'listed' ? 'upload' : 'box')}</span><div class="history-copy"><strong>${escapeHtml(entry.text)}</strong><span>${escapeHtml(entry.detail)}</span></div><time>${relativeTime(entry.time)}</time></div>`).join('')}</div>`;
}

function renderHistoryPage() {
  return `<section class="welcome-row"><div><div class="eyebrow"><span class="live-dot"></span> RASTREABILIDADE</div><h1>Histórico</h1><p>Acompanhe as últimas alterações feitas no seu inventário.</p></div></section><section class="panel activity-panel history-page"><div class="panel-heading"><div><h2>Todas as atividades</h2><p>Exibindo até ${data.history.length} registros recentes</p></div><span class="heading-icon">${icon('clock')}</span></div>${renderHistory()}</section>`;
}

function renderModal() {
  if (!modal) return '';
  const isAccount = modal.kind === 'account';
  const editing = modal.id ? (isAccount ? data.accounts.find((record) => record.id === modal.id) : data.items.find((record) => record.id === modal.id)) : null;
  const title = editing ? `Editar ${isAccount ? 'conta' : 'item'}` : `Nova ${isAccount ? 'conta' : 'item'}`;
  const accountOptions = data.accounts.map((account) => `<option value="${account.id}" ${editing?.accountId === account.id ? 'selected' : ''}>${escapeHtml(account.name)} · R${account.rebirth}</option>`).join('');
  return `<div class="modal-backdrop" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-heading"><div><span class="modal-kicker">${isAccount ? 'GERENCIAMENTO DE CONTAS' : 'GERENCIAMENTO DE ITENS'}</span><h2 id="modal-title">${title}</h2></div><button class="icon-button" data-close-modal aria-label="Fechar">${icon('close')}</button></div>
    <form id="record-form" data-kind="${isAccount ? 'account' : 'item'}" data-id="${editing?.id ?? ''}">
      ${isAccount ? `<label>Nome da conta<input name="name" required maxlength="60" placeholder="Ex.: Dragão Azul" value="${escapeHtml(editing?.name ?? '')}"></label><label>Jogo<input name="game" required maxlength="60" placeholder="Ex.: King Legacy" value="${escapeHtml(editing?.game ?? '')}"></label><div class="form-grid"><label>Rebirth<input name="rebirth" type="number" min="0" step="1" required value="${editing?.rebirth ?? 0}"></label><label>Observação <span class="optional">(opcional)</span><input name="note" maxlength="100" placeholder="Anotações sobre a conta" value="${escapeHtml(editing?.note ?? '')}"></label></div>` :
      `<label>Nome do item<input name="name" required maxlength="80" placeholder="Ex.: Dragon Fruit" value="${escapeHtml(editing?.name ?? '')}"></label><div class="form-grid"><label>Conta<select name="accountId" required ${data.accounts.length ? '' : 'disabled'}>${accountOptions || '<option value="">Cadastre uma conta primeiro</option>'}</select></label><label>Categoria<select name="category">${['Fruta', 'Arma', 'Acessório', 'Material', 'Outro'].map((category) => `<option ${editing?.category === category ? 'selected' : ''}>${category}</option>`).join('')}</select></label></div><div class="form-grid"><label>Raridade<input name="rarity" maxlength="30" placeholder="Ex.: Lendário" value="${escapeHtml(editing?.rarity ?? 'Comum')}"></label><label>Quantidade<input name="quantity" type="number" min="0" step="1" required value="${editing?.quantity ?? 1}"></label></div><div class="form-grid"><label>Estoque mínimo<input name="minStock" type="number" min="0" step="1" required value="${editing?.minStock ?? 1}"></label><label>Status<select name="status"><option value="listed" ${editing?.status === 'listed' ? 'selected' : ''}>Anunciado</option><option value="unlisted" ${!editing || editing.status === 'unlisted' ? 'selected' : ''}>Não anunciado</option></select></label></div>${!data.accounts.length ? '<p class="form-hint">Cadastre uma conta antes de adicionar itens.</p>' : ''}` }
      <div class="modal-actions">${editing ? `<button type="button" class="danger-button" data-delete-${isAccount ? 'account' : 'item'}="${editing.id}">${icon('trash')} Excluir</button>` : '<span></span>'}<button type="button" class="secondary-button" data-close-modal>Cancelar</button><button type="submit" class="button button-primary">${editing ? 'Salvar alterações' : 'Cadastrar'}</button></div>
    </form></section></div>`;
}

function render() {
  const pages = { dashboard: renderDashboard, accounts: renderAccounts, items: renderItems, history: renderHistoryPage };
  const currentPage = pages[page]();
  const navItems = [['dashboard', 'Visão geral', 'grid'], ['accounts', 'Contas', 'users'], ['items', 'Itens', 'box'], ['history', 'Histórico', 'clock']];
  document.querySelector('#app').innerHTML = `<div class="app-shell"><aside class="sidebar"><a class="brand" href="#" data-page="dashboard"><span class="brand-mark">${icon('game')}</span><span>vault<span class="brand-dot">.</span><small>GAME INVENTORY</small></span></a><div class="workspace-label">ESPAÇO DE TRABALHO</div><nav class="primary-nav">${navItems.map(([id, label, symbol]) => `<button class="nav-link ${page === id ? 'active' : ''}" data-page="${id}" aria-label="${label}">${icon(symbol)}<span>${label}</span>${id === 'items' ? `<span class="nav-count">${data.items.length}</span>` : ''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="sidebar-tip"><span class="tip-icon">${icon('spark')}</span><strong>Seu inventário,<br>sob controle.</strong><p>Organize seus itens e nunca perca uma oportunidade.</p></div><div class="user-profile"><span class="profile-avatar">M</span><span><strong>Meu espaço</strong><small>Plano pessoal</small></span><button class="icon-button" aria-label="Opções">${icon('more')}</button></div></div></aside>
    <main class="main-area"><header class="topbar"><div class="mobile-brand">${icon('game')} <strong>vault<span>.</span></strong></div><div class="breadcrumb"><span>Espaço de trabalho</span>${icon('chevron')}<strong>${navItems.find(([id]) => id === page)?.[1] ?? 'Visão geral'}</strong></div><div class="topbar-actions"><label class="search-box">${icon('search')}<input id="global-search" type="search" placeholder="Buscar itens, contas..." value="${escapeHtml(searchTerm)}"><kbd>Ctrl K</kbd></label><button class="button button-primary top-add" data-action="${page === 'accounts' ? 'add-account' : 'add-item'}">${icon('plus')} Adicionar</button><span class="top-avatar">M</span></div></header><div class="content-area">${currentPage}<footer class="app-footer"><span>VAULT INVENTORY <span>·</span> SEU INVENTÁRIO, MAIS SIMPLES.</span><button data-action="import">${icon('upload')} Importar planilha</button></footer></div></main></div><input type="file" id="file-input" accept=".xlsx,.csv" hidden>${renderModal()}<div class="toast" role="status"></div>`;
}

function showToast(message, isError = false) {
  const toast = document.querySelector('.toast');
  toast.textContent = message;
  toast.className = `toast visible ${isError ? 'toast-error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
}

function openModal(kind, id = null) {
  if (kind === 'item' && !data.accounts.length) {
    showToast('Cadastre uma conta antes de adicionar itens.', true);
    openModal('account');
    return;
  }
  modal = { kind, id };
  render();
  document.querySelector('.modal input')?.focus();
}

function deleteRecord(kind, id) {
  if (kind === 'account') {
    const linkedItems = data.items.filter((item) => item.accountId === id);
    if (linkedItems.length && !window.confirm(`Esta conta possui ${linkedItems.length} item(ns). Excluir a conta e os itens vinculados?`)) return;
    const account = data.accounts.find((record) => record.id === id);
    data.items = data.items.filter((item) => item.accountId !== id);
    data.accounts = data.accounts.filter((record) => record.id !== id);
    addHistory('Conta removida', `${account?.name ?? 'Conta'} · ${linkedItems.length} item(ns) removido(s)`, 'account');
  } else {
    const item = data.items.find((record) => record.id === id);
    const account = item && accountFor(item);
    data.items = data.items.filter((record) => record.id !== id);
    addHistory('Item removido', `${item?.name ?? 'Item'} · ${account?.name ?? 'Conta'}`, 'warning');
  }
  modal = null;
  persist();
  render();
  showToast(`${kind === 'account' ? 'Conta' : 'Item'} removido com sucesso.`);
}

function saveForm(form) {
  const values = Object.fromEntries(new FormData(form));
  const isAccount = form.dataset.kind === 'account';
  const id = form.dataset.id;
  if (isAccount) {
    const record = { id: id || makeId(), name: values.name.trim(), game: values.game.trim(), rebirth: Number(values.rebirth), note: values.note.trim() };
    const index = data.accounts.findIndex((account) => account.id === id);
    if (index >= 0) {
      data.accounts[index] = record;
      addHistory('Conta atualizada', `${record.name} · ${record.game}`, 'account');
    } else {
      data.accounts.push(record);
      addHistory('Nova conta cadastrada', `${record.name} · ${record.game}`, 'account');
    }
  } else {
    const previous = data.items.find((item) => item.id === id);
    const record = { id: id || makeId(), name: values.name.trim(), category: values.category, rarity: values.rarity.trim() || 'Comum', accountId: values.accountId, quantity: Number(values.quantity), minStock: Number(values.minStock), status: values.status };
    const index = data.items.findIndex((item) => item.id === id);
    if (index >= 0) {
      data.items[index] = record;
      addHistory(previous.quantity !== record.quantity ? `Estoque atualizado: ${record.name}` : `Item atualizado: ${record.name}`, `${accountFor(record)?.name ?? 'Conta'} · ${record.quantity} unidade(s)`, 'stock');
    } else {
      data.items.unshift(record);
      addHistory('Novo item cadastrado', `${record.name} · ${accountFor(record)?.name ?? 'Conta'}`, 'stock');
    }
  }
  modal = null;
  persist();
  render();
  showToast(`${isAccount ? 'Conta' : 'Item'} salvo com sucesso.`);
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
    for (const raw of rows) {
      const row = Object.fromEntries(Object.entries(raw).map(([key, value]) => [normalizeHeader(key), value]));
      const name = String(row.item ?? row.nome ?? row['nome do item'] ?? row.produto ?? '').trim();
      if (!name) {
        skipped += 1;
        continue;
      }
      const accountName = String(row.conta ?? row.account ?? 'Conta importada').trim() || 'Conta importada';
      let account = data.accounts.find((record) => normalizeHeader(record.name) === normalizeHeader(accountName));
      if (!account) {
        account = { id: makeId(), name: accountName, game: String(row.jogo ?? row.game ?? 'Não informado').trim() || 'Não informado', rebirth: Number(row.rebirth) || 0, note: 'Criada durante importação' };
        data.accounts.push(account);
      }
      const quantity = Math.max(0, Number(row.quantidade ?? row.quantity ?? row.estoque ?? 1) || 0);
      const minStock = Math.max(0, Number(row['estoque minimo'] ?? row['min stock'] ?? row.reposicao ?? 1) || 0);
      const rawStatus = normalizeHeader(row.status ?? '');
      data.items.push({
        id: makeId(),
        name,
        category: String(row.categoria ?? row.category ?? 'Outro').trim() || 'Outro',
        rarity: String(row.raridade ?? row.rarity ?? 'Comum').trim() || 'Comum',
        accountId: account.id,
        quantity,
        minStock,
        status: rawStatus.includes('anunciado') && !rawStatus.includes('nao') ? 'listed' : 'unlisted',
      });
      imported += 1;
    }
    if (!imported) throw new Error('Nenhuma linha válida. Informe uma coluna Nome ou Item.');
    addHistory('Planilha importada', `${imported} item(ns) · ${file.name}${skipped ? ` · ${skipped} linha(s) ignorada(s)` : ''}`, 'stock');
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
  if (target.matches('[data-close-modal]')) {
    if (target.classList.contains('modal-backdrop') && event.target !== target) return;
    modal = null;
    render();
    return;
  }
  if (target.dataset.page) {
    page = target.dataset.page;
    render();
    return;
  }
  if (target.dataset.action === 'add-account') return openModal('account');
  if (target.dataset.action === 'add-item') return openModal('item');
  if (target.dataset.action === 'import') return document.querySelector('#file-input').click();
  if (target.dataset.editAccount) return openModal('account', target.dataset.editAccount);
  if (target.dataset.editItem) return openModal('item', target.dataset.editItem);
  if (target.dataset.deleteAccount) return deleteRecord('account', target.dataset.deleteAccount);
  if (target.dataset.deleteItem) return deleteRecord('item', target.dataset.deleteItem);
  if (target.dataset.accountItems) {
    page = 'items';
    const account = data.accounts.find((record) => record.id === target.dataset.accountItems);
    searchTerm = account?.name ?? '';
    render();
  }
});

document.querySelector('#app').addEventListener('submit', (event) => {
  if (event.target.matches('#record-form')) {
    event.preventDefault();
    if (event.target.reportValidity()) saveForm(event.target);
  }
});

document.querySelector('#app').addEventListener('input', (event) => {
  if (event.target.id !== 'global-search') return;
  const start = event.target.selectionStart;
  searchTerm = event.target.value;
  if (searchTerm.trim()) page = 'items';
  const selection = start;
  render();
  const input = document.querySelector('#global-search');
  input.focus();
  input.setSelectionRange(selection, selection);
});

document.querySelector('#app').addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && modal) {
    modal = null;
    render();
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    document.querySelector('#global-search')?.focus();
  }
});

document.querySelector('#app').addEventListener('change', (event) => {
  if (event.target.id === 'file-input' && event.target.files?.[0]) {
    importSpreadsheet(event.target.files[0]);
    event.target.value = '';
  }
});

render();
