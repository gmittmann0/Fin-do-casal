// Funções puras: leitura de holerite/fatura, cruzamento e divisão do casal.
// Sem dependências — funciona no navegador e no Node (para testes).
(function (root) {
  const pad = n => String(n).padStart(2, '0');

  // "1.234,56" | "1234,56" | "1234.56" | "-R$ 12,00" | "12,00-"  -> número
  function parseNum(s) {
    s = String(s ?? '').trim();
    let neg = /^-|-$|^\(.*\)$/.test(s.replace(/\s/g, ''));
    s = s.replace(/[R$\s()+-]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    const n = parseFloat(s);
    if (!isFinite(n)) return NaN;
    return Math.round((neg ? -n : n) * 100) / 100;
  }

  const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const NUM = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})';

  // ---------- HOLERITE ----------
  function parseHolerite(text) {
    const T = text.replace(/\s+/g, ' ');
    const grab = re => { const m = T.match(re); return m ? parseNum(m[m.length - 1]) : null; };
    const liquido = grab(new RegExp('(?:l[íi]quido(?:\\s+a\\s+receber)?|valor\\s+l[íi]quido|total\\s+l[íi]quido)[^\\d]{0,60}' + NUM, 'i'));
    const bruto = grab(new RegExp('total\\s+(?:de\\s+)?(?:vencimentos|proventos)[^\\d]{0,40}' + NUM, 'i'));
    const descontos = grab(new RegExp('total\\s+(?:de\\s+)?descontos[^\\d]{0,40}' + NUM, 'i'));
    let competencia = null;
    const mm = T.toLowerCase().match(/(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s*(?:\/|de|-)?\s*(\d{4})/);
    if (mm) competencia = mm[2] + '-' + pad(MESES.indexOf(mm[1].replace('marco', 'março')) + 1);
    else { const m2 = T.match(/(?:compet[êe]ncia|refer[êe]ncia|per[íi]odo)[^\d]{0,20}(\d{2})\/(\d{4})/i); if (m2) competencia = m2[2] + '-' + m2[1]; }
    // candidatos: maiores valores distintos do documento, para tocar e escolher
    const all = [...new Set((T.match(/\d{1,3}(?:\.\d{3})*,\d{2}/g) || []).map(parseNum))].filter(v => v > 50).sort((a, b) => b - a).slice(0, 8);
    const empresa = (text.split('\n').map(l => l.trim()).find(l => /ltda|s\.?\/?a\.?\b|eireli|\bme\b|banco|grupo/i.test(l)) || '').slice(0, 60) || null;
    return { liquido, bruto, descontos, competencia, candidatos: all, empresa };
  }

  // ---------- FATURA ----------
  const IGNORAR = /pagamento\s+(recebido|efetuado|de\s+fatura)|saldo\s+anterior|total\s+(da\s+fatura|a\s+pagar|de\s+compras|geral)|limite|pagamento\s+m[íi]nimo|vencimento|cr[ée]dito\s+rotativo\s+dispon/i;

  function yearFor(month, vencYM) {
    const [vy, vm] = vencYM.split('-').map(Number);
    return month > vm ? vy - 1 : vy;
  }
  function normDate(s, vencYM) {
    s = String(s).trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = s.match(/^(\d{8})/))) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/))) {
      let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : yearFor(Number(m[2]), vencYM);
      return `${y}-${pad(m[2])}-${pad(m[1])}`;
    }
    const meses3 = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
    if ((m = s.toLowerCase().match(/^(\d{1,2})\s*(?:de\s*)?([a-zç]{3})/)) && meses3.includes(m[2])) {
      const mo = meses3.indexOf(m[2]) + 1;
      return `${yearFor(mo, vencYM)}-${pad(mo)}-${pad(m[1])}`;
    }
    return null;
  }
  const parcelaDe = d => { const m = String(d).match(/(?:parc(?:ela)?\.?\s*)?\b(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i); return m && Number(m[1]) <= Number(m[2]) && Number(m[2]) > 1 ? `${Number(m[1])}/${Number(m[2])}` : ''; };

  function parseOFX(text) {
    return text.split(/<STMTTRN>/i).slice(1).map(b => {
      const tag = t => { const m = b.match(new RegExp('<' + t + '>([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : ''; };
      const amt = parseNum(tag('TRNAMT').replace(',', '.').includes('.') ? tag('TRNAMT').replace(/,/g, '') : tag('TRNAMT'));
      const desc = tag('MEMO') || tag('NAME');
      return { data: normDate(tag('DTPOSTED'), '2000-01'), descricao: desc, valorBruto: amt };
    }).filter(i => i.data && isFinite(i.valorBruto))
      // em OFX de cartão, compra vem negativa
      .map(i => ({ data: i.data, descricao: i.descricao, valor: -i.valorBruto, parcela: parcelaDe(i.descricao) }));
  }

  function splitCSVLine(line, sep) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === sep && !q) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur); return out.map(s => s.trim());
  }
  function parseCSV(text, vencYM) {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) return [];
    const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
    const head = splitCSVLine(lines[0], sep).map(h => h.toLowerCase());
    const find = re => head.findIndex(h => re.test(h));
    let iD = find(/data|date/), iT = find(/descri|title|t[íi]tulo|estabelecimento|hist[óo]rico|lan[çc]amento|memo/), iV = find(/valor|amount|value|r\$/);
    if (iD < 0 || iV < 0) return [];
    if (iT < 0) iT = [0, 1, 2].find(i => i !== iD && i !== iV);
    const rows = lines.slice(1).map(l => splitCSVLine(l, sep)).map(c => ({
      data: normDate(c[iD] || '', vencYM), descricao: c[iT] || '', valor: parseNum(c[iV])
    })).filter(r => r.data && isFinite(r.valor) && r.valor !== 0 && !IGNORAR.test(r.descricao));
    // se a maioria vier negativa, o banco usa "compra = negativo": inverte
    const negs = rows.filter(r => r.valor < 0).length;
    if (negs > rows.length / 2) rows.forEach(r => r.valor = -r.valor);
    return rows.map(r => ({ ...r, parcela: parcelaDe(r.descricao) }));
  }

  function parseFaturaTexto(text, vencYM) {
    const re = /^\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}\s*(?:de\s*)?(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*)\.?\s+(.+?)\s+(-?\s?(?:R\$\s?)?-?\d{1,3}(?:\.\d{3})*,\d{2}\s?-?)\s*$/i;
    const out = [];
    text.split(/\r?\n/).forEach(l => {
      const m = l.match(re); if (!m) return;
      const desc = m[2].replace(/\s+/g, ' ').trim();
      if (IGNORAR.test(desc)) return;
      const data = normDate(m[1], vencYM), valor = parseNum(m[3]);
      if (!data || !isFinite(valor) || valor === 0) return;
      out.push({ data, descricao: desc, valor, parcela: parcelaDe(desc) });
    });
    return out;
  }

  function parseFatura(text, nomeArquivo, vencYM) {
    const n = (nomeArquivo || '').toLowerCase();
    if (/<STMTTRN>/i.test(text) || n.endsWith('.ofx')) return parseOFX(text);
    if (n.endsWith('.csv')) return parseCSV(text, vencYM);
    return parseFaturaTexto(text, vencYM);
  }

  // ---------- CRUZAMENTO FATURA x LANÇAMENTOS ----------
  const dayDiff = (a, b) => Math.round((new Date(a + 'T12:00') - new Date(b + 'T12:00')) / 864e5);
  function matchFatura(itens, cands) {
    cands = cands.filter(c => c.tipo === 'saida');
    const compras = itens.filter(i => i.valor > 0), estornos = itens.filter(i => i.valor < 0);
    const used = new Set();
    // primeiro os casamentos mais fortes (mesma parcela), depois por data
    const res = compras.map(it => ({ it, c: null }));
    const passes = [
      (it, c) => it.parcela && c.parcela === it.parcela ? 0 : null,
      (it, c) => { const dd = Math.abs(dayDiff(c.data, it.data)); return dd <= 10 ? dd + 1 : null; },
      (it, c) => it.parcela && c.parcela ? 100 + Math.abs(dayDiff(c.data, it.data)) : null
    ];
    for (const score of passes) {
      for (const r of res) {
        if (r.c) continue;
        let best = null, bs = Infinity;
        for (const c of cands) {
          if (used.has(c.id) || Math.abs(Number(c.valor) - r.it.valor) > 0.015) continue;
          const s = score(r.it, c);
          if (s !== null && s < bs) { bs = s; best = c; }
        }
        if (best) { used.add(best.id); r.c = best; }
      }
    }
    const ds = compras.map(i => i.data).sort();
    const lo = ds[0], hi = ds[ds.length - 1];
    const sobra = lo ? cands.filter(c => !used.has(c.id) && !c.conferido && dayDiff(c.data, lo) >= -3 && dayDiff(hi, c.data) >= -3) : [];
    return { res, sobra, estornos };
  }

  // ---------- DIVISÃO DO CASAL ----------
  // pessoas: [{id,nome},{id,nome}] ; cfg: {divisao, pct}
  function calcCasal(rows, pessoas, cfg) {
    const ids = pessoas.map(p => p.id);
    const z = () => Object.fromEntries(ids.map(i => [i, 0]));
    const renda = z(), indiv = z(), pagou = z(), entCasal = { v: 0 };
    let casal = 0;
    for (const r of rows) {
      const v = Number(r.valor) || 0;
      if (r.tipo === 'entrada') { if (r.responsavel === 'casal') entCasal.v += v; else if (r.responsavel in renda) renda[r.responsavel] += v; continue; }
      if (r.responsavel === 'casal') casal += v; else if (r.responsavel in indiv) indiv[r.responsavel] += v;
      if (r.pagou in pagou) pagou[r.pagou] += v;
    }
    let share = {};
    const totRenda = ids.reduce((s, i) => s + renda[i], 0);
    if (cfg.divisao === 'proporcional' && totRenda > 0) ids.forEach(i => share[i] = renda[i] / totRenda);
    else if (cfg.divisao === 'personalizado' && isFinite(cfg.pct)) { share[ids[0]] = Math.min(100, Math.max(0, cfg.pct)) / 100; share[ids[1]] = 1 - share[ids[0]]; }
    else ids.forEach(i => share[i] = 1 / ids.length);
    const out = {};
    ids.forEach(i => {
      const parte = casal * share[i], ent = renda[i] + entCasal.v * share[i], gasto = indiv[i] + parte;
      out[i] = { renda: ent, individual: indiv[i], parteCasal: parte, gasto, sobra: ent - gasto, pagou: pagou[i], saldoAcerto: pagou[i] - gasto, share: share[i] };
    });
    // quem deve para quem (positivo = tem a receber)
    const [a, b] = ids;
    const acerto = Math.round(out[a].saldoAcerto * 100) / 100;
    return { pessoas: out, casal, share, acerto: acerto > 0.009 ? { deve: b, recebe: a, valor: acerto } : acerto < -0.009 ? { deve: a, recebe: b, valor: -acerto } : null, proporcionalSemRenda: cfg.divisao === 'proporcional' && totRenda === 0 };
  }

  const api = { parseNum, parseHolerite, parseFatura, parseCSV, parseOFX, parseFaturaTexto, matchFatura, calcCasal, normDate, parcelaDe, dayDiff };
  if (typeof module !== 'undefined') module.exports = api; else root.Parsers = api;
})(this);
