# Referência de produção (07/12/2026): data do ID do Pix e notificação de cessão
- `_e2e_check(e2e, fundo, após)`: decodifica data/hora UTC do ID; `date_ok = pago >= coalesce(após, now()) - 1 dia and pago <= now() + 10 min`.
- `partner_register_payment` chamava `_e2e_check(..., o.approved_at)`. Caso real: operação 27c9e231 com `start_date` 02/12, criada e aprovada em 07/12; Pix de 02/12 16:07 (BR) ficava 5 dias antes da aprovação → falso `e2e_date`. A migração usa `least(approved_at, start_date 00:00 BR)`.
- Notificação de cessão automática: gatilho `operation_notify_debtors` (AFTER UPDATE OF status em operations → `_send_debtor_notices` quando vira 'paid') e cron `lottus-debtor-notices` (`30 12 * * 1-5`, `run_debtor_notices()`: reenvio + lembrete único). Envio manual `bo_send_debtor_notice` (Admin) permanece.
- Cobrança Pix por duplicata (`receivable_charges`) continua sendo criada ao registrar; só o aviso ao sacado sai.
