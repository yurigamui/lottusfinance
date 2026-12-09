# Referência de produção (lida em 07/12/2026, só leitura): modelos de contrato
Todas SECURITY DEFINER, `search_path=''`, anon sem execute. Corpos longos de texto jurídico não são copiados aqui (estão em `_fund_default_template`).

## Tabelas (RLS ligado, 0 políticas = só via RPC)
- `fund_contract_templates(id, funder_id, kind, title, body, version, updated_by, updated_at)`: 12 linhas (2 fundos × 6 kinds). `kind` ∈ contrato_mae, termo_cessao, nota_comercial, ccb, boletim_subscricao, boletim_resgate. Semeadas por `partner_templates_list` a partir de `_fund_template_default(kind)` (lê `contract_template_defaults`, senão `_fund_default_template`).
- `contract_template_defaults(kind, title, body, updated_at)`: texto-base global (Admin: `bo_contract_template`).
- **`fund_custom_templates(id, funder_id, name, body, version, created_at, updated_at)`: JÁ EXISTE em produção, 0 linhas, SEM código no repositório (nem migração, nem front).** RPCs: `partner_ctemplates_list()`, `partner_ctemplate_save(p jsonb)` (admin; name obrigatório; body ≤200.000; update incrementa version), `partner_ctemplate_delete(p_id)` (admin; DELETE físico), `partner_ctemplate_render(p_ref text, p_cedente text, p_operation uuid, p_signer jsonb)` → `{title, text}` usando `_render(body, _fund_doc_data(funder, company, operation, signer))`; `p_ref` = uuid de modelo personalizado OU kind de modelo padrão.
## RPCs de modelo padrão
- `partner_templates_list()` (qualquer membro; semeia os 6 kinds), `partner_template_save(p_kind, p_title, p_body)` (admin; version+1; `funder_changes 'template_saved'`; título e corpo obrigatórios; NÃO valida chaves), `partner_template_reset(p_kind)` (admin), `partner_template_preview(p_body)` (membro; dados de exemplo fixos; `_render`).
- Trigger `_template_clean_newlines` normaliza CRLF no corpo.
- `_render(p_body, p_data)`: IMMUTABLE; com `%%fmt1%%` na 1ª linha aparta e escapa `\ * _ #  :`, protege `-`, `.`, `[` e `N. `, vazio vira U+200B; valor nulo vira `[a preencher]`; chave `{{[a-z_]+}}` restante vira `[a preencher]`.
## Fatos para o desenho
1. Já há renderização servidor com dados reais (`_fund_doc_data`) — base natural para a "renderização única" (R15).
2. Não existe vínculo instrumento→modelo; `TERM_KIND` está só no front.
3. Sem versionamento histórico: `version` é só contador; o texto antigo se perde (o documento gerado guarda o texto próprio).
4. `fund_custom_templates` e `partner_ctemplate*` estão fora do repositório: trazer para uma migração (idempotente) ao mexer.

## Leituras adicionais (08/12/2026, só leitura)
- `fund_contract_templates`: `kind` NOT NULL com CHECK dos 6 kinds (`fund_contract_templates_kind_check`) e `UNIQUE (funder_id, kind)`. Modelos criados pelo fundo exigem: ampliar o CHECK com `'custom'` e trocar o UNIQUE por índice parcial (`where kind <> 'custom'`). Sem triggers além de `_template_clean_newlines`. 12 linhas (2 fundos × 6). Nenhum corpo começa com `%%fmt1%%`. md5 iguais entre os fundos: contrato_mae 2034b553…, termo_cessao 062782ba…, ccb 13ec70d2…, nota_comercial 4f0ce56c… (34.960 caracteres), boletins e554ccb0…/9f0f1300…. Versões: algumas já editadas (v2/v3) sem mudar o texto-base.
- `fund_collections`: 5 linhas (op_cessao 3, boletim_subscricao 2), 256 kB; coluna `doc jsonb` existe; índice só em `operation_id`. Adicionar colunas/índice é barato.
- `operations.instrument` tem CHECK (nota_comercial, ccb, cessao, confissao_divida, fluxo_futuro); contagem: cessao 22, nota_comercial 30, fluxo_futuro 4, confissao_divida 2, sem instrumento 5. Nenhuma operação ccb.
- Referências a `fund_custom_templates`: só as 4 funções `partner_ctemplate*`.
- Confirmado (P-LOT6-08): as 3 coleções de operação são `op_cessao`; não há coleção `op_fluxo_futuro` nem de nota comercial/CCB/confissão (só 3 documentos gerados até hoje). A divergência fluxo_futuro × `_op_docs` continua possível; não corrigir neste lote sem decisão.
