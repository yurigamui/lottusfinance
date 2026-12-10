/* Lottus Invest: estado só em memória, entre telas (nunca storage, URL, título ou console). Apagado ao sair e ao perder a sessão.
   perfil: nome e fundos do investidor, para o menu da conta (Parte 2).
   semAcesso: variante da tela "Sem acesso" (1.7): 'padrao' ou 'outro-email' com o e-mail do convite já mascarado.
   termos: versões pendentes e destino depois do aceite, para a tela de Termos em modo aceite (1.8). */
let perfil = null;
let semAcesso = null;
let termos = null;

export const setPerfil = (p) => { perfil = p ? { name: String(p.name || ''), funds: Array.isArray(p.funds) ? p.funds.slice() : [] } : null; };
export const getPerfil = () => perfil;

export const setSemAcesso = (variante, emailMascarado) => { semAcesso = { variante: variante === 'outro-email' && emailMascarado ? 'outro-email' : 'padrao', email: emailMascarado || '' }; };
/* null quando a tela foi aberta sem passar pelo vínculo (link direto, F5): a seção 1.7 decide o que mostrar nesse caso */
export const getSemAcesso = () => semAcesso;
export const limparSemAcesso = () => { semAcesso = null; };

export const setTermos = (pendentes, destino) => { termos = { pendentes: Array.isArray(pendentes) ? pendentes.slice() : [], destino: destino || '#/painel' }; };
export const getTermos = () => termos;
export const limparTermos = () => { termos = null; };

export function limparEstado() { perfil = null; semAcesso = null; termos = null; }
