-- Partners · Contratos · formatação dos modelos (v1)
-- O que faz: recria public._render(p_body, p_data). Se o corpo começa com a linha marcadora %%fmt1%%, os VALORES
--   substituídos têm \ * _ # : escapados com \ e, no começo do valor e de cada linha dele, também "- ", "n. ", "---" e "[[" (um valor com
--   quebras de linha não vira lista, quebra de página nem assinaturas). Um nome como "Acme **Ltda**" não altera a formatação.
--   Com o marcador os valores também perdem espaços nas pontas, e um valor vazio vira U+200B (o parser do front o descarta). Sem o marcador o comportamento é idêntico ao anterior (documentos antigos e o hash não mudam).
-- Segurança: função interna, IMMUTABLE, search_path vazio. Nenhum grant novo (não conceder a anon/authenticated).
-- Reverter: recriar a versão anterior de public._render (laço jsonb_each_text com replace de '{{chave}}' e regexp_replace final).
-- NÃO aplicada em produção: testar em branch/local (scripts/partners-local/render-test.sh).
create or replace function public._render(p_body text, p_data jsonb)
returns text language plpgsql immutable set search_path = '' as $$
declare
  r text := p_body;
  k text; v text;
  fmt boolean := split_part(replace(coalesce(p_body, ''), E'\r', ''), E'\n', 1) = '%%fmt1%%';
begin
  for k, v in select * from jsonb_each_text(coalesce(p_data, '{}'::jsonb)) loop
    if v is null then
      v := '[a preencher]';
    elsif fmt then
      v := regexp_replace(v, '^\s+|\s+$', '', 'g');            -- sem espaços nas pontas: uma marca ao redor do valor continua válida
      v := regexp_replace(v, '([\\*_#:])', '\\\1', 'g');
      v := regexp_replace(v, '(^|\n)([-.\[])', '\1\\\2', 'g');   -- início de valor/linha: "-", "." e "[" protegidos (valores adjacentes não formam lista, "---" nem [[ ]])
      v := regexp_replace(v, '(\d)\. ', '\1\\. ', 'g');          -- "n. " em qualquer ponto (um valor numérico colado a ". x" não vira lista numerada)
      if v = '' then v := E'\u200b'; end if;                    -- valor vazio: espaço de largura zero (o front o descarta); evita "**" e "____" soltos
    end if;
    r := replace(r, '{{' || k || '}}', v);
  end loop;
  return regexp_replace(r, '\{\{[a-z_]+\}\}', '[a preencher]', 'g');
end $$;
