-- Reverte 20261212100000_partners_pu_at_debentures_na_data.sql: remove só o trecho acrescentado de partner_series_pu_at (preserva mudanças posteriores no resto do corpo).
do $$
declare v_def text; v_cnt int; i int; j int;
begin
  v_def := pg_get_functiondef('public.partner_series_pu_at(uuid,date)'::regprocedure);
  i := position($o$'start', v_start,
    'qty',$o$ in v_def);
  if i = 0 then raise exception 'rollback: trecho qty não encontrado'; end if;
  j := position('p_date), 0));' in substr(v_def, i)) ;
  if j = 0 then raise exception 'rollback: fim do trecho qty não encontrado'; end if;
  v_def := substr(v_def, 1, i - 1) || $n$'start', v_start);$n$ || substr(v_def, i + j - 1 + length('p_date), 0));'));
  execute v_def;
end $$;
