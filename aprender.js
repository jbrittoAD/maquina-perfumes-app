/* Aba APRENDER (docs/13 itens 11–12): as 26 classes do ABC (cor, descrição, o vidro da bancada que melhor representa cada
 * letra, os termos do glossário que levam a ela) e os acordes do Olfactionary (caps. 26, 51, 64 e 67, CC BY-SA 4.0), cada um
 * com a fonte, os ingredientes (em partes do capítulo) ligados aos vidros — com "abrir no Wizard".
 *
 * Os acordes moram aqui (e não na Bancada) porque são conteúdo de curso com crédito; a Bancada é o inventário.
 * As partes do capítulo são em PESO. Só viram gotas ESTIMADAS quando o pacote traz a receita com a procedência
 * (`receita.estimativa`: a contagem do dono, 140 gotas em 5 ml, acorde completo e todos os vidros em etanol a 1%, 10%
 * ou 50% — #192, rodada 2). Sem ela, nada de gota ≈ grama: o acorde vai ao Wizard com os vidros e as gotas vazias.
 * Referência de classe = o vidro com perfil de MAIOR % naquela letra; letra sem vidro diz isso, nada é inventado.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Aprender = fabrica();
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
  const fmt = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const gotas = n => n + (n === 1 ? ' gota' : ' gotas');
  const SEM_CONVERSAO = 'o capítulo dá partes em peso e o pacote não traz a procedência da gota estimada';
  /* A receita em gotas que vale: só a estimada com procedência. Receita de pacote antigo (gota ≈ grama) é ignorada. */
  const receitaEstimada = a => (a.receita && Array.isArray(a.receita.gotas) && a.receita.estimativa ? a.receita : null);
  const rotuloDa = (r, vidros) => r.estimativa.rotulo
    + (r.vidros.some(n => (vidros.get(n) || {}).dil_pct === 50) ? ' ' + r.estimativa.rotulo_50 : '');

  // ---------------------------------------------------------------- funções puras (testadas em bancada.test.mjs)
  /* Para cada letra, os vidros com perfil ordenados pela % daquela letra (maior primeiro; empate pelo nome). */
  function referencias(classes, vidros, perfis, quantos = 3) {
    const out = {};
    for (const { letra } of classes) {
      const cand = [];
      for (const v of vidros) {
        if (v.material_id === null) continue;
        const p = perfis.materiais[String(v.material_id)];
        const par = p && p.abc.find(([l]) => l === letra);
        if (par) cand.push({ vidro: v.nome, pct: par[1] });
      }
      cand.sort((a, b) => b.pct - a.pct || a.vidro.localeCompare(b.vidro, 'pt'));
      out[letra] = cand.slice(0, quantos);
    }
    return out;
  }

  /* As letras principais (1ª do perfil) dos vidros de cada acorde: é por elas que a classe aponta para o acorde. */
  function letrasDoAcorde(acorde, porNome, perfis) {
    const letras = new Set();
    for (const it of acorde.itens || []) {
      const v = it.vidro && porNome.get(it.vidro);
      const p = v && v.material_id !== null ? perfis.materiais[String(v.material_id)] : null;
      if (p && p.abc.length) letras.add(p.abc[0][0]);
    }
    return [...letras].sort();
  }

  /* O que vai para o Wizard: os vidros do acorde que têm material no banco, com a diluição anotada do vidro (ou vazia) e
   * as gotas da receita ESTIMADA com a procedência gravada na linha; sem receita estimada, sem gotas. O resto é listado
   * como fora. `semDiluicao` nomeia os vidros cuja diluição a pessoa precisa escolher no Wizard. */
  function linhasParaWizard(acorde, porNome) {
    const linhas = [], fora = [], semDiluicao = [];
    const r = receitaEstimada(acorde);
    const proc = r ? { ...r.estimativa, rotulo: rotuloDa(r, porNome) } : null;
    for (const it of acorde.itens || []) {
      const v = it.vidro && porNome.get(it.vidro);
      if (v && v.material_id !== null) {
        const dil = v.dil_pct > 0 ? v.dil_pct : null;
        if (!dil) semDiluicao.push(v.nome);
        const g = r ? r.gotas[r.vidros.indexOf(v.nome)] : undefined;
        linhas.push({ material_id: v.material_id, gotas: Number.isInteger(g) ? g : null, dil, dil_origem: dil ? 'vidro' : null, vidro: v.nome,
          ...(Number.isInteger(g) ? { gotas_procedencia: proc } : {}) });
      } else {
        fora.push(it.vidro ? it.vidro + ' (vidro sem material no banco)' : it.nome_pt + (it.tipo === 'classe' ? ' (genérico)' : ' (sem vidro)'));
      }
    }
    return { linhas, fora, semDiluicao };
  }

  /* O aviso que o Wizard mostra quando o acorde abre: de onde veio, o que ficou de fora e o que falta escolher. */
  function avisoDoWizard(acorde, p) {
    const est = p.linhas.find(l => l.gotas_procedencia);
    return 'Acorde “' + acorde.nome + '” (Olfactionary, cap. ' + acorde.capitulo + ') aberto no Wizard'
      + (est ? ', com gotas estimadas. ' + est.gotas_procedencia.rotulo
        : ', sem gotas: ' + (acorde.sem_receita || SEM_CONVERSAO) + '.')
      + (p.fora.length ? ' Ficaram de fora: ' + p.fora.join(', ') + '.' : '')
      + (p.semDiluicao.length ? ' Escolha a diluição de: ' + p.semDiluicao.join(', ') + '.' : '');
  }

  // ---------------------------------------------------------------- a aba
  function tela(db, abrirNoWizard) {
    const raiz = el('div', {}, el('p', { class: 'dica' }, 'Baixando o material de estudo — é uma vez só, depois fica guardado no aparelho…'));
    Promise.all([Bancada.carregar('perfis.json'), Bancada.carregar('vidros.json'), Bancada.carregar('olfactionary.json')]).then(([perfis, vd, olf]) => {
      const porNome = new Map(vd.vidros.map(v => [v.nome, v]));
      const refs = referencias(perfis.classes, vd.vidros, perfis);
      const letras = new Map(olf.acordes.map(a => [a.id, letrasDoAcorde(a, porNome, perfis)]));

      const classes = perfis.classes.map(c => {
        const termos = (perfis.glossario || {})[c.letra] || [];
        const acordes = olf.acordes.filter(a => letras.get(a.id).includes(c.letra));
        const ref = refs[c.letra];
        return el('div', { class: 'vidro aprender-classe', id: 'classe-' + c.letra },
          el('div', { class: 'linha' },
            el('span', { class: 'wizard-swatch', style: c.cor ? 'background:' + c.cor + ';border:1px solid var(--bd)' : 'background:transparent;border:1.5px dashed var(--mut)' }),
            el('b', {}, c.letra + ' — ' + c.classe)),
          el('p', { class: 'dica' }, c.descricao),
          ref.length
            ? el('p', {}, 'Referência na bancada: ', ...ref.map((r, i) => el('span', {}, (i ? ', ' : '') + r.vidro + ' (' + c.letra + ' ' + fmt(r.pct) + '%)')))
            : el('p', { class: 'falta' }, 'Nenhum vidro da bancada representa esta classe hoje.'),
          termos.length ? el('details', {}, el('summary', {}, 'Glossário (' + termos.length + ' termos)'), el('p', { class: 'dica' }, termos.join(', '))) : '',
          acordes.length ? el('p', { class: 'dica' }, 'Acordes do Olfactionary com esta classe: ',
            ...acordes.map((a, i) => el('span', {}, i ? ', ' : '', el('a', { href: '#' + a.id }, a.nome)))) : '');
      });

      const acordes = olf.acordes.map(a => {
        const estado = it => it.vidro ? 'vidro ' + it.vidro + ' (' + (it.dil || '?') + ')' + (it.material_id === null ? ' · não encontrado no banco' : '')
          : it.tipo === 'classe' ? 'genérico: o capítulo não nomeia o material'
            : it.material_id !== null && it.material_id !== undefined ? 'sem vidro (está no banco: ' + db.nome(it.material_id) + ')' : 'sem vidro · não está no banco';
        const tabela = a.itens ? el('table', {}, el('tbody', {}, ...a.itens.map(it => el('tr', {},
          el('td', {}, it.nome_pt + (it.traco_no_capitulo ? ' (traço)' : ''), it.observacao ? el('div', { class: 'dica' }, it.observacao) : ''),
          el('td', {}, fmt(it.partes) + '%'), el('td', { class: 'dica' }, estado(it)))))) : '';
        // Só a receita estimada com procedência mostra gotas; pacote antigo em cache (gota ≈ grama) não mostra nenhuma.
        const r = receitaEstimada(a);
        const receita = a.faixa ? el('p', { class: 'dica' }, 'Sem receita: ' + a.sem_receita + '.')
          : !r ? el('p', { class: 'falta' }, 'Receita em gotas suspensa: ' + (a.sem_receita || SEM_CONVERSAO) + '.')
            : el('div', {}, el('table', { class: 'olf-receita' }, el('tbody', {}, ...r.vidros.map((v, i) => el('tr', {}, el('td', {}, v),
              el('td', {}, Number.isInteger(r.gotas[i]) ? '≈ ' + gotas(r.gotas[i]) : String(r.gotas[i]))))),
              el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), el('td', {}, '≈ ' + gotas(r.total))))),
              el('p', { class: 'dica' }, rotuloDa(r, porNome)));
        const paraWizard = linhasParaWizard(a, porNome);
        return el('div', { class: 'card olf-acorde', id: a.id },
          el('h3', {}, a.nome),
          // fonte pelo nome, sem link (adendo 18/12 + r5: a saída não traz URL de fonte fora da whitelist)
          el('p', { class: 'dica' }, a.capitulo_titulo + ' · ' + (a.fonte || (a.url ? new URL(a.url).hostname.replace(/^www\./, '') : 'olfactionary.com'))
            + ' · ' + (olf.licenca_fonte || (olf.licenca_url ? new URL(olf.licenca_url).hostname.replace(/^www\./, '') : '')) + ' ' + a.licenca),
          el('p', { class: 'dica' }, 'No capítulo (em peso): ' + a.texto_do_capitulo + '.'),
          tabela,
          el('h3', {}, 'Receita com os vidros da bancada'), receita,
          paraWizard.semDiluicao.length ? el('p', { class: 'falta' }, 'Diluição não anotada (escolha no Wizard): ' + paraWizard.semDiluicao.join(', ') + '.') : '',
          paraWizard.linhas.length ? el('div', { class: 'linha' }, el('button', { onclick: () => abrirNoWizard(paraWizard.linhas, avisoDoWizard(a, paraWizard)) },
          receitaEstimada(a) ? 'Abrir no Wizard (≈ gotas estimadas)' : 'Abrir no Wizard (sem gotas)')) : el('p', { class: 'dica' }, 'Nada deste acorde entra no Wizard: nenhum vidro com material no banco.'));
      });

      raiz.replaceChildren(
        el('div', { class: 'card' }, el('h2', {}, 'Aprender'),
          el('p', { class: 'dica' }, 'As 26 classes do ABC of Perfumery com o vidro da bancada que melhor representa cada uma, os termos que levam a cada letra e os acordes do Olfactionary.'),
          el('p', {}, el('a', { href: '#aprender-classes' }, 'Classes A–Z'), ' · ', el('a', { href: '#aprender-olfactionary' }, 'Acordes do Olfactionary'))),
        el('div', { class: 'card', id: 'aprender-classes' }, el('h2', {}, 'As 26 classes'), ...classes),
        el('div', { id: 'aprender-olfactionary' }, el('div', { class: 'card' }, el('h2', {}, 'Acordes do Olfactionary'),
          el('p', { class: 'dica' }, olf.acordes.length + ' esqueletos dos capítulos 26, 51, 64 e 67 — o próprio curso avisa: ' + olf.aviso_do_capitulo + '. '
            + 'Conteúdo ' + olf.licenca + (olf.licenca_fonte ? ' (' + olf.licenca_fonte + ')' : '') + '.')), ...acordes));
    }).catch(e => {
      raiz.replaceChildren(el('div', { class: 'card erro' }, 'Não consegui carregar o material de estudo (' + e.message + '). Conecte-se à internet uma vez para baixá-lo.'),
        el('div', { class: 'linha' }, el('button', { onclick: () => location.reload() }, 'Tentar de novo')));
    });
    return raiz;
  }

  return { usar, referencias, letrasDoAcorde, linhasParaWizard, avisoDoWizard, tela };
});
