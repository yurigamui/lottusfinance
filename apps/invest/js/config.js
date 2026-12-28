/* Lottus Invest (invest.lottusfinance.com.br). A chave publicável pode ficar aqui (mesmo projeto do Sign): nunca service_role.
   As funções públicas usam o token do convite; todo o resto exige sessão. */
window.LOTTUS_CONFIG = {
  supabaseUrl: 'https://rowhslnnlzfbhmzbylbz.supabase.co',
  supabaseKey: 'sb_publishable_G_2ClQ5DpzaAn_02yahsfQ_FwSFR5eQ',
  /* Textos jurídicos publicados em 28/12/2026 por decisão do Yuri (docs/agente/invest/decisoes.md): páginas /termos e /privacidade geradas por scripts/invest-legal-build.mjs.
     A versão é a mesma de invest_legal_versions.version (migração 20261228100000, NÃO aplicada). Contato do fundo segue vazio: não inventar. */
  termsUrl: '/termos',
  privacyUrl: '/privacidade',
  termsVersion: '2026-12-28',
  privacyVersion: '2026-12-28',
  supportEmail: '',
  /* E-mail de contato do fundo (tela Sem acesso). [preencher] ou vazio = a tela mostra só texto neutro, sem link e sem o placeholder. */
  contatoFundo: '[preencher]',
};
