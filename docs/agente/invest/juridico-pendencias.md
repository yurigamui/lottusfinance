# Lacunas jurídicas do Lottus Invest (minutas de 23/12/2026)

Cada linha é uma pergunta exata ao Yuri. Enquanto não respondida, o campo fica `[preencher]` nas minutas em `docs/agente/invest/juridico/` e **nada é publicado** (nenhuma minuta foi revisada por advogado). Relacionadas: I-003, I-008, I-014, I-033, I-047, P2-03, P2-05, P3-11.

| Cód. | Onde aparece | Pergunta ao Yuri |
| --- | --- | --- |
| J-01 | Termos, Política, e-mail | Qual a razão social completa da empresa que opera o Lottus Invest? |
| J-02 | Termos, Política, e-mail | Qual o CNPJ dessa empresa? |
| J-03 | Termos, Política, e-mail | Qual o endereço da sede para constar nos documentos? |
| J-04 | Termos, e-mail, config | Qual o e-mail de suporte do Lottus Invest (`supportEmail`) e o remetente do e-mail de convite? |
| J-05 | Política, e-mail | Quem é o encarregado (DPO), nome completo e se é interno ou terceirizado? |
| J-06 | Política, e-mail | Qual o e-mail do canal do titular de dados (pode ser o mesmo do DPO)? |
| J-07 | Termos | Qual o foro de eleição (comarca) para os Termos? |
| J-08 | Política | Qual prazo interno de resposta a pedidos de titulares a adotar (o advogado confirma o limite legal)? |
| J-09 | Política | Por quanto tempo guardar: cadastro, posições e movimentos, aceites, logs, convites não usados? (o advogado indica o mínimo legal) |
| J-10 | Política | Quais fornecedores tratam dados (hospedagem/banco/autenticação, hoje Supabase; provedor de e-mail/SMTP) e em que país ficam os servidores? Há contrato com cláusulas de proteção de dados? |
| J-11 | Termos, Política, avisos | Qual é o papel de cada empresa (Lottus, fundo, emissora, securitizadora, administradora)? Quem é controlador dos dados do investidor? Qual o enquadramento da Lottus perante a CVM e se a B3 impõe alguma regra de divulgação? |
| J-12 | Termos, Política | Qual o identificador e a data de vigência da primeira versão (ex.: `2026-12-v1`), para `invest_legal_versions` e `config.js`? |
| J-13 | Política | Quais logs são de fato gravados (inclusive IP e dispositivo, pelo Supabase e pela hospedagem) e há tratamento de CPF/CNPJ internamente, para qual finalidade? |
| J-14 | Termos | O segundo fator (TOTP) será obrigatório ou opcional para todos os investidores? |
| J-15 | Termos, Política | Como conciliar pedido de exclusão da conta com a guarda dos aceites (I-014: `ON DELETE RESTRICT`)? Anonimizar, manter pelo prazo legal, ou outra regra? |
| J-16 | Avisos, Termos | Quem valida o informe de rendimentos (contador/jurídico) e qual o documento oficial que o investidor deve usar? Mantém "documento informativo, sem valor fiscal oficial"? |
| J-17 | Avisos, Termos | Qual a definição de "rendimento" (com juros pagos, IR e IOF) e o rótulo: bruto ou líquido de tributos? |
| J-18 | Termos, Avisos | Pode exibir taxa e indexador contratuais da série ao investidor? (padrão: não) |
| J-19 | Termos, Avisos | Cotas de FIDC aparecem no Invest? (padrão: não) |
| J-20 | E-mail | Pode citar nome do fundo e a palavra "debêntures" no e-mail do convite? Quem coletou o e-mail do investidor, e com qual base? |
| J-21 | Termos, Política | Como tratar menores, incapazes, procuradores e pessoas jurídicas como titulares do acesso? |
| J-22 | Termos, e-mail | Confirmar a validade do convite (rascunho usa 14 dias). |
| J-23 | Termos | Qual antecedência e forma de aviso ao alterar os Termos? |
| J-24 | Política | Qual o fluxo interno e quem comunica incidentes de segurança ao titular e à autoridade? |
| J-25 | Política | O Portal usa cookies ou armazenamento local além do necessário para a sessão? (levantar com o desenvolvedor) |
| J-26 | Termos | Qual a política de limitação de responsabilidade, considerando se há relação de consumo? |
| J-27 | Termos | A Lottus é titular das marcas e do software? Há registro de marca? |
| J-28 | Termos | A Lottus assume algum compromisso de disponibilidade (SLA)? |
| J-29 | Todos | Qual advogado (ou escritório) fará a revisão e em que data? Nada vai à produção antes dela e do OK do Yuri. |

## Observações
- Nenhuma minuta cita artigo de lei, norma da CVM ou da B3, nem prazo legal; isso é do advogado.
- Publicação exige: revisão humana, OK do Yuri, versão inserida em `invest_legal_versions` e `config.js` (`termsUrl`, `privacyUrl`, versões) ao mesmo tempo (I-032, I-033), e migração do e-mail (I-008) à parte.
