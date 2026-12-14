# Partners · Multi-fundo na mesma conta (desenho)

Pedido do Yuri: "facilitar adicionar mais fundos dentro da plataforma em uma mesma conta". Ritmo: construir e avisar, sem ciclo de verificação por seção. Estado: **desenho + migração + testes locais prontos; NÃO aplicada; front NÃO construído.** Nada foi lido do banco de produção nesta tarefa (sem acesso); o que depende dele está na seção 9.

## 1. Estado atual (lido no código)

| Peça | Situação |
| --- | --- |
| `_partner()` (corpo de produção, em `20261206120000`) | Elege o vínculo ativo em fundo ativo, ordem: `partner_prefs.funder_id` preferido, depois `funder_members.created_at`. Sem vínculo: `forbidden`. **Já suporta usuário com vários fundos.** |
| `partner_me()` (`20261206150000`) | Já devolve `funder` (em uso, com `routing`) e `funders` (lista dos fundos ativos do usuário, com `role`). |
| Seletor de fundo no topo (`apps/partners/js/app.js`, linhas ~362 e ~426) | **Já existe**, mas só aparece com `me.funders.length > 1`. Chama `rpc('partner_switch_funder', {p_funder})` e recarrega em `#/painel`. |
| `partner_switch_funder` | **Não existe em nenhuma migração do repositório.** O front a chama, então ou existe só em produção (provável: o front veio de lá) ou o seletor quebra no 1º usuário com 2 fundos. Verificar (seção 9, consulta 1). |
| Como um fundo nasce | Só `partner_signup(p)` (cadastro aberto, `signup.js`): exige e-mail confirmado, bloqueia equipe Lottus, limite de 3 por usuário, cria fundo `routing=false`, membro administrador com `can_sign`, aceite dos termos; `funder_exists` por CNPJ. A tela B1 (`renderCompany`) só abre para conta **sem** fundo (`route()` em `signup.js`: `has_funder=true` vai para "acesso não está ativo"). |
| Convite | Administrador do fundo convida pessoa por `backoffice-access` (`action: partner_invite`) em Configurações › Equipe (`settings.js`). Se o e-mail já tem conta Lottus, o e-mail não sai e a tela manda a pessoa usar "Esqueci minha senha". |
| Aprovação | Admin da Lottus liga `routing` (Admin › Parceiros › Roteamento). Até lá o portal mostra o banner "Cadastro em análise" (`me.funder.routing === false`). |

## 2. Lacunas

1. **Não há como adicionar um 2º fundo**: nem botão, nem rota; a tela de cadastro é fechada para quem já tem fundo.
2. O seletor só aparece com 2+ fundos, então a pessoa com 1 fundo não descobre nada. Falta o item "Adicionar fundo" dentro do próprio seletor.
3. `partner_switch_funder` não está versionada (ver acima). Não há RPC de lista dedicada (a lista vai dentro de `partner_me`, sem status de verificação).
4. Limite e anti-abuso: o `signup_limit` (3) é do `partner_signup`; não há trava de rajada.
5. **Duas abas**: a preferência é por usuário, não por aba. Trocar de fundo na aba A muda o fundo das chamadas da aba B, que continua mostrando o fundo antigo (risco R1, seção 5).
6. Funções que assumem 1 fundo por usuário (seção 6).

## 3. Fluxo proposto

1. Usuário logado abre o seletor no topo (mostrado **sempre**, mesmo com 1 fundo; com 1 fundo vira um botão com o nome e "Adicionar fundo"). Lista: nome, papel, selo "Em análise" ou "Aprovado", marca de "Em uso". Último item: **Adicionar fundo** (some se `can_add=false`, com texto "Limite de 5 fundos por conta. Fale com a Lottus").
2. Clicar em outro fundo: `partner_switch_funder(p_funder)`, depois recarrega em `#/painel` (já é o comportamento atual).
3. **Adicionar fundo**: rota `#/adicionar-fundo` **dentro do portal** (não na tela de login). Reaproveita a mesma tela B1: extrair `renderCompany` para uma função que recebe `{ mode: 'add', st }` e troca só: título "Adicionar fundo", sem "Sair" (botão "Cancelar" volta ao painel), sem cartão de plano (já aceito) e submissão por `partner_add_funder({p})` no lugar de `partner_signup({p})`. Campos, máscaras, validação de DV, mensagens e termos: **os mesmos** (nenhuma regra duplicada). O representante vem pré-preenchido com o nome do usuário. `st` para o formulário (`terms_version`, `name`) vem de `partner_signup_state` (já existe).
4. Sucesso: toast "Fundo cadastrado. A Lottus vai analisar antes de enviar operações.", recarrega no novo fundo (a RPC já grava a preferência) e o banner de análise aparece.
5. Aprovação: o novo fundo entra no fluxo normal (`routing=false` até a Lottus ligar). O fundo em análise **não** libera nada do fundo antigo e vice-versa.
6. Erros novos para `ERRORS` em `core.js` e para `signup.js`: `funder_limit` "Esta conta já tem o máximo de fundos. Fale com a Lottus pelo canal [preencher]."; `rate_limited` "Muitos cadastros em pouco tempo. Tente de novo mais tarde."; `add_failed` "Não foi possível concluir agora. Tente de novo em instantes."; `forbidden` na troca "Você não tem acesso a este fundo." Os demais (`funder_exists` neutro, `cnpj_invalid`, `cpf_invalid`, `terms_required`, `signup_limit`) já têm texto.
7. Estados da tela: carregando (spinner da lista), vazio (não ocorre: há ao menos o fundo em uso), erro de rede ("Sem conexão com o servidor." + tentar de novo), sem permissão (cadastro de fundo não exige ser administrador do fundo atual), sucesso (acima).

## 4. Banco (migração `20261218100000_partners_multifundo.sql`, NÃO aplicada)

Só funções novas; nenhuma tabela ou coluna nova. `_partner()`, `partner_me()` e `partner_signup()` **não são alteradas**.

- `partner_my_funders()` retorna `{active, max, can_add, funders:[{id, legal_name, trade_name, kind, role, is_admin, in_use, routing, verification}]}`. `active` vem de `_partner()` (uma só fonte de verdade para "fundo em uso"). `verification` = `approved` (routing=true) ou `in_review`. Sem CNPJ.
- `partner_switch_funder(p_funder)`: `unauthorized` sem sessão, `invalid` se nulo, `forbidden` se não há vínculo **ativo do próprio `auth.uid()`** em fundo ativo (fundo alheio, inexistente e desativado dão a mesma resposta). Grava `partner_prefs` (update, senão insert, com trava por usuário).
- `partner_add_funder(p jsonb)`: exige `_partner()` (quem não tem fundo usa o cadastro aberto); `p` objeto e até 20 mil caracteres; trava por usuário (duplo clique/2 abas); `funder_limit` (5 vínculos ativos); `rate_limited` (3 vínculos novos em 24 h); chama **`partner_signup(p)`** (única regra de criação); localiza o vínculo novo por diferença de conjunto (não depende do formato do CNPJ); grava a preferência; audita `funder_added` (`details = {"via":"add_funder"}`, sem dado pessoal) no **novo** fundo. Se `partner_signup` não criar vínculo novo, `add_failed` desfaz tudo.
- Internas só `service_role`: `_partner_max_funders()` (5, um só lugar) e `_partner_set_pref(user, funder)`.
- Grants: `revoke all ... from public, anon`; `grant execute ... to authenticated` nas 3 RPCs. Todas `SECURITY DEFINER`, `search_path` vazio, `(select auth.uid())`.
- Índices: nenhum necessário se `funder_members` já tiver índice por `user_id` (consulta 4, seção 9). `partner_prefs` filtra por `user_id` (PK provável).
- Rollback: `supabase/rollback/20261218_multifundo_reverter.sql` remove as 2 RPCs novas e as 2 internas; **mantém** `partner_switch_funder` (o front a usa) e não apaga dados.

## 5. Regras de isolamento e segurança

1. **Nunca aceitar `funder_id` como fundo de trabalho.** Toda `partner_*` continua começando por `m := _partner()` e filtrando por `m.funder_id`. O único `funder_id` vindo do cliente é o **alvo** da troca, conferido contra `funder_members` do `auth.uid()`. Testado: `funder_id` dentro de `p` em `partner_add_funder` é ignorado.
2. RLS: sem mudança. Tabelas por fundo continuam sem leitura direta (RPC definer). Nenhuma policy nova precisa de `funder_id` do cliente.
3. Quem cria é o usuário logado e vira administrador só do **novo** fundo; não ganha nada nos outros. O novo fundo nasce `routing=false`: não recebe operações até a Lottus aprovar.
4. Limites: 5 fundos por conta (`_partner_max_funders()`), 3 vínculos novos em 24 h. **O `partner_signup` tem limite próprio de 3** (decisões do cadastro aberto): enquanto não for alterado, **o limite efetivo é 3**, e o 5 só passa a valer se o Yuri decidir subir o do `partner_signup` (pergunta 3).
5. Auditoria: `funder_added` no novo fundo. A troca de fundo não gera linha em `funder_changes` (evita ruído no histórico do fundo, que alimenta notificações); fica só a última escolha em `partner_prefs`. Se o Yuri quiser trilha de trocas, criar tabela própria (não `funder_changes`).
6. **R1, duas abas (risco real)**: a preferência é global por usuário. Escrita na aba B depois da troca na aba A vai para o fundo de A, enquanto a tela de B mostra o fundo antigo. Mitigação no front, obrigatória antes de liberar: (a) após trocar, avisar as outras abas (`BroadcastChannel`/evento `storage`) para recarregar; (b) ao voltar o foco para a aba (`visibilitychange`) comparar `partner_my_funders().active` com o fundo exibido e recarregar se diferirem; (c) ações destrutivas (aprovar, pagar, excluir) revalidam o fundo exibido contra `active` antes de enviar. Mitigação definitiva no servidor (fundo preso à sessão, não ao usuário) exige alterar `_partner()` e todas as RPCs de escrita: **não feita**; decisão do Maestro/Yuri.
7. Anti-enumeração: `forbidden` igual para fundo alheio, inexistente e desativado. `funder_exists` continua neutro no front.
8. Sem segredo novo, sem dado pessoal em log, CSP inalterada.

## 6. Impactos: o que assume 1 fundo por usuário (a reverificar, regra 14)

| Item | Problema com 2+ fundos | Ação |
| --- | --- | --- |
| API de leitura, `_api_updated_values` (migração `20261216100000`, **já aplicada**) | Só elege membro que pertence **apenas** ao fundo da chave. Se todos os membros ativos do fundo têm outro fundo, `valor_atualizado` sai vazio **sem aviso**. Pior com multi-fundo. | Não alterada aqui. Proposta (migração própria, depois de aprovada): eleger membro cujo fundo "em uso" por `_partner()` seja este (`partner_prefs.funder_id = p_funder`, ou sem preferência e este é o vínculo mais antigo). Ainda deixaria de fora fundos que ninguém tem em uso: solução completa exige um gancho interno em `_partner()` (fundo forçado só para `service_role`, dentro da transação). Decisão do Maestro. Enquanto isso, documentar na API que `valor_atualizado` pode vir nulo. |
| `_op_updated_value`, `partner_operation_note` (`20261214100000`) | Conferem `auth.uid()` membro do fundo da operação e usam `_partner()`: com fundo em uso diferente da operação retornam nulo/erro. Sem vazamento; só tela vazia se a aba estiver desatualizada (R1). | Cobrir no teste de troca de aba. |
| `_my_funder_id()` (existe em produção, versão reconstruída em `scripts/sign-local/prelude.sql`: `... where user_id = auth.uid() and active limit 1`, **sem ordem**) | Para quem tem 2 fundos devolve um fundo arbitrário; usada por `_email_funder` (e-mail do Sign com a identidade do fundo). Risco de e-mail sair com o fundo errado. | Ler o corpo real (consulta 2); se confirmar, ordenar igual a `_partner()` (migração própria). |
| `_sign_cpf_locked` (`20261126130000`) | Conta qualquer vínculo em `funder_members`: sem problema com vários. | Nenhuma. |
| `partner_save_member` / equipe (`settings.js`) | Edita `name`/`cpf`/`role` do membro **por fundo**. Pessoa em 2 fundos pode ter nome/CPF diferentes por fundo, contra "pessoa em `profiles`". | Ler `partner_save_member`/`funder_members` (consulta 5); se duplica `profiles`, decidir fonte única antes de liberar. |
| Convite (`backoffice-access`, `partner_invite`/`team-invite`) | Pessoa que já tem conta é adicionada sem e-mail ("use Esqueci minha senha"). Com multi-fundo isso vira o caminho normal de "convidar quem já está em outro fundo": o texto está errado para esse caso e a pessoa não é avisada. | Ler a função de borda (consulta 6). Front: trocar o aviso por "Esta pessoa já tem conta; o fundo aparece no seletor dela no próximo acesso". Avisar por e-mail é decisão do Yuri. |
| Admin › Parceiros › Acesso (`apps/admin/js/partners.js`, aba `acesso`, `bo_*`) | Lista membros do fundo; pessoa em vários fundos aparece em cada um. Desativar acesso é por vínculo (correto). Falta mostrar "também em N fundos" e a busca por e-mail não pode presumir 1 linha. | Ler as `bo_*` que listam membros (consulta 7). Melhoria opcional. |
| Rotinas e e-mails por fundo (`rotinas`, `_fund_payer_email`, notificações) | Endereçam por fundo, não por usuário. | Sem impacto esperado; conferir 1 caso. |
| Invest (`invest_accounts`) | Vínculo próprio (investidor), independente de `funder_members`. | Sem impacto. |
| Front: `dismissKey` do banner de faturamento | Já por `funder.id`. | OK. |
| Front: `localStorage` `lottus.rz2` (preferências de tabela) e faixa de datas do painel | Não são por fundo; são só preferências de tela, sem dado. | Aceitável; anotar. |
| Front: `signup.js route()` | `has_funder=true` mostra "acesso não está ativo". Com multi-fundo, quem tem fundos mas **todos** inativos cai aí (correto) e continua sem o botão de adicionar (correto, `_partner()` falha). | Sem mudança. |

## 7. Plano de reverificação (regra 14)

Mudança compartilhada = fonte do fundo em uso e portão de todas as `partner_*`. Reverificar, com a conta de teste em 2 fundos (A com dados, B vazio) em branch:
1. Testes locais: `bash scripts/partners-local/multifundo-run.sh` (67 de 67 neste desenho) e, depois do branch, repetir com o corpo **real** de `partner_signup`.
2. Para **cada** `partner_*` de leitura (painel, operações, séries, contabilidade, faturamento, conexões, marca, equipe, notificações, relatórios): trocar A para B e conferir que nada de A aparece; voltar e conferir. Registrar tabela "RPC x fundo A x fundo B".
3. Escrita: uma criação em cada fundo (ex.: chave de API, modelo, convite) e conferir o `funder_id` gravado.
4. API de leitura: chave do fundo A e do B, `valor_atualizado` presente/ausente conforme a seção 6.
5. Sign: e-mail disparado com cada fundo em uso (depende da consulta 2).
6. Admin: aba Acesso com pessoa em 2 fundos; ligar/desligar acesso só afeta o fundo escolhido.
7. Duas abas (R1): troca na aba A, ação na aba B, conferir que o aviso/recarga funciona.
8. Telas por largura (320, 375, 768, 1024, 1440, 1920) do seletor, do item "Adicionar fundo" e do formulário no modo `add`; teclado e leitor de tela no menu.
9. `node scripts/check.mjs`. Anon e usuário sem vínculo nas 3 RPCs (já no teste local).

## 8. Fora deste desenho (pendente)

Front (seletor sempre visível, rota `#/adicionar-fundo`, parametrizar `renderCompany`, mensagens, mitigação R1); e-mail à pessoa quando entra em novo fundo; fatura/plano do fundo adicional; unir contas de fundos já existentes sob um login (hoje 2 fundos têm 1 membro cada: vínculo manual pelo Admin ou convite).

## 9. Consultas de leitura para o Maestro (somente SELECT, produção)

1. `select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('partner_switch_funder','partner_signup','partner_signup_state','partner_my_funders','partner_add_funder');`
2. `select pg_get_functiondef('public._my_funder_id()'::regprocedure), pg_get_functiondef('public._email_funder()'::regprocedure);` (ajustar assinatura se houver argumento)
3. `select p.proname, pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and pg_get_functiondef(p.oid) ilike '%funder_members%' and pg_get_functiondef(p.oid) not ilike '%_partner()%' and p.prokind='f';` (acha todas as funções que leem vínculo sem passar por `_partner()`)
4. `select indexdef from pg_indexes where schemaname='public' and tablename in ('funder_members','partner_prefs'); select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid in ('public.funder_members'::regclass,'public.partner_prefs'::regclass);` (confirma se há UNIQUE em `user_id` — se houver, multi-fundo é impossível — e a PK de `partner_prefs`)
5. `select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name in ('partner_prefs','funder_members') order by table_name, ordinal_position;` e o corpo de `partner_save_member`.
6. Código da função de borda `backoffice-access` (ações `partner_invite`/`partner_resend`): o que faz com e-mail já existente em `auth.users`.
7. `select p.proname from pg_proc p where p.proname like 'bo\_%' and pg_get_functiondef(p.oid) ilike '%funder_members%';` e leitura das que listam membros.
8. `select count(*) filter (where n>1) as usuarios_com_varios, max(n) from (select user_id, count(*) n from funder_members where active group by user_id) t;` (hoje deve dar 0 e 1).

## 10. Perguntas de negócio ao Yuri (uma por vez, recomendação primeiro)

1. O fundo adicional passa pela **mesma aprovação** da Lottus (`routing=false` até aprovar)? Recomendo **sim**: é o que a RPC faz; mesma análise, sem exceção por conta antiga.
2. Fundo adicional paga plano à parte (faixa de PL, faturamento por fundo)? Recomendo **sim, por fundo**, já que o faturamento é por `funder_id`; confirmar se há desconto para o 2º fundo.
3. Limite de fundos por conta: 3 (regra atual do `partner_signup`) ou 5 (proposta)? Recomendo manter **3** até haver caso real; o 5 exige mudar o `partner_signup`.
4. Ao adicionar uma pessoa que já tem conta a outro fundo (convite), ela deve receber e-mail avisando? Recomendo **sim**.
5. Quem tem 2 fundos deve ver um painel consolidado (todos juntos) no futuro? Recomendo **não agora**: o isolamento por fundo é mais seguro; consolidado só com regra própria.
