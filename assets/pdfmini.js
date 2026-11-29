// Gerador de PDF mínimo (A4, Helvetica e Helvetica-Bold, linhas, retângulos e texto).
// Sem bibliotecas externas: monta o arquivo PDF à mão. Coordenadas em pontos, origem no canto superior esquerdo.
const PDFMini = (() => {
  const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  // caracteres fora do ASCII que existem no WinAnsi (bytes 0x80–0x9F)
  const WIN = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '•': 0x95, '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '™': 0x99, '‹': 0x8B, '›': 0x9B };
  const base = c => c.normalize('NFD').replace(/[̀-ͯ]/g, '') || c;
  function win(str) { // texto -> bytes WinAnsi (como string de códigos 0–255); emojis e símbolos fora do padrão somem
    let o = '';
    for (const ch of String(str)) {
      const c = ch.codePointAt(0);
      if (WIN[ch]) o += String.fromCharCode(WIN[ch]);
      else if (c === 0x2212) o += '-';
      else if (c === 0xA0) o += ' ';
      else if (c >= 32 && c < 127) o += ch;
      else if (c >= 0xA1 && c <= 0xFF) o += ch;
      else if (c > 0xFF) { const b = base(ch); if (b.length === 1 && b.charCodeAt(0) < 127) o += b; }
    }
    return o;
  }
  function largura(str, size, bold) {
    const T = bold ? W_BOLD : W_REG; let w = 0;
    for (const ch of win(str)) {
      let c = ch.charCodeAt(0);
      if (c >= 0xA0) c = base(ch).charCodeAt(0) || 97;
      if (c === 0x96) c = 45; else if (c === 0x97) { w += 1000; continue; } else if (c === 0x95) { w += 350; continue; }
      w += T[c - 32] ?? 556;
    }
    return w * size / 1000;
  }
  const esc = s => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const f = n => (Math.round(n * 100) / 100).toString();

  function novo() {
    const W = 595.28, H = 841.89, paginas = [[]];
    let ops = paginas[0];
    const y = v => f(H - v);
    const api = {
      W, H, largura,
      novaPagina() { ops = []; paginas.push(ops); return api; },
      cor(r, g, b) { ops.push(`${f(r)} ${f(g)} ${f(b)} rg ${f(r)} ${f(g)} ${f(b)} RG`); return api; },
      linha(x1, y1, x2, y2, lw = 0.8, tracejado = false) {
        ops.push(`${f(lw)} w ${tracejado ? '[3 3] 0 d' : '[] 0 d'} ${f(x1)} ${y(y1)} m ${f(x2)} ${y(y2)} l S`); return api;
      },
      ret(x, yy, w, h, lw = 0.8, preencher = false) {
        ops.push(`${f(lw)} w [] 0 d ${f(x)} ${y(yy + h)} ${f(w)} ${f(h)} re ${preencher ? 'f' : 'S'}`); return api;
      },
      // alinhar: 'l' | 'r' | 'c'; x é a borda esquerda, direita ou o centro
      texto(x, yy, str, size = 10, bold = false, alinhar = 'l') {
        const s = win(str); if (!s) return api;
        const w = largura(str, size, bold);
        const x0 = alinhar === 'r' ? x - w : alinhar === 'c' ? x - w / 2 : x;
        ops.push(`BT /${bold ? 'F2' : 'F1'} ${f(size)} Tf ${f(x0)} ${y(yy)} Td (${esc(s)}) Tj ET`); return api;
      },
      // quebra o texto em linhas que cabem em w; devolve o y depois da última linha
      paragrafo(x, yy, w, str, size = 10, bold = false, entre = 1.3) {
        const linhas = api.quebrar(str, w, size, bold);
        linhas.forEach((l, i) => api.texto(x, yy + i * size * entre, l, size, bold));
        return yy + linhas.length * size * entre;
      },
      quebrar(str, w, size = 10, bold = false) {
        const out = [];
        String(str).split('\n').forEach(par => {
          let atual = '';
          par.split(/\s+/).forEach(p => {
            const t = atual ? atual + ' ' + p : p;
            if (largura(t, size, bold) <= w || !atual) atual = t; else { out.push(atual); atual = p; }
          });
          out.push(atual);
        });
        return out;
      },
      bytes() {
        const objs = [];
        const add = s => { objs.push(s); return objs.length; };
        const cat = add(''), pags = add('');
        const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
        const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
        const kids = paginas.map(p => {
          const conteudo = p.join('\n');
          const c = add(`<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`);
          return add(`<< /Type /Page /Parent ${pags} 0 R /MediaBox [0 0 ${f(W)} ${f(H)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
        });
        objs[cat - 1] = `<< /Type /Catalog /Pages ${pags} 0 R >>`;
        objs[pags - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
        let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
        const pos = [];
        objs.forEach((o, i) => { pos.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
        const xref = out.length;
        out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('');
        out += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF`;
        const b = new Uint8Array(out.length);
        for (let i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 0xFF;
        return b;
      },
      baixar(nome) {
        const url = URL.createObjectURL(new Blob([api.bytes()], { type: 'application/pdf' }));
        const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      },
    };
    return api;
  }
  return { novo, largura, win };
})();
