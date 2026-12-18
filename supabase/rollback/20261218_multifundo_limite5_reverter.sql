-- Reverte 20261218200000: volta o teto de partner_signup para 3. Não apaga dados (quem já criou 4 ou 5 fundos continua com eles; só não cria novos).
do $$
declare v_old text := $o$>= 5 then raise exception 'signup_limit'; end if;$o$; v_new text := $n$>= 3 then raise exception 'signup_limit'; end if;$n$;
        v_def text; v_n int; v_oid oid := to_regprocedure('public.partner_signup(jsonb)');
begin
  select pg_get_functiondef(oid) into v_def from pg_proc where oid = v_oid;
  v_n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if v_n <> 1 then raise exception 'pre_check: trecho ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, v_old, v_new);
end $$;
