import { COURSE_COLORS, COURSE_TO_SE, SE_GROUPS } from '../config/constants.js';
import { computeDynamicBounds } from '../domain/academicCalc.js';
import { getChartPalette, isNarrowViewport } from '../charts/chartTheme.js';
import { escapeHtml, fmtNum, getCourseBadge, refreshIcons, updateToggleButtons } from '../utils/format.js';

let cursosTabBound = false;

export function getCoursesWithSE(ctx) {
  const se3 = ctx.getGroupCourseObj('SE3');
  const se4 = ctx.getGroupCourseObj('SE4');
  return [
    ...ctx.getScopedCursosComparativo().filter((c) => c.qtdAlunos > 0),
    ...(se3 && se3.qtdAlunos > 0 ? [se3] : []),
    ...(se4 && se4.qtdAlunos > 0 ? [se4] : []),
  ];
}

export function renderCourseTogglePills(ctx) {
  const container = document.getElementById('courseTogglePills');
  if (!container) return;

  const pillItems = [
    ...(ctx.DATA.cursosComparativo || []).map((c) => ({
      id: c.curso,
      label: c.curso,
      color: COURSE_COLORS[c.curso] || '#3b82f6',
    })),
    { id: 'SE3', label: 'SE3 (Consolidado)', color: SE_GROUPS.SE3.color },
    { id: 'SE4', label: 'SE4 (Consolidado)', color: SE_GROUPS.SE4.color },
  ];

  container.innerHTML = pillItems
    .map((item) => {
      const active = ctx.state.activeCoursesInChart.has(item.id);
      const border = active ? `border-color: ${item.color};` : 'border-color: rgba(148,163,184,0.2); opacity: 0.55;';
      const bg = active ? `background-color: ${item.color}22;` : 'background-color: transparent;';
      return `
        <button
          type="button"
          class="course-pill px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold border transition flex items-center gap-1.5"
          style="${border} ${bg} color: ${item.color};"
          data-toggle-course="${escapeHtml(item.id)}"
        >
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${item.color};"></span>
          <span>${escapeHtml(item.label)}</span>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('[data-toggle-course]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const curso = btn.getAttribute('data-toggle-course');
      if (ctx.state.activeCoursesInChart.has(curso)) ctx.state.activeCoursesInChart.delete(curso);
      else ctx.state.activeCoursesInChart.add(curso);
      renderCourseTogglePills(ctx);
      updateCourseEvolutionChart(ctx);
    });
  });
}

function buildCourseChartDatasets(ctx, semestres, isSem) {
  const scopedBench = ctx.getScopedSemestresBenchmark();
  const scopedCursos = ctx.getScopedCursosComparativo();
  const compact = isNarrowViewport();
  const cohortData = isSem
    ? scopedBench.map((b) => b.mediaGraduacaoTurma)
    : scopedBench.map((b) => b.mediaGraduacaoTurmaCumulativa);

  const datasets = [
    {
      label: isSem ? 'Turma (Semestral)' : 'Turma (Cumulativo)',
      data: cohortData,
      borderColor: '#94a3b8',
      backgroundColor: 'transparent',
      borderDash: [6, 6],
      pointRadius: compact ? 3 : 4,
      borderWidth: 2,
      order: 99,
    },
  ];

  scopedCursos.forEach((c) => {
    if (c.qtdAlunos > 0 && ctx.state.activeCoursesInChart.has(c.curso)) {
      const color = COURSE_COLORS[c.curso] || '#3b82f6';
      const vals = isSem ? semestres.map((s) => c.semestres[s]) : semestres.map((s) => c.semestresCumulativo[s]);
      datasets.push({
        label: c.curso,
        data: vals,
        borderColor: color,
        backgroundColor: color,
        pointBackgroundColor: color,
        pointBorderColor: '#fff',
        pointRadius: compact ? 3.5 : 5,
        borderWidth: 2.5,
        tension: 0.25,
      });
    }
  });

  ['SE3', 'SE4'].forEach((seKey) => {
    if (ctx.state.activeCoursesInChart.has(seKey)) {
      const grp = ctx.getGroupCourseObj(seKey);
      if (!grp) return;
      const color = SE_GROUPS[seKey].color;
      const vals = isSem ? semestres.map((s) => grp.semestres[s]) : semestres.map((s) => grp.semestresCumulativo[s]);
      datasets.push({
        label: `${seKey} (Consolidado)`,
        data: vals,
        borderColor: color,
        backgroundColor: color,
        borderDash: [3, 3],
        pointBackgroundColor: color,
        pointBorderColor: '#fff',
        pointRadius: compact ? 3.5 : 5,
        borderWidth: 3,
        tension: 0.25,
      });
    }
  });

  return datasets;
}

export function renderCourseEvolutionMultiLineChart(ctx) {
  const canvasCtx = document.getElementById('chartCursosEvolucao')?.getContext('2d');
  if (!canvasCtx) return;
  if (ctx.charts.cursosEvolucao) ctx.charts.cursosEvolucao.destroy();

  const pal = getChartPalette(ctx.state.theme);
  const compact = isNarrowViewport();
  const semestres = ctx.DATA.metadata.semestres || [];
  const labels = semestres.map((s) => (compact ? s : ctx.formatSemesterLabel(s, { prefix: 'Sem. ' })));
  const isSem = ctx.state.courseMetric === 'semestral';
  const datasets = buildCourseChartDatasets(ctx, semestres, isSem);
  const yBounds = computeDynamicBounds(datasets, 1.0, 0.2);

  ctx.charts.cursosEvolucao = new window.Chart(canvasCtx, {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: !compact,
          position: 'top',
          labels: { color: pal.axisLabelColor, font: { size: 11, weight: '600' }, boxWidth: 12 },
        },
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
          min: yBounds.min,
          max: yBounds.max,
          grid: { color: pal.gridColor },
          ticks: {
            color: pal.tickColor,
            stepSize: yBounds.stepSize,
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

export function updateCourseEvolutionChart(ctx) {
  const ch = ctx.charts.cursosEvolucao;
  if (!ch) return;
  const compact = isNarrowViewport();
  const semestres = ctx.DATA.metadata.semestres || [];
  const isSem = ctx.state.courseMetric === 'semestral';
  const datasets = buildCourseChartDatasets(ctx, semestres, isSem);
  const yBounds = computeDynamicBounds(datasets, 1.0, 0.2);
  ch.data.labels = semestres.map((s) => (compact ? s : ctx.formatSemesterLabel(s, { prefix: 'Sem. ' })));
  ch.data.datasets = datasets;
  ch.options.plugins.legend.display = !compact;
  ch.options.scales.y.min = yBounds.min;
  ch.options.scales.y.max = yBounds.max;
  ch.options.scales.y.ticks.stepSize = yBounds.stepSize;
  ch.update();
}

export function renderCourseCards(ctx) {
  const container = document.getElementById('courseCardsContainer');
  if (!container) return;
  const isSem = ctx.state.courseMetric === 'semestral';
  const sems = ctx.DATA.metadata.semestres || [ctx.currentSem];

  container.innerHTML = getCoursesWithSE(ctx)
    .map((c) => {
      const src = isSem ? c.semestres : c.semestresCumulativo;
      const highlight = c.isSEGroup ? 'border-purple-500/30 bg-slate-900/80' : 'border-slate-800';
      const cols = Math.min(Math.max(sems.length, 1), 6);
      const topName = c.melhorAlunoObj ? ctx.getStudentDisplayName(c.melhorAlunoObj) : c.melhorAluno;

      return `
        <div class="glass-panel p-4 rounded-2xl border ${highlight} space-y-3 shadow-md">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0 flex-wrap">
              ${getCourseBadge(c.curso)}
              <span class="text-xs text-slate-400 font-semibold font-mono-numbers">${c.qtdAlunos} al.</span>
            </div>
            <div class="text-right shrink-0">
              <span class="text-[10px] text-slate-400 uppercase font-semibold block">CR Graduação</span>
              <span class="text-lg font-black text-blue-400 font-mono-numbers">${fmtNum(c.mediaGraduacao)}</span>
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1.5 text-xs">
            <div class="flex items-center justify-between gap-2 text-slate-300">
              <span class="text-slate-400 inline-flex items-center gap-1 shrink-0"><i data-lucide="trophy" class="w-3.5 h-3.5 text-amber-400"></i> 1º Lugar</span>
              <span class="font-bold text-slate-200 truncate">${escapeHtml(topName)}</span>
            </div>
            <div class="flex items-center justify-between text-slate-300">
              <span class="text-slate-400">Faixa de CR</span>
              <span class="font-mono-numbers">
                <span class="text-rose-400 font-bold">${fmtNum(c.menorCR)}</span> – <span class="text-emerald-400 font-bold">${fmtNum(c.maiorCR)}</span>
              </span>
            </div>
          </div>

          <div>
            <span class="text-[10px] text-slate-400 uppercase font-semibold block mb-1">
              ${isSem ? 'Médias por Período' : 'CR Acumulado até o Período'}
            </span>
            <div class="grid gap-1 text-center" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr))">
              ${sems
                .map((s) => {
                  const isPar = ctx.isSemesterParcial(s);
                  const boxCls = isPar ? 'bg-amber-500/10 border-amber-500/30' : 'bg-slate-900 border-slate-800';
                  const lblCls = isPar ? 'text-amber-400 font-bold' : 'text-slate-400 font-semibold';
                  const valCls = isPar ? 'text-amber-400' : 'text-slate-200';
                  return `
                    <div class="p-1 rounded-lg border ${boxCls}">
                      <span class="text-[9px] block ${lblCls}">${escapeHtml(s)}</span>
                      <span class="font-bold text-xs font-mono-numbers ${valCls}">${fmtNum(src[s])}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      `;
    })
    .join('');
}

export function renderCourseMatrixTable(ctx) {
  const tbody = document.getElementById('courseComparisonTableBody');
  if (!tbody) return;
  const semestres = ctx.DATA.metadata.semestres || [ctx.currentSem];

  const headerRow = document.getElementById('courseComparisonHeaderRow');
  if (headerRow) {
    headerRow.innerHTML = `
      <th class="py-3 px-4">Especialidade</th>
      <th class="py-3 px-3 text-center">Alunos</th>
      <th class="py-3 px-4 text-right text-blue-400">CR Graduação</th>
      ${semestres
        .map((s) => {
          const isPar = ctx.isSemesterParcial(s);
          return `<th class="py-3 px-3 text-right ${isPar ? 'text-amber-400' : ''}">${escapeHtml(ctx.formatSemesterLabel(s, { prefix: 'Sem. ' }))}</th>`;
        })
        .join('')}
      <th class="py-3 px-4 text-right">Mín / Máx</th>
      <th class="py-3 px-4">Destaque (#1)</th>
    `;
  }

  const isSem = ctx.state.courseMetric === 'semestral';
  const subtitle = document.getElementById('courseMatrixSubtitle');
  if (subtitle) {
    subtitle.textContent = isSem
      ? 'Médias isoladas por período e destaques de cada especialidade'
      : 'CR de Graduação acumulado até cada período por especialidade';
  }

  tbody.innerHTML = getCoursesWithSE(ctx)
    .map((c) => {
      const src = isSem ? c.semestres : c.semestresCumulativo;
      const rowCls = c.isSEGroup
        ? 'table-hover-row border-b border-slate-800/60 bg-slate-900/60'
        : 'table-hover-row border-b border-slate-800/40';
      const topName = c.melhorAlunoObj ? ctx.getStudentDisplayName(c.melhorAlunoObj) : c.melhorAluno;

      return `
        <tr class="${rowCls}">
          <td class="py-3 px-4 font-bold text-white">${getCourseBadge(c.curso)}</td>
          <td class="py-3 px-3 text-center text-slate-400 font-mono-numbers">${c.qtdAlunos}</td>
          <td class="py-3 px-4 text-right font-extrabold text-blue-400 font-mono-numbers text-sm">${fmtNum(c.mediaGraduacao)}</td>
          ${semestres
            .map((s) => {
              const cellCls = ctx.isSemesterParcial(s) ? 'text-amber-400 font-bold' : 'text-slate-300';
              return `<td class="py-3 px-3 text-right font-mono-numbers ${cellCls}">${fmtNum(src[s])}</td>`;
            })
            .join('')}
          <td class="py-3 px-4 text-right font-mono-numbers text-slate-400 text-[11px]">
            <span class="text-rose-400">${fmtNum(c.menorCR)}</span> / <span class="text-emerald-400">${fmtNum(c.maiorCR)}</span>
          </td>
          <td class="py-3 px-4 font-bold text-slate-200">
            <span class="inline-flex items-center gap-1.5">
              <i data-lucide="trophy" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>
              <span>${escapeHtml(topName)}</span>
            </span>
          </td>
        </tr>
      `;
    })
    .join('');

  renderCourseCards(ctx);

  const cardsEl = document.getElementById('courseCardsContainer');
  const tableEl = document.getElementById('courseTableContainer');
  if (cardsEl && tableEl) {
    cardsEl.classList.toggle('hidden', ctx.state.courseView !== 'cards');
    tableEl.classList.toggle('hidden', ctx.state.courseView === 'cards');
  }

  const toggleEl = document.getElementById('toggleCourseView');
  if (toggleEl) {
    toggleEl.querySelectorAll('button').forEach((btn) => {
      const isActive = btn.getAttribute('data-cview') === ctx.state.courseView;
      btn.className = isActive
        ? 'px-2.5 py-1 text-xs font-bold rounded-lg bg-blue-600 text-white transition flex items-center gap-1 shadow-sm'
        : 'px-2.5 py-1 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition flex items-center gap-1';
    });
  }

  refreshIcons();
}

export function renderCourseHeadToHead(ctx) {
  const scopedCursos = ctx.getScopedCursosComparativo();
  const findCourseOrSE = (val, fallbackIdx) => {
    if (SE_GROUPS[val] && ctx.DATA.alunos.some((a) => SE_GROUPS[val].cursos.includes(a.curso))) {
      return ctx.getGroupCourseObj(val);
    }
    return scopedCursos.find((c) => c.curso === val) || scopedCursos[fallbackIdx] || scopedCursos[0];
  };
  const cA = findCourseOrSE(ctx.state.courseA, 0);
  const cB = findCourseOrSE(ctx.state.courseB, 1);

  const cardsContainer = document.getElementById('courseHeadToHeadCards');
  if (!cA || !cB) {
    if (cardsContainer) {
      cardsContainer.innerHTML = '<div class="col-span-2 p-4 text-xs text-slate-400">Nenhuma especialidade disponível para comparação.</div>';
    }
    return;
  }

  if (cardsContainer) {
    cardsContainer.innerHTML = [cA, cB]
      .map((c, idx) => {
        const color = idx === 0 ? 'text-blue-400' : 'text-emerald-400';
        const border = idx === 0 ? 'border-blue-500/40' : 'border-emerald-500/40';
        const topName = c.melhorAlunoObj ? ctx.getStudentDisplayName(c.melhorAlunoObj) : c.melhorAluno;
        return `
          <div class="glass-card p-4 rounded-xl border ${border} space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase ${color}">Especialidade ${idx === 0 ? 'A' : 'B'}</span>
              <span class="text-xs font-mono-numbers text-slate-400">${c.qtdAlunos} alunos</span>
            </div>
            <div class="flex items-center justify-between gap-2">
              <h4 class="font-extrabold text-sm sm:text-base text-white truncate">${escapeHtml(c.curso)}</h4>
              <span class="text-lg font-extrabold ${color} font-mono-numbers shrink-0">${fmtNum(c.mediaGraduacao)}</span>
            </div>
            <div class="pt-2 border-t border-slate-800 text-xs flex justify-between gap-2 text-slate-400">
              <span class="truncate">Top 1: <strong class="text-slate-200">${escapeHtml(topName)}</strong></span>
              <span class="shrink-0">Máx: <strong class="text-emerald-400 font-mono-numbers">${fmtNum(c.maiorCR)}</strong></span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const canvasCtx = document.getElementById('chartCourseHeadToHead')?.getContext('2d');
  if (canvasCtx) {
    if (ctx.charts.courseH2H) ctx.charts.courseH2H.destroy();
    const pal = getChartPalette(ctx.state.theme);
    const compact = isNarrowViewport();
    const semestres = ctx.DATA.metadata.semestres || [];
    const isSem = ctx.state.courseMetric === 'semestral';
    const valsA = isSem ? semestres.map((s) => cA.semestres[s]) : semestres.map((s) => cA.semestresCumulativo[s]);
    const valsB = isSem ? semestres.map((s) => cB.semestres[s]) : semestres.map((s) => cB.semestresCumulativo[s]);
    const h2hBounds = computeDynamicBounds([valsA, valsB], 0.8, 0.2);

    ctx.charts.courseH2H = new window.Chart(canvasCtx, {
      type: 'bar',
      data: {
        labels: semestres.map((s) => (compact ? s : ctx.formatSemesterLabel(s, { prefix: 'Sem. ' }))),
        datasets: [
          { label: cA.curso, data: valsA, backgroundColor: 'rgba(59, 130, 246, 0.85)', borderRadius: 6 },
          { label: cB.curso, data: valsB, backgroundColor: 'rgba(16, 185, 129, 0.85)', borderRadius: 6 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { color: pal.axisLabelColor, font: { weight: 'bold', size: compact ? 10 : 11 } } },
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
            min: h2hBounds.min,
            max: h2hBounds.max,
            grid: { color: pal.gridColor },
            ticks: {
              color: pal.tickColor,
              stepSize: h2hBounds.stepSize,
              callback: (v) => Number(v).toFixed(2),
              font: { family: 'JetBrains Mono', size: compact ? 10 : 11 },
            },
          },
          x: {
            grid: { display: false },
            ticks: { color: pal.axisLabelColor, font: { size: compact ? 10 : 11 } },
          },
        },
      },
    });
  }
}

export function initCourseHeadToHead(ctx) {
  const selA = document.getElementById('selectCourseA');
  const selB = document.getElementById('selectCourseB');
  if (!selA || !selB) return;

  const opts = [
    ...(ctx.DATA.metadata.cursos || []).map(
      (c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}${COURSE_TO_SE[c] ? ` (${escapeHtml(COURSE_TO_SE[c])})` : ''}</option>`
    ),
    '<option value="SE3">SE3 — Eletrônica, Elétrica, Comunicações</option>',
    '<option value="SE4">SE4 — Mec. Armamento e Automóveis</option>',
  ].join('');
  selA.innerHTML = opts;
  selB.innerHTML = opts;
  selA.value = ctx.state.courseA;
  selB.value = ctx.state.courseB;

  if (!cursosTabBound) {
    selA.addEventListener('change', (e) => {
      ctx.state.courseA = e.target.value;
      renderCourseHeadToHead(ctx);
    });
    selB.addEventListener('change', (e) => {
      ctx.state.courseB = e.target.value;
      renderCourseHeadToHead(ctx);
    });
  }

  renderCourseHeadToHead(ctx);
}

export function initCursosComparisonTab(ctx) {
  renderCourseTogglePills(ctx);
  renderCourseEvolutionMultiLineChart(ctx);
  renderCourseMatrixTable(ctx);
  initCourseHeadToHead(ctx);

  if (!cursosTabBound) {
    cursosTabBound = true;
    document.getElementById('btnSelectSE3Courses')?.addEventListener('click', () => {
      ctx.state.activeCoursesInChart = new Set([...SE_GROUPS.SE3.cursos, 'SE3']);
      renderCourseTogglePills(ctx);
      updateCourseEvolutionChart(ctx);
    });
    document.getElementById('btnSelectSE4Courses')?.addEventListener('click', () => {
      ctx.state.activeCoursesInChart = new Set([...SE_GROUPS.SE4.cursos, 'SE4']);
      renderCourseTogglePills(ctx);
      updateCourseEvolutionChart(ctx);
    });
    document.getElementById('btnSelectAllCourses')?.addEventListener('click', () => {
      ctx.state.activeCoursesInChart = new Set(ctx.DATA.metadata.cursos);
      renderCourseTogglePills(ctx);
      updateCourseEvolutionChart(ctx);
    });
    document.getElementById('btnClearCourses')?.addEventListener('click', () => {
      ctx.state.activeCoursesInChart = new Set();
      renderCourseTogglePills(ctx);
      updateCourseEvolutionChart(ctx);
    });
    document.querySelectorAll('#toggleCourseMetric button').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.state.courseMetric = btn.getAttribute('data-metric');
        updateToggleButtons('toggleCourseMetric', ctx.state.courseMetric, 'bg-blue-600');
        updateCourseEvolutionChart(ctx);
        renderCourseMatrixTable(ctx);
        renderCourseHeadToHead(ctx);
      });
    });
  }
}
