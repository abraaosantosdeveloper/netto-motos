// Servidor de mentira para desenvolvimento: responde às rotas de docs/api-contrato.md
// com os JSONs de /mocks, no mesmo formato da API Spring (Response de verdade, com
// status, ETag, Retry-After e Problem Details). Só é carregado pelo http.js quando a
// rota está em config.mockedRoutes, e nunca fora de localhost.
// O estado (pedidos criados, endereços, status...) vive só na memória da página.
// Cenários de teste (sessão inicial e erros forçados) ficam em mocks/cenario.json.
import { config } from '../config.js';

const MOCKS = new URL('../../mocks/', import.meta.url);
const PROBLEM_BASE = 'https://api.nettomotos.com.br/problems/';
const cache = new Map();

async function load(file) {
  if (!cache.has(file)) {
    cache.set(file, fetch(new URL(file, MOCKS), { cache: 'no-store' }).then((r) => r.json())); // editou o JSON, vale na hora
  }
  return cache.get(file);
}

const clone = (value) => structuredClone(value);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nowIso = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
/** Tira os campos internos do mock ("_status", "_version"...) antes de responder. */
const strip = (obj) => Object.fromEntries(Object.entries(obj).filter(([k]) => !k.startsWith('_')));

// ---------- Respostas ----------
function json(status, body, headers = {}) {
  return new Response(body === undefined || status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Request-Id': uuid(), ...headers },
  });
}

function problem(status, slug, title, detail, errors) {
  return json(status, {
    type: PROBLEM_BASE + slug,
    title,
    status,
    detail,
    correlationId: `01J${Math.random().toString(36).slice(2, 12).toUpperCase()}`,
    ...(errors ? { errors } : {}),
  }, status === 429 ? { 'Retry-After': '30' } : {});
}

const notFound = () => problem(404, 'not-found', 'Não encontrado', 'Não encontramos o que você procurou.');
const invalid = (errors) => problem(422, 'validation', 'Dados inválidos', 'Confira os campos destacados.', errors);
const etag = (version) => ({ ETag: `"v${version}"` });
const preconditionFailed = () => problem(412, 'precondition-failed', 'Versão desatualizada', 'Alguém alterou este item. Recarregue.');

/** Falhas forçadas para testar as telas (cenario.json ou mockFailures.set(...) no console). */
export const mockFailures = new Map();
const csrfFailedOnce = new Set();

function forcedFailure(routeKey) {
  const forced = mockFailures.get(routeKey);
  if (forced == null) return null;
  const code = String(forced);
  if (code === '403-csrf') {
    if (csrfFailedOnce.has(routeKey)) return null; // só a primeira: o http.js renova e repete
    csrfFailedOnce.add(routeKey);
    return problem(403, 'csrf-invalid', 'Token CSRF inválido', 'Sua sessão foi renovada. Tente de novo.');
  }
  switch (Number(code)) {
    case 401: return problem(401, 'unauthorized', 'Sem sessão', 'Entre na sua conta para continuar.');
    case 403: return problem(403, 'forbidden', 'Sem permissão', 'Você não tem permissão para fazer isso.');
    case 404: return notFound();
    case 409: return routeKey.includes('cancel')
      ? problem(409, 'order-not-cancellable', 'Pedido não pode ser cancelado', 'Este pedido já foi pago ou expirou e não pode mais ser cancelado.')
      : routeKey.includes('status')
        ? problem(409, 'invalid-transition', 'Transição inválida', 'Este pedido não pode ir para esse status agora.')
        : problem(409, 'unit-unavailable', 'Moto indisponível', 'Não há unidade disponível nesta cor.', [{ field: 'colorKey', message: 'Escolha outra cor.' }]);
    case 412: return preconditionFailed();
    case 422: return invalid([{ field: 'note', message: 'Use no máximo 500 caracteres.' }, { field: 'password', message: 'A senha precisa ter letra e número.' }]);
    case 429: return problem(429, 'too-many-requests', 'Muitas tentativas', 'Espere um pouco antes de tentar de novo.');
    default: return problem(500, 'internal', 'Erro interno', 'Algo deu errado do nosso lado.');
  }
}

// ---------- Estado em memória ----------
let state = null;

async function getState() {
  if (state) return state;
  const scenario = await load('cenario.json');
  Object.entries(scenario.failures ?? {}).forEach(([route, status]) => mockFailures.set(route, status));
  const sessionFiles = { owner: 'auth/me-owner.json', staff: 'auth/me-staff.json', 'staff-mfa': 'auth/me-staff.json', customer: 'auth/me-cliente.json' };
  let me = scenario.session ? clone(await load(sessionFiles[scenario.session])) : null;
  if (me && scenario.session === 'staff-mfa') me.mfaRequired = true;

  const [catalog, categories, brands, reviews, questions, home, profile, sessions, events, addresses, notifications,
    prefs, consents, orders, myQuestions, pendingReviews, viewed, adminOrders, customers, dashboard,
    adminReviews, adminQuestions, settings] = await Promise.all([
    'products.json', 'catalogo/categorias.json', 'catalogo/marcas.json', 'catalogo/avaliacoes.json',
    'catalogo/perguntas.json', 'catalogo/home.json', 'conta/perfil.json', 'conta/sessoes.json', 'conta/eventos.json',
    'conta/enderecos.json', 'conta/notificacoes.json', 'conta/preferencias.json', 'conta/consentimentos.json',
    'conta/pedidos.json', 'conta/perguntas.json', 'conta/avaliacoes-pendentes.json', 'conta/vistos.json',
    'painel/pedidos.json', 'painel/clientes.json', 'painel/resumo.json', 'painel/avaliacoes.json',
    'painel/perguntas.json', 'painel/configuracoes.json',
  ].map((f) => load(f).then(clone)));

  if (me) {
    profile.fullName = me.name;
    profile.displayName = me.displayName;
    if (me.role === 'customer') Object.assign(profile, { email: 'carla.m@email.com', phone: '(81) 9 8765-4321' });
  }
  state = {
    me, profile, sessions: sessions.items, events: events.items, addresses: addresses.items,
    notifications: notifications.items, prefs, consents, orders: orders.items, myQuestions: myQuestions.items,
    pendingReviews: pendingReviews.items, viewed: viewed.items,
    models: catalog.items, categories: categories.items, brands: brands.items, reviews: reviews.items,
    questions: questions.items, home, adminOrders: adminOrders.items, customers: customers.items, dashboard,
    adminReviews: adminReviews.items, adminQuestions: adminQuestions.items, settings,
    idempotency: new Map(), nextCode: 43, totp: null,
  };
  return state;
}

// ---------- Ajudantes de catálogo ----------
const published = (s) => s.models.filter((m) => m._status === 'published');
const toCard = (m) => {
  const { id, slug, type, title, categoryId, priceCents, coverUrl, coverAlt, specsSummary, ratingAvg, ratingCount, availability } = m;
  return { id, slug, type, title, categoryId, priceCents, coverUrl, coverAlt, specsSummary, ratingAvg, ratingCount, availability };
};
const normalize = (text) => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Cursor opaco do mock: base64 do deslocamento. */
const encodeCursor = (offset) => btoa(`o:${offset}`);
const decodeCursor = (cursor) => {
  try { return Number(atob(cursor).slice(2)) || 0; } catch { return 0; }
};

function paginate(list, params, map = (x) => x) {
  const limit = Math.min(Number(params.get('limit')) || 20, 50);
  const offset = params.get('cursor') ? decodeCursor(params.get('cursor')) : 0;
  const page = list.slice(offset, offset + limit).map(map);
  return { items: page, nextCursor: offset + limit < list.length ? encodeCursor(offset + limit) : null };
}

function filterModels(s, params) {
  const all = params.getAll.bind(params);
  let list = published(s);
  const type = params.get('type');
  if (type) list = list.filter((m) => m.type === type);
  const cats = all('category');
  if (cats.length) list = list.filter((m) => cats.includes(m.categoryId));
  const brands = all('brand');
  if (brands.length) list = list.filter((m) => brands.includes(m.brand.id));
  const volts = all('voltage').map(Number);
  if (volts.length) list = list.filter((m) => m.type === 'electric' && volts.includes(m.specs.voltageV));
  const ccMin = Number(params.get('ccMin')) || 0;
  const ccMax = Number(params.get('ccMax')) || Infinity;
  if (params.has('ccMin') || params.has('ccMax')) {
    list = list.filter((m) => m.type === 'combustion' && m.specs.displacementCc >= ccMin && m.specs.displacementCc <= ccMax);
  }
  const speedMin = Number(params.get('speedMin')) || 0;
  if (speedMin) list = list.filter((m) => m.specs.topSpeedKmh >= speedMin);
  const priceMin = Number(params.get('priceMin')) || 0;
  const priceMax = Number(params.get('priceMax')) || Infinity;
  list = list.filter((m) => m.priceCents >= priceMin && m.priceCents <= priceMax);
  const availability = params.get('availability');
  if (availability === 'in_stock') list = list.filter((m) => m.availability.status !== 'on_order');
  if (availability === 'on_order') list = list.filter((m) => m.availability.status === 'on_order');
  const q = normalize(params.get('q') ?? '').trim();
  if (q) {
    const words = q.split(/\s+/);
    list = list.filter((m) => {
      const text = normalize(`${m.title} ${m.brand.name} ${m.category.name} ${m.specsSummary.join(' ')}`);
      return words.every((w) => text.includes(w));
    });
  }
  const sorts = {
    price_asc: (a, b) => a.priceCents - b.priceCents,
    price_desc: (a, b) => b.priceCents - a.priceCents,
    newest: (a, b) => b._publishedAt.localeCompare(a._publishedAt),
    most_viewed: (a, b) => b._views - a._views,
    relevance: (a, b) => b._views - a._views,
  };
  return list.slice().sort(sorts[params.get('sort')] ?? sorts.relevance);
}

function facets(s, list) {
  const count = (key, label) => {
    const map = new Map();
    list.forEach((m) => {
      const [value, text] = [key(m), label(m)];
      if (value == null) return;
      map.set(value, { value: String(value), label: text, count: (map.get(value)?.count ?? 0) + 1 });
    });
    return [...map.values()];
  };
  return {
    category: count((m) => m.categoryId, (m) => m.category.name),
    brand: count((m) => m.brand.id, (m) => m.brand.name),
    voltage: count((m) => (m.type === 'electric' ? m.specs.voltageV : null), (m) => `${m.specs.voltageV} V`)
      .sort((a, b) => a.value - b.value),
    displacement: [
      ['até 125 cc', 0, 125], ['126 a 200 cc', 126, 200], ['201 a 300 cc', 201, 300], ['acima de 300 cc', 301, 9999],
    ].map(([label, min, max]) => ({
      label, min, max,
      count: list.filter((m) => m.type === 'combustion' && m.specs.displacementCc >= min && m.specs.displacementCc <= max).length,
    })),
    availability: [
      { value: 'in_stock', label: 'Pronta entrega', count: list.filter((m) => m.availability.status !== 'on_order').length },
      { value: 'on_order', label: 'Sob encomenda', count: list.filter((m) => m.availability.status === 'on_order').length },
    ],
  };
}

// ---------- Ajudantes de sessão e validação ----------
const requireUser = (s) => (s.me ? null : problem(401, 'unauthorized', 'Sem sessão', 'Entre na sua conta para continuar.'));
function requireAdmin(s, { owner = false } = {}) {
  if (!s.me) return requireUser(s);
  if (s.me.role === 'customer') return problem(403, 'forbidden', 'Sem permissão', 'Esta área é só da equipe da loja.');
  if (s.me.mfaRequired) return problem(403, 'mfa-required', 'Verificação pendente', 'Confirme o código de verificação para continuar.');
  if (owner && s.me.role !== 'owner') return problem(403, 'forbidden', 'Sem permissão', 'Só o dono da loja pode fazer isso.');
  return null;
}

function checkMatch(headers, version) {
  const ifMatch = headers['If-Match'];
  if (!ifMatch) return problem(428, 'precondition-required', 'If-Match obrigatório', 'Recarregue o item e tente de novo.');
  return ifMatch === `"v${version}"` ? null : preconditionFailed();
}

/** Idempotency-Key: mesma chave devolve a mesma resposta; mesma chave com corpo diferente dá 422. */
function idempotent(s, headers, body, run) {
  const key = headers['Idempotency-Key'];
  if (!key) return problem(400, 'idempotency-key-required', 'Idempotency-Key obrigatório', 'Envie o cabeçalho Idempotency-Key.');
  const saved = s.idempotency.get(key);
  const fingerprint = JSON.stringify(body ?? null);
  if (saved) {
    if (saved.fingerprint !== fingerprint) return invalid([{ field: 'idempotencyKey', message: 'Chave já usada com outros dados.' }]);
    return json(saved.status, saved.body);
  }
  const response = run();
  if (response.status < 300) {
    response.clone().json().then((data) => s.idempotency.set(key, { fingerprint, status: response.status, body: data }));
  }
  return response;
}

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
const brl = (cents) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

function whatsappText(order) {
  const opening = order.kind === 'reservation' ? 'Olá! Fiz a reserva' : 'Olá! Quero finalizar a compra do pedido';
  const where = order.fulfillment === 'pickup' ? 'retirada na loja' : 'entrega';
  return `${opening} #${order.code}: ${order.item.title}, cor ${order.item.colorLabel}, ${brl(order.totalCents)}, ${where}.`;
}

const adminOrderOut = (o) => strip(o);

// ---------- Rotas ----------
/** @type {Record<string, (ctx: { s: any, params: URLSearchParams, body: any, headers: Record<string,string>, args: string[] }) => Response>} */
const routes = {
  // ===== 6.1 Autenticação =====
  'GET /auth/csrf': () => json(200, { token: uuid() }),
  'GET /auth/me': ({ s }) => (s.me ? json(200, s.me) : problem(401, 'unauthorized', 'Sem sessão', 'Você não entrou na sua conta.')),
  'POST /auth/register': ({ s, body }) => {
    const errors = [];
    if (!body.fullName?.trim()) errors.push({ field: 'fullName', message: 'Informe seu nome completo.' });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email ?? '')) errors.push({ field: 'email', message: 'Digite um e-mail válido.' });
    if ((body.cpf ?? '').replace(/\D/g, '').length !== 11) errors.push({ field: 'cpf', message: 'CPF deve ter 11 dígitos.' });
    if ((body.phone ?? '').replace(/\D/g, '').length < 10) errors.push({ field: 'phone', message: 'Informe o celular com DDD.' });
    if (!PASSWORD_RULE.test(body.password ?? '')) errors.push({ field: 'password', message: 'Mínimo de 8 caracteres, com letra e número.' });
    if (body.acceptTerms !== true) errors.push({ field: 'acceptTerms', message: 'Aceite os termos para criar a conta.' });
    if (errors.length) return invalid(errors);
    const first = body.fullName.trim().split(/\s+/)[0];
    s.me = { id: uuid(), name: body.fullName.trim(), displayName: first, role: 'customer', mfaRequired: false, emailVerified: false };
    Object.assign(s.profile, { fullName: s.me.name, displayName: first, email: body.email, phone: body.phone, city: body.city, emailVerified: false });
    return json(201, s.me);
  },
  'POST /auth/login': ({ s, body }) => {
    if (!body.login || !body.password || body.password === 'errada') {
      return problem(401, 'invalid-credentials', 'Não foi possível entrar', 'E-mail/CPF ou senha incorretos.');
    }
    // "loja" no login simula a equipe (MFA obrigatório); qualquer outro vira cliente
    const isStaff = /loja|netto/i.test(body.login);
    s.pending = isStaff ? 'owner' : 'customer';
    if (isStaff || /mfa/i.test(body.login)) return json(200, { mfaRequired: true });
    return load('auth/me-cliente.json').then((me) => {
      s.me = clone(me);
      return json(200, s.me);
    });
  },
  'POST /auth/mfa/verify': ({ s, body }) => {
    const ok = body.code === '123456' || /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(body.recoveryCode ?? '');
    if (!ok) return invalid([{ field: body.recoveryCode ? 'recoveryCode' : 'code', message: 'Código incorreto. Confira no app e tente de novo.' }]);
    if (s.me) {
      s.me.mfaRequired = false;
      return json(200, s.me);
    }
    return load(s.pending === 'customer' ? 'auth/me-cliente.json' : 'auth/me-owner.json').then((me) => {
      s.me = clone(me);
      return json(200, s.me);
    });
  },
  'POST /auth/logout': ({ s }) => {
    s.me = null;
    return json(204);
  },
  'POST /auth/password/forgot': () => json(202, undefined),
  'POST /auth/password/reset': ({ body }) => {
    if (!body.token) return problem(400, 'bad-request', 'Link inválido', 'O link de redefinição é inválido.');
    if (body.token === 'vencido') return problem(410, 'token-expired', 'Link vencido', 'Este link venceu. Peça um novo.');
    if (!PASSWORD_RULE.test(body.password ?? '')) return invalid([{ field: 'password', message: 'Mínimo de 8 caracteres, com letra e número.' }]);
    return json(204);
  },

  // ===== 6.1 Minha conta =====
  'GET /me': ({ s }) => requireUser(s) ?? json(200, { ...s.profile, role: s.me.role }),
  'PATCH /me': ({ s, body }) => {
    const errors = [];
    if ('fullName' in body && !String(body.fullName).trim()) errors.push({ field: 'fullName', message: 'Informe seu nome completo.' });
    if ('phone' in body && String(body.phone).replace(/\D/g, '').length < 10) errors.push({ field: 'phone', message: 'Informe o celular com DDD.' });
    if (errors.length) return invalid(errors);
    Object.assign(s.profile, body);
    if (body.displayName) s.me.displayName = body.displayName;
    return json(200, s.profile);
  },
  'PUT /me/password': ({ s, body }) => {
    if (body.currentPassword === 'errada') return invalid([{ field: 'currentPassword', message: 'Senha atual incorreta.' }]);
    if (!PASSWORD_RULE.test(body.newPassword ?? '')) return invalid([{ field: 'newPassword', message: 'Mínimo de 8 caracteres, com letra e número.' }]);
    s.profile.passwordChangedAt = nowIso();
    s.events.unshift({ event: 'password_changed', deviceLabel: 'Este dispositivo', city: 'Recife, PE', createdAt: nowIso() });
    return json(204);
  },
  'GET /me/sessions': ({ s }) => json(200, { items: s.sessions }),
  'DELETE /me/sessions/:id': ({ s, args: [id] }) => {
    s.sessions = s.sessions.filter((x) => x.id !== id || x.current);
    return json(204);
  },
  'POST /me/sessions/revoke-others': ({ s }) => {
    s.sessions = s.sessions.filter((x) => x.current);
    return json(204);
  },
  'GET /me/security-events': ({ s, params }) => json(200, { items: s.events.slice(0, Number(params.get('limit')) || 10) }),
  'POST /me/mfa/totp': ({ s }) => {
    s.totp = 'JBSWY3DPEHPK3PXP';
    return json(200, { otpauthUri: `otpauth://totp/Netto%20Motos:conta?secret=${s.totp}&issuer=Netto%20Motos` });
  },
  'POST /me/mfa/totp/confirm': ({ s, body }) => {
    if (body.code !== '123456') return invalid([{ field: 'code', message: 'Código incorreto. Confira no app e tente de novo.' }]);
    s.profile.mfaEnabled = true;
    const codes = Array.from({ length: 8 }, () => `${Math.random().toString(36).slice(2, 6)}-${Math.random().toString(36).slice(2, 6)}`.toUpperCase());
    return json(200, { recoveryCodes: codes });
  },
  'DELETE /me/mfa': ({ s }) => {
    s.profile.mfaEnabled = false;
    return json(204);
  },
  'POST /me/passkeys/options': () => json(200, {
    challenge: btoa(uuid()), rp: { name: 'Netto Motos' }, user: { id: btoa('mock'), name: 'conta', displayName: 'Conta' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }], timeout: 300000,
  }),
  'POST /me/passkeys': ({ s, body }) => {
    const passkey = { id: uuid(), label: body.label ?? 'Este aparelho', createdAt: nowIso() };
    s.profile.passkeys.push(passkey);
    return json(201, passkey);
  },
  'DELETE /me/passkeys/:id': ({ s, args: [id] }) => {
    s.profile.passkeys = s.profile.passkeys.filter((p) => p.id !== id);
    return json(204);
  },
  'GET /me/addresses': ({ s }) => json(200, { items: s.addresses }),
  'POST /me/addresses': ({ s, body }) => {
    const errors = validateAddress(body);
    if (errors.length) return invalid(errors);
    const address = { id: uuid(), complement: '', ...body, isDefault: s.addresses.length === 0 };
    s.addresses.push(address);
    return json(201, address);
  },
  'PATCH /me/addresses/:id': ({ s, body, args: [id] }) => {
    const address = s.addresses.find((a) => a.id === id);
    if (!address) return notFound();
    const errors = validateAddress({ ...address, ...body });
    if (errors.length) return invalid(errors);
    Object.assign(address, body);
    return json(200, address);
  },
  'DELETE /me/addresses/:id': ({ s, args: [id] }) => {
    const removed = s.addresses.find((a) => a.id === id);
    s.addresses = s.addresses.filter((a) => a.id !== id);
    if (removed?.isDefault && s.addresses[0]) s.addresses[0].isDefault = true;
    return json(204);
  },
  'POST /me/addresses/:id/default': ({ s, args: [id] }) => {
    if (!s.addresses.some((a) => a.id === id)) return notFound();
    s.addresses.forEach((a) => { a.isDefault = a.id === id; });
    return json(204);
  },
  'GET /me/notification-preferences': ({ s }) => json(200, s.prefs),
  'PUT /me/notification-preferences': ({ s, body }) => {
    s.prefs = body;
    return json(200, s.prefs);
  },
  'GET /me/notifications': ({ s, params }) => json(200, {
    ...paginate(s.notifications, params), unread: s.notifications.filter((n) => !n.readAt).length,
  }),
  'POST /me/notifications/read': ({ s }) => {
    s.notifications.forEach((n) => { n.readAt ??= nowIso(); });
    return json(204);
  },
  'GET /me/consents': ({ s }) => json(200, s.consents),
  'PUT /me/consents/:purpose': ({ s, body, args: [purpose] }) => {
    const consent = s.consents.find((c) => c.purpose === purpose);
    if (!consent) return notFound();
    Object.assign(consent, { granted: Boolean(body.granted), updatedAt: nowIso() });
    return json(200, consent);
  },
  'POST /me/data-export': () => json(202, { requestId: uuid() }),
  'POST /me/account-deletion': ({ s, body }) => {
    if (!body.password || body.password === 'errada') return invalid([{ field: 'password', message: 'Senha incorreta.' }]);
    s.me = null;
    return json(202, undefined);
  },

  // ===== 6.2 Catálogo =====
  'GET /home': ({ s }) => {
    const list = published(s);
    return json(200, {
      hero: s.home.hero,
      featured: list.slice().sort((a, b) => b._views - a._views).slice(0, 8).map(toCard),
      categories: s.categories.map((c) => ({
        id: c.id, name: c.name, type: c.type, icon: c.icon, count: list.filter((m) => m.categoryId === c.id).length,
      })),
      typeCounts: {
        electric: list.filter((m) => m.type === 'electric').length,
        combustion: list.filter((m) => m.type === 'combustion').length,
      },
      stats: { delivered: s.home.stats.delivered },
    });
  },
  'GET /categories': ({ s }) => json(200, { items: s.categories.map(({ id, name, type, icon }) => ({ id, name, type, icon })) }),
  'GET /brands': ({ s, params }) => {
    const type = params.get('type');
    const ids = new Set(published(s).filter((m) => !type || m.type === type).map((m) => m.brand.id));
    return json(200, { items: s.brands.filter((b) => ids.has(b.id)) });
  },
  'GET /models': ({ s, params }) => {
    const list = filterModels(s, params);
    return json(200, { ...paginate(list, params, toCard), total: list.length, facets: facets(s, filterModels(s, withoutFacetFilters(params))) });
  },
  'GET /models/:id': ({ s, args: [id] }) => {
    const model = published(s).find((m) => m.id === id);
    return model ? json(200, strip(model)) : notFound();
  },
  'GET /models/:id/related': ({ s, params, args: [id] }) => {
    const model = s.models.find((m) => m.id === id);
    if (!model) return notFound();
    const related = published(s).filter((m) => m.id !== id && m.type === model.type)
      .sort((a, b) => Math.abs(a.priceCents - model.priceCents) - Math.abs(b.priceCents - model.priceCents))
      .slice(0, Number(params.get('limit')) || 4);
    return json(200, { items: related.map(toCard) });
  },
  'GET /models/:id/reviews': ({ s, params, args: [id] }) => {
    const model = s.models.find((m) => m.id === id);
    if (!model) return notFound();
    let items = s.reviews.filter((r) => r.modelId === id);
    if (params.get('withPhotos') === 'true') items = items.filter((r) => r.photos.length);
    const sort = params.get('sort') ?? 'relevant';
    if (sort === 'recent') items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    else if (sort === 'critical') items.sort((a, b) => a.rating - b.rating);
    else items.sort((a, b) => b.helpfulCount - a.helpfulCount);
    return json(200, {
      ...paginate(items.map(({ modelId, ...r }) => r), params),
      summary: { avg: model.ratingAvg, count: model.ratingCount, dist: model.ratingDist, withPhotos: s.reviews.filter((r) => r.modelId === id && r.photos.length).length },
    });
  },
  'GET /models/:id/questions': ({ s, params, args: [id] }) => {
    const items = s.questions.filter((q) => q.modelId === id && q.answer);
    return json(200, { ...paginate(items.map(({ modelId, ...q }) => q), params), total: items.length });
  },
  'GET /search/suggest': ({ s, params }) => {
    const q = (params.get('q') ?? '').trim();
    if (q.length < 2 || q.length > 60) return invalid([{ field: 'q', message: 'Digite de 2 a 60 caracteres.' }]);
    const query = new URLSearchParams({ q });
    return json(200, { items: filterModels(s, query).slice(0, 6).map(({ id, title, type, priceCents }) => ({ id, title, type, priceCents })) });
  },

  // ===== 6.3 Pedidos =====
  'POST /orders': ({ s, body, headers }) => requireUser(s) ?? idempotent(s, headers, body, () => {
    const model = published(s).find((m) => m.id === body.modelId);
    if (!model) return notFound();
    const errors = [];
    if (!['reservation', 'whatsapp'].includes(body.kind)) errors.push({ field: 'kind', message: 'Tipo de pedido inválido.' });
    if (!['pickup', 'delivery'].includes(body.fulfillment)) errors.push({ field: 'fulfillment', message: 'Escolha retirada ou entrega.' });
    if (body.fulfillment === 'delivery' && !s.addresses.some((a) => a.id === body.addressId)) {
      errors.push({ field: 'addressId', message: 'Escolha um endereço para a entrega.' });
    }
    if ((body.note ?? '').length > 500) errors.push({ field: 'note', message: 'Use no máximo 500 caracteres.' });
    if (errors.length) return invalid(errors);
    const color = model.colors.find((c) => c.key === body.colorKey);
    if (!color) return invalid([{ field: 'colorKey', message: 'Escolha uma cor.' }]);
    const open = s.orders.filter((o) => o.status === 'awaiting_payment').length;
    if (open >= s.settings.maxOpenOrdersPerCustomer) {
      return problem(409, 'too-many-open-orders', 'Limite de pedidos em aberto', `Você já tem ${open} pedidos aguardando pagamento. Pague ou cancele um deles para criar outro.`);
    }
    const hours = body.kind === 'reservation' ? s.settings.reservationHoldHours : s.settings.whatsappHoldHours;
    const address = body.fulfillment === 'delivery' ? s.addresses.find((a) => a.id === body.addressId) : null;
    const created = nowIso();
    const order = {
      id: uuid(), code: `NM-${String(s.nextCode++).padStart(4, '0')}`, kind: body.kind, status: 'awaiting_payment',
      item: { modelId: model.id, title: model.title, colorLabel: color.label, specsSummary: model.specsSummary, unitPriceCents: model.priceCents + color.priceDeltaCents, coverUrl: model.coverUrl },
      fulfillment: body.fulfillment,
      ...(address ? { address: { label: address.label, line: `${address.street}, ${address.number} · ${address.district}`, city: address.city, state: address.state } } : {}),
      subtotalCents: model.priceCents + color.priceDeltaCents, shippingCents: 0, registrationFeeCents: 0, discountCents: 0,
      totalCents: model.priceCents + color.priceDeltaCents,
      ...(body.tradeIn ? { tradeIn: body.tradeIn } : {}), ...(body.note ? { note: body.note } : {}),
      holdUntil: new Date(Date.now() + hours * 3600000).toISOString(), createdAt: created,
      timeline: [{ status: 'awaiting_payment', at: created }],
    };
    order.whatsapp = { text: whatsappText(order) };
    s.orders.unshift(order);
    return json(201, order);
  }),
  'GET /me/orders': ({ s, params }) => {
    let list = s.orders;
    if (params.get('kind')) list = list.filter((o) => o.kind === params.get('kind'));
    const statuses = params.getAll('status');
    if (statuses.length) list = list.filter((o) => statuses.includes(o.status));
    const q = normalize(params.get('q') ?? '');
    if (q) list = list.filter((o) => normalize(`${o.code} ${o.item.title}`).includes(q));
    return requireUser(s) ?? json(200, paginate(list, params));
  },
  'GET /me/orders/:code': ({ s, args: [code] }) => requireUser(s) ?? (s.orders.find((o) => o.code === code) ? json(200, s.orders.find((o) => o.code === code)) : notFound()),
  'POST /me/orders/:code/cancel': ({ s, body, headers, args: [code] }) => requireUser(s) ?? idempotent(s, headers, body, () => {
    const order = s.orders.find((o) => o.code === code);
    if (!order) return notFound();
    if (order.status !== 'awaiting_payment') {
      return problem(409, 'order-not-cancellable', 'Pedido não pode ser cancelado', 'Só dá para cancelar enquanto o pedido aguarda pagamento.');
    }
    order.status = 'cancelled';
    order.cancelledAt = nowIso();
    order.timeline.push({ status: 'cancelled', at: order.cancelledAt });
    return json(200, order);
  }),
  'POST /me/orders/:code/whatsapp-opened': () => json(204),
  'POST /models/:id/reviews': ({ s, body, args: [id] }) => {
    const auth = requireUser(s);
    if (auth) return auth;
    const pending = s.pendingReviews.find((p) => p.modelId === id && p.orderCode === body.orderCode);
    if (!pending) return problem(403, 'forbidden', 'Avaliação não permitida', 'Só quem recebeu esta moto pode avaliar.');
    const errors = [];
    if (!(body.rating >= 1 && body.rating <= 5)) errors.push({ field: 'rating', message: 'Escolha de 1 a 5 estrelas.' });
    if (!body.title?.trim()) errors.push({ field: 'title', message: 'Dê um título à avaliação.' });
    if ((body.comment ?? '').trim().length < 20) errors.push({ field: 'comment', message: 'Escreva pelo menos 20 caracteres.' });
    if (errors.length) return invalid(errors);
    s.pendingReviews = s.pendingReviews.filter((p) => p !== pending);
    return json(201, { id: uuid(), status: 'pending' });
  },
  'POST /models/:id/questions': ({ s, body, args: [id] }) => {
    const auth = requireUser(s);
    if (auth) return auth;
    const text = String(body.body ?? '').trim();
    if (text.length < 5) return invalid([{ field: 'body', message: 'Escreva a pergunta com pelo menos 5 caracteres.' }]);
    // a API filtra telefone e e-mail do texto
    const clean = text.replace(/\S+@\S+/g, '[removido]').replace(/\(?\d{2}\)?\s?9?\s?\d{4}-?\d{4}/g, '[removido]');
    const question = { id: uuid(), modelId: id, modelTitle: s.models.find((m) => m.id === id)?.title, body: clean, createdAt: nowIso() };
    s.myQuestions.unshift(question);
    return json(201, question);
  },
  'GET /me/questions': ({ s }) => requireUser(s) ?? json(200, { items: s.myQuestions }),
  'GET /me/reviews/pending': ({ s }) => requireUser(s) ?? json(200, { items: s.pendingReviews }),
  'GET /me/recently-viewed': ({ s }) => requireUser(s) ?? json(200, { items: s.viewed }),

  // ===== 6.4 Painel =====
  'GET /admin/dashboard': ({ s }) => requireAdmin(s) ?? json(200, {
    ...s.dashboard, pendingPayments: s.adminOrders.filter((o) => o.status === 'awaiting_payment').length,
  }),
  'GET /admin/orders': ({ s, params }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    let list = s.adminOrders;
    const statuses = params.getAll('status');
    if (statuses.length) list = list.filter((o) => statuses.includes(o.status));
    if (params.get('kind')) list = list.filter((o) => o.kind === params.get('kind'));
    const q = normalize(params.get('q') ?? '');
    if (q) list = list.filter((o) => normalize(`${o.code} ${o.customer.name} ${o.customer.email}`).includes(q));
    return json(200, paginate(list, params, adminOrderOut));
  },
  'GET /admin/orders/:id': ({ s, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const order = s.adminOrders.find((o) => o.id === id);
    return order ? json(200, adminOrderOut(order), etag(order._version)) : notFound();
  },
  'POST /admin/orders/:id/payments': ({ s, body, headers, args: [id] }) => requireAdmin(s) ?? idempotent(s, headers, body, () => {
    const order = s.adminOrders.find((o) => o.id === id);
    if (!order) return notFound();
    if (order.status !== 'awaiting_payment') return problem(409, 'invalid-transition', 'Pagamento não permitido', 'Este pedido não está aguardando pagamento.');
    if (!(body.amountCents > 0)) return invalid([{ field: 'amountCents', message: 'Informe o valor recebido.' }]);
    const payment = { id: uuid(), method: body.method, amountCents: body.amountCents, installments: body.installments ?? null, institution: body.institution ?? null, note: body.note ?? null, createdAt: nowIso(), revertedAt: null };
    order.payments.push(payment);
    const paid = order.payments.filter((p) => !p.revertedAt).reduce((sum, p) => sum + p.amountCents, 0);
    if (paid >= order.totalCents) {
      order.status = 'paid';
      order.paidAt = payment.createdAt;
      order.timeline.push({ status: 'paid', at: payment.createdAt });
    }
    order._version += 1;
    return json(201, adminOrderOut(order), etag(order._version));
  }),
  'POST /admin/payments/:id/revert': ({ s, body, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const order = s.adminOrders.find((o) => o.payments.some((p) => p.id === id));
    if (!order) return notFound();
    if (!body.reason?.trim()) return invalid([{ field: 'reason', message: 'Diga por que o pagamento foi desfeito.' }]);
    const payment = order.payments.find((p) => p.id === id);
    if (payment.revertedAt) return problem(409, 'already-reverted', 'Pagamento já desfeito', 'Este pagamento já foi desfeito.');
    if (order.status !== 'paid') return problem(409, 'invalid-transition', 'Não dá para desfazer', 'A moto já foi separada ou entregue.');
    payment.revertedAt = nowIso();
    order.status = 'awaiting_payment';
    delete order.paidAt;
    order._version += 1;
    return json(200, adminOrderOut(order), etag(order._version));
  },
  'PATCH /admin/orders/:id/status': ({ s, body, headers, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const order = s.adminOrders.find((o) => o.id === id);
    if (!order) return notFound();
    const stale = checkMatch(headers, order._version);
    if (stale) return stale;
    const allowed = { awaiting_payment: ['cancelled'], paid: ['ready', 'cancelled'], ready: ['delivered'] };
    if (!(allowed[order.status] ?? []).includes(body.to)) {
      return problem(409, 'invalid-transition', 'Transição inválida', 'Este pedido não pode ir para esse status agora.');
    }
    order.status = body.to;
    const at = nowIso();
    if (body.to === 'delivered') order.deliveredAt = at;
    if (body.to === 'cancelled') order.cancelledAt = at;
    order.timeline.push({ status: body.to, at });
    order._version += 1;
    return json(200, adminOrderOut(order), etag(order._version));
  },
  'GET /admin/models': ({ s, params }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    let list = s.models.filter((m) => m._status !== 'archived');
    if (params.get('status')) list = list.filter((m) => m._status === params.get('status'));
    if (params.get('type')) list = list.filter((m) => m.type === params.get('type'));
    const q = normalize(params.get('q') ?? '');
    if (q) list = list.filter((m) => normalize(`${m.title} ${m.brand.name} ${m.category.name}`).includes(q));
    return json(200, paginate(list, params, (m) => ({
      ...toCard(m), status: m._status, brand: m.brand, category: m.category, photosCount: m.photos.length,
      stock: m.colors.reduce((sum, c) => sum + c.available, 0),
    })));
  },
  'GET /admin/models/:id': ({ s, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const m = s.models.find((x) => x.id === id);
    if (!m) return notFound();
    return json(200, { ...strip(m), status: m._status, colors: m.colors.map((c) => ({ ...c, stock: c.available })) }, etag(m._version));
  },
  'POST /admin/models': ({ s, body }) => requireAdmin(s) ?? saveModel(s, body, null),
  'PATCH /admin/models/:id': ({ s, body, headers, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const model = s.models.find((m) => m.id === id);
    if (!model) return notFound();
    return checkMatch(headers, model._version) ?? saveModel(s, body, model);
  },
  'POST /admin/models/:id/archive': ({ s, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const model = s.models.find((m) => m.id === id);
    if (!model) return notFound();
    model._status = 'archived';
    model._version += 1;
    return json(204);
  },
  'GET /admin/customers': ({ s, params }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const q = normalize(params.get('q') ?? '');
    const list = s.customers.filter((c) => !q || normalize(`${c.name} ${c.email} ${c.phone}`).includes(q) || (q.replace(/\D/g, '') && c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, ''))));
    return json(200, paginate(list, params, (c) => customerSummary(s, c)));
  },
  'GET /admin/customers/:id': ({ s, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const c = s.customers.find((x) => x.id === id);
    if (!c) return notFound();
    const open = s.adminOrders.filter((o) => o.customer.id === id).map((o) => ({
      id: o.id, code: o.code, kind: o.kind, status: o.status, title: `${o.item.title} (${o.item.colorLabel})`, totalCents: o.totalCents, createdAt: o.createdAt,
    }));
    return json(200, {
      ...customerSummary(s, c), interest: c.interest, reviewsCount: c.reviewsCount,
      note: { body: c.note.body }, history: [...open, ...c.history],
    }, etag(c.note._version));
  },
  'PUT /admin/customers/:id/note': ({ s, body, headers, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const c = s.customers.find((x) => x.id === id);
    if (!c) return notFound();
    const stale = checkMatch(headers, c.note._version);
    if (stale) return stale;
    if ((body.body ?? '').length > 2000) return invalid([{ field: 'body', message: 'Use no máximo 2.000 caracteres.' }]);
    c.note = { body: body.body ?? '', _version: c.note._version + 1 };
    return json(200, { body: c.note.body }, etag(c.note._version));
  },
  'GET /admin/reviews': ({ s, params }) => requireAdmin(s) ?? json(200, {
    items: s.adminReviews.filter((r) => !params.get('status') || r.status === params.get('status')), nextCursor: null,
  }),
  'PATCH /admin/reviews/:id': ({ s, body, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const review = s.adminReviews.find((r) => r.id === id);
    if (!review) return notFound();
    if (!['approved', 'rejected'].includes(body.status)) return invalid([{ field: 'status', message: 'Escolha publicar ou recusar.' }]);
    Object.assign(review, { status: body.status, ...(body.reply ? { reply: { body: body.reply, createdAt: nowIso() } } : {}) });
    return json(200, review);
  },
  'GET /admin/questions': ({ s }) => requireAdmin(s) ?? json(200, { items: s.adminQuestions, nextCursor: null }),
  'POST /admin/questions/:id/answer': ({ s, body, args: [id] }) => {
    const deny = requireAdmin(s);
    if (deny) return deny;
    const question = s.adminQuestions.find((q) => q.id === id);
    if (!question) return notFound();
    if ((body.body ?? '').trim().length < 2) return invalid([{ field: 'body', message: 'Escreva a resposta.' }]);
    s.adminQuestions = s.adminQuestions.filter((q) => q.id !== id);
    return json(200, { ...question, answer: { body: body.body, createdAt: nowIso() } });
  },
  'GET /admin/sales/export': ({ s }) => {
    const deny = requireAdmin(s, { owner: true });
    if (deny) return deny;
    const rows = [['Pedido', 'Data', 'Cliente', 'Tipo', 'Moto', 'Total (R$)', 'Status']];
    s.adminOrders.forEach((o) => rows.push([o.code, o.createdAt.slice(0, 10), o.customer.name, o.kind, o.item.title, (o.totalCents / 100).toFixed(2).replace('.', ','), o.status]));
    const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    return new Response(`﻿${csv}`, { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8', 'X-Request-Id': uuid() } });
  },
  'GET /admin/settings': ({ s }) => requireAdmin(s, { owner: true }) ?? json(200, strip(s.settings), etag(s.settings._version)),
  'PATCH /admin/settings': ({ s, body, headers }) => {
    const deny = requireAdmin(s, { owner: true });
    if (deny) return deny;
    const stale = checkMatch(headers, s.settings._version);
    if (stale) return stale;
    const errors = [];
    if (!(body.reservationHoldHours >= 1 && body.reservationHoldHours <= 168)) errors.push({ field: 'reservationHoldHours', message: 'Use de 1 a 168 horas.' });
    if (!(body.whatsappHoldHours >= 1 && body.whatsappHoldHours <= 168)) errors.push({ field: 'whatsappHoldHours', message: 'Use de 1 a 168 horas.' });
    if (!(body.maxOpenOrdersPerCustomer >= 1 && body.maxOpenOrdersPerCustomer <= 10)) errors.push({ field: 'maxOpenOrdersPerCustomer', message: 'Use de 1 a 10.' });
    if (!/^55\d{10,11}$/.test(body.whatsappNumber ?? '')) errors.push({ field: 'whatsappNumber', message: 'Só dígitos, com 55 e DDD.' });
    if (errors.length) return invalid(errors);
    Object.assign(s.settings, body, { _version: s.settings._version + 1 });
    return json(200, strip(s.settings), etag(s.settings._version));
  },
};

function withoutFacetFilters(params) {
  const copy = new URLSearchParams(params);
  ['category', 'brand', 'voltage', 'ccMin', 'ccMax', 'availability', 'cursor', 'limit'].forEach((k) => copy.delete(k));
  return copy;
}

function validateAddress(a) {
  const errors = [];
  if (!a.label?.trim()) errors.push({ field: 'label', message: 'Dê um nome ao endereço (ex.: Casa).' });
  if (!/^\d{5}-?\d{3}$/.test(a.cep ?? '')) errors.push({ field: 'cep', message: 'CEP com 8 dígitos.' });
  if (!a.street?.trim()) errors.push({ field: 'street', message: 'Informe a rua.' });
  if (!a.number?.trim()) errors.push({ field: 'number', message: 'Informe o número (ou "s/n").' });
  if (!a.city?.trim()) errors.push({ field: 'city', message: 'Informe a cidade.' });
  if (!/^[A-Z]{2}$/.test(a.state ?? '')) errors.push({ field: 'state', message: 'UF com 2 letras.' });
  return errors;
}

function customerSummary(s, c) {
  const orders = s.adminOrders.filter((o) => o.customer.id === c.id);
  const all = [...orders.map((o) => ({ status: o.status, totalCents: o.totalCents, createdAt: o.createdAt })), ...c.history];
  const counted = all.filter((o) => !['cancelled', 'expired', 'awaiting_payment'].includes(o.status));
  return {
    id: c.id, name: c.name, email: c.email, phone: c.phone, interest: c.interest, createdAt: c.createdAt,
    ordersCount: all.length, totalSpentCents: counted.reduce((sum, o) => sum + o.totalCents, 0),
    pendingCount: orders.filter((o) => o.status === 'awaiting_payment').length,
    lastOrderAt: all.map((o) => o.createdAt).sort().pop() ?? null,
  };
}

function saveModel(s, body, existing) {
  const errors = [];
  if (!['electric', 'combustion'].includes(body.type)) errors.push({ field: 'type', message: 'Escolha o tipo.' });
  const publishing = body.status === 'published';
  if (!body.title?.trim()) errors.push({ field: 'title', message: 'Informe o título do anúncio.' });
  if (publishing) {
    if (!(body.priceCents > 0)) errors.push({ field: 'priceCents', message: 'Informe o preço.' });
    if (!body.description?.trim()) errors.push({ field: 'description', message: 'Escreva a descrição.' });
    if (!s.brands.some((b) => b.id === body.brandId)) errors.push({ field: 'brandId', message: 'Escolha a marca.' });
    if (!s.categories.some((c) => c.id === body.categoryId)) errors.push({ field: 'categoryId', message: 'Escolha a categoria.' });
    if (!body.colors?.length) errors.push({ field: 'colors', message: 'Cadastre pelo menos uma cor.' });
    const sp = body.specs ?? {};
    if (body.type === 'electric' && !(sp.voltageV > 0 && sp.topSpeedKmh > 0)) errors.push({ field: 'topSpeedKmh', message: 'Informe voltagem e velocidade máxima.' });
    if (body.type === 'combustion' && !(sp.displacementCc > 0 && sp.powerHp > 0 && sp.topSpeedKmh > 0 && sp.tankL > 0)) {
      errors.push({ field: 'displacementCc', message: 'Informe cilindrada, potência, velocidade e tanque.' });
    }
  }
  if (errors.length) return invalid(errors);
  const brand = s.brands.find((b) => b.id === body.brandId) ?? existing?.brand ?? s.brands[0];
  const category = s.categories.find((c) => c.id === body.categoryId) ?? existing?.category ?? s.categories[0];
  const colors = (body.colors ?? []).map((c) => ({
    key: c.key, label: c.label, hex: c.hex, sku: `${c.key}`.toUpperCase(), priceDeltaCents: c.priceDeltaCents ?? 0,
    available: Math.min(c.stock ?? 0, 10), leadDays: c.leadDays ?? null,
  }));
  const total = colors.reduce((sum, c) => sum + c.available, 0);
  const sp = body.specs ?? {};
  const model = existing ?? {
    id: [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join(''),
    ratingAvg: 0, ratingCount: 0, ratingDist: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }, questionsCount: 0, _views: 0, _version: 0,
    photos: [{ url: 'img/placeholders/produto-4x3.svg', alt: body.title }], coverUrl: 'img/placeholders/produto-4x3.svg',
  };
  Object.assign(model, {
    type: body.type, title: body.title, slug: normalize(body.title).replace(/[^a-z0-9]+/g, '-'), description: body.description ?? '',
    brand: { id: brand.id, name: brand.name }, category: { id: category.id, name: category.name }, categoryId: category.id,
    modelYear: body.modelYear ?? '', priceCents: body.priceCents ?? 0, specs: { type: body.type, ...sp }, colors,
    specsSummary: body.type === 'electric' ? [`${sp.voltageV} V`, `${sp.topSpeedKmh} km/h`] : [`${sp.displacementCc} cc`, `${sp.powerHp} cv`, `${sp.topSpeedKmh} km/h`],
    coverAlt: body.title,
    availability: total === 0 ? { status: 'on_order', label: `Sob encomenda · ${Math.min(...colors.map((c) => c.leadDays ?? 30))} dias` }
      : total <= 2 ? { status: 'low_stock', label: `Últimas ${total} unidade${total > 1 ? 's' : ''}` } : { status: 'in_stock', label: 'Pronta entrega' },
    _status: body.status, _publishedAt: body.status === 'published' ? (existing?._publishedAt ?? nowIso()) : existing?._publishedAt ?? null,
    _version: model._version + 1,
  });
  if (!existing) s.models.push(model);
  return json(existing ? 200 : 201, { ...strip(model), status: model._status }, etag(model._version));
}

// ---------- Entrada: chamada pelo http.js ----------
const table = Object.entries(routes).map(([key, handler]) => {
  const [method, pattern] = key.split(' ');
  return { key, method, handler, regex: new RegExp(`^${pattern.replace(/:[a-zA-Z]+/g, '([^/]+)')}$`) };
});

/**
 * @param {string} method
 * @param {string} path
 * @param {RequestInit & { headers: Record<string, string> }} init
 * @returns {Promise<Response>}
 */
export async function mockFetch(method, path, init) {
  const url = new URL(path, 'http://mock');
  const route = table.find((r) => r.method === method && r.regex.test(url.pathname));
  if (!route) return problem(404, 'not-found', 'Rota sem mock', `Nenhum mock para ${method} ${url.pathname}.`);
  const s = await getState();

  // só GET demora: é o que mostra os esqueletos; ações respondem rápido
  await delay(method === 'GET' && !path.startsWith('/auth') ? config.mockDelayMs : 150);
  init.signal?.throwIfAborted();

  const forced = forcedFailure(route.key);
  if (forced) return forced;

  const args = url.pathname.match(route.regex).slice(1).map(decodeURIComponent);
  const body = init.body ? JSON.parse(init.body) : {};
  return route.handler({ s, params: url.searchParams, body, headers: init.headers ?? {}, args });
}
