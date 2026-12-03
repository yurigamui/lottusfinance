# Auditoria de dados e segurança, Lottus Sign, seção 2.6, ciclo 3

Auditor: [AUDITOR] (somente leitura; nada tocou produção; nenhum schema, dump ou segredo foi gravado no repositório). Data: 03/12/2026.
Escopo: migrações 20261201122000 (M3), 20261201124000 (M5), 20261201125000 (M6), 20261203120000 (M7), mais gerar-reversao-p2.sh.
Método: reauditoria independente em Postgres 16 local (bancos aud3_depois, aud3_rev, aud3_pre; esquema de /root/sign-schema.sql, que fica fora do repositório). Testes próprios, escritos para esta auditoria; as notas de construção e os testes existentes não foram usados como prova.
Não testado: PostgREST real (GET versus POST, cache), Supabase hospedado, envio real de e-mail (`net.http_post` é stub), carga acima de 40 conexões simultâneas, produção.

## Veredito

APROVADA COM RESSALVAS. Sem achado crítico ou alto. N-1, N-2 e N-3 estão corrigidos, com prova de concorrência. N-6 está corrigido para as autenticadas pedidas e resta uma parte (ver C3-1). N-8 continua aberto. Há 1 achado médio (C3-1, LGPD/URL), 2 baixos e 3 informativos. Nenhum bloqueia a seção.

## Reauditoria dos achados do ciclo 2

| Achado | Estado | Evidência (medida) |
|---|---|---|
| N-1 teto estoura sob concorrência | CORRIGIDO | Destino com 19 de 20 eventos (e-mails em 4 grafias) e 40 lembretes simultâneos em envelopes distintos: 1 passou, 39 `email_limit` (DETAIL `dest`), total 20. Dono com 299 de 300 e 40 lembretes para destinos distintos: 1 passou, 39 `owner`, total 300. Mistura de 8 `sign_env_create` com 8 `sign_env_remind` num destino com 18 de 20: 2 passaram, 14 `email_limit`, total 20. O ciclo 2 media +4 e +9. |
| N-2 contornável e vetor de negação de serviço | CORRIGIDO | Contagem só do mesmo dono (`o.owner = p_owner`): outro dono enviou normalmente ao destino saturado (300 eventos da ana, 0 bloqueio ao dono f1...05). Sem oráculo entre donos: o DETAIL só descreve a contagem do próprio dono. `_senv_email_norm` cobre caixa, espaços, `+tag`, pontos do Gmail, googlemail, ponto final do domínio. Ver C3-3 e C3-4 para o que sobra. |
| N-3 remind/cancel sem revalidar suspensão | CORRIGIDO | Dono suspenso: `remind` dá `account_suspended`. `cancel` cancela e envia 0 e-mails (suspenso: 0; sem identidade: 0; normal: 2). A checagem vem depois de `not_open`, então não vaza estado de conta a quem não é o caso. `_senv_owner_ok` usa a mesma regra de identidade de `sign_env_create`. |
| N-6 STABLE acessível por GET | PARCIAL | As 11 autenticadas pedidas (5 do B-5 e 6 da M7) são VOLATILE, com ACL inalterada. Sobram STABLE com execute aberto: ver C3-1. |
| N-8 recusa sem conferir prazo | NÃO CORRIGIDO | Envelope `open` vencido: `sign_env_public_decline` passou e cancelou (status `cancelled`); `sign_env_public_submit` deu `expired`. O corpo da M6 não checa `expires_at`. Ver C3-2. |

## Itens pedidos, sem achado

- Grants e execute: `_senv_cap`, `_senv_email_norm` e `_senv_owner_ok` só `service_role`; `_senv_notify` sem grant a anon, authenticated, public. anon e authenticated recebem `permission denied` ao chamar os quatro. `sign_env_remind`, `cancel`, `my_link`, `get`, `list`, `create`, `signer_cpf`: anon sem execute, authenticated com. `sign_env_public_submit` e `decline` mantêm o grant público (assinatura sem conta). Todas SECURITY DEFINER com `search_path` vazio e objetos qualificados.
- RLS: tabelas `sign_*` com RLS ligado e sem política; acesso direto como authenticated dá `permission denied`.
- Ordem de travas (envelope, signatário, dono) e deadlock: 288 operações concorrentes aleatórias (remind, cancel, submit, decline, my_link, get e list; 72 envelopes sequenciais de 3 signatários, 6 rodadas, 72 conexões por rodada): 0 deadlocks. Por leitura de código: `_senv_notify` só pega a trava do dono depois de quem o chama ter travado envelope e signatário; `sign_env_public_get` também trava envelope primeiro; `sign_env_create` pega a trava por usuário antes da do dono e ninguém faz o inverso.
- Subtransação do submit: quando `email_limit` é engolido, a assinatura segue e o evento `invite_deferred` é gravado; a trava do dono é liberada junto com o savepoint.
- VOLATILE/STABLE: `_senv_cap` e `_senv_owner_ok` são STABLE internas, chamadas depois da trava, em instrução nova (o plpgsql toma nova foto depois do `pg_advisory_xact_lock`); a contagem vê os eventos já confirmados e os da própria transação. Prova: os testes acima. `sign_env_get` (VOLATILE) chama `_senv_cap` por signatário pendente sem convite, só leitura.
- Janela de 91 dias da contagem cobre o prazo máximo de 90 dias do envelope.
- Reversão: `gerar-reversao-p2.sh` gerado do banco ANTES (aud3_pre), `m7` a `m1` aplicados em ordem num banco com tudo aplicado (aud3_rev): funções, ACL e volatilidade ficam idênticas ao ANTES (hash do `pg_get_functiondef`, `proacl`, `provolatile`) e os índices também. O script recusa gravar dentro do repositório e recusa banco já com a M1. Não revertem dados: eventos `sent`, `reminder_sent`, `link_issued` e `invite_deferred` já gravados (informado nos cabeçalhos).
- LGPD: o novo `link_issued` e o `invite_deferred` não gravam token, e-mail nem CPF. `sign_env_get` devolve CPF mascarado. O que a contagem lê (e-mail do signatário em `sent`) já existia na cadeia.

## Achados por severidade

### Médio

**C3-1. STABLE com CPF e tokens em URL, sobra da N-6 (anônimas).** `verify_envelope_pdf(code, cpf)` e `verify_collection_pdf(code, cpf)` são STABLE com execute para anon: o PostgREST aceita GET, e o CPF completo iria na URL (log de CDN e proxy, histórico, cache). Também `sign_public_get(token)`, `sign_collection_get(token)`, `verify_envelope(code)` e `verify_collection(code)` (token ou código na URL), e, autenticadas, `signature_receipt(uuid)` e `is_staff()`. A M7 deixa essas de propósito para a Parte 3. Não testei o GET no PostgREST (não há PostgREST local). Recomendação: as duas de PDF com CPF passam a VOLATILE já (`alter function ... volatile`, sem outra mudança, mas confira antes que o front chama por POST, que é o padrão de `rpc()` do supabase-js); as demais ficam para a 3.1 com decisão registrada.

### Baixo

**C3-2. N-8 persiste: recusa de envelope vencido.** Ver tabela. Impacto: o signatário cancela o que já venceu e o dono recebe o e-mail de recusa; o histórico fica com `declined` depois do prazo. Correção: em `sign_env_public_decline`, depois de `link_invalid`, `if e.expires_at < now() then raise exception 'expired'`; ou aceitar de propósito e registrar a decisão.

**C3-3. Teto contornável por várias contas e sem descadastro.** O teto agora é por dono (20 por destinatário e 300 por dono em 24 h). Quem abre várias contas, cada uma com telefone verificado e perfil completo, soma 20 por destinatário por conta. É a consequência da decisão do N-2 (um terceiro não bloqueia outro dono) e o preço dela. A resposta correta ao abuso continua sendo o opt-out/descadastro e a lista de bloqueio por destinatário, pendência P2.6-C2-3 (Yuri e DPO). Sem ela, um destinatário não tem como parar e-mails de donos distintos.

### Informativo

**C3-4. Limites da forma canônica.** `+tag` é removido em todos os domínios (dois destinatários distintos `a+1@` e `a+2@` de um domínio próprio contam juntos, o que pode dar falso bloqueio raro); em domínio próprio com pontos ou catch-all o contorno continua possível (por isso o teto por dono de 300 existe). Caracteres de largura zero e letras de largura total não são normalizados (a validação do create aceita; o endereço é outro e provavelmente rejeitado pelo servidor de e-mail). `+tag@x.com` (usuário vazio) é mantido. Nada disso passa do teto por dono.

**C3-5. E-mails fora da conta.** O e-mail de cancelamento e o de conclusão não entram no teto (como declarado), mas cada um exige um envelope existente e cada envelope é criado sob o teto e o limite de 30 por dia; o excesso é limitado a um e-mail por signatário por envelope.

**C3-6. Custo e concorrência.** `_senv_cap` mediu 7,6 ms numa base pequena (o relatório de construção afirma p95 abaixo de 100 ms com 1.000 envelopes, não refeito aqui). A trava do dono serializa os envios de uma mesma conta: uma conta com muitos envelopes e muitas chamadas simultâneas faz fila, só contra si mesma. `sign_env_my_link` zera `attempts` por pedido do signatário autenticado (N-02): quem controla a conta do signatário já controla a caixa de e-mail, mas anota-se que o limite de 5 tentativas de CPF vale por link, não por signatário.

## Arquivos
- /home/user/lottusfinance/docs/agente/sign/auditoria-2-6-ciclo-3.md (este relatório)
- Migrações auditadas: /home/user/lottusfinance/supabase/migrations/20261201122000_sign_p2_env_leitura.sql, 20261201124000_sign_p2_env_create.sql, 20261201125000_sign_p2_links_email.sql, 20261203120000_sign_2_6_acoes.sql
- Reversão: /home/user/lottusfinance/scripts/sign-local/gerar-reversao-p2.sh
