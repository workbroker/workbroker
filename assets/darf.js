// Tributação · DARF de renda variável (código 6015, pessoa física)
// Apura o imposto do mês (operações comuns, day trade e FIIs), calcula vencimento, multa e juros,
// gera o PDF do DARF preenchido e o passo a passo para o cliente. Nome, CPF e telefone não são salvos.
const $ = id => document.getElementById(id);
const n = id => { const v = parseNum($(id).value); return Number.isFinite(v) ? v : 0; };
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const CODIGO = '6015';
// aviso de responsabilidade: vai no PDF, na mensagem e na página (pedido do usuário em 29/11/2026)
const AVISO_TIT = 'Aviso importante: material apenas informativo';
const AVISO_DARF = 'Este cálculo é uma simulação de apoio, feita com os valores informados, e não substitui o trabalho de um contador. A apuração do imposto, a emissão e o pagamento do DARF são responsabilidade exclusiva do investidor. O assessor de investimentos e a corretora não fazem a apuração do imposto de renda nem a emissão de DARF, não recomendam usar este material no lugar de um profissional especializado e não se responsabilizam por valores, prazos, multas ou qualquer resultado do seu uso. Antes de pagar, confira os valores com um contador ou na ferramenta oficial da Receita Federal (Sicalc ou ReVar).';
const SICALC = 'https://sicalc.receita.fazenda.gov.br/sicalc/principal';
const REVAR = 'https://www.gov.br/pt-br/servicos/apurar-imposto-sobre-renda-variavel';
const CAMPOS = ['d_mes', 'd_av', 'd_ar', 'd_ars', 'd_or', 'd_ors', 'd_dt', 'd_dts', 'd_fii', 'd_fiis', 'd_pc', 'd_pd', 'd_pf', 'd_ic', 'd_id', 'd_ia', 'd_pend'];
let SELIC_MES = {}, SELIC_META = 15, R = null;

// ---------- Datas: feriados nacionais e dias úteis bancários ----------
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const br = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const dataDe = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d, 12); };
function pascoa(a) {
  const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3);
  const i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - i - l) % 7, mm = Math.floor((b + 11 * i + 22 * m) / 451);
  const mes = Math.floor((i + m - 7 * mm + 114) / 31), dia = ((i + m - 7 * mm + 114) % 31) + 1;
  return new Date(a, mes - 1, dia, 12);
}
const FER = {};
function feriados(a) {
  if (FER[a]) return FER[a];
  const s = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25', '12-31'].map(x => `${a}-${x}`)); // 31/12: sem expediente bancário
  const p = pascoa(a), mais = k => { const d = new Date(p); d.setDate(d.getDate() + k); return iso(d); };
  [-48, -47, -2, 60].forEach(k => s.add(mais(k))); // carnaval (seg e ter), sexta-feira santa, Corpus Christi
  return (FER[a] = s);
}
const util = d => d.getDay() !== 0 && d.getDay() !== 6 && !feriados(d.getFullYear()).has(iso(d));
function ultimoDiaUtil(a, m) { // m de 0 a 11
  const d = new Date(a, m + 1, 0, 12);
  while (!util(d)) d.setDate(d.getDate() - 1);
  return d;
}

// ---------- Selic do mês (juros de atraso) ----------
const ym = d => d.getFullYear() * 12 + d.getMonth();
function selicDoMes(k) { // k = ano*12+mês; devolve [valor %, estimado?]
  const chave = `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`;
  if (k < ym(new Date()) && Number.isFinite(SELIC_MES[chave])) return [SELIC_MES[chave], false]; // mês corrente ainda está incompleto
  return [(Math.pow(1 + SELIC_META / 100, 1 / 12) - 1) * 100, true];
}

// ---------- Apuração ----------
const sinal = id => $(id).value === '-' ? -1 : 1;
function bloco(res, prej, aliq) { // resultado do mês, prejuízo acumulado (positivo), alíquota
  const comp = res > 0 ? Math.min(prej, res) : 0;
  const base = res > 0 ? res - comp : 0;
  return { res, prej, comp, base, aliq, ir: r2(base * aliq), prejFim: res > 0 ? prej - comp : prej - res };
}
function apurar() {
  const mes = $('d_mes').value;
  if (!/^\d{4}-\d{2}$/.test(mes)) return null;
  const [a, m] = mes.split('-').map(Number);
  const av = n('d_av'), ar = n('d_ar') * sinal('d_ars');
  const isento = ar > 0 && av <= 20000;
  const comum = bloco((isento ? 0 : ar) + n('d_or') * sinal('d_ors'), n('d_pc'), 0.15);
  const dt = bloco(n('d_dt') * sinal('d_dts'), n('d_pd'), 0.20);
  const fii = bloco(n('d_fii') * sinal('d_fiis'), n('d_pf'), 0.20);
  const irDevido = r2(comum.ir + dt.ir + fii.ir);
  const irrf = r2(n('d_ic') + n('d_id') + n('d_ia'));
  const irrfUsado = Math.min(irrf, irDevido), irrfSobra = r2(irrf - irrfUsado);
  const pend = r2(n('d_pend'));
  const principal = r2(irDevido - irrfUsado + pend);
  const pa = new Date(a, m, 0, 12);                   // último dia do mês de apuração
  const venc = ultimoDiaUtil(a, m);                   // último dia útil do mês seguinte (m já é o mês seguinte em base 0)
  const pagS = $('d_pag').value || iso(new Date());
  const pag = dataDe(pagS);
  let multaP = 0, jurosP = 0, dias = 0, estimado = false, mesesSelic = [];
  if (principal >= 10 && pag > venc) {
    dias = Math.round((pag - venc) / 864e5);
    multaP = Math.min(20, 0.33 * dias);
    if (ym(pag) > ym(venc)) {
      for (let k = ym(venc) + 1; k < ym(pag); k++) { const [v, e] = selicDoMes(k); jurosP += v; estimado ||= e; mesesSelic.push([k, v, e]); }
      jurosP += 1;
    }
  }
  const multa = r2(principal * multaP / 100), juros = r2(principal * jurosP / 100);
  return {
    a, m, mes, av, ar, isento, comum, dt, fii, irDevido, irrf, irrfUsado, irrfSobra, pend, principal,
    pa, venc, pag, dias, multaP, jurosP, multa, juros, total: r2(principal + multa + juros), estimado, mesesSelic,
    vendasAcoes: av, temDarf: principal >= 10, atrasado: principal >= 10 && pag > venc,
    nomeMes: `${MESES[m - 1]} de ${a}`, nomeMesVenc: MESES[venc.getMonth()],
  };
}

// ---------- CPF ----------
const soDig = s => String(s || '').replace(/\D/g, '');
function cpfValido(c) {
  c = soDig(c); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = k => { let s = 0; for (let i = 0; i < k; i++) s += +c[i] * (k + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}
const fmtCpf = c => { c = soDig(c); return c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c; };
const fmtTel = t => { t = soDig(t); if (t.length === 11) return `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}`; if (t.length === 10) return `(${t.slice(0, 2)}) ${t.slice(2, 6)}-${t.slice(6)}`; return t; };
const valorDarf = v => NUM2.format(v); // 1.234,56 (sem R$, como nos campos do DARF)

// ---------- Tela ----------
function linhaBloco(nome, b, extra = '') {
  if (!b.res && !b.prej) return '';
  return `<tr><td><b>${nome}</b>${extra}</td><td class="n ${b.res < 0 ? 'bad' : ''}">${brl(b.res)}</td><td class="n">${b.comp ? '−' + brl(b.comp) : '—'}</td><td class="n">${brl(b.base)}</td><td class="n">${pct(b.aliq * 100, 0)}</td><td class="n"><b>${brl(b.ir)}</b></td><td class="n">${brl(b.prejFim)}</td></tr>`;
}
function calcular() {
  salvar();
  R = apurar();
  const out = $('out'), campos = $('campos'), passos = $('passos');
  $('btnPdf').disabled = true;
  if (!R) { out.innerHTML = '<p class="note">Escolha o mês das operações.</p>'; campos.innerHTML = ''; passos.innerHTML = ''; return; }
  const vazio = !R.ar && !n('d_or') && !n('d_dt') && !n('d_fii') && !R.pend;
  if (vazio) { out.innerHTML = '<p class="note">Preencha o resultado do mês (lucro ou prejuízo) de pelo menos um tipo de operação. Use a nota de corretagem ou o informe da corretora.</p>'; campos.innerHTML = ''; passos.innerHTML = ''; return; }

  let verd;
  if (R.temDarf) verd = `<div class="verdict ${R.atrasado ? 'bad' : 'good'}">DARF de ${brl(R.total)} · ${R.atrasado ? `em atraso (vencia em ${br(R.venc)})` : `pagar até ${br(R.venc)}`}
      <small>Imposto de ${R.nomeMes}, código ${CODIGO}.${R.atrasado ? ` Inclui multa de ${brl(R.multa)} e juros de ${brl(R.juros)}, válidos para pagamento em ${br(R.pag)}.` : ` Vence no último dia útil de ${R.nomeMesVenc}.`}</small></div>`;
  else if (R.principal > 0) verd = `<div class="verdict neutral">Não emitir DARF este mês: o imposto é de ${brl(R.principal)}, abaixo de R$ 10,00
      <small>A Receita não aceita DARF abaixo de R$ 10. Some esse valor ao imposto do próximo mês (campo "Imposto abaixo de R$ 10 de meses anteriores").</small></div>`;
  else verd = `<div class="verdict good">Não há imposto a pagar em ${R.nomeMes}
      <small>${R.isento && R.irDevido === 0 ? `As vendas de ações somaram ${brl(R.av)} (até R$ 20 mil), então o lucro de ${brl(R.ar)} com ações é isento. ` : ''}${R.irDevido > 0 ? 'O IR retido na fonte cobriu o imposto do mês. ' : ''}${[R.comum, R.dt, R.fii].some(b => b.prejFim > 0) ? 'Anote o prejuízo para compensar nos próximos meses.' : ''}</small></div>`;

  out.innerHTML = verd + `
    <div class="table-wrap"><table class="memo">
      <thead><tr><th>Operação</th><th class="n">Resultado do mês</th><th class="n">Prejuízo compensado</th><th class="n">Base</th><th class="n">IR</th><th class="n">Imposto</th><th class="n">Prejuízo p/ próximo mês</th></tr></thead>
      <tbody>
        ${linhaBloco('Operações comuns', R.comum, R.isento ? `<small>lucro de ${brl(R.ar)} em ações isento (vendas de ${brl(R.av)})</small>` : (R.ar ? `<small>ações: vendas de ${brl(R.av)}${R.av > 20000 ? ', acima de R$ 20 mil' : ''}</small>` : ''))}
        ${linhaBloco('Day trade', R.dt)}
        ${linhaBloco('FIIs e Fiagros', R.fii)}
      </tbody></table></div>
    <div class="conta">
      <div><span>Imposto do mês</span><b>${brl(R.irDevido)}</b></div>
      ${R.irrf ? `<div><span>(−) IR retido na fonte ("dedo-duro")</span><b>−${brl(R.irrfUsado)}</b></div>` : ''}
      ${R.pend ? `<div><span>(+) Imposto abaixo de R$ 10 de meses anteriores</span><b>${brl(R.pend)}</b></div>` : ''}
      <div class="t"><span>Valor do principal</span><b>${brl(R.principal)}</b></div>
      ${R.atrasado ? `<div><span>(+) Multa: ${NUM2.format(R.multaP)}% (${R.dias} dias × 0,33%, máx. 20%)</span><b>${brl(R.multa)}</b></div>
      <div><span>(+) Juros: ${NUM2.format(R.jurosP)}% (Selic de ${R.mesesSelic.length} ${R.mesesSelic.length === 1 ? 'mês' : 'meses'} + 1%)${R.estimado ? ' · Selic estimada em algum mês' : ''}</span><b>${brl(R.juros)}</b></div>
      <div class="t"><span>Total a pagar</span><b>${brl(R.total)}</b></div>` : ''}
    </div>
    ${R.irrfSobra ? `<p class="note">Sobra de IR retido na fonte: ${brl(R.irrfSobra)} — compensa nos próximos meses do mesmo ano (ou na declaração anual).</p>` : ''}
    ${R.atrasado && R.estimado ? '<p class="note">A Selic de algum mês ainda não foi publicada e foi estimada pela meta atual. Confira o valor no Sicalc antes de pagar.</p>' : ''}`;

  // campos do DARF (toque para copiar)
  const nome = $('d_nome').value.trim(), cpf = soDig($('d_cpf').value), okCpf = cpfValido(cpf);
  $('cpfAviso').textContent = cpf && !okCpf ? 'CPF inválido: confira os números.' : '';
  if (R.temDarf) {
    const F = [
      ['01', 'Nome / telefone', nome ? `${nome}${$('d_tel').value ? ' · ' + fmtTel($('d_tel').value) : ''}` : '— preencha o nome do cliente —'],
      ['02', 'Período de apuração', br(R.pa)], ['03', 'Número do CPF', okCpf ? fmtCpf(cpf) : '— preencha o CPF —'],
      ['04', 'Código da receita', CODIGO], ['05', 'Número de referência', '(deixar em branco)'], ['06', 'Data de vencimento', br(R.venc)],
      ['07', 'Valor do principal', valorDarf(R.principal)], ['08', 'Valor da multa', R.multa ? valorDarf(R.multa) : '—'],
      ['09', 'Valor dos juros', R.juros ? valorDarf(R.juros) : '—'], ['10', 'Valor total', valorDarf(R.total)],
    ];
    campos.innerHTML = `<div class="darf">${F.map(([k, l, v]) => `<button type="button" class="dc${k === '10' ? ' tot' : ''}" data-v="${esc(v)}"><span class="k">${k}</span><span class="l">${l}</span><span class="v">${esc(v)}</span></button>`).join('')}</div>
      <p class="note">Toque em um campo para copiar. São exatamente os dados que o banco pede em "DARF sem código de barras".</p>`;
    $('btnPdf').disabled = false;
    $('pdfAviso').textContent = !nome || !okCpf ? 'Preencha nome e CPF do cliente para o PDF sair completo.' : '';
  } else { campos.innerHTML = '<p class="note">Sem DARF para este mês.</p>'; $('pdfAviso').textContent = ''; }

  passos.innerHTML = `<ol class="passos">${proximosPassos(R).map(p => `<li><b>${esc(p[0])}</b>${p[1] ? `<span>${p[1]}</span>` : ''}</li>`).join('')}</ol>`;
}

// passo a passo (o mesmo texto vai para a tela, o PDF e a mensagem)
function proximosPassos(R, texto = false) {
  const lk = (url, t) => texto ? `${t} (${url})` : `<a href="${url}" target="_blank" rel="noopener">${t}</a>`;
  const P = [];
  const prejs = [['operações comuns', R.comum.prejFim], ['day trade', R.dt.prejFim], ['FIIs', R.fii.prejFim]].filter(x => x[1] > 0.004);
  if (R.temDarf) {
    P.push([`Pagar ${brl(R.total)} até ${br(R.atrasado ? R.pag : R.venc)}`, R.atrasado ? `O vencimento era ${br(R.venc)}. Multa e juros acima valem para pagamento em ${br(R.pag)}; se pagar em outro dia, refaça o cálculo.` : `É o último dia útil de ${R.nomeMesVenc}. Depois dessa data entram multa de 0,33% ao dia (até 20%) e juros pela Selic.`]);
    P.push(['No app do banco: Pagamentos › Tributos › DARF (sem código de barras)', `Digite: código da receita ${CODIGO}; período de apuração ${br(R.pa)}; CPF do cliente; vencimento ${br(R.venc)}; valor do principal ${valorDarf(R.principal)}${R.multa ? `; multa ${valorDarf(R.multa)}; juros ${valorDarf(R.juros)}` : ''}. Número de referência: em branco. O nome muda de banco para banco ("DARF comum", "DARF preto", "Impostos federais").`]);
    P.push(['Se o banco só aceitar código de barras ou PIX', `Gere o mesmo DARF em ${lk(SICALC, 'Sicalc Web da Receita')} › Preenchimento rápido › código ${CODIGO} › período ${String(R.m).padStart(2, '0')}/${R.a} › valor ${valorDarf(R.principal)}. Quem autorizou a B3 também pode gerar pelo ${lk(REVAR, 'ReVar no e-CAC')}.`]);
    P.push(['Guardar o comprovante por 5 anos', 'Ele prova o pagamento se a Receita perguntar.']);
  } else if (R.principal > 0) {
    P.push([`Não pagar nada agora; levar ${brl(R.principal)} para o próximo mês`, 'Some esse valor ao imposto do próximo mês com lucro. Quando a soma passar de R$ 10, emita um DARF só (código 6015).']);
  } else {
    P.push(['Nada a pagar este mês', R.isento ? 'O lucro com ações ficou isento porque as vendas do mês não passaram de R$ 20 mil.' : '']);
  }
  if (prejs.length) P.push(['Anotar o prejuízo para os próximos meses', `${prejs.map(([t, v]) => `${brl(v)} em ${t}`).join('; ')}. Ele abate lucros futuros do mesmo tipo e não vence.`]);
  if (R.irrfSobra > 0) P.push(['Anotar o IR retido que sobrou', `${brl(R.irrfSobra)} — desconta do imposto dos próximos meses do mesmo ano.`]);
  const anoDecl = R.a + 1;
  const decl = [];
  if (R.comum.res || R.dt.res || R.fii.res) decl.push(`ficha Renda variável, mês de ${MESES[R.m - 1]}: resultados de operações comuns, day trade${R.fii.res ? ' e FIIs (ficha própria de fundos imobiliários)' : ''}${R.temDarf ? `, imposto pago de ${brl(R.principal)}` : ''}${R.irrf ? ` e IR retido de ${brl(R.irrf - n('d_ia'))}` : ''}`);
  if (R.isento) decl.push(`lucro isento de ${brl(R.ar)} em ações vai em Rendimentos isentos, código 20 (soma do ano)`);
  if (decl.length) P.push([`Na declaração de ${anoDecl} (ano-base ${R.a})`, decl.join('; ') + '.']);
  return P;
}

// ---------- PDF ----------
function gerarPdf() {
  if (!R || !R.temDarf) return;
  const nome = $('d_nome').value.trim(), cpf = soDig($('d_cpf').value), tel = fmtTel($('d_tel').value);
  if (!nome || !cpfValido(cpf)) { toast('Preencha nome e CPF válidos do cliente'); $(nome ? 'd_cpf' : 'd_nome').focus(); return; }
  const D = PDFMini.novo(), M = 40, LW = D.W - 2 * M;
  const x0 = M, y0 = 44, H = 250, wL = LW * 0.52, xR = x0 + wL, wR = LW - wL, rowH = 23, rows = 9, h11 = H - rows * rowH;
  const k = 0.12; // cor da linha
  D.cor(k, k, k);
  // moldura
  D.ret(x0, y0, LW, H, 1.2);
  D.linha(xR, y0, xR, y0 + H, 1.2);
  // lado esquerdo: cabeçalho, 01 nome/telefone e aviso
  const hCab = 82, hNome = 70;
  D.texto(x0 + wL / 2, y0 + 20, 'MINISTÉRIO DA FAZENDA', 10, true, 'c');
  D.texto(x0 + wL / 2, y0 + 33, 'SECRETARIA DA RECEITA FEDERAL DO BRASIL', 8.2, true, 'c');
  D.texto(x0 + wL / 2, y0 + 45, 'Documento de Arrecadação de Receitas Federais', 8.2, false, 'c');
  D.texto(x0 + wL / 2, y0 + 72, 'DARF', 24, true, 'c');
  D.linha(x0, y0 + hCab, xR, y0 + hCab, 1);
  D.texto(x0 + 5, y0 + hCab + 10, '01', 7, true); D.texto(x0 + 18, y0 + hCab + 10, 'NOME / TELEFONE', 6.5);
  let yy = D.paragrafo(x0 + 8, y0 + hCab + 26, wL - 16, nome.toUpperCase(), 10.5, true, 1.25);
  if (tel) D.texto(x0 + 8, yy + 4, tel, 10);
  D.linha(x0, y0 + hCab + hNome, xR, y0 + hCab + hNome, 1);
  D.paragrafo(x0 + 8, y0 + hCab + hNome + 16, wL - 16, 'ATENÇÃO: É vedado o recolhimento de tributos administrados pela Secretaria da Receita Federal do Brasil (RFB) cujo valor total seja inferior a R$ 10,00. Ocorrendo tal situação, adicione esse valor ao tributo de mesmo código de períodos subsequentes, até que o total seja igual ou superior a R$ 10,00.', 7.2, false, 1.32);
  // lado direito: campos 02 a 10
  const F = [
    ['02', 'PERÍODO DE APURAÇÃO', br(R.pa)], ['03', 'NÚMERO DO CPF OU CNPJ', fmtCpf(cpf)], ['04', 'CÓDIGO DA RECEITA', CODIGO],
    ['05', 'NÚMERO DE REFERÊNCIA', ''], ['06', 'DATA DE VENCIMENTO', br(R.venc)], ['07', 'VALOR DO PRINCIPAL', valorDarf(R.principal)],
    ['08', 'VALOR DA MULTA', R.multa ? valorDarf(R.multa) : ''], ['09', 'VALOR DOS JUROS E / OU ENCARGOS DL - 1.025/69', R.juros ? valorDarf(R.juros) : ''],
    ['10', 'VALOR TOTAL', valorDarf(R.total)],
  ];
  const wLab = wR * 0.56;
  F.forEach(([num, lab, v], i) => {
    const y = y0 + i * rowH;
    if (i) D.linha(xR, y, x0 + LW, y, 0.8);
    D.linha(xR + wLab, y, xR + wLab, y + rowH, 0.8);
    D.texto(xR + 5, y + 9.5, num, 7, true);
    const ls = D.quebrar(lab, wLab - 24, 6.3);
    ls.forEach((l, j) => D.texto(xR + 18, y + 9.5 + j * 7.4, l, 6.3));
    if (v) D.texto(x0 + LW - 8, y + 16, v, num === '10' ? 11.5 : 10.5, true, 'r');
  });
  const y11 = y0 + rows * rowH;
  D.linha(xR, y11, x0 + LW, y11, 1);
  D.texto(xR + 5, y11 + 10, '11', 7, true); D.texto(xR + 18, y11 + 10, 'AUTENTICAÇÃO BANCÁRIA (Somente nas 1ª e 2ª vias)', 6.3);
  void h11;

  // linha de corte e orientações
  let y = y0 + H + 22;
  D.cor(0.55, 0.55, 0.6).linha(M, y, M + LW, y, 0.6, true).texto(M + LW, y - 4, 'destaque aqui', 6.5, false, 'r');
  // aviso de responsabilidade em destaque
  y += 16;
  const avL = D.quebrar(AVISO_DARF, LW - 24, 8.3), avH = 30 + avL.length * 8.3 * 1.35;
  D.cor(1, 0.95, 0.91).ret(M, y, LW, avH, 0, true);
  D.cor(1, 0.35, 0).ret(M, y, 3.5, avH, 0, true);
  D.cor(0.55, 0.2, 0).texto(M + 12, y + 15, AVISO_TIT.toUpperCase(), 8.8, true);
  D.cor(0.25, 0.18, 0.12); avL.forEach((l, i) => D.texto(M + 12, y + 29 + i * 8.3 * 1.35, l, 8.3));
  y += avH + 26;
  D.cor(0.13, 0.06, 0.35).texto(M, y, 'O que fazer agora', 14, true);
  y += 8;
  const passos = proximosPassos(R, true);
  passos.forEach((p, i) => {
    y += 16;
    if (y > D.H - 160) { D.novaPagina(); y = 50; }
    D.cor(1, 0.35, 0).texto(M, y, `${i + 1}.`, 10.5, true);
    D.cor(0.12, 0.11, 0.2); y = D.paragrafo(M + 16, y, LW - 16, p[0], 10.5, true, 1.3) - 13.65;
    if (p[1]) { D.cor(0.3, 0.29, 0.38); y = D.paragrafo(M + 16, y + 14, LW - 16, p[1], 9.2, false, 1.35) - 12.4; }
  });
  // memória de cálculo
  y += 30;
  if (y > D.H - 230) { D.novaPagina(); y = 50; }
  D.cor(0.13, 0.06, 0.35).texto(M, y, `Como chegamos ao valor · ${R.nomeMes}`, 12, true);
  y += 8;
  const linhas = [];
  [['Operações comuns (15%)', R.comum], ['Day trade (20%)', R.dt], ['FIIs e Fiagros (20%)', R.fii]].forEach(([t, b]) => {
    if (!b.res && !b.prej) return;
    linhas.push([t, `resultado ${brl(b.res)}${b.comp ? ` · prejuízo anterior compensado −${brl(b.comp)}` : ''} · base ${brl(b.base)}`, brl(b.ir)]);
  });
  if (R.isento) linhas.push(['Ações (isento)', `vendas de ${brl(R.av)} no mês, até R$ 20 mil: lucro de ${brl(R.ar)} não paga IR`, brl(0)]);
  linhas.push(['Imposto do mês', '', brl(R.irDevido)]);
  if (R.irrf) linhas.push(['(−) IR retido na fonte', R.irrfSobra ? `sobra de ${brl(R.irrfSobra)} para os próximos meses` : '', '−' + brl(R.irrfUsado)]);
  if (R.pend) linhas.push(['(+) Valores abaixo de R$ 10 de meses anteriores', '', brl(R.pend)]);
  linhas.push(['Valor do principal (campo 07)', '', brl(R.principal)]);
  if (R.atrasado) {
    linhas.push(['(+) Multa (campo 08)', `${NUM2.format(R.multaP)}% = ${R.dias} dias × 0,33% (máximo 20%)`, brl(R.multa)]);
    linhas.push(['(+) Juros (campo 09)', `${NUM2.format(R.jurosP)}% = Selic acumulada de ${R.mesesSelic.length} ${R.mesesSelic.length === 1 ? 'mês' : 'meses'} + 1% do mês do pagamento${R.estimado ? ' (Selic estimada em algum mês)' : ''}`, brl(R.juros)]);
  }
  linhas.push(['Total a pagar (campo 10)', '', brl(R.total)]);
  linhas.forEach(([t, d, v], i) => {
    y += 18;
    const fim = i === linhas.length - 1 || t.startsWith('Valor do principal');
    D.cor(0.12, 0.11, 0.2).texto(M, y, t, 9.5, fim);
    D.texto(M + LW, y, v, 9.5, true, 'r');
    const ls = d ? D.quebrar(d, LW * 0.46, 8) : [];
    if (ls.length) { D.cor(0.4, 0.39, 0.48); ls.forEach((l, j) => D.texto(M + LW * 0.36, y + j * 10, l, 8)); }
    const extra = Math.max(0, ls.length - 1) * 10;
    D.cor(0.86, 0.85, 0.9).linha(M, y + extra + 6, M + LW, y + extra + 6, 0.5);
    y += extra;
  });
  y += 30;
  if (y > D.H - 60) { D.novaPagina(); y = 50; }
  D.cor(0.4, 0.39, 0.48).paragrafo(M, y, LW, `Cálculo feito em ${br(new Date())} com os valores informados (resultado do mês, prejuízos acumulados e IR retido na fonte da nota de corretagem). Código ${CODIGO}: IRPF sobre ganhos líquidos em operações de bolsa. Simulação de apoio, sem responsabilidade do assessor ou da corretora pela apuração, pelos valores ou pelo pagamento; confira com um contador ou no Sicalc da Receita.`, 7.8, false, 1.35);
  D.baixar(`DARF-${CODIGO}-${R.mes}-${(nome.split(' ')[0] || 'cliente').normalize('NFD').replace(/[^\w]/g, '')}.pdf`);
}

// ---------- Mensagem para o cliente ----------
function mensagem() {
  if (!R) return '';
  const nome = ($('d_nome').value.trim().split(' ')[0]) || '';
  const L = [`Olá${nome ? ', ' + nome : ''}! Calculei o imposto das suas operações em bolsa de ${R.nomeMes}:`, ''];
  if (R.temDarf) {
    L.push(`🧾 DARF de ${brl(R.total)}${R.atrasado ? ` (com multa e juros por atraso)` : ''}`);
    L.push(`📅 Pagar até ${br(R.atrasado ? R.pag : R.venc)}`, '');
    L.push('Como pagar no app do seu banco: Pagamentos › Tributos › DARF (sem código de barras), com estes dados:');
    L.push(`• Código da receita: ${CODIGO}`, `• Período de apuração: ${br(R.pa)}`, `• CPF: o seu`, `• Vencimento: ${br(R.venc)}`, `• Valor principal: ${valorDarf(R.principal)}`);
    if (R.multa) L.push(`• Multa: ${valorDarf(R.multa)}`, `• Juros: ${valorDarf(R.juros)}`);
    L.push(`• Valor total: ${valorDarf(R.total)}`, '', 'Vou te mandar também o PDF com o DARF preenchido. Guarde o comprovante. 😉');
  } else if (R.principal > 0) {
    L.push(`✅ Não precisa pagar agora: o imposto deu ${brl(R.principal)}, abaixo do mínimo de R$ 10.`, 'Esse valor entra junto no próximo DARF.');
  } else {
    L.push('✅ Não há imposto a pagar neste mês.');
    if (R.isento) L.push(`Suas vendas de ações somaram ${brl(R.av)}, até R$ 20 mil, então o lucro é isento.`);
  }
  const prejs = [['operações comuns', R.comum.prejFim], ['day trade', R.dt.prejFim], ['FIIs', R.fii.prejFim]].filter(x => x[1] > 0.004);
  if (prejs.length) L.push('', `📉 Prejuízo para abater nos próximos meses: ${prejs.map(([t, v]) => `${brl(v)} (${t})`).join(', ')}.`);
  L.push('', `⚠️ ${AVISO_TIT}: ${AVISO_DARF}`);
  return L.join('\n');
}

// ---------- Estado, exemplo e eventos ----------
function salvar() { store.set('rw_darf', Object.fromEntries(CAMPOS.map(k => [k, $(k).value]))); }
function mesAnterior() { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function exemplo() {
  const v = { d_av: '48.500', d_ar: '3.200', d_ars: '+', d_or: '450', d_ors: '-', d_dt: '1.100', d_dts: '+', d_fii: '', d_fiis: '+', d_pc: '600', d_pd: '', d_pf: '', d_ic: '2,43', d_id: '11', d_ia: '', d_pend: '' };
  Object.entries(v).forEach(([k, x]) => $(k).value = x);
  calcular();
}
function limpar() {
  CAMPOS.filter(k => k !== 'd_mes').forEach(k => { $(k).value = $(k).tagName === 'SELECT' ? '+' : ''; });
  calcular();
}

(async function init() {
  const s = store.get('rw_darf', null);
  if (s) CAMPOS.forEach(k => { if (s[k] !== undefined) $(k).value = s[k]; });
  if (!$('d_mes').value) $('d_mes').value = mesAnterior();
  $('d_pag').value = iso(new Date());
  document.querySelectorAll('input, select').forEach(el => el.addEventListener('input', calcular));
  $('d_cpf').addEventListener('blur', () => { if (cpfValido($('d_cpf').value)) $('d_cpf').value = fmtCpf($('d_cpf').value); });
  $('d_tel').addEventListener('blur', () => { $('d_tel').value = fmtTel($('d_tel').value); });
  $('btnPdf').addEventListener('click', gerarPdf);
  $('exemplo').addEventListener('click', exemplo);
  $('limpar').addEventListener('click', limpar);
  $('campos').addEventListener('click', e => { const b = e.target.closest('.dc'); if (b && !b.dataset.v.startsWith('—') && !b.dataset.v.startsWith('(')) copyText(b.dataset.v).then(() => toast('Copiado: ' + b.dataset.v)); });
  ligarMensagem($('msg'), mensagem);
  calcular();
  try {
    const [b, m] = await Promise.allSettled([carregarDados('bcb.json'), carregarDados('macro.json')]);
    if (b.status === 'fulfilled') (b.value.ind?.selic_mes?.serie || []).forEach(([k, v]) => SELIC_MES[k] = v);
    if (m.status === 'fulfilled') { const v = m.value.itens?.find(i => i.id === 'selic')?.valor; if (v > 0) SELIC_META = v; }
    calcular();
  } catch {}
})();
