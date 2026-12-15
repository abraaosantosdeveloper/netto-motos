# Netto Motos — Alterações no banco de dados (v2 → v3)

28/11/2026. Este registro saiu de uma revisão do design inteiro: loja, página da moto, reserva, finalização, conta, páginas de ajuda e painel.
Ele compara o design com `modelo-dados-postgres.dbml` e `modelo-dados-mongodb.dbml` na v2 e se guia por três princípios: **consistência**, **segurança** e **desempenho**.
Os DBMLs da v3 já trazem todas as mudanças descritas aqui.

## Decisões que precisam de confirmação
| # | Decisão adotada | Por quê |
|---|---|---|
| D1 | ~~Pedido pelo WhatsApp do site prende a unidade~~ → **v3.2:** o botão do site só abre a conversa; a venda é lançada no painel e prende a unidade por `admin_order_hold_hours` | Ver seção v3.2 |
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

## v3.1 — pedido do cliente, com ou sem conta (04/12/2026)

**Problema:** a venda fechada no WhatsApp por alguém sem cadastro não tinha onde ficar, e quem criasse conta depois não via as compras antigas.

**Solução:** separar **cliente** (quem compra) de **conta** (quem faz login). Pedidos pertencem ao cliente. A conta só se liga a clientes antigos depois de **confirmar o telefone** por código.

| Mudança | Princípio | Detalhe |
|---|---|---|
| Tabela **`customers`** | Consistência | Nome, telefone (E.164), CPF cifrado + HMAC, nascimento, cidade, `user_id` (vazio sem conta), `merged_into_id`, `created_by` |
| `users` vira só a conta | Consistência | Fica com e-mail, senha, papel, `cpf_hmac` (login), `phone_e164` + **`phone_verified_at`** e `staff_name`. Os dados pessoais saem de `users` e vão para `customers`, sem duplicar |
| `orders.user_id` → **`customer_id`** + **`source`** (`site`/`admin`) + **`created_by`** | Consistência | O admin lança o pedido para um cliente sem conta; o rastro mostra quem lançou |
| `addresses` e `customer_notes` passam a apontar para `customers` | Consistência | O admin salva endereço e observação de quem ainda não tem conta |
| Tabela **`phone_verifications`** (v3.2: virou `otp_codes`) | Segurança | Código de 6 dígitos guardado só como HMAC; vale 10 min; no máximo 5 tentativas; índices para limitar envios por número e por IP |
| Índice único parcial `users (phone_e164) WHERE phone_verified_at IS NOT NULL` | Segurança | Um telefone confirmado pertence a uma única conta |
| Tabela **`customer_link_reviews`** | Segurança | CPF diferente ou telefone já usado: nada é ligado sozinho; a equipe aprova ou rejeita |
| Índice parcial `customers (phone_e164) WHERE user_id IS NULL AND merged_into_id IS NULL` | Desempenho | Busca dos candidatos à ligação sem varrer a tabela |
| `store_settings.admin_order_hold_hours` | Consistência | Prazo da unidade presa em pedido lançado pelo painel |
| `audit_log.actor_id` aceita nulo | Segurança | Registra a ligação automática feita pelo sistema (`customer.linked`) e permite desfazer (`customer.link_undone`) |

**Regras da ligação** (a API aplica e o banco sustenta):
1. Só depois do código confirmado. Antes disso, a API não revela se existe pedido com o telefone.
2. Candidatos: mesmo telefone, sem conta, ativos. Se o candidato tiver CPF, ele precisa ser igual ao da conta.
3. Ligação: o cliente antigo recebe `merged_into_id` e os pedidos migram para o cliente da conta, numa transação com `FOR UPDATE`.
4. Divergência vai para `customer_link_reviews`. Telefone trocado na conta não religa nada sozinho.
5. No painel, o admin confirma o telefone antes de salvar o pedido e pede o CPF sempre que possível.

## v3.2 — WhatsApp só redireciona e verificação em duas etapas por SMS ou e-mail (05/12/2026)

| Mudança | Princípio | Detalhe |
|---|---|---|
| Botão "Comprar pelo WhatsApp" não cria pedido | Consistência | Abre a conversa com `+55 81 9180-5542` e uma mensagem pronta com o modelo. Quem fecha a venda é a loja, que **lança o pedido no painel** e liga ao cliente pelo telefone |
| `CHECK (kind <> 'whatsapp' OR source = 'admin')` em `orders` | Consistência | O site só cria reservas; venda pelo WhatsApp sai só do painel |
| `store_settings.whatsapp_hold_hours` removido | Consistência | Pedido do painel usa `admin_order_hold_hours` |
| `store_settings.whatsapp_number = '+558191805542'` | Consistência | Número central: a API monta o link e o front nunca tem o número fixo no código |
| `mfa_method` passa a ser `sms` ou `email`; `user_mfa` perde os campos de TOTP | Segurança | Código enviado ao telefone **ou** ao e-mail já confirmados. Obrigatório para a equipe, opcional para clientes |
| `phone_verifications` → **`otp_codes`** (`purpose`: `phone_verification`, `mfa_setup`, `mfa_login`) | Segurança | Uma tabela para todo código de uso único: só o HMAC do código, 10 min, 5 tentativas, limite por destino (HMAC) e por IP; `mfa_login` preso à sessão |
| Confirmação de telefone **só no cadastro** | Segurança | Cliente sem conta nunca recebe código; os pedidos dele só são ligados quando ele vira usuário e confirma o celular |

## v3.3 — telefone do cliente obrigatório antes do pagamento (05/12/2026)

**Fluxo:** a equipe pode lançar o pedido assim que a venda é combinada, mesmo sem ter os dados do cliente. No detalhe do pedido, a ação **"Cadastrar telefone do cliente"** liga o pedido a um cliente: busca pelo celular, ou cadastra nome, celular, e-mail e CPF opcionais, com a confirmação do número. **Sem isso, o pagamento não pode ser confirmado.**

| Mudança | Princípio | Detalhe |
|---|---|---|
| `orders.customer_id` aceita nulo | Consistência | Só para `source = 'admin'` (`orders_customer_site_ck`) |
| `orders_customer_paid_ck` | Consistência | Pedido sem cliente não vira `paid`, `ready` ou `delivered`. O banco impede mesmo que a API erre |
| Índice parcial `orders (created_at) WHERE customer_id IS NULL AND status = 'awaiting_payment'` | Desempenho | Selo "Sem cliente" e fila de pendências no painel |
| `customers.email` (citext, opcional) + índice parcial dos clientes sem conta | Consistência | A equipe pode registrar o e-mail que o cliente informou |
| Ligação também pelo **e-mail confirmado** | Segurança | Ao confirmar o telefone, liga clientes sem conta com o mesmo telefone. Ao confirmar o e-mail, liga clientes sem conta com o mesmo e-mail **cadastrado pela equipe**. As travas de CPF e de revisão valem para os dois caminhos |
| `link_review_reason.email_in_use` | Segurança | E-mail já ligado a outra conta vai para revisão, nunca é ligado sozinho |
| `v_open_orders` com `LEFT JOIN` e `missing_customer` | Consistência | Pedidos em aberto sem cliente continuam aparecendo |

**Por que e-mail não confirmado não liga nada:** qualquer pessoa pode digitar o e-mail ou o telefone de outra no cadastro. Só a confirmação, por código SMS ou link no e-mail, prova que a conta é dona daquele contato.

## Criação dos bancos (sem migrations)
Como o sistema ainda não está em produção, os bancos nascem direto na versão atual:
- **PostgreSQL:** `schema-postgres.sql` (v3.3), em uma transação: extensões, enums, 36 tabelas, índices, view, materialized views, papel `netto_app` e a linha de `store_settings`. Testado no PostgreSQL 16, incluindo um pedido lançado pelo admin e a ligação por telefone.
- **MongoDB:** `schema-mongodb.js` (`mongosh "<url>" --file schema-mongodb.js`): 5 coleções com `$jsonSchema` e 17 índices. Pode rodar de novo sem duplicar nada.

Migrations (Flyway) passam a ser usadas só para alterações futuras, a partir desta base.
