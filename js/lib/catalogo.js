// Listas fixas do catálogo: categorias, marcas, faixas de preço e rótulos da ficha técnica.
// A API manda só as chaves (categoria 'bike_eletrica', marca 'shineray'); os nomes que o site mostra ficam aqui.

// usado: true mostra a quilometragem (no cartão e na ficha) e marca o anúncio como seminovo no SEO
export const CATEGORIAS = {
  moto: { nome: 'Motos novas', singular: 'Moto nova', icone: 'i-motorcycle', usado: false },
  moto_usada: { nome: 'Motos usadas', singular: 'Moto usada', icone: 'i-motorcycle', usado: true },
  bike_eletrica: { nome: 'Bikes elétricas', singular: 'Bike elétrica', icone: 'i-bike-electric', usado: false },
  carro: { nome: 'Carros usados', singular: 'Carro usado', icone: 'i-car', usado: true },
}

export const MARCAS = {
  shineray: 'Shineray',
  honda: 'Honda',
  yamaha: 'Yamaha',
  bajaj: 'Bajaj',
  avelloz: 'Avelloz',
  chevrolet: 'Chevrolet',
  volkswagen: 'Volkswagen',
  fiat: 'Fiat',
  ford: 'Ford',
  renault: 'Renault',
  toyota: 'Toyota',
  hyundai: 'Hyundai',
  jeep: 'Jeep',
  peugeot: 'Peugeot',
  nissan: 'Nissan',
}

/**
 * Grupos de marcas do filtro do catálogo, na ordem em que aparecem (nada de Ford em motos).
 * Motos novas e usadas dividem as marcas e aparecem num grupo só; novas ou usadas se escolhe na categoria.
 * Bikes elétricas não têm filtro de marca na 1ª versão. O painel tem a própria lista para o cadastro.
 */
export const GRUPOS_DE_MARCAS = [
  { nome: 'Motos novas e usadas', categorias: ['moto', 'moto_usada'], marcas: ['shineray', 'honda', 'yamaha', 'bajaj', 'avelloz'] },
  { nome: 'Carros usados', categorias: ['carro'], marcas: ['chevrolet', 'volkswagen', 'fiat', 'ford', 'renault', 'toyota', 'hyundai', 'jeep', 'peugeot', 'nissan', 'honda'] },
]

/** Marcas de cada categoria, tiradas dos grupos acima (categoria fora de grupo fica sem marcas). */
export const MARCAS_POR_CATEGORIA = Object.fromEntries(Object.keys(CATEGORIAS).map((categoria) => [
  categoria,
  GRUPOS_DE_MARCAS.find(({ categorias }) => categorias.includes(categoria))?.marcas ?? [],
]))

/** Arquivo do logo de cada marca em img/marcas/ (256 × 256, fundo transparente). Sem logo, a tela mostra as iniciais. */
export const LOGOS_DAS_MARCAS = {
  shineray: 'shineray.png',
  honda: 'honda.svg',
  yamaha: 'yamaha.png',
  bajaj: 'bajaj.png',
  avelloz: 'avelloz.png',
  chevrolet: 'chevrolet.png',
  volkswagen: 'volkswagen.png',
  fiat: 'fiat.png',
  ford: 'ford.png',
  renault: 'renault.png',
  toyota: 'toyota.png',
  hyundai: 'hyundai.png',
  jeep: 'jeep.png',
  peugeot: 'peugeot.png',
  nissan: 'nissan.png',
}

/** Quantas marcas cada categoria mostra no filtro antes do "Ver todas". */
export const MARCAS_NO_FILTRO = 5

/** Faixas do filtro de preço, em centavos (a API compara com o preço atual, promocional quando vigente). */
export const FAIXAS_DE_PRECO = {
  'ate-20-mil': { nome: 'Até R$ 20 mil', precoMaximo: 2000000 },
  '20-a-50-mil': { nome: 'R$ 20 a 50 mil', precoMinimo: 2000001, precoMaximo: 5000000 },
  '50-a-100-mil': { nome: 'R$ 50 a 100 mil', precoMinimo: 5000001, precoMaximo: 10000000 },
  'acima-de-100-mil': { nome: 'Acima de R$ 100 mil', precoMinimo: 10000001 },
}

const COMBUSTIVEIS = { gasolina: 'Gasolina', flex: 'Flex', etanol: 'Etanol', diesel: 'Diesel', hibrido: 'Híbrido', eletrico: 'Elétrico' }
const PARTIDAS = { eletrica: 'Elétrica', pedal: 'Pedal', eletrica_e_pedal: 'Elétrica e pedal' }
const CAMBIOS = { manual: 'Manual', automatico: 'Automático' }
const TIPOS_DE_BATERIA = { litio: 'Lítio', litio_ferro_fosfato: 'Lítio ferro-fosfato (LiFePO4)', chumbo_acido: 'Chumbo-ácido', grafeno: 'Grafeno', niquel: 'Níquel (NiMH)', outro: 'Outro' }
// 1500 → "1.500", 0.5 → "0,5"
const numero = (valor) => Number(valor).toLocaleString('pt-BR')

const FICHA_DA_MOTO = [
  { campo: 'cilindradaCc', rotulo: 'Cilindrada', formatar: (valor) => `${valor} cc` },
  { campo: 'potenciaCv', rotulo: 'Potência', formatar: (valor) => `${valor} cv` },
  { campo: 'combustivel', rotulo: 'Combustível', formatar: (valor) => COMBUSTIVEIS[valor] },
  { campo: 'partida', rotulo: 'Partida', formatar: (valor) => PARTIDAS[valor] },
  { campo: 'tanqueLitros', rotulo: 'Tanque', formatar: (valor) => `${valor} litros` },
]

/** Campos da ficha técnica de cada categoria, na ordem em que aparecem na página do veículo (moto nova e usada têm a mesma). */
export const FICHA_TECNICA = {
  moto: FICHA_DA_MOTO,
  moto_usada: FICHA_DA_MOTO,
  bike_eletrica: [
    { campo: 'potenciaW', rotulo: 'Motor', formatar: (valor) => `${numero(valor)} W` },
    { campo: 'tipoBateria', rotulo: 'Tipo de bateria', formatar: (valor) => TIPOS_DE_BATERIA[valor] },
    { campo: 'bateriaV', rotulo: 'Bateria', formatar: (valor) => `${numero(valor)} V` },
    { campo: 'bateriaAh', rotulo: 'Capacidade da bateria', formatar: (valor) => `${numero(valor)} Ah` },
    { campo: 'autonomiaKm', rotulo: 'Autonomia (manual)', formatar: (valor) => `até ${numero(valor)} km` },
    { campo: 'autonomiaTestadaKm', rotulo: 'Autonomia testada', formatar: (valor) => `${numero(valor)} km` },
    { campo: 'velocidadeMaxKmh', rotulo: 'Velocidade máxima', formatar: (valor) => `${numero(valor)} km/h` },
    { campo: 'recargaHoras', rotulo: 'Recarga', formatar: (valor) => `${numero(valor)} horas` },
  ],
  carro: [
    { campo: 'motor', rotulo: 'Motor', formatar: (valor) => valor },
    { campo: 'cambio', rotulo: 'Câmbio', formatar: (valor) => CAMBIOS[valor] },
    { campo: 'combustivel', rotulo: 'Combustível', formatar: (valor) => COMBUSTIVEIS[valor] },
    { campo: 'portas', rotulo: 'Portas', formatar: (valor) => `${valor} portas` },
    { campo: 'finalPlaca', rotulo: 'Final da placa', formatar: (valor) => valor },
  ],
}
