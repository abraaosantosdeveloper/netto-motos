// Configuração pública da web. Tudo aqui vai para o navegador: nada de segredo.
export const config = Object.freeze({
  apiBase: '/api/v1',
  requestTimeoutMs: 10000,

  // Enquanto a API Java não existe, as listas vêm de /mocks com atraso
  // simulado, para dar para ver o esqueleto. Trocar para false quando a API subir.
  useMocks: true,
  mockDelayMs: 1200,

  whatsappNumber: '5581900000000', // [número da loja]
});
