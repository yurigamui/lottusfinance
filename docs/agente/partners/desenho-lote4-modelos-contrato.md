# Desenho · Lote 4, itens 2 e 3 (arquiteto, 08/12/2026). DESENHO: nada construído, nada aplicado.
Spec: `spec-lote4-modelos-contrato.md`. Produção lida: `ref-producao-modelos-contrato.md`.

## Fatos do repositório
1. `_fund_doc_data`, `partner_ctemplate*`, `partner_templates_list/save/reset/preview`, `_fund_template_default`, `partner_collection_create`, `partner_op_term_data`, `partner_approve_send` NÃO estão em migração (ler em produção).
2. `termVars(kind,…)` (`docsmk.js:285`) ignora `kind`: 51 chaves para qualquer instrumento (31 do termo de emissão + 21 de cessão/CCB, `foro` repetida); contrato-mãe recebe 11 (`composeMaster`/`buildMasterDoc`, duas cópias idênticas).
3. `VARS` de `contratos.js` (34) não tem nenhuma variável do termo de emissão e tem 13 de boletim (vêm de `partner_boletim_text`).
4. Diferença entre os `render`: o do front troca `''` por `[a preencher]`; `_render` deixa `''`. `_render` substitui em laço (valor com `{{x}}` pode reexpandir). Mitigação: front manda `''`/null como null; recusar valor contendo `{{`.
5. `docmark.js` e `pdfdoc.js` de Partners e Sign idênticos; `scripts/test-docmark.mjs:158` já compara.
6. Nenhuma função do servidor escolhe o modelo: quem decide é o front (`TERM_KIND`). Possível inconsistência pré-existente: `fluxo_futuro` gera coleta `op_cessao` e `_op_docs` procura `op_fluxo_futuro` (conferir Q9).

## Seção A (só front)
Novo `apps/partners/js/contractvars.js` (`B.CONTRACT_VARS` {key,label,group,kinds,example}; `B.searchVars` sem acento/caixa); `contratos.js`: remover `VARS`/chips, campo "Inserir variável" (combobox acessível, insere no cursor via `execCommand('insertText')`); botões Quebra de página, Bloco de assinaturas, Limpar formatação; `docmark.js` (Partners e Sign idênticos): funções puras `insertBlock`, `clearFormat`; `docsmk.js`: extrair `masterVars()` e expor `termVars` para teste; `test-docmark.mjs`: AC4 e paridade catálogo×`termVars` (AC17); `index.html`: incluir script e `?v=`.

## Seção B (banco + front): renderização única
Nova RPC `partner_template_render(p_template uuid, p_version int, p_vars jsonb)` → `{title,text,template_id,version,sha256}` e `partner_template_preview_body(p_body, p_vars)`. `partner_ctemplate_render` fica intacta. Variáveis continuam calculadas no front. Valida `p_vars` (≤120 chaves, ≤100 kB, chaves `^[a-z_]+$`, valor sem `{{`). Front: `B.renderModel()` normaliza `''`→null; remover `render` local. Teste dourado AC18 (render antigo congelado × `_render`, byte a byte) e AC6 (prévia = documento).

## Seção C (banco + front): modelos do fundo, vínculo, versões
- Fonte única: `fund_contract_templates` ampliada (name, purpose, origin_kind, status, archived_at, created_by/at); `fund_custom_templates` descontinuada (0 linhas), só remover com OK.
- Versões imutáveis: `fund_contract_template_versions` + gatilho anti update/delete.
- Vínculo: `fund_operation_models(funder_id, instrument, role termo|mae, template_id)` único por (fundo, instrumento, papel); `mae` só cessao/fluxo_futuro.
- Rastreio no documento: `template_id`/`template_version` em `fund_collections.doc` ou colunas (decidir após Q6).
- RPCs `partner_*`: models_list, model_get, model_versions, operation_models, model_save (unknown_variable, version_conflict, name_taken), model_duplicate, model_reset, model_archive (template_in_use), model_restore, operation_model_set (confirm_required, invalid_role, invalid_template). Escrita só `_partner_admin()`; ids de outro fundo = `not_found`.
- Front: `B.resolveModel(instrument, role)`; `opChecklist` item `tpl` = existe vínculo `termo`; sem vínculo, sem documento; `partner_approve_send` ganha `model_missing` só depois de ler o corpo (Q7).
- Migração inicial idempotente (R7) + rollback (perde modelos criados e vínculos; fazer cópia antes). Compatível com o front publicado: banco antes do front; `partner_templates_list/save/reset/preview` ficam como adaptadores por um ciclo.

## Seção D (adiada): `%%fmt2%%` e tabela
Parser, `pdfdoc.js` (Partners e Sign), `_render` (escapar `|`, `[[`), `termVars` só para modelos fmt2, botão Tabela. Ordem: parser testado → `_render` → pdfdoc → **Sign publicado antes** → Partners.

## Ordem
A → B → C → D (só com OK). Cada seção: desenvolvedor → verificador (+auditor-dados). Produção só com OK do Yuri.

## Leituras de produção pedidas (somente leitura)
Q1 `_fund_doc_data`/`_partner_admin`; Q2 colunas, constraints, índices, triggers e md5 de `fund_contract_templates`; Q3 modelos com `%%fmt1%%`; Q4 fundos sem modelos; Q5 instrumentos reais de `operations`; Q6 `partner_collection_create`, colunas e volume de `fund_collections`; Q7 `partner_approve_send`, `partner_op_term_data`; Q9 kinds de coleta por instrumento; Q10 grants; Q11 `partner_collection_resend/view`; Q12 referências a `fund_custom_templates`.

## Perguntas ao Yuri
P3 (campo obrigatório vazio: recomendo bloquear); excluir modelo (recomendo só arquivar); remover `fund_custom_templates`/`partner_ctemplate*` depois de 1 ciclo (produção, exige OK).
