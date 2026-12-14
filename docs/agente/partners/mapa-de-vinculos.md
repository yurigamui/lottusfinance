# Partners · Mapa de vínculos (cadastro aberto, seções 4A, 4B, 4C)

Estado: construído, NÃO verificado.

## Entradas
| Entrada | Destino |
| --- | --- |
| `#/criar-conta` sem sessão | A1 Criar conta |
| Login > "Criar conta" | A1 |
| E-mail de confirmação (`?cadastro=1#access_token=…&type=signup/magiclink`) | spinner "Abrindo seu acesso…", sessão, roteamento (URL fica sem hash e sem `?cadastro`) |
| Link expirado/usado (`#error_description=…`, com `?cadastro=1`) | Login com mensagem de link expirado |
| Login com "Email not confirmed" | A2 (sem reenvio automático) |
| Qualquer sessão (`afterPassword`) com `partner_me` = forbidden | `partner_signup_state`: staff → login (wrong_surface_partners, signOut); e-mail não confirmado → A2; sem fundo → B1; com fundo (inativo) → tela "acesso não está ativo"; erro → "Tentar de novo"/"Sair" |

## Saídas
| De | Ação | Para |
| --- | --- | --- |
| A1 | Já tenho conta | Login |
| A1 | Sou cedente (Lottus Business) | Aviso com URL `[preencher]` (vira link `safeUrl` quando `BUSINESS_URL` for preenchida) |
| A1 | Criar conta (ok, e-mail novo/existente/ofuscado) | A2 (mesma tela) |
| A2 | Reenviar (60 s) | A2, toast neutro |
| A2 | Voltar para entrar / Usar outro e-mail | Login / A1 |
| B1 | Enviar (ok) | toast "Cadastro enviado" + `afterPassword()` → painel com banner |
| B1 | Falha de rede ou funder_exists | `partner_me`; se abrir, painel; senão mensagem no formulário |
| B1 | unauthorized / wrong_surface_partners | Login |
| B1 | email_not_confirmed | `afterPassword()` → A2 |
| B1, inativo, retry | Sair | Login |
| Painel | `funder.routing === false` | banner "Cadastro em análise…" (ausência da chave = sem banner) |

## RPCs e Auth
`signUp`, `resend`, `partner_signup_state`, `partner_signup({p})`, `partner_me`. Nenhum dado paralelo no front; nada em storage (CPF e e-mail só em memória).

## Seções compartilhadas afetadas (reverificar)
- Login (`renderLogin`, `afterPassword`, `whoami`, `authShell` com rodapé novo, `boot`, `sessionFromLink`, `hashchange`).
- Esqueci minha senha (mesmo shell; link de recuperação passa por `sessionFromLink`).
- Convite `?acesso=` e links `type=invite/recovery` (`boot`/`sessionFromLink`).
- Painel e menu (`startShell`: banner novo; `refreshCounts` não é mais chamado sem sessão).
- Mensagem `forbidden` do Admin não aparece mais no Partners.
- Admin e demais apps: nada tocado (`core.js` inalterado).

## Pendências
Ver relatório de construção: migração `partner_me` com `routing` bloqueada (falta o corpo de produção), chaves de `p` e formato de `tiers` a confirmar, textos `[preencher]` (termos, canal, URL Lottus Business).


# Partners · Mapa de vínculos (lote 4: Configurações › Notificações › Rotinas)

Estado: construído, NÃO verificado.

| De | Ação | Para |
| --- | --- | --- |
| Configurações › Notificações | Lista de rotinas | Linha: interruptor Ativa (salva na hora), Enviar agora (só gatilho Data, com confirmação), Editar/Ver |
| Lista | Nova rotina / Editar | Modal em 4 blocos (Quando, Quem recebe, O que enviar, Ativar); Cancelar, X, Esc ou clique fora voltam à lista |
| Modal › 2 | Buscar pessoa | `partner_notif_recipients` (cedentes, sacados ou usuários do fundo); chips removíveis; máximo 200 |
| Modal › 3 | Modelo do e-mail | combo com busca; texto de ajuda aponta Modelos › E-mails (edição do modelo) |
| Modal | Salvar | `partner_notif_routine_save`; sucesso fecha e recarrega a lista; erro fica no modal |
| Modal | Excluir (com confirmação) | `partner_notif_routine_delete`, volta à lista |
Seções compartilhadas afetadas: Modelos (anexo define a regra "só equipe do fundo"), qualquer tela com `select.input` (combo.js).

## Debêntures › Séries › Contabilidade (D-LOT4-02, 08/12/2026)
Estado: construído, NÃO verificado.

| De | Ação | Para |
| --- | --- | --- |
| Debêntures › Séries (tabela) | Etiqueta "Valorização <periodicidade> na contabilidade" na célula da série (sem coluna nova) | `partner_series_acct_list` (se falhar, a etiqueta some e a tabela segue) |
| Série (Nova/Editar) › Contabilidade | Evento de integralização / de valorização / Periodicidade | `partner_series_acct_get` (edição) ou `partner_acct_events` (nova); salvar chama `partner_series_acct_save` depois de `partner_series_save` |
| Contabilidade › sem evento do tipo | Link "Criar em Configurações › Contabilidade" | `#/config/contabilidade/eventos` (fecha o formulário) |
| Periodicidade Manual | Adicionar / Remover data | `partner_series_acct_point_add` / `_remove` (salvam na hora e recalculam) |
| Configurações › Contabilidade › Eventos | Novo evento › Tipo Apropriação | `partner_acct_event_save` com `kind='apropriacao'` (sem linha Banco) |
Seções compartilhadas afetadas: Contabilidade (lançamentos `sub:` e `val:`, Eventos, Movimentações), Debêntures › Posições/Resgates (leem a mesma `_acct_sync`), Tesouraria (usa `_acct_post`). Reverificar todas depois de aplicar.

## Configurações › Marca (Etapa A: banco e Storage, proposta de 10/12/2026)
Estado: migração PROPOSTA (`supabase/migrations/20261213100000_partners_marca.sql`), NÃO aplicada, NÃO verificada. Front não construído.

| Item | Detalhe |
| --- | --- |
| Escreve a marca | só `partners_brand_save` / `partners_brand_reset` (admin do fundo, `_partner_admin()`), gravando `funder_brand` e `funder_changes` (`brand_saved`, `brand_reset`). Upload de logo: Storage `partner-brand/<funder_id>/<uuid>.<png|jpg|jpeg>` (policies de insert/delete só do admin da pasta) |
| Lê a marca | `partners_brand_get` (qualquer membro; devolve `can_edit`); `_brand_of(funder_id)` (interna, service_role) para e-mails e documentos; logo por URL pública `<SUPABASE_URL>/storage/v1/object/public/partner-brand/<caminho>` |
| Consumidores futuros (outras seções) | topo/sidebar e login do Partners (tema: variáveis CSS a partir de `color_primary`, `color_accent`, `color_primary_dark`); e-mails (precisa de overload novo de `_email_html` que receba a marca, a atual é IMMUTABLE e fixa; chamadores em Sign, Wealth e Partners não podem mudar de assinatura); rodapé/contato; nome do remetente (`email_from_name` em `_send_email*`, a decidir) |
| Dependências | `funders` (FK, cascade), `funder_members`, `_partner()`, `_partner_admin()`, `funder_changes` (sem CHECK de action, a confirmar), Storage (`storage.buckets`/`objects`), CSP de `apps/partners/_headers` (`img-src` já inclui host Supabase; conferir que cobre `/storage/v1/object/public/partner-brand/`) |
| Padrão | sem linha em `funder_brand` = marca Lottus (`#c73053`, `#2b2321`, logo `img/logo-rosa.png`, `show_powered_by` true); toda tela deve tratar `logo_*_path` nulo |
| Não toca | `w_group_brand` e bucket `brand` (Wealth); `_email_html` atual; tabelas de contabilidade/debêntures |
| Reverificar depois de aplicar | login e painel do Partners (tema e CSP, 320 px a monitor grande), qualquer e-mail que passe a usar a marca (e-mail padrão sem marca continua idêntico), Sign/Wealth se `_email_html` ganhar overload, RLS/grants de `funder_brand` e de `storage.objects` (policies novas não podem abrir outros buckets), advisors de segurança |
| Pendências | apagar arquivos de logo órfãos (front remove pela API ao trocar/resetar; sem job no banco); cor escura derivada = mistura de 35% com branco (confirmar com o designer); URL pública base em e-mails (config); `display_name` padrão quando vazio (nome do fundo em `funders`, coluna a confirmar) |

## Faturamento — perfil do fundo (Etapa A)
- Tabela `funder_billing_profile` (1:1 `funders`; RLS sem policies) ← RPC `partner_billing_profile_get/save` (Partners, admin do fundo grava) e `bo_billing_profile_get/save` (Admin: analyst lê, approver grava; guarda única `_bo_billing_guard`). Validador único `_billing_profile_clean`. Auditoria em `funder_changes` (`billing_profile_saved`, só nomes de campo).
- Front: Partners `#/config/faturamento` (`faturamento.js`), banner em `app.js` (admin do fundo, perfil incompleto), máscara `cep` em `mask.js`; Admin ficha do fundo aba "Faturamento" (`fatperfil.js`, rota `#/parceiros/<id>/faturamento`).
- Etapa B usará: `bill_invoices.customer_name/doc/email` ← `billing_name/billing_doc/emails`. Não usar `funders.billing_*`/`beneficiary_*` (cobrança de sacados).
