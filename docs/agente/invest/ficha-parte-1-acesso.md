# Ficha da Parte: Lottus Invest / 1. Acesso e conta
09/12/2026 · v0.1 (rascunho para G2) · Idealizador

## Objetivo
Permitir que o investidor convidado pelo fundo abra o convite, crie ou use uma conta Supabase, vincule a conta ao seu cadastro de investidor (`invest_claim`), entre, recupere a senha, saia e saiba o que fazer sem vínculo ou permissão. É a base de segurança das Partes 2 a 5. Na v1 só há consulta; o link pessoal legado do Partners segue em paralelo.

## Papéis e permissões
| Papel | Pode | Não pode |
| --- | --- | --- |
| Visitante sem convite | Ver entrada, pedir recuperação de senha, ler Termos e Privacidade | Criar conta sem convite válido; ver dado de investimento |
| Visitante com convite | Abrir o convite (nome, e-mail, fundo), criar conta ou entrar e vincular | Ver oferta, taxa ou valor |
| Investidor vinculado | Entrar, sair, trocar senha, seguir às Partes 2 a 5 | Ver dado de outro investidor |
| Conta sem vínculo | Entrar e ver orientação para pedir convite | Ver qualquer posição |
| Equipe/Fundo (Partners) | Emitir e reenviar convite (fora do front Invest) | Usar o Invest como equipe |

## Seções, em ordem
| # | Seção | Objetivo | Chega-se por | Leva a |
| --- | --- | --- | --- | --- |
| 1 | Convite | Mostrar quem foi convidado, o fundo e o próximo passo, sem oferta, taxa ou valor | Link do e-mail (token) | 2 (sem conta) ou 3 (já tem conta); 7 se token inválido |
| 2 | Criar conta | E-mail do convite (fixo), senha, aceite dos termos, confirmação do e-mail | 1 | Confirmação por e-mail, depois 4 |
| 3 | Entrar | Autenticar com e-mail e senha | Raiz; 1; 5; sessão expirada | 4 (token pendente) ou Painel (Parte 2) |
| 4 | Vincular ao cadastro | Chamar `invest_claim` e confirmar | 2 e 3 com token; entrada sem token com e-mail já convidado | Painel; 7 se falhar |
| 5 | Recuperar senha | Redefinir senha por link no e-mail | "Esqueci a senha" em 3; link do e-mail | 3 |
| 6 | Sessão e sair | Ver quem está logado, trocar senha, sair | Menu da conta (Partes 2 a 5) | 3; 5 |
| 7 | Sem vínculo e sem permissão | Explicar por que não há acesso e o que fazer | 4 (falha), `invest_me` com `forbidden`, token inválido | 3, contato do fundo `[preencher]`, Termos |
| 8 | Termos e privacidade | Mostrar texto versionado e registrar aceite | 2; rodapé de todas | Origem |

## Funcionalidades
Abrir o convite e conferir que é para mim, sem ver valores · criar conta com o e-mail do convite e confirmar · entrar e sair, manter sessão · vincular a conta ao cadastro uma única vez · recuperar a senha sem expor se um e-mail existe · saber, em qualquer falha, o que fazer · ler e aceitar Termos e Privacidade com versão e data · (equipe) emitir o convite fora do Invest.

## Regras de negócio
RN1. O convite chama só `invest_invite_get(token)` (pública) e mostra apenas nome, e-mail e fundo. Nenhuma oferta, taxa ou valor, antes ou depois do login.
RN2. Token inexistente, expirado ou já usado mostra a mesma tela "Convite indisponível", sem dizer qual, com saída para pedir novo convite e para Entrar.
RN3. O e-mail da conta = e-mail do convite, sem diferenciar caixa e ignorando espaços nas pontas. Na criação o campo vem preenchido e travado.
RN4. `invest_claim(token)` só funciona com sessão e e-mail confirmado. E-mail diferente: recusa com "Este convite é para outro e-mail" (e-mail mascarado) e oferece sair e entrar com o correto.
RN5. Vínculo único: repetir `invest_claim` com mesmo token e mesma conta é idempotente; com outra conta, recusa.
RN6. Quem entra sem token e tem convite emitido para o e-mail confirmado é vinculado (comportamento existente); o front chama `invest_claim` sem token e depois `invest_me`.
RN7. Após o vínculo, `invest_me()` devolve e-mail, nome e fundos. Com `forbidden`, mostra a seção 7 e nenhuma outra tela abre.
RN8. Toda rota, exceto convite, criar conta, entrar, recuperar senha e Termos, exige sessão e `invest_me` sem erro. Sem sessão, leva a 3 e devolve à origem após o login.
RN9. Senha com no mínimo 10 caracteres, validada na tela e no servidor, dizendo o que falta (valor é hipótese).
RN10. Após 5 falhas seguidas de login para o mesmo e-mail, bloqueio de 15 min; mensagem igual para e-mail inexistente e senha errada (valores são hipótese).
RN11. Recuperação sempre responde "Se o e-mail existir, enviamos o link". Link vale uma vez e expira em 1 h (hipótese). Após a troca, as outras sessões encerram.
RN12. Criar conta com e-mail já cadastrado mostra mensagem neutra, sem confirmar existência.
RN13. `invest_invite_get` tem limite de uso por origem e por token (hipótese: 20/h por IP). Excedido: tela de RN2 com "Tente de novo mais tarde".
RN14. Aceite de Termos e Privacidade obrigatório na criação, com versão e data; sem aceite o botão não avança. Quem não aceitou a versão vigente vê o aceite antes do Painel. Textos: `[preencher]`.
RN15. Sessão expira por inatividade (hipótese: 8 h). "Sair" invalida a sessão no servidor e leva a 3; sair em uma aba encerra as outras.
RN16. Nenhuma RPC recebe o id do usuário por parâmetro; todas usam `auth.uid()`. Nenhuma resposta, URL ou log contém senha, token completo ou dado de outro investidor.
RN17. O token sai da barra de endereço após a leitura e não fica em `localStorage` além da sessão da aba.
RN18. Erros nunca revelam se e-mail, CPF ou convite existe, exceto o que `invest_invite_get` devolve a quem tem o token.
RN19. Dados pessoais nesta parte: só nome e e-mail. CPF/CNPJ não aparece aqui; mascarado nas partes seguintes.
RN20. O link legado (`portal_investor_view`) continua funcionando; o Invest não gera nem desliga links legados.
RN21. Toda seção define carregando, erro de rede com "Tentar de novo", sem permissão e sucesso; nenhum estado fica sem saída.

## Entidades e campos
| Entidade | Fonte única | Campos novos |
| --- | --- | --- |
| Login, e-mail, senha, sessão, MFA | Supabase Auth (`auth.users`) | Nenhum |
| Pessoa | `profiles` | Nenhum |
| Cadastro do investidor | `funder_parties` (`kind='investidor'`) | Nenhum |
| Vínculo conta x investidor | `invest_accounts` (0 linhas) | Nenhum esperado |
| Convite | `invest_invites` | Possível: controle de limite (RN13) |
| Convite legado | `investor_access` | Nenhum |
| Fila/estado do e-mail do convite | `partner_investor_invite` / `partner_email_state` | A confirmar |
| Aceite de termos e privacidade | A definir (o Sign guarda só em metadados do Auth) | Novo: versão, data, usuário |
| Textos legais versionados | A definir | Novo: versão `[preencher]` |

## Vínculos
Parte 2 (Painel) é o destino após o vínculo (RN7, RN8) · Partes 3 a 5 herdam sessão e a seção 6 · Partners emite o convite (`apps/partners/js/cadastros.js`) · Admin: sem fluxo de convite do Invest encontrado (L2) · Sign/Partners: padrões de login a reaproveitar; `auth.users` e `profiles` são compartilhados, a pessoa pode já ter conta · Site: Termos e Privacidade sem versão registrada.

## Estados e casos de borda
Em toda seção: carregando, erro de rede, sem permissão, sucesso. Convite: válido, expirado, usado, malformado, limite excedido. Pessoa com conta em outra plataforma com o mesmo e-mail: 1 leva a Entrar. Conta com e-mail diferente: seção 7. E-mail não confirmado: reenvio com limite. Link vencido ou usado: pedir outro. Dois usuários com o mesmo token: RN5. E-mail recusado pelo provedor: fundo vê no Partners e reenvia. Sessão expirada: volta à origem. Cadastro desativado após vínculo: `forbidden` e seção 7. E-mail em mais de um fundo: escolha na Parte 2. Armazenamento bloqueado: mensagem. 320 px a monitor grande, sem corte.

## Integrações e dependências
Supabase Auth (limite de e-mails do plano gratuito, mesma questão P1-11 do Sign) · e-mail transacional (confirmação e recuperação com marca e texto `[preencher]`) · domínio e URLs de redirecionamento `[preencher]` · textos jurídicos `[preencher]`.

## Critérios de aceite da parte
1. Convite válido: vê só nome, e-mail e fundo, cria conta, confirma, entra e é vinculado; `invest_me` devolve nome e fundo.
2. Token inválido, expirado e usado mostram a mesma tela, sem beco sem saída.
3. E-mail diferente do convite não vincula (RN4); nada gravado em `invest_accounts`.
4. Repetir o vínculo: idempotente com a mesma conta; recusado com outra.
5. Quem já tem conta e e-mail convidado entra e é vinculado sem criar conta.
6. Conta sem vínculo vê a seção 7 e não acessa nenhuma tela de dados (teste de URL direta).
7. Esqueci a senha: link funciona uma vez; resposta igual para e-mail existente e inexistente.
8. Após 5 falhas há bloqueio, com mensagem igual para e-mail inexistente.
9. Sair invalida a sessão; Voltar não reabre telas protegidas.
10. Duas contas de investidores diferentes: uma não lê dado da outra (teste de RPC).
11. Aceite registrado com versão e data e exigido de novo quando a versão muda.
12. O link legado do Partners continua abrindo a posição.
13. Nenhuma resposta contém oferta, taxa, valor, CPF completo ou token completo.
14. Funciona em 320, 768 e 1280 px, sem corte e sem beco sem saída.

## Fora do escopo
Aplicar, resgatar e ofertas (v2) · desligar o link legado · login social, sem senha, passkeys · app Expo e push · exclusão de conta e portabilidade (canal DPO `[preencher]`) · gestão de usuários pela equipe · troca de e-mail · escolha de fundo (Parte 2) · cobrança.

## Decisões em aberto
| ID | Decisão | Quem | Recomendação |
| --- | --- | --- | --- |
| P1-01 | MFA (TOTP): obrigatório, opcional ou nenhum na v1 | Yuri | Opcional (o Partners desligou aal2 por decisão dele; aqui há dado financeiro) |
| P1-02 | Domínio do Invest e URLs de redirecionamento | Yuri | `[preencher]` |
| P1-03 | Termos, Privacidade, base legal, retenção, DPO | Yuri / jurídico | `[preencher]` |
| P1-04 | Aceite versionado obrigatório | Yuri / jurídico | Sim |
| P1-05 | Limites de RN10, RN11, RN13, RN15 | Arquiteto | Valores da ficha |
| P1-06 | Validade do convite e reenvio | Arquiteto, depois Yuri | Conferir `invest_invites`; hipótese 7 dias |
| P1-07 | E-mail confirmado basta para vincular sem token | Arquiteto, depois Yuri | Sim (RN6), só com convite emitido |
| P1-08 | Limite de e-mails do Auth e SMTP próprio | Yuri | Medir antes do release |
| P1-09 | Remetente, assunto e texto dos e-mails | Yuri / jurídico | `[preencher]` |

## Lacunas para o Arquiteto
L1 Exportar as definições reais de `invest_*` e `partner_investor_invite` para o repo (não estão em `supabase/migrations`). L2 Admin sem emissão de convite do Invest; confirmar. L3 Quem envia o e-mail do convite, modelo, remetente e URL do link. L4 Falta RPC e tabela de aceite de termos. L5 `invest_invite_get` pública: há limite de uso? L6 Como `invest_claim` trata e-mail não confirmado, token usado por outra conta, caixa e atomicidade. L7 O que o Auth entrega para bloqueio e resposta sem enumeração. L8 `auth.users` compartilhado: vínculo Invest não pode dar acesso a `partner_*`/`bo_*`, nem o inverso. L9 Usar só `apps/partners` (há cópia em `_revisar`). L10 CSP, `_headers`, URLs e `emailRedirectTo` do novo `apps/invest`. L11 `profiles` precisa ser criado ou basta `funder_parties`? L12 `invest_claim` nunca foi exercitado: testar em banco local antes de aprovar a seção 4.

---

# Revisão do Arquiteto (09/12/2026): lacunas resolvidas com leitura do banco de produção

Evidência: consultas só de leitura (definições de `invest_*`, `partner_investor_invite`, índices, RLS, grants, triggers). Corpos de `invest_claim`, `invest_invite_get`, `invest_me`, `invest_portfolio` lidos. Config do Auth (painel) **não verificada**.

## Fatos confirmados
- **Link do convite:** `https://invest.lottusfinance.com.br/#/convite/iv_<token>`, rota por hash. O front de `apps/invest` deve usar roteamento por hash e esse domínio (P1-02: domínio já está no código; Yuri só confirma). Token = `iv_` + 48 hex (24 bytes aleatórios), guardado só como SHA-256.
- **Validade:** 14 dias (`expires_at` na emissão). P1-06 resolvido: 14 dias. Exceção: 1 convite legado com `expires_at` nulo (nunca expira).
- **Emissão:** só `partner_investor_invite` (Partners, `apps/partners/js/cadastros.js:90-105`); Admin não emite. Convite único por investidor (`party_id` é chave): reemitir troca o token e invalida o anterior. E-mail sai da fila `_send_email` (tipo `invest_convite`), não do Auth.
- **Segurança de acesso:** tabelas `invest_*` com RLS ligada, sem política e sem grant; só `invest_invite_get` é executável por `anon`; as demais exigem `authenticated` e conferem `invest_accounts` por `auth.uid()`. Nenhuma função recebe id de usuário por parâmetro. Sem trigger em `auth.users` (não há criação automática de `profiles`).
- **Isolamento entre plataformas:** `invest_me` exige linha em `invest_accounts`; conta de Partners/Sign sem vínculo recebe `forbidden`. Teste cruzado continua obrigatório.
- **Sem aceite de termos:** não existe tabela nem RPC. Metadado do Auth (usado pelo Sign) é editável pelo usuário e não vale como prova.

## Achados (divergem da ficha; entram como requisitos de correção em migração)
| ID | Gravidade | Achado | Efeito na ficha |
| --- | --- | --- | --- |
| A1 | Média | `invest_invite_get` não checa `claimed_at`: convite já usado continua devolvendo nome, e-mail e fundo até vencer | RN2 ("já usado") não é atendida hoje |
| A2 | Média | `invest_claim` com token **não exige e-mail confirmado** (só o ramo sem token exige) | RN4 não é atendida |
| A3 | Média | `invest_claim` não recusa token já usado nem outra conta: `on conflict do nothing`, e qualquer conta cujo e-mail = e-mail do convite vincula (mais de uma conta por investidor); e-mail diferente retorna `linked: 0` sem erro | RN5 e RN4 não atendidas; o front deve tratar `linked = 0` como seção 7 |
| A4 | Média | `invest_invite_get` pública sem limite de uso (token é forte, então força bruta é inviável; o risco é volume) | RN13 |
| A5 | Alta (conteúdo) | O e-mail do convite diz que o investidor "conhece ofertas de securitizadoras e fundos". A v1 é só consulta e a regra de CVM é oferta só com convite; texto sujeito ao jurídico | Corrigir o texto (decisão do Yuri/jurídico) |
| A6 | Baixa | `portal_investor_view` (link legado) executável por `anon`, sem limite de uso e com CNPJ/CPF completo do investidor | Pré-existente; o Invest não mexe (RN20), registrar |

## Ajustes na Ficha (valem sobre o texto acima onde divergir)
1. **RN2:** "usado" passa a exigir A1 corrigido. Erro único `invite_unavailable`.
2. **RN4/RN5:** `invest_claim` recriada: exige `auth.uid()`, e-mail confirmado (também com token), `lower(btrim())` nos dois lados, trava no convite (`for update`), mesma conta repetindo = idempotente, outra conta = erro único, vínculo e `claimed_at` na mesma transação. O front trata `linked = 0` e erro como seção 7.
3. **RN9/RN10/RN15 (Auth):** o Auth não entrega bloqueio por e-mail nem inatividade no plano gratuito; o mínimo de senha precisa ser configurado no painel (provável padrão 6, ficha pede 10). RN10 vira "limite do Auth por IP + mensagem neutra; CAPTCHA se necessário"; RN15 vira "tempo de sessão (JWT + refresh) e sair em todas as abas". Config do painel: **não verificada**.
4. **RN13:** limite por token na RPC (hipótese 10/h) + limite por IP na borda (Cloudflare); "por IP" não é possível dentro do SQL.
5. **RN14 / entidades:** novas `invest_legal_versions` e `invest_acceptances` (RLS ligada, sem grant), RPCs `invest_legal_pending()` e `invest_accept_terms(p_terms_version, p_privacy_version)` (idempotente, exige versão ativa, `auth.uid()`, `grant execute to authenticated`); `invest_me()` devolve também `pending_legal`. Não gravar IP completo (decisão LGPD com o Yuri). O aceite é gravado após a confirmação do e-mail (a RPC exige sessão); até lá, só na memória da aba.
6. **L11:** não criar `profiles` na Parte 1 (só nome e e-mail, que já existem em `funder_parties` e `auth.users`).
7. **Critérios novos:** 15 (limite excedido devolve a tela neutra); 16 (`invest_accept_terms` idempotente e exige versão ativa); 17 (teste cruzado: conta Partners/Sign não lê `invest_*`; conta Invest não lê `partner_*`/`bo_*`); 18 (convite usado ou token reutilizado por outra conta recusa).
8. **Migração-espelho:** as definições de produção não estão em `supabase/migrations`; exportá-las para uma migração "igual à produção" antes de mudar (nomenclatura `AAAAMMDDHHMMSS_invest_acesso_*.sql`, não aplicada) e testar em Postgres local (`invest_claim` nunca foi exercitado, 0 linhas em `invest_accounts`).
9. **P1-05 a P1-07:** limites como acima; validade 14 dias; vincular sem token pelo e-mail confirmado: sim, só com convite emitido, válido e não usado (RN6).

## Decisões que sobem ao Yuri
P1-01 MFA (opcional recomendado) · P1-02 confirmar `invest.lottusfinance.com.br` · P1-03/P1-04 textos legais e aceite · P1-08 SMTP/limite de e-mails · P1-09 remetente único · **A5 texto do e-mail do convite** · custo de CAPTCHA/inatividade (plano pago).
