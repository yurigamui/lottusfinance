# Relatório de Verificação: ciclo 4 do fechamento da Parte 1 (Lottus Sign)

Commit verificado: 2832443. Verificador com contexto limpo (não li nota-construcao-*.md). Bancos locais isolados: `sign_verif12`, `sign_verif12_antes` (suítes), `sign_verif12_adm` (admin 126 + cadeia 1.4 a 1.6), `sign_verif12_n2*` (reversão e pré-condição). Nada em produção, nenhum código editado. Os `evidencias-*` regravados pelas suítes foram revertidos com `git checkout` (árvore limpa).

## Veredito: a Parte 1 PODE FECHAR (Aprovada com ressalvas)
Nenhum achado bloqueante ou alto. Ressalvas médias/baixas abaixo; a principal para a Fase 7 é a colisão de versão entre duas migrações da main (M-1).

## Itens do ciclo 4
| Item | Resultado | Evidência |
| --- | --- | --- |
| F1/A1 5 RPCs de backoffice fora do portão | OK. A 140000 não cita as 5 em nenhuma função (grep em todas as migrações). Num banco construído na ordem por timestamp (schema, 20261126120000_admin_seguranca, 1.4, 1.5, 1.3, ciclo 2, 120000, 130000, 140000): `sign_messaging_save`, `sign_root_add`, `sign_root_toggle` seguem como invólucro (`_staff`, `_impl`), `_*_impl` intactas, nenhuma das 5 chama `_sign_aal_ok`. Staff admin com fator verificado e JWT aal1: get/list/save/toggle funcionam e gravam `staff_actions` só com nomes de campos; `sign_env_list` com o mesmo token dá `aal2_required`; analista dá `insufficient_level`; anon `permission denied`. 29 funções com portão. | script próprio em `scratchpad` (`f1.sql`) |
| Ordem por timestamp | Coerente: 126 (wrap) antes de 130/140. Ver M-1 (duas migrações com o mesmo timestamp). `reset.sh` e `t-seg-db` (116/116) não aplicam a migração admin; o teste conjunto acima foi feito por mim. `supabase/tests/admin_seguranca_sign.sql` não foi executado (precisa de `scripts/test-db.sh` e stubs Wealth; ver "não testado"). | |
| Admin sem tags duplicadas / catch limpo | OK. `index.html`: um `<script>` por arquivo, versões `20261201b` coerentes. `app.js`: um só `catch` (`mine !== navSeq`, `signOut(true)` para mfa/forbidden/JWT/session/not_authenticated, `errorCard(message(e))` para o resto, inclusive `aal2_required`). `core.js` texto sem promessa de "entrar de novo". `mensageria.js`: o `catch` de `sign_root_add` separa permissão/MFA/rede (B.message) de PEM inválido. Nenhum `?v=` do Sign ficou em `20261201a`. | leitura; `t-admin-aal` 13/13 |
| Nada da main revertido | OK. `git diff origin/main` fora de `docs/agente/sign`, `apps/sign`, `scripts/sign-local` contém só 5 arquivos: 4 do Admin (limpeza do merge: remove tags/ catch duplicados da versão antiga e mantém o da main) e a 140000. `apps/wealth`, `partners`, `site`, `news`: sem diferença. | `git diff origin/main --stat` |
| F2 reversão atômica | OK. Geradores (1-6, 1-6b, c2-12) emitem `\set ON_ERROR_STOP on; begin; ... commit;` e recusam gravar dentro do repositório. Com a 130000+140000 aplicadas, rodar a reversão da 130000 em `psql` SEM ON_ERROR_STOP: recusa, `_sign_aal_ok` continua existindo (29 funções com portão) e `sign_env_list` responde. Repetido removendo a linha `\set`: os comandos seguintes falham com "transaction is aborted", o `commit` vira rollback, nada muda. Ordem correta (rev140 e depois rev130) reverte tudo (0 funções com portão, `_sign_aal_ok` removida). | `scratchpad/rev130*.sql` |
| M2 pré-condição na 140000 | OK com ressalva (B-1). Sem a 130000 a migração aborta com "pré-condição: aplique a 20261130130000". | banco `sign_verif12_n2c` |
| F3 Mapa de Vínculos | OK. Cabeçalho "fechado em 01/12", sem "(não verificado)" nem "hoje Em construção"; inclui entradas de Perfil/Verificação/certificado, Admin e telas em construção. Conferi contra o código: "Esqueci minha senha" (`entrar.js`), "Não reconhece? Sair" (`senha.js`), banner do shell só em link de cadastro (`app.js`), tabela `sign_trusted_roots` existe no esquema. Linha do Admin diz honestamente "NÃO testado em navegador". | leitura |
| F4 pendencias.md | OK. Coluna "Situação" existe; todas as linhas têm valor (a única linha com 11 campos é A15-M1, com `\|` no texto, e tem Situação). Comparado com a versão anterior (`git show HEAD~1`): 0 IDs removidos, 5 novos (PD-14 a PD-18); só PD-11 e PD-12 mudaram de texto. M-1, M-3, T-09, P-01, P-02, A15-M1, 1.2-B constam como resolvidos com motivo. A classificação é do desenvolvedor, não reverificada item a item por mim. | diff de IDs |
| F7 rótulo do teste | OK (t-seg 280/280). | |
| F8 "Esqueci minha senha" | OK em `entrar.js` (link, mensagem de limite, tela "Confirme seu e-mail"), igual ao Partners. | grep |
| F9 aviso na Nova senha | OK. Recuperação mostra "Conta: x" e "Este link abriu a conta acima neste navegador. Não reconhece? Sair"; o alerta "Você entrou como x. Não é você?" ficou só no shell para link de cadastro (captura 320 claro e 1280 escuro). Ver B-3 (espaçamento) e B-4 (comentário velho). | capturas |
| F10 foco do h1 | PARCIAL. A regra CSS existe (`outline: 2px solid var(--rosa)`), mas não achei captura com o h1 focado; não vi o resultado visual. | leitura de CSS |

## Suítes (rodadas por mim, `SIGN_DB=sign_verif12`, `SIGN_DB_ANTES=sign_verif12_antes`)
| Teste | Resultado |
| --- | --- |
| `node scripts/check.mjs` | 430 arquivos, 0 erro, 0 aviso |
| `node scripts/smoke.mjs sign` | "nenhum problema" (todos os apps, 7 larguras) |
| t-admin-aal / t-seg / t-seg-db | 13 / 280 / 116 |
| t-ciclo2-12-db / t-ciclo2-13-db | 102 / 103 |
| t-perfil-db / t-onb-db / t-verif-db | 141 / 108 / 205 |
| t-texto / t-senha / t-layout / t-ac / t-comp / t-corr | 837 / 278 / 99 / 95 / 63 / 45 |
| t-perfil | 1ª execução 246/247 (FALHA "AC-R3 aviso de sessão em #/entrar"); 2 reexecuções 247/247 (ver B-2) |
| t-onb / t-verif / t-regr-pv / t-regressao | 496 / 321 / 5 / 36 capturas |
| t-shell, 10 seguidas | 10 de 10 com 190 de 190 |
Não rodei `cmp-capturas.py`.
Capturas abertas por mim: Nova senha (claro/escuro, 320, 768, 1280, 2560, aviso "Conta" e "Sair"), aviso "Você entrou como" no shell (320 claro, 1280 escuro), Segurança com MFA ativo (768 claro). Sem corte nem rolagem horizontal nelas. A tela "Esqueci minha senha" (Entrar) e o h1 focado em Conta não foram abertos por mim.

## Achados
### ALTO / BLOQUEANTE
Nenhum.
### MÉDIO
- **M-1. Duas migrações com o mesmo timestamp `20261126120000`** (`..._admin_seguranca_sign_mensageria.sql` e `..._sign_perfil_fonte_unica.sql`), ambas na main. O Supabase CLI usa o prefixo como versão única: `db push` falha por chave duplicada ou ignora uma. Também faz a ordem entre elas ser só alfabética (aqui a admin vem antes, o que é o desejado). Origem na main, não do ciclo 4, mas a coerência de ordem que o ciclo 4 declara depende disso. Reproduzir: `ls supabase/migrations | grep 20261126120000`. Corrigir (decisão do Arquiteto): renomear uma delas antes da Fase 7 (ex.: admin para `20261126120500`), reajustando `reset.sh`/README/docs. Não registrado em pendencias.md.
### BAIXO
- **B-1.** A pré-condição da 140000 só protege sob transação única ou ON_ERROR_STOP (CLI do Supabase, `psql --single-transaction`, ou `-v ON_ERROR_STOP=1`). Em `psql -f` puro, a migração falha na pré-condição mas continua e cria as 23 funções com portão sem `_sign_aal_ok` (reproduzido: 23 funções criadas, Sign cairia). O cabeçalho já avisa como aplicar; manter o aviso no roteiro de release.
- **B-2.** `t-perfil` falhou uma vez (AC-R3, aviso "Sua sessão terminou" em `#/entrar`) enquanto eu rodava outros processos em paralelo; passou em 2 reexecuções. Provável flake de temporização, não comprovado. Vale vigiar.
- **B-3.** Aviso da Nova senha ("Este link abriu a conta acima...") tem entrelinha irregular: a segunda linha, que contém o botão "Sair" (min 44 px), fica bem mais afastada da primeira em 320/768/1280/2560. Cosmético.
- **B-4.** Comentário velho em `apps/sign/js/app.js:64` ("a Nova senha sempre mostra 'Você entrou como…'") contradiz o texto novo. Cosmético.
- **B-5.** F10 sem evidência visual (só CSS).

## O que não foi testado
Admin em navegador (inclusive Mensageria, `aal2_required` renderizado, gestão de raízes ICP; só leitura de código, `t-admin-aal` e SQL); `supabase/tests/admin_seguranca_sign.sql` e `scripts/test-db.sh` (não rodei); Supabase/GoTrue reais, produção (valor de `require_mfa`, `bo_*`, ACL reais), Edge Functions e borda do certificado (T-07); `cmp-capturas.py`; foco do h1 e tela "Esqueci minha senha" visualmente; Safari/Firefox, leitor de tela, zoom 200%; desempenho em rede real; nova jornada ponta a ponta de navegador (me apoiei nas suítes de navegador t-*). As alegações de "resolvida" em pendencias.md foram checadas só por consistência textual e pelas suítes, não item a item.

## Próximo passo
Registrar M-1 em pendencias.md (dono Arquiteto, Fase 7) e decidir o renome; em seguida o Maestro informa o Yuri (G5) e abre a Ficha da Parte 2.
