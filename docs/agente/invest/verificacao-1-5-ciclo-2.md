# Verificação Invest / 1.5 Recuperar senha · ciclos 1 e 2 · 09/12/2026

Ciclo 1 (b6e6b64): aprovada com ressalvas (M1 session_not_found; M2 texto de 429 vs spec; M3 espaço no fim; recomendação de signOut global; texto de 500). Decisões do Maestro em `decisoes.md`; spec corrigida.
Ciclo 2 (5cbc96e): **Aprovada com ressalvas** (sem bloqueante nem alto). M1, signOut global e texto de 500 confirmados corrigidos por sonda independente (24 verificações de session_not_found; logout global com 204/500/queda/401; sem vazamento em console, URL, Referer, storage, DOM).
Suítes: check.mjs 663 arquivos 0 erro; smoke sem problema; recuperar 430/430; entrar 319/319; criar 346/346; vincular 164/164; convite 174/174; JS 65,8 KB gzip.

Achados novos
- A1 (baixo): "Tentar de novo" em `#/recuperar` não faz nada durante a trava de 3 s (sem feedback). Corrigir na 1.6 (aria-disabled + contador no botão ou ignorar a trava após falha de rede/500).
- A2 (info): se o `signOut` global falha, faz segundo pedido `scope=local` (tolerância; sem defeito).

Não testado: Auth real (mensagem real de session_not_found, e-mail, template, allow-list, expiração), efeito do logout global em outro dispositivo, MFA real, outros navegadores, aparelhos reais.

## Mapa de Vínculos (linhas finais da 1.5)
| Origem | Elemento | Destino | Volta | Verificado |
| --- | --- | --- | --- | --- |
| `#/entrar` | Esqueci minha senha | `#/recuperar` | Sim | 09/12/2026, 1.5 ciclo 2 |
| `#/recuperar` | Enviar (e-mail válido) | "Verifique seu e-mail" (idêntica p/ existente, inexistente, não confirmado); Reenviar 60 s/3 por hora; Usar outro e-mail; Voltar a entrar | Sim | idem |
| E-mail do Auth | Link (`redirectTo` origem/`#/nova-senha`, hash `type=recovery` simples ou duplo) | `#/nova-senha` (barra limpa; tokens só em memória) — depende da allow-list do painel | n/a | idem |
| `#/nova-senha` | sem tokens, erro no hash, F5, session_not_found, link reutilizado | "Link inválido ou vencido" → "Pedir novo link" `#/recuperar` / "Voltar a entrar" `#/entrar` | Sim | idem |
| `#/nova-senha` | Salvar (ok) | logout global + local → `#/entrar` com aviso (sem login automático) | n/a | idem |
| `#/nova-senha` | AAL2 | passo do código (`codigo.js`, Cancelar → `#/entrar`) | Sim | idem |
