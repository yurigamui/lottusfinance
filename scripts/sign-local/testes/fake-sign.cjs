// Supabase FALSO e local, só para testar o Lottus Sign (1.1 em diante). Nada aqui fala com a produção.
// Dois modos:
//  - memória (padrão): Auth em memória e /rest/v1/rpc/sign_me simulado (os testes t-ac, t-shell, t-layout, t-comp, t-corr usam este).
//  - repasse (create({ pg: '<banco>' }) ou open({ pg })): Auth lê auth.users do Postgres LOCAL (127.0.0.1:54350, ver reset.sh) e TODA
//    chamada POST /rest/v1/rpc/<fn> roda no banco real como o PostgREST faz: uma transação com request.jwt.claims vindo do token
//    emitido por este Auth (nunca do corpo), set local role authenticated (ou anon sem token válido), select public.<fn>(...), commit.
//    Erros do Postgres viram {code, message, details, hint} (P0001 = 400; 42501 = 401 sem login, 403 com login). Precisa do pacote `pg`
//    (npm i em scripts/sign-local/testes; node_modules não é commitado). Modelo: scripts/wealth-local/fake-supabase.cjs.
// Simula /auth/v1/* (token, signup, resend, user, logout). No repasse o signup continua só em memória (não grava no banco).
// Modos forçáveis (state.mode): delay (ms), down (derruba a conexão), rl429 {token, signup, resend}, revealExisting, autoConfirm,
// meName, meNoName, meVerified, meCert, meCertVencido (conteúdo de sign_me, só no modo memória) e meDown (só sign_me cai).
// Só no repasse: expired (401 JWT expired em toda RPC), rpcFail { fn: { status, body } }, rpcDrop { fn: true } (derruba a conexão), rpcDelay { fn: ms }.
// 1.5: (a) fake.codeOf(email): lê do banco isolado o código de 6 dígitos que sign_phone_send gravou em sign_outbox (o e-mail real não existe aqui);
//      (b) "função de borda" do certificado SIMULADA em /functions/v1/sign-cert-validate (a real, T-07, não existe no repositório): GET = ping;
//          POST {nonce, signed_b64} lê o arquivo como JSON de campos do certificado e chama _sign_cert_save no banco isolado (o resultado
//          do vínculo é do banco; a validação criptográfica NÃO é simulada). state.mode.certEdge: 'down' (derruba a conexão), 'timeout' (não responde),
//          '404', '500' ou ausente (funciona). Só no repasse.
// 1.2 (Recuperar senha): POST /auth/v1/recover (registra e-mail e redirect_to; responde 200 {} sempre; modos rl429.recover e down; com revealExisting um
//      e-mail desconhecido devolve 400 user_not_found), PUT /auth/v1/user (modos weak, same, expired, rl429.update; sucesso troca a senha e conta),
//      POST /auth/v1/logout (registra o scope da query; modo others500), emissor de link: fake.recoveryHash(email, {expired|used|bad}) e
//      fake.recovery.* (o token de recuperação vale UMA vez: a 1ª consulta GET /auth/v1/user o consome, a 2ª dá 401, como o link que já foi usado).
//      state.calls: contadores consultáveis { recover: [{email, redirect_to}], update, logout: [scope], user } (zerados por seed()).
// 1.6 (Segurança da conta, MFA TOTP): POST /auth/v1/factors (enroll: devolve qr_code como SVG CRU, como o GoTrue; o supabase-js o prefixa) e o segredo,
//      POST /factors/:id/challenge, POST /factors/:id/verify (código certo = state.totp, padrão 123456; devolve sessão aal2), DELETE /factors/:id (fator
//      verified exige token aal2: 403 insufficient_aal), GET /user com factors e last_sign_in_at. O JWT leva aal (aal1 no login com senha; aal2 só após verify)
//      e amr; o refresh_token guarda o aal. Usuário com fator verified: PUT /user sem aal2 = 400 insufficient_aal; sign_me (memória) = 400 aal2_required.
//      Conta mfa@teste.example já nasce com fator verified. fake.addFactor(email, 'verified'|'unverified'). Modos: rl429.{enroll,challenge,verify,unenroll},
//      mfa500.{enroll,challenge,verify,unenroll}, enrollDown (derruba a conexão), userFail (status do GET /user), logout.{others|local} = 204|200|401|403|404|429|500|'abort',
//      recReuse (o token do link de recuperação passa a valer em várias consultas GET /user: o Auth real não o invalida depois de aberta a sessão; necessário porque a etapa do código chama listFactors, que consulta /user), rl429.token, updateDown (derruba só o PUT /user). state.calls.n['METHOD /caminho'] conta cada rota (zerado por seed()); state.calls.factors guarda os últimos enroll/verify/delete.
// 2.1 (Lista de documentos), só no modo memória: POST /rest/v1/rpc/sign_env_list. state.mode.env = número de envelopes gerados (padrão 3; seis tipos de status em ciclo, 3 signatários cada),
//      'estranho' (nome com <script>, aspas, emoji e RTL, nome de 140 caracteres sem espaço, e-mail de 160 caracteres, 10 signatários, campo cpf indevido, id inválido, dados ausentes) ou um array literal;
//      state.mode.envRaw = qualquer JSON devolvido como está (ex.: {} para "resposta que não é lista"); state.mode.envFail = 401 | 403 | 429 | 500 | 'abort' | 'not_authenticated' | 'email_not_confirmed' | 'aal2_required';
//      state.mode.envDelay = ms (lento); state.mode.meFail = 401 (sign_me morto). Contador por rota: state.calls.n['POST /rest/v1/rpc/sign_env_list'].
//      Parte 2 (2.0), mesmos modos e falhas: POST /rest/v1/rpc/sign_env_page (p_limit, p_after_created, p_after_id, p_status, p_q; devolve {items,next,total,counts}; invalid_cursor, invalid_status) e
//      POST /rest/v1/rpc/sign_env_signer_cpf (p_signer; devolve o CPF do signatário da lista ou 52998224725 se o item não trouxer; not_found se o id não existe).
// 2.3 a 2.5 (Novo envio), só no modo memória: POST /rest/v1/rpc/sign_env_create DE FATO decodifica pdf_b64, calcula o SHA-256 e guarda state.envCreated[] ({id, name, filename, message, sequential,
//      expires_days, signers[{name,email,cpf,role,ordem}], idem, pdfSha, pdfBytes, created_at, keys, contentLength}); NUNCA escreve esses campos em console ou arquivo, e o corpo não vai para state.log.
//      Idempotência: mesma idem (mesmo conteúdo) devolve o mesmo {id, sha256, replayed:true} sem criar outro; conteúdo diferente = idem_mismatch; chave nova cria outro.
//      sign_env_list e sign_env_page passam a INCLUIR os envelopes criados. state.mode.createFail = c42501 (400 com code 42501) | identity_required | plan_limit | daily_limit | account_suspended | invalid_pdf | invalid_name |
//      invalid_signers | invalid_signer | duplicate_signer | profile_incomplete | sha256_mismatch | email_not_confirmed | not_authenticated | aal2_required | 401 | 403 | 429 | 500 | abort (derruba o socket
//      ANTES de processar) | commitThenAbort (processa e cria, depois derruba o socket) | shaWrong (devolve sha256 diferente) | badBody (200 com corpo que não é objeto); createFailN = quantas vezes vale (padrão sempre);
//      createFailIndex = posição (1 a 10) em details de invalid_signer/duplicate_signer; createDelay = ms. state.mode.me = { verified (padrão true), profile_complete (true), name, cpf, email, onboarding_done } configura sign_me.
// 2.2 (Detalhe do documento), só no modo memória: POST /rest/v1/rpc/sign_env_get (p_id). state.mode.get = nome de fixture (enviado, aguardando, assinado, recusado, recusadoSemMotivo, cancelado, expirado,
//      sequencial, semSignatarios, umSignatario, dez, eventos0, eventos5, eventos500, todosKinds, estranho, semM3, servidorAntigo, indevidos, aberto) | objeto literal | função (id, n) => objeto;
//      sem state.mode.get o fake monta o detalhe do envelope criado pelo envio (state.envCreated) ou do item da lista (EID); id desconhecido = not_found.
//      state.mode.getFail = 401 | 403 | 429 | 500 | 'abort' | 'not_authenticated' | 'not_found' | 'email_not_confirmed' | 'aal2_required' | 'badBody'; getFailN (quantas vezes); getDelay = ms.
//      state.mode.getSeq = array de respostas (nome, objeto ou 'falha500'): a n-ésima chamada devolve a n-ésima (a última se repete) (para "Atualizar"). Contador: state.calls.n['POST /rest/v1/rpc/sign_env_get'].
//      Cada resposta leva `state`, `owner_name`, `owner_email` e eventos com ip/hash (campos que a tela NÃO pode ler) e, no modo 'indevidos', pdf_b64 e cpf cheio.
// 2.6 (Lembrar, cancelar e copiar link), só no modo memória: POST /rest/v1/rpc/sign_env_remind (p_signer), sign_env_cancel (p_id) e sign_env_my_link (p_signer), COM estado em state.act:
//      lembrar grava last_remind_at (6 h: too_soon se o último lembrete, inclusive o da fixture, foi há menos de 6 h) e o evento reminder_sent; cancelar muda a próxima resposta de sign_env_get
//      (status cancelled, state cancelado, cancelled_at, evento cancelled; segundo cancelamento = not_open); my_link devolve env_ + 64 hex NOVO a cada chamada (state.act.tokens guarda os já emitidos, só para o teste).
//      sign_env_get passa a levar signers[].is_me (state.mode.isMe = índice do signatário que é o dono, ou 'ultimo'; ausente = todos false). state.act.signerEnv[signerId] = id do envelope (aprendido nos gets).
//      state.mode.actFail = 401 | 403 | 429 | 500 | 'abort' | 'too_soon' | 'not_open' | 'not_your_turn' | 'not_found' | 'aal2_required' | 'email_not_confirmed' | 'email_limit_dest' | 'email_limit_owner' | 'badBody' (my_link: {}, {token:123}, {token:'x'});
//      state.mode.actFailOnly = 'sign_env_remind' | 'sign_env_cancel' | 'sign_env_my_link' (só essa); actFailN = quantas vezes; actFailAt = só a n-ésima chamada de remind (1-based); actDelay = ms (lento); actBad = 'vazio'|'num'|'curto' (badBody do my_link).
//      state.act.calls = [{ fn, arg, t0, t1 }] (início e fim, para provar que o lote é sequencial); state.act.clipboard não existe (o navegador é quem copia).
// 2.8 (Inbox), só no modo memória: POST /rest/v1/rpc/sign_env_inbox, sign_my_documents, sign_env_my_link e sign_my_link COM state.inbox = { reads: [{fn, n, t0, t1}], links: [{fn, body, tok}], tokens: [] }.
//      state.mode.inboxSign / inboxFundos = nome de fixture ('vazio', 'faixas', 'todos', 'estranho', 'longos', 'n5', 'n200', 'n1000', 'so_agora') | array literal | função (n) => array (n = nº da chamada, 1-based).
//      state.mode.inboxFail = { sign, fundos } = 401 | 403 | 429 | 500 | 'abort' | 'not_authenticated' | 'email_not_confirmed' | 'aal2_required' | 'badBody' (objeto em vez de array); inboxFailN = { sign, fundos } (quantas vezes; padrão sempre);
//      inboxDelay = { sign, fundos } ms; inboxLink = { sign, fundos } = 'ok' | 'not_open' | 'not_found' | 'not_your_turn' | 'email_not_confirmed' | 'aal2_required' | 401 | 429 | 500 | 'abort' | 'badBody' | 'prefixo' | 'curto' | 'maiuscula';
//      inboxLinkN = quantas vezes a falha vale; inboxLinkDelay = ms. Um link 'ok' devolve env_/col_ + 64 hex NOVO a cada chamada. O modo só vale com state.mode.inbox = true.
// Dados fictícios: contas @teste.example.
const http = require('http');

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.local`;
const parse = (t) => { try { return JSON.parse(Buffer.from(String(t).split('.')[1], 'base64url').toString()); } catch { return null; } };

let Pool = null;
try { ({ Pool } = require('pg')); } catch { /* sem o pacote pg: só o modo memória funciona */ }
const rpcCount = (state, fn) => state.log.filter((l) => l.path === '/rest/v1/rpc/' + fn).length;


/* ---- 2.8: fixtures da Inbox (formato das RPCs reais; os campos indevidos servem para provar a lista branca) ---- */
const SID = (i) => 'a0000000-0000-4000-8000-' + String(i).padStart(12, '0');
const FID = (i) => 'b0000000-0000-4000-8000-' + String(i).padStart(12, '0');
const CPF_INBOX = '39053344705';
const dia = (d) => new Date(Date.UTC(2026, 10, 30, 12, 0, 0) - d * 864e5).toISOString();
const itemS = (i, o = {}) => ({ id: SID(i), name: 'Contrato ' + i, from: 'Remetente ' + i, status: 'pending', waiting: false, sent_at: dia(i), signed_at: null, expires_at: dia(-10 - i), code: ('c0de' + i + 'abcdef0123456789abcdef').slice(0, 24), ...o });
const itemF = (i, o = {}) => ({ id: FID(i), name: 'Termo ' + i, fund: 'Fundo ' + i, status: 'sent', sent_at: dia(i), signed_at: null, code: ('f' + i + 'abcdef0123456789').slice(0, 16), ...o });
function inboxFx(origem, nome) {
  const S = origem === 'sign'; const mk = S ? itemS : itemF;
  const pend = S ? 'pending' : 'sent';
  if (Array.isArray(nome)) return nome;
  if (nome === 'vazio') return [];
  if (nome === 'so_agora') return [mk(1, { status: pend })];
  if (nome === 'faixas') return S ? [itemS(1), itemS(2, { waiting: true }), itemS(3, { status: 'signed', signed_at: dia(1), expires_at: null })]
    : [itemF(1), itemF(2, { status: 'draft' }), itemF(3, { status: 'signed', signed_at: dia(1) })];
  if (nome === 'todos') return S ? [itemS(1), itemS(2, { waiting: true }), itemS(3, { status: 'signed', signed_at: dia(1) }), itemS(4, { status: 'declined' }), itemS(5, { status: 'weird' }), (() => { const x = itemS(6); delete x.status; return x; })()]
    : [itemF(1), itemF(2, { status: 'draft' }), itemF(3, { status: 'signed', signed_at: dia(1) }), itemF(4, { status: 'declined' }), itemF(5, { status: 'weird' })];
  if (nome === 'longos') return [mk(1, { name: 'D'.repeat(140), ...(S ? { from: 'R'.repeat(160) } : { fund: 'F'.repeat(120) }), code: 'x'.repeat(24) }), mk(2, { status: pend })];
  if (nome === 'estranho') {
    const base = [mk(1, { name: '<script>window.__xss=1</script> "aspas" \'simples\' 😀', ...(S ? { from: '<img src=x onerror=window.__xss=2>' } : { fund: '<img src=x onerror=window.__xss=3>' }), code: '<b>x</b>', cpf: CPF_INBOX, cpf_fmt: '390.533.447-05', email: 'vazado@teste.example', token: 'env_' + 'a'.repeat(64), pdf_b64: 'JVBERi0xLjQ=' }),
      mk(2, { name: 'مستند للتوقيع \u202Eabc', ...(S ? { from: null } : { fund: null }), code: undefined, sent_at: undefined }),
      mk(3, { name: '', sent_at: 'lixo' }), mk(4, { id: 'nao-e-uuid' }), mk(5, { id: undefined }), null, 'texto', mk(6, { status: 'signed', signed_at: undefined })];
    return base;
  }
  const gera = (n) => Array.from({ length: n }, (_, i) => {
    const k = i % 3;
    return S ? (k === 0 ? itemS(i + 1) : k === 1 ? itemS(i + 1, { waiting: true }) : itemS(i + 1, { status: 'signed', signed_at: dia(i % 20) }))
      : (k === 0 ? itemF(i + 1) : k === 1 ? itemF(i + 1, { status: 'draft' }) : itemF(i + 1, { status: 'signed', signed_at: dia(i % 20) }));
  });
  if (nome === 'n5') return gera(5);
  if (nome === 'n200') return gera(200);
  if (nome === 'n1000') return gera(1000);
  return [];
}

/* ---- 2.1: envelopes fictícios para sign_env_list (formato do RPC real: id, name, status, created_at, completed_at, expires_at, sequential, code, signers) ---- */
const EID = (i) => 'e0000000-0000-4000-8000-' + String(i).padStart(12, '0');
const TIPOS = ['enviado', 'aguardando', 'assinado', 'recusado', 'expirado', 'cancelado'];
function geraEnvs(n) {
  const agora = Date.now(); const out = [];
  for (let i = 0; i < n; i++) {
    const tipo = TIPOS[i % 6];
    const criado = agora - (i + 1) * 5 * 3600e3;
    const sg = [0, 1, 2].map((j) => ({ id: 's0000000-0000-4000-8000-' + String(i * 3 + j).padStart(12, '0'), name: `Signatário ${String.fromCharCode(65 + j)}${i + 1}`, email: `pessoa${j}.${i + 1}@exemplo.com.br`, status: 'pending', signed_at: null }));
    let status = 'open'; let concluido = null; let vence = agora + 20 * 864e5;
    if (tipo === 'aguardando') { sg[0].status = 'signed'; sg[0].signed_at = new Date(criado + 3600e3).toISOString(); }
    if (tipo === 'assinado') { status = 'completed'; sg.forEach((x) => { x.status = 'signed'; x.signed_at = new Date(criado + 7200e3).toISOString(); }); concluido = new Date(criado + 7200e3).toISOString(); }
    if (tipo === 'recusado') { status = 'cancelled'; sg[1].status = 'declined'; }
    if (tipo === 'expirado') { status = 'expired'; vence = agora - 2 * 864e5; }
    if (tipo === 'cancelado') status = 'cancelled';
    out.push({ id: EID(i + 1), name: `Contrato ${i + 1} (${tipo})`, status, created_at: new Date(criado).toISOString(), completed_at: concluido, expires_at: new Date(vence).toISOString(), sequential: false, code: 'ABCD' + String(i).padStart(20, '0'), signers: sg });
  }
  return out;
}

/* ---- 2.2: sign_env_get. Fixtures por estado; o formato é o da M3 (signers com cpf mascarado, events com kind/at/ip/signer/hash). ---- */
const CPF_CHEIO = '44477788899';
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
function detFx(nome, id, extra) {
  const agora = Date.now(); const iso = (min) => new Date(agora + min * 60000).toISOString();
  const sg = (j, o) => ({ id: 's2000000-0000-4000-8000-' + String(j).padStart(12, '0'), name: ['Ana Exemplo', 'Bruno Exemplo', 'Carla Exemplo'][j % 3] + ' Silva', email: `pessoa${j}@exemplo.com.br`, cpf: '***.444.777-**', role: j === 0 ? 'Contratante' : '', status: 'pending', notified_at: iso(-300), viewed_at: null, signed_at: null, last_remind_at: null, declined_at: null, hash: null, decline_reason: null, ip: null, user_agent: null, ...o });
  const ev = (kind, min, j, o) => ({ kind, at: iso(min), ip: '203.0.113.9', signer: j === null ? null : ['Ana Exemplo', 'Bruno Exemplo', 'Carla Exemplo'][j % 3] + ' Silva', hash: 'h'.repeat(64), ...o });
  const e = { id, name: 'Contrato de prestação (exemplo)', message: 'Mensagem de exemplo para os signatários.', filename: 'contrato-exemplo.pdf', sha256: SHA, sequential: false, owner_name: 'Dona Exemplo', owner_email: 'dona@exemplo.com.br', status: 'open', state: 'enviado',
    created_at: iso(-600), updated_at: iso(-300), completed_at: null, cancelled_at: null, declined_at: null, expires_at: iso(20 * 1440), signers: [sg(0), sg(1)], events: [ev('created', -600, null), ev('sent', -300, 0), ev('sent', -299, 1)] };
  const ass = (j) => sg(j, { status: 'signed', viewed_at: iso(-200), signed_at: iso(-100), hash: 'f'.repeat(64), ip: '203.0.113.7', user_agent: 'Mozilla/5.0 (exemplo) Chrome/120' });
  const rec = (j, motivo) => sg(j, { status: 'declined', viewed_at: iso(-200), declined_at: iso(-90), decline_reason: motivo, ip: '203.0.113.8', user_agent: 'Mozilla/5.0 (exemplo) Firefox/121' });
  const N = {
    enviado: () => e,
    aberto: () => ({ ...e, signers: [sg(0, { viewed_at: iso(-200) }), sg(1)], events: [...e.events, ev('viewed', -200, 0)] }),
    aguardando: () => ({ ...e, state: 'aguardando', signers: [ass(0), sg(1, { viewed_at: iso(-50) })], events: [...e.events, ev('viewed', -200, 0), ev('signed', -100, 0), ev('viewed', -50, 1), ev('reminder_sent', -40, 1)], updated_at: iso(-40) }),
    assinado: () => ({ ...e, status: 'completed', state: 'assinado', completed_at: iso(-100), updated_at: iso(-100), signers: [ass(0), ass(1)], events: [...e.events, ev('viewed', -200, 0), ev('signed', -150, 0), ev('viewed', -180, 1), ev('signed', -100, 1), ev('completed', -100, null)] }),
    recusado: () => ({ ...e, status: 'cancelled', state: 'recusado', cancelled_at: iso(-90), declined_at: iso(-90), updated_at: iso(-90), signers: [sg(0), rec(1, 'Não concordo com a cláusula 4 <b>e</b> "aspas"')], events: [...e.events, ev('viewed', -200, 1), ev('declined', -90, 1)] }),
    recusadoSemMotivo: () => ({ ...N.recusado(), signers: [sg(0), rec(1, null)] }),
    cancelado: () => ({ ...e, status: 'cancelled', state: 'cancelado', cancelled_at: iso(-90), updated_at: iso(-90), events: [...e.events, ev('cancelled', -90, null)] }),
    expirado: () => ({ ...e, status: 'expired', state: 'expirado', expires_at: iso(-2 * 1440), signers: [sg(0, { viewed_at: iso(-3000) }), sg(1)] }),
    sequencial: () => ({ ...e, sequential: true, signers: [sg(0, { viewed_at: iso(-200) }), sg(1, { notified_at: null }), sg(2, { notified_at: null })] }),
    semSignatarios: () => ({ ...e, signers: [], events: [ev('created', -600, null)] }),
    umSignatario: () => ({ ...e, signers: [sg(0)], events: [ev('created', -600, null), ev('sent', -300, 0)] }),
    dez: () => ({ ...e, signers: Array.from({ length: 10 }, (_, j) => (j < 3 ? ass(j) : j === 3 ? rec(j, 'Motivo') : sg(j, j % 2 ? { viewed_at: iso(-60) } : {}))), status: 'cancelled', state: 'recusado', declined_at: iso(-90), cancelled_at: iso(-90) }),
    eventos0: () => ({ ...e, events: [] }),
    eventos5: () => ({ ...e, events: Array.from({ length: 5 }, (_, i) => ev('reminder_sent', -50 + i, i % 2)) }),
    eventos500: () => ({ ...e, events: Array.from({ length: 500 }, (_, i) => ev(i === 0 ? 'created' : 'reminder_sent', -1000 + i, i === 0 ? null : i % 2, { signer: i === 0 ? null : 'Pessoa ' + (i + 1) + ' Exemplo' })) }),
    todosKinds: () => ({ ...e, events: [ev('created', -600, null), ev('sent', -300, 0), ev('viewed', -250, 0), ev('reminder_sent', -240, 1), ev('cpf_mismatch', -230, 1, { ip: '198.51.100.77' }), ev('signed', -200, 0), ev('declined', -150, 1), ev('cancelled', -140, null), ev('completed', -130, null), ev('novo_tipo_x', -120, 0), ev('sent', -110, null), ev('viewed', -100, null), ev('signed', -90, null)] }),
    estranho: () => ({ ...e, name: 'A'.repeat(140), message: 'M'.repeat(1000) + ' <script>window.__xss=1</script>', filename: 'F<img src=x onerror=window.__xss=2>.pdf',
      signers: [sg(0, { name: 'N'.repeat(140), email: 'x'.repeat(160 - '@exemplo.com.br'.length) + '@exemplo.com.br', role: 'Papel <b>x</b> "q" 😀', ip: '203.0.113.<b>1</b>', user_agent: 'U'.repeat(400), hash: 'h'.repeat(64) }),
        sg(1, { name: 'Fulano <img src=x onerror=window.__xss=3>', status: 'declined', declined_at: iso(-90), decline_reason: 'R'.repeat(500) }), sg(2, { name: 'مرحبا بالعالم 😀 "aspas" \'simples\'', email: 'r@exemplo.com.br' })], status: 'cancelled', state: 'recusado', declined_at: iso(-90), cancelled_at: iso(-90),
      events: [ev('created', -600, null), ev('viewed', -200, 0, { signer: '<script>window.__xss=4</script>' }), ev('declined', -90, 1, { signer: 'Fulano <img src=x onerror=window.__xss=3>' })] }),
    semM3: () => { const x = N.enviado(); for (const k of ['updated_at', 'declined_at', 'state']) delete x[k]; x.signers = x.signers.map((o) => { const y = { ...o }; delete y.last_remind_at; delete y.declined_at; return y; }); return x; },
    servidorAntigo: () => ({ ...e, signers: [sg(0, { cpf: CPF_CHEIO }), sg(1, { cpf: '444.777.888-99' })] }),
    indevidos: () => ({ ...e, pdf_b64: 'JVBERi0xLjQK'.repeat(10), cpf: CPF_CHEIO, signers: [sg(0, { cpf: '***.444.777-**', cpf_full: CPF_CHEIO, pdf_b64: 'JVBERi0xLjQK' })] }),
  };
  const f = N[nome];
  return { ...(f ? f() : e), id, ...(extra || {}) };
}
const CPF_INDEVIDO = '00011122233';
function envsEstranhos() {
  const agora = Date.now(); const iso = (dias) => new Date(agora + dias * 864e5).toISOString();
  const base = (i, extra) => ({ id: EID(900 + i), name: 'Documento ' + i, status: 'open', created_at: iso(-i), completed_at: null, expires_at: iso(10), sequential: false, code: 'X'.repeat(24), signers: [{ id: 's9' + i, name: 'Pessoa Exemplo', email: 'pessoa@exemplo.com.br', status: 'pending', signed_at: null }], ...extra });
  const emailLongo = 'x'.repeat(160 - '@exemplo.com.br'.length) + '@exemplo.com.br';
  return [
    base(1, { name: '<script>window.__xss=1</script>' }),
    base(2, { name: 'Contrato "aspas" e \'simples\' & <b>negrito</b> 😀 emoji', signers: [{ id: 'sa', name: 'Fulano <img src=x onerror=window.__xss=2>', email: 'f@exemplo.com.br', status: 'signed', signed_at: iso(-1) }] }),
    base(3, { name: 'عقد الإيجار مع Fulano 2026', signers: [{ id: 'sb', name: 'مرحبا بالعالم', email: 'r@exemplo.com.br', status: 'pending', signed_at: null }] }),
    base(4, { name: 'A'.repeat(140) }),
    base(5, { name: 'E-mail de 160 caracteres', signers: [{ id: 'sc', name: '', email: emailLongo, status: 'pending', signed_at: null }] }),
    base(6, { name: 'Dez signatários', signers: Array.from({ length: 10 }, (_, j) => ({ id: 'sd' + j, name: 'Signatário Número ' + (j + 1) + ' com Nome Comprido', email: 'p' + j + '@exemplo.com.br', status: j < 3 ? 'signed' : 'pending', signed_at: j < 3 ? iso(-1) : null })) }),
    base(7, { name: 'Com cpf indevido', cpf: CPF_INDEVIDO, signers: [{ id: 'se', name: 'Pessoa Com Cpf', email: 'c@exemplo.com.br', cpf: CPF_INDEVIDO, status: 'pending', signed_at: null }] }),
    base(8, { id: 'nao-e-uuid', name: 'Id fora do formato UUID' }),
    base(9, { name: '', created_at: 'lixo', signers: null }),
    base(10, { name: 'Status desconhecido', status: 'weird' }),
    base(11, { name: 'Aberto já vencido (relógio local)', expires_at: iso(-1) }),
    base(12, { name: 'Concluído com validade vencida', status: 'completed', completed_at: iso(-3), expires_at: iso(-2), signers: [{ id: 'sf', name: 'Pessoa Final', email: 'z@exemplo.com.br', status: 'signed', signed_at: iso(-3) }] }),
  ];
}
const listaBase = (m) => (m === undefined ? geraEnvs(3) : typeof m === 'number' ? geraEnvs(m) : m === 'estranho' ? envsEstranhos() : m);
let listaEnvs = listaBase; /* redefinida em create() para incluir os envelopes criados pelo envio */
/* ---- Parte 2 (2.0), só no modo memória: sign_env_page (cursor created_at desc, id desc; filtro de estado e busca; total/counts só na 1ª página) e sign_env_signer_cpf ----
   O estado segue a mesma precedência de lib/status.js e de _sign_env_state no banco (a paridade é testada em t-p2-db.cjs e t-status.cjs). */
const ESTADOS = ['enviado', 'aguardando', 'assinado', 'recusado', 'expirado', 'cancelado'];
function estadoDe(e) {
  const sg = Array.isArray(e && e.signers) ? e.signers.filter((s) => s && typeof s === 'object') : [];
  if (sg.some((s) => s.status === 'declined')) return 'recusado';
  if (e.status === 'completed') return 'assinado';
  if (e.status === 'cancelled') return 'cancelado';
  if (e.status === 'expired') return 'expirado';
  if (e.status !== 'open') return null;
  const v = Date.parse(e.expires_at);
  if (Number.isFinite(v) && v < Date.now()) return 'expirado';
  return sg.some((s) => s.status === 'signed') ? 'aguardando' : 'enviado';
}
const normQ = (x) => String(x || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function paginaEnvs(lista, a) {
  const lim = Math.min(Math.max(Number.isFinite(a.p_limit) ? a.p_limit : 50, 1), 100);
  const todos = (Array.isArray(lista) ? lista : []).map((e) => ({ ...e, state: estadoDe(e) })).sort((x, y) => (y.created_at > x.created_at ? 1 : y.created_at < x.created_at ? -1 : y.id > x.id ? 1 : -1));
  const q = normQ(a.p_q).slice(0, 100);
  const casa = (e) => !q || normQ(e.name).includes(q) || (e.signers || []).some((s) => normQ((s && s.name) + ' ' + (s && s.email)).includes(q));
  let r = todos.filter((e) => (!a.p_status || e.state === a.p_status) && casa(e));
  if (a.p_after_created) r = r.filter((e) => e.created_at < a.p_after_created || (e.created_at === a.p_after_created && e.id < a.p_after_id));
  const items = r.slice(0, lim);
  const mais = r.length > lim;
  const primeira = !a.p_after_created;
  const counts = {}; for (const s of ESTADOS) counts[s] = todos.filter((e) => e.state === s).length;
  return { items, next: mais ? { created_at: items[items.length - 1].created_at, id: items[items.length - 1].id } : null, total: primeira ? r.length : null, counts: primeira ? counts : null };
}

function create(opts = {}) {
  const pgdb = opts.pg || null;
  let pool = null;
  if (pgdb) {
    if (!Pool) throw new Error('modo repasse precisa do pacote pg: rode "npm i" em scripts/sign-local/testes');
    pool = new Pool({ host: '127.0.0.1', port: Number(process.env.PGPORT) || 54350, user: 'postgres', database: pgdb, max: 12 });
    pool.on('error', () => {});
  }
  const state = {
    users: new Map(),
    rpcMs: [],
    mode: {},
    log: [],
  };
  const seed = () => {
    state.users.clear();
    state.users.set('ok@teste.example', { id: 'u-1', email: 'ok@teste.example', password: 'senha-correta-1', confirmed: true, onboarding_done: false });
    state.users.set('pronto@teste.example', { id: 'u-2', email: 'pronto@teste.example', password: 'senha-correta-1', confirmed: true, onboarding_done: true });
    state.users.set('pendente@teste.example', { id: 'u-3', email: 'pendente@teste.example', password: 'senha-correta-1', confirmed: false, onboarding_done: false });
    state.mode = {}; state.log.length = 0;
    state.calls = { recover: [], update: 0, logout: [], user: 0, n: {}, factors: { enroll: [], verify: [], delete: [] } };
    state.totp = '123456'; state.facN = 0; state.chN = 0; state.signedIn = 0;
    state.users.set('mfa@teste.example', { id: 'u-4', email: 'mfa@teste.example', password: 'senha-correta-1', confirmed: true, onboarding_done: true, factors: [{ id: 'f-seed', friendly_name: 'Aplicativo autenticador', factor_type: 'totp', status: 'verified', created_at: new Date().toISOString(), updated_at: '2026-10-05T14:30:00.000Z', secret: 'JBSWY3DPEHPK3PXP' }] });
    state.recUsed = new Set(); state.recN = 0;
    state.envCreated = []; state.idemMap = new Map(); state.createN = 0;
    state.inbox = { reads: [], links: [], tokens: [] };
    state.act = { remind: {}, cancelled: {}, tokens: [], calls: [], signerEnv: {}, signerLast: {}, signerName: {}, ev: {}, semConvite: {}, convidado: {} };
  };
  seed();
  const itemCriado = (e) => ({ id: e.id, name: e.name, status: 'open', created_at: e.created_at, completed_at: null, expires_at: new Date(Date.parse(e.created_at) + e.expires_days * 864e5).toISOString(), sequential: e.sequential, code: e.pdfSha.slice(0, 24),
    signers: e.signers.map((x, i) => ({ id: 's1000000-0000-4000-8000-' + String(e.n * 20 + i).padStart(12, '0'), name: x.name, email: x.email, status: 'pending', signed_at: null })) });
  listaEnvs = (m) => { const b = listaBase(m); return Array.isArray(b) ? state.envCreated.map(itemCriado).concat(b) : b; };

  const userObj = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.confirmed ? new Date().toISOString() : null, phone: '', app_metadata: { provider: 'email' }, user_metadata: u.meta || {}, identities: [{}], created_at: new Date().toISOString(), last_sign_in_at: u.last_sign_in_at || null, factors: (u.factors || []).map((f) => ({ id: f.id, friendly_name: f.friendly_name, factor_type: f.factor_type, status: f.status, created_at: f.created_at, updated_at: f.updated_at })) });
  const session = (u, aal = 'aal1') => {
    const now = Math.floor(Date.now() / 1000);
    const amr = aal === 'aal2' ? [{ method: 'totp', timestamp: now }, { method: 'password', timestamp: now - 5 }] : [{ method: 'password', timestamp: now }];
    const claims = { sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', aal, amr, exp: now + 3600, iat: now, session_id: 'local' };
    return { access_token: jwt(claims), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: Buffer.from(JSON.stringify({ id: u.id, aal })).toString('base64url'), user: userObj(u) };
  };
  const hasVerified = (u) => !!(u && (u.factors || []).some((f) => f.status === 'verified'));
  const send0 = (res, status, body, extra = {}) => send(res, status, body, extra);
  const send = (res, status, body, extra = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', ...extra }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const authErr = (res, msg, code, error_code) => send(res, code, { code, error_code, msg, message: msg, error: error_code, error_description: msg });
  const byId = (id) => [...state.users.values()].find((u) => u.id === id);
  const rl = (res) => authErr(res, 'Rate limit exceeded', 429, 'over_request_rate_limit');

  /* ---- repasse ao Postgres local (só com pool) ---- */
  const fnTypes = new Map();
  async function fnInfo(name, keys) {
    const k = name + '|' + [...keys].sort().join(',');
    if (fnTypes.has(k)) return fnTypes.get(k);
    const r = await pool.query(`select p.proargnames, array(select format_type(t, null) from unnest(p.proargtypes) t) as types, p.pronargs, p.pronargdefaults, p.proretset
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [name]);
    const cand = r.rows.find((f) => { const names = (f.proargnames || []).slice(0, f.pronargs); return keys.every((x) => names.includes(x)) && f.pronargs - f.pronargdefaults <= keys.length; });
    fnTypes.set(k, cand || null);
    return cand || null;
  }
  const lit = (v, type) => (v === null || v === undefined ? null : type === 'jsonb' || type === 'json' || typeof v === 'object' ? JSON.stringify(v) : String(v));
  async function rpcPg(req, res, name, body, tok) {
    const claims = parse(tok);
    const user = claims && claims.sub && byId(claims.sub);
    const m = state.mode;
    if (m.rpcDrop && m.rpcDrop[name]) return req.socket.destroy();
    if (m.rpcDelay && m.rpcDelay[name]) await new Promise((r) => setTimeout(r, m.rpcDelay[name]));
    if (m.rpcFail && m.rpcFail[name]) return send(res, m.rpcFail[name].status, m.rpcFail[name].body);
    if (m.expired && claims) return send(res, 401, { code: 'PGRST303', message: 'JWT expired', details: null, hint: null });
    const role = user ? 'authenticated' : 'anon';
    const keys = Object.keys(body || {});
    const f = await fnInfo(name, keys);
    if (!f) return send(res, 404, { code: 'PGRST202', message: `Could not find the function public.${name}(${keys.join(', ')}) in the schema cache`, details: null, hint: null });
    const names = (f.proargnames || []).slice(0, f.pronargs);
    const args = keys.map((k, i) => `${k} => $${i + 1}::${f.types[names.indexOf(k)]}`);
    const vals = keys.map((k) => lit(body[k], f.types[names.indexOf(k)]));
    const call = `public.${name}(${args.join(', ')})`;
    const sql = f.proretset ? `select coalesce(jsonb_agg(to_jsonb(x)), '[]') as r from ${call} x` : `select to_jsonb(${call}) as r`;
    const jwtClaims = role === 'anon' ? { role: 'anon' } : { sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', aal: claims.aal || 'aal1' };
    const c = await pool.connect();
    const t0 = process.hrtime.bigint();
    try {
      await c.query('begin');
      await c.query('select set_config($1, $2, true)', ['request.jwt.claims', JSON.stringify(jwtClaims)]);
      await c.query('set local role ' + role);
      const r = await c.query(sql, vals);
      await c.query('commit');
      state.rpcMs.push({ fn: name, ms: Number(process.hrtime.bigint() - t0) / 1e6 });
      if (m.rpcCommitThenDrop && m.rpcCommitThenDrop[name]) return req.socket.destroy(); /* processou e gravou; o cliente não vê a resposta */
      send(res, 200, r.rows[0].r);
    } catch (e) {
      await c.query('rollback').catch(() => {});
      const status = e.code === '42501' ? (role === 'anon' ? 401 : 403) : 400;
      send(res, status, { code: e.code || 'P0001', message: e.message, details: e.detail || null, hint: e.hint || null });
    } finally { c.release(); }
  }

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return send(res, 204);
    const url = new URL(req.url, 'http://x');
    let raw = ''; for await (const ch of req) raw += ch;
    const body = raw ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : {};
    const p = url.pathname;
    if (p.startsWith('/__')) {
      if (p === '/__log') return send(res, 200, state.log.splice(0));
      return send(res, 404, {});
    }
    state.log.push({ method: req.method, path: p, query: url.search, body: p === '/rest/v1/rpc/sign_env_create' ? { redigido: true } : body, auth: !!req.headers.authorization });
    { const k = req.method + ' ' + p.replace(/\/factors\/[^/]+/, '/factors/:id') + (p === '/auth/v1/logout' ? '?scope=' + (url.searchParams.get('scope') || 'global') : ''); state.calls.n[k] = (state.calls.n[k] || 0) + 1; }
    if (p === '/rest/v1/rpc/sign_env_create') state.calls.createLen = (state.calls.createLen || []).concat(Buffer.byteLength(raw)); /* tamanho do corpo do envio (nunca o conteúdo) */
    if (state.mode.down) return req.socket.destroy();
    if (state.mode.delay) await new Promise((r) => setTimeout(r, state.mode.delay));
    const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
    try {
      if (p === '/auth/v1/token') {
        const gt = url.searchParams.get('grant_type');
        if (gt === 'password') {
          if (state.mode.rl429 && state.mode.rl429.token) return rl(res);
          const u = state.users.get(String(body.email || '').toLowerCase());
          let okPw = !!u && u.password === body.password;
          if (u && pool) okPw = (await pool.query('select encrypted_password = extensions.crypt($2, encrypted_password) as ok from auth.users where id = $1', [u.id, String(body.password || '')])).rows[0].ok;
          if (!u || !okPw) return authErr(res, 'Invalid login credentials', 400, 'invalid_credentials');
          if (!u.confirmed) return authErr(res, 'Email not confirmed', 400, 'email_not_confirmed');
          u.last_sign_in_at = new Date().toISOString(); state.signedIn += 1;
          return send(res, 200, session(u));
        }
        if (gt === 'refresh_token') {
          let rt; try { rt = JSON.parse(Buffer.from(body.refresh_token, 'base64url').toString()); } catch { return authErr(res, 'Invalid Refresh Token', 400, 'refresh_token_not_found'); }
          const u = byId(rt.id);
          return u ? send(res, 200, session(u, rt.aal || 'aal1')) : authErr(res, 'Invalid Refresh Token', 400, 'refresh_token_not_found');
        }
      }
      if (p === '/auth/v1/signup') {
        if (state.mode.rl429 && state.mode.rl429.signup) return rl(res);
        if (!body.password || body.password.length < 6) return authErr(res, 'Password should be at least 6 characters.', 422, 'weak_password');
        const email = String(body.email || '').toLowerCase();
        const ex = state.users.get(email);
        if (ex) {
          if (state.mode.revealExisting) return authErr(res, 'User already registered', 422, 'user_already_exists');
          return send(res, 200, userObj({ ...ex, id: 'u-fake', confirmed: false }));
        }
        const u = { id: 'u-' + (state.users.size + 1), email, password: body.password, confirmed: !!state.mode.autoConfirm, onboarding_done: false, meta: body.data || {} };
        state.users.set(email, u);
        return send(res, 200, state.mode.autoConfirm ? session(u) : userObj(u));
      }
      if (p === '/auth/v1/resend') {
        if (state.mode.rl429 && state.mode.rl429.resend) return rl(res);
        return send(res, 200, { message_id: 'x' });
      }
      if (p === '/auth/v1/recover') {
        if (state.mode.rl429 && state.mode.rl429.recover) return rl(res);
        const email = String(body.email || '').toLowerCase();
        state.calls.recover.push({ email, redirect_to: url.searchParams.get('redirect_to') });
        if (state.mode.revealExisting && !state.users.get(email)) return authErr(res, 'User not found', 400, 'user_not_found');
        return send(res, 200, {});
      }
      if (p === '/auth/v1/user' && req.method === 'PUT') {
        if (state.mode.rl429 && state.mode.rl429.update) return rl(res);
        if (state.mode.updateDown) return req.socket.destroy();
        const c = parse(tok);
        const u = c && byId(c.sub);
        if (state.mode.expired || !u) return authErr(res, 'invalid JWT', 401, 'bad_jwt');
        if (hasVerified(u) && c.aal !== 'aal2') return authErr(res, 'AAL2 session is required to update email or password when MFA is enabled.', 400, 'insufficient_aal');
        if (state.mode.weak) return send(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password is known to be weak and easy to guess, please choose a different one.', weak_password: { reasons: ['pwned'] } });
        const pw = String(body.password || '');
        if (state.mode.same || (u.password && pw === u.password)) return authErr(res, 'New password should be different from the old password.', 422, 'same_password');
        if (pw.length < 6) return authErr(res, 'Password should be at least 6 characters.', 422, 'weak_password');
        state.calls.update += 1;
        u.password = pw;
        if (pool) await pool.query(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf')) where id = $1`, [u.id, pw]);
        return send(res, 200, userObj(u));
      }
      if (p === '/auth/v1/factors' && req.method === 'POST') {
        const c = parse(tok); const u = c && byId(c.sub);
        if (!u) return authErr(res, 'invalid JWT', 401, 'bad_jwt');
        if (state.mode.enrollDown) return req.socket.destroy();
        if (state.mode.rl429 && state.mode.rl429.enroll) return rl(res);
        if (state.mode.mfa500 && state.mode.mfa500.enroll) return send(res, 500, { message: 'boom' });
        const id = 'f-' + (++state.facN); const secret = 'JBSWY3DPEHPK3P' + String(10 + state.facN);
        u.factors = u.factors || [];
        u.factors.push({ id, friendly_name: body.friendly_name, factor_type: body.factor_type, status: 'unverified', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), secret });
        state.calls.factors.enroll.push({ id, friendly_name: body.friendly_name, factor_type: body.factor_type, issuer: body.issuer });
        const svg = '<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 192 192"><rect width="192" height="192" fill="#fff"/><path d="M16 16h48v48H16zM128 16h48v48h-48zM16 128h48v48H16zM88 88h16v16H88zM120 120h40v16h-40z" fill="#000"/></svg>';
        return send(res, 200, { id, type: 'totp', friendly_name: body.friendly_name, totp: { qr_code: svg, secret, uri: 'otpauth://totp/Lottus:' + u.email + '?secret=' + secret } });
      }
      const mf = p.match(/^\/auth\/v1\/factors\/([^/]+)(\/challenge|\/verify)?$/);
      if (mf) {
        const c = parse(tok); const u = c && byId(c.sub);
        if (!u) return authErr(res, 'invalid JWT', 401, 'bad_jwt');
        const f = (u.factors || []).find((x) => x.id === mf[1]);
        const kind = mf[2] ? mf[2].slice(1) : 'unenroll';
        if (state.mode.rl429 && state.mode.rl429[kind]) return rl(res);
        if (state.mode.mfa500 && state.mode.mfa500[kind]) return send(res, 500, { message: 'boom' });
        if (!f) return authErr(res, 'MFA factor not found', 404, 'mfa_factor_not_found');
        if (kind === 'challenge' && req.method === 'POST') return send(res, 200, { id: 'ch-' + (++state.chN), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
        if (kind === 'verify' && req.method === 'POST') {
          state.calls.factors.verify.push({ id: f.id, challenge_id: body.challenge_id });
          if (String(body.code || '') !== state.totp) return authErr(res, 'Invalid TOTP code entered', 400, 'mfa_verification_failed');
          if (f.status !== 'verified') { f.status = 'verified'; f.updated_at = new Date().toISOString(); }
          return send(res, 200, session(u, 'aal2'));
        }
        if (kind === 'unenroll' && req.method === 'DELETE') {
          if (f.status === 'verified' && c.aal !== 'aal2') return authErr(res, 'AAL2 session is required to unenroll a verified factor', 403, 'insufficient_aal');
          u.factors = u.factors.filter((x) => x.id !== f.id);
          state.calls.factors.delete.push({ id: f.id, was: f.status });
          return send(res, 200, { id: f.id });
        }
      }
      if (p === '/auth/v1/user') {
        state.calls.user += 1;
        if (state.mode.userFail) return authErr(res, 'boom', state.mode.userFail, 'unexpected_failure');
        const c = parse(tok);
        const u = c && byId(c.sub);
        /* link de recuperação: o token (claim rec) vale uma vez; a 1ª leitura o consome e a 2ª já é "link usado" */
        if (u && c.rec && !state.mode.recReuse) { if (state.recUsed.has('rec:' + c.rec)) return authErr(res, 'invalid JWT', 401, 'bad_jwt'); state.recUsed.add('rec:' + c.rec); }
        return u ? send(res, 200, userObj(u)) : authErr(res, 'invalid JWT', 401, 'bad_jwt');
      }
      if (p === '/auth/v1/logout') {
        const scope = url.searchParams.get('scope') || 'global';
        state.calls.logout.push(scope);
        if (state.mode.others500 && scope === 'others') return send(res, 500, { message: 'boom' });
        const lm = state.mode.logout && state.mode.logout[scope];
        if (lm === 'abort') return req.socket.destroy();
        if (lm && lm !== 204) { if (lm === 200) return send(res, 200, {}); if (lm === 429) return rl(res); return authErr(res, 'logout ' + lm, lm, 'session_not_found'); }
        return send(res, 204);
      }
      if (p === '/functions/v1/sign-cert-validate') {
        const m = state.mode.certEdge;
        if (m === 'down') return req.socket.destroy();
        if (m === 'timeout') return; /* nunca responde: o cliente desiste pelo próprio limite de tempo */
        if (m === '404') return send(res, 404, { message: 'Function not found' });
        if (m === '500') return send(res, 500, { message: 'boom' });
        if (req.method === 'GET') return send(res, 200, { ok: true });
        const claims = parse(tok); const u = claims && byId(claims.sub);
        if (!u || !pool) return send(res, 401, { ok: false, error: 'unauthorized' });
        let cert; try { cert = JSON.parse(Buffer.from(String(body.signed_b64 || ''), 'base64').toString('utf8')); } catch { return send(res, 200, { ok: false, error: 'cert_chain_invalid' }); }
        try { await pool.query('select public._sign_cert_save($1::uuid, $2::jsonb)', [u.id, JSON.stringify({ ...cert, nonce: body.nonce })]); return send(res, 200, { ok: true }); } catch (e) { return send(res, 200, { ok: false, error: String(e.message) }); }
      }
      if (pool && p.startsWith('/rest/v1/rpc/')) return await rpcPg(req, res, p.slice('/rest/v1/rpc/'.length), body, tok);
      if (p === '/rest/v1/rpc/sign_env_create') {
        const m = state.mode; const c = parse(tok); const u = c && byId(c.sub);
        state.createN += 1;
        const falha = (status, msg, details) => send(res, status, { code: status === 400 ? 'P0001' : status === 403 ? '42501' : 'PGRST301', message: msg, details: details || null, hint: null });
        if (m.createDelay) await new Promise((r) => setTimeout(r, m.createDelay));
        let modo = m.createFail;
        if (modo !== undefined && m.createFailN !== undefined) { if (m.createFailN <= 0) modo = undefined; else m.createFailN -= 1; }
        if (modo === 'abort') return req.socket.destroy();
        if (modo === 401 || !u) return send(res, 401, { code: 'PGRST301', message: 'JWT expired', details: null, hint: null });
        if (modo === 403) return falha(403, 'permission denied for function sign_env_create');
        if (modo === 'c42501') return send(res, 400, { code: '42501', message: 'permission denied for function sign_env_create', details: null, hint: null }); /* C2b-2: 42501 no corpo de um erro 400 */
        if (modo === 429) return send(res, 429, { message: 'Too Many Requests' });
        if (modo === 500) return send(res, 500, { message: 'boom' });
        const COD = ['identity_required', 'plan_limit', 'daily_limit', 'account_suspended', 'invalid_pdf', 'invalid_name', 'invalid_signers', 'invalid_signer', 'duplicate_signer', 'profile_incomplete', 'sha256_mismatch', 'email_not_confirmed', 'not_authenticated', 'aal2_required'];
        if (COD.includes(modo)) return falha(400, modo, ['invalid_signer', 'duplicate_signer'].includes(modo) ? String(m.createFailIndex || 1) : null);
        if (!u.confirmed) return falha(400, 'email_not_confirmed');
        const p = (body && body.p) || {};
        const b64 = String(p.pdf_b64 || '');
        const raw64 = Buffer.from(b64, 'base64');
        if (raw64.length > 10485760 || raw64.slice(0, 5).toString('latin1') !== '%PDF-') return falha(400, 'invalid_pdf');
        if (!Array.isArray(p.signers) || p.signers.length < 1 || p.signers.length > 10) return falha(400, 'invalid_signers');
        const pdfSha = require('crypto').createHash('sha256').update(raw64).digest('hex');
        const fp = JSON.stringify([pdfSha, p.name, p.message || '', !!p.sequential, p.expires_days, p.signers.map((x) => [x.name, x.email, x.cpf, x.role || ''])]);
        if (p.idem && state.idemMap.has(p.idem)) {
          const prev = state.idemMap.get(p.idem);
          if (prev.fp !== fp) return falha(400, 'idem_mismatch');
          return send(res, 200, { id: prev.id, sha256: prev.sha, replayed: true });
        }
        if (modo === 'badBody') return send(res, 200, 'ok'); /* 200 ilegível e NADA criado (o caso de commit seguido de resposta ilegível é o commitThenAbort) */
        const n = state.envCreated.length + 1;
        const id = 'c0000000-0000-4000-8000-' + String(n).padStart(12, '0');
        state.envCreated.push({ n, id, name: p.name, filename: p.filename, message: p.message, sequential: p.sequential, expires_days: p.expires_days, signers: p.signers.map((x, i) => ({ name: x.name, email: x.email, cpf: x.cpf, role: x.role, ordem: i + 1 })), idem: p.idem, pdfSha, pdfBytes: raw64.length, created_at: new Date().toISOString(), keys: Object.keys(p).sort(), signerKeys: p.signers.map((x) => Object.keys(x).sort().join()) });
        if (p.idem) state.idemMap.set(p.idem, { id, sha: pdfSha, fp });
        if (modo === 'commitThenAbort') return req.socket.destroy();
        return send(res, 200, { id, sha256: modo === 'shaWrong' ? '0'.repeat(64) : pdfSha, replayed: false });
      }
      if (p === '/rest/v1/rpc/sign_env_get') {
        const m = state.mode; const c = parse(tok); const u = c && byId(c.sub); const pid = String((body || {}).p_id || '');
        const A = state.act;
        /* 2.6: is_me, aprende signerEnv/signerLast e aplica o estado das ações (lembrar, cancelar) sobre qualquer resposta 200 de objeto */
        const send = (rs, st, b, ex) => {
          if (st === 200 && b && typeof b === 'object' && Array.isArray(b.signers)) {
            b = JSON.parse(JSON.stringify(b)); const eid = pid; /* o estado das ações é por id da ROTA (o do servidor real é o mesmo do envelope) */
            const im = m.isMe === 'ultimo' ? b.signers.length - 1 : m.isMe;
            b.signers.forEach((sg, k) => { if (sg && typeof sg === 'object') { A.signerEnv[sg.id] = eid; A.signerName[sg.id] = sg.name; if (!A.signerLast[sg.id]) A.signerLast[sg.id] = sg.last_remind_at || null; if (im !== undefined) sg.is_me = k === im; const r = A.remind[eid + '|' + sg.id]; if (r) sg.last_remind_at = r; if (sg.notified_at === null && sg.status === 'pending' && !A.convidado[eid + '|' + sg.id]) A.semConvite[sg.id] = true; const cv = A.convidado[eid + '|' + sg.id]; if (cv) { sg.notified_at = cv; sg.invite_block = null; sg.invite_retry_at = null; } } });
            if (A.cancelled[eid]) { b.status = 'cancelled'; b.state = b.state === 'assinado' ? b.state : 'cancelado'; b.cancelled_at = A.cancelled[eid]; b.updated_at = A.cancelled[eid]; }
            const extra = (A.ev[eid] || []).map((x) => ({ ...x }));
            if (extra.length && Array.isArray(b.events)) b.events = b.events.concat(extra);
          }
          return send0(rs, st, b, ex);
        };
        state.getN = (state.getN || 0) + 1;
        if (m.getDelay) await new Promise((r) => setTimeout(r, m.getDelay));
        let modo = m.getFail;
        if (modo !== undefined && m.getFailN !== undefined) { if (m.getFailN <= 0) modo = undefined; else m.getFailN -= 1; }
        if (modo === 'abort') return req.socket.destroy();
        if (modo === 401 || !u) return send(res, 401, { code: 'PGRST301', message: 'JWT expired', details: null, hint: null });
        if (modo === 403) return send(res, 403, { code: '42501', message: 'permission denied for function sign_env_get', details: null, hint: null });
        if (modo === 429) return send(res, 429, { message: 'Too Many Requests' });
        if (modo === 500) return send(res, 500, { message: 'boom' });
        if (['not_authenticated', 'not_found', 'email_not_confirmed', 'aal2_required'].includes(modo)) return send(res, 400, { code: 'P0001', message: modo, details: null, hint: null });
        if (!u.confirmed) return send(res, 400, { code: 'P0001', message: 'email_not_confirmed', details: null, hint: null });
        if (hasVerified(u) && c.aal !== 'aal2') return send(res, 400, { code: 'P0001', message: 'aal2_required', details: null, hint: null });
        if (modo === 'badBody') return send(res, 200, 'ok');
        let sel = m.getSeq ? m.getSeq[Math.min(state.getN, m.getSeq.length) - 1] : m.get;
        if (typeof sel === 'function') sel = sel(pid, state.getN);
        if (sel === 'falha500') return send(res, 500, { message: 'boom' });
        if (typeof sel === 'string') return send(res, 200, detFx(sel, pid));
        if (sel && typeof sel === 'object') return send(res, 200, { ...sel, id: sel.id || pid });
        const criado = state.envCreated.find((x) => x.id === pid);
        if (criado) {
          const it = itemCriado(criado);
          return send(res, 200, { ...detFx('enviado', pid), name: criado.name, filename: criado.filename, message: criado.message || null, sequential: !!criado.sequential, sha256: criado.pdfSha, created_at: criado.created_at, expires_at: it.expires_at,
            signers: criado.signers.map((x, i) => ({ ...detFx('enviado', pid).signers[0], id: it.signers[i].id, name: x.name, email: x.email, role: x.role || '', notified_at: criado.created_at })), events: [{ kind: 'created', at: criado.created_at, ip: null, signer: null, hash: 'h' }] });
        }
        const li = listaEnvs(m.env).find((x) => x && x.id === pid);
        if (li) return send(res, 200, { ...detFx('enviado', pid), name: li.name, status: li.status, state: estadoDe(li), created_at: li.created_at, completed_at: li.completed_at, expires_at: li.expires_at, sequential: !!li.sequential,
          signers: (li.signers || []).map((x, i) => ({ ...detFx('enviado', pid).signers[0], id: x.id, name: x.name, email: x.email, status: x.status, signed_at: x.signed_at, notified_at: li.created_at, role: '' })) });
        return send(res, 400, { code: 'P0001', message: 'not_found', details: null, hint: null });
      }
      if (state.mode.inbox && (p === '/rest/v1/rpc/sign_env_inbox' || p === '/rest/v1/rpc/sign_my_documents' || p === '/rest/v1/rpc/sign_env_my_link' || p === '/rest/v1/rpc/sign_my_link')) { /* 2.8 */
        const fn = p.split('/').pop(); const m = state.mode; const I = state.inbox; const c = parse(tok); const u = c && byId(c.sub);
        const origem = fn === 'sign_env_inbox' || fn === 'sign_env_my_link' ? 'sign' : 'fundos';
        const err = (msg) => send(res, 400, { code: 'P0001', message: msg, details: null, hint: null });
        const falha = (modo) => {
          if (modo === 'abort') return req.socket.destroy();
          if (modo === 401) return send(res, 401, { code: 'PGRST301', message: 'JWT expired', details: null, hint: null });
          if (modo === 403) return send(res, 403, { code: '42501', message: 'permission denied for function ' + fn, details: null, hint: null });
          if (modo === 429) return send(res, 429, { message: 'Too Many Requests' });
          if (modo === 500) return send(res, 500, { message: 'boom' });
          return err(String(modo));
        };
        if (fn === 'sign_env_inbox' || fn === 'sign_my_documents') {
          const rd = { fn, n: I.reads.filter((x) => x.fn === fn).length + 1, t0: Date.now(), t1: 0 }; I.reads.push(rd);
          const d = (m.inboxDelay || {})[origem]; if (d) await new Promise((r) => setTimeout(r, d));
          rd.t1 = Date.now();
          let modo = (m.inboxFail || {})[origem];
          if (modo !== undefined && m.inboxFailN && m.inboxFailN[origem] !== undefined) { if (m.inboxFailN[origem] <= 0) modo = undefined; else m.inboxFailN[origem] -= 1; }
          if (modo !== undefined && modo !== 'badBody') return falha(modo);
          if (!u) return falha(401);
          if (!u.confirmed) return err('email_not_confirmed');
          if (hasVerified(u) && c.aal !== 'aal2') return err('aal2_required');
          if (modo === 'badBody') return send(res, 200, { nao: 'lista' });
          const src = origem === 'sign' ? m.inboxSign : m.inboxFundos;
          return send(res, 200, typeof src === 'function' ? src(rd.n) : inboxFx(origem, src === undefined ? 'vazio' : src));
        }
        const arg = String((body || {}).p_signer || '');
        I.links.push({ fn, body: JSON.parse(JSON.stringify(body || {})), t: Date.now() });
        if (m.inboxLinkDelay) await new Promise((r) => setTimeout(r, m.inboxLinkDelay));
        let modo = (m.inboxLink || {})[origem] || 'ok';
        if (modo !== 'ok' && m.inboxLinkN !== undefined) { if (m.inboxLinkN <= 0) modo = 'ok'; else m.inboxLinkN -= 1; }
        if (modo !== 'ok' && !['badBody', 'prefixo', 'curto', 'maiuscula'].includes(modo)) return falha(modo);
        if (!u) return falha(401);
        const pre = origem === 'sign' ? 'env_' : 'col_'; const hex = require('crypto').randomBytes(32).toString('hex');
        const tk = modo === 'badBody' ? undefined : modo === 'prefixo' ? (origem === 'sign' ? 'col_' : 'env_') + hex : modo === 'curto' ? pre + hex.slice(0, 63) : modo === 'maiuscula' ? pre + hex.toUpperCase() : pre + hex;
        if (tk) I.tokens.push(tk);
        return send(res, 200, tk === undefined ? {} : { token: tk });
      }
      if (p === '/rest/v1/rpc/sign_env_remind' || p === '/rest/v1/rpc/sign_env_cancel' || p === '/rest/v1/rpc/sign_env_my_link') { /* 2.6 */
        const fn = p.split('/').pop(); const m = state.mode; const A = state.act; const c = parse(tok); const u = c && byId(c.sub);
        const arg = String((body || {}).p_signer || (body || {}).p_id || '');
        const call = { fn, arg, t0: Date.now(), t1: 0 }; A.calls.push(call);
        const fim = (st, b) => { call.t1 = Date.now(); return send(res, st, b); };
        const err = (msg, det) => fim(400, { code: 'P0001', message: msg, details: det || null, hint: null });
        if (m.actDelay) await new Promise((r) => setTimeout(r, m.actDelay));
        let modo = m.actFail;
        if (modo !== undefined && m.actFailOnly && m.actFailOnly !== fn) modo = undefined;
        if (modo !== undefined && m.actFailAt !== undefined && A.calls.filter((x) => x.fn === fn).length !== m.actFailAt) modo = undefined;
        if (modo !== undefined && m.actFailN !== undefined) { if (m.actFailN <= 0) modo = undefined; else m.actFailN -= 1; }
        if (modo === 'abort') { call.t1 = Date.now(); return req.socket.destroy(); }
        if (modo === 401 || !u) return fim(401, { code: 'PGRST301', message: 'JWT expired', details: null, hint: null });
        if (modo === 403) return fim(403, { code: '42501', message: 'permission denied for function ' + fn, details: null, hint: null });
        if (modo === 'email_limit_dest' || modo === 'email_limit_owner') return err('email_limit', modo === 'email_limit_owner' ? 'owner' : 'dest');
        if (modo === 429) return fim(429, { message: 'Too Many Requests' });
        if (modo === 500) return fim(500, { message: 'boom' });
        if (['too_soon', 'not_open', 'not_your_turn', 'not_found', 'aal2_required', 'email_not_confirmed', 'account_suspended', 'identity_required'].includes(modo)) return err(modo);
        if (!u.confirmed) return err('email_not_confirmed');
        if (hasVerified(u) && c.aal !== 'aal2') return err('aal2_required');
        const agora = Date.now();
        if (fn === 'sign_env_cancel') {
          if (A.cancelled[arg]) return err('not_open');
          A.cancelled[arg] = new Date(agora).toISOString(); (A.ev[arg] = A.ev[arg] || []).push({ kind: 'cancelled', at: A.cancelled[arg], ip: null, signer: null, hash: 'h'.repeat(64) });
          return fim(200, null);
        }
        const eid = A.signerEnv[arg];
        if (!eid) return err('not_found');
        if (A.cancelled[eid]) return err('not_open');
        if (fn === 'sign_env_remind' && A.semConvite[arg] && !A.convidado[eid + '|' + arg]) { /* N-01: signatário da vez sem convite = reenvio do convite (evento sent, notified_at e last_remind_at gravados) */
          const t = new Date(agora).toISOString(); A.convidado[eid + '|' + arg] = t; A.remind[eid + '|' + arg] = t;
          (A.ev[eid] = A.ev[eid] || []).push({ kind: 'sent', at: t, ip: null, signer: A.signerName[arg] || null, hash: 'h'.repeat(64) });
          return fim(200, null);
        }
        if (fn === 'sign_env_remind') {
          const last = Date.parse(A.remind[eid + '|' + arg] || A.signerLast[arg] || '');
          if (Number.isFinite(last) && last > agora - 6 * 3600e3) return err('too_soon');
          A.remind[eid + '|' + arg] = new Date(agora).toISOString();
          (A.ev[eid] = A.ev[eid] || []).push({ kind: 'reminder_sent', at: A.remind[eid + '|' + arg], ip: null, signer: A.signerName[arg] || null, hash: 'h'.repeat(64) });
          return fim(200, null);
        }
        if (m.actFail === 'badBody') return fim(200, m.actBad === 'num' ? { token: 123 } : m.actBad === 'curto' ? { token: 'x' } : {});
        const tk = 'env_' + require('crypto').randomBytes(32).toString('hex'); A.tokens.push(tk);
        return fim(200, { token: tk });
      }
      if (p === '/rest/v1/rpc/sign_env_list' || p === '/rest/v1/rpc/sign_env_page' || p === '/rest/v1/rpc/sign_env_signer_cpf') {
        const fn = p.split('/').pop();
        const m = state.mode; const c = parse(tok); const u = c && byId(c.sub);
        if (m.envDelay) await new Promise((r) => setTimeout(r, m.envDelay));
        if (m.envFail === 'abort') return req.socket.destroy();
        if (m.envFail === 401 || !u) return send(res, 401, { code: 'PGRST301', message: 'JWT expired', details: null, hint: null });
        if (m.envFail === 403) return send(res, 403, { code: '42501', message: 'permission denied for function ' + fn, details: null, hint: null });
        if (m.envFail === 'not_authenticated') return send(res, 400, { code: 'P0001', message: 'not_authenticated', details: null, hint: null });
        if (m.envFail === 429) return send(res, 429, { message: 'Too Many Requests' });
        if (m.envFail === 500) return send(res, 500, { message: 'boom' });
        if (m.envFail === 'email_not_confirmed' || !u.confirmed) return send(res, 400, { code: 'P0001', message: 'email_not_confirmed', details: null, hint: null });
        if (m.envFail === 'aal2_required' || (hasVerified(u) && c.aal !== 'aal2')) return send(res, 400, { code: 'P0001', message: 'aal2_required', details: null, hint: null });
        if (m.envRaw !== undefined) return send(res, 200, m.envRaw);
        if (fn === 'sign_env_page') {
          const a = body || {};
          if ((a.p_after_created == null) !== (a.p_after_id == null)) return send(res, 400, { code: 'P0001', message: 'invalid_cursor', details: null, hint: null });
          if (a.p_status && !ESTADOS.includes(String(a.p_status).trim())) return send(res, 400, { code: 'P0001', message: 'invalid_status', details: null, hint: null });
          return send(res, 200, paginaEnvs(listaEnvs(m.env), a));
        }
        if (fn === 'sign_env_signer_cpf') {
          const achou = listaEnvs(m.env).flatMap((e) => (Array.isArray(e.signers) ? e.signers : [])).find((s) => s && s.id === (body || {}).p_signer);
          if (!achou) return send(res, 400, { code: 'P0001', message: 'not_found', details: null, hint: null });
          return send(res, 200, achou.cpf || '52998224725');
        }
        return send(res, 200, listaEnvs(m.env));
      }
      if (p === '/rest/v1/rpc/sign_me') {
        const c = parse(tok);
        const u = c && byId(c.sub);
        if (!u) return send(res, 401, { code: 'PGRST301', message: 'JWT invalid' });
        if (state.mode.meFail) return send(res, state.mode.meFail, { code: 'PGRST301', message: 'JWT expired', details: null, hint: null });
        if (!u.confirmed) return send(res, 400, { code: 'P0001', message: 'email_not_confirmed', details: null, hint: null });
        if (hasVerified(u) && c.aal !== 'aal2') return send(res, 400, { code: 'P0001', message: 'aal2_required', details: null, hint: null });
        if (state.mode.meDown) return req.socket.destroy();
        /* Campos reais de sign_me usados pelo shell 1.0: name, cert{not_after...}|null e verified. Modos: meName (nome de 60 letras sem espaço), meNoName, meVerified, meCert, meCertVencido */
        const name = state.mode.meNoName ? '' : state.mode.meName ? 'N'.repeat(60) : 'Ana Exemplo da Silva';
        const future = new Date(Date.now() + 365 * 864e5).toISOString(), past = new Date(Date.now() - 864e5).toISOString();
        const cert = state.mode.meCert ? { subject: 'CN=Ana', issuer: 'AC Teste', not_after: future } : state.mode.meCertVencido ? { subject: 'CN=Ana', issuer: 'AC Teste', not_after: past } : null;
        const verified = !!(state.mode.meVerified || state.mode.meCert || state.mode.meCertVencido);
        const o = state.mode.me; /* 2.3: sign_me configurável (verified e profile_complete padrão true, CPF válido) */
        if (o) return send(res, 200, { email: o.email || u.email, name: o.name === undefined ? 'Ana Exemplo da Silva' : o.name, cpf: o.cpf === undefined ? '52998224725' : o.cpf, cert: null, verified: o.verified !== false, profile_complete: o.profile_complete !== false, onboarding_done: o.onboarding_done === undefined ? !!u.onboarding_done : o.onboarding_done, channels: { email: true } });
        return send(res, 200, { email: u.email, name, cert, verified, onboarding_done: !!u.onboarding_done, channels: { email: true } });
      }
      send(res, 404, { message: 'não simulado: ' + req.method + ' ' + p });
    } catch (e) { send(res, 500, { message: e.message }); }
  });

  /* token de sessão para simular o link do e-mail (#access_token=...&refresh_token=...) */
  const mint = (email, aal) => { const s = session(state.users.get(email), aal || 'aal1'); return { access_token: s.access_token, refresh_token: s.refresh_token }; };
  const addFactor = (email, status = 'verified') => { const u = state.users.get(email); u.factors = u.factors || []; const id = 'f-add' + (++state.facN); u.factors.push({ id, friendly_name: 'Aplicativo autenticador', factor_type: 'totp', status, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), secret: 'JBSWY3DPEHPK3PXX' }); return id; };
  /* link do e-mail de recuperação: hash '#access_token=...&refresh_token=...&type=recovery' (vale uma vez). opts: { expired: link vencido (#error_code=otp_expired),
     used: já consumido (setSession falha), bad: token ilegível } */
  const recovery = { n: 0 };
  const recoveryHash = (email, opts = {}) => {
    if (opts.expired) return '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    if (opts.bad) return '#access_token=lixo&refresh_token=lixo&type=recovery';
    const u = state.users.get(email);
    const n = ++recovery.n;
    const now = Math.floor(Date.now() / 1000);
    const claims = { sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', aal: 'aal1', exp: now + 3600, iat: now, session_id: 'rec-' + n, rec: 'r' + n, amr: [{ method: 'otp', timestamp: now }] };
    if (opts.used) state.recUsed.add('rec:r' + n);
    const rt = Buffer.from(JSON.stringify({ id: u.id })).toString('base64url');
    return `#access_token=${jwt(claims)}&expires_in=3600&refresh_token=${rt}&token_type=bearer&type=recovery`;
  };
  /* repasse: usuários vêm de auth.users do banco local (senha conferida com crypt no login) */
  async function loadUsers() {
    state.users.clear();
    const r = await pool.query(`select u.id, lower(u.email) as email, u.email_confirmed_at is not null as confirmed, u.raw_user_meta_data as meta,
      coalesce((select i.onboarding_done from public.sign_identity i where i.user_id = u.id), false) as onboarding_done from auth.users u`);
    for (const u of r.rows) state.users.set(u.email, { id: u.id, email: u.email, password: null, confirmed: u.confirmed, onboarding_done: u.onboarding_done, meta: u.meta || {} });
  }
  const start = async () => { if (pool) await loadUsers(); return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server.address().port))); };
  const query = (sql, params) => pool.query(sql, params);
  /* o código mais recente que o banco gravou para o usuário (só enquanto o envio está 'queued', R2) */
  const codeOf = async (email) => ((await pool.query(`select o.params ->> 'code' as c from public.sign_outbox o join auth.users u on u.id = o.user_id where lower(u.email) = lower($1) order by o.id desc limit 1`, [email])).rows[0] || {}).c;
  return { state, server, start, seed, mint, addFactor, recoveryHash, query, codeOf, loadUsers, stop: () => { server.close(); if (pool) pool.end().catch(() => {}); } };
}
module.exports = { create, rpcCount, inboxFx, SID, FID, CPF_INBOX, geraEnvs, envsEstranhos, CPF_INDEVIDO, EID, detFx, CPF_CHEIO };
