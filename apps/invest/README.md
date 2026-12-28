# Lottus Invest: invest.lottusfinance.com.br

Site estático (sem build) do investidor. Estado atual: casca (HTML, tokens, roteador por hash, cliente Supabase, CSP) e as seções 1.1 a 1.8 (Convite, Criar conta, Entrar, Vincular, Recuperar, Conta, Sem acesso, Termos e privacidade).
Todas as rotas da Parte 1 já são telas reais: `#/recuperar` e `#/nova-senha` (1.5), `#/vincular` (1.4), `#/conta` (1.6), `#/sem-acesso` (1.7) e `#/termos` e `#/privacidade` (1.8). `#/painel` é o Painel real (Parte 2, 2.3 a 2.7), dentro da casca interna (sidenav, topbar, perfil). Pendência de painel (1.5): template do e-mail de recuperação e Redirect URL `https://<domínio>/#/nova-senha` na allow-list do Auth.

## Sessão e MFA (seção 1.3)
- A sessão do Auth fica em `localStorage`, na chave própria `lottus.invest.auth`, com renovação automática (`autoRefreshToken`); vale entre abas e visitas. `detectSessionInUrl` é sempre `false`: nenhuma sessão nasce do hash da URL (o link do e-mail só leva o usuário à tela de entrada; ele entra com e-mail e senha).
- Sem `localStorage` (bloqueado pelo navegador), a tela avisa e a sessão vale só na aba. Cadastro, reenvio e convite usam um segundo cliente que nunca guarda sessão.
- O contador de reenvios do e-mail de confirmação (60 s, 3 por hora) é por navegador (`localStorage`, com queda para `sessionStorage` e memória).
- MFA é **opcional**: só quando o usuário já tem um fator TOTP verificado a tela pede o código de 6 dígitos (`mfa.challengeAndVerify`). Não há inscrição de fator até a seção 1.6.
- O link do e-mail pode chegar como `#access_token=...` ou como `/#/entrar#access_token=...`: o roteador lê só `type`/erro, apaga o fragmento da barra e do histórico (`replaceState`) e nunca guarda nem registra tokens.

## Publicar (ações do Yuri; nada foi publicado)
Roteiro completo com evidências: `docs/agente/invest/release-checklist.md`. Como desfazer: `docs/agente/invest/plano-de-reversao.md`.

### Antes (agente)
1. `bash scripts/invest-release.sh --aplicar`: calcula a versão `?v=` (hash do conteúdo de `.js`, `.css` e `.html`), grava em `index.html`, `404.html`, imports e suítes (`const V`), gera `docs/agente/invest/release-manifesto.txt` (SHA-256 de cada arquivo) e roda `check`, `smoke`, suítes de front e conferências (sem segredo, sem script inline, sem CDN, CSP só com o projeto Supabase). Sem `--aplicar` é só simulação. `--db` acrescenta os testes de banco locais. Não troque `?v=` à mão.

### Hospedagem e domínio (Yuri)
2. Cloudflare Pages: novo projeto, pasta `apps/invest`, **sem build** e sem diretório de saída além da própria pasta. O `_headers` define CSP, HSTS e cache; o `404.html` é servido automaticamente para endereços inexistentes.
3. DNS (pendência do Yuri): CNAME `invest` para o endereço que a hospedagem indicar, domínio `invest.lottusfinance.com.br`. Enquanto o domínio não existe, nada do Auth funciona por e-mail.

### Supabase (Yuri; só com OK explícito)
4. Authentication, Providers, Email: **"Confirm email" LIGADO** (a 1.2 descarta qualquer sessão do cadastro) e senha mínima de 10 caracteres.
5. Authentication, URL Configuration, Redirect URLs: acrescentar `https://invest.lottusfinance.com.br/**` (cobre `#/entrar` e `#/nova-senha`; nunca `#/convite`). Site URL não muda (é o de outra plataforma). Não remover as URLs das outras plataformas.
6. Templates de e-mail do Auth em PT-BR: recuperação (I-028) e confirmação. O convite está em `docs/agente/invest/email-convite.md` (aguarda o jurídico).
7. Migrações `invest_*` aplicadas na ordem (ver checklist, seção C) antes de qualquer convite. Só com OK do Yuri.

### Configuração (`js/config.js`)
Contém só a chave **publicável** (`sb_publishable_...`) e a URL do projeto; nunca `service_role` nem segredo. Textos publicados em 28/12/2026 (decisão do Yuri): `termsUrl: '/termos'`, `privacyUrl: '/privacidade'` (páginas `termos.html` e `privacidade.html`, geradas por `node scripts/invest-legal-build.mjs` a partir de `docs/agente/invest/juridico/`; `termsVersion` e `privacyVersion` = '2026-12-28', a mesma string de `invest_legal_versions`). Outros campos: `termsUrl`/`privacyUrl` externos só `https://`, `termsVersion`, `privacyVersion`, `supportEmail`, `contatoFundo`. Vazio ou `[preencher]` nunca aparece para o usuário: o texto vira "ainda não publicado" e o aceite fica bloqueado.

### CSP final (`_headers`)
`default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self' https://rowhslnnlzfbhmzbylbz.supabase.co; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`. Único destino de rede: o projeto Supabase (HTTPS; sem `wss`, pois o Invest não usa Realtime). Sem inline, sem CDN, sem fontes externas, sem BrasilAPI. Acrescentou destino? Atualize `_headers`, esta seção e o smoke.

### Cache
- HTML (`/`, `/index.html`, `/index`, `/404.html`): `no-store`.
- `/js/*` e `/styles.css`: `immutable` por um ano; seguro porque toda referência leva `?v=` com hash do conteúdo (versão nova = URL nova).
- `/img/*`: 1 dia. `/robots.txt`: 1 hora.

### Indexação
Área privada: `X-Robots-Tag: noindex, nofollow` no cabeçalho, `<meta name="robots">` no HTML e `robots.txt` com `Disallow: /`. Não há `sitemap` nem `manifest` (as outras plataformas também não têm).

### Depois de publicar
8. Conferir cabeçalhos com `curl -sI https://invest.lottusfinance.com.br/`, a 404 e o fluxo completo com um convite de teste (checklist D e E).

## Rotinas de texto jurídico e contato
Versões e e-mail de contato com `[preencher]` nunca aparecem na tela. Enquanto `invest_legal_versions` não tiver versão publicada, ninguém cai no modo aceite.

## Testes
```bash
node scripts/check.mjs                  # sintaxe, links locais, CSP, segredos
node scripts/smoke.mjs invest           # larguras, CSP, rolagem horizontal (bloqueia a rede externa)
node scripts/invest-local/convite.test.cjs   # seção 1.1 (AC1 a AC12), com o Supabase simulado por interceptação de rota
node scripts/invest-local/criar.test.cjs     # seção 1.2 (AC1 a AC14) mais L1/L4; ONLY="AC8" roda só uma seção
node scripts/invest-local/termos.test.cjs    # seção 1.8 (AC1 a AC10), com o Supabase simulado por interceptação de rota
node scripts/invest-local/entrar.test.cjs    # seção 1.3 (AC1 a AC16), incluindo hash do Auth simples e duplo, MFA, abas e reenvio por navegador
```
Os testes usam o Playwright já instalado no ambiente e não tocam produção. Capturas por largura vão para uma pasta temporária (caminho impresso no fim).

## Dívidas registradas
Tokens e componentes do CSS foram copiados do Sign; não há design system compartilhado.
