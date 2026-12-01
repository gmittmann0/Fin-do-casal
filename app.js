(() => {
'use strict';
const C = window.APP_CONFIG, X = window.Parsers;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const kbrl = n => { n = Number(n) || 0; return n >= 1000 ? (n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k' : Math.round(n).toString(); };
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const addMonths = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const shiftDate = (s, k) => { const [y, m, d] = s.split('-').map(Number); const last = new Date(y, m + k, 0).getDate(); return iso(new Date(y, m - 1 + k, Math.min(d, last))); };
const addDays = (s, k) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + k); return iso(d); };
const br = s => s.split('-').reverse().join('/');
const mesNome = (ym, opt) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', opt || { month: 'long' }); };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const FORMAS = { credito: 'Cartão', debito: 'Débito/conta', pix: 'Pix', dinheiro: 'Dinheiro' };
const GRUPOS_D = ['Imposto', 'Saúde', 'Previdência', 'Benefícios', 'Empréstimo', 'Adiantamento', 'Sindicato', 'Faltas', 'Outros descontos'];
const GRUPOS_P = ['Salário', 'Variável', 'Horas extras', 'Férias', '13º', 'Outros proventos'];
const TIPOS_HOL = ['Mensal', '13º salário', 'Férias', 'Adiantamento', 'PLR'];
const DEF = { cartoes: ['Nubank Carol', 'Safra Carol', 'Cartão Gustavo'],
  catS: ['Mercado', 'Aluguel', 'Contas da casa', 'Restaurante', 'Delivery', 'Transporte', 'Saúde', 'Lazer', 'Assinaturas', 'Roupas', 'Presentes', 'Educação', 'Outros'],
  catE: ['Salário', 'Extra', 'Reembolso', 'Rendimentos'], sinal: { baixo: 20, excesso: 35 } };
const PES = (C && C.pessoas) || [];
const nome = id => id === 'casal' ? 'Casal' : (PES.find(p => p.id === id)?.nome || id || '—');
// "CAROLINE HERBERTS" -> carol ; "GUSTAVO MITTMANN" -> gustavo
const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pessoaPorNome = t => { const ws = semAcento(t).split(/\s+/); return PES.find(p => { const n = semAcento(p.nome); return ws.some(w => w.startsWith(n) || (w.length >= 4 && n.startsWith(w))); })?.id || null; };

let sb = null, me = null, cfg = { ...DEF }, mes = today().slice(0, 7), rows = [], rows6 = [], hols = [], fixas = [], lastBy = {}, started = false;
let movs = [], ev = [], invTipo = 'aporte';
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return ym + '-' + pad(new Date(y, m, 0).getDate()); };
// fechamento/vencimento de cada cartão (Ajustes) e mês "de referência" de cada lançamento
const finfo = c => (cfg.faturas || {})[c] || null;
const isCred = r => r.tipo === 'saida' && r.forma === 'credito';
const mesDe = r => isCred(r) ? X.faturaDe(r.data, finfo(r.cartao)?.fecha) : r.data.slice(0, 7);
const cicloDe = (c, ym) => X.cicloFatura(ym || mes, finfo(c)?.fecha);
const ateDia = () => mes === today().slice(0, 7) ? today() : lastDay(mes);
let tipo = 'saida', forma = ls.get('forma', 'credito'), cat = '', editId = null, hEdit = null;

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
const quemOpts = sel => opts([...PES.map(p => [p.id, p.nome]), ['casal', 'Casal (os dois)']], sel);
const monthRange = ym => [ym + '-01', addMonths(ym, 1) + '-01'];
const fail = (e, what) => { console.error(e); toast(`Não deu para ${what}: ${e?.message || e}`); };
function quando(ts) {
  const d = new Date(ts), diff = (Date.now() - d) / 60000, hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (diff < 1) return 'agora mesmo';
  if (diff < 60) return `há ${Math.round(diff)} min`;
  if (diff < 60 * 12) return `há ${Math.round(diff / 60)} h`;
  if (iso(d) === today()) return 'hoje às ' + hm;
  if (iso(d) === addDays(today(), -1)) return 'ontem às ' + hm;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' às ' + hm;
}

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
  $('login').hidden = true; $('app').hidden = false; $('whoName').textContent = 'Olá, ' + me.nome;
  $('fQuem').innerHTML = ''; editId = null; $('hOut').innerHTML = ''; hEdit = null;
  route(); renderForm(); render();
  await Promise.all([loadCfg(), loadFixas(), loadMonth(), loadActivity(), loadDash(), loadConta()]);
  if (!started) { started = true; subscribe(); setInterval(renderActivity, 60000); }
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
let proximas = [];
async function loadMonth() {
  // busca também o mês anterior: compras feitas depois do fechamento caem na fatura deste mês
  const my = ++loading, a = addMonths(mes, -1) + '-01', b = addMonths(mes, 1) + '-01';
  const { data, error } = await sb.from('lancamentos').select('*').gte('data', a).lt('data', b).order('data', { ascending: false }).order('criado_em', { ascending: false });
  if (my !== loading) return;
  if (error) return status('Erro ao ler lançamentos: ' + error.message);
  const all = (data || []).map(r => ({ ...r, valor: Number(r.valor) }));
  rows = all.filter(r => mesDe(r) === mes);
  proximas = all.filter(r => r.data.slice(0, 7) === mes && mesDe(r) > mes);
  status(''); render();
}
async function loadActivity() {
  const res = await Promise.all(PES.map(p => sb.from('lancamentos').select('*').eq('lancado_por', p.id).order('criado_em', { ascending: false }).limit(1)));
  lastBy = {}; PES.forEach((p, i) => { const r = res[i].data?.[0]; if (r) lastBy[p.id] = { ...r, valor: Number(r.valor) }; });
  renderActivity();
}
let dashLoading = 0;
async function loadDash() {
  const my = ++dashLoading, ano = mes.slice(0, 4), desde = [ano + '-01', addMonths(mes, -6)].sort()[0];
  const [l, h] = await Promise.all([
    sb.from('lancamentos').select('tipo,valor,data,forma,cartao').gte('data', addMonths(mes, -6) + '-01').lt('data', addMonths(mes, 1) + '-01'),
    sb.from('holerites').select('*').gte('competencia', desde).lte('competencia', ano + '-12').order('competencia', { ascending: false })
  ]);
  if (my !== dashLoading) return;
  if (l.error || h.error) return status('Erro ao ler o painel: ' + (l.error || h.error).message);
  rows6 = (l.data || []).map(r => ({ ...r, valor: Number(r.valor) }));
  hols = (h.data || []).map(r => ({ ...r, itens: Array.isArray(r.itens) ? r.itens : [] }));
  renderDash(); renderHolList(); renderSinal();
}
let deb;
const refreshAll = () => { clearTimeout(deb); deb = setTimeout(() => { loadMonth(); loadActivity(); loadDash(); loadConta(); }, 400); };
function subscribe() {
  sb.channel('lancamentos').on('postgres_changes', { event: '*', schema: 'public', table: 'lancamentos' }, refreshAll).subscribe();
  sb.channel('contas_mov').on('postgres_changes', { event: '*', schema: 'public', table: 'contas_mov' }, refreshAll).subscribe();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me) refreshAll(); });
}

/* ---------- última atividade ---------- */
function renderActivity() {
  if (!me) return;
  $('activity').innerHTML = PES.map(p => {
    const r = lastBy[p.id];
    if (!r) return `<div><b>${esc(p.nome)}</b>ainda não lançou nada</div>`;
    const onde = r.tipo === 'entrada' ? '' : r.forma === 'credito' ? ' no ' + (r.cartao || 'cartão') : r.forma === 'debito' ? ' no débito' : r.forma === 'pix' ? ' no Pix' : ' em dinheiro';
    const acao = r.tipo === 'entrada' ? `lançou entrada de ${brl(r.valor)}` : `gastou ${brl(r.valor)}${onde}`;
    const fresh = Date.now() - new Date(r.criado_em) < 864e5;
    return `<div class="${fresh ? 'fresh' : ''}"><b>${esc(p.nome)}</b>${esc(acao)}<br><small>${esc(quando(r.criado_em))} · ${esc(r.descricao)}</small></div>`;
  }).join('');
}

/* ---------- formulário de lançamento ---------- */
function renderForm() {
  if (!me) return;
  const cats = tipo === 'saida' ? cfg.catS : cfg.catE;
  if (!cats.includes(cat)) cat = cats[0] || '';
  $('fCat').innerHTML = cats.map(c => `<button type="button" class="${c === cat ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
  [...$('fTipo').children].forEach(b => b.classList.toggle('on', b.dataset.t === tipo));
  [...$('fForma').children].forEach(b => b.classList.toggle('on', b.dataset.f === forma));
  $('pagRow').hidden = tipo !== 'saida'; $('cardRow').hidden = forma !== 'credito';
  $('quemLab').firstChild.textContent = tipo === 'saida' ? 'Quem gastou' : 'De quem é a entrada';
  const cs = $('fCartao').value || ls.get('cartao', cfg.cartoes[0]); $('fCartao').innerHTML = opts(cfg.cartoes, cs);
  if (!$('fParc').options.length) $('fParc').innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i ? (i + 1) + 'x parcelado' : 'À vista'}</option>`).join('');
  $('fParc').disabled = !!editId;
  $('fQuem').innerHTML = quemOpts($('fQuem').value || me.id);
  if (!$('fData').value) $('fData').value = today();
  fatHint();
  $('fSave').textContent = editId ? 'Salvar alteração' : (tipo === 'saida' ? 'Lançar saída' : 'Lançar entrada');
  $('fCancel').hidden = !editId;
}
$('fTipo').onclick = e => { const b = e.target.closest('button'); if (b) { tipo = b.dataset.t; renderForm(); } };
$('fForma').onclick = e => { const b = e.target.closest('button'); if (b) { forma = b.dataset.f; ls.set('forma', forma); renderForm(); } };
$('fCat').onclick = e => { const b = e.target.closest('button'); if (b) { cat = b.dataset.c; renderForm(); } };
$('fCartao').onchange = () => { ls.set('cartao', $('fCartao').value); fatHint(); };
$('fData').addEventListener('change', () => fatHint());
function fatHint() {
  const el = $('fatHint'); if (!el) return;
  if (tipo !== 'saida' || forma !== 'credito') { el.textContent = ''; return; }
  const c = $('fCartao').value, fi = finfo(c), d = $('fData').value || today();
  if (!fi?.fecha) { el.textContent = 'Dica: informe o dia de fechamento deste cartão em Ajustes para separar as faturas.'; return; }
  const fm = X.faturaDe(d, fi.fecha), ci = X.cicloFatura(fm, fi.fecha), v = X.vencimentoFatura(fm, fi.fecha, fi.vence);
  el.textContent = `Vai para a fatura de ${mesNome(fm)} (fecha ${br(ci.fim)}${v ? ', vence ' + br(v) : ''})${fm !== d.slice(0, 7) ? ' — já passou do fechamento deste mês' : ''}.`;
  el.classList.toggle('warn', fm !== d.slice(0, 7));
}
$('fCancel').onclick = () => resetForm();
function resetForm() {
  editId = null; $('fValor').value = ''; $('fDesc').value = ''; $('fParc').value = '1'; $('fData').value = today();
  $('fQuem').value = me.id; renderForm();
}
$('f').onsubmit = async e => {
  e.preventDefault();
  const valor = X.parseNum($('fValor').value);
  if (!(valor > 0)) { $('fValor').focus(); return toast('Digite um valor válido.'); }
  const data = $('fData').value || today(), desc = $('fDesc').value.trim() || cat, isS = tipo === 'saida';
  const base = { tipo, categoria: cat, quem: $('fQuem').value, descricao: desc,
    forma: isS ? forma : null, cartao: isS && forma === 'credito' ? $('fCartao').value : null };
  const btn = $('fSave'); btn.disabled = true;
  try {
    if (editId) {
      const { error } = await sb.from('lancamentos').update({ ...base, valor, data }).eq('id', editId);
      if (error) throw error; toast('Alterado.');
    } else {
      const n = isS && forma === 'credito' ? Number($('fParc').value) || 1 : 1;
      const cents = Math.round(valor * 100), part = Math.floor(cents / n), grupo = n > 1 ? crypto.randomUUID() : null;
      const batch = Array.from({ length: n }, (_, k) => ({ ...base, lancado_por: me.id,
        valor: (k === n - 1 ? cents - part * (n - 1) : part) / 100, data: shiftDate(data, k),
        descricao: n > 1 ? `${desc} (${k + 1}/${n})` : desc, parcela: n > 1 ? `${k + 1}/${n}` : null, grupo, origem: 'manual' }));
      const { error } = await sb.from('lancamentos').insert(batch);
      if (error) throw error;
      toast(n > 1 ? `${brl(valor)} em ${n}x lançado.` : `${brl(valor)} lançado.`);
    }
    resetForm(); refreshAll();
  } catch (er) { fail(er, 'salvar'); } finally { btn.disabled = false; }
};

/* ---------- listas ---------- */
const pgLabel = r => r.tipo === 'saida' ? (r.forma === 'credito' ? (r.cartao || 'Cartão') : FORMAS[r.forma] || '') : '';
function meta(r) {
  const fat = isCred(r) && mesDe(r) !== r.data.slice(0, 7) ? 'fatura de ' + mesNome(mesDe(r)) : '';
  const por = r.lancado_por && r.lancado_por !== r.quem ? 'lançado por ' + nome(r.lancado_por) : '';
  return [r.categoria, nome(r.quem), pgLabel(r), fat, por].filter(Boolean).join(' · ');
}
const li = r => `<li><div class="d" data-e="${esc(r.id)}"><b>${r.conferido ? '<span class="ok">✓</span> ' : ''}${esc(r.descricao)}</b><small>${esc(meta(r))}</small></div><span class="v${r.tipo === 'entrada' ? ' ok' : ''}">${r.tipo === 'entrada' ? '+' : '−'} ${esc(brl(r.valor))}</span><button class="x" data-x="${esc(r.id)}" aria-label="Apagar">×</button></li>`;
async function onListClick(e) {
  const x = e.target.closest('[data-x]'), ed = e.target.closest('[data-e]');
  if (x) {
    const r = rows.find(o => o.id === x.dataset.x); if (!r) return;
    const { error } = await sb.from('lancamentos').delete().eq('id', r.id);
    if (error) return fail(error, 'apagar');
    rows = rows.filter(o => o.id !== r.id); render(); refreshAll();
    toast('Apagado.', async () => { const { error: e2 } = await sb.from('lancamentos').insert(r); if (e2) fail(e2, 'desfazer'); else refreshAll(); });
  } else if (ed) {
    const r = rows.find(o => o.id === ed.dataset.e); if (!r) return;
    editId = r.id; tipo = r.tipo; cat = r.categoria; if (r.forma) forma = r.forma;
    $('fValor').value = String(r.valor).replace('.', ','); $('fDesc').value = r.descricao; $('fData').value = r.data;
    renderForm(); $('fQuem').value = r.quem || me.id; if (r.cartao) $('fCartao').value = r.cartao;
    location.hash = 'lancar'; window.scrollTo({ top: 0 });
  }
}
$('recent').onclick = onListClick; $('list').onclick = onListClick;

/* ---------- render do mês ---------- */
function bars(el, entries, subs) {
  const max = Math.max(1, ...entries.map(e => e[1]));
  el.innerHTML = entries.length ? entries.map(([k, v]) => `<div><span>${esc(k)}</span><span>${esc(brl(v))}</span><em><i style="width:${(v / max * 100).toFixed(1)}%"></i></em>${subs && subs[k] ? `<small>${esc(subs[k])}</small>` : ''}</div>`).join('') : '<p class="muted">Nada ainda.</p>';
}
const group = (arr, fn) => { const m = {}; arr.forEach(d => { const k = fn(d); m[k] = (m[k] || 0) + d.valor; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
const sum = (arr, f = () => true) => arr.filter(f).reduce((s, r) => s + r.valor, 0);

function render() {
  if (!me) return;
  $('mlabel').textContent = cap(mesNome(mes, { month: 'long', year: 'numeric' }));
  const sai = rows.filter(r => r.tipo === 'saida');
  const tin = sum(rows, r => r.tipo === 'entrada'), tout = sum(sai), saldo = tin - tout;
  $('saldo').textContent = (saldo < 0 ? '−' : '') + brl(Math.abs(saldo)); $('saldo').classList.toggle('neg', saldo < 0);
  $('heroLab').textContent = (saldo < 0 ? 'Falta em ' : 'Sobra de ') + mesNome(mes);
  $('tIn').textContent = brl(tin); $('tOut').textContent = brl(tout); $('tCard').textContent = brl(sum(sai, r => r.forma === 'credito'));
  const pct = tin ? tout / tin * 100 : (tout ? 100 : 0);
  $('barFill').style.width = Math.min(100, pct) + '%'; $('bar').classList.toggle('over', pct > 100);

  const recent = [...rows].sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em))).slice(0, 6);
  $('recent').innerHTML = recent.length ? recent.map(li).join('') : `<p class="muted">Nada lançado em ${esc(mesNome(mes))} ainda.</p>`;

  // Mês
  const fq = $('flQuem').value, ff = $('flForma').value;
  $('flQuem').innerHTML = opts([...PES.map(p => [p.id, p.nome]), ['casal', 'Casal']], fq, 'Todos');
  $('flForma').innerHTML = opts([['entrada', 'Só entradas'], ...Object.entries(FORMAS).filter(([k]) => k !== 'credito'), ['cartoes', 'Todos os cartões'], ...cfg.cartoes.map(c => ['c:' + c, c])], ff, 'Todas as formas');
  const vis = rows.filter(r => (!fq || r.quem === fq) && (!ff || (ff === 'entrada' ? r.tipo === 'entrada' : ff === 'cartoes' ? r.forma === 'credito' : ff.startsWith('c:') ? r.cartao === ff.slice(2) : r.forma === ff)))
    .sort((a, b) => b.data.localeCompare(a.data) || String(b.criado_em).localeCompare(String(a.criado_em)));
  let html = '', last = '';
  vis.forEach(r => {
    if (r.data !== last) { if (last) html += '</ul>'; last = r.data; const [yy, mm, dd] = r.data.split('-').map(Number); html += `<div class="day">${esc(cap(new Date(yy, mm - 1, dd).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })))}</div><ul class="lst">`; }
    html += li(r);
  });
  const tv = sum(vis, r => r.tipo === 'saida');
  const nota = proximas.length ? `<p class="muted fatnota">${proximas.length} compra${proximas.length > 1 ? 's' : ''} de ${esc(mesNome(mes))} no cartão (${esc(brl(sum(proximas)))}) já ${proximas.length > 1 ? 'vão' : 'vai'} para a fatura do mês seguinte e ${proximas.length > 1 ? 'aparecem' : 'aparece'} lá. As compras do fim do mês passado que caíram nesta fatura estão aqui.</p>` : '';
  $('list').innerHTML = nota + (vis.length ? (fq || ff ? `<p class="muted">Saídas com esse filtro: <b>${esc(brl(tv))}</b></p>` : '') + html + '</ul>' : '<p class="muted">Nada com esse filtro.</p>');

  const pend = fixas.filter(f => f.ativa && !rows.some(r => r.fixa_id === f.id));
  $('fixasBox').innerHTML = pend.length ? `<div class="fixasbox"><span><b>${pend.length} conta${pend.length > 1 ? 's' : ''} fixa${pend.length > 1 ? 's' : ''}</b> ainda não lançada${pend.length > 1 ? 's' : ''} em ${esc(mesNome(mes))} — ${esc(brl(pend.reduce((s, f) => s + Number(f.valor), 0)))}</span><button class="ghost" id="lancFixas">Lançar agora</button></div>` : '';
  const lf = $('lancFixas'); if (lf) lf.onclick = () => lancarFixas(pend, lf);
  renderDash(); renderSinal();
}

/* ---------- Painel ---------- */
function renderDash() {
  if (!me) return;
  const nm = cap(mesNome(mes)), prev = addMonths(mes, -1), prevN = mesNome(prev, { month: 'short' }).replace('.', '');
  $('dTit').textContent = nm + ' em resumo';
  const sai = rows.filter(r => r.tipo === 'saida');
  const pr = rows6.filter(r => mesDe(r) === prev);
  const k = [
    ['Entradas', sum(rows, r => r.tipo === 'entrada'), sum(pr, r => r.tipo === 'entrada')],
    ['Saídas', sum(sai), sum(pr, r => r.tipo === 'saida')],
    ['Sobra', sum(rows, r => r.tipo === 'entrada') - sum(sai), sum(pr, r => r.tipo === 'entrada') - sum(pr, r => r.tipo === 'saida')],
    ['Nos cartões', sum(sai, r => r.forma === 'credito'), sum(pr, r => r.tipo === 'saida' && r.forma === 'credito')]
  ];
  $('kpis').innerHTML = k.map(([l, v, p]) => {
    const d = v - p, cmp = p ? `${d >= 0 ? '▲' : '▼'} ${brl(Math.abs(d))} vs ${prevN}` : `sem dados de ${prevN}`;
    return `<div><span>${esc(l)}</span><b class="${l === 'Sobra' && v < 0 ? 'neg' : ''}">${esc(brl(v))}</b><small>${esc(cmp)}</small></div>`;
  }).join('');

  // cartões
  const cred = sai.filter(r => r.forma === 'credito'), subs = {};
  group(cred, r => r.cartao || 'Cartão').forEach(([c]) => {
    const cs = cred.filter(r => (r.cartao || 'Cartão') === c);
    const porQ = group(cs, r => nome(r.quem)).map(([q, v]) => `${q} ${brl(v)}`).join(' · ');
    const conf = cs.filter(r => r.conferido).length;
    const fi = finfo(c), ci = cicloDe(c), venc = fi ? X.vencimentoFatura(mes, fi.fecha, fi.vence) : null;
    const st = fi?.fecha ? ` · fecha ${br(ci.fim)}${venc ? ' · vence ' + br(venc) : ''} · ${today() > ci.fim ? 'fechada' : today() < ci.ini ? 'ainda não abriu' : 'aberta'}` : '';
    subs[c] = `${cs.length} compra${cs.length > 1 ? 's' : ''} · ${porQ}${conf ? ` · ${conf} conferida${conf > 1 ? 's' : ''}` : ''}${st}`;
  });
  bars($('dCards'), group(cred, r => r.cartao || 'Cartão'), subs);
  $('dCardsTit').textContent = Object.keys(cfg.faturas || {}).some(c => finfo(c)?.fecha) ? 'Faturas de ' + mesNome(mes) + ' por cartão' : 'Gasto por cartão';
  bars($('dQuem'), group(sai, r => nome(r.quem)));
  bars($('dForma'), group(sai, r => FORMAS[r.forma] || 'Outro'));
  bars($('dCat'), group(sai, r => r.categoria || 'Outros').slice(0, 8));
  const top = [...sai].sort((a, b) => b.valor - a.valor).slice(0, 5);
  $('dTop').innerHTML = top.length ? top.map(r => `<li><div class="d"><b>${esc(r.descricao)}</b><small>${esc([br(r.data), nome(r.quem), pgLabel(r)].join(' · '))}</small></div><span class="v">${esc(brl(r.valor))}</span><span></span></li>`).join('') : '<p class="muted">Nada ainda.</p>';

  // 6 meses
  const ms = Array.from({ length: 6 }, (_, i) => addMonths(mes, i - 5));
  const agg = ms.map(m => { const r = rows6.filter(x => mesDe(x) === m); return [m, sum(r, x => x.tipo === 'entrada'), sum(r, x => x.tipo === 'saida')]; });
  const mx = Math.max(1, ...agg.flatMap(a => [a[1], a[2]]));
  $('d6').innerHTML = agg.map(([m, e, s]) => `<div class="${m === mes ? 'cur' : ''}" title="${esc(cap(mesNome(m)))}: entradas ${esc(brl(e))}, saídas ${esc(brl(s))}"><div class="pair"><i style="height:${(e / mx * 100).toFixed(1)}%"></i><i class="s" style="height:${(s / mx * 100).toFixed(1)}%"></i></div><span class="lbl">${esc(mesNome(m, { month: 'short' }).replace('.', ''))}</span></div>`).join('');

  // holerites do mês
  // holerites da competência do mês; se não houver, o mais recente antes dele (o salário de um mês cai no seguinte)
  let hComp = mes;
  if (!hols.some(h => h.competencia === mes)) hComp = hols.map(h => h.competencia).filter(c => c < mes).sort().pop() || mes;
  const hm = hols.filter(h => h.competencia === hComp);
  $('hTit').textContent = hComp === mes ? 'Holerites de ' + mesNome(mes) : 'Último holerite: ' + mesNome(hComp);
  if (!hm.length) $('dHol').innerHTML = `<p class="muted">Nenhum holerite de ${esc(mesNome(mes))} ainda. Importe na aba Importar.</p>`;
  else {
    const cols = hm.map(h => ({ h, lab: nome(h.pessoa) + (h.tipo && h.tipo !== 'Mensal' ? ' · ' + h.tipo : '') }));
    const gD = GRUPOS_D.filter(g => hm.some(h => h.itens.some(i => i.tipo === 'desconto' && i.grupo === g)));
    const gs = (h, g) => h.itens.filter(i => i.tipo === 'desconto' && i.grupo === g).reduce((s, i) => s + Number(i.valor), 0);
    const tr = (lab, f, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(lab)}</td>${cols.map(c => `<td>${esc(brl(f(c.h)))}</td>`).join('')}${cols.length > 1 ? `<td>${esc(brl(cols.reduce((s, c) => s + f(c.h), 0)))}</td>` : ''}</tr>`;
    $('dHol').innerHTML = `<div class="scroll"><table class="tbl"><thead><tr><th></th>${cols.map(c => `<th>${esc(c.lab)}</th>`).join('')}${cols.length > 1 ? '<th>Total</th>' : ''}</tr></thead><tbody>
      ${tr('Bruto', h => Number(h.bruto))}
      ${gD.map(g => tr('− ' + g, h => gs(h, g))).join('')}
      ${tr('Total de descontos', h => Number(h.total_descontos), 'tot')}
      ${tr('Líquido', h => Number(h.liquido))}
      ${hm.some(h => h.fgts) ? tr('FGTS depositado', h => Number(h.fgts) || 0) : ''}
    </tbody></table></div>`;
  }

  // impostos no ano
  const ano = mes.slice(0, 4), meses12 = Array.from({ length: 12 }, (_, i) => ano + '-' + pad(i + 1));
  const imp = h => h.itens.filter(i => i.tipo === 'desconto' && i.grupo === 'Imposto');
  const porMes = meses12.map(m => [m, hols.filter(h => h.competencia === m).reduce((s, h) => s + imp(h).reduce((a, i) => a + Number(i.valor), 0), 0)]);
  const mi = Math.max(1, ...porMes.map(p => p[1]));
  $('impTit').textContent = 'Impostos descontados no holerite em ' + ano;
  $('dImp').innerHTML = porMes.map(([m, v]) => `<div class="${m === mes ? 'cur' : ''}" title="${esc(cap(mesNome(m)))}: ${esc(brl(v))}"><span class="val">${v ? esc(kbrl(v)) : ''}</span><i style="height:${(v / mi * 85).toFixed(1)}%;${v ? '' : 'min-height:0'}"></i><span class="lbl">${esc(mesNome(m, { month: 'narrow' }))}</span></div>`).join('');
  const holsAno = hols.filter(h => h.competencia.startsWith(ano));
  const all = holsAno.flatMap(imp), tot = all.reduce((s, i) => s + Number(i.valor), 0);
  const inss = all.filter(i => /inss/i.test(i.descricao)).reduce((s, i) => s + Number(i.valor), 0), irrf = tot - inss;
  const porP = PES.map(p => `${p.nome} ${brl(holsAno.filter(h => h.pessoa === p.id).flatMap(imp).reduce((s, i) => s + Number(i.valor), 0))}`).join(' · ');
  $('dImpTot').textContent = tot ? `Total em ${ano}: ${brl(tot)} — INSS ${brl(inss)} · IR e outros ${brl(irrf)}. Por pessoa: ${porP}.` : 'Nenhum holerite importado neste ano ainda.';
}

/* ---------- Contas fixas ---------- */
async function lancarFixas(pend, btn) {
  btn.disabled = true;
  const [y, m] = mes.split('-').map(Number);
  const batch = pend.map(f => ({ tipo: 'saida', valor: Number(f.valor), data: `${mes}-${pad(Math.min(f.dia, new Date(y, m, 0).getDate()))}`, descricao: f.descricao, categoria: f.categoria, quem: 'casal', forma: f.forma, cartao: f.forma === 'credito' ? f.cartao : null, fixa_id: f.id, origem: 'fixa', lancado_por: me.id }));
  const { error } = await sb.from('lancamentos').insert(batch);
  if (error) { btn.disabled = false; return fail(error, 'lançar as fixas'); }
  toast(batch.length + ' contas fixas lançadas. Ajuste valores que variam (ex.: luz) tocando nelas.'); refreshAll();
}
function renderFixas() {
  $('fixasList').innerHTML = fixas.length ? fixas.map(f => `<li><div class="d"><b>${esc(f.descricao)}</b><small>${esc(['dia ' + f.dia, f.categoria, f.forma === 'credito' ? (f.cartao || 'Cartão') : FORMAS[f.forma]].join(' · '))}</small></div><span class="v">${esc(brl(f.valor))}</span><button class="x" data-fx="${esc(f.id)}" aria-label="Remover">×</button></li>`).join('') : '<p class="muted">Nenhuma conta fixa ainda.</p>';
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
  const { error } = await sb.from('fixas').insert({ descricao: $('fxDesc').value.trim(), valor, dia, categoria: $('fxCat').value, forma: $('fxForma').value, cartao: $('fxForma').value === 'credito' ? $('fxCartao').value : null });
  if (error) return fail(error, 'salvar a conta fixa');
  $('fixaF').reset(); $('fxCartao').hidden = true; renderCfg(); loadFixas(); toast('Conta fixa adicionada.');
};

/* ---------- Ajustes ---------- */
const list = s => s.split(',').map(x => x.trim()).filter(Boolean);
function renderCfg() {
  if (!me) return;
  $('cBaixo').value = cfg.sinal?.baixo ?? 20; $('cExcesso').value = cfg.sinal?.excesso ?? 35;
  $('pgCartao').innerHTML = opts(cfg.cartoes, $('pgCartao').value); if (!$('pgData').value) $('pgData').value = today(); if (!$('invData').value) $('invData').value = today();
  $('cFat').innerHTML = cfg.cartoes.map(c => { const f = finfo(c) || {}; return `<div class="fatrow"><b>${esc(c)}</b><label class="sm">Fecha dia<input type="number" min="1" max="31" data-fc="${esc(c)}" data-k="fecha" value="${f.fecha || ''}" placeholder="—"></label><label class="sm">Vence dia<input type="number" min="1" max="31" data-fc="${esc(c)}" data-k="vence" value="${f.vence || ''}" placeholder="—"></label></div>`; }).join('');
  $('cCartoes').value = cfg.cartoes.join(', '); $('cCatS').value = cfg.catS.join(', '); $('cCatE').value = cfg.catE.join(', ');
  $('fxCat').innerHTML = opts(cfg.catS, $('fxCat').value || 'Aluguel'); $('fxCartao').innerHTML = opts(cfg.cartoes, $('fxCartao').value);
  $('fatCartao').innerHTML = opts(cfg.cartoes, $('fatCartao').value);
  if (!$('fatVenc').value) $('fatVenc').value = mes;
}
$('cfgF').onsubmit = async e => {
  e.preventDefault();
  const n = { cartoes: list($('cCartoes').value), catS: list($('cCatS').value), catE: list($('cCatE').value), sinal: { baixo: Number($('cBaixo').value) || 20, excesso: Number($('cExcesso').value) || 35 } };
  if (n.sinal.excesso <= n.sinal.baixo) return toast('O limite de excesso precisa ser maior que o de baixo.');
  n.faturas = {};
  document.querySelectorAll('#cFat [data-fc]').forEach(i => { const c = i.dataset.fc, v = Number(i.value); if (!n.cartoes.includes(c)) return; n.faturas[c] = n.faturas[c] || {}; if (v >= 1 && v <= 31) n.faturas[c][i.dataset.k] = v; });
  for (const c of n.cartoes) if (!n.faturas[c] && finfo(c)) n.faturas[c] = finfo(c);
  if (!n.cartoes.length || !n.catS.length || !n.catE.length) return toast('Preencha cartões e categorias.');
  const { error } = await sb.from('config').upsert({ chave: 'geral', valor: n });
  if (error) return fail(error, 'salvar os ajustes');
  cfg = { ...DEF, ...n }; renderCfg(); renderForm(); loadMonth(); loadDash(); toast('Ajustes salvos para os dois.');
};

/* ---------- PDF ---------- */
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
// devolve as linhas do PDF com a posição de cada pedaço de texto
async function pdfLines(file, pass) {
  if (!window.pdfjsLib) throw new Error('o leitor de PDF não carregou');
  let pdf;
  try { pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), password: pass || undefined }).promise; }
  catch (e) { if (e && e.name === 'PasswordException') throw new Error(pass ? 'senha do PDF incorreta' : 'este PDF tem senha — preencha o campo de senha e envie de novo'); throw e; }
  const out = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const items = (await (await pdf.getPage(p)).getTextContent()).items.filter(i => i.str && i.str.trim())
      .map(i => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str })).sort((a, b) => b.y - a.y || a.x - b.x);
    let line = [], ly = null;
    const flush = () => { if (line.length) out.push(line.sort((a, b) => a.x - b.x)); line = []; };
    for (const it of items) { if (ly === null || Math.abs(it.y - ly) > 3) { flush(); ly = it.y; } line.push(it); }
    flush();
    if (p < pdf.numPages) out.push([{ x: 0, w: 0, s: '\f' }]); // separador de página (para ler colunas por página)
  }
  return out;
}
const linesToText = ls_ => ls_.map(l => l.map(i => i.s).join(' ').replace(/\s+/g, ' ')).join('\n');

/* ---------- Holerite ---------- */
$('hFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  $('hOut').innerHTML = '<p class="card">Lendo o holerite…</p>';
  let h;
  try {
    const lines = await pdfLines(file, $('hPass').value);
    if (linesToText(lines).replace(/\s/g, '').length < 40) throw new Error('este PDF parece ser uma imagem escaneada. Você pode montar as linhas à mão abaixo');
    h = X.parseHoleriteDetalhado(lines);
  } catch (er) {
    h = { itens: [], competencia: null, empresa: null, fgts: null, tipo: 'Mensal', liquidoLido: null, erro: er.message || String(er) };
  }
  const pessoaPdf = h.colaborador ? pessoaPorNome(h.colaborador) : null;
  hEdit = { itens: h.itens.map(i => ({ ...i })), pessoa: pessoaPdf || me.id, competencia: h.competencia || mes, tipo: h.tipo || 'Mensal', empresa: h.empresa || '', fgts: h.fgts, liquidoLido: h.liquidoLido ?? h.liquido ?? null, erro: h.erro, data: h.dataPagamento || today(), lancar: true, colaborador: h.colaborador };
  if (!hEdit.itens.length && !h.erro && h.liquido) hEdit.itens.push({ codigo: '', descricao: 'Líquido (não achei as linhas)', referencia: '', valor: h.liquido, tipo: 'provento', grupo: 'Salário' });
  renderHEdit();
};
function hTotals() {
  const p = hEdit.itens.filter(i => i.tipo === 'provento').reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const d = hEdit.itens.filter(i => i.tipo === 'desconto').reduce((s, i) => s + (Number(i.valor) || 0), 0);
  return { p: Math.round(p * 100) / 100, d: Math.round(d * 100) / 100, l: Math.round((p - d) * 100) / 100 };
}
function renderHEdit() {
  const h = hEdit, t = hTotals();
  const ok = h.liquidoLido != null && Math.abs(t.l - h.liquidoLido) < 0.02;
  const aviso = h.erro ? `Não consegui ler: ${h.erro}.` : !h.itens.length ? 'Não encontrei as linhas. Adicione à mão.' : h.liquidoLido == null ? 'Não achei o líquido no PDF para conferir — revise as linhas.' : ok ? '' : `As linhas somam ${brl(t.l)}, mas o líquido no PDF é ${brl(h.liquidoLido)}. Confira se alguma linha está faltando ou com o tipo trocado.`;
  $('hOut').innerHTML = `<div class="card stackf">
    ${ok ? `<p class="ok"><b>✓ Confere com o líquido do PDF (${esc(brl(h.liquidoLido))}).</b></p>` : aviso ? `<p class="status">${esc(aviso)}</p>` : ''}
    <div class="g2"><label class="sm">De quem<select id="hPessoa">${pessoasOpts(h.pessoa)}</select></label><label class="sm">Competência<input type="month" id="hComp" value="${esc(h.competencia)}"></label></div>
    <div class="g2"><label class="sm">Tipo<select id="hTipo">${opts(TIPOS_HOL, h.tipo)}</select></label><label class="sm">Empresa<input id="hEmp" value="${esc(h.empresa)}"></label></div>
    <table class="hedit"><tbody>${h.itens.map((i, k) => `<tr class="${i.tipo === 'desconto' ? 'desc' : ''}">
      <td class="d"><input data-k="${k}" data-f="descricao" value="${esc(i.descricao)}" aria-label="Descrição"></td>
      <td class="g"><select data-k="${k}" data-f="grupo" aria-label="Grupo">${opts(i.tipo === 'desconto' ? GRUPOS_D : GRUPOS_P, i.grupo)}</select></td>
      <td class="t"><select data-k="${k}" data-f="tipo" aria-label="Tipo">${opts([['provento', '+ Provento'], ['desconto', '− Desconto']], i.tipo)}</select></td>
      <td class="n"><input data-k="${k}" data-f="valor" inputmode="decimal" value="${esc(String(i.valor).replace('.', ','))}" aria-label="Valor"></td>
      <td class="xx"><button type="button" class="x" data-del="${k}" aria-label="Remover linha">×</button></td></tr>`).join('')}</tbody></table>
    <button type="button" class="ghost" id="hAdd">+ Adicionar linha</button>
    <div class="htot"><div>Proventos<b>${esc(brl(t.p))}</b></div><div>Descontos<b class="neg">${esc(brl(t.d))}</b></div><div>Líquido<b>${esc(brl(t.l))}</b></div></div>
    <label class="sm">FGTS do mês (opcional — é depósito da empresa, não sai do salário)<input id="hFgts" inputmode="decimal" value="${esc(h.fgts != null ? String(h.fgts).replace('.', ',') : '')}"></label>
    <label class="sm" style="display:flex;gap:10px;align-items:center;color:var(--ink)"><input type="checkbox" id="hLanc" style="width:22px;min-height:22px;accent-color:var(--red)"${h.lancar ? ' checked' : ''}> Lançar o líquido como entrada na conta</label>
    <label class="sm" id="hDataRow"${h.lancar ? '' : ' hidden'}>Data em que caiu na conta<input type="date" id="hData" value="${esc(h.data)}"></label>
    <button class="primary" id="hGo">Salvar holerite</button></div>`;
  const out = $('hOut');
  out.querySelectorAll('[data-f]').forEach(el => el.onchange = () => {
    const it = h.itens[Number(el.dataset.k)], f = el.dataset.f;
    if (f === 'valor') it.valor = Math.abs(X.parseNum(el.value)) || 0;
    else it[f] = el.value;
    if (f === 'tipo') it.grupo = X.grupoHolerite(it.descricao, it.tipo);
    keepHead(); renderHEdit();
  });
  out.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { keepHead(); h.itens.splice(Number(b.dataset.del), 1); renderHEdit(); });
  $('hAdd').onclick = () => { keepHead(); h.itens.push({ codigo: '', descricao: '', referencia: '', valor: 0, tipo: 'desconto', grupo: 'Outros descontos' }); renderHEdit(); };
  $('hLanc').onchange = () => { h.lancar = $('hLanc').checked; $('hDataRow').hidden = !h.lancar; };
  $('hGo').onclick = salvarHolerite;
}
function keepHead() {
  const h = hEdit; if (!$('hPessoa')) return;
  h.pessoa = $('hPessoa').value; h.competencia = $('hComp').value || mes; h.tipo = $('hTipo').value; h.empresa = $('hEmp').value.trim();
  const fg = X.parseNum($('hFgts').value); h.fgts = isFinite(fg) ? fg : null; h.lancar = $('hLanc').checked; h.data = $('hData').value || today();
}
async function salvarHolerite() {
  keepHead();
  const h = hEdit, t = hTotals(), itens = h.itens.filter(i => i.descricao.trim() && i.valor > 0);
  if (!itens.length || !(t.l > 0)) return toast('Confira as linhas: o líquido precisa ser maior que zero.');
  const btn = $('hGo'); btn.disabled = true;
  try {
    const { data, error } = await sb.from('holerites').insert({ pessoa: h.pessoa, competencia: h.competencia, tipo: h.tipo, empresa: h.empresa || null, bruto: t.p, total_descontos: t.d, liquido: t.l, fgts: h.fgts, itens, lancado_por: me.id }).select('id').single();
    if (error) throw error;
    if (h.lancar) {
      const { error: e2 } = await sb.from('lancamentos').insert({ tipo: 'entrada', valor: t.l, data: h.data, descricao: (h.tipo === 'Mensal' ? 'Salário' : h.tipo) + (h.empresa ? ' — ' + h.empresa : ''), categoria: cfg.catE.includes('Salário') ? 'Salário' : cfg.catE[0], quem: h.pessoa, holerite_id: data.id, conferido: true, origem: 'holerite', lancado_por: me.id });
      if (e2) throw e2;
    }
    toast('Holerite salvo' + (h.lancar ? ' e líquido lançado.' : '.'));
    hEdit = null; $('hOut').innerHTML = '';
    refreshAll(); location.hash = 'painel';
  } catch (er) { btn.disabled = false; fail(er, 'salvar o holerite'); }
}
function renderHolList() {
  const ha = hols.filter(h => h.competencia.startsWith(mes.slice(0, 4)));
  $('holList').innerHTML = ha.length ? ha.map(h => `<li><div class="d"><b>${esc(cap(mesNome(h.competencia, { month: 'long', year: 'numeric' })))} · ${esc(nome(h.pessoa))}${h.tipo && h.tipo !== 'Mensal' ? `<span class="tag">${esc(h.tipo)}</span>` : ''}</b><small>${esc([h.empresa, 'bruto ' + brl(h.bruto), 'descontos ' + brl(h.total_descontos)].filter(Boolean).join(' · '))}</small></div><span class="v">${esc(brl(h.liquido))}</span><button class="x" data-hd="${esc(h.id)}" aria-label="Apagar holerite">×</button></li>`).join('') : '<p class="muted">Nenhum holerite salvo neste ano.</p>';
}
$('holList').onclick = async e => {
  const b = e.target.closest('[data-hd]'); if (!b) return;
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Apagar?'; b.style.width = 'auto'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '×'; b.style.width = ''; } }, 3000); return; }
  const id = b.dataset.hd;
  const { error } = await sb.from('lancamentos').delete().eq('holerite_id', id);
  const { error: e2 } = await sb.from('holerites').delete().eq('id', id);
  if (error || e2) return fail(error || e2, 'apagar o holerite');
  toast('Holerite e a entrada ligada a ele foram apagados.'); refreshAll();
};

/* ---------- Fatura ---------- */
let fat = null;
async function lerFatura(text, nomeArq, prontos, totalPdf) {
  const out = $('fatOut'), venc = $('fatVenc').value || mes;
  const itens = X.ajustarParcelas(prontos || X.parseFatura(text, nomeArq, venc));
  if (!itens.length) { out.innerHTML = '<p class="card neg">Não encontrei lançamentos nesse arquivo. Tente o CSV ou OFX do app do banco, ou cole o texto.</p>'; return; }
  const card = $('fatCartao').value;
  fat = { card, totalPdf: totalPdf ?? null, itens: itens.map(i => ({ ...i, ok: true, quem: (i.titular && pessoaPorNome(i.titular)) || donoCartao(card), categoria: X.categoriaSugerida(i.descricao, i.categoriaBanco, cfg.catS) })), res: null };
  renderPrev();
}
$('fatFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  $('fatOut').innerHTML = '<p class="card">Lendo a fatura…</p>';
  try {
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    const isXls = /\.(xlsx?|xlsm|ods)$/i.test(file.name);
    if (isXls) return await lerFatura('', file.name, await lerPlanilha(file, $('fatPass').value));
    let text;
    if (isPdf) {
      const lines = await pdfLines(file, $('fatPass').value);
      // PDFs em colunas (ex.: Itaú): leitura por colunas e seções
      const r = X.parseFaturaPdf(lines, $('fatVenc').value || mes);
      if (r && r.itens.length) { if (r.vencimento) $('fatVenc').value = r.vencimento.slice(0, 7); return await lerFatura('', file.name, r.itens, r.totalPdf); }
      text = linesToText(lines);
    } else text = await file.text();
    if (!isPdf && /\uFFFD/.test(text)) text = new TextDecoder('iso-8859-1').decode(await file.arrayBuffer());
    await lerFatura(text, file.name);
  } catch (er) { $('fatOut').innerHTML = `<p class="card neg">Não consegui abrir: ${esc(er.message || er)}</p>`; }
};
$('fatPasteGo').onclick = () => lerFatura($('fatPaste').value, 'colado.txt');
// Excel (com ou sem senha) -> linhas da fatura
async function lerPlanilha(file, senha) {
  if (!window.XLSX) throw new Error('o leitor de Excel não carregou');
  let buf = await file.arrayBuffer();
  if (window.OfficeCrypto && OfficeCrypto.isEncrypted(buf, XLSX)) {
    if (!senha) throw new Error('este Excel tem senha — preencha o campo de senha e envie de novo');
    $('fatOut').innerHTML = '<p class="card">Abrindo o Excel com a senha…</p>';
    buf = await OfficeCrypto.decrypt(buf, senha, XLSX);
  }
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const venc = $('fatVenc').value || mes;
  return wb.SheetNames.flatMap(n => X.parseTabela(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }), venc));
}

function renderPrev() {
  const sel = fat.itens.filter(i => i.ok), tot = sel.reduce((s, i) => s + i.valor, 0);
  $('fatOut').innerHTML = `<div class="card"><h3 style="margin-top:0">${fat.itens.length} linhas encontradas — confira</h3>
    <p class="muted">Desmarque o que não for compra (pagamento, total, juros que você não quer contar).</p>
    <ul class="lst prev">${fat.itens.map((i, k) => `<li><input type="checkbox" data-k="${k}"${i.ok ? ' checked' : ''} aria-label="Incluir"><div class="d"><b>${esc(i.descricao)}</b><small>${esc(br(i.data))}${i.parcela ? ' · parcela ' + esc(i.parcela) + (i.dataCompra ? ' (compra em ' + esc(br(i.dataCompra)) + ')' : '') : ''} · ${esc(nome(i.quem))} · ${esc(i.categoria)}</small></div><span class="v${i.valor < 0 ? ' ok' : ''}">${esc(brl(i.valor))}</span></li>`).join('')}</ul>
    <p><b>Total marcado: ${esc(brl(tot))}</b></p>
    ${fat.totalPdf != null ? (Math.abs(tot - fat.totalPdf) < 0.02 ? `<p class="ok"><b>✓ Confere com o total de lançamentos da fatura (${esc(brl(fat.totalPdf))}).</b></p>` : `<p class="status">O total de lançamentos impresso na fatura é ${esc(brl(fat.totalPdf))}, e as linhas marcadas somam ${esc(brl(tot))}. Confira se alguma linha ficou de fora ou sobrando.</p>`) : ''}
    <button class="primary" id="fatGo">Conferir com os lançamentos</button></div>`;
  $('fatOut').querySelectorAll('[data-k]').forEach(c => c.onchange = () => { fat.itens[Number(c.dataset.k)].ok = c.checked; renderPrev(); });
  $('fatGo').onclick = conferir;
}
async function conferir() {
  const itens = fat.itens.filter(i => i.ok); if (!itens.length) return;
  const ds = itens.map(i => i.data).sort();
  const datas = itens.flatMap(i => [i.data, i.dataCompra]).filter(Boolean).sort();
  const { data, error } = await sb.from('lancamentos').select('*').eq('tipo', 'saida').gte('data', addDays(datas[0], -45)).lte('data', addDays(datas[datas.length - 1], 45));
  if (error) return fail(error, 'buscar os lançamentos');
  const todos = (data || []).map(r => ({ ...r, valor: Number(r.valor) }));
  fat.res = X.matchFatura(itens, todos.filter(r => r.cartao === fat.card), todos.filter(r => r.cartao !== fat.card));
  fat.total = itens.reduce((s, i) => s + i.valor, 0);
  renderFat();
}
const donoCartao = card => PES.find(p => card.toLowerCase().includes(p.nome.toLowerCase()))?.id || me.id;
function renderFat() {
  const { card, res: { res, sobra, estornos }, total } = fat;
  const ok = res.filter(x => x.c), falta = res.filter(x => !x.c && !x.dup), dups = res.filter(x => !x.c && x.dup), lanc = ok.reduce((s, x) => s + x.c.valor, 0) + res.filter(x => !x.c && (x.ligado || x.novo)).reduce((s, x) => s + x.it.valor, 0) + estornos.reduce((s, x) => s + x.valor, 0), dif = total - lanc;
  const row = (t, m, v, btn) => `<li><div class="d"><b>${t}</b><small>${esc(m)}</small></div><span class="v">${esc(brl(v))}</span>${btn || '<span></span>'}</li>`;
  $('fatOut').innerHTML = `<div class="card">
    <div class="kv"><div><span>Total da fatura</span><b>${esc(brl(total))}</b></div><div><span>Lançado e conferido</span><b>${esc(brl(lanc))}</b></div><div><span>Diferença</span><b class="${Math.abs(dif) > 0.01 ? 'neg' : 'ok'}">${esc(brl(dif))}</b></div></div>
    ${dups.length ? `<h3>Parece que já foi lançado (${dups.length})</h3><p class="muted">Mesmo valor no mesmo dia, mas lançado em outra forma ou cartão. Para não duplicar, nada disso é lançado sozinho.</p>
    <ul class="lst">${dups.map((x, i) => row(esc(x.it.descricao), `${br(x.it.data)} · já existe: "${x.dup.descricao}" (${pgLabel(x.dup) || '—'}, ${nome(x.dup.quem)})`, x.it.valor,
      x.ligado ? '<span class="ok">✓ igual</span>' : x.novo ? '<span class="ok">✓ lançado</span>' : `<span style="display:grid;gap:4px"><button class="ghost" data-same="${i}">É o mesmo</button><button class="link" data-diff="${i}">São diferentes</button></span>`)).join('')}</ul>` : ''}
    <h3>Na fatura e ninguém lançou (${falta.length})</h3>
    ${falta.length ? `<ul class="lst">${falta.map((x, i) => row(esc(x.it.descricao), br(x.it.data) + (x.it.parcela ? ' · parcela ' + x.it.parcela : ''), x.it.valor, x.novo ? '<span class="ok">✓</span>' : `<button class="ghost" data-add="${i}">Lançar</button>`)).join('')}</ul>${falta.some(x => !x.novo) ? `<p><button class="ghost" id="addAll">Lançar todos</button></p>` : ''}` : '<p class="muted ok">Tudo da fatura estava lançado.</p>'}
    <h3>Lançado, mas não está na fatura (${sobra.length})</h3>
    ${sobra.length ? `<ul class="lst">${sobra.map(c => row(esc(c.descricao), br(c.data) + ' · ' + nome(c.quem), c.valor)).join('')}</ul><p class="muted">Pode ser compra que cai na próxima fatura, valor digitado diferente ou cartão errado.</p>` : '<p class="muted">Nenhum.</p>'}
    <h3>Batem (${ok.length})</h3>
    ${ok.length ? `<ul class="lst">${ok.map(x => row('<span class="ok">✓</span> ' + esc(x.c.descricao), 'Na fatura: ' + x.it.descricao, x.it.valor)).join('')}</ul>${ok.some(x => !x.c.conferido) ? `<p><button class="primary" id="markOk">Marcar como conferidos</button></p>` : ''}` : ''}
    <p><button class="ghost" id="pagarFat">Registrar pagamento desta fatura na conta (${esc(brl(total))})</button></p>
    ${estornos.length ? `<h3>Estornos e créditos</h3><ul class="lst">${estornos.map(x => row(esc(x.descricao), br(x.data), x.valor)).join('')}</ul>` : ''}
  </div>`;
  const addRows = async xs => {
    const batch = xs.map(x => ({ tipo: 'saida', valor: x.it.valor, data: x.it.data, descricao: x.it.descricao + (x.it.parcela && !/\d+\/\d+/.test(x.it.descricao) ? ` (${x.it.parcela})` : ''), categoria: x.it.categoria || 'Outros', quem: x.it.quem, forma: 'credito', cartao: card, parcela: x.it.parcela || null, conferido: true, origem: 'fatura', lancado_por: me.id }));
    const { error } = await sb.from('lancamentos').insert(batch);
    if (error) return fail(error, 'lançar');
    xs.forEach(x => x.novo = true); renderFat(); refreshAll();
    toast(`${xs.length} lançado(s) com categoria sugerida — dá para ajustar na aba Mês.`);
  };
  $('fatOut').querySelectorAll('[data-add]').forEach(b => b.onclick = () => { b.disabled = true; addRows([falta[Number(b.dataset.add)]]); });
  $('fatOut').querySelectorAll('[data-diff]').forEach(b => b.onclick = () => { b.disabled = true; addRows([dups[Number(b.dataset.diff)]]); });
  $('fatOut').querySelectorAll('[data-same]').forEach(b => b.onclick = async () => {
    b.disabled = true; const x = dups[Number(b.dataset.same)];
    const { error } = await sb.from('lancamentos').update({ forma: 'credito', cartao: card, conferido: true, parcela: x.it.parcela || x.dup.parcela || null }).eq('id', x.dup.id);
    if (error) { b.disabled = false; return fail(error, 'atualizar'); }
    x.ligado = true; renderFat(); refreshAll(); toast(`"${x.dup.descricao}" passou para o ${card} e ficou conferido.`);
  });
  $('pagarFat').onclick = () => { $('pgCartao').value = card; $('pgValor').value = String(total.toFixed(2)).replace('.', ','); $('pgData').value = today(); location.hash = 'conta'; setTimeout(() => $('pgValor').focus(), 100); };
  const aa = $('addAll'); if (aa) aa.onclick = () => { aa.disabled = true; addRows(falta.filter(x => !x.novo)); };
  const mk = $('markOk'); if (mk) mk.onclick = async () => {
    mk.disabled = true; const ids = ok.filter(x => !x.c.conferido).map(x => x.c.id);
    const { error } = await sb.from('lancamentos').update({ conferido: true }).in('id', ids);
    if (error) { mk.disabled = false; return fail(error, 'marcar'); }
    ok.forEach(x => x.c.conferido = true); renderFat(); refreshAll(); toast(ids.length + ' conferidos ✓');
  };
}

/* ---------- Saldo em conta e investimentos ---------- */
let contaLoading = 0;
async function loadConta() {
  const my = ++contaLoading, ini = mes + '-01', fim = lastDay(mes);
  const m = await sb.from('contas_mov').select('*').order('data').order('criado_em');
  if (m.error) return status('Erro ao ler a conta: ' + m.error.message);
  const mv = (m.data || []).map(x => ({ ...x, valor: Number(x.valor) }));
  // começa do último ajuste da conta antes do mês (o ajuste fixa o saldo; nada antes dele importa)
  const aj = mv.filter(x => x.conta === 'corrente' && x.tipo === 'ajuste' && x.data < ini).pop();
  let q = sb.from('lancamentos').select('id,tipo,valor,forma,data,criado_em,descricao,categoria,quem,cartao').lte('data', fim).or('tipo.eq.entrada,forma.in.(debito,pix,dinheiro)');
  if (aj) q = q.gte('data', aj.data);
  const l = await q;
  if (my !== contaLoading) return;
  if (l.error) return status('Erro ao ler a conta: ' + l.error.message);
  movs = mv; ev = X.linhaDoTempo((l.data || []).map(r => ({ ...r, valor: Number(r.valor) })), mv);
  renderConta();
}
function renderConta() {
  if (!me) return;
  const ate = ateDia(), hoje = mes === today().slice(0, 7), futuro = mes > today().slice(0, 7);
  const c = X.saldoEm(ev, 'corrente', ate), i = X.saldoEm(ev, 'investimento', ate);
  const quando = hoje ? 'hoje' : (futuro ? 'previsto em ' : 'em ') + (hoje ? '' : br(ate));
  $('contaLab').textContent = 'Saldo em conta ' + quando; $('saldoConta').textContent = (c.saldo < 0 ? '−' : '') + brl(Math.abs(c.saldo)); $('saldoConta').classList.toggle('neg', c.saldo < 0);
  $('contaSub').textContent = c.ultimoAjuste ? `ajustado em ${br(c.ultimoAjuste.data)}` : 'toque para informar o saldo real';
  $('saldoInv').textContent = brl(i.saldo);
  const ini = mes + '-01';
  const doMes = ev.filter(e => e.data >= ini && e.data <= lastDay(mes));
  const apMes = doMes.filter(e => e.conta === 'investimento' && e.set == null).reduce((s, e) => s + e.delta, 0);
  $('invSub').textContent = apMes ? `${apMes > 0 ? '+' : '−'}${brl(Math.abs(apMes))} em ${mesNome(mes)}` : (i.ultimoAjuste ? `atualizado em ${br(i.ultimoAjuste.data)}` : 'nenhum aporte ainda');
  // aba Conta
  $('cLab').textContent = 'Saldo ' + quando; $('cSaldo').textContent = (c.saldo < 0 ? '−' : '') + brl(Math.abs(c.saldo)); $('cSaldo').classList.toggle('neg', c.saldo < 0);
  $('cInfo').textContent = c.ultimoAjuste ? `Último ajuste em ${br(c.ultimoAjuste.data)} (${c.ultimoAjuste.ref.lancado_por ? 'por ' + nome(c.ultimoAjuste.ref.lancado_por) : ''}). Depois disso, o app soma as entradas e tira débito, Pix, dinheiro, faturas pagas e aportes.` : 'Ainda sem ajuste: informe o saldo real da conta para começar.';
  $('iLab').textContent = 'Saldo investido ' + quando; $('iSaldo').textContent = brl(i.saldo);
  $('iInfo').textContent = i.ultimoAjuste ? `Atualizado em ${br(i.ultimoAjuste.data)}. Use "Atualizar saldo" de vez em quando para incluir os rendimentos.` : 'Registre os aportes e, de vez em quando, atualize o saldo com o valor da corretora (inclui rendimentos).';
  // extrato do mês com saldo corrido
  $('extTit').textContent = 'Extrato da conta em ' + mesNome(mes);
  const antes = X.saldoEm(ev, 'corrente', addDays(ini, -1)).saldo;
  const linha = e => {
    const r = e.ref, isMov = e.origem === 'mov';
    const meta = isMov ? [br(e.data), r.lancado_por ? nome(r.lancado_por) : ''].filter(Boolean).join(' · ') : [br(e.data), r.categoria, FORMAS[r.forma] || (r.tipo === 'entrada' ? 'Entrada' : ''), nome(r.quem)].filter(Boolean).join(' · ');
    const dl = e.set != null ? `ajuste ${e.delta >= 0 ? '+' : '−'} ${brl(Math.abs(e.delta))}` : `${e.delta >= 0 ? '+' : '−'} ${brl(Math.abs(e.delta))}`;
    return `<li class="${e.set != null ? 'aj' : ''}"><div class="d"><b>${esc(e.desc || '')}</b><small>${esc(meta)}</small></div><span class="v${e.delta > 0 ? ' ok' : ''}">${esc(dl)}<span class="sd">saldo ${esc(brl(e.saldo))}</span></span>${isMov ? `<button class="x" data-mv="${esc(r.id)}" aria-label="Apagar">×</button>` : '<span></span>'}</li>`;
  };
  const ec = doMes.filter(e => e.conta === 'corrente');
  $('extrato').innerHTML = `<li><div class="d"><b>Saldo no início de ${esc(mesNome(mes))}</b></div><span class="v">${esc(brl(antes))}</span><span></span></li>` + (ec.length ? ec.map(linha).join('') : '<p class="muted">Nenhuma movimentação na conta neste mês.</p>');
  const ei = ev.filter(e => e.conta === 'investimento').slice(-30).reverse();
  $('invList').innerHTML = ei.length ? ei.map(linha).join('') : '<p class="muted">Nenhum aporte registrado ainda.</p>';
}
async function onMovDel(e) {
  const b = e.target.closest('[data-mv]'); if (!b) return;
  const m = movs.find(x => x.id === b.dataset.mv); if (!m) return;
  const { error } = await sb.from('contas_mov').delete().eq('id', m.id);
  if (error) return fail(error, 'apagar');
  loadConta(); toast('Movimentação apagada.', async () => { const { error: e2 } = await sb.from('contas_mov').insert(m); if (e2) fail(e2, 'desfazer'); else loadConta(); });
}
$('extrato').onclick = onMovDel; $('invList').onclick = onMovDel;
async function addMov(row, msg) {
  const { error } = await sb.from('contas_mov').insert({ ...row, lancado_por: me.id });
  if (error) { fail(error, 'registrar'); return false; }
  toast(msg); await loadConta(); return true;
}
$('ajCF').onsubmit = async e => {
  e.preventDefault();
  const v = X.parseNum($('ajCValor').value); if (!isFinite(v)) return toast('Digite o saldo (pode ser negativo, com "-").');
  const antes = X.saldoEm(ev, 'corrente', today()).saldo, dif = v - antes;
  if (await addMov({ conta: 'corrente', tipo: 'ajuste', valor: v, data: today(), descricao: 'Ajuste de saldo' }, Math.abs(dif) < 0.01 ? 'Saldo conferido — já estava certo.' : `Saldo ajustado (${dif > 0 ? '+' : '−'}${brl(Math.abs(dif))} de diferença).`)) { $('ajCValor').value = ''; if (mes !== today().slice(0, 7)) { mes = today().slice(0, 7); goMonth(0); } }
};
$('pgF').onsubmit = async e => {
  e.preventDefault();
  const v = X.parseNum($('pgValor').value); if (!(v > 0)) return toast('Digite o valor pago.');
  if (await addMov({ conta: 'corrente', tipo: 'pagamento_fatura', valor: v, data: $('pgData').value || today(), cartao: $('pgCartao').value, descricao: 'Fatura ' + $('pgCartao').value }, `Pagamento de ${brl(v)} registrado.`)) $('pgValor').value = '';
};
function renderInvForm() {
  [...$('invTipo').children].forEach(b => b.classList.toggle('on', b.dataset.i === invTipo));
  $('invHelp').textContent = { aporte: 'Dinheiro que foi para o investimento.', resgate: 'Dinheiro que saiu do investimento.', ajuste: 'Informe o saldo total que aparece na corretora/banco hoje. A diferença (rendimentos) fica registrada.' }[invTipo];
  $('invContaRow').hidden = invTipo === 'ajuste';
  $('invContaLab').textContent = invTipo === 'aporte' ? 'Saiu da conta conjunta' : 'Voltou para a conta conjunta';
  $('invGo').textContent = { aporte: 'Registrar aporte', resgate: 'Registrar resgate', ajuste: 'Atualizar saldo investido' }[invTipo];
  $('invValor').placeholder = invTipo === 'ajuste' ? 'Saldo total investido hoje' : 'Valor';
}
$('invTipo').onclick = e => { const b = e.target.closest('button'); if (b) { invTipo = b.dataset.i; renderInvForm(); } };
$('invF').onsubmit = async e => {
  e.preventDefault();
  const v = X.parseNum($('invValor').value); if (!(v >= 0) || (invTipo !== 'ajuste' && !(v > 0))) return toast('Digite um valor válido.');
  const d = $('invData').value || today(), desc = $('invDesc').value.trim();
  const ok = await addMov({ conta: 'investimento', tipo: invTipo, valor: v, data: d, descricao: desc || null, da_conta: $('invConta').checked },
    invTipo === 'ajuste' ? 'Saldo investido atualizado.' : `${invTipo === 'aporte' ? 'Aporte' : 'Resgate'} de ${brl(v)} registrado.`);
  if (ok) { $('invValor').value = ''; $('invDesc').value = ''; }
};
renderInvForm();

/* ---------- Sinaleiro dos cartões ---------- */
const EST = { baixo: ['Baixo', 'g'], controlado: ['Controlado', 'y'], excesso: ['Em excesso', 'r'] };
const luz = (estado, big) => `<span class="tl${big ? ' big' : ''}" aria-hidden="true">${['g', 'y', 'r'].map(c => `<i class="${c}${estado && EST[estado][1] === c ? ' on' : ''}"></i>`).join('')}</span>`;
const pc = v => v == null ? '—' : Math.round(v) + '%';
function renderSinal() {
  if (!me) return;
  const sg = X.calcSinal(rows, hols, PES, mes, today(), cfg.sinal || DEF.sinal, c => cicloDe(c)), nm = mesNome(mes);
  if (sg.semRenda) {
    $('sinal').innerHTML = `${luz(null)}<span><b>Sinaleiro dos cartões</b><br>Importe os holerites dos últimos meses para ativar.</span>`;
    $('dSinal').innerHTML = `<div class="sgrid">${luz(null, true)}<p>Precisa de pelo menos um holerite (de preferência os 3 últimos) para calcular a renda média e comparar com o gasto nos cartões. Importe em <a href="#importar">Importar → Holerite</a>.</p></div>`;
    return;
  }
  const [rot] = EST[sg.estado], ritmo = sg.projetando ? ` No ritmo atual, a fatura fecha em ${brl(sg.proj)} (${pc(sg.pctProj)}).` : '';
  $('sinal').innerHTML = `${luz(sg.estado)}<span><b class="st-${sg.estado}">Cartões: ${esc(rot)}</b> · ${esc(brl(sg.gasto))} na fatura de ${esc(nm)} = ${esc(pc(sg.pct))} da renda média (${esc(brl(sg.renda))}).${esc(ritmo)}</span>`;
  const max = Math.max(sg.excesso * 1.6, (sg.pctProj || 0) * 1.08, (sg.pct || 0) * 1.08, 10);
  const x = v => Math.min(100, v / max * 100).toFixed(1) + '%';
  const comps = [...new Set(sg.porPessoa.flatMap(p => p.comps))].sort().map(c => mesNome(c, { month: 'short' }).replace('.', ''));
  $('dSinal').innerHTML = `<div class="sgrid">${luz(sg.estado, true)}<p><b class="st-${sg.estado}" style="font-size:20px">${esc(rot)}</b><br>Faturas de ${esc(nm)}: <b>${esc(brl(sg.gasto))}</b>, ou ${esc(pc(sg.pct))} da renda líquida média de ${esc(brl(sg.renda))} (holerites de ${esc(comps.join(', '))}).${esc(ritmo)}</p></div>
    <div class="gwrap"><div class="gauge"><span class="z1" style="width:${x(sg.baixo)}"></span><span class="z2" style="width:calc(${x(sg.excesso)} - ${x(sg.baixo)})"></span><span class="z3" style="flex:1"></span></div>
      <span class="mk" style="left:${x(sg.pct || 0)}"><em>hoje ${esc(pc(sg.pct))}</em></span>
      ${sg.projetando ? `<span class="mk p" style="left:${x(sg.pctProj || 0)}"><em>ritmo ${esc(pc(sg.pctProj))}</em></span>` : ''}
      <div class="ax"><span>0%</span><span>baixo até ${sg.baixo}% · excesso acima de ${sg.excesso}%</span></div></div>
    <div class="ppl">${sg.porPessoa.map(p => `<div>${luz(p.estado)}<span><b>${esc(p.nome)}</b> · ${esc(brl(p.gasto))}${p.renda ? ` = ${esc(pc(p.pct))} da renda de ${esc(p.nome)} (${esc(brl(p.renda))})` : ' · sem holerite'}</span></div>`).join('')}</div>
    <p class="muted" style="margin-top:10px">Gastos marcados como "Casal" contam no total, mas não no individual. Os limites ficam em Ajustes.</p>`;
}

/* ---------- Lançar em tabela ---------- */
const BCOLS = ['tipo', 'data', 'descricao', 'valor', 'categoria', 'forma', 'cartao', 'parcelas', 'quem'];
let bulk = [], bulkConfirm = false;
const bNova = prev => ({ tipo: prev?.tipo || 'saida', data: prev?.data || today(), descricao: '', valor: '', categoria: '', forma: prev?.forma || forma || 'credito', cartao: prev?.cartao || ls.get('cartao', cfg.cartoes[0]), parcelas: 1, quem: prev?.quem || me.id });
const bVazia = r => !String(r.valor).trim() && !r.descricao.trim();
function bResetar(n = 8) { bulk = []; for (let i = 0; i < n; i++) bulk.push(bNova(bulk[i - 1])); bulkConfirm = false; }
function bValida(r) {
  if (bVazia(r)) return '';
  const v = X.parseNum(r.valor);
  if (!(v > 0)) return 'valor inválido';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.data)) return 'data inválida';
  if (r.tipo === 'saida' && r.forma === 'credito' && !r.cartao) return 'escolha o cartão';
  return '';
}
function renderBulk() {
  const sel = (k, i, arr, val, cls, dis) => `<select class="${cls}" data-r="${i}" data-c="${k}"${dis ? ' disabled' : ''} aria-label="${k}">${opts(arr, val)}</select>`;
  $('bulkTbl').innerHTML = `<thead><tr><th></th><th>Tipo</th><th>Data</th><th>Descrição</th><th>Valor</th><th>Categoria</th><th>Forma</th><th>Cartão</th><th>Parc.</th><th>Quem</th><th></th></tr></thead><tbody>` +
    bulk.map((r, i) => {
      const cats = r.tipo === 'saida' ? cfg.catS : cfg.catE, cat = cats.includes(r.categoria) ? r.categoria : cats[0];
      r.categoria = cat;
      const s = r.tipo === 'saida', cr = s && r.forma === 'credito', err = r.err || '', cls = [r.err ? 'bad' : '', r.dup ? 'dup' : '', s ? '' : 'ent'].filter(Boolean).join(' ');
      return `<tr class="${cls}"><td class="n">${i + 1}</td>
        <td>${sel('tipo', i, [['saida', 'Saída'], ['entrada', 'Entrada']], r.tipo, 'w-tipo')}</td>
        <td><input type="date" class="w-data" data-r="${i}" data-c="data" value="${esc(r.data)}" aria-label="Data"></td>
        <td><input class="w-desc" data-r="${i}" data-c="descricao" value="${esc(r.descricao)}" placeholder="${i === 0 ? 'ex.: Mercado' : ''}" aria-label="Descrição">${err || r.dup ? `<small class="msg">${esc(err || 'já existe: ' + r.dup)}</small>` : ''}</td>
        <td><input class="w-val" data-r="${i}" data-c="valor" inputmode="decimal" value="${esc(r.valor)}" placeholder="${i === 0 ? '0,00' : ''}" aria-label="Valor"></td>
        <td>${sel('categoria', i, cats, cat, 'w-cat')}</td>
        <td>${sel('forma', i, Object.entries(FORMAS), r.forma, 'w-forma', !s)}</td>
        <td>${sel('cartao', i, cfg.cartoes, r.cartao, 'w-card', !cr)}</td>
        <td>${sel('parcelas', i, Array.from({ length: 12 }, (_, k) => [String(k + 1), k ? (k + 1) + 'x' : '1x']), String(r.parcelas), 'w-parc', !cr)}</td>
        <td>${sel('quem', i, [...PES.map(p => [p.id, p.nome]), ['casal', 'Casal']], r.quem, 'w-quem')}</td>
        <td><button type="button" class="x" data-del="${i}" aria-label="Remover linha">×</button></td></tr>`;
    }).join('') + '</tbody>';
  bResumo();
}
function bResumo() {
  const ok = bulk.filter(r => !bVazia(r) && !bValida(r)), bad = bulk.filter(r => !bVazia(r) && bValida(r));
  const sai = ok.filter(r => r.tipo === 'saida').reduce((s, r) => s + X.parseNum(r.valor), 0), ent = ok.filter(r => r.tipo === 'entrada').reduce((s, r) => s + X.parseNum(r.valor), 0);
  $('bulkSum').innerHTML = `<b>${ok.length}</b> linha${ok.length === 1 ? '' : 's'} pronta${ok.length === 1 ? '' : 's'} · saídas <b>${esc(brl(sai))}</b> · entradas <b>${esc(brl(ent))}</b>${bad.length ? ` · <span class="neg">${bad.length} com erro</span>` : ''}`;
  const dups = bulk.filter(r => r.dup && !bVazia(r)).length;
  $('bulkGo').textContent = bulkConfirm && dups ? `Lançar mesmo assim (${dups} parece${dups > 1 ? 'm' : ''} repetido${dups > 1 ? 's' : ''})` : `Lançar ${ok.length || ''} linha${ok.length === 1 ? '' : 's'}`.replace('  ', ' ');
  $('bulkGo').disabled = !ok.length;
}
// converte um valor colado/digitado para o formato da coluna
function bConverter(c, v, r) {
  v = String(v ?? '').trim();
  const low = semAcento(v);
  if (c === 'tipo') return /^e|entr|receb|credito em conta|\+/.test(low) ? 'entrada' : 'saida';
  if (c === 'data') return X.normDate(v, today().slice(0, 7)) || r.data;
  if (c === 'valor') { const n = X.parseNum(v); if (isFinite(n) && n < 0) { r.tipo = 'saida'; return String(-n).replace('.', ','); } return v; }
  if (c === 'categoria') { const outra = r.tipo === 'saida' ? cfg.catE : cfg.catS, achou = outra.find(x => semAcento(x) === low); if (achou && !(r.tipo === 'saida' ? cfg.catS : cfg.catE).some(x => semAcento(x) === low)) { r.tipo = r.tipo === 'saida' ? 'entrada' : 'saida'; return achou; } const cats = r.tipo === 'saida' ? cfg.catS : cfg.catE; return cats.find(x => semAcento(x) === low) || cats.find(x => low && semAcento(x).startsWith(low)) || cats.find(x => low.length >= 3 && semAcento(x).includes(low)) || X.categoriaSugerida(v, '', cats); }
  if (c === 'forma') return /cart|cred/.test(low) ? 'credito' : /deb|conta/.test(low) ? 'debito' : /pix/.test(low) ? 'pix' : /dinh|esp/.test(low) ? 'dinheiro' : r.forma;
  if (c === 'cartao') return cfg.cartoes.find(x => semAcento(x) === low) || cfg.cartoes.find(x => low && semAcento(x).includes(low)) || r.cartao;
  if (c === 'parcelas') { const m = low.match(/(\d{1,2})/); return m ? Math.min(12, Math.max(1, Number(m[1]))) : 1; }
  if (c === 'quem') return /casal|ambos|nos dois|os dois/.test(low) ? 'casal' : (pessoaPorNome(v) || r.quem);
  return v;
}
$('bulkTbl').addEventListener('input', e => {
  const el = e.target, r = bulk[Number(el.dataset.r)]; if (!r) return;
  r[el.dataset.c] = el.value; r.err = ''; r.dup = ''; bulkConfirm = false;
  if (Number(el.dataset.r) === bulk.length - 1 && !bVazia(r)) { bulk.push(bNova(r)); renderBulk(); const n = document.querySelector(`#bulkTbl [data-r="${el.dataset.r}"][data-c="${el.dataset.c}"]`); if (n) { n.focus(); if (n.setSelectionRange && n.type !== 'date') n.setSelectionRange(n.value.length, n.value.length); } }
  else bResumo();
});
$('bulkTbl').addEventListener('change', e => {
  const el = e.target; if (el.tagName !== 'SELECT') return;
  const r = bulk[Number(el.dataset.r)]; r[el.dataset.c] = el.dataset.c === 'parcelas' ? Number(el.value) : el.value;
  if (el.dataset.c === 'forma' && el.value === 'credito') ls.set('forma', 'credito');
  if (el.dataset.c === 'cartao') ls.set('cartao', el.value);
  renderBulk();
});
$('bulkTbl').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; bulk.splice(Number(b.dataset.del), 1); if (!bulk.length) bulk.push(bNova()); renderBulk(); });
$('bulkTbl').addEventListener('paste', e => {
  const el = e.target; if (!el.dataset || el.dataset.r == null) return;
  const txt = (e.clipboardData || window.clipboardData).getData('text');
  if (!/[\t\n]/.test(txt.trim())) return; // colagem simples: deixa o navegador colar
  e.preventDefault();
  const linhas = txt.replace(/\r/g, '').split('\n').filter(l => l.trim()).map(l => l.split('\t'));
  let r0 = Number(el.dataset.r); const c0 = BCOLS.indexOf(el.dataset.c);
  // ignora uma linha de cabeçalho colada junto
  if (linhas.length > 1 && linhas[0].some(c => /^(data|valor|descri|tipo|categoria)/i.test(c.trim()))) linhas.shift();
  linhas.forEach((cells, k) => {
    while (bulk.length <= r0 + k) bulk.push(bNova(bulk[bulk.length - 1]));
    const r = bulk[r0 + k];
    cells.forEach((v, j) => { const c = BCOLS[c0 + j]; if (c) r[c] = bConverter(c, v, r); });
    r.err = ''; r.dup = '';
  });
  if (!bVazia(bulk[bulk.length - 1])) bulk.push(bNova(bulk[bulk.length - 1]));
  bulkConfirm = false; renderBulk(); toast(`${linhas.length} linha${linhas.length > 1 ? 's' : ''} colada${linhas.length > 1 ? 's' : ''}. Confira as colunas antes de lançar.`);
});
$('bulkOpen').onclick = () => { if (!bulk.length) bResetar(); $('bulkBox').hidden = false; $('f').hidden = true; $('bulkOpen').parentElement.hidden = true; renderBulk(); };
$('bulkClose').onclick = () => { $('bulkBox').hidden = true; $('f').hidden = false; $('bulkOpen').parentElement.hidden = false; };
$('bulkAdd').onclick = () => { for (let i = 0; i < 5; i++) bulk.push(bNova(bulk[bulk.length - 1])); renderBulk(); };
$('bulkClear').onclick = () => { bResetar(); renderBulk(); };
$('bulkGo').onclick = async () => {
  let erros = 0; bulk.forEach(r => { r.err = bValida(r); if (r.err) erros++; });
  const prontas = bulk.filter(r => !bVazia(r) && !r.err);
  if (erros) { renderBulk(); return toast(`${erros} linha${erros > 1 ? 's' : ''} com erro — corrija ou remova.`); }
  if (!prontas.length) return;
  const btn = $('bulkGo'); btn.disabled = true;
  try {
    if (!bulkConfirm) {
      // mesmo tipo, valor e dia já lançado?
      const ds = prontas.map(r => r.data).sort();
      const { data, error } = await sb.from('lancamentos').select('tipo,valor,data,descricao').gte('data', ds[0]).lte('data', ds[ds.length - 1]);
      if (error) throw error;
      let n = 0;
      prontas.forEach(r => { const v = X.parseNum(r.valor), d = (data || []).find(x => x.tipo === r.tipo && x.data === r.data && Math.abs(Number(x.valor) - v) < 0.015); r.dup = d ? `"${d.descricao}" com o mesmo valor neste dia` : ''; if (d) n++; });
      if (n) { bulkConfirm = true; renderBulk(); btn.disabled = false; return toast(`${n} linha${n > 1 ? 's parecem' : ' parece'} já lançada${n > 1 ? 's' : ''} (em amarelo). Remova ou confirme.`); }
    }
    const batch = [];
    for (const r of prontas) {
      const valor = X.parseNum(r.valor), s = r.tipo === 'saida', cr = s && r.forma === 'credito', n = cr ? Number(r.parcelas) || 1 : 1;
      const desc = r.descricao.trim() || r.categoria, cents = Math.round(valor * 100), part = Math.floor(cents / n), grupo = n > 1 ? crypto.randomUUID() : null;
      for (let k = 0; k < n; k++) batch.push({ tipo: r.tipo, valor: (k === n - 1 ? cents - part * (n - 1) : part) / 100, data: shiftDate(r.data, k), descricao: n > 1 ? `${desc} (${k + 1}/${n})` : desc, categoria: r.categoria, quem: r.quem, forma: s ? r.forma : null, cartao: cr ? r.cartao : null, parcela: n > 1 ? `${k + 1}/${n}` : null, grupo, origem: 'tabela', lancado_por: me.id });
    }
    const { error } = await sb.from('lancamentos').insert(batch);
    if (error) throw error;
    toast(`${prontas.length} lançamento${prontas.length > 1 ? 's' : ''} salvo${prontas.length > 1 ? 's' : ''}${batch.length > prontas.length ? ` (${batch.length} com as parcelas)` : ''}.`);
    bResetar(); renderBulk(); refreshAll();
  } catch (er) { fail(er, 'lançar a tabela'); }
  finally { btn.disabled = !bulk.some(r => !bVazia(r)); }
};

/* ---------- navegação ---------- */
const VIEWS = ['lancar', 'painel', 'conta', 'mes', 'importar', 'ajustes'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'lancar';
  VIEWS.forEach(k => $('v-' + k).classList.toggle('on', k === v));
  [...$('tabs').children].forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) location.hash = b.dataset.v; };
addEventListener('hashchange', route);
$('flQuem').onchange = render; $('flForma').onchange = render;
const goMonth = k => { mes = addMonths(mes, k); rows = []; render(); loadMonth(); loadDash(); loadConta(); };
$('prev').onclick = () => goMonth(-1);
$('next').onclick = () => goMonth(1);
$('csv').onclick = () => {
  const head = ['data', 'tipo', 'descricao', 'categoria', 'quem', 'forma', 'cartao', 'valor', 'conferido', 'lancado_por'];
  const body = [...rows].sort((a, b) => a.data.localeCompare(b.data)).map(r => [r.data, r.tipo, r.descricao, r.categoria, nome(r.quem), FORMAS[r.forma] || '', r.cartao, String(r.valor).replace('.', ','), r.conferido ? 'sim' : '', nome(r.lancado_por)]);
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
