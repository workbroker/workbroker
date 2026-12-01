// Comparador de investimentos: quanto renderia o mesmo valor em vários ativos (pós, pré, IPCA+, Selic+, poupança),
// com IR pela tabela regressiva (por aporte), isentos, 15% fixo (ETF de renda fixa, sem come-cotas) ou fundos com come-cotas
// (longo prazo 15% e curto prazo 20% em maio e novembro), com aporte mensal opcional. Opcional: comparação com o passado (historico.json).
const $ = id => document.getElementById(id);
const n = id => parseNum($(id).value);
const num2 = (v, d = 2) => Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const CORES = ['#ff5a00', '#22105a', '#129b5a', '#1f77d0', '#c2185b', '#8a6d00', '#00838f', '#6d4c41'];
const TIPOS = [['pos', 'Pós · % do CDI'], ['pre', 'Pré · % ao ano'], ['ipca', 'IPCA + % ao ano'], ['selic', 'Selic + % ao ano'], ['poup', 'Poupança']];
// Regimes de IR. ETF de renda fixa com prazo médio acima de 720 dias (ex.: LTBX11): 15% fixo na venda, sem come-cotas.
// Fundos abertos: come-cotas no fim de maio e de novembro (15% no longo prazo, 20% no curto) e complemento no resgate.
const IRS = [['regressiva', 'Tabela regressiva'], ['isento', 'Isento'], ['fixo15', '15% fixo · ETF de RF'], ['fundolp', 'Fundo longo prazo · come-cotas'], ['fundocp', 'Fundo curto prazo · come-cotas']];
const IR_TXT = { regressiva: '', isento: 'isento de IR', fixo15: 'IR de 15% fixo, sem come-cotas', fundolp: 'come-cotas de 15% em maio e novembro', fundocp: 'come-cotas de 20% em maio e novembro' };
const IR_CURTO = { regressiva: '', isento: 'isento', fixo15: 'IR 15% fixo', fundolp: 'come-cotas', fundocp: 'come-cotas (curto prazo)' };
const PRESETS = {
  'Tesouro Selic': { tipo: 'selic', taxa: '0,05', ir: 'regressiva', custo: '0,2' },
  'LTBX11 (ETF de renda fixa)': { tipo: 'selic', taxa: '0', ir: 'fixo15', custo: '0,14' },
  'Fundo DI longo prazo': { tipo: 'pos', taxa: '100', ir: 'fundolp', custo: '0,3' },
  'Fundo DI curto prazo': { tipo: 'pos', taxa: '100', ir: 'fundocp', custo: '0,3' },
  'Tesouro Prefixado': { tipo: 'pre', taxa: '13,5', ir: 'regressiva', custo: '0,2' },
  'Tesouro IPCA+': { tipo: 'ipca', taxa: '7,5', ir: 'regressiva', custo: '0,2' },
  'CDB': { tipo: 'pos', taxa: '100', ir: 'regressiva', custo: '' },
  'LCA': { tipo: 'pos', taxa: '90', ir: 'isento', custo: '' },
  'LCI': { tipo: 'pos', taxa: '90', ir: 'isento', custo: '' },
  'CRI/CRA': { tipo: 'ipca', taxa: '7', ir: 'isento', custo: '' },
  'Debênture incentivada': { tipo: 'ipca', taxa: '7,5', ir: 'isento', custo: '' },
  'Poupança': { tipo: 'poup', taxa: '', ir: 'isento', custo: '' },
};
let ATIVOS = [];
const NOVOS_V2 = ['LTBX11 (ETF de renda fixa)', 'Fundo DI longo prazo', 'Fundo DI curto prazo'];
const PADRAO = ['Tesouro Selic', 'LTBX11 (ETF de renda fixa)', 'Fundo DI longo prazo', 'Fundo DI curto prazo', 'CDB', 'LCA', 'Poupança'];
const novo = nome => ({ id: uid(), nome, ...JSON.parse(JSON.stringify(PRESETS[nome] || { tipo: 'pos', taxa: '100', ir: 'regressiva', custo: '' })) });
const regime = a => a.tipo === 'poup' ? 'isento' : (a.ir || (a.isento ? 'isento' : 'regressiva'));
let ULT = null;

function salvar() {
  store.set('rw_comparador', { v: 2, ATIVOS: ATIVOS.map(({ _aberto, ...a }) => a), pas: PAS, campos: Object.fromEntries(['cv_valor', 'cv_aporte', 'cv_prazo', 'cv_un', 'cv_cdi', 'cv_ipca', 'cv_selic', 'cv_poup'].map(k => [k, $(k).value])) });
}

const IR_BADGE = { regressiva: 'IR regressivo', isento: 'Isento de IR', fixo15: 'IR 15% fixo · sem come-cotas', fundolp: 'Come-cotas · longo prazo', fundocp: 'Come-cotas · curto prazo' };
function controleTaxa(a) {
  const inp = `<input data-k="taxa" inputmode="decimal" value="${esc(a.taxa)}" aria-label="Taxa de ${esc(a.nome)}">`;
  if (a.tipo === 'poup') return '<span>regra da poupança</span>';
  if (a.tipo === 'pos') return `${inp}<span>% do CDI</span>`;
  if (a.tipo === 'pre') return `${inp}<span>% ao ano</span>`;
  return `<span>${a.tipo === 'ipca' ? 'IPCA' : 'Selic'} +</span>${inp}<span>%</span>`;
}
function renderAtivos() {
  $('lista').innerHTML = ATIVOS.map((a, i) => `
    <div class="at2" data-id="${a.id}">
      <span class="cor" style="background:${CORES[i % CORES.length]}"></span>
      <div><div class="at2-nome">${esc(a.nome)}</div><span class="at2-ir ${regime(a) === 'isento' ? 'isento' : ''}">${IR_BADGE[regime(a)]}</span></div>
      <div class="at2-taxa">${controleTaxa(a)}</div>
      <button type="button" class="ghost ico ed" title="Editar nome, tipo e IR" aria-label="Editar ${esc(a.nome)}" aria-expanded="${a._aberto ? 'true' : 'false'}">⚙︎</button>
      <button type="button" class="ghost ico rm" title="Remover" aria-label="Remover ${esc(a.nome)}">✕</button>
      <div class="at2-adv" ${a._aberto ? '' : 'hidden'}>
        <label class="f">Nome<input data-k="nome" value="${esc(a.nome)}"></label>
        <label class="f">Tipo de rendimento<select data-k="tipo">${TIPOS.map(([k, t]) => `<option value="${k}" ${a.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="f">Imposto de renda<select data-k="ir" ${a.tipo === 'poup' ? 'disabled' : ''}>${IRS.map(([k, t]) => `<option value="${k}" ${regime(a) === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      </div>
    </div>`).join('');
  const usados = new Set(ATIVOS.map(a => a.nome));
  const livres = Object.keys(PRESETS).filter(k => !usados.has(k));
  $('presets').innerHTML = ATIVOS.length >= 8 ? '' : (livres.length ? '<span>Sugestões:</span>' : '') + livres.map(k => `<button type="button" data-p="${esc(k)}">+ ${esc(k)}</button>`).join('');
  $('addInfo').textContent = ATIVOS.length >= 8 ? 'Máximo de 8 investimentos. Remova um para adicionar outro.' : `${ATIVOS.length} de até 8 investimentos · toque em ⚙︎ para mudar o tipo ou o IR.`;
}
const DESC = k => { const p = PRESETS[k]; return `${rotulo(p)} · ${IR_BADGE[p.tipo === 'poup' ? 'isento' : p.ir]}`; };
function adicionar(nome) {
  if (ATIVOS.length >= 8) { toast('Máximo de 8 investimentos'); return; }
  if (PRESETS[nome]) ATIVOS.push(novo(nome));
  else ATIVOS.push({ id: uid(), nome: nome || 'Meu investimento', tipo: 'pos', taxa: '100', ir: 'regressiva', custo: '', _aberto: true });
  renderAtivos(); calcular();
}
let sugIdx = -1;
function mostrarSug() {
  const t = $('buscaAt').value.trim(), q = semAcento(t);
  let L = Object.keys(PRESETS).filter(k => !q || semAcento(k).includes(q));   // primeiro pelo nome; se nada, pela descrição
  if (q && !L.length) L = Object.keys(PRESETS).filter(k => semAcento(DESC(k)).includes(q));
  const opts = L.map(k => ({ nome: k, desc: DESC(k) }));
  if (t && !PRESETS[t]) opts.push({ nome: t, desc: 'criar investimento personalizado', novo: true });
  if (!opts.length) { $('sug').hidden = true; return; }
  sugIdx = Math.min(sugIdx, opts.length - 1);
  $('sug').innerHTML = opts.map((o, i) => `<button type="button" data-n="${esc(o.nome)}" class="${i === sugIdx ? 'on' : ''}">${o.novo ? '+ ' : ''}${esc(o.nome)}<small>${esc(o.desc)}</small></button>`).join('');
  $('sug').hidden = false;
}
function semAcento(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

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
  const rm = Math.pow(1 + r, 1 / 12) - 1, reg = regime(a), isento = reg === 'isento';
  const cc = reg === 'fundolp' ? 0.15 : reg === 'fundocp' ? 0.20 : 0;
  // come-cotas no último dia útil de maio e de novembro: cai no passo em que a data passa para junho ou dezembro
  const ehCC = k => { const mc = (P.mes0 + k) % 12; return mc === 5 || mc === 11; };
  const lotes = [{ m: 0, v: P.V }];
  for (let m = 1; m <= P.N; m++) if (P.ap) lotes.push({ m, v: P.ap });
  const B = new Array(P.N + 1).fill(0), L = new Array(P.N + 1).fill(0), I = new Array(P.N + 1).fill(0), CC = new Array(P.N + 1).fill(0);
  lotes.forEach(l => {
    if (!l.v) return;
    const p0 = Math.pow(1 + rm, l.m);
    let q = l.v / p0, base = p0, pagoCC = 0;
    for (let k = l.m; k <= P.N; k++) {
      const p = Math.pow(1 + rm, k), bruto = l.v * p / p0, ganho = bruto - l.v, dias = Math.round((k - l.m) * 30.4375);
      if (cc && k > l.m && ehCC(k)) { const imp = cc * q * (p - base); pagoCC += imp; q -= imp / p; base = p; }
      let liq;
      if (reg === 'isento') liq = bruto;
      else if (reg === 'regressiva') liq = bruto - aliquotaIR(dias) * ganho;
      else if (reg === 'fixo15') liq = bruto - 0.15 * ganho;
      else {
        const aF = reg === 'fundolp' ? aliquotaIR(dias) : (dias <= 180 ? 0.225 : 0.20);
        const compl = Math.max(0, aF * (p - p0) - cc * (base - p0));   // complemento no resgate, por cota
        liq = q * (p - compl);
      }
      B[k] += bruto; L[k] += liq; I[k] += l.v; CC[k] += pagoCC;
    }
  });
  const fim = { bruto: B[P.N], inv: I[P.N], ir: B[P.N] - L[P.N], liq: L[P.N], cc: CC[P.N] };
  const ganho = fim.liq - fim.inv;
  const rentPer = fim.inv ? ganho / fim.inv : 0;
  // taxa líquida equivalente ao ano (só com aplicação única é exata)
  const liqAno = !P.ap ? Math.pow(fim.liq / P.V, 12 / P.N) - 1 : NaN;
  const pcCdi = Number.isFinite(liqAno) && P.cdi > 0 ? taxaNoIdx('pctcdi', liqAno, P.cdi, 0) : NaN;
  const real = Number.isFinite(liqAno) ? (1 + liqAno) / (1 + P.ipca / 100) - 1 : NaN;
  return { a, r, reg, isento, fim, ganho, rentPer, liqAno, pcCdi, real, serie: L };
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
  const P = { V, ap, N, cdi: n('cv_cdi'), ipca: n('cv_ipca'), selic: n('cv_selic'), poup: n('cv_poup'), mes0: new Date().getMonth() };
  $('premPrev').textContent = `CDI ${pct(P.cdi)} · Selic ${pct(P.selic)} · IPCA ${pct(P.ipca)} · poupança ${num2(P.poup)}% a.m.`;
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
    <div class="verdict good">Em ${prazoTxt}, o melhor resultado é <b>${esc(win.a.nome)}</b> (${esc(rotulo(win.a))}${IR_CURTO[win.reg] ? ', ' + IR_CURTO[win.reg] : ''}): <b>${brl(win.fim.liq)}</b> líquidos.
      ${ord[1] ? `<small>${brl(win.fim.liq - ord[1].fim.liq)} a mais que ${esc(ord[1].a.nome)}, o segundo colocado. Total aplicado: ${brl(inv)}.</small>` : ''}</div>
    ${ord.map((x, i) => `<div class="cp-bar ${i === 0 ? 'win' : ''}"><div class="nm"><i style="background:${CORES[ATIVOS.indexOf(x.a) % CORES.length]}"></i>${i + 1}º ${esc(x.a.nome)}<small>${esc(rotulo(x.a))}${IR_CURTO[x.reg] ? ' · ' + IR_CURTO[x.reg] : ''}</small></div>
      <div class="tr"><div class="fl" style="width:${Math.max((x.fim.liq - min * 0.98) / (max - min * 0.98) * 100, 1).toFixed(1)}%"></div></div>
      <div class="vl">${brl(x.fim.liq)}<small>+${brl(x.ganho)} líquidos</small></div></div>`).join('')}
    <div class="chart-box" id="chart" style="margin-top:12px"></div>
    <div class="table-wrap" style="margin-top:12px"><table class="tc">
      <thead><tr><th>Ativo</th><th class="n">Taxa ao ano</th><th class="n">Bruto</th><th class="n">IR</th><th class="n">Líquido</th><th class="n">Ganho líquido</th><th class="n">No período</th>${ap ? '' : '<th class="n">Líquido ao ano</th><th class="n">≈ % do CDI</th><th class="n">Acima da inflação</th>'}</tr></thead>
      <tbody>${ord.map((x, i) => `<tr class="${i === 0 ? 'win' : ''}"><td><b>${esc(x.a.nome)}</b><div class="note" style="margin:0">${esc(rotulo(x.a))}${IR_TXT[x.reg] ? ' · ' + IR_TXT[x.reg] : ''}</div></td><td class="n">${num2(x.r * 100)}%</td><td class="n">${brl(x.fim.bruto)}</td>
        <td class="n ${x.fim.ir ? 'bad' : ''}">${x.isento ? 'isento' : '−' + brl(x.fim.ir)}${x.fim.cc > 0.005 ? `<div class="note" style="margin:0">${brl(x.fim.cc)} de come-cotas</div>` : x.reg === 'fixo15' ? '<div class="note" style="margin:0">15% fixo</div>' : ''}</td><td class="n"><b>${brl(x.fim.liq)}</b></td><td class="n good">${brl(x.ganho)}</td><td class="n">${num2(x.rentPer * 100)}%</td>
        ${ap ? '' : `<td class="n">${num2(x.liqAno * 100)}%</td><td class="n">${num2(x.pcCdi, 0)}%</td><td class="n ${x.real < 0 ? 'bad' : ''}">${num2(x.real * 100)}% a.a.</td>`}</tr>`).join('')}</tbody>
    </table></div>
    <p class="note">Premissas constantes no prazo: CDI ${pct(P.cdi)}, Selic ${pct(P.selic)}, IPCA ${pct(P.ipca)} ao ano e poupança ${num2(P.poup, 2)}% ao mês. IR pela tabela regressiva no resgate${ap ? `, calculado para cada aporte conforme o tempo de cada um (${P.N} aportes, no fim de cada mês)` : ''}. ETF de renda fixa com prazo médio acima de 720 dias (como o LTBX11): 15% fixo sobre o ganho na venda, em qualquer prazo, sem come-cotas. Fundos abertos: come-cotas no último dia útil de maio e de novembro (15% nos de longo prazo e 20% nos de curto prazo), cobrado com a redução de cotas, e complemento no resgate até a alíquota final (tabela regressiva no longo prazo; 22,5% até 180 dias e 20% depois no curto prazo). "Custo" desconta taxa de administração ou de custódia ao ano. Custos já considerados (taxa de administração ou de custódia, ao ano): ${R.filter(x => parseNum(x.a.custo) > 0).map(x => `${esc(x.a.nome)} ${esc(String(x.a.custo))}%`).join(', ') || 'nenhum'}. Não considera risco de crédito, liquidez ou marcação a mercado.${R.some(x => /LTBX11/i.test(x.a.nome)) ? ' LTBX11 (XP Asset): cerca de 92% em Tesouro Selic e 8% em Tesouro IPCA+ longo, taxa de administração de 0,14% ao ano; a parte em IPCA+ oscila com os juros, então o resultado pode ficar acima ou abaixo da Selic.' : ''} ${AVISO_SIMULACAO}</p>`;
  grafico($('chart'), R, N);
  calcularPassado();
}

function mensagem() {
  if (!ULT) return '';
  const { P, ord, prazoTxt, inv } = ULT, med = ['🥇', '🥈', '🥉'];
  return ['Olá! Comparei algumas opções de investimento para você:', '',
    `💰 Valor: ${brl(P.V)}${P.ap ? ` + ${brl(P.ap)} por mês` : ''}`, `📅 Prazo: ${prazoTxt}`, '',
    ...ord.map((x, i) => `${med[i] || `${i + 1}º`} ${x.a.nome} (${rotulo(x.a)}${IR_TXT[x.reg] ? ', ' + IR_TXT[x.reg] : ''}): ${brl(x.fim.liq)} — ganho líquido de ${brl(x.ganho)}`), '',
    `✅ A melhor opção no período é ${ord[0].a.nome}${ord[1] ? `, com ${brl(ord[0].fim.liq - ord[1].fim.liq)} a mais que ${ord[1].a.nome}` : ''}.`,
    `Valores já descontando o imposto de renda. Total aplicado: ${brl(inv)}.`, '',
    `Premissas: CDI de ${pct(P.cdi)} e inflação de ${pct(P.ipca)} ao ano. ${AVISO_SIMULACAO}`, ...mensagemPassado()].join('\n');
}

// ---------- comparar com o passado (opcional) ----------
const IDX = [
  ['poupanca', 'Poupança', '#8a6d00'], ['cdi', 'CDI', '#22105a'], ['ipca4', 'IPCA + 4% ao ano', '#c2185b'], ['ibov', 'Ibovespa', '#ff5a00'],
  ['ifix', 'IFIX (fundos imobiliários)', '#129b5a'], ['spx', 'S&P 500 em reais', '#1f77d0'], ['nasdaq', 'Nasdaq em reais', '#00838f'],
];
let PAS = { per: 'sim', sel: IDX.map(x => x[0]), msg: true, aberto: false };
let HIST = null, HIST_ERRO = false, ULT_PAS = null;
const mmaa = k => `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+k.slice(5, 7) - 1]}/${k.slice(2, 4)}`;
function serieIdx(id) {
  const S = HIST.series || {};
  if (id === 'ipca4') return (S.ipca || []).map(([k, v]) => [k, ((1 + v / 100) * Math.pow(1.04, 1 / 12) - 1) * 100]);
  return S[id] || [];
}
async function carregarHist() {
  if (HIST || HIST_ERRO) return;
  try { HIST = await carregarDados('historico.json'); } catch { HIST_ERRO = true; }
}
function renderPassadoPainel() {
  $('pas_idx').innerHTML = IDX.map(([id, nm, cor]) => `<label class="pas-c"><input type="checkbox" value="${id}" ${PAS.sel.includes(id) ? 'checked' : ''}><i style="background:${cor}"></i>${nm}</label>`).join('');
  $('pas_per').value = PAS.per; $('pas_msg').checked = !!PAS.msg;
}
async function calcularPassado() {
  ULT_PAS = null;
  const out = $('pasOut');
  if (!$('passado').open) return;
  await carregarHist();
  if (!HIST) { out.innerHTML = '<p class="note">O histórico ainda não está disponível. Tente de novo mais tarde.</p>'; return; }
  const V = n('cv_valor') || 0, ap = n('cv_aporte') || 0;
  const Nsim = Math.round((n('cv_prazo') || 0) * parseInt($('cv_un').value, 10));
  const N = PAS.per === 'sim' ? Nsim : parseInt(PAS.per, 10);
  if (!(V > 0 || ap > 0) || !(N > 0)) { out.innerHTML = '<p class="note">Preencha o valor e o prazo no passo 1.</p>'; return; }
  const sel = IDX.filter(x => PAS.sel.includes(x[0]));
  if (!sel.length) { out.innerHTML = '<p class="note">Marque pelo menos um indicador.</p>'; return; }
  const mapas = Object.fromEntries(sel.map(([id]) => [id, new Map(serieIdx(id))]));
  // último mês com dado em todos os indicadores marcados (os índices de bolsa saem antes do IPCA)
  const ultimos = sel.map(([id]) => { const s = serieIdx(id); return s.length ? s[s.length - 1][0] : null; }).filter(Boolean);
  if (!ultimos.length) { out.innerHTML = '<p class="note">Sem dados no histórico.</p>'; return; }
  const fim = ultimos.sort()[0];
  const meses = []; let [y, m] = fim.split('-').map(Number);
  for (let i = 0; i < N; i++) { meses.unshift(`${y}-${String(m).padStart(2, '0')}`); m--; if (!m) { m = 12; y--; } }
  const R = [];
  sel.forEach(([id, nm, cor]) => {
    const mp = mapas[id];
    const falta = meses.find(k => !mp.has(k));
    if (falta) { const s = serieIdx(id); R.push({ id, nm, cor, falta: true, desde: s.length ? mmaa(s[0][0]) : '' }); return; }
    let val = V, acc = 1; const serie = [V];
    meses.forEach(k => { const r = mp.get(k) / 100; val = val * (1 + r) + ap; acc *= 1 + r; serie.push(val); });
    R.push({ id, nm, cor, val, acc: acc - 1, aa: Math.pow(acc, 12 / N) - 1, serie });
  });
  const ok = R.filter(x => !x.falta).sort((a, b) => b.val - a.val);
  const inv = V + ap * N, cdi = R.find(x => x.id === 'cdi' && !x.falta);
  const perTxt = `${mmaa(meses[0])} a ${mmaa(meses[meses.length - 1])}`;
  const prazoTxt = N % 12 === 0 ? `${N / 12} ${N === 12 ? 'ano' : 'anos'}` : `${N} meses`;
  ULT_PAS = { ok, perTxt, prazoTxt, inv, V, ap };
  if (!ok.length) { out.innerHTML = `<p class="note">Nenhum indicador tem histórico para ${prazoTxt}.</p>`; return; }
  const max = ok[0].val, min = Math.min(inv, ...ok.map(x => x.val));
  out.innerHTML = `
    <div class="verdict">Se você tivesse aplicado ${brl(V)}${ap ? ` + ${brl(ap)} por mês` : ''} há ${prazoTxt} (${perTxt}), o melhor resultado teria sido <b>${esc(ok[0].nm)}</b>: <b>${brl(ok[0].val)}</b>.
      <small>Total aplicado: ${brl(inv)}. Valores brutos, antes de impostos e custos.</small></div>
    ${ok.map((x, i) => `<div class="cp-bar ${i === 0 ? 'win' : ''}"><div class="nm"><i style="background:${x.cor}"></i>${esc(x.nm)}<small>${x.acc >= 0 ? '+' : ''}${num2(x.acc * 100)}% no período${ap ? ' (sem aportes)' : ''}</small></div>
      <div class="tr"><div class="fl" style="width:${Math.max((x.val - min * 0.98) / ((max - min * 0.98) || 1) * 100, 1).toFixed(1)}%"></div></div>
      <div class="vl">${brl(x.val)}<small>${x.val - inv >= 0 ? '+' : '−'}${brl(Math.abs(x.val - inv))}</small></div></div>`).join('')}
    <div class="chart-box" id="pasChart" style="margin-top:12px"></div>
    <div class="table-wrap" style="margin-top:12px"><table class="tc">
      <thead><tr><th>Indicador</th><th class="n">Valor final</th><th class="n">No período</th><th class="n">Ao ano</th>${cdi ? '<th class="n">% do CDI</th>' : ''}</tr></thead>
      <tbody>${ok.map((x, i) => `<tr class="${i === 0 ? 'win' : ''}"><td><b>${esc(x.nm)}</b></td><td class="n"><b>${brl(x.val)}</b></td><td class="n ${x.acc < 0 ? 'bad' : ''}">${num2(x.acc * 100)}%</td><td class="n ${x.aa < 0 ? 'bad' : ''}">${num2(x.aa * 100)}%</td>${cdi ? `<td class="n">${cdi.acc > 0 ? num2(x.acc / cdi.acc * 100, 0) + '%' : '—'}</td>` : ''}</tr>`).join('')}
      ${R.filter(x => x.falta).map(x => `<tr><td>${esc(x.nm)}</td><td class="n" colspan="${cdi ? 4 : 3}"><span class="note">sem histórico para esse prazo${x.desde ? ` (dados desde ${x.desde})` : ''}</span></td></tr>`).join('')}</tbody>
    </table></div>
    <p class="note">Rentabilidade passada de ${perTxt}, mês a mês, bruta (sem IR, IOF e custos). ${ap ? 'Aportes no fim de cada mês; a coluna "No período" mostra a variação sem aportes. ' : ''}CDI, poupança (quem aplicou no dia 1º) e IPCA: Banco Central; IPCA + 4% = inflação do mês mais 4% ao ano. Ibovespa e IFIX são índices de retorno total (com dividendos e rendimentos reinvestidos)${HIST.fontes && HIST.fontes.ifix && HIST.fontes.ifix !== 'B3' ? `; IFIX pelo ${esc(HIST.fontes.ifix)}` : ''}. S&P 500 e Nasdaq: variação dos índices (sem dividendos) convertida para reais pelo dólar PTAX do fim de cada mês (índices: Yahoo Finance; dólar: Banco Central). Rentabilidade passada não é garantia de rentabilidade futura.</p>`;
  graficoPassado($('pasChart'), ok, meses);
}
function graficoPassado(el, R, meses) {
  const N = meses.length, W = Math.max(300, Math.min(el.clientWidth || 640, 1100)), H = W < 520 ? 230 : 280, pl = 64, pr = 12, pt = 12, pb = 26;
  const todos = R.flatMap(x => x.serie), mn = Math.min(...todos), mx = Math.max(...todos);
  const X = i => pl + i / N * (W - pl - pr), Y = v => pt + (1 - (v - mn) / ((mx - mn) || 1)) * (H - pt - pb);
  const grade = Array.from({ length: 5 }, (_, k) => mn + (mx - mn) * k / 4);
  const passo = Math.max(1, Math.ceil(N / (W < 520 ? 4 : 7)));
  const rotX = []; for (let i = 0; i <= N; i += passo) rotX.push(i);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Evolução no passado">
    ${grade.map(v => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eceaf2"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#7a7690">${v >= 1e6 ? num2(v / 1e6, 1) + ' mi' : num2(v / 1e3, 0) + ' mil'}</text>`).join('')}
    ${rotX.map(i => `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#7a7690">${i === 0 ? 'início' : mmaa(meses[i - 1])}</text>`).join('')}
    ${R.map(x => `<polyline fill="none" stroke="${x.cor}" stroke-width="2.5" points="${x.serie.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`).join('')}
  </svg>`;
}
function mensagemPassado() {
  if (!ULT_PAS || !PAS.msg || !$('passado').open) return [];
  const { ok, perTxt, prazoTxt, V, ap } = ULT_PAS;
  return ['', `📈 E no passado? Com ${brl(V)}${ap ? ` + ${brl(ap)} por mês` : ''} aplicados há ${prazoTxt} (${perTxt}), antes de impostos:`,
    ...ok.map(x => `• ${x.nm}: ${brl(x.val)} (${x.acc >= 0 ? '+' : ''}${num2(x.acc * 100)}% no período)`),
    'Rentabilidade passada não é garantia de rentabilidade futura.'];
}

// ---------- eventos ----------
$('presets').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) adicionar(b.dataset.p); });
$('buscaAt').addEventListener('focus', () => { sugIdx = -1; mostrarSug(); });
$('buscaAt').addEventListener('input', () => { sugIdx = 0; mostrarSug(); });
$('buscaAt').addEventListener('keydown', e => {
  const bs = [...$('sug').querySelectorAll('button')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sugIdx = Math.max(0, Math.min(bs.length - 1, sugIdx + (e.key === 'ArrowDown' ? 1 : -1))); mostrarSug(); }
  else if (e.key === 'Enter') { e.preventDefault(); const b = bs[Math.max(0, sugIdx)]; if (b) { adicionar(b.dataset.n); $('buscaAt').value = ''; $('sug').hidden = true; $('buscaAt').blur(); } }
  else if (e.key === 'Escape') { $('sug').hidden = true; }
});
$('sug').addEventListener('mousedown', e => e.preventDefault());
$('sug').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; adicionar(b.dataset.n); $('buscaAt').value = ''; $('sug').hidden = true; $('buscaAt').blur(); });
$('buscaAt').addEventListener('blur', () => setTimeout(() => { $('sug').hidden = true; }, 120));
$('lista').addEventListener('input', e => {
  const row = e.target.closest('.at2'), k = e.target.dataset.k; if (!row || !k) return;
  const a = ATIVOS.find(x => x.id === row.dataset.id);
  a[k] = e.target.value;
  if (k === 'nome') row.querySelector('.at2-nome').textContent = a.nome;
  if (k === 'tipo') {
    if (a.tipo === 'poup') a.ir = 'isento';
    const def = { pos: '100', pre: '13,5', ipca: '7,5', selic: '0,05', poup: '' };
    a.taxa = def[a.tipo];   // a taxa muda de sentido com o tipo (% do CDI, % ao ano, spread)
  }
  if (k === 'tipo' || k === 'ir') { renderAtivos(); }
  calcular();
});
$('lista').addEventListener('click', e => {
  const row = e.target.closest('.at2'); if (!row) return;
  const a = ATIVOS.find(x => x.id === row.dataset.id);
  if (e.target.closest('.rm')) { ATIVOS = ATIVOS.filter(x => x.id !== row.dataset.id); renderAtivos(); calcular(); }
  else if (e.target.closest('.ed')) { a._aberto = !a._aberto; renderAtivos(); }
});
$('restaurar').onclick = () => { ATIVOS = PADRAO.map(novo); renderAtivos(); calcular(); };
ligarMensagem('msg', mensagem);
renderPassadoPainel();
$('passado').addEventListener('toggle', () => { PAS.aberto = $('passado').open; salvar(); calcularPassado(); });
$('pas_per').addEventListener('change', e => { PAS.per = e.target.value; salvar(); calcularPassado(); });
$('pas_msg').addEventListener('change', e => { PAS.msg = e.target.checked; salvar(); });
$('pas_idx').addEventListener('change', () => { PAS.sel = [...$('pas_idx').querySelectorAll('input:checked')].map(i => i.value); salvar(); calcularPassado(); });
['cv_valor', 'cv_aporte', 'cv_prazo', 'cv_un', 'cv_cdi', 'cv_ipca', 'cv_selic', 'cv_poup'].forEach(k => { $(k).addEventListener('input', calcular); $(k).addEventListener('change', calcular); });
let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(calcular, 200); });

(async function init() {
  const s = store.get('rw_comparador', null);
  ATIVOS = s?.ATIVOS?.length ? s.ATIVOS : PADRAO.map(novo);
  ATIVOS.forEach(a => { if (!a.ir) a.ir = a.tipo === 'poup' || a.isento ? 'isento' : (a.nome === 'Fundo DI' ? 'fundolp' : 'regressiva'); delete a.isento; });
  if (s && s.v !== 2) {   // versão 2: entram o LTBX11 e os fundos DI de curto e longo prazo com come-cotas
    ATIVOS = ATIVOS.filter(a => a.nome !== 'Fundo DI');
    let pos = 1; NOVOS_V2.forEach(nm => { if (!ATIVOS.some(a => a.nome === nm)) ATIVOS.splice(pos++, 0, novo(nm)); });
    ATIVOS = ATIVOS.slice(0, 8);
  }
  if (s?.pas) PAS = Object.assign(PAS, s.pas);
  renderPassadoPainel(); if (PAS.aberto) $('passado').open = true;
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
