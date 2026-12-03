-- Teste de public._render (formatação v1). Roda após a migração 20261203150000; compara com a definição antiga (_render_old).
create function public._render_old(p_body text, p_data jsonb) returns text language plpgsql immutable set search_path = '' as $$
declare r text := p_body; k text; v text;  -- como em produção: corpo nulo devolve nulo
begin
  for k, v in select * from jsonb_each_text(coalesce(p_data, '{}'::jsonb)) loop
    r := replace(r, '{{' || k || '}}', coalesce(v, '[a preencher]'));
  end loop;
  return regexp_replace(r, '\{\{[a-z_]+\}\}', '[a preencher]', 'g');
end $$;
do $$
declare d jsonb := '{"nome":"Acme **Ltda** _x_ #1: a\\b","cnpj":"12.345.678/0001-90","vazio":null}'; r text; o text; n int := 0;
  b text;
begin
  -- 1. sem marcador: idêntico ao antigo, inclusive com valores cheios de símbolos
  foreach b in array array['Contrato {{nome}} CNPJ {{cnpj}} {{vazio}} {{falta}}', E'# T\n**{{nome}}**', '', 'sem variáveis', E'x\n%%fmt1%%\n{{nome}}', ' %%fmt1%% {{nome}}', '%%fmt1%%x {{nome}}'] loop
    if public._render(b, d) is distinct from public._render_old(b, d) then raise exception 'FALHA sem marcador: %', b; end if; n := n + 1;
  end loop;
  -- 2. com marcador: valores escapados, texto-fonte intacto, placeholders restantes preenchidos
  r := public._render(E'%%fmt1%%\n**{{nome}}** {{cnpj}} {{vazio}} {{falta}}', d);
  if r <> E'%%fmt1%%\n**Acme \\*\\*Ltda\\*\\* \\_x\\_ \\#1\\: a\\\\b** 12.345.678/0001-90 [a preencher] [a preencher]' then raise exception 'FALHA com marcador: %', r; end if; n := n + 1;
  -- 3. marcador com CRLF também vale
  r := public._render(E'%%fmt1%%\r\n{{nome}}', '{"nome":"a*b"}');
  if r <> E'%%fmt1%%\r\na\\*b' then raise exception 'FALHA CRLF: %', r; end if; n := n + 1;
  -- 4. dados nulos / vazios
  if public._render(null, null) is not null or public._render_old(null, null) is not null then raise exception 'FALHA: corpo nulo deve devolver nulo'; end if;
  if public._render('x {{a}}', null) is distinct from public._render_old('x {{a}}', null) then raise exception 'FALHA: dados nulos'; end if;
  if public._render('%%fmt1%%', null) <> '%%fmt1%%' then raise exception 'FALHA so marcador'; end if;
  -- 4b. com marcador, valores com quebra de linha não criam estrutura (lista, quebra de página, assinaturas)
  r := public._render(E'%%fmt1%%\n{{t}}', jsonb_build_object('t', E'- item\n1. um\n---\n[[assinaturas]]\nok - fim\n# h'));
  if r <> E'%%fmt1%%\n\\- item\n1\\. um\n\\---\n\\[[assinaturas]]\nok - fim\n\\# h' then raise exception 'FALHA estrutura em valor: %', r; end if;
  r := public._render(E'%%fmt1%%\nA: {{t}}', jsonb_build_object('t', E'x\r\n- y'));
  if r <> E'%%fmt1%%\nA: x\r\n\\- y' then raise exception 'FALHA CRLF em valor: %', r; end if;
  -- sem marcador o valor com quebras não muda nada
  b := E'{{t}}'; if public._render(b, jsonb_build_object('t', E'- a\n---')) is distinct from public._render_old(b, jsonb_build_object('t', E'- a\n---')) then raise exception 'FALHA sem marcador com quebras'; end if;
  -- 4c. texto-fonte produzido pela barra: a variável fica intacta e é substituída (A1)
  r := public._render(E'%%fmt1%%\n**Cedente**: {{cedente_razao}}\n# *{{cedente_razao}}* e __{{valor_total}}__', '{"cedente_razao":"Acme Ltda","valor_total":"R$ 1.000,00"}');
  if r <> E'%%fmt1%%\n**Cedente**: Acme Ltda\n# *Acme Ltda* e __R$ 1.000,00__' then raise exception 'FALHA variavel apos negrito: %', r; end if;
  if r ~ '\{\{' then raise exception 'FALHA sobrou chave: %', r; end if;
  -- 4d. M1: espaços nas pontas saem; valor vazio vira U+200B (nunca "**", "*" + "*" ou "____" soltos)
  r := public._render(E'%%fmt1%%\n**Nome: {{n}}**', '{"n":" Acme "}');
  if r <> E'%%fmt1%%\n**Nome: Acme**' then raise exception 'FALHA trim: %', r; end if;
  r := public._render(E'%%fmt1%%\n*{{a}}* __{{a}}__ **{{a}}**', '{"a":""}');
  if r <> E'%%fmt1%%\n*​* __​__ **​**' then raise exception 'FALHA vazio: %', r; end if;
  r := public._render(E'%%fmt1%%\n*{{a}}*', '{"a":"   "}');
  if r <> E'%%fmt1%%\n*​*' then raise exception 'FALHA so espacos: %', r; end if;
  r := public._render(E'%%fmt1%%\n{{a}}', E'{"a":"  x\\n  y  "}');
  if r <> E'%%fmt1%%\nx\n  y' then raise exception 'FALHA trim multilinha: %', r; end if;
  -- 4e. B1: valores adjacentes não formam lista, lista numerada nem quebra de página
  r := public._render(E'%%fmt1%%\n{{a}}{{b}}', '{"a":"-","b":" x"}');
  if r <> E'%%fmt1%%\n\\-x' then raise exception 'FALHA adjacentes lista: %', r; end if;
  r := public._render(E'%%fmt1%%\n{{a}}{{b}}', '{"a":"1","b":". x"}');
  if r <> E'%%fmt1%%\n1\\. x' then raise exception 'FALHA adjacentes numerada: %', r; end if;
  r := public._render(E'%%fmt1%%\n{{a}}{{b}}', '{"a":"1","b":"2. x"}');
  if r <> E'%%fmt1%%\n12\\. x' then raise exception 'FALHA adjacentes numerada 2: %', r; end if;
  r := public._render(E'%%fmt1%%\n{{a}}{{b}}', '{"a":"-","b":"--"}');
  if r <> E'%%fmt1%%\n\\-\\--' then raise exception 'FALHA adjacentes quebra de pagina: %', r; end if;
  r := public._render(E'%%fmt1%%\n{{a}}{{b}}', '{"a":"[","b":"[assinaturas]]"}');
  if r <> E'%%fmt1%%\n\\[\\[assinaturas]]' then raise exception 'FALHA adjacentes assinaturas: %', r; end if;
  -- 4f. sem marcador: valores com espaços, vazios e símbolos continuam idênticos à produção
  foreach b in array array['**Nome: {{n}}** *{{a}}* __{{a}}__', '{{a}}{{b}}', E'{{n}}\n{{b}}'] loop
    if public._render(b, '{"n":" Acme ","a":"","b":". x"}') is distinct from public._render_old(b, '{"n":" Acme ","a":"","b":". x"}') then raise exception 'FALHA sem marcador (4f): %', b; end if;
  end loop;
  -- 5. é IMMUTABLE e não concede a anon
  if (select provolatile from pg_proc where oid = 'public._render(text,jsonb)'::regprocedure) <> 'i' then raise exception 'FALHA: nao IMMUTABLE'; end if;
  raise notice 'render: % casos ok', n + 17;
end $$;
