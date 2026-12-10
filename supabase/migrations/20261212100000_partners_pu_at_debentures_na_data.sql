-- Partners · Valorizar série "Por valor (R$)": o valor é dividido pelas debêntures em posição na data.
-- APLICADA em produção em 2026-12-10 com OK do Yuri. Reversão: supabase/rollback/20261212_pu_at_debentures_na_data_reverter.sql.
-- PROBLEMA: a tela de valorização precisa saber quantas debêntures da série estão em posição na data para converter o valor total (R$) em variação por debênture.
-- O QUE MUDA: partner_series_pu_at passa a devolver também 'qty' = debêntures integralizadas (aportes pagos até a data) menos as resgatadas (resgates comuns pagos até a data).
--   Só acrescenta uma chave ao JSON; nada mais muda. Alteração por substituição exata de trecho (aborta se o trecho não existir exatamente uma vez).
do $$
declare v_def text; v_old text := $o$'start', v_start);$o$; v_new text; v_cnt int;
begin
  v_def := pg_get_functiondef('public.partner_series_pu_at(uuid,date)'::regprocedure);
  v_cnt := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if v_cnt <> 1 then raise exception 'patch partner_series_pu_at: trecho encontrado % vez(es) (esperado 1)', v_cnt; end if;
  v_new := $n$'start', v_start,
    'qty', coalesce((select sum(b.quantity) from public.debenture_subscriptions b where b.series_id = p_series and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) <= p_date), 0)
         - coalesce((select sum(x.quantity) from public.debenture_redemptions x where x.series_id = p_series and x.kind = 'resgate' and x.status = 'paid' and x.pay_date is not null and x.pay_date <= p_date), 0));$n$;
  execute replace(v_def, v_old, v_new);
end $$;
