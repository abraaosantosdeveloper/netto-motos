# Netto Motos — Alterações no banco de dados (v2 → v3)

28/11/2026. Este registro saiu de uma revisão do design inteiro: loja, página da moto, reserva, finalização, conta, páginas de ajuda e painel.
Ele compara o design com `modelo-dados-postgres.dbml` e `modelo-dados-mongodb.dbml` na v2 e se guia por três princípios: **consistência**, **segurança** e **desempenho**.
Os DBMLs da v3 já trazem todas as mudanças descritas aqui.

## Decisões que precisam de confirmação
| # | Decisão adotada | Por quê |
|---|---|---|
| D1 | Pedido pelo WhatsApp também **prende a unidade**, por `whatsapp_hold_hours` (padrão 24 h) | Sem isso, duas pessoas finalizam a mesma moto e a loja só descobre na conversa |
| D2 | No máximo **3 pedidos em aberto** por cliente (`max_open_orders_per_customer`) | Evita que uma conta bloqueie o estoque com reservas falsas |
| D3 | Reservar é gratuito | As páginas de ajuda já dizem isso; confirmar com a loja |
| D4 | Domínio próprio (`www.` e `api.nettomotos.com.br`) | Cookie de sessão primário e `SameSite=Strict` (ver o contrato da API, seção 1) |

---

## PostgreSQL

### Remoções (o carrinho saiu)
| Item | Motivo |
|---|---|
| Tabelas `carts` e `cart_items` | O fluxo não tem carrinho; manter as tabelas deixaria o modelo inconsistente |
| `order_kind.cart` → **`whatsapp`** | Os únicos tipos agora são reserva e finalização pelo WhatsApp |
| `order_items.quantity` e `line_total` | Cada pedido tem uma moto; o valor já está em `unit_price` |

### Consistência
| Mudança | Detalhe |
|---|---|
| `order_items.order_id` **UNIQUE** | O banco garante 1 moto por pedido, sem depender só do serviço |
| `inventory_units.order_item_id` → `order_id` com **índice único parcial** | Uma unidade por pedido e um pedido por unidade |
| `orders.reserved_until` → **`hold_until`** | Vale para os dois tipos, e o job de expiração trata os dois |
| `orders.cancel_reason`, `cancelled_by` | Cancelar pelo cliente em "Minha conta" e pelo painel, com rastro |
| `CHECK` de `address_snapshot` quando `fulfillment = delivery` | Pedido de entrega sem endereço não entra no banco |
| `orders.code` por `SEQUENCE order_code_seq` | `NM-0042` sem colisão e sem consulta `MAX()` |
| `reviews.order_item_id` → `order_id` | Só quem recebeu a moto avalia, uma vez por pedido |
| `payments.idempotency_key` UNIQUE + `revert_reason` | Clique duplo no "Confirmar pagamento" não vira dois pagamentos |
| **`store_settings`**, com linha única e `version` | Prazos de reserva e de WhatsApp, limite de pedidos e número do WhatsApp num lugar só, editáveis pelo owner |
| `customer_notes`: 1 linha por cliente, com `version` | O painel mostra uma observação por cliente; o `If-Match` evita sobrescrever a edição de outra pessoa |
| `addresses.deleted_at` | Apagar um endereço não quebra pedidos antigos, que guardam o snapshot |
| `users.version`, `store_settings.version` | Controle otimista em todo recurso editável |
| **`idempotency_keys`** | `POST /orders`, pagamentos e cancelamentos com `Idempotency-Key`: mesma chave devolve a mesma resposta; mesma chave com corpo diferente dá 422 |

### Segurança
| Mudança | Detalhe |
|---|---|
| `sessions` refeita | O banco guarda só o SHA-256 do token opaco do cookie `__Host-nm_sid` (`token_hash`) e o hash do token CSRF (`csrf_hash`). Ganhou `expires_at` (limite absoluto), `mfa_verified_at` (exigido em `/admin`) e `revoked_reason`. Sai `refresh_token_hash`: não existe JWT nem refresh token no navegador |
| `ip` → **`ip_prefix`** (/24 ou /48) em `sessions`, `security_events`, `audit_log` e `login_attempts` | Segurança sem guardar o IP completo (minimização, LGPD) |
| **`user_tokens`** | Verificação de e-mail, "Esqueci minha senha" e download da exportação. Só o hash é gravado; uso único; 30 min a 24 h de validade |
| **`login_attempts`** + `users.failed_login_count` e `locked_until` | Limite e bloqueio progressivo no login. O identificador digitado é guardado como HMAC, nunca em texto |
| **`webauthn_challenges`** | "Entrar com biometria (passkey)": o challenge fica no servidor, vale 5 min e é de uso único |
| `user_mfa.confirmed_at`, `last_used_step`; `mfa_recovery_codes` com argon2id | Impede ativar o MFA sem confirmar e reutilizar o mesmo código |
| `users.cpf_key_id` | Permite trocar a chave de criptografia do CPF sem perder dados |
| `users.email` como **citext** | `Carla@` e `carla@` não viram duas contas |
| `users.password_changed_at` | Revogar sessões anteriores à troca de senha |
| **`audit_log`**, só INSERT e SELECT para o usuário da aplicação | Toda ação do painel: pagamento, status, modelo, cliente visualizado, exportação, configuração |
| **`consents`** (histórico) e `users.terms_version` | Prova de consentimento para marketing e cookies opcionais; versão dos termos aceita no cadastro |
| **`data_requests`** | "Baixar meus dados" e "Excluir conta" (LGPD), com status e prazo |
| `outbox_events.payload` sem dados pessoais | O Mongo não recebe nenhum dado de cliente |
| Privilégio mínimo | Usuário da aplicação sem DDL; Flyway usa outro usuário; banco só na rede privada do Railway |

### Desempenho
| Índice ou recurso | Atende |
|---|---|
| `orders (hold_until)` parcial `WHERE status = 'awaiting_payment'` | Job de expiração a cada minuto, sem varrer o histórico |
| `orders (user_id, status)` | Limite de pedidos em aberto e "Minhas reservas" |
| `pg_trgm` em `users.full_name` e `orders.code` | "Buscar cliente" e busca de pedido no painel |
| `sessions (user_id)` parcial `WHERE revoked_at IS NULL`; `sessions (expires_at)` | "Dispositivos conectados" e limpeza |
| `last_seen_at` atualizado no máximo 1x por minuto por sessão | Evita uma escrita a cada requisição |
| `reviews (model_id, status, rating)` e `(model_id, status, helpful_count)`; `has_photos` | Ordenações "Críticas" e "Mais relevantes"; filtro "Com fotos" |
| `model_questions (user_id, created_at)` | "Minhas perguntas" |
| `notifications (user_id, created_at)` parcial `WHERE read_at IS NULL` | Contador de não lidas |
| `idempotency_keys (expires_at)`, `user_tokens`, `login_attempts` | Limpeza por job |
| Materialized views com `REFRESH CONCURRENTLY` a cada 10 min | Dashboard sem agregar `orders` a cada abertura do painel |
| `recently_viewed` limitado a 20 por usuário | Tabela não cresce sem fim |

### Retenção (jobs)
| Dado | Prazo |
|---|---|
| sessões vencidas, tokens, challenges, chaves de idempotência | 1 h depois de vencer |
| `login_attempts` | 30 dias |
| `security_events` | 12 meses |
| arquivo de exportação LGPD | 24 h ou o primeiro download |
| `audit_log` e pedidos | prazo fiscal, depois anonimizar |

---

## MongoDB

| Mudança | Princípio | Detalhe |
|---|---|---|
| `motorcycle_models.stock` (`status`, `available_total`, `by_sku`, `lead_days`, `synced_at`) | Desempenho | Card e página mostram "Pronta entrega · 3 unidades nesta cor" e "Sob encomenda · N dias", e o catálogo filtra por disponibilidade sem consultar o PostgreSQL. É uma **projeção só de leitura**, alimentada pelo evento `inventory.changed`; quem decide na hora de reservar continua sendo o PostgreSQL |
| `specs_summary` (array) | Consistência | O mesmo texto no card, na busca e no snapshot do pedido |
| `version` | Consistência | Edição concorrente no painel (`ETag` / `If-Match`) |
| `schema_version` | Consistência | Migração gradual de documentos |
| `reviews_with_photos`, `view_count_30d` | Desempenho | Filtro "Com fotos" e "mais procurados", com contador atualizado em lote |
| `photos[].public_id`, `width`, `height` | Desempenho | Prepara o Cloudinary e evita layout shift |
| `categories.published_count` | Desempenho | "Ver 24 modelos" sem `count` a cada home |
| Coleção **`store_info`** | Consistência | Endereço, horário, região de entrega, prazos das páginas de ajuda, "[X]+ motos entregues", encarregado de dados. Tira o texto fixo do HTML |
| Índices novos: `(status, type, price, _id)`, `(status, published_at)`, `(status, view_count_30d)`, `(status, stock.status)`, `slug` único, text index em português com pesos | Desempenho | Paginação por cursor estável e todas as ordenações e filtros do catálogo |
| `$jsonSchema` com `validationAction: error`; `hex` validado; `cta_link` só relativo; `categories_filters.source` como lista de permissão | Segurança | A API nunca monta consulta com nome de campo vindo do cliente (evita injeção de operador `$`) |
| Usuário `readWrite` só no banco do catálogo, rede privada | Segurança | Privilégio mínimo |
| Sem dados pessoais | Segurança | Avaliações e perguntas ficam no PostgreSQL; o Mongo só tem contadores |

---

## Ordem de migração (Flyway, PostgreSQL)
1. `V3_1`: extensões `citext` e `pg_trgm`; enums novos; `ALTER TYPE order_kind ADD VALUE 'whatsapp'`.
2. `V3_2`: migra os pedidos `cart` antigos (só existem em teste) para `whatsapp`; recria o enum sem `cart`.
3. `V3_3`: `DROP TABLE cart_items, carts`; ajustes em `order_items`, `inventory_units`, `orders`, `reviews`, `customer_notes`.
4. `V3_4`: refaz `sessions` (as sessões atuais são descartadas e todos entram de novo); cria `user_tokens`, `login_attempts`, `webauthn_challenges`, `audit_log`, `idempotency_keys`, `consents`, `data_requests`, `store_settings`.
5. `V3_5`: índices com `CREATE INDEX CONCURRENTLY`, em migração separada e sem transação.
6. `V3_6`: `GRANT` do usuário da aplicação (sem DDL; `audit_log` só com INSERT e SELECT).

No Mongo: script idempotente `migrate-v3.js` que atualiza o `$jsonSchema`, cria os índices, preenche `schema_version: 3`, `specs_summary`, `version: 0` e cria o documento `store_info`.
