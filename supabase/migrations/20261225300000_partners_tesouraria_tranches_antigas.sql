-- Tranches pagas de operações ainda estornáveis (approved/paid) aparecem na Tesouraria
-- mesmo anteriores a treasury_since. Patch exato em public._treasury_items(uuid).
do $$
declare v_def text; v_old text := $q$and (t.status = 'pending' or coalesce(t.paid_at, t.release_date) >= f.since::date)$q$; v_new text := $q$and (t.status = 'pending' or o.status::text in ('approved', 'paid') or coalesce(t.paid_at, t.release_date) >= f.since::date)$q$; n int; a1 text; a2 text;
begin
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a1, v_def from pg_proc where oid = 'public._treasury_items(uuid)'::regprocedure;
  if position('o.status::text in (''approved'', ''paid'') or coalesce(t.paid_at' in v_def) > 0 then raise notice 'já aplicado'; return; end if;
  n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if n <> 1 then raise exception 'âncora ocorre % vez(es)', n; end if;
  execute replace(v_def, v_old, v_new);
  select coalesce(proacl::text, '') into a2 from pg_proc where oid = 'public._treasury_items(uuid)'::regprocedure;
  if a1 <> a2 then raise exception 'ACL mudou'; end if;
end $$;
