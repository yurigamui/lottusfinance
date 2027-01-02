# Progresso do time autônomo Lottus

Atualizado em 23/11/2026. Branch git: `agentes-autonomo` (enviada ao GitHub; cópia em `claude/blissful-dijkstra-mw332a`).

## Plano (5 linhas)
1. Repositório público: varrer segredos e dados de negócio primeiro (histórico incluído), depois organizar em `apps/<plataforma>`, `docs/`, `scripts/`, `supabase/migrations`, com `git mv`.
2. Criar a base de verificação sem dependências (`scripts/check.mjs`, `scripts/smoke.mjs`, `scripts/test-db.sh`) e o CI gratuito; rodar antes de cada commit.
3. Wealth (Beta): inventário real (código e banco, só leitura), auditoria transversal e migrations de correção prontas em `supabase/migrations`, sem aplicar.
4. Partners e Sign → Admin → Invest → Site e API: auditoria por seção (11 blocos), correções de bloqueante/alto, pendências e decisões registradas.
5. Ao fim de cada plataforma: relatório, repetição da frente de repositório e atualização deste arquivo; no fim, `docs/agente/resumo-final.md`.

## Pronto
- **Repositório:** reorganizado, limpo, CSP estrita em todos os fronts, CI, documentação. Relatório: `repositorio/relatorio.md`.
- **Wealth (concluído no ambiente local, 23/11):** front enviado pelo Yuri, testado contra as funções reais (`scripts/wealth-local`); 9 partes aprovadas (4 com ressalvas) em 5 ciclos do verificador; 4 achados altos de front, 2 de banco e 1 de segurança (CSV) corrigidos; 2 migrações novas (123000 posição, 124000 ativos da carteira). Falta: decisões do Yuri, branch e publicação. `wealth/relatorio.md`.
- **Banco transversal:** migração de RLS/helpers **aprovada com ressalvas**.
- **Admin:** RPC que faltava criada (**aprovada com ressalvas**, 2 ciclos). `admin/relatorio.md`.
- **Site e News:** CSP e scripts corrigidos; pendências de conteúdo. `site/relatorio.md`.
- **Site (24/11):** Sign no molde do Partners, páginas `/partners/` e `/sign/`, SEO técnico (JSON-LD, sitemap, robots, OG), alvos de 44 px, páginas `/wealth/` e `/invest/` (em breve); 5 verificações, todas aprovadas ao final (uma reprovada no meio e corrigida). `site/status.md`.
- **Sign:** sem achados nas 3 páginas públicas. `sign/relatorio.md`.
- **Invest:** banco conferido; app fora do repo → bloqueado. `invest/relatorio.md`.
- **API:** 3 de 22 funções sem JWT lidas e corretas; 19 não avaliadas. `api/relatorio.md`.

- **Partners:** injeção de HTML corrigida (**aprovada com ressalvas**, 2 ciclos); 192 RPCs conferidas. `partners/relatorio.md`.

## Em andamento
- Nada. **Wealth v2 e v3 concluídas (24/11); migrações aplicadas em produção com OK do Yuri; funções de borda novas aguardam OK para publicar**: ver `wealth/status.md`. Todo o restante está bloqueado por itens de `depende-de-mim.md` (ver `resumo-final.md`).

## Próximo passo exato (para "retome")
1. Se o branch do Supabase existir (D-01): aplicar `supabase/migrations/*.sql` no branch, nesta ordem, rodar `supabase/tests/*.sql` e os testes de `scripts/wealth-local/testes/` contra ele; ler os advisors.
2. Se o código do Invest e das funções de borda chegar (D-02): Fase 0 do Invest e leitura das 19 funções de borda restantes (API-02). O mesmo ambiente local (`scripts/wealth-local`) serve de modelo para testar outras plataformas.
3. Com usuários de teste no branch (2e): auditar as telas logadas do Partners (10 áreas) e do Admin, seção por seção.

## Site, 06/12/2026
Divisão em duas frentes construída (Business em `/business/`, Fundos em `/fundos/`, home com duas portas, menu novo em todas as páginas, `lead.js` com `business`). Falta verificação independente. Próximo passo exato: chamar o `verificador` na seção "Duas frentes" do site; depois resolver S-027 a S-031 em `site/pendencias.md`.

## Site, 08/12/2026
Rodada de ajustes do Yuri construída: menus suspensos Empresas e Fundos em todas as páginas, hero da home só com as duas portas, Wealth fora do ar (arquivo mantido, noindex, sem links), home e páginas de solução no mesmo estilo (faixas, cartões, topo com foto). Falta verificação independente. Próximo passo exato: chamar o `verificador` na seção; registro em `site/status.md` e `site/decisoes.md`.

## Site, 02/01/2027
Site com um único produto (app de antecipação), a pedido do Yuri. Construído e verificado (aprovado com ressalvas). Próximo passo exato: OK do Yuri para o merge e teste de fumaça em produção; ver `site/status.md`.

## Admin v2 (27/11/2026)
Versão reformulada (upload do Yuri) adotada como base; auditada (B1), corrigida em 3 pacotes e verificada na Fase 6 (aprovada com ressalvas). Entregue: menu/gaveta, bloqueio por nível, telas divididas, aba Plano e preço (trocar plano, preço personalizado com validade, motivo e alçada de 20%), catálogo, em atraso, régua; 2 migrações novas (preços/cobrança automática e segurança do Sign) testadas só em Postgres local. **Nada em produção.** Ver `docs/agente/admin/status.md` e `release.md`.


## Partners — lotes 1 e 2 de ajustes (03–04/12/2026)
16 ajustes + rotinas com gatilho + catálogo de relatórios e anexos CSV + modelos de contrato com formatação. Verificados por subagente (rotinas/anexos: aprovada com ressalvas, corrigidas; contratos: 1 reprovação corrigida, reverificação em curso). Aplicado em produção com OK do Yuri: código da conta, rotinas, anexos. Pendentes: contratos (migração), PDFs em anexo, publicação do front. Ver `partners/status.md`, `decisoes.md`, `pendencias.md`.
- **Sign (01/12):** Parte 1 (conta e identidade, seções 1.0–1.6) fechada com ressalvas; migrações não aplicadas. Próximo: Ficha da Parte 2. `sign/status.md`.

## Site, 07/12/2026
Rodada construída: cabeçalho único nas páginas legais e de API, alvos de 44 px, menu por teclado sem JS, metas sociais, rolagem de tabelas e código, contraste medido, S-031 confirmado. Falta verificação independente. Próximo passo exato: chamar o `verificador` na rodada de 07/12 (ver `site/status.md`); depois, S-027, S-028, S-001 e S-029 com o Yuri.
