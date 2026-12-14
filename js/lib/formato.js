// Formatação no padrão brasileiro, sempre no fuso da loja.
// A API manda dinheiro em centavos inteiros e datas em ISO 8601 (UTC).

const FUSO_DA_LOJA = 'America/Recife'
const real = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const diaMes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FUSO_DA_LOJA })

/** 1899000 → "R$ 18.990" */
export const formatarPreco = (centavos) => real.format(centavos / 100)

/** 18400 → "18.400 km" */
export const formatarKm = (km) => `${km.toLocaleString('pt-BR')} km`

/** "2026-12-20T02:59:59.000Z" → "19/12" */
export const formatarDiaMes = (iso) => diaMes.format(new Date(iso))

/** "R$ 5.000" ou "5000" → 500000 centavos (0 quando vazio ou inválido). */
export function lerValorEmCentavos(texto) {
  const numero = Number(String(texto).replace(/\D/g, ''))
  return Number.isFinite(numero) ? numero * 100 : 0
}
