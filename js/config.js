// Configuração pública do site. Tudo aqui vai para o navegador: nada de segredo.

const EM_DESENVOLVIMENTO = ['localhost', '127.0.0.1'].includes(location.hostname)

export const ENDERECO_API = EM_DESENVOLVIMENTO ? 'http://localhost:3000/api' : 'https://netto-motos-api.vercel.app/api'

/** Endereço público do site, usado no link canônico e nos dados estruturados (SEO). */
export const ENDERECO_DO_SITE = 'https://nettomotos.com.br'

export const ENDERECO_PAINEL = EM_DESENVOLVIMENTO ? 'http://localhost:3000/admin/' : 'https://administracao.nettomotos.com.br/admin/'

/**
 * Unidades da loja. O visitante escolhe com qual falar antes de abrir o WhatsApp.
 * whatsapp: só dígitos com DDI e DDD (formato de https://wa.me/). Os mesmos números ficam nas
 * variáveis WHATSAPP_CABO e WHATSAPP_PONTE_DOS_CARVALHOS da API, que monta os links da página do veículo.
 */
export const UNIDADES = [
  { id: 'cabo', nome: 'Cabo de Sto. Agostinho', whatsapp: '5581989093979' },
  { id: 'ponte-dos-carvalhos', nome: 'Pte. dos Carvalhos', whatsapp: '5581991805442' },
]

export const TEMPO_LIMITE_DA_API_MS = 10000
