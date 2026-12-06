# Relatório de Verificação: Sign 1.6 (Segurança da conta + pacote C2-12), ciclo 2

Commit verificado: 72721f6. Verificador com contexto limpo (não li a nota de construção). Bancos locais isolados `sign_verif10` e `sign_verif10_antes` (Postgres 127.0.0.1:54350), mais `v10nome` (só a função `_sign_name_ok`, para a varredura). Nada em produção; nenhuma migração aplicada fora do local. Nenhum arquivo de código editado; `evidencias-1-3/4/5` regravadas pelas suítes foram revertidas com `git checkout` (árvore limpa).

## Veredito: APROVADA COM RESSALVAS
Nenhum achado bloqueante ou alto. O A1 do ciclo 1 está corrigido (provado por mim, de forma independente). Há 1 ressalva média que **impede aplicar a migração 20261130140000 em produção** até ser resolvida (PD-11, Admin/Mensageria), e 1 média herdada (suporte sem e-mail, P1.6-01).

## Suíte (tudo rodado por mim)
| Teste | Resultado |
| --- | --- |
| node scripts/check.mjs | 401 arquivos, 0 erro, 0 aviso |
| node scripts/smoke.mjs sign (rodou todos os apps, 7 larguras) | "nenhum problema" |
| t-seg (AC1-AC12, AC-R1..R11) | 259 de 259 |
| t-seg-db (AC13, ANTES=antes16) | 102 de 102 (2 execuções) |
| t-ciclo2-12-db (AC14, ANTES=antes12) | 102 de 102 (2 execuções) |
| t-texto (4 larguras x claro/escuro) | 837 de 837 |
| t-senha / t-layout / t-ac / t-comp / t-corr | 278 / 99 / 95 / 63 / 45, todos passam |
| t-perfil / t-perfil-db | 247 / 141 |
| t-onb / t-onb-db | 496 / 108 |
| t-verif / t-verif-db | 321 / 205 |
| t-ciclo2-13-db / t-regr-pv | 103 / 5 |
| t-shell x30 seguidas (AC16) | 30 de 30 verdes (190 de 190 cada), sem outro teste em paralelo |

## (1) A1: portão aal2 em todas as RPCs authenticated (prova própria)
Enumerei com `pg_proc` + `has_function_privilege('authenticated')` as 54 funções executáveis por authenticated (schemas public, auth, net, vault, extensions). Para cada uma gerei chamada com argumentos por tipo e executei como `authenticated`, usuário com fator `verified` inserido, JWT `aal1` e depois `aal2` (transação com ROLLBACK).
- aal1: 33 bloqueadas com `aal2_required`; 21 passaram. aal2: as 54 passam o portão.
- As 21 que passam em aal1 e a avaliação de cada exceção:
  - `is_staff()`: legítima. Boolean sobre o próprio uid, com política de MFA própria (`require_mfa`). Ressalva: ver M1 (a política depende do valor de `require_mfa` em produção, não consultado).
  - `signature_receipt(uuid)`: aceitável, mas é a exceção mais fraca. Não é função do Sign (Wealth/`_require_company`); devolve nome do signatário, 4 últimos dígitos do CPF e hash. O Wealth não tem etapa de código, então o portão o quebraria. Consequência: o MFA do Sign não protege esse dado. Registrar na tela/decisão que o MFA vale para o Sign. Não reproduzível aqui (`_require_company` não existe no local).
  - 11 RPCs por token público (`sign_public_*`, `sign_env_public_*`, `sign_collection_*`, `verify_*`): legítimas (signatário sem conta; devolveram `link_invalid`/`code_invalid`). `sign_public_get/submit` falharam no local por falta de `fund_documents` (lacuna do ambiente), não por portão; são do mesmo grupo.
  - 7 funções puras (`_cnpj_ok`, `_email_html`, `_html_escape`, `_sha256`, `_sign_mask_phone`, `_signature_statement`): sem dado, legítimas.
  - `_email_funder(jsonb)`: ver B1.
- `sign_company_doc_open` não foi barrada no local só porque o tipo `public.fund_documents` não existe (o erro vem da declaração). Provei o portão criando a tabela dentro de transação com ROLLBACK: `aal2_required` em aal1.
- Sem grant de tabela a authenticated/anon em `public`; nenhuma função gated com execute a anon; nenhuma função sem portão chama as gated internamente (busca em `prosrc`). Funções de produção que não foram exportadas (`bo_*`, Wealth) não puderam ser verificadas.
- `_sign_aal_ok`: fail-closed (aal ausente, vazio ou diferente de 'aal2' bloqueia com fator verified); usuário sem fator ou com fator unverified passa.
- Evidência: `prova-a1.sql` e `auth-fns.txt` no scratchpad da sessão (não commitados).

## (2) Nome (`_sign_name_ok`)
- Varredura de TODOS os 1.112.062 pontos de código válidos (Unicode 15.1 do Python vs. Postgres local, C.UTF-8), em 3 posições (dentro da palavra, prefixo, sufixo) e como separador. Esperado: rejeitar Cc, Cf, Cs, Co, Cn, Zs (exceto espaço), Zl, Zp, Mn, Mc, Me, U+00AA, U+00BA, U+115F-1160, U+2800, U+3164, U+FFA0.
- Nenhum caractere invisível/formato/tag aceito como separador entre palavras (0 de 0). Tags U+E0000-E007F, U+E0100 e U+20E3 do M2 do ciclo 1 agora rejeitados.
- Divergências (81 dentro da palavra, 73 prefixo, 91 sufixo), todas efeito do NFC: (a) marcas combinantes U+0300-0341 compõem com a letra anterior e são aceitas ("Jose"+U+0301 = "José", correto; sozinhas ou no início são rejeitadas); (b) letras com exclusão de composição (U+0958-095F, U+09DC-09DF, U+0A33/0A36/0A59-0A5E, U+0B5C-0B5D, U+0F43..., U+FB1D-FB4E, U+1D15E-1D164, U+1D1BB-1D1C0, U+2ADC) decompõem em base+marca e são rejeitadas (falso positivo; limitação já aceita para marcas não latinas, mas inclui hebraico/devanágari comuns: ver B4).
- Casos da spec (AC14), em `v10nome`: rejeitados U+3164, U+2800, U+2061, U+034F, C0, NBSP+espaço+NBSP, ". .", "1 2", ZWJ, RTL override, tag, emoji, "Ana" (1 palavra), "Ana ª". Aceitos "Ana Souza", "José Maria", "Maria da Conceição D'Ávila", NFD "Jose"+U+0301" Maria", "Ana-Maria Souza", "山田 太郎". Também em t-ciclo2-12-db (102/102): mesmo resultado em `_sign_profile_apply`, `sign_me.profile_complete` e `sign_onboarding_done`, migração 2x sem erro e reversão.
- `Ａna Souza` (largura total) e "A B" são aceitos (sem NFKC; mínimo de 3 caracteres). Coerente com a spec.

## (3) Aviso de #access_token (navegador, Playwright contra o fake)
- Link de cadastro SEM sessão (type=signup): shell com banner "Você entrou como ok@teste.example. Não é você?" + botões "Sair" (51x44) e "Fechar aviso" (105x44); token some da URL; vai ao onboarding. 320/768/1280/2560, claro e escuro: sem rolagem horizontal, alvos >= 44 px.
- Link de recuperação SEM sessão e COM sessão de outro usuário: Nova senha mostra "Conta: pronto@teste.example" e o aviso com "Sair".
- Token lixo: vai a `#/entrar` com "Não foi possível usar este link", sem aviso e sem "Você entrou". `#error_code=otp_expired`: "Link inválido" com as duas saídas.
- E-mail hostil (`<img onerror>`) no aviso: 0 imagens injetadas, texto literal.
- "Sair" faz logout local (t-seg AC-R1 e M1 da auditoria, verdes).

## (4) Colar "123 456"
Entrar com conta MFA, Ctrl+V real do navegador (clipboard): "123 456", "12-34-56", " 123456 ", "123456 7" e NBSP viram 123456; colar sobre "99" vira 123456; digitar "123 456" vira 123456; login com código colado funcionou. O M1 do ciclo 1 está corrigido. Residual (B2): inserção por `insertText` (IME/autofill de alguns teclados, sem evento paste) de "123 456" ainda dá "12345" por causa do `maxlength=6`.

## (5) Capturas do ciclo 2 (abri todas, em montagens por conjunto, 320/768/1280/2560 x claro/escuro)
- Banner do shell com Sair (capturei eu, `aviso-signup-*`): sem corte, quebra de linha correta em 320, botões lado a lado em >=768, contraste bom nos dois temas. A captura `seg-aviso-shell-*` do próprio teste mostra o OUTRO aviso (senha alterada/Abrir Segurança), não o banner "Você entrou como" (B3).
- Cartão "Outros aparelhos" (`seg-banner-sucesso-*`): texto novo sem "Supabase", botão e banner de sucesso íntegros, grade de 2 colunas >=1280, centralizado em 2560, claro e escuro.
- Foco do modal (`seg-modal-*`): anel/borda neutros (rgb(43,35,33) claro, rgb(245,242,235) escuro, sem vermelho; sem aria-invalid). Não há captura do modal em 2560 no teste (B3); capturei: ok nos dois temas.
- Nova senha com aviso (`seg-nova-senha-*`, `-outro-usuario-*`, idênticas entre si): "Conta:", aviso e "Sair" legíveis em todas as larguras e temas, logo alinhado ao cartão.
- Sem corte horizontal nem ícone > 32 px em nenhuma.

## (6) t-texto, regressão 1.0-1.5, t-shell
Ver tabela. t-texto 837/837; regressão por suítes verdes (1.2 a 1.5 e correções 1.0/1.1). Não rodei a comparação pixel a pixel das capturas contra o commit anterior (`t-regressao` + `cmp-capturas.py`); só `t-regr-pv` (5/5). t-shell: 30 execuções seguidas verdes; a causa registrada (pasta fixa de capturas) segue plausível, não reproduzi a falha no 193b0bb (herdado).

## (7) PD-11: chamadores das RPCs com portão
Busca em apps/admin, partners, news, wealth, site, supabase/functions, scripts e docs:
- **Admin quebra (M1)**: `apps/admin/js/mensageria.js` chama `sign_messaging_get`, `sign_roots_list`, `sign_messaging_save`, `sign_root_add`, `sign_root_toggle`. O Admin só exige a etapa do código se `me.require_mfa` (app.js:343-344). Se `backoffice_settings.require_mfa` for false em produção (local: false; produção NÃO consultada) e o staff tiver fator TOTP verificado na conta (por exemplo ligado no Sign), a sessão do Admin fica aal1 e a tela Mensageria falha. O erro aparece cru ("aal2_required"), pois `message()` do Admin não o traduz.
- Partners: o PD-11 cita `sign_company_*`, mas não há chamador em apps/partners. Só `assinar.js` chama `sign_public_*`/`sign_collection_*`, que não têm portão. PD-11 está superestimado nesse ponto (os chamadores de `sign_company_*` são o próprio apps/sign).
- Admin usa `bo_sign_*` (outro prefixo, sem portão) e colunas `sign_account_id`: não afetados. News, Wealth, site, Edge Functions: nenhum chamador.
- Funções `bo_*`/Wealth de produção que chamem RPCs `sign_*` por dentro não puderam ser vistas (esquema local só tem o Sign).

## Achados por severidade
### MÉDIO
- **M1. PD-11 aberto: Admin/Mensageria pode quebrar com o portão.** Reproduzir (local): fator verified para um staff + JWT aal1 + `sign_messaging_get()` = `aal2_required`; ler `apps/admin/js/app.js:343`. Correção sugerida: antes de aplicar, consultar `require_mfa` em produção; se false, o Admin deve pedir o código quando houver fator verified (não só quando `require_mfa`), ou `sign_messaging_*`/`sign_root_*` ficam fora do portão e usam `is_staff()`; traduzir `aal2_required` no Admin. Bloqueia a aplicação da migração, não a seção.
- **M2. Quem perde o aplicativo não tem destino real** (herdado do M2 do ciclo 1): `supportEmail` continua vazio em `apps/sign/js/config.js`. Bloqueia ligar o MFA em produção (P1.6-01, Yuri).
### BAIXO
- **B1. Exceções do portão: texto da migração inexato.** O cabeçalho diz que funções `_` não têm grant a authenticated, mas `_email_funder(jsonb)` (SECURITY DEFINER, não é do Sign) tem EXECUTE para authenticated e, dado um `operation_id`, devolve o `funder_id` da operação de qualquer fundo (oráculo de UUID; difícil de explorar por exigir o uuid). Pré-existente. Funções puras (`_sha256`, `_html_escape` etc.) têm EXECUTE via PUBLIC. O t-seg-db ignora o prefixo `_`, então não pegaria. Sugestão: revoke em `_email_funder` e citar na lista de exceções.
- **B2. `insertText` de "123 456" vira "12345"** (autofill/IME). Colar normal está correto.
- **B3. Lacunas de evidência:** o teste não captura o banner "Você entrou como… Sair" do shell nem o modal em 2560; as capturas `seg-nova-senha-*` e `-outro-usuario-*` são byte a byte iguais.
- **B4. Nome:** letras com exclusão de composição (hebraico FB1D-FB4E, devanágari 0958-095F, bengali, gurmukhi, tibetano) são rejeitadas; sem NFKC. Limitação aceita, mas mais ampla do que "alguns alfabetos".
### INFORMATIVO (herdados da auditoria do ciclo 1, não corrigidos por decisão)
- Reautenticação da senha só no cliente (M3), limite de 5 erros só visual (B1), ativação de MFA por token aal1 de conta sem MFA (B2): dependem do Auth real. PD-5 (orçamento de JS: +5,0 kB no caminho de entrada, +12,4 kB total) segue para decisão do Maestro.
- O MFA do Sign é da conta do Auth: Wealth/Partners não têm etapa de código nem portão; o texto da tela não deve prometer proteção fora do Sign.

## Conferência dos achados do ciclo 1
A1 corrigido (prova acima). M1 (colar) corrigido. M2 (suporte) aberto (P1.6-01). M3 (JS) segue como decisão PD-5. M4 (assertiva vazia) corrigida (teste com condições reais). B1 (texto "login gratuito do Supabase") corrigido. B2 (foco vermelho) corrigido. Auditoria: M1 (aviso para qualquer #access_token) corrigido; M2 e B3 (nome, ª/º) corrigidos; I1 (área de transferência) corrigido no código (`writeText('')` ao ativar/cancelar; não testei o clipboard real fora do Chromium).

## Checklist por bloco (resumo)
1 Funcional OK. 2 Vínculos OK (banner e Sair, Voltar ao Entrar, links inválidos). 3 Estados OK (token lixo, error_code, e-mail hostil); duas abas reais não testadas. 4 Dados OK (nome por varredura; migrações idempotentes e reversíveis nos testes). 5 Segurança OK para o A1; ressalvas M1, B1. 6 Design/UX OK. 7 Responsivo OK (capturas abertas). 8 Acessibilidade: alvos >= 44 px e foco visível medidos; leitor de tela não testado. 9 Desempenho: custo do portão medido pelo desenvolvedor (~0,1 ms), não refeito por mim. 10 Conteúdo: `[preencher]` preexistentes e M2. 11 Regressão OK (ver tabela).

## Não testado
Supabase/GoTrue reais (`qr_code`, `insufficient_aal`, limites, unenroll exigindo aal2 no servidor, `logout?scope=others`, TTL de tokens); estado de PRODUÇÃO (`require_mfa`, grants reais, `bo_*` e funções Wealth que possam chamar RPCs `sign_*`, locale do Postgres); função de borda do certificado (P1.6-02); `signature_receipt` (falta `_require_company` no local); `sign_public_get/submit` (falta `fund_documents`); comparação pixel a pixel contra o commit anterior; reprodução da falha antiga do t-shell no 193b0bb; duas abas reais com MFA; aplicativos autenticadores reais; leitor de tela; Safari e Firefox; clipboard fora do Chromium; desempenho do portão (não remedido).

## Próximo passo
Registrar M1 como condição de aplicação da 20261130140000 (Yuri/Arquiteto: valor de `require_mfa` em produção e decisão sobre o Admin), tratar B1 e a evidência B3 em passada curta, e levar ao Yuri P1.6-01 e PD-5. Nenhuma reverificação completa é necessária se só o Admin/migração forem tocados; se `sign_messaging_*`/`sign_root_*` saírem do portão, rodar t-seg-db de novo.
