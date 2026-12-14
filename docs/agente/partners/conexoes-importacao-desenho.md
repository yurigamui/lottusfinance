# Partners · Conexões · Importação por sistema externo — DESENHO (etapa 2, parte 2)

Status: **só desenho, nenhum código**. Pedido do Yuri: "conectar com um app que traz as operações". Decisões de negócio na seção 6. Nenhum corpo de RPC de produção foi lido (o banco não é acessível desta sessão): o que segue vem do repositório (front `apps/partners/js`, migrações) e está marcado "a confirmar em produção" quando depende de corpo de função.

## 1. Como entra dado hoje (pelo front do Partners)
| Caminho | RPC | O que faz | Proteções vistas no front |
| --- | --- | --- | --- |
| Operação manual (cessão, nota comercial, CCB, fluxo futuro, confissão) | `partner_manual_preview` (simula), `partner_manual_create`, depois `partner_op_attach_nfe` | cria `operations` em análise com cedente, sacado, parcelas, taxa, série (lastro) | prévia sem gravar; NF-e opcional |
| Lote de NF-e (XML) | `partner_nfe_keys_exist` (duplicidade), `partner_xml_import` | uma operação por XML: cria cedente/sacado se novos, parcelas = duplicatas do XML, `nfe {key, number, issued_at}` | chave de 44 dígitos com DV conferido no navegador; erros `nfe_duplicate`, `nfe_invalid`, `series_full`, `invalid_input`; máx. 100 arquivos, 2 MB cada |
| Liberações (tranches) de nota comercial | `partner_op_tranches_set`, `partner_op_tranche_pay` | parcelamento do pagamento da nota; soma das pendentes = líquido menos pagas | soma conferida no front e no banco |
| Posições de debêntures (CSV) | `partner_subs_import(p_rows, p_dry)` | uma linha por integralização já paga; `p_dry` valida; devolve `ok` e `skipped` ("já existiam") | máx. 1.000 linhas; já é idempotente por conteúdo (a confirmar a chave) |
| Extrato bancário (OFX/CSV) | `partner_bank_lines_import(p_account, p_lines[{date, amount, description, fitid}])` | grava linhas e concilia sozinho; devolve `imported`, `matched` | `fitid` (identificador do banco) como chave de duplicidade (a confirmar) |
| Lançamento contábil | `partner_acct_entry_save({date, history, lines})` | partida dobrada manual | exige soma de débitos = créditos (a confirmar no corpo) |
| Pagamento/baixa | `partner_register_payment`, `partner_baixa_lines` | registra Pix/baixa de parcelas | só admin/analista |
Observações: (a) o texto "Importada do termo de emissão" (tranches/lastro) **não aparece no repositório**: vive em dados ou função de produção; consultar antes de qualquer desenho final; (b) `operation_requests` existe (referenciada por `_op_ids`/contrato-mãe) mas seu uso no fluxo de entrada não está no repositório; (c) o front já faz validação pesada (NF-e) que um cliente de API não teria: toda regra precisa estar no banco.

## 2. O que faz sentido um sistema externo enviar (em ordem de valor e baixo risco)
1. **Extrato bancário** (`bank_lines`): maior volume, já tem `fitid`; dado de entrada sem efeito jurídico, só conciliação. **Recomendo começar por aqui** (ou por 2).
2. **Posições/integralizações de debêntures já pagas**: o CSV já existe; é só o mesmo contrato via API (dados do investidor entram, ver LGPD).
3. **Lançamentos contábeis** de um ERP/contador: `partner_acct_entry_save`; risco de duplicar com os lançamentos automáticos do Partners (`_acct_sync`/`_acct_post`).
4. **Operações originadas fora da Lottus** (fundo opera num sistema próprio e quer que o Partners reflita): é o pedido original do Yuri; é o mais arriscado (cria obrigação, cronograma, valor atualizado, contábil, documentos para assinatura).
5. Cadastro de cedentes/sacados (`companies`/`funder_parties`): útil como pré-requisito de 4; dado pessoal.
Fora de escopo proposto: aprovar, pagar, liquidar, estornar, editar contrato, assinar. Esses continuam humanos (pagamento move dinheiro; ver `partner_payout_pix`).

## 3. Escopo `write` das chaves
- Hoje `funder_api_keys.scopes` aceita só `read` (CHECK `scopes <@ array['read']`). Proposta: escopos **granulares**, não um `write` único: `write:extrato`, `write:aportes`, `write:lancamentos`, `write:operacoes`. Cada rota exige o seu; chave de leitura nunca escreve. Alterar o CHECK e a criação (`partner_api_key_create(p_name, p_days, p_scopes)`), com confirmação extra na tela ("esta chave pode gravar").
- Chaves de escrita: validade obrigatória (máx. 365 dias), limite menor por minuto (ex.: 30), IP permitido opcional (lista), e **separadas das de leitura** (não misturar escopos na mesma chave).
- Quem cria: só admin do fundo, com MFA recente (aal2), auditado em `funder_changes`. Quem recebe o efeito: sempre o fundo dono da chave; o corpo nunca informa `funder_id`.
- Rotas novas na função `partners-api` (hoje só GET): `POST /v1/extrato`, `/v1/aportes`, `/v1/lancamentos`, `/v1/operacoes`. A função continua só repassando para uma RPC `service_role` (`fund_api_write(p_key, p_resource, p_body, p_idem)`), que valida tudo no banco.

## 4. Idempotência, validação e fluxo seguro
- **Idempotência**: cabeçalho obrigatório `Idempotency-Key` (≤ 64 caracteres) por requisição, guardado em tabela `fund_api_idem(key_id, idem_key, request_hash, response, created_at)` por 24 h: mesma chave + mesmo corpo devolve a resposta original; mesma chave + corpo diferente = 409. Além disso, **chave natural por registro** (`external_id` do sistema de origem), única por fundo e por tipo (`unique (funder_id, source, external_id)`): reenviar o mesmo registro não duplica nem altera (devolve `already`). No extrato, `fitid`/`external_id` + conta.
- **Lote**: máx. 200 registros por chamada, resposta por linha (`ok`, `skipped`, `erro`), tudo-ou-nada opcional (`atomic=true`). `dry_run=true` valida sem gravar (como o CSV de posições).
- **Validação** (no banco): tipos, tamanhos, datas plausíveis (não futuras demais), valores > 0 e com 2 casas, CNPJ/CPF com dígito, soma das parcelas = valor, série com saldo, NF-e com DV e unicidade (reaproveitar `partner_nfe_keys_exist`), conta/PU/série pertencentes ao fundo. Nenhum campo livre vira HTML ou texto de contrato.
- **Estado de entrada**: operação externa entra **sempre em `pending` (em análise)**, marcada `origin = 'api'` e `source_key_id`, e o fundo aprova/rejeita na tela como qualquer outra; a API **não** aprova nem paga. Extrato entra como linha pendente de conciliação; aporte entra `pending` salvo decisão contrária (pergunta 3).
- **Auditoria**: toda gravação registra chave, `external_id`, hash do corpo e resultado em tabela de eventos (sem o corpo inteiro), retenção 12 meses; botão "desfazer lote" para extrato (remove linhas não conciliadas do lote).
- **Isolamento**: mesmos testes da etapa 1 (chave de A nunca grava em B), mais teste de corrida em `Idempotency-Key` concorrente.
- **Webhook de retorno**: `operation.paid`/`settled` (parte 1) fecha o ciclo: o app externo cria, o fundo aprova e paga, o app é avisado.

## 5. Riscos
1. **Dinheiro e obrigação**: operação criada por API vira cronograma e valor atualizado; erro de taxa/prazo contamina contabilidade e relatórios. Mitigação: entra em análise, sem efeito até aprovação humana.
2. **Duplicidade com lançamentos automáticos** (acct sync) e com NF-e já importada por XML.
3. **Chave vazada com escrita**: dano maior que leitura. Mitigação: escopo granular, validade curta, IP, limite, alerta ao admin por e-mail a cada uso de chave nova/IP novo.
4. **Dado pessoal** (investidor, sacado, cedente) vindo de terceiros: LGPD, base legal e quem é controlador; precisa de decisão jurídica.
5. **Regras só no front**: hoje parte da validação (NF-e) vive no navegador; a API não tem esse filtro, tudo tem de ser replicado no banco (custo real da parte 2).
6. **Carga**: lote de 200 operações com cálculo de cronograma; medir antes (meta de desempenho).
7. **Corpo das RPCs de produção não lido**: o desenho pode divergir do que `partner_manual_create`/`partner_xml_import` realmente exigem; reaproveitar essas RPCs por dentro (chamando-as com identidade de membro, como `_api_updated_values`) é possível mas frágil; preferível extrair a lógica em função interna comum.

## 6. Perguntas ao Yuri (decisões de negócio), com recomendação
1. **Qual caso vem primeiro?** Recomendo extrato bancário (menor risco, valor imediato), depois posições de debêntures; operações externas por último.
2. **O app externo que "traz as operações" é de quem?** Do próprio fundo (ERP/originador) ou de um parceiro da Lottus? Muda a autenticação (chave do fundo vs. api_partners) e o contrato.
3. **Operação vinda de fora entra em análise (recomendado) ou já aprovada?** Aprovada automática só com regra explícita (valor máximo, cedente já aprovado).
4. **Quem pode criar chave de escrita?** Recomendo só admin do fundo com MFA; confirmar se analista também pode.
5. **Limites comerciais**: a escrita por API é recurso de plano pago/extra? Quantas chamadas/lote por mês? (preço e plano são decisão sua; não inventei valores: `[preencher]`.)
6. **LGPD**: o fundo é o controlador dos dados que envia? Precisamos de cláusula/termo no aceite da chave de escrita (texto jurídico `[preencher]`).
7. **Aporte (integralização) por API**: aceitar só `paid` (histórico) ou também `pending` com confirmação humana? CVM/B3: há obrigação de registro que a API não pode contornar?
8. **Desfazer**: aceita apagar lote de extrato não conciliado? (apagar dados é decisão sua.)
9. **Contabilidade**: lançamento externo pode coexistir com os automáticos, ou o fundo escolhe "contador externo" e desliga o automático?
10. **Prazo de retenção** da auditoria de escrita (sugeri 12 meses) e do corpo de requisições (sugeri não guardar).

## 7. Passos de construção sugeridos (quando aprovado)
(1) migração: escopos granulares + `fund_api_idem` + tabela de origem; (2) `fund_api_write` só para o caso escolhido, com `dry_run`; (3) rota POST na `partners-api` com `Idempotency-Key`; (4) tela em Conexões para chaves de escrita e log de importações; (5) testes de isolamento, idempotência concorrente e carga; (6) verificação independente (`verificador` + `auditor-dados`), pois toca dinheiro e dado pessoal.
