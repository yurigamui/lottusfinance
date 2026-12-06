# Verificação: Sign, 2.0 Banco da Parte 2 (M1 a M6) · ciclo 1 · 02/12/2026
[VERIFICADOR] · Ambiente: Postgres local isolado (127.0.0.1:54350, bancos próprios sign_verif14*, sign_vx*, sign_vz*, apagados no fim); esquema fora do repositório. Nada em produção. · Versão: código de bfd79f8 (o HEAD 2041f1c só acrescenta `auditoria-2-0-ciclo-1.md`; não li). Não li a nota de construção.

## Veredito: Aprovada com ressalvas
Nenhum achado Bloqueante ou Alto. As ressalvas são de decisão registrada (gatilho do pg_trgm) e de números do `decisoes.md`, mais riscos para o front. Nada foi aplicado em produção; a Verificação 0 do desenho (ON-1, volume, locale, definições vivas) continua pendente e é pré-condição do G7.

## Resultado por bloco (aplicáveis a banco/migração)
| # | Bloco | Resultado | Evidência |
| --- | --- | --- | --- |
| 1 | Funcional | OK | Itens 1 a 7 do desenho lidos no SQL e executados por sonda própria (seção "Itens do desenho"). Item 8 (2.9 Storage) não foi construído, como previsto (só esboço). |
| 2 | Vínculos | OK | Fluxo real: e-mails de convite (`assinar.html?t=`), progresso e recusa trazem `https://sign.lottusfinance.com.br/#/documentos/<uuid>`; conclusão segue `verificar.html?c=<24>`. Nenhuma função com `prosrc like '%app.html#/doc%'`. `verify_envelope` e `verify_envelope_pdf` anon funcionam. |
| 3 | Estados e borda | OK | 0, 1, 139 e 10.000 envelopes; nome com apóstrofo, acento, `%`, `_`, `\`; limite 0, -1, 1000, null; cursor pela metade; status inválido; e-mail não confirmado. |
| 4 | Dados e integridade | OK com limite | PK/FK/índices de `sign_env_idem` presentes; sem órfãos possíveis (FK). As consultas de auditoria da seção 12 do manual não foram rodadas (ver "não testado"). |
| 5 | Segurança | OK | IDOR com 4 usuários, anon, aal1 com fator verificado, grants, RLS (ver abaixo). |
| 6, 7, 8 | Design, responsivo, acessibilidade | N/A | Etapa só de banco; sem tela nova. |
| 9 | Desempenho | Medido, metas excedidas a 10.000 (aceito pelo Maestro) | Seção "Desempenho". |
| 10 | Conteúdo | OK | Nenhum `[preencher]`, lorem ou dado fictício nas 6 migrações; só ASCII. |
| 11 | Regressão | OK | Todas as suítes verdes (seção "Suítes"). |

## Itens do desenho (lidos no SQL e provados por sonda própria)
- **Portão** `_sign_aal_ok` é o 1º comando em `sign_env_page`, `sign_env_list`, `sign_env_get`, `sign_env_signer_cpf` e `sign_env_create` (conferido no `prosrc`; aal1 com fator verificado dá `aal2_required` em page, list e create, antes de qualquer outra regra).
- **Grants/forma** (`pg_proc`): 7 helpers + `_sign_env_idem_purge` com `search_path=""`, sem execute para anon, authenticated e PUBLIC, execute só a `service_role`. 4 RPCs novas ou redefinidas: `prosecdef`, `search_path=""`, execute só a authenticated (anon sem). `sign_env_page` também com `plan_cache_mode=force_custom_plan`. `sign_env_idem`: RLS ligada, `relacl` só do dono; anon e authenticated recebem `permission denied` na tabela e nas internas.
- **Nenhuma função recebe a linha de `sign_envelopes`** (nenhum argumento do tipo; `sign_env_get` usa colunas explícitas em `record`; `_sign_env_item` recebe `uuid`). Prova pelo TOAST (pdf_b64 de ~8 kB comprimido por linha, 86 MB de TOAST, 10.000 linhas do dono): `page`, `page` com busca, `list` e `get` leem 0 blocos de TOAST; controle positivo (`sign_env_pdf`) lê 1.
- **M6**: corpos de `sign_env_public_decline/submit` comparados byte a byte com o export de produção: idênticos, exceto 1 literal em cada (a ocorrência é 1 em `submit`, o desenho dizia 2; o `decisoes.md` já registra). ACL antes e depois idêntica (`{postgres, =X, anon, authenticated}`). Fluxo anon real: `public_get`, CPF errado (`cpf_mismatch`, `remaining` 4), assinatura 1 e 2, conclusão (`complete: true`), recusa, `verify_envelope*`: tudo funciona.
- **IDOR (ana dona de A com bruno e carla signatários; bruno dono de B; carla; davi)**: cada um vê só os seus; cursor de A usado por bruno devolve só itens dele; `get(A)` por bruno e por carla = `not_found`; `signer_cpf` por bruno (signatário) = `not_found`, idêntico ao de id inexistente (sem oráculo); dona recebe o CPF; mesma chave `idem` em dois donos cria 2 envelopes; davi sem confirmação: `page` e `list` = `email_not_confirmed`; anon = `permission denied`; sem `sub` = `not_authenticated`. `get` sem nenhum valor de 11 dígitos (só `***.444.777-**`); `list` e `page` sem chave `cpf`.
- **Cursor**: 139 envelopes com empates de created_at (grupos de 5, 2 valores de microssegundo): limite 1, 7, 50 e 100 devolvem exatamente a sequência esperada, sem repetição nem pulo; filtro `recusado` percorrido por cursor completo. `next.created_at` sai como string com µs (`...:26.123457+00:00`). Round trip pelo `Date` do JS trunca para ms e a página seguinte começa em outro item (ver A-04).
- **Busca**: `%`, `_`, `\`, `'`, `"`, 100 e 101 caracteres, combinações: nenhuma quebra; `%` e `_` são literais (total igual ao de `ilike` escapado em 10 casos, comparado por SQL independente); acento e caixa funcionam ("aé" acha "ÁÉ"); status + busca combinados corretos; `total` e `counts` só na 1ª página (`null` depois); soma de `counts` = total do dono.
- **Idempotência com paralelo real (8 a 12 conexões separadas, commit real)**: ANTES (create antiga) 8 chamadas = 8 envelopes e 8 e-mails; cota free=5 com 12 paralelos criou 11; limite diário (25 pré-existentes + 12 paralelos) criou 12 e chegou a 37. DEPOIS: mesma chave 8x = 1 envelope, 1 e-mail, 7 replays; cota 5 de 12; diário parou em exatamente 30 (5 criados, 7 `daily_limit`); chave com PDF diferente = `idem_mismatch`; chave inválida = `invalid_idem`; após 25 h simuladas a mesma chave cria de novo e a linha é substituída; tentativa que falha (`invalid_signer`) não grava chave.
- **Lock e deadlock**: 20 chamadas cruzadas de 2 usuários (10+10) sem `40P01`; um usuário não bloqueia o outro. Criação de 10 MB sozinha: 447 ms (o lock é mantido durante todo esse tempo; aceito pelo desenho, risco "e").
- **ON-1**: perfil incompleto + identidade = `profile_incomplete`; perfil completo sem identidade = `identity_required`; ambos faltando = `identity_required` (ordem preservada).
- **PD-10**: "Madonna" e "ACME Comércio e Serviços Ltda." passam; "Ab", "123 456", 141 caracteres falham; 140 passam; U+202E, U+200B, tag U+E0041, NBSP, TAB, LF, U+2028, U+FEFF e C0 = `invalid_signer` com `detail` = posição (2); `duplicate_signer` com `detail` 2; `role` com bidi = `invalid_signer`; nome do documento com bidi = `invalid_name`. Nome gravado em NFC com espaços colapsados ("  José   da    Silva " vira "José da Silva"). Retorno traz `replayed:false`. **Varredura de todos os pontos de código** (1.112.063): 0 divergências entre `_sign_text_safe` e `_sign_name_ok`; 0 divergências entre `_sign_text_safe` e `_sign_signer_name_ok` (além das regras de tamanho); conjunto aceito (147.095) confere com o do Python `unicodedata` 15.1 (categorias Cc, Cf, Cs, Co, Cn, Zs≠U+0020, Zl, Zp, Mn, Mc, Me, mais U+00AA, U+00BA, U+115F, U+1160, U+3164, U+FFA0), diferindo só em U+2800 (proibido pela spec 1.6, categoria So). `gerar-m1.cjs --check`: arquivo gravado = gerado.
- **Reaplicar M1..M6**: 2ª execução (cada arquivo com `ON_ERROR_STOP=1 --single-transaction`) gera snapshot idêntico (funções por md5 de `pg_get_functiondef`, ACL, índices, tabelas/RLS, constraints, grants de tabela). Snapshot do banco migrado por `reset.sh depois` = o do banco migrado à mão.
- **Reversão em cadeia** (arquivos gerados por `gerar-reversao-p2.sh` ANTES de aplicar, fora do repositório; o script recusa diretório dentro do repo): fora de ordem, M1 recusa (1 recusa) com M2, M3, M5 ou M6 presentes e M4 recusa com M5 presente, inclusive em psql SEM `ON_ERROR_STOP` e com a linha `\set` removida do arquivo (snapshot idêntico, nada alterado). Cadeia certa M6, M5, M4 (M1 recusa), M3 (recusa), M2, M1 (roda): snapshot final **idêntico ao de antes** (inclusive `pg_get_functiondef` de todas as funções e o índice `sign_envelopes_owner_idx` recriado). O arquivo `tudo` também volta ao estado anterior idêntico.

## Suítes (todas verdes; cada uma em banco próprio)
`check.mjs` 456 arquivos, 0 erro, 0 aviso · `smoke.mjs sign` nenhum problema · `gerar-m1.cjs --check` ok · **t-p2-db 219/219** · t-seg-db 118/118 · t-docs-db 22/22 · t-perfil-db 141/141 · t-ciclo2-12-db 102/102 · t-ciclo2-13-db 103/103 · t-onb-db 108/108 · t-verif-db 205/205 · t-docs 523/523 · t-seg 280/280 · t-texto 837/837 · t-status 35/35 · t-ac 95/95 · t-layout 99/99 · t-shell 190/190 · t-comp 62/62 · t-corr 45/45 · t-regressao 1/1 · t-perfil 247/247 · t-onb 496/496 · t-senha 278/278 · t-verif 321/321 · t-admin-aal 13/13. As suítes regravaram `evidencias-1-3/1-4/1-5` (7 arquivos); revertidos com `git checkout` (árvore limpa).

## Desempenho (medição própria, `authenticated`, JWT, rollback; 3 signatários e 1 evento por envelope; cache quente)
Cenário A: dono com 10.000 de 100.002 envelopes (~10%), outros 20 donos; cenário de 1.000 do dono em tabela de 101 mil. PDF de ~8 kB (TOAST). p95 de 30 execuções.
| Chamada | 1.000 | 10.000 |
| --- | --- | --- |
| `page` 1ª, sem filtro | 40,7 ms | 282 ms |
| `page` status `recusado` | 42 ms | 376 ms |
| `page` busca "signatario" | 123 ms | 1.048 ms |
| `page` busca "contrato 77" (nome do documento) | 235 ms | 1.904 ms |
| `page` funda (cursor na linha 500 / 5.000) | 6,3 ms | 8,3 ms |
| `sign_env_list` | 148 ms | 1.130 ms (ANTES: 374 ms; 3,0x) |
Payload da 1ª página: 48 kB bruto, 7 a 8 kB gzip. Página funda independe da profundidade. Dois cenários de dono (10% e 100%) rodados pelo t-p2-db (EXPLAIN: Index Scan/Index Only Scan em `sign_envelopes_owner_created_id_idx`, sem Sort e sem Seq Scan em `sign_envelopes` na 1ª página e na funda, nas 4 combinações; Seq Scan aparece só em `recusado` raro com dono 100%).
Conferência com `decisoes.md` (Desempenho da 2.0):
- counts/total "258 a 275 ms a 10.000": BATE (t-p2-db 274 e 276 ms; meu 282 ms na 1ª página).
- "1.000 envelopes custam 21 ms": bate só pela mediana (28 − 5,6 ms); por p95 são 28 a 34 ms (o isolado é 10 ms). Baixo.
- "`sign_env_list` 2,0 a 2,6x mais lenta": NÃO bate. O t-p2-db registra x2,3 (200), x3,1 (1.000) e x2,8 (10.000); meu 10.000 deu x3,0. Baixo.
- "busca a 1.000 = ~100 ms": bate para busca por signatário (94 a 123 ms); busca pelo nome do documento deu 235 ms (A-01).

## Achados
| ID | Severidade | Onde | O que acontece | Como reproduzir | Esperado |
| --- | --- | --- | --- | --- | --- |
| A-01 | Médio | `decisoes.md` (Desempenho da 2.0, item 2) e desenho seção 1 | O gatilho do pg_trgm definido pelo Arquiteto ("p95 da busca com 10 mil envelopes > 150 ms") foi ATINGIDO na medição (t-p2-db: 891 e 930 ms, e o próprio teste imprime "ACIONADO"; minha medição: 1,05 s por signatário e 1,9 s por nome do documento). O `decisoes.md` cita só "1.000 = ~100 ms" e troca o gatilho por "dono com > 2.000 envelopes ou p95 da 1ª página > 150 ms em produção", sem registrar o número de 10 mil nem que o gatilho original disparou. A 1ª página sem filtro (274 a 282 ms) e `recusado` (355 a 376 ms) também passam da meta de 150 ms a 10.000. A busca pelo nome já passa de 150 ms a 1.000 envelopes (235 ms). | `t-p2-db.cjs` seção Desempenho; ou semear 10.000 envelopes do dono e chamar `sign_env_page(50,null,null,null,'contrato 77')` como authenticated. | Decisão do Maestro registrada com o número real (a decisão de aceitar é razoável: teto de 30 envios/dia e planos de 3 a 300/mês), explicitando que o gatilho original disparou e por que foi trocado. |
| A-02 | Baixo | `decisoes.md` (Desempenho da 2.0, item 3) | "`sign_env_list` 2,0 a 2,6x" subestima o medido (2,3 a 3,1x; 3,0x na minha medição a 10.000). | Mesmos testes. | Faixa correta (aceitação continua válida: a tela passa para `page`). |
| A-03 | Baixo (informativo, pré-existente) | M6 (`sign_env_public_decline/submit`) | As duas funções públicas fazem `select * into e public.sign_envelopes`, o que carrega `pdf_b64` (até 14,5 MB) a cada clique do signatário. Foram copiadas sem alteração, como manda a spec; não é regressão. Não medi o custo (lido no SQL). | Ler o corpo de M6. | Parte 3 (P2-18) deve partir deste corpo e trocar por colunas explícitas. |
| A-04 | Baixo (risco para o front 2.1 C2) | `sign_env_page`, cursor | O servidor entrega `next.created_at` com µs e aceita `timestamptz`; se o front passar o valor por `Date` do JS (ms), a página seguinte repete item (provado: o 1º item da página 2 ficou diferente do esperado). É o risco já descrito no desenho (P2-19); nada no banco impede. | Passar `new Date(next.created_at).toISOString()` como `p_after_created`. | O front enviar a string do servidor sem tocar (teste de front na 2.1 C2). |
| A-05 | Baixo | `_sign_norm_q` | Fusão de acentos só para o conjunto Latin-1 listado (não cobre, por exemplo, ś, ğ, ń). | Buscar "sao" não acha "Śão". | Aceitável para o público do produto; registrar. |
| A-06 | Baixo (informativo) | `sign_env_create`, replay | A repetição com a mesma chave compara só o sha256 do PDF; mudando nome do documento ou signatários com o mesmo PDF devolve o envelope antigo sem aviso. Lido no SQL, não executado. É o desenho (a chave do front liga PDF e signatários, P2-19). | Ler o corpo de M5. | Garantido no front; manter P2-19 como obrigatória. |

## O que não foi testado e por quê
- Qualquer coisa em produção: definições vivas de `sign_env_*`, ACL, índices, volume real, `pg_cron`/`pg_trgm`, locale (`[[:alpha:]]` testado só em C.UTF-8). A Verificação 0 do desenho (incluindo quantos donos reprovam em ON-1) não foi executada.
- PostgREST real (mensagens de `detail`, `plan_cache_mode` em `SET` de função, `invalid_cursor` como HTTP 400); só o Postgres e o Supabase falso.
- Cache frio (exigiria reiniciar o cluster local compartilhado).
- A existência do cron `lottus-sign-env-idem-purge` (sem `pg_cron` local); a purga só foi exercitada pela regra de 24 h dentro da `sign_env_create`. A função `_sign_env_idem_purge` não foi executada por mim.
- Concorrência entre `sign_env_create` e as RPCs públicas do mesmo envelope (por leitura não há ciclo de locks: a trava de advisory é só da create; não provado em paralelo).
- `gerar-reversao-1-6b.sh` (Parte 1) ao longo da cadeia da Parte 2 (coberto só pelo t-seg-db existente); a recusa do `gerar-reversao-p2.sh` quando a M1 já está aplicada foi lida, não executada.
- Consultas de auditoria da seção 12 do manual antes/depois (fora do que as sondas tocam) e alertas do advisor do Supabase (sem acesso).
- Telas (blocos 6 a 8): sem tela nesta etapa; o app existente foi coberto pelas suítes de navegador (verdes).
- Não li `nota-construcao-2-0.md` nem `auditoria-2-0-ciclo-1.md`.

## Pendências geradas (dono e prazo)
| ID | Descrição | Dono | Prazo |
| --- | --- | --- | --- |
| V2.0-01 | Registrar em `decisoes.md` os números de 10.000 (busca 0,9 a 1,9 s; 1ª página 0,27 a 0,28 s) e que o gatilho original do pg_trgm disparou; corrigir "2,0 a 2,6x" (A-01, A-02) | Maestro | antes do G4 desta etapa |
| V2.0-02 | Teste de front na 2.1 C2: o cursor trafega como string opaca (A-04, P2-19) | Desenvolvedor | 2.1 C2 |
| V2.0-03 | Parte 3: partir do corpo da M6 e trocar `select *` por colunas (A-03, P2-18) | Maestro | Parte 3 |
| V2.0-04 | Rodar a Verificação 0 (inclui ON-1) e comparar `pg_get_functiondef` vivos com o export antes de qualquer aplicação | Yuri/Maestro | antes do G7 |

## Seções reverificadas (regressão)
Parte 1 inteira e 2.1 pelas suítes acima (1.0 a 1.6 e 2.1: t-shell, t-comp, t-corr, t-layout, t-ac, t-regressao, t-perfil, t-onb, t-senha, t-verif, t-seg, t-texto, t-docs, t-status, t-admin-aal e as de banco), todas verdes contra o banco com M1..M6 aplicadas.
