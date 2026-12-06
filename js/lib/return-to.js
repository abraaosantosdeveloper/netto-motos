// Endereço do login do administrador. Na vitrine simplificada só existe um acesso
// (o do lojista), então não há "volta": depois de entrar, vai sempre para o painel.

/** Para onde ir quando falta sessão (401) ou o código por e-mail está pendente (403). */
export function loginUrl(_path, { mfa = false } = {}) {
  return mfa ? 'entrar.html?etapa=codigo' : 'entrar.html';
}
