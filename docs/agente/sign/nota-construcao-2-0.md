# Nota de construção: Sign 2.0 Banco da Parte 2 (migrações M1 a M6)
02/12/2026 · Desenvolvedor · construída, **não verificada** (quem verifica é o `verificador` + `auditor-dados`). Nada foi aplicado em produção. Banco local isolado: `SIGN_DB=sign_dev2`, `SIGN_DB_ANTES=sign_dev2_antes` (e `_rev`, `_pre`, `_meio*` derivados). O esquema exportado e qualquer dump ficaram fora do repositório (`/root/sign-schema.sql`).

## O que foi feito (fatos)
Seis migrações, não aplicadas, em `supabase/migrations/`, como o desenho de `parte-2-arquitetura-migracao.md`:

| Nº | Arquivo | Conteúdo |
| --- | --- | --- |
| M1 | `20261201120000_sign_p2_helpers.sql` | 7 funções internas (`_sign_env_state`, `_sign_norm_q`, `_sign_text_safe`, `_sign_signer_name_ok`, `_sign_profile_complete`, `_senv_detail_url`, `_sign_env_item`). Gerada por `scripts/sign-local/gerar-m1.cjs` |
| M2 | `20261201121000_sign_p2_env_page.sql` | índice `sign_envelopes_owner_created_id_idx` (remove o prefixo `sign_envelopes_owner_idx`) e `sign_env_page` |
| M3 | `20261201122000_sign_p2_env_leitura.sql` | `sign_env_list` e `sign_env_get` redefinidas, `sign_env_signer_cpf` nova |
| M4 | `20261201123000_sign_p2_idem_tabela.sql` | tabela `sign_env_idem`, `_sign_env_idem_purge`, cron condicional |
| M5 | `20261201124000_sign_p2_env_create.sql` | `sign_env_create` com trava por usuário, idempotência, ON-1 e PD-10 |
| M6 | `20261201125000_sign_p2_links_email.sql` | `sign_env_public_decline` e `sign_env_public_submit` com `_senv_detail_url` |

Todas: idempotentes (2ª aplicação sem erro e sem diferença), pré-condição por `to_regprocedure`/`to_regclass` com mensagem `pre-condicao...`, cabeçalho com ORDEM DE APLICACAO, Como reverter, O que NAO reverte e `psql -v ON_ERROR_STOP=1 --single-transaction`, sem `begin`/`commit`/`\set`, sem `pg_trgm`, `search_path` vazio, grants explícitos (as 5 RPCs: `revoke ... from public, anon` + `grant ... to authenticated`; as 8 internas: `revoke ... from public, anon, authenticated` + `grant ... to service_role`) e `_sign_aal_ok` como primeiro comando de toda RPC `authenticated` (conferido por regex no `prosrc`). Nenhuma função recebe a linha de `sign_envelopes`: só `id` ou colunas. Sem invisível literal: M1 é ASCII puro; M2 a M5 também; M6 só tem os caracteres visíveis (aspas curvas e acentos) copiados do export.

- **Corpos copiados, alterando só o descrito:** `sign_env_create` e `sign_env_get` da 20261130140000; `sign_env_public_decline` e `_submit` do export (nenhuma migração do repositório as redefine). A M6 só troca o literal do link. O desenho dizia 2 ocorrências em `submit`; há **1** (a outra é o link `verificar.html?c=`, que não muda).
- **Classe de caracteres (PD-10):** `_sign_text_safe` não foi digitada: `gerar-m1.cjs` lê a classe vigente de `_sign_name_ok` (20261130120000, 1.321 itens em escapes) e a insere num modelo (`scripts/sign-local/modelos/`). `gerar-m1.cjs --check` confere a M1 gravada. O teste prova a equivalência por varredura de 1.112.064 pontos de código (7 a 8 s): as duas recusam exatamente os mesmos 964.968 e a classe é idêntica byte a byte.
- **Ambiente local:** `reset.sh` ganhou o modo `antes2` (até 20261130140000) e rótulos `SIGN_SO_ATE` 1.6c e 2.0a..2.0f; o `depois` agora inclui M1..M6. `prelude.sql` não precisou mudar (o cron é condicional e não existe `pg_cron` local).
- **Reversão:** `scripts/sign-local/gerar-reversao-p2.sh <banco ANTES> <diretório fora do repo>` gera `reversao-p2-m6.sql` a `m1.sql` e `reversao-p2-tudo.sql`, cada um com `\set ON_ERROR_STOP on`, `begin;` e `commit;`. Recusa gravar dentro do repositório (sem criar a pasta) e recusa rodar num banco que já tem a M1. Recusas atômicas: M1 enquanto qualquer outra função citar um helper; M4 enquanto qualquer função citar `sign_env_idem`.
- **Testes novos e ajustados:** `t-p2-db.cjs` (219 verificações), `fake-sign.cjs` (`sign_env_page` e `sign_env_signer_cpf`, mesmos modos de falha; 8 verificações no `t-p2-db`), `t-seg-db` (as 2 RPCs novas entram: 31 com portão; o banco da ordem de reversão da Parte 1 fica em `SIGN_SO_ATE=1.6c`), `t-docs-db` (forma do JSON da lista com os campos novos, o "ACHADO" do e-mail não confirmado virou asserção `email_not_confirmed`, nome do índice novo), `t-perfil-db` AC-B10 (a conta de teste ganhou CPF; o nome do remetente sem `full_name` é conferido em `_senv_owner_name` e o envio dá `profile_incomplete`, por causa do ON-1). `t-ciclo2-12-db` passou sem mudança (102/102).

## Resultados (neste ambiente, uma execução da bateria)
- `t-p2-db` **219/219**; `t-seg-db` 118/118; `t-docs-db` 22/22; `t-ciclo2-12-db` 102/102; `t-ciclo2-13-db` 103/103; `t-perfil-db` 141/141; `t-onb-db` 108/108; `t-verif-db` 205/205; `t-status` 35/35. `t-docs` 523/523, `t-texto` 837/837, `t-seg` 280/280 (interface, contra o falso; nenhum arquivo de `apps/sign` mudou, então o `?v=` não foi trocado); `node scripts/check.mjs`: 455 arquivos, 0 erro, 0 aviso; `node scripts/smoke.mjs sign`: nenhum problema. As evidências regravadas pelas suítes antigas (`evidencias-1-3/1-4/1-5`) foram revertidas com `git checkout`.
- **Prova do problema (create antiga, banco ANTES):** 5 chamadas paralelas com a mesma chave criaram **5** envelopes; com o contador em 25, 12 chamadas paralelas chegaram a **32** em 24 h (limite 30); com 3 de 8 documentos do plano, 12 chamadas passaram da cota (uso final acima de 8). **DEPOIS:** a mesma chave dá 1 envelope, 1 cota (+1) e 1 conjunto de e-mails (2, não 10); 30 chamadas com o contador em 25 criam exatamente 5; a cota fecha em 8 com 5 criadas e 7 `plan_limit`.
- **Lock por usuário:** com o lock do ivo seguro por outra sessão, a criação do ivo espera (backend em `wait advisory`) e a da mara passa em menos de 700 ms. `create` com PDF de 9,99 MB e 3 signatários: **460 a 520 ms** ponta a ponta (é o tempo máximo de lock do mesmo usuário).
- **Cursor:** 63 linhas (20 na mesma ms com micros diferentes, 20 com `created_at` idêntico), limites 1, 7, 63 e 100: ordem exata, sem repetir nem pular. Prova do porquê da string opaca: passar o cursor pelo `Date` do JS viu só 50 das 63 linhas.

## Números de desempenho (medidos, `auto_explain` com o plano real da função; p95 de 30 execuções; papel `authenticated`; 3 signatários por envelope; PDF de ~40 kB em todas as linhas do dono)
| Cenário | 1ª página (p95) | com `status=recusado` | com busca | página funda | `sign_env_list` |
| --- | --- | --- | --- | --- | --- |
| 200 (dono único) | 12 ms | 7 ms | 26 ms | 6 ms (cursor na linha 100) | 22 ms (antes 11) |
| 1.000, dono ~10% | 29 ms | 32 ms | 98 ms | 7 ms | 97 ms |
| 1.000, dono 100% | 30 ms | 34 ms | 107 ms | 8 ms | 124 ms (antes 48) |
| 10.000, dono ~10% | **275 ms** | 334 ms | **926 ms** | 7 ms | **1.058 ms** |
| 10.000, dono 100% | **263 ms** | 360 ms | **888 ms** | 6 ms | **1.040 ms** (antes 470) |
| 10.000 + 50 PDFs de 10 MB nas 50 mais recentes | 283 ms | 368 ms | 881 ms | 8 ms | 3 execuções, nenhuma passou de 2 s |

- **Plano da 1ª página e da página funda:** `Index Only Scan` no índice `sign_envelopes_owner_created_id_idx`, sem `Sort` e sem `Seq Scan` em `sign_envelopes`, nos 2 cenários de dono e nos 3 volumes (cada plano veio do `auto_explain`, não de um SELECT equivalente). Buffers da 1ª página: 746 (200), 742 a 769 (1.000), 911 a 915 (10.000). O tempo da página não depende da profundidade (6 a 9 ms em qualquer ponto).
- **TOAST:** 0 blocos lidos nas estatísticas (`toast_blks_read + hit`) para a 1ª página e para a lista com PDF de ~40 kB por linha, e com 50 linhas de 10 MB nas 50 mais recentes (tabela de 916 MB). Há controle positivo: ler `pdf_b64` de 20 linhas acusa blocos > 0.
- **Payload:** 1ª página com 50 itens: **50 kB bruto, 7 kB gzip** (a hipótese do desenho era 25 kB; ~1 kB por item com 3 signatários). `sign_env_list`: 199 kB (200), 996 kB (1.000), 9,99 MB bruto e 1,34 MB gzip (10.000).
- **Meta do manual:** 200 envelopes, p95 da 1ª página = 12 ms (≤ 150 ms): cumprida.
- **Custo do `counts`+`total` (a 1ª página menos a página funda):** 6 ms (200), 21 a 22 ms (1.000), **258 a 275 ms (10.000)**. O SQL isolado das contagens custa 110 ms (10.000, uma varredura do dono) e 135 ms com os 50 PDFs grandes. **Passa do gatilho de 100 ms do desenho (risco a / P2-13):** decidir cache ou denormalização (`has_declined`/`has_signed` por trigger) antes de a tela abrir a 1ª página de um dono com ~10 mil envelopes. Com até 1.000 não é problema.
- **Gatilho do `pg_trgm` (p95 da busca com 10 mil > 150 ms):** **acionado**: 888 a 926 ms (1.000: 98 a 107 ms, abaixo). A busca normaliza nome do envelope e nome+e-mail de cada signatário em toda linha do dono. O desenho manda decidir o índice (expressão sobre `_sign_norm_q`, ou `pg_trgm`) quando o gatilho dispara; não criei nada (escopo fechado).
- **`sign_env_list` (compatibilidade, P2-17):** a lista nova monta cada item por `_sign_env_item` (subconsultas de eventos por linha) e ficou **2,0 a 2,6 vezes mais lenta** que a antiga no mesmo gerador de dados: 11 para 22 ms (200), 48 para 124 ms (1.000), 470 para 1.040 ms (10.000). A ficha não define a "tolerância combinada" do `updated_at` por linha; a decisão é do Maestro (a pendência P2-17 aposenta a `list` quando a tela migrar para `page`). A tela atual (2.1) usa `list`: com 1.000 envelopes o p95 do banco passa de 48 para 124 ms, ainda dentro dos 150 ms.

## Decisões (registradas em `decisoes.md`)
Geração da classe pelo `gerar-m1.cjs`; rótulos do `reset.sh`; arquivos de reversão por migração mais um `tudo`; o link de conclusão não muda; M2 remove o índice prefixo; ajustes de teste por contrato novo (ON-1, e-mail não confirmado, 31 RPCs com portão).

## O que NÃO foi testado
- **Produção.** Nenhuma verificação 0 foi executada (volume real de envelopes, `datcollate`, quantos donos reprovam em `profile_complete` = P2-22, se `pg_cron`/`pg_trgm` existem, definições vivas de `sign_env_*` contra o export de 24/11).
- **PostgREST real:** mensagem de `invalid_cursor`/`invalid_status`, o `detail` do `invalid_signer` (aqui o falso repassa `details` do Postgres), `plan_cache_mode` no `SET` de função, ambiguidade de overload. O falso foi escrito por nós.
- **Cache frio.** Só cache quente: medir frio exigiria reiniciar o cluster local compartilhado (P2-24). O disco de teste é rápido; p95 real em produção pode ser maior.
- **`pg_cron`:** o agendamento da purga só roda se a extensão existir; localmente não existe, então o `cron.schedule` NÃO foi exercitado (só o ramo "sem pg_cron" e a função de purga chamada à mão).
- **`[[:alpha:]]` e locale de produção** (já era o risco da 1.2): o banco local é `C.UTF-8`.
- **`create index` sem CONCURRENTLY em tabela grande** (tempo de bloqueio): medido só em tabela de 10 a 100 mil linhas.
- **A Parte 1 revertida com a Parte 2 aplicada:** o arquivo `gerar-reversao-1-6b.sh` só vale depois de reverter M3 e M5 (documentado nos cabeçalhos); o teste da ordem de reversão da Parte 1 roda em banco sem a Parte 2 (`SIGN_SO_ATE=1.6c`). A combinação "reverter a 140000 com M3/M5 aplicadas" não foi executada.
- **Fluxos públicos de assinatura:** `submit` e `decline` foram exercitados (assinar, recusar, CPF errado, conclusão) e os e-mails lidos em `net.http_calls`; o envio real de e-mail não existe localmente.
- As funções de outras plataformas que leiam `sign_envelopes` em produção (só o repositório foi conferido: nenhum chamador fora de `apps/sign`).
- `sign_env_public_decline`/`_submit` continuam com `select * into e` (carregam `pdf_b64`); é comportamento antigo copiado do export, fora do escopo, e fica como dívida para a Parte 3 (P2-18).

## Pendências
Registradas/atualizadas em `pendencias.md`: P2.1-01 e P2.1-08 (resolvidas nas migrações, falta aplicar com OK), P2-16 (parcial), P2-23 (índice sem CONCURRENTLY) e P2-24 (cache frio e PostgREST real). P2-13 passa de "medir" para **"decidir"** (medido: 258 a 275 ms com 10 mil); o gatilho do `pg_trgm` foi acionado (888 a 926 ms com 10 mil).

## Próximo passo exato
`verificador` + `auditor-dados` sobre M1..M6 e `t-p2-db.cjs` (sem esta nota). Depois, decidir com o Maestro: (1) cache/denormalização de `counts` e índice de busca (números acima), (2) tolerância da `sign_env_list`. Só então a 2.2 (Detalhe) e a 2.3 a 2.5 (Novo envio) consomem `page`, `idem`, `profile_incomplete` e `invalid_signer.detail`.
