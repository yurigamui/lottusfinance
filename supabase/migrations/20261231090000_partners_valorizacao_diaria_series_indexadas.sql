-- Partners: debêntures pré ou pós-fixadas (pre, cdi, cdi_plus, ipca, ipca_plus) sem valorização pelas operações
-- passam a gerar a contabilidade de valorização todos os dias (até ontem), qualquer que seja a periodicidade
-- cadastrada na série. As por operações seguem no dia do recebimento dos juros; as manuais, na periodicidade escolhida.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public._acct_post_val(uuid,uuid,date,date,uuid)'::regprocedure);
  n := replace(d, 'when s.kind = ''debenture'' then s.valuation_freq else ''monthly'' end fq',
    'when s.kind = ''debenture'' and s.indexer in (''pre'', ''cdi'', ''cdi_plus'', ''ipca'', ''ipca_plus'') then ''daily'' when s.kind = ''debenture'' then s.valuation_freq else ''monthly'' end fq');
  if n = d then raise exception 'patch _acct_post_val nao aplicado'; end if;
  execute n;
end $$;

-- Lançamento diário automático: depois da valorização do PU (09:45), lança a contabilidade das séries indexadas.
create or replace function public._series_acct_daily() returns integer
language plpgsql security definer set search_path = '' as $$
declare s record; n int := 0;
begin
  for s in select id, funder_id from public.debenture_series
            where status = 'open' and kind = 'debenture' and pu_updates and not coalesce(valuation_by_ops, false) and indexer in ('pre', 'cdi', 'cdi_plus', 'ipca', 'ipca_plus') loop
    perform public._acct_series_sync(s.funder_id, s.id); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public._series_acct_daily() from public, anon, authenticated;
select cron.schedule('lottus-series-acct-daily', '55 9 * * *', 'select public._series_acct_daily()');
