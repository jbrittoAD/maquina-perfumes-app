/* Aba BANCADA (docs/13 itens 8–10): os vidros do autor pelo NOME DA ETIQUETA, por família → nota, com a diluição, as fitas
 * (pescoço = família, fundo = nota), a mini-barra A–Z do perfis.json e o selo da bancada ("testado pelo nariz" só com
 * registro de data e fonte; o resto "em validação"). Tocar num vidro põe ele no Wizard com a diluição já preenchida.
 *
 * Também é daqui o que o Wizard e o cartão da receita usam: a carga preguiçosa dos JSONs da bancada (vidros, sinergias,
 * olfactionary — buscados só quando pedem, guardados pelo service worker) e os "pares que somam / que brigam" dos
 * materiais presentes, cada um com a fonte na tela (só apresentação: o motor não muda).
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Bancada = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const cache = new Map();
  /* Uma busca por arquivo por sessão; falhou (sem rede e sem cache), a próxima tentativa busca de novo. */
  function carregar(nome) {
    if (!cache.has(nome)) {
      cache.set(nome, fetch(nome).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .catch(e => { cache.delete(nome); throw e; }));
    }
    return cache.get(nome);
  }

  // As 8 cores de fita que existem na bancada (não há roxo); o tom é só para o chip na tela.
  const CORES_FITA = { 'verde fraco': '#9bd67a', 'verde forte': '#1f8a3a', rosa: '#ff8fb8', vermelho: '#d62828', laranja: '#ff8c1a',
    amarelo: '#ffd60a', cinza: '#8a8a8a', 'azul forte': '#1d4ed8' };
  const ORDEM_NOTA = ['saída', 'coração', 'fundo'];

  const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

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

  // ---------------------------------------------------------------- funções puras (testadas em bancada.test.mjs)
  function porMaterial(vidros) {
    const m = new Map();
    for (const v of vidros) if (v.material_id !== null) m.set(v.material_id, [...(m.get(v.material_id) || []), v]);
    return m;
  }

  const seloDe = vs => (vs.some(v => v.selo === 'testado') ? 'testado' : 'em_validacao');

  function filtrar(vidros, consulta) {
    const q = semAcento(consulta);
    if (!q) return vidros;
    return vidros.filter(v => semAcento([v.nome, v.fam, v.nota, v.dil].join(' ')).includes(q));
  }

  /* família (alfabética, "sem família" no fim) → nota (saída, coração, fundo, sem nota) → vidros por nome */
  function agrupar(vidros) {
    const fams = new Map();
    for (const v of vidros) {
      const f = v.fam || 'sem família';
      if (!fams.has(f)) fams.set(f, new Map());
      const notas = fams.get(f), n = v.nota || 'sem nota';
      notas.set(n, [...(notas.get(n) || []), v]);
    }
    const ordemNota = n => (ORDEM_NOTA.includes(n) ? ORDEM_NOTA.indexOf(n) : ORDEM_NOTA.length);
    return [...fams.entries()]
      .sort(([a], [b]) => (a === 'sem família') - (b === 'sem família') || a.localeCompare(b, 'pt'))
      .map(([f, notas]) => [f, [...notas.entries()].sort(([a], [b]) => ordemNota(a) - ordemNota(b))
        .map(([n, vs]) => [n, [...vs].sort((x, y) => x.nome.localeCompare(y.nome, 'pt'))])]);
  }

  /* Os pares dos materiais PRESENTES (ids). Soma: grupo do seed com 2+ membros presentes (o porquê e a fonte do grupo).
   * Briga: a regra par de seed/regras_quimicas.json — um material de cada grupo químico, materiais diferentes. */
  function paresPresentes(ids, sin, materiais) {
    const presentes = new Set(ids);
    const somam = [];
    for (const g of sin.somas) {
      const membros = [], vistos = new Set();
      for (const [id, papel, porque] of g.membros) {
        if (presentes.has(id) && !vistos.has(id)) { vistos.add(id); membros.push({ id, papel, porque: porque || null }); }
      }
      if (membros.length >= 2) somam.push({ id: g.id, nome: g.nome, origem: g.origem, porque: g.porque, fonte: sin.fontes[g.fonte], membros });
    }
    somam.sort((a, b) => b.membros.length - a.membros.length || a.nome.localeCompare(b.nome, 'pt'));
    const grupos = new Map(materiais.map(m => [m.id, m.grupos || []]));
    const brigam = [];
    for (const r of sin.brigas) {
      const a = ids.filter(id => (grupos.get(id) || []).includes(r.a.grupo));
      const b = ids.filter(id => (grupos.get(id) || []).includes(r.b.grupo));
      if (a.length && b.length && new Set([...a, ...b]).size > 1) brigam.push({ id: r.id, titulo: r.titulo, porque: r.porque, fonte: r.fonte, a, b, rotulos: [r.a.rotulo, r.b.rotulo] });
    }
    return { somam, brigam };
  }

  // ---------------------------------------------------------------- pedaços de tela
  function chipSelo(selo) {
    if (selo === 'testado') return el('span', { class: 'chip ok selo' }, 'testado pelo nariz');
    if (selo === 'em_validacao') return el('span', { class: 'chip atencao selo' }, 'nariz: em validação');
    return '';
  }

  /* Item 16: material que entrou pela cadeia do material novo e o dono ainda não validou (perfis.json, status). */
  const materialEmValidacao = perfil => Boolean(perfil && perfil.status === 'em_validacao');
  function chipMaterialNovo(perfil) {
    return materialEmValidacao(perfil) ? el('span', { class: 'chip atencao material-novo' }, 'material novo: em validação') : '';
  }

  function chipFita(cor) {
    const hex = CORES_FITA[cor];
    return el('span', { class: 'chip fita' }, el('i', { class: 'fita-cor', style: 'background:' + (hex || 'transparent') }), cor);
  }

  function miniBarra(abc, classes) {
    const cor = new Map(classes.map(c => [c.letra, c.cor]));
    const barra = el('div', { class: 'mini-az', role: 'img', 'aria-label': 'Perfil A–Z: ' + abc.map(([l, p]) => l + ' ' + Math.round(p) + '%').join(', ') });
    for (const [letra, pct] of abc) {
      const c = cor.get(letra);
      barra.append(el('i', { title: letra + ' ' + Math.round(pct) + '%', style: 'width:' + pct + '%;background:' + (c || 'transparent') + (c ? '' : ';outline:1px dashed var(--mut)') }));
    }
    return el('div', { class: 'mini-az-linha' }, barra, el('small', {}, abc.slice(0, 3).map(([l, p]) => l + ' ' + Math.round(p) + '%').join(' · ')));
  }

  /* O conteúdo de "pares que somam / que brigam" (Wizard e cartão da receita): cada par com a fonte, e o aviso de hipótese. */
  function conteudoPares({ somam, brigam }, nomeDe) {
    const nomes = ids => ids.map(nomeDe).join(', ');
    // fonte pelo NOME + data, sem link (adendo 18/12 + r5: a saída não traz URL de fonte fora da whitelist; loja não sai)
    const fonteLink = f => el('li', {}, (f.fonte || (f.url ? new URL(f.url).hostname.replace(/^www\./, '') : '?'))
      + ' (visto em ' + f.visto_em.split('-').reverse().join('/') + '): “' + f.trecho + '”');
    const brigas = brigam.map(b => el('div', { class: 'cuidado atencao par-briga' },
      el('b', {}, 'Brigam: ' + b.titulo), el('div', {}, nomes(b.a) + ' × ' + nomes(b.b) + ' (' + b.rotulos.join(' × ') + ').'),
      el('div', { class: 'dica' }, b.porque), el('details', {}, el('summary', {}, 'Fonte'), el('ul', {}, ...b.fonte.map(fonteLink)))));
    const somas = somam.map(s => el('div', { class: 'cuidado par-soma' },
      el('b', {}, 'Somam em “' + s.nome + '” (' + (s.origem === 'faceta' ? 'faceta da biblioteca' : 'acorde próprio') + ')'),
      el('div', {}, s.membros.map(m => nomeDe(m.id) + ' (' + m.papel + ')').join(' + ') + '.'),
      el('div', { class: 'dica' }, s.porque),
      ...s.membros.filter(m => m.porque).map(m => el('div', { class: 'dica' }, nomeDe(m.id) + ': ' + m.porque)),
      el('div', { class: 'dica fonte' }, 'Fonte: ' + s.fonte)));
    if (!brigas.length && !somas.length) return [el('p', { class: 'dica' }, 'Nenhum par com fonte entre estes materiais.')];
    return [...brigas, ...somas,
      ...(somas.length ? [el('p', { class: 'dica' }, 'As somas são hipótese até cheirar: vêm de seeds que se declaram assim, não de bancada.')] : [])];
  }

  function blocoPares(pares, nomeDe) {
    return el('details', { class: 'pares', open: pares.brigam.length > 0 },
      el('summary', {}, 'Pares que somam e que brigam (' + (pares.somam.length + pares.brigam.length) + ')'), ...conteudoPares(pares, nomeDe));
  }

  /* Ensaios de amostra do ateliê (item 10, issue #64): o ensaios.json da saída --atelie traz os
   * ensaios PUBLICADOS pela ponte que não têm vidro próprio — nunca entram no cartão de um vidro
   * arbitrário. Na saída pública e na de desenvolvimento o arquivo não existe: a seção some. */
  function linhaEnsaio(e) {
    return (e.data || '').split('-').reverse().join('/') + ' — ' + (e.texto || ('nota ' + e.nota_0_3 + '/3 em ' + e.tempo + ' na ' + e.meio)) + ' (' + e.fonte + ')';
  }

  function secaoEnsaios(ensaios) {
    return el('div', { class: 'card' }, el('h2', {}, 'Ensaios de amostra'),
      el('p', { class: 'dica' }, 'Amostras do ateliê sem vidro próprio: o registro publicado pela ponte do Ateliê, com data, texto e fonte.'),
      el('ul', {}, ...ensaios.map(e => el('li', {}, linhaEnsaio(e)))));
  }

  /* A linha que o vidro manda ao Wizard: a diluição anotada na etiqueta, ou vazia (o Wizard pede a escolha), nunca
   * um valor presumido (#192 item 1). */
  function linhaDoVidro(v, materialId) {
    const dil = v.dil_pct > 0 ? v.dil_pct : null;
    return { material_id: materialId, gotas: null, dil, dil_origem: dil ? 'vidro' : null, vidro: v.nome };
  }

  // ---------------------------------------------------------------- a aba
  /* `db` é o Motor.Banco; `aoAdicionar(linha)` põe o vidro no Wizard e troca de aba. */
  function tela(db, aoAdicionar) {
    const raiz = el('div', {}, el('p', { class: 'dica' }, 'Baixando os vidros da bancada — é uma vez só, depois fica guardado no aparelho…'));
    Promise.all([carregar('vidros.json'), carregar('perfis.json')]).then(([vd, perfis]) => {
      const filtro = el('input', { type: 'search', placeholder: 'Filtrar vidros (nome, família, nota)', 'aria-label': 'Filtrar vidros da bancada' });
      const lista = el('div', { class: 'bancada-lista' });
      const contagem = el('p', { class: 'dica' });
      const testados = vd.vidros.filter(v => v.selo === 'testado').length;
      function cartaoVidro(v) {
        const banco = v.material_id !== null && db.materiais.has(v.material_id) ? db.materiais.get(v.material_id) : null;
        const perfil = banco ? perfis.materiais[String(v.material_id)] : null;
        const fitas = [...(v.pesc.length ? [el('span', { class: 'dica' }, 'pescoço'), ...v.pesc.map(chipFita)] : []),
          ...(v.fundo ? [el('span', { class: 'dica' }, 'fundo'), chipFita(v.fundo)] : [])];
        const registros = v.registros.length
          ? el('ul', {}, ...v.registros.map(r => el('li', {}, r.data.split('-').reverse().join('/') + ' — ' + r.observacao + ' ', el('small', {}, '(' + r.fonte + ')'))))
          : el('p', { class: 'dica' }, 'Nenhum registro de bancada ainda: o que o app diz deste material é dado de catálogo.');
        return el('div', { class: 'vidro bancada-vidro' },
          el('div', { class: 'linha' },
            el('button', { class: 'bancada-vidro-nome', disabled: !banco, 'aria-label': 'Pôr ' + v.nome + ' no Wizard',
              onclick: () => aoAdicionar(linhaDoVidro(v, banco.id)) },
            el('b', {}, v.nome), ' ', el('small', {}, v.dil || 'diluição não anotada')),
            chipSelo(v.selo), chipMaterialNovo(perfil)),
          fitas.length ? el('div', { class: 'linha fitas' }, ...fitas) : '',
          !banco ? el('p', { class: 'falta' }, 'não encontrado no banco: não entra no Wizard')
            : perfil && perfil.abc.length ? miniBarra(perfil.abc, perfis.classes)
              : el('p', { class: 'dica' }, 'perfil A–Z em validação'),
          el('details', {}, el('summary', {}, 'Detalhes'),
            banco ? el('p', { class: 'dica' }, 'No banco: ' + banco.nome + (banco.cas ? ' · CAS ' + banco.cas : '')) : '',
            el('h3', {}, 'Bancada'), registros));
      }

      function desenhar() {
        const vs = filtrar(vd.vidros, filtro.value);
        contagem.textContent = vs.length + ' de ' + vd.vidros.length + ' vidros';
        lista.replaceChildren(...agrupar(vs).map(([fam, notas]) => el('section', { class: 'bancada-familia' },
          el('h2', {}, fam + ' ', el('small', {}, '(' + notas.reduce((n, [, x]) => n + x.length, 0) + ')')),
          ...notas.map(([nota, xs]) => el('div', {}, el('h3', {}, nota), ...xs.map(cartaoVidro))))));
        if (!vs.length) lista.append(el('p', { class: 'dica' }, 'Nenhum vidro com esse filtro.'));
      }
      filtro.oninput = desenhar;
      raiz.replaceChildren(el('div', { class: 'card' }, el('h2', {}, 'Bancada'),
        el('p', { class: 'dica' }, 'Os vidros da bancada do autor, pelo nome da etiqueta, com a diluição e as fitas (pescoço = família, fundo = nota). '
          + 'Toque num vidro para pôr no Wizard com a diluição da etiqueta; sem diluição anotada, o Wizard pede que você escolha.'),
        el('p', { class: 'dica' }, testados + ' vidros têm “testado pelo nariz”: registro com data e fonte, nota pessoal da bancada do autor — não é regra. '
          + 'Os outros ficam “em validação”.'),
        filtro, contagem), lista);
      desenhar();
      // Só o pacote do Ateliê com bancada anuncia este arquivo. A seção fica fora da lista filtrada.
      if (vd.ensaios) carregar('ensaios.json').then(es => {
        if (es.ensaios.length) raiz.append(secaoEnsaios(es.ensaios));
      }).catch(() => raiz.append(el('p', { class: 'erro' }, 'Não consegui carregar os ensaios de amostra.')));
    }).catch(e => {
      raiz.replaceChildren(el('div', { class: 'card erro' }, 'Não consegui carregar os vidros (' + e.message + '). Conecte-se à internet uma vez para baixá-los.'),
        el('div', { class: 'linha' }, el('button', { onclick: () => location.reload() }, 'Tentar de novo')));
    });
    return raiz;
  }

  return { carregar, linhaDoVidro, porMaterial, seloDe, filtrar, agrupar, paresPresentes, chipSelo, materialEmValidacao, chipMaterialNovo, miniBarra, conteudoPares, blocoPares, tela, semAcento, CORES_FITA, linhaEnsaio };
});
