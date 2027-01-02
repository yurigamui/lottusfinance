# Micro-especificação: site com um único produto (app de antecipação)

Pedido do Yuri, 02/01/2027: o único produto do site é a Lottus, app de antecipação de recebíveis. Os outros produtos são internos. Todos os links e CTAs levam à proposta de antecipar agora, receber agora ou baixar o app, sem menção aos outros produtos.

## Elementos
- **Home (`/`)**, nesta ordem: topo, `#como-funciona`, `#app`, `#vantagens`, `#duvidas`, `#baixar` (formulário), rodapé `#contato`. As âncoras `#baixar`, `#como-funciona` e `#duvidas` são usadas pelo blog e não podem mudar.
- **Menu** em todas as páginas (menos `/excluir-conta.html`, página simples exigida pelas lojas, só com o logo): Como funciona, O app, Dúvidas, Contato e o botão "Baixar o app".
- **Destino dos CTAs:** `#baixar` ("Antecipar agora", "Receber agora", "Baixar o app"). O app ainda não está nas lojas: a seção pede os dados e a equipe envia o link. Não usar selo de loja nem link genérico de loja.
- **Formulário:** nome e e-mail obrigatórios, empresa, telefone, celular (Android ou iPhone), mensagem, consentimento obrigatório. Envia para `site_lead`; a mensagem começa com `[App de antecipação · Android|iPhone]`.
- **Redirecionamentos (`_redirects`):** `/business/` 301 para `/`; `/fundos/`, `/partners/`, `/sign/` e `/wealth/` 302 para `/`.
- **Mantidas no endereço, fora do menu e do sitemap, com `noindex`:** `/precos.html` (parte do contrato dos clientes atuais) e `/desenvolvedores.html` (quem já integra). O conteúdo delas não muda.
- **Sem alteração de comportamento:** `/pagar.html`, `/ciencia.html`, `/descadastrar.html`, `/conectar/`. Termos e Privacidade: só o cabeçalho muda.

## Regras
1. Nenhuma menção visível, nem em metadados, JSON-LD, sitemap ou imagem social, a Partners, Sign, Wealth, Invest ou "Business" na home, termos, privacidade e excluir-conta.
2. Não prometer prazo ("até 1 hora"), taxa, aprovação garantida ou autorização do Banco Central.
3. Telas do app com dados fictícios. O FAQPage do JSON-LD é igual às perguntas visíveis.

## Critérios de aceite
- 320 a 2560 px sem rolagem horizontal, corte ou sobreposição; alvos de 44 px; contraste AA.
- Todo link interno abre; todo CTA chega a `#baixar`; menu do celular abre, fecha com Esc e ao escolher um item.
- Formulário: vazio, e-mail inválido, sem consentimento, erro do servidor e sucesso mostram mensagem clara; não duplica com clique duplo.
- `node scripts/check.mjs` sem erro; nenhum bloqueio de CSP.
