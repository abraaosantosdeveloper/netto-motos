// =====================================================================================
// Netto Motos — MongoDB · schema v3.1 (completo, do zero)
// 04/12/2026 · rodar com:  mongosh "<MONGO_URL do Railway>" --file schema-mongodb.js
//
// Catálogo público: modelos de moto, categorias, marcas, vitrine da home e informações da loja.
// Nenhum dado pessoal de cliente fica aqui (clientes, pedidos, avaliações e estoque real: PostgreSQL).
// Validação no banco com $jsonSchema (validationLevel strict, validationAction error).
// Pode rodar de novo sem duplicar nada: coleção existente recebe collMod; índices são idempotentes.
// =====================================================================================

const DB_NAME = 'netto_catalog';
const target = db.getSiblingDB(DB_NAME);

const OBJECT_ID_HEX = '^[0-9a-f]{24}$';
const UUID = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const SLUG = '^[a-z0-9]+(-[a-z0-9]+)*$';
const HEX_COLOR = '^#[0-9A-F]{6}$';
const INTERNAL_PATH = '^/[^/]';           // só caminho interno (sem // nem URL externa)
const HTTPS_URL = '^https://';

function ensureCollection(name, schema) {
  const exists = target.getCollectionNames().includes(name);
  const options = { validator: { $jsonSchema: schema }, validationLevel: 'strict', validationAction: 'error' };
  if (exists) target.runCommand({ collMod: name, ...options });
  else target.createCollection(name, options);
  print(`ok  coleção ${name}`);
}

// -------------------------------------------------------------------------------------
// motorcycle_models
// -------------------------------------------------------------------------------------
const electricSpecs = {
  bsonType: 'object',
  required: ['voltageV', 'topSpeedKmh'],
  additionalProperties: false,                      // elétrica pede só estas duas informações
  properties: {
    voltageV: { bsonType: 'int', enum: [36, 48, 60, 72, 96, 120] },
    topSpeedKmh: { bsonType: 'int', minimum: 1, maximum: 300 },
  },
};

const combustionSpecs = {
  bsonType: 'object',
  required: ['displacementCc', 'powerHp', 'topSpeedKmh', 'tankL'],
  additionalProperties: false,
  properties: {
    displacementCc: { bsonType: 'int', minimum: 50, maximum: 2500 },
    powerHp: { bsonType: ['decimal', 'double', 'int'], minimum: 1 },
    torqueKgfm: { bsonType: ['decimal', 'double', 'int'], minimum: 0 },
    topSpeedKmh: { bsonType: 'int', minimum: 1, maximum: 350 },
    tankL: { bsonType: ['decimal', 'double', 'int'], minimum: 1 },
    consumptionKmL: { bsonType: ['decimal', 'double', 'int'], minimum: 1 },
    rangeKm: { bsonType: 'int', minimum: 1 },
    transmission: { enum: ['5 marchas', '6 marchas', 'automático (CVT)'] },
    starter: { enum: ['elétrica', 'elétrica e pedal', 'pedal'] },
    cooling: { enum: ['ar', 'líquida', 'óleo'] },
    brakes: { enum: ['CBS', 'ABS', 'disco', 'tambor'] },
    fuel: { enum: ['flex', 'gasolina'] },
  },
};

ensureCollection('motorcycle_models', {
  bsonType: 'object',
  required: ['schema_version', 'type', 'slug', 'title', 'description', 'brand_id', 'category_id',
             'price', 'specs', 'specs_summary', 'photos', 'colors', 'status', 'version', 'created_at', 'updated_at'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    schema_version: { bsonType: 'int', enum: [3] },
    type: { enum: ['electric', 'combustion'] },
    slug: { bsonType: 'string', pattern: SLUG, maxLength: 120 },
    title: { bsonType: 'string', minLength: 3, maxLength: 200 },
    description: { bsonType: 'string', minLength: 20, maxLength: 5000 },   // texto puro (front usa textContent)
    brand_id: { bsonType: 'objectId' },
    category_id: { bsonType: 'objectId' },
    model_year: { bsonType: 'string', pattern: '^[0-9]{4}/[0-9]{4}$' },
    price: { bsonType: 'decimal' },                                         // Decimal128; API devolve centavos
    specs: { bsonType: 'object' },                                          // formato conferido pelo oneOf abaixo
    specs_summary: { bsonType: 'array', maxItems: 4, items: { bsonType: 'string', maxLength: 30 } },
    photos: {
      bsonType: 'array', maxItems: 12,
      items: {
        bsonType: 'object', required: ['url', 'alt', 'position'], additionalProperties: false,
        properties: {
          url: { bsonType: 'string', pattern: HTTPS_URL },
          public_id: { bsonType: 'string', maxLength: 200 },
          alt: { bsonType: 'string', minLength: 3, maxLength: 160 },
          position: { bsonType: 'int', minimum: 0, maximum: 11 },
          color_key: { bsonType: 'string', pattern: SLUG },
          width: { bsonType: 'int', minimum: 1 },
          height: { bsonType: 'int', minimum: 1 },
        },
      },
    },
    colors: {
      bsonType: 'array', minItems: 1, maxItems: 12,
      items: {
        bsonType: 'object', required: ['sku', 'key', 'label', 'hex', 'active'], additionalProperties: false,
        properties: {
          sku: { bsonType: 'string', pattern: '^[A-Z0-9-]{3,40}$' },        // = inventory.sku no PostgreSQL
          key: { bsonType: 'string', pattern: SLUG },
          label: { bsonType: 'string', maxLength: 40 },
          hex: { bsonType: 'string', pattern: HEX_COLOR },
          price_delta: { bsonType: 'decimal' },
          active: { bsonType: 'bool' },
        },
      },
    },
    stock: {                                                                // projeção do PostgreSQL (evento inventory.changed)
      bsonType: 'object', required: ['status', 'available_total', 'by_sku', 'synced_at'], additionalProperties: false,
      properties: {
        status: { enum: ['in_stock', 'low_stock', 'on_order'] },
        available_total: { bsonType: 'int', minimum: 0 },
        by_sku: { bsonType: 'object' },                                     // { "<sku>": { available, leadDays } }
        lead_days: { bsonType: ['int', 'null'], minimum: 0 },
        synced_at: { bsonType: 'date' },
      },
    },
    status: { enum: ['draft', 'published', 'archived'] },
    rating_avg: { bsonType: ['double', 'null'], minimum: 0, maximum: 5 },
    rating_count: { bsonType: 'int', minimum: 0 },
    rating_dist: { bsonType: 'object' },
    reviews_with_photos: { bsonType: 'int', minimum: 0 },
    questions_count: { bsonType: 'int', minimum: 0 },
    sold_count: { bsonType: 'int', minimum: 0 },
    view_count_30d: { bsonType: 'int', minimum: 0 },
    search_text: { bsonType: 'string', maxLength: 1000 },
    seo: {
      bsonType: 'object', additionalProperties: false,
      properties: { title: { bsonType: 'string', maxLength: 70 }, description: { bsonType: 'string', maxLength: 160 } },
    },
    version: { bsonType: 'int', minimum: 0 },                               // ETag / If-Match no painel
    created_by: { bsonType: 'string', pattern: UUID },                      // uuid da equipe (PostgreSQL)
    updated_by: { bsonType: 'string', pattern: UUID },
    created_at: { bsonType: 'date' },
    updated_at: { bsonType: 'date' },
    published_at: { bsonType: ['date', 'null'] },
  },
  oneOf: [
    { properties: { type: { enum: ['electric'] }, specs: electricSpecs } },
    { properties: { type: { enum: ['combustion'] }, specs: combustionSpecs } },
  ],
});

const models = target.motorcycle_models;
models.createIndex({ slug: 1 }, { unique: true, name: 'slug_uk' });
models.createIndex({ status: 1, type: 1, category_id: 1, price: 1, _id: 1 }, { name: 'catalog_category_price' });
models.createIndex({ status: 1, type: 1, price: 1, _id: 1 }, { name: 'catalog_type_price' });   // cursor estável
models.createIndex({ status: 1, sold_count: -1, _id: 1 }, { name: 'most_sold' });
models.createIndex({ status: 1, view_count_30d: -1, _id: 1 }, { name: 'most_viewed' });
models.createIndex({ status: 1, published_at: -1, _id: 1 }, { name: 'newest' });
models.createIndex({ status: 1, 'stock.status': 1 }, { name: 'availability' });
models.createIndex({ 'specs.topSpeedKmh': 1 }, { name: 'top_speed' });
models.createIndex({ 'specs.voltageV': 1 }, { name: 'voltage', partialFilterExpression: { type: 'electric' } });
models.createIndex({ 'specs.displacementCc': 1 }, { name: 'displacement', partialFilterExpression: { type: 'combustion' } });
models.createIndex({ 'colors.sku': 1 }, { name: 'color_sku', unique: true });                  // sku único em todo o catálogo
models.createIndex(
  { title: 'text', search_text: 'text' },
  { name: 'search', default_language: 'portuguese', weights: { title: 10, search_text: 3 } },
);
print('ok  índices motorcycle_models');

// -------------------------------------------------------------------------------------
// categories
// -------------------------------------------------------------------------------------
ensureCollection('categories', {
  bsonType: 'object',
  required: ['type', 'name', 'slug', 'position', 'active'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    type: { enum: ['electric', 'combustion'] },
    name: { bsonType: 'string', maxLength: 60 },
    slug: { bsonType: 'string', pattern: SLUG },
    icon: { bsonType: 'string', pattern: '^i-[a-z0-9-]+$' },               // id do ícone no sprite
    image_url: { bsonType: 'string', pattern: HTTPS_URL },
    published_count: { bsonType: 'int', minimum: 0 },
    position: { bsonType: 'int', minimum: 0 },
    active: { bsonType: 'bool' },
    filters: {
      bsonType: 'array',
      items: {
        bsonType: 'object', required: ['key', 'label', 'type', 'source'], additionalProperties: false,
        properties: {
          key: { bsonType: 'string', pattern: '^[a-z_]+$' },
          label: { bsonType: 'string', maxLength: 40 },
          type: { enum: ['checkbox', 'range'] },
          unit: { bsonType: 'string', maxLength: 6 },
          // lista de permissão: a API nunca monta consulta com campo vindo do cliente
          source: { enum: ['brand', 'price', 'rating', 'stock.status', 'specs.voltageV', 'specs.topSpeedKmh', 'specs.displacementCc', 'specs.powerHp'] },
          buckets: { bsonType: 'array' },
          position: { bsonType: 'int', minimum: 0 },
        },
      },
    },
  },
});
target.categories.createIndex({ slug: 1 }, { unique: true, name: 'slug_uk' });
target.categories.createIndex({ active: 1, type: 1, position: 1 }, { name: 'menu' });

// -------------------------------------------------------------------------------------
// brands
// -------------------------------------------------------------------------------------
ensureCollection('brands', {
  bsonType: 'object',
  required: ['name', 'slug', 'types'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    name: { bsonType: 'string', maxLength: 60 },
    slug: { bsonType: 'string', pattern: SLUG },
    logo_url: { bsonType: 'string', pattern: HTTPS_URL },
    types: { bsonType: 'array', minItems: 1, items: { enum: ['electric', 'combustion'] } },
  },
});
target.brands.createIndex({ slug: 1 }, { unique: true, name: 'slug_uk' });
target.brands.createIndex({ types: 1, name: 1 }, { name: 'by_type' });

// -------------------------------------------------------------------------------------
// home_sections (vitrine)
// -------------------------------------------------------------------------------------
ensureCollection('home_sections', {
  bsonType: 'object',
  required: ['placement', 'position', 'active'],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'objectId' },
    placement: { enum: ['hero', 'tipos', 'destaques', 'categorias'] },
    title: { bsonType: 'string', maxLength: 120 },
    subtitle: { bsonType: 'string', maxLength: 240 },
    image_url: { bsonType: 'string', pattern: HTTPS_URL },
    cta_label: { bsonType: 'string', maxLength: 40 },
    cta_link: { bsonType: 'string', pattern: INTERNAL_PATH },
    model_ids: { bsonType: 'array', maxItems: 12, items: { bsonType: 'objectId' } },
    starts_at: { bsonType: ['date', 'null'] },
    ends_at: { bsonType: ['date', 'null'] },
    position: { bsonType: 'int', minimum: 0 },
    active: { bsonType: 'bool' },
  },
});
target.home_sections.createIndex({ active: 1, placement: 1, position: 1 }, { name: 'home' });

// -------------------------------------------------------------------------------------
// store_info (conteúdo público da loja: rodapé e páginas de ajuda) — documento único
// -------------------------------------------------------------------------------------
ensureCollection('store_info', {
  bsonType: 'object',
  required: ['_id', 'updated_at'],
  additionalProperties: false,
  properties: {
    _id: { enum: ['store'] },
    address: { bsonType: 'string', maxLength: 200 },
    hours: { bsonType: 'string', maxLength: 120 },
    delivery_region: { bsonType: 'string', maxLength: 120 },
    pickup_lead_days: { bsonType: 'int', minimum: 0 },
    registration_lead_days: { bsonType: 'int', minimum: 0 },
    delivered_total: { bsonType: 'int', minimum: 0 },
    privacy_updated_at: { bsonType: 'date' },
    dpo_contact: { bsonType: 'string', pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' },
    updated_at: { bsonType: 'date' },
  },
});
target.store_info.updateOne(
  { _id: 'store' },
  { $setOnInsert: { delivered_total: 0, updated_at: new Date() } },
  { upsert: true },
);

// -------------------------------------------------------------------------------------
// Usuário da API: só readWrite neste banco (rodar uma vez, com a senha vinda do Railway)
//   target.createUser({ user: 'netto_api', pwd: passwordPrompt(), roles: [{ role: 'readWrite', db: DB_NAME }] })
// -------------------------------------------------------------------------------------

print(`pronto: ${DB_NAME} com ${target.getCollectionNames().length} coleções`);
