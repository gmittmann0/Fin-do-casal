(() => {
'use strict';
const C = window.APP_CONFIG, X = window.Parsers;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const addMonths = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const shiftDate = (s, k) => { const [y, m, d] = s.split('-').map(Number); const last = new Date(y, m + k, 0).getDate(); return iso(new Date(y, m - 1 + k, Math.min(d, last))); };
const addDays = (s, k) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + k); return iso(d); };
const br = s => s.split('-').reverse().join('/');
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const FORMAS = { credito: 'Crédito', debito: 'Débito', pix: 'Pix', dinheiro: 'Dinheiro' };
const DEF = { divisao: 'igual', pct: 50, cartoes: ['Nubank Carol', 'Safra Carol', 'Cartão Gustavo'],
  catS: ['Mercado', 'Aluguel', 'Contas da casa', 'Restaurante', 'Delivery', 'Transporte', 'Saúde', 'Lazer', 'Assinaturas', 'Roupas', 'Presentes', 'Educação', 'Outros'],
  catE: ['Salário', 'Extra', 'Reembolso', 'Rendimentos'] };
const PES = (C && C.pessoas) || [];
const nome = id => id === 'casal' ? 'Casal' : (PES.find(p => p.id === id)?.nome || id || '—');

let sb = null, me = null, cfg = { ...DEF }, mes = today().slice(0, 7), rows = [], fixas = [], started = false;
let tipo = 'saida', forma = ls.get('forma', 'credito'), cat = '', resp = null, editId = null, editRow = null;

/* ---------- utilidades de tela ---------- */
const status = t => { $('status').textContent = t || ''; };
let tt;
function toast(msg, undo) {
  $('toastMsg').textContent = msg; const b = $('toastBtn'); b.hidden = !undo;
  b.onclick = () => { $('toast').style.display = 'none'; undo && undo(); };
  $('toast').style.display = 'flex'; clearTimeout(tt); tt = setTimeout(() => $('toast').style.display = 'none', 5500);
}
const opts = (arr, sel, first) => (first ? `<option value="">${esc(first)}</option>` : '') + arr.map(v => { const [val, lab] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(val)}"${val === sel ? ' selected' : ''}>${esc(lab)}</option>`; }).join('');
const pessoasOpts = sel => opts(PES.map(p => [p.id, p.nome]), sel);
const respOpts = sel => opts([...PES.map(p => [p.id, p.nome]), ['casal', 'Casal']], sel);
const monthRange = ym => [ym + '-01', addMonths(ym, 1) + '-01'];
const fail = (e, what) => { console.error(e); toast(`Não deu para ${what}: ${e?.message || e}`); };

/* ---------- login ---------- */
function showLogin(msg) {
  $('app').hidden = true; $('login').hidden = false; $('loginMsg').textContent = msg || ''; $('code').value = '';
  setTimeout(() => $('code').focus(), 50);
}
$('loginF').onsubmit = async e => {
  e.preventDefault();
  const code = $('code').value.trim(); const btn = $('loginBtn'); btn.disabled = true; $('loginMsg').textContent = '';
  try {
    for (const p of PES) {
      const { data, error } = await sb.auth.signInWithPassword({ email: p.email, password: code });
      if (!error && data.user) { await setUser(data.user); return; }
    }
    $('loginMsg').textContent = 'Código não reconhecido.';
  } catch (er) { $('loginMsg').textContent = 'Sem conexão com o banco. Tente de novo.'; }
  finally { btn.disabled = false; }
};
$('logout').onclick = async () => { await sb.auth.signOut(); me = null; showLogin(); };

async function setUser(user) {
  me = PES.find(p => p.email.toLowerCase() === String(user.email || '').toLowerCase());
  if (!me) { await sb.auth.signOut(); return showLogin('Esse usuário não está no config.js.'); }
  resp = me.id;
  $('login').hidden = true; $('app').hidden = false; $('whoName').textContent = 'Olá, ' + me.nome;
  route(); renderForm(); render();
  await Promise.all([loadCfg(), loadFixas(), loadMonth()]);
  if (!started) { started = true; subscribe(); }
}

/* ---------- dados ---------- */
async function loadCfg() {
  const { data, error } = await sb.from('config').select('valor').eq('chave', 'geral').maybeSingle();
  if (error) return status('Erro ao ler ajustes: ' + error.message);
  cfg = { ...DEF, ...(data?.valor || {}) }; renderCfg(); renderForm(); render();
}
async function loadFixas() {
  const { data, error } = await sb.from('fixas').select('*').order('dia');
  if (error) return status('Erro ao ler contas fixas: ' + error.message);
  fixas = data || []; renderFixas(); render();
}
let loading = 0;
async function loadMonth() {
  const my = ++loading, [a, b] = monthRange(mes);
  const { data, error } = await sb.from('lancamentos').select('*').gte('data', a).lt('data', b).order('data', { ascending: false }).order('criado_em', { ascending: false });
  if (my !== loading) return;
  if (error) return status('Erro ao ler lançamentos: ' + error.message);
  status(''); rows = (data || []).map(r => ({ ...r, valor: Number(r.valor) })); render();
}
let deb;
function subscribe() {
  sb.channel('lancamentos').on('postgres_changes', { event: '*', schema: 'public', table: 'lancamentos' }, () => { clearTimeout(deb); deb = setTimeout(loadMonth, 400); }).subscribe();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me) loadMonth(); });
}

/* ---------- formulário de lançamento ---------- */
function renderForm() {
  if (!me) return;
  const cats = tipo === 'saida' ? cfg.catS : cfg.catE;
  if (!cats.includes(cat)) cat = cats[0] || '';
  $('fCat').innerHTML = cats.map(c => `<button type="button" class="${c === cat ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
  $('fResp').innerHTML = [...PES.map(p => [p.id, p.id === me.id ? p.nome + ' (eu)' : p.nome]), ['casal', 'Casal']].map(([id, lab]) => `<button type="button" data-r="${esc(id)}" class="${id === resp ? 'on' : ''}">${esc(lab)}</button>`).join('');
  $('respLab').textContent = tipo === 'saida' ? 'De quem é esse gasto' : 'De quem é essa entrada';
  [...$('fTipo').children].forEach(b => b.classList.toggle('on', b.dataset.t === tipo));
  [...$('fForma').children].forEach(b => b.classList.toggle('on', b.dataset.f === forma));
  $('pagRow').hidden = tipo !== 'saida'; $('cardRow').hidden = forma !== 'credito';
  $('fPagou').closest('label').hidden = tipo !== 'saida';
  const cs = $('fCartao').value || ls.get('cartao', cfg.cartoes[0]); $('fCartao').innerHTML = opts(cfg.cartoes, cs);
  if (!$('fParc').options.length) $('fParc').innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i ? (i + 1) + 'x parcelado' : 'À vista'}</option>`).join('');
  $('fParc').disabled = !!editId;
  $('fPagou').innerHTML = pessoasOpts($('fPagou').value || me.id);
  if (!$('fData').value) $('fData').value = today();
  $('fSave').textContent = editId ? 'Salvar alteração' : (tipo === 'saida' ? 'Lançar saída' : 'Lançar entrada');
  $('fCancel').hidden = !editId;
}
$('fTipo').onclick = e => { const b = e.target.closest('button'); if (b) { tipo = b.dataset.t; renderForm(); } };
$('fForma').onclick = e => { const b = e.target.closest('button'); if (b) { forma = b.dataset.f; ls.set('forma', forma); renderForm(); } };
$('fCat').onclick = e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.c; renderForm(); } };
$('fResp').onclick = e => { const b = e.target.closest('button'); if (b) { resp = b.dataset.r; renderForm(); } };
$('fCartao').onchange = () => ls.set('cartao', $('fCartao').value);
$('fCancel').onclick = () => resetForm();
function resetForm() {
  editId = null; editRow = null; $('fValor').value = ''; $('fDesc').value = ''; $('fParc').value = '1'; $('fData').value = today();
  $('fPagou').value = me.id; resp = me.id; renderForm();
}
$('f').onsubmit = async e => {
  e.preventDefault();
  const valor = X.parseNum($('fValor').value);
  if (!(valor > 0)) { $('fValor').focus(); return toast('Digite um valor válido.'); }
  const data = $('fData').value || today(), desc = $('fDesc').value.trim() || cat;
  const isS = tipo === 'saida';
  const base = { tipo, categoria: cat, responsavel: resp, descricao: desc,
    pagou: isS ? $('fPagou').value : (resp === 'casal' ? me.id : resp),
    forma: isS ? forma : null, cartao: isS && forma === 'credito' ? $('fCartao').value : null };
  const btn = $('fSave'); btn.disabled = true;
  try {
    if (editId) {
      const { error } = await sb.from('lancamentos').update({ ...base, valor, data }).eq('id', editId);
      if (error) throw error; toast('Alterado.');
    } else {
      const n = isS && forma === 'credito' ? Number($('fParc').value) || 1 : 1;
      const cents = Math.round(valor * 100), part = Math.floor(cents / n), grupo = n > 1 ? crypto.randomUUID() : null;
      const batch = Array.from({ length: n }, (_, k) => ({ ...base,
        valor: (k === n - 1 ? cents - part * (n - 1) : part) / 100, data: shiftDate(data, k),
        descricao: n > 1 ? `${desc} (${k + 1}/${n})` : desc, parcela: n > 1 ? `${k + 1}/${n}` : null, grupo, origem: 'manual' }));
      const { error } = await sb.from('lancamentos').insert(batch);
      if (error) throw error;
      toast(n > 1 ? `${brl(valor)} em ${n}x lançado.` : `${brl(valor)} lançado.`);
    }
    resetForm(); loadMonth();
  } catch (er) { fail(er, 'salvar'); } finally { btn.disabled = false; }
};

/* ---------- listas ---------- */
function meta(r) {
  const pg = r.tipo === 'saida' ? (r.forma === 'credito' ? 'Crédito ' + (r.cartao || '') : FORMAS[r.forma] || '') : '';
  const quem = r.responsavel === 'casal' ? 'Casal' : nome(r.responsavel);
  const pagou = r.tipo === 'saida' && r.pagou !== r.responsavel ? 'pagou ' + nome(r.pagou) : '';
  return [r.categoria, quem, pagou, pg].filter(Boolean).join(' · ');
}
const li = r => `<li><div class="d" data-e="${esc(r.id)}"><b>${r.conferido ? '<span class="ok">✓</span> ' : ''}${esc(r.descricao)}</b><small>${esc(meta(r))}</small></div><span class="v${r.tipo === 'entrada' ? ' ok' : ''}">${r.tipo === 'entrada' ? '+' : '−'} ${esc(brl(r.valor))}</span><button class="x" data-x="${esc(r.id)}" aria-label="Apagar">×</button></li>`;
async function onListClick(e) {
  const x = e.target.closest('[data-x]'), ed = e.target.closest('[data-e]');
  if (x) {
    const r = rows.find(o => o.id === x.dataset.x); if (!r) return;
    const { error } = await sb.from('lancamentos').delete().eq('id', r.id);
    if (error) return fail(error, 'apagar');
    rows = rows.filter(o => o.id !== r.id); render();
    toast('Apagado.', async () => { const { error: e2 } = await sb.from('lancamentos').insert(r); if (e2) fail(e2, 'desfazer'); else loadMonth(); });
  } else if (ed) {
    const r = rows.find(o => o.id === ed.dataset.e); if (!r) return;
    editId = r.id; editRow = r; tipo = r.tipo; cat = r.categoria; resp = r.responsavel; if (r.forma) forma = r.forma;
    $('fValor').value = String(r.valor).replace('.', ','); $('fDesc').value = r.descricao; $('fData').value = r.data;
    renderForm(); $('fPagou').value = r.pagou; if (r.cartao) $('fCartao').value = r.cartao;
    location.hash = 'lancar'; window.scrollTo({ top: 0 });
  }
}
$('recent').onclick = onListClick; $('list').onclick = onListClick;

/* ---------- render geral ---------- */
function bars(el, entries) {
  const max = Math.max(1, ...entries.map(e => e[1]));
  el.innerHTML = entries.length ? entries.map(([k, v]) => `<div><span>${esc(k)}</span><span>${esc(brl(v))}</span><em><i style="width:${(v / max * 100).toFixed(1)}%"></i></em></div>`).join('') : '<p class="muted">Nada ainda.</p>';
}
const group = (arr, fn) => { const m = {}; arr.forEach(d => { const k = fn(d); m[k] = (m[k] || 0) + d.valor; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };

function render() {
  if (!me) return;
  const [y, m] = mes.split('-').map(Number);
  const mesNome = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
  const ml = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); $('mlabel').textContent = ml.charAt(0).toUpperCase() + ml.slice(1);
  const ent = rows.filter(r => r.tipo === 'entrada'), sai = rows.filter(r => r.tipo === 'saida');
  const tin = ent.reduce((s, r) => s + r.valor, 0), tout = sai.reduce((s, r) => s + r.valor, 0), saldo = tin - tout;
  const cc = X.calcCasal(rows, PES, cfg), mine = cc.pessoas[me.id];
  $('saldo').textContent = brl(Math.abs(saldo)); $('saldo').classList.toggle('neg', saldo < 0);
  $('heroLab').textContent = saldo < 0 ? 'Falta no mês — a conta do casal não fecha' : 'Sobra do casal no mês';
  $('tIn').textContent = brl(tin); $('tOut').textContent = brl(tout);
  $('tMeLab').textContent = 'Seu gasto (' + me.nome + ')'; $('tMe').textContent = brl(mine?.gasto);
  const pct = tin ? tout / tin * 100 : (tout ? 100 : 0);
  $('barFill').style.width = Math.min(100, pct) + '%'; $('bar').classList.toggle('over', pct > 100);

  const recent = [...rows].sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em))).slice(0, 6);
  $('recent').innerHTML = recent.length ? recent.map(li).join('') : `<p class="muted">Nada lançado em ${esc(mesNome)} ainda. Comece pelo primeiro gasto do dia.</p>`;

  // Mês
  const fr = $('flResp').value, ff = $('flForma').value;
  $('flResp').innerHTML = opts([...PES.map(p => [p.id, 'De ' + p.nome]), ['casal', 'Do casal']], fr, 'Todos');
  $('flForma').innerHTML = opts([['entrada', 'Só entradas'], ...Object.entries(FORMAS), ...cfg.cartoes.map(c => ['c:' + c, 'Crédito ' + c])], ff, 'Todas as formas');
  const vis = rows.filter(r => (!fr || r.responsavel === fr) && (!ff || (ff === 'entrada' ? r.tipo === 'entrada' : ff.startsWith('c:') ? r.cartao === ff.slice(2) : r.forma === ff)))
    .sort((a, b) => b.data.localeCompare(a.data) || String(b.criado_em).localeCompare(String(a.criado_em)));
  let html = '', last = '';
  vis.forEach(r => {
    if (r.data !== last) { if (last) html += '</ul>'; last = r.data; const [yy, mm, dd] = r.data.split('-').map(Number); html += `<div class="day">${esc(new Date(yy, mm - 1, dd).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }))}</div><ul class="lst">`; }
    html += li(r);
  });
  $('list').innerHTML = vis.length ? html + '</ul>' : '<p class="muted">Nada com esse filtro.</p>';
  bars($('bCat'), group(sai, r => r.categoria || 'Outros'));
  bars($('bForma'), group(sai, r => r.forma === 'credito' ? 'Crédito ' + (r.cartao || '') : FORMAS[r.forma] || 'Outro'));

  // Contas fixas pendentes
  const pend = fixas.filter(f => f.ativa && !rows.some(r => r.fixa_id === f.id));
  $('fixasBox').innerHTML = pend.length ? `<div class="fixasbox"><span><b>${pend.length} conta${pend.length > 1 ? 's' : ''} fixa${pend.length > 1 ? 's' : ''}</b> ainda não lançada${pend.length > 1 ? 's' : ''} em ${esc(mesNome)} — ${esc(brl(pend.reduce((s, f) => s + Number(f.valor), 0)))}</span><button class="ghost" id="lancFixas">Lançar agora</button></div>` : '';
  const lf = $('lancFixas'); if (lf) lf.onclick = () => lancarFixas(pend, lf);

  renderCasal(cc);
}

/* ---------- Casal ---------- */
function renderCasal(cc) {
  const [a, b] = PES, A = cc.pessoas[a.id], B = cc.pessoas[b.id];
  if (cc.acerto) { $('acertoTit').textContent = `${nome(cc.acerto.deve)} deve ${brl(cc.acerto.valor)} para ${nome(cc.acerto.recebe)}`; }
  else $('acertoTit').textContent = 'Vocês estão quites este mês';
  $('acertoSub').textContent = 'Compara quanto cada um pagou com quanto era de cada um (gastos individuais + parte dos gastos do casal).';
  const row = (lab, f, tot, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${lab}</td><td>${esc(brl(f(A)))}</td><td>${esc(brl(f(B)))}</td><td>${esc(brl(tot))}</td></tr>`;
  $('pessoasTbl').innerHTML = `<thead><tr><th></th><th>${esc(a.nome)}</th><th>${esc(b.nome)}</th><th>Total</th></tr></thead><tbody>
    ${row('Entradas', p => p.renda, A.renda + B.renda)}
    ${row('Gastos individuais', p => p.individual, A.individual + B.individual)}
    ${row(`Parte do casal (${Math.round(A.share * 100)}% / ${Math.round(B.share * 100)}%)`, p => p.parteCasal, cc.casal)}
    ${row('Total gasto', p => p.gasto, A.gasto + B.gasto, 'tot')}
    ${row('Sobra', p => p.sobra, A.sobra + B.sobra)}
    ${row('Pagou de fato', p => p.pagou, A.pagou + B.pagou)}</tbody>`;
  const modo = { igual: 'meio a meio', proporcional: 'proporcional à renda do mês', personalizado: `${cfg.pct}% ${a.nome} / ${100 - cfg.pct}% ${b.nome}` }[cfg.divisao] || 'meio a meio';
  $('divInfo').textContent = 'Gastos do casal divididos ' + modo + (cc.proporcionalSemRenda ? ' — sem entradas lançadas ainda, dividindo meio a meio.' : '.') + ' Mude em Ajustes.';
  bars($('bCasal'), group(rows.filter(r => r.tipo === 'saida' && r.responsavel === 'casal'), r => r.categoria || 'Outros'));
}

/* ---------- Contas fixas ---------- */
async function lancarFixas(pend, btn) {
  btn.disabled = true;
  const batch = pend.map(f => { const [y, m] = mes.split('-').map(Number); const d = Math.min(f.dia, new Date(y, m, 0).getDate());
    return { tipo: 'saida', valor: Number(f.valor), data: `${mes}-${pad(d)}`, descricao: f.descricao, categoria: f.categoria, responsavel: f.responsavel, pagou: f.pagou, forma: f.forma, cartao: f.forma === 'credito' ? f.cartao : null, fixa_id: f.id, origem: 'fixa' }; });
  const { error } = await sb.from('lancamentos').insert(batch);
  if (error) { btn.disabled = false; return fail(error, 'lançar as fixas'); }
  toast(batch.length + ' contas fixas lançadas. Ajuste valores que variam (ex.: luz) tocando nelas.'); loadMonth();
}
function renderFixas() {
  $('fixasList').innerHTML = fixas.length ? fixas.map(f => `<li><div class="d"><b>${esc(f.descricao)}</b><small>${esc(['dia ' + f.dia, nome(f.responsavel), 'paga ' + nome(f.pagou), f.forma === 'credito' ? 'Crédito ' + (f.cartao || '') : FORMAS[f.forma]].join(' · '))}</small></div><span class="v">${esc(brl(f.valor))}</span><button class="x" data-fx="${esc(f.id)}" aria-label="Remover">×</button></li>`).join('') : '<p class="muted">Nenhuma conta fixa ainda.</p>';
}
$('fixasList').onclick = async e => {
  const b = e.target.closest('[data-fx]'); if (!b) return;
  const f = fixas.find(o => o.id === b.dataset.fx); const { error } = await sb.from('fixas').delete().eq('id', f.id);
  if (error) return fail(error, 'remover');
  loadFixas(); toast('Conta fixa removida.', async () => { await sb.from('fixas').insert(f); loadFixas(); });
};
$('fxForma').onchange = () => { $('fxCartao').hidden = $('fxForma').value !== 'credito'; };
$('fixaF').onsubmit = async e => {
  e.preventDefault();
  const valor = X.parseNum($('fxValor').value), dia = Number($('fxDia').value);
  if (!(valor > 0) || !(dia >= 1 && dia <= 31)) return toast('Confira valor e dia.');
  const { error } = await sb.from('fixas').insert({ descricao: $('fxDesc').value.trim(), valor, dia, categoria: $('fxCat').value, responsavel: $('fxResp').value, pagou: $('fxPagou').value, forma: $('fxForma').value, cartao: $('fxForma').value === 'credito' ? $('fxCartao').value : null });
  if (error) return fail(error, 'salvar a conta fixa');
  $('fixaF').reset(); renderCfg(); loadFixas(); toast('Conta fixa adicionada.');
};

/* ---------- Ajustes ---------- */
const list = s => s.split(',').map(x => x.trim()).filter(Boolean);
function renderCfg() {
  if (!me) return;
  $('cDiv').value = cfg.divisao; $('cPct').value = cfg.pct; $('cPctNome').textContent = PES[0]?.nome || '';
  $('cPctRow').hidden = cfg.divisao !== 'personalizado';
  $('cCartoes').value = cfg.cartoes.join(', '); $('cCatS').value = cfg.catS.join(', '); $('cCatE').value = cfg.catE.join(', ');
  $('fxCat').innerHTML = opts(cfg.catS, $('fxCat').value || 'Aluguel'); $('fxResp').innerHTML = respOpts($('fxResp').value || 'casal');
  $('fxPagou').innerHTML = pessoasOpts($('fxPagou').value || me.id); $('fxCartao').innerHTML = opts(cfg.cartoes, $('fxCartao').value);
  const fc = $('fatCartao').value; $('fatCartao').innerHTML = opts(cfg.cartoes, fc);
  if (!$('fatVenc').value) $('fatVenc').value = mes;
}
$('cDiv').onchange = () => { $('cPctRow').hidden = $('cDiv').value !== 'personalizado'; };
$('cfgF').onsubmit = async e => {
  e.preventDefault();
  const n = { divisao: $('cDiv').value, pct: Number($('cPct').value) || 50, cartoes: list($('cCartoes').value), catS: list($('cCatS').value), catE: list($('cCatE').value) };
  if (!n.cartoes.length || !n.catS.length || !n.catE.length) return toast('Preencha cartões e categorias.');
  const { error } = await sb.from('config').upsert({ chave: 'geral', valor: n });
  if (error) return fail(error, 'salvar os ajustes');
  cfg = { ...DEF, ...n }; renderCfg(); renderForm(); render(); toast('Ajustes salvos para os dois.');
};

/* ---------- PDF ---------- */
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
async function pdfText(file, pass) {
  if (!window.pdfjsLib) throw new Error('o leitor de PDF não carregou');
  let pdf;
  try { pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), password: pass || undefined }).promise; }
  catch (e) { if (e && e.name === 'PasswordException') throw new Error(pass ? 'senha do PDF incorreta' : 'este PDF tem senha — preencha o campo de senha e envie de novo'); throw e; }
  const out = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const items = (await (await pdf.getPage(p)).getTextContent()).items.filter(i => i.str && i.str.trim())
      .map(i => ({ x: i.transform[4], y: i.transform[5], s: i.str })).sort((a, b) => b.y - a.y || a.x - b.x);
    let line = [], ly = null;
    const flush = () => { if (line.length) out.push(line.sort((a, b) => a.x - b.x).map(i => i.s).join(' ').replace(/\s+/g, ' ')); line = []; };
    for (const it of items) { if (ly === null || Math.abs(it.y - ly) > 3) { flush(); ly = it.y; } line.push(it); }
    flush();
  }
  return out.join('\n');
}

/* ---------- Holerite ---------- */
$('hFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const out = $('hOut'); out.innerHTML = '<p class="card">Lendo o holerite…</p>';
  let h = { liquido: null, bruto: null, descontos: null, competencia: null, candidatos: [], empresa: null }, aviso = '';
  try { const t = await pdfText(file, $('hPass').value); if (t.replace(/\s/g, '').length < 40) aviso = 'Este PDF parece ser uma imagem escaneada; digite o líquido abaixo.'; else h = X.parseHolerite(t); }
  catch (er) { out.innerHTML = `<p class="card neg">Não consegui abrir: ${esc(er.message || er)}</p>`; return; }
  if (!aviso && h.liquido == null) aviso = 'Não achei o "líquido" com certeza. Toque no valor certo abaixo ou digite.';
  out.innerHTML = `<div class="card stackf"><h3 style="margin:0">${esc(h.empresa || 'Holerite')}</h3>
    ${aviso ? `<p class="status">${esc(aviso)}</p>` : ''}
    <div class="kv"><div><span>Bruto</span><b>${esc(h.bruto != null ? brl(h.bruto) : '—')}</b></div><div><span>Descontos</span><b>${esc(h.descontos != null ? brl(h.descontos) : '—')}</b></div><div><span>Líquido</span><b>${esc(h.liquido != null ? brl(h.liquido) : '—')}</b></div></div>
    <label class="sm">Valor a lançar<input id="hVal" inputmode="decimal" value="${esc(h.liquido != null ? String(h.liquido).replace('.', ',') : '')}"></label>
    ${h.candidatos.length ? `<div class="pick" id="hPick">${h.candidatos.map(v => `<button type="button" data-v="${v}">${esc(brl(v))}</button>`).join('')}</div>` : ''}
    <div class="g2"><label class="sm">De quem<select id="hQuem">${pessoasOpts(me.id)}</select></label><label class="sm">Mês<input type="month" id="hMes" value="${esc(h.competencia || mes)}"></label></div>
    <button class="primary" id="hGo">Lançar como entrada</button></div>`;
  const pk = $('hPick'); if (pk) pk.onclick = ev => { const b = ev.target.closest('button'); if (b) $('hVal').value = String(b.dataset.v).replace('.', ','); };
  $('hGo').onclick = async () => {
    const v = X.parseNum($('hVal').value); if (!(v > 0)) return toast('Valor inválido.');
    const mm = $('hMes').value || mes, q = $('hQuem').value;
    const { error } = await sb.from('lancamentos').insert({ tipo: 'entrada', valor: v, data: mm + '-05', descricao: 'Salário' + (h.empresa ? ' — ' + h.empresa : ''), categoria: cfg.catE[0] || 'Salário', responsavel: q, pagou: q, conferido: true, origem: 'holerite' });
    if (error) return fail(error, 'lançar');
    toast('Salário lançado.'); out.innerHTML = ''; if (mm !== mes) { mes = mm; } loadMonth(); location.hash = 'casal';
  };
};

/* ---------- Fatura ---------- */
let fat = null;
async function lerFatura(text, nomeArq) {
  const out = $('fatOut'), venc = $('fatVenc').value || mes;
  const itens = X.parseFatura(text, nomeArq, venc);
  if (!itens.length) { out.innerHTML = '<p class="card neg">Não encontrei lançamentos nesse arquivo. Tente o CSV ou OFX do app do banco, ou cole o texto.</p>'; return; }
  fat = { card: $('fatCartao').value, itens: itens.map(i => ({ ...i, ok: true })), res: null };
  renderPrev();
}
$('fatFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  $('fatOut').innerHTML = '<p class="card">Lendo a fatura…</p>';
  try {
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    let text = isPdf ? await pdfText(file, $('fatPass').value) : await file.text();
    if (!isPdf && /�/.test(text)) text = new TextDecoder('iso-8859-1').decode(await file.arrayBuffer());
    await lerFatura(text, file.name);
  } catch (er) { $('fatOut').innerHTML = `<p class="card neg">Não consegui abrir: ${esc(er.message || er)}</p>`; }
};
$('fatPasteGo').onclick = () => lerFatura($('fatPaste').value, 'colado.txt');

function renderPrev() {
  const sel = fat.itens.filter(i => i.ok), tot = sel.reduce((s, i) => s + i.valor, 0);
  $('fatOut').innerHTML = `<div class="card"><h3 style="margin-top:0">${fat.itens.length} linhas encontradas — confira</h3>
    <p class="muted">Desmarque o que não for compra (pagamento, total, juros que você não quer contar).</p>
    <ul class="lst prev">${fat.itens.map((i, k) => `<li><input type="checkbox" data-k="${k}"${i.ok ? ' checked' : ''} aria-label="Incluir"><div class="d"><b>${esc(i.descricao)}</b><small>${esc(br(i.data))}${i.parcela ? ' · parcela ' + esc(i.parcela) : ''}</small></div><span class="v${i.valor < 0 ? ' ok' : ''}">${esc(brl(i.valor))}</span></li>`).join('')}</ul>
    <p><b>Total marcado: ${esc(brl(tot))}</b></p>
    <button class="primary" id="fatGo">Conferir com os lançamentos</button></div>`;
  $('fatOut').querySelectorAll('[data-k]').forEach(c => c.onchange = () => { fat.itens[Number(c.dataset.k)].ok = c.checked; renderPrev(); });
  $('fatGo').onclick = conferir;
}
async function conferir() {
  const itens = fat.itens.filter(i => i.ok); if (!itens.length) return;
  const ds = itens.map(i => i.data).sort();
  const { data, error } = await sb.from('lancamentos').select('*').eq('cartao', fat.card).gte('data', addDays(ds[0], -45)).lte('data', addDays(ds[ds.length - 1], 45));
  if (error) return fail(error, 'buscar os lançamentos');
  fat.res = X.matchFatura(itens, (data || []).map(r => ({ ...r, valor: Number(r.valor) })));
  fat.total = itens.reduce((s, i) => s + i.valor, 0);
  renderFat();
}
function donoCartao(card) { return PES.find(p => card.toLowerCase().includes(p.nome.toLowerCase()))?.id || me.id; }
function renderFat() {
  const { card, res: { res, sobra, estornos }, total } = fat;
  const ok = res.filter(x => x.c), falta = res.filter(x => !x.c), lanc = ok.reduce((s, x) => s + x.c.valor, 0), dif = total - lanc;
  const row = (t, m, v, btn) => `<li><div class="d"><b>${t}</b><small>${esc(m)}</small></div><span class="v">${esc(brl(v))}</span>${btn || '<span></span>'}</li>`;
  $('fatOut').innerHTML = `<div class="card">
    <div class="kv"><div><span>Total da fatura</span><b>${esc(brl(total))}</b></div><div><span>Lançado e batido</span><b>${esc(brl(lanc))}</b></div><div><span>Diferença</span><b class="${Math.abs(dif) > 0.01 ? 'neg' : 'ok'}">${esc(brl(dif))}</b></div></div>
    <h3>Na fatura e ninguém lançou (${falta.length})</h3>
    ${falta.length ? `<ul class="lst">${falta.map((x, i) => row(esc(x.it.descricao), br(x.it.data) + (x.it.parcela ? ' · parcela ' + x.it.parcela : ''), x.it.valor, x.novo ? '<span class="ok">✓</span>' : `<button class="ghost" data-add="${i}">Lançar</button>`)).join('')}</ul>${falta.some(x => !x.novo) ? `<p><button class="ghost" id="addAll">Lançar todos</button></p>` : ''}` : '<p class="muted ok">Tudo da fatura estava lançado.</p>'}
    <h3>Lançado, mas não está na fatura (${sobra.length})</h3>
    ${sobra.length ? `<ul class="lst">${sobra.map(c => row(esc(c.descricao), br(c.data) + ' · ' + nome(c.pagou), c.valor)).join('')}</ul><p class="muted">Pode ser compra que cai na próxima fatura, valor digitado diferente ou cartão errado.</p>` : '<p class="muted">Nenhum.</p>'}
    <h3>Batem (${ok.length})</h3>
    ${ok.length ? `<ul class="lst">${ok.map(x => row('<span class="ok">✓</span> ' + esc(x.c.descricao), 'Na fatura: ' + x.it.descricao, x.it.valor)).join('')}</ul>${ok.some(x => !x.c.conferido) ? `<p><button class="primary" id="markOk">Marcar como conferidos</button></p>` : ''}` : ''}
    ${estornos.length ? `<h3>Estornos e créditos</h3><ul class="lst">${estornos.map(x => row(esc(x.descricao), br(x.data), x.valor)).join('')}</ul>` : ''}
  </div>`;
  const dono = donoCartao(card);
  const addRows = async xs => {
    const batch = xs.map(x => ({ tipo: 'saida', valor: x.it.valor, data: x.it.data, descricao: x.it.descricao, categoria: 'Outros', responsavel: dono, pagou: dono, forma: 'credito', cartao: card, parcela: x.it.parcela || null, conferido: true, origem: 'fatura' }));
    const { error } = await sb.from('lancamentos').insert(batch);
    if (error) return fail(error, 'lançar');
    xs.forEach(x => x.novo = true); renderFat(); loadMonth();
    toast(`${xs.length} lançado(s) como "Outros" de ${nome(dono)} — ajuste categoria e dono na aba Mês.`);
  };
  $('fatOut').querySelectorAll('[data-add]').forEach(b => b.onclick = () => { b.disabled = true; addRows([falta[Number(b.dataset.add)]]); });
  const aa = $('addAll'); if (aa) aa.onclick = () => { aa.disabled = true; addRows(falta.filter(x => !x.novo)); };
  const mk = $('markOk'); if (mk) mk.onclick = async () => {
    mk.disabled = true; const ids = ok.filter(x => !x.c.conferido).map(x => x.c.id);
    const { error } = await sb.from('lancamentos').update({ conferido: true }).in('id', ids);
    if (error) { mk.disabled = false; return fail(error, 'marcar'); }
    ok.forEach(x => x.c.conferido = true); renderFat(); loadMonth(); toast(ids.length + ' conferidos ✓');
  };
}

/* ---------- navegação ---------- */
const VIEWS = ['lancar', 'mes', 'casal', 'importar', 'ajustes'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'lancar';
  VIEWS.forEach(k => $('v-' + k).classList.toggle('on', k === v));
  [...$('tabs').children].forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) location.hash = b.dataset.v; };
addEventListener('hashchange', route);
$('flResp').onchange = render; $('flForma').onchange = render;
$('prev').onclick = () => { mes = addMonths(mes, -1); rows = []; render(); loadMonth(); };
$('next').onclick = () => { mes = addMonths(mes, 1); rows = []; render(); loadMonth(); };
$('csv').onclick = () => {
  const head = ['data', 'tipo', 'descricao', 'categoria', 'de_quem', 'pagou', 'forma', 'cartao', 'valor', 'conferido'];
  const body = [...rows].sort((a, b) => a.data.localeCompare(b.data)).map(r => [r.data, r.tipo, r.descricao, r.categoria, nome(r.responsavel), nome(r.pagou), r.forma, r.cartao, String(r.valor).replace('.', ','), r.conferido ? 'sim' : '']);
  const csv = [head, ...body].map(r => r.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(';')).join('\n');
  navigator.clipboard.writeText(csv).then(() => toast('CSV copiado — cole numa planilha.')).catch(() => { const t = $('csvOut'); t.hidden = false; t.value = csv; t.select(); toast('Copie o texto abaixo.'); });
};

/* ---------- início ---------- */
(async () => {
  if (!C || !C.supabaseUrl || /SEU-PROJETO/.test(C.supabaseUrl) || PES.length !== 2) { showLogin('Falta configurar o arquivo config.js (veja o README).'); $('loginBtn').disabled = true; return; }
  if (!window.supabase) { showLogin('Não consegui carregar a biblioteca do banco. Verifique a internet.'); return; }
  sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey);
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session?.user) await setUser(session.user); else showLogin();
  } catch { showLogin('Sem conexão com o banco agora.'); }
})();
})();
