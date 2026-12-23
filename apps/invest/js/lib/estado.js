/* Lottus Invest: estado só em memória, entre telas (nunca storage, URL, título ou console). Apagado ao sair e ao perder a sessão.
   perfil: nome e fundos do investidor, para o menu da conta (Parte 2).
   semAcesso: variante da tela "Sem acesso" (1.7): 'padrao' ou 'outro-email' com o e-mail do convite já mascarado.
   termos: versões pendentes e destino depois do aceite, para a tela de Termos em modo aceite (1.8). */
let perfil = null;
let semAcesso = null;
let termos = null;
let fundoSelecionado = null; /* Painel (2.3 a 2.7): só o id do fundo escolhido, só memória; nunca URL, título ou storage */

/* pendente: o invest_me que trouxe este perfil ainda listava termos a aceitar; a guarda do roteador confere de novo antes de abrir a casca */
export const setPerfil = (p) => { perfil = p ? { name: String(p.name || ''), funds: Array.isArray(p.funds) ? p.funds.slice() : [], pendente: Array.isArray(p.pending) && p.pending.length > 0 } : null; };
export const getPerfil = () => perfil;
/* o aceite foi gravado e o servidor não lista mais pendência: a guarda da casca não precisa reler invest_me */
export const perfilSemPendencia = () => { if (perfil) perfil.pendente = false; };

export const setSemAcesso = (variante, emailMascarado) => { semAcesso = { variante: variante === 'outro-email' && emailMascarado ? 'outro-email' : 'padrao', email: emailMascarado || '' }; };
/* null quando a tela foi aberta sem passar pelo vínculo (link direto, F5): a seção 1.7 decide o que mostrar nesse caso */
export const getSemAcesso = () => semAcesso;
export const limparSemAcesso = () => { semAcesso = null; };

export const setTermos = (pendentes, destino) => { termos = { pendentes: Array.isArray(pendentes) ? pendentes.slice() : [], destino: destino || '#/painel' }; };
export const getTermos = () => termos;
export const limparTermos = () => { termos = null; };

export const setFundoSelecionado = (id) => { fundoSelecionado = typeof id === 'string' && id ? id : null; };
export const getFundoSelecionado = () => fundoSelecionado;

/* Evolução (Parte 3): período e série escolhidos, só memória; nunca URL, título ou storage. Trocar o fundo zera a série. */
let evoFiltro = { periodo: '12m', serie: null };
export const getEvoFiltro = () => evoFiltro;
export const setEvoFiltro = (p) => { evoFiltro = { ...evoFiltro, ...p }; };

/* Movimentações: filtros e página, só memória; nunca URL, título ou storage. */
const movVazio = () => ({ serie: null, tipo: '', de: '', ate: '', pagina: 0 });
let movFiltro = movVazio();
export const getMovFiltro = () => movFiltro;
export const setMovFiltro = (p) => { movFiltro = { ...movFiltro, ...p }; };
export const limparMovFiltro = () => { movFiltro = movVazio(); };

export function limparEstado() { perfil = null; semAcesso = null; termos = null; fundoSelecionado = null; evoFiltro = { periodo: '12m', serie: null }; movFiltro = movVazio(); }
