# Verificação Invest / 1.3 Entrar · ciclo 1 · 09/12/2026

Versão a659f78. Veredito: **Aprovada com ressalvas** (sem bloqueante nem alto; 2 baixos, 3 informativos).

Evidência (verificador, contexto limpo): check.mjs 653 arquivos 0 erro; entrar 320/320; criar 346/346 (regressão 1.1/1.2); convite 174/174; smoke invest 7 larguras sem problema; JS 53,7 KB gzip. AC1 a AC16 OK. M1, L1, L3, L4 da 1.2 confirmados corrigidos.

Achados
- L-A (baixo): após F5 em `#/entrar` com convite na aba, e-mail do convite não vem preenchido (peekConvite só lê memória). Decisão do Maestro: aceito; a 1.4 (que chama RPC) passa a tratar.
- L-B (baixo): após F5 com token já inválido, "Criar conta" aparece; a 1.2 mostra "indisponível" ao clicar (sem beco sem saída). Aceito.
- I-1: `mfaNivel()` null se leitura do AAL falhar (falha aberta no front); a barreira real é aal2 nas RPCs (I-024).
- I-2: contador de 3 falhas zera ao recarregar (UX apenas, declarado na spec).
- I-3: L2, L5–L8 da 1.2 seguem abertos.

Não testado: Auth real (hash, invalid_credentials idêntico, rate limit, Confirm email, redirect, e-mail real), MFA TOTP real, leitor de tela real, outros navegadores/aparelhos, LCP/INP em 4G, renovação longa de token.

## Mapa de Vínculos (linhas)
| Origem | Elemento | Destino | Volta | Verificado |
| --- | --- | --- | --- | --- |
| `#/entrar` (raiz `#/`) | Entrar | `auth.signInWithPassword` → `#/vincular` (1.4) ou `views/codigo.js` (MFA) → `#/vincular` | Sim | 09/12/2026, 1.3 ciclo 1 |
| `#/entrar` | Esqueci minha senha | `#/recuperar` (1.5, em breve) | Sim | idem |
| `#/entrar` | Criar conta | `#/criar` (1.2), só com token na aba | Sim | idem |
| `#/entrar` | Termos e Privacidade | `#/termos` (1.8, em breve) | Sim | idem |
| `#/entrar` | Reenviar e-mail | `lib/reenvio.js` → `auth.resend`; contador `lottus.invest.reenvio` | Permanece | idem |
