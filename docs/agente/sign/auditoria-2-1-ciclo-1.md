# Auditoria de dados e segurança, Sign 2.1 Lista de documentos, ciclo 1

Auditor: [AUDITOR]. Commit auditado: bc07baa. Somente leitura; nada corrigido. Banco local isolado `sign_aud12` (criado por `reset.sh depois` com `/root/sign-schema.sql` e as migrações da pasta `supabase/migrations`), apagado no fim. Nada escrito em produção. A nota de construção da 2.1 não foi lida.
Veredito do auditor: **sem achado P0 ou P1. Aprovado para dados e segurança, com 1 P2 de desempenho (paginação) e 3 itens P3.**

## O que foi consultado
- Spec, `ambiente-local.md`, `/root/sign-schema.sql` (leitura), `supabase/migrations/20261130130000_sign_aal2.sql` e `20261130140000_sign_aal2_demais.sql` (definição vigente de `sign_env_list` e `_sign_aal_ok`), `apps/sign/_headers`.
- Front: `js/views/documentos.js`, `js/lib/{api,status,router}.js`, trechos de `ui.js`, `shell.js`, `construcao.js`.
- Supabase MCP: **não consultei** (não estava disponível nesta sessão). Grants, índices e advisors do projeto real `rowhslnnlzfbhmzbylbz` ficam **não verificados**; o que vale abaixo é o esquema exportado e as migrações aplicadas no local.

## Achados por severidade

### P2.1-A1 (P2, desempenho) Sem paginação no servidor o payload cresce sem limite
Evidência (banco local, 3 signatários por envelope, PDF de ~40 kB em TOAST, cache quente, papel `authenticated` com JWT):
| Envelopes | Tempo da RPC | JSON bruto | gzip |
| --- | --- | --- | --- |
| 200 | 7 a 8 ms (1ª chamada 21 ms) | 154 kB | 32 kB |
| 1.000 | 26 ms (1ª chamada 76 ms) | 770 kB | 159 kB |
| 10.000 | 256 a 262 ms (1ª chamada 620 ms) | 7,7 MB | 1,58 MB |
- EXPLAIN (10.000): `Index Scan using sign_envelopes_owner_idx (owner, created_at DESC)`, sem Sort do envelope; para cada envelope, Bitmap Index Scan em `sign_env_signers_env_idx` (50.003 buffers, 10.000 loops). Escala linear, sem Seq Scan. O PDF (`pdf_b64`) não é tocado. O índice pedido `(owner, created_at)` já existe (`sign_envelopes_owner_idx`).
- O banco não é o gargalo (200 envelopes: 8 ms contra a meta de 150 ms). O gargalo é o **payload** e o parse no aparelho: ~770 B por envelope, 159 kB gzip em 1.000 (acima do gatilho de 150 kB da spec; meu volume tem e-mails e códigos aleatórios, então o gzip real tende a ser um pouco menor, mas a ordem de grandeza vale).
- Teto de criação: `sign_env_create` limita 30 envelopes por 24 h por usuário. Chegar a 1.000 leva no mínimo ~34 dias de uso no teto; usuário típico não chega. Cota de plano pode limitar mais (`_sign_quota_check`, não lida).
- A RPC devolve escalar jsonb: o `max-rows` do PostgREST **não** limita. Em 10.000 o aparelho recebe 7,7 MB.
Resposta: **paginação no servidor é necessária antes de qualquer usuário passar de ~1.000 envelopes; não bloqueia a 2.1 para a base atual** (200 = 32 kB gzip). Recomendo migração antes de abrir o Sign a usuários de alto volume, e antes da 2.2 se ela reutilizar a lista.
Contrato proposto (novo RPC, sem quebrar `sign_env_list`; só `auth.uid()`, sem parâmetro de dono, mesmo portão `_sign_aal_ok`, `security definer`, `search_path=''`, `grant execute` só a `authenticated`):
- `sign_env_page(p_limit int default 50, p_after_created timestamptz default null, p_after_id uuid default null, p_status text default null, p_q text default null) returns jsonb`.
- `p_limit` limitado no servidor a 1..100. Cursor por chave `(created_at desc, id desc)`; precisa de `id` no desempate (hoje o índice não o inclui: criar `(owner, created_at desc, id desc)`).
- Retorno: `{ items: [mesmos campos de hoje, signers limitados a 10], next: {created_at, id} | null, total: n, counts: {enviado, aguardando, assinado, recusado, expirado, cancelado} }`. `counts` e `total` vêm de uma agregação por dono (varredura de índice; medir em 10.000).
- Status derivado no servidor (o servidor já deriva `expired`; levar `recusado` e `aguardando` junto), para o filtro por status funcionar no servidor.
- Busca no servidor: `p_q` com máximo de 100 caracteres, `ilike` escapado (`%` e `_` literais) com `pg_trgm` no nome; e-mail de signatário já tem `lower(email)` indexado. Nunca concatenar SQL.
- Efeito na tela: o contador de status e o "Mostrar mais" passam a vir do servidor; busca local só sobre a página carregada ou vai ao servidor (decisão de UX do Designer).
- Gatilho sugerido para abrir a migração: p95 acima de 150 ms OU gzip acima de 150 kB OU usuário real acima de 500 envelopes.

### P3.1-A2 (P3, segurança) `sign_env_list` aceita e-mail não confirmado (P2.1-08)
Evidência: com `email_confirmed_at = null`, `sign_env_list` devolve a lista (200); `sign_me` e `sign_env_create` levantam `email_not_confirmed`; `sign_env_get` falhou por outra causa no meu teste (permissão de tabela, ver "Não testado").
Risco avaliado: **baixo**. A RPC só devolve envelopes cujo `owner = auth.uid()`; quem cria envelope precisa de e-mail confirmado (`_sign_me()` não nulo), então uma conta não confirmada só teria envelopes se a confirmação fosse revogada depois. Quem registra o e-mail de uma vítima sem confirmar não herda nada (o dono é o uid, não o e-mail; a caixa "para assinar" usa `_sign_me()` e exige confirmação). Não vaza dado de terceiros. É inconsistência de contrato, não falha de isolamento.
Recomendação: na próxima migração, exigir `public._sign_me() is not null` (ou levantar `email_not_confirmed`) em `sign_env_list`; hoje o ramo `naoconfirmado` da tela é código defensivo que nunca dispara. Pode ir junto com a paginação.

### P3.1-A3 (P3, UX de sessão) Saída por outra aba ou token vencido usa o aviso errado na lista
`router.js`: o listener de `storage` e `api.onSignedOut` chamam `sessionEnded()` sem argumento, o que fixa o flash `sessaoDados` ("seus dados continuam aqui"). Na lista não há rascunho; o texto promete o que não existe. A rota 401 do próprio `sign_env_list` e do `sign_me` usa `'sessao'` corretamente (RN12). Corrigir: passar `'sessao'` quando a rota atual não é tela com rascunho.

### P3.1-A4 (P3, privacidade em memória) Busca e filtro sobrevivem ao logout do mesmo usuário
`documentos.js` guarda `memo = {uid, q, status, passo}` em variável de módulo. Troca de usuário zera (comparação de `session.user.id`), então não há vazamento entre usuários. Mas o texto buscado (que pode ser e-mail de signatário) fica na memória da aba depois do logout e é restaurado se o mesmo usuário voltar sem recarregar. Impacto baixo (só memória, mesmo usuário). Sugestão: zerar `memo` em `sessionEnded`/logout.

## Resultados sem achado (com evidência)
- **Dono só por `auth.uid()`, sem parâmetro**: assinatura `sign_env_list()`; chamar com um uuid falha com "function sign_env_list(uuid) does not exist". Corpo: `where e.owner = auth.uid()`; signatários só por `s.envelope_id = e.id` do envelope já filtrado.
- **IDOR com 3 usuários** (ana dona de 1 envelope em que bruno e carla são signatários; mais um envelope de outro dono no seed): ana vê 1; bruno vê 0; carla vê 0; JWT `anon` com `sub` de ana: `permission denied for function sign_env_list`. JWT sem `sub`: `not_authenticated`.
- **Grants (local)**: `anon` não executa, `public` não executa, `authenticated` executa; `_sign_aal_ok` sem execute para `authenticated` e `anon`. A definição da migração faz `revoke all ... from public, anon` e `grant execute ... to authenticated`; `service_role` mantém o grant do esquema base (sem `auth.uid()` cai em `not_authenticated`). Reais em produção: **não verificados** (sem MCP).
- **Portão `_sign_aal_ok`** (ana com linha em `auth.mfa_factors`): `aal1` + fator `verified` = `aal2_required`; sem claim `aal` + fator verificado = `aal2_required`; `aal2` = lista; `aal1` + fator `unverified` = lista; sem fator = lista. Está antes do teste de `auth.uid()` (sem fator e sem `uid` cai em `not_authenticated`, correto).
- **SECURITY DEFINER e search_path**: `prosecdef = t`, `proconfig = {search_path=""}` para `sign_env_list` e `_sign_aal_ok`; corpo usa nomes totalmente qualificados (`public.`).
- **Campos devolvidos**: envelope `{id, name, status, created_at, completed_at, expires_at, sequential, code, signers}`; signatário `{id, name, email, status, signed_at}`. Busca por `cpf|token|hash|pdf_b64|sha256|owner` e por padrão de CPF no JSON: nenhum. `code` é `left(sha256, 24)` (código de verificação do próprio envelope, só para o dono). E-mail de signatário é dado do dono sobre os próprios signatários e a tela só o usa na busca e como nome de reserva.
- **Front, XSS e vazamento**: nenhum `innerHTML`, `insertAdjacentHTML`, `document.write`, `console.*`, `localStorage` ou `sessionStorage` em `documentos.js`, `status.js`, `api.js` (`envList`), `ui.js`, `fmt.js`. Todo texto entra por `h()` (nós de texto e `setAttribute`). O `href` só nasce de `id` que casa UUID e passa por `safeHashHref`; id inválido gera linha sem link. A leitura (`ler`) é lista branca; um `cpf` extra no payload não é copiado. A busca usa `includes` em texto normalizado, sem `RegExp`. `sessionStorage` só guarda `DE_KEY` com hash da lista branca (`#/documentos/<id>` não entra, então id de envelope não vai a storage). `Referrer-Policy: no-referrer` e CSP `script-src 'self'` em `_headers`; HTML com `no-store` (bfcache tratado em `pageshow`).
- **Sessão morta**: `classify` reconhece `not_authenticated`, 401, JWT vencido como `sessao`; gate do roteador chama `sessionEnded('sessao')` antes de montar o shell; a view descarta resposta atrasada (`morto`, `seq`, `emVoo`) e `sessionEnded` é idempotente (`ending`). `aal2_required` vai para a etapa do código pelo `onMfaRequired`.
- **Memória entre usuários**: `memo` com `uid`; `reset()` do roteador chama o `cleanup` da view e solta `items`; a troca de conta zera o filtro.

## O que não foi testado
- Produção: grants reais, índices reais, advisors de segurança e desempenho (Supabase MCP indisponível). Nenhuma RPC foi chamada em produção.
- Execução em navegador: o front foi auditado por leitura de código; não rodei Playwright nem inspecionei DOM, rede, storage e console em um navegador, nem reproduzi XSS com payload real.
- PostgREST real: mensagem exata de `not_authenticated` (400/P0001), `statement_timeout` do papel `authenticated`, cabeçalhos e limites de resposta. Latência real do Supabase e cache frio com disco.
- Volume: dados sintéticos em máquina local; sem p95 de várias execuções (medi 3 chamadas por volume), sem concorrência, sem CPU móvel, e parse/render de 7,7 MB no aparelho não foi medido.
- `_sign_quota_check` (limite por plano) não lido; `sign_env_get` por e-mail não confirmado não foi comprovado (no local retornou erro de permissão de tabela por causa do meu teste, não por regra).
- A diferença entre o `auth.mfa_factors` stubado (status texto) e o real (enum) não foi exercitada.

## Arquivos
- `/home/user/lottusfinance/docs/agente/sign/auditoria-2-1-ciclo-1.md` (este)
- `/home/user/lottusfinance/apps/sign/js/views/documentos.js`, `/home/user/lottusfinance/apps/sign/js/lib/{api,status,router}.js`
- `/home/user/lottusfinance/supabase/migrations/20261130140000_sign_aal2_demais.sql` (definição vigente de `sign_env_list`)
