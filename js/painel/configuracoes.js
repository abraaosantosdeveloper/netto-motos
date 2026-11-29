// Configurações da loja (só owner): GET/PATCH /admin/settings com If-Match.
import { reportApiError, clearFieldErrors } from '../components/api-feedback.js';
import { getSettings, saveSettings } from './store.js';

const form = document.getElementById('settings-form');
const NUMBERS = ['reservationHoldHours', 'whatsappHoldHours', 'maxOpenOrdersPerCustomer'];
const TEXTS = ['whatsappNumber', 'storeHours', 'address'];
let etag = null;

function fill(settings) {
  [...NUMBERS, ...TEXTS].forEach((name) => { form.elements.namedItem(name).value = settings[name] ?? ''; });
}

export async function openConfiguracoes() {
  form.setAttribute('aria-busy', 'true');
  form.querySelector('[data-settings-saved]').textContent = '';
  try {
    const { data, etag: version } = await getSettings();
    etag = version;
    fill(data);
  } catch (error) {
    reportApiError(error, { inline: form.querySelector('.form-error'), title: 'Não foi possível carregar as configurações' });
  } finally {
    form.setAttribute('aria-busy', 'false');
  }
}

export function initConfiguracoes() {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = form.querySelector('.form-error');
    const status = form.querySelector('[data-settings-saved]');
    error.hidden = true;
    status.textContent = '';
    clearFieldErrors(form);
    if (!form.reportValidity()) return;
    const body = {};
    NUMBERS.forEach((name) => { body[name] = Number(form.elements.namedItem(name).value); });
    TEXTS.forEach((name) => { body[name] = form.elements.namedItem(name).value.trim(); });
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const { data, etag: version } = await saveSettings(body, etag);
      etag = version;
      fill(data);
      status.textContent = '✓ Configurações salvas';
    } catch (err) {
      reportApiError(err, { form, button, inline: error, title: 'Configurações não salvas' });
    } finally {
      if (!button.hasAttribute('aria-disabled')) button.disabled = false;
    }
  });
}
