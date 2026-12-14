-- Reverte 20261217100000_partners_contabil_manuais.sql. NÃO APLICADA. Não apaga lançamentos, regras (acct_rules) nem auditoria (funder_changes 'acct_entry_updated'/'acct_entries_deleted').
-- 1) Desfaz os patches de _acct_post e partner_acct_entry_list (substituição exata inversa; falha se o trecho não existir uma vez).
-- 2) partner_acct_entry_delete volta a apagar só source nulo (comportamento lido em produção). PREFIRA colar aqui o corpo original salvo antes de aplicar
--    (pg_get_functiondef guardado conforme o aviso do bloco 0 da migração); o corpo abaixo é a reconstrução do comportamento descrito no diagnóstico.
-- 3) Remove as RPCs e internas novas. Regras 'juros' e 'pg_juros' já cadastradas em acct_rules ficam inertes (sem efeito) depois do rollback.
begin;
create or replace function pg_temp.patch_fn(p_sig text, p_old text, p_new text) returns void language plpgsql as $f$
declare v_def text; v_cnt int; v_acl_before text; v_acl_after text;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  select coalesce(proacl::text, '') into v_acl_before from pg_proc where oid = p_sig::regprocedure;
  v_cnt := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_cnt <> 1 then raise exception 'patch %: trecho encontrado % vez(es) (esperado 1): %', p_sig, v_cnt, left(p_old, 100); end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = p_sig::regprocedure;
  if v_acl_before <> v_acl_after then raise exception 'patch %: ACL mudou (% -> %)', p_sig, v_acl_before, v_acl_after; end if;
end $f$;

select pg_temp.patch_fn('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)',
  $o$when 'op' then 'operacao' when 'jur' then 'juros' else null end;$o$,
  $n$when 'op' then 'operacao' else null end;$n$);
select pg_temp.patch_fn('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)',
  $o$elsif not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then
        v_key := case when v_pay.kind = 'resgate'
                       and exists (select 1 from public.debenture_redemptions dr where dr.id = v_pay.ref_id and dr.kind = 'juros')
                       and exists (select 1 from public.acct_rules rj join public.acct_events ej on ej.id = rj.event_id and ej.active where rj.funder_id = p_funder and rj.scope = 'lottus' and rj.tx_type = 'pg_juros')
                      then 'pg_juros' else 'pg_' || v_pay.kind end;
      end if;$o$,
  $n$elsif not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then v_key := 'pg_' || v_pay.kind; end if;$n$);
select pg_temp.patch_fn('public.partner_acct_entry_list(integer)',
  $o$'description', e.history, 'editable', (public._acct_is_manual(e.source) and coalesce(e.entry_date > (select public._acct_closed_until(m.funder_id)), true)),
        'origin', public._acct_origin(e.source), 'src', nullif(split_part(coalesce(e.source, ''), ':', 1), ''), 'ref', nullif(split_part(coalesce(e.source, ''), ':', 2), ''), 'amount',$o$,
  $n$'description', e.history, 'amount',$n$);

create or replace function public.partner_acct_entry_delete(p_id uuid) returns jsonb
 language plpgsql security definer set search_path to ''
as $function$
declare m public.funder_members := public._partner();
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  delete from public.acct_entries where id = p_id and funder_id = m.funder_id and source is null;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ok', true);
end $function$;

drop function if exists public.partner_acct_entries_delete(uuid[], boolean);
drop function if exists public.partner_acct_entry_update(jsonb);
drop function if exists public.partner_acct_rule_catalog();
drop function if exists public._acct_entry_refusal(uuid, uuid, date);
drop function if exists public._acct_rule_catalog();
drop function if exists public._acct_closed_until(uuid);
drop function if exists public._acct_origin(text);
drop function if exists public._acct_is_manual(text);
commit;
