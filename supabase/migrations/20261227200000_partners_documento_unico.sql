-- Já aplicada em produção.
-- Impede dois cadastros com o mesmo CPF/CNPJ, mesmo que gravados em formatos diferentes (11 dígitos x 14 dígitos com 000 na frente):
--   funder_parties: por fundo e modalidade (um mesmo documento pode ser cedente e sacado);
--   companies: no sistema todo.
-- Erro devolvido: already_registered ("Este CPF/CNPJ já está cadastrado nesta modalidade.").
-- Só vale para novas gravações; duplicidades antigas continuam e precisam ser resolvidas à mão.
create or replace function public._doc_unique_parties() returns trigger language plpgsql set search_path = '' as $f$
begin
  if exists (select 1 from public.funder_parties x where x.funder_id = new.funder_id and x.kind = new.kind and x.id <> new.id and x.cnpj <> new.cnpj
             and regexp_replace(x.cnpj, '^0{3}(?=[0-9]{11}$)', '') = regexp_replace(new.cnpj, '^0{3}(?=[0-9]{11}$)', '')) then
    raise exception 'already_registered';
  end if;
  return new;
end $f$;
create or replace function public._doc_unique_companies() returns trigger language plpgsql set search_path = '' as $f$
begin
  if exists (select 1 from public.companies x where x.id <> new.id and x.cnpj <> new.cnpj
             and regexp_replace(x.cnpj, '^0{3}(?=[0-9]{11}$)', '') = regexp_replace(new.cnpj, '^0{3}(?=[0-9]{11}$)', '')) then
    raise exception 'already_registered';
  end if;
  return new;
end $f$;
revoke all on function public._doc_unique_parties(), public._doc_unique_companies() from public, anon, authenticated;
create trigger doc_unique before insert or update of cnpj, kind on public.funder_parties for each row execute function public._doc_unique_parties();
create trigger doc_unique before insert or update of cnpj on public.companies for each row execute function public._doc_unique_companies();
