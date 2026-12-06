# Relatório de Verificação: Sign 1.6 (Segurança da conta + pacote C2-12), ciclo 1

Commit verificado: bbd6577. Verificador com contexto limpo (não li a nota de construção). Banco local isolado `sign_verif9` / `sign_verif9_antes` (Postgres 127.0.0.1:54350). Nada em produção; nenhuma migração aplicada fora do local.

## Veredito: REPROVADA (1 achado alto)

## Suíte (tudo rodado por mim)
| Teste | Resultado |
| --- | --- |
| node scripts/check.mjs | 397 arquivos, 0 erro, 0 aviso |
| t-seg (AC1 a AC12, AC-R1 a R10) | 252 de 252 |
| t-seg-db (AC13, ANTES=antes16) | 56 de 56 |
| t-ciclo2-12-db (AC14, ANTES=antes12) | 72 de 72 |
| t-shell x30 seguidas (AC16 / AC-R11) | 30 de 30 verdes (190 de 190 cada), 0 falhas, ~24 s cada, sem outro teste em paralelo |
| t-texto (AC12, 320/768/1280/2560 x claro/escuro) | 837 de 837 |
| t-senha | 278 de 278 |
| t-layout / t-ac / t-comp / t-corr | 99 / 95 / 63 / 45, todos passam |
| t-perfil / t-perfil-db | 247 / 141 |
| t-onb / t-onb-db | 496 / 108 |
| t-verif / t-verif-db | 321 / 205 |
| t-ciclo2-13-db, t-regr-pv | 103 / 5 |
| t-regressao + cmp-capturas (commit anterior x atual) | 30 de 36 capturas idênticas; as 6 que diferem são "link-vencido" em 6 larguras (esperado: AC-R5 e AC-R4) |

## Achados

### ALTO
**A1. O MFA no servidor cobre só 6 RPCs; o resto do Sign aceita token aal1 de quem tem fator verified.**
- Reproduzir (SELECT/leitura no banco local): inserir fator `verified` para ana.sign@, `set_config('request.jwt.claims','{"sub":"a1000000-...01","role":"authenticated","aal":"aal1"}')`, `set role authenticated`. `sign_me()` falha com `aal2_required`; `sign_env_list()` devolve os envelopes; `sign_env_inbox()`, `sign_plan_state()` responderam. Pela lista de grants, estão abertas igual: `sign_env_create/get/pdf/cancel/remind`, `sign_my_link`, `sign_my_documents`, `sign_account_save`, `sign_contact_*`, `sign_company_*`, `sign_plan_request`, `sign_otp_delivery`.
- Impacto: quem tem só a senha obtém token aal1 e usa o produto inteiro por RPC direta, ignorando o código. A tela (chip "Ativa", "A conta pede um código ... a cada entrada") promete proteção que o servidor não dá. O próprio cabeçalho da migração admite o escopo parcial (pendência P1.6-05) e o spec D5 listou só 6 funções, então é uma lacuna de escopo da especificação, mas pela regra do manual falha de segurança reprova.
- Evidência: psql acima; t-seg-db só prova as 6 funções listadas.
- Correção sugerida: chamar `_sign_aal_ok()` em todas as RPCs autenticadas (ou decidir com o Yuri, por escrito, que o MFA só vale na entrada e remover a promessa da tela); mais a borda do certificado (P1.6-02).

### MÉDIO
**M1. Colar código com espaço ("123 456") perde um dígito.** `campoCodigo` usa `maxlength=6` e filtra só depois; a colagem de "123 456" é truncada pelo navegador em "123 45" e vira "12345", gerando "Digite os 6 números". Muitos autenticadores mostram o código com espaço. Reproduzir: Entrar com conta MFA, colar "123 456" em #codigo (valor final "12345"; medido). Correção: tirar o `maxlength` e cortar em JS, ou tratar o evento paste. Mesmo campo no assistente de ativação e no modal de desativar (o t-seg não cobre; meu probe P2 mostrou a falha).
**M2. Caminho "perdi o aplicativo" sem destino real.** "Preciso de ajuda" (etapa do código) usa `suporte()`, e `supportEmail` está vazio em config.js: o mailto abre sem destinatário. Quem perdeu o app fica sem saída real (P1.6-01 / E-01, dependem do Yuri). Não bloqueia a seção, mas bloqueia ligar o MFA em produção.
**M3. Orçamento de JS.** Caminho do Entrar (JS carregado, gzip nível 9, medido por requisição): 48.430 B antes para 53.680 B depois = **+5,25 kB, dentro de +6 kB**. Mas o total publicado de JS (sem vendor) passou de 46,4 para 58,7 kB gzip (medir.cjs) = **+12,3 kB**, dos quais ~7,4 kB são lazy (seguranca.js 5,3 e codigo.js 2,0). Se o spec "+6 kB no total" valer ao pé da letra, estourou; a spec também diz "entrada". Decisão a registrar. Tempo até o E-mail focado em rede lenta: 2068 para 2169 ms (+5%), localhost 104 ms (igual).
**M4. Teste vazio em t-seg AC10:** `check('depois de desativar, o login volta a pedir só a senha', true)` é verdadeiro sempre (só vale pelo waitForFunction anterior). Fraco, sem estar errado.

### BAIXO
- B1. Texto "login gratuito do Supabase" é jargão ao usuário (texto exato da spec; sugerir revisar com o Yuri).
- B2. Campo "Código de 6 dígitos atual" no modal aparece com borda avermelhada ao receber o foco (captura seg-modal-*-320), sem erro; parece estado de erro. Confirmar se é anel de foco de marca.
- B3. Ordem de Tab com o QR/segredo e o "Ir para o conteúdo" ao fim do ciclo está correta; sem achado. Foco visível via box-shadow em todos os controles testados (exceto links "Ir para o conteúdo", sem shadow), contraste medido: texto 6,09 a 15,4 (claro) e 6,83 a 13,8 (escuro), todos >= 4,5.
- B4. Efeito colateral da minha execução: os testes `*-db` regravaram arquivos de evidência rastreados (docs/agente/sign/evidencias-1-3/4/5); revertidos com `git checkout`. O working tree ficou limpo.

## Checklist por bloco
1. Funcional: coberto por t-seg (todas as linhas da spec, caminhos felizes e de erro) e por meu probe (duplo clique em "Continuar" faz 1 enroll; sair da rota remove fator pendente; letras no código viram vazio; nova senha igual à atual e emoji; Esc fecha modal e devolve foco ao botão). OK, exceto M1.
2. Vínculos: aba Segurança, deep link sem sessão volta ao destino, "Sair desta sessão" limpa o token, Voltar após Sair não mostra a tela logada (probe), F5 com getUser 401 vai ao Entrar com aviso. Mapa de vínculos tem as linhas da 1.6 (marcadas "não verificado": atualizar para verificado após aprovação).
3. Estados: carregando, erro do cartão MFA com Tentar de novo, 401/403/404/429/500/rede nos outros aparelhos, 429/rede na senha e no código; SVG hostil no QR não executa e não abre rede (probe P4); 160 px (zoom 200% de 320) sem corte, QR 192 px. 1.000 registros, 29/02: não se aplicam. Duas abas: só o caminho `aal2_required` por API foi testado.
4. Dados: nenhuma tabela nova; _sign_name_ok reprova os casos do AC14 e aceita os 3 nomes válidos (72 de 72); migração roda duas vezes e reverte (testes). Consulta de perfis que passariam a falhar existe (comentada).
5. Segurança: `_sign_aal_ok` sem grant a anon/authenticated, search_path vazio, sign_* sem grant a anon; IDOR com 4 usuários OK nas 6 RPCs. FALHA em A1. Segredos: nenhum innerHTML/console/storage com segredo, QR por `<img>`, CSP sem afrouxar (`data:` já existia em img-src).
6. Design/UX: capturas olhadas (ver abaixo); confirmação no "sair dos outros"; erros ao lado do campo. Ressalvas B1, B2.
7. Responsivo: abri em montagens as capturas de 320/375/768/1280/1920/2560, claro e escuro, de inicial, QR, ativa, código, banners (atenção/erro/sucesso), aviso no shell, modal, menu-name, link inválido e nova senha: sem corte, sem sobreposição, QR em fundo branco nos dois temas, grade de 2 colunas em >=1024, centralizado em 2560. Capturas em .../scratchpad/seg e .../scratchpad/v9.
8. Acessibilidade: teclado completo, foco visível, contraste AA medido, aria-label nos olhos, alvos >= 44 px (verificado pelo t-seg). Leitor de tela não testado.
9. Desempenho: ver M3. Sem consulta repetida em laço (não há consulta nova); EXPLAIN não aplicável (sem tabela nova).
10. Conteúdo: `[preencher]` à mostra em perfil.js (canal do DPO), verificacao-contato.js, config.js (termos): preexistentes, não da 1.6, já pendentes. M2 e a pendência jurídica de textos de MFA seguem em aberto.
11. Regressão: t-ac, t-comp, t-corr, t-layout, t-perfil, t-onb, t-verif, t-senha, t-regr-pv, capturas 1.0 a 1.5 pixel a pixel contra b95f901 (só mudam as de link-vencido, esperado), t-shell x30. Todas verdes.

## AC-R11 (T-SHELL)
30 de 30 execuções seguidas verdes no commit atual. A causa descrita no teste (contagem de arquivos de capturas de execuções antigas na pasta fixa) é plausível e a correção (pasta temporária por execução) está no código; **eu não reproduzi a falha no 193b0bb**.

## Não testado
Supabase/GoTrue reais (qr_code, updated_at do fator, insufficient_aal, limites, logout?scope=others, TTL do token); apps autenticadores reais; leitor de tela; Safari e Firefox; locale do Postgres de produção; função de borda do certificado; duas abas reais com MFA ligado em uma; reprodução da falha antiga no 193b0bb; EXPLAIN/volume (nada novo no banco); dispositivos reais.

## Próximo passo
Corrigir A1 (ou decisão do Yuri registrada) e, de preferência, M1; reverificar bloco 5 (t-seg-db ampliado) e regressão.
