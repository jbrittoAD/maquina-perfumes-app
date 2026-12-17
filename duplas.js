/* Aba DUPLAS (dono, 17/12/2026: "dependendo do TIPO/ESTILO do perfume MUDAM as proporções").
 * As duplas de materiais que o mercado usa, SEPARADAS POR ESTILO, com a proporção típica — tiradas de 25.973
 * fórmulas com fonte (dados/combinacoes.db, feito da caça). Só entram duplas em que os DOIS vidros estão na
 * bancada, então tudo aqui o dono monta hoje.
 *
 * Por que ranquear por FONTES e não por fórmulas: contando fórmulas, o topo vinha tomado por uma única fonte
 * repetida 1.278 vezes com nomes em código. Fonte distinta é o sinal de que a dupla é usada de verdade.
 * A mediana só aparece com 5 fórmulas ou mais, e os quartis dizem onde há consenso e onde cada um faz do seu jeito.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Duplas = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let Bancada = null;
  const usar = b => { Bancada = b; };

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
  const num = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

  // ---------------------------------------------------------------- funções puras (testadas em duplas.test.mjs)
  /* Transforma as linhas cruas ([familia, a, b, fontes, formulas, mediana, p25, p75, n]) em objetos. */
  function lerDuplas(dados) {
    const fam = dados.familias.map(f => f.chave);
    return (dados.duplas || []).map(d => ({
      familia: fam[d[0]], a: d[1], b: d[2], fontes: d[3], formulas: d[4],
      mediana: d[5], p25: d[6], p75: d[7], n: d[8],
    }));
  }

  /* As duplas de uma família, ordenadas por fontes (empate: mais fórmulas), filtradas pelo texto digitado. */
  function daFamilia(duplas, familia, busca = '') {
    const t = busca.trim().toLowerCase();
    return duplas.filter(d => d.familia === familia && (!t || (d.a + ' ' + d.b).toLowerCase().includes(t)))
      .sort((x, y) => y.fontes - x.fontes || y.n - x.n || x.a.localeCompare(y.a, 'pt-BR'));
  }

  /* Gotas inteiras que respeitam a proporção, para abrir no Wizard: a mediana é "A : 1" em PESO. */
  function gotasDaProporcao(mediana, base = 10) {
    const b = Math.max(1, Math.round(base));
    const a = Math.max(1, Math.round(b * mediana));
    return { a, b };
  }

  /* Quão apertado é o consenso: a razão entre os quartis. <= 2 é consenso, > 4 é cada um faz o seu. */
  function consenso(d) {
    if (!d.p25 || !d.p75 || d.p25 <= 0) return null;
    const larg = d.p75 / d.p25;
    return larg <= 2 ? 'consenso apertado' : larg <= 4 ? 'consenso médio' : 'cada fonte faz o seu';
  }

  // ---------------------------------------------------------------- a aba
  function tela(db, abrirNoWizard) {
    const raiz = el('div', {}, el('p', { class: 'dica' }, 'Baixando as duplas por estilo — é uma vez só, depois fica guardado no aparelho…'));
    Promise.all([Bancada.carregar('combinacoes.json'), Bancada.carregar('vidros.json')]).then(([dados, vd]) => {
      const porNome = new Map(vd.vidros.map(v => [v.nome, v]));
      const duplas = lerDuplas(dados);
      if (!duplas.length) {
        raiz.replaceChildren(el('div', { class: 'card' }, el('h2', {}, 'Duplas por estilo'),
          el('p', { class: 'falta' }, dados.nota || 'Sem duplas no pacote.')));
        return;
      }
      let familia = dados.familias[0].chave, busca = '';
      const lista = el('div', {});

      const linha = d => {
        const g = gotasDaProporcao(d.mediana);
        const va = porNome.get(d.a), vb = porNome.get(d.b);
        const cons = consenso(d);
        return el('div', { class: 'vidro' },
          el('div', { class: 'linha' }, el('b', { style: 'flex:1' }, d.a + '  +  ' + d.b),
            el('span', { class: 'badge' }, num(d.mediana) + ' : 1')),
          el('p', { class: 'dica' }, d.fontes + ' fontes diferentes · ' + d.n + ' fórmulas com quantidade'
            + (d.p25 && d.p75 ? ' · metade entre ' + num(d.p25) + ' e ' + num(d.p75) : '') + (cons ? ' · ' + cons : '')),
          va && vb && va.material_id !== null && vb.material_id !== null
            ? el('div', { class: 'linha' }, el('button', {
              onclick: () => abrirNoWizard([
                { material_id: va.material_id, gotas: g.a, dil: va.dil_pct || 100, vidro: va.nome },
                { material_id: vb.material_id, gotas: g.b, dil: vb.dil_pct || 100, vidro: vb.nome }],
              'Dupla “' + d.a + ' + ' + d.b + '” aberta no Wizard na proporção ' + num(d.mediana) + ' : 1 (mediana de ' + d.n + ' fórmulas).')
            }, 'Abrir no Wizard (' + g.a + ' / ' + g.b + ' gotas)'))
            : el('p', { class: 'falta' }, 'Um dos dois não tem vidro na bancada agora.'));
      };

      const desenhar = () => {
        const d = daFamilia(duplas, familia, busca);
        const f = dados.familias.find(x => x.chave === familia);
        lista.replaceChildren(
          el('p', { class: 'dica' }, d.length + ' duplas em ' + f.rotulo.toLowerCase() + ' — de ' + f.formulas
            + ' fórmulas desse estilo, vindas de ' + f.fontes + ' fontes.'),
          ...d.map(linha));
        if (!d.length) lista.append(el('p', { class: 'falta' }, 'Nada com esse texto nesta família.'));
      };

      const botoes = dados.familias.map(f => el('button', {
        class: f.chave === familia ? '' : 'sec',
        onclick: ev => {
          familia = f.chave;
          [...ev.target.parentNode.children].forEach(b => { b.className = b === ev.target ? '' : 'sec'; });
          desenhar();
        },
      }, f.rotulo));
      const campo = el('input', { type: 'search', placeholder: 'Filtrar por material (nome da etiqueta)', 'aria-label': 'Filtrar duplas',
        oninput: e => { busca = e.target.value; desenhar(); } });

      raiz.replaceChildren(
        el('div', { class: 'card' }, el('h2', {}, 'Duplas por estilo'),
          el('p', { class: 'dica' }, 'O que o mercado usa junto, separado por estilo de perfume, com a proporção em PESO. '
            + 'Só duplas em que os dois vidros estão na sua bancada. A mesma dupla muda de proporção conforme o estilo: '
            + 'Cumarina + Vanilina é 5 : 1 no fougère e 0,43 : 1 no gourmand.'),
          el('p', { class: 'dica' }, 'Ordenado por quantas FONTES diferentes usam a dupla — não por quantas fórmulas, '
            + 'que uma fonte só repetida inflaria. A mediana só aparece com 5 fórmulas ou mais.'),
          el('div', { class: 'linha' }, ...botoes), campo),
        lista);
      desenhar();
    }).catch(e => {
      raiz.replaceChildren(el('div', { class: 'card erro' }, 'Não consegui carregar as duplas (' + e.message + '). Conecte-se à internet uma vez para baixá-las.'),
        el('div', { class: 'linha' }, el('button', { onclick: () => location.reload() }, 'Tentar de novo')));
    });
    return raiz;
  }

  return { usar, lerDuplas, daFamilia, gotasDaProporcao, consenso, tela };
});
