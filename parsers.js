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
  const MONEY = /^-?\d{1,3}(?:\.\d{3})*,\d{2}-?$/;
  const REF = /^\d{1,3}(?:[.,:]\d{1,2})?%?$|^\d{1,3}:\d{2}$/;
  const FIM = /^totais\b|total\s+(de\s+)?(vencimentos|proventos|descontos)|valor\s+l[íi]quido|l[íi]quido\s+a\s+receber|total\s+l[íi]quido|sal[áa]rio\s+contr|base\s+(de\s+)?c[áa]lc/i;

  // classifica uma linha do holerite
  function grupoHolerite(desc, tipo) {
    const d = String(desc).toLowerCase();
    if (tipo === 'desconto') {
      if (/\binss\b|\birrf\b|imposto|\bi\.?r\.?(r\.?f\.?)?(\s|$|\/)|\bir\s/.test(d)) return 'Imposto';
      if (/empr[eé]st|consign|cr[eé]dito\s+trabalh|\bemp\.\s*cr[eé]d/.test(d)) return 'Empréstimo';
      if (/sa[uú]de|m[eé]dic|\bmed\b|ass\.?\s*med|unimed|unipoa|amil|odont|dental|hospital|copart|bradesco\s*sa|sul\s?am[eé]rica|hapvida|notre|conexa/.test(d)) return 'Saúde';
      if (/previd|pgbl|vgbl|fundo\s+de\s+pens|funda[çc][ãa]o/.test(d)) return 'Previdência';
      if (/vale|\bvt\b|\bvr\b|\bva\b|alimenta|refei|restaurante|transporte|aux[ií]lio|creche|cesta/.test(d)) return 'Benefícios';
      if (/adiant/.test(d)) return 'Adiantamento';
      if (/sindic|contrib|assistencial|associa/.test(d)) return 'Sindicato';
      if (/falta|atraso|dsr/.test(d)) return 'Faltas';
      return 'Outros descontos';
    }
    if (/f[eé]rias|1\/3/.test(d)) return 'Férias';
    if (/13|d[eé]cimo/.test(d)) return '13º';
    if (/horas?\s+normais|hrs?\s+normais|atestado|sal[aá]rio\s+base|ordenado/.test(d)) return 'Salário';
    if (/hora|h\.\s?e|extra|adic.*noturn|noturno/.test(d)) return 'Horas extras';
    if (/comiss|b[oô]nus|pr[eê]mio|plr|ppr|gratific|participa/.test(d)) return 'Variável';
    if (/sal[aá]rio|ordenado|honor|pr[oó]-?labore|base/.test(d)) return 'Salário';
    return 'Outros proventos';
  }
  const ehDescontoPorNome = d => /\binss\b|\birrf\b|imposto|\bi\.?r\.?\s|desc|plano|sa[uú]de|unimed|odonto|amil|vale\s*transp|\bv\.?t\.?\b|adiant|contrib|sindic|falta|atraso|pens[aã]o|previd|pgbl|vgbl|empr[eé]st|consign|seguro|coparticip|mensalidade/i.test(d);

  // quebra os itens de uma linha do PDF em palavras com posição x estimada
  function tokens(line) {
    const out = [];
    for (const it of line) {
      const parts = String(it.s).split(/(\s+)/); let off = 0; const len = Math.max(1, it.s.length), w = it.w || it.s.length * 5;
      for (const p of parts) {
        if (p.trim()) out.push({ s: p, cx: it.x + w * (off + p.length / 2) / len });
        off += p.length;
      }
    }
    out.sort((a, b) => a.cx - b.cx);
    // "R$ 57,17" / "-R$ 350,43" / "R$57,17" viram um número só; "-" sozinho é célula vazia
    const res = [];
    for (let i = 0; i < out.length; i++) {
      const t = out[i];
      const m = t.s.match(/^(-?)R\$(.*)$/i);
      if (m) {
        if (m[2]) { res.push({ s: m[1] + m[2], cx: t.cx }); continue; }
        const nx = out[i + 1];
        if (nx && /^-?\d/.test(nx.s)) { res.push({ s: (m[1] && !nx.s.startsWith('-') ? '-' : '') + nx.s, cx: (t.cx + nx.cx) / 2 }); i++; continue; }
        continue;
      }
      if (/^[-–—]$/.test(t.s)) continue;
      res.push(t);
    }
    return res;
  }

  // lines: [[{x,w,s}, ...], ...] na ordem da página (de cima para baixo)
  function parseHoleriteDetalhado(lines) {
    const text = lines.map(l => l.map(i => i.s).join(' ')).join('\n');
    const resumo = parseHolerite(text);
    const toks = lines.map(tokens);
    // cabeçalho com colunas
    let hi = -1, col = {};
    toks.forEach((t, i) => {
      if (hi >= 0) return;
      const v = t.find(k => /^(vencimentos?|proventos?|cr[ée]ditos?)$/i.test(k.s)), d = t.find(k => /^descontos?$/i.test(k.s));
      if (v && d) { hi = i; col.v = v.cx; col.d = d.cx; const r = t.find(k => /^(ref\.?|refer[êe]ncia|qtd\.?|quant\.?|quantidade)$/i.test(k.s)); if (r) col.r = r.cx; const inf = t.find(k => /^(informativ[ao]s?|bases?)$/i.test(k.s)); if (inf) col.i = inf.cx; }
    });
    const itens = [];
    const start = hi >= 0 ? hi + 1 : 0;
    for (let i = start; i < toks.length; i++) {
      const t = toks[i], raw = t.map(k => k.s).join(' ');
      if (hi >= 0 && FIM.test(raw)) break;
      const money = t.filter(k => MONEY.test(k.s));
      if (!money.length) continue;
      let words = t.filter(k => !MONEY.test(k.s));
      let codigo = '';
      if (words[0] && /^\d{2,5}[a-z]?$/i.test(words[0].s)) { codigo = words[0].s; words = words.slice(1); }
      // referência numérica solta (ex.: 30,00 / 220:00 / 11%) logo após a descrição
      let referencia = '';
      const refTok = words.length && REF.test(words[words.length - 1].s) && words.length > 1 ? words.pop() : null;
      if (refTok) referencia = refTok.s;
      const descricao = words.map(k => k.s).join(' ').replace(/\s+/g, ' ').trim();
      if (!descricao || !/[a-zà-ú]/i.test(descricao)) continue;
      if (hi < 0 && (!codigo || FIM.test(descricao))) continue; // sem cabeçalho, só linhas com código
      let valorTok = money[money.length - 1], tipo;
      if (hi >= 0) {
        // escolhe por coluna
        const near = k => { const ds = [['v', col.v], ['d', col.d], ['r', col.r], ['i', col.i]].filter(c => c[1] != null).map(([n, x]) => [n, Math.abs(k.cx - x)]).sort((a, b) => a[1] - b[1]); return ds[0][0]; };
        const cls = money.map(k => ({ k, c: near(k) }));
        const val = cls.filter(c => c.c === 'v' || c.c === 'd');
        if (!val.length) continue;
        const ref = cls.find(c => c.c === 'r'); if (ref && !referencia) referencia = ref.k.s;
        valorTok = val[val.length - 1].k; tipo = val[val.length - 1].c === 'd' ? 'desconto' : 'provento';
        if (money.length > 1 && !ref && !referencia && val.length > 1) referencia = val[0].k.s;
      } else {
        if (money.length > 1) referencia = referencia || money[0].s;
        tipo = ehDescontoPorNome(descricao) ? 'desconto' : 'provento';
      }
      const valor = Math.abs(parseNum(valorTok.s));
      if (!(valor > 0)) continue;
      itens.push({ codigo, descricao, referencia, valor, tipo, grupo: grupoHolerite(descricao, tipo) });
    }
    // FGTS do mês: valor na linha de baixo, na mesma coluna do rótulo
    let fgts = null;
    for (let i = 0; i < toks.length && fgts == null; i++) {
      const lab = toks[i].findIndex((k, j, a) => /^fgts$/i.test(k.s) && a[j + 1] && /^do$/i.test(a[j + 1].s) && a[j + 2] && /^m[êe]s:?$/i.test(a[j + 2].s));
      if (lab < 0) continue;
      const cx = toks[i][lab + 1].cx;
      const same = toks[i].slice(lab + 3).find(k => MONEY.test(k.s));
      if (same) { fgts = parseNum(same.s); break; }
      for (let j = i + 1; j < Math.min(i + 3, toks.length); j++) {
        const m = toks[j].filter(k => MONEY.test(k.s)).sort((a, b) => Math.abs(a.cx - cx) - Math.abs(b.cx - cx))[0];
        if (m && Math.abs(m.cx - cx) < 80) { fgts = parseNum(m.s); break; }
      }
    }
    const somaP = itens.filter(i => i.tipo === 'provento').reduce((s, i) => s + i.valor, 0);
    const somaD = itens.filter(i => i.tipo === 'desconto').reduce((s, i) => s + i.valor, 0);
    const t = text.toLowerCase();
    const tipoHol = /13[ºo°]?\s*sal|d[eé]cimo\s+terceiro|13º/.test(t) && !/mensal/.test(t) ? '13º salário' : /recibo\s+de\s+f[eé]rias|aviso\s+de\s+f[eé]rias/.test(t) ? 'Férias' : /adiantamento\s+salarial|recibo\s+de\s+adiantamento/.test(t) ? 'Adiantamento' : /\bplr\b|participa[çc][ãa]o\s+nos\s+lucros/.test(t) && itens.length < 4 ? 'PLR' : 'Mensal';
    return { ...resumo, itens, fgts, tipo: tipoHol,
      somaProventos: Math.round(somaP * 100) / 100, somaDescontos: Math.round(somaD * 100) / 100,
      bruto: somaP ? Math.round(somaP * 100) / 100 : resumo.bruto,
      descontos: itens.length ? Math.round(somaD * 100) / 100 : resumo.descontos,
      liquidoLido: resumo.liquido,
      liquido: somaP ? Math.round((somaP - somaD) * 100) / 100 : resumo.liquido,
      confere: resumo.liquido != null && itens.length ? Math.abs(somaP - somaD - resumo.liquido) < 0.02 : null };
  }

  function parseHolerite(text) {
    const T = text.replace(/\s+/g, ' ');
    const grab = re => { const m = T.match(re); return m ? parseNum(m[m.length - 1]) : null; };
    const liquido = grab(new RegExp('(?:l[íi]quido(?:\\s+a\\s+receber)?|valor\\s+l[íi]quido|total\\s+l[íi]quido)[^\\d]{0,60}' + NUM, 'i'));
    const bruto = grab(new RegExp('total\\s+(?:de\\s+)?(?:vencimentos|proventos)[^\\d]{0,40}' + NUM, 'i'));
    const descontos = grab(new RegExp('total\\s+(?:de\\s+)?descontos[^\\d]{0,40}' + NUM, 'i'));
    let competencia = null;
    const mm = T.toLowerCase().match(/(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s*(?:\/|de|-)?\s*(\d{4})/);
    if (mm) competencia = mm[2] + '-' + pad(MESES.indexOf(mm[1].replace('marco', 'março')) + 1);
    else { const m2 = T.match(/(?:compet[êe]ncia|refer[êe]ncia|per[íi]odo|m[êe]s|sal[áa]rio|pagamento)[^\d]{0,20}(\d{2})\/(\d{4})/i) || T.match(/(?<![\d\/])(0[1-9]|1[0-2])\/(20\d{2})(?![\d\/])/); if (m2) competencia = m2[2] + '-' + m2[1]; }
    const dp = T.match(/data\s+(?:de\s+)?(?:pagamento|cr[ée]dito)[:\s]*(\d{2})\/(\d{2})\/(\d{4})/i);
    const dataPagamento = dp ? `${dp[3]}-${dp[2]}-${dp[1]}` : null;
    const cm = T.match(/(?:[Cc]olaborador|[Ff]uncion[áa]rio|[Ee]mpregado|[Nn]ome)\s*:?\s*([A-ZÀ-Ú][A-ZÀ-Ú ]{3,60}?)(?=\s+(?:CPF|CBO|Matr|Cargo|C[óo]d|Fun[çc])|$)/);
    const colaborador = cm ? cm[1].trim() : null;
    const candidatos = [...new Set((T.match(/\d{1,3}(?:\.\d{3})*,\d{2}/g) || []).map(parseNum))].filter(v => v > 50).sort((a, b) => b - a).slice(0, 8);
    const empresa = (text.split('\n').map(l => l.trim()).find(l => /^(empresa|empregador|raz[ãa]o)/i.test(l)) || text.split('\n').map(l => l.trim()).find(l => /ltda|s\.?\/?a\.?\b|eireli|\bme\b|grupo/i.test(l) && !/^banco/i.test(l)) || '')
      .replace(/^(empresa|empregador|raz[ãa]o\s+social)\s*:?\s*/i, '').replace(/\s+(cnpj|cpf|inscri).*$/i, '').replace(/\s+\d[\d./-]{10,}.*$/, '').slice(0, 60) || null;
    return { liquido, bruto, descontos, competencia, candidatos, empresa, dataPagamento, colaborador };
  }

  // ---------- FATURA ----------
  const IGNORAR = /pagamento\s+(recebido|efetuado|de\s+fatura|fatura)|inclus[ãa]o\s+de\s+pagamento|pagto\.?\s+fatura|saldo\s+anterior|total\s+(da\s+fatura|a\s+pagar|de\s+compras|geral)|limite|pagamento\s+m[íi]nimo|vencimento|cr[ée]dito\s+rotativo\s+dispon/i;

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

  // Planilha (xls/xlsx) ou CSV já em linhas/colunas. rows: array de arrays.
  function parseTabela(rows, vencYM) {
    const norm = v => String(v ?? '').toLowerCase().trim();
    let hi = rows.findIndex(r => r && r.some(c => /data|date/.test(norm(c))) && r.some(c => /valor|amount|r\$/.test(norm(c))));
    if (hi < 0) return [];
    const head = rows[hi].map(norm), find = re => head.findIndex(h => re.test(h));
    const iD = find(/data|date/);
    let iV = head.findIndex(h => /valor.*(r\$|reais)/.test(h)); if (iV < 0) iV = head.findIndex(h => /valor|amount|value/.test(h) && !/us\$|d[óo]lar|usd|cota[çc]/.test(h)); if (iV < 0) iV = head.findIndex(h => /r\$/.test(h) && !/cota[çc]/.test(h));
    let iT = find(/descri|estabelecimento|hist[óo]rico|lan[çc]amento|title|t[íi]tulo|memo/);
    const iP = find(/parcela/), iN = find(/nome|titular|portador/), iC = find(/categoria|category/), iF = find(/final/);
    if (iD < 0 || iV < 0) return [];
    if (iT < 0) iT = [0, 1, 2, 3].find(i => i !== iD && i !== iV);
    const out = [];
    for (const r of rows.slice(hi + 1)) {
      if (!r || !r.length) continue;
      let dv = r[iD], data = null;
      if (dv instanceof Date) data = `${dv.getFullYear()}-${pad(dv.getMonth() + 1)}-${pad(dv.getDate())}`;
      else if (typeof dv === 'number' && dv > 20000 && dv < 80000) { const d = new Date(Math.round((dv - 25569) * 864e5)); data = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
      else data = normDate(String(dv ?? ''), vencYM);
      const valor = typeof r[iV] === 'number' ? Math.round(r[iV] * 100) / 100 : parseNum(r[iV]);
      const descricao = String(r[iT] ?? '').replace(/\s+/g, ' ').trim();
      if (!data || !isFinite(valor) || valor === 0 || !descricao || IGNORAR.test(descricao)) continue;
      const pr = iP >= 0 ? String(r[iP] ?? '') : '';
      out.push({ data, descricao, valor, parcela: parcelaDe(pr) || parcelaDe(descricao),
        titular: iN >= 0 ? String(r[iN] ?? '').trim() : '', categoriaBanco: iC >= 0 ? String(r[iC] ?? '').trim() : '', final: iF >= 0 ? String(r[iF] ?? '').trim() : '' });
    }
    const negs = out.filter(r => r.valor < 0 && !/estorno|cr[ée]dito|devolu/i.test(r.descricao)).length;
    if (negs > out.length / 2) out.forEach(r => r.valor = -r.valor);
    return out;
  }

  // Parcela k/n com a data da compra original: leva para o mês em que a parcela é cobrada
  // (mesma regra dos lançamentos parcelados do app). Não mexe se o banco já usa a data da cobrança.
  function ajustarParcelas(itens) {
    const simples = itens.filter(i => !i.parcela).map(i => i.data).sort();
    const ref = simples.length ? simples[simples.length - 1] : itens.map(i => i.data).sort().pop();
    return itens.map(i => {
      if (!i.parcela) return i;
      const k = Number(i.parcela.split('/')[0]);
      if (!(k > 1)) return i;
      const [y, m, d] = i.data.split('-').map(Number), last = new Date(y, m - 1 + k, 0).getDate();
      const nd = new Date(y, m - 1 + (k - 1), Math.min(d, last)), nova = `${nd.getFullYear()}-${pad(nd.getMonth() + 1)}-${pad(nd.getDate())}`;
      return dayDiff(nova, ref) <= 10 ? { ...i, dataCompra: i.data, data: nova } : i;
    });
  }

  // Sugere categoria do app a partir da descrição e da categoria do banco
  const REGRAS_CAT = [
    [/uber|99\s?pay|99app|\bpop\b|cabify|taxi|t[áa]xi|posto|combust|ipiranga|shell|petrobras|parking|estacion|ped[áa]gio|tr[âa]nsito|autom|transporte/i, 'Transporte'],
    [/ifood|rappi|delivery|ze\s?delivery/i, 'Delivery'],
    [/supermerc|mercado(?!\s*livre|\*mercadolivre)|zaffari|bourbon|bistek|carrefour|atacad|asun|nacional|padaria|mercearia|armaz[ée]m|hortifr/i, 'Mercado'],
    [/restaurante|lanchonete|\bbar\b|pizza|burger|mc\s?donald|cremolatto|caf[ée]|sorvet|come\s?come/i, 'Restaurante'],
    [/farm|panvel|raia|drogas|s[ãa]o\s+jo[ãa]o|m[ée]dic|odont|hospital|cl[íi]nica|laborat|sa[úu]de/i, 'Saúde'],
    [/netflix|spotify|amazon\s*(ad|prime)|disney|hbo|max\b|youtube|apple\.com|google\s*storage|assinatura|claro|vivo|tim\b|nova\s*\*?nova/i, 'Assinaturas'],
    [/steam|cinema|ingresso|sympla|eventim|show|teatro|lazer|entretenimento|recreativ|parque/i, 'Lazer'],
    [/vestu[áa]rio|roupa|renner|riachuelo|c&a|zara|shein|cal[çc]ado|moda|trend|myft/i, 'Roupas'],
    [/escola|curso|faculdade|udemy|livraria|educa/i, 'Educação'],
    [/barbearia|sal[ãa]o|est[ée]tica|servi[çc]os\s+pessoais/i, 'Lazer']
  ];
  function categoriaSugerida(descricao, categoriaBanco, cats) {
    const txt = (descricao || '') + ' ' + (descricao || '').replace(/\s+/g, '') + ' ' + (categoriaBanco || '');
    for (const [re, c] of REGRAS_CAT) if (re.test(txt) && cats.includes(c)) return c;
    return cats.includes('Outros') ? 'Outros' : cats[cats.length - 1];
  }


  // ---------- FATURA EM PDF COM COLUNAS (ex.: Itaú) ----------
  // lines: linhas do PDF com posição ({x,w,s}); páginas separadas por uma linha [{s:'\f'}].
  // Acha as colunas pelo cabeçalho "DATA ... VALOR EM R$", lê cada coluna de cima para baixo
  // (esquerda e depois direita) e respeita as seções: pula pagamentos e "próximas faturas".
  const junto = t => String(t).replace(/\s+/g, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function parseFaturaPdf(lines, vencYM) {
    const pages = [[]];
    for (const l of lines) { if (l.length === 1 && l[0].s === '\f') pages.push([]); else pages[pages.length - 1].push(l); }
    const textoTodo = lines.map(l => l.map(i => i.s).join(' ')).join('\n');
    const vm = textoTodo.match(/vencimento[^\d]{0,15}(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{4})/i);
    const vencimento = vm ? `${vm[3]}-${vm[2]}-${vm[1]}` : null;
    const venc = vencimento ? vencimento.slice(0, 7) : vencYM;
    let achouCabecalho = false, secao = 'compras', titular = '', esperaNome = false, totalPdf = null;
    const itens = [];
    for (const pg of pages) {
      // colunas: cada item "DATA" com um "VALOR EM R$" à direita na mesma linha
      const cols = [];
      for (const l of pg) {
        l.forEach(it => {
          if (junto(it.s) !== 'data') return;
          const val = l.filter(o => o.x > it.x && /^valoremr\$$/.test(junto(o.s))).sort((a, b) => a.x - b.x)[0];
          if (!val) return;
          if (!cols.some(c => Math.abs(c.ini - it.x) < 15)) cols.push({ ini: it.x - 8, fim: val.x + (val.w || 40) + 22 });
        });
      }
      if (!cols.length) continue;
      achouCabecalho = true;
      cols.sort((a, b) => a.ini - b.ini);
      cols.forEach((c, k) => { if (cols[k + 1]) c.fim = Math.min(c.fim, cols[k + 1].ini - 2); });
      for (const c of cols) {
        let ult = null;
        for (const l of pg) {
          const seg = l.filter(it => it.x >= c.ini && it.x < c.fim).sort((a, b) => a.x - b.x);
          if (!seg.length) continue;
          const j = junto(seg.map(i => i.s).join(''));
          // seções
          if (/pagamentosefetuados/.test(j)) { secao = 'pagamentos'; ult = null; continue; }
          if (/compraspar?celadas.*proximas|proximasfaturas|demaisfaturas/.test(j)) { secao = 'futuras'; ult = null; continue; }
          if (/^lancamentos:?(compras|produtos)/.test(j)) { secao = 'compras'; esperaNome = /compras/.test(j); ult = null; continue; }
          if (/limitesdecredito|encargoscobrados|novotetodejuros/.test(j)) { secao = 'fim'; ult = null; continue; }
          const tm = j.match(/totaldoslancamentosatuais(-?[\d.]+,\d{2})$/);
          if (tm) { totalPdf = parseNum(tm[1]); continue; }
          if (j.startsWith('data') && /valor/.test(j)) continue;
          const d0 = junto(seg[0].s), vN = junto(seg[seg.length - 1].s);
          const temData = /^\d{1,2}\/\d{1,2}$/.test(d0), temValor = /^-?[\d.]+,\d{2}$/.test(vN);
          if (temData && temValor && seg.length >= 3) {
            esperaNome = false;
            if (secao !== 'compras') { ult = null; continue; }
            const descricao = seg.slice(1, -1).map(i => i.s).join(' ').replace(/\s+/g, ' ').trim();
            const data = normDate(d0, venc), valor = parseNum(vN);
            if (!data || !isFinite(valor) || valor === 0 || IGNORAR.test(descricao)) { ult = null; continue; }
            ult = { data, descricao, valor, parcela: parcelaDe(descricao), titular, categoriaBanco: '' };
            itens.push(ult);
            continue;
          }
          // linha sem data: nome do titular, categoria do banco ou detalhe da compra anterior
          const txt = seg.map(i => i.s).join(' ');
          if (esperaNome && !/\d/.test(txt) && /^[A-ZÀ-Ú\s]{5,60}$/.test(txt.trim())) { titular = txt.replace(/\s+/g, ' ').trim(); esperaNome = false; continue; }
          if (ult && !ult.categoriaBanco && !/^principal|juros|\(/.test(j) && !/\d/.test(j)) ult.categoriaBanco = j;
          ult = null;
        }
      }
    }
    if (!achouCabecalho) return null;
    return { itens, totalPdf, vencimento };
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
  // itens: linhas da fatura; cands: lançamentos do mesmo cartão; outros: qualquer saída no período
  // (para achar o mesmo gasto lançado no Pix, débito ou em outro cartão — evita duplicar)
  function matchFatura(itens, cands, outros) {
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
    // mesmo valor no mesmo dia em qualquer outra forma/cartão → possível duplicado
    for (const r of res) {
      if (r.c) continue;
      const datas = [r.it.data, r.it.dataCompra].filter(Boolean);
      const d = (outros || []).find(o => o.tipo === 'saida' && !used.has(o.id) && Math.abs(Number(o.valor) - r.it.valor) <= 0.015 && datas.includes(o.data));
      if (d) { used.add(d.id); r.dup = d; }
    }
    const ds = compras.map(i => i.data).sort();
    const lo = ds[0], hi = ds[ds.length - 1];
    const sobra = lo ? cands.filter(c => !used.has(c.id) && !c.conferido && dayDiff(c.data, lo) >= -3 && dayDiff(hi, c.data) >= -3) : [];
    return { res, sobra, estornos };
  }


  // ---------- SALDO EM CONTA E INVESTIMENTOS ----------
  // lancs: lançamentos que mexem na conta (entradas; saídas no débito/Pix/dinheiro)
  // movs: tabela contas_mov. Devolve a linha do tempo com o saldo depois de cada evento.
  function linhaDoTempo(lancs, movs) {
    const ev = [];
    for (const l of lancs) {
      if (l.tipo === 'saida' && l.forma === 'credito') continue;
      ev.push({ data: l.data, ts: l.criado_em || '', conta: 'corrente', delta: l.tipo === 'entrada' ? +l.valor : -l.valor, desc: l.descricao, origem: 'lanc', ref: l });
    }
    for (const m of movs) {
      const v = Number(m.valor) || 0, base = { data: m.data, ts: m.criado_em || '', origem: 'mov', ref: m };
      if (m.tipo === 'ajuste') ev.push({ ...base, conta: m.conta, set: v, desc: 'Ajuste de saldo' });
      else if (m.tipo === 'pagamento_fatura') ev.push({ ...base, conta: 'corrente', delta: -v, desc: 'Pagamento de fatura' + (m.cartao ? ' — ' + m.cartao : '') });
      else if (m.tipo === 'aporte') { ev.push({ ...base, conta: 'investimento', delta: +v, desc: 'Aporte' + (m.descricao ? ' — ' + m.descricao : '') }); if (m.da_conta !== false) ev.push({ ...base, conta: 'corrente', delta: -v, desc: 'Aporte em investimento' + (m.descricao ? ' — ' + m.descricao : '') }); }
      else if (m.tipo === 'resgate') { ev.push({ ...base, conta: 'investimento', delta: -v, desc: 'Resgate' + (m.descricao ? ' — ' + m.descricao : '') }); if (m.da_conta !== false) ev.push({ ...base, conta: 'corrente', delta: +v, desc: 'Resgate de investimento' + (m.descricao ? ' — ' + m.descricao : '') }); }
    }
    ev.sort((a, b) => a.data.localeCompare(b.data) || String(a.ts).localeCompare(String(b.ts)));
    const saldo = { corrente: 0, investimento: 0 };
    for (const e of ev) {
      const antes = saldo[e.conta];
      if (e.set != null) { saldo[e.conta] = e.set; e.delta = Math.round((e.set - antes) * 100) / 100; }
      else saldo[e.conta] = Math.round((antes + e.delta) * 100) / 100;
      e.saldo = saldo[e.conta];
    }
    return ev;
  }
  // saldo de uma conta ao final do dia `ate` (YYYY-MM-DD)
  function saldoEm(ev, conta, ate) {
    let s = 0, ultimoAjuste = null;
    for (const e of ev) { if (e.conta !== conta || e.data > ate) continue; s = e.saldo; if (e.set != null) ultimoAjuste = e; }
    return { saldo: s, ultimoAjuste };
  }


  // ---------- FECHAMENTO DA FATURA ----------
  const ultimoDia = (y, m) => new Date(y, m, 0).getDate();
  const ymAdd = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
  // mês da fatura (o mês em que ela FECHA) de uma compra; sem fechamento configurado = mês da compra
  function faturaDe(data, fecha) {
    if (!fecha) return data.slice(0, 7);
    const [y, m, d] = data.split('-').map(Number);
    return d <= Math.min(fecha, ultimoDia(y, m)) ? data.slice(0, 7) : ymAdd(data.slice(0, 7), 1);
  }
  // período de compras de uma fatura: do dia seguinte ao fechamento anterior até o fechamento
  function cicloFatura(fatYM, fecha) {
    const [y, m] = fatYM.split('-').map(Number);
    if (!fecha) return { ini: fatYM + '-01', fim: fatYM + '-' + pad(ultimoDia(y, m)) };
    const p = ymAdd(fatYM, -1), [py, pm] = p.split('-').map(Number);
    const antes = new Date(py, pm - 1, Math.min(fecha, ultimoDia(py, pm)) + 1);
    return { ini: `${antes.getFullYear()}-${pad(antes.getMonth() + 1)}-${pad(antes.getDate())}`, fim: `${fatYM}-${pad(Math.min(fecha, ultimoDia(y, m)))}` };
  }
  // data de vencimento: no mesmo mês se o dia de vencimento vem depois do fechamento; senão no mês seguinte
  function vencimentoFatura(fatYM, fecha, vence) {
    if (!vence) return null;
    const ym = fecha && vence <= fecha ? ymAdd(fatYM, 1) : fatYM, [y, m] = ym.split('-').map(Number);
    return `${ym}-${pad(Math.min(vence, ultimoDia(y, m)))}`;
  }

  // ---------- SINALEIRO DOS CARTÕES ----------
  // renda média líquida = média dos últimos 3 holerites "Mensal" de cada pessoa (até a competência do mês)
  // ciclo(cartao) opcional: {ini, fim} do período da fatura do mês, para projetar no ritmo de cada cartão
  function calcSinal(rows, hols, pessoas, mes, hoje, lim, ciclo) {
    const baixo = Number(lim?.baixo) || 20, excesso = Number(lim?.excesso) || 35;
    const minComp = (() => { const [y, m] = mes.split('-').map(Number); const d = new Date(y, m - 1 - 6, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); })();
    const rendaDe = id => {
      let hs = hols.filter(h => h.pessoa === id && h.competencia <= mes && h.competencia >= minComp);
      const mensais = hs.filter(h => (h.tipo || 'Mensal') === 'Mensal');
      if (mensais.length) hs = mensais;
      const porComp = {}; hs.forEach(h => { porComp[h.competencia] = (porComp[h.competencia] || 0) + Number(h.liquido || 0); });
      const comps = Object.keys(porComp).sort().reverse().slice(0, 3);
      return { renda: comps.length ? comps.reduce((s, c) => s + porComp[c], 0) / comps.length : 0, comps };
    };
    const estado = pct => pct == null ? null : pct <= baixo ? 'baixo' : pct <= excesso ? 'controlado' : 'excesso';
    const cred = rows.filter(r => r.tipo === 'saida' && r.forma === 'credito');
    const atual = mes === hoje.slice(0, 7);
    const [y, m] = mes.split('-').map(Number), diasMes = new Date(y, m, 0).getDate(), dia = Number(hoje.slice(8, 10));
    let projetou = false;
    const projUm = (rs, ini, fim) => {
      const total = rs.reduce((s, r) => s + Number(r.valor), 0);
      if (hoje < ini || hoje > fim) return total;             // fatura ainda não começou ou já fechou
      const passados = dayDiff(hoje, ini) + 1, dias = dayDiff(fim, ini) + 1;
      if (passados < 7) return total;                          // começo do ciclo: projeção não é confiável
      projetou = true;
      const ate = rs.filter(r => r.data <= hoje && !r.parcela).reduce((s, r) => s + Number(r.valor), 0);
      return Math.round((ate / passados * dias + (total - ate)) * 100) / 100;
    };
    const projetar = rs => {
      if (ciclo) {
        const g = {}; rs.forEach(r => { (g[r.cartao || ''] = g[r.cartao || ''] || []).push(r); });
        return Math.round(Object.entries(g).reduce((s, [c, list]) => { const ci = ciclo(c); return s + projUm(list, ci.ini, ci.fim); }, 0) * 100) / 100;
      }
      return projUm(rs, mes + '-01', mes + '-' + pad(diasMes));
    };
    const um = (rs, renda) => { const gasto = rs.reduce((s, r) => s + Number(r.valor), 0), proj = projetar(rs);
      const pct = renda > 0 ? gasto / renda * 100 : null, pctProj = renda > 0 ? proj / renda * 100 : null;
      return { gasto, proj, pct, pctProj, estado: estado(atual ? pctProj : pct) }; };
    const total0 = um(cred, 0); // força o cálculo da projeção antes de ler "projetou"
    const porPessoa = pessoas.map(p => { const r = rendaDe(p.id); return { id: p.id, nome: p.nome, renda: r.renda, comps: r.comps, ...um(cred.filter(x => x.quem === p.id), r.renda) }; });
    const renda = porPessoa.reduce((s, p) => s + p.renda, 0);
    return { atual: atual || projetou, projetando: projetou, baixo, excesso, renda, semRenda: renda <= 0, ...um(cred, renda), porPessoa };
  }

  const api = { parseFaturaPdf, faturaDe, cicloFatura, vencimentoFatura, linhaDoTempo, saldoEm, calcSinal, parseNum, parseHolerite, parseHoleriteDetalhado, grupoHolerite, parseTabela, ajustarParcelas, categoriaSugerida, parseFatura, parseCSV, parseOFX, parseFaturaTexto, matchFatura, normDate, parcelaDe, dayDiff };
  if (typeof module !== 'undefined') module.exports = api; else root.Parsers = api;
})(this);
