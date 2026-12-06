# Vitrine simplificada (protótipo 3)

Versão pedida pelo cliente: **sem conta, sem carrinho, sem reserva**. O cliente escolhe o veículo e negocia no WhatsApp.
Branch `store/netto-motos-simplificado`. Design: artefato "Netto Motos — vitrine simplificada (protótipo 3)".

## Páginas
| Página | O que faz |
|---|---|
| `index.html` | Promoções, Mais procurados (7 dias) e Últimas novidades (`GET /home`) |
| `estoque.html` | Motos e carros; filtros tipo, marca, combustível, ano, preço, só promoções; filtros na URL |
| `veiculo.html?id=` | Fotos, ficha por tipo, "Negociar no WhatsApp" com mensagem pronta |
| `entrar.html` | Só o administrador: senha + código de 6 dígitos por e-mail |
| `painel.html` | Só veículos: lista, cadastro/edição, promoção, vendido |

Removidos: conta do cliente, pedidos, reserva, checkout, avaliações, perguntas, ajuda, clientes/pedidos no painel.
Ícone de carro: `i-car` no `img/sprite.svg`.

## Regras
- **Mais procurados**: cada clique em "Negociar no WhatsApp" conta 1 para o veículo, no máximo 1 por visitante por dia
  (o navegador só lembra `veículo + dia`, nenhum identificador). Ranking dos últimos 7 dias.
- **Promoções**: uma seção única; entra quando o administrador salva promoção com data de fim; sai sozinha no fim do prazo.
- **Últimas novidades**: veículos publicados com "Mostrar em Últimas novidades", mais novos primeiro (máx. 4).
- **Vendido** sai da vitrine e das promoções; cliques ficam no histórico. **Rascunho** não aparece na loja.
- Campos por tipo: carro (motor, câmbio, combustível, portas), moto a combustão (cilindrada, partida), elétrica (potência, bateria, velocidade, autonomia).
- WhatsApp: `558191805542` (`js/config.js`).

## Rotas (mockadas em `js/lib/mock-api.js` só em localhost)
Público: `GET /home`, `GET /vehicles?kind&brand&fuel&promo&priceMin&priceMax&yearMin&yearMax&q&sort&page&pageSize`,
`GET /vehicles/:id`, `POST /vehicles/:id/whatsapp-click`.
Acesso: `GET /auth/csrf`, `GET /auth/me`, `POST /auth/login {email,password}`, `POST /auth/mfa/verify {code}`, `POST /auth/logout`.
Painel: `GET|POST /admin/vehicles`, `GET|PATCH /admin/vehicles/:id`, `PUT|DELETE /admin/vehicles/:id/promotion`, `PUT /admin/vehicles/:id/sold`.

## Mock
Dados em `mocks/veiculos.json`; o estado fica no `localStorage`. Login de teste: `admin@nettomotos.com.br`, qualquer senha, qualquer código de 6 dígitos. `?reset-mock` volta ao estoque original.
O envio de fotos é só contagem no mock; o upload real (Cloudinary) depende do backend.
