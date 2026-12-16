// Metadados que dependem do conteúdo da API (Google Search Central, "Noções básicas de SEO para JavaScript"):
// o Google executa o JS e lê título, descrição, link canônico e JSON-LD criados aqui.
// Canônico: o HTML de catálogo e veículo não traz <link rel="canonical"> fixo, para não haver dois valores diferentes.
import { ENDERECO_DO_SITE } from '../config.js'

/** <meta name|property="..."> do <head>, criada se ainda não existir. */
function metaDoCabecalho(atributo, nome) {
  const existente = document.head.querySelector(`meta[${atributo}="${nome}"]`)
  if (existente) return existente
  const meta = document.createElement('meta')
  meta.setAttribute(atributo, nome)
  document.head.append(meta)
  return meta
}

/** Título da aba e do compartilhamento. */
export function definirTitulo(titulo) {
  document.title = titulo
  metaDoCabecalho('property', 'og:title').content = titulo
}

/** Descrição do resultado de busca (até ~155 caracteres aparecem inteiros). */
export function definirDescricao(descricao) {
  metaDoCabecalho('name', 'description').content = descricao
  metaDoCabecalho('property', 'og:description').content = descricao
}

/** Link canônico: caminho do site + só os parâmetros que mudam o conteúdo. Ex.: ('veiculo.html', { slug: 'jet-125' }). */
export function definirCanonico(caminho, parametros = {}) {
  const busca = new URLSearchParams(Object.entries(parametros).filter(([, valor]) => valor))
  const endereco = `${ENDERECO_DO_SITE}/${caminho}${busca.size ? `?${busca}` : ''}`
  const link = document.head.querySelector('link[rel="canonical"]') ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'canonical' }))
  link.href = endereco
  metaDoCabecalho('property', 'og:url').content = endereco
  return endereco
}

/** Página sem conteúdo (veículo que não existe mais): fora do índice, como pede o Google para "soft 404" em JS. */
export function naoIndexar() {
  metaDoCabecalho('name', 'robots').content = 'noindex'
}

/** JSON-LD (schema.org). Vai por textContent: dado da API nunca vira HTML. */
export function definirDadosEstruturados(dados) {
  const script = document.head.querySelector('script[data-seo]') ?? document.head.appendChild(Object.assign(document.createElement('script'), { type: 'application/ld+json' }))
  script.dataset.seo = ''
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', ...dados })
}

/** Endereço absoluto de uma página do site, para o JSON-LD. */
export const enderecoNoSite = (caminho) => `${ENDERECO_DO_SITE}/${caminho}`
