// Partes iguais em todas as páginas: links do WhatsApp e do painel. O número mora só em js/config.js.
import { ENDERECO_PAINEL, WHATSAPP_DA_LOJA } from '../config.js'

/** https://wa.me/<número>, com a mensagem pronta quando houver. */
export const linkDoWhatsapp = (mensagem) => mensagem ? `https://wa.me/${WHATSAPP_DA_LOJA}?text=${encodeURIComponent(mensagem)}` : `https://wa.me/${WHATSAPP_DA_LOJA}`

export function prepararCabecalho() {
  document.querySelectorAll('a[data-whatsapp]').forEach((link) => { link.href = linkDoWhatsapp() })
  document.querySelectorAll('a[data-painel]').forEach((link) => { link.href = ENDERECO_PAINEL })
}
