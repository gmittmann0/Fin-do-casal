// Abre planilhas do Excel protegidas por senha (criptografia "Agile" do Office 2010+,
// usada por exemplo na fatura do C6 Bank). Tudo acontece no navegador: o arquivo
// e a senha não saem do aparelho. Depende do SheetJS (XLSX.CFB) e do WebCrypto.
(function (root) {
  const subtle = (root.crypto || globalThis.crypto).subtle;
  const ALG = { SHA1: 'SHA-1', 'SHA-1': 'SHA-1', SHA256: 'SHA-256', 'SHA-256': 'SHA-256', SHA384: 'SHA-384', 'SHA-384': 'SHA-384', SHA512: 'SHA-512', 'SHA-512': 'SHA-512' };
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const cat = (...a) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
  const hash = async (alg, data) => new Uint8Array(await subtle.digest(alg, data));
  const fit = (h, n, padByte) => { if (h.length >= n) return h.slice(0, n); const o = new Uint8Array(n).fill(padByte); o.set(h); return o; };

  // AES-CBC sem preenchimento (o WebCrypto só aceita PKCS#7; acrescentamos um bloco que decifra como preenchimento válido)
  async function aesCbcNoPad(keyBytes, iv, data) {
    const key = await subtle.importKey('raw', keyBytes, 'AES-CBC', false, ['encrypt', 'decrypt']);
    const last = data.slice(data.length - 16);
    const extra = new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv: last }, key, new Uint8Array(16).fill(16))).slice(0, 16);
    return new Uint8Array(await subtle.decrypt({ name: 'AES-CBC', iv }, key, cat(data, extra)));
  }

  function streams(buf, XLSX) {
    const cfb = XLSX.CFB.read(new Uint8Array(buf), { type: 'array' });
    const get = n => { const e = XLSX.CFB.find(cfb, n); return e && e.content ? Uint8Array.from(e.content) : null; };
    return { info: get('EncryptionInfo'), pkg: get('EncryptedPackage') };
  }

  // true se for um arquivo do Office protegido por senha
  function isEncrypted(buf, XLSX) {
    const h = new Uint8Array(buf.slice(0, 8));
    if (!(h[0] === 0xD0 && h[1] === 0xCF && h[2] === 0x11 && h[3] === 0xE0)) return false;
    try { return !!streams(buf, XLSX).info; } catch { return false; }
  }

  async function decrypt(buf, password, XLSX) {
    const { info, pkg } = streams(buf, XLSX);
    if (!info || !pkg) throw new Error('arquivo protegido em formato desconhecido');
    const ver = new DataView(info.buffer, info.byteOffset).getUint16(0, true);
    if (ver !== 4) throw new Error('este tipo de proteção do Excel ainda não é suportado — salve a planilha sem senha ou use o PDF/CSV');
    const xml = new TextDecoder().decode(info.slice(8));
    const doc = new DOMParserImpl().parseFromString(xml, 'application/xml');
    const kd = doc.getElementsByTagName('keyData')[0];
    const ek = [...doc.getElementsByTagName('*')].find(e => e.localName === 'encryptedKey');
    if (!kd || !ek) throw new Error('não consegui ler os dados de proteção do arquivo');
    const A = n => ek.getAttribute(n), K = n => kd.getAttribute(n);
    const alg = ALG[A('hashAlgorithm')], kalg = ALG[K('hashAlgorithm')];
    if (!alg || !kalg || A('cipherAlgorithm') !== 'AES') throw new Error('tipo de criptografia não suportado');
    const spin = Number(A('spinCount')), salt = b64(A('saltValue')), keyBytes = Number(A('keyBits')) / 8;
    const pw = new Uint8Array(password.length * 2); for (let i = 0; i < password.length; i++) { pw[2 * i] = password.charCodeAt(i) & 255; pw[2 * i + 1] = password.charCodeAt(i) >> 8; }
    let h = await hash(alg, cat(salt, pw));
    for (let i = 0; i < spin; i++) h = await hash(alg, cat(u32(i), h));
    const blockKey = new Uint8Array([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]);
    const kek = fit(await hash(alg, cat(h, blockKey)), keyBytes, 0x36);
    const secret = (await aesCbcNoPad(kek, fit(salt, Number(A('blockSize')), 0x36), b64(A('encryptedKeyValue')))).slice(0, Number(K('keyBits')) / 8);
    const size = Number(new DataView(pkg.buffer, pkg.byteOffset).getBigUint64(0, true));
    const data = pkg.slice(8), ksalt = b64(K('saltValue')), bs = Number(K('blockSize'));
    const parts = [];
    for (let i = 0, off = 0; off < data.length; i++, off += 4096) {
      let seg = data.slice(off, off + 4096);
      if (seg.length % 16) seg = cat(seg, new Uint8Array(16 - seg.length % 16));
      const iv = fit(await hash(kalg, cat(ksalt, u32(i))), bs, 0x36);
      parts.push(await aesCbcNoPad(secret, iv, seg));
    }
    const out = cat(...parts).slice(0, size);
    if (!(out[0] === 0x50 && out[1] === 0x4B)) throw new Error('senha incorreta');
    return out;
  }

  const DOMParserImpl = root.DOMParser || (typeof DOMParser !== 'undefined' ? DOMParser : null);
  const api = { isEncrypted, decrypt };
  if (typeof module !== 'undefined') module.exports = api; else root.OfficeCrypto = api;
})(typeof window !== 'undefined' ? window : globalThis);
