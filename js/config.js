// Configuração pública do site. Tudo aqui vai para o navegador: nada de segredo.

const EM_DESENVOLVIMENTO = ['localhost', '127.0.0.1'].includes(location.hostname)

export const ENDERECO_API = EM_DESENVOLVIMENTO ? 'http://localhost:3000/api' : 'https://netto-motos-api-git-master-abraao-santos-projects.vercel.app/api'

/** Endereço público do site, usado no link canônico e nos dados estruturados (SEO). */
export const ENDERECO_DO_SITE = 'https://nettomotos.com.br'

export const ENDERECO_PAINEL = EM_DESENVOLVIMENTO ? 'http://localhost:3000/admin/' : 'https://netto-motos-api-git-master-abraao-santos-projects.vercel.app/admin/'

/** WhatsApp da loja, só dígitos com DDI e DDD (formato de https://wa.me/). */
export const WHATSAPP_DA_LOJA = '558191805542'

export const TEMPO_LIMITE_DA_API_MS = 10000
