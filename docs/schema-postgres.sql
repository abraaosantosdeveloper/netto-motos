-- =====================================================================================
-- Netto Motos — PostgreSQL · schema v3.3 (completo, do zero)
-- 05/12/2026 · v3.3: pedido do painel pode nascer sem cliente, mas só é pago com cliente (telefone) cadastrado;
--               a ligação à conta também vale pelo e-mail confirmado, se a equipe cadastrou o e-mail · v3.2: WhatsApp do site só redireciona; pedido "whatsapp" é lançado no painel; MFA por SMS ou e-mail · PostgreSQL 16 (Railway)
--
-- Dados transacionais: clientes, contas, sessões, pedidos (reserva ou WhatsApp, 1 moto cada),
-- pagamentos, estoque por unidade (chassi), avaliações, perguntas, notificações, LGPD,
-- auditoria, idempotência e outbox. Os modelos de moto ficam no MongoDB (model_id = ObjectId em hexa).
--
-- Princípios aplicados:
--   consistência  → FKs, CHECKs, UNIQUE parciais, enums, version (lock otimista), 1 moto por pedido no banco
--   segurança     → só hashes de tokens/códigos, CPF cifrado na aplicação + HMAC, IP truncado,
--                   audit_log append-only, papel da aplicação sem DDL
--   desempenho    → índices parciais para filas/jobs, trigram para busca no painel, materialized views
--
-- IDs uuid são gerados na aplicação como UUID v7; gen_random_uuid() é só o valor padrão de reserva.
-- Rodar como dono do banco (não como o usuário da aplicação). Idempotente só na criação de extensões.
-- =====================================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- -------------------------------------------------------------------------------------
-- Enums
-- -------------------------------------------------------------------------------------
CREATE TYPE user_role            AS ENUM ('customer', 'staff', 'owner');
CREATE TYPE mfa_method           AS ENUM ('sms', 'email');
CREATE TYPE motorcycle_type      AS ENUM ('electric', 'combustion');
CREATE TYPE order_kind           AS ENUM ('reservation', 'whatsapp');
CREATE TYPE order_source         AS ENUM ('site', 'admin');
CREATE TYPE order_status         AS ENUM ('awaiting_payment', 'paid', 'ready', 'delivered', 'cancelled', 'expired');
CREATE TYPE fulfillment_type     AS ENUM ('pickup', 'delivery');
CREATE TYPE payment_method       AS ENUM ('pix', 'card', 'financing', 'consortium', 'trade_in', 'cash');
CREATE TYPE unit_status          AS ENUM ('in_transit', 'available', 'reserved', 'sold', 'inactive');
CREATE TYPE moderation_status    AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE stock_movement_type  AS ENUM ('purchase', 'sale', 'reservation', 'release', 'adjustment', 'return');
CREATE TYPE notification_channel AS ENUM ('email', 'whatsapp', 'in_app');
CREATE TYPE token_purpose        AS ENUM ('email_verification', 'password_reset', 'data_export_download');
CREATE TYPE consent_purpose      AS ENUM ('marketing', 'analytics_cookies');
CREATE TYPE data_request_type    AS ENUM ('export', 'deletion');
CREATE TYPE request_status       AS ENUM ('pending', 'processing', 'done', 'rejected');
CREATE TYPE link_review_reason   AS ENUM ('cpf_mismatch', 'phone_in_use', 'email_in_use');
CREATE TYPE link_review_status   AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE otp_channel          AS ENUM ('sms', 'email');
CREATE TYPE otp_purpose          AS ENUM ('phone_verification', 'mfa_setup', 'mfa_login');

-- Atualiza updated_at em toda escrita
CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- -------------------------------------------------------------------------------------
-- Contas (login) e clientes (quem compra)
--   users     = credencial de acesso (cliente com conta ou equipe da loja)
--   customers = pessoa que compra; existe mesmo sem conta (pedido lançado pelo admin)
--   Um cliente ganha conta quando customers.user_id é preenchido. Pedidos apontam para customers.
-- -------------------------------------------------------------------------------------
CREATE TABLE users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               citext       NOT NULL,
  email_verified_at   timestamptz,
  password_hash       text         NOT NULL,                     -- argon2id
  password_changed_at timestamptz  NOT NULL DEFAULT now(),
  role                user_role    NOT NULL DEFAULT 'customer',
  display_name        varchar(60),                               -- "Como prefere ser chamada"
  staff_name          varchar(150),                              -- nome da pessoa da equipe (role <> customer)
  cpf_hmac            char(64),                                  -- login por CPF; HMAC-SHA256 com chave própria
  phone_e164          varchar(16),                               -- telefone da conta (+5581987654321)
  phone_verified_at   timestamptz,                               -- só depois do código: libera a ligação de pedidos
  failed_login_count  smallint     NOT NULL DEFAULT 0,
  locked_until        timestamptz,
  accepted_terms_at   timestamptz  NOT NULL,
  terms_version       varchar(20)  NOT NULL,
  version             integer      NOT NULL DEFAULT 0,
  created_at          timestamptz  NOT NULL DEFAULT now(),
  updated_at          timestamptz  NOT NULL DEFAULT now(),
  deleted_at          timestamptz,                               -- exclusão LGPD (anonimizado)
  CONSTRAINT users_email_uk        UNIQUE (email),
  CONSTRAINT users_cpf_hmac_uk     UNIQUE (cpf_hmac),
  CONSTRAINT users_phone_format_ck CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  CONSTRAINT users_staff_name_ck   CHECK (role = 'customer' OR staff_name IS NOT NULL),
  CONSTRAINT users_cpf_customer_ck CHECK (role <> 'customer' OR cpf_hmac IS NOT NULL OR deleted_at IS NOT NULL),
  CONSTRAINT users_verified_ck     CHECK (phone_verified_at IS NULL OR phone_e164 IS NOT NULL)
);
-- um telefone confirmado pertence a uma única conta
CREATE UNIQUE INDEX users_phone_verified_uk ON users (phone_e164) WHERE phone_verified_at IS NOT NULL;
CREATE INDEX users_role_ix ON users (role) WHERE role <> 'customer';
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE customers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid UNIQUE REFERENCES users (id),             -- nulo = cliente sem conta
  full_name       varchar(150) NOT NULL,
  phone_e164      varchar(16)  NOT NULL,                         -- contato/WhatsApp; chave da ligação automática
  email           citext,                                        -- opcional (cadastrado pela equipe); liga pelo e-mail confirmado
  cpf_encrypted   bytea,                                         -- AES-256-GCM na aplicação; obrigatório para nota fiscal
  cpf_key_id      smallint,
  cpf_hmac        char(64),                                      -- comparação de CPF sem decifrar
  birth_date      date,
  city            varchar(80),
  merged_into_id  uuid REFERENCES customers (id),                -- cliente sem conta absorvido por outro ao ligar
  created_by      uuid REFERENCES users (id),                    -- equipe que cadastrou (nulo = cadastro pelo site)
  version         integer     NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  CONSTRAINT customers_phone_format_ck CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  CONSTRAINT customers_cpf_pair_ck     CHECK ((cpf_encrypted IS NULL) = (cpf_hmac IS NULL)
                                          AND (cpf_encrypted IS NULL) = (cpf_key_id IS NULL)),
  CONSTRAINT customers_merge_ck        CHECK (merged_into_id IS NULL OR (user_id IS NULL AND merged_into_id <> id))
);
-- candidatos à ligação automática: mesmo telefone, sem conta, ainda ativos
CREATE INDEX customers_unlinked_phone_ix ON customers (phone_e164)
  WHERE user_id IS NULL AND merged_into_id IS NULL AND deleted_at IS NULL;
CREATE INDEX customers_unlinked_email_ix ON customers (email)
  WHERE email IS NOT NULL AND user_id IS NULL AND merged_into_id IS NULL AND deleted_at IS NULL;
CREATE INDEX customers_phone_ix     ON customers (phone_e164);
CREATE INDEX customers_cpf_hmac_ix  ON customers (cpf_hmac) WHERE cpf_hmac IS NOT NULL;
CREATE INDEX customers_name_trgm_ix ON customers USING gin (full_name gin_trgm_ops);     -- "Buscar cliente"
CREATE INDEX customers_created_ix   ON customers (created_at);
CREATE TRIGGER customers_updated_at BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE addresses (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid         NOT NULL REFERENCES customers (id),
  label        varchar(40),
  recipient    varchar(150),
  cep          char(8)      NOT NULL CHECK (cep ~ '^[0-9]{8}$'),
  street       varchar(150) NOT NULL,
  number       varchar(10)  NOT NULL,
  complement   varchar(80),
  district     varchar(80)  NOT NULL,
  city         varchar(80)  NOT NULL,
  state        char(2)      NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
  is_default   boolean      NOT NULL DEFAULT false,
  created_at   timestamptz  NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
CREATE INDEX addresses_customer_ix ON addresses (customer_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX addresses_one_default_uk ON addresses (customer_id) WHERE is_default AND deleted_at IS NULL;

-- Divergência na ligação automática: a equipe decide no painel
CREATE TABLE customer_link_reviews (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid NOT NULL REFERENCES customers (id),          -- cliente sem conta encontrado pelo telefone
  user_id      uuid NOT NULL REFERENCES users (id),              -- conta que confirmou o telefone
  reason       link_review_reason NOT NULL,
  status       link_review_status NOT NULL DEFAULT 'pending',
  resolved_by  uuid REFERENCES users (id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz,
  CONSTRAINT link_reviews_resolution_ck CHECK ((status = 'pending') = (resolved_at IS NULL))
);
CREATE UNIQUE INDEX link_reviews_open_uk ON customer_link_reviews (customer_id, user_id) WHERE status = 'pending';
CREATE INDEX link_reviews_queue_ix ON customer_link_reviews (created_at) WHERE status = 'pending';

CREATE TABLE customer_notes (
  customer_id  uuid PRIMARY KEY REFERENCES customers (id),       -- uma observação interna por cliente
  body         text        NOT NULL CHECK (char_length(body) <= 2000),
  version      integer     NOT NULL DEFAULT 0,
  updated_by   uuid        NOT NULL REFERENCES users (id),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE consents (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         uuid            NOT NULL REFERENCES users (id),
  purpose         consent_purpose NOT NULL,
  granted         boolean         NOT NULL,
  policy_version  varchar(20)     NOT NULL,
  created_at      timestamptz     NOT NULL DEFAULT now()          -- histórico: a linha mais recente vale
);
CREATE INDEX consents_lookup_ix ON consents (user_id, purpose, created_at DESC);

CREATE TABLE data_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid              NOT NULL REFERENCES users (id),
  type          data_request_type NOT NULL,
  status        request_status    NOT NULL DEFAULT 'pending',
  requested_at  timestamptz       NOT NULL DEFAULT now(),
  completed_at  timestamptz,
  file_ref      text,                                            -- bucket privado; apagado após 24 h
  handled_by    uuid REFERENCES users (id)
);
CREATE INDEX data_requests_queue_ix ON data_requests (requested_at) WHERE status IN ('pending', 'processing');
CREATE INDEX data_requests_user_ix  ON data_requests (user_id);

-- -------------------------------------------------------------------------------------
-- Configuração da loja (linha única)
-- -------------------------------------------------------------------------------------
CREATE TABLE store_settings (
  id                            smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  reservation_hold_hours        smallint NOT NULL DEFAULT 48 CHECK (reservation_hold_hours BETWEEN 1 AND 168),
  admin_order_hold_hours        smallint NOT NULL DEFAULT 48 CHECK (admin_order_hold_hours BETWEEN 1 AND 720),
  max_open_orders_per_customer  smallint NOT NULL DEFAULT 3  CHECK (max_open_orders_per_customer BETWEEN 1 AND 20),
  whatsapp_number               varchar(16) NOT NULL CHECK (whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  store_hours                   varchar(120),
  address_line                  varchar(200),
  version                       integer     NOT NULL DEFAULT 0,
  updated_by                    uuid REFERENCES users (id),
  updated_at                    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER store_settings_updated_at BEFORE UPDATE ON store_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -------------------------------------------------------------------------------------
-- Segurança: sessões, MFA, passkeys, tokens, verificação de telefone, tentativas, eventos
-- -------------------------------------------------------------------------------------
CREATE TABLE sessions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid REFERENCES users (id),                   -- nulo em sessão anônima (CSRF/challenge)
  token_hash       char(64)    NOT NULL UNIQUE,                  -- SHA-256 do cookie __Host-nm_sid
  csrf_hash        char(64)    NOT NULL,                         -- SHA-256 do token CSRF
  mfa_verified_at  timestamptz,
  device_label     varchar(80),
  ip_prefix        inet,                                         -- /24 (IPv4) ou /48 (IPv6)
  city             varchar(80),
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  expires_at       timestamptz NOT NULL,
  revoked_at       timestamptz,
  revoked_reason   varchar(30),
  CONSTRAINT sessions_expiry_ck CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user_active_ix ON sessions (user_id) WHERE revoked_at IS NULL;
CREATE INDEX sessions_expires_ix     ON sessions (expires_at);

-- Verificação em duas etapas por código enviado ao telefone confirmado (SMS) ou ao e-mail confirmado
CREATE TABLE user_mfa (
  user_id       uuid PRIMARY KEY REFERENCES users (id),
  method        mfa_method  NOT NULL,
  confirmed_at  timestamptz,                                     -- nulo até o primeiro código válido (mfa_setup)
  enabled_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mfa_recovery_codes (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id),
  code_hash  text NOT NULL,                                      -- argon2id
  used_at    timestamptz
);
CREATE INDEX mfa_recovery_user_ix ON mfa_recovery_codes (user_id) WHERE used_at IS NULL;

CREATE TABLE passkeys (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid   NOT NULL REFERENCES users (id),
  credential_id  bytea  NOT NULL UNIQUE,
  public_key     bytea  NOT NULL,
  sign_count     bigint NOT NULL DEFAULT 0,
  transports     varchar(60),
  device_name    varchar(80),
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_used_at   timestamptz
);
CREATE INDEX passkeys_user_ix ON passkeys (user_id);

CREATE TABLE webauthn_challenges (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id  uuid        NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  challenge   bytea       NOT NULL,
  purpose     varchar(12) NOT NULL CHECK (purpose IN ('register', 'login')),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX webauthn_challenges_expires_ix ON webauthn_challenges (expires_at);

CREATE TABLE user_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid          NOT NULL REFERENCES users (id),
  purpose     token_purpose NOT NULL,
  token_hash  char(64)      NOT NULL UNIQUE,                     -- SHA-256; o token só existe no link
  expires_at  timestamptz   NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX user_tokens_user_ix    ON user_tokens (user_id, purpose) WHERE used_at IS NULL;
CREATE INDEX user_tokens_expires_ix ON user_tokens (expires_at);

-- Códigos de uso único (6 dígitos): confirmação do telefone no cadastro e verificação em duas etapas
CREATE TABLE otp_codes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid        NOT NULL REFERENCES users (id),
  session_id        uuid REFERENCES sessions (id) ON DELETE CASCADE,  -- mfa_login: preso à sessão que fez login
  purpose           otp_purpose NOT NULL,
  channel           otp_channel NOT NULL,
  destination_hmac  char(64)    NOT NULL,                        -- HMAC do telefone/e-mail: limita envios sem guardar o texto
  phone_e164        varchar(16) CHECK (phone_e164 IS NULL OR phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  code_hash         char(64)    NOT NULL,                        -- HMAC-SHA256(código); o código nunca é gravado
  attempts          smallint    NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  ip_prefix         inet,
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,                        -- 10 min
  consumed_at       timestamptz,
  CONSTRAINT otp_phone_ck   CHECK (purpose <> 'phone_verification' OR (channel = 'sms' AND phone_e164 IS NOT NULL)),
  CONSTRAINT otp_session_ck CHECK (purpose <> 'mfa_login' OR session_id IS NOT NULL),
  CONSTRAINT otp_expiry_ck  CHECK (expires_at > created_at)
);
-- limites de envio: por destino e por IP numa janela (ex.: 3 por hora, 10 por dia)
CREATE INDEX otp_codes_destination_ix ON otp_codes (destination_hmac, created_at);
CREATE INDEX otp_codes_ip_ix          ON otp_codes (ip_prefix, created_at);
CREATE INDEX otp_codes_open_ix        ON otp_codes (user_id, purpose, created_at DESC) WHERE consumed_at IS NULL;
CREATE INDEX otp_codes_expires_ix     ON otp_codes (expires_at);

CREATE TABLE login_attempts (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  identifier_hmac  char(64)    NOT NULL,                         -- HMAC do e-mail/CPF digitado
  ip_prefix        inet        NOT NULL,
  succeeded        boolean     NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_identifier_ix ON login_attempts (identifier_hmac, created_at);
CREATE INDEX login_attempts_ip_ix         ON login_attempts (ip_prefix, created_at);

CREATE TABLE security_events (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       uuid        NOT NULL REFERENCES users (id),
  event         varchar(40) NOT NULL,                            -- login, new_device, password_changed, phone_verified...
  session_id    uuid REFERENCES sessions (id) ON DELETE SET NULL,
  device_label  varchar(80),
  city          varchar(80),
  ip_prefix     inet,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX security_events_user_ix ON security_events (user_id, created_at DESC);

CREATE TABLE audit_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id     uuid        REFERENCES users (id),                -- nulo = sistema (ex.: ligação automática)
  action       varchar(60) NOT NULL,                             -- order.created_by_admin, customer.linked, payment.confirmed...
  entity_type  varchar(30) NOT NULL,
  entity_id    varchar(40) NOT NULL,
  diff         jsonb,                                            -- antes/depois, sem dados sensíveis
  ip_prefix    inet,
  request_id   varchar(40),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_entity_ix ON audit_log (entity_type, entity_id, created_at DESC);
CREATE INDEX audit_log_actor_ix  ON audit_log (actor_id, created_at DESC);

CREATE TABLE idempotency_keys (
  user_id        uuid        NOT NULL REFERENCES users (id),
  key            uuid        NOT NULL,
  endpoint       varchar(60) NOT NULL,
  request_hash   char(64)    NOT NULL,
  status_code    smallint,
  response_body  jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX idempotency_keys_expires_ix ON idempotency_keys (expires_at);

-- -------------------------------------------------------------------------------------
-- Estoque: por cor (sku) e por unidade física (chassi)
-- -------------------------------------------------------------------------------------
CREATE TABLE inventory (
  sku                 varchar(40) PRIMARY KEY,                   -- = motorcycle_models.colors[].sku (Mongo)
  model_id            char(24)    NOT NULL CHECK (model_id ~ '^[0-9a-f]{24}$'),
  on_hand             integer     NOT NULL DEFAULT 0,
  reserved            integer     NOT NULL DEFAULT 0,
  min_stock           integer     NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  supplier_lead_days  smallint CHECK (supplier_lead_days IS NULL OR supplier_lead_days BETWEEN 0 AND 365),
  version             integer     NOT NULL DEFAULT 0,
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inventory_counts_ck CHECK (on_hand >= 0 AND reserved >= 0 AND reserved <= on_hand)
);
CREATE INDEX inventory_model_ix ON inventory (model_id);
CREATE TRIGGER inventory_updated_at BEFORE UPDATE ON inventory FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -------------------------------------------------------------------------------------
-- Pedidos (reserva ou WhatsApp; site ou lançado pelo admin) — sempre 1 moto
-- -------------------------------------------------------------------------------------
CREATE SEQUENCE order_code_seq START 1;

CREATE TABLE orders (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                  varchar(12)  NOT NULL UNIQUE
                          DEFAULT ('NM-' || lpad(nextval('order_code_seq')::text, 4, '0')),
  kind                  order_kind   NOT NULL,
  source                order_source NOT NULL DEFAULT 'site',
  customer_id           uuid         REFERENCES customers (id),       -- nulo só em pedido do painel ainda sem cliente
  created_by            uuid         NOT NULL REFERENCES users (id),   -- o próprio cliente (site) ou a equipe (admin)
  status                order_status NOT NULL DEFAULT 'awaiting_payment',
  fulfillment           fulfillment_type NOT NULL,
  address_id            uuid REFERENCES addresses (id),
  address_snapshot      jsonb,
  subtotal              numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  shipping              numeric(12,2) NOT NULL DEFAULT 0 CHECK (shipping >= 0),
  registration_fee      numeric(12,2) NOT NULL DEFAULT 0 CHECK (registration_fee >= 0),
  discount              numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total                 numeric(12,2) NOT NULL,
  trade_in_description  varchar(300),
  customer_note         varchar(300),
  hold_until            timestamptz  NOT NULL,
  whatsapp_opened_at    timestamptz,
  cancel_reason         varchar(200),
  cancelled_by          uuid REFERENCES users (id),
  version               integer      NOT NULL DEFAULT 0,
  created_at            timestamptz  NOT NULL DEFAULT now(),
  paid_at               timestamptz,
  delivered_at          timestamptz,
  cancelled_at          timestamptz,
  CONSTRAINT orders_total_ck     CHECK (total = subtotal + shipping + registration_fee - discount AND total >= 0),
  CONSTRAINT orders_delivery_ck  CHECK (fulfillment = 'pickup' OR address_snapshot IS NOT NULL),
  CONSTRAINT orders_hold_ck      CHECK (hold_until > created_at),
  CONSTRAINT orders_paid_ck      CHECK (status NOT IN ('paid', 'ready', 'delivered') OR paid_at IS NOT NULL),
  CONSTRAINT orders_delivered_ck CHECK (status <> 'delivered' OR delivered_at IS NOT NULL),
  CONSTRAINT orders_cancelled_ck CHECK (status <> 'cancelled' OR cancelled_at IS NOT NULL),
  CONSTRAINT orders_whatsapp_ck  CHECK (kind <> 'whatsapp' OR source = 'admin'),  -- venda pelo WhatsApp: só o painel lança
  CONSTRAINT orders_customer_site_ck CHECK (source = 'admin' OR customer_id IS NOT NULL),   -- pedido do site sempre tem cliente
  CONSTRAINT orders_customer_paid_ck CHECK (customer_id IS NOT NULL OR status IN ('awaiting_payment', 'cancelled', 'expired'))  -- sem cliente não vira pago
);
CREATE INDEX orders_customer_ix      ON orders (customer_id, created_at DESC);                 -- "Minhas compras"
CREATE INDEX orders_without_customer_ix ON orders (created_at) WHERE customer_id IS NULL AND status = 'awaiting_payment'; -- painel: "Sem cliente"
CREATE INDEX orders_customer_open_ix ON orders (customer_id) WHERE status = 'awaiting_payment'; -- limite de abertos
CREATE INDEX orders_expiration_ix    ON orders (hold_until)  WHERE status = 'awaiting_payment'; -- job de expiração
CREATE INDEX orders_panel_ix         ON orders (status, kind, created_at DESC);                -- lista do painel
CREATE INDEX orders_paid_at_ix       ON orders (paid_at) WHERE paid_at IS NOT NULL;            -- métricas
CREATE INDEX orders_code_trgm_ix     ON orders USING gin (code gin_trgm_ops);                  -- busca por código

CREATE TABLE order_items (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id       uuid            NOT NULL UNIQUE REFERENCES orders (id),   -- UNIQUE: 1 moto por pedido
  model_id       char(24)        NOT NULL CHECK (model_id ~ '^[0-9a-f]{24}$'),
  sku            varchar(40)     NOT NULL REFERENCES inventory (sku),
  model_type     motorcycle_type NOT NULL,                       -- snapshots do momento da compra
  category_id    char(24)        NOT NULL,
  model_title    varchar(200)    NOT NULL,
  color_label    varchar(40)     NOT NULL,
  specs_summary  varchar(120),
  cover_url      text,
  unit_price     numeric(12,2)   NOT NULL CHECK (unit_price >= 0)
);
CREATE INDEX order_items_model_ix    ON order_items (model_id);
CREATE INDEX order_items_category_ix ON order_items (category_id);

CREATE TABLE inventory_units (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku               varchar(40) NOT NULL REFERENCES inventory (sku),
  chassis_number    varchar(17) NOT NULL UNIQUE CHECK (chassis_number ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  engine_number     varchar(30) UNIQUE,
  battery_serial    varchar(40),
  manufacture_year  smallint    NOT NULL CHECK (manufacture_year BETWEEN 2000 AND 2100),
  model_year        smallint    NOT NULL CHECK (model_year BETWEEN 2000 AND 2101),
  status            unit_status NOT NULL DEFAULT 'available',
  order_id          uuid REFERENCES orders (id),
  received_at       timestamptz,
  note              varchar(200),
  version           integer     NOT NULL DEFAULT 0,
  CONSTRAINT units_order_ck CHECK ((status IN ('reserved', 'sold')) = (order_id IS NOT NULL))
);
CREATE INDEX inventory_units_pick_ix ON inventory_units (sku) WHERE status = 'available';  -- FOR UPDATE SKIP LOCKED
CREATE UNIQUE INDEX inventory_units_order_uk ON inventory_units (order_id) WHERE order_id IS NOT NULL;

CREATE TABLE stock_movements (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku         varchar(40)         NOT NULL REFERENCES inventory (sku),
  unit_id     uuid REFERENCES inventory_units (id),
  type        stock_movement_type NOT NULL,
  quantity    integer             NOT NULL CHECK (quantity <> 0),
  order_id    uuid REFERENCES orders (id),
  created_by  uuid REFERENCES users (id),
  note        varchar(200),
  created_at  timestamptz         NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_sku_ix ON stock_movements (sku, created_at DESC);

CREATE TABLE payments (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id               uuid           NOT NULL REFERENCES orders (id),
  method                 payment_method NOT NULL,
  amount                 numeric(12,2)  NOT NULL CHECK (amount > 0),
  installments           smallint CHECK (installments IS NULL OR installments BETWEEN 1 AND 120),
  financing_institution  varchar(80),
  received_at            timestamptz    NOT NULL DEFAULT now(),
  confirmed_by           uuid           NOT NULL REFERENCES users (id),
  idempotency_key        uuid UNIQUE,
  receipt_url            text,
  note                   varchar(200),
  reverted_at            timestamptz,
  reverted_by            uuid REFERENCES users (id),
  revert_reason          varchar(200),
  CONSTRAINT payments_revert_ck CHECK ((reverted_at IS NULL) = (reverted_by IS NULL))
);
CREATE INDEX payments_order_ix ON payments (order_id) WHERE reverted_at IS NULL;

CREATE TABLE order_status_history (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     uuid         NOT NULL REFERENCES orders (id),
  from_status  order_status,
  to_status    order_status NOT NULL,
  changed_by   uuid REFERENCES users (id),                       -- nulo = sistema (expiração)
  note         varchar(200),
  changed_at   timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX order_status_history_ix ON order_status_history (order_id, changed_at);

-- -------------------------------------------------------------------------------------
-- Avaliações e perguntas
-- -------------------------------------------------------------------------------------
CREATE TABLE reviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id       char(24)          NOT NULL,
  user_id        uuid              NOT NULL REFERENCES users (id),
  order_id       uuid              NOT NULL UNIQUE REFERENCES orders (id),  -- 1 avaliação por pedido entregue
  rating         smallint          NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title          varchar(80)       NOT NULL,
  comment        text              NOT NULL CHECK (char_length(comment) BETWEEN 20 AND 1000),
  has_photos     boolean           NOT NULL DEFAULT false,
  status         moderation_status NOT NULL DEFAULT 'pending',
  helpful_count  integer           NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  created_at     timestamptz       NOT NULL DEFAULT now(),
  moderated_at   timestamptz,
  moderated_by   uuid REFERENCES users (id)
);
CREATE INDEX reviews_recent_ix   ON reviews (model_id, created_at DESC)    WHERE status = 'approved';
CREATE INDEX reviews_critical_ix ON reviews (model_id, rating, created_at DESC) WHERE status = 'approved';
CREATE INDEX reviews_helpful_ix  ON reviews (model_id, helpful_count DESC) WHERE status = 'approved';
CREATE INDEX reviews_moderation_ix ON reviews (created_at) WHERE status = 'pending';
CREATE INDEX reviews_user_ix     ON reviews (user_id);

CREATE TABLE review_photos (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  review_id  uuid     NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  url        text     NOT NULL,
  position   smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 4)
);
CREATE INDEX review_photos_review_ix ON review_photos (review_id);

CREATE TABLE review_votes (
  review_id   uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, user_id)
);

CREATE TABLE review_replies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id   uuid NOT NULL UNIQUE REFERENCES reviews (id) ON DELETE CASCADE,
  author_id   uuid NOT NULL REFERENCES users (id),
  body        text NOT NULL CHECK (char_length(body) <= 1000),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE model_questions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id    char(24)          NOT NULL,
  user_id     uuid              NOT NULL REFERENCES users (id),
  body        varchar(500)      NOT NULL,
  status      moderation_status NOT NULL DEFAULT 'approved',
  created_at  timestamptz       NOT NULL DEFAULT now()
);
CREATE INDEX model_questions_model_ix ON model_questions (model_id, created_at DESC) WHERE status = 'approved';
CREATE INDEX model_questions_user_ix  ON model_questions (user_id, created_at DESC);

CREATE TABLE question_answers (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id  uuid NOT NULL UNIQUE REFERENCES model_questions (id) ON DELETE CASCADE,
  author_id    uuid NOT NULL REFERENCES users (id),
  body         text NOT NULL CHECK (char_length(body) <= 1000),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- -------------------------------------------------------------------------------------
-- Notificações e conta
-- -------------------------------------------------------------------------------------
CREATE TABLE notifications (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     uuid         NOT NULL REFERENCES users (id),
  type        varchar(40)  NOT NULL,
  title       varchar(150) NOT NULL,
  link        varchar(300) CHECK (link IS NULL OR link ~ '^/[^/]'),   -- só caminho interno
  read_at     timestamptz,
  created_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_ix   ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_ix ON notifications (user_id) WHERE read_at IS NULL;

CREATE TABLE notification_preferences (
  user_id  uuid                 NOT NULL REFERENCES users (id),
  type     varchar(40)          NOT NULL,
  channel  notification_channel NOT NULL,
  enabled  boolean              NOT NULL DEFAULT true,
  PRIMARY KEY (user_id, type, channel)
);

CREATE TABLE recently_viewed (
  user_id    uuid     NOT NULL REFERENCES users (id),
  model_id   char(24) NOT NULL,
  viewed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, model_id)
);
CREATE INDEX recently_viewed_user_ix ON recently_viewed (user_id, viewed_at DESC);

-- -------------------------------------------------------------------------------------
-- Outbox (consistência com o MongoDB)
-- -------------------------------------------------------------------------------------
CREATE TABLE outbox_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type  varchar(40) NOT NULL,
  aggregate_id    varchar(40) NOT NULL,
  event_type      varchar(60) NOT NULL,                          -- inventory.changed, order.paid, review.approved...
  payload         jsonb       NOT NULL,                          -- sem dados pessoais
  created_at      timestamptz NOT NULL DEFAULT now(),
  processed_at    timestamptz,
  attempts        smallint    NOT NULL DEFAULT 0,
  last_error      varchar(300)
);
CREATE INDEX outbox_pending_ix ON outbox_events (created_at) WHERE processed_at IS NULL;

-- -------------------------------------------------------------------------------------
-- Leitura do painel
-- -------------------------------------------------------------------------------------
CREATE VIEW v_open_orders AS
SELECT o.id, o.code, o.kind, o.source, o.hold_until, o.created_at,
       c.full_name AS customer_name, (c.user_id IS NOT NULL) AS customer_has_account,
       (o.customer_id IS NULL) AS missing_customer,
       i.model_title, i.color_label, o.total
FROM orders o
LEFT JOIN customers c ON c.id = o.customer_id
JOIN order_items i ON i.order_id = o.id
WHERE o.status = 'awaiting_payment';

CREATE MATERIALIZED VIEW mv_sales_daily AS
SELECT (o.paid_at AT TIME ZONE 'America/Recife')::date AS day,
       sum(o.total)  AS revenue,
       count(*)      AS orders_paid
FROM orders o
WHERE o.paid_at IS NOT NULL AND o.status IN ('paid', 'ready', 'delivered')
GROUP BY 1
WITH NO DATA;
CREATE UNIQUE INDEX mv_sales_daily_uk ON mv_sales_daily (day);

CREATE MATERIALIZED VIEW mv_sales_by_model AS
SELECT date_trunc('month', o.paid_at AT TIME ZONE 'America/Recife')::date AS month,
       i.model_id, i.model_type, i.category_id,
       min(i.model_title) AS model_title,
       count(*)          AS units_sold,
       sum(o.total)      AS revenue
FROM orders o
JOIN order_items i ON i.order_id = o.id
WHERE o.paid_at IS NOT NULL AND o.status IN ('paid', 'ready', 'delivered')
GROUP BY 1, 2, 3, 4
WITH NO DATA;
CREATE UNIQUE INDEX mv_sales_by_model_uk ON mv_sales_by_model (month, model_id, model_type, category_id);

-- -------------------------------------------------------------------------------------
-- Papel da aplicação: sem DDL; audit_log só INSERT/SELECT
-- (conceda este papel ao usuário que a API usa no Railway: GRANT netto_app TO <usuario>;)
-- -------------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'netto_app') THEN
    CREATE ROLE netto_app NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO netto_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO netto_app;
REVOKE UPDATE, DELETE ON audit_log FROM netto_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO netto_app;
GRANT SELECT ON v_open_orders, mv_sales_daily, mv_sales_by_model TO netto_app;
-- o REFRESH das materialized views exige ser dono: roda num job com o usuário de manutenção

-- -------------------------------------------------------------------------------------
-- Dados iniciais
-- -------------------------------------------------------------------------------------
INSERT INTO store_settings (id, whatsapp_number) VALUES (1, '+558191805542');  -- confirmar se o celular tem o 9 extra

COMMIT;
