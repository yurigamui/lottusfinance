# Verificação: Invest / 1.2 Criar conta · ciclo 1 · 09/12/2026
[VERIFICADOR] · Ambiente: local (Node com a CSP do `_headers`, Chromium/Playwright, Supabase simulado por rota; zero requisição externa) · Versão: b105faf

## Veredito: Aprovada com ressalvas
Sem bloqueante nem alto; 1 médio (M1) e 8 baixos/informativos. Verificação com scripts próprios (v2/t1–t9) além da suíte do desenvolvedor (315/315; convite 163/163; `check.mjs` limpo; `smoke.mjs invest` sem problema). Nada alterado fora de `apps/invest` e `scripts/invest-local`.

## Resultado por bloco
Funcional OK (AC1–AC8, AC11) · Estados OK (500, 503, 502, 429, rede, 400, `signup_disabled`, `weak_password`, timeout de 15 s) · Vínculos OK · Banco/RLS: não aplicável · Desempenho OK (JS ≈ 50 KB gzip) · Responsivo OK (160 a 2560, celular deitado, e-mail de 200 caracteres, teclado virtual simulado) · Acessibilidade OK com ressalvas · Segurança OK com a ressalva M1 · Conteúdo OK · Regressão 1.1 OK.
Destaques: DOM byte a byte idêntico entre e-mail novo, ofuscado e 422 (tempos 58/71/69 ms); 1 chamada em duplo clique e Enter×5; 17 variantes de hash do Auth sem token em console, DOM, título, storage, cookies, URL de rede, Referer ou histórico, e sem sessão criada; reenvio 60 s e 3 por hora (relógio falso).

## Achados
| ID | Sev. | O que | Situação |
| --- | --- | --- | --- |
| M1 | Médio | `/#/entrar#access_token=…&type=signup` (hash duplo): o roteador não o trata como hash do Auth; token fica na barra e no histórico e o aviso não aparece. O `emailRedirectTo` já contém `#/entrar`, então o GoTrue real pode gerar exatamente essa forma | A corrigir na construção da 1.3 (roteador trata `#/<rota>#<fragmento do Auth>`) |
| L1 | Baixo | "Faltam 7." duplicado (mensagem de erro e contador) | A corrigir na 1.3 |
| L2 | Baixo | Voltar de Termos descarta senha e aceite | Pendência (aceita na spec) |
| L3 | Baixo | Reenvio que falha consome 1 das 3 tentativas; contador por aba, não por navegador | A corrigir na 1.3 (não contar falha de rede/500) |
| L4 | Baixo | Sem `maxlength`; tamanho em UTF-16; senha só de espaços passa | A corrigir na 1.3 (limite e espaços) |
| L5 | Baixo | `aria-describedby` + `role=alert` pode ler em dobro | Verificar com leitor de tela real |
| L6/L7/L8 | Baixo | `TypeError: Failed to fetch` no console em erro de rede (sem dado sensível); fonte em px; e-mail > 254 caracteres sem limpar o token | Pendências |

## Não testado
Auth real (envio, confirmação, formato real do hash, rate limit, "Confirm email" e mínimo de 10 no painel, allow-list de redirect), e-mail real e abrir o link em outro aparelho, leitor de tela, outros navegadores e aparelho real, fonte ampliada do sistema, bfcache real, LCP em 4G.
