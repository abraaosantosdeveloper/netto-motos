// Textos e rótulos de um veículo, iguais em todas as telas (vitrine e painel).
import { formatBRL, formatDayMonth } from './format.js';

export const KIND = {
  moto: { label: 'Moto', icon: 'i-motorcycle', plural: 'Motos' },
  carro: { label: 'Carro', icon: 'i-car', plural: 'Carros' },
};

/** Preço que vale hoje: o da promoção, quando houver. */
export const salePriceCents = (v) => v.promo?.priceCents ?? v.priceCents;

/** "20/12" a partir de "2026-12-20" */
export function dayMonthOf(isoDay) {
  const [y, m, d] = isoDay.split('-');
  return `${d}/${m}`;
}

/** "-6%" */
export const promoOff = (v) => (v.promo ? `-${v.promo.discountPercent}%` : '');

/** "Oferta até 20/12" */
export const promoUntil = (v) => (v.promo ? `Oferta até ${dayMonthOf(v.promo.endsAt)}` : '');

/** "2022" (ano do modelo) */
export const yearLabel = (v) => String(v.yearModel);

/** "2022/2022" */
export const yearRange = (v) => `${v.yearManufacture}/${v.yearModel}`;

/** "18.400 km" */
export const kmLabel = (v) => `${v.km.toLocaleString('pt-BR')} km`;

/** "2022 · 18.400 km" */
export const subLine = (v) => `${yearLabel(v)} · ${kmLabel(v)}`;

/** Chips do cartão: ano, km, combustível */
export const cardChips = (v) => [yearLabel(v), kmLabel(v), v.fuel];

export const eyebrowOf = (v) => (v.kind === 'carro' ? 'Carro seminovo' : v.powertrain === 'eletrica' ? 'Moto elétrica' : 'Moto seminova');

/** As três caixas de destaque da página do veículo. */
export function keyFacts(v) {
  const a = v.attrs ?? {};
  const third = {
    combustao: ['Motor', `${a.displacementCc} cc`],
    eletrica: ['Bateria', `${a.batteryV} V`],
    carro: ['Câmbio', a.gearbox],
  }[v.powertrain];
  return [['Ano', yearLabel(v)], ['Km', kmLabel(v)], third];
}

/** Ficha técnica: muda conforme o tipo (carro, moto a combustão ou elétrica). */
export function specRows(v) {
  const a = v.attrs ?? {};
  const base = [['Marca', v.brand], ['Modelo', v.model], ['Ano/modelo', yearRange(v)], ['Quilometragem', kmLabel(v)]];
  const byType = {
    combustao: [['Cilindrada', `${a.displacementCc} cc`], ['Combustível', v.fuel], ['Câmbio', a.gearbox], ['Partida', a.starter]],
    eletrica: [['Motor', `${a.motorW} W`], ['Bateria', `${a.batteryV} V · lítio`], ['Velocidade máxima', `${a.topSpeedKmh} km/h`], ['Autonomia', `até ${a.rangeKm} km`], ['Recarga', a.charge]],
    carro: [['Motor', a.engine], ['Combustível', v.fuel], ['Câmbio', a.gearbox], ['Portas', a.doors]],
  }[v.powertrain];
  const tail = [['Cor', v.color]];
  if (v.powertrain !== 'eletrica') tail.push(['Final da placa', v.plateEnd]);
  return [...base, ...byType, ...tail].filter(([, value]) => value != null && value !== '');
}

/** Mensagem que já vai escrita no WhatsApp. */
export function whatsappMessage(v) {
  return `Olá! Tenho interesse no ${v.title} ${yearLabel(v)} (${kmLabel(v)}) por ${formatBRL(salePriceCents(v))}, que vi no site. Pode me passar mais informações?`;
}

export { formatBRL, formatDayMonth };
