-- Operação já assinada: o PDF do termo passa a ser opcional (decisão do Yuri em 22/12/2026).
-- Continua obrigatória a data da assinatura; sem arquivo, a evidência registra que vale a declaração de quem registrou.
-- Patch exato sobre o corpo em produção: aborta se alguma âncora não ocorrer exatamente uma vez; ACL preservada pelo create or replace.

create or replace function pg_temp._patch(p_fn text, p_old text[], p_new text[], p_done text) returns void language plpgsql as $f$
declare v_oid oid; v_def text; i int; n int;
begin
  select pr.oid into strict v_oid from pg_proc pr join pg_namespace ns on ns.oid = pr.pronamespace where ns.nspname = 'public' and pr.proname = p_fn;
  v_def := replace(pg_get_functiondef(v_oid), E'\r', '');
  if position(p_done in v_def) > 0 then raise notice 'patch já aplicado em %', p_fn; return; end if;
  for i in 1 .. array_length(p_old, 1) loop
    n := (length(v_def) - length(replace(v_def, p_old[i], ''))) / length(p_old[i]);
    if n <> 1 then raise exception 'âncora % de % ocorre % vez(es), esperado 1', i, p_fn, n; end if;
    v_def := replace(v_def, p_old[i], p_new[i]);
  end loop;
  execute v_def;
  if position(p_done in pg_get_functiondef(v_oid)) = 0 then raise exception 'pós-verificação falhou em %', p_fn; end if;
end $f$;

select pg_temp._patch('partner_op_mark_signed',
  array[
    'if v_tp is null or v_td is null or v_td > public._today_br()',
    E'if split_part(v_tp, ''/'', 1) <> m.funder_id::text then raise exception ''forbidden''; end if;\n    v_ev := public._external_evidence(''anticipation''',
    'v_plat, v_td, v_tp, v_tn, v_ev, auth.uid());'],
  array[
    'if v_td is null or v_td > public._today_br()',
    E'if v_tp is not null and split_part(v_tp, ''/'', 1) <> m.funder_id::text then raise exception ''forbidden''; end if;\n    v_ev := public._external_evidence(''anticipation''',
    'v_plat, v_td, coalesce(v_tp, ''''), v_tn, v_ev, auth.uid());'],
  'if v_tp is not null and split_part');

select pg_temp._patch('_external_evidence',
  array[
    '. O arquivo assinado está guardado na operação.''',
    'vale o arquivo assinado anexado.'''],
  array[
    '. '' || case when p_path is null then ''Nenhum arquivo foi anexado; vale a declaração de quem registrou.'' else ''O arquivo assinado está guardado na operação.'' end',
    'vale o arquivo assinado anexado, quando houver; sem arquivo, vale a declaração de quem registrou.'''],
  'Nenhum arquivo foi anexado');
