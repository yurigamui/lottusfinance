-- Partners · Contabilidade: SÓ LANÇA O QUE TEM EVENTO CONTÁBIL PARAMETRIZADO · APLICADA em produção em 21/12/2026 com OK do Yuri.
-- Pedido do Yuri (18/12/2026): "só deve ser movimentado o que tiver evento contábil parametrizado (pagamento das operações, custo de escrituração...); se não tiver parametrizado, dar um erro falando para parametrizar o evento".
-- Hoje: sem regra em acct_rules, o _acct_post lança com contas padrão embutidas no código. Depois: sem evento ativo para o tipo (sub, comsub, comop, escr, val, red, op, jur, pg_<tipo>), o _acct_post NÃO lança e
--   registra o tipo em uma tabela temporária; o _acct_sync devolve 'missing' = [{key, label}] e a tela de Contabilidade mostra o ERRO pedindo para parametrizar o evento (Contabilidade › Regras de Lançamento).
--   O erro NÃO é uma exceção do banco de propósito: uma exceção desfaria todos os lançamentos que TÊM evento e travaria RPCs que chamam o _acct_sync (estorno de pagamento, exclusão de valorização).
--   Lançamentos já existentes sem evento são MANTIDOS como estão (histórico não é apagado); só deixam de ser criados/atualizados novos. Pagamento com evento escolhido na hora (event_id) e avulso com evento não mudam.
-- Altera SÓ _acct_post(uuid,date,text,text,jsonb,uuid,uuid) e _acct_sync(uuid), por patch exato (aborta se o trecho não ocorrer exatamente 1 vez; ACL conferida antes/depois).
-- Reversão: supabase/rollback/20261221_contabil_exige_evento_reverter.sql. Teste local: bash scripts/partners-local/evento-run.sh
do $$
declare
  v_oid1 oid := to_regprocedure('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)'); v_oid2 oid := to_regprocedure('public._acct_sync(uuid)');
  v_def text; v_acl1 text; v_acl2 text; v_acl1b text; v_acl2b text; v_n int; i int;
  p_old text := $q$    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = v_key;
  end if;
$q$;
  p_new text := $q$    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = v_key;
  end if;
  if v_ev is null and v_key is not null then
    -- sem evento contábil parametrizado para este tipo de movimento: NÃO lança (a sincronização informa o que falta parametrizar)
    if to_regclass('pg_temp._missing') is not null then insert into pg_temp._missing (k) values (v_key) on conflict do nothing; end if;
    return;
  end if;
$q$;
  s_old text[] := array[$q$  create temp table _valid (src text primary key) on commit drop;
$q$,
    $q$  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);$q$];
  s_new text[] := array[$q$  create temp table _valid (src text primary key) on commit drop;
  drop table if exists pg_temp._missing;
  create temp table _missing (k text primary key) on commit drop;
$q$,
    $q$  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start, 'missing', coalesce((select jsonb_agg(jsonb_build_object('key', k, 'label', coalesce((select c ->> 'label' from jsonb_array_elements(public._acct_rule_catalog()) c where c ->> 'key' = k), k)) order by k) from pg_temp._missing), '[]'::jsonb));$q$];
begin
  if v_oid1 is null or v_oid2 is null or to_regprocedure('public._acct_rule_catalog()') is null then raise exception 'pre_check: funções não encontradas'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl1, v_def from pg_proc where oid = v_oid1;
  v_n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do _acct_post ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl2, v_def from pg_proc where oid = v_oid2;
  for i in 1 .. array_length(s_old, 1) loop
    v_n := (length(v_def) - length(replace(v_def, s_old[i], ''))) / length(s_old[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % do _acct_sync ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, s_old[i], s_new[i]);
  end loop;
  execute v_def;
  select coalesce(proacl::text, '') into v_acl1b from pg_proc where oid = v_oid1;
  select coalesce(proacl::text, '') into v_acl2b from pg_proc where oid = v_oid2;
  if v_acl1 <> v_acl1b or v_acl2 <> v_acl2b then raise exception 'post_check: ACL mudou'; end if;
  if position('pg_temp._missing' in pg_get_functiondef(v_oid1)) = 0 or position('pg_temp._missing' in pg_get_functiondef(v_oid2)) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
