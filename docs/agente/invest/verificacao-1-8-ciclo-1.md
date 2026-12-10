# Verificação Invest / 1.8 Termos e privacidade (+ I-031 da 1.7) · ciclo 1 · 10/12/2026

Versão bca690f. Veredito: **Aprovada com ressalvas** (sem bloqueante nem alto; 2 médios, 3 baixos).

Evidência (verificador + sondas): check.mjs 677 arquivos 0 erro; smoke sem problema; termos 358/358; semacesso 238/238; conta 358/358; recuperar 427/427; entrar 319/319; criar 346/346; vincular 165/165; convite 174/174. Testes antigos alterados conferidos em git: legítimos. URL jurídica: rejeita javascript:, data:, http:, userinfo, relativa, //host, ftp, blob, mailto, >2048, "preencher". Sem laço termos↔vincular.

Achados
- M-1: F5 em `#/termos` pula a checagem de MFA (rota pública; sem `acesso()`): sessão aal1 com fator verificado entra em modo aceite e grava aceite. Hoje inalcançável (nenhuma versão publicada). Corrigir no front (acesso() antes); defesa no servidor = I-024.
- M-2: botão "Aceitar e continuar" desabilitado parece habilitado (sem estilo `.btn:disabled`).
- B-3: versão do outro tipo vem de `config.js` (I-032): sem risco de aceitar versão errada (servidor valida); risco de disponibilidade se a versão do config estiver `[preencher]` ou defasada. Publicar `config.js` e `invest_legal_versions` juntos.
- B-4: `urlHttps` normaliza `https:///x` para host de rótulo único.
- B-5: AC11 do recuperar passa por coincidência (`a.btn` count 1).

Não testado: banco real, CSP ao vivo (só a suíte), 10 larguras/contraste/teclado independentes, leitor de tela, Safari/Firefox, texto jurídico real, ciclo publicar-aceitar em banco, duas abas.

## Mapa de Vínculos (linhas)
| Origem | Elemento | Destino | Volta | Verificado |
| --- | --- | --- | --- | --- |
| 1.1, 1.2, 1.3, 1.5, 1.6, 1.7 | Termos / Privacidade | `#/termos` ou `#/privacidade` (informativo) | Voltar à origem (lista branca), senão `#/entrar` | 10/12/2026, 1.8 ciclo 1 |
| 1.4 vincular com `pending_legal` | redireciona | `#/termos` modo aceite | Sair (modal 1.6); sem laço com `#/vincular` | idem |
| `#/termos` aceite | Aceitar e continuar | destino da lista branca ou `#/painel` | n/a; `version_unavailable` recarrega | idem |
| `#/termos` ↔ `#/privacidade` | Ver outra | a outra rota | Voltar (origem mantida; aceite preservado) | idem |
| `#/termos` F5 | `invest_legal_pending` | aceite ou informativo | Sair / Voltar | idem (M-1) |
| 1.7 sem-acesso | revalidação/vínculo ok | limpa `semAcesso` (I-031) | n/a | idem |
