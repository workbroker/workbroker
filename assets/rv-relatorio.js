// Relatório de ações e FIIs: a parte de renda variável Brasil da carteira do cliente (PDF de performance ou à mão).
// Dados públicos: rvhist.json (retornos semanais e proventos de 12 meses), radar.json, fiis.json, radar_mundo.json,
// proventos.json e macro.json. A carteira fica só na aba (sessionStorage); as recomendações do research que o
// assessor digita ficam no navegador (rw_rv_research). Nada é enviado a servidor.
const $ = id => document.getElementById(id);
const num2 = (v, d = 2) => Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const sp = (v, d = 2) => Number.isFinite(v) ? (v >= 0 ? '+' : '−') + num2(Math.abs(v), d) + '%' : '—';
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesAno = m => `${MES3[+m.slice(5) - 1]}/${m.slice(2, 4)}`;
const TICKER = /^[A-Z]{4}\d{1,2}$/;
const REC = { compra: 'Compra', neutro: 'Neutro', venda: 'Venda', sem: 'Sem cobertura' };
// consenso dos analistas no Yahoo Finance (recommendationKey)
const CONS = { strong_buy: { t: 'Compra forte', curto: 'compra', c: 'compra' }, buy: { t: 'Compra', curto: 'compra', c: 'compra' }, hold: { t: 'Neutro', curto: 'neutro', c: 'neutro' },
  underperform: { t: 'Abaixo da média', curto: 'venda', c: 'venda' }, sell: { t: 'Venda', curto: 'venda', c: 'venda' } };
// curva de 12 meses (base 100) a partir dos retornos semanais
function curva(h) {
  if (!h || !h.r) return [];
  const out = [100]; let v = 100;
  h.r.slice(1).forEach(r => { if (r != null) v *= 1 + r / 10000; out.push(v); });
  return out;
}
function sparkSVG(h) {
  const cv = curva(h); if (cv.length < 3) return '—';
  const mn = Math.min(...cv), mx = Math.max(...cv), W = 110, H = 30;
  const pts = cv.map((v, k) => `${(k / (cv.length - 1) * W).toFixed(1)},${((1 - (v - mn) / ((mx - mn) || 1)) * (H - 4) + 2).toFixed(1)}`).join(' ');
  const y100 = ((1 - (100 - mn) / ((mx - mn) || 1)) * (H - 4) + 2).toFixed(1);
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><line x1="0" x2="${W}" y1="${y100}" y2="${y100}" stroke="#ccd" stroke-dasharray="3 3"/><polyline fill="none" stroke="${cv[cv.length - 1] >= 100 ? '#0B7A54' : '#C93434'}" stroke-width="2" stroke-linejoin="round" points="${pts}"/></svg>`;
}
const linksAnalise = x => {
  const t = x.tk.toLowerCase(), base = x.i.tipo === 'FII' ? 'fiis' : x.i.tipo === 'ETF' ? 'etfs' : x.i.tipo === 'BDR' ? 'bdrs' : 'acoes';
  return `<a href="https://investidor10.com.br/${base}/${t}/" target="_blank" rel="noopener">Investidor10</a> · <a href="https://investnews.com.br/?s=${encodeURIComponent(x.tk)}" target="_blank" rel="noopener">InvestNews</a>`;
};

let D = { hist: null, radar: null, fiis: null, mundo: null, prov: null, cdi: 13.65 };
let S = Object.assign({ ativos: [], dataRef: '', avisos: [] }, sessao.get('rw_rvrel', {}));
let R = Object.assign({ fonte: '', itens: {} }, store.get('rw_rv_research', {}));
let A = null;   // última análise
const salvarS = () => sessao.set('rw_rvrel', S);
const salvarR = () => store.set('rw_rv_research', R);

/* ---------- informações de cada papel ---------- */
function info(tk) {
  const r = D.radar || {}, f = (D.fiis && D.fiis.f) || {}, h = (D.hist && D.hist.s) || {};
  const ac = [...(r.acoes || []), ...(r.outras || [])].find(x => x.tk === tk);
  const etf = ((D.mundo && D.mundo.b3etf) || []).find(x => x.tk === tk);
  const fii = f[tk] || ((r.fiis || []).find(x => x.tk === tk) ? {} : null);
  let tipo = 'Ação', setor = '';
  if (fii) { tipo = 'FII'; setor = 'FII · ' + (fii.seg || 'outros'); }
  else if (etf) { tipo = 'ETF'; setor = 'ETF · ' + (etf.cat || 'outros'); }
  else if (/3[2-5]$|39$/.test(tk)) { tipo = 'BDR'; setor = 'BDR'; }
  else setor = limparSetor(ac && ac.setor);
  const preco = (h[tk] && h[tk].p) || (ac && ac.preco) || (fii && fii.p) || (etf && etf.p) || null;
  return { tk, tipo, setor, preco, nome: (ac && ac.nome) || (etf && etf.nome) || (fii && fii.nome) || '', ac, fii, etf, h: h[tk] || null };
}
function conhecido(tk) {   // código negociado na B3 que está nas listas de ações, FIIs ou ETFs do site
  const r = D.radar || {};
  return [...(r.acoes || []), ...(r.outras || []), ...(r.fiis || []), ...((D.mundo && D.mundo.b3etf) || [])].some(x => x.tk === tk) || !!((D.fiis && D.fiis.f) || {})[tk];
}
function limparSetor(s) {
  if (!s) return 'Outros';
  s = s.replace(/\s*\(.*?\)\s*/g, ' ').replace(/^Emp\.? Adm\.? Part\.?\s*-\s*/i, '').trim();
  return s.length > 34 ? s.slice(0, 32) + '…' : s;
}

/* ---------- carteira ---------- */
function renderLista() {
  $('lista').innerHTML = S.ativos.map(a => {
    const i = info(a.tk);
    return `<div class="rva" data-id="${a.id}">
      <div><input data-k="tk" value="${esc(a.tk)}" maxlength="6" placeholder="PETR4" aria-label="Código" style="text-transform:uppercase"><small>${a.tk ? esc(i.tipo + (i.preco ? ' · R$ ' + num2(i.preco) : ' · sem cotação')) : ''}</small></div>
      <div><input data-k="qtd" inputmode="numeric" value="${esc(a.qtd ?? '')}" aria-label="Quantidade"></div>
      <div><input data-k="saldo" inputmode="decimal" value="${a.saldo != null && a.saldo !== '' ? esc(num2(+a.saldo)) : ''}" placeholder="${i.preco && a.qtd ? num2(i.preco * a.qtd) : 'auto'}" aria-label="Saldo"></div>
      <div><input data-k="rentMes" inputmode="decimal" value="${a.rentMes != null && a.rentMes !== '' ? esc(num2(+a.rentMes)) : ''}" aria-label="Rentabilidade no mês"></div>
      <div><input data-k="rentAno" inputmode="decimal" value="${a.rentAno != null && a.rentAno !== '' ? esc(num2(+a.rentAno)) : ''}" aria-label="Rentabilidade no ano"></div>
      <button type="button" class="ghost ico rm" aria-label="Remover" style="width:34px;height:34px;padding:0">✕</button>
    </div>`;
  }).join('') || '<p class="note">Nenhum papel ainda.</p>';
}
$('lista').addEventListener('change', e => {
  const row = e.target.closest('.rva'), k = e.target.dataset.k; if (!row || !k) return;
  const a = S.ativos.find(x => x.id === row.dataset.id);
  if (k === 'tk') a.tk = e.target.value.toUpperCase().trim();
  else if (k === 'qtd') a.qtd = parseInt(String(e.target.value).replace(/\D/g, ''), 10) || null;
  else { const v = parseNum(e.target.value); a[k] = Number.isFinite(v) ? v : null; }
  salvarS(); renderLista(); tudo();
});
$('lista').addEventListener('click', e => {
  if (!e.target.closest('.rm')) return;
  const id = e.target.closest('.rva').dataset.id;
  S.ativos = S.ativos.filter(x => x.id !== id); salvarS(); renderLista(); tudo();
});
$('btnAdd').onclick = () => { S.ativos.push({ id: uid(), tk: '', qtd: null, saldo: null, rentMes: null, rentAno: null }); salvarS(); renderLista(); };
$('btnLimpar').onclick = () => { if (!S.ativos.length || confirm('Apagar a carteira desta tela?')) { S = { ativos: [], dataRef: '', avisos: [] }; salvarS(); renderLista(); $('importInfo').innerHTML = ''; tudo(); } };

async function importarPDF(file) {
  if (!file) return;
  $('importInfo').innerHTML = '<p class="note">⏳ Lendo o PDF…</p>';
  try {
    const r = await XPParser.parse(await file.arrayBuffer(), file.name);
    const ignorados = [];
    const ativos = [];
    for (const a of r.ativos) {
      if (a.sintetico) continue;
      const nome = String(a.nome || '').trim(), m = nome.match(/^([A-Z]{4}\d{1,2})\b/);
      const ehRV = a.classe === 'rvbr' || a.classe === 'fl' || (m && (/renda vari|fundos listados|imobili/i.test(a.estrategia) || conhecido(m[1])));
      if (!ehRV) continue;
      if (!m || /collar|coe|bidirecional|estrutura|op[cç][aã]o|termo/i.test(nome)) { ignorados.push(nome); continue; }
      const prev = ativos.find(x => x.tk === m[1]);
      if (prev) { prev.saldo += a.saldo; prev.qtd = (prev.qtd || 0) + (a.qtd || 0); continue; }
      ativos.push({ id: uid(), tk: m[1], qtd: a.qtd, saldo: a.saldo, rentMes: a.rentMes, rentAno: a.rentAno });
    }
    S = { ativos, dataRef: r.dataRef || '', avisos: [] };
    salvarS(); renderLista();
    $('importInfo').innerHTML = `<p class="note">✅ ${ativos.length} papéis de renda variável lidos${r.dataRef ? ` (posição de ${esc(r.dataRef)})` : ''}. Os demais investimentos do PDF não entram neste relatório.${ignorados.length ? ` Ficaram de fora por não terem código de negociação na bolsa (fundos, estruturas como Collar): ${esc(ignorados.join(', '))}.` : ''}</p>`;
    tudo();
  } catch (e) {
    console.error(e);
    $('importInfo').innerHTML = `<p class="note bad">❌ ${esc(e.message || 'Não foi possível ler o PDF.')}</p>`;
  }
}
$('drop').onclick = () => $('pdfFile').click();
$('pdfFile').onchange = e => { importarPDF(e.target.files[0]); e.target.value = ''; };
['dragover', 'dragenter'].forEach(ev => $('drop').addEventListener(ev, e => { e.preventDefault(); $('drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => $('drop').addEventListener(ev, e => { e.preventDefault(); $('drop').classList.remove('over'); }));
$('drop').addEventListener('drop', e => importarPDF(e.dataTransfer.files[0]));

/* ---------- research (cadastro do assessor) ---------- */
function renderResearch() {
  const daCarteira = [...new Set(S.ativos.map(a => a.tk).filter(t => TICKER.test(t)))];
  const outros = Object.keys(R.itens).filter(t => !daCarteira.includes(t)).sort();
  const linha = tk => { const r = R.itens[tk] || {}; return `<div class="res" data-tk="${esc(tk)}">
      <div class="tk">${esc(tk)}</div>
      <select data-k="rec" aria-label="Recomendação de ${esc(tk)}">${Object.entries(REC).map(([k, t]) => `<option value="${k}" ${(r.rec || 'sem') === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <input data-k="alvo" inputmode="decimal" placeholder="Preço-alvo R$" value="${r.alvo ? esc(num2(r.alvo)) : ''}" aria-label="Preço-alvo de ${esc(tk)}">
      <input data-k="txt" maxlength="90" placeholder="Comentário curto (opcional)" value="${esc(r.txt || '')}" aria-label="Comentário de ${esc(tk)}">
      <button type="button" class="ghost rm" aria-label="Apagar ${esc(tk)}" style="width:34px;height:34px;padding:0">✕</button></div>`; };
  $('resLista').innerHTML = (daCarteira.length ? '<p class="note" style="margin:4px 0">Papéis desta carteira</p>' + daCarteira.map(linha).join('') : '') +
    (outros.length ? '<p class="note" style="margin:12px 0 4px">Outros papéis cadastrados</p>' + outros.map(linha).join('') : '');
  $('resFonte').value = R.fonte || '';
  const n = Object.values(R.itens).filter(x => x.rec && x.rec !== 'sem').length, falta = daCarteira.filter(t => !R.itens[t] || !R.itens[t].rec || R.itens[t].rec === 'sem').length;
  $('resPrev').textContent = `${n} papéis cadastrados${daCarteira.length ? ` · ${falta ? falta + ' desta carteira sem recomendação' : 'carteira toda coberta'}` : ''}`;
}
$('resLista').addEventListener('change', e => {
  const row = e.target.closest('.res'), k = e.target.dataset.k; if (!row || !k) return;
  const tk = row.dataset.tk, it = R.itens[tk] || (R.itens[tk] = {});
  if (k === 'alvo') { const v = parseNum(e.target.value); it.alvo = Number.isFinite(v) && v > 0 ? v : null; } else it[k] = e.target.value;
  it.data = new Date().toISOString().slice(0, 10);
  salvarR(); renderResearch(); tudo();
});
$('resLista').addEventListener('click', e => {
  if (!e.target.closest('.rm')) return;
  delete R.itens[e.target.closest('.res').dataset.tk]; salvarR(); renderResearch(); tudo();
});
$('resFonte').addEventListener('input', e => { R.fonte = e.target.value; salvarR(); clearTimeout(tImg); tImg = setTimeout(gerarImagem, 400); });
$('btnResAdd').onclick = () => {
  const tk = (prompt('Código do papel (ex.: PETR4)') || '').toUpperCase().trim();
  if (!TICKER.test(tk)) return;
  R.itens[tk] = R.itens[tk] || { rec: 'compra' }; salvarR(); renderResearch(); tudo();
};

/* ---------- análise ---------- */
function analisar() {
  const cdi = D.cdi || 13.65;
  const lin = S.ativos.filter(a => TICKER.test(a.tk)).map(a => {
    const i = info(a.tk);
    const saldo = Number.isFinite(+a.saldo) && a.saldo !== null && a.saldo !== '' ? +a.saldo : (i.preco && a.qtd ? i.preco * a.qtd : 0);
    const qtd = a.qtd || (i.preco ? Math.round(saldo / i.preco) : 0);
    return { ...a, i, saldo, qtd };
  }).filter(x => x.saldo > 0);
  if (!lin.length) return null;
  const total = lin.reduce((s, x) => s + x.saldo, 0);
  lin.forEach(x => { x.w = x.saldo / total; });
  lin.sort((a, b) => b.saldo - a.saldo);

  // diversificação
  const agrupa = f => { const m = {}; lin.forEach(x => { const k = f(x); m[k] = (m[k] || 0) + x.w; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const classes = agrupa(x => ({ 'Ação': 'Ações', 'FII': 'FIIs', 'ETF': 'ETFs', 'BDR': 'BDRs' }[x.i.tipo]));
  const setores = agrupa(x => x.i.setor);
  const efetivo = 1 / lin.reduce((s, x) => s + x.w * x.w, 0);

  // risco: retornos semanais com os pesos de hoje
  let beta = NaN, vol = NaN, ret12 = NaN, sharpe = NaN, cobertura = 0, ibov = {};
  const H = D.hist;
  if (H && H.ibov) {
    const rm = H.ibov.r, n = rm.length, rp = [];
    cobertura = lin.filter(x => x.i.h).reduce((s, x) => s + x.w, 0);
    for (let t = 1; t < n; t++) {
      let soma = 0, pw = 0;
      lin.forEach(x => { const v = x.i.h && x.i.h.r[t]; if (v != null) { soma += x.w * v / 10000; pw += x.w; } });
      rp.push(pw > 0.5 && rm[t] != null ? [soma / pw, rm[t] / 10000] : null);
    }
    const pares = rp.filter(Boolean);
    if (pares.length >= 26) {
      const mp = pares.reduce((s, p) => s + p[0], 0) / pares.length, mm = pares.reduce((s, p) => s + p[1], 0) / pares.length;
      let cov = 0, vm = 0, vp = 0;
      pares.forEach(([p, m]) => { cov += (p - mp) * (m - mm); vm += (m - mm) ** 2; vp += (p - mp) ** 2; });
      beta = cov / vm;
      vol = Math.sqrt(vp / (pares.length - 1)) * Math.sqrt(52) * 100;
      ret12 = (pares.reduce((s, p) => s * (1 + p[0]), 1) - 1) * 100;
      sharpe = (ret12 - cdi) / vol;
      const volI = Math.sqrt(vm / (pares.length - 1)) * Math.sqrt(52) * 100, retI = (pares.reduce((s, p) => s * (1 + p[1]), 1) - 1) * 100;
      ibov = { vol: volI, ret12: retI, sharpe: (retI - cdi) / volI };
    }
  }
  // rentabilidade do cliente (PDF): média pelos pesos de hoje
  const comAno = lin.filter(x => Number.isFinite(+x.rentAno) && x.rentAno !== null);
  const coberturaAno = comAno.reduce((s, x) => s + x.w, 0);
  const rentAno = comAno.length ? comAno.reduce((s, x) => s + x.w * x.rentAno, 0) / comAno.reduce((s, x) => s + x.w, 0) : NaN;
  const comMes = lin.filter(x => Number.isFinite(+x.rentMes) && x.rentMes !== null);
  const rentMes = comMes.length ? comMes.reduce((s, x) => s + x.w * x.rentMes, 0) / comMes.reduce((s, x) => s + x.w, 0) : NaN;
  const ibovAno = D.hist && D.hist.ibov && Number.isFinite(D.hist.ibov.ano) ? D.hist.ibov.ano : NaN;

  // projeção de proventos nos próximos 12 meses
  const hoje = new Date(), meses = [];
  for (let k = 1; k <= 12; k++) { const d = new Date(hoje.getFullYear(), hoje.getMonth() + k, 1); meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  const proj = Object.fromEntries(meses.map(m => [m, { acoes: 0, fiis: 0 }]));
  const anunciados = [];
  const hojeIso = hoje.toISOString().slice(0, 10);
  lin.forEach(x => {
    const lado = x.i.tipo === 'FII' ? 'fiis' : 'acoes';
    const vistos = new Set();
    const anunc = ((D.prov && D.prov.p) || []).filter(p => p.tk === x.tk && p.pag && p.pag >= hojeIso && p.valor > 0)
      .filter(p => { const k = `${p.tipo}|${p.pag}|${(+p.valor).toFixed(4)}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
    const mesesAnunc = new Set();
    anunc.forEach(p => { const m = p.pag.slice(0, 7); if (proj[m]) { proj[m][lado] += p.valor * x.qtd; mesesAnunc.add(m); anunciados.push({ tk: x.tk, tipo: p.tipo, valor: p.valor * x.qtd, pag: p.pag, com: p.com }); } });
    if (x.i.tipo === 'FII' && x.i.fii && Array.isArray(x.i.fii.r) && x.i.fii.r.length) {
      const ult = x.i.fii.r.slice(0, 3).map(r => r[1]).filter(v => v > 0), med = ult.length ? ult.reduce((s, v) => s + v, 0) / ult.length : 0;
      x.dy = x.i.preco ? x.i.fii.r.slice(0, 12).reduce((s, r) => s + r[1], 0) / x.i.preco * 100 : NaN;
      meses.forEach(m => { if (!mesesAnunc.has(m)) proj[m].fiis += med * x.qtd; });
    } else if (x.i.h && x.i.h.d) {
      // ações e ETFs: repete o que foi pago (data ex) no mesmo mês do último ano
      const d = x.i.h.d, corte = `${hoje.getFullYear() - 1}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
      const soma12 = Object.entries(d).filter(([m]) => m >= corte).reduce((s, [, v]) => s + v, 0);
      x.dy = x.i.preco ? soma12 / x.i.preco * 100 : NaN;
      meses.forEach(m => { const ant = `${+m.slice(0, 4) - 1}${m.slice(4)}`; if (!mesesAnunc.has(m) && d[ant]) proj[m][lado] += d[ant] * x.qtd; });
    } else if (x.i.ac && Number.isFinite(x.i.ac.dy)) x.dy = x.i.ac.dy;
  });
  const totalProv = meses.reduce((s, m) => s + proj[m].acoes + proj[m].fiis, 0);

  // research
  lin.forEach(x => {
    const r = R.itens[x.tk];
    x.rec = r && r.rec && r.rec !== 'sem' ? r.rec : null;
    x.alvo = r && r.alvo ? r.alvo : null;
    x.upside = x.alvo && x.i.preco ? (x.alvo / x.i.preco - 1) * 100 : NaN;
    x.recTxt = r && r.txt;
    x.a12 = x.i.h ? x.i.h.a12 : (x.i.ac ? x.i.ac.a12 : NaN);
    x.cons = x.i.h && x.i.h.c && CONS[x.i.h.c.k] ? x.i.h.c : null;
    x.consUp = x.cons && x.cons.alvo && x.i.preco ? (x.cons.alvo / x.i.preco - 1) * 100 : NaN;
  });

  // pontos de atenção (do mais importante para o menos)
  const P = [];
  const semEtf = lin.filter(x => x.i.tipo !== 'ETF');
  const maior = semEtf[0] || lin[0];
  if (maior.i.tipo !== 'ETF' && maior.w > 0.2) P.push({ n: 3, t: `Concentração: ${maior.tk} sozinho é ${num2(maior.w * 100, 0)}% da carteira de renda variável. Se ele cair 20%, a carteira toda cai ${num2(maior.w * 20, 1)}%.` });
  const top3 = semEtf.slice(0, 3).reduce((s, x) => s + x.w, 0);
  if (semEtf.length > 3 && top3 > 0.6 && maior.w <= 0.2) P.push({ n: 2, t: `Os 3 maiores papéis somam ${num2(top3 * 100, 0)}% da carteira.` });
  const setorMaior = setores.find(([k]) => !/^ETF/.test(k));
  if (setorMaior && setorMaior[1] > 0.35 && setores.length > 1) P.push({ n: 2, t: `Setor concentrado: ${setorMaior[0]} pesa ${num2(setorMaior[1] * 100, 0)}% da carteira.` });
  const etfs = lin.filter(x => x.i.tipo === 'ETF').reduce((s, x) => s + x.w, 0);
  if (lin.length < 5 && etfs < 0.5) P.push({ n: 2, t: `Poucos papéis (${lin.length}): o resultado depende muito de cada empresa.` });
  const vendas = lin.filter(x => x.rec === 'venda');
  if (vendas.length) P.push({ n: 3, t: `O research recomenda venda de ${vendas.map(x => x.tk).join(', ')} (${num2(vendas.reduce((s, x) => s + x.w, 0) * 100, 0)}% da carteira).` });
  const consVenda = lin.filter(x => !x.rec && x.cons && CONS[x.cons.k].c === 'venda');
  if (consVenda.length) P.push({ n: 2, t: `O consenso do mercado está negativo para ${consVenda.map(x => `${x.tk} (${x.cons.n} analistas)`).join(', ')}.` });
  const acimaAlvo = lin.filter(x => x.rec !== 'venda' && Number.isFinite(x.upside) && x.upside < 0);
  if (acimaAlvo.length) P.push({ n: 2, t: `Acima do preço-alvo do research: ${acimaAlvo.map(x => `${x.tk} (${sp(x.upside, 0)})`).join(', ')}.` });
  if (Number.isFinite(beta) && beta > 1.15) P.push({ n: 2, t: `A carteira oscila mais que a bolsa: beta de ${num2(beta)} (quando o Ibovespa cai 10%, ela tende a cair ${num2(beta * 10, 1)}%).` });
  if (Number.isFinite(sharpe) && Number.isFinite(ibov.sharpe) && sharpe < ibov.sharpe && sharpe < 0.3) P.push({ n: 2, t: `Risco × retorno: índice de Sharpe de ${num2(sharpe)} em 12 meses, contra ${num2(ibov.sharpe)} do Ibovespa.` });
  const quedas = lin.filter(x => Number.isFinite(x.a12) && x.a12 < -20);
  if (quedas.length) P.push({ n: 2, t: `Queda forte em 12 meses: ${quedas.map(x => `${x.tk} (${sp(x.a12, 0)})`).join(', ')}.` });
  const fiiPvp = lin.filter(x => x.i.tipo === 'FII' && x.i.fii && x.i.fii.vp && x.i.preco).map(x => ({ x, pvp: x.i.preco / x.i.fii.vp })).filter(o => o.pvp > 1.15 || o.pvp < 0.75);
  if (fiiPvp.length) P.push({ n: 1, t: `FIIs fora do valor patrimonial: ${fiiPvp.map(o => `${o.x.tk} P/VP ${num2(o.pvp)}`).join(', ')}.` });
  const semCob = lin.filter(x => !x.rec && x.i.tipo !== 'ETF');
  if (semCob.length && Object.keys(R.itens).length) P.push({ n: 1, t: `Sem recomendação cadastrada: ${semCob.map(x => x.tk).join(', ')}.` });
  const breve = anunciados.filter(p => p.com && p.com >= hojeIso && (new Date(p.com) - hoje) / 864e5 <= 15);
  if (breve.length) P.push({ n: 1, t: `Data com chegando: ${breve.map(p => `${p.tk} em ${p.com.slice(8, 10)}/${p.com.slice(5, 7)}`).join(', ')} (quem tiver o papel nesse dia recebe).` });
  if (!P.length) P.push({ n: 0, t: 'Nenhum ponto crítico: carteira bem distribuída para o tamanho.' });
  P.sort((a, b) => b.n - a.n);

  return { coberturaAno, lin, total, classes, setores, efetivo, beta, vol, ret12, sharpe, ibov, cobertura, rentAno, rentMes, ibovAno, meses, proj, totalProv, anunciados, pontos: P, cdi };
}

function textoBeta(b) {
  if (!Number.isFinite(b)) return '';
  const t = `Beta ${num2(b)}: mostra o quanto a carteira acompanha o Ibovespa (1 = igual à bolsa). Quando o Ibovespa sobe ou cai 10%, ela tende a subir ou cair ${num2(b * 10, 1)}%`;
  return t + (b > 1.1 ? ', ou seja, oscila mais que a bolsa.' : b < 0.9 ? ', ou seja, é mais tranquila que a bolsa.' : ', bem parecido com a bolsa.');
}
function textoSharpe(s) {
  if (!Number.isFinite(s)) return '';
  const t = `Sharpe ${num2(s)}: quanto a carteira rendeu acima do CDI para cada 1% de oscilação nos últimos 12 meses`;
  return t + (s < 0 ? ' (negativo = rendeu menos que o CDI; o risco não foi pago).' : s < 0.5 ? ' (positivo, mas baixo: o risco foi pouco recompensado).' : s < 1 ? ' (bom: o risco foi bem pago).' : ' (muito bom: retorno alto para o risco).');
}
function tagRec(x) {
  return x.rec ? `<span class="tag ${x.rec}">${REC[x.rec]}</span>` : '<span class="tag sem">—</span>';
}
function renderAnalise() {
  A = analisar();
  const out = $('out');
  if (!A) { out.innerHTML = '<p class="note">Anexe o PDF ou inclua os papéis (código e quantidade) para ver a análise.</p>'; renderMsgs(); gerarImagem(); return; }
  const a = A, maxP = Math.max(1, ...a.meses.map(m => a.proj[m].acoes + a.proj[m].fiis));
  out.innerHTML = `
    <div class="kpis">
      <div class="kpi"><span>Renda variável</span><b>${brl(a.total)}</b><small>${a.lin.length} papéis · equivale a ${num2(a.efetivo, 1)} de mesmo peso</small></div>
      <div class="kpi"><span>Rentabilidade no ano</span><b>${sp(a.rentAno)}</b><small>${Number.isFinite(a.ibovAno) ? `Ibovespa ${sp(a.ibovAno)}` : ''}${Number.isFinite(a.rentMes) ? ` · no mês ${sp(a.rentMes)}` : ''}</small></div>
      <div class="kpi"><span>Beta com o Ibovespa</span><b>${num2(a.beta)}</b><small>${Number.isFinite(a.beta) ? (a.beta > 1.1 ? 'oscila mais que a bolsa' : a.beta < 0.8 ? 'mais defensiva que a bolsa' : 'oscila parecido com a bolsa') : 'sem histórico suficiente'}</small></div>
      <div class="kpi"><span>Índice de Sharpe (12 meses)</span><b>${num2(a.sharpe)}</b><small>${Number.isFinite(a.ibov.sharpe) ? `Ibovespa ${num2(a.ibov.sharpe)} · ` : ''}retorno ${sp(a.ret12, 1)}, volatilidade ${num2(a.vol, 1)}%</small></div>
      <div class="kpi"><span>Dividendos e JCP (12 meses)</span><b>${brl(a.totalProv)}</b><small>${num2(a.totalProv / a.total * 100, 1)}% da carteira · ~${brl(a.totalProv / 12)} por mês</small></div>
    </div>
    ${Number.isFinite(a.beta) ? `<div class="avisoResp" style="border-left-color:#22105a;background:#f3f1f8;color:var(--ink);margin:0 0 14px"><b>Como ler:</b> ${esc(textoBeta(a.beta))}<br>${esc(textoSharpe(a.sharpe))}${Number.isFinite(a.ibov.sharpe) ? ` O Ibovespa teve Sharpe de ${num2(a.ibov.sharpe)} no mesmo período.` : ''}</div>` : ''}
    <h3 style="margin:8px 0 4px">Diversificação</h3>
    ${a.classes.map(([k, w]) => `<div class="barra-h"><span>${esc(k)}</span><div class="tr"><div class="fl" style="width:${(w * 100).toFixed(1)}%;background:#22105a"></div></div><b>${num2(w * 100, 0)}%</b></div>`).join('')}
    <p class="note" style="margin:10px 0 2px">Por setor</p>
    ${a.setores.slice(0, 8).map(([k, w]) => `<div class="barra-h"><span>${esc(k)}</span><div class="tr"><div class="fl" style="width:${(w * 100).toFixed(1)}%"></div></div><b>${num2(w * 100, 0)}%</b></div>`).join('')}
    <h3 style="margin:16px 0 4px">Papel a papel</h3>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Papel</th><th class="n">Saldo</th><th class="n">Peso</th><th class="n">Mês</th><th class="n">Ano</th><th class="n">12 meses</th><th>Gráfico 12m</th><th class="n">DY 12m</th><th>Research</th><th class="n">Alvo</th><th>Consenso do mercado</th><th>Análises</th></tr></thead>
      <tbody>${a.lin.map(x => `<tr><td><b>${esc(x.tk)}</b><div class="note" style="margin:0">${esc(x.i.setor)}</div></td><td class="n">${brl(x.saldo)}</td><td class="n">${num2(x.w * 100, 1)}%</td>
        <td class="n">${sp(x.rentMes)}</td><td class="n">${sp(x.rentAno)}</td><td class="n">${sp(x.a12, 1)}</td><td>${sparkSVG(x.i.h)}</td><td class="n">${Number.isFinite(x.dy) ? num2(x.dy, 1) + '%' : '—'}</td>
        <td>${tagRec(x)}${x.recTxt ? `<div class="note" style="margin:2px 0 0">${esc(x.recTxt)}</div>` : ''}</td><td class="n">${x.alvo ? `R$ ${num2(x.alvo)}<div class="note" style="margin:0">${sp(x.upside, 0)}</div>` : '—'}</td>
        <td>${x.cons ? `<span class="tag ${CONS[x.cons.k].c}">${CONS[x.cons.k].t}</span><div class="note" style="margin:2px 0 0">${x.cons.n} analista${x.cons.n > 1 ? 's' : ''}${x.cons.alvo ? ` · alvo R$ ${num2(x.cons.alvo)} (${sp(x.consUp, 0)})` : ''}</div>` : '<span class="note">—</span>'}</td>
        <td style="white-space:nowrap;font-size:12.5px">${linksAnalise(x)}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="note">Mês e ano: rentabilidade do cliente no PDF de performance. 12 meses e gráfico: variação do papel na bolsa com proventos (linha tracejada = preço de 12 meses atrás). DY: proventos pagos em 12 meses ÷ preço de hoje. Consenso do mercado: média das recomendações dos analistas que cobrem o papel e preço-alvo médio (Yahoo Finance); na imagem aparece quando você não cadastrou o research do papel. Análises: abre a página do papel no Investidor10 e a busca no InvestNews.</p>
    <h3 style="margin:16px 0 4px">Dividendos e JCP previstos nos próximos 12 meses: ${brl(a.totalProv)}</h3>
    <div class="meses">${a.meses.map(m => { const p = a.proj[m]; return `<div title="${brl(p.acoes + p.fiis)}"><small style="font-size:10px">${p.acoes + p.fiis >= 1 ? num2((p.acoes + p.fiis) / 1000, 1) + 'k' : ''}</small><i class="fii" style="height:${(p.fiis / maxP * 110).toFixed(1)}px"></i><i style="height:${(p.acoes / maxP * 110).toFixed(1)}px;border-radius:0"></i><span>${MES3[+m.slice(5) - 1]}<br>${m.slice(0, 4)}</span></div>`; }).join('')}</div>
    <p class="note">Laranja: ações e ETFs · Roxo: FIIs. ${a.anunciados.length ? `Já anunciados: ${a.anunciados.map(p => `${p.tk} ${brl(p.valor)} em ${p.pag.slice(8, 10)}/${p.pag.slice(5, 7)}`).join(', ')}. ` : ''}O resto é estimativa pelo que cada papel pagou no mesmo mês do último ano (FIIs: média dos 3 últimos rendimentos). Valores brutos; JCP tem 17,5% de IR na fonte.</p>
    <h3 style="margin:16px 0 4px">Pontos de atenção</h3>
    <ul class="atencao">${a.pontos.map(p => `<li>${p.n >= 3 ? '🔴' : p.n === 2 ? '🟠' : p.n === 1 ? '🟡' : '🟢'} ${esc(p.t)}</li>`).join('')}</ul>
    <p class="note">Beta, volatilidade e Sharpe: retornos semanais dos últimos 12 meses com os pesos de hoje (${num2(a.cobertura * 100, 0)}% da carteira com histórico), Sharpe com CDI de ${num2(a.cdi)}% ao ano. Recomendações: as que você cadastrou no passo 2. ${AVISO_SIMULACAO}</p>`;
  renderMsgs(); clearTimeout(tImg); tImg = setTimeout(gerarImagem, 200);
}
function tudo() { renderResearch(); renderAnalise(); }

/* ---------- mensagens com provocação no bom sentido ---------- */
function mensagens() {
  const a = A; if (!a) return [];
  const M = [], maior = a.lin.find(x => x.i.tipo !== 'ETF') || a.lin[0], nome = assessorNome();
  M.push({ t: 'Abrir a conversa (cliente sumido)', m: `Oi! Tudo bem? Fiz um raio-x completo da sua carteira de ações e FIIs, papel por papel, e achei algumas coisas que valem 15 minutos de conversa 👀\n\nTe mando a imagem com o resumo. Me diz qual o melhor horário essa semana para eu te explicar o que eu faria diferente?` });
  if (maior.i.tipo !== 'ETF' && maior.w > 0.2) M.push({ t: 'Concentração', m: `Uma pergunta sincera: você sabia que ${maior.tk} sozinho é ${num2(maior.w * 100, 0)}% do que você tem em bolsa? 😅\n\nSe ele cair 20%, a carteira inteira sente ${num2(maior.w * 20, 1)}%. Não estou dizendo para vender, mas vale a gente olhar junto se esse peso ainda faz sentido. Topa 15 minutos?` });
  if (a.totalProv > 0) M.push({ t: 'Renda passiva', m: `Fiz uma conta que acho que você vai gostar 💰 Com a carteira de hoje, a estimativa é de ${brl(a.totalProv)} em dividendos e JCP nos próximos 12 meses, uns ${brl(a.totalProv / 12)} por mês.\n\nE se eu te disser que dá para aumentar esse número sem aumentar o risco? Quer ver como fica?` });
  if (Number.isFinite(a.rentAno) && Number.isFinite(a.ibovAno)) M.push({ t: 'Comparação com o Ibovespa', m: a.rentAno >= a.ibovAno
    ? `Boa notícia: no ano, sua carteira de ações e FIIs fez ${sp(a.rentAno)}, contra ${sp(a.ibovAno)} do Ibovespa 🚀\n\nAgora vem a parte que pouca gente faz: proteger o que já foi conquistado. Tenho duas ideias para te mostrar. Quando você consegue?`
    : `Vou ser direto: no ano, sua carteira de ações e FIIs fez ${sp(a.rentAno)} e o Ibovespa ${sp(a.ibovAno)}. Dá para fazer melhor, e eu já sei por onde começar 🔍\n\nMe dá 15 minutos essa semana para eu te mostrar?` });
  const venda = a.lin.find(x => x.rec === 'venda');
  if (venda) M.push({ t: 'Recomendação do research', m: `Vi uma coisa importante: o research está com recomendação de venda para ${venda.tk}, que é ${num2(venda.w * 100, 0)}% da sua carteira de ações.\n\nAntes de qualquer decisão, queria conversar com você. Hoje ou amanhã, qual horário fica melhor?` });
  else { const up = a.lin.filter(x => Number.isFinite(x.upside) && x.upside > 15).sort((p, q) => q.upside - p.upside)[0];
    const upC = !up && a.lin.filter(x => !x.rec && Number.isFinite(x.consUp) && x.consUp > 15).sort((p, q) => q.consUp - p.consUp)[0];
    if (upC) M.push({ t: 'Potencial pelo consenso do mercado', m: `Olhando sua carteira: a média dos analistas que acompanham ${upC.tk} aponta preço-alvo de R$ ${num2(upC.cons.alvo)}, ${sp(upC.consUp, 0)} acima do preço de hoje 📈\n\nVale a gente conversar se faz sentido aumentar, manter ou equilibrar com outros papéis. Bora?` });
    if (up) M.push({ t: 'Potencial pelo research', m: `Olhando sua carteira com o research: ${up.tk} tem preço-alvo de R$ ${num2(up.alvo)}, ${sp(up.upside, 0)} acima do preço de hoje 📈\n\nVale a gente conversar se faz sentido aumentar, manter ou equilibrar com outros papéis. Bora?` }); }
  if (Number.isFinite(a.beta)) M.push({ t: 'Risco (beta)', m: a.beta > 1.1
    ? `Curiosidade sobre a sua carteira: ela oscila ${num2(a.beta, 1)}x o Ibovespa. Na prática, se a bolsa cair 10%, ela tende a cair uns ${num2(a.beta * 10, 0)}% 🎢\n\nIsso combina com o que você espera? Me conta, que eu te mostro como ajustar se precisar.`
    : `Curiosidade sobre a sua carteira: ela oscila menos que a bolsa (beta de ${num2(a.beta)}). Ótimo para dormir tranquilo 😴, mas pode estar deixando retorno na mesa.\n\nVocê prefere mais tranquilidade ou mais potencial? Me responde com uma palavra que eu monto a proposta.` });
  M.push({ t: 'Pergunta de uma palavra', m: `Pergunta rápida, responde com uma palavra só: para os próximos 12 meses, você quer mais RENDA (dividendos todo mês) ou mais CRESCIMENTO (valorização)?\n\nCom a sua resposta eu ajusto o raio-x que te mandei e te mostro o caminho 😉` });
  return M.map(x => ({ ...x, m: x.m + (nome ? `\n\n${nome}` : '') }));
}
function renderMsgs() {
  const M = mensagens();
  $('msgs').innerHTML = M.length ? M.map((x, i) => `<div class="msgc"><h3>${esc(x.t)}</h3><textarea id="msg${i}">${esc(x.m)}</textarea>
    <div class="row"><button type="button" class="sm" data-copiar="${i}">📋 Copiar</button><button type="button" class="sm secondary" data-wa="${i}">🟢 WhatsApp</button></div></div>`).join('')
    : '<p class="note">As mensagens aparecem depois da análise.</p>';
}
$('msgs').addEventListener('click', e => {
  const c = e.target.closest('[data-copiar]'), w = e.target.closest('[data-wa]');
  if (c) copyText($('msg' + c.dataset.copiar).value);
  if (w) window.open('https://wa.me/?text=' + encodeURIComponent($('msg' + w.dataset.wa).value), '_blank', 'noopener');
});

/* ---------- imagem (1080 x 1920) ---------- */
const COR = { azul: '#071441', laranja: '#FF5200', lt: '#C43E00', tinta: '#172033', suave: '#59627A', fraco: '#7A8297', linha: '#DCE1EA', painel: '#F4F6FA', alta: '#0B7A54', baixa: '#C93434', roxo: '#22105a' };
const SERIF = "'Newsreader', Georgia, serif", SANS = "'DM Sans', Arial, sans-serif";
const ASS = () => Object.assign({ nome: '', tratamento: 'assessor', foto: '' }, store.get('rw_pan_assessor', {}));
const assessorNome = () => (ASS().nome || '').trim();
const fotoValida = f => typeof f === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f);
function quebrar(ctx, t, w) { const out = []; let l = ''; String(t || '').split(/\s+/).filter(Boolean).forEach(p => { const x = l ? l + ' ' + p : p; if (ctx.measureText(x).width <= w || !l) l = x; else { out.push(l); l = p; } }); if (l) out.push(l); return out; }
function cortar(ctx, L, max, w) { if (L.length <= max) return L; const o = L.slice(0, max); let u = o[max - 1]; while (u && ctx.measureText(u + '…').width > w) u = u.replace(/\s*\S+$/, ''); o[max - 1] = u + '…'; return o; }
let tImg, imgBlob = null, fotoImg = null, fotoSrc = '';
async function carregarFoto() {
  const f = ASS().foto;
  if (!fotoValida(f)) { fotoImg = null; return; }
  if (f === fotoSrc && fotoImg) return;
  const im = new Image(); im.src = f;
  try { await im.decode(); fotoImg = im; fotoSrc = f; } catch { fotoImg = null; }
}
function desenhar(ctx, W, H, a, soMedir) {
  const P = 56, larg = W - 2 * P, asd = ASS(), nome = (asd.nome || '').trim() || 'Seu assessor';
  const txt = (t, x, y, font, cor, al = 'left') => { ctx.font = font; ctx.fillStyle = cor; ctx.textAlign = al; ctx.fillText(t, x, y); };
  const linhas = (t, font, w, max) => { ctx.font = font; return cortar(ctx, quebrar(ctx, t, w), max, w); };
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = COR.azul; ctx.fillRect(0, 0, W, 12); ctx.fillStyle = COR.laranja; ctx.fillRect(P, 12, 96, 5);
  // cabeçalho
  txt('Raio-X da carteira', P, 92, `600 54px ${SERIF}`, COR.azul);
  const titulo = ($('fTitulo').value || '').trim();
  txt(`${titulo ? titulo + ' · ' : ''}Ações e FIIs · ${new Date().toLocaleDateString('pt-BR')}`, P, 128, `400 21px ${SANS}`, COR.suave);
  const fd = 88, fx = W - P - fd, fy = 40;
  ctx.save(); ctx.beginPath(); ctx.arc(fx + fd / 2, fy + fd / 2, fd / 2 + 4, 0, Math.PI * 2); ctx.fillStyle = COR.laranja; ctx.fill();
  ctx.beginPath(); ctx.arc(fx + fd / 2, fy + fd / 2, fd / 2, 0, Math.PI * 2); ctx.clip();
  if (fotoImg) ctx.drawImage(fotoImg, fx, fy, fd, fd); else { ctx.fillStyle = COR.azul; ctx.fillRect(fx, fy, fd, fd); const ini = nome.split(/\s+/).map(p => p[0]).filter(Boolean); txt(((ini[0] || '') + (ini.length > 1 ? ini[ini.length - 1] : '')).toUpperCase(), fx + fd / 2, fy + fd / 2 + 12, `600 32px ${SERIF}`, '#fff', 'center'); }
  ctx.restore();
  txt(linhas(nome, `600 24px ${SERIF}`, 300, 1)[0], fx - 18, 80, `600 24px ${SERIF}`, COR.azul, 'right');
  txt(asd.tratamento === 'assessora' ? 'Assessora de Investimentos' : 'Assessor de Investimentos', fx - 18, 106, `400 16px ${SANS}`, COR.suave, 'right');
  ctx.fillStyle = COR.azul; ctx.fillRect(P, 158, larg, 3);
  let y = 178;
  // indicadores
  const K = [
    ['Em renda variável', brl(a.total).replace(',00', ''), `${a.lin.length} papéis`],
    ['No ano', sp(a.rentAno, 1), Number.isFinite(a.ibovAno) ? `Ibovespa ${sp(a.ibovAno, 1)}` : (a.coberturaAno < 0.99 ? 'papéis do PDF' : '')],
    ['Beta', num2(a.beta), 'com o Ibovespa'],
    ['Sharpe 12m', num2(a.sharpe), Number.isFinite(a.ibov.sharpe) ? `Ibovespa ${num2(a.ibov.sharpe)}` : ''],
    ['Proventos 12m', brl(a.totalProv).replace(/,\d{2}$/, ''), `${num2(a.totalProv / a.total * 100, 1)}% ao ano`],
  ];
  const kw = larg / K.length;
  K.forEach(([r, v, s], i) => {
    const x = P + i * kw + (i ? 14 : 0);
    if (i) { ctx.fillStyle = COR.linha; ctx.fillRect(P + i * kw, y + 12, 1, 92); }
    txt(r, x, y + 34, `700 16px ${SANS}`, COR.suave);
    const cor = r === 'No ano' && Number.isFinite(a.rentAno) ? (a.rentAno >= 0 ? COR.alta : COR.baixa) : COR.azul;
    ctx.font = `700 30px ${SANS}`; let fs = 30; while (ctx.measureText(v).width > kw - 20 && fs > 18) { fs--; ctx.font = `700 ${fs}px ${SANS}`; }
    txt(v, x, y + 74, `700 ${fs}px ${SANS}`, cor);
    txt(linhas(s, `400 15px ${SANS}`, kw - 18, 1)[0] || '', x, y + 100, `400 15px ${SANS}`, COR.fraco);
  });
  y += 122; ctx.fillStyle = COR.linha; ctx.fillRect(P, y, larg, 1);
  if (Number.isFinite(a.beta)) {
    const L = [...linhas(textoBeta(a.beta), `400 17px ${SANS}`, larg - 40, 2), ...linhas(textoSharpe(a.sharpe), `400 17px ${SANS}`, larg - 40, 2)];
    const bh = 20 + L.length * 24 + 10;
    y += 14; ctx.fillStyle = COR.painel; ctx.fillRect(P, y, larg, bh); ctx.fillStyle = COR.roxo; ctx.fillRect(P, y, 5, bh);
    L.forEach((l, k) => txt(l, P + 22, y + 32 + k * 24, `400 17px ${SANS}`, COR.tinta));
    y += bh;
  }
  // diversificação
  y += 44; txt('Diversificação', P, y, `600 30px ${SERIF}`, COR.azul);
  txt(`equivale a ${num2(a.efetivo, 1)} papéis de mesmo peso`, W - P, y, `400 17px ${SANS}`, COR.suave, 'right');
  y += 20;
  const corClasse = { 'Ações': COR.laranja, 'FIIs': COR.roxo, 'ETFs': '#1f77d0', 'BDRs': '#129b5a' };
  let bx = P; a.classes.forEach(([k, w], i) => { const bw = w * larg; ctx.fillStyle = corClasse[k] || '#999'; ctx.fillRect(bx, y, Math.max(bw - 3, 1), 26); if (bw > 120) txt(`${k} ${num2(w * 100, 0)}%`, bx + 10, y + 19, `700 16px ${SANS}`, '#fff'); bx += bw; });
  y += 50;
  const S5 = a.setores.slice(0, 5), colw = (larg - 30) / 2;
  S5.forEach(([k, w], i) => {
    const cx = P + (i % 2) * (colw + 30), cy = y + Math.floor(i / 2) * 34;
    txt(linhas(k, `400 17px ${SANS}`, colw - 150, 1)[0], cx, cy, `400 17px ${SANS}`, COR.tinta);
    ctx.fillStyle = '#EEF0F5'; ctx.fillRect(cx + colw - 140, cy - 13, 90, 12); ctx.fillStyle = COR.laranja; ctx.fillRect(cx + colw - 140, cy - 13, 90 * Math.min(1, w / (S5[0][1] || 1)), 12);
    txt(num2(w * 100, 0) + '%', cx + colw, cy, `700 17px ${SANS}`, COR.azul, 'right');
  });
  y += Math.ceil(S5.length / 2) * 34 + 14;
  // papel a papel
  y += 30; txt('Papel a papel', P, y, `600 30px ${SERIF}`, COR.azul);
  const temRes = a.lin.some(x => x.rec || x.cons);
  // colunas: papel | peso | no ano | 12 meses | gráfico 12m | DY | research (ou consenso) · alvo
  const X = { peso: P + 215, ano: P + 320, a12: P + 425, g0: P + 445, g1: P + 565, dy: P + 650, res: P + larg };
  y += 34;
  [['Papel', P, 'left'], ['Peso', X.peso, 'right'], ['No ano', X.ano, 'right'], ['12 meses', X.a12, 'right'], ['Gráfico 12m', (X.g0 + X.g1) / 2, 'center'], ['DY 12m', X.dy, 'right'], [temRes ? (a.lin.some(x => x.rec) ? 'Research · alvo' : 'Recomendação · alvo') : '', X.res, 'right']]
    .forEach(([t, x, al]) => txt(t, x, y, `700 15px ${SANS}`, COR.fraco, al));
  y += 10;
  // espaço que sobra para a tabela: reserva proventos (300), atenção (até 4 linhas) e rodapé
  const nAt = Math.min(4, a.pontos.length);
  const reserva = 300 + 70 + nAt * 62 + 120;
  const RH = 54, maxLin = Math.max(3, Math.min(a.lin.length, Math.floor((1920 - y - reserva) / RH)));
  const mostrar = a.lin.slice(0, a.lin.length > maxLin ? maxLin - 1 : maxLin);
  mostrar.forEach((x, i) => {
    const ly = y + 34 + i * RH;
    if (i % 2 === 0) { ctx.fillStyle = COR.painel; ctx.fillRect(P - 8, ly - 30, larg + 16, RH); }
    txt(x.tk, P, ly - 4, `700 21px ${SANS}`, COR.azul);
    txt(linhas(x.i.tipo === 'Ação' ? x.i.setor : x.i.setor.replace(/^ETF · /, 'ETF ').replace(/^FII · /, 'FII '), `400 13px ${SANS}`, 140, 1)[0], P, ly + 14, `400 13px ${SANS}`, COR.fraco);
    txt(num2(x.w * 100, 1) + '%', X.peso, ly, `700 20px ${SANS}`, COR.tinta, 'right');
    const cr = v => !Number.isFinite(v) ? COR.fraco : v >= 0 ? COR.alta : COR.baixa;
    txt(sp(x.rentAno, 1), X.ano, ly, `700 20px ${SANS}`, cr(x.rentAno), 'right');
    txt(sp(x.a12, 1), X.a12, ly, `700 20px ${SANS}`, cr(x.a12), 'right');
    // mini gráfico de 12 meses (com proventos), verde se subiu e vermelho se caiu
    const cv = curva(x.i.h);
    if (cv.length > 2) {
      const mn = Math.min(...cv), mx = Math.max(...cv), gw = X.g1 - X.g0, gy0 = ly - 26, gh = 32;
      const px = k => X.g0 + k / (cv.length - 1) * gw, py = v => gy0 + (1 - (v - mn) / ((mx - mn) || 1)) * gh;
      ctx.strokeStyle = '#C9CEDA'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(X.g0, py(100)); ctx.lineTo(X.g1, py(100)); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); cv.forEach((v, k) => k ? ctx.lineTo(px(k), py(v)) : ctx.moveTo(px(k), py(v)));
      ctx.strokeStyle = cv[cv.length - 1] >= 100 ? COR.alta : COR.baixa; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
    } else txt('—', (X.g0 + X.g1) / 2, ly, `400 18px ${SANS}`, COR.fraco, 'center');
    txt(Number.isFinite(x.dy) ? num2(x.dy, 1) + '%' : '—', X.dy, ly, `700 20px ${SANS}`, COR.tinta, 'right');
    const selo = x.rec ? { rot: REC[x.rec], cor: { compra: ['#E3F5EA', '#137A46'], neutro: ['#FFF3D6', '#8A6100'], venda: ['#FDE6E6', '#B42323'] }[x.rec], alvo: x.alvo }
      : x.cons ? { rot: 'Mercado: ' + CONS[x.cons.k].curto, cor: ['#E8EEF9', '#2A4A8A'], alvo: x.cons.alvo } : null;
    if (selo) {
      const alvo = selo.alvo ? `R$ ${num2(selo.alvo)}` : '';
      ctx.font = `700 15px ${SANS}`; const tw = ctx.measureText(selo.rot).width + 20;
      ctx.font = `400 15px ${SANS}`; const aw = alvo ? ctx.measureText(alvo).width + 10 : 0;
      const rx = X.res - aw - tw;
      ctx.fillStyle = selo.cor[0]; ctx.beginPath(); ctx.roundRect(rx, ly - 20, tw, 26, 13); ctx.fill();
      txt(selo.rot, rx + 10, ly - 2, `700 15px ${SANS}`, selo.cor[1]);
      if (alvo) txt(alvo, X.res, ly - 2, `400 15px ${SANS}`, COR.suave, 'right');
    } else if (temRes) txt('—', X.res, ly, `400 18px ${SANS}`, COR.fraco, 'right');
  });
  y += 34 + mostrar.length * RH - 22;
  if (mostrar.length < a.lin.length) { const resto = a.lin.slice(mostrar.length); y += 26; txt(`e mais ${resto.length} papéis (${num2(resto.reduce((s, x) => s + x.w, 0) * 100, 0)}% da carteira)`, P, y, `400 17px ${SANS}`, COR.suave); }
  // proventos
  y += 56; txt('Dividendos e JCP previstos', P, y, `600 30px ${SERIF}`, COR.azul);
  txt(`${brl(a.totalProv)} em 12 meses`, W - P, y, `700 22px ${SANS}`, COR.lt, 'right');
  y += 22;
  const gh = 150, gw = (larg - 11 * 10) / 12, maxP = Math.max(1, ...a.meses.map(m => a.proj[m].acoes + a.proj[m].fiis));
  a.meses.forEach((m, i) => {
    const p = a.proj[m], x = P + i * (gw + 10), hA = p.acoes / maxP * (gh - 26), hF = p.fiis / maxP * (gh - 26), base = y + gh;
    ctx.fillStyle = COR.roxo; ctx.fillRect(x, base - hF, gw, hF);
    ctx.fillStyle = COR.laranja; ctx.fillRect(x, base - hF - hA, gw, hA);
    const v = p.acoes + p.fiis;
    if (v >= 1) txt(v >= 1000 ? num2(v / 1000, 1) + 'k' : num2(v, 0), x + gw / 2, base - hF - hA - 6, `700 13px ${SANS}`, COR.tinta, 'center');
    txt(mesAno(m), x + gw / 2, base + 22, `400 14px ${SANS}`, COR.suave, 'center');
  });
  y += gh + 46;
  ctx.fillStyle = COR.laranja; ctx.fillRect(P, y - 11, 12, 12); txt('Ações e ETFs', P + 18, y, `400 14px ${SANS}`, COR.suave);
  ctx.fillStyle = COR.roxo; ctx.fillRect(P + 140, y - 11, 12, 12); txt('FIIs', P + 158, y, `400 14px ${SANS}`, COR.suave);
  txt('Anunciados + estimativa pelo último ano · valores brutos', W - P, y, `400 14px ${SANS}`, COR.fraco, 'right');
  // pontos de atenção
  y += 52; txt('Pontos de atenção', P, y, `600 30px ${SERIF}`, COR.azul); y += 14;
  a.pontos.slice(0, nAt).forEach(p => {
    const L = linhas(p.t, `400 19px ${SANS}`, larg - 34, 2);
    ctx.fillStyle = p.n >= 3 ? COR.baixa : p.n === 2 ? COR.laranja : p.n === 1 ? '#E0A100' : COR.alta;
    ctx.beginPath(); ctx.arc(P + 8, y + 24, 7, 0, Math.PI * 2); ctx.fill();
    L.forEach((l, k) => txt(l, P + 30, y + 30 + k * 26, `400 19px ${SANS}`, COR.tinta));
    y += 16 + L.length * 26 + 10;
  });
  if (soMedir) return y;
  // rodapé
  const fy0 = H - 70;
  ctx.fillStyle = COR.linha; ctx.fillRect(P, fy0, larg, 1);
  const fonte = (R.fonte || '').trim();
  linhas(`Material informativo, não é recomendação de investimento. ${fonte && a.lin.some(x => x.rec) ? `Recomendações: ${fonte}. ` : ''}${a.lin.some(x => !x.rec && x.cons) ? 'Mercado: consenso dos analistas (Yahoo Finance). ' : ''}Rentabilidade passada não garante rentabilidade futura. Dados: B3, Yahoo Finance, Banco Central e PDF de performance.`, `400 14px ${SANS}`, larg, 2)
    .forEach((l, k) => txt(l, P, fy0 + 26 + k * 20, `400 14px ${SANS}`, COR.fraco));
}
async function gerarImagem() {
  if (!A) { $('imgPrev').removeAttribute('src'); imgBlob = null; return null; }
  try { await Promise.all([`600 54px ${SERIF}`, `400 21px ${SANS}`, `700 21px ${SANS}`].map(f => document.fonts.load(f))); } catch {}
  await carregarFoto();
  const rasc = document.createElement('canvas'); rasc.width = 1080; rasc.height = 1920;
  const H = Math.max(1350, Math.min(1920, Math.ceil(desenhar(rasc.getContext('2d'), 1080, 1920, A, true) + 110)));
  const c = document.createElement('canvas'); c.width = 1080; c.height = H;
  desenhar(c.getContext('2d'), 1080, H, A);
  imgBlob = await new Promise(r => c.toBlob(r, 'image/png'));
  const img = $('imgPrev'); if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
  img.dataset.url = URL.createObjectURL(imgBlob); img.src = img.dataset.url;
  return imgBlob;
}
const nomeArq = () => `Raio-X-acoes-e-FIIs-${new Date().toISOString().slice(0, 10)}.png`;
$('btnImg').onclick = async () => {
  const b = await gerarImagem(); if (!b) { toast('Inclua a carteira primeiro'); return; }
  const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = nomeArq(); document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 4000);
};
try { const f = new File([new Blob(['x'], { type: 'image/png' })], 'a.png', { type: 'image/png' }); if (navigator.canShare && navigator.canShare({ files: [f] })) $('btnShare').hidden = false; } catch {}
$('btnShare').onclick = async () => {
  const b = await gerarImagem(); if (!b) return;
  try { await navigator.share({ files: [new File([b], nomeArq(), { type: 'image/png' })], text: ($('msg0') || {}).value || '' }); } catch (e) { if (e && e.name !== 'AbortError') toast('Baixe a imagem e envie pelo WhatsApp'); }
};
$('fNome').value = ASS().nome || '';
$('fNome').addEventListener('input', e => { const a = ASS(); a.nome = e.target.value.slice(0, 60); store.set('rw_pan_assessor', a); renderMsgs(); clearTimeout(tImg); tImg = setTimeout(gerarImagem, 300); });
$('fTitulo').addEventListener('input', () => { clearTimeout(tImg); tImg = setTimeout(gerarImagem, 300); });

/* ---------- início ---------- */
(async () => {
  const nomes = ['rvhist.json', 'radar.json', 'fiis.json', 'radar_mundo.json', 'proventos.json', 'macro.json'];
  const r = await Promise.allSettled(nomes.map(n => carregarDados(n)));
  const v = i => r[i].status === 'fulfilled' ? r[i].value : null;
  D = { hist: v(0), radar: v(1), fiis: v(2), mundo: v(3), prov: v(4), cdi: ((v(5) || {}).itens || []).find(i => i.id === 'cdi')?.valor || 13.65 };
  if (!D.hist) $('importInfo').insertAdjacentHTML('beforeend', '<p class="note">O histórico de preços ainda está sendo preparado: beta, Sharpe e parte da projeção de proventos aparecem em breve.</p>');
  renderLista(); tudo();
})();
