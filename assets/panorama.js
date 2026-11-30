// Panorama semanal: PDF de resumo da semana para o assessor mandar aos clientes.
// Números: semanal.json (cotações diárias e notícias da semana) e bcb.json (Focus e Selic), gerados pelo GitHub Actions.
// Nada é enviado a servidor: nome, foto, escolhas e projeções ficam só no localStorage deste navegador.
(() => {
'use strict';
const q = s => document.querySelector(s);
const LS_A = 'rw_pan_assessor', LS_P = 'rw_pan_proj', LS_S = 'rw_pan_semana';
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
let SEM = { hist: {}, noticias: [] }, BCB = null;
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

function projPadrao() {
  const hoje = new Date(), a = hoje.getMonth() >= 9 ? hoje.getFullYear() + 1 : hoje.getFullYear();
  return { titulo: 'Projeções do research', fonte: '', itens: [`IPCA ${a}`, `Selic no fim de ${a}`, `PIB ${a}`, `Dólar no fim de ${a}`, `Ibovespa no fim de ${a}`].map(nome => ({ nome, valor: '', nota: '' })) };
}
let proj = store.get(LS_P, null) || projPadrao();
while (proj.itens.length < 5) proj.itens.push({ nome: '', valor: '', nota: '' });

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
function mercados() {
  const { ini, fim } = semana, H = SEM.hist || {};
  const m = { ibov: janela(H.ibov, ini, fim), dolar: janela(H.dolar, ini, fim), spx: janela(H.spx, ini, fim), nasdaq: janela(H.nasdaq, ini, fim), brent: janela(H.brent, ini, fim) };
  m.selic = selicInfo(ini, fim);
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
  const linhas = L.filter(Boolean); if (selic) linhas.push(selic);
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
  const projItens = proj.itens.filter(i => String(i.valor || '').trim());
  return {
    numero: semanaISO(new Date(ini + 'T12:00')), ano: ini.slice(0, 4),
    periodo: periodoLongo(ini, fim), periodoCurto: periodoCurto(ini, fim),
    manchete: dest ? dest.titulo : 'Escolha a notícia destaque no painel',
    linhaFina: dest ? (dest.resumo || '') : '',
    resumo: resumoTxt.split('\n').map(s => s.trim()).filter(Boolean),
    numeroSemana: { valor: escolha.numV != null && escolha.numV !== '' ? escolha.numV : num.valor, texto: escolha.numT != null && escolha.numT !== '' ? escolha.numT : num.texto },
    destaques,
    destaquesNota: M.ibov ? `Fechamento de ${ddmm(fimDados)}. Variação sobre o último pregão da semana anterior${refDados ? ` (${ddmm(refDados)})` : ''}.` : '',
    mercados: {
      referencia: `Fechamento de ${ddmmaa(fimDados)}. “Semana”: variação sobre o último pregão da semana anterior; “dia”: sobre o pregão anterior.`,
      referenciaCurta: `Dados de ${ddmm(fimDados)}`,
      linhas, graficos, focus,
      projecoes: projItens.length ? { titulo: (proj.titulo || '').trim() || 'Projeções do research', itens: projItens, fonte: (proj.fonte || '').trim() } : null,
    },
    brasil, bolsa, mundo, empresas,
    fontes: 'Banco Central do Brasil (Boletim Focus e Selic), Yahoo Finance (cotações) e InfoMoney (notícias e resumos publicados pelo veículo)' + ((proj.fonte || '').trim() && projItens.length ? `; projeções: ${proj.fonte.trim()}` : '') + '.',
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
  const casasT = passo >= 1 ? Math.min(g.casas || 0, passo % 1 ? 1 : 0) : Math.min(2, Math.max(1, -Math.floor(Math.log10(passo))));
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
      <table class="tab"><thead><tr><th>Ativo</th><th>Fechamento</th><th>Dia</th><th>Semana</th></tr></thead><tbody>${linhas || '<tr><td colspan="4">Cotações indisponíveis no momento.</td></tr>'}</tbody></table></div>
    ${focus}</div>`), titulo: 'Mercados' });
  L.push({ el: elem(`<div class="graf-grid">${m.graficos.map(grafico).join('')}</div>`), titulo: 'Gráficos' });
  const pj = m.projecoes;
  if (pj) L.push({ el: elem(`<div class="proj">${ed('h3', 'bloco-tit', pj.titulo)}
    <div class="proj-grid" style="grid-template-columns:repeat(${Math.min(5, pj.itens.length)},1fr)">${pj.itens.slice(0, 5).map(i => `<div class="proj-it">${ed('span', '', i.nome)}${ed('b', 'num', i.valor)}${i.nota ? ed('small', '', i.nota) : ''}</div>`).join('')}</div>
    ${pj.fonte ? ed('p', 'proj-fonte', 'Fonte: ' + pj.fonte.replace(/^fonte:\s*/i, '') + '. Projeções sujeitas a revisão.') : ''}</div>`), titulo: 'Projeções' });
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
    'Notícias resumidas a partir das matérias dos veículos citados, com link para a íntegra. Projeções e opiniões de terceiros refletem a visão de suas fontes na data de publicação. ' +
    'Rentabilidade passada não é garantia de rentabilidade futura. Todo investimento envolve riscos: avalie a adequação ao seu perfil antes de investir.');
  q('#prevAssessor').textContent = a.nome.trim() ? `${a.nome.trim()}${fotoValida(a.foto) ? ' · com foto' : ' · sem foto'}` : 'Foto, nome e escritório';
  if (edicao) document.title = `Panorama Semanal - ${edicao.periodoCurto} - ${nome}`;
}
function atualizar(campo, valor, repaginar) {
  assessor[campo] = valor; store.set(LS_A, assessor); aplicarAssessor();
  if (repaginar) { clearTimeout(tRepag); tRepag = setTimeout(paginar, 300); }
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
const rotuloData = n => { const d = new Date(n.data); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} · ${n.categoria}`; };
function listaDestaque() {
  const b = semAc(q('#fBusca').value.trim());
  let L = noticias.filter(n => (catFiltro === 'Todas' || n.categoria === catFiltro) && (!b || semAc(n.titulo + ' ' + (n.resumo || '')).includes(b)));
  const atual = porLink(escolha.destaque);
  L = L.slice(0, 80);
  if (atual && !L.includes(atual)) L.unshift(atual);
  q('#listaDestaque').innerHTML = L.length ? L.map(n => `<label><input type="radio" name="destaque" value="${esc(n.link)}" ${n.link === escolha.destaque ? 'checked' : ''}>
    <span>${esc(n.titulo)}<small>${rotuloData(n)}${n.resumo ? '' : ' · sem resumo'}</small></span></label>`).join('')
    : '<div class="vazio">Nenhuma notícia com esse filtro.</div>';
  q('#prevDestaque').textContent = atual ? atual.titulo : 'Escolha a manchete da capa';
}
function slotsPainel() {
  q('#slots').innerHTML = SLOTS.map(s => {
    const C = candidatos(s).slice(0, 60), atual = porLink(escolha.slots[s.k]);
    if (atual && !C.includes(atual)) C.unshift(atual);
    return `<div class="slot"><div class="slot-t">${esc(s.t)}</div>
      <select data-slot="${s.k}" aria-label="${esc(s.t)}"><option value="">— não usar —</option>${C.map(n => `<option value="${esc(n.link)}" ${n.link === escolha.slots[s.k] ? 'selected' : ''}>${esc(rotuloData(n).slice(0, 5))} · ${esc(n.titulo.slice(0, 110))}</option>`).join('')}</select>
      ${s.emp ? '' : `<input data-com="${s.k}" maxlength="300" placeholder="Para o investidor (opcional): seu comentário" value="${esc(escolha.coment[s.k] || '')}">`}</div>`;
  }).join('');
}
function projPainel() {
  q('#projs').innerHTML = proj.itens.map((i, n) => `<div class="proj-lin">
    <input data-p="${n}" data-c="nome" maxlength="34" placeholder="Indicador" value="${esc(i.nome)}" aria-label="Indicador ${n + 1}">
    <input data-p="${n}" data-c="valor" maxlength="14" placeholder="Valor" value="${esc(i.valor)}" aria-label="Valor ${n + 1}">
    <input data-p="${n}" data-c="nota" maxlength="60" placeholder="Observação (opcional)" value="${esc(i.nota)}" aria-label="Observação ${n + 1}"></div>`).join('');
  q('#fProjTit').value = proj.titulo || ''; q('#fProjFonte').value = proj.fonte || '';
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
    : `${noticias.length} notícias da semana no InfoMoney, ${comResumo} com resumo. As primeiras são as dos assuntos mais repetidos na semana.`;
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
  preencherAssessor(); projPainel();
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
q('#projs').addEventListener('input', e => {
  const n = e.target.dataset.p; if (n == null) return;
  proj.itens[+n][e.target.dataset.c] = e.target.value; store.set(LS_P, proj); remontar(400);
});
q('#fProjTit').addEventListener('input', e => { proj.titulo = e.target.value; store.set(LS_P, proj); remontar(400); });
q('#fProjFonte').addEventListener('input', e => { proj.fonte = e.target.value; store.set(LS_P, proj); remontar(400); });
q('#btnPdf').addEventListener('click', async () => {
  if (!assessor.nome.trim()) { toast('Preencha o seu nome no passo 1'); q('#fNome').focus(); return; }
  clearTimeout(tMontar); clearTimeout(tRepag);
  paginar();
  window.print();
});
ligarMensagem('btnMsg', () => {
  if (!edicao) return '';
  const d = edicao.destaques, linha = n => { const x = d.find(i => i.nome === n); return x ? `• ${n}: ${x.variacao} (${x.valor})` : ''; };
  const sel = d.find(i => i.nome === 'Selic');
  return [`Olá! Segue o *Panorama Semanal* com o resumo da semana de ${edicao.periodoCurto} 📊`, '',
    linha('Ibovespa'), linha('Dólar'), linha('S&P 500'), sel ? `• Selic: ${sel.valor} ao ano` : '', '',
    `*Destaque da semana:* ${edicao.manchete}`, '',
    'No PDF estão também o Boletim Focus, os gráficos, as projeções e as principais notícias do Brasil, da bolsa, do mundo e das empresas. Qualquer dúvida, fico à disposição!', '',
    '_Material informativo; não é recomendação de investimento._'].filter((l, i, a) => l || (a[i - 1] && a[i - 1] !== '')).join('\n').replace(/\n{3,}/g, '\n\n');
}, 'Mensagem para acompanhar o PDF');
window.addEventListener('beforeprint', () => { const pan = q('#pan'); pan.style.transform = ''; });
window.addEventListener('afterprint', escalar);

/* ---------- início ---------- */
(async () => {
  const [s, b] = await Promise.allSettled([carregarDados('semanal.json'), carregarDados('bcb.json')]);
  if (s.status === 'fulfilled' && s.value) SEM = Object.assign({ hist: {}, noticias: [] }, s.value);
  else toast('Cotações e notícias da semana indisponíveis no momento');
  if (b.status === 'fulfilled') BCB = b.value;
  montarPainel();
})();
})();
