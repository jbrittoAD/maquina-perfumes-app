/* Aba DUPLAS (dono, 17/12/2026: "dependendo do TIPO/ESTILO do perfume MUDAM as proporções").
 * As duplas de materiais que o mercado usa, SEPARADAS POR ESTILO, com a proporção típica — tiradas de 25.973
 * fórmulas com fonte (dados/combinacoes.db, feito da caça). Só entram duplas em que os DOIS vidros estão na
 * bancada, então tudo aqui o dono monta hoje.
 *
 * Por que ranquear por FONTES e não por fórmulas: contando fórmulas, o topo vinha tomado por uma única fonte
 * repetida 1.278 vezes com nomes em código. Fonte distinta é o sinal de que a dupla é usada de verdade.
 * A mediana só aparece com 5 fórmulas ou mais, e os quartis dizem onde há consenso e onde cada um faz do seu jeito.
 *
 * Cada mediana é de UM grupo de unidade (peso, partes, % da fórmula, gotas, volume…): a razão de uma fórmula
 * em gramas não se junta com a de outra em gotas. O pacote (versão 3) declara o grupo de cada dupla em `grupo`
 * e quantas razões ela tem em cada grupo em `grupos`; a tela diz em que unidade a proporção foi medida.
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
  /* Uma razão na tela e no aviso do Wizard (revisão 2 da 3.3, achado 1): com duas casas fixas a mediana 0,003 : 1
   * aparecia como 0 : 1. De 1 para cima vão até 2 casas; abaixo de 1, 3 algarismos significativos. Nos dois casos
   * o número lido de volta fica a no máximo 0,5% do publicado, e uma razão positiva nunca vira zero. */
  function razao(n) {
    const x = Number(n);
    if (!(x > 0) || !Number.isFinite(x)) return num(x);
    return x >= 1 ? num(x) : x.toLocaleString('pt-BR', { maximumSignificantDigits: 3 });
  }

  // ---------------------------------------------------------------- funções puras (testadas em duplas.test.mjs)
  /* Transforma as linhas cruas em objetos, lendo os campos pela ordem declarada em
   * dados.campos — versão 2 do pacote traz a_id/b_id (ids dos materiais) depois de a/b; a versão 3
   * acrescenta no fim `grupo` (o grupo de unidade da mediana) e `grupos` ({grupo: nº de razões});
   * as versões anteriores continuam legíveis (sem grupo declarado). */
  function lerDuplas(dados) {
    const fam = dados.familias.map(f => f.chave);
    const campos = dados.campos || ['familia', 'a', 'b', 'fontes', 'formulas', 'mediana', 'p25', 'p75', 'n'];
    return (dados.duplas || []).map(d => {
      const o = {};
      campos.forEach((c, i) => { o[c] = d[i]; });
      o.familia = fam[o.familia];
      // Um pacote incompleto não pode ser tratado como versão 1 e trocar IDs por etiquetas.
      if (dados.versao >= 2 && (o.a_id == null || o.b_id == null)) throw new Error('Dupla sem IDs de material');
      if (dados.versao >= 3 && !o.grupo) throw new Error('Dupla sem grupo de unidade');
      return o;
    });
  }

  /* As duplas de uma família, ordenadas por fontes (empate: mais fórmulas), filtradas pelo texto digitado. */
  function daFamilia(duplas, familia, busca = '') {
    const t = busca.trim().toLowerCase();
    return duplas.filter(d => d.familia === familia && (!t || (d.a + ' ' + d.b).toLowerCase().includes(t)))
      .sort((x, y) => y.fontes - x.fontes || y.n - x.n || x.a.localeCompare(y.a, 'pt-BR'));
  }

  /* Como a tela diz em que unidade a proporção foi medida. Pacote sem grupo (versões 1 e 2): nada.
   * O rótulo sai SÓ desta tabela (os identificadores controlados do exportador, analise/quantidade.py): a tela nunca
   * repete texto do pacote como unidade (revisão 3 da 3.3, achado 2 — a unidade fora do mapa é texto livre da fonte). */
  const GRUPOS = { peso: 'em peso', volume: 'em volume', gotas: 'em gotas', partes: 'em partes',
    pct: 'em % da fórmula', partes_por_mil: 'em partes por mil', oz: 'em onças', fl_oz: 'em onças fluidas',
    lb: 'em libras', dr: 'em dracmas', fl_dr: 'em dracmas fluidas', minims: 'em mínimos', pint: 'em pintas',
    liang: 'em liang (两)', qian: 'em qian (钱)', cmc: 'em cmc', grain: 'em grãos', gr: 'em grãos' };
  function rotuloGrupo(grupo) {
    if (!grupo) return '';
    return Object.prototype.hasOwnProperty.call(GRUPOS, grupo) ? GRUPOS[grupo] : 'numa unidade fora do mapa';
  }

  /* Grupos cuja razão vira gotas no Wizard sem medida nenhuma: só a própria gota (a unidade do Wizard). Os grupos de
   * MASSA (peso, partes, % e partes por mil da fórmula) viram gotas ESTIMADAS só com a procedência da gota estimada
   * (vidros.json `gota_estimada`: a contagem do dono, 140 gotas em 5 ml) e os dois vidros em etanol a 1%, 10% ou 50%
   * (#192, rodada 2). Gota ≈ grama continua proibida. Volume, unidade fora do mapa e as imperiais/antigas não têm
   * conversão. Pacote sem grupo (versões 1 e 2) não diz a unidade: nada vira gotas. Sem conversão, a mediana vai só
   * como referência e o Wizard abre com as gotas vazias. */
  const VIRA_GOTAS = new Set(['gotas']);
  const MASSA = new Set(['peso', 'partes', 'pct', 'partes_por_mil']);
  const aptoEstimativa = (v, est) => Boolean(est) && v.solvente === est.solvente && est.diluicoes.includes(v.dil_pct);
  /* A procedência que a linha leva ao Wizard e fica no rascunho: a medição e o rótulo que a tela mostra. */
  const procedenciaEstimada = (est, vidros) => ({ ...est, rotulo: est.rotulo + (vidros.some(v => v.dil_pct === 50) ? ' ' + est.rotulo_50 : '') });
  const TOLERANCIA = 0.05;     // erro relativo máximo entre a proporção pedida e a das gotas inteiras
  const MAX_GOTAS = 200;       // por vidro: acima disso a proporção não cabe numa montagem de bancada

  /* Gotas inteiras {a, b} com a/b = r dentro da TOLERANCIA, no máximo MAX_GOTAS de cada vidro; null quando
   * não cabe. Primeiro tenta `base` gotas do segundo vidro; senão, o par de menor soma que respeita r. */
  function gotasDaProporcao(r, base = 10) {
    if (!(r > 0) || !Number.isFinite(r)) return null;
    const cabe = (a, b) => a >= 1 && a <= MAX_GOTAS && b <= MAX_GOTAS && Math.abs(a / b - r) <= TOLERANCIA * r;
    const b0 = Math.max(1, Math.round(base));
    if (cabe(Math.round(b0 * r), b0)) return { a: Math.round(b0 * r), b: b0 };
    let melhor = null;
    for (let b = 1; b <= MAX_GOTAS; b++) {
      const a = Math.round(b * r);
      if (cabe(a, b) && (!melhor || a + b < melhor.a + melhor.b)) melhor = { a, b };
    }
    return melhor;
  }

  /* Quão apertado é o consenso: a razão entre os quartis. <= 2 é consenso, > 4 é cada um faz o seu. */
  function consenso(d) {
    if (!d.p25 || !d.p75 || d.p25 <= 0) return null;
    const larg = d.p75 / d.p25;
    return larg <= 2 ? 'consenso apertado' : larg <= 4 ? 'consenso médio' : 'cada fonte faz o seu';
  }

  /* Os textos da linha de uma dupla na aba: a razão no selo e a linha de detalhe (fontes, fórmulas, unidade, quartis,
   * consenso). Fora da tela para o teste ler o que a pessoa lê. */
  function textosDupla(d) {
    const cons = consenso(d);
    const medida = rotuloGrupo(d.grupo);
    return {
      selo: razao(d.mediana) + ' : 1',
      detalhe: d.fontes + ' fontes diferentes · ' + d.n + ' fórmulas com quantidade' + (medida ? ' ' + medida : '')
        + (d.p25 && d.p75 ? ' · metade entre ' + razao(d.p25) + ' e ' + razao(d.p75) : '') + (cons ? ' · ' + cons : ''),
    };
  }

  /* O exemplo da dica "a mesma dupla muda de proporção conforme o estilo" sai DOS DADOS carregados, nunca de um número
   * escrito no código, que fica velho quando o banco é refeito (revisão 6 da 3.3: o texto fixo trazia a proporção do
   * gourmand de antes das medianas por grupo, e o build já media outra, em partes). A dupla é Cumarina (26) + Vanilina (35),
   * por id, no fougère e no gourmand, com a unidade de cada mediana. Sem a mediana nos dois estilos (ou pacote sem
   * ids, versão 1), não há exemplo: a frase fica sem ele. */
  const EXEMPLO = { a_id: 26, b_id: 35, familias: ['fougere', 'gourmand'] };
  function exemploEstilo(duplas, familias) {
    const rotulo = new Map((familias || []).map(f => [f.chave, String(f.rotulo || f.chave).split(' / ')[0].toLowerCase()]));
    const partes = [];
    let nomes = '';
    for (const fam of EXEMPLO.familias) {
      const d = duplas.find(x => x.familia === fam && x.a_id === EXEMPLO.a_id && x.b_id === EXEMPLO.b_id && x.mediana > 0);
      if (!d) return '';
      nomes = nomes || d.a + ' + ' + d.b;
      const medida = rotuloGrupo(d.grupo);
      partes.push(razao(d.mediana) + ' : 1' + (medida ? ' ' + medida : '') + ' no ' + (rotulo.get(fam) || fam));
    }
    return nomes + ' é ' + partes.join(' e ') + '.';
  }

  /* O payload do botão "Abrir no Wizard" de uma dupla: busca o vidro POR ID (a_id/b_id) — o
   * rótulo exibido pode trazer a desambiguação '(CAS ...)', que não é nome de etiqueta e fazia a
   * busca por nome falhar mesmo com os dois vidros na bancada (achado 1 da revisão 15). Sem id no
   * pacote (versão 1), busca por nome. Um ID explícito nunca pode ser substituído pelo de
   * outro vidro com a mesma etiqueta. Se um dos dois não está na bancada, não abre.
   *
   * Pacote versão 3 (a dupla declara `grupo`): a mediana é de material ATIVO, e o Wizard soma gotas × diluição do
   * vidro, então as gotas compensam a diluição dos dois vidros (gotas A / gotas B = mediana × dil B / dil A).
   * Pacotes versão 1 e 2 (sem `grupo`) não dizem a unidade da mediana: abrem só como referência (#192 item 2).
   * Sem conversão para gotas (grupo sem conversão, pacote sem grupo, vidro sem diluição anotada ou proporção que não
   * cabe em gotas inteiras), o Wizard abre com os dois vidros e SEM gotas, e o aviso traz a mediana como referência.
   * Vidro sem diluição anotada vai com `dil: null`, nunca com um valor inventado: o Wizard deixa a linha fora da
   * conta até a pessoa preencher a diluição (revisão 2 da 3.3, achado 3). */
  function payloadAbrir(d, porId, porNome, est = null) {
    const va = d.a_id != null ? porId.get(d.a_id) : porNome.get(d.a);
    const vb = d.b_id != null ? porId.get(d.b_id) : porNome.get(d.b);
    if (!va || !vb || va.material_id == null || vb.material_id == null) return null;
    if ((d.a_id != null && va.material_id !== d.a_id) || (d.b_id != null && vb.material_id !== d.b_id)) return null;
    const ativa = Boolean(d.grupo);
    const medida = rotuloGrupo(d.grupo);
    const origem = 'mediana de ' + d.n + ' fórmulas' + (medida ? ', ' + medida : '');
    const temDil = v => v.dil_pct > 0;
    const semDil = [va, vb].filter(v => !temDil(v)).map(v => v.nome);
    const estimada = ativa && MASSA.has(d.grupo) && aptoEstimativa(va, est) && aptoEstimativa(vb, est);
    const converte = ativa && (VIRA_GOTAS.has(d.grupo) || estimada);
    // gotas_i ∝ massa_i / (diluição_i × massa por gota): com a mesma gota estimada nos dois vidros, ela se cancela
    const g = !converte || semDil.length ? null : gotasDaProporcao(d.mediana * vb.dil_pct / va.dil_pct);
    const proc = g && estimada ? procedenciaEstimada(est, [va, vb]) : null;
    const dupla = 'Dupla “' + d.a + ' + ' + d.b + '” aberta no Wizard';
    const linha = (v, gotas) => ({ material_id: v.material_id, gotas, dil: temDil(v) ? v.dil_pct : null, dil_origem: temDil(v) ? 'vidro' : null, vidro: v.nome,
      ...(proc ? { gotas_procedencia: proc } : {}) });
    const de = ativa ? ' : 1 de material ativo (' : ' : 1 (';
    const vidroDil = v => v.nome + (temDil(v) ? ' a ' + num(v.dil_pct) + '%' : ' (diluição não anotada)');
    const anotar = semDil.length ? ' Anote no Wizard a diluição do vidro ' + semDil.join(' e do vidro ')
      + ': sem ela ' + (semDil.length > 1 ? 'eles ficam' : 'ele fica') + ' fora da conta.' : '';
    if (g) {
      return {
        linhas: [linha(va, g.a), linha(vb, g.b)],
        aviso: dupla + ' na proporção ' + razao(d.mediana) + de + origem + '): '
          + g.a + (g.a === 1 ? ' gota de ' : ' gotas de ') + vidroDil(va) + ' e ' + g.b + ' de ' + vidroDil(vb) + '.' + anotar
          + (proc ? ' ' + proc.rotulo : ''),
      };
    }
    const faltaDil = converte && semDil.length;
    const inaptos = [va, vb].filter(v => !aptoEstimativa(v, est)).map(v => v.nome + ' (' + (v.dil || 'diluição não anotada') + ')');
    const motivo = !ativa ? 'o pacote não diz a unidade da mediana'
      : MASSA.has(d.grupo) && !est ? 'falta a procedência da gota estimada'
      : MASSA.has(d.grupo) && !converte ? 'a gota estimada só vale para vidro em etanol a 1%, 10% ou 50%, e não é o caso de ' + inaptos.join(' e ')
      : !converte ? 'essa unidade não tem conversão medida para gotas'
      : faltaDil ? 'a diluição do vidro ' + semDil.join(' e do vidro ') + ' não está anotada'
        : 'com a diluição destes vidros ela não cabe em gotas inteiras (até ' + MAX_GOTAS + ' de cada)';
    return {
      linhas: [linha(va, null), linha(vb, null)],
      aviso: dupla + ' sem gotas: a proporção ' + razao(d.mediana) + de + origem
        + ') fica só de referência, porque ' + motivo + '.' + (faltaDil ? '' : anotar),
    };
  }

  /* O texto do botão "Abrir no Wizard": diz quando as gotas são estimadas (≈) e quando não há gotas. */
  function rotuloBotao(p) {
    return p.linhas[0].gotas === null ? 'Abrir no Wizard (sem gotas: a proporção vai de referência)'
      : 'Abrir no Wizard (' + (p.linhas[0].gotas_procedencia ? '≈ ' : '') + p.linhas[0].gotas + ' / ' + p.linhas[1].gotas
        + (p.linhas[0].gotas_procedencia ? ' gotas estimadas)' : ' gotas)');
  }

  // ---------------------------------------------------------------- a aba
  function tela(db, abrirNoWizard) {
    const raiz = el('div', {}, el('p', { class: 'dica' }, 'Baixando as duplas por estilo — é uma vez só, depois fica guardado no aparelho…'));
    Promise.all([Bancada.carregar('combinacoes.json'), Bancada.carregar('vidros.json')]).then(([dados, vd]) => {
      const porId = new Map(vd.vidros.map(v => [v.material_id, v]));
      const porNome = new Map(vd.vidros.map(v => [v.nome, v]));
      const est = vd.gota_estimada || null;
      const duplas = lerDuplas(dados);
      if (!duplas.length) {
        raiz.replaceChildren(el('div', { class: 'card' }, el('h2', {}, 'Duplas por estilo'),
          el('p', { class: 'falta' }, dados.nota || 'Sem duplas no pacote.')));
        return;
      }
      let familia = dados.familias[0].chave, busca = '';
      const exemplo = exemploEstilo(duplas, dados.familias);
      const lista = el('div', {});

      const linha = d => {
        const p = payloadAbrir(d, porId, porNome, est);
        const t = textosDupla(d);
        return el('div', { class: 'vidro' },
          el('div', { class: 'linha' }, el('b', { style: 'flex:1' }, d.a + '  +  ' + d.b),
            el('span', { class: 'badge' }, t.selo)),
          el('p', { class: 'dica' }, t.detalhe),
          p
            ? el('div', { class: 'linha' }, el('button', {
              onclick: () => abrirNoWizard(p.linhas, p.aviso)
            }, rotuloBotao(p)))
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
          el('p', { class: 'dica' }, 'O que o mercado usa junto, separado por estilo de perfume, com a proporção na unidade em que as fontes mediram (cada dupla diz qual). '
            + 'Só duplas em que os dois vidros estão na sua bancada. A mesma dupla muda de proporção conforme o estilo'
            + (exemplo ? ': ' + exemplo : '.')),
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

  return { usar, lerDuplas, daFamilia, gotasDaProporcao, consenso, rotuloGrupo, GRUPOS, razao, textosDupla, exemploEstilo, payloadAbrir, rotuloBotao, aptoEstimativa, VIRA_GOTAS, MASSA, TOLERANCIA, MAX_GOTAS, tela };
});
