# Partners — status (04/12/2026)

## Em produção (aplicado com OK do Yuri)
- Código da conta editável (migração `20261203120000`).
- Rotinas de envio com gatilho "Data" e "Vencimento do título" (`partners_rotinas_gatilho`): lembretes de parcela do sacado migrados para rotinas; cron `lottus-fund-reminders` de hora em hora (:30).
- Anexos de relatório em CSV nos modelos de e-mail (`partners_anexos_relatorios`), só para o usuário do fundo; CHECK do anexo ampliado.
- Reversão: `supabase/rollback/20261204_rotinas_anexos_reverter.sql` e `release-evento-contabil.md`.

## Pronto no repositório, não aplicado
- `supabase/migrations/20261203150000_partners_contratos_formatacao.sql` (`_render` com escape quando o modelo usa `%%fmt1%%`). Aguarda reverificação da seção Modelos de contrato (1ª reprovação já corrigida).

## Front (branch `claude/admiring-bohr-hxk60l`)
Os 16 ajustes do lote 1 e 2 estão no repositório. **Publicar o front é com o Yuri** (`apps/partners/README.md`).

## Próximo passo exato
1. Receber o veredito da reverificação dos contratos; se aprovada, aplicar `20261203150000` em produção e conferir `_render` (casos sem marcador).
2. Consultar os alertas de segurança e desempenho do Supabase (advisors) depois das migrações.
3. Decisões do Yuri: CNPJ completo nos anexos (P-LOT2-03); anexos em PDF exigem edge function (P-LOT2-01).
