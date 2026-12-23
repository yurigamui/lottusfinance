# Modelo do e-mail de convite do Lottus Invest

Status: **redigido pelo Maestro; aguarda o jurídico**. Nada abaixo foi aplicado em produção. Substitui o texto atual de `partner_investor_invite` por migração futura (não aplicada). Parte do rascunho `email-convite-rascunho.md` (A5 / I-008).

## Variáveis
| Variável | Origem | Observação |
|---|---|---|
| `{primeiro_nome}` | `funder_parties` | Se vazio: "Olá." |
| `{nome_do_fundo}` | `funders.trade_name` ou `legal_name` | Sem sigla interna |
| `{email_mascarado}` | e-mail do convite | Ex.: `m***@dominio.com`; nunca o endereço completo no corpo |
| `{link}` | `https://invest.lottusfinance.com.br/#/convite?t=<token>` | Token pessoal; validade conforme o convite |
| `{validade}` | `invest_invites.expires_at` | Hoje 14 dias; confirmar com a migração |

## Versão HTML
- **De:** `[preencher]` (remetente verificado no provedor de e-mail)
- **Assunto:** Crie seu acesso ao Lottus Invest
- **Pré-cabeçalho:** Acompanhe suas debêntures em um só lugar.
- **Saudação:** Olá, {primeiro_nome}.
- **Parágrafo 1:** {nome_do_fundo} convidou você para acompanhar, no Lottus Invest, os seus investimentos em debêntures emitidas por essa estrutura: posição, evolução do valor, extrato e informe de rendimentos.
- **Parágrafo 2:** Para criar o acesso, use este mesmo e-mail ({email_mascarado}). O Lottus Invest é um espaço de consulta: não movimenta dinheiro nem faz recomendação de investimento.
- **Botão:** Criar meu acesso (leva ao `{link}`)
- **Validade:** Este link é pessoal e vale por {validade}. Não encaminhe esta mensagem.
- **Segurança:** A Lottus nunca pede sua senha nem códigos por e-mail, telefone ou mensagem. Confira que o endereço do botão começa com `https://invest.lottusfinance.com.br`.
- **Quem recebeu por engano:** Se você não esperava este convite, ignore esta mensagem; nenhum acesso será criado.
- **Dúvidas:** `[preencher: canal de contato]`
- **Rodapé legal:** `[preencher: razão social, CNPJ, canal de privacidade/DPO, link da política de privacidade]`

## Versão texto simples
```
Olá, {primeiro_nome}.

{nome_do_fundo} convidou você para acompanhar, no Lottus Invest, os seus investimentos em debêntures emitidas por essa estrutura: posição, evolução do valor, extrato e informe de rendimentos.

Para criar o acesso, use este mesmo e-mail ({email_mascarado}). O Lottus Invest é um espaço de consulta: não movimenta dinheiro nem faz recomendação de investimento.

Criar meu acesso: {link}

Este link é pessoal e vale por {validade}. Não encaminhe esta mensagem.
A Lottus nunca pede sua senha nem códigos por e-mail, telefone ou mensagem.
Se você não esperava este convite, ignore esta mensagem.

[preencher: rodapé legal]
```

## Regras de montagem (técnicas)
- Sem imagem remota nem rastreador de abertura; só o logo embutido ou texto.
- O link do convite nunca é encurtado nem passa por redirecionador de terceiros.
- Compatível com modo escuro: não fixar cor de fundo branca sem cor de texto escura.
- O texto do e-mail de confirmação e o de recuperação de senha do Auth (Supabase) são modelos separados: ver pendência I-028 (template de recuperação) em `pendencias.md`.

## Para o jurídico decidir
1. O aviso "não movimenta dinheiro nem faz recomendação de investimento" está adequado?
2. O nome do fundo e a palavra "debêntures" podem aparecer no e-mail sem restrição de comunicação (CVM)?
3. Remetente, rodapé legal, CNPJ e canal de privacidade/DPO.
4. Prazo de validade a informar ({validade}).
5. Base legal e menção à política de privacidade no próprio e-mail.
