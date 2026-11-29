// Tributação · DARF de renda variável (código 6015, pessoa física)
// O assessor lança as operações (papel, compra/venda, quantidade e preço); o site calcula preço médio,
// separa day trade e operações comuns, aplica isenção, prejuízos e IR retido, e gera o DARF em PDF.
// Nome, CPF e telefone não são salvos.
const $ = id => document.getElementById(id);
const n = id => { const v = parseNum($(id).value); return Number.isFinite(v) ? v : 0; };
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const CODIGO = '6015';
const SICALC = 'https://sicalc.receita.fazenda.gov.br/sicalc/principal';
const REVAR = 'https://www.gov.br/pt-br/servicos/apurar-imposto-sobre-renda-variavel';
const DIRETO = ['r_opc', 'r_opcdt', 'r_acao', 'r_etf', 'r_dt', 'r_fii']; // resultado já apurado, por categoria (com seletor de lucro/prejuízo r_xxx_s)
const CAMPOS = ['d_mes', 'd_pc', 'd_pd', 'd_pf', 'd_ic', 'd_id', 'd_ia', 'd_pend', 'r_acaov', ...DIRETO, ...DIRETO.map(k => k + '_s')];
const CLASSES = { acao: 'Ação / unit', etf: 'ETF', bdr: 'BDR', fii: 'FII / Fiagro', opcao: 'Opção' };
// aviso de responsabilidade: vai no PDF, na mensagem e na página (pedido do usuário em 29/11/2026)
const AVISO_TIT = 'Aviso importante: material apenas informativo';
const AVISO_DARF = 'Este cálculo é uma simulação de apoio, feita com os valores informados, e não substitui o trabalho de um contador. A apuração do imposto, a emissão e o pagamento do DARF são responsabilidade exclusiva do investidor. O assessor de investimentos e a corretora não fazem a apuração do imposto de renda nem a emissão de DARF, não recomendam usar este material no lugar de um profissional especializado e não se responsabilizam por valores, prazos, multas ou qualquer resultado do seu uso. Antes de pagar, confira os valores com um contador ou na ferramenta oficial da Receita Federal (Sicalc ou ReVar).';
let SELIC_MES = {}, SELIC_META = 15, R = null, OPS = [], FIIS = new Set(), ETFS = new Set();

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

// ---------- Tipo do papel ----------
function classeDe(tk) {
  tk = String(tk || '').toUpperCase().trim();
  if (/^[A-Z]{4}[A-X]\d{2,4}(W\d)?$/.test(tk)) return 'opcao';     // ex.: PETRL380, VALEX65W2 (letra = mês e call/put)
  if (/^[A-Z0-9]{4}(3[2-5]|39)$/.test(tk)) return 'bdr';           // final 32, 33, 34, 35, 39
  if (FIIS.has(tk)) return 'fii';
  if (ETFS.has(tk)) return 'etf';
  return 'acao';
}

// ---------- Opções: série, vencimento e ativo-objeto ----------
// Letra da série: A–L = call de janeiro a dezembro; M–X = put de janeiro a dezembro. Vencimento: 3ª sexta-feira do mês.
const opInfo = tk => { const l = String(tk).toUpperCase()[4] || 'A'; const i = l.charCodeAt(0) - 65; return { call: i < 12, mes: i % 12 }; };
const OBJETO = { PETR: 'PETR4', VALE: 'VALE3', BBAS: 'BBAS3', ITUB: 'ITUB4', BBDC: 'BBDC4', BOVA: 'BOVA11', ABEV: 'ABEV3', B3SA: 'B3SA3', PRIO: 'PRIO3', WEGE: 'WEGE3', SUZB: 'SUZB3', MGLU: 'MGLU3', GGBR: 'GGBR4', CSNA: 'CSNA3', USIM: 'USIM5', ELET: 'ELET3', RENT: 'RENT3', LREN: 'LREN3', COGN: 'COGN3', CMIG: 'CMIG4', HAPV: 'HAPV3', AZUL: 'AZUL4', EMBR: 'EMBR3', RADL: 'RADL3', JBSS: 'JBSS3', BRFS: 'BRFS3', CPLE: 'CPLE6', SBSP: 'SBSP3', EQTL: 'EQTL3', VIVT: 'VIVT3', TIMS: 'TIMS3', RAIL: 'RAIL3', CSAN: 'CSAN3', UGPA: 'UGPA3', NTCO: 'NTCO3', BPAC: 'BPAC11', SANB: 'SANB11', TAEE: 'TAEE11', KLBN: 'KLBN11', ENEV: 'ENEV3', RDOR: 'RDOR3', HYPE: 'HYPE3', CYRE: 'CYRE3', MRVE: 'MRVE3', YDUQ: 'YDUQ3', IRBR: 'IRBR3', SMAL: 'SMAL11' };
function objetoDe(tk) {
  const raiz = String(tk).toUpperCase().slice(0, 4);
  const ja = OPS.map(o => String(o.tk || '').toUpperCase()).find(t => t.startsWith(raiz) && classeDe(t) !== 'opcao');
  return ja || OBJETO[raiz] || raiz + '3';
}
function terceiraSexta(a, m) { const d = new Date(a, m, 1, 12); while (d.getDay() !== 5) d.setDate(d.getDate() + 1); d.setDate(d.getDate() + 14); while (!util(d)) d.setDate(d.getDate() - 1); return d; }
function vencimentoOpcao(tk, desde) { // primeiro vencimento da série depois da data da operação
  const { mes } = opInfo(tk), ini = desde ? dataDe(desde) : new Date();
  for (let a = ini.getFullYear(); a <= ini.getFullYear() + 2; a++) { const v = terceiraSexta(a, mes); if (v >= ini) return iso(v); }
  return iso(terceiraSexta(ini.getFullYear(), mes));
}

// ---------- Motor: preço médio, day trade, venda a descoberto ----------
// Para cada papel, em ordem de data: no mesmo dia, a quantidade comprada e vendida que se casa é day trade
// (preço médio de compra e de venda do dia); o que sobra mexe na posição (preço médio) e gera resultado comum.
// Venda sem posição abre posição vendida (a descoberto); o resultado sai na recompra.
function processar(ops, mes) {
  const fimMes = `${mes}-31`, papeis = {};
  ops.filter(o => o.tk && o.q > 0 && (o.t === 'X' || (Number.isFinite(o.p) && o.p >= 0)) && (o.t === 'S' || (o.d && o.d <= fimMes)))
    .forEach(o => (papeis[o.tk] ||= []).push(o));
  const res = [], dias = {}; // dias: resultado de day trade por data (para o IR retido de 1%)
  Object.entries(papeis).forEach(([tk, lista]) => {
    const cls = lista.find(o => o.cls)?.cls || classeDe(tk);
    let q = 0, pm = 0; // q > 0 comprado, q < 0 vendido a descoberto; pm = custo (ou preço de venda) médio por unidade
    const P = { tk, cls, vendas: 0, vendasDt: 0, comum: 0, dt: 0, d0: lista.filter(o => o.d).map(o => o.d).sort()[0] || '', d1: lista.filter(o => o.d).map(o => o.d).sort().pop() || '' };
    lista.filter(o => o.t === 'S').forEach(o => { pm = (q * pm + o.q * o.p) / (q + o.q); q += o.q; });
    const porDia = {};
    lista.filter(o => o.t !== 'S').forEach(o => (porDia[o.d] ||= []).push(o));
    Object.keys(porDia).sort().forEach(d => {
      const noMes = d.startsWith(mes);
      let bq = 0, bv = 0, sq = 0, sv = 0;
      porDia[d].forEach(o => { if (o.t === 'X') return; const tx = o.tx || 0; if (o.t === 'C') { bq += o.q; bv += o.q * o.p + tx; } else { sq += o.q; sv += o.q * o.p - tx; } });
      const qdt = Math.min(bq, sq), pb = bq ? bv / bq : 0, ps = sq ? sv / sq : 0;
      if (qdt > 0 && noMes) { const r = qdt * (ps - pb); P.dt += r; P.vendasDt += qdt * ps; dias[d] = (dias[d] || 0) + r; }
      let rb = bq - qdt, rs = sq - qdt;
      if (rb > 0) { // compra que sobra
        if (q < 0) { const c = Math.min(rb, -q); if (noMes) P.comum += c * (pm - pb); q += c; rb -= c; if (Math.abs(q) < 1e-9) { q = 0; pm = 0; } }
        if (rb > 0) { pm = (q * pm + rb * pb) / (q + rb); q += rb; }
      }
      if (rs > 0) { // venda que sobra
        if (noMes) P.vendas += rs * ps;
        if (q > 0) { const c = Math.min(rs, q); if (noMes) P.comum += c * (ps - pm); q -= c; rs -= c; if (Math.abs(q) < 1e-9) { q = 0; pm = 0; } }
        if (rs > 0) { pm = (-q * pm + rs * ps) / (-q + rs); q -= rs; }
      }
      // exercício: encerra a posição na opção sem resultado (o prêmio vai para o preço da ação, na linha do ativo-objeto)
      porDia[d].filter(o => o.t === 'X').forEach(o => { const c = Math.min(o.q, Math.abs(q)); q += q > 0 ? -c : c; if (Math.abs(q) < 1e-9) { q = 0; pm = 0; } });
    });
    P.q = q; P.pm = pm; P.comum = r2(P.comum); P.dt = r2(P.dt); P.vendas = r2(P.vendas);
    res.push(P);
  });
  return { papeis: res.sort((a, b) => a.tk.localeCompare(b.tk)), dias };
}

// ---------- Apuração ----------
function bloco(res, prej, aliq) { // resultado do mês, prejuízo acumulado (positivo), alíquota
  res = r2(res);
  const comp = res > 0 ? Math.min(prej, res) : 0;
  const base = res > 0 ? res - comp : 0;
  return { res, prej, comp, base, aliq, ir: r2(base * aliq), prejFim: r2(res > 0 ? prej - comp : prej - res) };
}
function apurar(ops) {
  const mes = $('d_mes').value;
  if (!/^\d{4}-\d{2}$/.test(mes)) return null;
  const [a, m] = mes.split('-').map(Number);
  const { papeis, dias } = processar(ops, mes);
  const soma = (f, filtro) => r2(papeis.filter(filtro).reduce((s, p) => s + p[f], 0));
  const porClasse = Object.fromEntries(Object.keys(CLASSES).map(k => [k, { comum: soma('comum', p => p.cls === k), dt: soma('dt', p => p.cls === k), vendas: soma('vendas', p => p.cls === k) }]));
  // resultados já apurados (lançados direto, sem operação por operação)
  const dv = k => { const v = n(k); return v ? r2(v * ($(k + '_s').value === '-' ? -1 : 1)) : 0; };
  const D = { opc: dv('r_opc'), opcdt: dv('r_opcdt'), acao: dv('r_acao'), etf: dv('r_etf'), dt: dv('r_dt'), fii: dv('r_fii'), acaov: n('r_acaov') };
  porClasse.opcao.comum = r2(porClasse.opcao.comum + D.opc); porClasse.opcao.dt = r2(porClasse.opcao.dt + D.opcdt);
  porClasse.acao.comum = r2(porClasse.acao.comum + D.acao); porClasse.acao.vendas = r2(porClasse.acao.vendas + D.acaov); porClasse.acao.dt = r2(porClasse.acao.dt + D.dt);
  porClasse.etf.comum = r2(porClasse.etf.comum + D.etf); porClasse.fii.comum = r2(porClasse.fii.comum + D.fii);
  const temDireto = Object.values(D).some(Boolean);
  const av = porClasse.acao.vendas, ar = porClasse.acao.comum;
  const isento = ar > 0 && av <= 20000;
  const comum = bloco((isento ? 0 : ar) + porClasse.etf.comum + porClasse.bdr.comum + porClasse.opcao.comum, n('d_pc'), 0.15);
  const dt = bloco(['acao', 'etf', 'bdr', 'opcao'].reduce((s, k) => s + porClasse[k].dt, 0), n('d_pd'), 0.20);
  const fii = bloco(porClasse.fii.comum + porClasse.fii.dt, n('d_pf'), 0.20);
  const irDevido = r2(comum.ir + dt.ir + fii.ir);
  // IR retido na fonte: com o campo vazio, usa a estimativa (0,005% das vendas comuns; 1% do resultado positivo de day trade de cada dia)
  const vendasComuns = soma('vendas', () => true) + D.acaov;
  const estC = vendasComuns * 0.00005 > 1 ? r2(vendasComuns * 0.00005) : 0;
  const estD = r2(Object.values(dias).reduce((s, v) => s + (v > 0 ? v * 0.01 : 0), 0) + Math.max(0, D.dt + D.opcdt) * 0.01);
  const temC = $('d_ic').value.trim() !== '', temD = $('d_id').value.trim() !== '';
  const irrfC = temC ? n('d_ic') : estC, irrfD = temD ? n('d_id') : estD;
  const irrfEstimado = (!temC && estC > 0) || (!temD && estD > 0);
  const irrfMes = r2(irrfC + irrfD), irrf = r2(irrfMes + n('d_ia'));
  const irrfUsado = Math.min(irrf, irDevido), irrfSobra = r2(irrf - irrfUsado);
  const pend = r2(n('d_pend'));
  const principal = r2(irDevido - irrfUsado + pend);
  const pa = new Date(a, m, 0, 12);                   // último dia do mês de apuração
  const venc = ultimoDiaUtil(a, m);                   // último dia útil do mês seguinte (m já é o mês seguinte em base 0)
  const pag = dataDe($('d_pag').value || iso(new Date()));
  let multaP = 0, jurosP = 0, diasAtraso = 0, estimado = false;
  const mesesSelic = [];
  if (principal >= 10 && pag > venc) {
    diasAtraso = Math.round((pag - venc) / 864e5);
    multaP = Math.min(20, 0.33 * diasAtraso);
    if (ym(pag) > ym(venc)) {
      for (let k = ym(venc) + 1; k < ym(pag); k++) { const [v, e] = selicDoMes(k); jurosP += v; estimado ||= e; mesesSelic.push([k, v, e]); }
      jurosP += 1;
    }
  }
  const multa = r2(principal * multaP / 100), juros = r2(principal * jurosP / 100);
  return {
    a, m, mes, papeis, porClasse, posicoes: papeis.filter(p => Math.abs(p.q) > 1e-9), av, ar, isento, comum, dt, fii, irDevido,
    irrfC, irrfD, irrfMes, irrf, irrfUsado, irrfSobra, irrfEstimado, pend, principal,
    pa, venc, pag, dias: diasAtraso, multaP, jurosP, multa, juros, total: r2(principal + multa + juros), estimado, mesesSelic,
    temDarf: principal >= 10, atrasado: principal >= 10 && pag > venc, temMov: temDireto || papeis.some(p => p.comum || p.dt || p.vendas || p.vendasDt), D, temDireto,
    opAbertas: papeis.filter(p => p.cls === 'opcao' && Math.abs(p.q) > 1e-9).map(p => ({ ...p, venc: vencimentoOpcao(p.tk, p.d0), ...opInfo(p.tk) })),
    nomeMes: `${MESES[m - 1]} de ${a}`, nomeMesVenc: MESES[venc.getMonth()],
  };
}

// ---------- CPF e formatos ----------
const soDig = s => String(s || '').replace(/\D/g, '');
function cpfValido(c) {
  c = soDig(c); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = k => { let s = 0; for (let i = 0; i < k; i++) s += +c[i] * (k + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +c[9] && dv(10) === +c[10];
}
const fmtCpf = c => { c = soDig(c); return c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c; };
const fmtTel = t => { t = soDig(t); if (t.length === 11) return `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}`; if (t.length === 10) return `(${t.slice(0, 2)}) ${t.slice(2, 6)}-${t.slice(6)}`; return t; };
const valorDarf = v => NUM2.format(v); // 1.234,56 (sem R$, como nos campos do DARF)
const qtdFmt = q => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 }).format(q);
const preco = v => 'R$ ' + new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(v);
const posTxt = p => Math.abs(p.q) > 1e-9 ? `${p.q < 0 ? 'vendido ' : ''}${qtdFmt(Math.abs(p.q))} a ${preco(p.pm)}` : 'zerada';

// ---------- Lista de operações ----------
const novaOp = (t, base = {}) => ({ id: uid(), d: base.d ?? ultimaData(), tk: base.tk || '', cls: base.cls || '', auto: !base.cls, t, q: base.q ?? '', p: base.p ?? '', tx: base.tx ?? '' });
function ultimaData() {
  const comData = OPS.filter(o => o.t !== 'S' && o.d);
  if (comData.length) return comData[comData.length - 1].d;
  const mes = $('d_mes').value; return mes ? `${mes}-01` : iso(new Date());
}
function renderOps() {
  const L = $('ops');
  if (!OPS.length) { L.innerHTML = '<p class="note" style="margin:6px 0 10px">Nenhuma operação ainda. Use os botões abaixo para lançar compras e vendas, ou toque em "Ver exemplo".</p>'; return; }
  L.innerHTML = OPS.map(o => `
    <div class="op t${o.t}" data-id="${o.id}">
      <label class="f c-tipo">Operação<select data-k="t"><option value="C"${o.t === 'C' ? ' selected' : ''}>Compra</option><option value="V"${o.t === 'V' ? ' selected' : ''}>Venda</option><option value="S"${o.t === 'S' ? ' selected' : ''}>Posição anterior</option><option value="X"${o.t === 'X' ? ' selected' : ''}>Exercício (opção)</option></select></label>
      <label class="f c-data">Data<input type="date" data-k="d" value="${esc(o.d)}"${o.t === 'S' ? ' disabled title="Posição de antes do mês: não precisa de data"' : ''}></label>
      <label class="f c-tk">Papel<input data-k="tk" value="${esc(o.tk)}" placeholder="PETR4" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>
      <label class="f c-cls">Tipo<select data-k="cls">${Object.entries(CLASSES).map(([k, v]) => `<option value="${k}"${(o.auto ? classeDe(o.tk) : o.cls) === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="f c-q">Quantidade<input data-k="q" inputmode="decimal" value="${esc(o.q)}" placeholder="100"></label>
      <label class="f c-p">${o.t === 'S' ? 'Preço médio' : o.prem || o.exOp ? 'Preço de exercício' : 'Preço unitário'}<input data-k="p" inputmode="decimal" value="${o.t === 'X' ? '' : esc(o.p)}" placeholder="${o.t === 'X' ? '—' : o.prem || o.exOp ? 'strike' : '32,50'}"${o.t === 'X' ? ' disabled' : ''}></label>
      <label class="f c-tx">Taxas (R$)<input data-k="tx" inputmode="decimal" value="${esc(o.tx)}" placeholder="0"${o.t === 'S' || o.t === 'X' ? ' disabled' : ''}></label>
      <div class="c-tot" data-tot></div>
      <button type="button" class="rm" data-rm title="Remover" aria-label="Remover operação">×</button>
    </div>`).join('');
  OPS.forEach(atualizarTotal);
}
function atualizarTotal(o) {
  const el = document.querySelector(`.op[data-id="${o.id}"] [data-tot]`); if (!el) return;
  const q = parseNum(o.q), p = parseNum(o.p);
  if (o.t === 'X') { el.textContent = 'Exercício: a opção sai da carteira sem resultado; o prêmio entra no preço da ação (linha do ativo-objeto).'; return; }
  if (o.exOp && !o.prem) { el.textContent = `Exercício de ${o.exOp}: ${o.t === 'V' ? 'entrega' : 'recebe'} as ações pelo preço de exercício. O prêmio já entrou como resultado da opção.` + (q > 0 && p >= 0 ? ` Total: ${brl(q * p)}` : ''); return; }
  const premTxt = o.prem ? ` · o prêmio de ${preco(o.prem)} por unidade é ${o.premS > 0 ? 'somado ao' : 'descontado do'} preço de exercício${q > 0 && p >= 0 ? ` (fica ${preco(Math.max(0, p + o.premS * o.prem))})` : ''}` : '';
  el.textContent = (q > 0 && p >= 0 ? `${o.t === 'S' ? 'Custo' : 'Total'}: ${brl(q * p)}` : '') + premTxt;
}
const opsNum = () => OPS.map(o => {
  let p = parseNum(o.p);
  if (Number.isFinite(p) && o.prem) p = Math.max(0, p + o.premS * o.prem); // preço de exercício ± prêmio (custo ou valor de venda da ação)
  return { ...o, tk: String(o.tk || '').toUpperCase().trim(), q: parseNum(o.q), p, tx: parseNum(o.tx) || 0, cls: o.auto ? '' : o.cls };
});

// ---------- Tela ----------
function linhaBloco(nome, b, extra = '') {
  if (!b.res && !b.prej) return '';
  return `<tr><td><b>${nome}</b>${extra}</td><td class="n ${b.res < 0 ? 'bad' : ''}">${brl(b.res)}</td><td class="n">${b.comp ? '−' + brl(b.comp) : '—'}</td><td class="n">${brl(b.base)}</td><td class="n">${pct(b.aliq * 100, 0)}</td><td class="n"><b>${brl(b.ir)}</b></td><td class="n">${brl(b.prejFim)}</td></tr>`;
}
const cor = v => v < 0 ? 'bad' : v > 0 ? 'good' : '';
const nomeClasse = k => ({ acao: 'ações', opcao: 'opções', etf: 'ETFs', bdr: 'BDRs', fii: 'FIIs' }[k]);
function calcular() {
  salvar();
  R = apurar(opsNum());
  const out = $('out'), campos = $('campos'), passos = $('passos'), pap = $('papeis');
  $('btnPdf').disabled = true;
  if (!R) { out.innerHTML = '<p class="note">Escolha o mês das operações.</p>'; campos.innerHTML = passos.innerHTML = pap.innerHTML = ''; return; }
  pap.innerHTML = R.papeis.length || R.temDireto ? `<div class="table-wrap"><table class="memo">
      <thead><tr><th>Papel</th><th class="n">Vendas no mês</th><th class="n">Resultado comum</th><th class="n">Day trade</th><th class="n">Fica em carteira</th></tr></thead>
      <tbody>${R.temDireto ? `<tr><td><b>Lançado direto</b><small>resultado já apurado</small></td><td class="n">${R.D.acaov ? brl(R.D.acaov) : '—'}</td><td class="n ${cor(R.D.opc + R.D.acao + R.D.etf + R.D.fii)}">${(R.D.opc + R.D.acao + R.D.etf + R.D.fii) ? brl(R.D.opc + R.D.acao + R.D.etf + R.D.fii) : '—'}</td><td class="n ${cor(R.D.opcdt + R.D.dt)}">${(R.D.opcdt + R.D.dt) ? brl(R.D.opcdt + R.D.dt) : '—'}</td><td class="n">—</td></tr>` : ''}${R.papeis.map(p => `<tr><td><b>${esc(p.tk)}</b><small>${CLASSES[p.cls]}</small></td><td class="n">${p.vendas ? brl(p.vendas) : '—'}</td><td class="n ${cor(p.comum)}">${p.comum ? brl(p.comum) : '—'}</td><td class="n ${cor(p.dt)}">${p.dt ? brl(p.dt) : '—'}</td><td class="n">${posTxt(p)}</td></tr>`).join('')}</tbody>
    </table></div>` : '';
  pap.innerHTML += R.opAbertas.map(o => `<div class="opaberta">
      <div><b>${esc(o.tk)}: ${o.q < 0 ? 'opção vendida (lançada)' : 'opção comprada'} em aberto</b> · ${qtdFmt(Math.abs(o.q))} a ${preco(o.pm)} (${o.call ? 'call' : 'put'}, vence em ${o.venc.split('-').reverse().join('/')})
      <small>${o.q < 0 ? 'O lucro do lançador só entra no mês em que a posição é encerrada: recompra, vencimento sem exercício ou exercício.' : 'O resultado só entra quando a opção é vendida, vence ou é exercida.'} Se isso já aconteceu, marque abaixo.</small></div>
      <div class="opbtns"><button type="button" class="sm" data-po="${esc(o.tk)}">Virou pó (venceu sem exercício)</button><button type="button" class="sm secondary" data-ex="${esc(o.tk)}">Foi exercida</button><button type="button" class="sm secondary" data-rc="${esc(o.tk)}">${o.q < 0 ? 'Recomprei' : 'Vendi'}</button></div>
    </div>`).join('');
  if (!R.temMov && !R.pend) { out.innerHTML = '<p class="note">Lance as compras e vendas do mês. Para papéis comprados antes, lance a compra antiga (com a data) ou use "Posição anterior" com o preço médio.</p>'; campos.innerHTML = ''; passos.innerHTML = ''; return; }

  let verd;
  if (R.temDarf) verd = `<div class="verdict ${R.atrasado ? 'bad' : 'good'}">DARF de ${brl(R.total)} · ${R.atrasado ? `em atraso (vencia em ${br(R.venc)})` : `pagar até ${br(R.venc)}`}
      <small>Imposto de ${R.nomeMes}, código ${CODIGO}.${R.atrasado ? ` Inclui multa de ${brl(R.multa)} e juros de ${brl(R.juros)}, válidos para pagamento em ${br(R.pag)}.` : ` Vence no último dia útil de ${R.nomeMesVenc}.`}</small></div>`;
  else if (R.principal > 0) verd = `<div class="verdict neutral">Não emitir DARF este mês: o imposto é de ${brl(R.principal)}, abaixo de R$ 10,00
      <small>A Receita não aceita DARF abaixo de R$ 10. Some esse valor ao imposto do próximo mês (campo "Imposto abaixo de R$ 10 de meses anteriores").</small></div>`;
  else verd = `<div class="verdict good">Não há imposto a pagar em ${R.nomeMes}
      <small>${R.isento ? `As vendas de ações somaram ${brl(R.av)} (até R$ 20 mil), então o lucro de ${brl(R.ar)} com ações é isento. ` : ''}${R.irDevido > 0 ? 'O IR retido na fonte cobriu o imposto do mês. ' : ''}${[R.comum, R.dt, R.fii].some(b => b.prejFim > 0) ? 'Anote o prejuízo para compensar nos próximos meses.' : ''}</small></div>`;

  const C = R.porClasse;
  const partes = ['acao', 'etf', 'bdr', 'opcao'].filter(k => C[k].comum).map(k => `${nomeClasse(k)} ${brl(C[k].comum)}${k === 'acao' && R.isento ? ' (isento)' : ''}`);
  const dtPartes = ['acao', 'etf', 'bdr', 'opcao'].filter(k => C[k].dt).map(k => `${nomeClasse(k)} ${brl(C[k].dt)}`);
  out.innerHTML = verd + `
    <div class="table-wrap"><table class="memo">
      <thead><tr><th>Operação</th><th class="n">Resultado do mês</th><th class="n">Prejuízo compensado</th><th class="n">Base</th><th class="n">IR</th><th class="n">Imposto</th><th class="n">Prejuízo p/ próximo mês</th></tr></thead>
      <tbody>
        ${linhaBloco('Operações comuns', R.comum, `<small>${partes.join(' · ') || '—'}</small><small>vendas de ações no mês: ${brl(R.av)}${R.av > 20000 ? ', acima de R$ 20 mil' : ' (isenção até R$ 20 mil)'}</small>`)}
        ${linhaBloco('Day trade', R.dt, dtPartes.length ? `<small>${dtPartes.join(' · ')}</small>` : '')}
        ${linhaBloco('FIIs e Fiagros', R.fii, C.fii.dt ? `<small>inclui day trade de ${brl(C.fii.dt)}</small>` : '')}
      </tbody></table></div>
    <div class="conta">
      <div><span>Imposto do mês</span><b>${brl(R.irDevido)}</b></div>
      ${R.irrf ? `<div><span>(−) IR retido na fonte ("dedo-duro")${R.irrfEstimado ? ' · estimado' : ''}</span><b>−${brl(R.irrfUsado)}</b></div>` : ''}
      ${R.pend ? `<div><span>(+) Imposto abaixo de R$ 10 de meses anteriores</span><b>${brl(R.pend)}</b></div>` : ''}
      <div class="t"><span>Valor do principal</span><b>${brl(R.principal)}</b></div>
      ${R.atrasado ? `<div><span>(+) Multa: ${NUM2.format(R.multaP)}% (${R.dias} dias × 0,33%, máx. 20%)</span><b>${brl(R.multa)}</b></div>
      <div><span>(+) Juros: ${NUM2.format(R.jurosP)}% (Selic de ${R.mesesSelic.length} ${R.mesesSelic.length === 1 ? 'mês' : 'meses'} + 1%)${R.estimado ? ' · Selic estimada em algum mês' : ''}</span><b>${brl(R.juros)}</b></div>
      <div class="t"><span>Total a pagar</span><b>${brl(R.total)}</b></div>` : ''}
    </div>
    ${R.irrfEstimado ? `<p class="note">IR retido estimado: ${brl(R.irrfC)} (0,005% das vendas comuns) e ${brl(R.irrfD)} (1% do lucro de day trade de cada dia). Se a nota de corretagem mostrar outro valor, digite-o nos campos de IR retido.</p>` : ''}
    ${R.irrfSobra ? `<p class="note">Sobra de IR retido na fonte: ${brl(R.irrfSobra)} — compensa nos próximos meses do mesmo ano (ou na declaração anual).</p>` : ''}
    ${R.atrasado && R.estimado ? '<p class="note">A Selic de algum mês ainda não foi publicada e foi estimada pela meta atual. Confira o valor no Sicalc antes de pagar.</p>' : ''}`;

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
    P.push(['No app do banco: Pagamentos › Tributos › DARF (sem código de barras)', `Digite: código da receita ${CODIGO}; período de apuração ${br(R.pa)}; CPF; vencimento ${br(R.venc)}; valor do principal ${valorDarf(R.principal)}${R.multa ? `; multa ${valorDarf(R.multa)}; juros ${valorDarf(R.juros)}` : ''}. Número de referência: em branco. O nome muda de banco para banco ("DARF comum", "DARF preto", "Impostos federais").`]);
    P.push(['Se o banco só aceitar código de barras ou PIX', `Gere o mesmo DARF em ${lk(SICALC, 'Sicalc Web da Receita')} › Preenchimento rápido › código ${CODIGO} › período ${String(R.m).padStart(2, '0')}/${R.a} › valor ${valorDarf(R.principal)}. Quem autorizou a B3 também pode gerar pelo ${lk(REVAR, 'ReVar no e-CAC')}.`]);
    P.push(['Conferir com o seu contador e guardar o comprovante por 5 anos', 'A apuração final é sua; o comprovante prova o pagamento se a Receita perguntar.']);
  } else if (R.principal > 0) {
    P.push([`Não pagar nada agora; levar ${brl(R.principal)} para o próximo mês`, 'Some esse valor ao imposto do próximo mês com lucro. Quando a soma passar de R$ 10, emita um DARF só (código 6015).']);
  } else {
    P.push(['Nada a pagar este mês', R.isento ? 'O lucro com ações ficou isento porque as vendas do mês não passaram de R$ 20 mil.' : '']);
  }
  if (R.opAbertas.length) P.push(['Opções ainda em aberto', R.opAbertas.map(o => `${o.tk}: ${o.q < 0 ? 'vendida' : 'comprada'} ${qtdFmt(Math.abs(o.q))} a ${preco(o.pm)}`).join('; ') + '. O resultado entra no mês em que forem encerradas (recompra, vencimento ou exercício).']);
  if (prejs.length) P.push(['Anotar o prejuízo para os próximos meses', `${prejs.map(([t, v]) => `${brl(v)} em ${t}`).join('; ')}. Ele abate lucros futuros do mesmo tipo e não vence.`]);
  if (R.irrfSobra > 0) P.push(['Anotar o IR retido que sobrou', `${brl(R.irrfSobra)} — desconta do imposto dos próximos meses do mesmo ano.`]);
  if (R.posicoes.length) P.push(['Guardar o preço médio do que ficou em carteira', R.posicoes.map(p => `${p.tk}: ${posTxt(p)}`).join('; ') + '. Ele será usado nas próximas vendas.']);
  const decl = [];
  if (R.comum.res || R.dt.res || R.fii.res) decl.push(`ficha Renda variável, mês de ${MESES[R.m - 1]}: resultados de operações comuns e day trade${R.fii.res ? ' (FIIs na ficha de fundos imobiliários)' : ''}${R.temDarf ? `, imposto pago de ${brl(R.principal)}` : ''}${R.irrfMes ? ` e IR retido de ${brl(R.irrfMes)}` : ''}`);
  if (R.isento) decl.push(`lucro isento de ${brl(R.ar)} em ações vai em Rendimentos isentos, código 20 (soma do ano)`);
  if (decl.length) P.push([`Na declaração de ${R.a + 1} (ano-base ${R.a})`, decl.join('; ') + '.']);
  return P;
}

// ---------- PDF ----------
function gerarPdf() {
  if (!R || !R.temDarf) return;
  const nome = $('d_nome').value.trim(), cpf = soDig($('d_cpf').value), tel = fmtTel($('d_tel').value);
  if (!nome || !cpfValido(cpf)) { toast('Preencha nome e CPF válidos do cliente'); $(nome ? 'd_cpf' : 'd_nome').focus(); return; }
  const D = PDFMini.novo(), M = 40, LW = D.W - 2 * M;
  const x0 = M, y0 = 44, H = 250, wL = LW * 0.52, xR = x0 + wL, wR = LW - wL, rowH = 23, rows = 9;
  const novaSe = (y, falta) => { if (y > D.H - falta) { D.novaPagina(); return 50; } return y; };
  D.cor(0.12, 0.12, 0.12);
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
  const yy = D.paragrafo(x0 + 8, y0 + hCab + 26, wL - 16, nome.toUpperCase(), 10.5, true, 1.25);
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
    D.quebrar(lab, wLab - 24, 6.3).forEach((l, j) => D.texto(xR + 18, y + 9.5 + j * 7.4, l, 6.3));
    if (v) D.texto(x0 + LW - 8, y + 16, v, num === '10' ? 11.5 : 10.5, true, 'r');
  });
  const y11 = y0 + rows * rowH;
  D.linha(xR, y11, x0 + LW, y11, 1);
  D.texto(xR + 5, y11 + 10, '11', 7, true); D.texto(xR + 18, y11 + 10, 'AUTENTICAÇÃO BANCÁRIA (Somente nas 1ª e 2ª vias)', 6.3);

  // linha de corte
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
  proximosPassos(R, true).forEach((p, i) => {
    y = novaSe(y + 16, 110);
    D.cor(1, 0.35, 0).texto(M, y, `${i + 1}.`, 10.5, true);
    D.cor(0.12, 0.11, 0.2); y = D.paragrafo(M + 16, y, LW - 16, p[0], 10.5, true, 1.3) - 13.65;
    if (p[1]) { D.cor(0.3, 0.29, 0.38); y = D.paragrafo(M + 16, y + 14, LW - 16, p[1], 9.2, false, 1.35) - 12.42; }
  });
  // resultado por papel
  y = novaSe(y + 32, 150);
  D.cor(0.13, 0.06, 0.35).texto(M, y, `Resultado por papel · ${R.nomeMes}`, 12, true);
  y += 18;
  const cols = [[M, 'Papel', 'l'], [M + LW * 0.42, 'Vendas no mês', 'r'], [M + LW * 0.59, 'Resultado comum', 'r'], [M + LW * 0.74, 'Day trade', 'r'], [M + LW, 'Fica em carteira', 'r']];
  D.cor(0.4, 0.39, 0.48); cols.forEach(([x, t, a]) => D.texto(x, y, t, 7.8, true, a));
  R.papeis.forEach(p => {
    y = novaSe(y + 15, 50);
    D.cor(0.86, 0.85, 0.9).linha(M, y - 11, M + LW, y - 11, 0.4);
    D.cor(0.12, 0.11, 0.2).texto(M, y, p.tk, 9, true); D.cor(0.4, 0.39, 0.48).texto(M + D.largura(p.tk, 9, true) + 6, y, CLASSES[p.cls], 7.5);
    D.cor(0.12, 0.11, 0.2).texto(cols[1][0], y, p.vendas ? brl(p.vendas) : '-', 9, false, 'r');
    D.texto(cols[2][0], y, p.comum ? brl(p.comum) : '-', 9, false, 'r');
    D.texto(cols[3][0], y, p.dt ? brl(p.dt) : '-', 9, false, 'r');
    D.texto(cols[4][0], y, posTxt(p).replace('vendido ', 'vend. '), 8.5, false, 'r');
  });
  // memória de cálculo
  y = novaSe(y + 34, 200);
  D.cor(0.13, 0.06, 0.35).texto(M, y, 'Como chegamos ao valor do DARF', 12, true);
  y += 8;
  const linhas = [];
  [['Operações comuns (15%)', R.comum], ['Day trade (20%)', R.dt], ['FIIs e Fiagros (20%)', R.fii]].forEach(([t, b]) => {
    if (!b.res && !b.prej) return;
    linhas.push([t, `resultado ${brl(b.res)}${b.comp ? ` · prejuízo anterior compensado -${brl(b.comp)}` : ''} · base ${brl(b.base)}`, brl(b.ir)]);
  });
  if (R.temDireto) linhas.push(['Resultados lançados direto', [['opções', R.D.opc], ['opções day trade', R.D.opcdt], ['ações', R.D.acao], ['ETFs/BDRs', R.D.etf], ['day trade', R.D.dt], ['FIIs', R.D.fii]].filter(x => x[1]).map(([t, v]) => `${t} ${brl(v)}`).join(' · ') || 'vendas de ações informadas', '']);
  if (R.isento) linhas.push(['Ações (isento)', `vendas de ${brl(R.av)} no mês, até R$ 20 mil: lucro de ${brl(R.ar)} não paga IR`, brl(0)]);
  linhas.push(['Imposto do mês', '', brl(R.irDevido)]);
  if (R.irrf) linhas.push(['(-) IR retido na fonte', [R.irrfEstimado ? 'estimado' : '', R.irrfSobra ? `sobra de ${brl(R.irrfSobra)} para os próximos meses` : ''].filter(Boolean).join('; '), '-' + brl(R.irrfUsado)]);
  if (R.pend) linhas.push(['(+) Valores abaixo de R$ 10 de meses anteriores', '', brl(R.pend)]);
  linhas.push(['Valor do principal (campo 07)', '', brl(R.principal)]);
  if (R.atrasado) {
    linhas.push(['(+) Multa (campo 08)', `${NUM2.format(R.multaP)}% = ${R.dias} dias × 0,33% (máximo 20%)`, brl(R.multa)]);
    linhas.push(['(+) Juros (campo 09)', `${NUM2.format(R.jurosP)}% = Selic acumulada de ${R.mesesSelic.length} ${R.mesesSelic.length === 1 ? 'mês' : 'meses'} + 1% do mês do pagamento${R.estimado ? ' (Selic estimada em algum mês)' : ''}`, brl(R.juros)]);
  }
  linhas.push(['Total a pagar (campo 10)', '', brl(R.total)]);
  linhas.forEach(([t, d, v], i) => {
    y = novaSe(y + 18, 50);
    const fim = i === linhas.length - 1 || t.startsWith('Valor do principal');
    D.cor(0.12, 0.11, 0.2).texto(M, y, t, 9.5, fim);
    D.texto(M + LW, y, v, 9.5, true, 'r');
    const ls = d ? D.quebrar(d, LW * 0.46, 8) : [];
    if (ls.length) { D.cor(0.4, 0.39, 0.48); ls.forEach((l, j) => D.texto(M + LW * 0.36, y + j * 10, l, 8)); }
    const extra = Math.max(0, ls.length - 1) * 10;
    D.cor(0.86, 0.85, 0.9).linha(M, y + extra + 6, M + LW, y + extra + 6, 0.5);
    y += extra;
  });
  y = novaSe(y + 28, 80);
  D.cor(0.4, 0.39, 0.48).paragrafo(M, y, LW, `Simulação feita em ${br(new Date())} com as operações informadas (preço médio pelas compras e posições lançadas; taxas quando informadas). Código ${CODIGO}: IRPF sobre ganhos líquidos em operações de bolsa. Simulação de apoio, sem responsabilidade do assessor ou da corretora pela apuração, pelos valores ou pelo pagamento; confira com um contador ou no Sicalc da Receita.`, 7.8, false, 1.35);
  D.baixar(`DARF-${CODIGO}-${R.mes}-${(nome.split(' ')[0] || 'cliente').normalize('NFD').replace(/[^\w]/g, '')}.pdf`);
}

// ---------- Mensagem para o cliente ----------
function mensagem() {
  if (!R) return '';
  const nome = ($('d_nome').value.trim().split(' ')[0]) || '';
  const L = [`Olá${nome ? ', ' + nome : ''}! Fiz uma simulação do imposto das suas operações em bolsa de ${R.nomeMes}:`, ''];
  if (R.temDarf) {
    L.push(`🧾 DARF estimado: ${brl(R.total)}${R.atrasado ? ' (com multa e juros por atraso)' : ''}`);
    L.push(`📅 Prazo: ${br(R.atrasado ? R.pag : R.venc)}`, '');
    L.push('No app do banco fica em Pagamentos › Tributos › DARF (sem código de barras), com estes dados:');
    L.push(`• Código da receita: ${CODIGO}`, `• Período de apuração: ${br(R.pa)}`, '• CPF: o seu', `• Vencimento: ${br(R.venc)}`, `• Valor principal: ${valorDarf(R.principal)}`);
    if (R.multa) L.push(`• Multa: ${valorDarf(R.multa)}`, `• Juros: ${valorDarf(R.juros)}`);
    L.push(`• Valor total: ${valorDarf(R.total)}`, '', 'Vou te mandar também o PDF com a simulação e o DARF preenchido.');
  } else if (R.principal > 0) {
    L.push(`✅ Pela simulação, não há DARF agora: o imposto deu ${brl(R.principal)}, abaixo do mínimo de R$ 10.`, 'Esse valor entra junto no próximo DARF.');
  } else {
    L.push('✅ Pela simulação, não há imposto a pagar neste mês.');
    if (R.isento) L.push(`Suas vendas de ações somaram ${brl(R.av)}, até R$ 20 mil, então o lucro é isento.`);
  }
  const prejs = [['operações comuns', R.comum.prejFim], ['day trade', R.dt.prejFim], ['FIIs', R.fii.prejFim]].filter(x => x[1] > 0.004);
  if (prejs.length) L.push('', `📉 Prejuízo para abater nos próximos meses: ${prejs.map(([t, v]) => `${brl(v)} (${t})`).join(', ')}.`);
  L.push('', `⚠️ ${AVISO_TIT}: ${AVISO_DARF}`);
  return L.join('\n');
}

// ---------- Encerrar opção em aberto: virou pó, exercício ou recompra ----------
function encerrarOpcao(tk, modo) {
  const p = R && R.opAbertas.find(o => o.tk === tk); if (!p) return;
  const q = String(Math.abs(p.q)), fimMes = `${R.mes}-31`, venc = p.venc, novas = [];
  if (modo === 'po') novas.push({ ...novaOp(p.q < 0 ? 'C' : 'V'), d: venc, tk, q, p: '0', cls: 'opcao', auto: false });
  if (modo === 'rc') novas.push({ ...novaOp(p.q < 0 ? 'C' : 'V'), d: p.d1 && p.d1 > `${R.mes}-01` ? p.d1 : `${R.mes}-01`, tk, q, p: '', cls: 'opcao', auto: false });
  if (modo === 'ex') {
    const tAcao = p.call === (p.q > 0) ? 'C' : 'V'; // call do titular ou put do lançador: compra a ação; call do lançador ou put do titular: vende
    if (p.q < 0) {
      // lançador: o prêmio recebido é ganho em opções (como no vencimento) e a ação é negociada pelo strike.
      // Conservador: o prêmio não entra no preço da ação, para não cair na isenção de R$ 20 mil das ações.
      novas.push({ ...novaOp('C'), d: venc, tk, q, p: '0', cls: 'opcao', auto: false });
      novas.push({ ...novaOp(tAcao), d: venc, tk: objetoDe(tk), q, p: '', cls: '', auto: true, exOp: tk });
    } else {
      // titular: a opção sai sem resultado e o prêmio pago entra no preço da ação (call: custo = strike + prêmio; put: venda = strike − prêmio)
      novas.push({ ...novaOp('X'), d: venc, tk, q, p: '', cls: 'opcao', auto: false });
      novas.push({ ...novaOp(tAcao), d: venc, tk: objetoDe(tk), q, p: '', cls: '', auto: true, prem: p.pm, premS: p.call ? 1 : -1 });
    }
  }
  OPS.push(...novas); renderOps(); calcular();
  const ultima = $('ops').querySelector('.op:last-child [data-k="p"]:not([disabled])'); if (modo !== 'po' && ultima) ultima.focus();
  if (venc > fimMes && modo !== 'rc') toast(`Vence em ${venc.split('-').reverse().join('/')}: o resultado entra no mês do vencimento. Confira a data.`);
  else if (modo === 'po') toast(p.q < 0 ? `Lucro do prêmio de ${tk} incluído` : `Prejuízo do prêmio de ${tk} incluído`);
  else if (modo === 'ex') toast('Digite o preço de exercício (strike) na linha da ação' + (p.call && p.q < 0 ? '. Se a ação era da carteira, lance também a posição anterior dela.' : ''));
}

// ---------- Estado, exemplo e eventos ----------
function salvar() { store.set('rw_darf', { campos: Object.fromEntries(CAMPOS.map(k => [k, $(k).value])), ops: OPS }); }
function mesAnterior() { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
const LIMPAR = ['d_pc', 'd_pd', 'd_pf', 'd_ic', 'd_id', 'd_ia', 'd_pend', 'r_acaov', ...DIRETO];
function exemplo() {
  const mes = $('d_mes').value || mesAnterior(), d = dd => `${mes}-${dd}`;
  const E = [
    ['S', '', 'VALE3', '200', '70,00'], ['V', d('15'), 'VALE3', '200', '62,00'],
    ['C', d('02'), 'PETR4', '500', '32,00', '5,00'], ['V', d('20'), 'PETR4', '500', '36,50', '5,00'],
    ['C', d('09'), 'ITUB4', '300', '35,00'], ['V', d('09'), 'ITUB4', '300', '35,60'],
    ['C', d('08'), 'PETRL380', '1000', '0,45'], ['V', d('22'), 'PETRL380', '1000', '0,80'],
    ['S', '', 'HGLG11', '50', '160,00'], ['V', d('28'), 'HGLG11', '50', '166,00'],
  ];
  OPS = E.map(([t, dt, tk, q, p, tx]) => ({ id: uid(), t, d: dt, tk, q, p, tx: tx || '', cls: tk === 'HGLG11' ? 'fii' : '', auto: tk !== 'HGLG11' }));
  LIMPAR.forEach(k => $(k).value = '');
  renderOps(); calcular();
}
function limpar() { OPS = []; LIMPAR.forEach(k => $(k).value = ''); DIRETO.forEach(k => $(k + '_s').value = '+'); renderOps(); calcular(); }

(async function init() {
  const s = store.get('rw_darf', null);
  if (s && s.campos) { CAMPOS.forEach(k => { if (s.campos[k] !== undefined) $(k).value = s.campos[k]; }); OPS = Array.isArray(s.ops) ? s.ops : []; }
  if (!$('d_mes').value) $('d_mes').value = mesAnterior();
  $('d_pag').value = iso(new Date());
  if (DIRETO.some(k => n(k)) || n('r_acaov')) $('blocoDireto').open = true;
  renderOps();
  document.querySelectorAll('main input, main select').forEach(el => { if (!el.closest('#ops')) el.addEventListener('input', calcular); });
  const opsEl = $('ops');
  opsEl.addEventListener('input', e => {
    const row = e.target.closest('.op'), k = e.target.dataset.k; if (!row || !k) return;
    const o = OPS.find(x => x.id === row.dataset.id); if (!o) return;
    o[k] = e.target.value;
    if (k === 'tk' && o.auto) row.querySelector('[data-k="cls"]').value = classeDe(o.tk);
    if (k === 'cls') o.auto = false;
    if (k === 't') { if (o.t === 'S') o.d = ''; else if (!o.d) o.d = ultimaData(); renderOps(); }
    atualizarTotal(o); calcular();
  });
  opsEl.addEventListener('change', e => {
    if (e.target.dataset.k !== 'tk') return;
    e.target.value = e.target.value.toUpperCase().trim();
    const o = OPS.find(x => x.id === e.target.closest('.op').dataset.id); if (o) { o.tk = e.target.value; calcular(); }
  });
  $('papeis').addEventListener('click', e => {
    const b = e.target.closest('[data-po],[data-ex],[data-rc]'); if (!b) return;
    encerrarOpcao(b.dataset.po || b.dataset.ex || b.dataset.rc, b.dataset.po ? 'po' : b.dataset.ex ? 'ex' : 'rc');
  });
  opsEl.addEventListener('click', e => {
    if (!e.target.closest('[data-rm]')) return;
    const id = e.target.closest('.op').dataset.id; OPS = OPS.filter(o => o.id !== id); renderOps(); calcular();
  });
  const add = (t, extra) => {
    OPS.push(novaOp(t, extra || {})); renderOps(); calcular();
    const row = opsEl.querySelector('.op:last-child'); (row.querySelector('[data-k="tk"]').value ? row.querySelector('[data-k="p"]') : row.querySelector('[data-k="tk"]')).focus();
  };
  $('addC').addEventListener('click', () => add('C'));
  $('addV').addEventListener('click', () => { const u = OPS[OPS.length - 1]; add('V', u && u.t !== 'V' ? { tk: u.tk, q: u.q, cls: u.auto ? '' : u.cls } : {}); });
  $('addS').addEventListener('click', () => add('S', { d: '' }));
  $('d_cpf').addEventListener('blur', () => { if (cpfValido($('d_cpf').value)) $('d_cpf').value = fmtCpf($('d_cpf').value); });
  $('d_tel').addEventListener('blur', () => { $('d_tel').value = fmtTel($('d_tel').value); });
  $('btnPdf').addEventListener('click', gerarPdf);
  $('exemplo').addEventListener('click', exemplo);
  $('limpar').addEventListener('click', limpar);
  $('campos').addEventListener('click', e => { const b = e.target.closest('.dc'); if (b && !b.dataset.v.startsWith('—') && !b.dataset.v.startsWith('(')) copyText(b.dataset.v); });
  ligarMensagem($('msg'), mensagem);
  aplicarFold(document);
  calcular();
  const [b, m, f, w] = await Promise.allSettled([carregarDados('bcb.json'), carregarDados('macro.json'), carregarDados('fiis.json'), carregarDados('radar_mundo.json')]);
  try { if (b.status === 'fulfilled') (b.value.ind?.selic_mes?.serie || []).forEach(([k, v]) => SELIC_MES[k] = v); } catch {}
  try { if (m.status === 'fulfilled') { const v = m.value.itens?.find(i => i.id === 'selic')?.valor; if (v > 0) SELIC_META = v; } } catch {}
  try { if (f.status === 'fulfilled') Object.keys(f.value.f || {}).forEach(t => FIIS.add(t)); } catch {}
  try { if (w.status === 'fulfilled') (w.value.b3etf || []).forEach(x => ETFS.add(x.tk)); } catch {}
  renderOps(); calcular();
})();
