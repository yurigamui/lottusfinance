// Testa supabase/functions/partners-webhooks/lib.ts no Node (>=22.6, --experimental-strip-types). Nada de rede.
import { checkUrl, isPrivateIp, sign, classify, safeEqual } from '../../supabase/functions/partners-webhooks/lib.ts';
import { createHmac } from 'node:crypto';
let n = 0, f = 0;
const t = (c, m) => { n++; if (!c) f++; process.stdout.write((c ? 'ok    | ' : 'FALHOU | ') + 'lib: ' + m + '\n'); };
for (const ip of ['127.0.0.1','10.1.2.3','172.16.0.1','172.31.255.255','192.168.0.1','169.254.169.254','100.64.0.1','0.0.0.0','224.0.0.1','255.255.255.255','198.18.0.1','192.0.2.1','203.0.113.9','::1','::','fe80::1','fc00::1','fd12:3456::1','ff02::1','::ffff:127.0.0.1','::ffff:7f00:1','::ffff:10.0.0.1','64:ff9b::7f00:1','2002:7f00:1::','2001:db8::1','2001:0:4136:e378:8000:63bf:3fff:fdd2','fec0::1','lixo','1.2.3','999.1.1.1','1::2::3'])
  t(isPrivateIp(ip), `recusa ${ip}`);
for (const ip of ['8.8.8.8','1.1.1.1','172.15.0.1','172.32.0.1','100.63.0.1','191.252.0.1','2606:4700:4700::1111','2a00:1450:4001::200e','::ffff:8.8.8.8'])
  t(!isPrivateIp(ip), `aceita ${ip}`);
const urls = { 'https://hooks.exemplo.com.br/x': null, 'https://a.io:443/x?y=1': null, 'http://a.com/x': 'url_not_https', 'https://u:p@a.com/x': 'url_credentials', 'https://a.com@evil.com/': 'url_credentials',
  'https://127.0.0.1/x': 'url_ip_literal', 'https://[::1]/x': 'url_ip_literal', 'https://2130706433/': 'url_ip_literal', 'https://localhost/': 'url_private_host', 'https://a.local/': 'url_private_host',
  'https://a.com:8443/': 'url_bad_port', 'https://a.com/x#f': 'invalid_url', 'https://a.com/x y': 'invalid_url', 'https://127.0.0.1.nip.io/': 'url_private_host' };
for (const [u, e] of Object.entries(urls)) t(checkUrl(u) === e, `checkUrl ${u} => ${e ?? 'ok'} (obtido ${checkUrl(u) ?? 'ok'})`);
const body = '{"id":"1"}', secret = 'whsec_abc';
const h = await sign(secret, body, 1700000000);
t(h === `t=1700000000,v1=${createHmac('sha256', secret).update('1700000000.' + body).digest('hex')}`, 'assinatura = HMAC-SHA256 de "t.corpo" (confere com node:crypto)');
t((await sign('outro', body, 1700000000)) !== h && (await sign(secret, body + ' ', 1700000000)) !== h && (await sign(secret, body, 1700000001)) !== h, 'segredo, corpo e timestamp mudam a assinatura');
t(classify(200).status === 'delivered' && classify(204).status === 'delivered' && classify(301).error === 'redirect_blocked' && classify(302).status === 'failed' && classify(410).status === 'failed'
  && classify(500).status === 'retry' && classify(429).status === 'retry' && classify(404).status === 'retry' && classify(500).error === 'http_500', 'classificação de status (nunca lê corpo)');
t(safeEqual('abc', 'abc') && !safeEqual('abc', 'abd') && !safeEqual('abc', 'abcd'), 'comparação em tempo constante');
process.stdout.write(`TOTAL ${n} testes, ${f} falhas` + (f ? ' FALHOU' : '') + '\n');
process.exit(f ? 1 : 0);
