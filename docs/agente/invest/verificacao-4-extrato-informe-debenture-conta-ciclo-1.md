# Verificação: Invest, telas novas e casca (ciclo 1, 23/12/2026)

Verificador independente (contexto limpo). **Veredito: aprovada com ressalvas.** Nenhum achado bloqueante ou alto. CLS da Conta a 390 px (0,048 nesta rodada; 0,138 em outra) e P11 do Painel (2158 ms vs 2000 ms, hipótese medida com CPU 4x) **não bloqueiam**; reavaliar com o app publicado.

Seções: Evolução, Extrato, Informe, Debênture, Conta = aprovadas com ressalvas; casca/roteador/import() dinâmico = aprovada.

Evidência: check.mjs 773 arquivos 0 erro; testes SQL 36/54/9/92/28/28/50/31 (exit 0, idempotentes); suítes conta 373, evolução 179, informe 65, extrato 103, debênture 69, convite 174, criar 346, entrar 319, recuperar 427, sem-acesso 244, termos 389, vincular 177 OK; Painel 171 ok e P11 falhou; matriz 0 altos/médios (18 baixos de aria-live); contraste 0 falhas; JS 138 KB gzip. Teste manual 160–2560 px, claro/escuro, estados vazio/erro/rede/offline, CSV (2000 linhas, BOM, `;`, CRLF, injeção de fórmula neutralizada), impressão, ids inválidos, links profundos sem sessão.

## Achados
- M-1 (médio): tabelas de Aportes/Resgates da Debênture (e Evolução) a 390 px escondem a coluna "Valor" (rola por dentro). Desenho aceito (RN3.6.6), mas na debênture o valor é central. Decidir se vira cartões.
- M-2 (médio): barra de 5 itens fica no topo em telas estreitas e só com ícones a 320 px (rótulos só para leitor de tela); divergência com o pedido de barra inferior. Decidir.
- B-1: foco sem contorno visível em controles nativos de `input type=date` e no skip link.
- B-2: lista de anos do Informe usa data local do navegador; servidor usa Brasília (virada de ano: `invalid_year`).
- B-3: resumo "pendentes" do Extrato soma resgates e juros sob o rótulo "resgates pendentes".
- B-4: 18 achados de aria-live (conhecidos).
- A-2: achado da a11y em `#/debenture` é falso positivo (tabela dentro de `<details>` fechado).

## Não testado
Dispositivo real, Safari/Firefox, Supabase real (só interceptação e Postgres local), EXPLAIN/volume real, Lighthouse/rede real, CSV no Excel pt-BR, impressão real, leitor de tela, zoom 200%, teclado virtual, logout cruzado entre abas, migrações em branch do Supabase.
