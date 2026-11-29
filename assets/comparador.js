// Comparador de investimentos: quanto renderia o mesmo valor em vários ativos (pós, pré, IPCA+, Selic+, poupança),
// isentos ou com IR (tabela regressiva por aporte), com aporte mensal opcional.
const $ = id => document.getElementById(id);
const n = id => parseNum($(id).value);
const num2 = (v, d = 2) => Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const CORES = ['#ff5a00', '#22105a', '#129b5a', '#1f77d0', '#c2185b', '#8a6d00', '#00838f', '#6d4c41'];
const TIPOS = [['pos', 'Pós · % do CDI'], ['pre', 'Pré · % ao ano'], ['ipca', 'IPCA + % ao ano'], ['selic', 'Selic + % ao ano'], ['poup', 'Poupança']];
const PRESETS = {
  'Tesouro Selic': { tipo: 'selic', taxa: '0,05', isento: false, custo: '0,2' },
  'Tesouro Prefixado': { tipo: 'pre', taxa: '13,5', isento: false, custo: '0,2' },
  'Tesouro IPCA+': { tipo: 'ipca', taxa: '7,5', isento: false, custo: '0,2' },
  'CDB': { tipo: 'pos', taxa: '100', isento: false, custo: '' },
  'LCA': { tipo: 'pos', taxa: '90', isento: true, custo: '' },
  'LCI': { tipo: 'pos', taxa: '90', isento: true, custo: '' },
  'CRI/CRA': { tipo: 'ipca', taxa: '7', isento: true, custo: '' },
  'Debênture incentivada': { tipo: 'ipca', taxa: '7,5', isento: true, custo: '' },
  'Fundo DI': { tipo: 'pos', taxa: '100', isento: false, custo: '0,3' },
  'Poupança': { tipo: 'poup', taxa: '', isento: true, custo: '' },
};
let ATIVOS = [];
const PADRAO = ['Tesouro Selic', 'LCA', 'CDB', 'Poupança'];
const novo = nome => ({ id: uid(), nome, ...JSON.parse(JSON.stringify(PRESETS[nome] || { tipo: 'pos', taxa: '100', isento: false, custo: '' })) });
let ULT = null;

function salvar() {
  store.set('rw_comparador', { ATIVOS, campos: Object.fromEntries(['cv_valor', 'cv_aporte', 'cv_prazo', 'cv_un', 'cv_cdi', 'cv_ipca', 'cv_selic', 'cv_poup'].map(k => [k, $(k).value])) });
}

function renderAtivos() {
  $('lista').innerHTML = ATIVOS.map((a, i) => `
    <div class="at" data-id="${a.id}">
      <span class="cor" style="background:${CORES[i % CORES.length]}"></span>
      <label class="f nm">Nome<input data-k="nome" value="${esc(a.nome)}"></label>
      <label class="f">Tipo<select data-k="tipo">${TIPOS.map(([k, t]) => `<option value="${k}" ${a.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="f tx">${a.tipo === 'poup' ? 'Taxa' : a.tipo === 'pos' ? '% do CDI' : a.tipo === 'pre' ? '% ao ano' : 'Spread % a.a.'}<input data-k="taxa" inputmode="decimal" value="${esc(a.taxa)}" ${a.tipo === 'poup' ? 'disabled placeholder="regra da poupança"' : ''}></label>
      <label class="f tx">Custo <small>% a.a.</small><input data-k="custo" inputmode="decimal" value="${esc(a.custo)}" placeholder="0" title="Taxa de administração ou custódia ao ano"></label>
      <label class="check"><input type="checkbox" data-k="isento" ${a.isento ? 'checked' : ''} ${a.tipo === 'poup' ? 'disabled' : ''}> Isento de IR</label>
      <button type="button" class="ghost rm" title="Remover" aria-label="Remover">✕</button>
    </div>`).join('');
  $('addInfo').textContent = ATIVOS.length >= 8 ? 'Máximo de 8 ativos.' : `${ATIVOS.length} de até 8 ativos`;
}

function taxaAnual(a, P) {
  const t = parseNum(a.taxa);
  let r;
  if (a.tipo === 'poup') r = Math.pow(1 + P.poup / 100, 12) - 1;
  else if (!Number.isFinite(t)) return NaN;
  else if (a.tipo === 'pos') r = taxaEfetiva('pctcdi', t, P.cdi, 0);
  else if (a.tipo === 'pre') r = t / 100;
  else if (a.tipo === 'ipca') r = (1 + P.ipca / 100) * (1 + t / 100) - 1;
  else if (a.tipo === 'selic') r = (1 + P.selic / 100) * (1 + t / 100) - 1;
  const c = parseNum(a.custo);
  return Number.isFinite(c) && c > 0 ? (1 + r) / (1 + c / 100) - 1 : r;
}
const rotulo = a => a.tipo === 'poup' ? 'regra da poupança' : a.tipo === 'pos' ? `${a.taxa}% do CDI` : a.tipo === 'pre' ? `${a.taxa}% ao ano` : `${a.tipo === 'ipca' ? 'IPCA' : 'Selic'} + ${a.taxa}%`;

function simular(a, P) {
  const r = taxaAnual(a, P);
  if (!Number.isFinite(r)) return null;
  const rm = Math.pow(1 + r, 1 / 12) - 1, isento = a.isento || a.tipo === 'poup';
  const lotes = [{ m: 0, v: P.V }];
  for (let m = 1; m <= P.N; m++) if (P.ap) lotes.push({ m, v: P.ap });
  const em = mes => {
    let bruto = 0, inv = 0, ir = 0;
    lotes.forEach(l => {
      if (l.m > mes || !l.v) return;
      const g = l.v * Math.pow(1 + rm, mes - l.m);
      bruto += g; inv += l.v;
      if (!isento) ir += aliquotaIR(Math.round((mes - l.m) * 30.4375)) * (g - l.v);
    });
    return { bruto, inv, ir, liq: bruto - ir };
  };
  const serie = [];
  for (let m = 0; m <= P.N; m++) serie.push(em(m).liq);
  const fim = em(P.N);
  const ganho = fim.liq - fim.inv;
  const rentPer = fim.inv ? ganho / fim.inv : 0;
  // taxa líquida equivalente ao ano (só com aplicação única é exata)
  const liqAno = !P.ap ? Math.pow(fim.liq / P.V, 12 / P.N) - 1 : NaN;
  const pcCdi = Number.isFinite(liqAno) && P.cdi > 0 ? taxaNoIdx('pctcdi', liqAno, P.cdi, 0) : NaN;
  const real = Number.isFinite(liqAno) ? (1 + liqAno) / (1 + P.ipca / 100) - 1 : NaN;
  return { a, r, isento, fim, ganho, rentPer, liqAno, pcCdi, real, serie };
}

function grafico(el, R, N) {
  const W = Math.max(300, Math.min(el.clientWidth || 640, 1100)), H = W < 520 ? 230 : 280, pl = 64, pr = 12, pt = 12, pb = 26;
  const todos = R.flatMap(x => x.serie), mn = Math.min(...todos), mx = Math.max(...todos);
  const X = i => pl + i / N * (W - pl - pr), Y = v => pt + (1 - (v - mn) / ((mx - mn) || 1)) * (H - pt - pb);
  const ticks = 4, grade = Array.from({ length: ticks + 1 }, (_, k) => mn + (mx - mn) * k / ticks);
  const passoX = N <= 12 ? 1 : N <= 36 ? 6 : N <= 120 ? 12 : 24;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Evolução do valor líquido">
    ${grade.map(v => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eceaf2"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#7a7690">${v >= 1e6 ? num2(v / 1e6, 1) + ' mi' : num2(v / 1e3, 0) + ' mil'}</text>`).join('')}
    ${Array.from({ length: Math.floor(N / passoX) + 1 }, (_, k) => k * passoX).map(m => `<text x="${X(m)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#7a7690">${N > 24 ? (m / 12) + 'a' : m + 'm'}</text>`).join('')}
    ${R.map((x, i) => `<polyline fill="none" stroke="${CORES[ATIVOS.indexOf(x.a) % CORES.length]}" stroke-width="2.5" points="${x.serie.map((v, m) => `${X(m).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`).join('')}
  </svg>`;
}

function calcular() {
  salvar();
  const out = $('out');
  const V = n('cv_valor') || 0, ap = n('cv_aporte') || 0, prazo = n('cv_prazo'), N = Math.round((prazo || 0) * parseInt($('cv_un').value, 10));
  const P = { V, ap, N, cdi: n('cv_cdi'), ipca: n('cv_ipca'), selic: n('cv_selic'), poup: n('cv_poup') };
  ULT = null;
  if (!(V > 0 || ap > 0) || !(N > 0)) { out.innerHTML = '<p class="note">Preencha o valor e o prazo.</p>'; return; }
  if (N > 600) { out.innerHTML = '<p class="note">Use um prazo de até 50 anos.</p>'; return; }
  if (![P.cdi, P.ipca, P.selic, P.poup].every(Number.isFinite)) { out.innerHTML = '<p class="note">Preencha as premissas (CDI, IPCA, Selic e poupança).</p>'; return; }
  const R = ATIVOS.map(a => simular(a, P)).filter(Boolean);
  if (!R.length) { out.innerHTML = '<p class="note">Adicione pelo menos um ativo com taxa.</p>'; return; }
  const ord = [...R].sort((a, b) => b.fim.liq - a.fim.liq), win = ord[0], max = win.fim.liq, min = Math.min(...R.map(x => x.fim.inv));
  const prazoTxt = N % 12 === 0 ? `${N / 12} ${N === 12 ? 'ano' : 'anos'}` : `${N} ${N === 1 ? 'mês' : 'meses'}`;
  const inv = win.fim.inv;
  ULT = { P, ord, prazoTxt, inv };
  out.innerHTML = `
    <div class="verdict good">Em ${prazoTxt}, o melhor resultado é <b>${esc(win.a.nome)}</b> (${esc(rotulo(win.a))}${win.isento ? ', isento' : ''}): <b>${brl(win.fim.liq)}</b> líquidos.
      ${ord[1] ? `<small>${brl(win.fim.liq - ord[1].fim.liq)} a mais que ${esc(ord[1].a.nome)}, o segundo colocado. Total aplicado: ${brl(inv)}.</small>` : ''}</div>
    ${ord.map((x, i) => `<div class="cp-bar ${i === 0 ? 'win' : ''}"><div class="nm"><i style="background:${CORES[ATIVOS.indexOf(x.a) % CORES.length]}"></i>${i + 1}º ${esc(x.a.nome)}<small>${esc(rotulo(x.a))}${x.isento ? ' · isento' : ''}</small></div>
      <div class="tr"><div class="fl" style="width:${Math.max((x.fim.liq - min * 0.98) / (max - min * 0.98) * 100, 1).toFixed(1)}%"></div></div>
      <div class="vl">${brl(x.fim.liq)}<small>+${brl(x.ganho)} líquidos</small></div></div>`).join('')}
    <div class="chart-box" id="chart" style="margin-top:12px"></div>
    <div class="table-wrap" style="margin-top:12px"><table class="tc">
      <thead><tr><th>Ativo</th><th class="n">Taxa ao ano</th><th class="n">Bruto</th><th class="n">IR</th><th class="n">Líquido</th><th class="n">Ganho líquido</th><th class="n">No período</th>${ap ? '' : '<th class="n">Líquido ao ano</th><th class="n">≈ % do CDI</th><th class="n">Acima da inflação</th>'}</tr></thead>
      <tbody>${ord.map((x, i) => `<tr class="${i === 0 ? 'win' : ''}"><td><b>${esc(x.a.nome)}</b><div class="note" style="margin:0">${esc(rotulo(x.a))}</div></td><td class="n">${num2(x.r * 100)}%</td><td class="n">${brl(x.fim.bruto)}</td>
        <td class="n ${x.fim.ir ? 'bad' : ''}">${x.isento ? 'isento' : '−' + brl(x.fim.ir)}</td><td class="n"><b>${brl(x.fim.liq)}</b></td><td class="n good">${brl(x.ganho)}</td><td class="n">${num2(x.rentPer * 100)}%</td>
        ${ap ? '' : `<td class="n">${num2(x.liqAno * 100)}%</td><td class="n">${num2(x.pcCdi, 0)}%</td><td class="n ${x.real < 0 ? 'bad' : ''}">${num2(x.real * 100)}% a.a.</td>`}</tr>`).join('')}</tbody>
    </table></div>
    <p class="note">Premissas constantes no prazo: CDI ${pct(P.cdi)}, Selic ${pct(P.selic)}, IPCA ${pct(P.ipca)} ao ano e poupança ${num2(P.poup, 2)}% ao mês. IR pela tabela regressiva no resgate${ap ? `, calculado para cada aporte conforme o tempo de cada um (${P.N} aportes, no fim de cada mês)` : ''}. "Custo" desconta taxa de administração ou de custódia ao ano. Não considera risco de crédito, liquidez ou marcação a mercado. ${AVISO_SIMULACAO}</p>`;
  grafico($('chart'), R, N);
}

function mensagem() {
  if (!ULT) return '';
  const { P, ord, prazoTxt, inv } = ULT, med = ['🥇', '🥈', '🥉'];
  return ['Olá! Comparei algumas opções de investimento para você:', '',
    `💰 Valor: ${brl(P.V)}${P.ap ? ` + ${brl(P.ap)} por mês` : ''}`, `📅 Prazo: ${prazoTxt}`, '',
    ...ord.map((x, i) => `${med[i] || `${i + 1}º`} ${x.a.nome} (${rotulo(x.a)}${x.isento ? ', isento de IR' : ''}): ${brl(x.fim.liq)} — ganho líquido de ${brl(x.ganho)}`), '',
    `✅ A melhor opção no período é ${ord[0].a.nome}${ord[1] ? `, com ${brl(ord[0].fim.liq - ord[1].fim.liq)} a mais que ${ord[1].a.nome}` : ''}.`,
    `Valores já descontando o imposto de renda. Total aplicado: ${brl(inv)}.`, '',
    `Premissas: CDI de ${pct(P.cdi)} e inflação de ${pct(P.ipca)} ao ano. ${AVISO_SIMULACAO}`].join('\n');
}

// ---------- eventos ----------
$('presets').innerHTML = Object.keys(PRESETS).map(k => `<button type="button" data-p="${esc(k)}">+ ${esc(k)}</button>`).join('') + '<button type="button" data-p="">+ Personalizado</button>';
$('presets').addEventListener('click', e => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  if (ATIVOS.length >= 8) { toast('Máximo de 8 ativos'); return; }
  ATIVOS.push(b.dataset.p ? novo(b.dataset.p) : { id: uid(), nome: 'Meu ativo', tipo: 'pos', taxa: '100', isento: false, custo: '' });
  renderAtivos(); calcular();
});
$('lista').addEventListener('input', e => {
  const row = e.target.closest('.at'), k = e.target.dataset.k; if (!row || !k) return;
  const a = ATIVOS.find(x => x.id === row.dataset.id);
  a[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (k === 'tipo') { if (a.tipo === 'poup') a.isento = true; renderAtivos(); }
  calcular();
});
$('lista').addEventListener('click', e => {
  if (!e.target.closest('.rm')) return;
  const row = e.target.closest('.at'); ATIVOS = ATIVOS.filter(x => x.id !== row.dataset.id); renderAtivos(); calcular();
});
$('restaurar').onclick = () => { ATIVOS = PADRAO.map(novo); renderAtivos(); calcular(); };
ligarMensagem('msg', mensagem);
['cv_valor', 'cv_aporte', 'cv_prazo', 'cv_un', 'cv_cdi', 'cv_ipca', 'cv_selic', 'cv_poup'].forEach(k => { $(k).addEventListener('input', calcular); $(k).addEventListener('change', calcular); });
let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(calcular, 200); });

(async function init() {
  const s = store.get('rw_comparador', null);
  ATIVOS = s?.ATIVOS?.length ? s.ATIVOS : PADRAO.map(novo);
  if (s?.campos) Object.entries(s.campos).forEach(([k, v]) => { if (v !== undefined && $(k)) $(k).value = v; });
  if (!$('cv_valor').value) $('cv_valor').value = '100.000';
  if (!$('cv_prazo').value) $('cv_prazo').value = '2';
  renderAtivos();
  try {
    const d = await carregarDados('macro.json');
    const get = id => d.itens.find(i => i.id === id)?.valor;
    if (!$('cv_cdi').value && get('cdi')) $('cv_cdi').value = NUM2.format(get('cdi'));
    if (!$('cv_selic').value && get('selic')) $('cv_selic').value = NUM2.format(get('selic'));
    if (!$('cv_ipca').value && get('ipca_12m')) $('cv_ipca').value = NUM2.format(get('ipca_12m'));
    $('premNota').textContent = 'CDI, Selic e IPCA (12 meses) do Banco Central. Ajuste para usar outra projeção.';
  } catch {}
  if (!$('cv_cdi').value) $('cv_cdi').value = '13,65';
  if (!$('cv_selic').value) $('cv_selic').value = '13,75';
  if (!$('cv_ipca').value) $('cv_ipca').value = '4,50';
  // poupança: Selic acima de 8,5% → 0,5% ao mês + TR; senão 70% da Selic + TR (TR estimada em 0,15% a.m.)
  if (!$('cv_poup').value) {
    const sel = parseNum($('cv_selic').value), tr = 0.15;
    $('cv_poup').value = NUM2.format(sel > 8.5 ? 0.5 + tr : (Math.pow(1 + sel * 0.7 / 100, 1 / 12) - 1) * 100 + tr);
  }
  calcular();
})();
