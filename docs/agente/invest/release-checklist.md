# Checklist de release do Lottus Invest

Nada é publicado sem OK explícito do Yuri. Marcar cada item com a evidência (saída, captura, link). Item sem evidência = "não verificado".

## A. Preparação (agente, sem tocar em produção)
- [ ] `bash scripts/invest-release.sh --aplicar` gravou a versão `?v=` e a lista `docs/agente/invest/release-manifesto.txt` (hash de cada arquivo).
- [ ] `bash scripts/invest-release.sh` terminou com "RELEASE PREPARADO" (check, smoke, suítes de front, conferências de CSP/segredo/404/robots).
- [ ] `bash scripts/invest-release.sh --db` (testes de banco com `PG_ONLY=invest`) verde, em PostgreSQL local.
- [ ] Verificador independente aprovou a plataforma (Fase 6) e `auditor-dados` sem achado aberto de severidade alta.
- [ ] Matriz de larguras 320/768/1280, claro e escuro, sem rolagem horizontal, zero violações de CSP (saída do smoke).
- [ ] Pendências "antes do release" em `pendencias.md` resolvidas ou aceitas por escrito pelo Yuri: I-041, I-044, I-047, P3-01, P3-11, P3-12, I-048, I-049.

## B. Decisões e textos do Yuri/jurídico
- [ ] `termsUrl`, `privacyUrl`, versões, `supportEmail`, `contatoFundo` preenchidos em `apps/invest/js/config.js` (nenhum `[preencher]` visível ao usuário).
- [ ] Versões publicadas em `invest_legal_versions` (senão ninguém cai no aceite).
- [ ] E-mail de convite aprovado pelo jurídico (`email-convite.md`) e template de recuperação de senha definido.
- [ ] Remetente de e-mail verificado (SPF/DKIM) para os e-mails do Auth.

## C. Banco (só com OK do Yuri, em janela combinada)
- [ ] Backup/ponto de restauração do projeto Supabase registrado.
- [ ] Migrações Invest aplicadas **na ordem**: 20261211100000, 20261212100000, 20261213100000, 20261213110000.
- [ ] Conferência pós-aplicação: RPCs `invest_*` com grant só para `authenticated`; RLS ligado; `search_path` vazio nas definer.
- [ ] Auth: "Confirm email" LIGADO; senha mínima 10; Redirect URLs com `https://invest.lottusfinance.com.br/**`.
- [ ] I-041: p95 de `invest_painel` medido com volume real.

## D. Publicação do front (com OK do Yuri)
- [ ] Projeto Cloudflare Pages apontando para `apps/invest` (sem build); domínio `invest.lottusfinance.com.br`; CNAME `invest` criado pelo Yuri no DNS.
- [ ] Cabeçalhos conferidos no domínio real: `curl -sI https://invest.lottusfinance.com.br/` mostra CSP, HSTS, `X-Robots-Tag`, `Cache-Control: no-store` no HTML.
- [ ] `https://invest.lottusfinance.com.br/qualquer-coisa` mostra a 404; `/robots.txt` com `Disallow: /`.
- [ ] Console do navegador sem violação de CSP no fluxo convite, criar conta, entrar com MFA, painel, evolução, conta, sair.

## E. Depois de publicar
- [ ] Um convite real de teste (conta do Yuri) percorrido de ponta a ponta.
- [ ] V2-04: LCP medido no app publicado (I-020).
- [ ] `status.md`, `decisoes.md` e `progresso.md` atualizados com data e versão (`?v=`).
- [ ] Plano de reversão (`plano-de-reversao.md`) lido por quem opera o release.
