# Lottus Invest: invest.lottusfinance.com.br

Site estático (sem build) do investidor. Estado atual: casca (HTML, tokens, roteador por hash, cliente Supabase local, CSP) e a seção 1.1 (Convite).
As rotas `#/criar`, `#/entrar`, `#/recuperar`, `#/nova-senha`, `#/sem-acesso`, `#/termos`, `#/privacidade` e `#/conta` mostram "Esta etapa ainda não está disponível" até as seções 1.2 a 1.8 existirem.

## Publicar (ações do Yuri; nada foi publicado)
1. Novo projeto no Cloudflare Pages apontando para esta pasta, domínio `invest.lottusfinance.com.br`. O `_headers` define a CSP e o `no-store` do HTML.
1b. Supabase, Authentication, Providers, Email: **"Confirm email" precisa estar LIGADO** (a seção 1.2 descarta qualquer sessão devolvida pelo cadastro e mostra erro genérico) e o mínimo de senha deve ser 10 caracteres (o front já exige 10).
2. Supabase, Auth, URL Configuration: acrescentar `https://invest.lottusfinance.com.br/**` em Redirect URLs (o `emailRedirectTo` das próximas seções aponta para `#/entrar`, nunca para `#/convite`).
3. A migração com `invest_invite_get` (e demais RPCs `invest_`) precisa estar aplicada no banco antes de o link do convite funcionar. Migrações ficam em `supabase/migrations/` e só são aplicadas com OK do Yuri.
4. Preencher `js/config.js` (`termsUrl`, `privacyUrl`, versões, `supportEmail`) quando o jurídico definir. Vazio mostra `[preencher]`.
5. Ao alterar `.js` ou `.css`, troque o `?v=` em todos os pontos (`index.html` e imports).

## Testes
```bash
node scripts/check.mjs                  # sintaxe, links locais, CSP, segredos
node scripts/smoke.mjs invest           # larguras, CSP, rolagem horizontal (bloqueia a rede externa)
node scripts/invest-local/convite.test.cjs   # seção 1.1 (AC1 a AC12), com o Supabase simulado por interceptação de rota
node scripts/invest-local/criar.test.cjs     # seção 1.2 (AC1 a AC14); ONLY="AC8" roda só uma seção
```
Os testes usam o Playwright já instalado no ambiente e não tocam produção. Capturas por largura vão para uma pasta temporária (caminho impresso no fim).

## Dívidas registradas
Tokens e componentes do CSS foram copiados do Sign; não há design system compartilhado.
