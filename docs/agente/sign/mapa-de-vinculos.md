# Mapa de Vínculos: Lottus Sign
Vínculos reais da Parte 1, **fechado em 01/12/2026** (código lido; jornada ponta a ponta do verificador em 01/12). Colunas "Verificado em" dizem o que foi visto e o que não foi.
| Seção de origem | Elemento | Destino | Existe volta? | Verificado em |
| --- | --- | --- | --- | --- |
| index.html | "Verificar documento" | verificar.html | Sim (logo) | 23/11 |
| assinar.html | "Verificar autenticidade" (após assinar) | verificar.html?c= | Parcial | 23/11 |
| verificar.html | "Verificar outro documento" | verificar.html | Sim | 23/11 |
| `#/entrar` | Esqueci minha senha (grava `rec_email` só se o e-mail for válido) | `#/recuperar` (1.2) | Sim (Voltar ao Entrar) | 28/11 |
| `#/entrar` | Verificar um documento | verificar.html | Sim (logo) | 24/11 |
| `#/entrar` | Login confirmado, onboarding pendente | `#/onboarding/1` (1.3) | Sim (Sair) | 24/11 |
| `#/entrar` | Login confirmado, onboarding feito | rota de origem na lista branca ou `#/documentos` (lista real da 2.1) | Sim (Sair) | 24/11; 2.1 em 01/12 (construída, não verificada) |
| `#/criar` | Cadastro enviado | tela "Confirme seu e-mail" → Reenviar, Usar outro e-mail, Entrar | Sim | 24/11 |
| e-mail do Auth | link de confirmação | `#/onboarding/1` ou `#/entrar` com aviso | Sim | 24/11 |
| e-mail do Auth | link de recuperação válido | `#/nova-senha` (marcador `rec_ok`) → Salvar → destino normal (`#/documentos` ou `#/onboarding/1`) | Sim (Voltar ao Entrar sai da sessão do link) | 28/11; verificado na jornada de 01/12 |
| e-mail do Auth | link vencido/usado (`#error_code=...`) ou `setSession` com erro | `#/nova-senha` estado "Link inválido" → Pedir novo link (`#/recuperar`) / Voltar ao Entrar | Sim | 28/11; verificado na jornada de 01/12 |
| `#/recuperar` | Enviar link | tela neutra "Verifique seu e-mail" → Reenviar, Usar outro e-mail, Voltar ao Entrar | Sim | 28/11; verificado na jornada de 01/12 |
| `#/nova-senha` sem `rec_ok`/sessão | aberta direto | `#/recuperar` com aviso | Sim | 28/11; verificado na jornada de 01/12 |
| `#/conta/perfil` | abas Verificação e Segurança | `#/conta/verificacao`, `#/conta/seguranca` | Sim (menu, abas, Documentos) | 26/11 |
| `#/conta/perfil` | "Verificar contato" | `#/conta/verificacao` | Sim | 26/11 |
| shell | menu Documentos / Conta; avatar → Conta, Sair | `#/documentos`, `#/conta/perfil`, `#/entrar` | Sim | 26/11 |
| `#/conta/verificacao` | Voltar ao perfil / Ir para meus documentos / Corrigir meu CPF | `#/conta/perfil`, `#/documentos`, `#/conta/perfil` | Sim | 27/11 |
| `#/onboarding/1..3` | Salvar e continuar / Continuar / Concluir / Pular certificado / Voltar / Sair | passo seguinte, `#/documentos`, passo anterior, `#/entrar` | Sim | 27/11 |
| `#/conta/seguranca` | Sair desta sessão / Sair de todos os outros aparelhos (confirma) / Salvar nova senha / Ativar e Desativar verificação em duas etapas | `#/entrar`; permanece na tela com banner ou toast; 401/403 = `#/entrar` com aviso de sessão | Sim | 30/11; verificado no ciclo 2 da 1.6 e na jornada de 01/12 |
| `#/entrar` | senha certa com MFA ativo | etapa "Código de verificação" (`views/codigo.js`) → código certo → destino normal; "Usar outra conta" (logout local) / "Preciso de ajuda" (mailto do suporte) | Sim | 30/11; verificado no ciclo 2 da 1.6 e na jornada de 01/12 |
| `#/nova-senha` | link de recuperação de conta com MFA | "Confirme que é você" (código) → formulário → destino; `insufficient_aal` na troca volta ao código | Sim (Voltar ao Entrar, logout local) | 30/11; verificado no ciclo 2 da 1.6 e na jornada de 01/12 |
| `#/nova-senha` | link vencido ("Link inválido") | "Pedir novo link de senha" (`#/recuperar`) / "Reenviar e-mail de confirmação" (`#/entrar` com o reenvio) / Voltar ao Entrar | Sim | 30/11; verificado no ciclo 2 da 1.6 e na jornada de 01/12 |
| qualquer rota privada | sessão aal1 com MFA ativo, ou RPC com `aal2_required` | `#/entrar` na etapa do código (o app nunca monta) | Sim | 30/11; verificado no ciclo 2 da 1.6 e na jornada de 01/12 |
| shell | aviso "Senha alterada. Não conseguimos sair dos outros aparelhos…" → Abrir Segurança | `#/conta/seguranca` com foco em "Outros aparelhos" | Sim (Fechar aviso) | 30/11; verificado no ciclo 2 da 1.6 e na jornada de 01/12 |
| `#/entrar` | etapa "Código de verificação": "Preciso de ajuda" | mailto do suporte (`supportEmail` vazio hoje: sem destinatário; P1.6-09 bloqueia ligar o MFA em produção) | Sim | 01/12 (mailto sem destino real) |
| `#/nova-senha` | e-mail da conta + "Não reconhece? Sair" (ciclo 4, texto neutro) | logout local → `#/entrar` | Sim | 01/12 |
| `#/conta/verificacao` | "Gerar desafio" → assinar o texto com o certificado → "Vincular" (borda `sign-cert-validate` + `_sign_cert_save`) | cartão do certificado vinculado (nível Qualificada); "Pular certificado" no onboarding só sem certificado | Sim (Voltar ao perfil) | 01/12 (borda SIMULADA no teste; a real, T-07, não foi testada) |
| `#/onboarding/3` | Certificado (opcional): Gerar desafio / Pular / Concluir | `#/conta/verificacao` (certificado) ou `#/documentos` | Sim (Voltar) | 01/12 |
| `#/conta/perfil` | "Níveis de assinatura": Ir para Verificação; Ir para Documentos | `#/conta/verificacao`, `#/documentos` | Sim | 01/12 |
| `#/envio/novo`, `#/plano` | tela "em construção" (Partes 2 e 5) | saída "Ir para Documentos"; menu lateral só mostra Documentos e Conta | Sim (menu) | 01/12 (tela provisória por desenho) |
| `#/documentos` (2.1) | menu Documentos, logo, `.org`; login concluído; link `de=` | lista (sign_env_list) | Sim | 2.1: construída em 01/12, não verificada |
| `#/documentos` (2.1) | botão "Novo envio" (page-head e CTA do vazio total) | `#/envio/novo` (em construção, saída "Ir para Documentos") | Sim | 2.1: percorrido no t-docs.cjs (AC3), 01/12 |
| `#/documentos` (2.1) | linha (nome, "Abrir" ou clique na linha; no celular a linha inteira) | `#/documentos/<id>` (provisório "Detalhe do documento", em construção; a 2.2 troca a tela) | Sim ("Voltar para Documentos"; a busca e o filtro continuam) | 2.1: t-docs.cjs (AC10), 01/12 |
| `#/documentos` (2.1) | "Tentar de novo", "Limpar filtros", "Mostrar mais N" | a própria lista | n/a | 2.1: t-docs.cjs (AC4 a AC6) |
| `#/documentos` (2.1) | estado sem permissão: "Ir para Conta" | `#/conta/perfil` | Sim | 2.1: t-docs.cjs (AC8) |
| `#/documentos` (2.1) | sessão morta (401 ou `not_authenticated`, no gate, no shell ou na lista) | `#/entrar` (replace) com "Sua sessão terminou. Entre de novo para continuar."; depois do login volta a `#/documentos` | Sim | 2.1: t-docs.cjs (AC7), 01/12 |
| `#/documentos/<id>` | rota dinâmica provisória; fora da lista branca do `de=` (a 2.2 decide o retorno do e-mail "assinou/recusou", P2.1-03) | `#/documentos` | Sim | 2.1: t-docs.cjs (AC10) |
| qualquer rota inexistente | `#/inexistente` (com sessão: dentro do shell; sem sessão: página pública) | "Ir para Documentos" / "Ir para o início" (`#/entrar`) | Sim | 01/12 |
| shell | avatar → Conta, Sair; "Ir para o conteúdo" | `#/conta/perfil`, `#/entrar` (logout), foco no h1 | Sim | 01/12 |
| shell | aviso "Você entrou como x. Não é você?" (link de cadastro) → Sair / Fechar aviso | logout local → `#/entrar`; fecha | Sim | 01/12 |
| Admin `#/mensageria` | aba Certificados: adicionar raiz ICP-Brasil (`sign_root_add`), ativar/desativar (`sign_root_toggle`); aba Canais (`sign_messaging_save`) | tabelas `sign_trusted_roots`/config lidas por `sign_cert_challenge` e pela borda do certificado: a cadeia aceita no vínculo (Sign `#/conta/verificacao`) depende destas raízes. Fora do portão aal2 (ciclo 4); exigem nível admin + MFA do Admin (migração 20261126120000_admin_seguranca_sign_mensageria, não aplicada) | Sim (Admin: menu) | NÃO testado em navegador (Admin); só leitura de código e `t-admin-aal` |
| Admin `#/mensageria` | erro `aal2_required` | mensagem PT-BR sem caminho prometido + "Tentar de novo" (errorCard); sem derrubar a sessão | Sim | 01/12 (teste do core.js e de código) |
| e-mail "assinou" / "recusou" (`sign_env_public_submit`, `sign_env_public_decline`) | botão "Acompanhar" / "Ver detalhes" | `https://sign.lottusfinance.com.br/#/documentos/<id>` (M6 troca o antigo `app.html#/doc/<id>`, que não existe no app). Sem sessão: `#/entrar`; `#/documentos/<id>` não está na lista branca do `de=`, então depois do login cai em `#/documentos` (P2.1-03, a 2.2 resolve) | Parcial (volta ao login e à lista) | 2.0: e-mails lidos em `net.http_calls` no t-p2-db (M6 não aplicada; rota real só na 2.2) |
| `#/documentos` (2.1) | `sign_env_list` (hoje) / `sign_env_page` (a 2.1 ainda não a chama) | `sign_env_page`: cursor `next.created_at` como string opaca, `counts` e `total` só na 1ª página; erros `invalid_cursor`, `invalid_status`, `email_not_confirmed` | n/d | 2.0: banco e fake provados; tela não migrada |
| `#/envio/novo` (2.3 a 2.5, futuras) | `sign_env_create` com `idem` dentro de `p` | `profile_incomplete` leva a `#/conta/perfil`; `invalid_signer.detail` = posição do signatário; `idem_mismatch` e `invalid_idem` são erros gerais | n/d | 2.0: só banco (M4/M5 não aplicadas) |
| `#/documentos/<id>` (2.2, futura) | "Mostrar CPF" | `sign_env_signer_cpf(p_signer)` (CPF completo só ao dono; `sign_env_get` devolve mascarado) | n/d | 2.0: só banco (M3 não aplicada) |
| Banco (2.0, M4/M5) | tabela `sign_env_idem` (owner, idem, envelope_id, payload_hash, created_at; RLS sem policy, sem grant a anon/authenticated) | escrita e leitura só por `sign_env_create` (DEFINER); purga: `_sign_env_idem_purge()` (service_role) agendada como `lottus-sign-env-idem-purge` (03:17) SE `pg_cron` existir, mais a limpeza de 24 h por dono dentro do próprio create | Reversão: `reversao-p2-m4.sql` (recusa se alguma função citar `sign_env_idem`) | 2.0: t-p2-db; cron NÃO exercitado local |
| Banco (2.0, M1) | 8 helpers `_` (`_sign_env_state`, `_sign_norm_q`, `_sign_text_safe`, `_sign_signer_name_ok`, `_sign_profile_complete`, `_senv_detail_url`, `_sign_env_item`, mais `_sign_env_idem_purge` da M4), todos só `service_role` | usados por `sign_env_page`, `sign_env_list`, `sign_env_get`, `sign_env_create` e pelas 2 públicas (link) | Reversão: M1 por último (`reversao-p2-m1.sql` recusa enquanto algo os citar) | 2.0: t-p2-db |
| `sign_env_get` (M3) | CPF do signatário agora MASCARADO (`***.456.789-**`); portões aal2, `not_authenticated` e `email_not_confirmed`; não dono = `not_found` | o CPF completo só por `sign_env_signer_cpf` (VOLATILE, só o dono) | n/d | 2.0: t-p2-db; sem chamador no repositório |
| `sign_env_list` (M3) | passa a responder `email_not_confirmed` (antes 200) | ramo `email_not_confirmed` da tela 2.1 deixa de ser só defensivo | Sim (Entrar/Conta) | 2.0: t-docs-db |
| `sign_env_create` (M5) | novos erros `profile_incomplete`, `idem_mismatch`, `invalid_idem`, `invalid_message`, `invalid_expires`, `invalid_sequential`; `invalid_signer.detail` = posição | tela de envio (2.3 a 2.5) | n/d | 2.0: só banco |
