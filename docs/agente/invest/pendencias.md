# PENDÊNCIAS: Lottus Invest
| ID | Descrição | Severidade | Dono | Origem |
| --- | --- | --- | --- | --- |
| I-001 | Código Expo fora do repositório (D-02); v1 proposta como web em `apps/invest` | Decisão | Yuri | G1 |
| I-003 | Informe de rendimentos: fonte oficial e validador (contador/jurídico) | Alta, jurídico | Yuri | Ficha |
| I-004 | Textos legais (termos, privacidade, CNPJ do emissor) `[preencher]` | Bloqueia lançamento | Yuri | Ficha |
| I-005 | `invest_claim` nunca exercitado com dados reais (0 contas) | Média | Maestro | Ficha |
| I-006 | Regra para lacunas em `debenture_valuations` na evolução | Média | Arquiteto | Ficha |
| I-007 | A1–A4: `invest_invite_get`/`invest_claim` não cobrem convite usado, e-mail confirmado no ramo com token, token usado por outra conta, limite de uso (migração a escrever, não aplicada) | Média | Arquiteto | Revisão da Parte 1 |
| I-008 | A5: rascunho do novo texto do e-mail em `email-convite-rascunho.md`; falta revisão jurídica e migração para trocá-lo (não aplicada) | Alta, jurídico | Yuri | Revisão da Parte 1 |
| I-009 | A6: `portal_investor_view` (link legado) anônima, sem limite, com documento completo | Média, pré-existente | Yuri | Revisão da Parte 1 |
| I-010 | Config do Auth não verificada (confirmar e-mail, mínimo de senha, rate limit, JWT, SMTP, Redirect URLs com o domínio do Invest) | Média | Yuri (painel) | Revisão da Parte 1 |
| I-011 | Convite legado com `expires_at` nulo (1 registro) | Baixa | Arquiteto | Revisão da Parte 1 |
| I-012 | `scripts/test-db.sh` completo falha antes dos testes: `20261123125000_wealth_v2…` chama `_w_pos(uuid,date)` que o stub local não tem (preexistente, sem relação com o Invest); regressão rodada com `PG_ONLY` | Média | Maestro | Construção migração acesso |
| I-013 | Limite por IP na borda (Cloudflare) para `invest_invite_get`. O purge agora é agendado pela própria migração (se houver pg_cron) e só tokens existentes gravam contagem | Baixa | Yuri | Verificação ciclo 1 (M1 resolvido) |
| I-014 | B1: `invest_acceptances.user_id` é `ON DELETE RESTRICT` e protegido por `_guard_delete`: depois do primeiro aceite o usuário não pode ser excluído do Auth. Decidir guarda dos aceites x pedido de apagamento (LGPD) | Baixa, jurídico | Yuri | Verificação ciclo 1 |
| I-015 | Conferir no branch/produção os privilégios padrão do Supabase para função e tabela nova, o índice `invest_invites_token_hash_idx` e comparar os corpos de produção do rollback antes de aplicar | Média | Desenvolvedor | Verificação ciclo 1 |
