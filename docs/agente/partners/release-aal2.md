# Release: autenticador (aal2) desligado no Partners

Status: construído, NÃO verificado, NÃO aplicado em produção. Depende do OK do Yuri.

## O que foi desligado

Decisão do Yuri (dono do produto): tirar o segundo fator (TOTP) do Partners.

- Front (`apps/partners`): sem tela de código, sem cadastro/QR de autenticador e sem desafio TOTP. Depois da senha (login, primeiro acesso por convite e nova senha) a pessoa vai direto ao app. O texto do convite não cita mais autenticador.
- Banco: migração `supabase/migrations/20261206120000_partners_aal2_desligado.sql` recria `public._sign_aal_ok()` para devolver sempre `true`. As cerca de 45 RPCs que a chamam (criadas em `20261130130000` e `20261130140000`) deixam de exigir aal2. Ações financeiras e de cadastro passam a exigir só a senha.
- Não mudou: Admin (`_staff`, `mfa_required`, `apps/admin`), `auth.mfa_factors` (nada apagado), assinatura, volatilidade, security definer, search_path e permissões da função.

## Quem tinha autenticador

2 usuários de produção têm autenticador cadastrado. Entram normalmente só com a senha; os fatores continuam em `auth.mfa_factors`, sem uso.

## Como reverter (SQL completo da função original, de `20261130130000_sign_aal2.sql`)

```sql
create or replace function public._sign_aal_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;

revoke all on function public._sign_aal_ok() from public, anon, authenticated;
```

Reverter o banco sozinho não basta para voltar ao fluxo antigo: o front do Partners precisaria ser restaurado do histórico (tela `renderMfa` em `apps/partners/js/app.js`). Sem isso, quem tem autenticador receberia `aal2_required` nas RPCs sem ter onde digitar o código.

## Para aplicar (só com OK do Yuri)

1. Publicar o front novo do Partners (`?v=20261206a`).
2. Aplicar a migração `20261206120000`. Ordem importa pouco: com o front novo e o banco antigo, os 2 usuários com autenticador receberiam `aal2_required`; por isso o ideal é aplicar os dois juntos.
