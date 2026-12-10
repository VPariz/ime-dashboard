import { calcVfNecessaria, computeDynamicBounds, getVfColorStyle } from '../domain/academicCalc.js';
import { getChartPalette, isNarrowViewport } from '../charts/chartTheme.js';
import { renderAvatarInnerHtml } from '../services/avatars.js';
import { escapeHtml, fmtNum, getCourseBadge, getVinculoBadge, refreshIcons, updateToggleButtons } from '../utils/format.js';

function formatAlunoLabel(ctx, a) {
  return a ? `#${a.rankGraduacao} ${ctx.getStudentDisplayName(a)} (${a.curso})` : '';
}

function setupComparatorSearch(ctx, inputId, resultsId, stateKey) {
  const inp = document.getElementById(inputId);
  const res = document.getElementById(resultsId);
  if (!inp || !res) return;

  const renderMatches = (query) => {
    const matches = ctx
      .getVinculoScopedAlunos()
      .filter((a) => ctx.isStudentFichaVisible(a) && ctx.matchesStudentSearch(a, query));

    if (matches.length === 0) {
      res.innerHTML = '<div class="px-3 py-2.5 text-xs text-slate-500">Nenhum aluno encontrado.</div>';
    } else {
      res.innerHTML = matches
        .map((a) => {
          const isSelected = ctx.state[stateKey] === a.numero;
          return `
            <button type="button" data-pick-aluno="${Number(a.numero)}" class="w-full text-left px-3 py-2 hover:bg-slate-800/90 flex items-center justify-between gap-2 text-xs transition ${isSelected ? 'bg-blue-500/10' : ''}">
              <div class="min-w-0">
                <span class="font-bold text-slate-100">${escapeHtml(ctx.getStudentDisplayName(a, { showSelfPrivacyHint: true }))}</span>
                <span class="text-[11px] text-slate-400 ml-1.5">#${a.rankGraduacao} · ${escapeHtml(a.curso)}</span>
              </div>
              <span class="font-mono-numbers font-bold text-blue-400 shrink-0">${fmtNum(a.mediaGraduacao)}</span>
            </button>
          `;
        })
        .join('');

      res.querySelectorAll('button[data-pick-aluno]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ctx.state[stateKey] = parseInt(btn.getAttribute('data-pick-aluno'), 10);
          res.classList.add('hidden');
          renderStudentComparator(ctx);
        });
      });
    }
    res.classList.remove('hidden');
  };

  inp.addEventListener('focus', () => {
    inp.select();
    renderMatches('');
  });
  inp.addEventListener('input', (e) => renderMatches(e.target.value));

  document.addEventListener('click', (e) => {
    if (!inp.contains(e.target) && !res.contains(e.target)) {
      if (!res.classList.contains('hidden')) {
        res.classList.add('hidden');
        const cur = ctx.DATA.alunos.find((a) => a.numero === ctx.state[stateKey]);
        if (cur) inp.value = formatAlunoLabel(ctx, cur);
      }
    }
  });
}

export function renderComparatorSubjects(ctx, a1, a2) {
  const semFilterEl = document.getElementById('comparatorSemesterFilter');
  const summaryEl = document.getElementById('comparatorSemesterSummary');
  const tbody = document.getElementById('comparatorSubjectsTableBody');
  const cardsEl = document.getElementById('comparatorSubjectsCards');
  const tableWrapEl = document.getElementById('comparatorSubjectsTableContainer');
  const th1 = document.getElementById('thCompAluno1');
  const th2 = document.getElementById('thCompAluno2');
  if (!semFilterEl || !tbody) return;

  const { state, DATA } = ctx;
  const name1 = ctx.getStudentDisplayName(a1);
  const name2 = ctx.getStudentDisplayName(a2);
  if (th1) th1.textContent = name1;
  if (th2) th2.textContent = name2;

  const semestres = DATA.metadata.semestres || [];
  const pills = [
    { id: 'ALL', label: 'Todos' },
    ...semestres.map((s) => ({ id: s, label: ctx.formatSemesterLabel(s, { prefix: 'Sem. ' }) })),
  ];

  semFilterEl.innerHTML = pills
    .map((p) => {
      const active = state.comparatorSemester === p.id;
      const cls = active
        ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
        : 'bg-slate-900/70 text-slate-400 border-slate-700/80 hover:text-white hover:bg-slate-800';
      return `<button type="button" data-csem="${escapeHtml(p.id)}" class="px-3 py-1.5 rounded-xl text-xs font-bold border transition ${cls}">${escapeHtml(p.label)}</button>`;
    })
    .join('');

  semFilterEl.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.comparatorSemester = btn.getAttribute('data-csem');
      renderComparatorSubjects(ctx, a1, a2);
    });
  });

  const filterSem = (d) => state.comparatorSemester === 'ALL' || d.semestre === state.comparatorSemester;
  const map1 = new Map();
  const map2 = new Map();
  const rowsMap = new Map();

  const addToMap = (discList, targetMap) => {
    discList.filter(filterSem).forEach((d) => {
      const key = `${d.semestre}||${d.grupoEquivalente || d.nome}`;
      if (!targetMap.has(key)) targetMap.set(key, d);
      if (!rowsMap.has(key)) {
        rowsMap.set(key, {
          key,
          semestre: d.semestre,
          semestreOrdem: d.semestreOrdem,
          nome: d.grupoEquivalente || d.nome,
          militar: d.militar,
          isParcial: d.isParcial,
          mediaTurma: d.mediaTurma,
        });
      } else if (rowsMap.get(key).mediaTurma == null && d.mediaTurma != null) {
        rowsMap.get(key).mediaTurma = d.mediaTurma;
      }
    });
  };

  addToMap(a1.disciplinas || [], map1);
  addToMap(a2.disciplinas || [], map2);

  const searchQ = (state.comparatorSubjectSearch || '').trim().toLowerCase();
  const rows = [...rowsMap.values()].filter((r) => {
    if (state.comparatorOnlyCommon && !(map1.has(r.key) && map2.has(r.key))) return false;
    if (state.comparatorTypeFilter === 'grad' && r.militar) return false;
    if (state.comparatorTypeFilter === 'mil' && !r.militar) return false;
    if (searchQ && !String(r.nome || '').toLowerCase().includes(searchQ)) return false;
    return true;
  });

  rows.sort((x, y) => {
    const gx1 = map1.get(x.key)?.notaEfetiva ?? null;
    const gx2 = map2.get(x.key)?.notaEfetiva ?? null;
    const gy1 = map1.get(y.key)?.notaEfetiva ?? null;
    const gy2 = map2.get(y.key)?.notaEfetiva ?? null;
    if (state.comparatorSubjectSort === 'diff_desc') {
      const dx = gx1 !== null && gx2 !== null ? Math.abs(gx1 - gx2) : -1;
      const dy = gy1 !== null && gy2 !== null ? Math.abs(gy1 - gy2) : -1;
      if (dy !== dx) return dy - dx;
    } else if (state.comparatorSubjectSort === 'g1_desc') {
      if ((gy1 ?? -1) !== (gx1 ?? -1)) return (gy1 ?? -1) - (gx1 ?? -1);
    } else if (state.comparatorSubjectSort === 'g2_desc') {
      if ((gy2 ?? -1) !== (gx2 ?? -1)) return (gy2 ?? -1) - (gx2 ?? -1);
    } else if (state.comparatorSubjectSort === 'turma_desc') {
      if ((y.mediaTurma ?? -1) !== (x.mediaTurma ?? -1)) return (y.mediaTurma ?? -1) - (x.mediaTurma ?? -1);
    }
    if (x.semestreOrdem !== y.semestreOrdem) return x.semestreOrdem - y.semestreOrdem;
    return String(x.nome || '').localeCompare(String(y.nome || ''), 'pt-BR');
  });

  let wins1 = 0;
  let wins2 = 0;
  let ties = 0;
  const grades1 = [];
  const grades2 = [];

  const fmtSub = (d) => {
    if (!d) return '';
    const parts = [];
    const veVal = d.mve ?? d.ve;
    if (veVal !== null && veVal !== undefined) parts.push(`VE ${fmtNum(veVal)}`);
    if (d.vc !== null && d.vc !== undefined) parts.push(`VC ${fmtNum(d.vc)}`);
    if (d.vf !== null && d.vf !== undefined) parts.push(`VF ${fmtNum(d.vf)}`);
    const vfInfo = calcVfNecessaria(d);
    if (vfInfo && vfInfo.tipo === 'exact') {
      const st = getVfColorStyle(vfInfo);
      parts.push(`<span class="${st.text} font-bold">(${escapeHtml(vfInfo.label)})</span>`);
    }
    return parts.join(' · ');
  };

  const enriched = rows.map((r) => {
    const d1 = map1.get(r.key);
    const d2 = map2.get(r.key);
    const g1 = d1?.notaEfetiva ?? null;
    const g2 = d2?.notaEfetiva ?? null;
    if (g1 !== null && (state.comparatorTypeFilter === 'mil' || !r.militar)) grades1.push(g1);
    if (g2 !== null && (state.comparatorTypeFilter === 'mil' || !r.militar)) grades2.push(g2);

    let diffHtml = '<span class="text-slate-500">-</span>';
    if (g1 !== null && g2 !== null) {
      const diff = Math.round((g1 - g2) * 100) / 100;
      if (diff > 0) {
        wins1++;
        diffHtml = `<span class="text-blue-400 font-bold">+${diff.toFixed(2)}</span>`;
      } else if (diff < 0) {
        wins2++;
        diffHtml = `<span class="text-emerald-400 font-bold">${diff.toFixed(2)}</span>`;
      } else {
        ties++;
        diffHtml = '<span class="text-slate-400 font-semibold">0.00</span>';
      }
    }

    const badges = [];
    if (r.militar) badges.push('<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-bold">Militar</span>');
    if (r.isParcial) badges.push('<span class="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 text-[10px] font-bold">Parcial</span>');

    return { r, g1, g2, sub1: fmtSub(d1), sub2: fmtSub(d2), diffHtml, badgesHtml: badges.join('') };
  });

  tbody.innerHTML =
    enriched
      .map(
        ({ r, g1, g2, sub1, sub2, diffHtml, badgesHtml }) => `
    <tr class="table-hover-row border-b border-slate-800/40">
      <td class="py-2.5 px-3 font-mono-numbers text-slate-400">${escapeHtml(r.semestre)}</td>
      <td class="py-2.5 px-4 text-slate-200 font-semibold">
        <div class="flex flex-wrap items-center gap-1.5">
          <span>${escapeHtml(r.nome)}</span>
          ${badgesHtml}
        </div>
      </td>
      <td class="py-2.5 px-3 text-right font-mono-numbers">
        <div class="font-bold ${g1 !== null && g2 !== null && g1 > g2 ? 'text-blue-400' : 'text-slate-200'}">${g1 !== null ? fmtNum(g1) : '-'}</div>
        ${sub1 ? `<div class="text-[10px] text-slate-500">${sub1}</div>` : ''}
      </td>
      <td class="py-2.5 px-3 text-right font-mono-numbers">
        <div class="font-bold ${g1 !== null && g2 !== null && g2 > g1 ? 'text-emerald-400' : 'text-slate-200'}">${g2 !== null ? fmtNum(g2) : '-'}</div>
        ${sub2 ? `<div class="text-[10px] text-slate-500">${sub2}</div>` : ''}
      </td>
      <td class="py-2.5 px-3 text-right font-mono-numbers">${diffHtml}</td>
      <td class="py-2.5 px-3 text-right font-mono-numbers text-slate-400">${fmtNum(r.mediaTurma)}</td>
    </tr>
  `
      )
      .join('') || '<tr><td colspan="6" class="py-6 text-center text-slate-400">Nenhuma disciplina para o filtro selecionado.</td></tr>';

  if (cardsEl && tableWrapEl) {
    const isMobile = document.body.classList.contains('is-mobile');
    if (isMobile) {
      cardsEl.classList.remove('hidden');
      tableWrapEl.classList.add('hidden');
      cardsEl.innerHTML =
        enriched
          .map(
            ({ r, g1, g2, sub1, sub2, diffHtml, badgesHtml }) => `
        <div class="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <span class="text-[10px] font-mono-numbers font-bold text-slate-400">Sem. ${escapeHtml(r.semestre)} · Turma ${fmtNum(r.mediaTurma)}</span>
              <div class="text-xs font-bold text-slate-100 flex flex-wrap items-center gap-1.5 mt-0.5">
                <span>${escapeHtml(r.nome)}</span>
                ${badgesHtml}
              </div>
            </div>
            <div class="text-xs font-mono-numbers shrink-0">${diffHtml}</div>
          </div>
          <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80 text-xs">
            <div class="p-2 rounded-lg bg-slate-950/60">
              <span class="text-[10px] text-blue-400 font-bold block truncate">${escapeHtml(name1)}</span>
              <span class="font-extrabold font-mono-numbers ${g1 !== null && g2 !== null && g1 > g2 ? 'text-blue-400' : 'text-slate-200'}">${g1 !== null ? fmtNum(g1) : '-'}</span>
              ${sub1 ? `<span class="text-[10px] text-slate-500 block">${sub1}</span>` : ''}
            </div>
            <div class="p-2 rounded-lg bg-slate-950/60">
              <span class="text-[10px] text-emerald-400 font-bold block truncate">${escapeHtml(name2)}</span>
              <span class="font-extrabold font-mono-numbers ${g1 !== null && g2 !== null && g2 > g1 ? 'text-emerald-400' : 'text-slate-200'}">${g2 !== null ? fmtNum(g2) : '-'}</span>
              ${sub2 ? `<span class="text-[10px] text-slate-500 block">${sub2}</span>` : ''}
            </div>
          </div>
        </div>
      `
          )
          .join('') || '<div class="py-6 text-center text-xs text-slate-400">Nenhuma disciplina para o filtro selecionado.</div>';
    } else {
      cardsEl.classList.add('hidden');
      tableWrapEl.classList.remove('hidden');
    }
  }

  if (summaryEl) {
    const avg1 = grades1.length ? grades1.reduce((s, v) => s + v, 0) / grades1.length : null;
    const avg2 = grades2.length ? grades2.reduce((s, v) => s + v, 0) / grades2.length : null;
    const scopeLabel = state.comparatorSemester === 'ALL' ? 'Todos' : `Sem. ${state.comparatorSemester}`;
    const avgTypeLabel = state.comparatorTypeFilter === 'mil' ? 'Militar' : 'Graduação';
    summaryEl.innerHTML = `
      <div class="p-3 rounded-xl bg-slate-900/60 border border-blue-500/20 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <span class="text-[10px] uppercase font-bold text-blue-400 block truncate">${escapeHtml(name1)} (${escapeHtml(scopeLabel)})</span>
          <span class="text-xs text-slate-400">${escapeHtml(avgTypeLabel)} · ${grades1.length} disc.</span>
        </div>
        <span class="text-lg font-extrabold text-blue-400 font-mono-numbers shrink-0">${fmtNum(avg1)}</span>
      </div>
      <div class="p-3 rounded-xl bg-slate-900/60 border border-emerald-500/20 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <span class="text-[10px] uppercase font-bold text-emerald-400 block truncate">${escapeHtml(name2)} (${escapeHtml(scopeLabel)})</span>
          <span class="text-xs text-slate-400">${escapeHtml(avgTypeLabel)} · ${grades2.length} disc.</span>
        </div>
        <span class="text-lg font-extrabold text-emerald-400 font-mono-numbers shrink-0">${fmtNum(avg2)}</span>
      </div>
      <div class="p-3 rounded-xl bg-slate-900/60 border border-slate-700/60 flex items-center justify-between gap-2">
        <div>
          <span class="text-[10px] uppercase font-bold text-indigo-400 block">Confronto Direto</span>
          <span class="text-xs text-slate-400">${wins1 + wins2 + ties} em comum</span>
        </div>
        <div class="text-xs font-extrabold font-mono-numbers shrink-0">
          <span class="text-blue-400">${wins1}</span>
          <span class="text-slate-500 mx-1">×</span>
          <span class="text-emerald-400">${wins2}</span>
          <span class="text-slate-500 ml-1 font-normal">(${ties} emp.)</span>
        </div>
      </div>
    `;
  }
}

export function renderStudentComparator(ctx) {
  const { DATA, state, charts } = ctx;
  const a1 = DATA.alunos.find((a) => a.numero === state.comparatorA) || DATA.alunos[0];
  const a2 = DATA.alunos.find((a) => a.numero === state.comparatorB) || DATA.alunos[1];

  const cardsContainer = document.getElementById('comparatorComparisonCards');
  if (!a1 || !a2) {
    if (cardsContainer) {
      cardsContainer.innerHTML =
        '<div class="col-span-2 p-6 text-center text-xs text-slate-400">É necessário ter pelo menos 2 alunos cadastrados nesta turma para comparar 1x1.</div>';
    }
    if (charts.comparator) {
      charts.comparator.destroy();
      charts.comparator = null;
    }
    return;
  }

  const inp1 = document.getElementById('searchAluno1');
  const inp2 = document.getElementById('searchAluno2');
  if (inp1 && document.activeElement !== inp1) inp1.value = formatAlunoLabel(ctx, a1);
  if (inp2 && document.activeElement !== inp2) inp2.value = formatAlunoLabel(ctx, a2);

  if (cardsContainer) {
    cardsContainer.innerHTML = [a1, a2]
      .map((aluno, idx) => {
        const color = idx === 0 ? 'text-blue-400' : 'text-emerald-400';
        const border = idx === 0 ? 'border-blue-500/40' : 'border-emerald-500/40';
        return `
          <div class="glass-card p-4 sm:p-5 rounded-2xl border ${border}">
            <div class="flex items-center justify-between mb-3">
              <span class="text-xs font-bold uppercase tracking-wider ${color}">Aluno ${idx + 1}</span>
              <span class="text-xs font-mono-numbers text-slate-400">#${aluno.rankGraduacao} Grad</span>
            </div>
            <div class="flex items-center gap-3 mb-3">
              <div class="w-11 h-11 rounded-xl bg-slate-800 flex items-center justify-center font-extrabold text-white text-base overflow-hidden shrink-0">
                ${renderAvatarInnerHtml(ctx, aluno)}
              </div>
              <div class="min-w-0">
                <h3 class="font-extrabold text-sm sm:text-base text-white truncate">${escapeHtml(ctx.getStudentDisplayName(aluno, { showSelfPrivacyHint: true }))}</h3>
                <div class="flex items-center gap-1.5 mt-1 flex-wrap">
                  ${getCourseBadge(aluno.curso)}
                  ${getVinculoBadge(aluno.vinculo)}
                </div>
              </div>
            </div>
            <div class="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800 text-center">
              <div class="p-2 rounded-xl bg-slate-900/60">
                <span class="text-[10px] font-bold text-blue-400 uppercase block">CR Grad</span>
                <span class="text-base font-extrabold text-blue-400 font-mono-numbers">${fmtNum(aluno.mediaGraduacao)}</span>
              </div>
              <div class="p-2 rounded-xl bg-slate-900/60">
                <span class="text-[10px] font-bold text-slate-400 uppercase block">CR Geral</span>
                <span class="text-base font-extrabold text-slate-200 font-mono-numbers">${fmtNum(aluno.mediaGeral)}</span>
              </div>
              <div class="p-2 rounded-xl bg-slate-900/60">
                <span class="text-[10px] font-bold text-amber-400 uppercase block">${escapeHtml(ctx.currentSem)}</span>
                <span class="text-base font-extrabold text-amber-400 font-mono-numbers">${fmtNum(aluno.media32)}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const canvasCtx = document.getElementById('chartComparator')?.getContext('2d');
  if (canvasCtx) {
    if (charts.comparator) charts.comparator.destroy();
    const pal = getChartPalette(state.theme);
    const compact = isNarrowViewport();
    const semestres = DATA.metadata.semestres || [];
    const isSem = state.comparatorMetric === 'semestral';

    const getTrajectory = (aluno) =>
      semestres.map((s) => {
        const ev = aluno.evolucao.find((e) => e.semestre === s);
        if (!ev) return null;
        return isSem ? ev.mediaGradSemestre : ev.mediaGradCumulativo;
      });

    const scopedBench = ctx.getScopedSemestresBenchmark();
    const dataA1 = getTrajectory(a1);
    const dataA2 = getTrajectory(a2);
    const dataTurma = isSem
      ? scopedBench.map((s) => s.mediaGraduacaoTurma)
      : scopedBench.map((s) => s.mediaGraduacaoTurmaCumulativa);

    const nameA1 = ctx.getStudentDisplayName(a1);
    const nameA2 = ctx.getStudentDisplayName(a2);
    const subtitle = document.getElementById('comparatorSubtitle');
    if (subtitle) {
      subtitle.textContent = isSem
        ? `${nameA1} vs ${nameA2} vs Turma (Semestral)`
        : `${nameA1} vs ${nameA2} vs Turma (CR Cumulativo)`;
    }

    const compBounds = computeDynamicBounds([dataA1, dataA2, dataTurma], 0.8, 0.2);

    charts.comparator = new window.Chart(canvasCtx, {
      type: 'line',
      data: {
        labels: semestres.map((s) => (compact ? s : ctx.formatSemesterLabel(s, { prefix: 'Sem. ' }))),
        datasets: [
          { label: nameA1, data: dataA1, borderColor: '#3b82f6', backgroundColor: '#3b82f6', pointRadius: compact ? 4 : 5, borderWidth: 3, tension: 0.25 },
          { label: nameA2, data: dataA2, borderColor: '#10b981', backgroundColor: '#10b981', pointRadius: compact ? 4 : 5, borderWidth: 3, tension: 0.25 },
          { label: isSem ? 'Turma (Semestral)' : 'Turma (Cumulativo)', data: dataTurma, borderColor: '#64748b', backgroundColor: '#64748b', borderDash: [5, 5], pointRadius: 3, borderWidth: 2, tension: 0.25 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: pal.tooltipBg,
            padding: 10,
            callbacks: {
              label: (c) => `${c.dataset.label}: ${c.parsed.y !== null ? c.parsed.y.toFixed(2) : '-'}`,
            },
          },
        },
        scales: {
          y: {
            min: compBounds.min,
            max: compBounds.max,
            grid: { color: pal.gridColor },
            ticks: {
              color: pal.tickColor,
              stepSize: compBounds.stepSize,
              callback: (v) => Number(v).toFixed(2),
              font: { family: 'JetBrains Mono', size: compact ? 10 : 11 },
            },
          },
          x: {
            grid: { color: pal.subtleGridColor },
            ticks: { color: pal.axisLabelColor, font: { weight: '600', size: compact ? 10 : 11 } },
          },
        },
      },
    });
  }

  renderComparatorSubjects(ctx, a1, a2);
  refreshIcons();
}

export function initStudentComparator(ctx) {
  const inp1 = document.getElementById('searchAluno1');
  const inp2 = document.getElementById('searchAluno2');
  if (!inp1 || !inp2) return;

  if (!ctx.state.comparatorInitialized) {
    ctx.state.comparatorInitialized = true;
    setupComparatorSearch(ctx, 'searchAluno1', 'resultsAluno1', 'comparatorA');
    setupComparatorSearch(ctx, 'searchAluno2', 'resultsAluno2', 'comparatorB');

    document.querySelectorAll('#toggleComparatorMetric button').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.state.comparatorMetric = btn.getAttribute('data-metric');
        updateToggleButtons('toggleComparatorMetric', ctx.state.comparatorMetric, 'bg-blue-600');
        renderStudentComparator(ctx);
      });
    });

    document.getElementById('btnSwapComparator')?.addEventListener('click', () => {
      const tmp = ctx.state.comparatorA;
      ctx.state.comparatorA = ctx.state.comparatorB;
      ctx.state.comparatorB = tmp;
      renderStudentComparator(ctx);
    });

    const rerenderSubjects = () => {
      renderComparatorSubjects(
        ctx,
        ctx.DATA.alunos.find((a) => a.numero === ctx.state.comparatorA) || ctx.DATA.alunos[0],
        ctx.DATA.alunos.find((a) => a.numero === ctx.state.comparatorB) || ctx.DATA.alunos[1]
      );
    };

    const chkCommon = document.getElementById('chkComparatorOnlyCommon');
    if (chkCommon) {
      chkCommon.checked = ctx.state.comparatorOnlyCommon;
      chkCommon.addEventListener('change', (e) => {
        ctx.state.comparatorOnlyCommon = e.target.checked;
        rerenderSubjects();
      });
    }
    document.getElementById('comparatorSubjectSearch')?.addEventListener('input', (e) => {
      ctx.state.comparatorSubjectSearch = e.target.value;
      rerenderSubjects();
    });
    document.getElementById('comparatorTypeFilter')?.addEventListener('change', (e) => {
      ctx.state.comparatorTypeFilter = e.target.value;
      rerenderSubjects();
    });
    document.getElementById('comparatorSubjectSort')?.addEventListener('change', (e) => {
      ctx.state.comparatorSubjectSort = e.target.value;
      rerenderSubjects();
    });
  }

  renderStudentComparator(ctx);
}
