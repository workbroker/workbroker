// Calculadoras financeiras: valor futuro/presente (n, i, PV, PMT, FV), gross-up de taxa e conversão de taxas.
const $ = id => document.getElementById(id);
const n = id => parseNum($(id).value);
const num2 = (v, d = 2) => Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const MSG = {};   // última mensagem de cada calculadora
const CAMPOS = ['vf_pv', 'vf_pmt', 'vf_fv', 'vf_i', 'vf_iun', 'vf_n', 'vf_nun', 'vf_beg', 'gu_idx', 'gu_taxa', 'gu_dias', 'gu_cdi', 'gu_ipca', 'tx_taxa', 'tx_un', 'tx_ipca', 'tx_cdi'];
let ALVO = 'fv', SENTIDO = 'up';

// ---------- 1. Valor futuro / presente (convenção: valores aplicados positivos, resultado acumulado) ----------
const fvDe = (pv, pmt, i, N, beg) => i === 0 ? pv + pmt * N : pv * Math.pow(1 + i, N) + pmt * (1 + i * beg) * (Math.pow(1 + i, N) - 1) / i;
function resolverI(pv, pmt, fv, N, beg) {
  // bisseção em i (ao mês) entre −99% e 100%
  let lo = -0.99, hi = 1;
  const f = i => fvDe(pv, pmt, i, N, beg) - fv;
  if (f(lo) * f(hi) > 0) return NaN;
  for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
function resolverN(pv, pmt, fv, i, beg) {
  if (i === 0) return pmt ? (fv - pv) / pmt : NaN;
  const a = pmt * (1 + i * beg) / i;
  const x = (fv + a) / (pv + a);
  return x > 0 ? Math.log(x) / Math.log(1 + i) : NaN;
}
const prazoTxt = m => {
  if (!Number.isFinite(m)) return '—';
  if (m < 12 || Math.abs(m % 12) > 0.01) {
    const a = Math.floor(m / 12), r = m - a * 12;
    return a >= 1 ? `${a} ${a === 1 ? 'ano' : 'anos'} e ${num2(r, r % 1 ? 1 : 0)} ${r === 1 ? 'mês' : 'meses'}` : `${num2(m, m % 1 ? 1 : 0)} ${m === 1 ? 'mês' : 'meses'}`;
  }
  return `${m / 12} ${m === 12 ? 'ano' : 'anos'}`;
};

function calcVF() {
  const out = $('out-vf');
  document.querySelectorAll('#pane-vf [data-c]').forEach(l => { l.classList.toggle('calculado', l.dataset.c === ALVO); l.querySelector('input').disabled = l.dataset.c === ALVO; });
  const beg = $('vf_beg').checked ? 1 : 0;
  const pv = n('vf_pv') || 0, pmt = n('vf_pmt') || 0, fv = n('vf_fv');
  const iIn = n('vf_i'), iA = $('vf_iun').value === 'a';
  const i = Number.isFinite(iIn) ? (iA ? Math.pow(1 + iIn / 100, 1 / 12) - 1 : iIn / 100) : NaN;
  const nIn = n('vf_n'), N = Number.isFinite(nIn) ? nIn * ($('vf_nun').value === 'a' ? 12 : 1) : NaN;
  const falta = msg => { out.innerHTML = `<p class="note">${msg}</p>`; MSG.vf = ''; };
  let R = {};
  if (ALVO === 'fv') {
    if (!(pv > 0 || pmt > 0) || !Number.isFinite(i) || !(N > 0)) return falta('Preencha o valor hoje e/ou o aporte, a taxa e o prazo.');
    R.fv = fvDe(pv, pmt, i, N, beg);
  } else if (ALVO === 'pv') {
    if (!(fv > 0) || !Number.isFinite(i) || !(N > 0)) return falta('Preencha o valor no futuro, a taxa e o prazo.');
    R.pv = (fv - fvDe(0, pmt, i, N, beg)) / Math.pow(1 + i, N);
  } else if (ALVO === 'pmt') {
    if (!(fv > 0) || !Number.isFinite(i) || !(N > 0)) return falta('Preencha o valor no futuro, a taxa e o prazo (e o valor hoje, se houver).');
    const fator = fvDe(0, 1, i, N, beg);
    R.pmt = (fv - pv * Math.pow(1 + i, N)) / fator;
  } else if (ALVO === 'i') {
    if (!(fv > 0) || !(N > 0) || !(pv > 0 || pmt > 0)) return falta('Preencha o valor hoje e/ou o aporte, o valor no futuro e o prazo.');
    R.i = resolverI(pv, pmt, fv, N, beg);
  } else if (ALVO === 'n') {
    if (!(fv > 0) || !Number.isFinite(i) || !(pv > 0 || pmt > 0)) return falta('Preencha o valor hoje e/ou o aporte, o valor no futuro e a taxa.');
    R.n = resolverN(pv, pmt, fv, i, beg);
  }
  // valores finais para a explicação
  const P = { pv: R.pv ?? pv, pmt: R.pmt ?? pmt, fv: R.fv ?? fv, i: R.i ?? i, N: R.n ?? N };
  const valido = Object.values(P).every(Number.isFinite) && !(ALVO === 'pmt' && P.pmt < 0) && !(ALVO === 'pv' && P.pv < 0);
  if (!valido) return falta(ALVO === 'pmt' && P.pmt < 0 ? 'Com esse valor hoje, a meta já é atingida sem aportes.' : 'Não há solução com esses valores. Confira os números.');
  const ia = Math.pow(1 + P.i, 12) - 1, aportado = P.pv + P.pmt * P.N, juros = P.fv - aportado;
  const titulo = { fv: 'Valor no futuro', pv: 'Precisa aplicar hoje', pmt: 'Aporte mensal necessário', i: 'Taxa de juros', n: 'Prazo necessário' }[ALVO];
  const valor = { fv: brl(P.fv), pv: brl(P.pv), pmt: brl(P.pmt) + ' por mês', i: `${num2(P.i * 100, 4)}% ao mês`, n: prazoTxt(P.N) }[ALVO];
  const sub = ALVO === 'i' ? `= ${num2(ia * 100)}% ao ano` : ALVO === 'n' ? `${num2(P.N, 1)} meses` : '';
  // teclas na 12C
  const fmtHp = v => num2(v, 2).replace(/\./g, '').replace(',', '.');
  const tec = [['f', 'CLEAR FIN'], ...(beg ? [['g', 'BEG']] : [])];
  const passos = { pv: ['PV', -P.pv], pmt: ['PMT', -P.pmt], fv: ['FV', P.fv], i: ['i', P.i * 100], n: ['n', P.N] };
  const hp = tec.map(([a, b]) => `<b>${a}</b> <b>${b}</b>`).concat(Object.entries(passos).filter(([k, [, v]]) => k !== ALVO && (k !== 'pmt' || P.pmt) && (k !== 'pv' || P.pv))
    .map(([, [t, v]]) => `${v < 0 ? fmtHp(-v) + ' <b>CHS</b>' : fmtHp(v)} <b>${t}</b>`)).concat([`<b>${passos[ALVO][0]}</b>`]).join(' &nbsp; ');
  out.innerHTML = `
    <div class="kpi orange" style="margin-bottom:12px"><div class="l">${titulo}</div><div class="big">${valor}</div><div class="s">${sub}</div></div>
    <div class="kpis">
      <div class="kpi"><div class="l">Valor hoje</div><div class="v">${brl(P.pv)}</div></div>
      <div class="kpi"><div class="l">Aportes</div><div class="v">${P.pmt ? brl(P.pmt) : '—'}</div><div class="s">${P.pmt ? `${num2(P.N, P.N % 1 ? 1 : 0)} × por mês` : 'sem aportes'}</div></div>
      <div class="kpi"><div class="l">Total aplicado</div><div class="v">${brl(aportado)}</div></div>
      <div class="kpi"><div class="l">Juros</div><div class="v good">${brl(juros)}</div><div class="s">${num2(P.i * 100, 3)}% a.m. · ${num2(ia * 100)}% a.a.</div></div>
    </div>
    <h3 style="font-size:14px;margin:14px 0 6px;color:var(--muted)">Na HP 12C</h3>
    <div class="hp">${hp}</div>
    <p class="note" style="margin-top:8px">Na 12C, o dinheiro que sai do bolso entra negativo (CHS). Conta bruta, sem IR.</p>`;
  const linhas = [];
  linhas.push('Olá! Fiz a conta para você:', '');
  if (P.pv) linhas.push(`💰 Valor aplicado hoje: ${brl(P.pv)}`);
  if (P.pmt) linhas.push(`📥 Aporte mensal: ${brl(P.pmt)}`);
  linhas.push(`📈 Taxa: ${num2(P.i * 100, 2)}% ao mês (${num2(ia * 100)}% ao ano)`);
  linhas.push(`📅 Prazo: ${prazoTxt(P.N)}`);
  linhas.push('');
  if (ALVO === 'fv') linhas.push(`✅ Valor no final: ${brl(P.fv)}`, `Sendo ${brl(aportado)} aplicados e ${brl(juros)} de juros.`);
  if (ALVO === 'pv') linhas.push(`✅ Para ter ${brl(P.fv)} no final, você precisa aplicar ${brl(P.pv)} hoje.`);
  if (ALVO === 'pmt') linhas.push(`✅ Para chegar a ${brl(P.fv)}, você precisa guardar ${brl(P.pmt)} por mês.`, `No total, você aplica ${brl(aportado)} e os juros completam ${brl(juros)}.`);
  if (ALVO === 'i') linhas.push(`✅ Para sair de ${brl(aportado)} aplicados e chegar a ${brl(P.fv)}, a taxa precisa ser de ${num2(P.i * 100, 2)}% ao mês (${num2(ia * 100)}% ao ano).`);
  if (ALVO === 'n') linhas.push(`✅ Você chega a ${brl(P.fv)} em ${prazoTxt(Math.ceil(P.N))}.`);
  linhas.push('', 'Valores antes do imposto de renda. ' + AVISO_SIMULACAO);
  MSG.vf = linhas.join('\n');
}

// ---------- 2. Gross-up ----------
function calcGU() {
  const out = $('out-gu');
  const idx = $('gu_idx').value, tx = n('gu_taxa'), dias = parseInt($('gu_dias').value, 10);
  const cdi = n('gu_cdi'), ipca = n('gu_ipca');
  MSG.gu = '';
  if (!Number.isFinite(tx) || !(dias > 0)) { out.innerHTML = '<p class="note">Preencha a taxa e o prazo em dias.</p>'; return; }
  if (idx === 'pctcdi' && !(cdi > 0)) { out.innerHTML = '<p class="note">Preencha o CDI.</p>'; return; }
  if (idx === 'ipcamais' && !Number.isFinite(ipca)) { out.innerHTML = '<p class="note">Preencha o IPCA.</p>'; return; }
  const conta = (d) => {
    const a = aliquotaIR(d), t = d / 365, r = taxaEfetiva(idx, tx, cdi || 0, ipca || 0);
    const per = Math.pow(1 + r, t) - 1;
    const alvo = SENTIDO === 'up' ? per / (1 - a) : per * (1 - a);   // rendimento no período do outro ativo
    return { a, eq: taxaNoIdx(idx, Math.pow(1 + alvo, 1 / t) - 1, cdi || 0, ipca || 0), bolso: SENTIDO === 'up' ? tx / (1 - a) : tx * (1 - a) };
  };
  const R = conta(dias);
  const de = SENTIDO === 'up' ? 'isento' : 'tributado', para = SENTIDO === 'up' ? 'tributado' : 'isento';
  const faixas = [[180, 'Até 180 dias'], [360, '181 a 360 dias'], [720, '361 a 720 dias'], [1080, 'Acima de 720 dias']];
  out.innerHTML = `
    <div class="kpi orange" style="margin-bottom:12px"><div class="l">${para === 'tributado' ? 'Um tributado precisa pagar' : 'Equivale a um isento de'}</div><div class="big">${fmtIdx(idx, R.eq)}</div>
      <div class="s">para empatar com ${fmtIdx(idx, tx)} ${de} em ${dias} dias · IR de ${pct(R.a * 100, 1)}</div></div>
    ${idx === 'pctcdi' ? `<p class="note" style="margin:0 0 10px">Pela regra de bolso (${SENTIDO === 'up' ? 'taxa ÷ (1 − IR)' : 'taxa × (1 − IR)'}): ${fmtIdx(idx, R.bolso)}. A conta exata acima considera os juros compostos no prazo.</p>` : ''}
    <div class="table-wrap"><table>
      <thead><tr><th>Prazo</th><th class="n">IR</th><th class="n">${para === 'tributado' ? 'Tributado equivalente' : 'Isento equivalente'}</th></tr></thead>
      <tbody>${faixas.map(([d, l]) => { const c = conta(d); return `<tr ${aliquotaIR(dias) === c.a ? 'style="background:var(--orange-soft);font-weight:700"' : ''}><td>${l}</td><td class="n">${pct(c.a * 100, 1)}</td><td class="n">${fmtIdx(idx, c.eq)}</td></tr>`; }).join('')}</tbody>
    </table></div>`;
  MSG.gu = [
    'Olá! Comparei as duas opções para você:', '',
    SENTIDO === 'up'
      ? `🟢 Um investimento isento de IR (como LCI, LCA, CRI ou CRA) pagando ${fmtIdx(idx, tx)}`
      : `🔵 Um investimento com IR (como CDB ou Tesouro) pagando ${fmtIdx(idx, tx)}`,
    SENTIDO === 'up'
      ? `equivale a um investimento com IR (como CDB) pagando ${fmtIdx(idx, R.eq)}.`
      : `equivale a um investimento isento de IR pagando ${fmtIdx(idx, R.eq)}.`,
    '', `📅 Prazo considerado: ${dias} dias (IR de ${pct(R.a * 100, 1)} nesse prazo).`,
    SENTIDO === 'up' ? `Ou seja: só vale trocar o isento por um com IR se ele pagar mais que ${fmtIdx(idx, R.eq)}.` : `Ou seja: um isento acima de ${fmtIdx(idx, R.eq)} rende mais que essa opção.`,
    '', AVISO_SIMULACAO].join('\n');
}

// ---------- 3. Conversão de taxas ----------
function calcTX() {
  const out = $('out-tx'), tx = n('tx_taxa'), un = $('tx_un').value, ipca = n('tx_ipca'), cdi = n('tx_cdi');
  MSG.tx = '';
  if (!Number.isFinite(tx)) { out.innerHTML = '<p class="note">Digite uma taxa.</p>'; return; }
  const per = { a: 1, s: 2, m: 12, du: 252 }[un];
  const anual = Math.pow(1 + tx / 100, per) - 1;
  const eq = p => (Math.pow(1 + anual, 1 / p) - 1) * 100;
  const real = Number.isFinite(ipca) ? ((1 + anual) / (1 + ipca / 100) - 1) * 100 : NaN;
  const pcCdi = cdi > 0 ? taxaNoIdx('pctcdi', anual, cdi, 0) : NaN;
  const L = [['Ao ano', eq(1), 2], ['Ao semestre', eq(2), 3], ['Ao trimestre', eq(4), 3], ['Ao mês', eq(12), 4], ['Ao dia útil (252)', eq(252), 6], ['Ao dia corrido (365)', eq(365), 6]];
  out.innerHTML = `<div class="table-wrap"><table><tbody>
    ${L.map(([t, v, d]) => `<tr><td>${t}</td><td class="n"><b>${num2(v, d)}%</b></td></tr>`).join('')}
    ${Number.isFinite(real) ? `<tr style="background:var(--orange-soft)"><td>Taxa real (descontando ${pct(ipca)} de inflação)</td><td class="n"><b>${num2(real)}% a.a.</b></td></tr>` : ''}
    ${Number.isFinite(pcCdi) ? `<tr style="background:var(--orange-soft)"><td>Em % do CDI (CDI de ${pct(cdi)})</td><td class="n"><b>${num2(pcCdi, 1)}% do CDI</b></td></tr>` : ''}
  </tbody></table></div>
  <p class="note">Taxa nominal: ${num2(anual * 100)}% ao ano.${Number.isFinite(real) ? ` Ganho acima da inflação: ${num2(real)}% ao ano.` : ''}</p>`;
  MSG.tx = ['Olá! Seguem as equivalências da taxa:', '',
    `📈 ${num2(anual * 100)}% ao ano`, `= ${num2(eq(12), 2)}% ao mês`, `= ${num2(eq(252), 4)}% ao dia útil`,
    ...(Number.isFinite(real) ? ['', `💡 Descontando a inflação de ${pct(ipca)} ao ano, o ganho real é de ${num2(real)}% ao ano.`] : []),
    ...(Number.isFinite(pcCdi) ? [`💡 Com o CDI em ${pct(cdi)}, isso equivale a ${num2(pcCdi, 1)}% do CDI.`] : []),
    '', AVISO_SIMULACAO].join('\n');
}

// ---------- Abas, estado e premissas ----------
function aba() {
  const t = (location.hash || '#vf').slice(1);
  document.querySelectorAll('#tabs a[data-t]').forEach(a => a.classList.toggle('on', a.dataset.t === t));
  ['vf', 'grossup', 'taxas'].forEach(k => $('pane-' + k).hidden = k !== t);
  calcular();
}
function calcular() {
  const s = { ALVO, SENTIDO }; CAMPOS.forEach(c => { const el = $(c); s[c] = el.type === 'checkbox' ? el.checked : el.value; }); store.set('rw_calc', s);
  calcVF(); calcGU(); calcTX();
}
$('gu_idx').innerHTML = IDX_OPTS.filter(([k]) => k !== 'cdimais').map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
$('gu_idx').value = 'pctcdi';
$('vfAlvo').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; ALVO = b.dataset.a; $('vfAlvo').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); calcular(); });
$('guSentido').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; SENTIDO = b.dataset.s; $('guSentido').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); calcular(); });
ligarMensagem('msg_vf', () => MSG.vf);
ligarMensagem('msg_gu', () => MSG.gu);
ligarMensagem('msg_tx', () => MSG.tx);
(async function init() {
  const s = store.get('rw_calc', null);
  if (s) {
    CAMPOS.forEach(c => { if (s[c] === undefined) return; const el = $(c); if (el.type === 'checkbox') el.checked = s[c]; else el.value = s[c]; });
    if (s.ALVO) { ALVO = s.ALVO; $('vfAlvo').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.a === ALVO)); }
    if (s.SENTIDO) { SENTIDO = s.SENTIDO; $('guSentido').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.s === SENTIDO)); }
  } else {
    $('vf_pv').value = '10.000'; $('vf_i').value = '1'; $('vf_n').value = '24';
    $('gu_taxa').value = '90'; $('gu_dias').value = '720'; $('tx_taxa').value = '14';
  }
  try {
    const d = await carregarDados('macro.json');
    const get = id => d.itens.find(i => i.id === id)?.valor;
    ['gu_cdi', 'tx_cdi'].forEach(id => { if (!$(id).value && get('cdi')) $(id).value = NUM2.format(get('cdi')); });
    ['gu_ipca', 'tx_ipca'].forEach(id => { if (!$(id).value && get('ipca_12m')) $(id).value = NUM2.format(get('ipca_12m')); });
  } catch {}
  CAMPOS.forEach(c => { $(c).addEventListener('input', calcular); $(c).addEventListener('change', calcular); });
  window.addEventListener('hashchange', aba);
  aba();
})();
