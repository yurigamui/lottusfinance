-- 20261201120000_sign_p2_helpers.sql   (M1 da Parte 2 do Lottus Sign)
-- ARQUIVO GERADO por scripts/sign-local/gerar-m1.cjs a partir de scripts/sign-local/modelos/20261201120000_sign_p2_helpers.sql.modelo.
-- NAO edite a classe de caracteres a mao: ela vem de _sign_name_ok (20261130120000). Para conferir: node scripts/sign-local/gerar-m1.cjs --check
-- Plataforma: Lottus Sign, Parte 2 (Envio e acompanhamento), etapa 2.0 (banco). Desenho: docs/agente/sign/parte-2-arquitetura-migracao.md
-- Estado: PRONTA, NAO APLICADA. Testada so no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em producao (e nao deve ser sem OK do Yuri).
--
-- O que faz: cria 7 funcoes INTERNAS (prefixo _), sem nenhuma mudanca de comportamento das RPCs existentes:
--   _sign_env_state(text, timestamptz, boolean, boolean)  estado exibido do envelope (mesma precedencia de apps/sign/js/lib/status.js)
--   _sign_norm_q(text)                                    texto de busca: NFC, espacos colapsados, minusculas, sem acento
--   _sign_text_safe(text)                                 PD-10: recusa so os caracteres proibidos (classe IDENTICA a de _sign_name_ok, 777 faixas)
--   _sign_signer_name_ok(text)                            PD-10: nome de signatario (3 a 140 caracteres, ao menos uma letra, nao exige 2 palavras)
--   _sign_profile_complete(uuid)                          ON-1: a mesma regra de sign_me.profile_complete
--   _senv_detail_url(uuid)                                R1: link do detalhe do documento nos e-mails
--   _sign_env_item(uuid)                                  item da lista/pagina: UMA definicao para sign_env_list e sign_env_page (recebe o id, nunca a linha)
-- Todas: search_path vazio, revoke de public/anon/authenticated e grant so a service_role. Funcoes DEFINER chamam internas sem grant ao chamador.
--
-- ORDEM DE APLICACAO: depois de 20261130130000 e 20261130140000 (e das migracoes 1.x). Esta e a PRIMEIRA da Parte 2 (M1); depois M2 a M6, nesta ordem.
-- Aplicar com:  psql -v ON_ERROR_STOP=1 --single-transaction -f <arquivo>   (com backup antes; as migracoes NAO levam \set, begin nem commit: o executor
--   de migracoes do Supabase ja usa transacao e meta-comandos do psql nao sao SQL valido nele).
-- Como reverter: ANTES de aplicar a Parte 2, rode  scripts/sign-local/gerar-reversao-p2.sh <banco> <diretorio FORA do repositorio>.  Ele gera um arquivo por
--   migracao (reversao-p2-m6.sql ... reversao-p2-m1.sql) e um arquivo "tudo". ORDEM DE REVERSAO: M6, M5, M4, M3, M2 e, POR ULTIMO, M1 (as demais usam os helpers).
--   O arquivo de reversao da M1 RECUSA rodar (nada e alterado) se qualquer outra funcao ainda citar estes helpers.
-- O que NAO reverte: nada e gravado em tabela por esta migracao (so funcoes). A reversao apenas remove as 7 funcoes.
--
-- Idempotente: create or replace e revoke/grant repetidos nao mudam nada na 2a execucao.

do $pre$
begin
  if to_regprocedure('public._sign_aal_ok()') is null or to_regprocedure('public._sign_name_ok(text)') is null
     or to_regprocedure('public._sign_name_norm(text)') is null or to_regprocedure('public._senv_mask(text)') is null
     or to_regprocedure('public._cpf_ok(text)') is null or to_regprocedure('public._sign_me()') is null
  then
    raise exception 'pre-condicao: aplique 20261130130000, 20261130140000 e as migracoes 1.x (20261130120000 cria _sign_name_ok) antes da 20261201120000';
  end if;
end $pre$;

-- Estado exibido (RN4 da 2.1; mesma precedencia de lib/status.js). Depende so de now().
create or replace function public._sign_env_state(p_status text, p_expires timestamptz, p_declined boolean, p_signed boolean)
returns text language sql stable set search_path = ''
as $$
  select case
    when coalesce(p_declined, false) then 'recusado'
    when p_status = 'completed' then 'assinado'
    when p_status = 'cancelled' then 'cancelado'
    when p_status = 'expired' or (p_status = 'open' and p_expires is not null and p_expires < now()) then 'expirado'
    when p_status = 'open' and coalesce(p_signed, false) then 'aguardando'
    when p_status = 'open' then 'enviado'
  end
$$;

-- Texto de busca: NFC, espacos colapsados, minusculas, sem acento (Latin-1 e comuns). Escapes \u para nao haver letra acentuada literal.
create or replace function public._sign_norm_q(p text)
returns text language sql immutable set search_path = ''
as $$
  select lower(translate(public._sign_name_norm(normalize(coalesce(p, ''), nfc)),
    E'\u00C1\u00C0\u00C2\u00C3\u00C4\u00E1\u00E0\u00E2\u00E3\u00E4\u00C9\u00C8\u00CA\u00CB\u00E9\u00E8\u00EA\u00EB\u00CD\u00CC\u00CE\u00CF\u00ED\u00EC\u00EE\u00EF\u00D3\u00D2\u00D4\u00D5\u00D6\u00F3\u00F2\u00F4\u00F5\u00F6\u00DA\u00D9\u00DB\u00DC\u00FA\u00F9\u00FB\u00FC\u00C7\u00E7\u00D1\u00F1',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'))
$$;

-- PD-10: so as categorias proibidas (Cc, Cf, Cs, Co, Cn, Zs exceto U+0020, Zl, Zp, Mn, Mc, Me, U+00AA, U+00BA e as 4 letras invisiveis).
-- A classe e a MESMA de _sign_name_ok (gerada, em escapes; nenhum invisivel literal neste arquivo).
create or replace function public._sign_text_safe(p text)
returns boolean language sql immutable set search_path = ''
as $$
  select p is not null and normalize(p, nfc) !~ '[\u0001-\u001F\u007F-\u00A0\u00AA\u00AD\u00BA\u0300-\u036F\u0378-\u0379\u0380-\u0383\u038B\u038D\u03A2\u0483-\u0489\u0530\u0557-\u0558\u058B-\u058C\u0590-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7-\u05CF\u05EB-\u05EE\u05F5-\u0605\u0610-\u061A\u061C\u064B-\u065F\u0670\u06D6-\u06DD\u06DF-\u06E4\u06E7-\u06E8\u06EA-\u06ED\u070E-\u070F\u0711\u0730-\u074C\u07A6-\u07B0\u07B2-\u07BF\u07EB-\u07F3\u07FB-\u07FD\u0816-\u0819\u081B-\u0823\u0825-\u0827\u0829-\u082F\u083F\u0859-\u085D\u085F\u086B-\u086F\u088F-\u089F\u08CA-\u0903\u093A-\u093C\u093E-\u094F\u0951-\u0957\u0962-\u0963\u0981-\u0984\u098D-\u098E\u0991-\u0992\u09A9\u09B1\u09B3-\u09B5\u09BA-\u09BC\u09BE-\u09CD\u09CF-\u09DB\u09DE\u09E2-\u09E5\u09FE-\u0A04\u0A0B-\u0A0E\u0A11-\u0A12\u0A29\u0A31\u0A34\u0A37\u0A3A-\u0A58\u0A5D\u0A5F-\u0A65\u0A70-\u0A71\u0A75\u0A77-\u0A84\u0A8E\u0A92\u0AA9\u0AB1\u0AB4\u0ABA-\u0ABC\u0ABE-\u0ACF\u0AD1-\u0ADF\u0AE2-\u0AE5\u0AF2-\u0AF8\u0AFA-\u0B04\u0B0D-\u0B0E\u0B11-\u0B12\u0B29\u0B31\u0B34\u0B3A-\u0B3C\u0B3E-\u0B5B\u0B5E\u0B62-\u0B65\u0B78-\u0B82\u0B84\u0B8B-\u0B8D\u0B91\u0B96-\u0B98\u0B9B\u0B9D\u0BA0-\u0BA2\u0BA5-\u0BA7\u0BAB-\u0BAD\u0BBA-\u0BCF\u0BD1-\u0BE5\u0BFB-\u0C04\u0C0D\u0C11\u0C29\u0C3A-\u0C3C\u0C3E-\u0C57\u0C5B-\u0C5C\u0C5E-\u0C5F\u0C62-\u0C65\u0C70-\u0C76\u0C81-\u0C83\u0C8D\u0C91\u0CA9\u0CB4\u0CBA-\u0CBC\u0CBE-\u0CDC\u0CDF\u0CE2-\u0CE5\u0CF0\u0CF3-\u0D03\u0D0D\u0D11\u0D3B-\u0D3C\u0D3E-\u0D4D\u0D50-\u0D53\u0D57\u0D62-\u0D65\u0D80-\u0D84\u0D97-\u0D99\u0DB2\u0DBC\u0DBE-\u0DBF\u0DC7-\u0DE5\u0DF0-\u0DF3\u0DF5-\u0E00\u0E31\u0E34-\u0E3E\u0E47-\u0E4E\u0E5C-\u0E80\u0E83\u0E85\u0E8B\u0EA4\u0EA6\u0EB1\u0EB4-\u0EBC\u0EBE-\u0EBF\u0EC5\u0EC7-\u0ECF\u0EDA-\u0EDB\u0EE0-\u0EFF\u0F18-\u0F19\u0F35\u0F37\u0F39\u0F3E-\u0F3F\u0F48\u0F6D-\u0F84\u0F86-\u0F87\u0F8D-\u0FBD\u0FC6\u0FCD\u0FDB-\u0FFF\u102B-\u103E\u1056-\u1059\u105E-\u1060\u1062-\u1064\u1067-\u106D\u1071-\u1074\u1082-\u108D\u108F\u109A-\u109D\u10C6\u10C8-\u10CC\u10CE-\u10CF\u115F-\u1160\u1249\u124E-\u124F\u1257\u1259\u125E-\u125F\u1289\u128E-\u128F\u12B1\u12B6-\u12B7\u12BF\u12C1\u12C6-\u12C7\u12D7\u1311\u1316-\u1317\u135B-\u135F\u137D-\u137F\u139A-\u139F\u13F6-\u13F7\u13FE-\u13FF\u1680\u169D-\u169F\u16F9-\u16FF\u1712-\u171E\u1732-\u1734\u1737-\u173F\u1752-\u175F\u176D\u1771-\u177F\u17B4-\u17D3\u17DD-\u17DF\u17EA-\u17EF\u17FA-\u17FF\u180B-\u180F\u181A-\u181F\u1879-\u187F\u1885-\u1886\u18A9\u18AB-\u18AF\u18F6-\u18FF\u191F-\u193F\u1941-\u1943\u196E-\u196F\u1975-\u197F\u19AC-\u19AF\u19CA-\u19CF\u19DB-\u19DD\u1A17-\u1A1D\u1A55-\u1A7F\u1A8A-\u1A8F\u1A9A-\u1A9F\u1AAE-\u1B04\u1B34-\u1B44\u1B4D-\u1B4F\u1B6B-\u1B73\u1B7F-\u1B82\u1BA1-\u1BAD\u1BE6-\u1BFB\u1C24-\u1C3A\u1C4A-\u1C4C\u1C89-\u1C8F\u1CBB-\u1CBC\u1CC8-\u1CD2\u1CD4-\u1CE8\u1CED\u1CF4\u1CF7-\u1CF9\u1CFB-\u1CFF\u1DC0-\u1DFF\u1F16-\u1F17\u1F1E-\u1F1F\u1F46-\u1F47\u1F4E-\u1F4F\u1F58\u1F5A\u1F5C\u1F5E\u1F7E-\u1F7F\u1FB5\u1FC5\u1FD4-\u1FD5\u1FDC\u1FF0-\u1FF1\u1FF5\u1FFF-\u200F\u2028-\u202F\u205F-\u206F\u2072-\u2073\u208F\u209D-\u209F\u20C1-\u20FF\u218C-\u218F\u2427-\u243F\u244B-\u245F\u2800\u2B74-\u2B75\u2B96\u2CEF-\u2CF1\u2CF4-\u2CF8\u2D26\u2D28-\u2D2C\u2D2E-\u2D2F\u2D68-\u2D6E\u2D71-\u2D7F\u2D97-\u2D9F\u2DA7\u2DAF\u2DB7\u2DBF\u2DC7\u2DCF\u2DD7\u2DDF-\u2DFF\u2E5E-\u2E7F\u2E9A\u2EF4-\u2EFF\u2FD6-\u2FEF\u3000\u302A-\u302F\u3040\u3097-\u309A\u3100-\u3104\u3130\u3164\u318F\u31E4-\u31EE\u321F\uA48D-\uA48F\uA4C7-\uA4CF\uA62C-\uA63F\uA66F-\uA672\uA674-\uA67D\uA69E-\uA69F\uA6F0-\uA6F1\uA6F8-\uA6FF\uA7CB-\uA7CF\uA7D2\uA7D4\uA7DA-\uA7F1\uA802\uA806\uA80B\uA823-\uA827\uA82C-\uA82F\uA83A-\uA83F\uA878-\uA881\uA8B4-\uA8CD\uA8DA-\uA8F1\uA8FF\uA926-\uA92D\uA947-\uA95E\uA97D-\uA983\uA9B3-\uA9C0\uA9CE\uA9DA-\uA9DD\uA9E5\uA9FF\uAA29-\uAA3F\uAA43\uAA4C-\uAA4F\uAA5A-\uAA5B\uAA7B-\uAA7D\uAAB0\uAAB2-\uAAB4\uAAB7-\uAAB8\uAABE-\uAABF\uAAC1\uAAC3-\uAADA\uAAEB-\uAAEF\uAAF5-\uAB00\uAB07-\uAB08\uAB0F-\uAB10\uAB17-\uAB1F\uAB27\uAB2F\uAB6C-\uAB6F\uABE3-\uABEA\uABEC-\uABEF\uABFA-\uABFF\uD7A4-\uD7AF\uD7C7-\uD7CA\uD7FC-\uF8FF\uFA6E-\uFA6F\uFADA-\uFAFF\uFB07-\uFB12\uFB18-\uFB1C\uFB1E\uFB37\uFB3D\uFB3F\uFB42\uFB45\uFBC3-\uFBD2\uFD90-\uFD91\uFDC8-\uFDCE\uFDD0-\uFDEF\uFE00-\uFE0F\uFE1A-\uFE2F\uFE53\uFE67\uFE6C-\uFE6F\uFE75\uFEFD-\uFF00\uFFA0\uFFBF-\uFFC1\uFFC8-\uFFC9\uFFD0-\uFFD1\uFFD8-\uFFD9\uFFDD-\uFFDF\uFFE7\uFFEF-\uFFFB\uFFFE-\uFFFF\U0001000C\U00010027\U0001003B\U0001003E\U0001004E-\U0001004F\U0001005E-\U0001007F\U000100FB-\U000100FF\U00010103-\U00010106\U00010134-\U00010136\U0001018F\U0001019D-\U0001019F\U000101A1-\U000101CF\U000101FD-\U0001027F\U0001029D-\U0001029F\U000102D1-\U000102E0\U000102FC-\U000102FF\U00010324-\U0001032C\U0001034B-\U0001034F\U00010376-\U0001037F\U0001039E\U000103C4-\U000103C7\U000103D6-\U000103FF\U0001049E-\U0001049F\U000104AA-\U000104AF\U000104D4-\U000104D7\U000104FC-\U000104FF\U00010528-\U0001052F\U00010564-\U0001056E\U0001057B\U0001058B\U00010593\U00010596\U000105A2\U000105B2\U000105BA\U000105BD-\U000105FF\U00010737-\U0001073F\U00010756-\U0001075F\U00010768-\U0001077F\U00010786\U000107B1\U000107BB-\U000107FF\U00010806-\U00010807\U00010809\U00010836\U00010839-\U0001083B\U0001083D-\U0001083E\U00010856\U0001089F-\U000108A6\U000108B0-\U000108DF\U000108F3\U000108F6-\U000108FA\U0001091C-\U0001091E\U0001093A-\U0001093E\U00010940-\U0001097F\U000109B8-\U000109BB\U000109D0-\U000109D1\U00010A01-\U00010A0F\U00010A14\U00010A18\U00010A36-\U00010A3F\U00010A49-\U00010A4F\U00010A59-\U00010A5F\U00010AA0-\U00010ABF\U00010AE5-\U00010AEA\U00010AF7-\U00010AFF\U00010B36-\U00010B38\U00010B56-\U00010B57\U00010B73-\U00010B77\U00010B92-\U00010B98\U00010B9D-\U00010BA8\U00010BB0-\U00010BFF\U00010C49-\U00010C7F\U00010CB3-\U00010CBF\U00010CF3-\U00010CF9\U00010D24-\U00010D2F\U00010D3A-\U00010E5F\U00010E7F\U00010EAA-\U00010EAC\U00010EAE-\U00010EAF\U00010EB2-\U00010EFF\U00010F28-\U00010F2F\U00010F46-\U00010F50\U00010F5A-\U00010F6F\U00010F82-\U00010F85\U00010F8A-\U00010FAF\U00010FCC-\U00010FDF\U00010FF7-\U00011002\U00011038-\U00011046\U0001104E-\U00011051\U00011070\U00011073-\U00011074\U00011076-\U00011082\U000110B0-\U000110BA\U000110BD\U000110C2-\U000110CF\U000110E9-\U000110EF\U000110FA-\U00011102\U00011127-\U00011135\U00011145-\U00011146\U00011148-\U0001114F\U00011173\U00011177-\U00011182\U000111B3-\U000111C0\U000111C9-\U000111CC\U000111CE-\U000111CF\U000111E0\U000111F5-\U000111FF\U00011212\U0001122C-\U00011237\U0001123E\U00011241-\U0001127F\U00011287\U00011289\U0001128E\U0001129E\U000112AA-\U000112AF\U000112DF-\U000112EF\U000112FA-\U00011304\U0001130D-\U0001130E\U00011311-\U00011312\U00011329\U00011331\U00011334\U0001133A-\U0001133C\U0001133E-\U0001134F\U00011351-\U0001135C\U00011362-\U000113FF\U00011435-\U00011446\U0001145C\U0001145E\U00011462-\U0001147F\U000114B0-\U000114C3\U000114C8-\U000114CF\U000114DA-\U0001157F\U000115AF-\U000115C0\U000115DC-\U000115FF\U00011630-\U00011640\U00011645-\U0001164F\U0001165A-\U0001165F\U0001166D-\U0001167F\U000116AB-\U000116B7\U000116BA-\U000116BF\U000116CA-\U000116FF\U0001171B-\U0001172F\U00011747-\U000117FF\U0001182C-\U0001183A\U0001183C-\U0001189F\U000118F3-\U000118FE\U00011907-\U00011908\U0001190A-\U0001190B\U00011914\U00011917\U00011930-\U0001193E\U00011940\U00011942-\U00011943\U00011947-\U0001194F\U0001195A-\U0001199F\U000119A8-\U000119A9\U000119D1-\U000119E0\U000119E4-\U000119FF\U00011A01-\U00011A0A\U00011A33-\U00011A39\U00011A3B-\U00011A3E\U00011A47-\U00011A4F\U00011A51-\U00011A5B\U00011A8A-\U00011A99\U00011AA3-\U00011AAF\U00011AF9-\U00011AFF\U00011B0A-\U00011BFF\U00011C09\U00011C2F-\U00011C3F\U00011C46-\U00011C4F\U00011C6D-\U00011C6F\U00011C90-\U00011CFF\U00011D07\U00011D0A\U00011D31-\U00011D45\U00011D47-\U00011D4F\U00011D5A-\U00011D5F\U00011D66\U00011D69\U00011D8A-\U00011D97\U00011D99-\U00011D9F\U00011DAA-\U00011EDF\U00011EF3-\U00011EF6\U00011EF9-\U00011F01\U00011F03\U00011F11\U00011F34-\U00011F42\U00011F5A-\U00011FAF\U00011FB1-\U00011FBF\U00011FF2-\U00011FFE\U0001239A-\U000123FF\U0001246F\U00012475-\U0001247F\U00012544-\U00012F8F\U00012FF3-\U00012FFF\U00013430-\U00013440\U00013447-\U000143FF\U00014647-\U000167FF\U00016A39-\U00016A3F\U00016A5F\U00016A6A-\U00016A6D\U00016ABF\U00016ACA-\U00016ACF\U00016AEE-\U00016AF4\U00016AF6-\U00016AFF\U00016B30-\U00016B36\U00016B46-\U00016B4F\U00016B5A\U00016B62\U00016B78-\U00016B7C\U00016B90-\U00016E3F\U00016E9B-\U00016EFF\U00016F4B-\U00016F4F\U00016F51-\U00016F92\U00016FA0-\U00016FDF\U00016FE4-\U00016FFF\U000187F8-\U000187FF\U00018CD6-\U00018CFF\U00018D09-\U0001AFEF\U0001AFF4\U0001AFFC\U0001AFFF\U0001B123-\U0001B131\U0001B133-\U0001B14F\U0001B153-\U0001B154\U0001B156-\U0001B163\U0001B168-\U0001B16F\U0001B2FC-\U0001BBFF\U0001BC6B-\U0001BC6F\U0001BC7D-\U0001BC7F\U0001BC89-\U0001BC8F\U0001BC9A-\U0001BC9B\U0001BC9D-\U0001BC9E\U0001BCA0-\U0001CF4F\U0001CFC4-\U0001CFFF\U0001D0F6-\U0001D0FF\U0001D127-\U0001D128\U0001D165-\U0001D169\U0001D16D-\U0001D182\U0001D185-\U0001D18B\U0001D1AA-\U0001D1AD\U0001D1EB-\U0001D1FF\U0001D242-\U0001D244\U0001D246-\U0001D2BF\U0001D2D4-\U0001D2DF\U0001D2F4-\U0001D2FF\U0001D357-\U0001D35F\U0001D379-\U0001D3FF\U0001D455\U0001D49D\U0001D4A0-\U0001D4A1\U0001D4A3-\U0001D4A4\U0001D4A7-\U0001D4A8\U0001D4AD\U0001D4BA\U0001D4BC\U0001D4C4\U0001D506\U0001D50B-\U0001D50C\U0001D515\U0001D51D\U0001D53A\U0001D53F\U0001D545\U0001D547-\U0001D549\U0001D551\U0001D6A6-\U0001D6A7\U0001D7CC-\U0001D7CD\U0001DA00-\U0001DA36\U0001DA3B-\U0001DA6C\U0001DA75\U0001DA84\U0001DA8C-\U0001DEFF\U0001DF1F-\U0001DF24\U0001DF2B-\U0001E02F\U0001E06E-\U0001E0FF\U0001E12D-\U0001E136\U0001E13E-\U0001E13F\U0001E14A-\U0001E14D\U0001E150-\U0001E28F\U0001E2AE-\U0001E2BF\U0001E2EC-\U0001E2EF\U0001E2FA-\U0001E2FE\U0001E300-\U0001E4CF\U0001E4EC-\U0001E4EF\U0001E4FA-\U0001E7DF\U0001E7E7\U0001E7EC\U0001E7EF\U0001E7FF\U0001E8C5-\U0001E8C6\U0001E8D0-\U0001E8FF\U0001E944-\U0001E94A\U0001E94C-\U0001E94F\U0001E95A-\U0001E95D\U0001E960-\U0001EC70\U0001ECB5-\U0001ED00\U0001ED3E-\U0001EDFF\U0001EE04\U0001EE20\U0001EE23\U0001EE25-\U0001EE26\U0001EE28\U0001EE33\U0001EE38\U0001EE3A\U0001EE3C-\U0001EE41\U0001EE43-\U0001EE46\U0001EE48\U0001EE4A\U0001EE4C\U0001EE50\U0001EE53\U0001EE55-\U0001EE56\U0001EE58\U0001EE5A\U0001EE5C\U0001EE5E\U0001EE60\U0001EE63\U0001EE65-\U0001EE66\U0001EE6B\U0001EE73\U0001EE78\U0001EE7D\U0001EE7F\U0001EE8A\U0001EE9C-\U0001EEA0\U0001EEA4\U0001EEAA\U0001EEBC-\U0001EEEF\U0001EEF2-\U0001EFFF\U0001F02C-\U0001F02F\U0001F094-\U0001F09F\U0001F0AF-\U0001F0B0\U0001F0C0\U0001F0D0\U0001F0F6-\U0001F0FF\U0001F1AE-\U0001F1E5\U0001F203-\U0001F20F\U0001F23C-\U0001F23F\U0001F249-\U0001F24F\U0001F252-\U0001F25F\U0001F266-\U0001F2FF\U0001F6D8-\U0001F6DB\U0001F6ED-\U0001F6EF\U0001F6FD-\U0001F6FF\U0001F777-\U0001F77A\U0001F7DA-\U0001F7DF\U0001F7EC-\U0001F7EF\U0001F7F1-\U0001F7FF\U0001F80C-\U0001F80F\U0001F848-\U0001F84F\U0001F85A-\U0001F85F\U0001F888-\U0001F88F\U0001F8AE-\U0001F8AF\U0001F8B2-\U0001F8FF\U0001FA54-\U0001FA5F\U0001FA6E-\U0001FA6F\U0001FA7D-\U0001FA7F\U0001FA89-\U0001FA8F\U0001FABE\U0001FAC6-\U0001FACD\U0001FADC-\U0001FADF\U0001FAE9-\U0001FAEF\U0001FAF9-\U0001FAFF\U0001FB93\U0001FBCB-\U0001FBEF\U0001FBFA-\U0001FFFF\U0002A6E0-\U0002A6FF\U0002B73A-\U0002B73F\U0002B81E-\U0002B81F\U0002CEA2-\U0002CEAF\U0002EBE1-\U0002EBEF\U0002EE5E-\U0002F7FF\U0002FA1E-\U0002FFFF\U0003134B-\U0003134F\U000323B0-\U0010FFFF]'
$$;

-- PD-10: nome de signatario: 3 a 140 caracteres (apos colapsar espacos), ao menos uma letra, sem caractere proibido. Nao exige 2 palavras (razao social, nome unico).
create or replace function public._sign_signer_name_ok(p text)
returns boolean language sql immutable set search_path = ''
as $$
  select coalesce(
    public._sign_text_safe(p)
    and char_length(public._sign_name_norm(normalize(p, nfc))) between 3 and 140
    and public._sign_name_norm(normalize(p, nfc)) ~ '[[:alpha:]]', false)
$$;

-- ON-1: a mesma regra de sign_me.profile_complete. sign_me e sign_onboarding_done seguem com a regra inline (divida P2-16).
create or replace function public._sign_profile_complete(p_uid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select public._sign_name_ok(p.full_name) and public._cpf_ok(p.cpf) from public.profiles p where p.id = p_uid), false)
$$;

-- R1: link do detalhe do documento nos e-mails (a rota #/documentos/<id> existe no app; app.html#/doc/ nao existe mais).
create or replace function public._senv_detail_url(p_id uuid)
returns text language sql immutable set search_path = ''
as $$
  select 'https://sign.lottusfinance.com.br/#/documentos/' || p_id::text
$$;

-- Item da lista/pagina. Recebe o ID (nunca a linha de sign_envelopes: passar a linha detoastaria pdf_b64, ate 14,5 MB por linha).
-- Nao filtra por dono: so e chamada por funcoes DEFINER que ja filtraram (por isso sem grant ao cliente).
create or replace function public._sign_env_item(p_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', e.id, 'name', e.name,
    'status', case when e.status = 'open' and e.expires_at < now() then 'expired' else e.status end,
    'state', public._sign_env_state(e.status, e.expires_at, g.dec, g.sig),
    'created_at', e.created_at,
    'updated_at', coalesce((select v.at from public.sign_env_events v where v.envelope_id = e.id and v.kind <> 'cpf_mismatch' order by v.id desc limit 1), e.created_at),
    'completed_at', e.completed_at, 'cancelled_at', e.cancelled_at,
    'declined_at', case when g.dec then (select min(v.at) from public.sign_env_events v where v.envelope_id = e.id and v.kind = 'declined') end,
    'expires_at', e.expires_at, 'sequential', e.sequential, 'code', left(e.sha256, 24),
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', s.email, 'status', s.status, 'signed_at', s.signed_at,
        'last_remind_at', s.last_remind_at,
        'declined_at', case when s.status = 'declined' then (select v.at from public.sign_env_events v where v.envelope_id = e.id and v.signer_id = s.id and v.kind = 'declined' order by v.id desc limit 1) end)
        order by s.sort), '[]'::jsonb) from public.sign_env_signers s where s.envelope_id = e.id))
  from public.sign_envelopes e,
       lateral (select coalesce(bool_or(s.status = 'declined'), false) as dec, coalesce(bool_or(s.status = 'signed'), false) as sig
                  from public.sign_env_signers s where s.envelope_id = e.id) g
  where e.id = p_id
$$;

revoke all on function public._sign_env_state(text, timestamptz, boolean, boolean), public._sign_norm_q(text), public._sign_text_safe(text),
  public._sign_signer_name_ok(text), public._sign_profile_complete(uuid), public._senv_detail_url(uuid), public._sign_env_item(uuid) from public, anon, authenticated;
grant execute on function public._sign_env_state(text, timestamptz, boolean, boolean), public._sign_norm_q(text), public._sign_text_safe(text),
  public._sign_signer_name_ok(text), public._sign_profile_complete(uuid), public._senv_detail_url(uuid), public._sign_env_item(uuid) to service_role;
