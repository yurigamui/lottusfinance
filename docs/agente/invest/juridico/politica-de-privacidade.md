> **MINUTA, NÃO REVISADA POR ADVOGADO, NÃO PUBLICAR**

# Política de Privacidade e Aviso LGPD do Lottus Invest

Minuta v0.1 · 23/12/2026 · Para revisão de advogado humano. Lacunas `[preencher]` com código J-xx estão em `../juridico-pendencias.md`. Esta minuta descreve o que o sistema faz hoje segundo o repositório; o advogado e o Yuri devem confirmar cada afirmação contra a operação real antes de publicar. Versão ativa em `invest_legal_versions` (`kind = 'privacy'`).

---

## 1. Quem trata seus dados

1.1. **Controlador:** [preencher: razão social] (J-01), CNPJ [preencher] (J-02), [preencher: endereço] (J-03). [preencher: confirmar se há controladoria conjunta com o fundo, emissor ou securitizadora, e quem é cada um] (J-11).
1.2. **Encarregado (DPO):** [preencher: nome] (J-05), canal: [preencher: e-mail] (J-06).

## 2. Que dados tratamos

| Categoria | Exemplos | De onde vêm |
| --- | --- | --- |
| Cadastro e acesso | nome, e-mail, vínculo com o fundo, identificador da conta, método de login, indicação de segundo fator | do cadastro feito pelo fundo/emissor e do que você informa ao criar o acesso |
| Posições | séries de debêntures, quantidade, preço unitário, valor, valor investido, vencimento | registros do fundo/emissor [preencher: origem] |
| Movimentos | aportes, resgates, pagamentos de juros, valores brutos e líquidos, datas, situação | registros do fundo/emissor |
| Informe de rendimentos | valores anuais consolidados | calculado a partir dos movimentos |
| Aceites | quais termos e política você aceitou, qual versão, quando | gerado ao aceitar (não gravamos o IP no aceite) |
| Logs técnicos | eventos de autenticação, erros, horários, dados de dispositivo/rede que o provedor de autenticação e de infraestrutura registrem [preencher: confirmar exatamente o que é registrado, inclusive IP] (J-13) | gerados pelo uso |
| Armazenamento no navegador | itens locais para manter sessão e preferências [preencher: lista e finalidade] (J-25) | gerados pelo uso |

2.1. Documento de identificação (CPF/CNPJ) não é exibido no Portal. [preencher: confirmar se é tratado internamente e para quê] (J-13).
2.2. Não tratamos dados pessoais sensíveis no Portal [preencher: confirmar].

## 3. Para que usamos e em qual base legal

As bases abaixo são **propostas** para o advogado validar, indicando a hipótese da LGPD sem citar artigos:

| Finalidade | Base legal proposta |
| --- | --- |
| Criar e manter o acesso, autenticar, aplicar segundo fator | execução de contrato ou de procedimentos preliminares a pedido do titular [preencher: confirmar] |
| Exibir posição, movimentos e informe | execução de contrato; cumprimento de obrigação legal ou regulatória quando aplicável [preencher] |
| Segurança, prevenção a fraude, logs de auditoria | legítimo interesse e cumprimento de obrigação legal [preencher: teste de balanceamento] (J-13) |
| Registrar aceite dos Termos e da Política | cumprimento de obrigação legal e exercício regular de direitos [preencher] |
| Comunicações operacionais (convite, recuperação de acesso, avisos de segurança) | execução de contrato / legítimo interesse [preencher] |

3.1. Não usamos seus dados para publicidade, perfilamento comercial nem decisões automatizadas com efeitos sobre você [preencher: confirmar]. Não vendemos dados.

## 4. Com quem compartilhamos

4.1. Com o fundo/emissor a que seu investimento se refere, na medida necessária [preencher] (J-11).
4.2. Com prestadores que operam a plataforma em nosso nome (operadores): hospedagem e banco de dados/autenticação [preencher: confirmar fornecedor, hoje o código usa Supabase], envio de e-mail [preencher: provedor SMTP] (J-10).
4.3. Com autoridades, quando houver obrigação legal ou ordem competente.
4.4. **Transferência internacional:** [preencher: país/região dos servidores e mecanismo de transferência aplicável] (J-10).

## 5. Seus direitos

Você pode solicitar, a qualquer momento e mediante requisição ao canal do item 1.2: confirmação de que tratamos seus dados; acesso; correção; anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade; portabilidade; informação sobre compartilhamento; informação sobre a possibilidade de não consentir e suas consequências; revogação de consentimento, quando essa for a base; oposição a tratamento em hipótese de dispensa de consentimento; e revisão de decisões automatizadas, se houver.

5.1. Prazo e forma de resposta: [preencher: prazo interno, sem afirmar prazo legal que não possa ser confirmado] (J-08).
5.2. Podemos pedir informações para confirmar sua identidade antes de atender.
5.3. Você pode reclamar à Autoridade Nacional de Proteção de Dados.
5.4. **Limites:** alguns dados (registros de movimentos, aceites e logs de segurança) podem precisar ser mantidos por obrigação legal ou para defesa de direitos, e por isso nem todo pedido de eliminação poderá ser atendido integralmente [preencher: regra aprovada; hoje a conta com aceite não pode ser excluída do Auth por proteção de integridade, ver I-014] (J-15).

## 6. Por quanto tempo guardamos

| Dado | Retenção |
| --- | --- |
| Cadastro e acesso | [preencher] (J-09) |
| Posições e movimentos | [preencher] (J-09) |
| Aceites de Termos e Política | [preencher] (J-09) |
| Logs técnicos | [preencher] (J-09) |
| Convites não usados | [preencher] (J-09) |

Os prazos devem ser definidos pelo advogado; esta minuta não os afirma.

## 7. Segurança

7.1. Medidas descritas no sistema, a confirmar contra a operação: acesso só por convite e e-mail confirmado; segundo fator de autenticação exigido para ver dados financeiros quando você o ativa; cada pessoa só enxerga os próprios dados (controle por linha no banco); comunicação criptografada; segredos fora do código; registros de eventos.
7.2. Nenhum sistema é totalmente imune. Em caso de incidente que possa causar risco ou dano relevante, comunicaremos você e a autoridade na forma da lei [preencher: fluxo e prazo interno] (J-24).

## 8. Seu papel

Mantenha sua senha e seu segundo fator em sigilo e avise o canal do item 1.2 se suspeitar de acesso indevido.

## 9. Crianças e adolescentes

[preencher: política para menores e representados] (J-21).

## 10. Alterações

Esta política tem versão e data. Mudanças relevantes exigirão novo aceite. Versão: [preencher] (J-12). Data de vigência: [preencher].

## 11. Contato

Encarregado: [preencher] · E-mail: [preencher] · Endereço: [preencher] (J-03, J-05, J-06).
