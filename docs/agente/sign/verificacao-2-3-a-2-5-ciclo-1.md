# Relatório de Verificação: Sign 2.3, 2.4 e 2.5 (Novo envio) + pacote C2 da 2.1 + lista em sign_env_page + banco da Parte 2 (2.0 ciclo 2)

Data: 02/12/2026. Verificador (contexto limpo). Ambiente: Postgres local 127.0.0.1:54350 (bancos `ver_*`), Chromium contra o Supabase falso; nada em produção, nada commitado, código não editado.

## Veredito: APROVADA COM RESSALVAS
Nenhum achado bloqueante ou alto. 6 médios/baixos abaixo (entram em pendências com dono e prazo).

## Suítes (todas rodadas por mim)
| Suíte | Resultado |
| --- | --- |
| `node scripts/check.mjs` | 465 arquivos, 0 erro, 0 aviso |
| `node scripts/smoke.mjs sign` | nenhum problema |
| t-envio | 968/968 |
| t-envio-no | 16/16 |
| t-envio-db | 37/37 |
| t-docs / t-docs-db | 523/523 / 22/22 |
| t-p2-db (M1..M6, ciclo 2) | 247/247 |
| t-seg / t-seg-db | 280/280 / 118/118 |
| t-verif / t-verif-db | 321/321 / 205/205 |
| t-texto | 837/837 |
| t-shell | 190/190 e 30 execuções seguidas: 30/30 |
| Parte 1: t-ac 95, t-senha 278, t-onb 496, t-perfil 247, t-comp 62, t-corr 45, t-layout 99, t-status 35, t-regressao 1, t-onb-db 108, t-perfil-db 141, t-ciclo2-12-db 102, t-ciclo2-13-db 103, t-admin-aal 13 | todas verdes |
| t-regr-pv | NÃO executável sozinho (exige duas rodadas ANTES/DEPOIS com banco preparado; saiu com código 2 por banco inexistente). Não conta como falha nem como verde. |
Observação: numa primeira rodada com 4 grupos de Chromium em paralelo, t-shell e t-comp falharam com "Target page closed" (concorrência da máquina); em série passam (30/30 e 1/1). Não é defeito do produto, mas a suíte é sensível a paralelismo.

## Teste manual independente (scripts meus, fora do repositório)
- Duplo clique + Enter + clique forçado com atraso de 6 s: 1 chamada, 1 envelope; "Enviando o documento. Não feche esta página. Isso pode levar alguns segundos." após 3 s; botão com aria-busy.
- Aceite sem marcar: erro e foco na caixa. Aviso J-01/J-04 como `[preencher]`.
- Sucesso: toast "Documento enviado", `#/documentos`, linha `.doc-novo` com "(recém-enviado)", busca e filtro zerados, `sessionStorage` vazio; Voltar do navegador não reabre o passo 3 (cai no passo 1 vazio).
- `commitThenAbort`: 1 chamada, 1 envelope, a tela segue ao sucesso. `abort`: "O envio não foi concluído. Você pode tentar de novo.", foco no banner; nova tentativa cria 1 só (mesma chave).
- F5 no meio do envio (beforeunload disparado): o servidor criou 1; refazer o mesmo conteúdo reaproveitou a chave e não criou o segundo (2 chamadas, 1 envelope).
- Erros: plan_limit, daily_limit (sem número, sem link), identity_required, sha256_mismatch, 429, 500, 403, badBody, shaWrong (mensagem de divergência, sem "enviado"), invalid_signer (volta ao passo 2, foco na linha), 401 (vai a `#/entrar`). Nenhum código cru na tela; storage, URL e console sem CPF, e-mail, nome ou SHA.
- CPF completo ausente do DOM do passo 3 (com e sem pontuação); máscara `•••.444.777-••`.
- 10.485.760 bytes: aceito; envio com atraso de 17 s (acima dos 15 s globais) não abortou; o servidor recebeu 10.485.760 bytes.
- Teclado: Tab chega ao input de arquivo, Enter e Espaço abrem o seletor, foco visível (contorno sólido de 3 px). Subir/Descer: foco no botão usado, anúncio "Ana Exemplo da Silva agora é o 1º de 2", aria-label com posição. "Incluir a mim": linha só leitura, foco em Papel, botão desativado com "Você já está na lista."
- XSS (`<script>`, `<img onerror>`, aspas, emoji): literal em todos os lugares, `window.__xss` nulo. Nome com RLO é recusado no passo 1 (correto).
- Alvos de toque no passo 2 (320): nenhum controle abaixo de 40 px.
- Sair com estado: "Descartar alterações?" com Continuar editando/Descartar; Esc mantém no passo 3. Voltar do navegador durante o envio: permanece no passo 3 "enviando".
- Capturas: abri e olhei as 85 do t-envio (6 larguras de 320 a 2560, claro e escuro, 12 estados) e as 4 do placeholder. Sem rolagem horizontal, sem texto cortado; nome de 200 caracteres quebra; 10 signatários legível; placeholder "Documento ou signatário" cabe em 320.

## Banco (reverificação da 2.0 ciclo 2, M1..M6)
t-p2-db 247/247 cobre M-2 (idem_mismatch por PDF, nome, mensagem, sequencial, dias, CPF, papel, signatários), B-1/B-2 (entrada de 5 MB recusada em 50 a 235 ms), B-4, B-5, B-6, cursor opaco, EXPLAIN e a reversão em cadeia (recusas corretas fora de ordem). Minhas consultas de leitura no banco DEPOIS: `sign_env_create` com 1 assinatura (sem overload), `anon` sem execute, `authenticated` com execute, SECURITY DEFINER com `search_path` vazio; `sign_env_idem` com RLS ligada, sem política e sem select para anon e authenticated; 0 órfãos, 0 chaves duplicadas por envelope, 0 CPF de signatário fora de 11 dígitos. Create de 9,99 MB com 3 signatários: 505 ms (tempo de lock por usuário).

## Tetos de JS (conferido)
- t-seg: medido +13.810 B contra b95f901; teto 14.117 B = 11.895 (2.1) + 307 (folga) + 1.915 (delta declarado). Folga real de 307 B. Conta bate. O "~7,5 kB" da spec não cabe e foi levado ao Maestro em vez de afrouxado em silêncio: razoável. Teste de sanidade (código morto) reprova, conforme decisoes.md.
- t-verif: 40 kB para 59,4 kB (medido 58,5 kB; +19,4 kB, quase +50%) por declaração (1,9 kB de entrada + 18,1 kB lazy). Conferi o lazy: envio.js 9.728 + envio-sig.js 4.398 + lib/envio.js 4.367 = 18.493 B gzip. Nenhum import estático de envio na entrada; só `import()` em app.js.
- Entrada +1,87 kB contra meta de 0,6 kB; lazy 18,1 kB contra meta de 14 kB. Ambos declarados e justificados (regra de +6 kB). Aceitável, mas veja M-01.

## Desvios declarados em decisoes.md: avaliação
Razoáveis: classificador e envio em `lib/envio.js` lazy; não enviar `sha256` (a M5 não lê; o SHA do servidor é comparado na resposta); janela de conferência de 1 min em vez de 10; erros extras da M5 traduzidos; "Incluir a mim" no fim da lista; `profile_complete` antecipado. Discutível: chave de idempotência em `sessionStorage` (ver M-02), mas é a que faz o F5 no meio do envio não duplicar, e eu provei isso.

## Achados
**M-01 (médio) Orçamento de JS estourado e teto do t-verif quase sem folga.** Entrada +1,87 kB (meta +0,6) e lazy 18,1 kB (meta 14); t-verif subiu 19,4 kB e hoje tem cerca de 0,9 kB de folga, deixando de ser alarme útil. Evidência: t-seg `(medido) +13810 B`, decisoes.md de 02/12. O JS é servido sem minificação (gzip do fonte). Ação: Maestro registrar aceite; considerar minificar na publicação.
**M-02 (médio) Chave de idempotência em `sessionStorage` contraria o texto literal de D2.3-b e AC9/AC21 ("nunca em sessionStorage").** Guarda só `{fp hash, UUID, hora}` (sem PDF, SHA do PDF, CPF, e-mail, nome); apagada no sucesso. Porém não é apagada em saída voluntária nem na troca de usuário: fica até 20 h na aba (`sessionStorage` = `lottus.sign.idem`, visto no meu teste C/D). Risco baixo (o servidor isola por dono). Ação: atualizar a spec e fazer `forgetAll('saida')` limpar a chave. Dono: Desenvolvedor/Arquiteto.
**M-03 (médio) Memória de pico: 180 MB de heap de JS para um PDF de 10 MB** (`medir-2-3.cjs`; 4 MB para 1 MB), sem contar Blob e corpo nativos. É o risco R2.3-3 da spec, agora medido: em celular modesto pode falhar. Ação: medir em aparelho real; avaliar reduzir cópias ou o limite (decisão do Yuri). Não testado em celular.
**B-01 (baixo) Banners informativos usam o ícone de alerta (triângulo)**: "Retomamos o seu envio…", J-04 e "Escolha o PDF de novo". Visto nas capturas. Ação: ícone de informação.
**B-02 (baixo) Blocos "Mensagem" e "Nível de assinatura" do passo 3 têm um vazio grande entre cabeçalho e texto** (capturas p3 320 e 375); "J-04" quebra em "J-" / "04" em 375.
**B-03 (baixo) Depois do sucesso, Voltar do navegador abre o passo 1 vazio** (não reabre o 3, como pede a spec, mas aparece um formulário vazio sem aviso).
**B-04 (baixo, só por leitura de código, não reproduzido) Sessão que termina com envio em curso:** `onForget` zera `enviando`; se a resposta de sucesso chegar depois, `sucesso()` navega para `#/documentos` (que leva ao login) e o envelope existe sem o usuário ver o toast. Aceitável (a lista mostrará o envelope), mas sem teste.
**B-05 (baixo) 403 no envio cai em "O envio não foi concluído. Você pode tentar de novo."** (indeterminado), sem texto próprio de sem permissão.

## Pendências que não são defeito, mas travam o G7
`[preencher]` visível ao usuário em dois lugares, como a spec manda (J-04 no passo 1 e J-01 no passo 3; t-envio conferiu exatamente 1 de cada). Texto jurídico e persistência do aceite J-01 (P2.5-03) dependem do Yuri. Bloco 10 do checklist fica "não atendido para publicação", atendido para G4.

## Checklist por bloco
1 Funcional: OK (caminho feliz, 12+ erros, duplo clique, F5, idempotência). 2 Vínculos: OK, mapa de vínculos tem as linhas do assistente. 3 Estados e bordas: OK (10 signatários, 140/200 caracteres, 10 MB, acentos/apóstrofo, retomada, PDF perdido). 4 Dados: OK (consultas acima). 5 Segurança: OK (grants, RLS, XSS, privacidade; alertas do Supabase real NÃO consultados, só banco local). 6 Design: OK com B-01/B-02. 7 Responsivo: OK 320 a 2560 claro/escuro. 8 Acessibilidade: OK por teclado e aria; leitor de tela não testado. 9 Desempenho: números acima (1 MB: 5 ms; 10 MB: 35 ms leitura+SHA, 52 ms base64, tarefa longa 0 ms; passo 2 com 10 signatários em CPU 4x: 32 ms). 10 Conteúdo: ver pendências G7. 11 Regressão: Parte 1 e 2.1 verdes, t-shell 30/30.

## O que NÃO foi testado
Envio de 10 MB em rede real/3G e limite do corpo do gateway; memória em celular; Safari e Firefox; leitor de tela (NVDA, VoiceOver); drag-and-drop em dispositivo físico; entrega de e-mail; alertas de segurança e desempenho do Supabase de produção; migrações em branch Supabase real (só Postgres local); t-regr-pv (duas rodadas); concorrência de duas abas com o servidor real; B-04 acima.
