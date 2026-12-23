/* Seção 1.6: Conta e sair. Rota privada #/conta. Quatro blocos independentes (conta, senha, verificação em duas etapas, sair), cada um com seus estados.
   Nenhuma RPC recebe id de usuário; a escrita de MFA é pelo Auth. Tudo o que vem do servidor entra por nó de texto (textContent).
   A chave secreta do TOTP vive só na memória e no DOM desta tela: some ao sair da tela, nunca vai a storage, URL ou console.
   Nenhuma senha é digitada aqui: a troca de senha usa o link por e-mail da seção 1.5. */
import { icone } from '../lib/icones.js?v=b11646b22e';
import { h, mount, setKids, setTitle, focusEl, spinner } from '../lib/ui.js?v=b11646b22e';
import { setErr, textField, busy, makeMsgs, showOk, showErr, clearMsgs, alertBox, keepVisible } from '../lib/campos.js?v=b11646b22e';
import { criarReenvio, restanteMs, KEY_RECUPERAR } from '../lib/reenvio.js?v=b11646b22e';
import { setAviso } from '../lib/aviso.js?v=b11646b22e';
import { getPerfil, setPerfil, setSemAcesso, setTermos } from '../lib/estado.js?v=b11646b22e';
import { abrirConfirmacao, TS } from '../lib/saida-ui.js?v=b11646b22e';
import { montarCasca, atualizarPerfil } from '../lib/casca.js?v=b11646b22e';
import { mostrarCodigo } from './codigo.js?v=b11646b22e';
import { contatoValido } from './sem-acesso.js?v=b11646b22e';

const T = {
  carregando: 'Carregando…',
  rede: 'Não foi possível concluir agora. Verifique sua conexão.',
  geral: 'Não foi possível concluir agora. Tente de novo.',
  servidor: 'O serviço está com problema agora. Tente de novo em instantes.',
  limite: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  leitura: 'Não foi possível carregar agora.',
  curto: 'Digite o código de 6 dígitos.',
  senhaLead: 'Para trocar a senha, enviamos um link para o seu e-mail. Nenhuma senha é digitada aqui.',
  mfaLead: 'Opcional. Além da senha, você digita um código de 6 dígitos do aplicativo autenticador ao entrar.',
  aceitesLead: 'Versões dos documentos que você aceitou, com a data do aceite.',
  aceitesVazio: 'Nenhum aceite registrado ainda.',
  lgpdLead: 'Para pedir a exportação ou a exclusão dos seus dados, fale com o fundo.',
  lgpdSem: 'O canal para esses pedidos será informado aqui em breve.',
  globalTitulo: 'Sair de todos os dispositivos?',
  globalTexto: 'Todos os aparelhos e navegadores em que você entrou serão desconectados. Você precisará entrar de novo.',
};
const errado = (n) => `Código incorreto. Confira e tente de novo.${n >= 3 ? ' Confira também o horário do celular.' : ''}`;

export const conta = {
  render(ctx) {
    setTitle('Minha conta');
    let dead = false; let email = '';
    let pendente = null; /* id do fator TOTP ainda não verificado, enquanto a chave está na tela */
    let pendentesAntigos = []; /* sobras de tentativas anteriores, removidas antes de uma nova inscrição */
    let reenvio = null; let modal = null; let codigo = null; let erroDaGuardaUsado = false;

    const boxConta = h('div', { class: 'iv-bloco iv-res-conta' }, spinner());
    const boxSenha = h('div', { class: 'iv-bloco' });
    const boxMfa = h('div', { class: 'iv-bloco iv-res-mfa' }, spinner());
    const boxSair = h('div', { class: 'iv-bloco' });
    const boxAceites = h('div', { class: 'iv-bloco iv-res-aceites' }, spinner());
    const boxLgpd = h('div', { class: 'iv-bloco' });
    const bloco = (id, titulo, ...kids) => h('section', { class: 'iv-sec', 'aria-labelledby': id }, h('h2', { id, class: 'iv-h2' }, titulo), ...kids);

    /* dentro da casca (2.3): h1 no cabeçalho da página e os quatro blocos num cartão de leitura confortável; a navegação é a sidenav (sem "Voltar") */
    const page = montarCasca(ctx, 'conta');
    setKids(page, h('div', { class: 'page-head' }, h('h1', { class: 'page-title', tabindex: '-1' }, 'Minha conta')),
      h('div', { class: 'card conta-card' },
        boxConta,
        bloco('sec-seg', 'Segurança',
          h('h3', { class: 'iv-h3' }, 'Trocar senha'), boxSenha,
          h('h3', { class: 'iv-h3' }, 'Verificação em duas etapas'), boxMfa),
        bloco('sec-aceites', 'Termos aceitos', boxAceites),
        bloco('sec-lgpd', 'Seus dados', boxLgpd),
        bloco('sec-sair', 'Sair', boxSair)));

    const vivo = () => !dead;

    /* sessão recusada em qualquer chamada: volta à entrada com o aviso (a rota pedida fica guardada) */
    const sessaoPerdida = async () => { setAviso('sessao'); await ctx.sair({ keepReturn: true }); };

    /* ---------- bloco 1: conta ---------- */
    async function carregarConta() {
      if (!vivo()) return;
      mount(boxConta, spinner());
      let perfil = getPerfil();
      if (!perfil) {
        /* a guarda do roteador já leu invest_me; se ela falhou por rede/5xx, o erro dela vale na 1ª vez (sem chamada repetida); "Tentar de novo" repete */
        let r;
        if (ctx.perfilErro && !erroDaGuardaUsado) { erroDaGuardaUsado = true; r = ctx.perfilErro; } else r = await ctx.api.me();
        if (!vivo()) return;
        if (r.kind === 'sessao') { await sessaoPerdida(); return; }
        if (r.kind === 'forbidden') { setSemAcesso('padrao'); ctx.replace('#/sem-acesso'); return; }
        /* sessão aal1 de quem tem fator verificado: passo do código; no sucesso a tela é refeita e invest_me se repete (I-024) */
        if (r.kind === 'mfa_required') { codigo = mostrarCodigo(ctx, { onOk: () => { if (!dead) ctx.replace('#/conta'); } }); return; }
        if (r.kind === 'terms_pending') { setTermos([], '#/conta'); ctx.replace('#/termos'); return; } /* aceite pendente: tela de aceite, que volta à Conta */
        if (r.kind !== 'ok') {
          mount(boxConta, dados(), h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, T.leitura),
            h('button', { class: 'btn secondary', type: 'button', onclick: carregarConta }, 'Tentar de novo'))));
          return;
        }
        setPerfil(r.me); perfil = getPerfil(); atualizarPerfil();
      }
      mount(boxConta, dados(perfil));
    }
    function dados(perfil) {
      const linhas = [h('p', { class: 'iv-data' }, 'Você entrou como ', h('strong', null, email))];
      if (perfil && perfil.name) linhas.push(h('p', { class: 'iv-data' }, 'Nome: ', h('strong', null, perfil.name)));
      if (perfil && perfil.funds.length) linhas.push(h('p', { class: 'iv-data' }, perfil.funds.length === 1 ? 'Fundo vinculado: ' : 'Fundos vinculados: ', h('strong', null, perfil.funds.join(', '))));
      return h('div', { class: 'iv-dados' }, ...linhas);
    }

    /* ---------- termos aceitos (só leitura, invest_conta_aceites) ---------- */
    const KIND = { terms: 'Termos de uso', privacy: 'Política de privacidade' };
    const dataBr = (iso) => { try { return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(iso)); } catch (e) { return '—'; } };
    async function carregarAceites() {
      if (!vivo()) return;
      mount(boxAceites, spinner());
      const r = await ctx.api.contaAceites();
      if (!vivo()) return;
      if (r.kind === 'sessao') { await sessaoPerdida(); return; }
      if (r.kind === 'forbidden') { setSemAcesso('padrao'); ctx.replace('#/sem-acesso'); return; }
      if (r.kind !== 'ok') {
        mount(boxAceites, h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, T.leitura),
          h('button', { class: 'btn secondary', type: 'button', onclick: carregarAceites }, 'Tentar de novo'))));
        return;
      }
      if (!r.aceites.length) { mount(boxAceites, h('p', { class: 'iv-lead' }, T.aceitesVazio)); return; }
      mount(boxAceites, h('p', { class: 'iv-lead' }, T.aceitesLead),
        h('ul', { class: 'iv-aceites' }, ...r.aceites.map((a) => h('li', null, h('strong', null, KIND[a.kind]), ' · versão ', a.version, ' · aceito em ', dataBr(a.at)))));
    }

    /* ---------- LGPD: pedido por contato (texto do canal pendente: nada inventado) ---------- */
    function montarLgpd() {
      const contato = ctx.cfg && ctx.cfg.contatoFundo;
      mount(boxLgpd, h('p', { class: 'iv-lead' }, T.lgpdLead),
        contatoValido(contato)
          ? h('div', { class: 'iv-actions' }, h('a', { class: 'btn secondary lg block', href: 'mailto:' + contato.trim(), rel: 'noopener noreferrer' }, 'Falar com o fundo'))
          : h('p', { class: 'iv-lead iv-contato' }, T.lgpdSem));
    }

    /* ---------- bloco 2: trocar senha (mesma regra de erro e limites da 1.5) ---------- */
    function montarSenha() {
      const m = makeMsgs();
      const r = criarReenvio({
        api: ctx.api, m, getEmail: () => email, chave: KEY_RECUPERAR, enviar: ctx.api.pedirRecuperacao, tentarDeNovo: true, rotulo: 'Trocar senha',
        msgOk: `Enviamos um link para ${email}. Ele vale por tempo limitado.`, cls: 'btn secondary lg block',
      });
      reenvio = r;
      const rest = restanteMs(KEY_RECUPERAR);
      if (rest > 0) r.esperar(rest); /* um pedido recente (nesta ou em outra tela) vale os mesmos 60 s */
      mount(boxSenha, h('p', { class: 'iv-lead' }, T.senhaLead), h('div', { class: 'iv-actions' }, r.btn), m.flash, m.err);
    }

    /* ---------- bloco 3: verificação em duas etapas ---------- */
    let ocupadoMfa = false; let tentativas = 0;
    const msgMfa = () => makeMsgs();

    async function carregarMfa(aviso) {
      if (!vivo()) return;
      mount(boxMfa, spinner());
      const r = await ctx.api.mfaEstado();
      if (!vivo()) return;
      if (r.kind !== 'ok') {
        mount(boxMfa, h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, T.leitura),
          h('button', { class: 'btn secondary', type: 'button', onclick: () => carregarMfa() }, 'Tentar de novo'))));
        return;
      }
      pendentesAntigos = r.pendentes;
      if (r.ativo) ativo(r.ativo, aviso); else semFator(aviso);
    }

    function semFator(aviso, foco) {
      const m = msgMfa();
      if (aviso) showOk(m, aviso);
      const btn = h('button', { class: 'btn lg block', type: 'button', onclick: () => iniciar(btn, m) }, 'Ativar verificação em duas etapas');
      mount(boxMfa, h('p', { class: 'iv-lead' }, T.mfaLead), h('div', { class: 'iv-actions' }, btn), m.flash, m.err);
      if (foco) focusEl(btn);
    }

    async function iniciar(btn, m) {
      if (ocupadoMfa) return;
      ocupadoMfa = true; clearMsgs(m); busy(btn, true, 'Preparando…');
      for (const id of pendentesAntigos) await ctx.api.mfaRemover(id); /* sobras de inscrições não concluídas (best effort) */
      pendentesAntigos = [];
      const r = await ctx.api.mfaIniciar();
      ocupadoMfa = false; busy(btn, false, 'Ativar verificação em duas etapas');
      if (!vivo()) { if (r.kind === 'ok') ctx.api.mfaRemover(r.id); return; }
      if (r.kind !== 'ok') { showErr(m, r.kind === 'rede' ? T.rede : r.kind === 'limite' ? T.limite : T.geral, r.kind === 'rede' ? () => iniciar(btn, m) : null); return; }
      pendente = r.id; tentativas = 0;
      inscrevendo(r);
    }

    function inscrevendo(r) {
      const m = msgMfa();
      const cod = codigoField('mfa-cod');
      const conf = h('button', { class: 'btn lg block', type: 'submit' }, 'Confirmar e ativar');
      const canc = h('button', { class: 'btn secondary lg block', type: 'button' }, 'Cancelar');
      [cod.input, conf].forEach(keepVisible);
      const form = h('form', { class: 'iv-form', novalidate: true, 'aria-label': 'Ativar verificação em duas etapas' }, cod.node, m.err, conf, canc);
      const run = async () => {
        if (ocupadoMfa) return;
        clearMsgs(m);
        const v = cod.input.value;
        if (!/^\d{6}$/.test(v)) { setErr(cod, T.curto); focusEl(cod.input); return; }
        setErr(cod, '');
        ocupadoMfa = true; busy(conf, true, 'Confirmando…');
        const x = await ctx.api.mfaVerify(r.id, v);
        ocupadoMfa = false; busy(conf, false, 'Confirmar e ativar');
        if (!vivo()) return;
        if (x.kind === 'ok') { pendente = null; ativo(r.id, 'Verificação em duas etapas ativada.', true); return; }
        if (x.kind === 'rede') { showErr(m, T.rede, run); return; } /* mantém o código digitado */
        cod.input.value = '';
        if (x.kind === 'codigo') { tentativas++; setErr(cod, errado(tentativas)); focusEl(cod.input); return; }
        showErr(m, x.kind === 'limite' ? T.limite : T.geral); focusEl(cod.input);
      };
      form.addEventListener('submit', (ev) => { ev.preventDefault(); run(); });
      canc.addEventListener('click', async () => {
        if (ocupadoMfa) return;
        ocupadoMfa = true; busy(canc, true);
        const id = pendente; pendente = null;
        if (id) { const d = await ctx.api.mfaRemover(id); if (d.kind !== 'ok') pendentesAntigos.push(id); } /* remove o fator não verificado; se falhar, a próxima inscrição tenta de novo */
        ocupadoMfa = false;
        if (vivo()) semFator('', true);
      });
      const chave = h('code', { class: 'iv-secret', id: 'mfa-chave' }, r.secret);
      mount(boxMfa,
        h('p', { class: 'iv-lead' }, r.qr ? 'No aplicativo autenticador, leia o QR code ou digite a chave abaixo. Depois digite o código de 6 dígitos.' : 'No aplicativo autenticador, adicione uma conta digitando a chave abaixo. Depois digite o código de 6 dígitos.'),
        r.qr ? h('img', { class: 'iv-qr', src: r.qr, alt: 'QR code para o aplicativo autenticador', width: '176', height: '176' }) : null,
        h('div', { class: 'field' }, h('span', { class: 'iv-rot', id: 'mfa-chave-rot' }, 'Chave para digitar no aplicativo'), chave),
        form);
      chave.setAttribute('aria-labelledby', 'mfa-chave-rot');
      focusEl(cod.input);
    }

    function ativo(id, aviso, foco) {
      const m = msgMfa();
      if (aviso) showOk(m, aviso);
      const btn = h('button', { class: 'btn secondary lg block', type: 'button', onclick: () => desativando(id) }, 'Desativar verificação em duas etapas');
      mount(boxMfa, h('p', { class: 'iv-lead' }, 'Ativada. Ao entrar, você precisará do código do aplicativo autenticador.'), h('div', { class: 'iv-actions' }, btn), m.flash, m.err);
      if (foco) focusEl(btn);
    }

    function desativando(id) {
      const m = msgMfa();
      const cod = codigoField('mfa-cod-off');
      const conf = h('button', { class: 'btn lg block', type: 'submit' }, 'Desativar verificação');
      const canc = h('button', { class: 'btn secondary lg block', type: 'button' }, 'Cancelar');
      [cod.input, conf].forEach(keepVisible);
      tentativas = 0;
      let verificado = false; /* o código já foi aceito; uma falha só na remoção repete apenas a remoção */
      const form = h('form', { class: 'iv-form', novalidate: true, 'aria-label': 'Desativar verificação em duas etapas' }, cod.node, m.err, conf, canc);
      const run = async () => {
        if (ocupadoMfa) return;
        clearMsgs(m);
        const v = cod.input.value;
        if (!verificado && !/^\d{6}$/.test(v)) { setErr(cod, T.curto); focusEl(cod.input); return; }
        setErr(cod, '');
        ocupadoMfa = true; busy(conf, true, 'Desativando…');
        let x = { kind: 'ok' };
        if (!verificado) x = await ctx.api.mfaVerify(id, v); /* o código atual confirma a pessoa e leva a sessão a aal2 */
        if (x.kind === 'ok') {
          verificado = true;
          const d = await ctx.api.mfaRemover(id);
          x = d.kind === 'ok' ? { kind: 'ok' } : { kind: d.kind === 'rede' ? 'rede' : 'geral' };
        }
        ocupadoMfa = false; busy(conf, false, 'Desativar verificação');
        if (!vivo()) return;
        if (x.kind === 'ok') { semFator('Verificação em duas etapas desativada.', true); return; }
        if (x.kind === 'rede') { showErr(m, T.rede, run); return; } /* mantém o código digitado */
        if (!verificado) cod.input.value = '';
        if (x.kind === 'codigo') { tentativas++; setErr(cod, errado(tentativas)); focusEl(cod.input); return; } /* código errado: nada é removido */
        showErr(m, x.kind === 'limite' ? T.limite : T.geral); focusEl(cod.input);
      };
      form.addEventListener('submit', (ev) => { ev.preventDefault(); run(); });
      canc.addEventListener('click', () => { if (!ocupadoMfa) ativo(id, '', true); });
      mount(boxMfa, h('p', { class: 'iv-lead' }, 'Para desativar, digite o código de 6 dígitos atual do seu aplicativo autenticador. Depois disso, o código deixa de ser pedido ao entrar.'), form);
      focusEl(cod.input);
    }

    function codigoField(id) {
      const cod = textField({ id, label: 'Código de 6 dígitos', autocomplete: 'one-time-code', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 14 });
      cod.input.addEventListener('paste', (ev) => {
        const t = ev.clipboardData ? ev.clipboardData.getData('text') : '';
        if (!t) return;
        ev.preventDefault();
        cod.input.value = t.replace(/\D/g, '').slice(0, 6);
        cod.input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      cod.input.addEventListener('input', () => {
        const v = cod.input.value.replace(/\D/g, '').slice(0, 6);
        if (v !== cod.input.value) cod.input.value = v;
        if (cod.err.textContent) setErr(cod, '');
      });
      return cod;
    }

    /* ---------- bloco 4: sair ---------- */
    function montarSair() {
      const m = makeMsgs();
      const bSair = h('button', { class: 'btn lg block', type: 'button' }, 'Sair', icone('logout'));
      const bGlobal = h('button', { class: 'btn danger lg block', type: 'button' }, 'Sair de todos os dispositivos');
      let saindo = false;

      /* fator não verificado ainda na tela: sai limpo, sem deixar a inscrição pendente */
      const soltarPendente = async () => { const id = pendente; pendente = null; if (id) await ctx.api.mfaRemover(id); };

      const abrir = (gatilho, titulo, texto, rotuloOk, acao, perigo) => {
        if (saindo || modal) return;
        modal = abrirConfirmacao(ctx, {
          gatilho, titulo, texto, rotuloOk, perigo,
          onCancelar: () => { modal = null; },
          antes: () => { saindo = true; clearMsgs(m); },
          acao: async () => { await acao(); saindo = false; },
        });
      };
      const local = async () => {
        await soltarPendente();
        await ctx.sair({ limpar: true }); /* a falha do signOut não impede sair neste navegador */
      };
      const global = async () => {
        await soltarPendente();
        const r = await ctx.api.signOutGlobal();
        if (!vivo()) return;
        if (r.kind === 'ok') { await ctx.sair({ limpar: true, aviso: 'global' }); return; }
        if (modal) { modal.fechar(); modal = null; }
        showErr(m, r.kind === 'rede' ? T.rede : r.kind === 'servidor' ? T.servidor : T.geral, () => { clearMsgs(m); saindo = true; global().finally(() => { saindo = false; }); }); /* a sessão continua ativa */
      };
      bSair.addEventListener('click', () => abrir(bSair, TS.titulo, TS.texto, TS.ok, local));
      bGlobal.addEventListener('click', () => abrir(bGlobal, T.globalTitulo, T.globalTexto, 'Sair de todos', global, true));
      mount(boxSair, h('div', { class: 'iv-actions' }, bSair, bGlobal), m.flash, m.err);
    }

    /* ---------- início ---------- */
    (async () => {
      email = await ctx.api.emailSessao();
      if (!vivo()) return;
      if (!email) { await sessaoPerdida(); return; }
      montarSair();
      montarSenha();
      montarLgpd();
      carregarConta();
      carregarAceites();
      carregarMfa();
    })();

    return () => {
      dead = true;
      if (codigo) { codigo.stop(); codigo = null; }
      if (modal) { modal.fechar(); modal = null; }
      if (reenvio) reenvio.stop();
      const id = pendente; pendente = null;
      if (id) ctx.api.mfaRemover(id); /* saiu da tela com a chave à mostra: remove o fator não verificado (best effort) */
    };
  },
};
