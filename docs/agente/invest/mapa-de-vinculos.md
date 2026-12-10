# Mapa de Vínculos: Lottus Invest
| Seção de origem | Elemento | Destino | Existe volta? | Verificado em |
| --- | --- | --- | --- | --- |
| Link do e-mail | `#/convite/<token>` | 1.1 (barra vira `#/convite`) | Voltar do navegador (sem token no histórico) | 09/12/2026, 1.1 ciclo 1 |
| 1.1 sucesso | Criar conta | `#/criar` (1.2) | "Voltar ao convite" (cache) e Voltar | 09/12/2026, 1.2 ciclo 1 |
| 1.1 sucesso | Já tenho conta | `#/entrar` (1.3, "em breve") | idem | 09/12/2026, 1.1 ciclo 1 |
| 1.1 indisponível | Entrar | `#/entrar` (1.3, "em breve") | Sim, circular (B4) | 09/12/2026, 1.1 ciclo 1 |
| 1.1 indisponível | Pedir novo convite | `#/sem-acesso` (1.7, "em breve") | Sim | 09/12/2026, 1.1 ciclo 1 |
| 1.1 (rodapé) | Termos e Privacidade | `#/termos` (1.8, "em breve") | Sim | 09/12/2026, 1.1 ciclo 1 |
| 1.1 erro | Tentar de novo | Repete `invest_invite_get` | Permanece | 09/12/2026, 1.1 ciclo 1 |
| URL | `#/recuperar`, `#/nova-senha`, `#/privacidade` | "Em breve" com saída | Sim | 09/12/2026, 1.1 ciclo 1 |
| URL | `#/conta` sem sessão | `#/entrar` | Sim | 09/12/2026, 1.1 ciclo 1 |
| URL | rota desconhecida | "Página não encontrada" com saída | Sim | 09/12/2026, 1.1 ciclo 1 |
| Link do e-mail do Auth | `#access_token…&type=signup`, `#error_code=…`, `type=recovery` | `#/entrar` com aviso (confirmado ou link vencido) uma vez, ou marca `recuperacao` para a 1.5 (hash apagado, sem sessão) | Voltar não traz o hash | 09/12/2026, 1.2 ciclo 1 |
| 1.2 formulário | Criar conta (válido) | `signUp` → "Verifique seu e-mail" (mesma tela para e-mail novo e já cadastrado) | Voltar → `#/criar` (formulário vazio) | 09/12/2026, 1.2 ciclo 1 |
| 1.2 formulário | Já tenho conta | `#/entrar` | Sim | 09/12/2026, 1.2 ciclo 1 |
| 1.2 formulário | Voltar ao convite | `#/convite` | Sim (cache) | 09/12/2026, 1.2 ciclo 1 |
| 1.2 aceite | Termos de uso / Política de Privacidade | `#/termos`, `#/privacidade` (em breve) | Voltar (perde a senha digitada, L2) | 09/12/2026, 1.2 ciclo 1 |
| URL | `#/criar` sem token ou convite indisponível | "Precisa de convite" → `#/entrar` | Sim | 09/12/2026, 1.2 ciclo 1 |
| 1.2 "Verifique seu e-mail" | Reenviar e-mail | `auth.resend` (60 s, 3 por hora) | Permanece | 09/12/2026, 1.2 ciclo 1 |
| 1.2 "Verifique seu e-mail" | Entrar / Voltar ao convite | `#/entrar` / `#/convite` | Sim | 09/12/2026, 1.2 ciclo 1 |

Rotas "em breve" são pendências das seções 1.2 a 1.8 (Parte 1 só fecha quando todas existirem).
| `#/entrar` (raiz `#/`) | Entrar | `auth.signInWithPassword` → `#/vincular` (1.4) ou MFA (`views/codigo.js`) → `#/vincular` | Sim | 09/12/2026, 1.3 ciclo 1 |
| `#/entrar` | Esqueci minha senha / Termos e Privacidade | `#/recuperar` (1.5) / `#/termos` (1.8), em breve | Sim | 09/12/2026, 1.3 ciclo 1 |
| `#/entrar` | Criar conta | `#/criar` só com token na aba | Sim | 09/12/2026, 1.3 ciclo 1 |
| `#/entrar` | Reenviar e-mail | `lib/reenvio.js` → `auth.resend` (contador `lottus.invest.reenvio`) | Permanece | 09/12/2026, 1.3 ciclo 1 |
| `#/entrar` ou MFA (sessão válida) | Fim do login | `#/vincular` (replace; Voltar não volta ao login) | n/a | 09/12/2026, 1.4 ciclo 1 |
| `#/vincular` sem sessão | Guarda | `#/entrar` (aviso só se havia sessão) | Sim | idem |
| `#/vincular` ok sem pendência | "Ir para o painel" / auto 3 s | rota pedida (lista branca) ou `#/painel` (em breve) | Sim (Sair) | idem |
| `#/vincular` aceite com erro | mesma tela, aviso, sem auto | aceite fica na aba | Sim | idem |
| `#/vincular` `pending_legal` sem aceite | redireciona | `#/termos` (1.8). PROVISÓRIO: laço sem Sair (M1) | Parcial | idem |
| `#/vincular` `forbidden` de me | redireciona | `#/sem-acesso` (padrão ou e-mail diferente; 1.7) | Sim | idem |
| `#/vincular` claim `forbidden`, me 401, `email_not_confirmed` | signOut local | `#/entrar` (aviso / "Confirme seu e-mail") | Sim | idem |
| `#/vincular` rede ou 500 | "Tentar de novo" | repete a etapa que falhou | Sim | idem |
| `#/vincular` | Sair | signOut local e `#/entrar`; limpa estado em memória | Sim | idem |
| 1.5 Recuperar senha | ver `verificacao-1-5-ciclo-2.md` (linhas finais) | | | 09/12/2026, 1.5 ciclo 2 |
| `#/painel` (em breve) | Conta | `#/conta` (Voltar → `#/painel`); Trocar senha → `#/nova-senha`; Sair / Sair de todos os dispositivos → `#/entrar`; MFA ativar/desativar | Sim | 09/12/2026, 1.6 ciclo 1 (detalhe em `verificacao-1-6-ciclo-1.md`) |
| `#/vincular` / `#/conta` (forbidden) | redireciona | `#/sem-acesso` (variantes); revalida por `invest_me` em F5; Sair / Sair e entrar com outro e-mail / Falar com o fundo / Termos | Sim | 09/12/2026, 1.7 ciclo 1 (detalhe em `verificacao-1-7-ciclo-1.md`) |
| 1.1 a 1.7 (rodapés) | Termos / Privacidade | `#/termos`, `#/privacidade`; modo aceite vindo da 1.4 com Sair; aceite → destino ou `#/painel` | Sim | 10/12/2026, 1.8 ciclo 1 (detalhe em `verificacao-1-8-ciclo-1.md`) |
