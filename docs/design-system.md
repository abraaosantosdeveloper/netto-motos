# Design system da Netto Motos

Extraído do código do site em 27/12/2026. A fonte da verdade são os arquivos em `css/`; este guia explica o que existe e como usar.
`PADROES_DE_INTERFACE.md`, citado nos comentários do código, não está neste repositório.

## 1. Regras que valem para tudo
1. Componente usa **token de uso** (`--color-accent`), nunca a paleta bruta (`--red-500`).
2. Fundo claro, tinta escura `--ink-900` e **um só destaque, o vermelho**. O verde é só do WhatsApp.
3. Cantos quase retos (3 e 4 px). Pílula só em filtros e cores; círculo só em ícones e no botão flutuante.
4. Área de toque de pelo menos 44 px; botão padrão de 48 px.
5. Janela nunca abre sobre janela: o conteúdo troca dentro da mesma.
6. Toda animação tem versão para `prefers-reduced-motion`.
7. Dados da API entram por `criar()` e `criarFoto()` (`js/lib/dom.js`), nunca por `innerHTML`. Sem atributo `style`: a CSP bloqueia.

## 2. Cores (`css/tokens.css`)
| Uso | Token | Valor |
|---|---|---|
| Ação principal, seleção | `--color-accent` | `#E02B2B` |
| Ação principal, mouse em cima | `--color-accent-hover` | `#B32222` |
| Texto e links vermelhos | `--color-accent-text`, `--color-link` | `#8B1B1B` |
| Fundo suave de ícone | `--color-accent-subtle` | `#FBE6E6` |
| Texto | `--color-text` | `#1B1F2A` |
| Texto de apoio | `--color-text-secondary` | `#5B6270` |
| Fundo da página e dos cartões | `--color-bg`, `--color-bg-surface` | `#FFFFFF` |
| Fundo de seção alternada | `--color-bg-section` | `#F6F7F9` |
| Fundo escuro (rodapé, etiquetas) | `--color-bg-dark` | `#1B1F2A` |
| Lugar da foto, esqueleto | `--color-placeholder` | `#E9ECF1` |
| Borda de cartão | `--color-border` | `#E6E8EC` |
| Borda de campo e de botão | `--color-border-field` | `#D5D9E0` |
| Borda e realce no escuro | `--color-border-dark` | `#2E3340` |
| Texto no escuro | `--color-text-on-dark` | `#FFFFFF` |
| Texto de apoio no escuro | `--color-text-muted-on-dark` | `#C9CED6` |
| WhatsApp / mouse em cima | `--color-whatsapp`, `--color-whatsapp-hover` | `#187A41`, `#12613A` |

Estados têm fundo, texto e, quase sempre, borda: `--color-success-*`, `--color-warning-*`, `--color-danger-*`, `--color-info-*` e `--color-neutral-*`.

Fundo atrás de janelas: tinta `rgba(27, 31, 42, …)` a 0,45 (janela), 0,6 com borrado de 6 px (busca no celular) e 0,92 com borrado de 6 px (fotos).

## 3. Tipografia
- **Poppins** (`--font-title`), peso 600 ou 700: títulos, nome do veículo e preço grande.
- **Inter** (`--font-body`), pesos 400 a 700: todo o resto.

| Papel | Celular | A partir de 768 px |
|---|---|---|
| Título do banner | 24 px | 44 px |
| Título da página / do veículo | 26 px | 34 px |
| Título de seção na página inicial | 24 px | 30 px |
| Preço do veículo | 34 px | 34 px |
| Título de janela | 18 px | 18 px |
| Texto | 16 px | 16 px |
| Botão | 15 px, peso 600 | igual |
| Apoio | 13 a 15 px | igual |
| Etiqueta | 12 px, peso 700 | igual |

`.eyebrow`: traço vermelho de 28 × 2 px e texto de 12 px em caixa alta, acima do título.

## 4. Espaço, forma e profundidade
- Espaços: `--space-1` a `--space-8` = 4, 8, 12, 16, 24, 32, 48, 64 px.
- Conteúdo de até 1200 px (`--container`), com 20 px de margem lateral (`--gutter`).
- Cantos: `--radius` 3 px (botão, campo, etiqueta), `--radius-card` 4 px (cartão, foto, janela), `--radius-pill` (filtro, cor).
- Sombras: `--shadow-card` nos cartões, `--shadow-bar` nas barras fixas de baixo.
- Foco: `--focus-ring`, anel vermelho de 3 px. Onde o anel seria cortado ou sumiria no escuro, contorno de 2 px em `--color-focus`.

## 5. Telas
| Faixa | O que muda |
|---|---|
| até 767 px | Uma coluna, barra de navegação inferior (na página do veículo, a barra de compra), menu ☰, busca por cima de tudo |
| 768 a 1023 px | Categorias no cabeçalho, filtros na lateral, botão flutuante do WhatsApp; a busca continua na lupa |
| 1024 px ou mais | Campo de busca no cabeçalho, com gaveta de resultados |

## 6. Componentes
| Componente | Classe | Arquivo |
|---|---|---|
| Botões | `.btn` + `--primary`, `--outline`, `--whatsapp`, `--link`; tamanhos `--sm`, `--xl`, `--block` | `button.css`, `veiculo.css`, `vitrine.css` |
| Botão de ícone, 48 × 48 | `.icon-btn`; sobre fundo escuro, `.icon-btn--on-dark` | `button.css` |
| Ícones | `.icon` (24), `--sm` 16, `--md` 20, `--lg` 32, `--xl` 48 | `icon.css`, `docs/icones.md` |
| Cartão de veículo | `.vehicle-card` | `vehicle-card.css` |
| Cartão deitado e carrossel | `.spotlight-card`, `.carousel` | `vitrine.css` |
| Etiqueta escura / de desconto | `.vehicle-card__type`, `.gallery__count` / `.badge-off` | `vehicle-card.css`, `veiculo.css`, `common.css` |
| Filtro e cor | `.pill`, `.color-chip` | `sheet.css`, `vitrine.css` |
| Campos | `.field`, `.check` | `form.css` |
| Janela | `<dialog class="sheet">` + `janela.js` | `sheet.css` |
| Busca | `.search-sheet` (celular), `.search-drawer` (desktop) | `site-chrome.css` |
| Galeria do veículo | `.gallery` + `Galeria` | `veiculo.css`, `galeria.js` |
| Trilho de fotos | `.photo-track` + `TrilhoDeFotos` | `fotos.css`, `trilho-de-fotos.js` |
| Fotos em tela cheia | `.photo-viewer` + `VisualizadorDeFotos` | `fotos.css`, `visualizador-de-fotos.js` |
| Esqueleto | `.skeleton` | `skeleton.css` |
| Vazio, erro e aviso | `.state`, `.toast` | `feedback.css` |

### Fotos do veículo
- **Foto principal:** desliza para o lado, uma foto por gesto. Miniatura marcada e contador ("2 de 5") acompanham.
- **Tela cheia:** abre ao tocar ou clicar na foto. A foto aparece inteira e centralizada, sobre fundo escuro.
- **Navegação:** deslizar, botões ‹ › e setas do teclado. Nas pontas, botões e setas dão a volta. No celular os botões ficam embaixo; a partir de 768 px, dos lados.
- **Fechar:** ×, Esc ou toque fora da foto. A página fica na última foto vista.
- Com uma foto só, somem os botões ‹ › e o contador da foto principal. Sem foto cadastrada, o marcador cinza não amplia.

## 7. Movimento
| Situação | Movimento |
|---|---|
| Troca de página | conteúdo aparece em 0,28 s |
| Dados que chegam nos cartões | sobem 4 px e aparecem em 0,3 s, um após o outro |
| Janela | sobe em 0,32 s, desce em 0,24 s |
| Fotos em tela cheia | aparecem e somem em 0,2 s |
| Carregamento | brilho da esquerda para a direita, 1,4 s; o ícone que gira é só para botão em andamento |

## 8. Pontos em que o código ainda foge do sistema
Registrados aqui, sem alteração:
- As cores de fundo das janelas e algumas sombras estão escritas à mão, sem token.
- Vários tamanhos de texto (12, 13, 15, 26, 34 px) não existem na escala `--text-*`.
- Alguns espaços (6, 10, 14, 18, 20 px) ficam fora da escala `--space-*`.
