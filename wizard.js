/* Wizard do perfumista em JavaScript: PORTE de dados/motor/wizard.py — a pessoa monta o concentrado à mão
 * (gotas de cada vidro + a diluição do vidro) e vê a pizza A–Z nas duas visões (no frasco / percebida),
 * a pirâmide, os limites IFRA, os cuidados químicos e a receita mínima em gotas.
 *
 * Os nomes (funções, campos) são os do Python de propósito: confira um contra o outro. Quem garante a
 * paridade é pwa/teste/wizard.test.mjs, que compara com o pwa/teste/wizard.golden.json gerado pelo
 * Python (`python3 -m motor.wizard golden`). Os perfis A–Z vêm do perfis.json, buscado UMA vez quando
 * a aba abre (o padrão da biblioteca/especialista; o service worker guarda).
 *
 * O round() do Python é meio-a-par do valor binário: a receita mínima usa o pyround do motor (motor.js).
 * Os vidros da bancada, os selos e as sinergias vêm do módulo Bancada (bancada.js), injetado como o motor.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Wizard = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let Motor = null, Bancada = null;
  const usar = (m, b) => { Motor = m; Bancada = b || null; };   // o app injeta o motor (pyround) e a bancada; nada deles é escrito

  const PIRAMIDE = ['topo', 'coracao', 'base'];
  const ROTULO_PIRAMIDE = { topo: 'topo', coracao: 'coração', base: 'base' };
  const ROTULO_IFRA = { limite: 'limite da IFRA', proibido: 'proibido pela IFRA', restricao_sem_limite: 'restrito, sem limite extraído',
    especificacao: 'só especificação de pureza', sem_padrao: 'sem padrão no PDF da IFRA', desconhecido: 'sem CAS no catálogo' };
  const CHAVE = 'mp.wizard.v1';                          // o rascunho sobrevive ao recarregar; sem armazenamento, segue sem lembrar
  const TOL = 0.20, TRACO = 0.01, ATE = 3000;            // motor/receita_minima.py
  const OUTROS_PCT = 1.0;                                // fatia abaixo disso vira "outros" na pizza
  const CONCENTRACAO_PADRAO = 20.0;                      // % do concentrado no perfume pronto (motor/wizard.py)

  class ErroDeUso extends Error {}

  let memoria = null;                                    // o rascunho também em memória: sem armazenamento a Bancada ainda manda vidros
  const lembrar = {
    ler() { try { const v = JSON.parse(localStorage.getItem(CHAVE)); if (v) return v; } catch { /* sem armazenamento */ } return memoria; },
    gravar(valor) { memoria = valor; try { localStorage.setItem(CHAVE, JSON.stringify(valor)); } catch { /* sem armazenamento: o Wizard segue */ } },
  };
  let avisoPendente = null;                              // o que ficou de fora quando outra aba abriu algo no Wizard
  const rascunhoVazio = () => ({ versao: 1, visao: 'frasco', concentracao: CONCENTRACAO_PADRAO, linhas: [] });
  /* A Bancada acrescenta um vidro ao rascunho; o Aprender troca o rascunho inteiro por um acorde (com o aviso do que não entrou). */
  function adicionar(linha) {
    const r = lembrar.ler() || rascunhoVazio();
    lembrar.gravar({ ...r, linhas: [...(Array.isArray(r.linhas) ? r.linhas : []), linha] });
  }
  function carregar(linhas, aviso) {
    lembrar.gravar({ ...(lembrar.ler() || rascunhoVazio()), linhas });
    avisoPendente = aviso || null;
  }
  let perfisDados = null;                                // cache do perfis.json (uma busca por sessão)
  async function carregarPerfis() {
    if (perfisDados) return perfisDados;
    const r = await fetch('perfis.json');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    perfisDados = await r.json();
    return perfisDados;
  }

  // ---------------------------------------------------------------- cálculo (motor/wizard.py: mesma ordem de acumulação)
  function calcular(perfis, dados, linhas, concentracao = CONCENTRACAO_PADRAO) {
    const exibir = perfis.nomes || {};
    const mats = new Map(dados.materiais.map(m => [m.id, { ...m, nome: exibir[String(m.id)] || m.nome }]));
    const porId = new Map();
    let totalPuro = 0.0;
    for (const lin of linhas) {
      const mat = mats.get(lin.material_id);
      if (!mat || lin.gotas === null || lin.gotas === undefined) continue;
      const puro = lin.gotas * lin.dil / 100.0;
      totalPuro += puro;
      porId.set(lin.material_id, [mat, puro]);
    }

    const frasco = new Map(), percebido = new Map();
    let totalComPerfil = 0.0, totalPercebido = 0.0;
    const semPerfil = [], semImpacto = [];
    for (const [mat, puro] of porId.values()) {
      const perfil = perfis.materiais[String(mat.id)];
      if (!perfil.abc.length) { semPerfil.push(mat.nome); continue; }
      totalComPerfil += puro;
      let impacto = perfil.impacto;
      if (impacto === null || impacto === undefined) { semImpacto.push(mat.nome); impacto = 100.0; }
      const peso = puro * impacto / 100.0;
      totalPercebido += peso;
      for (const [letra, pct] of perfil.abc) {
        frasco.set(letra, (frasco.get(letra) || 0.0) + puro * pct / 100.0);
        percebido.set(letra, (percebido.get(letra) || 0.0) + peso * pct / 100.0);
      }
    }
    const ordenado = (letras, base) => base > 0
      ? [...letras.keys()].sort((a, b) => letras.get(b) - letras.get(a) || (a < b ? -1 : 1)).map(l => [l, letras.get(l) / base * 100.0])
      : [];

    const porBanda = new Map(PIRAMIDE.map(b => [b, 0.0]));
    let semBanda = 0.0;
    const piramide = {};
    for (const [mat, puro] of porId.values()) {
      if (porBanda.has(mat.nota_piramide)) porBanda.set(mat.nota_piramide, porBanda.get(mat.nota_piramide) + puro);
      else semBanda += puro;
    }
    for (const b of PIRAMIDE) piramide[b] = totalPuro > 0 ? porBanda.get(b) / totalPuro * 100.0 : null;
    piramide.sem_banda = totalPuro > 0 ? semBanda / totalPuro * 100.0 : null;

    const acima = [], proibidos = [], naoConferido = [];
    for (const [mat, puro] of porId.values()) {
      const [status, limite] = mat.ifra;
      if (status === 'proibido') proibidos.push(mat.nome);
      else if (status !== 'limite') naoConferido.push(mat.nome);
      else {
        const pct = puro / totalPuro * 100.0;
        const final = pct * concentracao / 100.0;
        if (final > limite) acima.push([mat.nome, pct, final, limite]);
      }
    }

    const presentes = [...porId.values()].filter(([mat]) => mat.tipo_material !== 'solvent').map(([mat]) => [mat.id, mat.cas, mat.grupos]);
    const nomeDe = new Map([...porId.values()].map(([mat]) => [mat.id, mat.nome]));
    const cuidados = cuidadosDe(presentes, dados.regras_quimicas).map(([regra, ids]) => [regra, ids.map(id => nomeDe.get(id))]);

    return {
      total_puro: totalPuro, total_com_perfil: totalComPerfil,
      frasco: ordenado(frasco, totalComPerfil), percebido: ordenado(percebido, totalPercebido),
      sem_perfil: semPerfil, sem_impacto: semImpacto, piramide, concentracao,
      ifra: { acima, proibidos, nao_conferido: naoConferido }, cuidados,
    };
  }

  /* Os cuidados do cartão da receita (mesma regra do motor): par = um de cada grupo em materiais
   * diferentes; material = CAS na lista da regra. `presentes` vem como [id, cas, grupos]. */
  function cuidadosDe(presentes, regras) {
    const out = [];
    for (const r of regras || []) {
      let envolvidos;
      if (r.tipo === 'par') {
        const a = presentes.filter(([, , gr]) => gr.includes(r.a.grupo)).map(([id]) => id);
        const b = presentes.filter(([, , gr]) => gr.includes(r.b.grupo)).map(([id]) => id);
        const juntos = new Set([...a, ...b]);
        envolvidos = a.length && b.length && juntos.size > 1 ? juntos : new Set();
      } else {
        envolvidos = new Set(presentes.filter(([, cas]) => r.alvo.cas.includes(cas)).map(([id]) => id));
      }
      if (envolvidos.size) out.push([r.id, [...envolvidos].sort((x, y) => x - y)]);
    }
    return out;
  }

  // ---------------------------------------------------------------- receita mínima (motor/receita_minima.py)
  /* xs: gotas do vidro na escala 1 (null = linha sem conta; 0 conta como sem conta, como o Python).
   * Devolve {gotas, total, escala}; sem escala até ATE lança ErroDeUso com a MESMA mensagem do Python. */
  function minima(xs, puros, ate = ATE) {
    let X = 0, P = 0;
    for (const x of xs) if (x) X += x;
    for (let i = 0; i < xs.length; i++) if (xs[i]) P += puros[i];
    for (let T = 2; T <= ate; T++) {
      const s = T / X, out = [];
      let ok = true;
      for (let i = 0; i < xs.length; i++) {
        const x = xs[i], p = puros[i];
        if (!x) { out.push(null); continue; }
        const d = x * s;
        if (d < 0.5) {
          if (p / P <= TRACO) { out.push('traço (palito)'); continue; }
          ok = false; break;
        }
        const g = Math.max(1, Motor.numeros.pyround(d, 0));       // round() do Python: meio-a-par do valor binário
        if (Math.abs(g - d) / d > TOL) { ok = false; break; }
        out.push(g);
      }
      if (ok) {
        let total = 0;
        for (const g of out) if (Number.isInteger(g)) total += g;
        return { gotas: out, total, escala: s };
      }
    }
    throw new ErroDeUso(`sem escala até ${ate} gotas`);
  }

  // ---------------------------------------------------------------- a tela
  const fmt = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  function el(t, a = {}, ...f) {
    const e = document.createElement(t);
    for (const [k, v] of Object.entries(a)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k.startsWith('aria-')) e.setAttribute(k, v);
      else e[k] = v;
    }
    f.flat().forEach(x => e.append(x));
    return e;
  }

  /* A luminância decide se a fatia precisa de contorno para aparecer no fundo escuro: T (preto) e Y
   * (verde-preto) somem no tema escuro; Z não tem cor (transparente, contorno tracejado). */
  function precisaDeContorno(cor) {
    if (!cor) return true;
    const n = parseInt(cor.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const f = v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) < 0.09;
  }

  function pizzaSvg(fatias, classes) {
    const cor = new Map(classes.map(c => [c.letra, c.cor]));
    const nome = new Map(classes.map(c => [c.letra, c.classe]));
    const r = 78, c = 100;
    let acc = 0, paths = '';
    const visiveis = fatias.filter(([, pct]) => pct >= OUTROS_PCT);
    const outros = fatias.filter(([, pct]) => pct < OUTROS_PCT);
    const desenhar = (a0, a1, fill, tracejado) => {
      const p = a => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;
      const traco = `stroke="${tracejado ? 'var(--mut)' : 'var(--bd)'}" stroke-width="1.5" ${tracejado ? 'stroke-dasharray="4 3"' : ''}`;
      if (a1 - a0 >= 2 * Math.PI - 1e-9) paths += `<circle cx="${c}" cy="${c}" r="${r}" fill="${fill}" ${traco}/>`;
      else paths += `<path class="fatia" d="M ${c} ${c} L ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z" fill="${fill}" ${traco}/>`;
    };
    for (const [letra, pct] of visiveis) {
      desenhar(acc * 2 * Math.PI, (acc + pct / 100) * 2 * Math.PI, cor.get(letra) || 'var(--ac2)', precisaDeContorno(cor.get(letra)));
      acc += pct / 100;
    }
    if (outros.length) desenhar(acc * 2 * Math.PI, 2 * Math.PI, 'var(--ac2)', false);
    const svg = el('div', { class: 'wizard-pizza' });
    svg.innerHTML = `<svg viewBox="0 0 200 200" role="img" aria-label="Pizza das classes A a Z">${paths}</svg>`;

    const legenda = [];
    const linha = (letra, pct, extra) => {
      const sw = cor.get(letra);
      const estilo = sw
        ? `background:${sw};${precisaDeContorno(sw) ? 'box-shadow:inset 0 0 0 2px var(--mut);' : ''}border:1px solid var(--bd)`
        : 'background:transparent;border:1.5px dashed var(--mut)';
      return el('li', { class: 'wizard-legenda' }, el('span', { class: 'wizard-swatch', style: estilo }), ' ',
        el('b', {}, letra), ' — ' + nome.get(letra) + ' · ' + fmt(pct) + '%' + (extra || ''));
    };
    for (const [letra, pct] of visiveis) legenda.push(linha(letra, pct));
    if (outros.length) legenda.push(el('li', { class: 'wizard-legenda' }, el('span', { class: 'wizard-swatch', style: 'background:var(--ac2);border:1px solid var(--bd)' }), ' ',
      el('b', {}, 'outros'), ' — letras abaixo de 1%: ' + outros.map(([l]) => l).join(', ')));
    return { svg, legenda };
  }

  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  /* Monta a tela inteira da aba. `db` é o Motor.Banco (materiais/regras já carregados). As LINHAS de entrada ficam
   * estáveis: a cada tecla só o resultado é refeito. Os nomes são os da ETIQUETA (vidros.json) ou o nome_pt limpo
   * (perfis.json "nomes"); a busca é local e acha pelo nome da etiqueta, pelo nome do banco ou pelo CAS. */
  function tela(db) {
    const raiz = el('div');
    const dadosTela = { materiais: [...db.materiais.values()], regras_quimicas: db.regras_quimicas };
    const salvo = lembrar.ler() || {};
    let linhas = Array.isArray(salvo.linhas)
      ? salvo.linhas.filter(l => l && Number.isInteger(l.material_id) && db.materiais.has(l.material_id))
      : [];
    let visao = salvo.visao === 'percebido' ? 'percebido' : 'frasco';
    let concentracao = Number(salvo.concentracao) > 0 && Number(salvo.concentracao) <= 100 ? Number(salvo.concentracao) : CONCENTRACAO_PADRAO;
    let vidros = [], porMaterial = new Map(), sinergias = null, soVidros = false;
    const aviso = avisoPendente;
    avisoPendente = null;

    const nomeDe = id => (perfisDados.nomes || {})[String(id)] || db.materiais.get(id).nome;
    const busca = el('input', { type: 'search', placeholder: 'Buscar material (nome ou CAS)', 'aria-label': 'Buscar material para o Wizard' });
    const toggle = el('input', { type: 'checkbox', 'aria-label': 'Só os meus vidros', onchange: () => { soVidros = toggle.checked; buscar(); } });
    const achados = el('div', { class: 'achados' });
    const listaLinhas = el('div');
    const resultado = el('div');
    const msg = el('div', { class: 'erro' });
    const conc = el('input', { type: 'number', min: 0.1, max: 100, step: 'any', value: concentracao, 'aria-label': 'Concentração no perfume (%)',
      oninput: () => { concentracao = Number(conc.value) > 0 && Number(conc.value) <= 100 ? Number(conc.value) : CONCENTRACAO_PADRAO; recompute(); } });

    function gravar() { lembrar.gravar({ versao: 1, visao, concentracao, linhas }); }

    function chipSelo(id) {
      const vs = porMaterial.get(id) || [];
      return Bancada ? Bancada.chipSelo(vs.length ? Bancada.seloDe(vs) : null) : '';
    }

    function linhaDe(l) {
      const rotulo = l.vidro || nomeDe(l.material_id);
      const perfil = perfisDados.materiais[String(l.material_id)] || { abc: [] };   // dados.json sem perfil: "em validação"
      const principal = perfil && perfil.abc.length ? perfil.abc[0][0] : null;
      const gotas = el('input', { type: 'number', min: 0, step: 1, value: l.gotas === null || l.gotas === undefined ? '' : l.gotas, 'aria-label': 'Gotas de ' + rotulo,
        placeholder: 'gotas', oninput: () => { l.gotas = gotas.value === '' ? null : Number(gotas.value); gravar(); recompute(); } });
      const dil = el('input', { type: 'number', min: 0.1, max: 100, step: 'any', value: l.dil, 'aria-label': 'Diluição do vidro de ' + rotulo,
        oninput: () => { l.dil = dil.value === '' ? 10 : Number(dil.value); gravar(); recompute(); } });
      return el('div', { class: 'vidro wizard-linha' },
        el('div', { class: 'linha' }, el('b', { style: 'flex:1' }, rotulo),
          principal ? el('span', { class: 'badge' }, principal) : el('span', { class: 'chip atencao' }, 'perfil em validação'), chipSelo(l.material_id),
          el('button', { class: 'sec', onclick: () => { linhas = linhas.filter(x => x !== l); gravar(); desenharLinhas(); recompute(); } }, 'Remover')),
        el('div', { class: 'linha' }, el('label', { class: 'dica' }, 'Gotas ', gotas), el('label', { class: 'dica' }, 'Diluição do vidro % ', dil)),
        ...conferencia(l.material_id));
    }

    /* Só a cópia privada do dono traz uma fonte externa de conferência no perfis.json (docs/13 item 13); o rótulo
       vem do arquivo, nunca do código, para o app público não carregar nem o nome dela. */
    function conferencia(materialId) {
      const fonte = perfisDados.conferencia;
      const d = fonte && fonte.materiais ? fonte.materiais[String(materialId)] : null;
      if (!d) return [];
      const partes = [];
      if (d.classes) partes.push('classes ' + d.classes);
      if (d.impacto !== null && d.impacto !== undefined) partes.push('impacto ' + d.impacto);
      if (d.vida_h !== null && d.vida_h !== undefined) partes.push('vida ' + d.vida_h + ' h');
      if (!partes.length) return [];
      return [el('p', { class: 'dica' }, fonte.rotulo + ': ' + partes.join(' · '))];
    }

    function desenharLinhas() {
      listaLinhas.replaceChildren(...linhas.map(linhaDe));
      if (!linhas.length) listaLinhas.append(el('p', { class: 'dica' }, 'Adicione materiais e digite as gotas do seu vidro de cada um.'));
    }

    /* Cada material com vidro vira UM achado por vidro (rótulo + diluição já preenchida); sem vidro, o material com 10%.
     * "Só os meus vidros" lista só vidros — os sem material no banco aparecem, mas não entram (não há perfil para a conta). */
    function buscar() {
      msg.textContent = '';
      const q = semAcento(busca.value);
      if (q.length < 2) { achados.replaceChildren(); return; }
      const out = [];
      if (soVidros) {
        for (const v of vidros) {
          const banco = v.material_id !== null && db.materiais.has(v.material_id) ? db.materiais.get(v.material_id) : null;
          if (semAcento(v.nome + ' ' + (banco ? banco.nome + ' ' + (banco.cas || '') : '')).includes(q)) out.push({ vidro: v, banco });
        }
      } else {
        const comeca = m => [nomeDe(m.id), m.nome].some(n => semAcento(n).startsWith(q)) ? 0 : 1;   // pela etiqueta OU pelo nome do banco
        const mats = [...db.materiais.values()].map(m => ({ m, t: semAcento(nomeDe(m.id) + ' ' + m.nome + ' ' + (m.cas || '')), c: comeca(m) }))
          .filter(x => x.t.includes(q))
          .sort((a, b) => a.c - b.c || (porMaterial.has(a.m.id) ? 0 : 1) - (porMaterial.has(b.m.id) ? 0 : 1) || a.m.id - b.m.id);
        for (const { m } of mats) {
          const vs = porMaterial.get(m.id);
          if (vs) for (const v of vs) out.push({ vidro: v, banco: m });
          else out.push({ vidro: null, banco: m });
        }
      }
      const botoes = out.slice(0, 12).map(({ vidro, banco }) => {
        const nome = vidro ? vidro.nome : nomeDe(banco.id);
        const sub = vidro ? ['vidro ' + (vidro.dil || 'diluição não anotada'), banco ? banco.cas : 'não encontrado no banco'] : [banco.cas, banco.familia_canonica];
        return el('button', { disabled: !banco, onclick: () => {
          linhas.push({ material_id: banco.id, gotas: null, dil: vidro && vidro.dil_pct ? vidro.dil_pct : 10, ...(vidro ? { vidro: vidro.nome } : {}) });
          busca.value = ''; achados.replaceChildren(); gravar(); desenharLinhas(); recompute();
        } }, nome, ' ', el('small', {}, sub.filter(Boolean).join(' · ')));
      });
      achados.replaceChildren(...(botoes.length ? botoes : [el('p', { class: 'dica' }, soVidros ? 'Nenhum vidro com esse nome.' : 'Nada encontrado.')]));
    }
    busca.oninput = buscar;

    function receitaMinima(card) {
      const alvo = card.querySelector('.wizard-receita');
      const contaveis = linhas.filter(l => l.gotas);
      if (!contaveis.length) { alvo.replaceChildren(el('p', { class: 'dica' }, 'Digite as gotas de pelo menos um material primeiro.')); return; }
      try {
        const r = minima(linhas.map(l => l.gotas), linhas.map(l => (l.gotas === null ? null : l.gotas * l.dil / 100)));
        const tbody = linhas.map((l, i) => el('tr', {}, el('td', {}, l.vidro || nomeDe(l.material_id)),
          el('td', {}, r.gotas[i] === 'traço (palito)' ? 'traço (palito)' : r.gotas[i] === null ? '—' : String(r.gotas[i]))));
        alvo.replaceChildren(el('table', {},
          el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Material'), el('th', { scope: 'col' }, 'Gotas'))),
          el('tbody', {}, ...tbody),
          el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), el('td', {}, String(r.total))))),
          el('p', { class: 'dica' }, 'O menor número de gotas que mantém as proporções do que você digitou (erro ≤ 20% por material; material que pesa ≤ 1% vira traço de palito).'));
      } catch (e) {
        alvo.replaceChildren(el('p', { class: 'falta' }, 'Não achei escala até 3.000 gotas: ' + e.message + '.'));
      }
    }

    const blocoPares = el('div');
    function desenharPares() {
      const ids = [...new Set(linhas.filter(l => l.gotas).map(l => l.material_id))];
      if (!Bancada || ids.length < 2) { blocoPares.replaceChildren(); return; }
      if (!sinergias) {
        Bancada.carregar('sinergias.json').then(s => { sinergias = s; desenharPares(); })
          .catch(() => blocoPares.replaceChildren(el('p', { class: 'dica' }, 'Pares que somam/brigam: sem o arquivo de sinergias (conecte-se uma vez).')));
        return;
      }
      blocoPares.replaceChildren(Bancada.blocoPares(Bancada.paresPresentes(ids, sinergias, dadosTela.materiais), nomeDe));
    }

    function recompute() {
      const modelo = calcular(perfisDados, dadosTela, linhas, concentracao);
      resultado.replaceChildren(...desenharResultado(modelo));
      desenharPares();
      gravar();
    }

    function desenharResultado(m) {
      const classes = perfisDados.classes;
      const bts = [['frasco', 'No frasco'], ['percebido', 'Percebido']].map(([id, rotulo]) =>
        el('button', { class: visao === id ? 'sel' : 'sec', onclick: () => { visao = id; recompute(); } }, rotulo));
      if (!linhas.some(l => l.gotas)) {
        return [el('div', { class: 'card' }, el('h2', {}, 'Pizza A–Z'), el('div', { class: 'linha notas' }, ...bts),
          el('p', { class: 'dica' }, 'A pizza aparece quando você digitar as gotas.'))];
      }
      const fatias = m[visao];
      const { svg, legenda } = pizzaSvg(fatias, classes);
      const avisoPerfil = m.sem_perfil.length
        ? [el('p', { class: 'falta' }, 'Fora da pizza (perfil A–Z em validação): ' + m.sem_perfil.join(', ') + '.')] : [];
      const avisoImpacto = visao === 'percebido' && m.sem_impacto.length
        ? [el('p', { class: 'dica' }, 'Sem impacto estimado (conta como 100): ' + m.sem_impacto.join(', ') + '.')] : [];

      const barras = PIRAMIDE.map(b => el('div', {}, el('div', { class: 'fam' }, el('span', {}, ROTULO_PIRAMIDE[b]), el('span', {}, fmt(m.piramide[b] || 0) + '%')),
        el('div', { class: 'barra' }, el('i', { style: 'width:' + (m.piramide[b] || 0) + '%' }))));
      const semBanda = m.piramide.sem_banda ? [el('p', { class: 'dica' }, fmt(m.piramide.sem_banda) + '% do concentrado é material sem banda na pirâmide.')] : [];

      const ifraLinhas = [el('p', { class: 'dica' }, 'O limite da IFRA (Categoria 4) vale no perfume pronto: a conta usa a fatia de cada material no concentrado × '
        + fmt(m.concentracao) + '% de concentrado no perfume.')];
      for (const [nome, pct, final, limite] of m.ifra.acima) ifraLinhas.push(el('p', { class: 'alerta' }, nome + ': ' + fmt(pct) + '% do concentrado × '
        + fmt(m.concentracao) + '% = ' + fmt(final) + '% no perfume pronto — acima do limite da IFRA (' + fmt(limite) + '%).'));
      for (const nome of m.ifra.proibidos) ifraLinhas.push(el('p', { class: 'alerta' }, nome + ': proibido pela IFRA.'));
      if (m.ifra.nao_conferido.length) ifraLinhas.push(el('p', { class: 'dica' }, 'IFRA não conferido: ' + m.ifra.nao_conferido.join(', ') + '.'));
      if (!m.ifra.acima.length && !m.ifra.proibidos.length) ifraLinhas.push(el('p', { class: 'ok' }, '✔ Nada acima dos limites da IFRA entre os materiais com limite.'));

      const cuidados = m.cuidados.length ? m.cuidados.map(([regra, nomes]) => el('div', { class: 'cuidado atencao' },
        el('b', {}, 'Cuidado com a mistura (' + regra + ')'), el('div', {}, 'Materiais envolvidos: ' + nomes.join(', ') + '.'),
        el('div', { class: 'dica' }, 'A mesma regra do cartão da receita do app — o que reage ou escurece junto.')))
        : [el('p', { class: 'dica' }, 'Nenhum cuidado químico conhecido para esta combinação.')];

      const receita = el('div', { class: 'card' }, el('h2', {}, 'Receita mínima'),
        el('p', { class: 'dica' }, 'As menores gotas que mantêm as proporções — para cheirar antes de gastar material.'),
        el('div', { class: 'linha' }, el('button', { onclick: ev => receitaMinima(ev.target.closest('.card')) }, 'Receita mínima')),
        el('div', { class: 'wizard-receita' }));

      return [
        el('div', { class: 'card' }, el('h2', {}, 'Pizza A–Z'),
          el('div', { class: 'linha notas' }, ...bts),
          el('p', { class: 'dica' }, visao === 'frasco'
            ? 'No frasco: a fatia de cada letra no material puro do mix (equivalente a ' + fmt(m.total_puro) + ' gotas de material puro).'
            : 'Percebido: o puro de cada linha ponderado pelo impacto estimado (Linalol = 100) — o que o nariz deve encontrar.'),
          svg, el('ul', { class: 'wizard-lendas' }, ...legenda), ...avisoPerfil, ...avisoImpacto),
        el('div', { class: 'card' }, el('h2', {}, 'Pirâmide'), ...barras, ...semBanda),
        el('div', { class: 'card' }, el('h2', {}, 'IFRA e cuidados'), ...ifraLinhas, ...cuidados, blocoPares),
        receita,
      ];
    }

    const cabecalho = el('div', { class: 'card' }, el('h2', {}, 'Wizard'),
      el('p', { class: 'dica' }, 'Monte o concentrado na mão: busque o material, digite as gotas do seu vidro e a diluição dele (10% é o padrão; 100 é puro). '
        + 'A pizza mostra as classes A–Z do mix; nada sai do aparelho.'),
      ...(aviso ? [el('p', { class: 'banner' }, aviso)] : []),
      busca, el('label', { class: 'dica' }, toggle, ' só os meus vidros'), achados, msg,
      el('label', { class: 'dica' }, 'Concentração no perfume (%) ', conc));

    raiz.replaceChildren(el('p', { class: 'dica' }, 'Baixando os perfis A–Z — é uma vez só, depois fica guardado no aparelho…'));
    const vidrosPromessa = Bancada ? Bancada.carregar('vidros.json').catch(() => null) : Promise.resolve(null);
    Promise.all([carregarPerfis(), vidrosPromessa]).then(([, vd]) => {
      vidros = vd ? vd.vidros : [];
      porMaterial = Bancada ? Bancada.porMaterial(vidros) : new Map();
      if (!vd) toggle.disabled = true;
      desenharLinhas();
      raiz.replaceChildren(cabecalho, listaLinhas, resultado);
      recompute();
    }).catch(e => {
      raiz.replaceChildren(el('div', { class: 'card erro' }, 'Não consegui carregar os perfis A–Z (' + e.message
        + '). Conecte-se à internet uma vez para baixá-los.'),
      el('div', { class: 'linha' }, el('button', { onclick: () => location.reload() }, 'Tentar de novo')));
    });
    return raiz;
  }

  return { usar, calcular, minima, tela, adicionar, carregar, carregarPerfis, TOL, TRACO, CONCENTRACAO_PADRAO, ErroDeUso };
});
