# STATUS: Lottus Invest · atualizado em 12/12/2026

Modo: Parcial · Fase atual: 2 (G1 aprovado; G2 da Parte 1 fechado em 09/12) · Parte atual: 2 (Painel) FECHADA em 12/12/2026; próxima: Parte 3 (Evolução) · Seção atual: nenhuma

Leitura adotada: o pedido do Yuri (dashboard com evolução, relatórios, informe de rendimentos) vira uma plataforma de consulta v1. Banco lido só em leitura; nada alterado.

## Painel
| Parte | Seção | Especificada | Construída | Verificada | Veredito | Ciclos |
| --- | --- | --- | --- | --- | --- | --- |
| 1 Acesso e conta | Banco: convite, vínculo, termos | sim | sim | sim | Aprovada com ressalvas (aplicada em produção) | 2 |
| 1 Acesso e conta | 1.1 Convite (e casca de `apps/invest`) | sim | sim | sim | Aprovada com ressalvas (M1 e B1 corrigidos depois) | 1 |
| 1 Acesso e conta | 1.2 Criar conta (e tratamento do hash do Auth) | sim | sim | sim | Aprovada com ressalvas (M1 vai para a 1.3) | 1 |
| 1 Acesso e conta | 1.3 Entrar | sim | sim | sim | Aprovada com ressalvas | 1 |
| 1 Acesso e conta | 1.4 Vincular | sim | sim | sim | Aprovada com ressalvas (M1 vai à 1.8) | 1 |
| 1 Acesso e conta | 1.5 Recuperar senha | sim | sim | sim | Aprovada com ressalvas | 2 |
| 1 Acesso e conta | 1.6 Conta e sair | sim | sim | sim | Aprovada com ressalvas | 1 |
| 1 Acesso e conta | 1.7 Sem acesso | sim | sim | sim | Aprovada com ressalvas | 1 |
| 1 Acesso e conta | 1.8 Termos e privacidade | sim | sim | sim | Aprovada (ciclo 2) | 2 |
| 2 Painel | 2.1 Gate das RPCs legadas e 2.2 `invest_painel` | sim | sim | sim | Aprovada com ressalvas (aplicada em produção em 10/12) | 1 |
| 2 Painel | 2.3 Casca interna, 2.4 Resumo, 2.5 Posições, 2.6 Próximos, 2.7 Avisos | sim | sim | sim | Aprovada com ressalvas (ciclo 1 reprovada por V-01; ciclo 2 aprovada) | 2 |

## Migração de acesso (20261211100000_invest_acesso_convite_termos.sql)
Ciclo 1: aprovada com ressalvas (M1, M2, índice). Ciclo 2: aprovada com ressalvas, 3 achados baixos. Depois do ciclo 2 foi reincluído o filtro `kind = 'investidor'` no vínculo (achado baixo 2), com teste (54 de 54); **esse ajuste não foi reverificado por subagente**. **APLICADA em produção em 09/12/2026 com OK do Yuri** (direto, sem branch, por escolha dele). Conferido depois, só leitura: corpos de rollback = produção (hash igual); `anon` executa só `invest_invite_get`; `_invest_*` sem acesso a anon/authenticated; RLS ligada e sem grant nas 3 tabelas novas; 3 índices, 4 gatilhos de proteção e cron `lottus-invest-hits-purge` ativos; alertas do Supabase que tocam o Invest são o desenho esperado; token inventado e malformado devolvem null sem gravar (0 linhas). Nenhuma versão de termos publicada (aguarda o jurídico).

## Próximo passo
Micro-especificação da seção 1.2 (Criar conta), já incorporando B5 (hash do Auth) e a RN6 (vincular sem token quando a confirmação abrir em outro aparelho); depois 1.3 Entrar e 1.4 Vincular (ligam o `invest_claim` real), e assim por diante, uma seção por vez.

## Bloqueios que dependem do Yuri
Publicação de `apps/invest` e Redirect URLs do Auth (I-019); textos legais, versões de termos e contato do fundo `[preencher]` (P1-03, P1-04, P1-09); validador do informe (I-003); revisão jurídica do texto do e-mail do convite (I-008) e migração para trocá-lo.

## Parte 1 FECHADA (G5) em 10/12/2026
Relatório: `relatorio-parte-1.md`; auditoria: `auditoria-parte-1-banco.md`; Mapa de Vínculos fechado. Próximo passo exato: (1) migração 2 (aal2 + aceite parcial + índice do claim + guarda de termos; teste local, verificação, backup, aplicar em produção, conferir); (2) Ficha da Parte 2 (Painel) com Idealizador, revisão do Arquiteto e do Designer; (3) seções da Parte 2 em sequência.

## 10/12/2026
Migração 2 APLICADA em produção. Próximo passo exato: refatoração visual (`design-estilo-unificado.md`) com `desenvolvedor`, depois `verificador`; em seguida ficha da Parte 2.

## 10/12/2026 · Refatoração visual etapa A (casco de autenticação) CONSTRUÍDA, não verificada
Feito pelo desenvolvedor; 8 suítes, `check.mjs` e smoke passam. Próximo passo exato: `verificador` (contexto limpo, checklist da Fase 4, com `design-estilo-unificado.md` como especificação) e, se aprovada, OK do Yuri para copy; depois ficha da Parte 2 e etapa B.
- Visual etapa A verificada (aprovada com ressalvas). Próximo passo exato: ficha da Parte 2 (Painel) com `idealizador`; RPCs legadas (I-037) tratadas na Parte 2.
- Ficha da Parte 2 (Painel) v0.1 gravada em `ficha-parte-2-painel.md` (G2 pendente). Próximo passo exato: exportar corpos das RPCs legadas e `_positions` (L1/L2), revisão do Arquiteto e do Designer, depois seção 2.1.
- 2.1 e 2.2 APLICADAS em produção (10/12). Próximo passo exato: seção 2.3 (casca interna, etapa B): `designer` revisa `design-estilo-unificado.md` para a casca, `desenvolvedor` constrói, `verificador` verifica; depois 2.4 a 2.7 consumindo `invest_painel`.
- 11/12: casca (2.3) e Painel (2.4 a 2.7) CONSTRUÍDOS, não verificados. Próximo passo exato: `verificador` com design-parte-2-painel.md + checklist; depois `auditor-dados` não é necessário (sem mudança de banco).

## Parte 2 FECHADA (G5) em 12/12/2026
Relatório: `relatorio-parte-2.md` (aprovada com ressalvas, sem bloqueante nem alto); verificações 2.1/2.2, ciclos 1 e 2 de 2.3 a 2.7; auditoria 2.1/2.2. Próximo passo exato: ficha da Parte 3 (Evolução: gráfico de evolução do patrimônio e do rendimento por período, RPC de leitura nova com aal2+termos, sem recalcular no front) pelo `idealizador`, revisão do `arquiteto` (precisa de série temporal: `debenture_valuations`, `_position_value` com p_asof) e do `designer`. Dependem do Yuri: P2-02, P2-03, P2-05, P2-13/D1 a D9 (textos), I-019/I-010, publicar versões de termos (só depois do front estar publicado).

## 28/12/2026 · Ajustes de UX do ciclo 1 (V4-M1, M2, B1, B2, B3) CONSTRUÍDOS, não reverificados por subagente
Só front (nada de Supabase nem migração). Barra principal fixa embaixo até 640 px; tabelas de Aportes/Resgates/PU/Evolução em cartões de 241 a 640 px; foco visível no skip link e em campos de data; Informe com ano de Brasília e tratamento de invalid_year; rótulo "Resgates e juros pendentes" no Extrato. Suítes de `scripts/invest-local/` atualizadas e passando. Próximo passo exato: `verificador` (contexto limpo) nas telas afetadas, com a micro-especificação destes cinco itens; depois V4-B4 (aria-live) e a reavaliação de CLS/P11 com o app publicado (I-020); publicação continua dependendo do OK do Yuri.

## 28/12/2026 · Textos jurídicos prontos para publicar (construída; verificação independente pendente)
Páginas `/termos` e `/privacidade` (gerador `scripts/invest-legal-build.mjs`), `config.js` com URLs e versão `2026-12-28`, migração `20261228100000_invest_legal_versions_publicar.sql` (NÃO aplicada; teste local `supabase/tests/invest_legal_versions.sql`), suíte `scripts/invest-local/legal.test.cjs`. Decisão e risco em `decisoes.md`; J-xx seguem abertos (I-040). Próximo passo exato: `verificador` (contexto limpo) nas duas páginas e no fluxo de aceite; OK do Yuri para aplicar a migração junto com a publicação do front.

