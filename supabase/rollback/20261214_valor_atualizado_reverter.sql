-- Reverte 20261214100000_partners_valor_atualizado.sql: tira só os trechos acrescentados de partner_operations e partner_series_list (preserva mudanças posteriores no resto
-- dos corpos) e remove as 3 funções internas (mais o adaptador _op_note). Nenhum dado é apagado (a migração não cria tabela nem coluna). Rodar dentro de begin; ...; commit;.
-- Depois da reversão o front não pode depender de 'updated' nem de 'integralized_value' (o front deve tratar a ausência da chave como "—").
create or replace function pg_temp.unpatch_fn(p_sig text, p_new text, p_old text) returns void language plpgsql as $f$
declare v_def text; v_cnt int; v_acl_before text; v_acl_after text;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  select coalesce(proacl::text, '') into v_acl_before from pg_proc where oid = p_sig::regprocedure;
  v_cnt := (length(v_def) - length(replace(v_def, p_new, ''))) / length(p_new);
  if v_cnt <> 1 then raise exception 'rollback %: trecho acrescentado encontrado % vez(es) (esperado 1)', p_sig, v_cnt; end if;
  execute replace(v_def, p_new, p_old);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = p_sig::regprocedure;
  if v_acl_before <> v_acl_after then raise exception 'rollback %: ACL mudou', p_sig; end if;
end $f$;

select pg_temp.unpatch_fn('public.partner_operations(text)', $n$'instrument', o.instrument, 'updated', public._op_updated_value(o.id), 'sig', case when$n$, $o$'instrument', o.instrument, 'sig', case when$o$);
select pg_temp.unpatch_fn('public.partner_series_list()', $n$ 'integralized_value', public._series_integralized_value(s.id),$n$, '');

drop function if exists public._op_updated_value(uuid, date);
drop function if exists public._series_integralized_value(uuid, date);
drop function if exists public._op_note(uuid);
drop function if exists public._note_chain_value(jsonb, date, date);
