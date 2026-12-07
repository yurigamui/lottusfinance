-- Reverte 20261209130000. Recria os corpos anteriores (produção em 07/12/2026) a partir de docs/agente/partners/ref-producao-contrato-mae.md
-- (as seis funções: _op_doc_item, _op_sig_state, _op_docs, _operation_documents, partner_operation_docs, partner_op_mark_signed) e depois:
drop function if exists public._master_applicable(text);
