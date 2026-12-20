// SPEC-0023 (NFR-1): filtrar e contar 200 projetos, com busca e varios grupos ligados.
import { syntheticProjects, asPayload } from './fixture-spec23.mjs';
import { applyFilters, countOptions, effectiveFilters } from '../../public/js/filters.js';

const make = () => syntheticProjects(200).map(asPayload);
const median = v => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const run = (list, state) => {
  const t = performance.now();
  const f = effectiveFilters(state);
  applyFilters(list, f.facets, f.terms);
  countOptions(list, f.facets, f.terms);
  return performance.now() - t;
};

for (const [label, state] of [
  ['sem filtro', { search: '', facets: {} }],
  ['tres grupos', { search: '', facets: { saude: ['blocked', 'stale'], sujo: ['sim'], stack: ['C# / .NET'] } }],
  ['busca com erro de digitacao', { search: 'sincronizcao relatorios stack:.net', facets: { pendente: ['nao'] } }]
]) {
  // "frio": lista recem-carregada (texto ainda nao normalizado); "quente": tecla seguinte.
  const cold = Array.from({ length: 9 }, () => run(make(), state));
  const list = make();
  run(list, state);
  const warm = Array.from({ length: 30 }, () => run(list, state));
  console.log(`${label}: frio ${median(cold).toFixed(1)} ms (pior ${Math.max(...cold).toFixed(1)}) · quente ${median(warm).toFixed(1)} ms (pior ${Math.max(...warm).toFixed(1)})`);
}
