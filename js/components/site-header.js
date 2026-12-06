// Cabeçalho da loja, igual em todas as páginas: busca (leva para o estoque), modal de busca
// no celular e links do WhatsApp. Não há conta de cliente. Cada página chama initSiteHeader().
import { initSearchDialog } from './search-dialog.js';
import { initWhatsAppLinks } from './whatsapp-link.js';

export function initSiteHeader() {
  initSearchDialog();
  initWhatsAppLinks();
}
