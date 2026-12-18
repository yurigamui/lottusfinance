-- Reversão da migração 20261222100000_partners_cobranca_fluxo_futuro.sql (só leitura; nada de dados a desfazer).
drop function if exists public.partner_receivables_ff(text, text);
