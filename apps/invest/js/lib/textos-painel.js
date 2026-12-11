/* Lottus Invest, Painel (Parte 2): textos da tela, num lugar só.
   Chaves com texto aprovado (interface, sem juízo financeiro ou jurídico) têm valor; chaves que dependem do Yuri ou do jurídico valem null
   e o componente que as recebe NÃO renderiza o bloco (nunca "[preencher]" na tela). Para liberar uma, é só preencher aqui depois da aprovação.
   Propostas neutras provisórias (a aprovar) estão em docs/agente/invest/design-parte-2-painel.md, seção 6.2 (D1 a D9). */

export const TX = Object.freeze({
  /* ---- aprovados (rótulos e estados de interface) ---- */
  titulo: 'Painel',
  carregando: 'Carregando seus investimentos…',
  resumo: 'Resumo',
  valorAtual: 'Valor atual',
  investido: 'Investido',
  posicoes: 'Posições',
  proximos: 'Próximos pagamentos',
  avisos: 'Avisos',
  serie: 'Série',
  quantidade: 'Quantidade',
  puAtual: 'P.U. atual',
  vencimento: 'Vencimento',
  semVencimento: 'Sem vencimento',
  valorLiquido: 'Valor líquido',
  tipo: Object.freeze({ redemption: 'Resgate', interest: 'Pagamento de juros', maturity: 'Vencimento da série' }),
  todosFundos: 'Todos os fundos',
  fundo: 'Fundo',
  vazioResumo: 'Você ainda não tem investimentos neste fundo.',
  vazioPosicoes: 'Nenhuma debênture em posição no momento.',
  vazioProximos: 'Nenhum pagamento previsto.',
  parteErro: 'Não foi possível mostrar esta parte agora.',
  tentar: 'Tentar de novo',
  verAtraso: 'Ver próximos pagamentos',
  mostrarMais: (n) => `Mostrar mais (${n})`,
  mostrarMenos: 'Mostrar menos',
  mostrarTodos: (n) => `Mostrar todos (${n})`,
  linhaFundo: (nome, dataBr) => `Fundo: ${nome}${dataBr ? ' · Posição em ' + dataBr : ''}`,
  linhaTodos: (dataBr) => `Todos os fundos${dataBr ? ' · Posição em ' + dataBr : ''}`,
  truncouPosicoes: (n) => `Mostrando ${n} posições. Os totais acima incluem todas as posições.`,
  truncouProximos: (n) => `Mostrando os primeiros ${n} itens.`,
  /* erros (centralizados; nunca texto cru de servidor) */
  erro: Object.freeze({
    rede: 'Não foi possível carregar agora. Verifique sua conexão.',
    servidor: 'O serviço está com problema agora. Tente de novo em instantes.',
    geral: 'Não foi possível carregar agora. Tente de novo.',
    termosIndisponiveis: 'Não foi possível abrir o painel agora. Tente de novo mais tarde.',
  }),

  /* ---- dependem do Yuri ou do jurídico: null = fora da tela (D1 a D9) ---- */
  rotuloRendimento: null, /* D1: cartão "Rendimento" (P2-03) */
  rotuloJurosPagos: null, /* D1: cartão "Juros pagos" */
  notaPainel: null, /* D2: nota sobre os valores */
  avisoAporte: null, /* D3a: (n, fundo, desdeBr) => texto do aviso subscription_pending */
  avisoAtraso: null, /* D3b: (n, fundo, desdeBr) => texto do aviso payment_overdue */
  marcaItemAtrasado: null, /* D4: marca do item de pagamento com data prevista vencida */
  marcaSerieVencida: null, /* D5: marca de série com vencimento passado */
  vazioExplicado: null, /* D6: vazio com explicação e posição encerrada com rendimento realizado */
  avisoSerieVencida: null, /* D9: aviso maturity_overdue */
});

/* mensagem de erro do painel por tipo de falha da chamada */
export function textoErro(r) {
  if (r && r.kind === 'terms_unavailable') return TX.erro.termosIndisponiveis;
  if (r && r.kind === 'rede') return r.servidor ? TX.erro.servidor : TX.erro.rede;
  return TX.erro.geral;
}
