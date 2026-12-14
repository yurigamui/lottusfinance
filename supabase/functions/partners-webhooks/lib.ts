// Funções puras do despachante de webhooks (sem Deno.*), testáveis no Node: scripts/partners-local/webhooks-lib-test.mjs
// Regras espelham public._fwh_url_check (SQL). A validação SQL é a barreira de cadastro; esta repete na hora do envio.

export function checkUrl(url: string): string | null {
  if (typeof url !== 'string' || url.length < 12 || url.length > 500 || !/^[\x21-\x7e]+$/.test(url) || url.includes('\\') || url.includes('#')) return 'invalid_url';
  if (url.slice(0, 8).toLowerCase() !== 'https://') return 'url_not_https';
  const rest = url.slice(8);
  if (/^[^/?#]*@/.test(rest)) return 'url_credentials';
  const auth = /^[^/?#]*/.exec(rest)![0];
  if (auth === '') return 'invalid_url';
  if (auth.startsWith('[') || (auth.match(/:/g) ?? []).length > 1) return 'url_ip_literal';
  const [hostRaw, port] = auth.split(':');
  if (auth.includes(':') && (!/^[0-9]*$/.test(port) || (port !== '' && port !== '443'))) return /^[0-9]*$/.test(port) ? 'url_bad_port' : 'invalid_url';
  const host = hostRaw.toLowerCase();
  if (/^[0-9.]+$/.test(host) || /^0x[0-9a-f.]*$/.test(host)) return 'url_ip_literal';
  if (host.length > 253 || !host.includes('.')) return 'url_private_host';
  if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$/.test(host)) return 'invalid_url';
  if (/(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|test|invalid|example|onion|arpa)$/.test(host) || /(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me)$/.test(host)) return 'url_private_host';
  return null;
}

function v4(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((x) => x <= 255) ? p : null;
}

function privateV4(p: number[]): boolean {
  const [a, b, c] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 192 && b === 88 && c === 99) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
}

function parseV6(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/%.*$/, '');
  const tail = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (tail) {
    const q = v4(tail[1]);
    if (!q) return null;
    s = s.slice(0, tail.index) + ((q[0] << 8) | q[1]).toString(16) + ':' + ((q[2] << 8) | q[3]).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const back = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const fill = 8 - head.length - back.length;
  if (halves.length === 2 && fill < 1) return null;
  const parts = [...head, ...Array(halves.length === 2 ? fill : 0).fill('0'), ...back];
  if (parts.length !== 8 || !parts.every((x) => /^[0-9a-f]{1,4}$/.test(x))) return null;
  return parts.map((x) => parseInt(x, 16));
}

/** true se o endereço NÃO deve receber webhook (privado, loopback, link-local, reservado, multicast ou formato inválido). */
export function isPrivateIp(ip: string): boolean {
  const a = v4(ip);
  if (a) return privateV4(a);
  const h = parseV6(ip);
  if (!h) return true;                                                     // não entendeu = recusa
  const emb = (x: number, y: number) => [x >> 8, x & 255, y >> 8, y & 255];
  if (h.every((x, i) => i === 7 ? x <= 1 : x === 0)) return true;         // :: e ::1
  if ((h[0] & 0xfe00) === 0xfc00 || (h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0 || (h[0] & 0xff00) === 0xff00) return true;   // ULA, link-local, site-local, multicast
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && (h[5] === 0xffff || h[5] === 0)) return privateV4(emb(h[6], h[7]));     // ::ffff:a.b.c.d e ::a.b.c.d
  if (h[0] === 0x64 && h[1] === 0xff9b) return true;                       // NAT64
  if (h[0] === 0x2002) return privateV4(emb(h[1], h[2])) || true;          // 6to4: recusa sempre (embute IPv4 arbitrário)
  if (h[0] === 0x2001 && (h[1] === 0 || h[1] === 0xdb8)) return true;      // Teredo e documentação
  return false;
}

/** Cabeçalho de assinatura: t=<unix>,v1=<HMAC-SHA256 hex de "t.corpo">. */
export async function sign(secret: string, body: string, t: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`));
  return `t=${t},v1=${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export type Outcome = { status: 'delivered' | 'retry' | 'failed'; error: string | null };

/** Classifica a resposta HTTP. Nunca olha o corpo. */
export function classify(httpStatus: number): Outcome {
  if (httpStatus >= 200 && httpStatus < 300) return { status: 'delivered', error: null };
  if (httpStatus >= 300 && httpStatus < 400) return { status: 'failed', error: 'redirect_blocked' };
  if (httpStatus === 410) return { status: 'failed', error: 'http_410' };
  return { status: 'retry', error: `http_${httpStatus}` };
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
