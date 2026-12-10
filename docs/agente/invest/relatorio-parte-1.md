# Relatório da Parte 1 · Acesso e conta · Lottus Invest · 10/12/2026

**Veredito da Fase 5 (verificador, contexto limpo): Aprovada com ressalvas.** Seção 1.8 ciclo 2: Aprovada. Auditoria de dados (auditor): aprovada com ressalvas (`auditoria-parte-1-banco.md`).

Evidência: 7 jornadas ponta a ponta por sonda própria (convite → criar → confirmar → entrar → vincular → painel → conta → sair; conta existente; recuperação de senha; sem acesso; termos pendentes; MFA; sessão expirada e logout em outra aba); 15 rotas × 4 estados e 64 links; regressão geral: termos 374, semacesso 238, conta 358, recuperar 427, entrar 319, criar 346, vincular 165, convite 174 (todas verdes); `check.mjs` 678 arquivos 0 erro; smoke invest sem problema; testes de banco `invest_acesso` 54/54. Desempenho local: JS 80,6 KB gzip (orçamento 200 KB); h1 visível em ~1,4 s em 4G lento com CPU 4x e ~3,9 s em 3G com CPU 6x.

Conferência de produção feita pelo Maestro em 10/12/2026 (leitura): funções `invest_*` existem; anon executa só `invest_invite_get`; `invest_legal_pending` e `invest_accept_terms` existem e são executáveis só por authenticated; `invest_legal_versions` 0 linhas; `invest_acceptances` 0 linhas; job `lottus-invest-hits-purge` presente. (O relatório do verificador afirma que a migração "não está aplicada": está aplicada desde 09/12.)

## Pendências para fechar o G5 e próximos passos
- Bloqueiam a Parte 2 (antes de qualquer RPC de dado): I-024/A-01 (aal2 no servidor), N2/I-035 (guarda de termos pendentes), migração 2 (I-034).
- Bloqueiam o release: I-003, I-004, I-008, I-014, `contatoFundo`, I-010, I-019, I-028, I-032/I-033, I-015, I-020.
- Média/baixa que seguem: I-006, I-009, I-013, I-021, N3 (texto do 5xx em `vincular.js`), N6 (código morto em `em-breve.js`), N8, textos de erro duplicados em ~8 arquivos.

Não testado: Auth e RPCs reais (tudo simulado), outros navegadores e aparelhos, leitor de tela, LCP/p95 em produção, link de recuperação reutilizado com Auth real.
