// Tributação · Simulador de PGBL (ano-calendário 2026, declaração de 2027)
// Quanto o cliente pode aportar para deduzir até 12% da renda tributável e quanto economiza de IR.
// Compara sempre o melhor modelo (completo × simplificado), com e sem o aporte. O nome do cliente não é salvo.
const $ = id => document.getElementById(id);
const n = id => { const v = parseNum($(id).value); return Number.isFinite(v) && v > 0 ? v : 0; };
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const ANO = 2026;
// Tabela progressiva anual 2026 (sem mudança em relação a maio/2025), redutor da Lei 15.270/2025 e limites da declaração
const FAIXAS = [[29145.60, 0, 0], [33919.80, 0.075, 2185.92], [45012.60, 0.15, 4729.91], [55976.16, 0.225, 8105.85], [Infinity, 0.275, 10904.66]];
const SIMPL = 17640, DEP = 2275.08, EDUC = 3561.50, LIM = 0.12;
const INSS = [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]]; // empregado, 2026 (teto R$ 8.475,55)
const CAMPOS = ['p_modo', 'p_sal', 'p_ferias', 'p_anual', 'p_outras', 'p_contrib', 'p_inss', 'p_dep', 'p_saude', 'p_educ', 'p_pensao', 'p_ja', 'p_ap', 'p_ret'];
const AVISO_TIT = 'Aviso importante: simulação informativa';
const AVISO_PGBL = 'Feita com as informações fornecidas e as regras do Imposto de Renda para o ano-calendário de 2026. Não é consultoria contábil ou tributária e não substitui um contador. A economia real depende da declaração completa do cliente. O assessor de investimentos e a corretora não se responsabilizam por diferenças entre esta simulação e o imposto efetivamente apurado.';
let R = null;

// ---------- Regras de cálculo ----------
function tabela(base) {
  if (!(base > 0)) return 0;
  const f = FAIXAS.find(x => base <= x[0]);
  return Math.max(0, base * f[1] - f[2]);
}
const aliqMarginal = base => (FAIXAS.find(x => base <= x[0]) || FAIXAS[4])[1];
function redutor(rt, imposto) { // depende dos rendimentos tributáveis (não da base), limitado ao imposto
  let r = 0;
  if (rt <= 60000) r = 2694.15; else if (rt <= 88200) r = 8429.73 - 0.095575 * rt;
  return Math.max(0, Math.min(r, imposto));
}
const irDe = (base, rt) => { const i = tabela(base); return r2(i - redutor(rt, i)); };
function inssMes(sal) {
  let c = 0, ant = 0;
  for (const [teto, a] of INSS) { if (sal > ant) c += (Math.min(sal, teto) - ant) * a; ant = teto; }
  return c;
}
const inssAno = sal => r2(inssMes(sal) * 11 + inssMes(sal * 4 / 3)); // 12 salários, um deles com 1/3 de férias (sem o 13º, que é tributado à parte)

function calcularPGBL() {
  const modo = $('p_modo').value, sal = n('p_sal'), comFerias = $('p_ferias').checked;
  const rendaSal = modo === 'mensal' ? r2(sal * 12 + (comFerias ? sal / 3 : 0)) : n('p_anual');
  const RT = r2(rendaSal + n('p_outras'));
  if (!(RT > 0)) return null;
  const inssEst = modo === 'mensal' && sal > 0 ? (comFerias ? inssAno(sal) : r2(inssMes(sal) * 12)) : 0;
  const inss = $('p_inss').value.trim() ? n('p_inss') : inssEst;
  const dep = Math.max(0, Math.floor(n('p_dep')));
  const educ = Math.min(n('p_educ'), EDUC * (1 + dep));
  const dedBase = r2(inss + dep * DEP + educ + n('p_saude') + n('p_pensao'));
  const contrib = $('p_contrib').value !== 'nao';
  const limite = r2(RT * LIM), ja = n('p_ja');
  const apMax = r2(Math.max(0, limite - ja));
  const apTxt = $('p_ap').value.trim();
  const ap = apTxt ? n('p_ap') : apMax;
  const ded = x => contrib ? Math.min(ja + x, limite) : 0;
  const irC = x => irDe(Math.max(0, RT - dedBase - ded(x)), RT);
  const descSimpl = Math.min(RT * 0.2, SIMPL), irS = irDe(RT - descSimpl, RT);
  const melhor = x => { const c = irC(x); return c <= irS ? { ir: c, modelo: 'completo' } : { ir: irS, modelo: 'simplificado' }; };
  const sem = melhor(0), com = melhor(ap);
  const economia = r2(sem.ir - com.ir);
  const baseCom = Math.max(0, RT - dedBase - ded(ap));
  const pontos = [0.25, 0.5, 0.75, 1].map(f => { const a = r2(apMax * f); return { f, a, eco: r2(sem.ir - melhor(a).ir) }; });
  const ret = n('p_ret');
  return {
    modo, sal, RT, rendaSal, outras: n('p_outras'), inss, inssEst, inssDigitado: !!$('p_inss').value.trim(), dep, educ, saude: n('p_saude'), pensao: n('p_pensao'), dedBase,
    contrib, limite, ja, apMax, ap, apAcima: Math.max(0, r2(ja + ap - limite)), irS, irC0: irC(0), irCap: irC(ap), sem, com, economia,
    marg: aliqMarginal(Math.max(0, RT - dedBase - ded(0))), margCom: aliqMarginal(baseCom), pontos, ret,
    restSem: ret ? r2(ret - sem.ir) : null, restCom: ret ? r2(ret - com.ir) : null, isento: RT <= 60000,
  };
}

// ---------- Tela ----------
const pctTxt = (v, d = 1) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: d }).format(v)}%`;
function diasAteFimDoAno() { const h = new Date(), f = new Date(h.getFullYear(), 11, 31, 23, 59); return Math.max(0, Math.ceil((f - h) / 864e5)); }
function calcular() {
  salvar();
  const modo = $('p_modo').value;
  $('boxMensal').style.display = modo === 'mensal' ? 'contents' : 'none'; $('boxAnual').style.display = modo === 'mensal' ? 'none' : 'contents';
  R = calcularPGBL();
  const out = $('out');
  $('inssEst').textContent = R && R.inssEst ? `estimado: ${brl(R.inssEst)}` : '';
  $('apMaxTxt').textContent = R ? `máximo dedutível: ${brl(R.apMax)}` : '';
  $('p_ap').placeholder = R ? NUM2.format(R.apMax) : '';
  ['btnPdf', 'btnMail'].forEach(id => $(id).disabled = !R);
  if (!R) { out.innerHTML = '<p class="note">Informe a renda do cliente para simular.</p>'; return; }
  let verd;
  if (!R.contrib) verd = '<div class="verdict bad">Sem benefício: quem não contribui para o INSS (ou regime próprio) e não é aposentado não pode deduzir o PGBL.<small>Nesse caso, o VGBL costuma fazer mais sentido (o IR no resgate incide só sobre o rendimento).</small></div>';
  else if (R.isento) verd = `<div class="verdict neutral">Com ${brl(R.RT)} de renda tributável no ano, o cliente já fica isento de IR em ${ANO}<small>Pela Lei 15.270, renda tributável de até R$ 60 mil por ano não paga imposto. O PGBL não traz economia agora.</small></div>`;
  else if (R.economia <= 0.004) verd = `<div class="verdict neutral">O aporte não reduz o imposto deste cliente<small>${R.sem.modelo === 'simplificado' ? `O desconto simplificado (${brl(Math.min(R.RT * 0.2, SIMPL))}) continua maior que todas as deduções, mesmo com o PGBL. ` : ''}${R.ap <= 0 ? 'Informe um valor de aporte maior que zero. ' : ''}${R.ja >= R.limite ? 'O limite de 12% já foi usado com os aportes feitos no ano.' : ''}</small></div>`;
  else verd = `<div class="verdict good">Economia estimada de ${brl(R.economia)} no IR com um aporte de ${brl(R.ap)}
      <small>De cada R$ 100 aportados, cerca de ${brl(R.economia / R.ap * 100)} voltam como imposto a menos na declaração de ${ANO + 1}. Custo efetivo do aporte: ${brl(R.ap - R.economia)}.</small></div>`;
  out.innerHTML = verd + `
    <div class="kpis">
      <div class="kpi"><div class="l">Renda tributável no ano</div><div class="v">${brl(R.RT)}</div><div class="s">${R.modo === 'mensal' ? `${brl(R.sal)} × 12${$('p_ferias').checked ? ' + 1/3 de férias' : ''}${R.outras ? ` + ${brl(R.outras)} de outras rendas` : ''} · sem o 13º` : 'informada'}</div></div>
      <div class="kpi"><div class="l">Limite do PGBL (12%)</div><div class="v">${brl(R.limite)}</div><div class="s">${R.ja ? `já aportado ${brl(R.ja)} · falta ${brl(R.apMax)}` : `aporte até 31/12/${ANO}`}</div></div>
      <div class="kpi orange"><div class="l">Economia no IR</div><div class="v">${brl(R.economia)}</div><div class="s">${R.ap ? `${pctTxt(R.economia / R.ap * 100)} do aporte de ${brl(R.ap)}` : 'informe o aporte'}</div></div>
      <div class="kpi"><div class="l">Alíquota marginal</div><div class="v">${pctTxt(R.marg * 100)}</div><div class="s">imposto sobre a última fatia da renda</div></div>
    </div>
    ${R.apAcima > 0 ? `<p class="note" style="color:var(--bad)">Atenção: ${brl(R.apAcima)} passam do limite de 12% e não reduzem o IR. Esse excedente pode ir para um VGBL.</p>` : ''}
    <div class="conta">
      <div><span>IR no ano sem o aporte <small>(modelo ${R.sem.modelo})</small></span><b>${brl(R.sem.ir)}</b></div>
      <div><span>IR no ano com o aporte <small>(modelo ${R.com.modelo})</small></span><b>${brl(R.com.ir)}</b></div>
      <div class="t"><span>Economia</span><b>${brl(R.economia)}</b></div>
      ${R.ret ? `<div><span>IR retido no ano (holerite e outros)</span><b>${brl(R.ret)}</b></div>
      <div><span>Na declaração, sem o aporte</span><b class="${R.restSem >= 0 ? 'good' : 'bad'}">${R.restSem >= 0 ? 'restituição de ' + brl(R.restSem) : 'a pagar ' + brl(-R.restSem)}</b></div>
      <div><span>Na declaração, com o aporte</span><b class="${R.restCom >= 0 ? 'good' : 'bad'}">${R.restCom >= 0 ? 'restituição de ' + brl(R.restCom) : 'a pagar ' + brl(-R.restCom)}</b></div>` : ''}
    </div>
    ${R.contrib && !R.isento && R.apMax > 0 ? `<div class="table-wrap" style="margin-top:12px"><table class="memo">
      <thead><tr><th>Aporte até 31/12</th><th class="n">Economia no IR</th><th class="n">Volta a cada R$ 100</th></tr></thead>
      <tbody>${R.pontos.map(p => `<tr${Math.abs(p.a - R.ap) < 0.01 ? ' class="win"' : ''}><td>${brl(p.a)} <small>${p.f * 100}% do limite</small></td><td class="n good">${brl(p.eco)}</td><td class="n">${p.a ? brl(p.eco / p.a * 100) : '—'}</td></tr>`).join('')}</tbody>
    </table></div>` : ''}
    <details class="memo-det"><summary>Ver a conta completa</summary>
      <div class="conta">
        <div><span>Rendimentos tributáveis</span><b>${brl(R.RT)}</b></div>
        <div><span>(−) INSS / previdência oficial${R.inssDigitado ? '' : ' (estimado)'}</span><b>−${brl(R.inss)}</b></div>
        ${R.dep ? `<div><span>(−) Dependentes (${R.dep} × ${brl(DEP)})</span><b>−${brl(R.dep * DEP)}</b></div>` : ''}
        ${R.educ ? `<div><span>(−) Educação (limite de ${brl(EDUC)} por pessoa)</span><b>−${brl(R.educ)}</b></div>` : ''}
        ${R.saude ? `<div><span>(−) Saúde</span><b>−${brl(R.saude)}</b></div>` : ''}
        ${R.pensao ? `<div><span>(−) Pensão alimentícia judicial</span><b>−${brl(R.pensao)}</b></div>` : ''}
        <div><span>(−) PGBL (já aportado + simulado, até 12%)</span><b>−${brl(R.contrib ? Math.min(R.ja + R.ap, R.limite) : 0)}</b></div>
        <div><span>IR no modelo completo (com aporte)</span><b>${brl(R.irCap)}</b></div>
        <div><span>IR no modelo simplificado (desconto de ${brl(Math.min(R.RT * 0.2, SIMPL))})</span><b>${brl(R.irS)}</b></div>
      </div>
      <p class="note">Tabela anual de ${ANO}${R.RT <= 88200 ? ' com o redutor da Lei 15.270/2025 (calculado sobre a renda tributável, não muda com o PGBL)' : ''}. INSS estimado pela tabela de ${ANO} (12 salários e 1/3 de férias, sem o 13º).</p>
    </details>
    <p class="note">${diasAteFimDoAno() ? `Faltam ${diasAteFimDoAno()} dias para 31/12: o aporte precisa estar no plano dentro de ${new Date().getFullYear()} para entrar na declaração do ano que vem. Muitas seguradoras fecham os aportes alguns dias antes.` : ''}</p>`;
}

// ---------- Mensagem, e-mail e PDF ----------
function textoCliente(email = false) {
  if (!R) return '';
  const nome = ($('p_nome').value.trim().split(' ')[0]) || '';
  const L = [`Olá${nome ? ', ' + nome : ''}! Fiz uma simulação de quanto você pode economizar no Imposto de Renda com um aporte em previdência PGBL:`, ''];
  if (!R.contrib) {
    L.push('Para deduzir o PGBL é preciso contribuir para o INSS (ou regime próprio) ou ser aposentado. No seu caso, o VGBL tende a ser mais indicado. Posso te explicar?');
  } else if (R.isento || R.economia <= 0.004) {
    L.push(`Pela simulação, o PGBL não reduziria o seu imposto em ${ANO}${R.isento ? ' (sua renda tributável fica na faixa isenta)' : R.sem.modelo === 'simplificado' ? ' (a declaração simplificada continua mais vantajosa para você)' : ''}. Vale olhar outras alternativas para a sua previdência.`);
  } else {
    L.push(`${email ? '•' : '💼'} Renda tributável estimada em ${ANO}: ${brl(R.RT)}`);
    L.push(`${email ? '•' : '🎯'} Limite para deduzir no IR (12% da renda): ${brl(R.limite)}${R.ja ? ` (você já aportou ${brl(R.ja)})` : ''}`);
    L.push(`${email ? '•' : '💰'} Aporte simulado: ${brl(R.ap)}, feito até 31/12/${ANO}`);
    L.push(`${email ? '•' : '✅'} Economia estimada no IR: ${brl(R.economia)} na declaração de ${ANO + 1}`);
    L.push('', `Na prática, de cada R$ 100 que você aportar, cerca de ${brl(R.economia / R.ap * 100)} voltam como imposto a menos (restituição maior ou imposto a pagar menor). O dinheiro continua seu, investido e rendendo.`);
    L.push('', 'Como funciona:');
    L.push('• O valor aportado no PGBL é abatido da sua renda tributável (até 12%), por isso o imposto do ano cai.');
    L.push('• O benefício vale para quem faz a declaração completa e contribui para o INSS (ou é aposentado).');
    L.push(`• O imposto não some, ele fica para o resgate e incide sobre o total. Na tabela regressiva, cai até 10% depois de 10 anos, abaixo dos cerca de ${pctTxt(R.economia / R.ap * 100)} que você economiza hoje.`);
  }
  L.push('', email ? 'Fico à disposição para tirarmos as dúvidas e fazer o aporte.' : 'Quer que eu te mostre as opções de plano? 😉');
  L.push('', `${email ? '' : '⚠️ '}${AVISO_TIT}. ${AVISO_PGBL}`);
  return L.join('\n');
}
function abrirEmail() {
  if (!R) return;
  const assunto = `Simulação: economia de ${brl(R.economia)} no IR com PGBL`;
  location.href = `mailto:?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(textoCliente(true))}`;
}
function gerarPdf() {
  if (!R) return;
  const nome = $('p_nome').value.trim();
  const D = PDFMini.novo(), M = 44, LW = D.W - 2 * M;
  let y = 58;
  D.cor(1, 0.35, 0).ret(M, y - 26, 4, 34, 0, true);
  D.cor(0.13, 0.06, 0.35).texto(M + 14, y - 6, 'Simulação de economia de IR com PGBL', 18, true);
  D.cor(0.4, 0.39, 0.48).texto(M + 14, y + 10, `${nome ? nome + ' · ' : ''}ano-calendário ${ANO} (declaração de ${ANO + 1}) · feita em ${new Date().toLocaleDateString('pt-BR')}`, 9.5);
  y += 40;
  // cartões
  const cards = [['Renda tributável no ano', brl(R.RT)], ['Limite do PGBL (12%)', brl(R.limite)], ['Aporte simulado', brl(R.ap)], ['Economia no IR', brl(R.economia)]];
  const cw = (LW - 18) / 4;
  cards.forEach(([t, v], i) => {
    const x = M + i * (cw + 6), dest = i === 3;
    D.cor(dest ? 1 : 0.95, dest ? 0.93 : 0.945, dest ? 0.88 : 0.97).ret(x, y, cw, 54, 0, true);
    D.cor(0.4, 0.39, 0.48).texto(x + 10, y + 18, t, 8);
    D.cor(dest ? 1 : 0.13, dest ? 0.35 : 0.06, dest ? 0 : 0.35).texto(x + 10, y + 40, v, 13, true);
  });
  y += 80;
  D.cor(0.12, 0.11, 0.2);
  if (R.contrib && !R.isento && R.economia > 0) {
    y = D.paragrafo(M, y, LW, `Com um aporte de ${brl(R.ap)} em PGBL até 31/12/${ANO}, o imposto de renda estimado do ano cai de ${brl(R.sem.ir)} para ${brl(R.com.ir)}. De cada R$ 100 aportados, cerca de ${brl(R.economia / R.ap * 100)} voltam como imposto a menos.`, 11, false, 1.4);
  } else {
    y = D.paragrafo(M, y, LW, 'Pela simulação, o PGBL não reduz o imposto deste ano para este perfil.', 11, false, 1.4);
  }
  // tabela de aportes
  if (R.contrib && !R.isento && R.apMax > 0) {
    y += 20; D.cor(0.13, 0.06, 0.35).texto(M, y, 'Quanto economiza conforme o aporte', 12, true); y += 18;
    D.cor(0.4, 0.39, 0.48).texto(M, y, 'Aporte até 31/12', 8.5, true).texto(M + LW * 0.62, y, 'Economia no IR', 8.5, true, 'r').texto(M + LW, y, 'Volta a cada R$ 100', 8.5, true, 'r');
    R.pontos.forEach(p => {
      y += 17; D.cor(0.86, 0.85, 0.9).linha(M, y - 12, M + LW, y - 12, 0.4);
      D.cor(0.12, 0.11, 0.2).texto(M, y, `${brl(p.a)}  (${p.f * 100}% do limite)`, 10).texto(M + LW * 0.62, y, brl(p.eco), 10, true, 'r').texto(M + LW, y, p.a ? brl(p.eco / p.a * 100) : '-', 10, false, 'r');
    });
  }
  // como funciona
  y += 30; D.cor(0.13, 0.06, 0.35).texto(M, y, 'Como funciona', 12, true); y += 6;
  [['Dedução de até 12%', 'O valor aportado no PGBL no ano é abatido da renda tributável, até 12% dela. Com a base menor, o imposto cai e a restituição aumenta (ou o imposto a pagar diminui).'],
   ['Quem pode', 'Quem faz a declaração no modelo completo e contribui para o INSS ou regime próprio (ou já é aposentado). O aporte precisa ser feito dentro do ano.'],
   ['O imposto é adiado', 'No resgate, o IR incide sobre o valor total (aportes + rendimentos). Na tabela regressiva a alíquota cai com o tempo: 35% até 2 anos e 10% depois de 10 anos. A escolha entre tabela progressiva e regressiva pode ser feita até o primeiro resgate.'],
   ['Acima de 12%', 'O que passar do limite não reduz o IR; para esse excedente, o VGBL costuma ser mais indicado.']].forEach(([t, d]) => {
    y += 16; D.cor(0.12, 0.11, 0.2); y = D.paragrafo(M, y, LW, t, 10.5, true, 1.3) - 13.65;
    D.cor(0.3, 0.29, 0.38); y = D.paragrafo(M, y + 14, LW, d, 9.5, false, 1.38) - 13.1;
  });
  // premissas
  y += 26; D.cor(0.13, 0.06, 0.35).texto(M, y, 'Premissas da simulação', 10.5, true); y += 14;
  const prem = [`Rendimentos tributáveis: ${brl(R.RT)}`, `INSS/previdência oficial: ${brl(R.inss)}${R.inssDigitado ? '' : ' (estimado)'}`, R.dep ? `Dependentes: ${R.dep}` : '', R.educ ? `Educação: ${brl(R.educ)}` : '', R.saude ? `Saúde: ${brl(R.saude)}` : '', R.pensao ? `Pensão alimentícia: ${brl(R.pensao)}` : '', R.ja ? `PGBL já aportado no ano: ${brl(R.ja)}` : '', `IR sem aporte: ${brl(R.sem.ir)} (modelo ${R.sem.modelo}) · com aporte: ${brl(R.com.ir)} (modelo ${R.com.modelo})`].filter(Boolean).join(' · ');
  D.cor(0.3, 0.29, 0.38); y = D.paragrafo(M, y, LW, prem, 8.8, false, 1.4);
  // aviso
  y += 14;
  const avL = D.quebrar(AVISO_PGBL, LW - 24, 8.3), avH = 30 + avL.length * 8.3 * 1.35;
  if (y + avH > D.H - 30) { D.novaPagina(); y = 50; }
  D.cor(1, 0.95, 0.91).ret(M, y, LW, avH, 0, true);
  D.cor(1, 0.35, 0).ret(M, y, 3.5, avH, 0, true);
  D.cor(0.55, 0.2, 0).texto(M + 12, y + 15, AVISO_TIT.toUpperCase(), 8.8, true);
  D.cor(0.25, 0.18, 0.12); avL.forEach((l, i) => D.texto(M + 12, y + 29 + i * 8.3 * 1.35, l, 8.3));
  D.baixar(`Simulacao-PGBL-${ANO}${nome ? '-' + nome.split(' ')[0].normalize('NFD').replace(/[^\w]/g, '') : ''}.pdf`);
}

// ---------- Estado e eventos ----------
function salvar() { store.set('rw_pgbl', Object.fromEntries(CAMPOS.map(k => [k, $(k).type === 'checkbox' ? $(k).checked : $(k).value]))); }
function exemplo() {
  const v = { p_modo: 'mensal', p_sal: '15.000', p_ferias: true, p_outras: '', p_contrib: 'sim', p_inss: '', p_dep: '1', p_saude: '6.000', p_educ: '12.000', p_pensao: '', p_ja: '', p_ap: '', p_ret: '' };
  Object.entries(v).forEach(([k, x]) => { if ($(k).type === 'checkbox') $(k).checked = x; else $(k).value = x; });
  calcular();
}
(function init() {
  const s = store.get('rw_pgbl', null);
  if (s) CAMPOS.forEach(k => { if (s[k] === undefined) return; if ($(k).type === 'checkbox') $(k).checked = !!s[k]; else $(k).value = s[k]; });
  document.querySelectorAll('main input, main select').forEach(el => el.addEventListener('input', calcular));
  $('exemplo').addEventListener('click', exemplo);
  $('btnPdf').addEventListener('click', gerarPdf);
  $('btnMail').addEventListener('click', abrirEmail);
  ligarMensagem($('msg'), () => textoCliente(false));
  aplicarFold(document);
  calcular();
})();
