# STATUS: Lottus Sign · atualizado em 24/11/2026

**Leitura adotada (G0):** Modo **Parcial**. O back-end já existe no banco de produção (22 tabelas com RLS, ~50 RPCs `sign_*`/`verify_*`); o front logado não existe no repositório. As 3 páginas públicas são auditadas (relatorio.md, 23/11) e usam só as RPCs antigas (`sign_public_*`, `sign_collection_*`, `verify_collection*`); as RPCs de envelope (`sign_env_*`, `verify_envelope*`) não têm tela. Pedido do Yuri: construir o Sign completo, funcional, conforme a regulação brasileira.

Fase atual: **3 (Parte 1: Conta e identidade; G2 liberado em 24/11/2026)** · Seção atual: 1.2 Recuperar senha (1.1 aprovada com ressalvas) · Parte atual: nenhuma · Seção atual: nenhuma

## Linha de base (só leitura em produção, 24/11/2026)
| Item | Achado |
| --- | --- |
| Front no repo | `index.html` (entrar/criar conta/verificar), `assinar.html`, `verificar.html`; `pdfdoc.js` gera PDF no navegador |
| Tabelas `sign_*` | accounts, company_links, contacts, env_events, env_signers, envelopes, identity, messaging_config, otps, outbox, plans, trusted_roots; mais `signature_evidence` (cadeia de hash) e `signature_notifications`. Todas com RLS |
| RPCs ao usuário logado | sign_me, sign_profile_save, sign_account_save, sign_phone_send/verify, sign_cert_challenge, sign_root_*, sign_env_create/list/get/inbox/cancel/remind/pdf/my_link, sign_contacts_*, sign_company_*, sign_plan_state/request, sign_messaging_*, sign_my_documents, sign_onboarding_done, sign_otp_delivery |
| RPCs públicas (anon) | sign_env_public_get/submit/decline; sign_public_get/submit; sign_collection_get/submit; verify_envelope/_pdf; verify_collection/_pdf |
| Regras já no banco | PDF até 10 MB e começa com `%PDF-`; 1 a 10 signatários, CPF validado, e-mail único por envelope; validade 1 a 90 dias; limite de 30 envelopes em 24 h; cota de plano (`_sign_quota_check`); exige telefone verificado ou certificado com cadeia válida; ordem sequencial opcional; eventos com hash encadeado |
| Planos no banco | Grátis R$ 0 (3 docs), Essencial R$ 39 (20), Profissional R$ 99 (80), Empresa R$ 249 (300); extra R$ 2,40 / 1,90 / 1,40 |
| Não testado | RPCs `sign_env_*` executadas de ponta a ponta; OTP real; certificado ICP-Brasil real; envio de SMS/WhatsApp (sem provedor testado) |

## Painel
| Parte | Seção | Especificada | Construída | Verificada | Veredito | Ciclos |
| --- | --- | --- | --- | --- | --- | --- |
| 1 Conta e identidade | 1.1 Entrar e criar conta | sim | sim | sim | **Aprovada com ressalvas** (24/11) | 1 |
| 1 | 1.0 Shell e correções da 1.1 | sim | sim | sim | **Aprovada com ressalvas** (26/11; ciclo 2 pendente) | 1 |
| 1 | 1.4 Perfil e conta (+ pacote 1.0-C2) | sim | sim | sim | **Aprovada com ressalvas** (26/11, ciclo 3; 2 reprovações antes: V-01 ícone quebrado, N-01 texto null) | 3 |
| 1 | 1.5 Verificação de identidade | sim | sim | sim | **Aprovada com ressalvas** (27/11, ciclo 1; ciclo 2 pendente com a 1.3) | 1 |
| 1 | 1.3 Onboarding (+ ciclo 2 da 1.5) | sim | sim | sim | **Aprovada com ressalvas** (27/11, ciclo 1) | 1 |
| 1 | 1.2 Recuperar senha (+ ciclo 2 da 1.3) | sim | sim | sim | **Aprovada com ressalvas** (27/11, ciclo 1; ciclo 2 entregue na 1.6) | 1 |
| 1 | 1.6 Segurança da conta + C2-12 | sim | sim | sim | **Aprovada com ressalvas** (30/11, ciclo 2; reprovada no ciclo 1 por A1, MFA em só 6 RPCs). Migrações 20261130120000/130000/140000 NÃO aplicadas. Ciclo 3 pequeno pendente: N1 (Admin), N2 (ordem de reversão), N3, B1, B2 | 2 |

| 2 Envio e acompanhamento | 2.1 Lista de documentos | sim | sim | sim | **Aprovada com ressalvas** (02/12, ciclo 1; M-01 JS +6,24 kB aceito por decisão, M-02 paginação no servidor na migração da Parte 2, B-01..B-04 e P3 da auditoria no ciclo 2 junto da 2.3) | 1 |
| 2 | 2.0 Banco da Parte 2 (M1–M6, não aplicadas) | sim | sim | sim | **Aprovada com ressalvas** (02/12, ciclo 1; ciclo 2 pequeno: M-2 idempotência compara só o PDF, B-1/B-2 limites antes de decodificar, B-5/B-6, mapa de vínculos, A-04 cursor opaco) | 1 |
| 2 | 2.3+2.4+2.5 Novo envio (+ C2 da 2.1, lista em `sign_env_page`) | sim | sim | sim | **Aprovada com ressalvas** (02/12, ciclo 1; verificação + auditoria: nenhum bloqueante. Ciclo 2 junto da 2.2: M-02 apagar chave idem na saída e atualizar spec, B-01..B-05, aud. B-1 replay ignora filename. M-01/M-03: orçamento JS aceito e heap 180 MB a medir em celular. **A-1: link `env_` do e-mail sem página pública até a Parte 3, então o envio NÃO vai a produção antes da Parte 3**) | 1 |
| 2 | 2.2 Detalhe e linha do tempo (+ C2b da 2.3-2.5) | sim | sim | sim | **Aprovada com ressalvas** (03/12, ciclo 1; verificação + auditoria sem bloqueante. Ciclo 2 junto da 2.6: B-01 data quebrando em 320 px, aud. A-1 tirar ip/hash de `events` e owner_* da M3, A-2 `filename` por `_sign_text_safe` na M5, A-3 `sign_env_get/list` VOLATILE, B-06 spec 2.3 com texto antigo, B-05 intermitência do t-docs, B-02 mover fmtDataHora para o módulo lazy) | 1 |
| 2 | 2.6 Lembrar, cancelar, copiar link (+ C2 da 2.2, M7) | sim | sim | sim | **Aprovada com ressalvas** (03/12, ciclo 1; verificação: 2 médios A-01 rolagem do diálogo em lote, A-02 capturas 768/diálogos; auditoria: 2 médios M-1 deadlock de ordem de travas, M-2 sem teto de e-mails por destinatário. Ciclo 2 CONSTRUÍDO em 03/12, NÃO verificado: `nota-construcao-2-6-ciclo-2.md`) | 2 |
| 2 | 2.6 ciclo 2 | sim | sim | sim | **Reprovada no ciclo 2** (03/12; 1ª reprovação consecutiva; 15 achados antigos corrigidos. N-01 alto: envio sequencial trava sem aviso se o teto de e-mails barra o convite ao próximo; N-02 médio: dono-signatário que erra o CPF 5x fica sem saída. Auditoria: N-1 teto estoura sob concorrência, N-2 teto contornável/DoS, N-3 remind/cancel sem revalidar suspensão. Ciclo 3 em construção) | 2 |
## Modo de operação (25/11/2026)
Autônomo: sem perguntas ao Yuri; produção só leitura; jurídico `[preencher]`. Em andamento: `ux-alinhamento.md` (designer) e Fichas das Partes 2 a 6 (idealizador).

## Próximo passo exato
1. **Parte 1 FECHADA com ressalvas (01/12/2026)**: 1.0–1.6 aprovadas; fechamento aprovado no ciclo 4 (`verificacao-parte-1-ciclo-4.md`). Migrações da Parte 1 preparadas e NÃO aplicadas (aplicar só com OK do Yuri, com backup, transação única).
2. **Parte 2:** 2.1 aprovada com ressalvas. Feita (aprovada com ressalvas, 02/12). **2.2 Detalhe e linha do tempo + C2b CONSTRUÍDAS em 03/12, NÃO verificadas** (`nota-construcao-2-2.md`). Próximo passo exato: Maestro chama o `verificador` (só spec, caminhos e checklist da Fase 4) e o `auditor-dados` para a 2.2 e o C2b; depois 2.6. (Histórico: micro-spec única de **2.3+2.4+2.5 (Novo envio, 3 passos)**, verificada em conjunto; junto vai o ciclo 2 da 2.1 (aviso de sessão em storage/onSignedOut, zerar memória do filtro no sessionEnded, placeholder cortado em 320, reapertar teto do t-seg para ~7,5 kB, registrar remoção do ícone lapis) e o desenho da migração da Parte 2 (arquiteto: `sign_env_page`, `last_remind_at`, `updated_at`/`cancelled_at`, máscara de CPF, ON-1, `_sign_me()` na lista).

**2.6 ciclo 2 (A-01..A-09, M-1, M-2, B-1..B-6): CONSTRUÍDO em 03/12, NÃO verificado** (`nota-construcao-2-6-ciclo-2.md`). Próximo passo exato: Maestro chama o `verificador` (spec 2.6 + `nota` só para o caminho do que mudou: M5, M6, M7 editadas no lugar; `views/detalhe-acoes.js`, `lib/detalhe-acoes.js`, `lib/detalhe.js`, `views/envio.js`, `lib/envio.js`) e o `auditor-dados` (reverificar M-1 com conexões distintas, B-1 a B-3, o teto M-2 e a reversão); decisões do Yuri/DPO pendentes em P2.6-C2-3 e P2.6-C2-5. Ciclo 1 (texto original): **2.6 CONSTRUÍDA** (`nota-construcao-2-6.md`). Próximo passo exato: Maestro chama o `verificador` (só spec 2.6, caminhos e checklist da Fase 4) e o `auditor-dados` (M7 `20261203120000`, edições de M2/M3/M5, corrida do remind). M7 e demais migrações da Parte 2 seguem NÃO aplicadas (OK do Yuri, backup).

## Bloqueios que dependem do Yuri
Ver `pendencias.md` (J-01 a J-04, jurídico) e `docs/agente/depende-de-mim.md` (D-01 branch Supabase).

**2.6 ciclo 3 (N-01..N-05 da verificação; N-1..N-8 da auditoria): CONSTRUÍDO em 03/12, NÃO verificado** (`nota-construcao-2-6-ciclo-3.md`). Migrações M3, M5, M6 e M7 editadas no lugar (não aplicadas); front lazy do Detalhe com o estado "convite ainda não enviado" e "Reenviar convite"; `?v=20261203c`. Próximo passo exato: Maestro chama o `verificador` (spec 2.6 + `nota` só como caminho do construído + checklist da Fase 4) e o `auditor-dados`; o Yuri/DPO ainda decide os valores do teto, o opt-out e o texto ao destinatário (P2.6-C2-3).

**2.6 ciclo 3: APROVADA COM RESSALVAS (03/12)** — verificação (`verificacao-2-6-ciclo-3.md`) e auditoria (`auditoria-2-6-ciclo-3.md`) sem achado crítico/alto; N-01..N-05 e N-1..N-3 corrigidos com prova independente. Seção 2.6 **FECHADA**. Ressalvas: V3-01 (módulo lazy 7,4 kB gzip vs. 4 kB da spec: aceito, registrado em decisoes), V3-02 (captura com toast residual: ajuste de teste), V3-03 (textarea no lugar de input readonly: aceito), V3-04/C3-3 (teto 20/300 e opt-out: Yuri/DPO, P2.6-C2-3). **C3-1 (médio, LGPD):** `verify_envelope_pdf` e `verify_collection_pdf` STABLE com CPF como parâmetro → tornar VOLATILE na Parte 4 (verificação pública), conferindo que o front chama por POST; demais STABLE anônimas na Parte 3. **C3-2 (baixo):** `sign_env_public_decline` não confere prazo → Parte 3 (3.1). Não testado: Supabase/PostgREST/e-mail reais, Safari/Firefox/iOS, leitor de tela, CPU 4x.
**Próximo passo exato:** seção 2.8 (Inbox) — chamar `idealizador` para a micro-especificação.

**2.8 Inbox: CONSTRUÍDA em 03/12, NÃO verificada** (`nota-construcao-2-8.md`). Rota `#/documentos/para-assinar`, view lazy `views/inbox.js` + `lib/inbox.js`, item "Para assinar" no menu, M8 (`20261203130000`, não aplicada) testada só em Postgres local. Regra 14 reexecutada (deltas e teto do `t-seg` em `decisoes.md`). Fundos (`sign_my_documents`/`sign_my_link`) e DEP-3.1 (token `env_` sem página até a Parte 3) NÃO verificados. **Próximo passo exato:** Maestro revisa e commita; chama o `verificador` (só a spec 2.8, o caminho do construído e o checklist da Fase 4) e o `auditor-dados` (M8, `sign_env_inbox`, `sign_env_my_link`; Fundos "não verificado"); depois, 2.7 ou Parte 3.


**2.8 Inbox ciclo 1: APROVADA COM RESSALVAS (07/12)** — só a origem Sign; Fundos **não verificado** no banco (T-06). Verificação (`verificacao-2-8-ciclo-1.md`) e auditoria (`auditoria-2-8-ciclo-1.md`) sem achado crítico/alto. Seção 2.8 **FECHADA**. Ressalvas: orçamento de JS aceito (lazy 7,8 kB gzip; tetos t-seg 15.420 B e t-verif 89,1 kB, registrados); a 2.8 não vai a produção antes da 3.1 (item Sign leva a "Link indisponível" até a página aceitar `env_`). Pendências abertas: ver bloco "2.8 ciclo 1" em pendencias.md.
**Próximo passo exato:** 2.9 (PDF em Storage): depende de Edge Functions ausentes do repo (P2-20); avaliar com `arquiteto` o que dá para construir/verificar localmente; senão registrar bloqueio e seguir para a Fase 5 de fechamento da Parte 2 e a Parte 3 (3.1 assinatura pelo signatário).
