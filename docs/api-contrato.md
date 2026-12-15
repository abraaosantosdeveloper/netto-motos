# Netto Motos — Contrato da API v1

Versão 1.3 · 05/12/2026 (1.1: cliente com ou sem conta e pedidos lançados pelo painel · 1.2: "Comprar pelo WhatsApp" só redireciona; verificação em duas etapas por SMS ou e-mail · 1.3: cliente do pedido obrigatório antes do pagamento; ligação também pelo e-mail confirmado). Este é o documento que o front-end e o back-end seguem para falar um com o outro.
Front-end: GitHub Pages (estático). API e bancos: Railway.
Este documento manda sobre os mocks: se um JSON em `mocks/` discordar daqui, o mock está errado.

---

## 1. Topologia e domínios (decisão obrigatória)

| Peça | Onde | Endereço |
|---|---|---|
| Site (HTML/CSS/JS) | GitHub Pages, com domínio próprio e "Enforce HTTPS" ligado | `https://www.nettomotos.com.br` (o apex redireciona para o www) |
| API Spring | Railway, com domínio próprio | `https://api.nettomotos.com.br/api/v1` |
| PostgreSQL e MongoDB | Railway, **só na rede privada** (`*.railway.internal`), sem porta pública | — |

**Por que o domínio próprio é obrigatório.** `github.io` e `up.railway.app` estão na Public Suffix List.
Para o navegador, isso faz de `*.github.io` e `*.up.railway.app` dois **sites diferentes**, e o cookie de sessão
passaria a ser um cookie de terceiro. Ele exigiria `SameSite=None` e seria bloqueado pelo Safari (ITP), pelo
Firefox (Total Cookie Protection) e pelo Chrome com cookies de terceiros desligados.
Com `www.` e `api.` debaixo do mesmo `nettomotos.com.br`, front e API são o **mesmo site**: o cookie é primário,
pode ser `SameSite=Strict`, e o CSRF fica bloqueado já na origem.
Guardar token em `localStorage`, `sessionStorage` ou no JS **não é permitido** em nenhuma hipótese.

Ambientes:

| Ambiente | Site | API |
|---|---|---|
| Local | `http://localhost:5500` (Live Server) | `http://localhost:8080/api/v1` |
| Produção | `https://www.nettomotos.com.br` | `https://api.nettomotos.com.br/api/v1` |

Em ambiente local não existe `Secure`. O Spring usa o profile `dev` com `Secure=false` **só** em `localhost`.

---

## 2. Sessão e cookies

- **Sessão opaca do lado do servidor**, sem JWT. O token é um valor aleatório de 256 bits (base64url), e o banco guarda só o `SHA-256` dele (`sessions.token_hash`).
- **Cookie de sessão:**
  `Set-Cookie: __Host-nm_sid=<token>; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=<absoluto>`
  - O prefixo `__Host-` obriga `Secure` e `Path=/` e impede o atributo `Domain`, então o cookie fica preso a `api.nettomotos.com.br`.
  - O JS nunca lê esse cookie e não precisa ler.
- **Tempo de vida:**

| Perfil | Inatividade | Absoluto | MFA |
|---|---|---|---|
| `customer` | 7 dias | 30 dias | opcional |
| `staff` / `owner` | 30 min | 12 h | **obrigatório** para qualquer rota `/admin/*` |

- **Rotação:** o token é trocado no login, na troca de senha, ao confirmar o MFA e ao mudar de papel. O token antigo é revogado.
- **Logout:** `POST /auth/logout` revoga a sessão no banco e responde com `Set-Cookie: __Host-nm_sid=; Max-Age=0; ...`.
- **"Sair de todos os outros dispositivos":** revoga todas as sessões do usuário, menos a atual.
- **Login novo:** gera `security_events(login)`. Se o aparelho for novo, envia o "Alerta de novo acesso" quando a preferência estiver ligada.

### CSRF (três camadas)
1. O próprio `SameSite=Strict`.
2. **Verificação de `Origin`** em todo POST, PUT, PATCH e DELETE: precisa ser exatamente `https://www.nettomotos.com.br`; caso contrário, 403.
3. **Token sincronizado:** `GET /auth/csrf` devolve `{ "token": "..." }`, ligado à sessão. O banco guarda o hash em `sessions.csrf_hash`. O front mantém o token **só em memória** e o envia no cabeçalho `X-CSRF-Token`. Ele é renovado a cada login ou logout.

### CORS (na API)
```
Access-Control-Allow-Origin: https://www.nettomotos.com.br   (lista fixa, nunca *)
Access-Control-Allow-Credentials: true
Access-Control-Allow-Methods: GET, POST, PATCH, PUT, DELETE
Access-Control-Allow-Headers: Content-Type, X-CSRF-Token, Idempotency-Key, If-Match, X-Request-Id
Access-Control-Expose-Headers: ETag, Retry-After, X-Request-Id
Access-Control-Max-Age: 600
Vary: Origin
```
O front chama `fetch(url, { credentials: 'include' })`.

---

## 3. Transporte e cabeçalhos de segurança

- **HTTPS em tudo.** A API responde a qualquer `http://` com 308 para `https://` e envia
  `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.
- **Respostas da API:**
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Cache-Control: no-store` em toda resposta autenticada ou que tenha dado pessoal
  - `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`
- **O GitHub Pages não permite cabeçalhos próprios.** Por isso, cada página do site leva uma CSP em `<meta http-equiv="Content-Security-Policy">`:
  ```
  default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com;
  font-src https://fonts.gstatic.com; img-src 'self' data: https://res.cloudinary.com;
  connect-src 'self' https://api.nettomotos.com.br; form-action 'self'; base-uri 'self'; object-src 'none'
  ```
  Enquanto não houver etapa de build, `connect-src` também lista `http://localhost:8080` para o desenvolvimento local. O risco é baixo (só a própria máquina do visitante), e o item sai do deploy assim que existir uma etapa de publicação.
  Toda página também leva `<meta name="referrer" content="no-referrer">`. Sem `onclick` inline e sem `<script>` inline.
  (`frame-ancestors` não funciona via meta. Se no futuro for preciso bloquear iframes, o caminho é Cloudflare na frente do Pages.)
- **Nenhum dado sensível vai na URL.** Query string só leva filtros, ids públicos e códigos de pedido. O link de redefinir senha leva um token de uso único que vale 30 min; o front o envia por POST no corpo e **remove o token da URL na hora** com `history.replaceState`.
- **Logs:** sem senha, CPF, token, cookie ou corpo de requisição de autenticação. Toda resposta traz `X-Request-Id`, e o mesmo id vai no `correlationId` dos erros.

---

## 4. Convenções de dados

| Tema | Regra |
|---|---|
| Formato | `application/json; charset=utf-8`. Corpo com no máximo 64 KB (exceto upload). Campo desconhecido no corpo dá 400. |
| Nomes | `camelCase` no JSON. Enums em inglês minúsculo, iguais aos do banco. |
| IDs | Usuários e pedidos: UUID v7 em texto. Modelos, categorias e marcas: ObjectId em hexa (24 caracteres). Para o cliente, o pedido aparece pelo **`code`** (`NM-0042`). |
| Dinheiro | **Inteiro em centavos**, com sufixo `Cents`: `"priceCents": 1899000`. Nunca float. |
| Datas | ISO 8601 em UTC (`2026-11-29T12:00:00Z`). O front converte para `America/Recife`. |
| Paginação | Por cursor: `?limit=20&cursor=<opaco>`, com `limit` no máximo 50. A resposta é `{ "items": [...], "nextCursor": "..." \| null }`. Contagens só onde o design mostra (`"total"`). |
| Concorrência | Recursos editáveis no painel devolvem `ETag: "v<version>"`. O PATCH exige `If-Match` e responde 412 se a versão mudou. |
| Idempotência | `Idempotency-Key: <uuid>` é **obrigatório** em `POST /orders`, `POST /admin/orders/{id}/payments` e `POST /me/orders/{code}/cancel`. Repetir a mesma chave devolve a mesma resposta por 24 h. A mesma chave com corpo diferente dá 422. |

### Dados que a API nunca devolve
`passwordHash`, CPF completo, `cpfHmac`, segredos de MFA, hashes de token, IP completo de outra pessoa, e-mail ou telefone de outro cliente (exceto em `/admin/*`), ids internos de funcionário em respostas públicas.

| Dado | Como sai |
|---|---|
| CPF | Sempre mascarado: `"cpfMasked": "***.456.789-**"`. Ninguém altera pelo site ("Para alterar, fale com a loja"). |
| Avaliação ou pergunta pública | Só `authorName` no formato "Carla M." (primeiro nome + inicial). |
| Sessões em "Dispositivos conectados" | Só `deviceLabel`, `city`, `lastSeenAt`, `current`. Nunca o IP. |
| Telefone em `/admin` | Completo (a loja precisa dele para o WhatsApp). Toda leitura de cliente no painel vai para o `audit_log`. |

### Erros (RFC 9457, Problem Details)
```json
{ "type": "https://api.nettomotos.com.br/problems/unit-unavailable", "title": "Moto indisponível",
  "status": 409, "detail": "Não há unidade disponível nesta cor.", "correlationId": "01J...",
  "errors": [{ "field": "color", "message": "Escolha outra cor." }] }
```
Sem stack trace e sem nome de classe ou de tabela.

| Status | Quando | O que o front faz |
|---|---|---|
| 400 | JSON inválido ou campo desconhecido | mensagem genérica |
| 401 | sem sessão ou sessão vencida | guarda o caminho em memória e manda para `entrar.html?volta=<rota interna>` |
| 403 | sem permissão, `Origin` inválida, CSRF inválido ou MFA pendente | CSRF: renova o token e tenta **uma** vez. MFA: abre a etapa do código |
| 404 | não existe ou não é seu | estado "não encontrado" |
| 409 | conflito de estoque ou de estado (`unit-unavailable`, `order-not-cancellable`) | mostra o `detail` e oferece alternativa |
| 412 | `If-Match` desatualizado | "Alguém alterou este item. Recarregue." |
| 422 | validação | cada `errors[].message` vai embaixo do campo `errors[].field` |
| 429 | limite de requisições | lê `Retry-After` e desativa o botão até lá |
| 5xx | falha | mensagem genérica com o `correlationId` |

**A API protege contra enumeração de contas e de recursos:**
- O login errado sempre responde "E-mail/CPF ou senha incorretos", com o mesmo tempo de resposta.
- O cadastro com e-mail já existente responde **202** genérico e envia um e-mail avisando o dono.
- `forgot` responde sempre 202.
- Pedido de outro cliente responde 404, não 403.

### Limites de requisição (por IP + identificador, janela deslizante)
| Rota | Limite |
|---|---|
| `POST /auth/login` | 5/min e 20/h por identificador; bloqueio progressivo |
| `POST /auth/register`, `/auth/password/forgot` | 3/10 min por IP |
| `POST /me/phone/verify`, `/me/mfa`, `/auth/mfa/send` | 3/h e 10/dia por destino; 10/dia por IP |
| `GET /models/{id}/whatsapp-link` | 30/min por IP |
| `POST /orders` | 10/h por usuário; no máximo **3 pedidos em aberto** por cliente |
| `POST` de avaliações e perguntas | 10/dia por usuário |
| Público (`GET /models...`) | 120/min por IP |

---

## 5. Autorização

- `customer`: só `/me/*`, `/orders` e as rotas públicas. **Toda rota de cliente pega o usuário da sessão.** Não existe `userId` na URL nem no corpo, o que fecha a porta para IDOR.
- `staff`: `/admin/*`, menos exclusão e exportação de dados de cliente.
- `owner`: tudo, inclusive configurações da loja, exportação de vendas e desfazer ligação de cliente.
- **Pedido de cliente sem conta:** fica no cliente (`customers`). Ele aparece em "Minhas compras" só depois que a conta confirma o mesmo telefone ou o mesmo e-mail cadastrado pela equipe (ver `docs/banco-alteracoes-v3.md`, v3.1). Antes disso, a API não confirma nem nega a existência desses pedidos.
- O front só esconde ou mostra elementos. Quem bloqueia de verdade é a API (403 em `/admin/*`).
- Toda ação de escrita em `/admin/*` vai para o `audit_log`, com autor, ação, entidade, diferença, IP e horário.

---

## 6. Endpoints

`[pub]` público · `[cli]` cliente logado · `[adm]` staff/owner com MFA · `[own]` só owner.

### 6.1 Autenticação e conta
| Método e rota | Acesso | Corpo e resposta |
|---|---|---|
| `GET /auth/csrf` | pub | → `{ token }` (cria uma sessão anônima se não houver) |
| `GET /auth/me` | pub | → `200 { id, name, displayName, role, mfaRequired, emailVerified }` ou `401` |
| `POST /auth/register` | pub | `{ fullName, email, phone, cpf, city, password, acceptTerms: true, termsVersion }` → `201 Me` + `Set-Cookie`. O e-mail e o telefone são confirmados depois; a resposta **nunca** diz se já existem pedidos com aquele telefone |
| `POST /auth/login` | pub | `{ login (e-mail ou CPF), password }` → `200 Me` ou `200 { mfaRequired: true }` |
| `POST /auth/mfa/send` | pub* | `{ channel?: 'sms'\|'email' }` → `202`. Envia o código da segunda etapa para o canal escolhido no cadastro do MFA (vale 10 min). *Só com uma sessão em `mfaRequired` |
| `POST /auth/mfa/verify` | pub* | `{ code }` ou `{ recoveryCode }` → `200 Me` (rotaciona a sessão) |
| `POST /auth/logout` | cli | → `204` + cookie apagado |
| `POST /auth/password/forgot` | pub | `{ email }` → `202` |
| `POST /auth/password/reset` | pub | `{ token, password }` → `204` (revoga todas as sessões) |
| `POST /auth/email/verify` | pub | `{ token }` → `200 { emailVerified: true, linkedOrders: number, pendingReview: boolean }`. Liga os clientes sem conta com o mesmo e-mail **cadastrado pela equipe** (mesmas travas de CPF da confirmação de telefone) |
| `POST /auth/passkeys/options` · `POST /auth/passkeys/login` | pub | WebAuthn (challenge com 5 min de validade, guardado no servidor) |
| `POST /me/phone/verify` | cli | → `202`. Envia por **SMS** o código de 6 dígitos para o telefone da conta (vale 10 min). Só existe para quem tem conta |
| `POST /me/phone/verify/confirm` | cli | `{ code }` → `200 { phoneVerified: true, linkedOrders: number, pendingReview: boolean }`. Só aqui a API liga os pedidos de clientes sem conta com o mesmo telefone. 5 tentativas por código; depois `429` |
| `GET /me` · `PATCH /me` | cli | `{ fullName, displayName, phone, birthDate, city }`. CPF e e-mail não mudam por aqui; trocar o telefone zera `phoneVerified` e não religa nada |
| `PUT /me/password` | cli | `{ currentPassword, newPassword }` → `204` (rotaciona a sessão) |
| `GET /me/sessions` · `DELETE /me/sessions/{id}` · `POST /me/sessions/revoke-others` | cli | "Dispositivos conectados" |
| `GET /me/security-events?limit=10` | cli | "Atividade recente": `{ event, deviceLabel, city, createdAt }` |
| `POST /me/mfa` `{ method: 'sms'\|'email' }` → `202` (envia código) · `POST /me/mfa/confirm { code }` → `{ recoveryCodes[] }` (mostrados uma vez só) · `DELETE /me/mfa { password }` | cli | SMS exige telefone confirmado; e-mail exige e-mail confirmado |
| `POST /me/passkeys/options` · `POST /me/passkeys` · `DELETE /me/passkeys/{id}` | cli | |
| `GET/POST /me/addresses` · `PATCH/DELETE /me/addresses/{id}` · `POST /me/addresses/{id}/default` | cli | `{ label, recipient, cep, street, number, complement, district, city, state }` |
| `GET/PUT /me/notification-preferences` | cli | `[{ type, channel, enabled }]` |
| `GET /me/notifications?cursor` · `POST /me/notifications/read` | cli | |
| `GET /me/consents` · `PUT /me/consents/{purpose}` | cli | `marketing` ou `analytics_cookies` → `{ granted }` |
| `POST /me/data-export` | cli | → `202 { requestId }`. O arquivo sai por link de uso único, válido 24 h, enviado por e-mail |
| `POST /me/account-deletion` | cli | `{ password }` → `202`. Anonimiza a conta e mantém os pedidos exigidos por lei |

### 6.2 Catálogo (público, com `Cache-Control: public, max-age=60, stale-while-revalidate=300`)
| Método e rota | Parâmetros e resposta |
|---|---|
| `GET /home` | `{ hero, featured[], categories[{ id, name, type, icon, count }], typeCounts{ electric, combustion }, stats{ delivered } }` |
| `GET /categories` · `GET /brands?type=` | listas curtas |
| `GET /models` | `type`, `category`, `brand`, `priceMin`, `priceMax` (centavos), `voltage`, `ccMin`, `ccMax`, `speedMin`, `availability=in_stock\|on_order`, `q`, `sort=relevance\|price_asc\|price_desc\|most_viewed\|newest`, `limit`, `cursor` → `{ items: ModelCard[], total, nextCursor, facets }` |
| `GET /models/{id}` | → `ModelDetail` (404 se não estiver `published`) |
| `GET /models/{id}/related?limit=4` | mesmo tipo e categoria, preço parecido |
| `GET /models/{id}/reviews?sort=relevant\|recent\|critical&withPhotos=true&cursor` | `{ items[{ id, authorName, rating, title, comment, photos[], verified, helpfulCount, createdAt, reply? }], summary{ avg, count, dist, withPhotos } }` |
| `GET /models/{id}/questions?cursor` | `{ items[{ id, authorName, body, createdAt, answer?{ body, createdAt } }], total }` |
| `GET /search/suggest?q=` | até 6 itens `{ id, title, type, priceCents }`; `q` entre 2 e 60 caracteres |
| `GET /models/{id}/whatsapp-link?color=<key>` | → `{ url }` com `https://wa.me/558191805542?text=<mensagem codificada>`. A mensagem cita o modelo (e a cor, se vier) e pede mais informações. Público, sem login, não cria pedido. O número vem de `store_settings` |

```ts
ModelCard   = { id, slug, type: 'electric'|'combustion', title, categoryId, priceCents, coverUrl, coverAlt,
                specsSummary: string[], ratingAvg, ratingCount,
                availability: { status: 'in_stock'|'low_stock'|'on_order', label: string } }
ModelDetail = ModelCard & { description, brand{ id, name }, category{ id, name }, modelYear,
                photos[{ url, alt, colorKey? }],
                colors[{ key, label, hex, sku, priceDeltaCents, available: number, leadDays: number|null }],
                specs: ElectricSpecs | CombustionSpecs, ratingDist, questionsCount }
ElectricSpecs   = { type: 'electric', voltageV, topSpeedKmh }
CombustionSpecs = { type: 'combustion', displacementCc, powerHp, torqueKgfm?, topSpeedKmh, tankL,
                    consumptionKmL?, rangeKm?, transmission?, starter?, cooling?, brakes?, fuel? }
```
`colors[].available` é uma contagem arredondada, limitada a 10 ("3 unidades nesta cor"). O chassi da unidade nunca sai.

### 6.3 Pedidos e reservas (cliente)
| Método e rota | Corpo e resposta |
|---|---|
| `POST /orders` `[cli]` + `Idempotency-Key` | **Só reserva** (`kind: 'reservation'`; `whatsapp` dá 422). `{ kind, modelId, colorKey, fulfillment: 'pickup'\|'delivery', addressId?, tradeIn?, note? }` → `201 Order` · `409 unit-unavailable` · `409 too-many-open-orders` · `422` |
| `GET /me/orders?kind=&status=&q=&cursor` `[cli]` | "Minhas reservas" e "Minhas compras" |
| `GET /me/orders/{code}` `[cli]` | `Order` com `timeline[]` |
| `POST /me/orders/{code}/cancel` `[cli]` + `Idempotency-Key` | `{ reason? }` → `200 Order`. Só vale com `awaiting_payment`; senão `409 order-not-cancellable` |
| `POST /me/orders/{code}/whatsapp-opened` `[cli]` | `204`. Registra que o cliente abriu a conversa |
| `POST /models/{id}/reviews` `[cli]` | `{ orderCode, rating, title, comment }`. Só com pedido `delivered` do próprio cliente → `201` (`status: pending`) |
| `POST /models/{id}/questions` `[cli]` | `{ body }`. A API filtra telefone e e-mail do texto |
| `GET /me/questions` · `GET /me/reviews/pending` · `GET /me/recently-viewed` `[cli]` | blocos de "Minha conta" |

```ts
Order = { id, code: 'NM-0042', kind, source: 'site'|'admin', status: 'awaiting_payment'|'paid'|'ready'|'delivered'|'cancelled'|'expired',
          item: { modelId, title, colorLabel, specsSummary, unitPriceCents, coverUrl },
          fulfillment, address?: { label, line, city, state }, subtotalCents, shippingCents,
          registrationFeeCents, discountCents, totalCents, tradeIn?, note?,
          holdUntil: string,              // até quando a unidade fica presa (reserva do site ou pedido do painel)
          createdAt, paidAt?, deliveredAt?, cancelledAt?,
          whatsapp: { text: string },     // mensagem pronta; o front monta o wa.me com o número de config.js
          timeline?: [{ status, at }] }
```
Cada pedido tem **uma moto**. Os dois tipos prendem uma unidade física até `holdUntil`, e um job expira o que vencer.

### 6.4 Painel `[adm]`
| Método e rota | Corpo e resposta |
|---|---|
| `GET /admin/dashboard?period=7d\|30d\|90d\|month\|year` | `{ revenueCents, ordersPaid, avgTicketCents, unitsSold, openReservations, pendingPayments, series[], topModels[], topCategories[] }` |
| `GET /admin/orders?status=&kind=&source=&missingCustomer=&q=&cursor` | `q` busca por código, nome, telefone ou e-mail |
| `POST /admin/orders` + `Idempotency-Key` | Cliente **opcional** no lançamento. `{ kind, customerId?, newCustomer?: { fullName, phone, phoneConfirmed: true, email?, cpf? }, modelId, colorKey, fulfillment, address?, priceCents?, note? }` → `201 Order` (`source: 'admin'`). `phoneConfirmed` é obrigatório: o painel mostra o número e o admin confirma antes de salvar. Vale o mesmo `409 unit-unavailable` do site |
| `PUT /admin/orders/{id}/customer` + `If-Match` | **"Cadastrar telefone do cliente".** `{ customerId }` ou `{ newCustomer: { fullName, phone, phoneConfirmed: true, email?, cpf? } }` → `200 Order`. Só com `awaiting_payment`; troca de cliente vai para o `audit_log` |
| `GET /admin/customers/lookup?phone=` | → até 5 clientes com o telefone `{ id, name, hasAccount, ordersCount }`, para o admin reaproveitar o cadastro em vez de duplicar |
| `POST /admin/customers` · `PATCH /admin/customers/{id}` + `If-Match` | `{ fullName, phone, email?, cpf?, birthDate?, city? }`. Cliente sem conta |
| `GET /admin/link-reviews?status=pending` · `POST /admin/link-reviews/{id}/approve` · `POST /admin/link-reviews/{id}/reject` | Ligações que pararam por CPF diferente ou telefone já usado |
| `POST /admin/customers/{id}/unlink` `[own]` | Desfaz uma ligação automática (os pedidos voltam para o cliente sem conta) |
| `GET /admin/orders/{id}` | `Order` + `customer{ id, name, phone, email }` + `payments[]` + `history[]` + `ETag` |
| `POST /admin/orders/{id}/payments` + `Idempotency-Key` | `{ method, amountCents, installments?, institution?, note? }` → muda para `paid` quando a soma chega ao total. Sem cliente no pedido → `409 customer-required` |
| `POST /admin/payments/{id}/revert` | `{ reason }` |
| `PATCH /admin/orders/{id}/status` + `If-Match` | `{ to: 'ready'\|'delivered'\|'cancelled', note? }`. Só transições válidas; senão `409` |
| `GET /admin/models?status=&type=&q=&cursor` · `GET /admin/models/{id}` | |
| `POST /admin/models` · `PATCH /admin/models/{id}` + `If-Match` | `{ type, title, description, brandId, categoryId, modelYear, priceCents, specs, colors[{ key, label, hex, priceDeltaCents, stock, leadDays }], status: 'draft'\|'published' }`. O `specs` é validado pelo `type` |
| `POST /admin/models/{id}/archive` | |
| `GET /admin/customers?q=&hasAccount=&cursor` · `GET /admin/customers/{id}` | `{ ..., hasAccount, phoneVerified, totalSpentCents, ordersCount, history[] }` |
| `PUT /admin/customers/{id}/note` + `If-Match` | `{ body }`. Observação interna, que o cliente nunca vê |
| `GET /admin/reviews?status=pending` · `PATCH /admin/reviews/{id}` `{ status, reply? }` | moderação |
| `GET /admin/questions?answered=false` · `POST /admin/questions/{id}/answer { body }` | |
| `GET /admin/sales/export?period=` `[own]` | `text/csv`, gerado no servidor; não leva CPF |
| `GET/PATCH /admin/settings` `[own]` | `{ reservationHoldHours, adminOrderHoldHours, maxOpenOrdersPerCustomer, whatsappNumber, storeHours, address }` |

---

## 7. Checklist do Railway
- [ ] Domínio próprio `api.nettomotos.com.br` na API, com TLS automático do Railway.
- [ ] PostgreSQL e Mongo **sem** TCP Proxy público; a API conecta por `*.railway.internal`.
- [ ] Um usuário de banco só para a aplicação, com privilégio mínimo (sem DDL). As migrações (Flyway) rodam com outro usuário.
- [ ] Segredos só em variáveis do Railway, nunca no repositório: `CPF_ENC_KEY` (AES-256-GCM, com `key_id` para rotação), `CPF_HMAC_KEY`, `OTP_HMAC_KEY`, credenciais dos bancos, credenciais do provedor de SMS e de e-mail.
- [ ] Backup diário dos dois bancos, com teste de restauração.
- [ ] Spring: `server.forward-headers-strategy=framework` (para enxergar HTTPS atrás do proxy); actuator fechado na rede pública.
