import { COURSE_COLORS, SE_GROUPS } from '../config/constants.js';
import { computeDynamicBounds, matchesCourseFilter } from '../domain/academicCalc.js';
import { updateToggleButtons } from '../utils/format.js';
import { formatChartCourseLabel, getChartPalette, isNarrowViewport } from './chartTheme.js';

export function initOverviewCharts(ctx) {
  const { DATA, state, charts } = ctx;
  const pal = getChartPalette(state.theme);
  const compact = isNarrowViewport();

  // 1. Média por Especialidade (barra horizontal)
  const ctxCursos = document.getElementById('chartCursos')?.getContext('2d');
  if (ctxCursos) {
    if (charts.cursos) charts.cursos.destroy();
    const sortedCursos = [...(DATA.cursosComparativo || [])].sort((a, b) => b.mediaGraduacao - a.mediaGraduacao);
    const labels = sortedCursos.map((c) => formatChartCourseLabel(c.curso));
    const dataGrad = sortedCursos.map((c) => c.mediaGraduacao);
    const dataGeral = sortedCursos.map((c) => c.mediaGeral);
    const xBounds = computeDynamicBounds([dataGrad, dataGeral], 0.8, 0.15);

    charts.cursos = new window.Chart(ctxCursos, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'CR Graduação',
            data: dataGrad,
            backgroundColor: 'rgba(59, 130, 246, 0.85)',
            borderColor: '#3b82f6',
            borderWidth: 1,
            borderRadius: 6,
          },
          {
            label: 'CR Geral (80/20)',
            data: dataGeral,
            backgroundColor: 'rgba(99, 102, 241, 0.45)',
            borderColor: '#6366f1',
            borderWidth: 1,
            borderRadius: 6,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: pal.tooltipBg,
            padding: 10,
          },
        },
        scales: {
          x: {
            min: xBounds.min,
            max: xBounds.max,
            grid: { color: pal.gridColor },
            ticks: {
              color: pal.tickColor,
              stepSize: xBounds.stepSize,
              maxTicksLimit: compact ? 5 : 8,
              callback: (v) => Number(v).toFixed(2),
              font: { family: 'JetBrains Mono', size: compact ? 10 : 11 },
            },
          },
          y: {
            grid: { display: false },
            ticks: { color: pal.courseTickColor, font: { weight: '600', size: compact ? 10 : 11 } },
          },
        },
      },
    });
  }

  // 2. Evolução Semestral
  const ctxEvolucao = document.getElementById('chartEvolucao')?.getContext('2d');
  if (ctxEvolucao) {
    if (charts.evolucao) charts.evolucao.destroy();
    const semestres = DATA.metadata.semestres || [];
    const mediaTurma =
      state.overviewMetric === 'semestral'
        ? DATA.semestresBenchmark.map((s) => s.mediaGraduacaoTurma)
        : DATA.semestresBenchmark.map((s) => s.mediaGraduacaoTurmaCumulativa);
    const label =
      state.overviewMetric === 'semestral'
        ? 'Média de Graduação da Turma (Semestral)'
        : 'CR de Graduação Cumulativo da Turma';
    const evolBounds = computeDynamicBounds([mediaTurma], 0.8, 0.2);

    charts.evolucao = new window.Chart(ctxEvolucao, {
      type: 'line',
      data: {
        labels: semestres.map((s) => (compact ? s : ctx.formatSemesterLabel(s))),
        datasets: [
          {
            label,
            data: mediaTurma,
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            fill: true,
            tension: 0.3,
            pointBackgroundColor: '#10b981',
            pointBorderColor: '#fff',
            pointRadius: compact ? 4 : 5,
            pointHoverRadius: 7,
            borderWidth: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { left: 8, right: 6 } },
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
            min: evolBounds.min,
            max: evolBounds.max,
            afterFit: (axis) => {
              axis.width = Math.max(axis.width, compact ? 42 : 48);
            },
            grid: { color: pal.gridColor },
            ticks: {
              color: pal.tickColor,
              stepSize: evolBounds.stepSize,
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

  // 3. Distribuição de Vínculo
  const ctxVinculo = document.getElementById('chartVinculo')?.getContext('2d');
  if (ctxVinculo) {
    if (charts.vinculo) charts.vinculo.destroy();
    charts.vinculo = new window.Chart(ctxVinculo, {
      type: 'doughnut',
      data: {
        labels: ['Ativa', 'Reserva', 'CG'],
        datasets: [
          {
            data: [
              DATA.metadata.vinculos?.Ativa || 0,
              DATA.metadata.vinculos?.Reserva || 0,
              DATA.metadata.vinculos?.CG || 0,
            ],
            backgroundColor: [
              'rgba(16, 185, 129, 0.85)',
              'rgba(59, 130, 246, 0.85)',
              'rgba(245, 158, 11, 0.85)',
            ],
            borderColor: pal.doughnutBorder,
            borderWidth: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: pal.axisLabelColor, font: { size: compact ? 10 : 11, weight: '600' }, boxWidth: 12 },
          },
        },
      },
    });
  }

  // 4. Histograma de Faixas de CR
  const ctxDist = document.getElementById('chartDistribuicao')?.getContext('2d');
  if (ctxDist) {
    if (charts.distribuicao) charts.distribuicao.destroy();
    const shortLabels = ['≥ 9.0', '8.5–8.99', '8.0–8.49', '7.5–7.99', '7.0–7.49', '< 7.0'];
    const fullLabels = [
      '≥ 9.0 (Excelente)',
      '8.5 – 8.99',
      '8.0 – 8.49',
      '7.5 – 7.99',
      '7.0 – 7.49',
      '< 7.0 (Atenção)',
    ];
    const counts = [0, 0, 0, 0, 0, 0];
    (DATA.alunos || []).forEach((a) => {
      const cr = a.mediaGraduacao;
      if (cr >= 9.0) counts[0]++;
      else if (cr >= 8.5) counts[1]++;
      else if (cr >= 8.0) counts[2]++;
      else if (cr >= 7.5) counts[3]++;
      else if (cr >= 7.0) counts[4]++;
      else counts[5]++;
    });

    charts.distribuicao = new window.Chart(ctxDist, {
      type: 'bar',
      data: {
        labels: compact ? shortLabels : fullLabels,
        datasets: [
          {
            label: 'Alunos',
            data: counts,
            backgroundColor: [
              'rgba(16, 185, 129, 0.8)',
              'rgba(59, 130, 246, 0.8)',
              'rgba(99, 102, 241, 0.8)',
              'rgba(245, 158, 11, 0.8)',
              'rgba(249, 115, 22, 0.8)',
              'rgba(239, 68, 68, 0.8)',
            ],
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: {
            grid: { color: pal.gridColor },
            ticks: { color: pal.tickColor, precision: 0, font: { family: 'JetBrains Mono', size: compact ? 10 : 11 } },
          },
          x: {
            grid: { display: false },
            ticks: { color: pal.axisLabelColor, font: { size: compact ? 10 : 11 } },
          },
        },
      },
    });
  }

  document.querySelectorAll('#toggleOverviewMetric button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.overviewMetric = btn.getAttribute('data-metric');
      updateToggleButtons('toggleOverviewMetric', state.overviewMetric, 'bg-emerald-600');
      const subtitle =
        state.overviewMetric === 'semestral'
          ? `Média de Graduação por semestre (${ctx.formatSemesterRangeLabel()})`
          : 'CR de Graduação Cumulativo acumulado até cada período';
      const subEl = document.getElementById('overviewEvolucaoSubtitle');
      if (subEl) subEl.textContent = subtitle;
      updateOverviewCharts(ctx);
    });
  });
}

export function updateOverviewCharts(ctx) {
  const { DATA, state, charts, filteredAlunos } = ctx;
  const scopedCursos = ctx.getScopedCursosComparativo();
  const scopedBench = ctx.getScopedSemestresBenchmark();
  const compact = isNarrowViewport();

  if (charts.cursos) {
    const sortedCursos = [...scopedCursos]
      .filter((c) => c.qtdAlunos > 0)
      .sort((a, b) => (b.mediaGraduacao ?? 0) - (a.mediaGraduacao ?? 0));
    const rawNames = sortedCursos.map((c) => c.curso);
    const labels = rawNames.map((c) => formatChartCourseLabel(c));
    const dataGrad = sortedCursos.map((c) => c.mediaGraduacao);
    const dataGeral = sortedCursos.map((c) => c.mediaGeral);
    const xBounds = computeDynamicBounds([dataGrad, dataGeral], 0.8, 0.15);

    charts.cursos.data.labels = labels;
    charts.cursos.data.datasets[0].data = dataGrad;
    charts.cursos.data.datasets[1].data = dataGeral;
    charts.cursos.data.datasets[0].backgroundColor = rawNames.map((c) =>
      state.filterCurso === 'ALL' || matchesCourseFilter(c, state.filterCurso)
        ? 'rgba(59, 130, 246, 0.85)'
        : 'rgba(59, 130, 246, 0.18)'
    );
    charts.cursos.data.datasets[1].backgroundColor = rawNames.map((c) =>
      state.filterCurso === 'ALL' || matchesCourseFilter(c, state.filterCurso)
        ? 'rgba(99, 102, 241, 0.5)'
        : 'rgba(99, 102, 241, 0.1)'
    );
    charts.cursos.options.scales.x.min = xBounds.min;
    charts.cursos.options.scales.x.max = xBounds.max;
    charts.cursos.options.scales.x.ticks.stepSize = xBounds.stepSize;
    charts.cursos.update();
  }

  if (charts.vinculo) {
    charts.vinculo.data.datasets[0].data = [
      filteredAlunos.filter((a) => a.vinculo === 'Ativa').length,
      filteredAlunos.filter((a) => a.vinculo === 'Reserva').length,
      filteredAlunos.filter((a) => a.vinculo === 'CG').length,
    ];
    charts.vinculo.update();
  }

  if (charts.distribuicao) {
    const ranges = [0, 0, 0, 0, 0, 0];
    filteredAlunos.forEach((a) => {
      const cr = a.mediaGraduacao;
      if (cr >= 9.0) ranges[0]++;
      else if (cr >= 8.5) ranges[1]++;
      else if (cr >= 8.0) ranges[2]++;
      else if (cr >= 7.5) ranges[3]++;
      else if (cr >= 7.0) ranges[4]++;
      else ranges[5]++;
    });
    charts.distribuicao.data.labels = compact
      ? ['≥ 9.0', '8.5–8.99', '8.0–8.49', '7.5–7.99', '7.0–7.49', '< 7.0']
      : ['≥ 9.0 (Excelente)', '8.5 – 8.99', '8.0 – 8.49', '7.5 – 7.99', '7.0 – 7.49', '< 7.0 (Atenção)'];
    charts.distribuicao.data.datasets[0].data = ranges;
    charts.distribuicao.update();
  }

  if (!charts.evolucao) return;

  const semestres = DATA.metadata.semestres || [];
  const isSem = state.overviewMetric === 'semestral';
  const cohortData = isSem
    ? scopedBench.map((s) => s.mediaGraduacaoTurma)
    : scopedBench.map((s) => s.mediaGraduacaoTurmaCumulativa);
  const cohortLabel = isSem ? 'Média de Graduação (Semestral)' : 'CR Cumulativo (Turma)';

  charts.evolucao.data.labels = semestres.map((s) => (compact ? s : ctx.formatSemesterLabel(s)));
  charts.evolucao.data.datasets[0].label = cohortLabel;
  charts.evolucao.data.datasets[0].data = cohortData;

  if (state.filterCurso !== 'ALL') {
    const courseObj = SE_GROUPS[state.filterCurso]
      ? ctx.getGroupCourseObj(state.filterCurso)
      : scopedCursos.find((c) => c.curso === state.filterCurso);
    const courseData = semestres.map((s) => {
      if (!courseObj) return null;
      return isSem ? courseObj.semestres[s] : courseObj.semestresCumulativo[s];
    });
    const displayColor = SE_GROUPS[state.filterCurso]?.color || COURSE_COLORS[state.filterCurso] || '#3b82f6';
    const courseLabel = isSem ? `Semestral ${state.filterCurso}` : `Cumulativo ${state.filterCurso}`;

    if (charts.evolucao.data.datasets.length === 1) {
      charts.evolucao.data.datasets.push({
        label: courseLabel,
        data: courseData,
        borderColor: displayColor,
        backgroundColor: 'transparent',
        borderDash: [5, 5],
        pointBackgroundColor: displayColor,
        pointBorderColor: '#fff',
        pointRadius: compact ? 4 : 5,
        borderWidth: 2.5,
      });
    } else {
      charts.evolucao.data.datasets[1].label = courseLabel;
      charts.evolucao.data.datasets[1].data = courseData;
      charts.evolucao.data.datasets[1].borderColor = displayColor;
      charts.evolucao.data.datasets[1].pointBackgroundColor = displayColor;
    }
  } else if (charts.evolucao.data.datasets.length > 1) {
    charts.evolucao.data.datasets.pop();
  }

  const yBounds = computeDynamicBounds(charts.evolucao.data.datasets, 0.8, 0.2);
  charts.evolucao.options.scales.y.min = yBounds.min;
  charts.evolucao.options.scales.y.max = yBounds.max;
  charts.evolucao.options.scales.y.ticks.stepSize = yBounds.stepSize;
  charts.evolucao.update();
}
