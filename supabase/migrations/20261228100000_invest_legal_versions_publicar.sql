-- Invest: publica as versões '2026-12-28' dos Termos de uso e da Política de Privacidade em invest_legal_versions (dados, sem mudar esquema).
-- STATUS: PREPARADA, NÃO APLICADA em produção. Só aplicar com OK explícito do Yuri, junto com a publicação do front (config.js com a mesma versão e /termos, /privacidade no ar).
-- Decisão do Yuri (28/12/2026): publicar as minutas COMO ESTÃO, com [preencher] visíveis (docs/agente/invest/decisoes.md). Preencher depois = nova versão e novo aceite de todos.
-- content_hash = SHA-256 (hex) do texto-fonte que vai ao ar (markdown de docs/agente/invest/juridico/ sem o banner de minuta). Conferir com: node scripts/invest-legal-build.mjs --hashes
-- EFEITO ao aplicar: _invest_require_terms() deixa de falhar com 'terms_unavailable'; cada investidor passa a receber 'terms_pending' até aceitar as duas versões (nada é aceito por ele).
-- Idempotente: on conflict do nothing (unique kind+version e índice de uma versão ativa por tipo). Se OUTRA versão já estiver ativa para o tipo, nada é inserido e a migração falha no final, de propósito.
-- Reverter: supabase/rollback/20261228_invest_legal_versions_publicar_reverter.sql (desativa; não apaga, pois há gatilho de proteção e aceites podem existir).
insert into public.invest_legal_versions (kind, version, active, content_hash) values
  ('terms',   '2026-12-28', true, 'd0c50a2d212fec53f60de5c51e56204d7d9f2d685982f0d7f296ad3ec0b34538'),
  ('privacy', '2026-12-28', true, 'fa39a8ae09d7f69924711b297f15d9ab552cd637f9f539a99cb6de83e0a6c2bc')
on conflict do nothing;

do $$ begin
  if (select count(*) from public.invest_legal_versions where version = '2026-12-28' and active and kind in ('terms', 'privacy')) <> 2 then
    raise exception 'invest_legal_versions: as versões 2026-12-28 não ficaram ativas (já existe outra versão ativa para o tipo?)';
  end if;
end $$;
