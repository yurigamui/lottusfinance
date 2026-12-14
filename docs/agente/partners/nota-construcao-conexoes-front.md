# Nota de construção · Partners · Conexões (front, etapa 1)

Sem verificação independente (ritmo definido pelo Yuri). Migração 20261216100000 NÃO aplicada; nada chamou produção.

## O que foi feito
- Aba "Conexões" em Configurações (`#/config/conexoes`), entre Faturamento e Política de crédito: `apps/partners/js/conexoes.js` (novo), `settings.js` (aba e rota), `index.html` (`?v=20261216a` em conexoes.js, settings.js e styles.css), `styles.css` (classes `cx-`), `README.md` do app.
- Cartão "API do fundo": texto de leitura, endereço base, 3 recursos e exemplo curl (3 linhas) com botão Copiar (fallback: seleciona o texto e avisa "use Ctrl+C").
- Cartão "Chaves de API": lista (nome, prefixo••••final, criada, último uso, expira, situação), Nova chave (só admin; nome + validade sem prazo/30/90/365), chave completa mostrada uma vez no mesmo modal, Revogar com `confirmAction` (`== null` ao cancelar), limite de 10 ativas com botão desabilitado e explicação (`aria-describedby`).
- A chave só existe no campo da tela. Fechar (Esc, X, fundo) fica bloqueado até marcar "Já copiei e guardei"; depois o botão Fechar libera. Ao fechar o modal é apagado; nada em storage, variável global ou console.
- Cartão "Em breve": Importação e Webhooks de saída, só texto.
- Estados: carregando, vazio, erro de rede/inesperado com "Tentar de novo" (o resto da tela segue visível), sem permissão (`forbidden`), sucesso (toast + aviso para leitor de tela). Textos de erro por código em PT-BR (`name_required`, `invalid_name`, `invalid_days`, `too_many_keys`, `not_found`, `forbidden`, `not_partner`).
- Testes: `scripts/partners-local/conexoes-ui.cjs` (RPC simulada). Ajustei em `faturamento-ui.cjs` a asserção de ordem das abas (agora Faturamento > Conexões).

## Suposições
1. Endereço base = `supabaseUrl` de `config.js` + `/functions/v1/partners-api` (o próprio doc diz "a confirmar na publicação"). Se a função sair em outro caminho, mudar `baseUrl()`. Sem `supabaseUrl` mostra `[preencher]`.
2. Membro não-admin: a RPC de lista usa `_partner_admin()`, então devolve `forbidden`; a tela mostra "Somente o administrador do fundo gerencia as chaves" (e o texto da API continua visível). Se um dia a lista for liberada a não-admin, a tela já mostra a lista sem ações.
3. Validação no cliente do nome: 1 a 60 caracteres, sem `<`, `>` e controle (espelha o check da tabela).
4. "Expirada" e "Revogada" não têm ação; revogar chave já revogada nunca é oferecido.

## NÃO testado
- Contra o banco real ou a função de borda (só RPC simulada; o contrato vem da migração lida, não executado).
- Resposta real do curl/endpoint: o exemplo é texto, não foi disparado.
- Leitor de tela de verdade (só nomes acessíveis, aria e ordem de Tab por script); Safari/Firefox (só Chromium); aparelho físico.
- Contraste medido do tema escuro nos novos blocos (só conferido que fundo e texto diferem; usa as variáveis existentes).
- Fluxo de clipboard em navegador com permissão negada pelo usuário (simulado com `writeText` rejeitando).
- Clique do mouse direto no campo da chave seleciona tudo (previsto no código, não exercitado).
