import { COURSE_SHORT_LABELS } from '../config/constants.js';

export function isNarrowViewport() {
  return document.body.classList.contains('is-mobile') || window.innerWidth <= 640;
}

export function getChartPalette(themeName) {
  const isLight = themeName === 'light';
  return {
    isLight,
    tickColor: isLight ? '#334155' : '#94a3b8',
    axisLabelColor: isLight ? '#0f172a' : '#cbd5e1',
    courseTickColor: isLight ? '#1e293b' : '#e2e8f0',
    gridColor: isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.05)',
    subtleGridColor: isLight ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.03)',
    doughnutBorder: isLight ? '#ffffff' : themeName === 'military' ? '#09130d' : themeName === 'midnight' ? '#0c0717' : '#0b0f19',
    tooltipBg: isLight ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.96)',
  };
}

export function formatChartCourseLabel(curso) {
  if (!isNarrowViewport()) return curso;
  return COURSE_SHORT_LABELS[curso] || curso;
}

export function applyThemeToCharts(ctx) {
  const pal = getChartPalette(ctx.state.theme);
  const compact = isNarrowViewport();
  const fontSize = compact ? 10 : 11;

  Object.entries(ctx.charts).forEach(([key, ch]) => {
    if (!ch) return;
    if (ch.options?.scales) {
      Object.entries(ch.options.scales).forEach(([axis, sc]) => {
        if (sc.ticks) {
          sc.ticks.color = axis === 'y' && key === 'cursos' ? pal.courseTickColor : pal.tickColor;
          sc.ticks.font = { ...(sc.ticks.font || {}), size: fontSize };
        }
        if (sc.grid && sc.grid.display !== false) {
          sc.grid.color = pal.gridColor;
        }
      });
    }
    if (ch.options?.plugins?.legend?.labels) {
      ch.options.plugins.legend.labels.color = pal.axisLabelColor;
      ch.options.plugins.legend.labels.font = {
        ...(ch.options.plugins.legend.labels.font || {}),
        size: compact ? 10 : 11,
      };
    }
    if (key === 'vinculo' && ch.data?.datasets?.[0]) {
      ch.data.datasets[0].borderColor = pal.doughnutBorder;
    }
    ch.update();
  });
}
