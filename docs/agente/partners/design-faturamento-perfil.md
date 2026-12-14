# Faturamento › Perfil de faturamento do fundo — especificação de UX/UI (Etapa A)

Status: especificação do designer, não construída, não verificada. Contrato do banco: `supabase/migrations/20261215100000_partners_faturamento_perfil.sql` (não aplicada).
Reutiliza o que já existe em `apps/partners/styles.css` e `apps/partners/js/` (`.card.stack`, `.field`, `.input`, `.grid-2`, `.help`, `.ferr`, `.error-box`, `.note-box`, `.save-bar`, `.btn`, `.tag`, `.routing-banner`, `B.mask` com `data-mask="cnpj"` e `"phone"`, `B.toast`, `B.run`, `B.message`, `confirmAction`). Nenhum token novo. Marca só pelos PNGs oficiais (nada de logo nova). Moeda e data não aparecem nesta tela, exceto "Atualizado em dd/mm/aaaa" (use `B.dateTime`/`B.date`).

## Contrato resumido (para o texto e os estados)
- Leitura: `partner_billing_profile_get()` devolve os campos, `exists`, `complete`, `missing[]` (nomes de campo: emails, billing_name, billing_doc, cep, logradouro, numero, bairro, cidade, uf), `can_edit`, `updated_at`. Qualquer membro ativo lê.
- Gravação: `partner_billing_profile_save(p)`, só admin do fundo, substituição completa. Devolve o perfil novo com `ok: true`.
- Admin: `bo_billing_profile_get(p_funder)` (leitura, nível analyst) e `bo_billing_profile_save(p_funder, p)` (escrita, nível approver, suposição a confirmar). O get do Admin NÃO devolve `can_edit`.
- Campos obrigatórios: e-mails (1 a 5), razão social, CNPJ, CEP, logradouro, número, bairro, cidade, UF. Opcionais: complemento, contato (nome, telefone), inscrição municipal.

---
## 1) Partners › Configurações › aba "Faturamento"

### Posição e rota
`#/config/faturamento`, entre "Contabilidade" e "Política de crédito": Banco · Contabilidade · **Faturamento** · Política de crédito · Modelos · Notificações · Marca · Equipe. Justificativa: Banco, Contabilidade e Faturamento formam o bloco financeiro (de onde sai o dinheiro, como registramos e para quem cobramos); as demais são regras operacionais e identidade. Mudança em `TABS` de `settings.js` e um ramo `else if (tab === 'faturamento') B.faturamento.pane(pane, adm, me)` (arquivo novo `js/faturamento.js`, mesmo padrão de `marca.js`). Subtítulo da página já cobre o não-admin ("Só administradores do fundo alteram estas configurações."); a aba acrescenta o aviso próprio abaixo.

### Estrutura (um cartão por assunto, uma ação principal: Salvar)
Título da aba: **Faturamento**. Subtítulo: "Para onde a Lottus envia as notas fiscais e os boletos do seu fundo."
Texto de ajuda (note discreto, `.small.muted`, não `.note-box`, acima dos cartões): "Pedimos estes dados para emitir as notas fiscais e os boletos da Lottus em nome do seu fundo. Enviaremos notas fiscais e boletos para estes e-mails."

**Cartão 1, E-mails de faturamento** (`<fieldset>` + `<legend>`)
- Legenda: "E-mails de faturamento". Ajuda: "Até 5 e-mails. Letras maiúsculas viram minúsculas e e-mails repetidos são unidos."
- Lista dinâmica: cada linha = `input type=email` (autocomplete="email", maxlength 120, `aria-label="E-mail de faturamento N de M"`) + botão "Remover" (`.btn.ghost.sm`, `aria-label="Remover e-mail N"`). Alvo mínimo 44 px.
- Botão "Adicionar e-mail" (`.btn.secondary.sm`) abaixo da lista. Contador `.small.muted`: "2 de 5 e-mails". Com 5 linhas o botão fica `disabled` e mostra o texto "Limite de 5 e-mails" (também em `aria-describedby`); um 6º nunca é criado.
- Estado inicial sem perfil: 1 linha vazia (nunca zero linhas). Remover a última linha não a apaga: limpa o campo e devolve o foco a ele (mínimo 1 linha; botão Remover fica `disabled` quando há só 1 linha e ela está vazia).
- Foco: ao adicionar, o foco vai ao novo campo; ao remover, vai ao campo anterior (ou ao próximo se era o primeiro); depois de remover o anúncio vai em `aria-live=polite` ("E-mail removido. 3 de 5.").
- Enter dentro de um campo de e-mail não envia o formulário; move para a próxima linha, ou, na última, adiciona linha se houver espaço (opcional) — padrão simples: Enter = enviar só se o foco estiver em botão Salvar.
- Validação no cliente (espelha o banco; o banco é a barreira): regex `^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$`, até 120 caracteres; normalizar `trim().toLowerCase()` ao sair do campo (blur); linhas vazias são descartadas no envio; duplicatas removidas antes de contar (se o usuário digitar o mesmo e-mail duas vezes, não é erro: ao salvar, a lista volta sem a repetida e o toast informa "E-mails repetidos foram unidos.").
- Erro por linha: `.ferr` abaixo da linha, `aria-invalid`, `aria-describedby`.

**Cartão 2, Quem será faturado**
- Razão social (obrigatório, 2 a 150, sem `<` `>`), `name="billing_name"`, autocomplete="organization". Ajuda: "Exatamente como no CNPJ."
- CNPJ (obrigatório), `data-mask="cnpj"`, `inputmode="numeric"`. Observação: a máscara `cnpjMask` aceita letras (CNPJ alfanumérico), o banco só aceita 14 dígitos numéricos (`_cnpj_ok`). Decisão de UX: usar `data-mask="cnpj"` existente, mas no cliente validar `^\d{14}$` e dígito verificador antes de enviar (o servidor continua barreira). Pendência para o desenvolvedor: se a máscara permitir letras, mostrar `invalid_cnpj`; não criar máscara nova. Ajuda: "O CNPJ que aparecerá nas notas fiscais e boletos." Valor pré-preenchido: nunca copiar de `funders.cnpj`; o campo começa vazio (dado diferente, ver CLAUDE.md regra 6; copiar seria decisão de produto, registrar como pendência P1 abaixo).
- Inscrição municipal (opcional), até 30, `name="billing_im"`. Ajuda: "Se o seu município exigir na nota fiscal."

**Cartão 3, Endereço de cobrança** (digitação manual; sem busca de CEP, sem serviço externo)
Ordem do Tab e grade (`.grid-2`/`.fgrid` existentes, `minmax(min(…,100%),1fr)`):
1. CEP (obrigatório) `data-mask` novo NÃO; usar o que existe: `B.mask` não tem CEP. Especificação: máscara `00000-000` no próprio `faturamento.js` com a função genérica `only()` não exportada; portanto o desenvolvedor adiciona o tipo `cep` em `KINDS` de `mask.js` (mudança pequena em arquivo compartilhado, dispara reverificação, regra 14) com `inputMode='numeric'`, 8 dígitos, formato `12345-678`. `autocomplete="postal-code"`.
2. Logradouro (obrigatório, até 120), `autocomplete="address-line1"`.
3. Número (obrigatório, até 20; aceita "s/n"), `autocomplete="off"`.
4. Complemento (opcional, até 60).
5. Bairro (obrigatório, até 80).
6. Cidade (obrigatório, até 80), `autocomplete="address-level2"`.
7. UF (obrigatório) `<select>` com "Selecione" e as 27 siglas (AC, AL, AP, AM, BA, CE, DF, ES, GO, MA, MT, MS, MG, PA, PB, PR, PE, PI, RJ, RN, RS, RO, RR, SC, SP, SE, TO), `autocomplete="address-level1"`. Select evita `invalid_uf` por digitação.
Rótulos exatos: "CEP", "Logradouro", "Número", "Complemento (opcional)", "Bairro", "Cidade", "UF".

**Cartão 4, Contato (opcional)**
- "Nome do contato" (2 a 80), `autocomplete="name"`. "Telefone do contato" `data-mask="phone"` (máscara existente, 10 ou 11 dígitos), `autocomplete="tel-national"`. Ajuda: "Quem a Lottus procura se houver dúvida sobre uma cobrança."
- Observação: a máscara existente limita a 11 dígitos; o banco aceita 10 a 13. Suficiente (não prever +55 digitado; se alguém colar com 55, a máscara corta; aceitável e registrado).

### Barra de ações
Barra `.save-bar` no fim do formulário (não sticky; o formulário é curto; em 320 px o botão ocupa a largura toda).
- **Salvar** (`.btn`, única ação principal). Habilitado só com alteração (`dirty`) E sem erro de campo já conhecido? Não: habilitado com qualquer alteração; ao clicar valida tudo e foca o primeiro erro. (Evita botão morto sem explicação.) Sem alteração: `disabled` com `aria-describedby` "Nada para salvar."
- **Descartar alterações** (`.btn.ghost`), só visível com alteração; sem confirmação (não é destrutiva de dado salvo); volta aos valores do servidor.
- Aviso "Você tem alterações não salvas." (`.small.muted`) ao lado quando `dirty`; e `beforeunload` NÃO (hash routing; usar `confirmAction` ao trocar de aba com alteração: título "Sair sem salvar?", texto "As alterações da aba Faturamento serão perdidas.", confirmar "Sair sem salvar", cancelar "Continuar editando"; `danger: true`).
- Salvar não é destrutivo, não pede confirmação.

### Estados
| Estado | O que a pessoa vê |
|---|---|
| Carregando | Cartões com esqueleto (3 linhas cinza por cartão), `aria-busy="true"` no painel, foco no título da aba. Sem formulário clicável. |
| Erro de rede na leitura | `.error-box role=alert`: "Não foi possível carregar os dados de faturamento." + botão "Tentar de novo" (refaz o get). Nenhum campo exibido. |
| Vazio (sem perfil, `exists=false`) | `.note-box`: "Ainda não há dados de faturamento. Preencha para a Lottus enviar notas fiscais e boletos." Formulário vazio e editável (1 linha de e-mail). Foco no primeiro e-mail ao abrir pela chamada do banner (ver 2). |
| Incompleto (existe, `complete=false`, `missing` não vazio) | Igual ao vazio com os campos já gravados preenchidos; `.note-box`: "Faltam dados para completar o faturamento: {lista legível de missing}." (nomes amigáveis: E-mails, Razão social, CNPJ, CEP, Logradouro, Número, Bairro, Cidade, UF) e cada campo faltante marcado só com `.ferr` "Obrigatório." depois de a pessoa tentar salvar ou sair do campo (não gritar vermelho no carregamento). |
| Editando | Campos habilitados; `dirty` liga Salvar e o aviso de não salvas. |
| Salvando | Botão com `loading` e texto "Salvando…", `disabled`; todos os campos `disabled` (ou `aria-disabled` + `readonly`) e `aria-busy`; impede duplo clique (uma chamada por vez). |
| Erro de validação por campo | Mensagem no campo (`.ferr`, `role=alert`, `aria-invalid="true"`, `aria-describedby`); foco no primeiro campo com erro; `.error-box` de resumo no topo do formulário: "Corrija os campos destacados." Valores mantidos. |
| Erro de rede ao salvar | Toast de erro "Não foi possível salvar. Verifique a conexão e tente de novo." + `.error-box` abaixo do botão com a mesma frase; valores mantidos; Salvar volta a ficar habilitado (tentar de novo = o próprio botão). |
| Sem permissão (membro não admin, `can_edit=false`) | Todos os campos `disabled` (ou texto, não input), nenhum botão de Salvar/Adicionar/Remover. `.note-box`: "Só administradores do fundo alteram os dados de faturamento." Dados visíveis. Se o perfil não existir: "O faturamento ainda não foi preenchido. Peça a um administrador do fundo." Esta é a mesma frase de `forbidden` vinda da RPC. |
| Sucesso | Toast "Dados de faturamento salvos." (sai sozinho); o painel recarrega com o retorno da RPC (já normalizado: minúsculas, sem repetidos, CNPJ/CEP/telefone mascarados); `.small.muted` "Atualizado em dd/mm/aaaa às HH:MM"; foco permanece no botão Salvar (agora desabilitado por falta de alteração); região `aria-live=polite` anuncia o toast. Se o perfil ficou completo: remove o banner (ver 2) e o `.note-box` de incompleto. Se ainda incompleto (impossível via save, pois a save exige todos os obrigatórios) não há ramo parcial. |
| Salvar duas vezes | Segunda vez sem alteração: Salvar desabilitado. Com alteração: igual à primeira. A RPC é substituição completa e idempotente; nenhum erro. |
| Sessão expirada / erro desconhecido | `B.message(e)` (texto padrão do app); sem beco: o formulário permanece com os valores e o botão. |

### Mensagens de erro por código
A UI mapeia o código da RPC ao campo (via `hint` quando houver) e ao texto. O texto de `forbidden`, `invalid_phone` etc. fica local (como em `marca.js`, `OWN`), pois outros códigos têm sentido próprio no `B.message`. Reconhecer o código por `message.includes(código)`.

| Código | Campo | Texto |
|---|---|---|
| required (hint = campo) | o campo do hint | "Obrigatório." (e-mails: "Informe pelo menos um e-mail.") |
| invalid_email | lista de e-mails (primeira linha inválida no cliente; do servidor, marca a lista) | "E-mail inválido. Confira o endereço." |
| too_many_emails | lista | "O máximo é 5 e-mails." |
| invalid_name | razão social | "Informe a razão social (2 a 150 caracteres, sem < ou >)." |
| invalid_cnpj | CNPJ | "CNPJ inválido. Confira os 14 números." |
| invalid_cep | CEP | "CEP inválido. Use 8 números." |
| invalid_uf | UF | "Escolha a UF." |
| invalid_text (hint = campo) | o campo do hint | "Texto inválido ou longo demais (máx. N caracteres, sem < ou >)." com N por campo: logradouro 120, número 20, complemento 60, bairro 80, cidade 80, nome do contato 80 (mínimo 2), inscrição municipal 30 |
| invalid_phone | telefone | "Telefone inválido. Use DDD e número." |
| unknown_field, invalid_input | geral | "Não foi possível salvar. Recarregue a página e tente de novo." (erro de programação; não deve ocorrer) |
| not_partner | geral (`.error-box`) | "Seu acesso a este fundo não está ativo. Entre de novo." |
| forbidden | geral e modo leitura | "Só administradores do fundo alteram os dados de faturamento." |
| insufficient_level, mfa_required, aal2_required | geral | texto existente de `B.message` |
| funder_not_found (Admin) | geral | "Fundo não encontrado." |
| rede / desconhecido | geral | "Não foi possível salvar. Verifique a conexão e tente de novo." |
Quando o servidor devolver um código sem hint, mostrar no `.error-box` geral e manter os valores.

### Máscaras, normalização e envio
- Enviar objeto completo: `emails` (array, vazios descartados), `billing_name`, `billing_doc` (com máscara serve, o banco limpa), `cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `contact_name`, `contact_phone`, `billing_im`. Chaves vazias podem seguir como "" (o banco trata como vazio). Nenhuma chave fora desta lista (`unknown_field`).
- Exibição: CNPJ `00.000.000/0000-00`, CEP `00000-000`, telefone `(00) 00000-0000`, vindos do banco só como dígitos: formatar ao preencher.
- Trim em todos os textos ao sair do campo.
- Dados pessoais (e-mail, telefone) nunca vão para `console`, `title`, `href` ou a URL.

---
## 2) Banner no portal ("Complete seus dados de faturamento")

- Visibilidade: usuário do Partners, `me.partner`, `me.is_admin` do fundo ativo, `partner_billing_profile_get().complete === false`. Membros não admin não veem (não podem agir). Representante com vários fundos: avaliar o fundo ativo e reavaliar na troca de fundo (`B.reload`).
- Onde: mesmo ponto do `routing-banner` e do `pause-banner` em `startShell()` de `app.js`: acima de `#view` (`v.parentNode.insertBefore(b, v)`), abaixo da `topbar`, largura total do `.surface`. Empilhamento quando vários: routing, pause, depois faturamento (ordem de inserção: criar o de faturamento por último, inserindo antes de `#view`). Expor `window.BO.billingBanner(on)` como `emailBanner`. Chamar o get uma vez após o login e depois do save; falha de rede no get: não mostrar banner e não bloquear (não há beco sem saída; a aba continua acessível).
- Visual: reutilizar `.routing-banner` (tom `--warning-tint`, `--warning`; contraste já adotado) com o ícone existente (`icon('cobranca')`), em vez de nova classe. Fica discreto: 1 linha em ≥1024 px, quebra linha em largura menor (`overflow-wrap:anywhere`, sem corte). Id `billing-banner`, `role="status"` (educado, não `alert`: não interrompe leitor de tela).
- Texto: "Complete os dados de faturamento do fundo para a Lottus enviar notas fiscais e boletos." + link "Completar dados" (`<a href="#/config/faturamento">`, texto sublinhado, alvo ≥44 px de altura clicável) + botão "Dispensar" (`.btn.ghost.sm`, `aria-label="Dispensar aviso de faturamento"`) ao fim da linha. Em 320 px o botão desce para a linha de baixo.
- Dispensar por sessão: `sessionStorage['lottus.bo.billing-banner.<funder_id>'] = '1'` (padrão da chave `lottus.bo.*` já usada em `app.js`); após dispensar o banner some e o foco vai para o `#view` (`tabindex=-1`) para o teclado não se perder. Ao entrar de novo (nova sessão) volta. Dispensar NÃO esconde o aviso dentro da aba (lá o `.note-box` de incompleto continua).
- Some quando completo: após Salvar com sucesso (`complete === true` na resposta) chamar `BO.billingBanner(false)`; também some em outro dispositivo no próximo carregamento. Chegando pelo link, a aba abre com foco no título e, se o perfil não existe, no primeiro e-mail.
- Acessibilidade: o banner é o primeiro elemento antes do conteúdo principal (ordem de leitura natural); cor + ícone + texto (não só cor); contraste do tom warning já aprovado; o link tem texto próprio (não "clique aqui"); funciona com `prefers-reduced-motion` (sem animação de entrada).
- A tela de login/convite e o Admin não mostram este banner.

---
## 3) Admin (apps/admin): "Faturamento" na ficha do fundo

### Onde entra
A ficha do fundo (`apps/admin/js/partners.js`, `funderDetail`, rota `#/parceiros/<id>/<aba>`) tem abas `Cadastro · Condições · Acesso · Operações`. Entra uma nova aba **Faturamento** entre "Condições" e "Acesso": `[['cadastro','Cadastro'],['condicoes','Condições'],['faturamento','Faturamento'],['acesso','Acesso'],['operacoes','Operações']]`. Rota `#/parceiros/<id>/faturamento`. NÃO entra no cartão "Pronto para operar" (`readiness`): faturamento não bloqueia operar nesta etapa (a Etapa B decide se a fatura fica bloqueada). Na aba, mostrar o selo `.tag.success` "Completo" ou `.tag.warning` "Incompleto" ao lado do título.

### Conteúdo
Os mesmos 4 cartões e rótulos da seção 1 (mesmo vocabulário, mesma ordem, mesmas máscaras, mesma lista dinâmica de até 5 e-mails). Usar os helpers do arquivo (`inp`, `.card.stack`, `.grid-2`, `.save-bar`) e `maskCnpj` do Admin; telefone e CEP com as máscaras do Admin (o desenvolvedor reutiliza a função existente de máscara do Admin; se o Admin não tiver CEP/telefone, criar uma função única e a reutilizar). Os dois apps devem ter o mesmo comportamento; extrair a lógica de formulário/validação para um módulo que não duplique regras (o desenvolvedor decide se compartilha o arquivo ou espelha, e registra).
Diferenças do Admin:
- Título: "Dados de faturamento". Subtítulo: "Usados pela Lottus para emitir notas fiscais e boletos deste fundo. O próprio fundo também edita estes dados no Partners."
- Rodapé `.small.muted`: "Última alteração em dd/mm/aaaa às HH:MM." (de `updated_at`; sem nome de quem alterou: a RPC não devolve; a trilha fica em `funder_changes`, ação `billing_profile_saved`; se o Admin tiver tela de auditoria, o rótulo `billing_profile_saved` deve ser incluído no mapa de rótulos de `partners.js` linha 14 ("alterou dados de faturamento de um parceiro")).

### Leitura e edição por permissão
- A RPC get só devolve dados a quem tem o nível de leitura; quem não tem recebe o erro de `_staff` (`forbidden`/`insufficient_level`): mostrar `.note-box` "Seu nível de acesso não permite ver os dados de faturamento." sem formulário.
- `bo_billing_profile_get` não informa `can_edit`. Regra: abrir em modo **leitura** (campos como texto, `dl.lines` existente) com o botão **Editar** (`.btn.secondary`) visível para quem o front considera com permissão provável (`can(me, 'approver')` se o helper existir com este nível; ajustar no mesmo ponto onde o nível real for confirmado, ver suposição do SQL). Ao clicar Editar, os campos viram inputs; **Salvar** (`.btn`, única ação principal) e **Cancelar** (`.btn.ghost`).
- Se a RPC recusar na gravação (`forbidden` ou `insufficient_level`): `.error-box` "Seu nível de acesso não permite alterar os dados de faturamento." mantendo valores e voltando ao modo leitura ao fechar; sem perda do que foi digitado (a pessoa pode copiar).
- Quem não vê "Editar" vê só leitura e `.small.muted` "Alteração: peça a quem tenha nível de aprovação."
- Perfil inexistente: modo leitura mostra `.note-box` "O fundo ainda não preencheu os dados de faturamento." e o botão Editar (para staff com permissão) abre o formulário vazio. Nesse caso nunca preencher com `funders.*` automaticamente.
- Estados: carregando (esqueleto + `aria-busy`), erro de rede ("Não foi possível carregar os dados de faturamento." + "Tentar de novo"), validação por campo (mesmos textos da tabela do item 1), salvando, sucesso (toast "Dados de faturamento salvos." e retorno ao modo leitura com os valores normalizados), `funder_not_found` ("Fundo não encontrado."). Sucesso do Admin não afeta o banner do Partners (outro app); ao próximo carregamento do fundo o banner some.
- Confirmação: não há ação destrutiva; não há botão de apagar perfil (sem RPC de remoção).

---
## 4) Responsivo, teclado, rótulos, foco, contraste
- Larguras: 320, 375, 768, 1024, 1440, 1920, 2560 px, sem corte e sem rolagem horizontal (`documentElement.scrollWidth <= innerWidth`). Observação do app: abaixo de 760 px o Partners mostra "Acesse pelo computador"; 320 e 375 valem para o componente (padrão da Marca) e para o Admin. Grade `.grid-2` com `minmax(min(320px,100%),1fr)`: 1 coluna até ~700 px, 2 colunas acima; UF e Número ficam estreitos em ≥768 px (grade `.fgrid` 3 colunas: CEP, UF, Número em linha curta). Em 2560 px o formulário fica em contêiner de largura máxima 960 px, alinhado à esquerda (como a aba Marca no 768), sem esticar campos.
- Textos longos (e-mail de 120 caracteres, razão social de 150): `overflow-wrap:anywhere`, `min-width:0` nos itens da grade; `input` com `width:100%`.
- Teclado: ordem do Tab = ordem visual (e-mails, razão social, CNPJ, IM, endereço na ordem listada, contato, Salvar, Descartar). Sem armadilha de foco; Enter só envia no botão; Esc não faz nada na aba (não é modal). Foco visível padrão do app em todo controle (não remover outline). Setas nas abas de Configurações já existentes.
- Rótulos: todo campo com `<label for>` visível (nunca só placeholder); placeholders só como exemplo ("00.000.000/0000-00", "12345-678", "(11) 91234-5678", "financeiro@empresa.com.br"); obrigatórios marcados com texto: rótulos dos opcionais dizem "(opcional)"; obrigatório não tem asterisco colorido (sem depender de cor). `autocomplete` como na seção 1.
- Erros: `.ferr` com `role="alert"`, `aria-invalid="true"` e `aria-describedby` no campo; foco no primeiro erro ao salvar; não mover o foco em validação durante digitação.
- Contraste: usar tokens existentes (texto `--ink`/`--muted`, erro `--danger` sobre fundo claro e escuro); ≥4,5:1 para texto, ≥3:1 para borda de controle; estados de erro com texto e ícone ("!"), não só cor; vale no tema escuro (`prefers-color-scheme`).
- Alvos ≥44 px (Remover, Adicionar, Salvar, Dispensar, Editar). `prefers-reduced-motion`: sem animação além do esqueleto estático.
- Idioma: tudo em PT-BR; números e datas em padrão brasileiro (dd/mm/aaaa, HH:MM); nenhum texto jurídico novo. Itens com `[preencher]`: nenhum texto jurídico/LGPD foi inventado; se o jurídico quiser uma frase de consentimento ou de uso dos dados na tela, será: "[preencher: texto jurídico sobre o uso dos dados de faturamento]" (pendência P2).
- Segurança de front: todo valor vindo da RPC passa por `esc()` antes de entrar em HTML (inclusive atributos `value`); nada de `innerHTML` com dado cru; sem script inline (CSP); sem consulta externa de CEP/CNPJ (nenhum fetch fora do Supabase).

## Pendências para o Yuri (decisão de produto, não bloqueiam a especificação)
- P1: pré-preencher razão social/CNPJ/endereço a partir do cadastro do fundo (`funders.*`)? Recomendação: não pré-preencher nesta etapa (dado distinto, regra 6); pode ser um botão "Usar dados do cadastro do fundo" na Etapa B.
- P2: texto jurídico/LGPD sobre uso dos dados de faturamento: `[preencher]`.
- P3: nível do Admin que pode editar (analyst lê, approver edita é suposição do SQL): confirmar com a produção.
- P4: CNPJ alfanumérico: a máscara compartilhada aceita letras e o banco só aceita números; confirmar se o fundo pode ter CNPJ alfanumérico (futuro) antes de mudar o banco.

---
## 5) Critérios de aceite testáveis (para o verificador)
Ambiente: banco local ou branch com a migração aplicada; dois usuários de teste no mesmo fundo (admin e não admin, ex.: Consulta), um usuário de outro fundo, um staff Lottus com nível aprovador e outro sem nível.

Partners, aba
1. AC1 `#/config/faturamento` abre pela aba "Faturamento", posicionada entre Contabilidade e Política de crédito; recarregar a página na rota mantém a aba.
2. AC2 Fundo sem perfil: aparece o aviso de vazio, formulário vazio com 1 linha de e-mail, nenhum campo pré-preenchido.
3. AC3 Adicionar e-mails até 5: o 5º é criado e o botão fica desabilitado com "Limite de 5 e-mails"; é impossível criar o 6º (por clique e por Enter). O contador mostra "5 de 5".
4. AC4 Remover: o foco vai ao campo anterior e o contador atualiza; remover a última linha deixa 1 linha vazia.
5. AC5 Foco: ao adicionar, o foco vai ao novo campo.
6. AC6 E-mail inválido ("a@b") mostra erro na linha, não envia chamada de rede; e-mail com maiúsculas é gravado em minúsculas; duplicado digitado duas vezes é gravado uma vez e o usuário é avisado.
7. AC7 CNPJ inválido (dígito errado, ex. 11.111.111/1111-11) mostra "CNPJ inválido..." no campo, com foco nele; CNPJ válido salva e volta mascarado.
8. AC8 CEP com menos de 8 dígitos mostra erro no campo; a máscara formata `12345-678`; nenhuma requisição a serviço externo (verificar na aba Rede: só Supabase).
9. AC9 Telefone com menos de 10 dígitos mostra "Telefone inválido..."; vazio é aceito.
10. AC10 Campos obrigatórios vazios mostram "Obrigatório." em cada um e o foco vai ao primeiro; UF só aceita as 27 siglas.
11. AC11 Campo com `<` ou acima do limite mostra erro de texto; `<script>` digitado nunca executa ao recarregar (aparece como texto ou é recusado).
12. AC12 Salvar com sucesso: toast "Dados de faturamento salvos.", valores normalizados reaparecem, "Atualizado em dd/mm/aaaa", Salvar desabilitado sem alteração, foco no botão. Recarregar mantém tudo.
13. AC13 Salvar duas vezes seguidas (duplo clique rápido): uma só chamada em andamento; a segunda tentativa sem alteração fica desabilitada; sem erro e sem registro duplicado de e-mails; com alteração, atualiza normalmente.
14. AC14 Salvando: botão em "Salvando…" e campos desabilitados; erro simulado de rede (offline no navegador) mostra a mensagem de rede, mantém os valores e permite tentar de novo.
15. AC15 Leitura com erro de rede (offline ao abrir): `.error-box` com "Tentar de novo" que funciona ao voltar a conexão.
16. AC16 Membro não admin (Consulta/Aprovador sem `is_admin`): vê os dados, todos os campos desabilitados, sem Salvar/Adicionar/Remover e com o aviso "Só administradores do fundo alteram..."; chamada direta de `partner_billing_profile_save` pelo console devolve `forbidden`.
17. AC17 Anônimo e usuário de outro fundo: não leem nem gravam o perfil do fundo alheio (isolamento por `funder_id`); troca de fundo no seletor recarrega os dados do fundo ativo.
18. AC18 Trocar de aba com alteração pendente pede confirmação "Sair sem salvar?"; "Continuar editando" mantém tudo.

Banner
19. AC19 Admin do fundo com `complete=false`: o banner aparece acima do conteúdo em todas as telas do portal, com link "Completar dados" que abre a aba; não aparece para membro não admin nem para fundo completo.
20. AC20 Dispensar esconde o banner naquela sessão (sobrevive a trocar de tela, não a nova sessão) e o foco vai ao conteúdo; a aba continua mostrando o aviso de incompleto.
21. AC21 Após Salvar com perfil completo, o banner some sem recarregar a página; em novo login não reaparece.
22. AC22 Falha ao consultar o perfil não mostra banner nem trava o portal.
23. AC23 Banner respeita `role=status`, ordem de leitura, link com nome acessível, alvos ≥44 px; convive com `routing-banner` e `pause-banner` sem sobrepor.

Admin
24. AC24 Ficha do fundo mostra a aba "Faturamento" entre Condições e Acesso; a rota `#/parceiros/<id>/faturamento` abre direto; "Pronto para operar" não é afetado.
25. AC25 Staff com nível de leitura vê os dados em modo leitura; sem nível, vê a mensagem de acesso e nenhum dado; estado vazio mostra "O fundo ainda não preencheu...".
26. AC26 Staff com nível de escrita: Editar → Salvar grava (mesmos campos, máscaras e erros da tabela); Cancelar volta sem gravar; staff sem nível de escrita que force a chamada recebe `forbidden`/`insufficient_level` e vê a mensagem, com os valores mantidos.
27. AC27 `funder_not_found` com id inexistente mostra "Fundo não encontrado."
28. AC28 O que o Admin grava aparece no Partners (e vice-versa); `funder_changes` registra `billing_profile_saved` só com nomes de campos, sem e-mail/CNPJ/telefone.

Transversais
29. AC29 Capturas por largura (`node scripts/smoke.mjs <app> --shots <pasta>`) em 320, 375, 768, 1024, 1440, 1920 e 2560 px: aba Faturamento (vazio, preenchido, erro de campo, somente leitura) e banner; sem rolagem horizontal nem corte; tema claro e escuro.
30. AC30 Teclado completo (Tab/Shift+Tab/Enter/Espaço) sem mouse: preencher, adicionar/remover e-mail, salvar, dispensar banner; foco sempre visível; ordem lógica; leitor de tela anuncia erros e o contador.
31. AC31 Contraste dos textos de ajuda, erros e banner ≥4,5:1 nos dois temas.
32. AC32 `node scripts/check.mjs` passa (sintaxe, links, CSP sem script inline, sem segredos); a mudança em `mask.js` (tipo `cep`) é reverificada nas telas que já usam `B.mask` (regra 14).
33. AC33 Todos os textos em PT-BR, data em dd/mm/aaaa, nenhum texto jurídico inventado (`[preencher]` onde faltar).
