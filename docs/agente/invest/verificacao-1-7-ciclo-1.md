# Verificação Invest / 1.7 Sem acesso (+ correções I-030 da 1.6) · ciclo 1 · 09/12/2026

Versão e3bd8b8. Veredito: **Aprovada com ressalvas** (sem bloqueante nem alto; 1 médio, 5 baixos).

Evidência (verificador + sondas próprias): check.mjs 673 arquivos 0 erro; smoke sem problema; semacesso 238/238; conta 358/358; recuperar 427/427; entrar 319/319; criar 346/346; vincular 165/165; convite 174/174; JS 75,8 KB gzip. Testes antigos alterados (conta, convite, vincular) conferidos em git: legítimos, sem perda de cobertura. AC1 a AC10 passam; correções I-030 (modal 160 px, texto de servidor 5xx, fator órfão, inert) confirmadas por sonda.

Achados
- M1 (médio): a variante de `#/sem-acesso` em memória pode ficar velha (`vincular.js` não a limpa no sucesso; rota pública não passa por `limparEstado`). Corrigir na 1.8: `setSemAcesso(null)` no sucesso do vínculo e ao revalidar com `invest_me` ok.
- B1: AC7 impreciso ("token em storage"); token do convite fica em sessionStorage por RN17/P1. Spec ajustada.
- B2: regex do contato aceita `:`, `/`, `\`; excluir da classe.
- B3: contato também aparece nas telas de erro e "precisa de convite": aceito.
- B4: 500 na revalidação usa texto de conexão; usar texto de servidor.
- B5: `apps/invest/README.md` desatualizado (linha 4 e 18).
- B6: "Sair e entrar com outro e-mail" também mantém o aceite na aba: aceito.

Não testado: Supabase real, outros navegadores, leitor de tela, zoom real, mailto real, larguras 390–1920 por sonda própria, bfcache.

## Mapa de Vínculos (linhas)
| Origem | Elemento | Destino | Volta | Verificado |
| --- | --- | --- | --- | --- |
| `#/vincular` / `#/conta` (`invest_me` forbidden) | redireciona | `#/sem-acesso` (padrão ou e-mail diferente, e-mail mascarado só em memória) | Sim | 09/12/2026, 1.7 ciclo 1 |
| `#/sem-acesso` com sessão (F5/direto) | revalida | `invest_me`: ok → `#/painel`; forbidden → padrão/e-mail diferente; 401 → `#/entrar`; rede/500 → Tentar de novo | Sim | idem |
| `#/sem-acesso` sem sessão | "precisa de convite" | Voltar ao convite (só com token) / Entrar | Sim | idem |
| `#/sem-acesso` | Sair (padrão) | modal da 1.6 → limpeza total → `#/entrar` | Sim | idem |
| `#/sem-acesso` | Sair e entrar com outro e-mail | `signOut` local mantendo convite → `#/entrar` | Sim | idem |
| `#/sem-acesso` | Falar com o fundo | `mailto:` só se `contatoFundo` válido; senão texto neutro | n/a | idem |
| `#/sem-acesso` | Termos e Privacidade | `#/termos` / `#/privacidade` (1.8) | Sim | idem |
