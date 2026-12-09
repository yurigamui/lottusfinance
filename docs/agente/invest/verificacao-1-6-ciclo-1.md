# Verificação Invest / 1.6 Conta e sair · ciclo 1 · 09/12/2026

Versão 5d4ee7b. Veredito: **Aprovada com ressalvas** (sem bloqueante nem alto; 1 médio-baixo, 3 baixos).

Evidência (verificador + sondas próprias): check.mjs 669 arquivos 0 erro; smoke sem problema; conta 358/358; recuperar 427/427; entrar 319/319; criar 346/346; vincular 165/165; convite 174/174; JS 73,4 KB gzip. Comparação com HEAD~1: entrar 318→319, vincular 163→165, recuperar 428→427 (4 checks da trava de 3 s trocados por 2; intencional pelo A1 da 1.5), sem perda de cobertura. Sondas: logout global com falha mantém sessão e retry conclui; sair local faz logout antes da limpeza; storages só ficam reenvio/recuperar; modal (foco preso, Esc, inert); MFA (enroll, cancelar, unenroll, código errado, QR só SVG, chave fora de storage/URL); XSS neutro; AC2, AC8, AC9.

Achados
- M1 (médio-baixo): em 160 px o modal "Sair de todos os dispositivos" gera ~5 px de rolagem horizontal no overlay (nada cortado). Corrigir na 1.7 (`min-width:0`, `overflow-wrap:anywhere` no modal).
- B1: erro 5xx do logout global mostra texto de conexão; usar texto de servidor.
- B2: cancelar a inscrição com DELETE falhando deixa fator não verificado órfão sem aviso; guardar id em memória e limpar na próxima inscrição.
- B3: "Ir para o conteúdo" e rodapé fora do `#invest` não recebem `inert` com modal aberto (só afeta leitor de tela).

Decisões do construtor aceitas (desativar MFA pede código; cancelar faz unenroll; logout global falho mantém sessão; "Voltar" só `#/painel`).

Não testado: Supabase real (enroll/verify/unenroll, formato real do QR, logout global em outro dispositivo), TOTP e leitor de tela reais, Safari/Firefox, falha parcial no meio de `challengeAndVerify`, aal2 real.

## Mapa de Vínculos (linhas)
| Origem | Elemento | Destino | Volta | Verificado |
| --- | --- | --- | --- | --- |
| `#/painel` (em breve) | Conta | `#/conta` | Voltar → `#/painel` (ou rota privada anterior da lista branca) | 09/12/2026, 1.6 ciclo 1 |
| `#/conta` | Trocar senha | `resetPasswordForEmail` → link → `#/nova-senha` (1.5); contador compartilhado com a recuperação | Confirmação na tela | idem |
| `#/conta` | Sair (modal) | `signOut` local, limpeza, `#/entrar` | Voltar do navegador não reabre área privada | idem |
| `#/conta` | Sair de todos os dispositivos (modal) | `signOut` global, `#/entrar` com aviso; em falha mantém a sessão com "Tentar de novo" | Sim | idem |
| `#/conta` | Ativar / Desativar verificação em duas etapas | enroll TOTP → ativo; desativar exige código atual | Cancelar faz unenroll | idem |
| `#/conta` | `invest_me` forbidden / 401 | `#/sem-acesso` / `#/entrar` com aviso | Sim | idem |
| Outra aba | evento `storage` | `#/entrar` com aviso | Entrar | idem |
| `#/recuperar` | Tentar de novo (rede/500) | repete na hora (A1 corrigido); 429 mantém trava | Sim | idem |
