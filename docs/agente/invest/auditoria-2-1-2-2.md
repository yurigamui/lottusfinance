# Auditoria de dados Invest · 2.1 e 2.2 (gate e invest_painel)
Auditor (somente leitura), 10/12/2026. **Veredito: APROVADA COM RESSALVAS** (sem crítico nem alto).

## Achados
- M1 desempenho: 954 ms no stub (50 séries/500 aportes) contra meta de 300 ms; custo em `_positions` (calcula valor para todas as séries do fundo antes do filtro `qty>0`). **Medido em produção pelo Maestro (leitura, 10/12):** `_positions` de 1 investidor (o maior) no fundo de 10 séries/117 aportes = 133 a 135 ms (p95 ~170 ms); do fundo inteiro (40 linhas) ~750 a 890 ms. Dentro da meta na escala atual. Reavaliar com crescimento (I-041); risco de abuso por chamada em laço sem limite de taxa.
- M2 colunas só validadas contra stubs: conferido em produção, 29 de 29 colunas usadas existem.
- M3 índices parciais não concorrentes e sem ganho hoje (tabelas pequenas); custo desprezível; mantidos.
- B1 conta só em fundo inativo cai em `forbidden` (front precisa de estado "sem acesso" com contato). B2 ordem das guardas revela só estado do próprio usuário. B3 série vencida com posição aberta não aparece em próximos (lacuna funcional, levar ao idealizador). B4 cotas fora (P2-02). B5 rollback do gate antes do da migração 2.
- Informativos: SECURITY DEFINER com `search_path ''` ok; lista branca de chaves (sem document/email/investor/rate/indexer); isolamento por `invest_accounts`/`auth.uid()`; nenhuma plataforma chama as 4 legadas.

## Conferências em produção antes de aplicar (leitura)
Colunas 29/29; funções dependentes das 4 legadas: nenhuma chama a função (partner_interest_* só usam a tabela `invest_interests`); views/jobs: nenhum; vínculo de party em outro fundo: 0; contas em fundo inativo: 0; pendentes: 0 resgates/29, 0 aportes/118; dono das funções `postgres` com BYPASSRLS; helpers sem execute para anon/authenticated.

## Não testado
Medição de `invest_painel` completa com JWT real (aal2) em produção; teste cruzado com contas reais de outras plataformas; resposta em bytes com 200 posições.
