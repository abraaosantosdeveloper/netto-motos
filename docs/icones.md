# Ícones e logo — padrão do projeto

Todo SVG de interface segue o mesmo padrão do logo: **um `<symbol>` com `id` dentro de um arquivo**, usado com `<use>`, com a cor vinda de **`currentColor`**.

| Arquivo | Conteúdo | Uso |
|---|---|---|
| `img/logo.svg` | `<symbol id="logo">` | `<svg class="logo"><use href="./img/logo.svg#logo"/></svg>` |
| `img/sprite.svg` | todos os ícones, `<symbol id="i-NOME">` | `<svg class="icon"><use href="./img/sprite.svg#i-NOME"/></svg>` |

- Tamanho e cor ficam no CSS (`css/components/icon.css`): `.icon` (24 px), `.icon--sm` 16, `--md` 20, `--lg` 32, `--xl` 48. A cor é a do texto (`color`).
- Ícone decorativo leva `aria-hidden="true"`; botão só com ícone leva `aria-label`.
- Não usar o SVG em `<img>` nem em `background`: aí o `currentColor` não funciona.
- Abrir pelo servidor local (Live Server): por `file://` o navegador bloqueia o `<use>` externo.
- Prévia com busca: `docs/icones.html`. Nomes e descrições: `docs/icones.json`.

## Padrão de código (obrigatório em todo SVG)

```html
<symbol id="i-nome" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="…"/>
</symbol>
```

1. **Um `<symbol>` por ícone**, sempre com os mesmos 7 atributos, nesta ordem: `id`, `viewBox`, `fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`.
2. Dois tipos, definidos no `<symbol>`:
   - **contorno**: `fill="none" stroke="currentColor" stroke-width="2"` (ou o traço do desenho, ex.: 1,5);
   - **sólido**: `fill="currentColor" stroke="none" stroke-width="0"` (ex.: `i-tire`, `i-battery`, o logo).
3. **Dentro, só `<path d>`.** Nada de `<circle>`, `<rect>`, `<g>`, `width`, `height`, `xmlns`, `style`, `class`, `fill-rule` ou cor fixa. Partes com a mesma pintura ficam juntas num único `<path>`.
4. Exceção permitida: um segundo `<path>` com pintura diferente da do symbol (`fill="currentColor" stroke="none"`, e `opacity` quando for preenchimento suave, como no `i-helmet`). Ele vem antes do traço, para ficar por baixo.
5. Cores sempre `currentColor`. Ícone desenhado em outra grade mantém as coordenadas originais e ganha um `viewBox` com folga, para ficar na mesma proporção dos de 24 × 24: `i-whatsapp` (16 × 16) usa `-2 -2 20 20`; `i-store` (18 × 16) usa `-3 -4 24 24`; `i-oil` e `i-compatible` usam a própria grade. O tamanho final é do CSS.
6. Comentários dentro do SVG não podem ter tags (nada de `<svg>`, `<use>`…): o Live Server injeta um script antes do primeiro fechamento de `svg` que encontrar, e uma tag dentro de comentário quebra o arquivo inteiro.
7. Ordem alfabética por `id` no `img/sprite.svg`, nome em inglês, descrição em português em `docs/icones.json`.

## Como adicionar um ícone

Mande o SVG (de qualquer editor) e ele é convertido para o padrão acima: cores fixas viram `currentColor`, formas viram `<path>`, `width`/`height`/`xmlns` saem e os atributos de pintura sobem para o `<symbol>`.

## Ícones de categoria

Desenhados para a loja (26/11/2026): `i-helmet` (Capacetes), `i-tire` (Pneus), `i-oil` (Óleos), `i-brake` (Freios), `i-transmission` (Transmissão) e `i-battery` (Elétrica). Novas categorias entram quando o cliente definir o mix de produtos.

## Ícones de tipo de moto

`i-electric` (Elétrica) e `i-combustion` (A combustão), enviados em 27/11/2026. Usados no hero, nos cards de tipo e nas etiquetas dos cards de moto.

`i-car` (Carro, tipo de veículo), enviado em 06/12/2026 para a vitrine de seminovos (protótipo 3), que também vende carros. Sólido, três formas unidas num único `<path>`. Usado na etiqueta "Carro" dos cards e no botão "Ver carros".

## Ícones das categorias de moto

Enviados em 27/11/2026: `i-motorcycle-electric` (Motos elétricas), `i-scooter-electric` (Scooters elétricas), `i-bike-electric` (Bicicletas elétricas), `i-street` (Street), `i-trail` (Trail), `i-scooter` (Scooters), `i-motorcycle-combustion` (Moto a combustão) e `i-sport` (Esportiva). Os desenhos em grades menores (20 × 18, 20 × 16, 14 × 10, 22 × 20) ficaram centralizados com folga num `viewBox` quadrado, para terem o mesmo tamanho visual dos ícones de 24 × 24.

## Painel administrativo

`i-admin-panel` (Painel administrativo), do canvas "Minha conta — administrador" (27/11/2026). Usado no botão do cabeçalho (tablet e desktop), que só administradores veem.
