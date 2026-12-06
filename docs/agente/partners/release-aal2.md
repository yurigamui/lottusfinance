# Release: autenticador (aal2) desligado no Partners

Status: construído, NÃO verificado, NÃO aplicado em produção. Depende do OK do Yuri.

## O que muda

Decisão do Yuri (dono do produto): tirar o segundo fator (TOTP) do Partners, inclusive a exigência no banco.

- Front (`apps/partners`): sem tela de código, sem cadastro/QR de autenticador e sem desafio TOTP. Depois da senha a pessoa vai direto ao app. Se alguma RPC ainda devolver `mfa_required` ou `aal2_required`, o app encerra a sessão e volta ao login com a mensagem neutra "Não foi possível confirmar o seu acesso. Entre de novo."
- Banco: migração `supabase/migrations/20261206120000_partners_aal2_desligado.sql` recria `public._partner()` sem o bloco que levantava `mfa_required`. `_partner()` é o portão de todas as RPCs `partner_*`. Elas passam a exigir só login válido de membro ativo de fundo ativo (senão `forbidden`, como hoje). A ordem de escolha do fundo (`partner_prefs`) não muda. Assinatura, STABLE, SECURITY DEFINER, `search_path` vazio e permissões ficam como estão.

## O que NÃO muda

- `backoffice_settings.require_mfa` continua `true` (flag compartilhada com o Admin). `_staff` e tudo do Admin ficam como estão.
- `public._sign_aal_ok()` não é tocada. As funções `sign_*` (e as RPCs de Admin que a chamam) continuam exigindo aal2 de quem tem autenticador cadastrado.
- `auth.mfa_factors`: nada é apagado. Os 2 usuários com autenticador continuam cadastrados (sem uso no Partners).

## Funções que o front do Partners chama fora de `partner_*`

Conferido por busca em `apps/partners/js` e nas migrações 20261130130000 e 20261130140000 (as que põem `_sign_aal_ok` nas RPCs):

- `sign_collection_get` (assinar.js, também `sign_collection_submit`, `sign_public_get`, `sign_public_submit`): páginas públicas de assinatura por token, sem login. Nenhuma está na lista de funções com `_sign_aal_ok` nas migrações do repositório (a definição atual de produção dessas quatro não está no repositório: não conferida). Sem login, não há usuário com autenticador, então `aal2_required` não se aplica.
- `bo_me`, `bo_dashboard`, `portal_investor_view`, `verify_collection`, `verify_collection_pdf`: também fora da lista de `_sign_aal_ok`.
- Conclusão: o Partners não chama função que exija aal2 via `_sign_aal_ok`. Por precaução o front trata `aal2_required` como `mfa_required` (volta ao login com a mensagem neutra).

## Como reverter (SQL completo da definição de produção lida em 06/12/2026)

```sql
create or replace function public._partner()
 returns funder_members
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare m public.funder_members%rowtype;
begin
  select fm.* into m from public.funder_members fm join public.funders f on f.id = fm.funder_id and f.active
  where fm.user_id = auth.uid() and fm.active
  order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;
  if not found then raise exception 'forbidden'; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' and (select require_mfa from public.backoffice_settings where id = 1) then
    raise exception 'mfa_required';
  end if;
  return m;
end;
$function$;
```

Reverter o banco sozinho não volta ao fluxo antigo: o front novo não tem tela de código, então com `require_mfa = true` todos cairiam em `mfa_required` e voltariam ao login em loop. Para voltar ao fluxo antigo é preciso restaurar também o front do histórico (tela `renderMfa` em `apps/partners/js/app.js`).

## Ordem de publicação segura (só com OK do Yuri)

1. Aplicar primeiro a migração `20261206120000` no banco. Banco novo com front antigo é seguro: o front antigo ainda pede o código e segue funcionando (o banco apenas deixa de exigi-lo).
2. Só depois publicar o front novo do Partners (`core.js?v=20261206c`). Front novo com banco antigo deixa todos fora: toda RPC `partner_*` devolve `mfa_required` e a pessoa volta ao login sem conseguir entrar.
3. Reverter na ordem inversa: front antigo primeiro, banco depois.

## Não testado

Banco real e Auth real do Supabase. O comportamento de `_partner()` foi testado só em Postgres local descartável (`scripts/partners-local/aal-partner-test.sh`) com stubs de `auth.jwt()` e `auth.uid()`.
