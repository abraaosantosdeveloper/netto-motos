// Leitura da vitrine pública da API (GUIA §5). Páginas não chamam fetch diretamente.
// Rotas públicas não usam cookie. Erros chegam como { mensagem } em português.
import { ENDERECO_API, TEMPO_LIMITE_DA_API_MS } from '../config.js'

const MENSAGEM_SEM_CONEXAO = 'Não foi possível falar com a loja. Verifique sua conexão e tente de novo.'
const MENSAGEM_PADRAO = 'Algo deu errado. Tente de novo em instantes.'

/** Erro com o status HTTP (0 = sem conexão) e a mensagem que a tela pode mostrar. */
export class ErroDaApi extends Error {
  constructor(status, mensagem) {
    super(mensagem)
    this.name = 'ErroDaApi'
    this.status = status
  }
}

async function pedir(caminho, metodo = 'GET') {
  let resposta
  try {
    resposta = await fetch(ENDERECO_API + caminho, {
      method: metodo,
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TEMPO_LIMITE_DA_API_MS),
    })
  } catch {
    throw new ErroDaApi(0, MENSAGEM_SEM_CONEXAO)
  }

  const corpo = resposta.status === 204 ? null : await resposta.json().catch(() => ({}))
  if (!resposta.ok) throw new ErroDaApi(resposta.status, corpo?.mensagem ?? MENSAGEM_PADRAO)
  return corpo
}

/** { ofertas, maisProcurados, novidades } */
export const buscarInicio = () => pedir('/inicio')

/** { itens, total, pagina, porPagina }. Filtros vazios não vão para a URL. */
export function buscarVeiculos(filtros) {
  const parametros = new URLSearchParams()
  for (const [nome, valor] of Object.entries(filtros)) {
    if (valor !== undefined && valor !== null && valor !== '') parametros.set(nome, String(valor))
  }
  return pedir(`/veiculos?${parametros}`)
}

/** [{ nome, hex }] das cores com estoque, para o filtro de cor do catálogo. */
export const buscarCores = (categoria) => pedir(categoria ? `/cores?categoria=${encodeURIComponent(categoria)}` : '/cores')

export const buscarVeiculo = (slug) => pedir(`/veiculos/${encodeURIComponent(slug)}`)

/** Conta 1 acesso para "Mais procurados". Falhar aqui não pode atrapalhar a página. */
export const registrarAcesso = (slug) => pedir(`/veiculos/${encodeURIComponent(slug)}/acesso`, 'POST').catch(() => null)
