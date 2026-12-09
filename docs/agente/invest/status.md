# STATUS: Lottus Invest · atualizado em 09/12/2026

Modo: Parcial · Fase atual: 2 (G1 aprovado; G2 da Parte 1 fechado em 09/12) · Parte atual: nenhuma · Seção atual: nenhuma

Leitura adotada: o pedido do Yuri (dashboard com evolução, relatórios, informe de rendimentos) vira uma plataforma de consulta v1. Banco lido só em leitura; nada alterado.

## Painel
Nenhuma parte especificada. Ficha da Plataforma v0.1 em `ficha-plataforma.md`.

## Migração de acesso (20261211100000_invest_acesso_convite_termos.sql)
Ciclo 1: aprovada com ressalvas (M1, M2, índice). Ciclo 2: aprovada com ressalvas, 3 achados baixos. Depois do ciclo 2 foi reincluído o filtro `kind = 'investidor'` no vínculo (achado baixo 2), com teste (54 de 54); **esse ajuste não foi reverificado por subagente**. NÃO APLICADA em produção; aguarda OK do Yuri, backup, branch e conferência dos corpos de rollback.

## Próximo passo
Micro-especificação da seção 1.1 (Convite) pelo Idealizador, Arquiteto e Designer; migração local de A1–A4 (convite usado, e-mail confirmado, limite, vínculo único), testada só em Postgres local; depois construir `apps/invest` (casca, rotas por hash, seção 1.1) e chamar o `verificador`.

## Bloqueios que dependem do Yuri
G1; quem valida o informe (contador/jurídico); textos legais `[preencher]`.
