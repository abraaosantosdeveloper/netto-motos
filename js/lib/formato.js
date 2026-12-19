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

/** Só os dígitos: "123.456.789-09" → "12345678909" */
export const soDigitos = (texto) => String(texto).replace(/\D/g, '')

/** CPF com os dois dígitos verificadores certos (cálculo da Receita Federal). Recusa 000.000.000-00 e parecidos. */
export function cpfValido(texto) {
  const cpf = soDigitos(texto)
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false
  const digitoVerificador = (quantos) => {
    const soma = [...cpf.slice(0, quantos)].reduce((total, numero, posicao) => total + Number(numero) * (quantos + 1 - posicao), 0)
    const resto = (soma * 10) % 11
    return resto === 10 ? 0 : resto
  }
  return digitoVerificador(9) === Number(cpf[9]) && digitoVerificador(10) === Number(cpf[10])
}

/** "12345678909" → "123.456.789-09" */
export const formatarCpf = (texto) => soDigitos(texto).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')

/** Celular com DDD: 11 dígitos, com o 9 depois do DDD. */
export const celularValido = (texto) => /^\d{2}9\d{8}$/.test(soDigitos(texto))

/** "81991805542" → "(81) 99180-5542" */
export const formatarCelular = (texto) => soDigitos(texto).replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3')

/** WhatsApp só com dígitos (DDI 55 + DDD) → "(81) 9180-5542" ou, com o 9º dígito, "(81) 99180-5542" */
export const formatarTelefone = (digitos) => soDigitos(digitos).replace(/^55(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3')
