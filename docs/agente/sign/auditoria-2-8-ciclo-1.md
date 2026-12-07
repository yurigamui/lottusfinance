# Auditoria de dados e segurança, Lottus Sign, seção 2.8 (Inbox), ciclo 1

Auditor: [AUDITOR] (somente leitura; nada tocou produção; nenhum schema, dump, reversão ou segredo foi gravado no repositório). Data: 07/12/2026.
Escopo: migração `supabase/migrations/20261203130000_sign_2_8_inbox.sql` (M8, não aplicada) e as RPCs `sign_env_inbox`, `sign_env_my_link`, `sign_my_documents`, `sign_my_link`. As notas de construção não foram lidas.
Método: Postgres 16 local (127.0.0.1:54350) com `/root/sign-schema.sql` (fora do repositório). Bancos exclusivos `aud28` (tudo aplicado até a M8), `aud28_antes` (até a M7), `aud28_pre` (antes da Parte 2) e `aud28_rev` (M8 revertida pelo script). Testes próprios (SQL e `pgbench`).
Não testado: PostgREST real (GET versus POST, cache, limite de corpo), Supabase hospedado, `col_signed_hook` e `_collection_*` (funções ausentes no esquema local; assinatura de coleta simulada por `update`), carga acima de 24 conexões, produção.

## Veredito

APROVADA COM RESSALVAS. Sem achado crítico ou alto na M8. Segurança (grants, DEFINER, search_path, ordem aal para e-mail, isolamento, ausência de token, CPF e e-mail no payload e nos eventos) está correta e medida. Há 2 achados médios (payload acima do gatilho de 256 kB com a nova chave `expires_at`; cadeia de eventos inflável sem teto por `sign_env_my_link`), 3 baixos e 3 informativos. A reversão pelo script não devolve o estado da M7 (baixo, mas corrigir antes de depender dela).

## Itens pedidos, sem achado (com evidência)

- Grants: as 4 RPCs têm `anon=f`, `public=f`, `authenticated=t`; como `anon` cada chamada deu `permission denied for function`. `sign_env_inbox` e `sign_env_my_link` mantêm `service_role` (já existia; sem `auth.uid()` a chamada cai em `email_not_confirmed`).
- SECURITY DEFINER, `search_path` vazio e VOLATILE nas 4 (`prosecdef=t`, `proconfig={search_path=""}`, `provolatile=v`). A pós-condição da migração passou no banco completo. Reaplicação da M8 no mesmo banco: sem erro (idempotente). Sobre a pré-condição: ela só confere `link_issued` em `sign_env_my_link`; num banco sem a M7, a falha vem da pós-condição de `sign_my_documents` (STABLE), tarde mas segura (ver I-3).
- Ordem aal para e-mail: usuário com fator verificado e JWT aal1 recebe `aal2_required` nas 4 RPCs; o mesmo usuário com e-mail não confirmado e aal1 recebe `aal2_required` (não vaza o estado do e-mail); com aal2 recebe `email_not_confirmed`. Sem `sub`: `email_not_confirmed`. E-mail do `auth.users` em caixa mista casa (2 itens).
- Isolamento: carla pedindo o signatário do bruno em `sign_env_my_link` recebe `not_found`; em `sign_my_link`, signatário de outro, de coleta cancelada e `auto=true` recebem `not_found`. Inbox de carla traz só o envelope dela; davi (sem itens) recebe `[]`. `sign_my_documents` lista só o item da carla.
- Payload: chaves fixas `id, name, from, status, waiting, sent_at, signed_at, expires_at, code`. Sem CPF, e-mail, token, PDF nem id de envelope (varredura sem `@`; `code` é prefixo do SHA-256 do PDF). `expires_at` vem nulo quando o signatário já assinou.
- Rotação de token: duas chamadas seguidas dão tokens diferentes (68 caracteres); o antigo vale 0 e o novo 1 linha (envelope e coleta). Token novo abre `sign_collection_get`.
- Eventos `link_issued`: `meta={}`, sem token, CPF nem e-mail; cadeia de hash íntegra (0 elos quebrados em 5 e em 23.509 eventos pós-concorrência). `ip` e `user_agent` só se o cabeçalho existir.
- Concorrência e deadlock: `pgbench` com 24 clientes por 20 s, 8.150 `sign_env_my_link`+`sign_env_inbox` do destinatário e 2.055 `sign_env_remind` do dono nos mesmos 5 envelopes: 0 falhas, 0 deadlock (log do servidor sem `deadlock detected` na janela), 0 elos quebrados. Por leitura: `sign_env_my_link` trava envelope, depois signatário; `_senv_event` não trava o dono. `sign_my_link` trava só a linha do signatário (mesma ordem de `sign_collection_submit`).
- Correção da trava de `sign_my_link` (corrida com a assinatura): 20 clientes chamando em laço e `status='signed'` aos 4 s. M8: token intacto depois de assinar (`t`), 1 execução. ANTES (M7): `f` nas 3 execuções, ou seja, o token era regravado numa linha já assinada. Correção confirmada. Nota: a trava não evita dois tokens devolvidos em chamadas paralelas (a segunda invalida a primeira em série); só evita escrever em linha assinada ou coleta fechada. O cabeçalho da migração ("antes duas chamadas devolviam dois tokens") exagera o ganho.
- Índices e desempenho: `sign_env_inbox` com 1.002 itens: 8,0 a 8,5 ms (execução 7,5 ms no `explain`, 162 buffers); `lower(email)` tem índice (`sign_env_signers_email_idx`). O plano é seq scan porque a tabela é pequena; não medi com volume (ver B-2).

## Achados por severidade

### Médio

**M-1. O payload de 1.000 itens passa do gatilho de 256 kB com `expires_at`.** Dados idênticos, 1.002 itens, nome de 19 caracteres e remetente de 22: ANTES (M7) 253,5 kB como texto do jsonb e 237,5 kB compacto; DEPOIS (M8) 303,6 kB e 285,6 kB (a chave `expires_at` soma cerca de 50 bytes por item). O limite do gatilho P2.8-07 (256 kB) é atingido perto de 840 itens (texto) ou 900 (compacto); a pendência P2.8-15 registra 255,4 kB, valor que bate com a medida ANTES, sem `expires_at`. Pior caso (nome de 140 e remetente de 120 caracteres): 524 kB. Recomendação: reabrir P2.8-15, remedir T9 com a M8 e decidir entre paginação no servidor já (parâmetro de limite e cursor) ou `limit` de segurança (por exemplo 500 itens, com `truncated: true`). Como o payload é por destinatário, não por conta, é um problema de volume, não de vazamento.

**M-2. A cadeia de eventos do envelope é inflável sem teto por `sign_env_my_link`.** Cada chamada grava um `link_issued` (231 bytes na linha, 110 bytes no JSON de `sign_env_get`) e zera `attempts`. 300 chamadas de um destinatário aal2 = 300 eventos; o teste de concorrência chegou a 23.502 `link_issued` em 5 envelopes em 20 s, sem nenhum bloqueio. Efeitos: (a) `sign_env_get` do dono devolve a linha do tempo inteira (305 eventos = 33 kB; cerca de 2.300 eventos = 256 kB) e o `verify_envelope` percorre a cadeia toda; (b) dilui a evidência com ruído; (c) crescimento permanente de `sign_env_events` (sem purga). Qualquer pessoa que seja destinatário e tenha aal2 consegue, nos envelopes em que consta. Recomendação: limite por signatário (por exemplo 1 evento por minuto e no máximo 20 por dia, como `_senv_cap`), ou gravar `link_issued` só quando passou N minutos do último do mesmo signatário (o token continua rotacionando); e paginar ou agregar `events` em `sign_env_get`.

### Baixo

**B-1. Reversão da M8 pelo script não devolve o estado da M7.** `gerar-reversao-p2.sh` lê as definições do banco ANTES da Parte 2 (recusa banco com a M1). Apliquei `reversao-p2-m8.sql` gerado de `aud28_pre` em `aud28_rev`: `sign_my_link` volta idêntico ao ANTES (hash igual), mas `sign_env_inbox` volta com o corpo da Parte 1 e **STABLE** (hash `eebd86a8...`, igual ao pre-Parte 2; o da M7 é `f246c93a...`, VOLATILE). Consequências: reverter só a M8 reabre o achado N-6 (STABLE acessível por GET e cacheável) para uma RPC que devolve dados por usuário, e o texto do cabeçalho ("devolve os corpos da M7") não corresponde ao que o script faz. Reverter M8 e M7 em ordem (como o `tudo`) é consistente; a M8 isolada não. Correção: gerar o `m8` de um banco no estado da M7 (por exemplo `reset.sh antes28`), ou fazer o `m8` usar `ALTER FUNCTION ... VOLATILE` fixo, e ajustar o cabeçalho.

**B-2. `fund_collection_signers` não tem índice em `lower(email)`.** `sign_my_documents` e `sign_my_link` filtram por `lower(s.email) = v_email`. Com 200.000 linhas: seq scan paralelo, 23 a 28 ms por chamada (cresce linearmente). Aceitável hoje; ao crescer, índice `create index concurrently ... on fund_collection_signers (lower(email)) where not auto` (migração nova, não aplicada). `sign_env_signers` já tem.

**B-3. `sign_my_link` zera `attempts` e emite token sem teto nem rastro.** Mesmo comportamento do N-02 do envelope, aqui sem evento (a coleta de fundos não tem tabela de eventos) e sem expiração do token. Quem controla a caixa de e-mail e o aal2 pode renovar o link e recomeçar 5 tentativas de CPF indefinidamente. Já existia antes da M8; registrar a decisão ou limitar renovações por hora.

### Informativo

**I-1. LGPD, campo `from`.** `coalesce(owner_name, owner_email)`: `owner_name` é `raw_user_meta_data->>'name'` ou a parte local do e-mail (`_senv_owner_name`), então o destinatário vê um nome livre escolhido pelo remetente (possível se passar por outra pessoa ou empresa; o front deve escapá-lo) ou o início do e-mail. O e-mail completo só aparece se `owner_name` for nulo (envelopes antigos; reproduzi com `update`). Sugestão: usar só `owner_name` e `'(remetente)'` como reserva, ou aplicar `split_part(owner_email,'@',1)`.

**I-2. Fora do escopo, mas relevante.** `sign_collection_get` (anon, por token) devolve `cpf` completo de todos os signatários da coleta, não só do dono do token (visto no teste: CPFs de Carla, Bruno e do automático). Contraria CPF mascarado/mínimo; levar à auditoria da Parte 3 (fundos). Também `code` de dois envelopes do mesmo PDF é igual (prefixo do SHA-256 do arquivo), então não identifica o envelope.

**I-3. Pré-condição da migração.** Não confere a M7 por `sign_my_documents` (volatilidade); a pós-condição pega, mas só no fim. Aceitável porque o Supabase aplica a migração em transação.

## Reprodutibilidade

Bancos locais `aud28`, `aud28_antes`, `aud28_pre`, `aud28_rev` (removidos ao final). Scripts de teste ficaram no diretório temporário da sessão, fora do repositório. `node scripts/check.mjs`: 501 arquivos, 0 erros. Nenhum arquivo do repositório foi alterado além deste relatório.
