# Ficha do Módulo: Lottus Sign / Certificado digital (ICP-Brasil)

11/12/2026 · v0.1 · `idealizador` · Status: **especificação, NÃO construída, NÃO verificada**. Nada em produção. Custo zero (decisão do Yuri: "não quero pagar nada"). Nível prometido: Avançada, com ICP opcional (J-01 aguarda texto jurídico). Pedido do Yuri em 11/12: "Desenvolver sistema para certificado digital".

Avisos do idealizador: (1) a numeração usa **C.1 a C.9** para não colidir com a Parte 4; (2) "exigir ICP por envelope" (Q4) reabre decisão descartada em 24/11; (3) dependência dura: a Edge Function de validação (T-07/D-02) **não está no repositório**, sem ela não há "Qualificada" confiável no servidor; (4) nenhum fato jurídico, preço, fingerprint de raiz, OID de política ou limite de plano foi inventado: tudo `[preencher]`.

## 1. Problema
Hoje o Sign só **vincula** um certificado ao remetente (1.5: desafio, arquivo assinado, função de borda T-07 inexistente no repo). Faltam: (a) o remetente assinar com o certificado; (b) o signatário usar certificado; (c) assinatura criptográfica verificável por terceiros; (d) o verificador público validar cadeia/validade/revogação; (e) o formato do arquivo assinado está `[preencher]`; (f) a validação real da cadeia está "não verificada".

**Promessa:** quem tem certificado ICP-Brasil assina com ele no próprio navegador, e qualquer pessoa confere a assinatura sem confiar na Lottus.

## 2. Papéis
- **Remetente (logado):** vincula A1 (ou prova externa A3), assina como signatário do próprio envelope. Não altera CPF para casar com o certificado (R5); não grava `cert_*` direto.
- **Signatário (token):** assina com certificado cujo CPF = CPF do convite (opcional). Não vincula certificado a conta.
- **Verificador (anon):** valida assinaturas, cadeia, validade e revogação registrada **no navegador**.
- **Admin:** cadastra/ativa raízes. Não vê chaves/arquivos (não existem no servidor).

## 3. Limites técnicos sem custo
- **Navegador (zero):** ler .pfx/.p12 e extrair cadeia (PKI.js + ASN.1.js; node-forge só se PKCS#12 legado exigir; licenças/versões `[preencher: conferir]`; vendorizar, sem CDN, hash conferido); assinar CAdES-BES destacado com WebCrypto (RSA SHA-256; ECDSA `[preencher: testar]`); validar cadeia/validade/KeyUsage/CPF (lib pura, a mesma no teste Node e na Edge).
- **Exige Edge Function:** revogação CRL/OCSP (CORS/HTTP misto) e gravação confiável de `cert_chain_ok`. Custo/limites do plano `[preencher]`. Sem Edge: "revogação não conferida" e `cert_pending`.
- **Não dá sem custo/terceiro:** carimbo do tempo ICP-Brasil (J-03), LTV, A3/token (PKCS#11 não acessível no navegador; só via assinatura externa `.p7s` ou componente de terceiro `[preencher]`), PAdES embutido (alto esforço, só sequencial).
- **Regra de ouro:** chave privada A1 e senha **nunca** saem do navegador, nem vão ao banco/log/storage/rede.

## 4. Jornada
1. Conta > Verificação: "Usar certificado A1", .pfx/.p12 + senha; navegador mostra titular, emissor, validade, CPF mascarado.
2. Navegador assina o desafio (texto do `sign_cert_challenge`, byte a byte) e envia só `{nonce, signed_b64}` + cadeia pública ao `certEndpoint`.
3. Edge valida cadeia, validade, CPF, revogação e chama `_sign_cert_save`; conta sobe a Qualificada.
4. Ao assinar envelope: "Assinar com certificado digital": CAdES sobre o sha256 do PDF; servidor valida e registra com o evento `signed`.
5. Relatório/PDF final indicam o método por signatário.
6. Verificador público recalcula tudo no navegador.
7. A3: caminho externo ou "indisponível" até Q6.

## 5. Seções (ordem de construção)
| # | Seção | Parte | Objetivo | Depende |
|---|---|---|---|---|
| C.1 | Núcleo de validação (lib pura + fixtures) | 1 | PKCS#12/X.509/CMS, cadeia, CPF, CAdES; sem UI/banco | nada |
| C.2 | Raízes confiáveis e política | 1/Admin | fonte única das âncoras; leitura pública; marca de teste | C.1 |
| C.3 | Vincular certificado A1 à conta | 1 (estende 1.5/1.3) | assinar desafio no navegador; fecha o `[preencher]` do formato | C.1, C.2 |
| C.4 | Revogação e função de borda | 1 (T-07) | CRL/OCSP via Edge; good/revoked/unknown | C.1, C.2 |
| C.5 | Assinar documento com certificado (CAdES destacado) | 3 (3.1) | assinatura ICP por signatário | C.3, C.4, Parte 3 |
| C.6 | Nível na conta e no envelope | 2/3/5 | `levelOf`, `envLevel`, selos | C.5 |
| C.7 | Verificador público | 4 | recalcular no navegador | C.5 |
| C.8 | PAdES no PDF final | 4 (4.4) | embutido, só sequencial (fase 2, Q5) | C.5 |
| C.9 | A3/token | 1 | via externo ou terceiro (Q6) | decisão |
Executáveis agora (sem Parte 3): C.1, C.2, C.3 com Edge simulada, C.4 com servidor OCSP/CRL de teste.

## 6. Regras de negócio
**Chave e segredo**
- RN1 Nenhuma requisição contém bytes do .pfx, a senha ou a chave PKCS#8 (teste: interceptar todo o tráfego e procurar base64/hex/senha do fixture: 0 ocorrências).
- RN2 Nada persiste: sem localStorage, sessionStorage, IndexedDB, cookies, Cache API; nada em console/mensagem/`title`/atributo/log, inclusive em erro.
- RN3 Chave importada no WebCrypto como não extraível; buffers zerados após importar (melhor esforço; limite declarado).
- RN4 Arquivo e senha pedidos a cada sessão de assinatura; `autocomplete="off"`; senha limpa após uso e em erro.
- RN5 Assinar exige clique explícito com resumo (nome do documento e sha256 abreviado; no vínculo, o texto exato do desafio).
- RN6 Sem `eval`/`new Function`, sem CDN; CSP não afrouxada (se a lib exigir wasm/worker, perguntar ao Yuri antes).

**Validação**
- RN7 .pfx/.p12 até 256 KB, senha até 128 caracteres; cifras PKCS#12 aceitas `[preencher após testar com A1 real]`; não suportado → "Formato do arquivo não suportado" + saída "Usar assinatura externa".
- RN8 Cadeia: cada elo assinado pelo seguinte; chega a raiz ativa em `sign_trusted_roots`; `notBefore <= agora_do_servidor <= notAfter` em todos; CA com `basicConstraints` e `pathLen`; folha com `keyUsage` digitalSignature/nonRepudiation; no máximo 5 certificados.
- RN9 RSA >= 2048, SHA-256 ou superior; SHA-1 recusado (`cert_weak_algorithm`). `[preencher: política vigente da ICP-Brasil]`.
- RN10 CPF do certificado (OID 2.16.76.1.3.1 em subjectAltName; `[preencher: conferir DOC-ICP-04]`) = CPF do perfil (vínculo) ou do signatário (assinatura); ausente: `cert_no_cpf`; diferente: `cert_cpf_mismatch`. Dos demais campos do OID só se lê o CPF.
- RN11 e-CNPJ não assina nem vincula na v1 (P1-06; Q7).
- RN12 Revogação `good | revoked | unknown` (Edge, no vínculo e em cada assinatura) com `checked_at` e origem; `revoked` recusa; `unknown` **não** promove a Qualificada (Q1).
- RN13 Hora autoritativa = banco (`clock_timestamp()`); `signingTime` do CMS é informativo; sem carimbo ICP (J-03); tela diz "hora registrada pela Lottus" (`[preencher: jurídico]`).
- RN14 Edge: só URLs do próprio certificado (CRLDP/AIA/OCSP), http/https, bloqueia IP privado/loopback/link-local (SSRF), timeout 8 s, resposta até 5 MB, sem redirecionar para host novo.
- RN15 Falha da Edge nunca vira sucesso: "Validação de certificado indisponível neste ambiente" e envio desligado.

**Assinatura**
- RN16 CAdES-BES destacado (CMS SignedData), conteúdo = PDF original; digest SHA-256 = `sign_envelopes.sha256`; atributos `contentType`, `messageDigest`, `signingTime`, `signingCertificateV2`.
- RN17 Servidor recomputa (digest, assinatura, cadeia, validade, CPF, revogação) e só então grava; o cliente nunca grava nível nem `cert_chain_ok`.
- RN18 Uma assinatura ICP por (envelope, signatário); repetição idêntica é idempotente.
- RN19 Certificado não substitui a prova avançada (link + CPF + código por e-mail + IP/aparelho continuam); evento `signed` registra `method = 'icp_cades'` (Q9).
- RN20 Padrão do Sign: travas envelope→signatário→dono; RPC por token (anon) trata `expired`, `not_your_turn`, `already_signed`, `link_invalid`; RPC de conta com `_sign_aal_ok()`; `grant execute` explícito; sem `anon` em RPC de conta; leituras com token e CPF VOLATILE.
- RN21 CMS até 64 KB; no máximo 10 tentativas/hora por signatário ou usuário (`too_many_attempts` com `retry_after`).

**Nível**
- RN22 Conta Qualificada só com `cert_chain_ok = true`, `cert_not_after > agora` e revogação `good`; uma só `levelOf` (shell.js).
- RN23 Nível do envelope = `envLevel` pura: Qualificada só se todos os signatários concluídos tiverem assinatura ICP verificada; mistura = "Avançada (x de y com ICP-Brasil)"; sem ICP = Avançada; derivado de `sign_env_signatures` e `sign_env_signers`.
- RN24 (hipótese Q4) Envelope pode exigir certificado; signatário sem certificado vê "Pedir outro método ao remetente"; remetente vê o motivo e pode cancelar e reenviar.
- RN25 Certificado vencido depois da assinatura não invalida a assinatura feita enquanto válido e com revogação `good` registrada; a conta perde o nível (texto `[preencher: jurídico]`).

**Verificação**
- RN26 Verificador recalcula no navegador (hash do PDF, CMS, cadeia contra raízes ativas via RPC anon de leitura, validade na data do registro, revogação registrada); **não confia** no selo do servidor.
- RN27 Resultados por assinatura: `válida`, `inválida`, `cadeia não confiável`, `revogada`, `revogação não conferida`, `não foi possível verificar`. Nunca "ok" por padrão.
- RN28 CPF só mascarado; nenhum campo extra do certificado.

**LGPD**
- RN29 Servidor guarda só: CMS, cadeia pública, fingerprint SHA-256 da folha, serial, emissor, validade, revogação, `checked_at`, `method`. Nunca senha, chave, PKCS#12.
- RN30 Nenhum certificado real de pessoa em testes, capturas, fixtures ou docs; só sintéticos.

## 7. Entidades (fonte única)
- Pessoa/CPF: `profiles` (nenhum campo novo).
- Certificado da conta: `sign_identity` (existente) + `cert_revocation`, `cert_revocation_at`, `cert_fingerprint` (PD-15: não ampliar a duplicação).
- Âncoras: `sign_trusted_roots` + `kind`, `subject`, `not_after`, `source`, `is_test` (raiz de teste proibida em produção).
- Assinatura ICP: tabela nova `sign_env_signatures` (`envelope_id`, `signer_id`, `format`, `cms_b64`, `cert_fingerprint`, `cert_serial`, `issuer`, validade, revogação, `chain_ok`, `signed_at` do banco; unique (envelope_id, signer_id)).
- Exigência: `sign_envelopes.required_level` (hipótese Q4).
- Eventos: `sign_env_events` (`signed_icp` ou `meta.method`, hash encadeado preservado).
- Migrações `AAAAMMDDHHMMSS_sign_cert_*.sql`, NÃO aplicadas, RLS ligado, escrita só por RPC, reversão testada.

## 8. Micro-especificação por seção (resumo e aceite)
**C.1 Núcleo (lib pura):** `lerPkcs12`, `lerCertificado`, `validarCadeia`, `assinarCades`, `verificarCades`; sem DOM/rede/Date implícito; nunca lança com dado do usuário. Erros: `pfx_senha`, `pfx_formato`, `cert_expired`, `cert_not_yet_valid`, `cert_chain_invalid`, `cert_weak_algorithm`, `cert_no_cpf`, `cms_invalid`, `digest_mismatch`. Orçamento: módulo lazy `[medir; hipótese <= 120 kB]`, entrada do app não cresce; PKCS#12 de 8 KB < 1 s, cadeia de 3 elos < 300 ms, hash de 10 MB < 1 s (`[medir]`). AC: C1.1 fixture válido ok + CPF extraído; C1.2 cada defeito dá o erro exato (vencido, não válido, raiz desconhecida, elo adulterado, SHA-1, RSA 1024, sem CPF, sem keyUsage, CA sem pathLen); C1.3 CMS ida e volta, 1 byte do PDF alterado = `digest_mismatch`, 1 byte do CMS = `cms_invalid`; C1.4 `openssl cms -verify` aceita o CMS e a lib aceita o do openssl `[verificar]`; C1.5 `extractable=false`; C1.6 nenhum erro vaza senha/chave.
**C.2 Raízes:** Admin cadastra via `sign_root_add/toggle/list` a partir da fonte oficial (`[preencher: URL oficial e fingerprints conferidos pelo Yuri]`); RPC anon `verify_roots` só ativas e não-teste; raiz de teste só em banco local. AC: anon lê só ativas sem campos internos; Admin cadastra/desativa e a leitura reflete; raiz de teste ausente com flag de produção; sem raízes = `roots_not_loaded`.
**C.3 Vincular A1:** cartão em Verificação e onboarding passo 3: arquivo, senha, resumo, "Assinar desafio e vincular". Formato que fecha o `[preencher]` da 1.5: `signed_b64` = CMS SignedData DER destacado sobre os bytes UTF-8 do desafio, cadeia incluída (proposta; contrato do endpoint não muda). Estados: carregando (KDF), vazio, erro por causa, sem permissão (`cpf_required`), sucesso, indisponível neste ambiente. Regra 14: texto exatamente `d.text`; nonce de uso único. AC: C3.1 fixture + Edge simulada = `sign_me.cert` e nível Qualificada em shell/Perfil/aba; C3.2 senha errada sem rede; C3.3 CPF diferente = `cert_cpf_mismatch` + "Corrigir meu CPF"; C3.4 RN1/RN2 provados (rede e storage); C3.5 nonce reutilizado/vencido/de outro usuário recusado; C3.6 Edge fora = indisponível; C3.7 320–2560 px, alvo >= 44 px.
**C.4 Revogação e Edge:** RN12/14/15; guarda resposta OCSP (poucos kB), CRL só hash e URL; Edge versionada em `supabase/functions/` (publicar só com OK do Yuri); localmente roda como servidor Node/Deno com a mesma lib. AC: servidor OCSP/CRL de teste (good, revoked, unknown, expirada, malformada); SSRF recusado; timeout e resposta gigante tratados; sem JWT ou `aal1` onde exige `aal2` recusa; OCSP/CRL reais, CORS e disponibilidade **não testáveis** ("não verificado").
**C.5 Assinar com certificado:** botão ao lado do método avançado; confirma CPF/código como hoje (RN19), resumo (RN5), CMS ao servidor (RN17). AC: 1 linha em `sign_env_signatures`, evento com hash encadeado íntegro; CPF diferente/vencido/revogado/digest de outro PDF recusa sem gravar e token continua válido; repetição idempotente, 8 conexões = 1 gravação; ordem sequencial e prazo; anon só por token sem vazar informação; teto de tentativas; hash/memória de PDF de 10 MB medidos.
**C.6 Nível:** `levelOf` e `envLevel` puras; selos `.tag` com ícone e texto; textos "Simples", "Avançada", "Qualificada", "Mista: x de y com certificado digital" (descrições legais `[preencher: J-01]`). AC: tabela de verdade (vencido, revogado, unknown, pendente, misto, cancelado); mesmo nível em todas as telas; Q4 sem beco sem saída; reverificar Lista, Detalhe, Inbox, Verificação, Onboarding.
**C.7 Verificador (Parte 4):** upload do PDF (hash no navegador) e/ou código; RPC anon nova (ou extensão de `verify_envelope`) com assinaturas ICP + `verify_roots`; `verify_envelope_pdf` com CPF em parâmetro deve ser VOLATILE e por POST (C3-1). AC: PDF íntegro + CMS válido = válida; PDF alterado = inválida; raiz de teste desativada = cadeia não confiável; servidor mentindo (`chain_ok=true` com CMS adulterado) = inválida no navegador; erro de rede com "Tentar de novo"; CPF mascarado; 320–2560.
**C.8 PAdES (fase 2, Q5):** PAdES-B-B por atualização incremental, só fluxo sequencial; muda a identidade do documento (`sha256` é do PDF original): decisão do arquiteto antes. Carimbo do tempo/LTV/Adobe/ITI fora do alcance sem custo.
**C.9 A3:** padrão não suportado; caminho externo (`.p7s` gerado no software do token, validado como C.3/C.5); terceiro (Web PKI/extensão) `[preencher: nome, licença, preço, privacidade]` só com Q6 e CSP revisada. Token físico/PKCS#11 não testáveis.

## 9. Textos de erro (PT-BR)
`pfx_senha` "Senha do arquivo incorreta." · `pfx_formato` "Não foi possível ler este arquivo. Use um certificado A1 (.pfx ou .p12) ou assine por fora." · `cert_weak_algorithm` "Este certificado usa um algoritmo que não aceitamos." · `cert_no_cpf` "Este certificado não traz CPF. Use um certificado de pessoa física." · `cert_revoked` "Este certificado foi revogado." · `revocation_unknown` "Não foi possível conferir se o certificado foi revogado. Tente de novo." · `digest_mismatch` "A assinatura não corresponde a este documento." · `cms_invalid` "A assinatura é inválida." · `too_many_attempts` "Muitas tentativas. Tente de novo em {mm} minutos." · indisponível "Validação de certificado indisponível neste ambiente." Os demais seguem a 1.5. Afirmações legais `[preencher: jurídico]`.

## 10. Casos de borda
Arquivo trocado no meio; senha com acento; .pfx com várias chaves; cadeia incompleta (AIA não buscável pelo navegador); relógio errado do aparelho (vale o do servidor); duas abas; vence entre vínculo e assinatura; PDF de 10 MB em celular; sem WebCrypto/contexto não seguro; cancelar durante KDF; sessão morta; `aal2_required` no meio.

## 11. Testável localmente x não testável
**Testável (certificados sintéticos, nunca ICP real):** lib C.1 inteira; PKCS#12 por openssl/forge; CAdES ida e volta e `openssl cms`; cadeia com raiz de teste; OCSP/CRL com servidor local; RPCs/migrações em Postgres local (RLS, grants, travas, concorrência, reversão); telas em Playwright (capturas 320–2560, textos, storage, rede); regressão 1.1–1.6 e 2.x que usam `levelOf`, `sign_me`, `sign_env_create`.
**Não testável (registrar "não verificado"):** cadeia real da ICP-Brasil e fingerprints oficiais; A1 de ACs reais (cifras, OIDs, perfis); A3/token; OCSP/CRL reais, CORS, disponibilidade; Edge em produção e limites de plano; aceitação de PAdES por Adobe/ITI; validade jurídica do nível; desempenho em celular real; Safari/iOS, Firefox; leitor de tela.

## 12. LGPD, segurança e vínculos
Certificado de PF pode trazer nascimento, RG e NIS dentro do CMS/cadeia: minimizar (só CPF mascarado e nome na exibição); retenção, base legal e apagamento vs. cadeia de prova: DPO/jurídico `[preencher]` (Q8). Pendências tocadas: T-07/T-07b, ON-3, A13-M1, A15-M4, P1.6-02, PD-12, PD-15, J-01, J-03, C3-1. Regra 14: `views/verificacao.js` (certCard), `views/onboarding.js` (passo 3), `config.js` (`certEndpoint`, `certTimeoutMs`), `shell.js` (`levelOf`), `lib/api.js`, `sign_me`, `sign_cert_challenge`, `_sign_cert_take/_save`, `sign_env_create`/`sign_env_public_submit`, `verify_envelope*`, `sign_trusted_roots`/Admin `sign_root_*`; mudar qualquer um reverifica 1.3–1.6, 2.2, 2.8 e Partes 3 e 4.

## 13. Fora de escopo
Carimbo do tempo ICP e LTV (pago, J-03); e-CNPJ; lote; certificado em nuvem (BirdID/SafeID: provedor `[preencher]`); LCR offline completa; PAdES paralelo; campos posicionados no PDF.

## 14. Perguntas ao Yuri (recomendação primeiro; sem inventar fato jurídico ou preço)
- Q1 (jurídico): revogação "não conferida" vale como Qualificada? Recomendação: **não**.
- Q2 (serviço): versionar e depois publicar a Edge Function de validação? Recomendação: sim, só com OK dele e conferindo antes se cabe no plano gratuito `[preencher]`.
- Q3 (J-03): hora do servidor, sem carimbo ICP, dito na tela? Recomendação: sim na v1.
- Q4 (escopo): "exigir certificado" por envelope? Recomendação: não na v1.
- Q5: PAdES na v1? Recomendação: só CAdES destacado + relatório.
- Q6: A3 só pelo caminho externo? Recomendação: sim.
- Q7: e-CNPJ fora da v1? Recomendação: sim.
- Q8 (DPO): retenção/apagamento do CMS e dados do certificado, base legal, aviso ao titular.
- Q9: ICP acompanha ou substitui CPF + código? Recomendação: acompanha.
- Q10: quem baixa e confere as raízes oficiais (ITI) e fingerprints?
- Q11 (Maestro): licenças e bibliotecas vendorizadas; SHA-1 recusado.

## 15. Ordem de construção e primeiro passo
C.1 > C.2 > C.3 (Edge simulada) > C.4 > [3.1] C.5 > C.6 > [Parte 4] C.7 > C.8 (Q5) > C.9 (Q6). Primeiro passo: `arquiteto` desenha migrações (raízes, `sign_env_signatures`, eventos) e o contrato da Edge; `designer` desenha o cartão e a escolha de método; depois o `desenvolvedor` constrói C.1 com fixtures.
