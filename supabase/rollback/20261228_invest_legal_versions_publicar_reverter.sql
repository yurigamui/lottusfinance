-- Reverte 20261228100000_invest_legal_versions_publicar.sql: DESATIVA as versões 2026-12-28 (não apaga: gatilho guard_delete e aceites já gravados).
-- Depois disso _invest_require_terms() volta a falhar fechado ('terms_unavailable') e o front deve sair do ar junto (config.js sem termsUrl).
-- Aceites em invest_acceptances para 2026-12-28 permanecem como registro.
update public.invest_legal_versions set active = false where version = '2026-12-28' and kind in ('terms', 'privacy');
