-- Conciliação: recebimento de fluxo futuro cuja linha do extrato já está conciliada
-- (baixa pela linha) não volta a aparecer em "Lançado na Lottus".
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.partner_bank_recon(uuid)'::regprocedure) into d;
  if position('ff_linha_conciliada' in d) > 0 then return; end if;
  n := replace(d,
    'where fp.funder_id = m.funder_id and (fp.account_id is null or fp.account_id = p_account) and not exists',
    'where fp.funder_id = m.funder_id and (fp.account_id is null or fp.account_id = p_account) /* ff_linha_conciliada */ and not exists (select 1 from public.bank_statement_lines fl where fl.id = fp.line_id and fl.status = ''reconciled'') and not exists');
  if n = d then raise exception 'patch não aplicou'; end if;
  execute n;
end $$;
