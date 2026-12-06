// Servidor de mentira para desenvolvimento: responde às rotas de docs/vitrine-simplificada.md
// com o estoque de mocks/veiculos.json, no mesmo formato da API Spring (Response de verdade,
// com status, Retry-After e Problem Details). Só é carregado pelo http.js quando a rota está
// em config.mockedRoutes, e nunca fora de localhost.
// Para dar para testar o fluxo inteiro (cadastrar no painel → aparecer na loja), o estado fica
// no localStorage deste navegador. Para voltar ao estoque original: abra qualquer página com ?reset-mock.
import { config } from '../config.js';

const MOCKS = new URL('../../mocks/', import.meta.url);
const STORAGE_KEY = 'nm-mock-vitrine';
const PROBLEM_BASE = 'https://api.nettomotos.com.br/problems/';
const TZ = 'America/Recife';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const uuid = () => crypto.randomUUID();
const normalize = (text) => String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---------- Datas (dia no fuso de Recife, "AAAA-MM-DD") ----------
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
const today = () => dayFmt.format(new Date());
const addDays = (days) => dayFmt.format(new Date(Date.now() + days * 86400000));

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
  });
}

const notFound = () => problem(404, 'not-found', 'Não encontrado', 'Esse veículo não está mais disponível.');
const invalid = (errors) => problem(422, 'validation', 'Dados inválidos', 'Confira os campos destacados.', errors);
const unauthorized = () => problem(401, 'unauthorized', 'Sem sessão', 'Entre para continuar.');

// ---------- Estado ----------
let state = null;

async function getState() {
  if (state) return state;
  if (new URLSearchParams(location.search).has('reset-mock')) localStorage.removeItem(STORAGE_KEY);

  try {
    state = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    state = null;
  }
  if (!state?.vehicles) {
    const seed = await fetch(new URL('veiculos.json', MOCKS), { cache: 'no-store' }).then((r) => r.json());
    state = { vehicles: seed.items.map(fromSeed), session: null, nextId: 100 };
    save();
  }
  return state;
}

const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

/** Os mocks guardam datas relativas a hoje; aqui viram datas de verdade. */
function fromSeed(item) {
  const { publishedDaysAgo, promo, ...rest } = item;
  return {
    ...rest,
    publishedAt: new Date(Date.now() - (publishedDaysAgo ?? 0) * 86400000).toISOString(),
    promo: promo ? { priceCents: promo.priceCents, startsAt: addDays(-promo.startsDaysAgo), endsAt: addDays(promo.endsInDays) } : null,
  };
}

// ---------- Ajudantes de vitrine ----------
const COVER = 'img/placeholders/produto-4x3.svg';
const onSale = (s) => s.vehicles.filter((v) => v.status === 'published');
const promoActive = (v) => Boolean(v.promo && v.promo.startsAt <= today() && today() <= v.promo.endsAt);
const brandGroup = (v) => (v.powertrain === 'eletrica' ? 'Elétricas' : v.brand);
const salePrice = (v) => (promoActive(v) ? v.promo.priceCents : v.priceCents);

function publicPromo(v) {
  if (!promoActive(v)) return null;
  return {
    priceCents: v.promo.priceCents,
    endsAt: v.promo.endsAt,
    discountPercent: Math.round((1 - v.promo.priceCents / v.priceCents) * 100),
  };
}

/** VehicleCard do contrato (lista e cartões). */
function toCard(v) {
  return {
    id: v.id,
    kind: v.kind,
    powertrain: v.powertrain,
    title: v.title,
    version: v.version,
    yearManufacture: v.yearManufacture,
    yearModel: v.yearModel,
    km: v.km,
    fuel: v.fuel,
    brandGroup: brandGroup(v),
    priceCents: v.priceCents,
    promo: publicPromo(v),
    coverUrl: COVER,
    coverAlt: v.title,
    clicks7d: v.clicks7d,
  };
}

const SORTS = {
  clicks: (a, b) => b.clicks7d - a.clicks7d,
  price_asc: (a, b) => salePrice(a) - salePrice(b),
  price_desc: (a, b) => salePrice(b) - salePrice(a),
  year: (a, b) => b.yearModel - a.yearModel || b.yearManufacture - a.yearManufacture,
  km: (a, b) => a.km - b.km,
};

function filterVehicles(s, params) {
  let list = onSale(s);
  const kind = params.get('kind');
  if (kind) list = list.filter((v) => v.kind === kind);
  const brands = params.getAll('brand');
  if (brands.length) list = list.filter((v) => brands.includes(brandGroup(v)));
  const fuel = params.get('fuel');
  if (fuel) list = list.filter((v) => v.fuel === fuel);
  if (params.get('promo') === '1') list = list.filter(promoActive);
  const priceMin = Number(params.get('priceMin')) || 0;
  const priceMax = Number(params.get('priceMax')) || Infinity;
  list = list.filter((v) => salePrice(v) >= priceMin && salePrice(v) <= priceMax);
  const yearMin = Number(params.get('yearMin')) || 0;
  const yearMax = Number(params.get('yearMax')) || Infinity;
  list = list.filter((v) => v.yearModel >= yearMin && v.yearModel <= yearMax);
  const q = normalize(params.get('q') ?? '').trim();
  if (q) {
    const words = q.split(/\s+/);
    list = list.filter((v) => {
      const text = normalize(`${v.title} ${v.brand} ${v.version} ${v.yearModel} ${v.fuel} ${v.kind === 'carro' ? 'carro' : 'moto'}`);
      return words.every((w) => text.includes(w));
    });
  }
  return list.slice().sort(SORTS[params.get('sort')] ?? SORTS.clicks);
}

function facets(s) {
  const list = onSale(s);
  const distinct = (key) => [...new Set(list.map(key))];
  return { brands: distinct(brandGroup).sort(), fuels: distinct((v) => v.fuel).sort() };
}

// ---------- Vitrine (público) ----------
function home(s) {
  const list = onSale(s);
  return {
    promotions: list.filter(promoActive).sort((a, b) => a.promo.endsAt.localeCompare(b.promo.endsAt)).map(toCard),
    top: list.slice().sort(SORTS.clicks).slice(0, 4).map(toCard),
    latest: list.filter((v) => v.showInLatest).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 4).map(toCard),
  };
}

function vehicleDetail(s, id) {
  const v = onSale(s).find((x) => x.id === id);
  if (!v) return null;
  const { clicks30d, status, showInLatest, publishedAt, promo, ...rest } = v;
  const photos = Array.from({ length: v.photos ?? 5 }, (_, i) => ({ url: COVER, alt: `${v.title} — foto ${i + 1}` }));
  const related = onSale(s)
    .filter((x) => x.id !== v.id && x.kind === v.kind)
    .sort(SORTS.clicks)
    .slice(0, 4)
    .map(toCard);
  return { ...toCard(v), ...rest, promo: publicPromo(v), photos, related };
}

// ---------- Painel (administrador) ----------
function adminCard(v) {
  return {
    ...toCard(v),
    brand: v.brand,
    status: v.status,
    showInLatest: v.showInLatest,
    clicks30d: v.clicks30d,
    promo: v.promo
      ? { ...v.promo, active: promoActive(v), discountPercent: Math.round((1 - v.promo.priceCents / v.priceCents) * 100) }
      : null,
  };
}

function requireAdmin(s) {
  if (!s.session) return unauthorized();
  if (s.session.stage !== 'ok') return problem(403, 'mfa-required', 'Código pendente', 'Confirme o código enviado ao seu e-mail.');
  return null;
}

const ME = { id: '0192f1c4-7c01-7001-9c4d-5b0e2a7f0001', name: 'Netto Motos', displayName: 'Netto', role: 'owner', mfaRequired: false };

function summary(s) {
  const live = s.vehicles.filter((v) => v.status === 'published');
  return {
    onSale: live.length,
    promotions: live.filter(promoActive).length,
    drafts: s.vehicles.filter((v) => v.status === 'draft').length,
    sold: s.vehicles.filter((v) => v.status === 'sold').length,
  };
}

const KINDS = ['moto', 'carro'];
const POWERTRAINS = { moto: ['combustao', 'eletrica'], carro: ['carro'] };
const FUELS = ['Flex', 'Gasolina', 'Diesel', 'Elétrica'];

function validateVehicle(body, publishing) {
  const errors = [];
  if (!KINDS.includes(body.kind)) errors.push({ field: 'kind', message: 'Escolha moto ou carro.' });
  else if (!POWERTRAINS[body.kind].includes(body.powertrain)) errors.push({ field: 'powertrain', message: 'Motorização inválida para esse tipo.' });
  if (!body.brand?.trim()) errors.push({ field: 'brand', message: 'Informe a marca.' });
  if (!body.model?.trim()) errors.push({ field: 'model', message: 'Informe o modelo.' });
  const year = (v) => Number.isInteger(v) && v >= 1980 && v <= new Date().getFullYear() + 1;
  if (!year(body.yearManufacture)) errors.push({ field: 'yearManufacture', message: 'Informe um ano válido.' });
  if (!year(body.yearModel)) errors.push({ field: 'yearModel', message: 'Informe um ano válido.' });
  if (!Number.isInteger(body.km) || body.km < 0) errors.push({ field: 'km', message: 'Informe a quilometragem.' });
  if (!FUELS.includes(body.fuel)) errors.push({ field: 'fuel', message: 'Escolha o combustível.' });
  if (publishing && !(Number.isInteger(body.priceCents) && body.priceCents > 0)) errors.push({ field: 'priceCents', message: 'Informe o preço para publicar.' });
  if (body.plateEnd && !/^\d$/.test(body.plateEnd)) errors.push({ field: 'plateEnd', message: 'Só o último número da placa.' });
  return errors;
}

const EDITABLE = ['kind', 'powertrain', 'brand', 'model', 'version', 'color', 'yearManufacture', 'yearModel', 'km', 'fuel', 'priceCents',
  'plateEnd', 'description', 'options', 'attrs', 'photos', 'showInLatest'];

function applyVehicle(target, body) {
  EDITABLE.forEach((key) => { if (body[key] !== undefined) target[key] = body[key]; });
  target.title = target.powertrain === 'eletrica' && target.brand.startsWith('[')
    ? `${target.kind === 'moto' ? 'Moto elétrica' : 'Carro elétrico'} ${target.model}`
    : `${target.brand} ${target.model}`.trim();
}

function savePromotion(v, body) {
  const errors = [];
  const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');
  if (!['price', 'percent', 'amount'].includes(body.mode)) errors.push({ field: 'mode', message: 'Escolha o tipo de desconto.' });
  if (!Number.isFinite(body.value) || body.value <= 0) errors.push({ field: 'value', message: 'Informe o valor do desconto.' });
  if (!dateOk(body.startsAt)) errors.push({ field: 'startsAt', message: 'Informe quando a promoção começa.' });
  if (!dateOk(body.endsAt)) errors.push({ field: 'endsAt', message: 'Informe até quando a promoção vale.' });
  else if (dateOk(body.startsAt) && body.endsAt < body.startsAt) errors.push({ field: 'endsAt', message: 'O fim não pode ser antes do começo.' });
  else if (body.endsAt < today()) errors.push({ field: 'endsAt', message: 'Essa data já passou.' });
  let priceCents = NaN;
  if (!errors.some((e) => e.field === 'value')) {
    if (body.mode === 'price') priceCents = Math.round(body.value);
    if (body.mode === 'percent') priceCents = Math.round((v.priceCents * (1 - body.value / 100)) / 100) * 100;
    if (body.mode === 'amount') priceCents = v.priceCents - Math.round(body.value);
    if (!(priceCents > 0 && priceCents < v.priceCents)) errors.push({ field: 'value', message: 'O preço da promoção precisa ser menor que o preço normal.' });
  }
  if (errors.length) return invalid(errors);
  v.promo = { priceCents, startsAt: body.startsAt, endsAt: body.endsAt };
  return null;
}

// ---------- Rotas ----------
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, regex: new RegExp(`^${pattern.replace(/:[a-zA-Z]+/g, '([^/]+)')}$`), handler });

route('GET', '/auth/csrf', () => json(200, { token: uuid() }));
route('GET', '/auth/me', (ctx) => (ctx.s.session ? json(200, { ...ME, mfaRequired: ctx.s.session.stage !== 'ok' }) : unauthorized()));

route('POST', '/auth/login', (ctx) => {
  const { email, password } = ctx.body ?? {};
  if (String(email).trim().toLowerCase() !== 'admin@nettomotos.com.br' || !password) {
    return problem(401, 'unauthorized', 'Credenciais inválidas', 'E-mail ou senha incorretos.');
  }
  ctx.s.session = { stage: 'code' };
  save();
  return json(200, { mfaRequired: true, emailHint: 'a******@nettomotos.com.br' });
});

route('POST', '/auth/mfa/verify', (ctx) => {
  if (ctx.s.session?.stage !== 'code') return unauthorized();
  const code = String(ctx.body?.code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return invalid([{ field: 'code', message: 'O código tem 6 dígitos.' }]);
  ctx.s.session = { stage: 'ok' }; // mock: qualquer código de 6 dígitos vale
  save();
  return json(200, ME);
});

route('POST', '/auth/logout', (ctx) => {
  ctx.s.session = null;
  save();
  return json(204);
});

route('GET', '/home', (ctx) => json(200, home(ctx.s)));

route('GET', '/vehicles', (ctx) => {
  const list = filterVehicles(ctx.s, ctx.params);
  const pageSize = Math.min(Number(ctx.params.get('pageSize')) || 12, 48);
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const page = Math.min(Math.max(Number(ctx.params.get('page')) || 1, 1), pages);
  return json(200, { items: list.slice((page - 1) * pageSize, page * pageSize).map(toCard), total: list.length, page, pages, facets: facets(ctx.s) });
});

route('GET', '/vehicles/:id', (ctx) => {
  const detail = vehicleDetail(ctx.s, ctx.args[0]);
  return detail ? json(200, detail) : notFound();
});

// 1 clique por visitante por dia: quem controla é o navegador (sem guardar quem é); a API só soma.
route('POST', '/vehicles/:id/whatsapp-click', (ctx) => {
  const v = onSale(ctx.s).find((x) => x.id === ctx.args[0]);
  if (!v) return notFound();
  v.clicks7d += 1;
  v.clicks30d += 1;
  save();
  return json(204);
});

route('GET', '/admin/vehicles', (ctx) => {
  const denied = requireAdmin(ctx.s);
  if (denied) return denied;
  const kind = ctx.params.get('kind');
  const status = ctx.params.get('status');
  const q = normalize(ctx.params.get('q') ?? '').trim();
  let list = ctx.s.vehicles.slice();
  if (kind) list = list.filter((v) => v.kind === kind);
  if (status) list = list.filter((v) => v.status === status);
  if (q) list = list.filter((v) => normalize(`${v.title} ${v.version}`).includes(q));
  list.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.clicks30d - a.clicks30d);
  return json(200, { items: list.map(adminCard), summary: summary(ctx.s) });
});

route('GET', '/admin/vehicles/:id', (ctx) => {
  const denied = requireAdmin(ctx.s);
  if (denied) return denied;
  const v = ctx.s.vehicles.find((x) => x.id === ctx.args[0]);
  return v ? json(200, { ...v, promo: adminCard(v).promo }) : notFound();
});

route('POST', '/admin/vehicles', (ctx) => {
  const denied = requireAdmin(ctx.s);
  if (denied) return denied;
  const body = ctx.body ?? {};
  const publishing = body.status === 'published';
  const errors = validateVehicle(body, publishing);
  if (errors.length) return invalid(errors);
  const vehicle = {
    id: `v${ctx.s.nextId++}`, status: publishing ? 'published' : 'draft', showInLatest: false, promo: null,
    publishedAt: new Date().toISOString(), clicks7d: 0, clicks30d: 0, photos: 0, options: [], attrs: {}, version: '', color: '', description: '', plateEnd: '',
  };
  applyVehicle(vehicle, body);
  ctx.s.vehicles.push(vehicle);
  save();
  return json(201, { ...vehicle, promo: null });
});

route('PATCH', '/admin/vehicles/:id', (ctx) => {
  const denied = requireAdmin(ctx.s);
  if (denied) return denied;
  const v = ctx.s.vehicles.find((x) => x.id === ctx.args[0]);
  if (!v) return notFound();
  const body = ctx.body ?? {};
  const nextStatus = body.status ?? v.status;
  const publishing = nextStatus === 'published';
  const errors = validateVehicle({ ...v, ...body }, publishing);
  if (errors.length) return invalid(errors);
  if (body.status && ['published', 'draft'].includes(body.status) && v.status !== 'sold') {
    if (v.status === 'draft' && publishing) v.publishedAt = new Date().toISOString();
    v.status = body.status;
  }
  applyVehicle(v, body);
  save();
  return json(200, { ...v, promo: adminCard(v).promo });
});

route('PUT', '/admin/vehicles/:id/promotion', (ctx) => {
  const denied = requireAdmin(ctx.s);
  if (denied) return denied;
  const v = ctx.s.vehicles.find((x) => x.id === ctx.args[0]);
  if (!v) return notFound();
  const failed = savePromotion(v, ctx.body ?? {});
  if (failed) return failed;
  save();
  return json(200, adminCard(v));
});

route('DELETE', '/admin/vehicles/:id/promotion', (ctx) => {
  const denied = requireAdmin(ctx.s);
  if (denied) return denied;
  const v = ctx.s.vehicles.find((x) => x.id === ctx.args[0]);
  if (!v) return notFound();
  v.promo = null;
  save();
  return json(204);
});

route('PUT', '/admin/vehicles/:id/sold', (ctx) => {
  const denied = requireAdmin(ctx.s);
  if (denied) return denied;
  const v = ctx.s.vehicles.find((x) => x.id === ctx.args[0]);
  if (!v) return notFound();
  if (v.status === 'draft') return problem(409, 'invalid-state', 'Ainda é rascunho', 'Publique o veículo antes de marcá-lo como vendido.');
  v.status = ctx.body?.sold ? 'sold' : 'published'; // vendido sai da vitrine e das promoções; os cliques ficam no histórico
  save();
  return json(200, adminCard(v));
});

// ---------- Entrada: imita fetch() ----------
/** @param {string} method @param {string} path @param {RequestInit} init */
export async function mockFetch(method, path, init) {
  await delay(config.mockDelayMs);
  const url = new URL(path, 'http://mock.local');
  const found = routes.find((r) => r.method === method && r.regex.test(url.pathname));
  if (!found) return problem(404, 'not-found', 'Rota sem mock', `Nenhum mock para ${method} ${url.pathname}.`);
  const s = await getState();
  const args = found.regex.exec(url.pathname).slice(1).map(decodeURIComponent);
  const body = init?.body ? JSON.parse(init.body) : undefined;
  return found.handler({ s, args, params: url.searchParams, body });
}
