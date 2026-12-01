# Relatório de Verificação: fechamento da Parte 1 (Conta e identidade) do Lottus Sign

Commit verificado: 0be2e12. Verificador com contexto limpo (não li notas de construção). Bancos locais isolados `sign_verif11`, `sign_verif11_antes`, `sign_verif11_jor` (jornada e volume), `sign_verif11_n2*` (reversão), Postgres 127.0.0.1:54350. Nada em produção, nenhuma migração aplicada fora do local, nenhum código editado. A árvore ficou limpa (nenhuma `evidencias-*` regravada).

## Veredito: Parte 1 PODE FECHAR COM RESSALVAS (Aprovada com ressalvas)
Nenhum achado bloqueante. Há 1 achado ALTO CONDICIONAL (F1, Admin sem saída) que só se manifesta depois de aplicar a migração 20261130140000 em produção com `require_mfa=false`. Como a migração segue não aplicada e PD-11 já a condiciona, tratei como "condição de aplicação", não como reprovação do front do Sign. Se o Maestro preferir a regra literal do manual (alto reprova), o veredito passa a Reprovada só pelo F1, com correção pequena. A correção deve vir antes da Fase 7.

## (A) Pacote do ciclo 3 da 1.6
| Item | Resultado | Evidência |
| --- | --- | --- |
| N1 Admin traduz `aal2_required` | Texto traduzido e botão existem (core.js ERRORS, app.js ramo `data-relogin`), `t-admin-aal` 10/10. **Mas o remédio não funciona: ver F1** | leitura de `apps/admin/js/app.js:343-344` e `:609` |
| N2 ordem de reversão | Cabeçalhos corretos; a recusa funciona sob `ON_ERROR_STOP`. **Falha no psql padrão: ver F2** | prova própria em `sign_verif11_n2` |
| N3 texto da área de transferência | Texto agora só promete "tentamos limpar" (ativar, cancelar, sair da tela); código chama `limpaClip` ao sair da rota. OK | `seguranca.js`, captura 13-mfa-qr |
| B1 revoke de `_email_funder` | OK. anon f, authenticated f, service_role t (antes: authenticated t). Chamadores `_send_email`/`_call_function` são SECURITY DEFINER, não quebram. Única `_*` aberta a authenticated: as 6 funções puras da lista fechada (PD-9) | `has_function_privilege` nos dois bancos |
| B2 insertText de código | OK: `maxlength` 14 em `campoCodigo` com filtro a 6 dígitos; `t-seg` verifica "123 456" e 13 dígitos por insertText; o campo `#vf-codigo` (1.5) já tinha maxlength 12 | `t-seg` 280/280 |
| B3 capturas | OK: `aviso-signup` e modal em 2560 existem no teste; capturas da jornada abertas por mim | t-seg |

## (B) Suítes (tudo rodado por mim, com `SIGN_DB=sign_verif11` e `SIGN_DB_ANTES` exportados)
| Teste | Resultado |
| --- | --- |
| `node scripts/check.mjs` | 404 arquivos, 0 erro, 0 aviso |
| `node scripts/smoke.mjs sign` (todos os apps, 7 larguras) | "nenhum problema" |
| t-admin-aal / t-seg / t-seg-db | 10 / 280 / 110, todos passam |
| t-ciclo2-12-db / t-ciclo2-13-db | 102 / 103 |
| t-perfil-db / t-onb-db / t-verif-db | 141 / 108 / 205 |
| t-texto / t-senha / t-layout / t-ac / t-comp / t-corr | 837 / 278 / 99 / 95 / 63 / 45 |
| t-perfil / t-onb / t-verif / t-regr-pv / t-regressao | 247 / 496 / 321 / 5 / 36 capturas |
| t-shell, 10 execuções seguidas | 10 de 10 verdes (190 de 190 cada) |
Não rodei a comparação pixel a pixel contra o commit anterior (`cmp-capturas.py`).

## Jornada ponta a ponta (navegador Chromium contra Supabase falso com repasse ao Postgres local; capturas abertas)
Visitante novo: Entrar, Criar conta (erros de senha/nome), "Confirme seu e-mail" (Reenviar com contagem, Usar outro e-mail, Entrar) → conta confirmada → login cai no Onboarding 1 (erros de nome e CPF por campo) → 2 (código por e-mail, errado dá mensagem, certo verifica; o código completo de 6 dígitos envia sozinho) → 3 → Concluir → Documentos (tela "em construção" com saída "Ir para Conta") → Perfil → Verificação → Segurança → ativar MFA (QR, segredo, código) → Sair (storage limpo, Voltar do navegador cai em Entrar com "Sua sessão terminou") → Entrar com senha, etapa do código (errado = mensagem; certo entra na rota de origem; onboarding não reaparece) → Esqueci a senha → tela neutra → link de recuperação de conta com MFA pede o código → Nova senha → salvar leva ao destino normal. Sem erro de JS no console e sem requisição externa. Rolagem horizontal ou corte: nenhum nas 6 larguras (320/375/768/1280/1920/2560) em claro e escuro, em todas as telas capturadas (23 telas, mais de 200 imagens, dentro de `scratchpad/shots`, fora do repositório). Link de recuperação já usado: coberto por `t-senha` (no meu fake com `recReuse` ele cai na etapa do código; artefato do fake).
Papel Equipe (gestão de raízes ICP no Admin): NÃO testado em navegador (ver "não testado").

## Volume realista (1.009 perfis, 30% com MFA, 1.000 chamadas por RPC como `authenticated`, aal2 para quem tem fator)
| RPC | média ms | p95 ms | máx ms |
| --- | --- | --- | --- |
| sign_me | 0,16 | 0,24 | 3,61 |
| sign_env_list | 0,17 | 0,26 | 0,74 |
| sign_profile_save | 0,38 | 0,55 | 1,25 |
| sign_onboarding_done | 0,37 | 0,56 | 0,77 |
| sign_plan_state | 1,27 | 1,91 | 4,71 |
`sign_me` p95 igual com e sem MFA (0,24). Meta do manual: p95 até 300 ms. Ressalva: o banco local tem stubs (`auth.mfa_factors` sem índice, outras plataformas vazias); medição no servidor, sem rede. Erros dentro das RPCs foram engolidos para cronometrar (profile_save pode ter recusado alguns nomes/CPF). Produção não medida.
Auditoria de leitura nos bancos locais: 0 CPF duplicado em `profiles`, 0 `sign_accounts` órfão; 1 `sign_identity` sem perfil e 1 perfil sem CPF são os usuários semeados (U7, U3) de propósito. `sign_accounts.name` ainda é gravado na criação (cópia; F5), `doc` não é mais gravado.

## Achados
### ALTO (condicional)
- **F1. Admin: "Entrar de novo" não resolve o `aal2_required` (beco sem saída).** O texto manda "digitar o código de 6 números" e o botão faz `signOut()`, mas `afterPassword` (app.js:344) só pede o código quando `me.require_mfa` é verdadeiro. O erro só ocorre exatamente quando `require_mfa` é falso e o staff tem fator verificado; então o novo login volta a aal1 e a Mensageria falha de novo, sem caminho para o aal2. Reproduzir: ler app.js:343-344 e 606-615 (não executei o Admin em navegador). Correção: Admin passa a pedir o código quando houver fator verificado (não só `require_mfa`), ou `sign_messaging_*`/`sign_root_*` saem do portão e usam `is_staff()`; ou, no mínimo, mudar o texto para não prometer algo que não existe. Antes disso, consultar `require_mfa` em produção (T-08/PD-11). Gate: antes de aplicar a 20261130140000.
### MÉDIO
- **F2. A recusa da reversão da 130000 não é atômica.** Em `psql` sem `ON_ERROR_STOP` (padrão), o `raise exception` do bloco de guarda não impede os comandos seguintes: o `drop function _sign_aal_ok()` executa e o Sign inteiro cai (`function public._sign_aal_ok() does not exist` em `sign_env_list`), apesar da mensagem "nada foi alterado". Reproduzido em `sign_verif11_n2` (com ON_ERROR_STOP a recusa funciona). Correção: gerar o arquivo dentro de `begin; ... commit;` e/ou `\set ON_ERROR_STOP on` no topo (o gerador `gerar-reversao-1-6.sh`).
- **F3. Mapa de Vínculos não está "fechado".** Linhas da 1.2 e da 1.6 ainda marcadas "(não verificado)" (28/11 e 30/11), embora as seções estejam Aprovadas com ressalvas; linha de `#/entrar` para onboarding ainda diz "hoje Em construção"; faltam vínculos de saída da 1.5/1.4 (Perfil, Verificação, certificado), a gestão das raízes ICP no Admin e os vínculos de volta das telas "em construção" (Documentos, Novo envio, Plano) para a Parte 2/5. Atualizar com os resultados desta jornada.
- **F4. `pendencias.md` tem os itens (nada sumiu: conferi S-SIGN-*, J-*, T-*, P1-*, E-*, A1x-*, V*, ON-*, PD-1 a PD-13, P1.6-01 a 09), mas não tem coluna de situação.** Itens com prazo "Antes do G5 da Parte 1" (M-1, M-3, B-1/B-3/B-4, T-09, P-01, P-02, P-03/04, A10-*, 1.2-B) aparecem sem dizer se foram resolvidos. Por código, P-01 está resolvido (`legalLink` sem URL vira texto). Os demais precisam de status explícito antes do G5. Adicionar coluna "Situação" e fechar os resolvidos.
- **F5 (herdado, E-02/T-02).** `sign_accounts.name` continua sendo gravado e vira cópia divergente quando o perfil muda; o Mapa diz fonte única. Aceito até a etapa B.
- **F6 (herdado, M-2/B5/J-02, release).** Tela Criar conta mostra "(versão [preencher])" e Termos/Política sem link; `[preencher]` vai como versão ao Auth. Bloqueia o G7, não o G5.
### BAIXO
- **F7.** Texto do teste t-seg diz "maxlength=6 limita o resto" mas o maxlength agora é 14 (rótulo desatualizado, a verificação passa).
- **F8.** Coerência entre plataformas: Sign usa "Esqueci a senha", Partners "Esqueci minha senha"; senha mínima de 10 igual nas duas. Alinhar o texto.
- **F9.** Na recuperação de senha legítima, o aviso "Você entrou como x. Não é você?" aparece também para a própria pessoa (decisão do ciclo 2 por segurança); pode parecer alarme. Texto a avaliar com o Designer.
- **F10.** O título da página (h1 focado) fica com anel rosa de foco ao abrir Conta; esperado como foco visível, mas é visualmente forte nas capturas de Conta.

## Pendências que precisam do Yuri
J-01 (nível de assinatura e aceite do método), J-02 (Termos, Privacidade, retenção; hoje `[preencher]`), J-04, P1-08/09/10 (LGPD, aceite versionado), E-01/E-06/P1.6-09 (e-mail de suporte, bloqueia ligar o MFA em produção) e P1.6-01 (procedimento de quem perde o aplicativo), PD-11 (valor de `require_mfa` em produção e decisão do Admin; condição para aplicar a 140000), PD-12 (texto "a cada entrada"), PD-5 (orçamento de JS), P1-11/A12-M3 (SMTP/cota de e-mail do Auth), S-02 (senha vazada no Auth), P1.6-08 (Secure password change), D-01 (branch Supabase) e aplicar as migrações 1.4 a 1.6 em produção com OK dele e backup (1.5-A, A15-M4, ON-3, A13-M1: conferir a função de borda do certificado e o `sign-messenger`, T-07).

## Seções reverificadas (regressão)
1.0 a 1.6 por todas as suítes acima (verdes), t-regressao (1.0/1.1), t-shell x10. Mudança compartilhada do ciclo 3 (querystring `?v=20261201a` em ui/api/fmt e views) não quebrou nenhuma suíte.

## O que não foi testado
Supabase/GoTrue reais (enroll, `insufficient_aal`, limites, `logout?scope=others`, expiração de link/token, SMTP); produção (ACL reais, `require_mfa`, advisors, `bo_*`, chamadores fora do repositório); Edge Functions `sign-messenger` e borda do certificado (T-07); Admin em navegador (inclusive F1 e a gestão de raízes ICP, critério 8 da Parte); duas abas reais com MFA; leitor de tela, Safari/Firefox, clipboard fora do Chromium, zoom 200%; comparação pixel a pixel contra o commit anterior; desempenho em produção, LCP/INP/CLS em rede móvel real (só RPCs no banco foram medidas); `sign_company_doc_open` e `signature_receipt` em comportamento (faltam tabelas/funções no local); bloqueio de 5 falhas de login (é do Auth); RPC `sign_phone_send` no teste de volume.

## Próximo passo
Corrigir F1 (decisão do Arquiteto/Yuri), F2, F3 e F4 numa passada curta e reverificar só: `t-seg-db`, `t-admin-aal`, geração de reversão e o Mapa. Em seguida o Maestro informa o Yuri (G5) e abre a Ficha da Parte 2.
