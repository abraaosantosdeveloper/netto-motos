// Textos de um veículo, iguais em todas as telas da vitrine.
import { CATEGORIAS, FICHA_TECNICA, MARCAS } from './catalogo.js'
import { formatarDiaMes, formatarKm, formatarPreco } from './formato.js'

/** A API já manda precoPromocionalCentavos = null quando a promoção venceu. */
export const estaEmOferta = (veiculo) => veiculo.precoPromocionalCentavos !== null

export const precoAtual = (veiculo) => veiculo.precoPromocionalCentavos ?? veiculo.precoCentavos

/** Marca fora da lista (bike elétrica) aparece como a loja digitou; sem marca, null. */
export const nomeDaMarca = (slug) => MARCAS[slug] ?? slug

/** "Shineray Jet 125 SS" (sem marca, só modelo e versão) */
export const nomeDoVeiculo = (veiculo) => [nomeDaMarca(veiculo.marca), veiculo.modelo, veiculo.versao].filter(Boolean).join(' ')

/** Usado (moto ou carro) tem quilometragem; novo sai com 0 km e não a mostra. */
export const ehUsado = (veiculo) => CATEGORIAS[veiculo.categoria].usado

/** Bike elétrica não tem financiamento: a página dela não mostra "Simular financiamento". */
export const temFinanciamento = (veiculo) => veiculo.categoria !== 'bike_eletrica'

/** Moto usada diz se é seminova ou usada (vem da API; anúncio antigo pode não ter). */
const CONDICOES = { seminova: 'Seminova', usada: 'Usada' }
export const condicaoDe = (veiculo) => CONDICOES[veiculo.condicao] ?? ''

/** Usado mostra ano e km (moto usada também a condição); moto e bike novas, só o ano. */
export const linhaDeApoio = (veiculo) => ehUsado(veiculo) ? [veiculo.ano, condicaoDe(veiculo), formatarKm(veiculo.km)].filter(Boolean).join(' · ') : String(veiculo.ano)

/** "-12%" */
export function seloDeDesconto(veiculo) {
  const desconto = 1 - veiculo.precoPromocionalCentavos / veiculo.precoCentavos
  return `-${Math.round(desconto * 100)}%`
}

/** "Oferta até 19/12" */
export const validadeDaOferta = (veiculo) => `Oferta até ${formatarDiaMes(veiculo.promocaoAte)}`

export const precoFormatado = (veiculo) => formatarPreco(precoAtual(veiculo))

export const categoriaDe = (veiculo) => CATEGORIAS[veiculo.categoria]

/** Com a cor do filtro do catálogo, a página do veículo já abre nela. */
export const enderecoDoVeiculo = (veiculo, cor = '') => `./veiculo.html?${new URLSearchParams(cor ? { slug: veiculo.slug, cor } : { slug: veiculo.slug })}`

// Na ficha, vazio e 0 são "não informado" (ex.: o lojista não sabe os watts ou volts de uma bike elétrica) e não aparecem
const foiInformado = (valor) => valor !== undefined && valor !== null && valor !== '' && valor !== 0

/** Linhas [rótulo, valor] da ficha técnica, sem os campos não informados (vazios ou 0). */
export function linhasDaFicha(veiculo) {
  const ficha = veiculo.fichaTecnica ?? {}
  const linhasBase = [['Modelo', veiculo.modelo], ['Ano', String(veiculo.ano)]]
  // bike elétrica pode não ter a marca informada
  if (veiculo.marca) linhasBase.unshift(['Marca', nomeDaMarca(veiculo.marca)])
  // moto e bike novas não mostram "0 km" na ficha
  if (condicaoDe(veiculo)) linhasBase.push(['Condição', condicaoDe(veiculo)])
  if (ehUsado(veiculo)) linhasBase.push(['Quilometragem', formatarKm(veiculo.km)])
  const linhasDaCategoria = FICHA_TECNICA[veiculo.categoria]
    .filter(({ campo }) => foiInformado(ficha[campo]))
    .map(({ campo, rotulo, formatar }) => [rotulo, formatar(ficha[campo])])
  return [...linhasBase, ...linhasDaCategoria]
}
