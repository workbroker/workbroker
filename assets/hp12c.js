// Simulador de calculadora financeira RPN no estilo da HP 12C.
// Pilha X, Y, Z, T; registradores financeiros n, i, PV, PMT, FV; fluxo de caixa (CF0, CFj, Nj), NPV, IRR;
// memórias 0–9; datas (D.MY / M.DY, ΔDYS, DATE); prefixos f e g.
(() => {
  const el = id => document.getElementById(id);
  const S = { x: 0, y: 0, z: 0, t: 0, lastx: 0, entrada: null, liftOk: true, pref: null, sto: null, rcl: null,
    fin: { n: 0, i: 0, PV: 0, PMT: 0, FV: 0 }, beg: false, casas: 2, dmy: true, mem: Array(10).fill(0),
    cf: [0], nj: [1], ultFin: false, erro: null, virgula: true };
  const salvo = store.get('rw_hp12c', null);
  if (salvo) Object.assign(S, salvo, { entrada: null, pref: null, sto: null, rcl: null, erro: null, ultFin: false });
  const guardar = () => { const { entrada, pref, sto, rcl, erro, ultFin, ...r } = S; store.set('rw_hp12c', r); };

  // ---------- pilha ----------
  const lift = () => { S.t = S.z; S.z = S.y; S.y = S.x; };
  const drop = () => { S.y = S.z; S.z = S.t; };
  const fimEntrada = () => { if (S.entrada !== null) { S.x = parseFloat(S.entrada.replace('e', 'e')) || 0; S.entrada = null; } };
  const resultado = v => { if (!Number.isFinite(v)) return erro(0); S.x = v; S.liftOk = true; };
  const erro = c => { S.erro = c; S.liftOk = true; return false; };
  const bin = f => { fimEntrada(); S.lastx = S.x; const r = f(S.y, S.x); drop(); resultado(r); };
  const uni = f => { fimEntrada(); S.lastx = S.x; resultado(f(S.x)); };

  function digito(d) {
    if (S.entrada === null) { if (S.liftOk) lift(); S.entrada = ''; }
    if (d === '.') { if (S.entrada.includes('.') || S.entrada.includes('e')) return; S.entrada = (S.entrada || '0') + '.'; }
    else if (S.entrada.replace(/[^0-9]/g, '').length < 10 || S.entrada.includes('e')) S.entrada += d;
    S.x = parseFloat(S.entrada) || 0;
  }

  // ---------- finanças ----------
  function fvDe(nn, i, pv, pmt, beg) {
    if (i === 0) return -(pv + pmt * nn);
    const q = Math.pow(1 + i, nn);
    return -(pv * q + pmt * (1 + i * beg) * (q - 1) / i);
  }
  function calcFin(k) {
    const F = S.fin, i = F.i / 100, b = S.beg ? 1 : 0;
    let v;
    if (k === 'FV') v = fvDe(F.n, i, F.PV, F.PMT, b);
    else if (k === 'PV') { const q = Math.pow(1 + i, F.n); v = i === 0 ? -(F.FV + F.PMT * F.n) : -(F.FV + F.PMT * (1 + i * b) * (q - 1) / i) / q; }
    else if (k === 'PMT') { const q = Math.pow(1 + i, F.n); v = i === 0 ? -(F.FV + F.PV) / F.n : -(F.FV + F.PV * q) * i / ((1 + i * b) * (q - 1)); }
    else if (k === 'n') {
      if (i === 0) v = -(F.FV + F.PV) / F.PMT;
      else { const a = F.PMT * (1 + i * b) / i; const x = (a - F.FV) / (a + F.PV); v = x > 0 ? Math.ceil(Math.log(x) / Math.log(1 + i) - 1e-9) : NaN; }
    } else if (k === 'i') {
      const f = r => F.PV * Math.pow(1 + r, F.n) + F.PMT * (1 + r * b) * (r === 0 ? F.n : (Math.pow(1 + r, F.n) - 1) / r) + F.FV;
      let lo = -0.9999, hi = 10, flo = f(lo);
      // procura um intervalo com troca de sinal
      let achou = false, passo = 0.0005, a = -0.99;
      for (let r = a; r < 10; r += passo) { if (f(r) * f(r + passo) <= 0) { lo = r; hi = r + passo; achou = true; break; } if (r > 1) passo = 0.01; }
      if (!achou) return erro(5);
      for (let k2 = 0; k2 < 200; k2++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
      v = (lo + hi) / 2 * 100;
    }
    if (!Number.isFinite(v)) return erro(5);
    F[k] = v; S.x = v; S.liftOk = true; return true;
  }
  function finKey(k) {
    if (S.entrada !== null || !S.ultFin) { fimEntrada(); S.fin[k] = S.x; S.liftOk = false; S.ultFin = true; return; }
    calcFin(k); S.ultFin = true;
  }
  const npv = (r, cf, nj) => { let s = 0, t = 0; cf.forEach((c, j) => { const rep = j === 0 ? 1 : nj[j]; for (let q = 0; q < rep; q++) { s += c / Math.pow(1 + r, t); t++; } }); return s; };
  function irr() {
    const f = r => npv(r, S.cf, S.nj);
    let lo = -0.99, hi = 10, ok = false, passo = 0.0005;
    for (let r = -0.99; r < 10; r += passo) { if (f(r) * f(r + passo) <= 0) { lo = r; hi = r + passo; ok = true; break; } if (r > 1) passo = 0.01; }
    if (!ok) return erro(3);
    for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
    S.fin.i = (lo + hi) / 2 * 100; resultado(S.fin.i);
  }

  // ---------- datas ----------
  function lerData(v) {
    const s = Math.abs(v).toFixed(6), [a, b] = s.split('.');
    let d, m; const ano = parseInt(b.slice(2, 6), 10);
    if (S.dmy) { d = parseInt(a, 10); m = parseInt(b.slice(0, 2), 10); } else { m = parseInt(a, 10); d = parseInt(b.slice(0, 2), 10); }
    const dt = new Date(Date.UTC(ano, m - 1, d));
    return dt.getUTCDate() === d && dt.getUTCMonth() === m - 1 ? dt : null;
  }
  const escData = dt => { const d = dt.getUTCDate(), m = dt.getUTCMonth() + 1, a = dt.getUTCFullYear(); return S.dmy ? d + (m * 10000 + a) / 1e6 : m + (d * 10000 + a) / 1e6; };

  // ---------- teclas ----------
  function tecla(k) {
    if (S.erro !== null) { S.erro = null; if (k !== 'CLx') return render(); }
    const p = S.pref; S.pref = null;
    if (S.sto !== null || S.rcl !== null) {
      if (/^[0-9]$/.test(k)) {
        if (S.sto !== null) { fimEntrada(); S.mem[+k] = S.x; S.liftOk = true; }
        else { fimEntrada(); if (S.liftOk) lift(); S.x = S.mem[+k]; S.liftOk = true; }
        S.sto = S.rcl = null; S.ultFin = false; return render();
      }
      const fk = { n: 'n', i: 'i', PV: 'PV', PMT: 'PMT', FV: 'FV' }[k];
      if (fk) {
        if (S.sto !== null) { fimEntrada(); S.fin[fk] = S.x; } else { fimEntrada(); if (S.liftOk) lift(); S.x = S.fin[fk]; }
        S.sto = S.rcl = null; S.liftOk = true; S.ultFin = false; return render();
      }
      S.sto = S.rcl = null;
    }
    const fin = ['n', 'i', 'PV', 'PMT', 'FV'];
    if (p === 'f') {
      if (/^[0-9]$/.test(k)) { S.casas = +k; return render(); }
      const fF = {
        'x<>y': () => { S.fin = { n: 0, i: 0, PV: 0, PMT: 0, FV: 0 }; },                       // CLEAR FIN
        'CLx': () => { S.x = S.y = S.z = S.t = 0; S.fin = { n: 0, i: 0, PV: 0, PMT: 0, FV: 0 }; S.mem.fill(0); S.cf = [0]; S.nj = [1]; S.entrada = null; }, // CLEAR REG
        'SST': () => { S.mem.fill(0); S.x = S.y = S.z = S.t = 0; },                             // CLEAR Σ
        'ENTER': () => {},                                                                      // CLEAR PREFIX
        'PV': () => { fimEntrada(); S.lastx = S.x; if (S.liftOk) lift(); resultado(npv(S.fin.i / 100, S.cf, S.nj)); S.fin.PV = S.x; }, // NPV
        'FV': () => { fimEntrada(); if (S.liftOk) lift(); irr(); },                            // IRR
        'PMT': () => { fimEntrada(); const m = Math.pow(10, S.casas); resultado(Math.round(S.x * m) / m); }, // RND
        'n': () => amort(),                                                                     // AMORT
        'i': () => juroSimples(),                                                               // INT
      };
      if (fF[k]) { fF[k](); S.ultFin = false; } else aviso();
      return render();
    }
    if (p === 'g') {
      const gF = {
        'n': () => { fimEntrada(); S.x *= 12; S.fin.n = S.x; S.liftOk = false; S.ultFin = true; },   // 12×
        'i': () => { fimEntrada(); S.x /= 12; S.fin.i = S.x; S.liftOk = false; S.ultFin = true; },   // 12÷
        'PV': () => { fimEntrada(); S.cf = [S.x]; S.nj = [1]; S.liftOk = true; },                  // CF0
        'PMT': () => { fimEntrada(); if (S.cf.length >= 21) return erro(6); S.cf.push(S.x); S.nj.push(1); S.liftOk = true; }, // CFj
        'FV': () => { fimEntrada(); const v = Math.round(S.x); if (S.cf.length < 2 || v < 1 || v > 99) return erro(6); S.nj[S.nj.length - 1] = v; S.liftOk = true; }, // Nj
        '7': () => { S.beg = true; }, '8': () => { S.beg = false; },
        'yx': () => uni(Math.sqrt), '1/x': () => uni(Math.exp), '%T': () => uni(Math.log),
        'Δ%': () => uni(v => v - Math.trunc(v)), '%': () => uni(Math.trunc),
        '×': () => uni(v => v * v), '3': () => uni(v => { if (v < 0 || v > 69 || v % 1) return NaN; let r = 1; for (let q = 2; q <= v; q++) r *= q; return r; }),
        'ENTER': () => { fimEntrada(); if (S.liftOk) lift(); S.x = S.lastx; S.liftOk = true; },  // LSTx
        '4': () => { S.dmy = true; }, '5': () => { S.dmy = false; },
        'EEX': () => { fimEntrada(); const a = lerData(S.y), b = lerData(S.x); if (!a || !b) return erro(8); S.lastx = S.x; drop(); resultado((b - a) / 864e5); }, // ΔDYS
        'CHS': () => { fimEntrada(); const a = lerData(S.y); if (!a) return erro(8); const dias = Math.round(S.x); S.lastx = S.x; drop(); const r = new Date(a.getTime() + dias * 864e5); resultado(escData(r)); S.dataDia = r.getUTCDay(); }, // DATE
      };
      if (gF[k]) { gF[k](); if (!['n', 'i'].includes(k)) S.ultFin = false; } else aviso();
      return render();
    }
    S.ultFin = fin.includes(k) ? S.ultFin : false;
    if (/^[0-9]$/.test(k) || k === '.') digito(k);
    else if (fin.includes(k)) finKey(k);
    else switch (k) {
      case 'ENTER': fimEntrada(); lift(); S.liftOk = false; break;
      case 'CHS': if (S.entrada !== null) { S.entrada = S.entrada.startsWith('-') ? S.entrada.slice(1) : '-' + S.entrada; S.x = parseFloat(S.entrada) || 0; } else S.x = -S.x; break;
      case 'CLx': S.entrada = null; S.x = 0; S.liftOk = false; break;
      case 'x<>y': fimEntrada(); [S.x, S.y] = [S.y, S.x]; S.liftOk = true; break;
      case 'R↓': fimEntrada(); [S.x, S.y, S.z, S.t] = [S.y, S.z, S.t, S.x]; S.liftOk = true; break;
      case '+': bin((a, b) => a + b); break;
      case '−': bin((a, b) => a - b); break;
      case '×': bin((a, b) => a * b); break;
      case '÷': bin((a, b) => b === 0 ? NaN : a / b); break;
      case 'yx': bin((a, b) => Math.pow(a, b)); break;
      case '1/x': uni(v => v === 0 ? NaN : 1 / v); break;
      case '%': fimEntrada(); S.lastx = S.x; resultado(S.y * S.x / 100); break;          // Y continua na pilha
      case 'Δ%': fimEntrada(); S.lastx = S.x; resultado(S.y === 0 ? NaN : (S.x - S.y) / S.y * 100); break;
      case '%T': fimEntrada(); S.lastx = S.x; resultado(S.y === 0 ? NaN : S.x / S.y * 100); break;
      case 'EEX': if (S.entrada === null) digito('1'); if (!S.entrada.includes('e')) S.entrada += 'e'; break;
      case 'STO': fimEntrada(); S.sto = true; break;
      case 'RCL': fimEntrada(); S.rcl = true; break;
      case 'f': case 'g': S.pref = k; break;
      default: aviso();
    }
    render();
  }
  function amort() { // f AMORT: amortiza X parcelas com i, PV, PMT; Y = principal, X = juros
    fimEntrada();
    const q = Math.round(S.x), i = S.fin.i / 100; let pv = S.fin.PV, juros = 0, princ = 0;
    for (let k = 0; k < q; k++) { const j = -Math.round(pv * i * 100) / 100; juros += j; const pr = S.fin.PMT - j; princ += pr; pv += pr; }
    S.fin.PV = pv; S.fin.n += q; S.t = S.z; S.z = S.x; S.y = princ; S.x = juros; S.liftOk = true;
  }
  function juroSimples() { // f INT: juros simples, base 360 em X, 365 em Y... (simplificado: X = juros 360 dias)
    fimEntrada();
    const j = S.fin.n / 360 * S.fin.i / 100 * -S.fin.PV;
    S.y = S.fin.n / 365 * S.fin.i / 100 * -S.fin.PV; S.x = j; S.liftOk = true;
  }
  const aviso = () => toast('Essa função não está no simulador');

  // ---------- visor ----------
  function formatar(v) {
    if (!Number.isFinite(v)) return 'Error';
    const ab = Math.abs(v);
    if (ab !== 0 && (ab >= 1e10 || ab < Math.pow(10, -S.casas) / 2 && ab < 1e-9)) {
      const [m, e] = v.toExponential(6).split('e');
      return (S.virgula ? m.replace('.', ',') : m) + ' ' + (e.startsWith('-') ? '-' : '') + e.replace(/^[+-]/, '').padStart(2, '0');
    }
    return v.toLocaleString(S.virgula ? 'pt-BR' : 'en-US', { minimumFractionDigits: S.casas, maximumFractionDigits: S.casas });
  }
  function visorEntrada() {
    let e = S.entrada;
    const [mant, exp] = e.split('e');
    let [int, dec] = mant.split('.');
    const neg = int.startsWith('-'); int = int.replace('-', '');
    int = (int || '0').replace(/\B(?=(\d{3})+(?!\d))/g, S.virgula ? '.' : ',');
    let s = (neg ? '-' : '') + int + (mant.includes('.') ? (S.virgula ? ',' : '.') + (dec || '') : '');
    if (exp !== undefined) s += ' ' + (exp || '00');
    return s;
  }
  const ERROS = { 0: 'Error 0 · operação inválida', 3: 'Error 3 · IRR sem solução', 5: 'Error 5 · conta financeira sem solução', 6: 'Error 6 · fluxo de caixa', 8: 'Error 8 · data inválida' };
  function render() {
    el('hpVisor').textContent = S.erro !== null ? `Error ${S.erro}` : S.entrada !== null ? visorEntrada() : formatar(S.x);
    el('hpInd').innerHTML = [S.pref === 'f' ? '<b class="f">f</b>' : '', S.pref === 'g' ? '<b class="g">g</b>' : '', S.sto ? 'STO' : '', S.rcl ? 'RCL' : '',
      S.beg ? 'BEGIN' : '', S.dmy ? 'D.MY' : 'M.DY'].filter(Boolean).join(' &nbsp; ');
    el('hpErro').textContent = S.erro !== null ? ERROS[S.erro] || '' : '';
    const f = v => formatar(v);
    el('hpPilha').innerHTML = [['T', S.t], ['Z', S.z], ['Y', S.y], ['X', S.entrada !== null ? parseFloat(S.entrada) || 0 : S.x]].map(([k, v]) => `<div><span>${k}</span><b>${f(v)}</b></div>`).join('');
    el('hpFin').innerHTML = ['n', 'i', 'PV', 'PMT', 'FV'].map(k => `<div><span>${k}</span><b>${f(S.fin[k])}</b></div>`).join('') +
      `<div><span>Fluxos</span><b>${S.cf.length > 1 || S.cf[0] ? `CF0 ${f(S.cf[0])}${S.cf.length > 1 ? ` + ${S.cf.length - 1} grupo(s)` : ''}` : '—'}</b></div>`;
    document.querySelectorAll('#hp .k').forEach(b => b.classList.toggle('ativo', (b.dataset.k === 'f' && S.pref === 'f') || (b.dataset.k === 'g' && S.pref === 'g')));
    guardar();
  }

  // ---------- teclado na tela ----------
  // [tecla, rótulo, f (dourado), g (azul)]
  const L = [
    [['n', 'n', 'AMORT', '12×'], ['i', 'i', 'INT', '12÷'], ['PV', 'PV', 'NPV', 'CF₀'], ['PMT', 'PMT', 'RND', 'CFⱼ'], ['FV', 'FV', 'IRR', 'Nⱼ'], ['CHS', 'CHS', '', 'DATE'], ['7', '7', '', 'BEG'], ['8', '8', '', 'END'], ['9', '9', '', ''], ['÷', '÷', '', '']],
    [['yx', 'yˣ', '', '√x'], ['1/x', '1/x', '', 'eˣ'], ['%T', '%T', '', 'LN'], ['Δ%', 'Δ%', '', 'FRAC'], ['%', '%', '', 'INTG'], ['EEX', 'EEX', '', 'ΔDYS'], ['4', '4', '', 'D.MY'], ['5', '5', '', 'M.DY'], ['6', '6', '', ''], ['×', '×', '', 'x²']],
    [['R/S', 'R/S', '', ''], ['SST', 'SST', 'CLR Σ', ''], ['R↓', 'R↓', '', ''], ['x<>y', 'x≷y', 'CLR FIN', ''], ['CLx', 'CLx', 'CLR REG', ''], ['ENTER', 'ENTER', '', 'LSTx', 'alto'], ['1', '1', '', ''], ['2', '2', '', ''], ['3', '3', '', 'n!'], ['−', '−', '', '']],
    [['ON', 'ON', '', ''], ['f', 'f', '', '', 'f'], ['g', 'g', '', '', 'g'], ['STO', 'STO', '', ''], ['RCL', 'RCL', '', ''], null, ['0', '0', '', ''], ['.', '·', '', ''], ['Σ+', 'Σ+', '', ''], ['+', '+', '', '']],
  ];
  el('hpTec').innerHTML = L.map((linha, r) => linha.map((t, c) => {
    if (!t) return '';
    const [k, rot, f, g, cls] = t;
    return `<button type="button" class="k ${cls || ''} ${/^[0-9.]$/.test(k) ? 'num' : ''}" data-k="${esc(k)}" style="grid-row:${r + 1}${cls === 'alto' ? ' / span 2' : ''};grid-column:${c + 1}">
      <span class="fl">${f || '&nbsp;'}</span><span class="rt">${rot}</span><span class="gl">${g || '&nbsp;'}</span></button>`;
  }).join('')).join('');
  el('hpTec').addEventListener('click', e => {
    const b = e.target.closest('.k'); if (!b) return;
    const k = b.dataset.k;
    if (k === 'ON') { S.virgula = !S.virgula; toast(S.virgula ? 'Separador decimal: vírgula' : 'Separador decimal: ponto'); return render(); }
    if (k === 'R/S' || k === 'Σ+') { aviso(); return; }
    tecla(k);
  });
  // teclado do computador
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    const m = { Enter: 'ENTER', '+': '+', '-': '−', '*': '×', '/': '÷', ',': '.', '.': '.', Backspace: 'CLx', Delete: 'CLx', Escape: 'CLx', f: 'f', g: 'g', n: 'n', i: 'i', p: 'PV', P: 'PMT', v: 'FV', c: 'CHS', s: 'STO', r: 'RCL', x: 'x<>y', '%': '%' };
    const k = /^[0-9]$/.test(e.key) ? e.key : m[e.key];
    if (!k) return;
    e.preventDefault();
    const b = document.querySelector(`#hp .k[data-k="${CSS.escape(k)}"]`);
    if (b) { b.classList.add('pres'); setTimeout(() => b.classList.remove('pres'), 120); }
    tecla(k);
  });
  el('hpReset').onclick = () => { if (!confirm('Zerar a calculadora (pilha, memórias e registradores)?')) return; S.pref = 'f'; tecla('CLx'); };
  el('hpMsg').onclick = () => {
    const F = S.fin, f2 = v => formatar(v);
    mensagemCliente(['Olá! Segue a conta que fiz:', '', `📅 Prazo (n): ${f2(F.n)}`, `📈 Taxa (i): ${f2(F.i)}% por período`, `💰 Valor presente (PV): R$ ${f2(Math.abs(F.PV))}`,
      ...(F.PMT ? [`📥 Parcela (PMT): R$ ${f2(Math.abs(F.PMT))}`] : []), `✅ Valor futuro (FV): R$ ${f2(Math.abs(F.FV))}`, '', AVISO_SIMULACAO].join('\n'));
  };
  render();
})();
