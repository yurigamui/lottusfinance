# Nota de construção: Faturamento, Etapa A, front (Partners + Admin)

Autor: desenvolvedor. Não é veredito: a seção continua "não verificada" até o `verificador`.
Base: `design-faturamento-perfil.md` (AC1 a AC33) e `supabase/migrations/20261215100000_partners_faturamento_perfil.sql` (não aplicada). Nada chamou produção.

## O que foi feito
- **Partners**
  - `apps/partners/js/faturamento.js` (novo): `B.faturamento.pane(host, adm, me)`. Quatro cartões (e-mails de 1 a 5, quem será faturado, endereço, contato), todos os estados do documento (carregando, erro de leitura com "Tentar de novo", vazio, incompleto com lista dos campos, editando, salvando, erro por campo, erro de rede, sem permissão, sucesso), foco, `aria-live`, validação de CNPJ (14 dígitos numéricos mais dígito verificador) no cliente.
  - `settings.js`: aba `faturamento` entre Contabilidade e Política de crédito, rota `#/config/faturamento`. Ao trocar de aba com alteração pendente, `confirmAction` "Sair sem salvar?" (testa `== null`).
  - `app.js` (`startShell`): `BO.billingBanner(on)` e consulta única após o login, só para `me.is_admin === true`. Dispensar usa `sessionStorage['lottus.bo.billing-banner.<funder_id>']` dentro de `try/catch` e leva o foco ao `#view`. Falha na consulta: sem banner e sem travar.
  - `mask.js`: tipo novo `cep` (`00000-000`, só dígitos, máx. 8, preserva o `autocomplete` do campo). Nenhum tipo existente foi alterado.
  - `core.js` (`ERRORS`): `too_many_emails`, `invalid_cnpj`, `invalid_cep`, `invalid_uf`, `invalid_text`, `not_partner`. Os códigos `forbidden`, `invalid_name`, `invalid_email`, `invalid_phone` e `required` têm texto local no `faturamento.js`, porque outras telas usam esses códigos com outro sentido.
  - `styles.css`: classes `fat-*` (e `.fat-banner` sobre `.routing-banner`).
  - `index.html`: `faturamento.js?v=20261215a`; `styles.css`, `core.js`, `mask.js`, `settings.js` e `app.js` em `?v=20261215a`. README do app com a linha do arquivo novo.
- **Admin**
  - `apps/admin/js/fatperfil.js` (novo): `B.fatPerfil.pane(host, funderId, me)`. Leitura em `dl.lines` com selo Completo/Incompleto e botão Editar (visível com `can(me,'approver')`), edição com os mesmos 4 cartões, Salvar e Cancelar, `forbidden` e `insufficient_level` mostram o texto do documento sem perder o digitado, `funder_not_found`, erro de rede com "Tentar de novo".
  - `partners.js`: aba `faturamento` entre Condições e Acesso, rótulo `billing_profile_saved`, chamada do painel. `readiness` não foi tocado.
  - `index.html`: `fatperfil.js?v=20261215a`, `partners.js` e `styles.css` em `?v=20261215a`. `styles.css`: classes `fp-*`.
- **Testes**: `scripts/partners-local/faturamento-ui.cjs` (Partners, 269 verificações) e `scripts/partners-local/faturamento-admin-ui.cjs` (Admin). Ambos com RPC simulada no Playwright, que reescreve à mão o contrato (códigos de erro e `hint`). Uso: `NODE_PATH=$(npm root -g) node scripts/partners-local/faturamento-ui.cjs [--shots pasta]`.

## Decisões de construção (o documento deixava em aberto ou divergia)
1. **`sb.rpc` direto em vez de `B.rpc`.** O `rpc` do core descarta o `hint` do erro e o contrato usa `hint` para dizer qual campo falhou. Evitei mexer no core compartilhado.
2. **Salvar usa `aria-disabled`, não `disabled`, quando não há alteração.** O documento pede o foco no botão Salvar depois de salvar, e um botão `disabled` não retém foco. `disabled` real só durante o salvamento.
3. **UF é `<select data-nocombo>` nativo.** `combo.js` transforma todo `select.input` com mais de 8 opções num campo de busca sem vínculo com o `<label>`. O nativo mantém o rótulo, o teclado e o seletor do celular.
4. **Casamento de código de erro por palavra inteira.** `required` por substring casaria com `mfa_required`, `aal2_required` e `template_required` (achado no teste).
5. **Botão "Continuar editando" do `confirmAction`:** o core só tem "Cancelar". Não alterei o core; o texto do botão difere do documento.
6. **Toast de repetidos:** um só toast "Dados de faturamento salvos. E-mails repetidos foram unidos."
7. **Admin:** espelha as regras do Partners num arquivo próprio (`fatperfil.js`). Os dois apps são publicados separados, então não há módulo comum. Qualquer mudança de regra precisa ser feita nos dois.
8. **Admin, Editar:** visível quando `can(me,'approver')`, conforme a suposição do SQL (`_bo_billing_guard`). Se a produção usar outro nível, ajustar `mayEdit` em `fatperfil.js` e o SQL.
9. **Partners, ordem dos avisos:** o banner de faturamento vai depois do `pause-banner` quando este já existe. Se o `pause-banner` chegar depois, ele entra antes do `#view`, logo abaixo do de faturamento. Não se sobrepõem (testado), mas a ordem pode inverter.
10. **Telefone:** a máscara existente corta em 11 dígitos (o banco aceita 10 a 13), como o documento já aceitava.

## O que NÃO foi testado
- Nenhuma chamada ao banco real nem à migração: só RPC simulada. O comportamento real (RLS, `_cnpj_ok`, `_staff`, `funder_changes`) depende de `faturamento-run.sh`. AC17 (isolamento entre fundos), AC28 (auditoria sem dados pessoais) e a chamada direta de `partner_billing_profile_save` pelo console (parte do AC16) não são cobertos pelo front.
- Leitor de tela de verdade (AC30 e AC31 só no que o Playwright mede: rótulos, `role`, ordem de Tab, foco visível, contraste calculado). Contraste medido nos temas claro e escuro, mas não em todas as larguras.
- Larguras 360, 390, 1024 e 1440 foram cobertas só no estado vazio (e 1024 escuro). Preenchido e com erro: 320, 375, 768 e 1024. Admin: 320, 768 e 1280. O app Partners abaixo de 760 px mostra "Acesse pelo computador"; em 320 e 375 testei o componente com o aviso desligado (padrão de `marca-ui.cjs`).
- Troca de fundo no seletor (AC17, parte do front): o app recarrega a página; o banner e a aba releem o fundo ativo, mas não há teste com dois fundos.
- A confirmação "Sair sem salvar?" só protege a troca de aba. Navegar pelo menu lateral ou digitar outra URL não pergunta (o documento só pedia a troca de aba).
- Admin: a tela de auditoria (se existir) só ganhou o rótulo `billing_profile_saved`; não foi aberta.
- Tema escuro do Admin: o Admin só tem tema claro (`getTheme`).
- Capturas por largura do AC29 existem via `--shots`, mas não foram revistas por um humano.

## Suposições
- `me.is_admin === true` vem de `partner_me()` (confirmado na migração `20261206150000`).
- A RPC devolve `hint` no erro PostgREST quando o SQL usa `using hint = ...`.
- `bo_billing_profile_get` não devolve `can_edit`, então o Admin decide pelo nível do login.
- Falha de rede = mensagem "Sem conexão..." do core ou texto igual ao bruto, e vira "Não foi possível salvar. Verifique a conexão e tente de novo."

## Arquivos compartilhados alterados (reverificar, regra 14)
- `apps/partners/js/mask.js` (tipo `cep`): reverificar toda tela com `data-mask` (`cnpj`, `cpf`, `phone`, `money`, `rate`, `int`, `doc`, `date`). O teste "mask.js: tipos existentes" cobre a saída de `cnpj`, `cpf`, `phone`, `money`, `int`, `doc`; `rate`, `pu`, `smoney`, `srate` e `date` não foram exercitados.
- `apps/partners/js/core.js` (6 entradas novas em `ERRORS`): a busca por `includes` pode passar a casar mensagens que contenham `invalid_text`, `invalid_cep`, etc. Improvável, mas qualquer tela que mostre `B.message` de erro desconhecido deve ser revista.
- `apps/partners/js/settings.js` (todas as abas de Configurações: o handler de troca de aba agora é assíncrono) e `apps/partners/js/app.js` (`startShell`: consulta extra no login do admin do fundo).
- `apps/partners/styles.css` e `apps/admin/styles.css` (só classes novas no fim do arquivo).
- `apps/admin/js/partners.js` (abas da ficha do fundo).

## Pendências para registrar (não implementadas, fora do escopo)
- "Continuar editando" no `confirmAction` (parâmetro `cancelLabel` no core).
- Proteger a saída por menu lateral com alteração pendente.
- Remover o deslocamento de layout quando o erro de um campo some ao sair dele logo antes de clicar em Salvar (o clique pode cair fora do botão). Ocorreu no teste; o usuário real só vê se o campo estava com erro do servidor.
- P1 a P4 do documento de design continuam abertas (pré-preencher de `funders`, texto jurídico `[preencher]`, nível do Admin, CNPJ alfanumérico).
