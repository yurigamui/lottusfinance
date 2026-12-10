# Seção: Invest / 1 Acesso e conta / 1.8 Termos e privacidade
09/12/2026 · micro-especificação (Maestro)

## Objetivo e papéis
Dar acesso público aos Termos de uso e à Política de Privacidade (rotas `#/termos` e `#/privacidade`) e, quando houver versão pendente de aceite para quem está logado, registrar o aceite antes do Painel (modo aceite, RN14). O texto jurídico NÃO é escrito por nós: vem de `config.termsUrl`/`privacyUrl` (hoje vazios) e das versões em `invest_legal_versions` (hoje nenhuma publicada). Nenhum texto jurídico é inventado.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Rodapé/links (1.1, 1.2, 1.3, 1.7) | `#/termos`, `#/privacidade` | Sempre |
| 1.4: `pending_legal` não vazio e sem aceite compatível na aba | `#/termos` em modo aceite (estado `estado.js` com pendentes e destino) | Sessão |
| Modo aceite "Aceitar e continuar" | `invest_accept_terms(terms, privacy)` e depois destino (`#/painel` ou rota pedida da lista branca) | Marcado |
| Modo aceite "Sair" | modal da 1.6, saída com limpeza, `#/entrar` | Sessão |
| Modo informativo "Voltar" | rota de origem (lista branca) ou `#/entrar` | Sempre |
| Link "Ver Política de Privacidade" / "Ver Termos de uso" | a outra rota | Sempre |

## Comportamento
1. **Modo informativo** (sem estado de aceite): mostra o título (`h1` "Termos de uso" / "Política de Privacidade"), a versão se `config` tiver versão que não seja `[preencher]`, e o acesso ao texto: se `termsUrl`/`privacyUrl` for `https://` válido, botão "Ler o texto completo" abre em nova aba com `rel="noopener noreferrer"`; se vazio, texto neutro "Este texto ainda não foi publicado. Ele ficará disponível aqui antes do lançamento." Nunca mostra `[preencher]`. Sem conteúdo jurídico embutido.
2. **Modo aceite** (estado `getTermos()` com pendentes e sessão válida): lista cada documento pendente (tipo e versão vinda do servidor, `textContent`), com o link ao texto (mesma regra). Caixa "Li e aceito os Termos de uso e a Política de Privacidade (versões <versões>)." Se algum texto pendente não tiver URL publicada, o aceite fica desabilitado com a explicação "O texto ainda não está disponível. Tente novamente mais tarde." e "Sair" continua ativo (nunca se aceita o que não se pode ler).
3. Aceitar: `invest_accept_terms` conforme o contrato da migração (ler `supabase/migrations/20261211100000_invest_acesso_convite_termos.sql` e `api.acceptTerms`); idempotente; sucesso limpa o aceite da aba e o estado e vai ao destino; `version_unavailable` → mensagem "A versão dos textos mudou. Releia e aceite de novo." e recarrega os pendentes via `invest_legal_pending` (1 chamada); rede/500 → erro com "Tentar de novo" (1 chamada por clique, texto de servidor para 5xx).
4. Sem sessão em modo aceite (F5 perdeu o estado ou sessão expirou): `#/termos` cai no modo informativo; com sessão válida e sem estado, 1 chamada a `invest_legal_pending`: se houver pendente, mostra o modo aceite; se não, informativo.
5. Fecha o M1 da 1.4: o laço `#/termos` ↔ `#/vincular` deixa de existir (modo aceite tem "Sair" e vínculo é feito antes). Também limpar a variante `semAcesso` no sucesso do vínculo e na revalidação com `invest_me` ok (I-031 M1).
6. Correções acumuladas da 1.7 (I-031): regex do contato sem `:/\`; texto de servidor no 500 da revalidação de `#/sem-acesso`; README de `apps/invest` atualizado (linhas 4 e 18).
7. Segurança: o texto é sempre `textContent`; link externo só `https:`; nada de iframe/embed; sem log; `Referer` nulo (`rel noopener noreferrer`).

## Estados
Informativo: com texto publicado / sem texto publicado. Aceite: pronto · aceite desabilitado por texto indisponível · enviando · erro de rede/500 · versão mudou · sucesso (redireciona) · sem sessão (informativo).

## Layout, desempenho
Cartão centralizado, `h1` com foco, 320–2560 e 160 px sem corte, alvos ≥ 44 px, `role=alert` nos erros. 1 RPC no máximo (`invest_legal_pending`) mais 1 de aceite. JS ≤ 200 KB gzip.

## Critérios de aceite
AC1. `#/termos` e `#/privacidade` públicas: com URL `https://` válida mostram "Ler o texto completo" (nova aba, `rel` seguro); sem URL, texto neutro; `[preencher]` nunca visível; URL inválida (`javascript:`, `http:`) é ignorada.
AC2. Modo aceite pelo estado da 1.4: lista pendentes, caixa de aceite, botão só habilitado marcada e com todos os textos disponíveis; sem texto, explicação e só "Sair".
AC3. "Aceitar e continuar": 1 `invest_accept_terms`; sucesso limpa o aceite da aba e o estado e vai ao destino da lista branca; `version_unavailable` recarrega pendentes (1 `invest_legal_pending`); rede/500 com "Tentar de novo".
AC4. F5 em modo aceite com sessão: 1 `invest_legal_pending`; pendente → aceite; vazio → informativo; sem sessão → informativo.
AC5. "Sair" do modo aceite abre o modal da 1.6, limpa tudo e vai a `#/entrar`; não há laço com `#/vincular`.
AC6. Todos os links (rodapé, entre as duas rotas, Voltar) levam ao destino previsto, sem beco sem saída.
AC7. Dado do servidor só com `textContent`; sem nome, e-mail, token ou aceite em console, URL, título ou `Referer`; storage sem dado novo.
AC8. Sem corte de 320 a 2560 e 160 px, só teclado, `h1` com foco, contraste AA claro e escuro, alvos ≥ 44 px, movimento reduzido.
AC9. Correções I-031: variante `semAcesso` limpa no sucesso do vínculo e na revalidação ok; regex do contato rejeita `:/\`; 500 na revalidação usa texto de servidor; README atualizado.
AC10. `check.mjs` limpo; CSP sem violação; regressão 1.1 a 1.7 verde; nada fora de `apps/invest` e `scripts/invest-local` alterado; sem `console.*`/`innerHTML`/`eval`.
