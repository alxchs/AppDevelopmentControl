// SPEC-0023: filtros facetados, operadores e texto livre (funcoes puras, sem tela e sem banco).
import assert from 'node:assert/strict';
import { GROUPS, valuesOf, applyFilters, countOptions, parseQuery, effectiveFilters, removeFilter, chooseChip, activeChip, toggleOption, isSelected, serializeState, readState, exportRows, toCsv, toJson, plain } from '../public/js/filters.js';
import { createViewStore } from '../public/js/saved-views.js';
import { fold } from '../public/js/search.js';

const base = {
  has_git: 1, worktree_clean: 1, worktrees: [], alexandre_pending_count: 0, total_specs: 4, pending_specs: 0, done_specs: 4,
  sdd_score: 80, days_since_last_change: 3, last_commit_date: '2026-12-01', last_tag: 'tag_1', doc_health: { has_agents: true, has_agent_context: true, has_status: true, has_decisions: true },
  production: { status: 'valid' }, health_status: 'active', stack: 'C# / .NET', purpose: 'Painel de relatórios', name: 'Alfa', path: 'X:\\alfa'
};
const make = over => ({ ...base, ...over });
const list = [
  make({}),
  make({ name: 'Beta', stack: 'Delphi (VCL/FMX)', worktree_clean: 0, health_status: 'stale', alexandre_pending_count: 2, pending_specs: 2, sdd_score: 40, days_since_last_change: 60, purpose: 'Sincronização de estoque' }),
  make({ name: 'Gama', stack: 'Indefinida', has_git: 0, last_tag: null, health_status: 'paused', total_specs: 0, sdd_score: 0, days_since_last_change: 200, doc_health: { has_agents: false, has_agent_context: false, has_status: true, has_decisions: true }, production: { status: 'absent' } }),
  make({ name: 'Delta', stack: 'Node.js', worktree_clean: 0, last_tag: null, health_status: 'incubating', worktrees: [{ type: 'worktree', name: 'x', branch: 'claude/x', path: 'X:\\delta-x' }], days_since_last_change: 20, doc_health: null, production: null })
];
const names = l => l.map(p => p.name);
const run = (facets, terms = []) => names(applyFilters(list, facets, terms));

try {
  // Valores de cada grupo, inclusive ausencias
  assert.deepEqual(valuesOf(list[2], 'stack'), ['desconhecida']);
  assert.deepEqual(valuesOf(list[2], 'sujo'), ['semgit'], 'AC-13: sem git nunca e "sem alteracoes"');
  assert.deepEqual(valuesOf(list[2], 'tag'), ['semgit'], 'AC-13: sem git nunca e "nunca teve tag"');
  assert.deepEqual(valuesOf(list[3], 'tag'), ['nunca']);
  assert.deepEqual(valuesOf(list[2], 'falta'), ['agents', 'contexto']);
  assert.deepEqual(valuesOf(list[3], 'falta'), [], 'sem doc_health e desconhecido, nao e falta');
  assert.deepEqual(valuesOf(list[3], 'producao'), ['absent']);
  assert.deepEqual(valuesOf(make({ health_status: 'outro' }), 'saude'), ['paused']);
  assert.deepEqual(valuesOf(make({ has_git: 0, days_since_last_change: 0, last_commit_date: null }), 'parado'), [], 'sem data nenhuma fica fora das faixas');
  assert.deepEqual(valuesOf(make({ total_specs: 3, pending_specs: 1 }), 'specs'), ['pendentes']);
  assert.deepEqual(GROUPS.map(g => g.key), ['saude', 'stack', 'sujo', 'paralelas', 'pendente', 'specs', 'sdd', 'parado', 'tag', 'falta', 'producao']);
  console.log('PASS spec23 AC-13: valores por grupo, sem git e dado ausente');

  assert.deepEqual(run({ stack: ['C# / .NET'], sujo: ['nao'] }), ['Alfa']);
  assert.deepEqual(run({ stack: ['C# / .NET'], sujo: ['sim'] }), []);
  console.log('PASS spec23 AC-1: grupos diferentes precisam bater juntos');
  assert.deepEqual(run({ stack: ['C# / .NET', 'Node.js'] }), ['Alfa', 'Delta']);
  assert.deepEqual(run({ saude: ['paused', 'stale'] }), ['Beta', 'Gama']);
  assert.deepEqual(run({ stack: [] }), names(list), 'grupo vazio nao filtra');
  console.log('PASS spec23 AC-2: opcoes do mesmo grupo somam');

  let c = countOptions(list, {}, []);
  assert.equal(c.sujo.sim, 2); assert.equal(c.sujo.nao, 1); assert.equal(c.sujo.semgit, 1);
  assert.equal(c.stack['Node.js'], 1);
  c = countOptions(list, { saude: ['stale'] }, []);
  assert.equal(c.saude.stale, 1, 'marcada: quantos da lista atual sao dela');
  assert.equal(c.saude.active, 2, 'nao marcada num grupo de varias: quantos restariam somando');
  assert.equal(c.stack['Delphi (VCL/FMX)'], 1);
  assert.equal(c.stack['Node.js'], 0, 'outro grupo restringe: opcao fica com 0');
  c = countOptions(list, { sujo: ['sim'] }, []);
  assert.equal(c.sujo.nao, 1, 'grupo de uma escolha: quantos restariam trocando');
  console.log('PASS spec23 AC-3: contagem de cada opcao');

  // AC-4: operadores viram filtros e o resto continua texto
  let q = parseQuery('stack:.net sujo:sim painel');
  assert.deepEqual(q.facets, { stack: ['~.net'], sujo: ['sim'] });
  assert.deepEqual(q.terms, ['painel']);
  assert.deepEqual(q.warnings, []);
  assert.deepEqual(q.tags.map(t => t.label), ['Stack contém .net', 'Alterações sem commit: Com']);
  assert.deepEqual(names(applyFilters(list, parseQuery('stack:.net').facets, [])), ['Alfa'], 'casa parte do nome');
  assert.deepEqual(parseQuery('stack:"C# / .NET" health:risco').facets, { stack: ['~c# / .net'], saude: ['stale'] });
  assert.deepEqual(parseQuery('dirty:no pending:yes idle:90+ missing:agents production:alertas tag:nunca sdd:70-100 specs:sem worktrees:sim').facets, {
    sujo: ['nao'], pendente: ['sim'], parado: ['90+'], falta: ['agents'], producao: ['valid_with_alerts'], tag: ['nunca'], sdd: ['70-100'], specs: ['sem'], paralelas: ['sim']
  });
  assert.deepEqual(parseQuery('saúde:Tração saude:bloqueado').facets, { saude: ['active', 'blocked'] }, 'repetido soma, sem acento e caixa');
  console.log('PASS spec23 AC-4: operadores em portugues e ingles, com texto livre');

  q = parseQuery('stack: foo:bar sujo:talvez alfa');
  assert.deepEqual(q.facets, {});
  assert.deepEqual(q.terms, ['stack:', 'foo:bar', 'sujo:talvez', 'alfa']);
  assert.equal(q.warnings.length, 3);
  assert.match(q.warnings.join(' | '), /foo/);
  assert.deepEqual(parseQuery('c:\\desenv').warnings, [], 'letra de unidade nao e operador');
  console.log('PASS spec23 AC-5: operador ou valor invalido vira texto com aviso');

  const text = s => names(applyFilters(list, {}, parseQuery(s).terms));
  assert.deepEqual(text('relatorios painel'), ['Alfa', 'Gama', 'Delta'], 'todas as palavras, sem acento');
  assert.deepEqual(text('estoque painel'), [], 'exige TODAS as palavras');
  assert.deepEqual(text('sincronizcao'), ['Beta'], 'tolera um erro pequeno');
  assert.deepEqual(text('c#'), ['Alfa']);
  assert.deepEqual(text('.net'), ['Alfa']);
  assert.deepEqual(text('"de estoque"'), ['Beta'], 'aspas seguram a frase');
  assert.deepEqual(text('pausados'), ['Beta', 'Gama'], 'acha pelo rotulo da saude');
  for (const sample of ['Relatórios ÀÉÎÕÜ Ç', 'C# / .NET', 'İstanbul ﬁm', '']) assert.equal(plain(sample), fold(sample).text, `mesma normalizacao do Ctrl K: ${sample}`);
  console.log('PASS spec23 FR-9: texto livre');

  const state = { search: 'sujo:sim painel stack:.net', facets: { sujo: ['sim'], saude: ['active'] } };
  assert.deepEqual(effectiveFilters(state).facets, { saude: ['active'], sujo: ['sim'], stack: ['~.net'] });
  const out = removeFilter(state, 'sujo', 'sim');
  assert.equal(out.search, 'painel stack:.net', 'tirar a etiqueta remove o trecho do texto');
  assert.deepEqual(out.facets, { saude: ['active'] });
  console.log('PASS spec23 AC-6: remover um filtro, venha do texto ou do painel');

  const start = { search: 'painel sujo:sim saude:risco', facets: { stack: ['Node.js'], paralelas: ['sim'] } };
  const blocked = chooseChip(start, 'health-blocked');
  assert.deepEqual(blocked, { search: 'painel', facets: { stack: ['Node.js'], saude: ['blocked'] } }, 'troca os tres grupos dos botoes e mantem os demais');
  assert.equal(activeChip(effectiveFilters(blocked).facets), 'health-blocked');
  const paused = chooseChip({ search: '', facets: {} }, 'health-paused');
  assert.deepEqual(applyFilters(list, paused.facets, []).map(p => p.name), ['Beta', 'Gama'], '"Pausados" inclui os em risco');
  assert.equal(activeChip(effectiveFilters(paused).facets), 'health-paused');
  assert.deepEqual(chooseChip(start, 'all'), { search: 'painel', facets: {} }, '"Todos" limpa os grupos e mantem o texto');
  assert.equal(activeChip({}), 'all');
  assert.equal(activeChip({ stack: ['Node.js'] }), null, 'com outro grupo ligado, nenhum botao fica marcado');
  assert.equal(activeChip({ sujo: ['sim'] }), 'tree-dirty');
  assert.equal(activeChip({ paralelas: ['sim'] }), 'with-worktrees');
  assert.equal(activeChip({ saude: ['blocked'], sujo: ['sim'] }), null);
  console.log('PASS spec23 AC-11: botoes atuais como atalhos');

  let st = toggleOption({ search: '', facets: {} }, 'sujo', 'sim');
  assert.deepEqual(st.facets, { sujo: ['sim'] });
  st = toggleOption(st, 'sujo', 'nao');
  assert.deepEqual(st.facets, { sujo: ['nao'] }, 'grupo de uma escolha troca');
  assert.deepEqual(toggleOption(st, 'sujo', 'nao').facets, {}, 'clicar de novo desmarca');
  st = toggleOption(toggleOption({ search: '', facets: {} }, 'saude', 'active'), 'saude', 'stale');
  assert.deepEqual(st.facets, { saude: ['active', 'stale'] }, 'grupo de varias soma');
  const typed = { search: 'painel stack:.net sujo:sim', facets: {} };
  assert.equal(isSelected(effectiveFilters(typed).facets, 'stack', 'C# / .NET'), true, 'operador parcial marca a opcao');
  assert.deepEqual(toggleOption(typed, 'stack', 'C# / .NET'), { search: 'painel sujo:sim', facets: {} }, 'desmarcar tira o operador do texto');
  assert.deepEqual(toggleOption(typed, 'sujo', 'nao'), { search: 'painel stack:.net', facets: { sujo: ['nao'] } }, 'troca tambem tira o operador do texto');
  console.log('PASS spec23 FR-4: marcar e desmarcar no painel');

  const full = { search: 'painel sujo:sim', facets: { stack: ['C# / .NET', 'Electron / Node.js'], saude: ['blocked', 'stale'] }, sort: 'name', view: 'radar' };
  const address = serializeState(full);
  assert.deepEqual(readState('?' + address), full, 'ida e volta, com #, espaco e barra');
  assert.equal(serializeState({ search: '', facets: {}, sort: 'priority', view: 'list' }), '', 'estado padrao nao suja o endereco');
  assert.deepEqual(readState(''), { search: '', facets: {}, sort: 'priority', view: 'list' });
  assert.deepEqual(readState('?f=nada:1&f=saude:xx&f=sujo&f=&sort=hack&view=%3Cx%3E&q=alfa&open=Beta'), { search: 'alfa', facets: {}, sort: 'priority', view: 'list' }, 'o que nao e reconhecido e ignorado');
  assert.doesNotThrow(() => readState('?f=%E0%A4%A&q=%'));
  console.log('PASS spec23 AC-8: estado no endereco');

  const memory = () => { const data = new Map(); return { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }; };
  const disk = memory();
  let store = createViewStore(() => disk);
  assert.equal(store.persistent, true);
  assert.deepEqual(store.save('  Parados ', 'f=parado%3A90%2B'), { ok: true });
  assert.deepEqual(store.save('', 'q=x'), { ok: false, reason: 'vazio' });
  assert.deepEqual(store.save('parados', 'q=x'), { ok: false, reason: 'repetido' }, 'nome repetido, sem diferenciar maiusculas');
  assert.deepEqual(store.save('parados', 'q=novo', { replace: true }), { ok: true });
  store.save('Sujos', 'f=sujo%3Asim');
  assert.deepEqual(createViewStore(() => disk).list(), [{ name: 'parados', query: 'q=novo' }, { name: 'Sujos', query: 'f=sujo%3Asim' }], 'persiste');
  assert.deepEqual(store.rename('Sujos', 'PARADOS'), { ok: false, reason: 'repetido' });
  assert.deepEqual(store.rename('Sujos', '  '), { ok: false, reason: 'vazio' });
  assert.deepEqual(store.rename('Sujos', 'sujos'), { ok: true }, 'trocar so as maiusculas e permitido');
  store.remove('parados');
  assert.deepEqual(store.list().map(v => v.name), ['sujos']);
  disk.setItem('adc-views', '{ quebrado');
  assert.deepEqual(createViewStore(() => disk).list(), [], 'conteudo corrompido: sem visoes, sem erro');
  disk.setItem('adc-views', JSON.stringify([{ name: 1 }, null, { name: 'ok', query: '' }]));
  assert.deepEqual(createViewStore(() => disk).list(), [{ name: 'ok', query: '' }]);
  for (const broken of [() => { throw new Error('bloqueado'); }, () => ({ getItem: () => null, setItem: () => { throw new Error('cheio'); } })]) {
    store = createViewStore(broken);
    assert.equal(store.persistent, false, 'sem armazenamento, so na sessao');
    assert.deepEqual(store.save('a', 'q=1'), { ok: true });
    assert.equal(store.list().length, 1);
  }
  console.log('PASS spec23 AC-7: visoes salvas');

  const exported = exportRows(applyFilters(list, { saude: ['stale', 'paused'] }, []));
  assert.deepEqual(exported.map(r => r.nome), ['Beta', 'Gama'], 'AC-9: so os filtrados, na ordem da tela');
  assert.deepEqual(Object.keys(exported[0]), ['nome', 'saude', 'stack', 'fase', 'dias_parado', 'specs', 'sdd', 'pendencias']);
  assert.deepEqual(exported[0], { nome: 'Beta', saude: 'Em risco', stack: 'Delphi (VCL/FMX)', fase: '', dias_parado: 60, specs: '4 de 4', sdd: 40, pendencias: 2 });
  assert.equal(exported[1].specs, 'sem specs');
  assert.equal(exported[1].stack, 'desconhecida');
  const csv = toCsv(exported);
  assert.ok(csv.startsWith('\uFEFFNome;Saúde;Stack;Fase;Dias parado;Specs;SDD;Pendências\r\n'), 'BOM, cabecalho e ponto e virgula');
  assert.equal(csv.split('\r\n').length, 4, 'cabecalho, duas linhas e fim de linha');
  const evil = toCsv(exportRows([make({ name: '=1+1', stack: '+cmd', current_phase: '@x; "y"\nz' }), make({ name: '-2', current_phase: '\t=3' })]));
  for (const cell of [`'=1+1`, `'+cmd`, `'-2`]) assert.ok(evil.includes(cell), `AC-16: ${cell}`);
  assert.ok(evil.includes(`"'@x; ""y""\nz"`), 'aspas, ponto e virgula e quebra de linha ficam dentro da celula');
  assert.ok(evil.includes(`'\t=3`), 'AC-16: tabulacao antes da formula');
  assert.deepEqual(JSON.parse(toJson(exportRows([make({ name: '=1+1' })])))[0].nome, '=1+1', 'JSON nao leva o prefixo');
  console.log('PASS spec23 AC-9 AC-16: exportacao');
} catch (e) {
  console.error(e);
  process.exit(1);
}
