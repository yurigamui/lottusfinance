# Referência de produção: `_email_html(text, text[], text, text)` (lida em 10/12/2026, somente leitura)

IMMUTABLE, `search_path=''`, SQL puro. Moldura fixa: fundo #f5f2eb, cartão #fffdf9, borda #e6dccf, faixa e botão #c73053, título #231c1a, texto #4a403b, apoio #8a7d74.
Logo fixo: `https://lottusfinance.com.br/img/logo-rosa.png` (120 px, alt "Lottus"). Rodapé fixo: "Lottus Tecnologia LTDA · lottusfinance.com.br · contato@lottusfinance.com.br".
Parâmetros: título, parágrafos (já escapados pelo chamador), texto e URL do botão (concatenados sem escape). Por ser IMMUTABLE, não pode ler tabela: a marca do fundo precisa entrar por parâmetro novo (função nova/overload), sem alterar a assinatura atual (chamadores de Sign, Wealth e Partners).

Existentes relevantes: bucket público `brand` (2 MB, vazio, sem policies), tabela `w_group_brand` do Wealth (brand_name, logo_url, color, color2, style, font, domain). Não reutilizar sem decisão (Wealth é outra plataforma).
