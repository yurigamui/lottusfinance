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
| I-016 | B5: tratar o hash do Auth (confirmação de e-mail, recuperação) antes de apagá-lo; `detectSessionInUrl:false` hoje | Alta p/ 1.2 e 1.3 | Desenvolvedor | Verificação 1.1 |
| I-017 | B2/B3: logo com largura de 640 px sem CSS; fontes em px (usar rem) | Baixa | Desenvolvedor | Verificação 1.1 |
| I-018 | B6: título da aba "Lottus Invest" em texto; aceitar ou trocar | Baixa | Yuri/Designer | Verificação 1.1 |
| I-019 | Publicar `apps/invest` (Cloudflare Pages, domínio `invest.lottusfinance.com.br`) e adicionar `https://invest.lottusfinance.com.br/**` aos Redirect URLs do Auth | Média | Yuri | Verificação 1.1 |
| I-020 | Medir LCP em 4G e p95 da RPC com o app publicado; testar em Firefox/Safari e aparelho real | Média | Verificador | Verificação 1.1 |
| I-021 | M1 da 1.2: tratar o hash duplo do Auth `#/<rota>#access_token=…` no roteador; confirmar o formato real do hash com o Auth de verdade antes do release | Média | Desenvolvedor (1.3) | Verificação 1.2 |
| I-022 | L1, L3, L4 da 1.2 (texto "Faltam N" duplicado; reenvio que falha não deve consumir tentativa; limite e espaços na senha) | Baixa | Desenvolvedor (1.3) | Verificação 1.2 |
| I-023 | L2, L5, L6, L7, L8 da 1.2 (Voltar de Termos perde a senha; leitura em dobro de erros com leitor real; `Failed to fetch` no console; fontes em px; e-mail > 254) | Baixa | Desenvolvedor/Verificador | Verificação 1.2 |
| I-024 | MFA opcional: o passo do código é exigido só pelo front; as RPCs `invest_*` não checam `aal2` para quem tem fator verificado, então uma sessão aal1 chama RPC sem o código. Antes de a Parte 2 expor dados: exigir `aal2` nas RPCs de leitura quando o usuário tiver fator TOTP verificado | Alta (antes da Parte 2) | Arquiteto | Construção 1.3 |
| I-025 | 1.3: aviso "Sua sessão terminou" também aparece quando a renovação falha por rede; trava de 3 s é por carga da página, não persistente; login sem `maxlength` | Baixa | Desenvolvedor | Construção 1.3 |
| I-026 | 1.3: L-A (e-mail do convite não preenchido em `#/entrar` após F5; 1.4 trata), L-B ("Criar conta" visível com token inválido após F5), I-1 (`mfaNivel` falha aberta no front; ver I-024) | Baixa | Desenvolvedor (1.4) | Verificação 1.3 |
| I-027 | 1.4 M1: `#/termos` provisório forma laço com `#/vincular` sem "Sair"; a 1.8 deve entregar aceite e "Sair" (opcional antes: "Sair" provisório). B1 rótulo "Ir para o painel" quando destino é `#/conta` (usar "Continuar"); B3 `#/sem-acesso` perde variante no F5 (1.7) | Média (bloqueio da 1.8) | Desenvolvedor | Verificação 1.4 |
| I-028 | 1.5: conferir no painel do Auth (a) template do e-mail de recuperação em PT-BR, (b) Redirect URL `https://<domínio>/#/nova-senha` na allow-list, (c) validade do link de recuperação e se a troca de senha invalida sessões; (d) comportamento real de `setSession`/`updateUser` (insufficient_aal, same_password, reuso do link) com Auth real. B2: hash simples `#error_code=otp_expired` cai em `#/entrar` com aviso (aceitável) | Média | Yuri (painel) / Verificação Auth real | Verificação 1.5 |
| I-029 | 1.5 A1: "Tentar de novo" em `#/recuperar` sem feedback durante a trava de 3 s (corrigir na 1.6); A2 fallback `scope=local` do logout (sem defeito) | Baixa | Desenvolvedor (1.6) | Verificação 1.5 ciclo 2 |
| I-030 | 1.6 (resolver na 1.7): M1 modal em 160 px com 5 px de rolagem horizontal; B1 texto de servidor no logout global 5xx; B2 fator TOTP órfão se o DELETE falhar no cancelar; B3 `inert` também no link de pular e rodapé | Baixa | Desenvolvedor (1.7) | Verificação 1.6 |
| I-031 | 1.7 (resolver na 1.8): M1 variante `sem-acesso` velha (limpar no sucesso do vínculo e na revalidação ok); B2 regex do contato (excluir `:/\`); B4 texto de servidor no 500; B5 README desatualizado (linhas 4 e 18). Contato do fundo `contatoFundo` segue `[preencher]` (Yuri) | Baixa/Média | Desenvolvedor (1.8) | Verificação 1.7 |
| I-032 | 1.8: `invest_accept_terms` exige as duas versões, mas `pending_legal` traz só o tipo pendente; o front usa a versão do outro tipo vinda de `config.js`. Melhor: migração futura em que o servidor aceite só os pendentes ou devolva as versões ativas (arquiteto; produção só com OK) | Média (antes de publicar termos) | Arquiteto | Construção 1.8 |
| I-033 | 1.8: publicar `config.js` (URLs e versões de Termos/Privacidade) e `invest_legal_versions` juntos (I-032); M-1 depende também de I-024 (aal2 no servidor) | Média | Yuri/jurídico + Arquiteto | Verificação 1.8 |
