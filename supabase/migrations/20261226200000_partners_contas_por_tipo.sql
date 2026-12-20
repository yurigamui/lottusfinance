-- Contas separadas por tipo de operação (NC, FF, CCB, Cessão, Confissão de dívida):
-- direitos creditórios a vencer, encargos a apropriar e juros recebidos.
-- 1) semeadura com nomes por tipo (inclui Nota Comercial);
-- 2) renomeia as contas existentes; 3) eventos de NC passam a usar as contas de NC;
-- 4) _acct_ikey deixa de ignorar nota_comercial; 5) juros efetivos e PDD por instrumento;
-- 6) refaz os lançamentos (_acct_sync).
create or replace function public._acct_seed_tipos(p_funder uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v record; t record;
begin
  for t in select * from (values
      ('nota_comercial','NC - Nota Comercial','NC',4),
      ('fluxo_futuro','FF - Fluxo Futuro','FF',0),
      ('ccb','CCB - Cédula de Crédito Bancário','CCB',1),
      ('cessao','CES - Cessão de Créditos','CES',2),
      ('confissao_divida','CD - Confissão de Dívida','CD',3)) x(inst, nm, sg, n) loop
    for v in select * from (values
        ('dc_vencer','1.1.03.01','D'),('rend_apropriar','1.1.03.02','C'),('rec_dc','4.1.01.01','C')) y(k, base, nat) loop
      if not exists (select 1 from public.acct_accounts where funder_id = p_funder and system_key = v.k || ':' || t.inst) then
        insert into public.acct_accounts (funder_id, code, name, kind, nature, system_key)
        values (p_funder, v.base || t.n, '', 'analitica', v.nat, v.k || ':' || t.inst) on conflict do nothing;
      end if;
      update public.acct_accounts set name = case v.k when 'dc_vencer' then t.nm when 'rend_apropriar' then '(-) Encargos ' || t.sg else 'Juros Recebidos ' || t.sg end
       where funder_id = p_funder and system_key = v.k || ':' || t.inst;
    end loop;
  end loop;
end $$;
revoke all on function public._acct_seed_tipos(uuid) from public, anon, authenticated;

create or replace function public._acct_ikey(p_funder uuid, p_key text, p_inst text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if coalesce(p_inst, '') <> '' then
    select id into v from public.acct_accounts where funder_id = p_funder and system_key = p_key || ':' || p_inst;
    if v is not null then return v; end if;
  end if;
  return public._acct_key(p_funder, p_key);
end $$;
revoke all on function public._acct_ikey(uuid, text, text) from public, anon, authenticated;

do $$
declare f record; g record; d text; pairs text[][] := array[
  ['jsonb_build_object(''a'', public._acct_key(f, ''rend_apropriar''), ''s'', r.delta), jsonb_build_object(''a'', public._acct_key(f, ''rec_dc''), ''s'', -r.delta)',
   'jsonb_build_object(''a'', public._acct_ikey(f, ''rend_apropriar'', (select o4.instrument::text from public.operations o4 where o4.id = r.op)), ''s'', r.delta), jsonb_build_object(''a'', public._acct_ikey(f, ''rec_dc'', (select o4.instrument::text from public.operations o4 where o4.id = r.op)), ''s'', -r.delta)'],
  ['jsonb_build_object(''a'', public._acct_key(f, ''dc_vencer''), ''s'', r.delta), jsonb_build_object(''a'', public._acct_key(f, ''rend_apropriar''), ''s'', -r.delta)',
   'jsonb_build_object(''a'', public._acct_ikey(f, ''dc_vencer'', (select o4.instrument::text from public.operations o4 where o4.id = r.op)), ''s'', r.delta), jsonb_build_object(''a'', public._acct_ikey(f, ''rend_apropriar'', (select o4.instrument::text from public.operations o4 where o4.id = r.op)), ''s'', -r.delta)']];
  i int; n int; acl_a text; acl_b text; nd text;
begin
  d := pg_get_functiondef('public._acct_sync(uuid)'::regprocedure);
  select proacl::text into acl_a from pg_proc where oid = 'public._acct_sync(uuid)'::regprocedure;
  for i in 1 .. array_length(pairs, 1) loop
    n := (length(d) - length(replace(d, pairs[i][1], ''))) / length(pairs[i][1]);
    if n <> 1 then raise exception 'ancora % ocorre % vezes', i, n; end if;
    d := replace(d, pairs[i][1], pairs[i][2]);
  end loop;
  execute d;
  select proacl::text into acl_b from pg_proc where oid = 'public._acct_sync(uuid)'::regprocedure;
  if acl_a is distinct from acl_b then raise exception 'ACL mudou'; end if;

  for f in select distinct funder_id from public.acct_accounts where system_key = 'dc_vencer' loop
    perform public._acct_seed_tipos(f.funder_id);
    -- eventos de NC: contas genéricas -> contas de NC
    update public.acct_event_lines l set account_id = m.novo
      from (select ev.id event_id, a.id velho, n.id novo
              from public.acct_rules r
              join public.acct_events ev on ev.id = r.event_id
              join public.acct_accounts a on a.funder_id = r.funder_id and a.system_key in ('dc_vencer','rend_apropriar','rec_dc')
              join public.acct_accounts n on n.funder_id = r.funder_id and n.system_key = a.system_key || ':nota_comercial'
             where r.funder_id = f.funder_id and r.scope = 'lottus' and split_part(r.tx_type, ':', 2) = 'nota_comercial') m
     where l.event_id = m.event_id and l.account_id = m.velho;
  end loop;
end $$;
