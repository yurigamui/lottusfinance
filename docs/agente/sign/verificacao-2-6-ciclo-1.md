# Verificação: Sign 2.6 (Lembrar, cancelar e copiar link) + pacote C2 da 2.2 · ciclo 1 · 2026-12-03
[VERIFICADOR] · Ambiente: Postgres local 127.0.0.1:54350 (bancos ver26_*), fake do Supabase em memória e em modo repasse ao banco local, Chromium headless · Versão: 5eb6a0c (HEAD, sem alterações minhas)

## Veredito: Aprovada com ressalvas
Nenhum achado bloqueante ou alto. Há 2 médios e 7 baixos, todos corrigíveis sem reabrir a arquitetura. O código e as migrações se comportam como a spec; as lacunas são de evidência (capturas), de um diálogo longo e de documentação.

## Resultado por bloco
| # | Bloco | Resultado | Evidência |
|---|---|---|---|
| 1 | Funcional | OK | t-acoes 1374/1374; E2E meu em repasse ao banco real: copiar (clipboard com formato e hash conferidos), fallback manual (campo readonly, selecionado, com foco), sem `navigator.clipboard`, lembrar 1 com duplo clique = 1 e-mail e 1 evento, lote, cancelar, 2ª aba = "Este envio já estava cancelado." sem erro vermelho, foco no h1 após cancelar |
| 2 | Vínculos e navegação | OK, com ressalva de MFA/401 só no fake | AC11/AC15 no t-acoes (rota de escrita chamada 1 vez, sem reenvio); "Ir para Conta" e "Ir para Documentos" cobertos. Link `assinar.html?t=` não verificado (Parte 3). Mapa: ver "Pendências" |
| 3 | Estados e casos de borda | OK, achado A-01 | todos os estados no t-acoes; nome 140 e e-mail 150 sem rolagem horizontal (320 e 1280, claro e escuro); 10 signatários; diálogo do lote tem o aviso de 6 h escondido (A-01) |
| 4 | Dados e integridade | OK | SQL próprio: cancelar (token nulo só nos pendentes, assinado continua `signed`, 1 evento, e-mail só a pendente notificado: recusado 0, assinado 0, pendente 1); `my_link` não grava evento, zera `attempts`; vencido: `remind` e `my_link` dão not_open, `cancel` aceito (P2-09, 1 e-mail) |
| 5 | Segurança | OK | IDOR: resposta de outro usuário idêntica à de id inexistente (código, mensagem, details, hint) nas 3 RPCs; `anon` = permission denied; sem `sub`: not_found em remind e cancel, email_not_confirmed em my_link; aal1 com fator MFA verificado = `aal2_required` nas 3 e em `sign_env_get`, aal2 passa; e-mail não confirmado = `email_not_confirmed`; `prosecdef` t e `search_path=""` nas 9 funções; token não vaza (ver abaixo) |
| 6 | Design e UX | OK com ressalva | capturas abertas e vistas (lista abaixo); A-01, A-04 |
| 7 | Responsivo | OK com ressalva | sem rolagem horizontal em 320 e 1280 (claro e escuro, medido); t-layout 99/99; C2-01 coberto pelo t-detalhe; A-02 (capturas) |
| 8 | Acessibilidade | OK | alvos de 44 px em Lembrar, Cancelar, Copiar (medido em 320 e 1280); contraste: `.help` 6,09 (claro) e 6,83 (escuro), botão danger 6,54 e 6,33; Tab, Enter e Espaço em `aria-disabled`, foco preso e devolvido (AC24 do t-acoes). Leitor de tela: não testado |
| 9 | Desempenho | OK com ressalva | ver "Números" |
| 10 | Conteúdo | OK | zero `[preencher]` em código novo (grep) e na varredura do t-texto 837/837; nada de código cru nem "entregue/recebido" |
| 11 | Regressão | OK | lista no fim |

## Testes rodados (todos verdes)
t-acoes-puro 97/97 · t-acoes-db 33/33 · t-acoes 1374/1374 · t-detalhe-puro 103/103 · t-detalhe 1236/1236 · t-detalhe-db 13/13 · t-p2-db 251/251 · t-envio 1002/1002 · t-envio-db 37/37 · t-envio-no 16/16 · t-docs 530/530 · t-docs-db 22/22 · t-seg 280/280 · t-seg-db 118/118 · t-verif 321/321 · t-verif-db 205/205 · t-texto 837/837 · t-layout 99/99. `node scripts/check.mjs`: 485 arquivos, 0 erro, 0 aviso.
Parte 1 (regra 14): t-ac 95, t-comp 62, t-corr 45, t-status 35, t-regressao 1, t-admin-aal 13, t-senha 278, t-onb 496, t-perfil 247, t-regr-pv 5, t-onb-db 108, t-perfil-db 141, t-ciclo2-12-db 102, t-ciclo2-13-db 103: todos verdes.
`t-shell` 30 vezes seguidas: 0 falhas. C2-05a: os grupos "C2-05b" e "AC9 e AC10" do t-docs 30 vezes, 0 falhas, e o produto grava a digitação no `cleanup` (determinístico: campo com o texto e lista filtrada). Rodei o grupo e não o t-docs inteiro 30 vezes (54 min); o t-docs inteiro rodou 1 vez, verde.
As evidências de 1-5 que o t-verif regenera foram revertidas com `git checkout`; `git status` limpo.

## Corridas e banco, testes meus (8 conexões distintas, 3 rodadas, mais 6 cancelar/lembrar misturados)
| | M6 (antes da M7) | M7 |
|---|---|---|
| `sign_env_remind` x8 | ok = 8, 8 e-mails, 8 eventos (r3: 7 e 1 too_soon) | ok = 1, too_soon = 7, 1 e-mail, 1 evento, nas 3 rodadas |
| cancelar e lembrar misturados | sem deadlock | sem deadlock |
- `cancel` x8: 1 ok e 7 not_open (t-acoes-db). `notified_at` preservado em lembrete (F2.6-1 testado: caso "M7 aplicada").
- Reversão em cadeia: `gerar-reversao-p2.sh` num banco "antes da Parte 2" (até 20261130140000), M1 a M7 aplicadas, `reversao-p2-m7.sql` e depois `reversao-p2-tudo.sql`: assinatura md5 de todas as funções de `public`, grants, índices e tabelas **idêntica** ao banco de origem. A M7 também vem em `tudo` (ordem M7, M6 ... M1).
- M3: `sign_env_get` sem `owner_*`; eventos só `{kind, at, signer}` (após inserir `cpf_mismatch` com IP, o IP não aparece); signatário mantém `ip`, `user_agent`, `hash`, `decline_reason`; `sign_env_list` e `sign_env_page` sem `owner_*` nem `ip`. `provolatile = 'v'` em get, list, page, remind, cancel, my_link; `_sign_env_item` continua `s`.
- `is_me`: só no signatário com o e-mail do usuário; e-mail em maiúsculas no banco casa; dono não signatário = nenhum true.
- C2-03: `p<U+202E>txt.fdp<LF>x` vira `ptxt.fdpx`; só invisíveis vira `documento.pdf`; 250 caracteres cortam em 200; NFC aplicado; emoji e CJK preservados; replay com ` a.pdf `, NBSP, TAB e U+202E; `b.pdf` com a mesma chave = `idem_mismatch`.

## Números medidos
- Banco (psql, 10 signatários, 30 execuções, p95 em ms): get 2,8 · page 4,1 · my_link 1,1 · remind 2,8 · cancel com 10 pendentes notificados 4,9 · create com filename de 1000 caracteres 11,3. Todos bem abaixo de 150, 150 e 50 ms. Payload do get com 10 signatários e 508 eventos: 49,0 kB bruto (era 99.458 B).
- JS gzip -9 contra d526c26: api.js +217 B · fmt.js −281 B · documentos.js +143 B, ou **+79 B na entrada** (spec: ≈ −295 B só do fmt; o resto são as 3 funções do api e o C2-05). Detalhe lazy: lib/detalhe.js +1.771 B (inclui 281 B de fmt movidos) e views/detalhe.js +1.546 B = **+3,3 kB** (hipótese ≤ +1,0 kB). Módulo de ações: 2.561 + 3.853 = **6,4 kB** (hipótese ≤ 4,0 kB). CSS +358 B (≤ 0,6 kB, ok). Total declarado +9.784 B.
- Tetos: t-verif 69,6 para 79,2 kB com medido 78,1 kB (folga 1,1 kB). t-seg 15.371 B inalterado, medido 15.088 B (folga 283 B). Entrada não desceu (a spec esperava que descesse por −295 B), porque a 2.6 acrescenta 217 B no api e 143 B no documentos.
- Tela, CPU 4x (CDP, repasse ao banco local): clique até o diálogo visível 48 ms (módulo possivelmente já pré-carregado pelo ocioso de 1,2 s, então o "frio" real não foi isolado) e 31 ms com o módulo carregado (meta ≤ 100 e ≤ 300). Confirmar até repintado ~340 ms, mas inclui a ida e volta ao fake e ao banco; o "≤ 100 ms de script" não foi isolado. O t-acoes não imprime nenhum número de desempenho de tela.

## Token (RN-C1, AC19, AC25), testes meus no navegador contra o banco real
Depois de copiar com sucesso, com o diálogo manual aberto, depois de Esc e sem clipboard: nenhum `env_`+64 hex nem `assinar.html?t=` em localStorage, sessionStorage, IndexedDB, URL, title, outerHTML do documento ou console. Com o diálogo manual aberto o valor só existe no campo (propriedade, não atributo); ao fechar o nó some e o foco volta ao botão. O hash no banco é o sha256 do token copiado e muda a cada cópia.

## Capturas abertas e vistas (/tmp/sign-shots-acoes-f50CX0, 544 PNGs; vi 8 e li as medições do resto)
cartão habilitado 320 claro (página inteira, cartão Ações abaixo da dobra visível, botões 44 px, frases `.help`) · cartão 768 claro (**cortado, A-02**) · lote de 10 em 320 escuro (**A-01**) · cópia manual 320 claro (**A-03, A-04**) · cancelar nome de 140 em 320 escuro (quebra certa, "Cancelar envio" legível) · 2560 escuro topo (teto central, 2 colunas, sem corte) · região de resultado 320 escuro (falha parcial com "Dispensar", "Poderá lembrar de novo hoje às 09:50.", evento "Lembrete enviado a Pessoa C Exemplo"). Não abri uma a uma as demais; confiei nas medições do t-acoes e do t-layout.

## Achados
| ID | Severidade | Onde | O que acontece | Como reproduzir | Esperado |
|---|---|---|---|---|---|
| A-01 | Médio | `.modal` do lembrete em lote com 10 signatários (320 px) | O corpo do diálogo rola por dentro (`overflow-y:auto`, sem indicação). O parágrafo "Você só poderá enviar outro lembrete a cada uma depois de 6 horas." e fica fora da vista com "Enviar lembrete" já visível: em 320x900 o corpo mostra 603 de 694 px, em 320x568 mostra 271 de 694. Em 1280x700 cabe. O confirmar é possível sem ver a consequência (trava de 6 h). A captura do AC29 também não mostra a frase | `v-e2e2.cjs` (scratchpad): conta com 10 signatários pendentes, 320x900, "Lembrar signatários"; `ultimoPvisivel:false` | Aviso de 6 h visível sem rolar (por exemplo antes da lista) ou indicação de rolagem; capturar o diálogo rolado até o fim |
| A-02 | Médio | `t-acoes.cjs` linha 607 (AC29) | A 768 px a captura é a janela de 900 px: o cartão Ações e os signatários ficam abaixo da dobra e não aparecem (o shell tem rolagem interna; o B-04 só foi corrigido para ≥ 1024). Os diálogos só têm captura em 320 e 1280, não nas 8 larguras | abrir `acao-cartao-habilitado-768-claro.png` (768x900) | em 768 capturar o `.content` ampliado ou por cartão; diálogos nas larguras do AC29 |
| A-03 | Baixo | diálogo "Copie o seu link" a 320 px | O link ocupa 4 linhas e o `textarea` tem `rows=3`; ao selecionar, o início (`http://...assinar.html?t=`) rola para fora da vista. Pode copiar e funciona, mas a pessoa não vê o link inteiro. A spec previa `input readonly`; `textarea` é desvio aceitável | captura `acao-dlg-copia-manual-320-claro.png` | `rows=4` ou altura automática |
| A-04 | Baixo | toasts sobre o diálogo, 320 px | Toasts pendentes (4,5 s) ficam sobre o rodapé do diálogo e cobrem parcialmente "Fechar" na captura da cópia manual. É comportamento herdado de `ui.js` (sem mudança na 2.6), mas o diálogo de cópia manual aparece depois de ações que geram toast | mesma captura | dispensar toasts ao abrir diálogo ou subir o diálogo (decisão do Designer) |
| A-05 | Baixo | `secao-2-2-detalhe-e-linha-do-tempo.md` | O pedido diz que a spec da 2.2 foi editada no lugar, mas o arquivo não mudou no commit 5eb6a0c: ainda descreve 5 botões sempre desativados, "Em breve", AC13 antigo (linha 207) e `sign_env_get` com `owner_*` e `events[].ip/hash` (linha 11). Contradiz a 2.6 (AC28) e o M3 editado. A 2.3 a 2.5 (C2-06) está correta | `git log -1 -- docs/agente/sign/secao-2-2-detalhe-e-linha-do-tempo.md` = 0d6ec7b | marcar as linhas 11, 37, 100, 132, 168, 207, 258 e 272 como substituídas pela 2.6 e pelo C2 |
| A-06 | Baixo | orçamento | O acréscimo ficou 3,3x acima da hipótese no Detalhe lazy (+3,3 kB contra +1,0) e 1,6x no módulo (6,4 contra 4,0); total +9,8 kB. O teto do t-verif subiu 9,6 kB com folga de 1,1 kB (padrão "folga como antes"); a regra do C2-07 era descer o teto sem folga nova. A justificativa (mapas de texto PT-BR completos, 13 tipos de erro, 3 níveis de cópia, diálogos) é razoável e tudo é lazy; a entrada só cresce 79 B. Não é motivo de reprova | números acima | registrar em decisoes.md a nova linha de base e que as hipóteses de 1,0 e 4,0 kB caíram; teto do t-seg pode descer para ≈ 15.100 B |
| A-07 | Baixo | `sign_env_my_link` (não é M7) | Lê o signatário sem trava (`select ... where id = p_signer`) e só depois trava o envelope; o `s.status` pode ficar defasado, o mesmo padrão que a M7 corrigiu em `remind`. Hoje sem dano (só gira o token e não há assinatura por token `env_`); passa a importar na 3.1 | leitura do código (`pg_get_functiondef`) | reler com `for update` depois da trava, junto com a 3.1 (relaciona P2.6-07) |
| A-08 | Baixo | lacunas nos testes | `t-acoes-db` não cobre: aal1 com MFA (só "info"), chamada sem `sub`, `remind` em envelope vencido, e-mail não confirmado em `my_link`, concluído, EXPLAIN com 10 signatários (AC34, AC37); o p95 do teste é pelo fake. Conferi tudo isso à mão (acima) e passou | ver seção "Corridas e banco" | incluir no t-acoes-db |
| A-09 | Baixo | `lib/detalhe-acoes.js` TXT | "6 horas" está escrito nos textos `prazo1` e `prazoN`; `INTERVALO_LEMBRETE_H` vale 6 em outro lugar. A D2.6-g pedia um único lugar. Se o prazo mudar, o texto diverge sem teste que reprove | leitura do código | montar o texto a partir da constante |

## O que não foi testado e por quê
- Link do lembrete e do convite abrindo e assinando (3.1; `assinar.js` ainda não aceita `env_`). Publicar "Lembrar" e "Copiar link" segue a P2.3-A1.
- E-mail real (só a fila `net.http_calls` do stub), PostgREST real (GET versus POST, mensagens de erro, 403, `Cache-Control` do `my_link`), duas abas com servidor real, MFA e 401 reais durante a ação (só no fake), Supabase real e seus alertas.
- Clipboard em Safari, Firefox e iOS (só Chromium); gesto do usuário depois do `import()` lazy no Safari.
- Leitor de tela; zoom de 200% e capturas de todas as larguras abri uma a uma (vi 8 de 544).
- CPU 4x: a tarefa longa > 200 ms, a primeira pintura do Detalhe contra a 2.2 e o "≤ 100 ms de script" não foram medidos; "frio" não isolado do pré-carregamento.
- Reversão: testei em banco local, M7 e depois `tudo`. Não testei reverter só a M7 e conferir contra o estado M6.
- Decline real pelo servidor não executado (confirmei no código que `sign_env_public_decline` põe o envelope em `cancelled`, então `cancel` dá not_open); o teste com status `declined` não existe porque a restrição o proíbe.
- t-docs inteiro 30 vezes (rodei o grupo do AC10 30 vezes).
- Relógio do aparelho errado em dispositivo real, 29/02 e virada de ano só em função pura (t-acoes-puro).

## Pendências geradas (dono e prazo)
- A-01 e A-02: Desenvolvedor e Designer, na correção deste ciclo (antes de fechar a 2.6).
- A-03, A-04, A-09: Desenvolvedor, mesmo ciclo (baixo custo).
- A-05: Arquiteto/Desenvolvedor (documento), mesmo ciclo.
- A-06: Maestro registra a nova linha de base em decisoes.md.
- A-07 e A-08: Arquiteto, na 3.1 / próxima edição de testes de banco.
- Mapa de vínculos: linhas da 2.6 podem receber "verificado em 2.6 ciclo 1" para Lembrar, Cancelar, Copiar (clipboard e manual), `not_found`, e-mail não confirmado (fake), MFA e sessão (fake); o item do link `assinar.html?t=` e o do e-mail seguem "não verificado (3.1)".

## Seções reverificadas (regressão)
1.0 a 1.6 (bateria da Parte 1 acima), 2.0 e 2.1 (t-docs, t-docs-db, t-layout), 2.2 (t-detalhe, t-detalhe-puro, t-detalhe-db, C2-01 a C2-07), 2.3 a 2.5 (t-envio, t-envio-db, t-envio-no, grep do C2-06), t-seg e t-verif (orçamento), t-texto, t-shell 30x.
