-- Partners · contrato-mãe deixa de ser obrigatório e só existe em operações de cessão ou fluxo futuro.
-- Corpos de produção lidos em 07/12/2026; mudam apenas os trechos marcados com "-- MUDA".
-- APLICADA em produção em 07/12/2026 com OK do Yuri. Reversão: supabase/rollback/20261209_contrato_mae_opcional_reverter.sql

-- contrato-mãe aplicável só a estes instrumentos
create or replace function public._master_applicable(p_instrument text) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(p_instrument in ('cessao', 'fluxo_futuro'), false) $$;
revoke all on function public._master_applicable(text) from public, anon, authenticated;

-- item do checklist: o contrato-mãe nunca é obrigatório (MUDA: 'required')
create or replace function public._op_doc_item(p_op uuid, p_which text, p_label text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('key', case p_which when 'master' then 'master_agreement' else 'anticipation' end, 'label', p_label,
    'required', p_which <> 'master',
    'ok', (d->p_which->>'ok')::boolean, 'signed_at', d->p_which->>'signed_at', 'signer', null, 'version', null)
  from (select public._op_docs(p_op) d) x;
$$;

-- estado de assinatura: o contrato-mãe conta como atendido em operações com instrumento; legado segue como antes (MUDA: 'master')
create or replace function public._op_sig_state(p_op uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('master', (d->'master'->>'ok')::boolean or exists (select 1 from public.operations x where x.id = p_op and x.instrument is not null), 'term', (d->'term'->>'ok')::boolean, 'ready', (d->>'ready')::boolean,
    'signed', coalesce((d->'master'->>'signed')::int, 0) + coalesce((d->'term'->>'signed')::int, 0),
    'total', coalesce((d->'master'->>'total')::int, 0) + coalesce((d->'term'->>'total')::int, 0))
  from (select public._op_docs(p_op) d) x;
$$;

-- _op_docs: acrescenta master.applicable (MUDA: só a linha 'applicable')
create or replace function public._op_docs(p_op uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare o public.operations; c public.companies; v_mcol uuid; v_tcol uuid; v_tk text; v_m boolean; v_t boolean; v_mat timestamptz; v_tat timestamptz;
begin
  select * into o from public.operations where id = p_op;
  select * into c from public.companies where id = o.company_id;
  v_tk := 'op_' || coalesce(o.instrument, 'cessao');
  select col.id into v_mcol from public.fund_collections col join public.funder_parties p on p.id = col.ref_id
   where col.kind = 'contrato_mae' and col.status <> 'cancelled' and p.funder_id = o.funder_id and p.cnpj = c.cnpj order by public._col_done(col.id) desc, col.created_at desc limit 1;
  select col.id into v_tcol from public.fund_collections col where col.kind = v_tk and col.ref_id = o.id and col.status <> 'cancelled' order by public._col_done(col.id) desc, col.created_at desc limit 1;
  select max(e.signed_at) into v_mat from public.signature_evidence e where e.kind = 'master_agreement' and e.company_id = o.company_id;
  select max(e.signed_at) into v_tat from public.signature_evidence e where e.kind = 'anticipation' and e.ref_id = any(public._op_refs(o.id)) and e.document ->> 'external' = 'true';
  v_m := v_mat is not null or (v_mcol is not null and public._col_done(v_mcol));
  v_t := v_tat is not null or (v_tcol is not null and public._col_done(v_tcol));
  return jsonb_build_object(
    'master', jsonb_build_object('ok', v_m, 'collection_id', v_mcol, 'via_app', v_mat is not null, 'applicable', public._master_applicable(o.instrument), 'required', false,
        'signed_at', coalesce(v_mat, (select max(signed_at) from public.fund_collection_signers where collection_id = v_mcol)),
        'signed', (select count(*) filter (where status = 'signed') from public.fund_collection_signers where collection_id = v_mcol),
        'total', (select count(*) from public.fund_collection_signers where collection_id = v_mcol)),
    'term', jsonb_build_object('ok', v_t, 'collection_id', v_tcol, 'kind', v_tk,
        'signed_at', coalesce(v_tat, (select max(signed_at) from public.fund_collection_signers where collection_id = v_tcol)),
        'signed', (select count(*) filter (where status = 'signed') from public.fund_collection_signers where collection_id = v_tcol),
        'total', (select count(*) from public.fund_collection_signers where collection_id = v_tcol)),
    'ready', o.funder_ready_at is not null);
end $function$;

-- lista de documentos da operação: sem contrato-mãe fora de cessão/fluxo futuro (MUDA: item 1)
create or replace function public._operation_documents(p_op uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare
  o public.operations%rowtype;
  f public.funders%rowtype;
  v jsonb := '[]'::jsonb;
  v_until timestamptz;
begin
  select * into o from public.operations where id = p_op;
  if not found then return '[]'::jsonb; end if;
  v_until := coalesce((select min(x.created_at) from public.operations x where x.id = any(public._op_ids(o.id))), o.created_at, now()) + interval '5 minutes';
  if o.funder_id is not null then select * into f from public.funders where id = o.funder_id; end if;

  -- 1. Contrato-mãe: só operações com instrumento de cessão ou fluxo futuro, e nunca obrigatório (operações sem instrumento seguem como antes)
  if o.instrument is null then
    v := v || jsonb_build_array(public._doc_item('master_agreement', 'Contrato de cessão (contrato-mãe)', 'master_agreement', null, o.company_id, v_until));
  elsif public._master_applicable(o.instrument) then
    v := v || jsonb_build_array(public._op_doc_item(o.id, 'master', 'Contrato-mãe'));
  end if;

  if o.source = 'schedule' then
    v := v || jsonb_build_array(public._doc_item('scheduled_withdrawal', 'Termo de cessão do agendamento', 'scheduled_withdrawal', array[o.schedule_id::text], null, null));
  else
    v := v || jsonb_build_array(case when o.instrument is not null then public._op_doc_item(o.id, 'term', case o.instrument when 'nota_comercial' then 'Termo de emissão da nota comercial' when 'ccb' then 'CCB' when 'fluxo_futuro' then 'Contrato de fluxo futuro' else 'Termo de cessão' end) else public._doc_item('anticipation', 'Termo de cessão da operação', 'anticipation', public._op_refs(o.id), null, null) end);
  end if;

  if o.source = 'request' then
    v := v || jsonb_build_array(public._doc_item('anticipation_request', 'Pedido do financeiro', 'anticipation_request',
              coalesce((select array_agg(r.id::text) from public.operation_requests r where r.operation_id = any(public._op_ids(o.id))), '{}'::text[]), null, null));
  end if;
  if o.source = 'delegated' then
    v := v || jsonb_build_array(public._doc_item('delegation', 'Termo de alçada do financeiro', 'delegation',
              array[o.company_id::text || ':' || coalesce(o.signed_by::text, '')], o.company_id, v_until));
  end if;
  if f.id is not null and f.require_signature then
    v := v || jsonb_build_array(public._doc_item('funder_acceptance', 'Aceite da cessionária (' || coalesce(f.trade_name, f.legal_name) || ')',
              'funder_acceptance', array[o.id::text], null, null));
  end if;
  return v;
end;
$function$;

-- painel de documentos: informa se o contrato-mãe se aplica (MUDA: 'master_applicable')
create or replace function public.partner_operation_docs(p_op uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare m public.funder_members := public._partner(); o public.operations; c public.companies; v_party public.funder_parties; v_term text;
begin
  select * into o from public.operations where id = p_op and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  if o.instrument is null then return jsonb_build_object('applicable', false); end if;
  select * into c from public.companies where id = o.company_id;
  select * into v_party from public.funder_parties where funder_id = m.funder_id and kind = 'cedente' and cnpj = c.cnpj;
  v_term := case o.instrument when 'cessao' then 'termo_cessao' else o.instrument end;
  return jsonb_build_object('applicable', true, 'master_applicable', public._master_applicable(o.instrument), 'company', c.legal_name, 'cnpj', c.cnpj, 'party_id', v_party.id, 'representatives', coalesce(v_party.representatives, '[]'::jsonb), 'term_kind', v_term,
    'master', jsonb_build_object('signed', exists (select 1 from public.signature_evidence e where e.kind = 'master_agreement' and e.company_id = o.company_id),
        'doc', (select jsonb_build_object('id', d.id, 'status', d.status, 'signer', d.signer->>'name') from public.fund_documents d where d.company_id = o.company_id and d.kind = 'contrato_mae' and d.status <> 'cancelled' order by d.created_at desc limit 1)),
    'term', jsonb_build_object('signed', exists (select 1 from public.signature_evidence e where e.kind = 'anticipation' and e.ref_id = any(public._op_refs(o.id)) and e.document ->> 'external' = 'true'),
        'doc', (select jsonb_build_object('id', d.id, 'status', d.status, 'signer', d.signer->>'name') from public.fund_documents d where d.operation_id = o.id and d.status <> 'cancelled' order by d.created_at desc limit 1)));
end $function$;

-- marcar como assinada: contrato-mãe opcional; só é gravado se o PDF vier e o instrumento admitir (MUDA: bloco do contrato-mãe)
create or replace function public.partner_op_mark_signed(p_op uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare m public.funder_members := public._partner(); o public.operations; f public.funders; v_docs jsonb; v_doc jsonb; v_ok boolean;
  v_plat text := nullif(left(trim(coalesce(p->>'platform', '')), 80), '');
  v_tp text := p#>>'{term,path}'; v_tn text := p#>>'{term,name}'; v_td date := nullif(p#>>'{term,signed_on}', '')::date;
  v_mp text := p#>>'{master,path}'; v_mn text := p#>>'{master,name}'; v_md date := nullif(p#>>'{master,signed_on}', '')::date;
  v_ev bigint; v_kind text;
begin
  if not m.can_sign then raise exception 'forbidden'; end if;
  select * into o from public.operations where id = p_op and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if o.instrument is null or o.funder_declined_at is not null or o.status::text not in ('requested', 'in_review') then raise exception 'invalid_status'; end if;
  perform public._partner_check_limit(m, o.gross_amount);
  select * into f from public.funders where id = m.funder_id;
  v_docs := public._op_docs(p_op);
  v_kind := case o.instrument when 'cessao' then 'termo_cessao' else o.instrument end;

  if not coalesce((v_docs #>> '{term,ok}')::boolean, false) then
    if v_tp is null or v_td is null or v_td > public._today_br() or v_td < date '2000-01-01' then raise exception 'invalid_input' using detail = 'term'; end if;
    if split_part(v_tp, '/', 1) <> m.funder_id::text then raise exception 'forbidden'; end if;
    v_ev := public._external_evidence('anticipation', o.id::text, o.company_id, auth.uid(), m.name, m.cpf, v_plat, v_td,
      case o.instrument when 'nota_comercial' then 'Termo de emissão da nota comercial' when 'ccb' then 'CCB' when 'fluxo_futuro' then 'Contrato de fluxo futuro' else 'Termo de cessão' end, v_tp, v_tn);
    insert into public.operation_external_docs (operation_id, funder_id, kind, platform, signed_on, file_path, file_name, evidence_id, registered_by)
    values (o.id, m.funder_id, 'term', v_plat, v_td, v_tp, v_tn, v_ev, auth.uid());
  end if;
  -- Contrato-mãe: opcional. Só entra se o instrumento admitir, ainda não constar assinado e o PDF tiver sido enviado
  if public._master_applicable(o.instrument) and v_mp is not null and not coalesce((v_docs #>> '{master,ok}')::boolean, false) then
    if v_md is null or v_md > public._today_br() or v_md < date '2000-01-01' then raise exception 'invalid_input' using detail = 'master'; end if;
    if split_part(v_mp, '/', 1) <> m.funder_id::text then raise exception 'forbidden'; end if;
    v_ev := public._external_evidence('master_agreement', o.company_id::text, o.company_id, auth.uid(), m.name, m.cpf, v_plat, v_md,
      'Contrato-mãe (Contrato Normativo de Cessão)', v_mp, v_mn);
    insert into public.operation_external_docs (operation_id, funder_id, kind, platform, signed_on, file_path, file_name, evidence_id, registered_by)
    values (o.id, m.funder_id, 'master', v_plat, v_md, v_mp, v_mn, v_ev, auth.uid());
  end if;

  if o.funder_signed_at is null then
    v_doc := public._operation_document(o.id) || jsonb_build_object('type', 'aceite_da_cessionaria', 'mode', 'aprovacao_no_partners',
      'assignee', jsonb_build_object('funder_id', f.id, 'kind', f.kind, 'name', f.legal_name, 'cnpj', f.cnpj), 'signer_role', m.role, 'external_documents', true);
    perform public._record_signature_full(auth.uid(), 'funder_acceptance', o.id::text, o.company_id, v_doc, m.name, m.cpf, 'funder', m.role);
  end if;
  update public.operations set funder_signed_at = coalesce(funder_signed_at, now()), funder_signed_by = coalesce(funder_signed_by, auth.uid()),
         funder_ready_at = coalesce(funder_ready_at, now()), updated_at = now() where id = p_op;
  insert into public.funder_changes (funder_id, member_id, action, details)
  values (m.funder_id, m.id, 'operation_marked_signed', jsonb_build_object('operation_id', p_op, 'platform', v_plat, 'term_signed_on', v_td, 'master_signed_on', v_md));
  v_ok := public._op_try_approve(p_op);
  return jsonb_build_object('approved', v_ok, 'docs', public._op_docs(p_op));
end $function$;
