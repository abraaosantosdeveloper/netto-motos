// Links para o WhatsApp da loja. O número mora só em js/config.js.
import { WHATSAPP_NUMBER } from '../config.js';

/** https://wa.me/<número>, com a mensagem pronta quando houver. */
export function whatsappUrl(text) {
  const base = `https://wa.me/${WHATSAPP_NUMBER}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

/** "5581900000000" → "(81) 9 0000-0000" */
export function whatsappDisplay() {
  const d = WHATSAPP_NUMBER.replace(/^55/, '');
  return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;
}

/** Aponta todo [data-whatsapp] da página para o número da config. */
export function initWhatsAppLinks(root = document) {
  root.querySelectorAll('a[data-whatsapp]').forEach((a) => { a.href = whatsappUrl(); });
}
