/* Lottus Invest, Informe (ano-calendário): textos da tela, num lugar só.
   AVISO é obrigatório e fica sempre visível (e no papel) enquanto o informe não for validado por quem o Yuri indicar (pendência I-003). Nada de alíquota, código de declaração ou texto jurídico aqui:
   só rótulos do que existe no banco. Os rótulos do grupo B aguardam revisão do jurídico (pendência I-047/I-050). */
const dtBr = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');

export const TXI = Object.freeze({
  titulo: 'Informe de rendimentos',
  nav: 'Informe',
  aviso: 'Documento informativo, sem valor fiscal oficial.',
  ano: 'Ano-calendário',
  carregando: 'Carregando o informe…',
  imprimir: 'Imprimir ou salvar em PDF',
  vazio: 'Não há saldo nem movimentos neste ano.',
  periodoParcial: (ate) => `Ano em andamento: valores até ${dtBr(ate)}.`,
  periodo: (ano, ate, parcial) => (parcial ? `Ano-calendário ${ano}, de 01/01/${ano} a ${dtBr(ate)}` : `Ano-calendário ${ano}, de 01/01/${ano} a 31/12/${ano}`),
  posicaoEm: (iso) => `Saldo em ${dtBr(iso)}`,
  totalFundo: 'Total do fundo',
  totalGeral: 'Total de todos os fundos',
  grupoSaldos: 'Saldos',
  grupoAportes: 'Aportes no ano',
  grupoResgates: 'Resgates pagos no ano',
  grupoJuros: 'Juros pagos no ano',
  aportes: 'Valor aportado',
  quantidade: (n) => (n === 1 ? '1 operação' : `${n} operações`),
  bruto: 'Valor bruto',
  custo: 'Custo (valor aplicado resgatado)',
  excedente: 'Valor acima do custo',
  iof: 'IOF registrado',
  ir: 'IR registrado',
  liquido: 'Valor líquido',
  semData: (n) => (n === 1 ? '1 operação paga sem data não entrou nos valores.' : `${n} operações pagas sem data não entraram nos valores.`),
  truncou: (n) => `Mostrando as primeiras ${n} séries. Os totais incluem todas.`,
  notaRegistro: 'IOF e IR aparecem como estão registrados em cada pagamento; o Lottus Invest não calcula imposto.',
  semAno: 'Escolha um ano.',
});
