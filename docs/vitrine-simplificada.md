# Vitrine simplificada (site público)

Sem conta, sem carrinho, sem reserva: o cliente escolhe o veículo e negocia no WhatsApp.
HTML, CSS e JavaScript puros, sem build, publicados no GitHub Pages (`nettomotos.com.br`).
Visual: página "Nova versão — simplificada" do protótipo 3 e `PADROES_DE_INTERFACE.md`.

## Páginas
| Página | O que faz | Rota da API |
|---|---|---|
| `index.html` | Ofertas, Mais procurados (carrossel) e Marcas | `GET /api/inicio` |
| `catalogo.html?categoria=&faixa=&marca=` | Filtros de categoria, preço e marca; "Carregar mais" | `GET /api/veiculos` |
| `veiculo.html?slug=` | Galeria, seletor de cor, WhatsApp, simulação de financiamento, ficha | `GET /api/veiculos/:slug`, `POST /api/veiculos/:slug/acesso` |
| `404.html` | Página não encontrada do GitHub Pages | — |

O painel do administrador **não fica aqui**: é servido pela própria API em `/admin/` (mesma origem do cookie de sessão).

## Organização do JavaScript
- `js/config.js`: endereço da API e do painel (local × produção) e o número do WhatsApp.
- `js/lib/`: `api.js` (única que chama `fetch`), `catalogo.js` (listas fixas: categorias, marcas, faixas de preço, rótulos da ficha), `veiculo.js` (textos de um veículo), `formato.js` (dinheiro, km, datas), `dom.js` (montagem segura, só `textContent`).
- `js/componentes/`: cartão de veículo e esqueletos, janela (`<dialog>` com animação de entrada e saída), cabeçalho, galeria do veículo (`galeria.js`), trilho de fotos e visualizador em tela cheia.
- `js/paginas/`: um arquivo por página.

## Regras
- Cores, tipografia, espaços e componentes seguem `docs/design-system.md`.
- Dados da API entram só por `textContent` e atributos; URLs passam por `urlSegura`.
- Esqueleto em toda lista e na página do veículo; estados vazio e erro com ação.
- A cor esgotada aparece desabilitada; a primeira cor com estoque já vem escolhida. O link do WhatsApp de cada cor vem pronto da API.
- A mensagem de financiamento é montada no site (a API não tem rota para isso).

- A mensagem de financiamento vai no endereço do link do WhatsApp: nunca incluir CPF, renda ou outro dado sensível.
- Links do WhatsApp vindos da API passam por `urlDoWhatsapp` (só `wa.me`).
- As fontes ficam em `fontes/`, no próprio site: a CSP não aceita fontes nem estilos de fora.
- `_config.yml` impede o GitHub Pages de publicar a pasta `docs/`.

## Rodar localmente
1. Suba a API (porta 3000) com `ORIGENS_PERMITIDAS` incluindo `http://localhost:5500`.
2. Sirva esta pasta na porta 5500 (ex.: Live Server do VS Code) e abra `http://localhost:5500`.
