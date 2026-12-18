-- Reverte 20261221100000: remove as funções e a tabela de recebimentos parciais.
-- ATENÇÃO: apagar receivable_partials PERDE o histórico de recebimentos parciais de parcelas ainda abertas (o saldo volta ao valor cheio). Só reverter se não houver parciais em uso (conferir: select count(*) from public.receivable_partials).
begin;
drop function if exists public.partner_baixa_parcial_undo(uuid);
drop function if exists public.partner_baixa_parcial(uuid, uuid, numeric, date);
drop function if exists public.partner_baixa_parcial_preview(uuid, numeric, date);
drop function if exists public.partner_installment_partials(uuid);
drop function if exists public.partner_installments_balance(uuid[]);
drop function if exists public._partial_state(uuid, date, jsonb);
drop function if exists public._partial_replay(numeric, date, numeric, numeric, numeric, jsonb, date);
drop table if exists public.receivable_partials;
commit;
