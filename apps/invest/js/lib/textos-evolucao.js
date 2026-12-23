/* Lottus Invest, Evolução (Parte 3): textos da tela, num lugar só.
   Grupo A: rótulos e estados de interface. Grupo B (E-T01 a E-T09): textos que dependem do Yuri ou do jurídico.
   ATENÇÃO, PROVISÓRIO: os valores do grupo B abaixo são as PROPOSTAS NEUTRAS do design (design-parte-3-evolucao.md, seção 7.2), usadas como texto aprovado
   provisório por decisão do Maestro. Aguardam aprovação do Yuri (docs/agente/invest/pendencias.md, itens E-T01 a E-T09). Para retirar um texto da tela, troque por null:
   o componente que recebe null não renderiza o bloco (E-T01 null desliga a rota). Nunca "[preencher]" na tela. */

export const TXE = Object.freeze({
  /* ---- grupo A ---- */
  titulo: 'Evolução',
  periodo: 'Período',
  serie: 'Série',
  todasSeries: 'Todas as séries',
  periodos: Object.freeze([['6m', '6 meses'], ['12m', '12 meses'], ['24m', '24 meses'], ['all', 'Desde o primeiro aporte']]),
  mes: 'Mês',
  quantidade: 'Quantidade',
  aportes: 'Aportes',
  resgates: 'Resgates (valor líquido)',
  juros: 'Juros pagos (valor líquido)',
  totalPeriodo: 'Total do período',
  movimentosEm: 'Movimentos em',
  posicaoEm: 'Posição em',
  semPosicao: 'Sem posição',
  semInformacao: 'Sem informação',
  naoSeAplica: 'Não se aplica',
  carregando: 'Carregando a evolução…',
  semPosicaoPeriodo: 'Sem posição neste período.',
  valoresPorMes: 'Valores por mês',
  verEvolucao: 'Ver evolução',
  mostrarMais: (n) => `Mostrar mais (${n})`,
  mostrarMenos: 'Mostrar menos',
  truncouPontos: (n) => `Mostrando os últimos ${n} meses.`,
  truncouSeries: (n) => `Mostrando as primeiras ${n} séries.`,
  janelaGrafico: (k, n) => `Gráfico com os últimos ${k} de ${n} meses. A tabela traz todos.`,

  /* ---- grupo B (PROVISÓRIO, a aprovar pelo Yuri; null = fora da tela) ---- */
  valor: 'Valor da posição', /* E-T01, bloqueante: null desliga a rota */
  aplicado: 'Valor aplicado', /* E-T02 */
  defAplicado: 'Valor aplicado: soma dos aportes pagos, menos o valor aplicado correspondente aos resgates pagos, até a data de cada ponto.', /* E-T03 */
  notaPosicao: (dataBr) => `Posição informada pelo fundo em ${dataBr}.`, /* E-T04 */
  explicaPagamento: 'Pagamentos de juros e resgates saem da posição: o valor da posição pode mudar na data do pagamento.', /* E-T05 */
  resgatePendente: (n) => (n === 1 ? 'Há 1 resgate pendente.' : `Há ${n} resgates pendentes.`) + ' Esta tela considera só os pagamentos já realizados; o Painel considera também a quantidade pendente, por isso os valores podem diferir.', /* E-T06 */
  ajusteRetroativo: 'Valores de datas anteriores podem ser ajustados pelo fundo.', /* E-T07 */
  encerrada: 'Encerrada', /* E-T08 */
  semData: (n) => (n === 1 ? '1 movimento pago sem data de pagamento não aparece nesta tela.' : `${n} movimentos pagos sem data de pagamento não aparecem nesta tela.`), /* E-T09 */
});

/* a rota só existe com o rótulo E-T01 aprovado */
export const evolucaoDisponivel = () => typeof TXE.valor === 'string' && TXE.valor.length > 0;
