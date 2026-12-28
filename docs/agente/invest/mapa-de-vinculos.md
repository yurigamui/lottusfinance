# Mapa de Vínculos: Lottus Invest · Partes 1 (Acesso e conta) e 2 (Painel) FECHADAS em 10/12 e 12/12/2026

Fase 5 (verificador): 15 rotas em 4 estados (anônimo, anônimo com convite, logado, logado com termos pendentes) e 64 links internos percorridos; todos chegam a rota conhecida, nenhum link aponta para rota inexistente e nenhuma tela ficou sem saída. Histórico por seção em `verificacao-1-*-ciclo-*.md`.

## Rotas
| Rota | Acesso | Seção | Estado |
| --- | --- | --- | --- |
| `#/convite/<token>` → `#/convite` | Pública | 1.1 | Construída |
| `#/criar` | Pública (só com convite na aba) | 1.2 | Construída |
| `#/entrar` (raiz `#/`) | Pública | 1.3 | Construída |
| `#/vincular` | Privada (tela de passagem) | 1.4 | Construída |
| `#/recuperar`, `#/nova-senha` | Públicas | 1.5 | Construídas |
| `#/conta` | Privada | 1.6 | Construída |
| `#/sem-acesso` | Pública (variantes com e sem sessão) | 1.7 | Construída |
| `#/termos`, `#/privacidade` | Públicas (aceite com sessão) | 1.8 | Construídas |
| `#/painel` | Privada | Parte 2 | Painel real dentro da casca (sidenav Painel/Conta; topbar com seletor de fundo e menu do avatar Conta/Sair; rodapé Termos e Privacidade). Guarda: sem sessão → `#/entrar` (volta depois do login); sem vínculo → `#/sem-acesso`; termos pendentes → `#/termos`; aal1 com fator → passo do código; 401 → `#/entrar` com aviso |

## Vínculos (origem → destino)
| Seção de origem | Elemento | Destino | Existe volta? |
| --- | --- | --- | --- |
| Link do e-mail do convite | `#/convite/<token>` | 1.1 (barra vira `#/convite`; token só em `sessionStorage` da aba) | Voltar do navegador sem token no histórico |
| 1.1 sucesso | Criar conta / Já tenho conta | `#/criar` / `#/entrar` | Voltar ao convite (cache) / Sim |
| 1.1 indisponível | Entrar / Pedir novo convite / Tentar de novo | `#/entrar` / `#/sem-acesso` ("precisa de convite") / repete `invest_invite_get` | Sim |
| 1.2 `#/criar` | Criar conta | `signUp` → "Verifique seu e-mail" (reenvio 60 s, 3 por hora) | Entrar / Voltar ao convite |
| 1.2 sem convite ou indisponível | "Precisa de convite" | `#/entrar` | Sim |
| E-mail de confirmação | link (`emailRedirectTo` = `#/entrar`) | `#/entrar` com "E-mail confirmado" (hash do Auth nunca cria sessão) | n/a |
| 1.3 `#/entrar` | Entrar | `signInWithPassword` → `#/vincular` (ou passo MFA `codigo.js` → `#/vincular`) | Sim |
| 1.3 `#/entrar` | Esqueci minha senha / Criar conta (com convite) / Termos | `#/recuperar` / `#/criar` / `#/termos` | Sim |
| 1.3 | Reenviar e-mail | `auth.resend` (contador `lottus.invest.reenvio`) | Permanece |
| 1.4 `#/vincular` sem sessão | guarda | `#/entrar` (aviso só se havia sessão) | Sim |
| 1.4 ok sem pendência | Ir para o painel / Continuar (auto 3 s) | rota pedida da lista branca ou `#/painel` | Conta → Sair |
| 1.4 aceite com erro | mesma tela, aviso, sem auto | aceite fica na aba | Sim |
| 1.4 `pending_legal` sem aceite compatível | redireciona | `#/termos` em modo aceite (com "Sair"; sem laço com `#/vincular`) | Sim |
| 1.4 `forbidden` de `invest_me` | redireciona | `#/sem-acesso` (padrão ou e-mail diferente) | Sim |
| 1.4 claim `forbidden`, 401, `email_not_confirmed` | `signOut` local | `#/entrar` (aviso / "Confirme seu e-mail") | Sim |
| 1.4 rede ou 500 | Tentar de novo | repete a etapa que falhou | Sim |
| 1.5 `#/recuperar` | Enviar | "Verifique seu e-mail" (resposta idêntica; reenvio 60 s/3 por hora); Usar outro e-mail; Voltar a entrar | Sim |
| E-mail de recuperação | link (hash `type=recovery`) | `#/nova-senha` (tokens só em memória; barra limpa) | n/a |
| 1.5 `#/nova-senha` | Salvar | logout global + local → `#/entrar` com aviso (sem login automático) | n/a |
| 1.5 `#/nova-senha` inválido/vencido/F5/AAL2 | Pedir novo link / Voltar a entrar / passo do código | `#/recuperar` / `#/entrar` / `codigo.js` (Cancelar → `#/entrar`) | Sim |
| Painel (em breve) | Conta | `#/conta` | Voltar → `#/painel` |
| 1.6 `#/conta` | Trocar senha | `resetPasswordForEmail` → link → `#/nova-senha` | Confirmação na tela |
| 1.6 `#/conta` | Sair / Sair de todos os dispositivos (modais) | `#/entrar` (limpeza total; global com falha mantém a sessão) | Voltar do navegador não reabre área privada |
| 1.6 `#/conta` | Ativar / Desativar verificação em duas etapas | enroll TOTP / código atual e remoção | Cancelar faz `unenroll` |
| 1.6 `#/conta` | `invest_me` `forbidden` / 401 | `#/sem-acesso` / `#/entrar` com aviso | Sim |
| Outra aba (evento `storage`) | logout | `#/entrar` com aviso de sessão | Entrar |
| 1.7 `#/sem-acesso` com sessão (F5/direto) | revalida | `invest_me`: ok → `#/painel`; forbidden → padrão; 401 → `#/entrar`; rede/500 → Tentar de novo | Sim |
| 1.7 `#/sem-acesso` sem sessão | "precisa de convite" | Voltar ao convite (com token) / Entrar | Sim |
| 1.7 `#/sem-acesso` | Sair (padrão) / Sair e entrar com outro e-mail / Falar com o fundo | modal → limpeza → `#/entrar` / `signOut` local mantendo convite → `#/entrar` / `mailto:` só se `contatoFundo` válido | Sim |
| 1.8 rodapés (1.1 a 1.7) | Termos / Privacidade | `#/termos` / `#/privacidade` | Voltar à origem (lista branca) |
| 1.8 modo aceite | Aceitar e continuar / Sair | destino da lista branca ou `#/painel` / modal → `#/entrar` | `version_unavailable` recarrega |
| 1.8 `#/termos` ↔ `#/privacidade` | Ver a outra | a outra rota | Voltar (origem mantida) |

## Lacunas conhecidas
- N2: o aceite de termos é etapa do fluxo de vínculo, não guarda de rota; com termos pendentes, digitar `#/painel` ou `#/conta` entra sem aceitar. A Parte 2 precisa de guarda no roteador e no servidor (I-035).
- N4: a variante "e-mail diferente" de `#/sem-acesso` vira "padrão" depois do F5 (comportamento deliberado: o convite em cache se perde).
- Rotas da Parte 2 em diante: `#/painel` é "em breve".

## Parte 2 (12/12/2026)
- N2 RESOLVIDA: termos pendentes em `#/painel` ou `#/conta` (URL direta) vão a `#/termos` sem casca e sem dado (verificado nas 80 combinações rota x estado).
- Estados do painel: `mfa_required` no meio da sessão → código → volta ao painel; `terms_pending` → `#/termos`; `terms_unavailable` → erro na casca com um "Tentar de novo"; `forbidden` com fundo guardado → tenta sem filtro e só então `#/sem-acesso`; 401 → `#/entrar`; erro por bloco sem derrubar a página.
- `#/sair` não é rota (cai em "Página não encontrada"); Sair é botão com modal. Voltar depois de sair fica em `#/entrar`.
- "Página não encontrada" logado oferece só "Entrar" (V2-06, baixo).
- Código morto: `views/em-breve.js` ainda importado e sem rota (I-036 N6).

## Parte 3 (23/12/2026): Evolução
- `#/painel` (Resumo) -> link "Ver evolução" -> `#/evolucao` (fundo escolhido segue pelo estado compartilhado). Sidenav: Painel, Evolução, Conta; marca -> `#/painel`.
- `#/evolucao` -> `invest_evolucao(p_funder, p_period, p_series)` (aal2 + termos): `forbidden` com série guardada tenta sem série; com fundo guardado tenta sem filtro; depois `#/sem-acesso`. `terms_pending` -> `#/termos` (destino `#/evolucao`). `mfa_required` -> código -> `#/evolucao`. 401 -> `#/entrar` com retorno. Rota desligada (E-T01 nulo) -> `#/painel`.
- Estado só em memória: `estado.evoFiltro` (período, série), apagado em `limparEstado`. Fundo = `fundoSelecionado` do Painel.

## Páginas estáticas legais (28/12/2026)
- `/termos` (termos.html) e `/privacidade` (privacidade.html): públicas, sem sessão, `noindex`. Cada uma tem "Voltar ao Lottus Invest" (`/`) e link para a outra. Entradas: link das telas `#/termos`/`#/privacidade` e do rodapé (nova aba, `rel="noopener noreferrer"`). Dados: `config.js` (`termsUrl`, `privacyUrl`, versões `2026-12-28`) e `invest_legal_versions`. Gerador: `scripts/invest-legal-build.mjs`.
