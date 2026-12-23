/* Lottus Invest: reenvio do e-mail de confirmação (telas Criar conta e Entrar), só como conforto de uso (a defesa real é o limite do Auth).
   60 s entre envios e 3 por hora POR NAVEGADOR: os horários ficam em localStorage (com tolerância a bloqueio: sessionStorage e, por fim, só memória).
   Só entra na conta o envio que chegou ao Auth: falha de rede ou 500 não consome tentativa. */
import { h, safeStore } from './ui.js?v=b11646b22e';
import { busy, showOk, showErr, clearMsgs } from './campos.js?v=b11646b22e';

const KEY = 'lottus.invest.reenvio';
const stores = [safeStore('localStorage'), safeStore('sessionStorage')];
export const ESPERA_MS = 60000;
export const JANELA_MS = 3600000;
export const MAX_POR_HORA = 3;
export const KEY_REENVIO = KEY; /* contador de reenvio da confirmação (seção 1.6 o preserva ao sair) */
export const KEY_RECUPERAR = 'lottus.invest.recuperar'; /* seção 1.5: pedidos de link de nova senha */
const mems = {}; /* por chave: reenvio do e-mail de confirmação e pedido de recuperação têm contadores separados */

export const TXT = {
  rede: 'Não foi possível concluir agora. Verifique sua conexão.',
  geral: 'Não foi possível concluir agora. Tente de novo.',
  servidor: 'O serviço está com problema agora. Tente de novo em instantes.',
  limite: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  reenviado: 'Enviamos de novo. Verifique também a caixa de spam.',
  limiteReenvio: 'Você atingiu o limite de reenvios. Tente em 1 hora.',
  liberado: 'Você já pode reenviar o e-mail.',
};

function lista(key = KEY) {
  let a = null;
  for (const s of stores) {
    const raw = s.get(key);
    if (raw == null) continue;
    try { a = JSON.parse(raw); } catch (e) { a = null; }
    if (Array.isArray(a)) break;
    a = null;
  }
  if (!Array.isArray(a)) a = mems[key] || [];
  const agora = Date.now();
  return a.filter((t) => typeof t === 'number' && agora - t < JANELA_MS);
}

export const noReenviosNaHora = (key) => lista(key).length;
export const atingiuLimite = (key) => lista(key).length >= MAX_POR_HORA;
export function registrarEnvio(key = KEY) {
  const a = lista(key); a.push(Date.now()); mems[key] = a;
  const raw = JSON.stringify(a);
  for (const s of stores) { s.set(key, raw); if (s.get(key) === raw) return; } /* grava no primeiro que aceitar */
}
/* quanto falta (ms) para o último envio completar 60 s; 0 se já pode */
export function restanteMs(key) {
  const a = lista(key);
  if (!a.length) return 0;
  return Math.max(0, Math.max(...a) + ESPERA_MS - Date.now());
}

/* Botão "Reenviar e-mail" com espera de 60 s (sem aria-live por segundo: só o texto do botão muda; o anúncio vem ao liberar) e limite por hora.
   o: { api, m (mensagens), getEmail() -> e-mail ou '' (quem chama valida e mostra o erro), cls,
   chave (contador próprio, padrão: confirmação), enviar(email) (padrão: api.resend), tentarDeNovo (falha de rede mostra "Tentar de novo") }.
   Devolve { btn, esperar(ms), stop() }. Quem chama chama stop() ao sair da tela. */
export function criarReenvio({ api, m, getEmail, cls, chave, enviar, tentarDeNovo, rotulo, msgOk }) {
  /* rotulo/msgOk (seção 1.6): botão que começa com outro nome (ex.: "Trocar senha") e vira "Reenviar e-mail" depois do 1º envio; msgOk = texto do sucesso */
  let rot = rotulo || 'Reenviar e-mail';
  const btn = h('button', { class: cls || 'btn secondary lg block', type: 'button' }, rot);
  let timer = null; let ocupado = false; let morto = false;
  const stop = () => { if (timer) clearInterval(timer); timer = null; };
  const esperar = (ms) => {
    stop();
    const fim = Date.now() + (ms == null ? ESPERA_MS : ms);
    if (fim <= Date.now()) { btn.removeAttribute('aria-disabled'); btn.textContent = rot; return; }
    btn.setAttribute('aria-disabled', 'true');
    const tick = () => {
      const s = Math.ceil((fim - Date.now()) / 1000);
      if (s > 0) { btn.textContent = `Reenviar em ${s} s`; return; }
      stop();
      btn.removeAttribute('aria-disabled');
      btn.textContent = rot;
      if (!morto) showOk(m, TXT.liberado);
    };
    tick();
    timer = setInterval(tick, 1000);
  };
  const reenviar = async () => {
    if (ocupado || btn.getAttribute('aria-disabled') === 'true') return;
    const email = getEmail();
    if (!email) return;
    clearMsgs(m);
    if (atingiuLimite(chave)) { showErr(m, TXT.limiteReenvio); return; }
    ocupado = true; busy(btn, true);
    const r = await (enviar ? enviar(email) : api.resend(email));
    ocupado = false; busy(btn, false);
    if (morto) return;
    if (r.kind !== 'rede' && r.kind !== 'servidor') registrarEnvio(chave); /* falha de rede/500 não consome tentativa */
    if (r.kind === 'ok') { showOk(m, msgOk || TXT.reenviado); rot = 'Reenviar e-mail'; }
    else showErr(m, r.kind === 'limite' ? TXT.limite : r.kind === 'rede' ? TXT.rede : r.kind === 'servidor' ? TXT.servidor : TXT.geral, (r.kind === 'rede' || r.kind === 'servidor') && tentarDeNovo ? reenviar : null);
    if (r.kind !== 'rede' && r.kind !== 'servidor') esperar(); /* falha de rede/servidor: o próprio botão é o "tentar de novo" */
  };
  btn.addEventListener('click', reenviar);
  return { btn, esperar, stop: () => { morto = true; stop(); } };
}
