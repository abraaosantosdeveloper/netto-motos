// Partes iguais em todas as páginas: busca (componentes/busca.js), menu (☰), escolha da unidade do WhatsApp e link do painel.
// Os números das unidades moram só em js/config.js. As janelas seguem PADROES_DE_INTERFACE §3:
// no menu, "Falar no WhatsApp" troca o conteúdo da mesma janela (nunca janela sobre janela).
import { ENDERECO_PAINEL, UNIDADES } from '../config.js'
import { criar, icone, porId, urlDoWhatsapp } from '../lib/dom.js'
import { formatarTelefone } from '../lib/formato.js'
import { prepararBusca } from './busca.js'
import { abrirJanela, fecharJanela, prepararJanela } from './janela.js'

const LINKS_DO_MENU = [
  { texto: 'Início', href: './' },
  { texto: 'Motos novas', href: './catalogo.html?categoria=moto' },
  { texto: 'Motos usadas', href: './catalogo.html?categoria=moto_usada' },
  { texto: 'Bikes elétricas', href: './catalogo.html?categoria=bike_eletrica' },
  { texto: 'Carros usados', href: './catalogo.html?categoria=carro' },
]

/** Só as unidades com número preenchido no config. */
const unidadesAtivas = () => UNIDADES.filter((unidade) => unidade.whatsapp)

/** https://wa.me/<número>, com a mensagem pronta quando houver. */
export const linkDoWhatsapp = (numero, mensagem) => mensagem ? `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}` : `https://wa.me/${numero}`

/** Um link por unidade, no formato que a API também devolve: [{ unidade, link }]. */
export const linksDasUnidades = (mensagem) => unidadesAtivas().map((unidade) => ({ unidade: unidade.id, link: linkDoWhatsapp(unidade.whatsapp, mensagem) }))

/**
 * Lista "[pin] Cabo de Sto. Agostinho / (81) 98909-3979", uma linha por unidade.
 * @param {{ unidade: string, link: string }[]} links  links prontos (da API ou de linksDasUnidades)
 * @param {() => void} [aoEscolher]  roda ao tocar numa unidade (por exemplo, fechar a janela)
 */
export function criarListaDeUnidades(links, aoEscolher) {
  const itens = unidadesAtivas().map((unidade) => {
    const link = links.find((item) => item.unidade === unidade.id)
    if (!link) return null
    const opcao = criar('a', { class: 'unit-option', href: urlDoWhatsapp(link.link), target: '_blank', rel: 'noopener noreferrer' }, [
      icone('i-map-pin', 'unit-option__pin'),
      criar('span', { class: 'unit-option__text' }, [
        criar('span', { class: 'unit-option__name', texto: unidade.nome }),
        criar('span', { class: 'unit-option__phone', texto: formatarTelefone(unidade.whatsapp) }),
        criar('span', { class: 'sr-only', texto: ' (WhatsApp, abre em nova aba)' }),
      ]),
    ])
    if (aoEscolher) opcao.addEventListener('click', aoEscolher)
    return criar('li', {}, [opcao])
  })
  return criar('ul', { class: 'unit-list', role: 'list' }, itens)
}

// ---------- Janela "Escolha a unidade" (botões de WhatsApp fora do menu) ----------

function criarJanelaDeUnidades() {
  return criar('dialog', { class: 'sheet', id: 'janela-unidades', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'unidades-titulo' }, [
    criar('div', { class: 'sheet__inner' }, [
      criar('div', { class: 'sheet__head' }, [
        criar('h2', { class: 'sheet__title', id: 'unidades-titulo', texto: 'Escolha a unidade' }),
        criar('button', { type: 'button', class: 'icon-btn', 'data-fechar': true, 'aria-label': 'Fechar' }, [icone('i-close')]),
      ]),
      criar('div', { id: 'unidades-lista' }),
    ]),
  ])
}

/** Abre a escolha de unidade com os links prontos (com ou sem mensagem). */
export function abrirEscolhaDeUnidade(links = linksDasUnidades()) {
  const janela = porId('janela-unidades')
  porId('unidades-lista').replaceChildren(criarListaDeUnidades(links, () => fecharJanela(janela)))
  abrirJanela(janela)
}

// ---------- Menu (☰) ----------

function criarJanelaDoMenu() {
  const paginaAtual = location.pathname.split('/').pop() + location.search
  const links = LINKS_DO_MENU.map(({ texto, href }) => criar('a', {
    class: 'menu-link',
    href,
    'aria-current': href.replace('./', '') === paginaAtual ? 'page' : null,
    texto,
  }))

  return criar('dialog', { class: 'sheet', id: 'janela-menu', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'menu-titulo' }, [
    criar('div', { class: 'sheet__inner' }, [
      criar('div', { class: 'sheet__head' }, [
        criar('button', { type: 'button', class: 'icon-btn', id: 'menu-voltar', 'aria-label': 'Voltar ao menu', hidden: true }, [icone('i-arrow-left')]),
        criar('h2', { class: 'sheet__title', id: 'menu-titulo', texto: 'Menu' }),
        criar('button', { type: 'button', class: 'icon-btn', 'data-fechar': true, 'aria-label': 'Fechar menu' }, [icone('i-close')]),
      ]),
      criar('div', { class: 'menu-panel', id: 'menu-principal' }, [
        criar('nav', { class: 'menu-list', 'aria-label': 'Páginas' }, links),
        criar('button', { type: 'button', class: 'btn btn--whatsapp btn--block', id: 'menu-whatsapp' }, [icone('i-whatsapp', 'icon--md'), 'Falar no WhatsApp']),
      ]),
      criar('div', { id: 'menu-unidades', hidden: true }),
    ]),
  ])
}

function mostrarEtapaDoMenu(etapa) {
  const unidades = etapa === 'unidades'
  porId('menu-principal').hidden = unidades
  porId('menu-unidades').hidden = !unidades
  porId('menu-voltar').hidden = !unidades
  porId('menu-titulo').textContent = unidades ? 'Escolha a unidade' : 'Menu'
}

function prepararMenu() {
  const janela = criarJanelaDoMenu()
  document.body.append(janela)
  prepararJanela(janela)

  porId('menu-unidades').append(criarListaDeUnidades(linksDasUnidades(), () => fecharJanela(janela)))
  porId('menu-whatsapp').addEventListener('click', () => mostrarEtapaDoMenu('unidades'))
  porId('menu-voltar').addEventListener('click', () => mostrarEtapaDoMenu('menu'))

  const botao = porId('abrir-menu')
  botao?.addEventListener('click', () => {
    mostrarEtapaDoMenu('menu')
    abrirJanela(janela)
    botao.setAttribute('aria-expanded', 'true')
  })
  janela.addEventListener('close', () => botao?.setAttribute('aria-expanded', 'false'))
}

export function prepararCabecalho() {
  prepararMenu()
  prepararBusca()
  const janelaDeUnidades = criarJanelaDeUnidades()
  document.body.append(janelaDeUnidades)
  prepararJanela(janelaDeUnidades)

  // Sem JavaScript, o link abre a unidade do Cabo; com ele, o visitante escolhe a unidade antes
  const [primeira] = unidadesAtivas()
  document.querySelectorAll('a[data-whatsapp]').forEach((link) => {
    link.href = linkDoWhatsapp(primeira.whatsapp)
    link.setAttribute('aria-haspopup', 'dialog')
    link.addEventListener('click', (evento) => {
      evento.preventDefault()
      abrirEscolhaDeUnidade()
    })
  })
  document.querySelectorAll('a[data-painel]').forEach((link) => { link.href = ENDERECO_PAINEL })
}
