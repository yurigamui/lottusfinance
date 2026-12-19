-- Reversão de 20261223100000 (PDD). Remove as regras 'pdd', os lançamentos 'pdd:%' (a próxima sincronização também os apagaria), as funções e a tabela pdd_bands (perde as faixas salvas).
begin;
delete from public.acct_rules where split_part(tx_type, ':', 1) = 'pdd';
create or replace function pg_temp._patch(p_sig text, p_old text[], p_new text[], p_done text) returns void language plpgsql as $f$
declare v_oid oid := to_regprocedure(p_sig); v_def text; i int; n int;
begin
  v_def := replace(pg_get_functiondef(v_oid), E'\r', '');
  if position(p_done in v_def) = 0 then raise notice 'nada a reverter em %', p_sig; return; end if;
  for i in 1 .. array_length(p_old, 1) loop
    n := (length(v_def) - length(replace(v_def, p_old[i], ''))) / length(p_old[i]);
    if n <> 1 then raise exception 'trecho % de % ocorre % vez(es)', i, p_sig, n; end if;
    v_def := replace(v_def, p_old[i], p_new[i]);
  end loop;
  execute v_def;
end $f$;
select pg_temp._patch('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)',
  array[$q$when 'jnc' then 'juros_nota_comercial' when 'pdd' then 'pdd' else null end;$q$, $q$when v_pref in ('op', 'apr', 'jnc', 'pdd', 'comop', 'escr') then$q$, $q$if ((p_event is not null and v_pref = 'val') or v_pref = 'pdd') and (p_lines->0->>'s')::numeric < 0 then$q$],
  array[$q$when 'jnc' then 'juros_nota_comercial' else null end;$q$, $q$when v_pref in ('op', 'apr', 'jnc', 'comop', 'escr') then$q$, $q$if p_event is not null and v_pref = 'val' and (p_lines->0->>'s')::numeric < 0 then$q$],
  $q$when 'pdd' then 'pdd'$q$);
select pg_temp._patch('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)',
  array[E'  if v_ev is null and v_pref = ''pdd'' then return; end if;\n'], array[''], $q$v_pref = 'pdd' then return;$q$);
-- _acct_sync e catálogo: remover o bloco/ item da PDD reaplicando o corpo anterior (bloco entre "if exists (... 'pdd')" e o "analyze") e o item 'pdd' do catálogo.
do $$
declare v_oid oid := to_regprocedure('public._acct_sync(uuid)'); v_def text; a int; b int;
begin
  v_def := replace(pg_get_functiondef(v_oid), E'\r', '');
  a := position(E'  if exists (select 1 from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = ''lottus'' and split_part(rt.tx_type, '':'', 1) = ''pdd'')' in v_def);
  if a > 0 then
    b := position(E'  analyze pg_temp._valid;' in substr(v_def, a));
    execute substr(v_def, 1, a - 1) || substr(v_def, a + b - 1);
  end if;
  v_def := replace(pg_get_functiondef('public._acct_rule_catalog()'::regprocedure), E'\r', '');
  a := position(E',\n    jsonb_build_object(''matrix'',true,''key'',''pdd''' in v_def);
  if a > 0 then
    b := position(E'redução lança o inverso''))' in substr(v_def, a));
    execute substr(v_def, 1, a - 1) || ')' || substr(v_def, a + b + length(E'redução lança o inverso''))') - 1);
  end if;
end $$;
drop function if exists public.partner_pdd_save(jsonb);
drop function if exists public.partner_pdd_get();
drop function if exists public._pdd_defaults();
drop table if exists public.pdd_bands;
commit;
