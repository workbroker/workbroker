// Cartão de Natal (página temporária): troca o nome escrito no ingresso da arte e gera uma imagem por cliente.
// A arte fica só no navegador (rw_natal_arte); os nomes não são salvos. Medidas tiradas da arte de 1145 × 1374 px
// e usadas em proporção, para funcionar com a mesma arte em outro tamanho.
const $ = id => document.getElementById(id);
const W0 = 1145, H0 = 1374;
// campo "Para:" do ingresso (inclinado): borda de cima e de baixo como retas em x
const topo = x => 962 - 0.161 * (x - 280), base = x => 1080 - 0.18 * (x - 280);
const AREA = { x0: 358, x1: 668 };          // onde fica o nome (o "Para:" está à esquerda, em azul)
const NOME = { cx: 512, cy: 986, ang: Math.atan(-0.17), larg: 285, alt: 84, cor: '#F75A17' };
const PADRAO = { fonte: 'Dancing Script', esc: 100, dx: 0, dy: 0, rot: 0 };
const MSG_PADRAO = 'Oi, {nome}! 🎄 Preparei um presente especial para você neste Natal. Me responde aqui para eu te passar os detalhes!';

let arte = null;                      // HTMLImageElement
let cfg = Object.assign({}, PADRAO, store.get('rw_natal_cfg', {}));
const urls = [];

function salvarCfg() { store.set('rw_natal_cfg', cfg); }

/* ---------- arte ---------- */
async function usarArte(src, salvar) {
  const im = new Image(); im.src = src;
  try { await im.decode(); } catch { toast('Não consegui abrir essa imagem'); return; }
  arte = im;
  if (salvar) {
    try { localStorage.setItem('rw_natal_arte', src); }
    catch { toast('A imagem é grande demais para guardar; vai funcionar só até fechar a página'); }
  }
  const prop = Math.abs(im.width / im.height - W0 / H0) < 0.02;
  $('modeloInfo').innerHTML = `<img class="modelo-prev" src="${src}" alt="Arte escolhida"><p class="note">${prop ? '✅ Arte pronta.' : '⚠️ Essa arte tem outro formato: confira a posição do nome e use "Ajustar letra e posição".'} <button type="button" class="linkbtn" id="btnTrocar">Trocar arte</button></p>`;
  $('btnTrocar').onclick = () => $('arq').click();
  $('drop').hidden = true;
  gerar();
}
function lerArquivo(f) {
  if (!f || !/^image\//.test(f.type)) return;
  const r = new FileReader();
  r.onload = async () => {
    // guarda em JPEG para caber no navegador (a arte vem em PNG de alguns MB)
    const im = new Image(); im.src = r.result; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    c.getContext('2d').drawImage(im, 0, 0);
    usarArte(c.toDataURL('image/jpeg', 0.92), true);
  };
  r.readAsDataURL(f);
}
$('drop').onclick = () => $('arq').click();
$('arq').onchange = e => { lerArquivo(e.target.files[0]); e.target.value = ''; };
['dragover', 'dragenter'].forEach(ev => $('drop').addEventListener(ev, e => { e.preventDefault(); $('drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => $('drop').addEventListener(ev, e => { e.preventDefault(); $('drop').classList.remove('over'); }));
$('drop').addEventListener('drop', e => lerArquivo(e.dataTransfer.files[0]));

/* ---------- apagar o nome antigo e escrever o novo ---------- */
function apagarNome(ctx, W, H) {
  const sx = W / W0, sy = H / H0;
  const bx0 = Math.floor(AREA.x0 * sx), bx1 = Math.ceil(AREA.x1 * sx);
  const by0 = Math.floor(topo(AREA.x1) * sy), by1 = Math.ceil(base(AREA.x0) * sy);
  const w = bx1 - bx0, h = by1 - by0, img = ctx.getImageData(bx0, by0, w, h), d = img.data;
  const dentro = new Uint8Array(w * h), tinta = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (bx0 + i) / sx, y = (by0 + j) / sy;
    if (x < AREA.x0 || x > AREA.x1 || y < topo(x) + 5 || y > base(x) - 5) continue;
    const k = j * w + i; dentro[k] = 1;
    if (d[k * 4 + 1] < 208) tinta[k] = 1;      // a letra laranja (e a borda dela) tem pouco verde; o creme tem ~215
  }
  // engrossa a máscara para pegar a borda suavizada das letras
  const raio = Math.max(2, Math.round(2 * sx)), m = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!tinta[j * w + i]) continue;
    for (let b = -raio; b <= raio; b++) for (let a = -raio; a <= raio; a++) {
      const ii = i + a, jj = j + b;
      if (ii >= 0 && jj >= 0 && ii < w && jj < h && dentro[jj * w + ii]) m[jj * w + ii] = 1;
    }
  }
  // fundo creme: plano (a + b·x + c·y) ajustado aos pixels sem letra, para manter o degradê do papel
  const S = [0, 0, 0, 0, 0, 0], T = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i; if (!dentro[k] || m[k]) continue;
    const x = i / w, y = j / h;
    S[0]++; S[1] += x; S[2] += y; S[3] += x * x; S[4] += x * y; S[5] += y * y;
    for (let c = 0; c < 3; c++) { const v = d[k * 4 + c]; T[c][0] += v; T[c][1] += v * x; T[c][2] += v * y; }
  }
  const A = [[S[0], S[1], S[2]], [S[1], S[3], S[4]], [S[2], S[4], S[5]]];
  const coef = T.map(t => resolver3(A, t));
  // segunda passada: o contorno claro das letras ainda destoa do papel; entra na máscara o que fugir mais de 6 no verde
  const extra = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i; if (!dentro[k] || m[k]) continue;
    const g = coef[1][0] + coef[1][1] * i / w + coef[1][2] * j / h;
    if (g - d[k * 4 + 1] > 6) extra.push([i, j]);
  }
  extra.forEach(([i, j]) => { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < w && jj < h && dentro[jj * w + ii]) m[jj * w + ii] = 1; } });
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i; if (!m[k]) continue;
    const x = i / w, y = j / h, ruido = (Math.random() - 0.5) * 2;
    for (let c = 0; c < 3; c++) d[k * 4 + c] = Math.max(0, Math.min(255, coef[c][0] + coef[c][1] * x + coef[c][2] * y + ruido));
  }
  ctx.putImageData(img, bx0, by0);
}
function resolver3(A, b) {   // eliminação de Gauss 3×3
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}
function escreverNome(ctx, W, nome) {
  const s = W / W0, esc = cfg.esc / 100;
  ctx.save();
  ctx.translate((NOME.cx + cfg.dx) * s, (NOME.cy + cfg.dy) * s);
  ctx.rotate(NOME.ang + cfg.rot * Math.PI / 180);
  let px = NOME.alt * esc * s;
  const peso = cfg.fonte === 'Dancing Script' ? '700 ' : '';
  ctx.font = `${peso}${px}px '${cfg.fonte}', cursive`;
  const max = NOME.larg * esc * s;
  const lw = ctx.measureText(nome).width;
  if (lw > max) { px *= max / lw; ctx.font = `${peso}${px}px '${cfg.fonte}', cursive`; }
  ctx.fillStyle = NOME.cor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(nome, 0, 0);
  ctx.restore();
}
function cartao(nome) {
  const c = document.createElement('canvas'); c.width = arte.width; c.height = arte.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(arte, 0, 0);
  apagarNome(ctx, c.width, c.height);
  escreverNome(ctx, c.width, nome);
  return c;
}

/* ---------- lista de cartões ---------- */
const nomes = () => [...new Set($('nomes').value.split('\n').map(n => n.trim().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, 60);
const arquivo = n => `Natal-${n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-')}.png`;
const textoMsg = n => ($('msg').value || MSG_PADRAO).replace(/\{nome\}/g, n);
let tGerar;
async function gerar() {
  urls.splice(0).forEach(u => URL.revokeObjectURL(u));
  const L = nomes();
  $('btnTodos').hidden = !(arte && L.length > 1);
  if (!arte || !L.length) { $('cards').innerHTML = `<p class="note">${arte ? 'Digite pelo menos um nome.' : 'Escolha a arte e digite pelo menos um nome.'}</p>`; return; }
  try { await document.fonts.load(`700 60px '${cfg.fonte}'`); } catch {}
  $('cards').innerHTML = '';
  for (const n of L) {
    const blob = await new Promise(r => cartao(n).toBlob(r, 'image/png'));
    const u = URL.createObjectURL(blob); urls.push(u);
    const div = document.createElement('div'); div.className = 'cart';
    div.innerHTML = `<img src="${u}" alt="Cartão para ${esc(n)}"><b>${esc(n)}</b>
      <div class="row"><a class="btn sm" href="${u}" download="${esc(arquivo(n))}">⬇️ Baixar</a>
      <button type="button" class="sm secondary" data-share>📤 Enviar</button>
      <button type="button" class="sm ghost" data-copiar>📋 Mensagem</button></div>`;
    div.querySelector('[data-share]').onclick = async () => {
      const f = new File([blob], arquivo(n), { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        try { await navigator.share({ files: [f], text: textoMsg(n) }); } catch {}
      } else { copyText(textoMsg(n)); window.open('https://wa.me/?text=' + encodeURIComponent(textoMsg(n)), '_blank', 'noopener'); toast('Baixe a imagem e anexe no WhatsApp'); }
    };
    div.querySelector('[data-copiar]').onclick = () => copyText(textoMsg(n));
    $('cards').appendChild(div);
  }
}
$('nomes').addEventListener('input', () => { clearTimeout(tGerar); tGerar = setTimeout(gerar, 500); });
$('btnTodos').onclick = async () => {
  for (const a of document.querySelectorAll('#cards a[download]')) { a.click(); await new Promise(r => setTimeout(r, 400)); }
};

/* ---------- ajustes ---------- */
function mostrarCfg() {
  $('fonte').value = cfg.fonte; $('esc').value = cfg.esc; $('dx').value = cfg.dx; $('dy').value = cfg.dy; $('rot').value = cfg.rot;
  $('vEsc').textContent = cfg.esc + '%'; $('vDx').textContent = cfg.dx; $('vDy').textContent = cfg.dy; $('vRot').textContent = cfg.rot + '°';
}
['fonte', 'esc', 'dx', 'dy', 'rot'].forEach(id => $(id).addEventListener('input', e => {
  cfg[id] = id === 'fonte' ? e.target.value : +e.target.value; salvarCfg(); mostrarCfg();
  clearTimeout(tGerar); tGerar = setTimeout(gerar, 250);
}));
$('btnPadrao').onclick = () => { cfg = Object.assign({}, PADRAO); salvarCfg(); mostrarCfg(); gerar(); };
$('msg').value = store.get('rw_natal_msg', '') || MSG_PADRAO;
$('msg').addEventListener('input', e => store.set('rw_natal_msg', e.target.value));

mostrarCfg();
const salva = (() => { try { return localStorage.getItem('rw_natal_arte'); } catch { return null; } })();
if (salva && /^data:image\/(jpeg|png|webp);base64,/.test(salva)) usarArte(salva, false);
