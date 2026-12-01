// Panorama semanal: PDF de resumo da semana para o assessor mandar aos clientes.
// Números: semanal.json (cotações diárias e notícias da semana) e bcb.json (Focus e Selic), gerados pelo GitHub Actions.
// Nada é enviado a servidor: nome, foto, escolhas e modelos de texto ficam só no localStorage deste navegador.
(() => {
'use strict';
const q = s => document.querySelector(s);
const LS_A = 'rw_pan_assessor', LS_S = 'rw_pan_semana';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ICONE_WA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-11.8 7L4 19.7l1.2-4A8 8 0 1 1 20 11.5z"/></svg>';
const SETA = {
  pos: '<svg class="seta" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1.5 9 8.5H1z" fill="currentColor"/></svg>',
  neg: '<svg class="seta" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 8.5 1 1.5h8z" fill="currentColor"/></svg>',
  neu: ''
};

/* ---------- utilidades ---------- */
const ed = (tag, cls, txt) => `<${tag} class="${cls}" contenteditable="true" spellcheck="false">${esc(txt)}</${tag}>`;
const sinal = s => { const t = String(s || '').trim(); return /^\+/.test(t) ? 'pos' : /^[-−]/.test(t) ? 'neg' : 'neu'; };
const variacao = s => { const c = sinal(s); return `<span class="${c}">${SETA[c]}${ed('span', '', s)}</span>`; };
const elem = h => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const todos = a => document.querySelectorAll(`#pan [data-a="${a}"]`);
const fmt = (v, c = 2) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const fv = x => x == null || !isFinite(x) ? '—' : (x >= 0 ? '+' : '-') + fmt(Math.abs(x) * 100, 2) + '%';
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const ddmm = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '';
const ddmmaa = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '';
const semAc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function semanaISO(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dia = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dia);
  const a1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - a1) / 864e5 + 1) / 7);
}
function periodoLongo(ini, fim) {
  const a = new Date(ini + 'T12:00'), b = new Date(fim + 'T12:00');
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} a ${b.getDate()} de ${MESES[b.getMonth()]} de ${b.getFullYear()}`;
  if (a.getFullYear() === b.getFullYear()) return `${a.getDate()} de ${MESES[a.getMonth()]} a ${b.getDate()} de ${MESES[b.getMonth()]} de ${b.getFullYear()}`;
  return `${a.getDate()} de ${MESES[a.getMonth()]} de ${a.getFullYear()} a ${b.getDate()} de ${MESES[b.getMonth()]} de ${b.getFullYear()}`;
}
const periodoCurto = (ini, fim) => `${ddmm(ini)} a ${ddmm(fim)}/${fim.slice(0, 4)}`;

/* ---------- estado ---------- */
let SEM = { hist: {}, noticias: [] }, BCB = null, DI_AGORA = null;   // DI_AGORA: DI1F31 do mercado.json, enquanto o histórico se forma
let assessor = Object.assign({ nome: '', tratamento: 'assessor', escritorio: '', whatsapp: '', comentario: '', foto: '' }, store.get(LS_A, {}));
let semana = null;      // {ini, fim, chave}
let escolha = null;     // escolhas da semana (destaque, slots, comentários, resumo, número)
let noticias = [];      // notícias da semana, com pontuação
let blocos = [];
let catFiltro = 'Todas';

const SLOTS = [
  { k: 'politica', t: 'Brasil · Política', cats: ['Política'], tag: 'Política' },
  { k: 'economia', t: 'Brasil · Economia', cats: ['Economia'], tag: 'Economia' },
  { k: 'bolsa', t: 'Bolsa', cats: ['Mercados', 'Onde investir'], tag: 'Bolsa' },
  { k: 'mundo1', t: 'Mundo · 1ª notícia', cats: ['Mundo'], tag: 'Mundo' },
  { k: 'mundo2', t: 'Mundo · 2ª notícia', cats: ['Mundo'], tag: 'Mundo' },
  { k: 'emp1', t: 'Empresas · 1', cats: ['Mercados', 'Business'], emp: true },
  { k: 'emp2', t: 'Empresas · 2', cats: ['Mercados', 'Business'], emp: true },
  { k: 'emp3', t: 'Empresas · 3', cats: ['Mercados', 'Business'], emp: true },
  { k: 'emp4', t: 'Empresas · 4', cats: ['Mercados', 'Business'], emp: true },
];
const CATS = ['Todas', 'Economia', 'Política', 'Mercados', 'Mundo', 'Business'];

try { localStorage.removeItem('rw_pan_proj'); } catch (_) {}   // quadro de projeções retirado a pedido do usuário

/* ---------- semanas ---------- */
function opcoesSemana() {
  const hoje = new Date(), dow = hoje.getDay();
  const seg = new Date(hoje); seg.setHours(12, 0, 0, 0); seg.setDate(seg.getDate() - ((dow + 6) % 7));
  const mk = s => ({ ini: iso(s), fim: iso(addD(s, 4)), num: semanaISO(s) });
  const atual = mk(seg), ant = mk(addD(seg, -7)), ant2 = mk(addD(seg, -14));
  const padrao = (dow === 6 || dow === 0 || (dow === 5 && hoje.getHours() >= 18)) ? 0 : 1;
  return { lista: [atual, ant, ant2], padrao };
}

/* ---------- mercados ---------- */
function janela(h, ini, fim) {
  const ate = (h || []).filter(p => p[0] <= fim);
  if (!ate.length) return null;
  const u = ate[ate.length - 1], prev = ate[ate.length - 2];
  const antes = ate.filter(p => p[0] < ini), ref = antes[antes.length - 1];
  return { v: u[1], data: u[0], dia: prev ? u[1] / prev[1] - 1 : null, semana: ref && u[0] >= ini ? u[1] / ref[1] - 1 : null, dataRef: ref ? ref[0] : null };
}
function selicInfo(ini, fim) {
  const s = BCB && BCB.ind && BCB.ind.selic;
  const v = s && s.ult ? s.ult[1] : null;
  const c = BCB && BCB.copom;
  const fimSem = iso(addD(new Date(fim + 'T12:00'), 2));
  let txt = 'Sem alteração';
  if (c && c.data >= ini && c.data <= fimSem) {
    const t = semAc(c.titulo);
    txt = /mant/.test(t) ? 'Mantida pelo Copom' : /eleva|aument|sobe/.test(t) ? 'Alta no Copom' : /reduz|corta|baix/.test(t) ? 'Corte no Copom' : 'Decisão do Copom';
  }
  return { v, txt, copomSemana: txt !== 'Sem alteração' ? c : null };
}
// DI futuro jan/2031 (DI1F31): taxa em % a.a.; variações em pontos percentuais
function diInfo(ini, fim) {
  const h = (SEM.hist && SEM.hist.di1f31) || [];
  const ate = h.filter(p => p[0] <= fim);
  if (ate.length) {
    const u = ate[ate.length - 1], prev = ate[ate.length - 2], antes = ate.filter(p => p[0] < ini), ref = antes[antes.length - 1];
    return { v: u[1], data: u[0], dia: prev ? u[1] - prev[1] : null, semana: ref && u[0] >= ini ? u[1] - ref[1] : null };
  }
  const ult = h[h.length - 1];
  if (ult) return { v: ult[1], data: ult[0], dia: null, semana: null, depois: true };
  if (DI_AGORA && DI_AGORA.taxa) return { v: DI_AGORA.taxa, data: String(DI_AGORA.quando || '').slice(0, 10), dia: null, semana: null, depois: true };
  return null;
}
const TEXTO_DI = 'DI futuro: a taxa de juros que o mercado negocia hoje para janeiro de 2031. É ela que serve de referência para as taxas dos títulos prefixados, CDBs e do Tesouro oferecidos hoje.';
const fpp = x => x == null || !isFinite(x) ? '—' : (x >= 0 ? '+' : '-') + fmt(Math.abs(x), 2) + ' p.p.';
function mercados() {
  const { ini, fim } = semana, H = SEM.hist || {};
  const m = { ibov: janela(H.ibov, ini, fim), dolar: janela(H.dolar, ini, fim), spx: janela(H.spx, ini, fim), nasdaq: janela(H.nasdaq, ini, fim), brent: janela(H.brent, ini, fim) };
  m.selic = selicInfo(ini, fim);
  m.di = diInfo(ini, fim);
  return m;
}

/* ---------- notícias: pontuação pelos assuntos mais repetidos da semana ---------- */
const STOP = new Set(('sobre entre contra depois antes ainda apenas mesmo mesma outro outra outros outras quando porque segundo desde durante ' +
  'pode podem deve devem diz dizem afirma veja saiba entenda confira quer querem fica ficam estao esta seria serao sera fazer feito ' +
  'brasil brasileiro brasileira brasileiros governo semana hoje bilhao bilhoes milhao milhoes mercado mercados ano anos novo nova novos novas ' +
  'maior menor maiores menores alta queda sobe cai caem sobem acoes acao empresa empresas pais paises nesta neste nessa esse essa isso ' +
  'primeiro primeira grande grandes onde investir dinheiro valor reais dolares preco precos taxa ponto pontos parte partir mais menos').split(' '));
const RUIDO = /ibovespa futuro|d[óo]lar futuro|\bfuturos? (sobem|caem|recuam|avan[çc]am)|o que esperar|e mais destaques|destaques do dia|precisa saber|fique de olho|ao vivo|\bhoje\b|agenda|abertura e fechamento|o que (vai )?mexer|morning call|podcast|newsletter|quiz|loteria|mega-sena|horóscopo|ranking de|^veja |resultado do dia/i;
const TICKER = /\b([A-Z]{4}(?:3|4|5|6|11))\b/;
function pontuar(lista) {
  const palavras = n => new Set(semAc(n.titulo).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length >= 5 && !STOP.has(w)));
  const df = new Map();
  lista.forEach(n => { n._w = palavras(n); n._w.forEach(w => df.set(w, (df.get(w) || 0) + 1)); });
  lista.forEach(n => {
    let s = 0; n._w.forEach(w => { const d = df.get(w); if (d >= 3) s += Math.log2(d); });
    if (n.resumo) s += 1.5;
    if (RUIDO.test(n.titulo)) s -= 50;
    if (/(segunda|terça|quarta|quinta|sexta)-feira|\bsábado\b|\bdomingo\b|movimentam?\b/i.test(n.titulo)) s -= 8;   // resumos do dia
    n.score = s;
  });
  return lista.sort((a, b) => b.score - a.score || (b.data || '').localeCompare(a.data || ''));
}
function noticiasDaSemana() {
  const ini = new Date(semana.ini + 'T00:00:00-03:00').getTime();
  const fim = new Date(semana.fim + 'T00:00:00-03:00').getTime() + 3 * 864e5;
  const ok = n => n.titulo && n.link && n.categoria && n.categoria !== 'Live';
  let lista = (SEM.noticias || []).filter(n => ok(n) && (t => t >= ini && t < fim)(new Date(n.data).getTime()));
  semana.semNoticias = !lista.length;
  if (!lista.length) lista = (SEM.noticias || []).filter(ok);   // arquivo ainda sem a semana: usa o que houver
  return pontuar(lista.map(n => Object.assign({}, n)));
}
const porLink = l => noticias.find(n => n.link === l);
function empresaDe(n) {
  const t = n.titulo || '';
  let m = t.match(/^(.{2,40}?)\s*\(([A-Z]{4}\d{1,2})\)\s*[:,-]?\s*(.*)$/);
  if (m) return { nome: m[1].trim(), ticker: m[2], destaque: m[3] ? m[3][0].toUpperCase() + m[3].slice(1) : t };
  m = t.match(/^([A-Z]{4}\d{1,2})\s*[:,-]\s*(.+)$/);
  if (m) return { nome: m[1], ticker: m[1], destaque: m[2][0].toUpperCase() + m[2].slice(1) };
  m = (t + ' ' + (n.resumo || '')).match(TICKER);
  return { nome: m ? m[1] : 'Empresa', ticker: m ? m[1] : '', destaque: t };
}
function candidatos(slot) {
  return noticias.filter(n => slot.cats.includes(n.categoria) && (!slot.emp || TICKER.test(n.titulo + ' ' + (n.resumo || '')) || n.categoria === 'Business'));
}
function escolhaPadrao() {
  const usados = new Set(), pega = (lista, extra = () => true) => { const n = lista.find(x => !usados.has(x.link) && x.score > -20 && extra(x)); if (n) usados.add(n.link); return n ? n.link : ''; };
  const e = { chave: semana.ini, destaque: '', slots: {}, coment: {}, resumo: null, numV: null, numT: null };
  e.destaque = pega(noticias, n => ['Economia', 'Política', 'Mercados'].includes(n.categoria));
  const tickers = new Set();
  const BOLSA = /ibovespa|bolsa|\bb3\b|ações|small caps|dividendos/i;
  SLOTS.forEach(s => {
    if (s.k === 'bolsa') { const l = pega(candidatos(s), n => BOLSA.test(n.titulo) && !TICKER.test(n.titulo) && !porLink(e.destaque)?.titulo.includes(n.titulo)); if (l) { e.slots.bolsa = l; return; } }
    e.slots[s.k] = pega(candidatos(s), n => {
      if (!s.emp) return !(s.k === 'bolsa' && TICKER.test(n.titulo));
      const tk = empresaDe(n).ticker; if (!tk || tickers.has(tk)) return false; tickers.add(tk); return true;
    });
  });
  return e;
}
function salvarEscolha() { store.set(LS_S, escolha); }

/* ---------- edição (conteúdo do PDF) ---------- */
function resumoAuto(M, ed0) {
  const L = [], verbo = x => x >= 0 ? 'subiu' : 'caiu';
  const ib = M.ibov, dl = M.dolar;
  if (ib && ib.semana != null) {
    let t = `O Ibovespa ${verbo(ib.semana)} ${fmt(Math.abs(ib.semana) * 100)}% na semana, aos ${fmt(ib.v, 0)} pontos`;
    if (dl && dl.semana != null) t += `, e o dólar ${verbo(dl.semana)} ${fmt(Math.abs(dl.semana) * 100)}%, a R$ ${fmt(dl.v, 2)}`;
    L.push(t + '.');
  }
  const sp = M.spx, nq = M.nasdaq, br = M.brent;
  if (sp && sp.semana != null) {
    let t = `Nos EUA, o S&P 500 ${verbo(sp.semana)} ${fmt(Math.abs(sp.semana) * 100)}%`;
    if (nq && nq.semana != null) t += ` e o Nasdaq ${verbo(nq.semana)} ${fmt(Math.abs(nq.semana) * 100)}%`;
    if (br && br.semana != null) t += `; o petróleo Brent ${verbo(br.semana)} ${fmt(Math.abs(br.semana) * 100)}%, a US$ ${fmt(br.v, 2)}`;
    L.push(t + '.');
  }
  if (M.selic.v != null) {
    let t = `A Selic está em ${fmt(M.selic.v)}% ao ano` + (M.selic.copomSemana ? ` (${M.selic.copomSemana.titulo.replace(/^\d+ª reunião\s*-\s*/i, '')})` : '');
    const f = BCB && BCB.focus && BCB.focus.IPCA;
    if (f) {
      const ano = Object.keys(f.anos || {}).sort().pop(), at = f.anos[ano], an = (f.sem || {})[ano];
      if (at != null) t += an != null && Math.abs(an - at) >= 0.005
        ? `; no Focus, a inflação esperada para ${ano} foi de ${fmt(an)}% para ${fmt(at)}%`
        : `; no Focus, a inflação esperada para ${ano} está em ${fmt(at)}%`;
    }
    L.push(t + '.');
  }
  [ed0.destaque, ed0.slots.politica, ed0.slots.economia, ed0.slots.mundo1].forEach(l => {
    const n = porLink(l); if (n) L.push(n.titulo.replace(/\s+$/, '') + (/[.!?]$/.test(n.titulo) ? '' : '.'));
  });
  return L.slice(0, 7).join('\n');
}
function numeroAuto(M) {
  const c = [['ibov', 'Variação do Ibovespa na semana', v => `, para ${fmt(v, 0)} pontos.`], ['dolar', 'Variação do dólar na semana', v => `, para R$ ${fmt(v, 2)}.`]]
    .map(([k, t, f]) => M[k] && M[k].semana != null ? { v: M[k].semana, t: t + f(M[k].v) } : null).filter(Boolean)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0];
  return c ? { valor: fv(c.v), texto: c.t } : { valor: M.selic.v != null ? fmt(M.selic.v) + '%' : '', texto: 'Taxa Selic ao ano.' };
}

function montarEdicao() {
  const M = mercados(), { ini, fim } = semana;
  const fimDados = M.ibov ? M.ibov.data : fim, refDados = M.ibov && M.ibov.dataRef;
  const linhaM = (nome, j, fVal, fFaixa) => j ? { nome, valor: fVal(j.v), faixa: fFaixa(j.v), dia: fv(j.dia), semana: fv(j.semana) } : null;
  const L = [
    linhaM('Ibovespa', M.ibov, v => fmt(v, 0) + ' pts', v => fmt(v, 0)),
    linhaM('Dólar', M.dolar, v => 'R$ ' + fmt(v, 3), v => 'R$ ' + fmt(v, 2)),
    linhaM('S&P 500', M.spx, v => fmt(v, 2) + ' pts', v => fmt(v, 0)),
    linhaM('Nasdaq', M.nasdaq, v => fmt(v, 2) + ' pts', v => fmt(v, 0)),
    linhaM('Petróleo Brent', M.brent, v => 'US$ ' + fmt(v, 2), v => 'US$ ' + fmt(v, 0)),
  ];
  const selic = M.selic.v != null ? { nome: 'Selic', valor: fmt(M.selic.v) + '% a.a.', faixa: fmt(M.selic.v) + '%', dia: '—', semana: M.selic.txt } : null;
  const di = M.di ? { nome: 'DI futuro jan/2031', valor: fmt(M.di.v) + '% a.a.' + (M.di.depois ? ` (${ddmm(M.di.data)})` : ''), faixa: fmt(M.di.v) + '%', dia: fpp(M.di.dia), semana: fpp(M.di.semana), nota: M.di.depois ? `Taxa de ${ddmm(M.di.data)}` : '' } : null;
  const linhas = L.filter(Boolean); if (selic) linhas.push(selic); if (di) linhas.push(di);
  const dadosImg = [L[0], L[1], L[2], L[3], selic, di].filter(Boolean).map(r => ({ nome: r.nome === 'DI futuro jan/2031' ? 'DI jan/2031' : r.nome, valor: r.faixa, variacao: r.nota || r.semana }));
  const destaques = [L[0], L[1], L[2], L[3], selic, L[4]].filter(Boolean).map(r => ({ nome: r.nome === 'Petróleo Brent' ? 'Brent' : r.nome, valor: r.faixa, variacao: r.semana }));

  // gráficos
  const pts = (h, n) => (h || []).filter(p => p[0] <= fim).slice(-n).map(p => ({ r: ddmm(p[0]), v: p[1] }));
  const serieSelic = ((BCB && BCB.ind && BCB.ind.selic && BCB.ind.selic.serie) || []).slice(-25).map(p => ({ r: MES3[+p[0].slice(5, 7) - 1] + '/' + p[0].slice(2, 4), v: p[1] }));
  const graficos = [
    { titulo: 'Ibovespa', subtitulo: 'Pontos, fechamento diário', casas: 0, pontos: pts(SEM.hist.ibov, 23) },
    { titulo: 'Dólar', subtitulo: 'R$ por dólar, fechamento diário', casas: 2, prefixo: 'R$ ', pontos: pts(SEM.hist.dolar, 23) },
    { titulo: 'Selic', subtitulo: 'Meta, % ao ano, fim de cada mês', casas: 2, sufixo: '%', degrau: true, pontos: serieSelic },
  ];

  // Focus
  let focus = null;
  const F = BCB && BCB.focus;
  if (F && Object.keys(F).length) {
    const nomes = [['IPCA', 'IPCA (%)'], ['PIB Total', 'PIB (%)'], ['Câmbio', 'Câmbio (R$)'], ['Selic', 'Selic (%)']];
    const anos = Object.keys((F.IPCA || Object.values(F)[0]).anos || {}).sort().slice(0, 2);
    const v = x => x == null ? '—' : fmt(x);
    const dataSem = (F.IPCA || {}).data_sem;
    focus = {
      data: ddmmaa((F.IPCA || Object.values(F)[0]).data), anos,
      linhas: nomes.filter(([k]) => F[k]).map(([k, rot]) => {
        const f = F[k], ant = f.sem && Object.keys(f.sem).length ? f.sem : f.ant || {};
        return { indicador: rot, a: anos.map(a => [v(ant[a]), v(f.anos[a])]) };
      }),
      nota: `Mediana das projeções do mercado coletadas pelo Banco Central. “ant.” = semana anterior${dataSem ? ` (coleta de ${ddmm(dataSem)})` : ''}.`
    };
  }

  // seções
  const art = (k, tag) => { const n = porLink(escolha.slots[k]); return n ? { tag, titulo: n.titulo, lead: n.resumo || '', data: n.data, link: n.link, investidor: (escolha.coment[k] || '').trim() } : null; };
  const brasil = [art('politica', 'Política'), art('economia', 'Economia')].filter(Boolean);
  const bolsa = [art('bolsa', 'Bolsa')].filter(Boolean);
  const mundo = [art('mundo1', 'Mundo'), art('mundo2', 'Mundo')].filter(Boolean);
  const empresas = ['emp1', 'emp2', 'emp3', 'emp4'].map(k => porLink(escolha.slots[k])).filter(Boolean)
    .map(n => Object.assign(empresaDe(n), { texto: n.resumo || '', data: n.data, link: n.link }));

  const dest = porLink(escolha.destaque);
  const num = numeroAuto(M);
  const resumoTxt = escolha.resumo != null ? escolha.resumo : resumoAuto(M, escolha);
  return {
    numero: semanaISO(new Date(ini + 'T12:00')), ano: ini.slice(0, 4),
    periodo: periodoLongo(ini, fim), periodoCurto: periodoCurto(ini, fim),
    manchete: dest ? dest.titulo : 'Escolha a notícia destaque no painel',
    linhaFina: dest ? (dest.resumo || '') : '',
    resumo: resumoTxt.split('\n').map(s => s.trim()).filter(Boolean),
    numeroSemana: { valor: escolha.numV != null && escolha.numV !== '' ? escolha.numV : num.valor, texto: escolha.numT != null && escolha.numT !== '' ? escolha.numT : num.texto },
    destaques, dadosImg, di: di,
    destaquesNota: M.ibov ? `Fechamento de ${ddmm(fimDados)}. Variação sobre o último pregão da semana anterior${refDados ? ` (${ddmm(refDados)})` : ''}.` : '',
    mercados: {
      referencia: `Fechamento de ${ddmmaa(fimDados)}. “Semana”: variação sobre o último pregão da semana anterior; “dia”: sobre o pregão anterior.`,
      referenciaCurta: `Dados de ${ddmm(fimDados)}`,
      linhas, graficos, focus,
    },
    brasil, bolsa, mundo, empresas,
    fontes: 'Banco Central do Brasil (Boletim Focus e Selic), Yahoo Finance (cotações) e InfoMoney (notícias e resumos publicados pelo veículo)' + '.',
  };
}

/* ---------- desenho ---------- */
let edicao = null;
function capa(e) {
  return `<div class="inner">
    <div class="barra"></div>
    <div class="capa-topo">
      <span class="marca" data-a="nome"></span>
      <div class="capa-ed"><b>Semana nº ${e.numero} · ${e.ano}</b><span>${esc(e.periodo)}</span></div>
    </div>
    <div class="capa-mast">
      <div><div class="kicker">Resumo semanal de mercado</div><h1 class="mast">Panorama<br>Semanal</h1></div>
      <div class="assessor">
        <div class="foto" data-a="foto"></div>
        <div>
          <div class="a-nome" data-a="nome"></div>
          <div class="a-cargo" data-a="cargo"></div>
          <div class="a-escr" data-a="escritorio"></div>
          <a class="a-wa" data-a="wa" target="_blank" rel="noopener">${ICONE_WA}<span data-a="wa-num"></span></a>
        </div>
      </div>
    </div>
    ${e.destaques.length ? `<div class="faixa-num">${e.destaques.slice(0, 6).map(d => `<div class="fn">
        ${ed('div', 'fn-nome', d.nome)}${ed('div', 'fn-valor num', d.valor)}<div class="fn-var num">${variacao(d.variacao)}</div></div>`).join('')}</div>
      ${e.destaquesNota ? ed('p', 'faixa-nota', e.destaquesNota) : ''}` : ''}
    <div class="capa-corpo">
      <div class="rotulo">Destaque da semana</div>
      ${ed('h2', 'capa-manchete', e.manchete)}
      ${e.linhaFina ? ed('p', 'capa-fina', e.linhaFina) : ''}
      <div class="capa-grid">
        <div class="resumo"><h3 class="bloco-tit">A semana em resumo</h3><ul>${e.resumo.map(t => ed('li', '', t)).join('')}</ul></div>
        <div>
          <h3 class="bloco-tit">Nesta edição</h3>
          <ol class="indice" id="indice"></ol>
          ${e.numeroSemana.valor ? `<div class="num-semana"><div class="rotulo">Número da semana</div>${ed('b', 'num', e.numeroSemana.valor)}${ed('p', '', e.numeroSemana.texto)}</div>` : ''}
          <div class="comentario oculto" data-a="comentario-box"><p data-a="comentario"></p><span data-a="assinatura"></span></div>
        </div>
      </div>
    </div>
    <footer class="pe"><span>Material informativo. Não constitui recomendação de investimento.</span><span data-pg></span></footer>
  </div>`;
}
function grafico(g) {
  const W = 230, H = 140, pl = 46, pr = 8, pt = 16, pb = 22;
  const ps = g.pontos || [];
  if (ps.length < 2) return `<figure class="graf"><figcaption><b>${esc(g.titulo)}</b>${esc(g.subtitulo || '')}</figcaption><p class="tab-nota">Sem dados no momento.</p></figure>`;
  const vs = ps.map(p => +p.v);
  const dmin = Math.min(...vs), dmax = Math.max(...vs);
  const pad = (dmax - dmin) * 0.18 || Math.abs(dmax) * 0.02 || 1, mn = dmin - pad, mx = dmax + pad;
  const x = i => pl + i * (W - pl - pr) / (ps.length - 1);
  const y = v => pt + (mx - v) * (H - pt - pb) / (mx - mn);
  const f = (v, c = g.casas || 0) => (g.prefixo || '') + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }) + (g.sufixo || '');
  const bruto = (dmax - dmin) / 3 || pad, mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= bruto) || mag * 10;
  const casasT = passo >= 1 ? 0 : Math.min(2, (String(+passo.toFixed(4)).split('.')[1] || '').length);
  const ticks = []; for (let t = Math.ceil(mn / passo) * passo; t <= mx + 1e-9; t += passo) ticks.push(t);
  const grade = ticks.map(t => `<line x1="${pl}" x2="${W - pr}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="#E6E9F0" stroke-width="1"/>
    <text x="${pl - 5}" y="${(y(t) + 3.3).toFixed(1)}" text-anchor="end" font-size="8.6" fill="#7A8297">${f(t, casasT)}</text>`).join('');
  const nr = 4, idx = [...new Set(Array.from({ length: nr }, (_, k) => Math.round(k * (ps.length - 1) / (nr - 1))))];
  const eixo = idx.map(i => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === ps.length - 1 ? 'end' : 'middle'}" font-size="8.6" fill="#7A8297">${esc(ps[i].r)}</text>`).join('');
  let d;
  if (g.degrau) d = ps.map((p, i) => i ? `H${x(i).toFixed(1)} V${y(+p.v).toFixed(1)}` : `M${x(0).toFixed(1)} ${y(+p.v).toFixed(1)}`).join(' ');
  else d = ps.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(+p.v).toFixed(1)}`).join(' ');
  const u = ps.length - 1, ux = x(u), uy = y(vs[u]);
  const acima = uy - pt > 16;
  return `<figure class="graf"><figcaption><b>${esc(g.titulo)}</b>${esc(g.subtitulo || '')}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(g.titulo)}">${grade}${eixo}
      <path d="${d}" fill="none" stroke="#071441" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${ux.toFixed(1)}" cy="${uy.toFixed(1)}" r="4" fill="#FF5200" stroke="#fff" stroke-width="1.5"/>
      <text x="${(ux - 7).toFixed(1)}" y="${(acima ? uy - 8 : uy + 15).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="700" fill="#071441" stroke="#fff" stroke-width="3" paint-order="stroke" stroke-linejoin="round">${f(vs[u])}</text>
    </svg></figure>`;
}
function blocosMercados(m) {
  const L = [];
  const linhas = m.linhas.map(r => `<tr><td>${esc(r.nome)}</td><td class="num">${esc(r.valor)}</td><td class="num">${variacao(r.dia)}</td><td class="num">${variacao(r.semana)}</td></tr>`).join('');
  const fc = m.focus;
  const focus = fc ? `<div>
      <h3 class="bloco-tit">Boletim Focus</h3><p class="tab-ref">Projeções do mercado coletadas até ${esc(fc.data)}</p>
      <table class="tab focus"><thead><tr><th>Indicador</th>${fc.anos.map(a => `<th>${esc(a)} ant.</th><th>${esc(a)}</th>`).join('')}</tr></thead>
      <tbody>${fc.linhas.map(r => `<tr><td>${esc(r.indicador)}</td>${r.a.map(([an, at]) => `<td class="num">${esc(an)}</td><td class="num"><b>${esc(at)}</b></td>`).join('')}</tr>`).join('')}</tbody></table>
      ${ed('p', 'tab-nota', fc.nota)}</div>` : '';
  L.push({ el: elem(`<div class="merc-grid">
    <div><h3 class="bloco-tit">Como fecharam os mercados</h3>${ed('p', 'tab-ref', m.referencia)}
      <table class="tab"><thead><tr><th>Ativo</th><th>Fechamento</th><th>Dia</th><th>Semana</th></tr></thead><tbody>${linhas || '<tr><td colspan="4">Cotações indisponíveis no momento.</td></tr>'}</tbody></table>${ed('p', 'tab-nota', TEXTO_DI + ' Variação do DI em pontos percentuais.')}</div>
    ${focus}</div>`), titulo: 'Mercados' });
  L.push({ el: elem(`<div class="graf-grid">${m.graficos.map(grafico).join('')}</div>`), titulo: 'Gráficos' });
  return L;
}
const fonteArt = a => `<p class="art-fonte">InfoMoney · ${ddmmaa((a.data || '').slice(0, 10))} · <a href="${esc(a.link)}" target="_blank" rel="noopener" style="color:inherit">leia a matéria completa</a></p>`;
function artigo(a) {
  return `<article class="art">
    ${ed('div', 'art-tag', a.tag)}
    ${ed('h3', 'art-tit', a.titulo)}
    ${a.lead ? ed('p', 'art-lead', a.lead) : ''}
    ${a.investidor ? `<div class="art-invest"><strong>Para o investidor</strong>${ed('span', '', a.investidor)}</div>` : ''}
    ${fonteArt(a)}
  </article>`;
}
function nota(n) {
  return `<div class="nota">
    <div class="nota-topo">${ed('span', 'nota-nome', n.nome)}${n.ticker && n.ticker !== n.nome ? ed('span', 'nota-ticker', n.ticker) : ''}</div>
    ${ed('div', 'nota-dest', n.destaque)}
    ${n.texto ? ed('p', 'nota-txt', n.texto) : ''}
    ${fonteArt(n)}
  </div>`;
}
function cabecalho(id, titulo, sub) {
  return { el: elem(`<div class="sec-cab" data-sec="${esc(id)}"><h2 class="sec-tit">${esc(titulo)}</h2>${sub ? `<span class="sec-sub">${esc(sub)}</span>` : ''}</div>`), keep: true, secao: id, titulo };
}
function criarBlocos(e) {
  const L = [];
  L.push(cabecalho('mercados', 'Mercados', e.mercados.referenciaCurta));
  L.push(...blocosMercados(e.mercados));
  if (e.brasil.length) { L.push(cabecalho('brasil', 'Brasil', 'Política e economia')); e.brasil.forEach(a => L.push({ el: elem(artigo(a)), titulo: a.titulo })); }
  if (e.bolsa.length) { L.push(cabecalho('bolsa', 'Bolsa')); e.bolsa.forEach(a => L.push({ el: elem(artigo(a)), titulo: a.titulo })); }
  if (e.mundo.length) { L.push(cabecalho('mundo', 'Mundo')); L.push({ el: elem(`<div class="duo-art">${e.mundo.map(artigo).join('')}</div>`), titulo: 'Mundo' }); }
  if (e.empresas.length) {
    L.push(cabecalho('empresas', 'Empresas', 'Destaques da semana'));
    for (let i = 0; i < e.empresas.length; i += 2) L.push({ el: elem(`<div class="notas">${e.empresas.slice(i, i + 2).map(nota).join('')}</div>`), titulo: 'Empresas' });
  }
  L.push({ el: elem(`<div class="final"><p data-a="disclaimer"></p><p><strong>Fontes:</strong> ${ed('span', '', e.fontes)}</p></div>`), titulo: 'Aviso final' });
  return L;
}

/* ---------- paginação automática ---------- */
function novaPagina() {
  const pg = elem(`<div class="page"><div class="inner">
    <div class="barra"></div>
    <header class="corrente"><span class="marca" data-a="nome"></span><span class="c-tit">Panorama Semanal</span>
      <span class="c-meta"><span>Semana nº ${edicao.numero}</span><span>${esc(edicao.periodoCurto)}</span></span></header>
    <div class="conteudo"></div>
    <footer class="pe"><span>Material informativo. Não constitui recomendação de investimento.</span><span data-pg></span></footer>
  </div></div>`);
  q('#fluxo').appendChild(pg);
  return pg.querySelector('.conteudo');
}
const transborda = area => area.scrollHeight > area.clientHeight + 1;
function paginar() {
  const avisos = [];
  q('#fluxo').innerHTML = '';
  let area = novaPagina();
  blocos.forEach((b, i) => {
    area.appendChild(b.el);
    if (!transborda(area)) return;
    const mover = [b.el];
    for (let j = i - 1; j >= 0 && blocos[j].keep && blocos[j].el.parentNode === area; j--) mover.unshift(blocos[j].el);
    if (mover.length < area.children.length) { area = novaPagina(); mover.forEach(m => area.appendChild(m)); }
    if (transborda(area)) avisos.push(b.titulo || 'um bloco');
  });
  const paginas = document.querySelectorAll('#pan .page');
  paginas.forEach((p, n) => p.querySelectorAll('[data-pg]').forEach(s => s.textContent = `Pág. ${n + 1} de ${paginas.length}`));
  const indice = q('#indice');
  if (indice) indice.innerHTML = blocos.filter(b => b.secao).map(b => `<li><b>${esc(b.titulo)}</b><span>${[...paginas].indexOf(b.el.closest('.page')) + 1}</span></li>`).join('');
  aplicarAssessor();
  const corpo = q('#capa .capa-corpo');
  if (corpo && corpo.scrollHeight > corpo.clientHeight + 1) avisos.unshift('a capa (encurte o resumo ou o texto do destaque)');
  const m = q('#msgPag');
  m.className = 'note ' + (avisos.length ? 'erro' : 'ok');
  m.textContent = avisos.length ? `Atenção: não coube na página — ${avisos.join(', ')}.` : `O PDF tem ${paginas.length} páginas.`;
  escalar();
  atualizarSaidas();
}
function escalar() {
  const pan = q('#pan'), box = q('#escala'), prev = q('.pan-previa');
  const larg = prev.clientWidth - 28, k = Math.min(1, larg / pan.offsetWidth);
  pan.style.transform = k < 1 ? `scale(${k})` : '';
  box.style.height = (pan.offsetHeight * k) + 'px';
  box.style.width = (pan.offsetWidth * k) + 'px';
  box.style.margin = '0 auto';
}
async function montar() {
  if (!semana) return;
  edicao = montarEdicao();
  q('#capa').innerHTML = capa(edicao);
  blocos = criarBlocos(edicao);
  try { await document.fonts.ready; } catch (_) {}
  paginar();
}
let tMontar;
const remontar = (ms = 250) => { clearTimeout(tMontar); tMontar = setTimeout(montar, ms); };
let tRepag;
document.addEventListener('focusout', e => {
  if (e.target.closest && e.target.closest('#pan [contenteditable]')) { clearTimeout(tRepag); tRepag = setTimeout(paginar, 150); }
});
window.addEventListener('resize', () => { clearTimeout(tRepag); tRepag = setTimeout(escalar, 100); });

/* ---------- assessor ---------- */
const nomeExibido = () => assessor.nome.trim() || 'Seu nome';
function iniciais(n) { const p = n.trim().split(/\s+/).filter(Boolean); return ((p[0] || '')[0] || '') + (p.length > 1 ? p[p.length - 1][0] : ''); }
function numeroWa(s) { let d = String(s || '').replace(/\D/g, ''); if (d.length === 10 || d.length === 11) d = '55' + d; return d.length >= 12 && d.length <= 13 ? d : ''; }
function formatarWa(d) { if (!d) return ''; const l = d.startsWith('55') ? d.slice(2) : d; return `(${l.slice(0, 2)}) ${l.slice(2, -4)}-${l.slice(-4)}`; }
const fotoValida = f => typeof f === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f);
function aplicarAssessor() {
  const a = assessor, fem = a.tratamento === 'assessora', nome = nomeExibido();
  todos('nome').forEach(el => el.textContent = nome);
  todos('cargo').forEach(el => el.textContent = fem ? 'Assessora de Investimentos' : 'Assessor de Investimentos');
  todos('escritorio').forEach(el => { el.textContent = a.escritorio; el.classList.toggle('oculto', !a.escritorio.trim()); });
  const fotoHtml = fotoValida(a.foto) ? `<img src="${a.foto}" alt="Foto de ${esc(nome)}">` : `<span class="iniciais">${esc(iniciais(nome).toUpperCase())}</span>`;
  todos('foto').forEach(el => el.innerHTML = fotoHtml);
  q('#fotoPrev').innerHTML = fotoValida(a.foto) ? `<img src="${a.foto}" alt="">` : esc(iniciais(nome).toUpperCase());
  const wa = numeroWa(a.whatsapp);
  todos('wa').forEach(el => { el.classList.toggle('oculto', !wa); if (wa) el.href = `https://wa.me/${wa}`; });
  todos('wa-num').forEach(el => el.textContent = 'WhatsApp ' + formatarWa(wa));
  todos('comentario-box').forEach(el => el.classList.toggle('oculto', !a.comentario.trim()));
  todos('comentario').forEach(el => el.textContent = a.comentario);
  todos('assinatura').forEach(el => el.textContent = nome);
  const escr = a.escritorio.trim() ? `, vinculad${fem ? 'a' : 'o'} ao escritório ${a.escritorio.trim()}` : '';
  todos('disclaimer').forEach(el => el.textContent =
    `${nome} é ${fem ? 'assessora' : 'assessor'} de investimentos${escr}. ` +
    'Este material tem caráter exclusivamente informativo, foi elaborado com base em fontes públicas consideradas confiáveis e não constitui recomendação, oferta ou solicitação de compra ou venda de qualquer ativo. ' +
    'Notícias resumidas a partir das matérias dos veículos citados, com link para a íntegra. O Boletim Focus reflete a mediana das projeções do mercado coletadas pelo Banco Central. ' +
    'Rentabilidade passada não é garantia de rentabilidade futura. Todo investimento envolve riscos: avalie a adequação ao seu perfil antes de investir.');
  q('#prevAssessor').textContent = a.nome.trim() ? `${a.nome.trim()}${fotoValida(a.foto) ? ' · com foto' : ' · sem foto'}` : 'Foto, nome e escritório';
  if (edicao) document.title = `Panorama Semanal - ${edicao.periodoCurto} - ${nome}`;
}
function atualizar(campo, valor, repaginar) {
  assessor[campo] = valor; store.set(LS_A, assessor); aplicarAssessor();
  if (repaginar) { clearTimeout(tRepag); tRepag = setTimeout(paginar, 300); } else atualizarSaidas();
}
function lerImagem(arquivo, max) {
  return new Promise((res, rej) => {
    if (!/^image\//.test(arquivo.type)) { rej(new Error('tipo')); return; }
    const url = URL.createObjectURL(arquivo), img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), s = Math.min(img.width, img.height);
      c.width = c.height = max;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) * 0.3, s, s, 0, 0, max, max);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('imagem')); };
    img.src = url;
  });
}

/* ---------- painel ---------- */
function preencherAssessor() {
  q('#fNome').value = assessor.nome; q('#fTrat').value = assessor.tratamento; q('#fEscr').value = assessor.escritorio;
  q('#fWa').value = assessor.whatsapp; q('#fCom').value = assessor.comentario;
}
const p2 = v => String(v).padStart(2, '0');
const rotuloData = n => { const d = new Date(n.data); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${p2(d.getHours())}h${p2(d.getMinutes())} · ${n.categoria}`; };
// listas de escolha: da mais recente para a mais antiga
const porData = L => L.slice().sort((a, b) => new Date(b.data) - new Date(a.data));
function listaDestaque() {
  const b = semAc(q('#fBusca').value.trim());
  let L = noticias.filter(n => (catFiltro === 'Todas' || n.categoria === catFiltro) && (!b || semAc(n.titulo + ' ' + (n.resumo || '')).includes(b)));
  const atual = porLink(escolha.destaque);
  L = porData(L);
  q('#listaDestaque').innerHTML = L.length ? L.map(n => `<label><input type="radio" name="destaque" value="${esc(n.link)}" ${n.link === escolha.destaque ? 'checked' : ''}>
    <span>${esc(n.titulo)}<small>${rotuloData(n)}${n.resumo ? '' : ' · sem resumo'}</small></span></label>`).join('')
    : '<div class="vazio">Nenhuma notícia com esse filtro.</div>';
  q('#prevDestaque').textContent = atual ? atual.titulo : 'Escolha a manchete da capa';
}
function slotsPainel() {
  q('#slots').innerHTML = SLOTS.map(s => {
    const atual = porLink(escolha.slots[s.k]);
    let C = porData(candidatos(s)).slice(0, 150);
    if (atual && !C.includes(atual)) C = porData(C.concat(atual));
    return `<div class="slot"><div class="slot-t">${esc(s.t)}</div>
      <select data-slot="${s.k}" aria-label="${esc(s.t)}"><option value="">— não usar —</option>${C.map(n => `<option value="${esc(n.link)}" ${n.link === escolha.slots[s.k] ? 'selected' : ''}>${esc(rotuloData(n).slice(0, 12))} · ${esc(n.titulo.slice(0, 110))}</option>`).join('')}</select>
      ${s.emp ? '' : `<input data-com="${s.k}" maxlength="300" placeholder="Para o investidor (opcional): seu comentário" value="${esc(escolha.coment[s.k] || '')}">`}</div>`;
  }).join('');
}
function resumoPainel() {
  const M = mercados();
  q('#fResumo').value = escolha.resumo != null ? escolha.resumo : resumoAuto(M, escolha);
  const n = numeroAuto(M);
  q('#fNumV').value = escolha.numV != null ? escolha.numV : ''; q('#fNumV').placeholder = n.valor;
  q('#fNumT').value = escolha.numT != null ? escolha.numT : ''; q('#fNumT').placeholder = n.texto;
}
function notaNoticias() {
  const comResumo = noticias.filter(n => n.resumo).length;
  q('#notaNoticias').textContent = semana.semNoticias
    ? 'O arquivo de notícias ainda não tem essa semana (ele começou a ser montado agora e guarda 9 dias). Por enquanto aparecem as notícias mais recentes.'
    : `${noticias.length} notícias da semana no InfoMoney, ${comResumo} com resumo. Da mais recente para a mais antiga; as sugestões automáticas são as dos assuntos mais repetidos na semana.`;
}
function escolherSemana(i) {
  const op = opcoesSemana().lista[i];
  semana = Object.assign({}, op);
  noticias = noticiasDaSemana();
  const salvo = store.get(LS_S, null);
  escolha = salvo && salvo.chave === semana.ini ? Object.assign({ slots: {}, coment: {} }, salvo) : escolhaPadrao();
  salvarEscolha();
  listaDestaque(); slotsPainel(); resumoPainel(); notaNoticias();
  montar();
}
function montarPainel() {
  preencherAssessor();
  const { lista, padrao } = opcoesSemana();
  const salvo = store.get(LS_S, null);
  const iSalvo = salvo ? lista.findIndex(s => s.ini === salvo.chave) : -1;
  q('#fSemana').innerHTML = lista.map((s, i) => `<option value="${i}">${['Esta semana', 'Semana passada', 'Duas semanas atrás'][i]} · ${esc(periodoCurto(s.ini, s.fim))}</option>`).join('');
  const i0 = iSalvo >= 0 ? iSalvo : padrao;
  q('#fSemana').value = i0;
  q('#fCats').innerHTML = CATS.map(c => `<button type="button" data-cat="${c}" class="${c === catFiltro ? 'on' : ''}">${c}</button>`).join('');
  escolherSemana(i0);
}

// eventos do painel
q('#fNome').addEventListener('input', e => atualizar('nome', e.target.value.slice(0, 60), true));
q('#fTrat').addEventListener('change', e => atualizar('tratamento', e.target.value, true));
q('#fEscr').addEventListener('input', e => atualizar('escritorio', e.target.value.slice(0, 60), true));
q('#fWa').addEventListener('input', e => atualizar('whatsapp', e.target.value.slice(0, 20)));
q('#fCom').addEventListener('input', e => atualizar('comentario', e.target.value.slice(0, 320), true));
q('#btnFoto').addEventListener('click', () => q('#fileFoto').click());
q('#btnRemoverFoto').addEventListener('click', () => atualizar('foto', ''));
q('#fileFoto').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { atualizar('foto', await lerImagem(f, 480)); toast('Foto aplicada (fica só neste navegador)'); }
  catch (_) { toast('Não consegui ler essa imagem. Use JPG ou PNG.'); }
});
q('#fSemana').addEventListener('change', e => escolherSemana(+e.target.value));
q('#fBusca').addEventListener('input', listaDestaque);
q('#fCats').addEventListener('click', e => {
  const b = e.target.closest('button[data-cat]'); if (!b) return;
  catFiltro = b.dataset.cat; q('#fCats').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); listaDestaque();
});
q('#listaDestaque').addEventListener('change', e => {
  if (e.target.name !== 'destaque') return;
  escolha.destaque = e.target.value; salvarEscolha();
  q('#prevDestaque').textContent = (porLink(escolha.destaque) || {}).titulo || '';
  if (escolha.resumo == null) resumoPainel();
  remontar(50);
});
q('#slots').addEventListener('change', e => {
  const s = e.target.dataset.slot; if (!s) return;
  escolha.slots[s] = e.target.value; salvarEscolha();
  if (escolha.resumo == null) resumoPainel();
  remontar(50);
});
q('#slots').addEventListener('input', e => {
  const s = e.target.dataset.com; if (!s) return;
  escolha.coment[s] = e.target.value.slice(0, 300); salvarEscolha(); remontar(400);
});
q('#fResumo').addEventListener('input', e => { escolha.resumo = e.target.value; salvarEscolha(); remontar(400); });
q('#btnResumo').addEventListener('click', () => { escolha.resumo = null; salvarEscolha(); resumoPainel(); remontar(50); });
q('#fNumV').addEventListener('input', e => { escolha.numV = e.target.value || null; salvarEscolha(); remontar(400); });
q('#fNumT').addEventListener('input', e => { escolha.numT = e.target.value || null; salvarEscolha(); remontar(400); });
q('#btnPdf').addEventListener('click', async () => {
  if (!assessor.nome.trim()) { toast('Preencha o seu nome no passo 1'); q('#fNome').focus(); return; }
  clearTimeout(tMontar); clearTimeout(tRepag);
  paginar();
  window.print();
});
ligarMensagem('btnMsg', () => edicao ? preencher(textos.wa) : '', 'Mensagem para acompanhar o PDF');
window.addEventListener('beforeprint', () => { const pan = q('#pan'); pan.style.transform = ''; });
window.addEventListener('afterprint', escalar);


/* ---------- textos padrão (WhatsApp e e-mail) ---------- */
const LS_T = 'rw_pan_textos';
const MODELOS = {
  wa: `Olá! 👋 Saiu o *Panorama Semanal* com o resumo da semana de {periodo} 📊

*Destaque da semana:* {destaque}

*Como fecharam os mercados*
• Ibovespa: {ibovespa}
• Dólar: {dolar}
• S&P 500: {sp500}
• Nasdaq: {nasdaq}
• Selic: {selic}
• DI futuro jan/2031: {di}

*Boletim Focus* (mediana das projeções do mercado)
{focus}

*A semana em resumo*
{resumo}

*Número da semana:* {numero}

No material completo estão também os gráficos do Ibovespa, do dólar e da Selic e as principais notícias do Brasil, da bolsa, do mundo e das empresas. Qualquer dúvida, fico à disposição!

{nome}
_Material informativo; não é recomendação de investimento._`,
  emAssunto: 'Panorama Semanal | {periodo}',
  em: `Olá!

Segue em anexo o Panorama Semanal, com o resumo da semana de {periodo}.

Destaque da semana: {destaque}

Como fecharam os mercados:
• Ibovespa: {ibovespa}
• Dólar: {dolar}
• S&P 500: {sp500}
• Nasdaq: {nasdaq}
• Selic: {selic}
• DI futuro jan/2031: {di}

Boletim Focus (mediana das projeções do mercado):
{focus}

A semana em resumo:
{resumo}

Número da semana: {numero}

No PDF você encontra também os gráficos do Ibovespa, do dólar e da Selic e as principais notícias do Brasil, da bolsa, do mundo e das empresas.

Fico à disposição para conversarmos.

Abraço,
{assinatura}

Material informativo, elaborado com base em fontes públicas. Não constitui recomendação de investimento.`,
};
let textos = Object.assign({}, MODELOS, store.get(LS_T, {}));
function campos() {
  const e = edicao, d = n => e.destaques.find(x => x.nome === n);
  const merc = (n, un) => { const x = d(n); return x ? `${x.variacao} na semana (${x.valor}${un || ''})` : '—'; };
  const sel = d('Selic'), fem = assessor.tratamento === 'assessora';
  const ass = [assessor.nome.trim(), assessor.nome.trim() ? (fem ? 'Assessora de Investimentos' : 'Assessor de Investimentos') : '', assessor.escritorio.trim(),
    numeroWa(assessor.whatsapp) ? 'WhatsApp ' + formatarWa(numeroWa(assessor.whatsapp)) : ''].filter(Boolean).join('\n');
  return {
    periodo: e.periodoCurto, semana: String(e.numero), destaque: e.manchete,
    ibovespa: merc('Ibovespa', ' pts'), dolar: merc('Dólar'), sp500: merc('S&P 500', ' pts'), nasdaq: merc('Nasdaq', ' pts'), brent: merc('Brent'),
    selic: sel ? `${sel.valor} ao ano (${sel.variacao.toLowerCase()})` : '—',
    di: e.di ? `${e.di.faixa} ao ano` + (e.di.nota ? ` (${e.di.nota.toLowerCase()})` : e.di.semana !== '—' ? ` (${e.di.semana} na semana)` : '') : '—',
    numero: e.numeroSemana.valor ? `${e.numeroSemana.valor} — ${e.numeroSemana.texto}` : '',
    resumo: e.resumo.map(t => '• ' + t).join('\n'),
    focus: focoTexto(e.mercados.focus),
    noticias: [['Política', e.brasil.find(a => a.tag === 'Política')], ['Economia', e.brasil.find(a => a.tag === 'Economia')], ['Bolsa', e.bolsa[0]], ['Mundo', e.mundo[0]], ['Mundo', e.mundo[1]]]
      .filter(([, a]) => a).map(([t, a]) => `• ${t}: ${a.titulo}`).concat(e.empresas.map(n => `• ${n.nome}: ${n.destaque}`)).join('\n'),
    nome: assessor.nome.trim(), assinatura: ass,
  };
}
function focoTexto(fc) {
  if (!fc) return '—';
  const un = { 'IPCA (%)': ['IPCA', '', '%'], 'PIB (%)': ['PIB', '', '%'], 'Câmbio (R$)': ['Câmbio', 'R$ ', ''], 'Selic (%)': ['Selic', '', '%'] };
  return fc.linhas.map(r => {
    const [nm, pre, suf] = un[r.indicador] || [r.indicador, '', ''];
    return `• ${nm}: ` + r.a.map(([, at], i) => `${pre}${at}${suf} em ${fc.anos[i]}`).join(' e ');
  }).join('\n');
}
function preencher(modelo) {
  const c = campos();
  return String(modelo || '').replace(/\{(\w+)\}/g, (m, k) => k in c ? c[k] : m)
    .replace(/^.*Número da semana:\**\s*$\n?/m, '').replace(/\n{3,}/g, '\n\n').trim();
}
function atualizarTextos() {
  if (!edicao) return;
  q('#txtWaPronto').value = preencher(textos.wa);
  q('#txtEmAssunto').value = preencher(textos.emAssunto);
  q('#txtEmPronto').value = preencher(textos.em);
}
function modelosPainel() {
  q('#txtWaModelo').value = textos.wa; q('#txtEmModelo').value = textos.em; q('#txtEmModeloAssunto').value = textos.emAssunto;
}
function salvarTextos() {
  const dif = {}; ['wa', 'em', 'emAssunto'].forEach(k => { if (textos[k] !== MODELOS[k]) dif[k] = textos[k]; });
  store.set(LS_T, dif); atualizarTextos();
}
q('#txtWaModelo').addEventListener('input', e => { textos.wa = e.target.value.slice(0, 3000); salvarTextos(); });
q('#txtEmModelo').addEventListener('input', e => { textos.em = e.target.value.slice(0, 4000); salvarTextos(); });
q('#txtEmModeloAssunto').addEventListener('input', e => { textos.emAssunto = e.target.value.slice(0, 200); salvarTextos(); });
document.querySelectorAll('[data-restaurar]').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.restaurar === 'wa') textos.wa = MODELOS.wa; else { textos.em = MODELOS.em; textos.emAssunto = MODELOS.emAssunto; }
  modelosPainel(); salvarTextos(); toast('Modelo do site restaurado');
}));
q('#txtTabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-t]'); if (!b) return;
  q('#txtTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  q('#txtWa').hidden = b.dataset.t !== 'wa'; q('#txtEm').hidden = b.dataset.t !== 'em';
});
q('#btnWaCopiar').addEventListener('click', () => copyText(q('#txtWaPronto').value));
q('#btnWaAbrir').addEventListener('click', () => window.open('https://wa.me/?text=' + encodeURIComponent(q('#txtWaPronto').value), '_blank', 'noopener'));
q('#btnEmCopiar').addEventListener('click', () => copyText(q('#txtEmPronto').value));
const abrirEmail = onde => {
  const su = encodeURIComponent(q('#txtEmAssunto').value), bo = encodeURIComponent(q('#txtEmPronto').value);
  const url = onde === 'gmail' ? `https://mail.google.com/mail/?view=cm&fs=1&su=${su}&body=${bo}`
    : onde === 'outlook' ? `https://outlook.office.com/mail/deeplink/compose?subject=${su}&body=${bo}` : `mailto:?subject=${su}&body=${bo}`;
  if (onde === 'app') location.href = url; else window.open(url, '_blank', 'noopener');
  toast('Lembre de anexar o PDF do Panorama');
};
q('#btnEmApp').addEventListener('click', () => abrirEmail('app'));
q('#btnEmGmail').addEventListener('click', () => abrirEmail('gmail'));
q('#btnEmOutlook').addEventListener('click', () => abrirEmail('outlook'));

/* ---------- imagem única (canvas 1080 px de largura) ---------- */
const COR = { azul: '#071441', laranja: '#FF5200', lt: '#C43E00', tinta: '#172033', suave: '#59627A', fraco: '#7A8297', linha: '#DCE1EA', painel: '#F4F6FA', alta: '#0B7A54', baixa: '#C93434' };
const SERIF = "'Newsreader', Georgia, serif", SANS = "'DM Sans', Arial, sans-serif";
function quebrar(ctx, txt, larg) {
  const out = []; let lin = '';
  String(txt || '').split(/\s+/).filter(Boolean).forEach(w => {
    const t = lin ? lin + ' ' + w : w;
    if (ctx.measureText(t).width <= larg || !lin) lin = t; else { out.push(lin); lin = w; }
  });
  if (lin) out.push(lin);
  return out;
}
function cortar(ctx, linhas, max, larg) {
  if (linhas.length <= max) return linhas;
  const L = linhas.slice(0, max); let u = L[max - 1];
  while (u && ctx.measureText(u + '…').width > larg) u = u.replace(/\s*\S+$/, '');
  L[max - 1] = u + '…'; return L;
}
let fotoImg = null, fotoSrc = '';
async function carregarFoto() {
  if (!fotoValida(assessor.foto)) { fotoImg = null; fotoSrc = ''; return; }
  if (fotoSrc === assessor.foto && fotoImg) return;
  const im = new Image(); im.src = assessor.foto;
  try { await im.decode(); fotoImg = im; fotoSrc = assessor.foto; } catch (_) { fotoImg = null; }
}
function graficoCanvas(ctx, g, x, y, w, h, txt, o = { tit: 30, sub: 16, lab: 15 }) {
  txt(g.titulo, x, y + o.tit, `600 ${o.tit}px ${SERIF}`, COR.azul);
  ctx.font = `400 ${o.sub}px ${SANS}`;
  txt(cortar(ctx, quebrar(ctx, g.subtitulo || '', w), 1, w)[0] || '', x, y + o.tit + o.sub + 8, `400 ${o.sub}px ${SANS}`, COR.suave);
  const ps = g.pontos || [], top = y + o.tit + o.sub + 30, bot = y + h - o.lab - 14;
  if (ps.length < 2) { txt('Sem dados no momento', x, top + 40, `400 18px ${SANS}`, COR.fraco); return; }
  const vs = ps.map(p => +p.v), dmin = Math.min(...vs), dmax = Math.max(...vs);
  const pad = (dmax - dmin) * 0.15 || Math.abs(dmax) * 0.02 || 1, mn = dmin - pad, mx = dmax + pad;
  const f = (v, c) => (g.prefixo || '') + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }) + (g.sufixo || '');
  const bruto = (dmax - dmin) / 3 || pad, mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= bruto) || mag * 10;
  const casasT = passo >= 1 ? 0 : Math.min(2, (String(+passo.toFixed(4)).split('.')[1] || '').length);
  const ticks = []; for (let t = Math.ceil(mn / passo) * passo; t <= mx + 1e-9; t += passo) ticks.push(t);
  ctx.font = `400 ${o.lab}px ${SANS}`;
  const pl = Math.max(...ticks.map(t => ctx.measureText(f(t, casasT)).width)) + 10;
  const X = k => x + pl + k * (w - pl - 4) / (ps.length - 1), Y = v => top + (mx - v) * (bot - top) / (mx - mn);
  ticks.forEach(t => {
    ctx.fillStyle = '#E6E9F0'; ctx.fillRect(x + pl, Math.round(Y(t)), w - pl, 1);
    txt(f(t, casasT), x + pl - 8, Y(t) + 5, `400 ${o.lab}px ${SANS}`, COR.fraco, 'right');
  });
  [0, Math.round((ps.length - 1) / 2), ps.length - 1].forEach((k, n) =>
    txt(ps[k].r, X(k), bot + o.lab + 8, `400 ${o.lab}px ${SANS}`, COR.fraco, n === 0 ? 'left' : n === 2 ? 'right' : 'center'));
  ctx.beginPath(); ctx.strokeStyle = COR.azul; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ps.forEach((p, k) => {
    if (!k) ctx.moveTo(X(0), Y(vs[0]));
    else if (g.degrau) { ctx.lineTo(X(k), Y(vs[k - 1])); ctx.lineTo(X(k), Y(vs[k])); }
    else ctx.lineTo(X(k), Y(vs[k]));
  });
  ctx.stroke();
  const u = ps.length - 1, ux = X(u), uy = Y(vs[u]);
  ctx.beginPath(); ctx.arc(ux, uy, 8, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.beginPath(); ctx.arc(ux, uy, 6, 0, Math.PI * 2); ctx.fillStyle = COR.laranja; ctx.fill();
  const rot = f(vs[u], g.casas || 0), ly = uy - top > 34 ? uy - 16 : uy + 32;
  ctx.font = `700 20px ${SANS}`; ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.textAlign = 'right'; ctx.lineJoin = 'round';
  ctx.strokeText(rot, ux - 6, ly); txt(rot, ux - 6, ly, `700 20px ${SANS}`, COR.azul, 'right');
}
const LS_I = 'rw_pan_img';
const LEMBRETE_PADRAO = 'Quando a pesquisa de satisfação da corretora chegar no seu e-mail, não esqueça de avaliar o seu assessor de investimentos. Na pesquisa, notas 9 e 10 contam como satisfeito e de 0 a 8, como insatisfeito. A sua avaliação faz toda a diferença no meu trabalho. Obrigado pela confiança!';
let imgCfg = Object.assign({ lembrete: true, texto: LEMBRETE_PADRAO }, store.get(LS_I, {}));
// Imagem para comunidade do WhatsApp: 1080 x 1350 (4:5), o formato que aparece inteiro na conversa
function desenhar(ctx, W, H, e) {
  const P = 56, fem = assessor.tratamento === 'assessora', nome = nomeExibido(), larg = W - 2 * P;
  const txt = (t, x, y, font, cor, al = 'left') => { ctx.font = font; ctx.fillStyle = cor; ctx.textAlign = al; ctx.fillText(t, x, y); };
  const linhas = (t, font, w, max) => { ctx.font = font; return cortar(ctx, quebrar(ctx, t, w), max, w); };
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = COR.azul; ctx.fillRect(0, 0, W, 12);
  ctx.fillStyle = COR.laranja; ctx.fillRect(P, 12, 96, 5);

  // cabeçalho: título e semana à esquerda; assessor à direita
  ctx.fillStyle = COR.laranja; ctx.fillRect(P, 60, 16, 16);
  txt('Panorama Semanal', P + 28, 80, `600 50px ${SERIF}`, COR.azul);
  txt(`Semana nº ${e.numero} · ${e.periodo}`, P, 122, `400 20px ${SANS}`, COR.suave);
  const fd = 92, fx = W - P - fd, fy = 38;
  ctx.save(); ctx.beginPath(); ctx.arc(fx + fd / 2, fy + fd / 2, fd / 2 + 5, 0, Math.PI * 2); ctx.fillStyle = COR.laranja; ctx.fill();
  ctx.beginPath(); ctx.arc(fx + fd / 2, fy + fd / 2, fd / 2 + 2, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.beginPath(); ctx.arc(fx + fd / 2, fy + fd / 2, fd / 2, 0, Math.PI * 2); ctx.clip();
  if (fotoImg) ctx.drawImage(fotoImg, fx, fy, fd, fd);
  else { ctx.fillStyle = COR.azul; ctx.fillRect(fx, fy, fd, fd); txt(iniciais(nome).toUpperCase(), fx + fd / 2, fy + fd / 2 + 12, `600 34px ${SERIF}`, '#fff', 'center'); }
  ctx.restore();
  const nx = fx - 20, nw = 300;
  let ny = 70;
  linhas(nome, `600 26px ${SERIF}`, nw, 1).forEach(l => { txt(l, nx, ny, `600 26px ${SERIF}`, COR.azul, 'right'); });
  txt(fem ? 'Assessora de Investimentos' : 'Assessor de Investimentos', nx, ny += 26, `400 16px ${SANS}`, COR.suave, 'right');
  if (assessor.escritorio.trim()) txt(linhas(assessor.escritorio.trim(), `400 15px ${SANS}`, nw, 1)[0], nx, ny += 22, `400 15px ${SANS}`, COR.fraco, 'right');
  const wa = numeroWa(assessor.whatsapp); if (wa) txt('WhatsApp ' + formatarWa(wa), nx, ny += 22, `700 15px ${SANS}`, COR.azul, 'right');
  ctx.fillStyle = COR.azul; ctx.fillRect(P, 150, larg, 3);

  // de baixo para cima: rodapé, lembrete, Focus, gráficos e dados; o destaque fica no topo e o que sobrar aumenta os gráficos
  const topo = 196;
  const Mdes = linhas(e.manchete, `600 38px ${SERIF}`, larg, 3), Rdes = e.linhaFina ? linhas(e.linhaFina, `400 21px ${SANS}`, larg, 4) : [];
  const hDest = 6 + Mdes.length * 46 + (Rdes.length ? 10 + Rdes.length * 29 : 0);
  const Llem = imgCfg.lembrete && String(imgCfg.texto || '').trim() ? linhas(imgCfg.texto.trim(), `400 18px ${SANS}`, larg - 52, 4) : [];
  const fcAlt = e.mercados.focus ? 92 + e.mercados.focus.linhas.length * 38 + 14 + 22 : 0;
  const notaDI = linhas('DI futuro: a taxa de juros que o mercado negocia hoje para janeiro de 2031. É ela que define as taxas dos prefixados, CDBs e do Tesouro que você encontra hoje.', `400 16px ${SANS}`, larg, 2);
  const fixo = 52 + 16 + (Llem.length ? 52 + Llem.length * 25 + 18 : 0) + fcAlt + 210 + 22 + notaDI.length * 22 + 12 + 98 + 20;
  const sobra = (H - topo) - hDest - fixo;
  const extraG = Math.max(0, Math.min(230, sobra - 10));
  let base = H - 52;
  ctx.fillStyle = COR.linha; ctx.fillRect(P, base, larg, 1);
  txt('Material informativo. Não constitui recomendação de investimento.', P, H - 22, `400 15px ${SANS}`, COR.fraco);
  txt('Fontes: Banco Central, B3, Yahoo Finance e InfoMoney', W - P, H - 22, `400 15px ${SANS}`, COR.fraco, 'right');
  base -= 16;
  if (Llem.length) {
    const L = Llem, bh = 52 + L.length * 25;
    const by = base - bh;
    ctx.fillStyle = '#FFF1E8'; ctx.fillRect(P, by, larg, bh); ctx.fillStyle = COR.laranja; ctx.fillRect(P, by, 6, bh);
    txt('Um pedido sincero', P + 28, by + 34, `700 19px ${SANS}`, COR.lt);
    L.forEach((l, k) => txt(l, P + 28, by + 62 + k * 25, `400 18px ${SANS}`, COR.tinta));
    base = by - 18;
  }
  const fc = e.mercados.focus;
  if (fc) {
    const fh = 92 + fc.linhas.length * 38 + 14, fy0 = base - fh;
    ctx.fillStyle = COR.azul; ctx.fillRect(P, fy0, larg, fh);
    ctx.fillStyle = COR.laranja; ctx.fillRect(P, fy0, larg, 5);
    txt('Boletim Focus', P + 28, fy0 + 48, `600 32px ${SERIF}`, '#fff');
    txt(`Mediana das projeções do mercado · coleta até ${fc.data}`, W - P - 28, fy0 + 46, `400 15px ${SANS}`, 'rgba(255,255,255,.72)', 'right');
    const c4 = W - P - 28, c3 = c4 - 120, c2 = c3 - 150, c1 = c2 - 120;
    const cols = fc.anos.length > 1 ? [c1, c2, c3, c4] : [c3, c4], hy = fy0 + 82;
    fc.anos.forEach((a, i) => { txt(`${a} ant.`, cols[2 * i], hy, `700 15px ${SANS}`, 'rgba(255,255,255,.6)', 'right'); txt(a, cols[2 * i + 1], hy, `700 17px ${SANS}`, '#FFB089', 'right'); });
    fc.linhas.forEach((r, k) => {
      const yy = hy + 36 + k * 38;
      ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(P + 28, yy - 27, larg - 56, 1);
      txt(r.indicador, P + 28, yy, `700 22px ${SANS}`, '#fff');
      r.a.forEach(([an, at], i) => { txt(an, cols[2 * i], yy, `400 20px ${SANS}`, 'rgba(255,255,255,.62)', 'right'); txt(at, cols[2 * i + 1], yy, `700 24px ${SANS}`, '#fff', 'right'); });
    });
    base = fy0 - 22;
  }
  const gh = 210 + extraG, gy = base - gh, gw = (larg - 2 * 28) / 3;
  e.mercados.graficos.slice(0, 3).forEach((g, k) => graficoCanvas(ctx, g, P + k * (gw + 28), gy, gw, gh, txt, { tit: 24, sub: 14, lab: 14 }));
  base = gy - 22;
  // dados da semana + explicação do DI
  const dh = 98, dy = base - notaDI.length * 22 - 12 - dh;
  ctx.fillStyle = COR.linha; ctx.fillRect(P, dy, larg, 1); ctx.fillRect(P, dy + dh, larg, 1);
  const ds = e.dadosImg.slice(0, 6), cw = larg / Math.max(1, ds.length);
  ds.forEach((d, i) => {
    const x = P + i * cw + (i ? 14 : 0);
    if (i) { ctx.fillStyle = COR.linha; ctx.fillRect(P + i * cw, dy + 14, 1, dh - 28); }
    txt(d.nome, x, dy + 30, `400 16px ${SANS}`, COR.suave);
    txt(d.valor, x, dy + 62, `700 ${d.valor.length > 8 ? 22 : 25}px ${SANS}`, COR.azul);
    const sn = /p\.p\.|%/.test(d.variacao) ? sinal(d.variacao) : 'neu', cor = sn === 'pos' ? COR.alta : sn === 'neg' ? COR.baixa : COR.suave;
    let vx = x;
    if (sn !== 'neu') { ctx.fillStyle = cor; ctx.beginPath(); const ty = dy + 85; if (sn === 'pos') { ctx.moveTo(x, ty); ctx.lineTo(x + 11, ty); ctx.lineTo(x + 5.5, ty - 10); } else { ctx.moveTo(x, ty - 10); ctx.lineTo(x + 11, ty - 10); ctx.lineTo(x + 5.5, ty); } ctx.fill(); vx += 15; }
    ctx.font = `700 15px ${SANS}`;
    txt(cortar(ctx, [d.variacao], 1, cw - 22 - (vx - x))[0], vx, dy + 86, `700 15px ${SANS}`, cor);
  });
  notaDI.forEach((l, k) => txt(l, P, dy + dh + 26 + k * 22, `400 16px ${SANS}`, COR.fraco));
  // destaque + resumo da notícia, no espaço entre o cabeçalho e os dados
  const fundo = dy - 20;
  txt('Destaque da semana', P, topo, `700 19px ${SANS}`, COR.lt);
  let y = topo + 6;
  const disp = fundo - y;
  const maxM = Math.max(1, Math.min(3, Math.floor((disp - 30) / 46)));
  const M = linhas(e.manchete, `600 38px ${SERIF}`, larg, maxM);
  M.forEach(l => { y += 46; txt(l, P, y, `600 38px ${SERIF}`, COR.azul); });
  if (e.linhaFina) {
    const maxR = Math.max(0, Math.min(5, Math.floor((fundo - y - 14) / 29)));
    if (maxR) { y += 10; linhas(e.linhaFina, `400 21px ${SANS}`, larg, maxR).forEach(l => { y += 29; txt(l, P, y, `400 21px ${SANS}`, COR.suave); }); }
  }
}
let imgBlob = null, tImg;
async function gerarImagem() {
  if (!edicao) return null;
  try { await Promise.all([`600 50px ${SERIF}`, `700 36px ${SERIF}`, `italic 400 25px ${SERIF}`, `400 25px ${SANS}`, `700 25px ${SANS}`].map(f => document.fonts.load(f))); } catch (_) {}
  await carregarFoto();
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  desenhar(c.getContext('2d'), W, H, edicao);
  imgBlob = await new Promise(r => c.toBlob(r, 'image/png'));
  const img = q('#imgPrev'); if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
  img.dataset.url = URL.createObjectURL(imgBlob); img.src = img.dataset.url;
  return imgBlob;
}
const nomeImagem = () => `Panorama-Semanal-${semana.fim}.png`;
function atualizarSaidas() {
  atualizarTextos();
  clearTimeout(tImg);
  if (q('details[data-fold="pan-imagem"]').open) tImg = setTimeout(gerarImagem, 200);
}
const salvarImg = () => { store.set(LS_I, imgCfg); clearTimeout(tImg); tImg = setTimeout(gerarImagem, 250); };
q('#fLembrete').checked = !!imgCfg.lembrete; q('#fLembreteTxt').value = imgCfg.texto || '';
q('#fLembrete').addEventListener('change', e => { imgCfg.lembrete = e.target.checked; salvarImg(); });
q('#fLembreteTxt').addEventListener('input', e => { imgCfg.texto = e.target.value.slice(0, 330); salvarImg(); });
q('#btnLembretePadrao').addEventListener('click', () => { imgCfg.texto = LEMBRETE_PADRAO; q('#fLembreteTxt').value = LEMBRETE_PADRAO; salvarImg(); });
q('details[data-fold="pan-imagem"]').addEventListener('toggle', e => { if (e.target.open) gerarImagem(); });
q('#btnImgBaixar').addEventListener('click', async () => {
  const b = await gerarImagem(); if (!b) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nomeImagem();
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});
(() => {
  try {
    const f = new File([new Blob(['x'], { type: 'image/png' })], 'a.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) q('#btnImgShare').hidden = false;
  } catch (_) {}
})();
q('#btnImgShare').addEventListener('click', async () => {
  const b = await gerarImagem(); if (!b) return;
  try { await navigator.share({ files: [new File([b], nomeImagem(), { type: 'image/png' })], text: q('#txtWaPronto').value }); }
  catch (err) { if (err && err.name !== 'AbortError') toast('Não deu para compartilhar daqui: baixe a imagem e envie pelo WhatsApp'); }
});
modelosPainel();

/* ---------- início ---------- */
(async () => {
  const [s, b, mj] = await Promise.allSettled([carregarDados('semanal.json'), carregarDados('bcb.json'), carregarDados('mercado.json')]);
  if (mj.status === 'fulfilled' && mj.value) DI_AGORA = (mj.value.di || []).find(d => d.cod === 'DI1F31') || null;
  if (s.status === 'fulfilled' && s.value) SEM = Object.assign({ hist: {}, noticias: [] }, s.value);
  else toast('Cotações e notícias da semana indisponíveis no momento');
  if (b.status === 'fulfilled') BCB = b.value;
  montarPainel();
})();
})();
