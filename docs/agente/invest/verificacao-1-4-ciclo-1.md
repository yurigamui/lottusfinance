# Verificação Invest / 1.4 Vincular · ciclo 1 · 09/12/2026

Versão b756c46. Veredito: **Aprovada com ressalvas** (sem bloqueante nem alto; 1 médio, 3 baixos).

Evidência (verificador, contexto limpo, mais sonda própria fora do repo): check.mjs 657 arquivos 0 erro; smoke invest sem problema; vincular 164/164; regressão entrar 319/319, criar 346/346, convite 174/174; JS 58,3 KB gzip. AC1 a AC13 passam. Front conferido contra o SQL (erros `forbidden`, `email_not_confirmed`, `invite_unavailable`, `version_unavailable`; formatos de retorno; grants só `authenticated`).

Achados
- M1 (médio): laço provisório `#/termos` ↔ `#/vincular` sem "Sair" quando `pending_legal` não vazio e sem aceite. Não ocorre hoje (nenhuma versão publicada). **Bloqueio da 1.8**: ela precisa ter aceite e "Sair".
- B1: com rota pedida `#/conta`, o botão "Ir para o painel" leva a `#/conta`; trocar rótulo por "Continuar".
- B2: aviso "Multiple GoTrueClient instances" no console (dois clientes por desenho); sem dado pessoal. Documentado como esperado.
- B3: F5 em `#/sem-acesso` perde a variante; a 1.7 trata.

Decisões do construtor aceitas: sem aviso de sessão para quem nunca entrou; "Conta vinculada." não avança sozinha se o aceite falhar; 401/JWT em `invest_me` vai a `#/entrar`.

Não testado: banco real (RPCs só simuladas), p95, outros navegadores/aparelhos, leitor de tela, corrida real entre abas, vínculo por e-mail contra convites reais, múltiplos fundos, conteúdo jurídico.

## Mapa de Vínculos (linhas)
Ver `mapa-de-vinculos.md` (linhas 1.4 acrescentadas).
