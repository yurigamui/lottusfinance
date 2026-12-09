/* Lottus Partners — catálogo único das variáveis dos modelos de contrato: B.CONTRACT_VARS.
   Cada item: { key, label, group, kinds, example }.
   kinds = para quais finalidades a variável é gerada: 'termo_operacao' (cessão, nota comercial, CCB), 'contrato_mae', 'boletim'.
   A paridade com termVars()/masterVars() (docsmk.js) e com as variáveis dos boletins é conferida em scripts/test-docmark.mjs.
   Os exemplos são valores fictícios, só para orientar quem escreve o modelo (nunca dados reais). */
(function () {
  'use strict';
  const B = (window.BO = window.BO || {});
  const T = ['termo_operacao'], TM = ['termo_operacao', 'contrato_mae'], BL = ['boletim'], TB = ['termo_operacao', 'boletim'];
  const G = { ced: 'Cedente e emitente', fundo: 'Fundo (cessionária e titular)', esc: 'Escriturador', sac: 'Sacado', op: 'Operação e valores', par: 'Parcelas e prazos', dat: 'Datas e local', bf: 'Fundo (boletim)', bi: 'Investidor (boletim)', bs: 'Subscrição e resgate' };
  const CNPJ = '00.000.000/0001-00', CPF = '000.000.000-00', END = 'Rua Exemplo, nº 100, Centro, São Paulo/SP, CEP 00000-000';
  const QUAL = 'Empresa Exemplo Ltda, pessoa jurídica de direito privado, com sede em ' + END + ', inscrita no CNPJ/ME sob o nº ' + CNPJ + ';';
  const v = (key, label, group, kinds, example) => ({ key, label, group, kinds, example });

  const LIST = [
    v('cedente_razao', 'Razão social do cedente', G.ced, TM, 'Empresa Exemplo Ltda'),
    v('cedente_cnpj', 'CNPJ do cedente', G.ced, TM, CNPJ),
    v('representante_nome', 'Nome do representante do cedente', G.ced, TM, 'Maria Exemplo'),
    v('representante_cpf', 'CPF do representante do cedente', G.ced, TM, CPF),
    v('emitente_razao', 'Razão social do emitente', G.ced, T, 'Empresa Exemplo Ltda'),
    v('emitente_cnpj', 'CNPJ do emitente', G.ced, T, CNPJ),
    v('emitente_email', 'E-mail do emitente', G.ced, T, 'contato@exemplo.com.br'),
    v('emitente_qualificacao', 'Qualificação completa do emitente', G.ced, T, QUAL),
    v('avalistas_qualificacao', 'Qualificação dos avalistas', G.ced, T, 'Maria Exemplo, inscrita no CPF sob o nº ' + CPF + ', na qualidade de Avalista (“Avalista”);'),

    v('cessionaria_razao', 'Razão social da cessionária', G.fundo, TM, 'Fundo Exemplo FIDC'),
    v('cessionaria_cnpj', 'CNPJ da cessionária', G.fundo, TM, CNPJ),
    v('cessionaria_endereco', 'Endereço da cessionária', G.fundo, TM, END),
    v('titular_razao', 'Razão social do titular', G.fundo, T, 'Fundo Exemplo FIDC'),
    v('titular_cnpj', 'CNPJ do titular', G.fundo, T, CNPJ),
    v('titular_endereco', 'Endereço do titular', G.fundo, T, 'com sede em ' + END),
    v('titular_qualificacao', 'Qualificação completa do titular', G.fundo, T, 'Fundo Exemplo FIDC, com sede em ' + END + ', inscrito no CNPJ/ME sob o nº ' + CNPJ + ';'),

    v('escriturador_qualificacao', 'Qualificação completa do escriturador', G.esc, T, QUAL),
    v('escriturador_resumo', 'Resumo do escriturador (razão, sede e CNPJ)', G.esc, T, 'Escriturador Exemplo S.A., com sede em ' + END + ', inscrita no CNPJ/ME sob o nº ' + CNPJ),
    v('escriturador_email', 'E-mail do escriturador', G.esc, T, 'escrituracao@exemplo.com.br'),

    v('sacado_razao', 'Razão social do sacado', G.sac, T, 'Cliente Exemplo S.A.'),
    v('sacado_cnpj', 'CNPJ do sacado', G.sac, T, CNPJ),

    v('operacao_numero', 'Número da operação', G.op, T, 'A1B2C3D4'),
    v('numero_emissao', 'Número da emissão', G.op, T, '1'),
    v('serie', 'Série', G.op, T, '1ª emissão · série única'),
    v('valor_face', 'Valor de face', G.op, T, 'R$ 100.000,00'),
    v('valor_liquido', 'Valor líquido', G.op, TB, 'R$ 95.000,00'),
    v('valor_total', 'Valor total', G.op, TB, 'R$ 95.000,00'),
    v('valor_total_extenso', 'Valor total por extenso', G.op, T, 'noventa e cinco mil reais'),
    v('taxa_mensal', 'Taxa mensal', G.op, T, '2,50%'),
    v('juros_texto', 'Juros (taxa e extenso)', G.op, T, '2,50% a.m. (dois vírgula cinquenta por cento ao mês)'),
    v('pagamento_juros_texto', 'Texto do pagamento de juros', G.op, T, 'com pagamento das parcelas nas datas indicadas no Plano de Pagamento (Anexo II).'),
    v('indexadores', 'Opções de indexador', G.op, T, '(X) Sem correção monetária'),
    v('destinacao', 'Destinação dos recursos', G.op, T, 'capital de giro da Emitente'),
    v('liquidacao', 'Forma de liquidação', G.op, T, 'Pix da emissora: exemplo@exemplo.com.br'),
    v('multa_mora', 'Multa por mora', G.op, TM, '2%'),
    v('juros_mora', 'Juros de mora', G.op, TM, '1%'),

    v('numero_parcelas', 'Número de parcelas', G.par, T, '12'),
    v('parcelas_tabela', 'Lista de parcelas', G.par, T, '1) 10/01/2027 — R$ 8.000,00'),
    v('primeiro_vencimento', 'Primeiro vencimento', G.par, T, '10/01/2027'),
    v('ultimo_vencimento', 'Último vencimento', G.par, T, '10/12/2027'),
    v('prazo_meses', 'Prazo em meses', G.par, T, '12'),
    v('tabela_tranches', 'Tabela de tranches', G.par, T, '(tabela: tranche, data de liberação e valor)'),
    v('tabela_desembolso', 'Tabela de desembolso', G.par, T, '(tabela: tranche, data de liberação e valor)'),
    v('tabela_pagamentos', 'Tabela de pagamentos', G.par, T, '(tabela: parcela, vencimento e valor)'),

    v('data_extenso', 'Data de hoje por extenso', G.dat, TM, '8 de dezembro de 2026'),
    v('data_emissao_extenso', 'Data de emissão por extenso', G.dat, T, '8 de dezembro de 2026'),
    v('data_vencimento_extenso', 'Data de vencimento por extenso', G.dat, T, '10 de dezembro de 2027'),
    v('local_emissao', 'Local de emissão', G.dat, T, 'o município de São Paulo, estado de SP'),
    v('local_pagamento', 'Local de pagamento', G.dat, T, 'São Paulo/SP, em conta do titular da Nota Comercial'),
    v('local_data_extenso', 'Local e data por extenso', G.dat, T, 'São Paulo/SP, 8 de dezembro de 2026'),
    v('local_data_curto', 'Local e data (com ponto final)', G.dat, T, 'São Paulo/SP, 8 de dezembro de 2026.'),
    v('foro', 'Foro (cidade/UF)', G.dat, TM, 'São Paulo/SP'),

    v('fundo_razao', 'Razão social do fundo', G.bf, BL, 'Fundo Exemplo FIDC'),
    v('fundo_cnpj', 'CNPJ do fundo', G.bf, BL, CNPJ),
    v('investidor_nome', 'Nome do investidor', G.bi, BL, 'Investidor Exemplo'),
    v('investidor_documento', 'CPF ou CNPJ do investidor', G.bi, BL, CPF),
    v('investidor_endereco', 'Endereço do investidor', G.bi, BL, END),
    v('quantidade', 'Quantidade de cotas ou debêntures', G.bs, BL, '100'),
    v('pu', 'Preço unitário (PU)', G.bs, BL, 'R$ 1.000,00'),
    v('valor_bruto', 'Valor bruto do resgate', G.bs, BL, 'R$ 100.000,00'),
    v('iof', 'IOF', G.bs, BL, 'R$ 0,00'),
    v('ir', 'Imposto de renda', G.bs, BL, 'R$ 0,00'),
    v('data_resgate', 'Data do resgate', G.bs, BL, '8 de dezembro de 2026'),
  ];

  /* qualquer texto vira minúsculo e sem acento: a busca ignora caixa e acentuação */
  const fold = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const HAY = LIST.map((x) => fold(x.label) + ' ' + x.key);
  const forKind = (finalidade) => (finalidade ? LIST.filter((x) => x.kinds.indexOf(finalidade) >= 0) : LIST.slice());

  B.CONTRACT_VARS = LIST;
  /* chaves válidas para a finalidade ('termo_operacao' | 'contrato_mae' | 'boletim'); sem finalidade, todas */
  B.contractVarKeys = (finalidade) => forKind(finalidade).map((x) => x.key);
  /* { chave: valor fictício } da finalidade */
  B.contractVarExample = (finalidade) => { const o = {}; forKind(finalidade).forEach((x) => { o[x.key] = x.example; }); return o; };
  /* Busca pura: cada palavra digitada precisa aparecer no rótulo ou na chave (sem caixa nem acento). Mantém a ordem do catálogo (e dos grupos). */
  B.searchVars = (q, finalidade) => {
    const terms = fold(q).replace(/[{}]/g, ' ').split(/\s+/).filter(Boolean);
    return LIST.filter((x, i) => (!finalidade || x.kinds.indexOf(finalidade) >= 0) && terms.every((t) => HAY[i].indexOf(t) >= 0));
  };
  /* finalidade a partir do tipo do modelo (contratos.js) */
  B.contractPurpose = (kind) => (kind === 'contrato_mae' ? 'contrato_mae' : /^boletim_/.test(kind) ? 'boletim' : 'termo_operacao');
})();
