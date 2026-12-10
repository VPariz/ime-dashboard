import { applyThemeToCharts } from '../charts/chartTheme.js';
import { refreshIcons } from '../utils/format.js';

export function applyPreBootTheme(themeName) {
  const t = themeName || 'dark';
  document.body.setAttribute('data-theme', t);
  try {
    localStorage.setItem('ime_theme', t);
  } catch {}
  ['authSelectTheme', 'selectTheme', 'mobileDrawerThemeSelect'].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel && sel.value !== t) sel.value = t;
  });
}

export function applyTheme(ctx, themeName) {
  ctx.state.theme = themeName || 'dark';
  applyPreBootTheme(ctx.state.theme);
  applyThemeToCharts(ctx);
}

export function isMobileDevice() {
  return (
    window.innerWidth <= 768 ||
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
  );
}

export function applyDeviceMode(ctx, mode) {
  ctx.state.deviceMode = mode;
  const isMobile = mode === 'mobile' || (mode === 'auto' && isMobileDevice());

  if (isMobile) {
    document.body.classList.add('is-mobile');
    document.body.classList.remove('is-desktop');
    ctx.state.rankingView = 'cards';
    ctx.state.modalDisciplineView = 'cards';
    ctx.state.courseView = 'cards';
  } else {
    document.body.classList.remove('is-mobile');
    document.body.classList.add('is-desktop');
    ctx.state.rankingView = 'table';
    ctx.state.modalDisciplineView = 'table';
    ctx.state.courseView = 'table';
  }

  const updatePair = (mobId, deskId) => {
    const btnMobile = document.getElementById(mobId);
    const btnDesktop = document.getElementById(deskId);
    if (!btnMobile || !btnDesktop) return;
    const activeCls = 'px-2.5 py-1 text-xs font-bold rounded-lg bg-blue-600 text-white transition flex items-center gap-1.5 shadow-sm';
    const idleCls = 'px-2.5 py-1 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition flex items-center gap-1.5';
    btnMobile.className = isMobile ? activeCls : idleCls;
    btnDesktop.className = isMobile ? idleCls : activeCls;
  };
  updatePair('btnModeMobile', 'btnModeDesktop');
  updatePair('btnDrawerModeMobile', 'btnDrawerModeDesktop');

  ctx.actions.renderRankingsTable?.();
  ctx.actions.updateOverviewCharts?.();
  if (ctx.state.currentTab === 'cursos') {
    ctx.actions.renderCourseMatrixTable?.();
    ctx.actions.updateCourseEvolutionChart?.();
  }
  if (ctx.state.activeStudentModal) {
    ctx.actions.renderModalDisciplinesTable?.();
  }
  if (ctx.state.currentTab === 'comparator') {
    ctx.actions.renderStudentComparator?.();
  }
  if (ctx.state.currentTab === 'disciplinas') {
    ctx.actions.renderDisciplinasFullTable?.();
  }
  if (ctx.state.currentTab === 'estagio') {
    ctx.actions.renderEstagioResult?.();
  }
  applyThemeToCharts(ctx);
  refreshIcons();
}
