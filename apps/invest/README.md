# Lottus Invest: invest.lottusfinance.com.br

Site estático (sem build) do investidor. Estado atual: casca (HTML, tokens, roteador por hash, cliente Supabase, CSP) e as seções 1.1 a 1.8 (Convite, Criar conta, Entrar, Vincular, Recuperar, Conta, Sem acesso, Termos e privacidade).
Todas as rotas da Parte 1 já são telas reais: `#/recuperar` e `#/nova-senha` (1.5), `#/vincular` (1.4), `#/conta` (1.6), `#/sem-acesso` (1.7) e `#/termos` e `#/privacidade` (1.8). `#/painel` é o Painel real (Parte 2, 2.3 a 2.7), dentro da casca interna (sidenav, topbar, perfil). `#/evolucao` é a Evolução (Parte 3): gráfico de linhas (valor da posição e valor aplicado) e de colunas (aportes, resgates e juros pagos) por mês, com tabela equivalente. Pendência de painel (1.5): template do e-mail de recuperação e Redirect URL `https://<domínio>/#/nova-senha` na allow-list do Auth.

## Sessão e MFA (seção 1.3)
- A sessão do Auth fica em `localStorage`, na chave própria `lottus.invest.auth`, com renovação automática (`autoRefreshToken`); vale entre abas e visitas. `detectSessionInUrl` é sempre `false`: nenhuma sessão nasce do hash da URL (o link do e-mail só leva o usuário à tela de entrada; ele entra com e-mail e senha).
- Sem `localStorage` (bloqueado pelo navegador), a tela avisa e a sessão vale só na aba. Cadastro, reenvio e convite usam um segundo cliente que nunca guarda sessão.
- O contador de reenvios do e-mail de confirmação (60 s, 3 por hora) é por navegador (`localStorage`, com queda para `sessionStorage` e memória).
- MFA é **opcional**: só quando o usuário já tem um fator TOTP verificado a tela pede o código de 6 dígitos (`mfa.challengeAndVerify`). Não há inscrição de fator até a seção 1.6.
- O link do e-mail pode chegar como `#access_token=...` ou como `/#/entrar#access_token=...`: o roteador lê só `type`/erro, apaga o fragmento da barra e do histórico (`replaceState`) e nunca guarda nem registra tokens.

## Evolução (Parte 3, rota `#/evolucao`)
- Uma chamada por escolha: `invest_evolucao(p_funder, p_period, p_series)` (aal2 + termos em dia; migração `20261213110000_invest_evolucao.sql`). Seletores Fundo (topbar, só com mais de um fundo), Período (6, 12, 24 meses ou desde o primeiro aporte) e Série (só com um fundo em escopo e duas séries ou mais). O front só desenha o que o servidor devolveu: não soma, não calcula variação nem compara.
- Gráfico SVG próprio (`js/lib/grafico-svg.js`), sem biblioteca: cor, traço e fonte só por classes CSS (sem `style` inline, compatível com a CSP); redesenha na largura real do contêiner (`ResizeObserver`); mostra os K pontos mais recentes (K = piso de largura útil / 16) e a tabela traz todos. Quadro de leitura do ponto (mouse, toque, Esc) e tabela equivalente com todos os meses.
- Textos: `js/lib/textos-evolucao.js`. Os textos do grupo B (E-T01 a E-T09) são propostas neutras PROVISÓRIAS, aguardando aprovação do Yuri (ver `docs/agente/invest/pendencias.md`); `null` retira o texto e, no E-T01, desliga a rota e o link "Ver evolução" do Painel.
- Sidenav: Painel, Evolução, Conta (a barra horizontal de celular foi ajustada para 3 itens).

## Publicar (ações do Yuri; nada foi publicado)
1. Novo projeto no Cloudflare Pages apontando para esta pasta, domínio `invest.lottusfinance.com.br`. O `_headers` define a CSP e o `no-store` do HTML.
1b. Supabase, Authentication, Providers, Email: **"Confirm email" precisa estar LIGADO** (a seção 1.2 descarta qualquer sessão devolvida pelo cadastro e mostra erro genérico) e o mínimo de senha deve ser 10 caracteres (o front já exige 10).
2. Supabase, Auth, URL Configuration: acrescentar `https://invest.lottusfinance.com.br/**` em Redirect URLs (o `emailRedirectTo` das próximas seções aponta para `#/entrar`, nunca para `#/convite`).
3. A migração com `invest_invite_get` (e demais RPCs `invest_`) precisa estar aplicada no banco antes de o link do convite funcionar. Migrações ficam em `supabase/migrations/` e só são aplicadas com OK do Yuri.
4. Preencher `js/config.js` (`termsUrl`, `privacyUrl`, versões, `supportEmail`, `contatoFundo`) quando o jurídico definir. `termsUrl` e `privacyUrl` só valem com `https://`; vazio (ou `[preencher]`) mostra "Este texto ainda não foi publicado" e, no aceite, bloqueia o botão. Versões e e-mail de contato com `[preencher]` nunca aparecem na tela. Enquanto `invest_legal_versions` não tiver versão publicada, ninguém cai no modo aceite.
5. Ao alterar `.js` ou `.css`, troque o `?v=` em todos os pontos (`index.html` e imports).

## Testes
```bash
node scripts/check.mjs                  # sintaxe, links locais, CSP, segredos
node scripts/smoke.mjs invest           # larguras, CSP, rolagem horizontal (bloqueia a rede externa)
node scripts/invest-local/convite.test.cjs   # seção 1.1 (AC1 a AC12), com o Supabase simulado por interceptação de rota
node scripts/invest-local/criar.test.cjs     # seção 1.2 (AC1 a AC14) mais L1/L4; ONLY="AC8" roda só uma seção
node scripts/invest-local/termos.test.cjs    # seção 1.8 (AC1 a AC10), com o Supabase simulado por interceptação de rota
node scripts/invest-local/evolucao.test.cjs  # Parte 3: Evolução (gráficos, quadro, tabela, estados, larguras 160 a 2560, claro e escuro, CSP, linguagem)
node scripts/invest-local/entrar.test.cjs    # seção 1.3 (AC1 a AC16), incluindo hash do Auth simples e duplo, MFA, abas e reenvio por navegador
```
Os testes usam o Playwright já instalado no ambiente e não tocam produção. Capturas por largura vão para uma pasta temporária (caminho impresso no fim).

## Dívidas registradas
Tokens e componentes do CSS foram copiados do Sign; não há design system compartilhado.
