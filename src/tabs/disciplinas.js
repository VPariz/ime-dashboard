import { calcVfNecessaria, matchesCourseFilter } from '../domain/academicCalc.js';
import { normDiscGroupKey, openSubjectModal } from '../modals/subjectModal.js';
import { buildSemesterOrder, escapeHtml, fmtNum, refreshIcons } from '../utils/format.js';

let renderedDisciplinasList = [];

export function syncDisciplinasSemestreFilter(ctx) {
  const sel = document.getElementById('filterSemestreDisciplinas');
  if (!sel) return;
  const turmaMode = ctx.state.disciplinasTurma || 'CURRENT';
  const semSet = new Set();
  if (turmaMode === 'CURRENT') {
    (ctx.DATA.metadata?.semestres || [ctx.currentSem]).forEach((s) => {
      if (s) semSet.add(String(s));
    });
    (ctx.DATA.disciplinas || []).forEach((d) => {
      if (d.semestre) semSet.add(String(d.semestre));
    });
  } else if (turmaMode === 'ALL_TURMAS') {
    (ctx.DATA.metadata?.semestres || [ctx.currentSem]).forEach((s) => {
      if (s) semSet.add(String(s));
    });
    (ctx.crossTurmaStatsState.allRows || []).forEach((r) => {
      if (r.semestre) semSet.add(String(r.semestre));
    });
  } else {
    (ctx.crossTurmaStatsState.allRows || [])
      .filter((r) => String(r.turma_id) === String(turmaMode))
      .forEach((r) => {
        if (r.semestre) semSet.add(String(r.semestre));
      });
  }
  const sems = [...semSet].sort((a, b) => buildSemesterOrder(a) - buildSemesterOrder(b));
  const prev = ctx.state.disciplinasSemestre || sel.value || 'ALL';
  sel.innerHTML =
    '<option value="ALL">Todos os Semestres</option>' +
    sems.map((s) => `<option value="${escapeHtml(s)}">Semestre ${escapeHtml(s)}</option>`).join('');
  const nextVal = [...sel.options].some((o) => o.value === prev) ? prev : 'ALL';
  sel.value = nextVal;
  ctx.state.disciplinasSemestre = nextVal;
}

export function populateFilterTurmaDisciplinas(ctx) {
  const sel = document.getElementById('filterTurmaDisciplinas');
  if (!sel) return;
  const prev = ctx.state.disciplinasTurma || 'CURRENT';
  const others = [...ctx.crossTurmaStatsState.turmasMeta.entries()]
    .filter(([tid]) => String(tid) !== String(ctx.activeTurma.id))
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const opts = [
    `<option value="CURRENT">Minha Turma (${escapeHtml(ctx.activeTurma.nome || ctx.activeTurma.id)})</option>`,
    '<option value="ALL_TURMAS">Todas as Turmas (incl. futuras)</option>',
    ...others.map(([tid, tname]) => `<option value="${escapeHtml(tid)}">Somente ${escapeHtml(tname)}</option>`),
  ];
  sel.innerHTML = opts.join('');
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : 'CURRENT';
}

export function indexCrossTurmaRows(ctx, rows) {
  const byGroup = new Map();
  const allRows = [];
  const turmasMeta = new Map();
  (rows || []).forEach((r) => {
    if (!r || r.media === null || r.media === undefined) return;
    const tname = r.turma_nome || r.turma_id;
    turmasMeta.set(r.turma_id, tname);
    const normRow = {
      turma_id: r.turma_id,
      turma_nome: tname,
      semestre: String(r.semestre || ''),
      codigo: String(r.codigo || ''),
      nome: String(r.nome || ''),
      disciplina: `${r.nome || ''} (${r.codigo || ''})`,
      grupoEquivalente: r.grupo_equivalente || r.grupoEquivalente || r.nome || '',
      cursoLabel: r.curso_label || r.cursoLabel || (r.militar ? 'Militar' : 'Básico / Comum'),
      ciclo: r.militar ? 'Militar' : 'Profissional / Básico',
      militar: Boolean(r.militar),
      isParcial: Boolean(r.is_parcial),
      qtdAlunos: Number(r.qtd_alunos) || 0,
      qtd_alunos: Number(r.qtd_alunos) || 0,
      media: Number(r.media),
      desvioPadrao: r.desvio_padrao !== null && r.desvio_padrao !== undefined ? Number(r.desvio_padrao) : null,
      menorNota: r.menor_nota !== null && r.menor_nota !== undefined ? Number(r.menor_nota) : null,
      maiorNota: r.maior_nota !== null && r.maior_nota !== undefined ? Number(r.maior_nota) : null,
      menor_nota: r.menor_nota !== null && r.menor_nota !== undefined ? Number(r.menor_nota) : null,
      maior_nota: r.maior_nota !== null && r.maior_nota !== undefined ? Number(r.maior_nota) : null,
      taxaAprovacaoDireta:
        r.taxa_aprovacao_direta !== null && r.taxa_aprovacao_direta !== undefined
          ? Number(r.taxa_aprovacao_direta)
          : r.taxaAprovacaoDireta ?? null,
      correlacoes: Array.isArray(r.correlacoes) ? r.correlacoes : [],
      vfMediaNec: null,
      vfEmRisco: 0,
    };
    allRows.push(normRow);
    if (String(r.turma_id) === String(ctx.activeTurma.id)) return;
    const gKey = normDiscGroupKey(r);
    if (!gKey) return;
    if (!byGroup.has(gKey)) byGroup.set(gKey, []);
    byGroup.get(gKey).push(normRow);
  });
  byGroup.forEach((arr) => arr.sort((a, b) => String(a.turma_id).localeCompare(String(b.turma_id))));
  ctx.crossTurmaStatsState.byGroup = byGroup;
  ctx.crossTurmaStatsState.allRows = allRows;
  ctx.crossTurmaStatsState.turmasMeta = turmasMeta;
  populateFilterTurmaDisciplinas(ctx);
  syncDisciplinasSemestreFilter(ctx);
}

export async function loadCrossTurmaDisciplinaStats(ctx) {
  const { crossTurmaStatsState, sessionMeta, state } = ctx;
  if (crossTurmaStatsState.loaded || crossTurmaStatsState.loading) return;
  crossTurmaStatsState.loading = true;
  try {
    if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
      let { data: rows, error } = await sessionMeta.sb
        .from('turma_disciplina_stats')
        .select(
          'turma_id, turma_nome, semestre, codigo, nome, grupo_equivalente, curso_label, militar, is_parcial, qtd_alunos, media, desvio_padrao, menor_nota, maior_nota, taxa_aprovacao_direta, correlacoes'
        );
      if (error && /taxa_aprovacao_direta|correlacoes|curso_label/i.test(error.message || '')) {
        const retry = await sessionMeta.sb
          .from('turma_disciplina_stats')
          .select(
            'turma_id, turma_nome, semestre, codigo, nome, grupo_equivalente, militar, is_parcial, qtd_alunos, media, desvio_padrao, menor_nota, maior_nota'
          );
        rows = retry.data;
        error = retry.error;
      }
      if (!error && Array.isArray(rows)) {
        indexCrossTurmaRows(ctx, rows);
      }
    } else if (sessionMeta.mode === 'demo' && window.IME_DEMO_TURMAS) {
      const demoRows = [];
      Object.entries(window.IME_DEMO_TURMAS).forEach(([tid, ds]) => {
        const tname = ds?.metadata?.turma || tid;
        (ds?.disciplinas || []).forEach((d) => {
          demoRows.push({
            turma_id: tid,
            turma_nome: tname,
            semestre: d.semestre,
            codigo: d.codigo,
            nome: d.nome,
            grupo_equivalente: d.grupoEquivalente || d.nome,
            curso_label: d.cursoLabel || (d.militar ? 'Militar' : 'Básico / Comum'),
            militar: d.militar,
            is_parcial: d.isParcial,
            qtd_alunos: d.qtdAlunos || 0,
            media: d.media,
            desvio_padrao: d.desvioPadrao,
            menor_nota: d.menorNota,
            maior_nota: d.maiorNota,
            taxa_aprovacao_direta: d.taxaAprovacaoDireta ?? null,
            correlacoes: Array.isArray(d.correlacoes) ? d.correlacoes : [],
          });
        });
      });
      indexCrossTurmaRows(ctx, demoRows);
    }
  } catch {}
  crossTurmaStatsState.loading = false;
  crossTurmaStatsState.loaded = true;
  if (crossTurmaStatsState.allRows.length > 0 && state.currentTab === 'disciplinas') {
    renderDisciplinasTab(ctx);
  }
}

export function getScopedDisciplinas(ctx) {
  const { state, crossTurmaStatsState, DATA, currentSem } = ctx;
  const cf = state.disciplinasCurso;
  const tf = state.disciplinasTurma || 'CURRENT';

  if (tf !== 'CURRENT' && crossTurmaStatsState.allRows.length > 0) {
    let pool = crossTurmaStatsState.allRows.filter((r) => tf === 'ALL_TURMAS' || String(r.turma_id) === String(tf));
    if (cf === 'MILITAR') pool = pool.filter((r) => r.militar);
    else if (cf === 'COMUM_BASICO') pool = pool.filter((r) => !r.militar && /b[aá]sico|comum/i.test(r.cursoLabel || ''));
    else if (cf !== 'ALL') pool = pool.filter((r) => matchesCourseFilter(r.cursoLabel, cf));
    return [...pool].sort((a, b) => (a.media ?? 999) - (b.media ?? 999));
  }

  const allVinculos = state.includedVinculos.size === 3;
  if (cf === 'ALL' && allVinculos) return DATA.disciplinas;
  if (allVinculos && cf === 'MILITAR') return DATA.disciplinas.filter((d) => d.militar);
  if (allVinculos && cf === 'COMUM_BASICO') return DATA.disciplinas.filter((d) => !d.militar && d.cursos && d.cursos.length >= 8);

  const vinculoStudents = ctx.getVinculoScopedAlunos();
  const matchingStudents =
    cf === 'ALL' || cf === 'MILITAR' || cf === 'COMUM_BASICO'
      ? vinculoStudents
      : vinculoStudents.filter((a) => matchesCourseFilter(a.curso, cf));
  const aggMap = new Map();
  matchingStudents.forEach((a) => {
    (a.disciplinas || []).forEach((d) => {
      const meta = DATA.disciplinas.find((x) => x.codigo === d.codigo && x.semestre === d.semestre && x.disciplina === d.disciplina);
      if (cf === 'MILITAR' && !d.militar) return;
      if (cf === 'COMUM_BASICO' && (d.militar || !meta || !meta.cursos || meta.cursos.length < 8)) return;
      const k = `${d.codigo}||${d.disciplina}||${d.semestre}`;
      if (!aggMap.has(k)) {
        aggMap.set(k, {
          ...(meta || {
            codigo: d.codigo,
            disciplina: d.disciplina,
            nome: d.nome,
            semestre: d.semestre,
            ciclo: d.ciclo,
            militar: d.militar,
            cursoLabel: a.curso,
          }),
          grades: [],
          vfVals: [],
        });
      }
      if (d.notaEfetiva !== null && d.notaEfetiva !== undefined) aggMap.get(k).grades.push(d.notaEfetiva);
      if (d.semestre === currentSem) {
        const vfInfo = calcVfNecessaria(d);
        if (vfInfo && vfInfo.tipo === 'exact') aggMap.get(k).vfVals.push(vfInfo.valor);
      }
    });
  });

  return [...aggMap.values()]
    .map((item) => {
      const grs = item.grades;
      const n = grs.length;
      const mean = n ? grs.reduce((s, v) => s + v, 0) / n : null;
      const dp = n > 1 ? Math.sqrt(grs.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / n) : n ? 0 : null;
      const vfVals = item.vfVals;
      const vfMean = vfVals.length ? Math.round((vfVals.reduce((s, v) => s + v, 0) / vfVals.length) * 100) / 100 : null;
      return {
        ...item,
        qtdAlunos: n,
        media: mean !== null ? Math.round(mean * 100) / 100 : null,
        desvioPadrao: dp !== null ? Math.round(dp * 100) / 100 : null,
        menorNota: n ? Math.min(...grs) : null,
        maiorNota: n ? Math.max(...grs) : null,
        vfMediaNec: vfMean,
        vfEmRisco: vfVals.filter((v) => v > 5.0).length,
        vfRiscoAlto: vfVals.filter((v) => v > 6.0).length,
      };
    })
    .sort((a, b) => (a.media ?? 999) - (b.media ?? 999));
}

function getCrossTurmaBadgesHtml(ctx, d) {
  const gKey = normDiscGroupKey(d);
  const list = ctx.crossTurmaStatsState.byGroup.get(gKey);
  if (!list || !list.length) return '';
  const byTurma = new Map();
  list.forEach((item) => {
    const prev = byTurma.get(item.turma_id);
    if (!prev || item.qtd_alunos > prev.qtd_alunos) byTurma.set(item.turma_id, item);
  });
  const chips = [...byTurma.values()]
    .map((item) => {
      const delta = d.media !== null && d.media !== undefined ? d.media - item.media : null;
      const deltaHtml =
        delta !== null
          ? ` <span class="${delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}">(${delta >= 0 ? '+' : ''}${delta.toFixed(2)})</span>`
          : '';
      return `<span class="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700/80 text-[10px] font-mono-numbers text-slate-300" title="${escapeHtml(item.turma_nome)} (${item.qtd_alunos} al. · Mín ${fmtNum(item.menor_nota)} / Máx ${fmtNum(item.maior_nota)})">${escapeHtml(item.turma_nome.replace(/^Turma\s+/i, ''))}: <strong class="text-slate-100 ml-0.5">${fmtNum(item.media)}</strong>${deltaHtml}</span>`;
    })
    .join(' ');
  return `<div class="flex flex-wrap items-center gap-1 mt-1"><span class="text-[9.5px] text-slate-500 font-semibold">Outras turmas:</span> ${chips}</div>`;
}

export function renderDisciplinasFullTable(ctx) {
  const tbody = document.getElementById('disciplinasTableBody');
  const cardsEl = document.getElementById('disciplinasCardsContainer');
  const tableWrap = document.getElementById('disciplinasTableContainer');
  if (!tbody) return;

  let filtered = getScopedDisciplinas(ctx);
  if (ctx.state.disciplinasSemestre !== 'ALL') {
    filtered = filtered.filter((d) => d.semestre === ctx.state.disciplinasSemestre);
  }
  if (ctx.state.disciplinasSearch.trim()) {
    const q = ctx.state.disciplinasSearch.toLowerCase();
    filtered = filtered.filter(
      (d) =>
        String(d.nome || '').toLowerCase().includes(q) ||
        String(d.codigo || '').toLowerCase().includes(q) ||
        String(d.cursoLabel || '').toLowerCase().includes(q)
    );
  }

  renderedDisciplinasList = filtered;

  tbody.innerHTML =
    filtered
      .map((d, idx) => {
        const isCurSem = d.semestre === ctx.currentSem && (!d.turma_id || String(d.turma_id) === String(ctx.activeTurma.id));
        const badge32 = isCurSem
          ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 text-[10px] font-bold border border-amber-500/20">${escapeHtml(ctx.currentSem)}</span>`
          : '';
        const turmaTag =
          d.turma_nome && String(d.turma_id) !== String(ctx.activeTurma.id)
            ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-bold border border-cyan-500/30">${escapeHtml(d.turma_nome.replace(/^Turma\s+/i, ''))}</span>`
            : '';
        const vfRiskInfo =
          isCurSem && d.vfMediaNec !== null
            ? `<div class="text-[10px] mt-0.5 font-mono-numbers ${d.vfEmRisco > 0 ? 'text-amber-300' : 'text-emerald-400'}">VF méd: ${fmtNum(d.vfMediaNec)}${d.vfEmRisco > 0 ? ` · <span class="text-rose-400 font-bold">${d.vfEmRisco} em risco</span>` : ' · todos ≤ 5.0'}</div>`
            : '';
        const taxaVal = d.taxaAprovacaoDireta;
        const taxaCls =
          taxaVal >= 80
            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
            : taxaVal >= 60
            ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
            : 'bg-rose-500/10 text-rose-300 border-rose-500/25';
        const taxaBadge =
          taxaVal !== null && taxaVal !== undefined
            ? `<span class="ml-1.5 px-1.5 py-0.5 rounded border text-[9.5px] font-bold font-mono-numbers ${taxaCls}" title="Aprovação direta sem exame">${Number(taxaVal).toFixed(0)}% direto</span>`
            : '';

        const pct = d.media !== null ? Math.min(100, Math.max(0, (d.media / 10) * 100)) : 0;
        let barColor = 'bg-rose-500';
        if (d.media >= 8.5) barColor = 'bg-emerald-500';
        else if (d.media >= 7.5) barColor = 'bg-blue-500';
        else if (d.media >= 7.0) barColor = 'bg-amber-500';

        return `
          <tr data-subj-row="${idx}" class="table-hover-row border-b border-slate-800/40 cursor-pointer">
            <td class="py-2.5 px-3 font-mono-numbers text-slate-400 text-[11px]">${escapeHtml(d.codigo)}</td>
            <td class="py-2.5 px-4 font-bold text-slate-200">
              ${escapeHtml(d.nome)} ${turmaTag}${badge32}${taxaBadge}${vfRiskInfo}${getCrossTurmaBadgesHtml(ctx, d)}
            </td>
            <td class="py-2.5 px-3 text-[11px] text-slate-300 font-semibold">${escapeHtml(d.cursoLabel || '-')}</td>
            <td class="py-2.5 px-3 text-slate-400 font-mono-numbers">${escapeHtml(d.semestre)}</td>
            <td class="py-2.5 px-3 text-slate-400 text-[11px]">${escapeHtml(d.ciclo)}</td>
            <td class="py-2.5 px-3 text-center text-slate-400 font-mono-numbers">${Number(d.qtdAlunos) || 0}</td>
            <td class="py-2.5 px-4 text-right font-extrabold text-slate-100 font-mono-numbers">${fmtNum(d.media)}</td>
            <td class="py-2.5 px-3 text-right text-slate-400 font-mono-numbers">${fmtNum(d.desvioPadrao)}</td>
            <td class="py-2.5 px-3 text-right font-mono-numbers text-slate-400 text-[11px]">
              <span class="text-rose-400">${fmtNum(d.menorNota)}</span> / <span class="text-emerald-400">${fmtNum(d.maiorNota)}</span>
            </td>
            <td class="py-2.5 px-4">
              <div class="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div class="${barColor} h-1.5 rounded-full" style="width: ${pct}%"></div>
              </div>
            </td>
          </tr>
        `;
      })
      .join('') || '<tr><td colspan="10" class="py-8 text-center text-slate-500">Nenhuma disciplina encontrada.</td></tr>';

  if (cardsEl && tableWrap) {
    const isMobile = document.body.classList.contains('is-mobile');
    if (isMobile) {
      cardsEl.classList.remove('hidden');
      tableWrap.classList.add('hidden');
      cardsEl.innerHTML =
        filtered
          .map((d, idx) => {
            const isCurSem = d.semestre === ctx.currentSem && (!d.turma_id || String(d.turma_id) === String(ctx.activeTurma.id));
            const mTaxaVal = d.taxaAprovacaoDireta;
            const mTaxaTxt = mTaxaVal !== null && mTaxaVal !== undefined ? ` · ${Number(mTaxaVal).toFixed(0)}% direto` : '';
            return `
              <div data-subj-card="${idx}" class="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2 cursor-pointer">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-[10.5px] text-slate-400 font-mono-numbers truncate">
                      ${escapeHtml(d.codigo)} · Sem. ${escapeHtml(d.semestre)} · <span class="font-sans font-semibold text-slate-300">${escapeHtml(d.cursoLabel || d.ciclo)}</span>
                    </div>
                    <div class="text-xs font-bold text-slate-100 mt-0.5 leading-snug">${escapeHtml(d.nome)}</div>
                  </div>
                  <div class="text-right shrink-0">
                    <span class="text-[10px] text-slate-400 block">Média</span>
                    <span class="text-base font-extrabold text-blue-400 font-mono-numbers">${fmtNum(d.media)}</span>
                  </div>
                </div>
                <div class="flex items-center justify-between text-[11px] text-slate-400 pt-1.5 border-t border-slate-800/70 font-mono-numbers">
                  <span>${Number(d.qtdAlunos) || 0} al. · DP ${fmtNum(d.desvioPadrao)}${escapeHtml(mTaxaTxt)}</span>
                  <span><span class="text-rose-400">${fmtNum(d.menorNota)}</span> / <span class="text-emerald-400">${fmtNum(d.maiorNota)}</span></span>
                </div>
                ${getCrossTurmaBadgesHtml(ctx, d)}
                ${isCurSem && d.vfMediaNec !== null ? `<div class="text-[11px] font-mono-numbers ${d.vfEmRisco > 0 ? 'text-amber-300' : 'text-emerald-400'}">VF méd: ${fmtNum(d.vfMediaNec)}${d.vfEmRisco > 0 ? ` · ${d.vfEmRisco} em risco` : ''}</div>` : ''}
              </div>
            `;
          })
          .join('') || '<div class="py-6 text-center text-xs text-slate-500">Nenhuma disciplina encontrada.</div>';
    } else {
      cardsEl.classList.add('hidden');
      tableWrap.classList.remove('hidden');
    }
  }

  tbody.querySelectorAll('tr[data-subj-row]').forEach((tr) => {
    tr.addEventListener('click', () => openSubjectModal(ctx, renderedDisciplinasList[Number(tr.getAttribute('data-subj-row'))]));
  });
  cardsEl?.querySelectorAll('[data-subj-card]').forEach((card) => {
    card.addEventListener('click', () => openSubjectModal(ctx, renderedDisciplinasList[Number(card.getAttribute('data-subj-card'))]));
  });
}

export function renderDisciplinasTab(ctx) {
  if (!ctx.crossTurmaStatsState.loaded && !ctx.crossTurmaStatsState.loading) {
    loadCrossTurmaDisciplinaStats(ctx);
  }
  populateFilterTurmaDisciplinas(ctx);
  const scoped = getScopedDisciplinas(ctx);
  const minQtd =
    ctx.state.disciplinasCurso === 'ALL' ||
    ctx.state.disciplinasCurso === 'COMUM_BASICO' ||
    ctx.state.disciplinasCurso === 'MILITAR'
      ? 5
      : 1;

  const renderTopList = (elId, items, accent) => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML =
      items
        .map(
          (d, idx) => `
      <div data-subj-idx="${idx}" class="p-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800 hover:border-${accent}-500/40 flex items-center justify-between gap-3 text-xs cursor-pointer transition">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-5 h-5 rounded-md bg-${accent}-500/20 text-${accent}-400 font-bold flex items-center justify-center text-[10px] shrink-0 font-mono-numbers">${idx + 1}</span>
          <div class="min-w-0">
            <span class="font-bold text-slate-100 block truncate">${escapeHtml(d.nome)}</span>
            <span class="text-[10px] text-slate-400 block truncate">${escapeHtml(d.codigo)} · Sem. ${escapeHtml(d.semestre)}${d.turma_nome ? ` · ${escapeHtml(d.turma_nome)}` : ''} · ${escapeHtml(d.cursoLabel || '')} · ${Number(d.qtdAlunos) || 0} al.</span>
            ${getCrossTurmaBadgesHtml(ctx, d)}
          </div>
        </div>
        <div class="text-right shrink-0">
          <span class="text-sm font-extrabold text-${accent}-400 font-mono-numbers">${fmtNum(d.media)}</span>
          <span class="text-[10px] text-slate-500 block">DP: ${fmtNum(d.desvioPadrao)}</span>
        </div>
      </div>
    `
        )
        .join('') || '<div class="text-xs text-slate-500">Nenhuma disciplina para este filtro.</div>';

    el.querySelectorAll('[data-subj-idx]').forEach((row) => {
      row.addEventListener('click', () => openSubjectModal(ctx, items[Number(row.getAttribute('data-subj-idx'))]));
    });
  };

  const topHard = scoped.filter((d) => d.media !== null && d.qtdAlunos >= minQtd).slice(0, 10);
  const topEasy = [...scoped.filter((d) => d.media !== null && d.qtdAlunos >= minQtd)]
    .sort((a, b) => b.media - a.media)
    .slice(0, 10);

  renderTopList('topHardDisciplinesList', topHard, 'rose');
  renderTopList('topEasyDisciplinesList', topEasy, 'emerald');

  renderDisciplinasFullTable(ctx);
  refreshIcons();
}
