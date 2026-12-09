# Lottus Invest: invest.lottusfinance.com.br

Site estático (sem build) do investidor. Estado atual: casca (HTML, tokens, roteador por hash, cliente Supabase, CSP) e as seções 1.1 (Convite), 1.2 (Criar conta) e 1.3 (Entrar).
As rotas `#/recuperar` e `#/nova-senha` (seção 1.5) e `#/vincular` (1.4) já são telas reais. `#/sem-acesso`, `#/termos`, `#/privacidade` e `#/conta` mostram "Esta etapa ainda não está disponível" até as seções 1.6 a 1.8 existirem (`#/conta` exige sessão e tem o botão provisório "Sair"). Pendência de painel (1.5): template do e-mail de recuperação e Redirect URL `https://<domínio>/#/nova-senha` na allow-list do Auth.

## Sessão e MFA (seção 1.3)
- A sessão do Auth fica em `localStorage`, na chave própria `lottus.invest.auth`, com renovação automática (`autoRefreshToken`); vale entre abas e visitas. `detectSessionInUrl` é sempre `false`: nenhuma sessão nasce do hash da URL (o link do e-mail só leva o usuário à tela de entrada; ele entra com e-mail e senha).
- Sem `localStorage` (bloqueado pelo navegador), a tela avisa e a sessão vale só na aba. Cadastro, reenvio e convite usam um segundo cliente que nunca guarda sessão.
- O contador de reenvios do e-mail de confirmação (60 s, 3 por hora) é por navegador (`localStorage`, com queda para `sessionStorage` e memória).
- MFA é **opcional**: só quando o usuário já tem um fator TOTP verificado a tela pede o código de 6 dígitos (`mfa.challengeAndVerify`). Não há inscrição de fator até a seção 1.6.
- O link do e-mail pode chegar como `#access_token=...` ou como `/#/entrar#access_token=...`: o roteador lê só `type`/erro, apaga o fragmento da barra e do histórico (`replaceState`) e nunca guarda nem registra tokens.

## Publicar (ações do Yuri; nada foi publicado)
1. Novo projeto no Cloudflare Pages apontando para esta pasta, domínio `invest.lottusfinance.com.br`. O `_headers` define a CSP e o `no-store` do HTML.
1b. Supabase, Authentication, Providers, Email: **"Confirm email" precisa estar LIGADO** (a seção 1.2 descarta qualquer sessão devolvida pelo cadastro e mostra erro genérico) e o mínimo de senha deve ser 10 caracteres (o front já exige 10).
2. Supabase, Auth, URL Configuration: acrescentar `https://invest.lottusfinance.com.br/**` em Redirect URLs (o `emailRedirectTo` das próximas seções aponta para `#/entrar`, nunca para `#/convite`).
3. A migração com `invest_invite_get` (e demais RPCs `invest_`) precisa estar aplicada no banco antes de o link do convite funcionar. Migrações ficam em `supabase/migrations/` e só são aplicadas com OK do Yuri.
4. Preencher `js/config.js` (`termsUrl`, `privacyUrl`, versões, `supportEmail`, `contatoFundo`) quando o jurídico definir. Vazio mostra `[preencher]`.
5. Ao alterar `.js` ou `.css`, troque o `?v=` em todos os pontos (`index.html` e imports).

## Testes
```bash
node scripts/check.mjs                  # sintaxe, links locais, CSP, segredos
node scripts/smoke.mjs invest           # larguras, CSP, rolagem horizontal (bloqueia a rede externa)
node scripts/invest-local/convite.test.cjs   # seção 1.1 (AC1 a AC12), com o Supabase simulado por interceptação de rota
node scripts/invest-local/criar.test.cjs     # seção 1.2 (AC1 a AC14) mais L1/L4; ONLY="AC8" roda só uma seção
node scripts/invest-local/entrar.test.cjs    # seção 1.3 (AC1 a AC16), incluindo hash do Auth simples e duplo, MFA, abas e reenvio por navegador
```
Os testes usam o Playwright já instalado no ambiente e não tocam produção. Capturas por largura vão para uma pasta temporária (caminho impresso no fim).

## Dívidas registradas
Tokens e componentes do CSS foram copiados do Sign; não há design system compartilhado.
