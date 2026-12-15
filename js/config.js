// Configuração pública do site. Tudo aqui vai para o navegador: nada de segredo.
import { ENDERECO_DA_API } from './ambiente.js'

export const ENDERECO_API = `${ENDERECO_DA_API}/api`

export const ENDERECO_PAINEL = `${ENDERECO_DA_API}/admin/`

/** WhatsApp da loja, só dígitos com DDI e DDD (formato de https://wa.me/). */
export const WHATSAPP_DA_LOJA = '558191805542'

export const TEMPO_LIMITE_DA_API_MS = 10000
