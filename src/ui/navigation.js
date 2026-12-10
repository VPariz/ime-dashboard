import { refreshIcons } from '../utils/format.js';
import { applyTheme } from './themeAndDevice.js';

const SECONDARY_MOBILE_TABS = new Set(['cursos', 'disciplinas', 'proximos', 'comparator', 'estagio', 'gestao']);

export function closeMobileMoreSheet() {
  const sheet = document.getElementById('mobileMoreSheet');
  if (sheet) sheet.classList.add('hidden');
  document.body.classList.remove('mobile-sheet-open');
}

export function openMobileMoreSheet() {
  const sheet = document.getElementById('mobileMoreSheet');
  if (!sheet) return;
  sheet.classList.remove('hidden');
  document.body.classList.add('mobile-sheet-open');
  refreshIcons();
}

export function syncMobileBottomNavVisibility(ctx) {
  const btnMeuPainel = document.getElementById('mobileNavMeuPainelBtn');
  const btnCursosFallback = document.getElementById('mobileNavCursosFallbackBtn');
  const drawerMeuPainel = document.getElementById('drawerTabMeuPainelBtn');
  const drawerGestao = document.getElementById('drawerTabGestaoBtn');
  const drawerCareer = document.getElementById('drawerTabCareerBtn');
  const drawerCareerLbl = document.getElementById('drawerTabCareerLabel');
  const drawerTurmaWrap = document.getElementById('mobileDrawerTurmaWrap');

  if (btnMeuPainel) btnMeuPainel.classList.toggle('hidden', !ctx.hasMeuPainel);
  if (btnCursosFallback) btnCursosFallback.classList.toggle('hidden', ctx.hasMeuPainel);
  if (drawerMeuPainel) drawerMeuPainel.classList.toggle('hidden', !ctx.hasMeuPainel);

  const showGestao = ctx.canManageGrades && (!ctx.isSuperAdmin || ctx.isEffectiveAdminView());
  if (drawerGestao) drawerGestao.classList.toggle('hidden', !showGestao);

  if (drawerCareer) drawerCareer.classList.toggle('hidden', !ctx.activeCareerStage?.enabled);
  if (drawerCareerLbl && ctx.activeCareerStage?.tabLabel) {
    drawerCareerLbl.textContent = ctx.activeCareerStage.tabLabel;
  }

  const canSwitchTurma =
    (ctx.isSuperAdmin || ctx.isTempAdminView || ctx.sessionMeta.mode === 'demo') &&
    ctx.visibleTurmas.length > 0;
  if (drawerTurmaWrap) drawerTurmaWrap.classList.toggle('hidden', !canSwitchTurma);
}

export function switchTab(ctx, targetTab) {
  ctx.state.currentTab = targetTab;
  closeMobileMoreSheet();

  // Desktop Top Nav
  document.querySelectorAll('#navTabs button[data-tab]').forEach((b) => {
    const isTarget = b.getAttribute('data-tab') === targetTab;
    if (isTarget) {
      b.classList.add('active', 'text-blue-400', 'bg-blue-500/10', 'border-blue-500/30');
      b.classList.remove('text-slate-400');
    } else {
      b.classList.remove('active', 'text-blue-400', 'bg-blue-500/10', 'border-blue-500/30');
      b.classList.add('text-slate-400');
    }
  });

  // Mobile Bottom Nav (4 principais + Mais)
  const isSecondary = SECONDARY_MOBILE_TABS.has(targetTab) && !(targetTab === 'cursos' && !ctx.hasMeuPainel);
  document.querySelectorAll('#mobileBottomNav button[data-tab]').forEach((b) => {
    const isTarget = b.getAttribute('data-tab') === targetTab;
    b.classList.toggle('active', isTarget);
    b.classList.toggle('text-blue-400', isTarget);
    b.classList.toggle('text-slate-400', !isTarget);
  });
  const btnMore = document.getElementById('btnMobileMoreNav');
  if (btnMore) {
    btnMore.classList.toggle('active', isSecondary);
    btnMore.classList.toggle('text-blue-400', isSecondary);
    btnMore.classList.toggle('text-slate-400', !isSecondary);
  }

  // Highlight active item inside Mobile More Sheet
  document.querySelectorAll('#mobileMoreSheet button[data-tab]').forEach((b) => {
    const isTarget = b.getAttribute('data-tab') === targetTab;
    b.classList.toggle('border-blue-500/50', isTarget);
    b.classList.toggle('bg-blue-500/15', isTarget);
    b.classList.toggle('text-blue-300', isTarget);
  });

  // Tab content sections
  document.querySelectorAll('.tab-content').forEach((section) => section.classList.add('hidden'));
  const activeSection = document.getElementById(`tab-${targetTab}`);
  if (activeSection) {
    activeSection.classList.remove('hidden');
  }

  if (targetTab === 'meu-painel') {
    ctx.actions.initMeuPainelTab?.();
  } else if (targetTab === 'cursos') {
    if (!ctx.charts.cursosEvolucao) {
      ctx.actions.initCursosComparisonTab?.();
    } else {
      ctx.actions.renderCourseMatrixTable?.();
    }
  } else if (targetTab === 'rankings') {
    ctx.actions.renderRankingsTable?.();
  } else if (targetTab === 'vf') {
    ctx.actions.renderVfTab?.();
  } else if (targetTab === 'disciplinas') {
    ctx.actions.renderDisciplinasTab?.();
  } else if (targetTab === 'proximos') {
    ctx.actions.initProximosSemestresTab?.();
  } else if (targetTab === 'comparator') {
    ctx.actions.initStudentComparator?.();
  } else if (targetTab === 'estagio') {
    if (!ctx.activeCareerStage?.enabled) return;
    ctx.actions.initEstagioTab?.();
  } else if (targetTab === 'gestao') {
    if (!ctx.canManageGrades) return;
    ctx.actions.initGestaoTab?.();
  }

  if (ctx.state.theme === 'light') applyTheme(ctx, 'light');
  refreshIcons();
}

export function bindNavigationEvents(ctx) {
  document.querySelectorAll('#navTabs button[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(ctx, btn.getAttribute('data-tab')));
  });
  document.querySelectorAll('#mobileBottomNav button[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(ctx, btn.getAttribute('data-tab')));
  });
  document.querySelectorAll('#mobileMoreSheet button[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(ctx, btn.getAttribute('data-tab')));
  });

  document.getElementById('btnMobileMoreNav')?.addEventListener('click', () => {
    const sheet = document.getElementById('mobileMoreSheet');
    if (sheet && !sheet.classList.contains('hidden')) closeMobileMoreSheet();
    else openMobileMoreSheet();
  });
  document.getElementById('btnCloseMobileMoreSheet')?.addEventListener('click', closeMobileMoreSheet);
  document.getElementById('mobileMoreSheet')?.addEventListener('click', (e) => {
    if (e.target.id === 'mobileMoreSheet') closeMobileMoreSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMobileMoreSheet();
  });
}
