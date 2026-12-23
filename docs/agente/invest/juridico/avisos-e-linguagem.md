> **MINUTA, NÃO REVISADA POR ADVOGADO, NÃO PUBLICAR**

# Avisos do informe, rodapés do Painel e Evolução, e guia de linguagem

Minuta v0.1 · 23/12/2026. Atende às pendências I-003, I-047, P2-03, P2-13, P3-11. Nenhum texto abaixo está aprovado: ao ser aprovado, vai para `apps/invest/js/textos-painel.js` (regra: texto `null` fica fora da tela, e `[preencher]` nunca aparece na tela). Esta tarefa não altera código.

## 1. Aviso do informe de rendimentos

Decisão do Yuri (09/12): "documento informativo, sem valor fiscal oficial" até validação.

**Aviso principal (topo do informe e do arquivo gerado):**
> Documento informativo, sem valor fiscal oficial. Os valores abaixo foram consolidados a partir dos registros disponíveis em [data de referência] e podem divergir do informe oficial emitido pela instituição responsável. Confira antes de usar em qualquer declaração e consulte um contador.

**Nota de rodapé do informe:**
> Gerado em [data e hora] pelo Lottus Invest. Não substitui o informe oficial. [preencher: indicação do emissor do informe oficial e onde obtê-lo] (J-16)

**Aviso para valores de IR/IOF:**
> [preencher: texto sobre tributos retidos e como o valor foi calculado, após validação do contador] (J-16, J-17)

Regras: sem selo, sem numeração que lembre documento oficial, sem assinatura, sem logotipo de órgão público, sem a palavra "oficial" a não ser para negá-la. Não usar o título "Comprovante de rendimentos"; usar "Informe informativo de rendimentos" [preencher: nome aprovado].

## 2. Avisos de rodapé do Painel e da Evolução

| Id | Onde | Texto proposto (a aprovar) |
| --- | --- | --- |
| D-nota | Rodapé do Painel e da Evolução | "Valores informativos, atualizados pelo fundo, com posição em {data}. Não constituem oferta, recomendação nem garantia de resultado futuro. Consulte os documentos oficiais do seu investimento." |
| D-ajuste | Evolução, quando há ajuste de valor | "O valor pode ser ajustado quando o fundo atualiza seus registros." |
| D-queda | Evolução, queda após pagamento de juros ou resgate | "O valor da posição diminui quando há pagamento de juros ou resgate, pois parte do valor passa a ser recebida por você." [preencher: revisar] |
| D-trunc | Lista truncada | "Mostrando as {n} primeiras séries." |
| D-vazio | Painel sem posição | "Você ainda não tem investimentos neste fundo." |
| D-erro | Falha de carga | "Não foi possível carregar agora. Tente de novo." |
| D-encerrada | Série encerrada | "Encerrada" [preencher: regra P2-04] |
| D-rend | Cartão de rendimento | só após definição P2-03: "Rendimento informativo, {bruto|líquido} de tributos." [preencher] |
| D-taxa | Taxa/indexador da série | não exibir na v1 (padrão P2-05) |

Pontos que dependem do Yuri/advogado: o rótulo "Aplicado" versus "Valor investido" (P3-11), a inclusão de cotas (J-19), e o texto D-rend.

## 3. Guia de linguagem

### 3.1 Palavras e construções proibidas (no Portal, no e-mail e em qualquer comunicação do Invest)
| Grupo | Proibido | Motivo |
| --- | --- | --- |
| Promessa de resultado | "garantido", "garantia de retorno", "retorno certo", "sem risco", "seguro" (como atributo do investimento), "rentabilidade de X%", "ganhe", "lucre", "dobre" | promessa de rentabilidade |
| Recomendação | "recomendamos", "aproveite", "invista", "compre", "venda", "resgate agora", "oportunidade", "não perca", "ideal para você", "melhor opção" | recomendação de investimento |
| Oferta | "oferta", "aplique", "subscreva", "reserve", "últimas cotas", "capte", "convite para investir" | v1 sem ofertas (decisão 09/12) |
| Projeção | "projeção", "previsão", "você terá", "chegará a", "rendimento esperado", "no futuro", "simulação de ganho" | sem projeções na v1 |
| Comparação | "supera o CDI", "rende mais que", "melhor que a poupança", ranking de séries | comparação com índice fora do escopo |
| Falso oficial | "comprovante oficial", "válido para o Imposto de Renda", "homologado", "certificado" | informe sem valor fiscal oficial |
| Urgência/pressão | "só hoje", "corra", "última chance" | pressão |

### 3.2 Linguagem permitida
- Descritiva e no passado ou presente: "Posição em 20/12/2026", "Valor atual", "Quantidade", "Preço unitário", "Vencimento", "Pagamento de juros", "Resgate", "Aporte".
- Qualificadores de cautela: "informativo", "conforme registros do fundo", "sujeito a ajuste", "não substitui os documentos oficiais".
- Neutra para estado: "aguardando pagamento", "pago", "cancelado", "encerrada".
- Para variação histórica: apenas valores em reais já ocorridos, com data; sem percentual de rentabilidade e sem comparação na v1.
- Para segurança: "somente de consulta", "não movimenta recursos", "nunca pedimos sua senha".

### 3.3 Como aplicar
1. Toda tela nova passa por varredura da lista 3.1 (sugestão de teste: lista versionada e verificada pelo `scripts/check.mjs`; dependência de código, fora desta tarefa) .
2. Texto novo só entra com aprovação do advogado; até lá, `null`.
3. Rótulos de gráfico, tooltips, e-mails e mensagens de erro também seguem a lista.

### 3.4 Conformidade CVM/B3 (geral, sem citar artigos)
A lista busca evitar que o conteúdo seja interpretado como oferta pública, recomendação ou promessa de rentabilidade, e que dados de ativos sejam apresentados de modo que pareça documento oficial. O advogado deve indicar as normas aplicáveis à Lottus conforme sua condição (emissora, distribuidora, consultoria, etc.) e se a B3 impõe regra de divulgação sobre os ativos exibidos (J-11). Esta minuta não afirma o enquadramento regulatório da Lottus.
