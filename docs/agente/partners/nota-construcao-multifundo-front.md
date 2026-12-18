# Partners · Multi-fundo, front (nota de construção)

Estado: construído e testado só com RPC simulada. A migração 20261218100000 NÃO está aplicada; nada foi chamado em produção. Sem commit.

## O que foi feito
- `apps/partners/js/multifundo.js` (novo): seletor de fundo sempre visível (1+ fundos), com nome, papel, "Em uso" e selo Aprovado/Em análise (`partner_my_funders`); item "Adicionar fundo" (desabilitado com explicação e `aria-describedby` quando `can_add=false`); troca por `partner_switch_funder`, volta ao `#/painel` e recarrega a página inteira (zera todo o estado do fundo anterior). Rota `#/adicionar-fundo` (limite, erro de abertura com "Tentar de novo"/"Voltar ao painel"). Teclado: Esc, setas, foco devolvido.
- `signup.js`: `renderCompany(st, opts)` reaproveitado. Sem `opts` o cadastro inicial é idêntico; com `mode:'add'` renderiza dentro do portal, sem plano e sem "Sair", com "Cancelar" e `partner_add_funder`. Novos códigos: `rate_limited`, `add_failed`, `forbidden`. Sucesso: guarda "Fundo enviado para análise da Lottus." em sessionStorage, chama `partner_switch_funder` no novo id (redundante, a RPC já grava a preferência), recarrega no painel e mostra o aviso.
- Duas abas: `BroadcastChannel` + evento `storage` (try/catch) após trocar ou adicionar; a outra aba confere no servidor e mostra faixa "O fundo em uso foi trocado em outra aba" com "Atualizar". Rechecagem ao voltar o foco (`focus`/`visibilitychange`, no máximo a cada 2 s). Revalidação antes de ação destrutiva: gancho `BO.guardFunder` dentro de `confirmAction` (core.js), que cobre toda ação com modal de confirmação; barra com aviso se o fundo mudou.
- Pontuais: app.js (cabeçalho chama `multifundo.orgHtml/init`, rota nova), core.js (ERRORS + gancho), styles.css, index.html (script novo e `?v=20261218a` em signup, app, core, styles).
- Teste: `scripts/partners-local/multifundo-ui.cjs` (todos passaram): 1 e 2 fundos, escape de HTML, troca limpa, forbidden, lista indisponível, limite, 10 códigos de erro + sem rede, sucesso, cancelar, duas abas (evento, foco, guarda), 320 a 2560 e tema escuro, sem erro de JS/CSP nem requisição externa.
- Regressão: faturamento-ui e serie-ui sem falhas; `node scripts/check.mjs` 0 erros. conexoes-ui: 4 falhas "Tentar de novo:42" (botão de 42 px em `conexoes.js`, arquivo de outro agente, não tocado por mim; não é do seletor).

## O que NÃO foi testado
- Nenhuma chamada real: contrato de `partner_my_funders`/`partner_add_funder` lido da migração, não do banco. Formato real de `partner_signup_state` com `has_funder=true` (assumi que ainda devolve `name` e `terms_version`; sem isso o formulário abre com termos "[preencher]" e nome vazio).
- Leitor de tela real; só atributos ARIA, rótulos e teclado por automação. Safari/Firefox (só Chromium).
- A guarda cobre só ações que passam por `confirmAction`; ações destrutivas sem modal, e escritas comuns (salvar formulário), NÃO revalidam: o risco R1 do desenho continua aberto até o fundo ser preso à sessão no servidor (decisão do Maestro/Yuri).
- Se a aba B estiver com outro usuário (sessão por aba em sessionStorage), o sinal chega mas a conferência no servidor decide; não testado.

## Suposições
- Papel exibido: `is_admin` vira "Administrador", senão `role` ou "Representante".
- "Em uso" no menu = fundo que a aba mostra (`partner_me`), não `active` do servidor; divergência vira a faixa de aviso.
- Texto de limite usa o canal de contato `[preencher]` (pendência já existente no cadastro). Preço/plano do fundo adicional: nada exibido (pergunta 2 do desenho aberta).
- Com `partner_my_funders` indisponível (ex.: migração ainda não aplicada), o menu usa `partner_me().funders`, mantém "Adicionar fundo" e a rota mostra erro com "Tentar de novo"; sem beco sem saída.
- Item de pendência: o aviso de convite em `settings.js` ("use Esqueci minha senha") continua desatualizado para multi-fundo (desenho, seção 6); não alterado.
