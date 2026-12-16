// Troca de ativos: vender o ativo de saída com deságio e comprar um ativo novo (que pode entrar com ágio na carteira).
// Compara, em 12 meses, manter o ativo de saída × fazer a troca. Valores brutos (antes de IR). Nada é enviado a servidor.
const $ = id => document.getElementById(id);
const CAMPOS = ['s_nome', 's_valor', 's_desagio', 's_rendeu', 's_futuro', 'n_nome', 'n_taxa', 'n_idx', 'n_agio', 'p_cdi', 'p_ipca'];
const n = id => parseNum($(id).value);
const num2 = (v, d = 2) => Number.isFinite(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const pp = v => (v >= 0 ? '+' : '−') + num2(Math.abs(v) * 100) + '%';
const sbrl = v => (v >= 0 ? '+' : '−') + brl(Math.abs(v));
const ROT_IDX = { pctcdi: t => `${t}% do CDI`, cdimais: t => `CDI + ${t}% ao ano`, pre: t => `${t}% ao ano (prefixado)`, ipcamais: t => `IPCA + ${t}% ao ano` };
let ULT = null;

function salvar() { store.set('rw_troca_agio', Object.fromEntries(CAMPOS.map(k => [k, $(k).value]))); }

function mesesTxt(m) {
  if (!Number.isFinite(m)) return '';
  if (m < 1) return 'menos de 1 mês';
  const r = Math.round(m);
  return r >= 24 ? `${num2(m / 12, 1)} anos` : `${r} ${r === 1 ? 'mês' : 'meses'}`;
}

function calcular() {
  salvar();
  const V = n('s_valor'), d = (n('s_desagio') || 0) / 100, x = n('s_rendeu') / 100;
  const xf = Number.isFinite(n('s_futuro')) ? n('s_futuro') / 100 : x;
  const cdi = n('p_cdi'), ipca = n('p_ipca'), taxa = n('n_taxa'), idx = $('n_idx').value, a = (n('n_agio') || 0) / 100;
  $('premPrev').textContent = `CDI ${num2(cdi)}% · IPCA ${num2(ipca)}% ao ano`;
  const out = $('out');
  ULT = null;
  if (!(V > 0) || !Number.isFinite(x) || !Number.isFinite(taxa) || d >= 1 || d < 0) { out.innerHTML = '<p class="note">Preencha o valor na carteira, o deságio, quanto o ativo de saída rendeu no ano e a taxa do ativo novo.</p>'; return; }
  const y = taxaEfetiva(idx, taxa, cdi, ipca);
  if (!Number.isFinite(y)) { out.innerHTML = '<p class="note">Confira as premissas (CDI e IPCA).</p>'; return; }
  const nomeS = $('s_nome').value.trim() || 'Ativo de saída', nomeN = $('n_nome').value.trim() || 'Ativo novo';

  // venda do ativo de saída
  const recebido = V * (1 - d), perdaDes = V - recebido;
  const rendeuLiqDes = (1 + x) * (1 - d) - 1;                 // o que ele rendeu no ano, já tirando o deságio da venda
  const valorHa1Ano = V / (1 + x), ganhoAno = recebido - valorHa1Ano;
  // compra do ativo novo
  const agioRS = recebido * a, naCarteira = recebido + agioRS;
  // 12 meses
  const manter = V * (1 + xf);
  const trocaSemAgio = recebido * (1 + y), trocaComAgio = naCarteira * (1 + y);
  const lucroSem = trocaSemAgio - manter, lucroCom = trocaComAgio - manter;
  const ganhoSemHoje = trocaSemAgio - V, ganhoComHoje = trocaComAgio - V;
  // em quanto tempo a taxa maior recupera o deságio: recebido·(1+a)·(1+y)^t = V·(1+xf)^t
  const be = base => y > xf ? Math.log(V / base) / Math.log((1 + y) / (1 + xf)) * 12 : (base >= V ? 0 : Infinity);
  const beSem = be(recebido), beCom = be(naCarteira);
  ULT = { V, d, x, xf, y, a, idx, taxa, nomeS, nomeN, recebido, perdaDes, rendeuLiqDes, agioRS, naCarteira, manter, trocaSemAgio, trocaComAgio, lucroSem, lucroCom, ganhoComHoje, ganhoSemHoje, beSem, beCom };

  const vale = lucroCom > 0, valeSem = lucroSem > 0;
  const veredito = vale
    ? `<div class="verdict good">A troca compensa: em 1 ano o cliente fica <b>${brl(lucroCom)}</b> à frente de manter ${esc(nomeS)}${a ? ` (contando o ágio de ${brl(agioRS)})` : ''}.${a && !valeSem ? ' <small>Sem o ágio, a troca ainda não compensaria em 1 ano.</small>' : a ? ` <small>Sem contar o ágio: ${brl(lucroSem)} à frente.</small>` : ''}</div>`
    : `<div class="verdict bad">Em 1 ano a troca ainda não compensa: o cliente ficaria <b>${brl(-lucroCom)}</b> atrás de manter ${esc(nomeS)}.${Number.isFinite(beCom) && beCom > 12 ? ` <small>O deságio só seria recuperado em ${mesesTxt(beCom)}.</small>` : y <= xf ? ' <small>O ativo novo não rende mais que o atual, então o deságio não se recupera.</small>' : ''}</div>`;
  const max = Math.max(manter, trocaSemAgio, trocaComAgio), min = Math.min(V, manter, trocaSemAgio, trocaComAgio) * 0.98;
  const barra = (nm, sub, v, cor) => `<div class="cp-bar"><div class="nm">${nm}<small>${sub}</small></div><div class="tr"><div class="fl" style="width:${Math.max((v - min) / ((max - min) || 1) * 100, 1).toFixed(1)}%;background:${cor}"></div></div><div class="vl">${brl(v)}<small>${sbrl(v - V)} sobre hoje</small></div></div>`;
  out.innerHTML = `${veredito}
    <div class="kpis">
      <div class="kpi bad"><span>Deságio na venda</span><b>−${brl(perdaDes)}</b><small>${num2(d * 100)}% · recebe ${brl(recebido)}</small></div>
      <div class="kpi"><span>${esc(nomeS)} rendeu no ano</span><b>${pp(x)}</b><small>tirando o deságio: <b style="display:inline;font-size:inherit;color:${rendeuLiqDes >= 0 ? 'var(--good)' : 'var(--bad)'}">${pp(rendeuLiqDes)}</b> (${sbrl(ganhoAno)})</small></div>
      <div class="kpi ${a > 0 ? 'good' : ''}"><span>Ágio na carteira do cliente</span><b>${a ? '+' + brl(agioRS) : '—'}</b><small>${a ? `${num2(a * 100)}% · posição de ${brl(naCarteira)}` : 'sem ágio informado'}</small></div>
      <div class="kpi ${lucroCom >= 0 ? 'good' : 'bad'}"><span>Lucro da operação em 1 ano</span><b>${sbrl(lucroCom)}</b><small>${a ? `sem o ágio: ${sbrl(lucroSem)}` : 'em relação a manter o ativo'}</small></div>
    </div>
    ${barra(`Manter ${esc(nomeS)}`, `${num2(xf * 100)}% em 12 meses`, manter, '#9c96b5')}
    ${a ? barra(`Trocar, sem contar o ágio`, `${esc(ROT_IDX[idx](String($('n_taxa').value).trim()))} · ${num2(y * 100)}% ao ano`, trocaSemAgio, '#ffb089') : ''}
    ${barra(a ? 'Trocar, com o ágio' : `Trocar por ${esc(nomeN)}`, a ? `${esc(nomeN)} · ágio de ${num2(a * 100)}%` : `${esc(ROT_IDX[idx](String($('n_taxa').value).trim()))} · ${num2(y * 100)}% ao ano`, trocaComAgio, '#ff5a00')}
    <div style="margin-top:14px">
      <div class="passo"><span>Valor de ${esc(nomeS)} na carteira hoje</span><b>${brl(V)}</b></div>
      <div class="passo"><span>Deságio de ${num2(d * 100)}% na venda</span><b class="bad">−${brl(perdaDes)}</b></div>
      <div class="passo"><span>Valor recebido e aplicado em ${esc(nomeN)}</span><b>${brl(recebido)}</b></div>
      ${a ? `<div class="passo"><span>Ágio de ${num2(a * 100)}% na carteira do cliente</span><b class="good">+${brl(agioRS)}</b></div>
      <div class="passo"><span>Posição de ${esc(nomeN)} logo após a compra</span><b>${brl(naCarteira)}</b></div>` : ''}
      <div class="passo"><span>Rendimento de ${esc(nomeN)} em 12 meses (${num2(y * 100)}% ao ano)</span><b class="good">+${brl(trocaComAgio - naCarteira)}</b></div>
      <div class="passo"><span><b>Valor em 1 ano com a troca</b></span><b>${brl(trocaComAgio)}</b></div>
      <div class="passo"><span>Valor em 1 ano mantende ${esc(nomeS)} (${num2(xf * 100)}%)</span><b>${brl(manter)}</b></div>
      <div class="passo"><span><b>Lucro da operação em 1 ano</b> (troca − manter)</span><b class="${lucroCom >= 0 ? 'good' : 'bad'}">${sbrl(lucroCom)}</b></div>
      <div class="passo"><span>Ganho total em 1 ano sobre o valor de hoje</span><b>${sbrl(ganhoComHoje)} (${pp(ganhoComHoje / V)})</b></div>
      <div class="passo"><span>Tempo para a taxa maior recuperar o deságio${a ? ' (contando o ágio / sem o ágio)' : ''}</span><b>${a ? `${beCom <= 0 ? 'imediato' : mesesTxt(beCom) || 'não recupera'} / ${beSem <= 0 ? 'imediato' : mesesTxt(beSem) || 'não recupera'}` : (beSem <= 0 ? 'imediato' : mesesTxt(beSem) || 'não recupera')}</b></div>
    </div>
    <p class="note">Valores brutos, antes do imposto de renda, em 12 meses. "Rendeu no ano tirando o deságio" = (1 + rentabilidade dos últimos 12 meses) × (1 − deságio) − 1. O ágio é o quanto o ativo novo aparece acima do valor aplicado na carteira (marcação a mercado) e pode variar até o vencimento; por isso o resultado aparece também sem ele. Deságio e ágio dependem do preço de mercado no dia da operação. ${ULT.idx === 'pctcdi' || ULT.idx === 'cdimais' ? `CDI de ${num2(cdi)}% ao ano` : ULT.idx === 'ipcamais' ? `IPCA de ${num2(ipca)}% ao ano` : 'Taxa prefixada'} constante no período. Na venda, o IR do ativo de saída é calculado sobre o valor recebido. ${AVISO_SIMULACAO}</p>`;
}

function mensagem() {
  const u = ULT;
  if (!u) return '';
  return [
    `Olá! Fiz a conta da troca que conversamos 📊`, '',
    `*Hoje:* ${u.nomeS}, ${brl(u.V)} na carteira, que rendeu ${num2(u.x * 100)}% nos últimos 12 meses.`,
    `*Venda:* com deságio de ${num2(u.d * 100)}% (${brl(u.perdaDes)}), você recebe ${brl(u.recebido)}. Mesmo tirando o deságio, o ativo rendeu ${num2(u.rendeuLiqDes * 100)}% no ano.`,
    `*Compra:* ${u.nomeN}, que paga ${ROT_IDX[u.idx](String($('n_taxa').value).trim())}${u.a ? `, e já entra com ágio de ${num2(u.a * 100)}% (${brl(u.agioRS)}) na sua carteira` : ''}.`, '',
    `*Em 1 ano:*`,
    `• Mantendo: ${brl(u.manter)}`,
    `• Com a troca: ${brl(u.trocaComAgio)}`,
    u.lucroCom >= 0 ? `• Lucro da operação: ${brl(u.lucroCom)} a mais${u.a ? ` (${brl(u.lucroSem)} sem contar o ágio)` : ''}` : `• A troca ficaria ${brl(-u.lucroCom)} atrás em 1 ano`,
    Number.isFinite(u.beSem) && u.beSem > 0 ? `• A taxa maior recupera o deságio em ${mesesTxt(u.beSem)}` : '', '',
    `Valores brutos, antes do IR. ${AVISO_SIMULACAO}`,
  ].filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
}

CAMPOS.forEach(k => { $(k).addEventListener('input', calcular); $(k).addEventListener('change', calcular); });
ligarMensagem('msg', mensagem);

(async function init() {
  const s = store.get('rw_troca_agio', null);
  if (s) CAMPOS.forEach(k => { if (s[k] !== undefined) $(k).value = s[k]; });
  try {
    const dd = await carregarDados('macro.json');
    const get = id => dd.itens.find(i => i.id === id)?.valor;
    if (!$('p_cdi').value && get('cdi')) $('p_cdi').value = NUM2.format(get('cdi'));
    if (!$('p_ipca').value && get('ipca_12m')) $('p_ipca').value = NUM2.format(get('ipca_12m'));
    $('premNota').textContent = 'CDI e IPCA (12 meses) do Banco Central. Ajuste para usar outra projeção.';
  } catch {}
  if (!$('p_cdi').value) $('p_cdi').value = '13,65';
  if (!$('p_ipca').value) $('p_ipca').value = '4,50';
  calcular();
})();
