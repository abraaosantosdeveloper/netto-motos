# Publicação no GitHub Pages (com domínio próprio)

Passo a passo para colocar o site (HTML, CSS e JS estáticos) em `https://www.nettomotos.com.br`,
falando com a API Spring em `https://api.nettomotos.com.br/api/v1` (Railway).
O motivo do domínio próprio, e não `*.github.io`, está em `docs/api-contrato.md`, seção 1:
com `www.` e `api.` debaixo do mesmo domínio, o cookie de sessão é primário e pode ser `SameSite=Strict`.

> **Ainda não crie o arquivo `CNAME`**: o domínio não foi registrado. Ele entra no passo 4.

---

## 1. Antes de publicar (no código)

| Item | Onde | O que conferir |
|---|---|---|
| Endereço da API | `js/config.js` | Fora de `localhost` o `apiBase` já é `https://api.nettomotos.com.br/api/v1`. |
| Mocks | `js/config.js` | Fora de `localhost` a lista de rotas mockadas fica **vazia** sozinha. Em `localhost`, apague de `MOCKED_ROUTES` cada rota que a API Spring já atende. |
| WhatsApp | `js/config.js` | Troque `WHATSAPP_NUMBER` pelo número real da loja (só dígitos, com 55 e DDD). |
| CSP | `<meta http-equiv="Content-Security-Policy">` em todas as páginas | Igual ao contrato. Se a API mudar de domínio, troque o `connect-src` em **todas** as páginas. |
| Textos entre colchetes | páginas de ajuda, rodapé | `[Endereço da loja]`, `[(81) 9 0000-0000]`, `[X]` etc. precisam ser preenchidos. |
| Fontes | `<link>` do Google Fonts | Para produção, o ideal é servir os `.woff2` pelo próprio domínio (aí `style-src`/`font-src` podem ficar só `'self'`). |

O site usa só caminhos relativos (`./css/...`), então funciona na raiz do domínio.
O `404.html` usa `<base href="/">` porque o GitHub Pages o serve em qualquer caminho (`/a/b/c`).

## 2. Ativar o GitHub Pages

1. No repositório: **Settings → Pages**.
2. **Source**: *Deploy from a branch*. **Branch**: `main`, pasta `/ (root)`. Salve.
3. Aguarde o primeiro deploy (aba **Actions**, workflow *pages build and deployment*).
   O site abre em `https://<usuario>.github.io/<repositorio>/` só para conferir; o uso de verdade é pelo domínio próprio.
4. (Recomendado) Crie um arquivo vazio `.nojekyll` na raiz para o Pages servir os arquivos como estão, sem passar pelo Jekyll.

## 3. Verificar o domínio na conta do GitHub (evita sequestro de subdomínio)

1. **Settings da conta (ou da organização) → Pages → Add a domain** → `nettomotos.com.br`.
2. O GitHub mostra um registro **TXT** como `_github-pages-challenge-<usuario>.nettomotos.com.br`. Crie esse TXT no DNS (passo 5) e clique em **Verify**.

## 4. Domínio próprio no repositório (quando o domínio estiver registrado)

1. **Settings → Pages → Custom domain**: `www.nettomotos.com.br` → **Save**.
   O GitHub cria o arquivo `CNAME` na raiz da branch com esse conteúdo (é este o arquivo que ainda não existe).
2. Espere o DNS propagar e o certificado ser emitido (minutos a algumas horas).
3. Marque **Enforce HTTPS**. A partir daí todo `http://` vira `https://`.
   Se a opção estiver cinza, o certificado ainda não saiu: aguarde e recarregue a página de configurações.

## 5. Registros de DNS (no provedor do domínio)

### Site (`www`) e apex

| Tipo | Nome | Valor | Para quê |
|---|---|---|---|
| CNAME | `www` | `<usuario>.github.io.` | O site |
| A | `@` | `185.199.108.153` | Apex → GitHub Pages (redireciona para o `www`) |
| A | `@` | `185.199.109.153` | |
| A | `@` | `185.199.110.153` | |
| A | `@` | `185.199.111.153` | |
| AAAA | `@` | `2606:50c0:8000::153` | Apex em IPv6 |
| AAAA | `@` | `2606:50c0:8001::153` | |
| AAAA | `@` | `2606:50c0:8002::153` | |
| AAAA | `@` | `2606:50c0:8003::153` | |
| TXT | `_github-pages-challenge-<usuario>` | (valor do passo 3) | Verificação do domínio |

Com o custom domain `www.nettomotos.com.br`, o GitHub Pages redireciona `nettomotos.com.br` → `https://www.nettomotos.com.br` sozinho.

### API (`api`)

| Tipo | Nome | Valor | Para quê |
|---|---|---|---|
| CNAME | `api` | o alvo que o Railway mostrar (ex.: `xxxx.up.railway.app.`) | API Spring |
| TXT | (o que o Railway pedir, se pedir) | (valor do Railway) | Verificação do domínio no Railway |

No Railway: **serviço da API → Settings → Networking → Custom Domain** → `api.nettomotos.com.br`.
O Railway mostra o CNAME a criar e emite o certificado TLS sozinho. Os bancos **não** ganham domínio nem TCP Proxy público (contrato, seção 7).

### Opcional, mas recomendado

| Tipo | Nome | Valor | Para quê |
|---|---|---|---|
| CAA | `@` | `0 issue "letsencrypt.org"` | Só a Let's Encrypt (usada pelo GitHub e pelo Railway) emite certificados para o domínio |

Não use proxy de CDN na frente do `www` sem ajustar o certificado; se no futuro entrar um Cloudflare, é por ele que dá para mandar `frame-ancestors` e outros cabeçalhos que o Pages não permite.

## 6. Conferência depois de publicar

- [ ] `https://www.nettomotos.com.br` abre com cadeado; `http://` e o apex redirecionam para ele.
- [ ] Console do navegador sem erros e sem "Refused to … because it violates the Content Security Policy".
- [ ] Rede: as chamadas vão para `https://api.nettomotos.com.br/api/v1/...` (nenhuma para `/mocks`).
- [ ] Entrar, sair e reservar funcionam (cookie `__Host-nm_sid` aparece em **api.nettomotos.com.br**, com `HttpOnly`, `Secure` e `SameSite=Strict`).
- [ ] A API responde ao CORS só para `https://www.nettomotos.com.br` (contrato, seção 2).
- [ ] Uma URL que não existe (`/qualquer/coisa`) mostra o `404.html` com o visual do site.
- [ ] `Strict-Transport-Security` presente nas respostas da API.

## 7. Desenvolvimento local

- Live Server em `http://localhost:5500` (ou `127.0.0.1`); a API local em `http://localhost:8080/api/v1` com o profile `dev`.
- Os mocks respondem pelas rotas de `MOCKED_ROUTES`. A sessão inicial e erros forçados para teste ficam em `mocks/cenario.json`.
- A CSP do contrato não inclui `http://localhost:8080` nem o script de recarga do Live Server:
  - com mocks, tudo funciona (eles são servidos pelo próprio site, `'self'`);
  - o Live Server injeta um `<script>` inline e um WebSocket; a CSP bloqueia os dois, então o console mostra esse aviso e a recarga automática não funciona (recarregue a página à mão);
  - para testar contra a API local sem mock, acrescente `http://localhost:8080` ao `connect-src` **só na sua cópia local**, sem fazer commit.
