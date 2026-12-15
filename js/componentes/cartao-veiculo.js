// Cartões de veículo (ofertas, catálogo, "Veja também" e "Mais procurados"), esqueletos e estados vazio/erro.
import { criar, criarFoto, icone } from '../lib/dom.js'
import { formatarPreco } from '../lib/formato.js'
import {
  categoriaDe, enderecoDoVeiculo, estaEmOferta, linhaDeApoio, nomeDoVeiculo, precoFormatado, seloDeDesconto, validadeDaOferta,
} from '../lib/veiculo.js'

/** Cartão em pé: foto com categoria e selo, nome, linha de apoio, preço e "Ver detalhes". */
export function criarCartao(veiculo, posicao = 0, cor = '') {
  const nome = nomeDoVeiculo(veiculo)
  const endereco = enderecoDoVeiculo(veiculo, cor)
  const categoria = categoriaDe(veiculo)
  const emOferta = estaEmOferta(veiculo)

  const cartao = criar('li', { class: 'vehicle-card is-entering' }, [
    criar('a', { class: 'vehicle-card__media', href: endereco, tabindex: '-1', 'aria-hidden': 'true' }, [
      criarFoto(veiculo.capa, { class: 'vehicle-card__img', width: 400, height: 300, loading: 'lazy' }),
      criar('span', { class: 'vehicle-card__type' }, [icone(categoria.icone, 'icon--sm'), categoria.singular]),
      emOferta && criar('span', { class: 'badge-off vehicle-card__off', texto: seloDeDesconto(veiculo) }),
    ]),
    criar('div', { class: 'vehicle-card__body' }, [
      criar('h3', { class: 'vehicle-card__name' }, [criar('a', { href: endereco, texto: nome })]),
      criar('p', { class: 'vehicle-card__version', texto: linhaDeApoio(veiculo) }),
      criar('p', { class: 'vehicle-card__prices' }, [
        criar('strong', { class: 'vehicle-card__price', texto: precoFormatado(veiculo) }),
        emOferta && criar('span', { class: 'price-old', texto: formatarPreco(veiculo.precoCentavos) }),
        emOferta && criar('span', { class: 'price-until', texto: validadeDaOferta(veiculo) }),
      ]),
      criar('a', { class: 'btn btn--primary btn--sm btn--block', href: endereco, 'aria-label': `Ver detalhes de ${nome}`, texto: 'Ver detalhes' }),
    ]),
  ])
  // atraso da entrada em cascata; via CSSOM porque a CSP do site bloqueia o atributo style
  cartao.style.setProperty('--i', String(posicao))
  return cartao
}

/** Cartão deitado de "Mais procurados": só a foto, com nome e preço por cima. Nenhum contador. */
export function criarCartaoDestaque(veiculo) {
  const nome = nomeDoVeiculo(veiculo)
  return criar('li', { class: 'spotlight-card' }, [
    criar('a', { class: 'spotlight-card__link', href: enderecoDoVeiculo(veiculo) }, [
      criarFoto(veiculo.capa, { class: 'spotlight-card__img', width: 480, height: 270, loading: 'lazy' }),
      criar('span', { class: 'spotlight-card__text' }, [
        criar('span', { class: 'spotlight-card__type', texto: categoriaDe(veiculo).singular }),
        criar('strong', { class: 'spotlight-card__name', texto: nome }),
        criar('span', { class: 'spotlight-card__price', texto: precoFormatado(veiculo) }),
      ]),
    ]),
  ])
}

/** Esqueletos com a forma do cartão, enquanto a lista carrega. */
export function criarEsqueletos(quantidade) {
  return Array.from({ length: quantidade }, () => criar('li', { class: 'vehicle-card vehicle-card--skeleton', 'aria-hidden': 'true' }, [
    criar('div', { class: 'skeleton skeleton--media' }),
    criar('div', { class: 'vehicle-card__body' }, [
      criar('div', { class: 'skeleton skeleton--line' }),
      criar('div', { class: 'skeleton skeleton--line skeleton--short' }),
      criar('div', { class: 'skeleton skeleton--price' }),
      criar('div', { class: 'skeleton skeleton--btn' }),
    ]),
  ]))
}

/** Esqueletos dos cartões deitados do carrossel. */
export const criarEsqueletosDestaque = (quantidade) => Array.from({ length: quantidade }, () => criar('li', { class: 'spotlight-card skeleton', 'aria-hidden': 'true' }))

/** Estado vazio ou de erro: ilustração, título, texto e uma ação. */
export function criarEstado({ imagem, titulo, texto, acao }) {
  return criar('li', { class: 'state' }, [
    criar('img', { class: 'state__img', src: `./img/ilustracoes/${imagem}.svg`, alt: '' }),
    criar('p', { class: 'state__title', texto: titulo }),
    criar('p', { class: 'state__text', texto }),
    acao,
  ])
}

/** Estado de erro com o botão "Tentar de novo". */
export function criarEstadoDeErro(erro, tentarDeNovo) {
  const botao = criar('button', { type: 'button', class: 'btn btn--primary', texto: 'Tentar de novo' })
  botao.addEventListener('click', tentarDeNovo)
  return criarEstado({ imagem: 'erro-conexao', titulo: 'Não foi possível carregar os veículos', texto: erro.message, acao: botao })
}
