// Calculadoras de renda fixa: isento x tributado, fluxo de cupons, juros compostos
const $ = id => document.getElementById(id);
const brl0 = x => Number.isFinite(x) ? 'R$ ' + Math.round(x).toLocaleString('pt-BR') : '—';
const n = id => parseNum($(id).value);

['i_idx', 't_idx', 'c_idx', 'j_idx'].forEach(id => $(id).innerHTML = IDX_OPTS.map(([k, l]) => `<option value="${k}">${l}</option>`).join(''));
$('i_idx').value = 'pctcdi'; $('t_idx').value = 'pctcdi'; $('c_idx').value = 'ipcamais'; $('j_idx').value = 'pctcdi';

const CAMPOS = ['p_cdi', 'p_ipca', 'i_idx', 'i_taxa', 't_idx', 't_taxa', 'i_dias', 'i_valor', 'c_valor', 'c_idx', 'c_taxa', 'c_per', 'c_ini', 'c_venc', 'c_isento', 'j_ini', 'j_aporte', 'j_prazo', 'j_un', 'j_idx', 'j_taxa', 'j_isento', 'j_real', 's_valor', 's_prazo', 's_un', 's_pct', 's_isento', 'cp_valor', 'cp_dias', 'cp_lca', 'cp_cdb', 'cp_fundo'];
const prem = () => ({ cdi: n('p_cdi') || 0, ipca: n('p_ipca') || 0 });
const MSG = {}; // última mensagem de cada calculadora (botão 💬)

// ---------- Gráficos SVG simples ----------
function svgBox(el) { const W = Math.max(300, Math.min(el.clientWidth || 640, 1100)); return { W, H: W < 520 ? 230 : 280 }; }
function barras(el, dados, cor = '#ff5a00') {
  const { W, H } = svgBox(el), pad = { l: 8, r: 8, t: 16, b: 26 };
  const max = Math.max(...dados.map(d => d.v), 1), bw = (W - pad.l - pad.r) / dados.length;
  const passo = Math.ceil(dados.length / (W < 520 ? 6 : 10));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
  dados.forEach((d, i) => {
    const h = d.v / max * (H - pad.t - pad.b), x = pad.l + i * bw, y = H - pad.b - h;
    s += `<rect x="${(x + bw * 0.15).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(bw * 0.7, 1).toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(4, bw * 0.2).toFixed(1)}" fill="${d.cor || cor}"><title>${esc(d.l)}: ${brl(d.v)}</title></rect>`;
    if (i % passo === 0) s += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 8}" font-size="10.5" text-anchor="middle" fill="#6d6a80">${esc(d.l)}</text>`;
  });
  el.innerHTML = s + '</svg>';
}
function linhas(el, rotulos, series, opt = {}) {
  const { W, H } = svgBox(el), pad = { l: opt.eixo ? (W < 520 ? 52 : 64) : 8, r: W < 520 ? 70 : 90, t: 16, b: 26 };
  const all = series.flatMap(s => s.v);
  let max = Math.max(...all, 1), min = 0;
  if (opt.zoom) { const lo = Math.min(...all), hi = max, folga = (hi - lo) * 0.12 || hi * 0.02; min = Math.max(0, lo - folga); max = hi + folga; }
  const X = i => pad.l + i / (rotulos.length - 1 || 1) * (W - pad.l - pad.r);
  const Y = v => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
  for (let k = 0; k <= 4; k++) {
    const y = pad.t + k * (H - pad.t - pad.b) / 4; s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" stroke="#eceef0"/>`;
    if (opt.eixo) { const v = max - k * (max - min) / 4; s += `<text x="${pad.l - 6}" y="${y + 4}" font-size="10.5" text-anchor="end" fill="#6d6a80">${v >= 1e6 ? (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi' : Math.round(v / 1000).toLocaleString('pt-BR') + ' mil'}</text>`; }
  }
  series.forEach(se => {
    const d = se.v.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    if (se.area) s += `<path d="${d}L${X(se.v.length - 1).toFixed(1)},${H - pad.b}L${X(0)},${H - pad.b}Z" fill="${se.cor}" opacity=".14"/>`;
    s += `<path d="${d}" fill="none" stroke="${se.cor}" stroke-width="${se.w || 3}" ${se.dash ? 'stroke-dasharray="6 5"' : ''} stroke-linejoin="round"/>`;
    const last = se.v[se.v.length - 1];
    s += `<circle cx="${X(se.v.length - 1)}" cy="${Y(last)}" r="4" fill="#fff" stroke="${se.cor}" stroke-width="2.5"/>`;
    s += `<text x="${X(se.v.length - 1) + 8}" y="${Y(last) + 4}" font-size="11.5" font-weight="800" fill="${se.cor}">${brl0(last).replace('R$ ', 'R$')}</text>`;
  });
  const passo = Math.ceil(rotulos.length / (W < 520 ? 5 : 10));
  rotulos.forEach((r, i) => { if (i % passo === 0 || i === rotulos.length - 1) s += `<text x="${X(i)}" y="${H - 8}" font-size="10.5" text-anchor="middle" fill="#6d6a80">${esc(r)}</text>`; });
  el.innerHTML = s + '</svg>';
}

// ---------- 1. Isento x tributado ----------
function calcIsento() {
  const out = $('out-isento');
  const iT = n('i_taxa'), tT = n('t_taxa'), dias = parseInt($('i_dias').value, 10), V = n('i_valor') || 100000;
  MSG.isento = '';
  if (!Number.isFinite(iT) || !Number.isFinite(tT) || !(dias > 0)) { out.innerHTML = '<p class="note">Preencha as duas taxas e o prazo em dias.</p>'; return; }
  const { cdi, ipca } = prem(), iIdx = $('i_idx').value, tIdx = $('t_idx').value;
  const t = dias / 365, a = aliquotaIR(dias);
  const rI = taxaEfetiva(iIdx, iT, cdi, ipca), rT = taxaEfetiva(tIdx, tT, cdi, ipca);
  const liqI = Math.pow(1 + rI, t) - 1, liqT = (Math.pow(1 + rT, t) - 1) * (1 - a);
  const eqTrib = taxaNoIdx(tIdx, Math.pow(1 + liqI / (1 - a), 1 / t) - 1, cdi, ipca); // taxa que o tributado precisa
  const eqIsento = taxaNoIdx(iIdx, Math.pow(1 + liqT, 1 / t) - 1, cdi, ipca);       // isento equivalente ao tributado
  const vI = V * (1 + liqI), vT = V * (1 + liqT), dif = vI - vT;
  const ganha = Math.abs(dif) < V * 0.0005 ? null : dif > 0 ? 'isento' : 'tributado';
  const faixas = [[180, 'Até 180 dias', 0.225], [360, '181 a 360 dias', 0.20], [720, '361 a 720 dias', 0.175], [1080, 'Acima de 720 dias', 0.15]];
  out.innerHTML = `
    <div class="verdict ${ganha === 'isento' ? 'good' : ganha === 'tributado' ? 'neutral' : 'neutral'}">
      ${ganha ? `O ${ganha} rende mais: ${brl(Math.abs(dif))} a mais em ${dias} dias` : 'Praticamente empate'}
      <small>IR do tributado nesse prazo: ${pct(a * 100, 1)}. Para empatar com o isento, o tributado precisaria pagar ${fmtIdx(tIdx, eqTrib)}.</small></div>
    <div class="kpis">
      <div class="kpi"><div class="l">Isento · ${fmtIdx(iIdx, iT)}</div><div class="v">${brl(vI)}</div><div class="s">líquido · ${pct(liqI * 100)} no período</div></div>
      <div class="kpi"><div class="l">Tributado · ${fmtIdx(tIdx, tT)}</div><div class="v">${brl(vT)}</div><div class="s">líquido · ${pct(liqT * 100)} no período</div></div>
      <div class="kpi orange"><div class="l">Tributado equivalente ao isento</div><div class="v" style="font-size:17px">${fmtIdx(tIdx, eqTrib)}</div><div class="s">gross-up do isento</div></div>
      <div class="kpi"><div class="l">Isento equivalente ao tributado</div><div class="v" style="font-size:17px">${fmtIdx(iIdx, eqIsento)}</div><div class="s">líquido do tributado</div></div>
    </div>
    <h3 style="margin-top:16px">Equivalência por prazo</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>Prazo</th><th class="n">IR</th><th class="n">Tributado equivalente a ${esc(fmtIdx(iIdx, iT))}</th></tr></thead>
      <tbody>${faixas.map(([d, l, aa]) => {
        const tt = d / 365, li = Math.pow(1 + rI, tt) - 1;
        const eq = taxaNoIdx(tIdx, Math.pow(1 + li / (1 - aa), 1 / tt) - 1, cdi, ipca);
        return `<tr ${aliquotaIR(dias) === aa ? 'style="background:var(--orange-soft);font-weight:700"' : ''}><td>${l}</td><td class="n">${pct(aa * 100, 1)}</td><td class="n">${fmtIdx(tIdx, eq)}</td></tr>`;
      }).join('')}</tbody></table></div>
    <p class="note">Considera o mesmo prazo e o mesmo risco de crédito. Taxas pós-fixadas e IPCA+ convertidas com as premissas de CDI e IPCA acima.</p>`;
  MSG.isento = ['Olá! Comparei as duas opções para você:', '', `💰 Valor: ${brl(V)} · 📅 Prazo: ${dias} dias`, '',
    `🟢 Isento de IR (LCI/LCA/CRI/CRA) a ${fmtIdx(iIdx, iT)}: ${brl(vI)} no final`,
    `🔵 Com IR (CDB/Tesouro) a ${fmtIdx(tIdx, tT)}: ${brl(vT)} no final (já descontado o IR de ${pct(a * 100, 1)})`, '',
    ganha ? `✅ O ${ganha === 'isento' ? 'investimento isento' : 'investimento com IR'} rende ${brl(Math.abs(dif))} a mais.` : '✅ As duas opções praticamente empatam.',
    `Para empatar com o isento, o investimento com IR precisaria pagar ${fmtIdx(tIdx, eqTrib)}.`, '',
    `Premissas: CDI de ${pct(cdi)} e IPCA de ${pct(ipca)} ao ano. ${AVISO_SIMULACAO}`].join('\n');
}

// ---------- 2. Juros recebidos no tempo (cupons) ----------
function addMeses(iso, m) {
  const d = new Date(iso + 'T12:00:00'), dia = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + m);
  const ult = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ult));
  return d.toISOString().slice(0, 10);
}
function calcCupons() {
  const out = $('out-cupons');
  const V = n('c_valor'), tx = n('c_taxa'), per = parseInt($('c_per').value, 10), ini = $('c_ini').value, venc = $('c_venc').value;
  MSG.cupons = '';
  if (!(V > 0) || !Number.isFinite(tx) || !ini || !venc) { out.innerHTML = '<p class="note">Preencha valor, taxa, data da aplicação e vencimento.</p>'; return; }
  if (!(daysBetween(ini, venc) > 0)) { out.innerHTML = '<p class="note">O vencimento precisa ser depois da aplicação.</p>'; return; }
  const { cdi, ipca } = prem(), idx = $('c_idx').value, isento = $('c_isento').checked;
  // datas de pagamento: do vencimento para trás
  const datas = [];
  for (let k = 0; k < 600; k++) { const d = addMeses(venc, -per * k); if (daysBetween(ini, d) <= 0) break; datas.unshift(d); }
  const real = idx === 'ipcamais';
  const r = real ? tx / 100 : taxaEfetiva(idx, tx, cdi, ipca);
  const vna = d => real ? V * Math.pow(1 + ipca / 100, daysBetween(ini, d) / 365) : V;
  let ant = ini, totB = 0, totIR = 0;
  const linhasT = datas.map((d, k) => {
    const dt = daysBetween(ant, d) / 365;
    const bruto = vna(d) * (Math.pow(1 + r, dt) - 1);
    const irv = isento ? 0 : aliquotaIR(daysBetween(ini, d)) * bruto;
    totB += bruto; totIR += irv; ant = d;
    return { k: k + 1, d, bruto, ir: irv, liq: bruto - irv };
  });
  const princ = vna(venc), corr = princ - V, irCorr = isento ? 0 : aliquotaIR(daysBetween(ini, venc)) * Math.max(corr, 0);
  const meses = daysBetween(ini, venc) / 30.4375;
  const liqTot = totB - totIR;
  out.innerHTML = `
    <div class="kpis">
      <div class="kpi orange"><div class="l">Juros líquidos recebidos</div><div class="v">${brl(liqTot)}</div><div class="s">${linhasT.length} pagamento(s)</div></div>
      <div class="kpi"><div class="l">Média por mês</div><div class="v">${brl(liqTot / meses)}</div><div class="s">líquido de IR</div></div>
      <div class="kpi"><div class="l">Primeiro pagamento</div><div class="v" style="font-size:17px">${fmtDate(linhasT[0].d)}</div><div class="s">${brl(linhasT[0].liq)} líquido</div></div>
      <div class="kpi"><div class="l">Principal no vencimento</div><div class="v">${brl(princ - irCorr)}</div><div class="s">${real ? `corrigido pelo IPCA${irCorr ? `, após IR de ${brl(irCorr)}` : ''}` : 'valor aplicado'}</div></div>
    </div>
    <div class="legend" style="margin-top:14px"><span><i style="background:#ff5a00;height:8px;width:12px"></i>Juros líquidos por pagamento</span></div>
    <div class="chart-box" id="chCupons"></div>
    <div class="table-wrap" style="margin-top:12px"><table>
      <thead><tr><th>#</th><th>Data</th><th class="n">Juros bruto</th><th class="n">IR</th><th class="n">Juros líquido</th>${real ? '<th class="n hide-sm">Principal corrigido</th>' : ''}</tr></thead>
      <tbody>${linhasT.map(l => `<tr><td>${l.k}</td><td>${fmtDate(l.d)}</td><td class="n">${brl(l.bruto)}</td><td class="n">${l.ir ? '−' + brl(l.ir) : '—'}</td><td class="n"><b>${brl(l.liq)}</b></td>${real ? `<td class="n hide-sm">${brl(vna(l.d))}</td>` : ''}</tr>`).join('')}
        <tr class="group"><td></td><td>${fmtDate(venc)}</td><td colspan="2">Devolução do principal${irCorr ? ` (IR sobre a correção: −${brl(irCorr)})` : ''}</td><td class="n">${brl(princ - irCorr)}</td>${real ? '<td class="hide-sm"></td>' : ''}</tr></tbody>
      <tfoot><tr><td></td><td>Total</td><td class="n">${brl(totB)}</td><td class="n">${totIR ? '−' + brl(totIR) : '—'}</td><td class="n">${brl(liqTot)}</td>${real ? '<td class="hide-sm"></td>' : ''}</tr></tfoot>
    </table></div>
    <p class="note">IR de cada cupom pela tabela regressiva, contando o prazo desde a aplicação. Valores projetados com as premissas acima; não é garantia de rentabilidade.</p>`;
  barras($('chCupons'), linhasT.map(l => ({ l: fmtDate(l.d).slice(3), v: l.liq })));
  const perTxt = { 1: 'mensais', 3: 'trimestrais', 6: 'semestrais', 12: 'anuais' }[per];
  MSG.cupons = ['Olá! Segue a simulação dos juros que você vai receber:', '',
    `💰 Valor aplicado: ${brl(V)} a ${fmtIdx(idx, tx)}${isento ? ' (isento de IR)' : ''}`, `📅 De ${fmtDate(ini)} até ${fmtDate(venc)}, com pagamentos ${perTxt}`, '',
    `💸 Primeiro pagamento: ${fmtDate(linhasT[0].d)}, cerca de ${brl(linhasT[0].liq)} líquidos`,
    `📊 Ao todo: ${linhasT.length} pagamentos, somando ${brl(liqTot)} líquidos (média de ${brl(liqTot / meses)} por mês)`,
    `🏁 No vencimento você recebe de volta ${brl(princ - irCorr)}${real ? ' (o valor aplicado corrigido pela inflação)' : ''}.`, '',
    `${real ? `Inflação projetada de ${pct(ipca)} ao ano. ` : idx !== 'pre' ? `CDI projetado de ${pct(cdi)} ao ano. ` : ''}${AVISO_SIMULACAO}`].join('\n');
}

// ---------- 3. Juros compostos ----------
function calcCompostos() {
  const out = $('out-compostos');
  const V0 = n('j_ini') || 0, ap = n('j_aporte') || 0, prazo = parseInt($('j_prazo').value, 10), un = parseInt($('j_un').value, 10), tx = n('j_taxa');
  const N = prazo * un;
  MSG.compostos = '';
  if (!(N > 0) || !Number.isFinite(tx) || !(V0 + ap > 0)) { out.innerHTML = '<p class="note">Preencha valor inicial ou aporte, prazo e taxa.</p>'; return; }
  if (N > 720) { out.innerHTML = '<p class="note">Use um prazo de até 60 anos.</p>'; return; }
  const { cdi, ipca } = prem(), idx = $('j_idx').value, isento = $('j_isento').checked, realM = $('j_real').checked;
  const r = taxaEfetiva(idx, tx, cdi, ipca), rm = Math.pow(1 + r, 1 / 12) - 1;
  const defl = m => realM ? Math.pow(1 + ipca / 100, m / 12) : 1;
  // cada aporte é um "lote" com seu próprio prazo para a alíquota de IR
  const lotes = [{ m: 0, v: V0 }];
  for (let m = 1; m < N; m++) if (ap) lotes.push({ m, v: ap });
  const em = m => {
    let bruto = 0, inv = 0, ir = 0;
    lotes.forEach(l => {
      if (l.m > m || !l.v) return;
      const g = l.v * Math.pow(1 + rm, m - l.m);
      bruto += g; inv += l.v;
      if (!isento) ir += aliquotaIR(Math.round((m - l.m) * 30.4375)) * (g - l.v);
    });
    return { bruto, inv, liq: bruto - ir, ir };
  };
  const rot = [], sInv = [], sBru = [], sLiq = [], anos = [];
  const passo = N > 120 ? 12 : 1;
  for (let m = 0; m <= N; m += passo) {
    const e = em(m), f = defl(m);
    rot.push(N > 24 ? `${Math.round(m / 12)}a` : `${m}m`);
    sInv.push(e.inv / f); sBru.push(e.bruto / f); sLiq.push(e.liq / f);
  }
  if ((N % passo) !== 0) { const e = em(N), f = defl(N); rot.push(`${(N / 12).toFixed(1)}a`); sInv.push(e.inv / f); sBru.push(e.bruto / f); sLiq.push(e.liq / f); }
  for (let y = 1; y <= Math.ceil(N / 12); y++) {
    const m = Math.min(y * 12, N), e = em(m), e0 = em(Math.min((y - 1) * 12, N)), f = defl(m);
    anos.push({ y, inv: e.inv / f, bruto: e.bruto / f, liq: e.liq / f, juros: (e.bruto - e0.bruto - (e.inv - e0.inv)) / f });
  }
  const fim = em(N), f = defl(N);
  out.innerHTML = `
    <div class="kpis">
      <div class="kpi orange"><div class="l">Saldo líquido no fim</div><div class="v">${brl(fim.liq / f)}</div><div class="s">${realM ? 'em valores de hoje' : 'valor nominal'}</div></div>
      <div class="kpi"><div class="l">Total investido</div><div class="v">${brl(fim.inv / f)}</div><div class="s">${brl(V0)} + ${N - 1} aportes de ${brl(ap)}</div></div>
      <div class="kpi"><div class="l">Juros ganhos</div><div class="v good">${brl((fim.bruto - fim.inv) / f)}</div><div class="s">IR: ${isento ? 'isento' : brl(fim.ir / f)}</div></div>
      <div class="kpi"><div class="l">Renda mensal no fim</div><div class="v">${brl(fim.bruto * rm * (isento ? 1 : 0.85) / f)}</div><div class="s">juros de 1 mês sobre o saldo${isento ? '' : ', líquido a 15%'}</div></div>
    </div>
    <div class="legend" style="margin-top:14px"><span><i style="background:#22105a"></i>Total investido</span><span><i style="background:#ff5a00"></i>Saldo bruto</span><span><i style="background:repeating-linear-gradient(90deg,#129b5a 0 5px,transparent 5px 9px)"></i>Saldo líquido</span></div>
    <div class="chart-box" id="chComp"></div>
    <div class="table-wrap" style="margin-top:12px"><table>
      <thead><tr><th>Ano</th><th class="n">Investido</th><th class="n">Juros no ano</th><th class="n">Saldo bruto</th><th class="n">Saldo líquido</th></tr></thead>
      <tbody>${anos.map(a => `<tr><td>${a.y}</td><td class="n">${brl(a.inv)}</td><td class="n good">${brl(a.juros)}</td><td class="n">${brl(a.bruto)}</td><td class="n"><b>${brl(a.liq)}</b></td></tr>`).join('')}</tbody>
    </table></div>
    <p class="note">Taxa efetiva de ${pct(r * 100)} a.a. (${pct(rm * 100, 3)} a.m.). IR calculado por aporte, conforme o tempo de cada um. Aportes no fim de cada mês.</p>`;
  linhas($('chComp'), rot, [
    { v: sInv, cor: '#22105a', area: true, w: 2.5 },
    { v: sBru, cor: '#ff5a00' },
    { v: sLiq, cor: '#129b5a', dash: true, w: 2.5 },
  ]);
  const prazoTxt = un === 12 ? `${prazo} ${prazo === 1 ? 'ano' : 'anos'}` : `${prazo} ${prazo === 1 ? 'mês' : 'meses'}`;
  MSG.compostos = ['Olá! Fiz uma simulação do seu patrimônio:', '',
    `💰 Valor inicial: ${brl(V0)}`, ...(ap ? [`📥 Aporte mensal: ${brl(ap)}`] : []), `📈 Rentabilidade: ${fmtIdx(idx, tx)} (${pct(r * 100)} ao ano)${isento ? ', isento de IR' : ''}`, `📅 Prazo: ${prazoTxt}`, '',
    `✅ Patrimônio no final: ${brl(fim.liq / f)}${realM ? ' (em valores de hoje, descontada a inflação)' : ''}, já descontado o IR`,
    `Sendo ${brl(fim.inv / f)} aplicados por você e ${brl((fim.liq - fim.inv) / f)} de juros líquidos.`,
    `💡 No final, o patrimônio renderia cerca de ${brl(fim.bruto * rm * (isento ? 1 : 0.85) / f)} por mês.`, '',
    AVISO_SIMULACAO].join('\n');
}

// ---------- 4. Saldo parado x aplicado ----------
let PARADO = null;
function calcParado() {
  const out = $('out-parado');
  const V = n('s_valor'), prazo = parseInt($('s_prazo').value, 10), un = parseInt($('s_un').value, 10), pc = Number.isFinite(n('s_pct')) ? n('s_pct') : 100;
  const N = prazo * un;
  PARADO = null; MSG.parado = '';
  if (!(V > 0) || !(N > 0)) { out.innerHTML = '<p class="note">Preencha o saldo e o prazo.</p>'; return; }
  if (N > 600) { out.innerHTML = '<p class="note">Use um prazo de até 50 anos.</p>'; return; }
  const { cdi, ipca } = prem(), isento = $('s_isento').checked;
  const r = taxaEfetiva('pctcdi', pc, cdi, ipca);
  const rm = Math.pow(1 + r, 1 / 12) - 1, im = Math.pow(1 + ipca / 100, 1 / 12) - 1;
  const ponto = m => {
    const bruto = V * Math.pow(1 + rm, m), ganho = bruto - V, ir = isento ? 0 : ganho * aliquotaIR(Math.round(m * 30.4375));
    return { liq: bruto - ir, ir, parado: V / Math.pow(1 + im, m) };
  };
  const passo = N > 120 ? 12 : N > 36 ? 3 : 1, rot = [], sA = [], sP = [];
  const lab = m => N > 24 ? (m % 12 === 0 ? `${m / 12}a` : `${(m / 12).toFixed(1).replace('.', ',')}a`) : `${m}m`;
  for (let m = 0; m <= N; m += passo) { const p = ponto(m); rot.push(lab(m)); sA.push(p.liq); sP.push(p.parado); }
  if (N % passo) { const p = ponto(N); rot.push(lab(N)); sA.push(p.liq); sP.push(p.parado); }
  const fim = ponto(N), rend = fim.liq - V, perda = V - fim.parado, dif = fim.liq - fim.parado;
  const real = fim.liq / Math.pow(1 + im, N) - V;
  const prazoTxt = un === 12 ? `${prazo} ${prazo === 1 ? 'ano' : 'anos'}` : `${prazo} ${prazo === 1 ? 'mês' : 'meses'}`;
  PARADO = { V, N, prazoTxt, pc, cdi, ipca, isento, fim, rend, perda, dif, real };
  out.innerHTML = `
    <div class="verdict good">Aplicado, o saldo rende ${brl(rend)} líquidos em ${prazoTxt}. Parado, perde ${brl(perda)} de poder de compra.
      <small>Diferença entre os dois cenários no fim do prazo: ${brl(dif)} (o rendimento líquido mais a perda de poder de compra que o cliente evita).</small></div>
    <div class="kpis">
      <div class="kpi"><div class="l">Se aplicar a ${pct(pc, 0)} do CDI</div><div class="v good">${brl(fim.liq)}</div><div class="s">+${brl(rend)} líquidos${isento ? ' (isento)' : ` · IR ${brl(fim.ir)}`}</div></div>
      <div class="kpi"><div class="l">Se ficar parado</div><div class="v bad">${brl(fim.parado)}</div><div class="s">poder de compra em valores de hoje · −${brl(perda)}</div></div>
      <div class="kpi orange"><div class="l">Diferença</div><div class="v">${brl(dif)}</div><div class="s">aplicado − parado</div></div>
      <div class="kpi"><div class="l">Ganho real se aplicar</div><div class="v ${real >= 0 ? 'good' : 'bad'}">${brl(real)}</div><div class="s">acima da inflação, em valores de hoje</div></div>
    </div>
    <div class="legend" style="margin-top:14px"><span><i style="background:#129b5a"></i>Aplicado a ${pct(pc, 0)} do CDI (líquido)</span><span><i style="background:#e2403a"></i>Parado: poder de compra com a inflação</span></div>
    <div class="chart-box" id="chParado"></div>
    <p class="note">CDI de ${pct(cdi)} a.a. e IPCA de ${pct(ipca)} a.a. (premissas acima). Rendimento de ${pct(r * 100)} a.a.; IR pela tabela regressiva no resgate. A linha vermelha mostra quanto o saldo parado compraria, em valores de hoje. Simulação, não é garantia de rentabilidade.</p>`;
  linhas($('chParado'), rot, [{ v: sA, cor: '#129b5a' }, { v: sP, cor: '#e2403a' }], { zoom: true, eixo: true });
  MSG.parado = ['Olá! Fiz uma conta rápida com o seu saldo parado:', '',
    `💰 Saldo: ${brl(V)} · 📅 Prazo: ${prazoTxt}`, '',
    `🟢 Aplicado a ${pct(pc, 0)} do CDI: vira ${brl(fim.liq)} (rendimento de ${brl(rend)} já descontado o IR${isento ? ' — isento' : ''})`,
    `🔴 Parado: perde ${brl(perda)} de poder de compra para a inflação`, '',
    `✅ Diferença entre aplicar e deixar parado: ${brl(dif)}.`, 'Posso te ajudar a escolher a melhor aplicação para esse valor?', '',
    `Premissas: CDI de ${pct(cdi)} e inflação de ${pct(ipca)} ao ano. ${AVISO_SIMULACAO}`].join('\n');
}
$('s_email').onclick = () => {
  if (!PARADO) { toast('Preencha o saldo e o prazo'); return; }
  const P = PARADO, h = Email.h;
  const linhasTxt = [`Se aplicado a ${pct(P.pc, 0)} do CDI: ${brl(P.fim.liq)} (rendimento líquido de ${brl(P.rend)})`, `Se ficar parado: o poder de compra cai para ${brl(P.fim.parado)} (perda de ${brl(P.perda)} para a inflação)`, `Diferença: ${brl(P.dif)}`];
  Email.abrir({
    assunto: 'Seu saldo parado: quanto ele poderia render', nome: '',
    texto: (nome, ass) => [Email.saudacaoTexto(nome), '', `Fiz uma simulação com o seu saldo de ${brl(P.V)} para os próximos ${P.prazoTxt}:`, '', ...linhasTxt, '',
      `Premissas: CDI de ${pct(P.cdi)} a.a. e inflação (IPCA) de ${pct(P.ipca)} a.a.${P.isento ? '' : ', com IR descontado'}. É uma simulação, não uma garantia de rentabilidade.`, '',
      'Posso te ajudar a escolher a melhor aplicação para esse valor?', '', 'Abraço,', ass].join('\n'),
    html: (nome, ass) => h.wrap(h.p(h.saudacao(nome)) + h.p(`Fiz uma simulação com o seu saldo de <b>${brl(P.V)}</b> para os próximos <b>${P.prazoTxt}</b>:`) +
      h.tabela(['', 'Valor no fim', 'Resultado'], [
        [`<b>Aplicado a ${pct(P.pc, 0)} do CDI</b>`, `<b style="color:${h.cor.bom}">${brl(P.fim.liq)}</b>`, `+${brl(P.rend)} líquidos`],
        ['<b>Parado</b> (poder de compra)', `<b style="color:${h.cor.ruim}">${brl(P.fim.parado)}</b>`, `−${brl(P.perda)} para a inflação`]], ['left', 'right', 'right']) +
      h.destaque(`Diferença entre aplicar e deixar parado: ${brl(P.dif)}`, 'bom') +
      h.p('Posso te ajudar a escolher a melhor aplicação para esse valor?') + h.p('Abraço,') + h.assinatura(ass) +
      h.rodape(`Premissas: CDI de ${pct(P.cdi)} a.a. e IPCA de ${pct(P.ipca)} a.a.${P.isento ? '' : '; IR pela tabela regressiva'}. Simulação, não é garantia de rentabilidade.`)),
  });
};

// ---------- 4b. Prazo curto (até 30 dias): LCA × CDB × fundo × Tesouro ----------
// IOF regressivo sobre o rendimento (Decreto 6.306/2007): dia 1 = 96% … dia 29 = 3%, dia 30 em diante = 0
const IOF = [0, 96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3, 0];
function calcCurto() {
  const out = $('out-curto');
  const V = n('cp_valor'), d = parseInt($('cp_dias').value, 10);
  if (Number.isFinite(d)) $('cp_slider').value = Math.min(30, Math.max(1, d));
  MSG.curto = '';
  if (!(V > 0) || !(d >= 1)) { out.innerHTML = '<p class="note">Preencha o valor e o prazo.</p>'; return; }
  if (d > 30) { out.innerHTML = '<p class="note">Este simulador é para até 30 dias. Para prazos maiores use a aba "Isento × tributado".</p>'; return; }
  const { cdi } = prem();
  if (!(cdi > 0)) { out.innerHTML = '<p class="note">Preencha o CDI nas premissas acima.</p>'; return; }
  const du = Math.max(1, Math.round(d * 252 / 365)), fd = Math.pow(1 + cdi / 100, 1 / 252) - 1;
  const iofP = IOF[d] / 100, IR = 0.225;
  const bruto = pc => V * (Math.pow(1 + fd * pc / 100, du) - 1);
  const cdi100 = bruto(100);
  const ativo = (nome, sub, pc, isento) => {
    const b = bruto(pc), iof = isento ? 0 : b * iofP, ir = isento ? 0 : (b - iof) * IR, liq = b - iof - ir;
    return { nome, sub, pc, isento, b, iof, ir, liq, pcLiq: cdi100 ? liq / cdi100 * 100 : 0 };
  };
  const pcOu = (id, def) => Number.isFinite(n(id)) ? n(id) : def;
  const L = [
    ativo('LCA', `${pct(pcOu('cp_lca', 83), 0)} do CDI · isenta`, pcOu('cp_lca', 83), true),
    ativo('CDB', `${pct(pcOu('cp_cdb', 100), 0)} do CDI`, pcOu('cp_cdb', 100), false),
    ativo('Fundo DI', `${pct(pcOu('cp_fundo', 100), 0)} do CDI`, pcOu('cp_fundo', 100), false),
    ativo('Tesouro Selic', '100% do CDI', 100, false),
  ];
  const ord = [...L].sort((a, b) => b.liq - a.liq), win = ord[0], max = Math.max(win.liq, 0.01), lca = L[0];
  // quanto um CDB precisaria pagar para empatar com a LCA (busca binária)
  let lo = 0, hi = 2000;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (ativo('', '', m, false).liq < lca.liq) lo = m; else hi = m; }
  const empate = hi;
  const diaTxt = `${d} ${d === 1 ? 'dia' : 'dias'}`;
  const outros = L.filter(x => x !== lca);
  const melhorOutro = outros.reduce((a, b) => b.liq > a.liq ? b : a);
  const verdict = win === lca
    ? `<div class="verdict good">Em ${diaTxt}, a LCA a ${pct(lca.pc, 0)} do CDI rende <b>${brl(lca.liq)}</b> líquidos, ${brl(lca.liq - melhorOutro.liq)} a mais que a melhor opção tributada (${melhorOutro.nome}).
        <small>${iofP ? `Resgatando em ${diaTxt}, o IOF fica com ${pct(IOF[d], 0)} do rendimento e o IR com 22,5% do que sobra. ` : 'Com 30 dias o IOF zera, mas o IR de 22,5% continua. '}Para empatar com essa LCA, um CDB teria que pagar <b>${empate > 1000 ? 'mais de 1.000%' : pct(empate, 0)} do CDI</b>.</small></div>`
    : `<div class="verdict">Em ${diaTxt}, a melhor opção é ${win.nome} (${brl(win.liq)} líquidos). A LCA renderia ${brl(lca.liq)}.
        <small>Para empatar com a LCA a ${pct(lca.pc, 0)} do CDI, um CDB teria que pagar ${pct(empate, 0)} do CDI.</small></div>`;
  out.innerHTML = verdict +
    `<h3 style="font-size:14px;margin:16px 0 4px;color:var(--muted)">Quanto sobra no bolso em ${diaTxt} com ${brl(V)}</h3>` +
    ord.map(x => `<div class="cp-bar ${x === win ? 'win' : ''}"><div class="nm">${x.nome}<small>${x.sub}</small></div>
      <div class="tr"><div class="fl" style="width:${Math.max(x.liq / max * 100, 0.5).toFixed(1)}%"></div></div>
      <div class="vl">${brl(x.liq)}<small>= ${pct(x.pcLiq, 0)} do CDI</small></div></div>`).join('') +
    `<div class="table-wrap" style="margin-top:12px"><table id="tCurto"><thead><tr><th>Em R$</th><th class="n">Bruto</th><th class="n">IOF</th><th class="n">IR</th><th class="n">Líquido</th></tr></thead><tbody>` +
    ord.map(x => `<tr class="${x === win ? 'win' : ''}"><td><b>${x.nome}</b></td><td class="n">${NUM2.format(x.b)}</td><td class="n ${x.iof ? 'bad' : ''}">${x.iof ? '−' + NUM2.format(x.iof) : 'isento'}</td><td class="n ${x.ir ? 'bad' : ''}">${x.ir ? '−' + NUM2.format(x.ir) : 'isento'}</td><td class="n"><b>${NUM2.format(x.liq)}</b></td></tr>`).join('') +
    `</tbody></table></div>
    <p class="note">CDI de ${pct(cdi)} a.a. (premissa acima), ${du} ${du === 1 ? 'dia útil' : 'dias úteis'} em ${diaTxt} corridos. IOF regressivo sobre o rendimento para resgates antes de 30 dias (${pct(IOF[d], 0)} em ${diaTxt}); IR de 22,5% (até 180 dias) sobre o rendimento após o IOF. LCA isenta de IR e IOF para pessoa física. Tesouro Selic considerado a 100% do CDI, sem taxa de custódia. Simulação, não é garantia de rentabilidade.</p>`;
  MSG.curto = ['Olá! Vi onde deixar o seu dinheiro por pouco tempo:', '', `💰 Valor: ${brl(V)} · 📅 Prazo: ${diaTxt}`, '',
    ...ord.map((x, i) => `${i === 0 ? '🥇' : `${i + 1}º`} ${x.nome} (${x.sub}): ${brl(x.liq)} líquidos`), '',
    `✅ A melhor opção é ${win.nome}.${iofP ? ` Em menos de 30 dias, os investimentos com IR também pagam IOF (${pct(IOF[d], 0)} do rendimento nesse prazo), e a LCA é isenta dos dois.` : ''}`, '',
    `CDI de ${pct(cdi)} ao ano. ${AVISO_SIMULACAO}`].join('\n');
}
$('cp_slider').addEventListener('input', e => { $('cp_dias').value = e.target.value; calcular(); });
['isento', 'cupons', 'compostos', 'parado', 'curto'].forEach(k => ligarMensagem('msg_' + k, () => MSG[k]));

// ---------- Abas, premissas e persistência ----------
function aba() {
  const t = (location.hash || '#isento').slice(1);
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.t === t));
  ['isento', 'cupons', 'compostos', 'parado'].forEach(k => $('pane-' + k).hidden = k !== t);
  calcular();
}
function calcular() {
  const s = {}; CAMPOS.forEach(c => { const el = $(c); s[c] = el.type === 'checkbox' ? el.checked : el.value; }); store.set('rw_rfcalc', s);
  const t = (location.hash || '#isento').slice(1);
  if (t === 'isento') calcIsento(); else if (t === 'cupons') calcCupons(); else if (t === 'parado') { calcParado(); calcCurto(); } else calcCompostos();
}
(async function init() {
  const s = store.get('rw_rfcalc', null);
  if (s) CAMPOS.forEach(c => { if (s[c] === undefined) return; const el = $(c); if (el.type === 'checkbox') el.checked = s[c]; else el.value = s[c]; });
  if (!$('c_ini').value) $('c_ini').value = todayISO();
  if (!$('c_venc').value) $('c_venc').value = addMeses(todayISO(), 60);
  // premissas: usa CDI e IPCA 12m do Banco Central se o usuário não definiu
  if (!$('p_cdi').value || !$('p_ipca').value) {
    try {
      const d = await carregarDados('macro.json');
      const get = id => d.itens.find(i => i.id === id)?.valor;
      if (!$('p_cdi').value && get('cdi')) $('p_cdi').value = NUM2.format(get('cdi'));
      if (!$('p_ipca').value && get('ipca_12m')) $('p_ipca').value = NUM2.format(get('ipca_12m'));
      $('premNota').textContent = 'Preenchido com o CDI atual e o IPCA dos últimos 12 meses (Banco Central). Ajuste se quiser outra projeção.';
    } catch {
      if (!$('p_cdi').value) $('p_cdi').value = '13,40';
      if (!$('p_ipca').value) $('p_ipca').value = '4,50';
    }
  }
  CAMPOS.forEach(c => { $(c).addEventListener('input', calcular); $(c).addEventListener('change', calcular); });
  window.addEventListener('hashchange', aba);
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(calcular, 200); });
  aba();
})();
