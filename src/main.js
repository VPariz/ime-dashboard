import { createDashboardContext } from './state/store.js';
import {
  calcWeightedMve,
  escapeHtml,
  formatUpdatedAtLabel,
  getAllowedSubturmasForSemester,
  getFirstNameInitial,
  getMaxCareerPrefsCount,
  normalizeVeItems,
  refreshIcons,
  updateToggleButtons,
} from './utils/format.js';
import {
  downloadLocalSpreadsheetTemplate,
  parseLocalDatasetText,
  parseLocalSpreadsheetToDataset,
} from './utils/spreadsheet.js';
import { compressJsonToGzipBlob, parseDatasetBlob } from './services/cache.js';
import {
  getLoginRateLimitState,
  normalizeUsernameToEmail,
  recordLoginFailure,
  resetLoginFailures,
  resolveSupabaseSessionAndLoad,
} from './services/auth.js';
import {
  compressAvatarImage,
  loadTurmaAvatarsFromSupabase,
  renderAvatarInnerHtml,
  uploadStudentAvatar,
} from './services/avatars.js';
import {
  computePartialPreviewMetrics,
  enrichLocalDisciplinasStats,
  matchesCourseFilter,
  applyScopedRanks,
  recalculateDatasetPure,
  recomputeDerivedClientFields,
} from './domain/academicCalc.js';
import { initOverviewCharts, updateOverviewCharts } from './charts/overviewCharts.js';
import { applyDeviceMode, applyPreBootTheme, applyTheme } from './ui/themeAndDevice.js';
import {
  bindNavigationEvents,
  closeMobileMoreSheet,
  switchTab,
  syncMobileBottomNavVisibility,
} from './ui/navigation.js';
import { bindQuickSearch } from './ui/quickSearch.js';
import { renderOverviewVfBanner, renderPodium, updateFilterResetButton, updateKPIs } from './tabs/overview.js';
import {
  initCursosComparisonTab,
  renderCourseHeadToHead,
  renderCourseMatrixTable,
  updateCourseEvolutionChart,
} from './tabs/cursos.js';
import { renderRankingsTable } from './tabs/rankings.js';
import { renderVfTab } from './tabs/vf.js';
import {
  renderDisciplinasFullTable,
  renderDisciplinasTab,
  syncDisciplinasSemestreFilter,
} from './tabs/disciplinas.js';
import { initStudentComparator, renderStudentComparator } from './tabs/comparator.js';
import { initEstagioTab, renderEstagioResult, renderEstagioTab, syncCareerStageTab } from './tabs/career.js';
import { initProximosSemestresTab, renderProximosSemestresTab } from './tabs/proximos.js';
import { initMeuPainelTab, loadMeuPainelData, renderMeuPainelTab } from './tabs/meuPainel.js';
import { initGestaoTab, renderGestaoGrid, renderGestaoSelectors } from './tabs/gestao.js';
import {
  closeStudentModal,
  exportFilteredCSV,
  openStudentModal,
  renderModalChart,
  renderModalDisciplinesTable,
} from './modals/studentModal.js';
import { bindSubjectModalEvents } from './modals/subjectModal.js';

// Pure helpers exposed for diagnostics/tests
window.__IME_PERSONAL_HELPERS = {
  getFirstNameInitial,
  normalizeVeItems,
  calcWeightedMve,
  getAllowedSubturmasForSemester,
  compressAvatarImage,
  compressJsonToGzipBlob,
  parseDatasetBlob,
  getMaxCareerPrefsCount,
  parseLocalSpreadsheetToDataset,
  downloadLocalSpreadsheetTemplate,
};

document.addEventListener('DOMContentLoaded', () => {
  let dashboardBooted = false;

  const gateEl = document.getElementById('authGate');
  const shellEl = document.getElementById('appShell');
  const authSelectTheme = document.getElementById('authSelectTheme');
  const loginForm = document.getElementById('loginForm');
  const loginEmail = document.getElementById('loginEmail');
  const loginPassword = document.getElementById('loginPassword');
  const loginError = document.getElementById('loginError');
  const loginInfo = document.getElementById('loginInfo');
  const btnLoginSubmit = document.getElementById('btnLoginSubmit');
  const btnLoginSubmitText = document.getElementById('btnLoginSubmitText');
  const authHeadingTitle = document.getElementById('authHeadingTitle');
  const btnAuthTabSignIn = document.getElementById('btnAuthTabSignIn');
  const btnAuthTabSignUp = document.getElementById('btnAuthTabSignUp');
  const checkingBanner = document.getElementById('authCheckingBanner');
  const notConfiguredNote = document.getElementById('supabaseNotConfiguredNote');

  let authMode = 'signin';

  applyPreBootTheme(localStorage.getItem('ime_theme') || 'dark');
  authSelectTheme?.addEventListener('change', (e) => applyPreBootTheme(e.target.value));
  refreshIcons();

  function showLoginError(msg) {
    if (loginInfo && msg) loginInfo.classList.add('hidden');
    if (!loginError) return;
    if (!msg) {
      loginError.classList.add('hidden');
      loginError.textContent = '';
      return;
    }
    loginError.textContent = msg;
    loginError.classList.remove('hidden');
  }

  function showLoginInfo(msg) {
    if (loginError && msg) loginError.classList.add('hidden');
    if (!loginInfo) return;
    if (!msg) {
      loginInfo.classList.add('hidden');
      loginInfo.textContent = '';
      return;
    }
    loginInfo.textContent = msg;
    loginInfo.classList.remove('hidden');
  }

  function setAuthTabMode(nextMode) {
    authMode = nextMode;
    showLoginError('');
    showLoginInfo('');
    const isSignUp = nextMode === 'signup';
    if (btnAuthTabSignIn) {
      btnAuthTabSignIn.className = isSignUp
        ? 'py-1.5 px-2 rounded-lg text-slate-400 hover:text-white transition'
        : 'py-1.5 px-2 rounded-lg bg-blue-600 text-white transition';
    }
    if (btnAuthTabSignUp) {
      btnAuthTabSignUp.className = isSignUp
        ? 'py-1.5 px-2 rounded-lg bg-emerald-600 text-white transition'
        : 'py-1.5 px-2 rounded-lg text-slate-400 hover:text-white transition';
    }
    if (authHeadingTitle) {
      authHeadingTitle.textContent = isSignUp ? 'Primeiro Acesso (Criar Senha)' : 'Entrar no Painel';
    }
    if (btnLoginSubmitText) {
      btnLoginSubmitText.textContent = isSignUp ? 'Criar Conta com E-mail Autorizado' : 'Entrar com Login';
    }
    if (loginPassword) {
      loginPassword.setAttribute('autocomplete', isSignUp ? 'new-password' : 'current-password');
    }
  }

  btnAuthTabSignIn?.addEventListener('click', () => setAuthTabMode('signin'));
  btnAuthTabSignUp?.addEventListener('click', () => setAuthTabMode('signup'));

  const sbCfg = window.SUPABASE_CONFIG || {};
  const isDemoOnly = Boolean(sbCfg.demoOnly);
  const allowedImeDomains =
    Array.isArray(sbCfg.allowedEmailDomains) && sbCfg.allowedEmailDomains.length > 0
      ? sbCfg.allowedEmailDomains.map((d) => String(d).trim().toLowerCase().replace(/^@/, ''))
      : ['ime.eb.br'];

  const isSupabaseConfigured =
    !isDemoOnly &&
    Boolean(sbCfg.url && sbCfg.anonKey && window.supabase && typeof window.supabase.createClient === 'function');
  const sbClient = isSupabaseConfigured ? window.supabase.createClient(sbCfg.url, sbCfg.anonKey) : null;

  if (isDemoOnly) {
    loginForm?.classList.add('hidden');
    document.getElementById('demoOnlyBanner')?.classList.remove('hidden');
    if (authHeadingTitle) authHeadingTitle.textContent = 'Portfólio Público · Demonstração';
  } else if (!isSupabaseConfigured && notConfiguredNote) {
    notConfiguredNote.classList.remove('hidden');
  }

  // OAuth error handling on return
  try {
    const qParams = new URLSearchParams(window.location.search || '');
    const hParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    const oauthErrDesc =
      qParams.get('error_description') || hParams.get('error_description') || qParams.get('error') || hParams.get('error');
    if (oauthErrDesc) {
      const decoded = String(oauthErrDesc).replace(/\+/g, ' ');
      const friendly = /database error saving new user/i.test(decoded)
        ? 'Conta Google @ime.eb.br ainda não vinculada. Entre primeiro com seu Login (Nome + Turma) e senha para vincular seu @ime.eb.br.'
        : `Falha no login Google: ${decoded}`;
      showLoginError(friendly);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  } catch {}

  let isResolvingAuth = false;
  async function bootFromSupabaseUser(user, rawPwd = '') {
    if (!user || dashboardBooted || isResolvingAuth) return;
    isResolvingAuth = true;
    checkingBanner?.classList.remove('hidden');
    try {
      const res = await resolveSupabaseSessionAndLoad(sbClient, user, rawPwd, sbCfg);
      resetLoginFailures();
      startDashboard(res.dataset, res.sessionMeta);
    } catch (err) {
      showLoginError(err.message || 'Falha ao abrir sessão.');
    } finally {
      isResolvingAuth = false;
      checkingBanner?.classList.add('hidden');
    }
  }

  if (sbClient && !isDemoOnly) {
    sbClient.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session?.user && !dashboardBooted) {
        bootFromSupabaseUser(session.user);
      }
    });
  }

  (async () => {
    if (!sbClient || isDemoOnly) return;
    checkingBanner?.classList.remove('hidden');
    try {
      const { data: sessData } = await sbClient.auth.getSession();
      const session = sessData?.session;
      if (session?.user) {
        await bootFromSupabaseUser(session.user);
      }
    } catch (err) {
      showLoginError(`Sessão encontrada, mas falhou ao abrir dados: ${err.message}`);
    } finally {
      if (!isResolvingAuth) checkingBanner?.classList.add('hidden');
    }
  })();

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    showLoginError('');
    showLoginInfo('');
    if (!sbClient) {
      showLoginError('Configure url e anonKey em supabase-config.js antes de usar o login.');
      return;
    }

    const rl = getLoginRateLimitState();
    if (rl.blocked) {
      showLoginError(`Muitas tentativas seguidas. Aguarde ${rl.remainingSec}s antes de tentar novamente.`);
      return;
    }

    const rawIdentifier = (loginEmail?.value || '').trim();
    const email = normalizeUsernameToEmail(rawIdentifier);
    const password = loginPassword?.value || '';
    if (!email || !password) return;

    const origText = btnLoginSubmitText ? btnLoginSubmitText.textContent : 'Entrar';
    if (btnLoginSubmit) btnLoginSubmit.disabled = true;
    if (btnLoginSubmitText) {
      btnLoginSubmitText.textContent = authMode === 'signup' ? 'Criando acesso...' : 'Autenticando...';
    }

    try {
      if (authMode === 'signup') {
        const { data, error } = await sbClient.auth.signUp({ email, password });
        if (error) throw new Error(error.message);
        if (data?.session?.user) {
          const res = await resolveSupabaseSessionAndLoad(sbClient, data.session.user, password, sbCfg);
          resetLoginFailures();
          startDashboard(res.dataset, res.sessionMeta);
          return;
        }
        showLoginInfo('Cadastro criado. Verifique seu e-mail para confirmar ou tente entrar.');
        setAuthTabMode('signin');
      } else {
        const { data, error } = await sbClient.auth.signInWithPassword({ email, password });
        if (error) {
          const waitSec = recordLoginFailure();
          const baseMsg =
            error.message === 'Invalid login credentials'
              ? 'Login ou senha inválidos. Verifique o formato (ex: Aluno 28) e a senha.'
              : error.message;
          throw new Error(waitSec > 0 ? `${baseMsg} Aguarde ${waitSec}s para nova tentativa.` : baseMsg);
        }
        const res = await resolveSupabaseSessionAndLoad(sbClient, data.user, password, sbCfg);
        resetLoginFailures();
        startDashboard(res.dataset, res.sessionMeta);
      }
    } catch (err) {
      showLoginError(err.message || 'Não foi possível concluir a autenticação.');
    } finally {
      if (btnLoginSubmit) btnLoginSubmit.disabled = false;
      if (btnLoginSubmitText) btnLoginSubmitText.textContent = origText;
    }
  });

  document.getElementById('btnGoogleImeLogin')?.addEventListener('click', async () => {
    showLoginError('');
    showLoginInfo('');
    if (isDemoOnly) return;
    if (!sbClient) {
      showLoginError('Configure url e anonKey em supabase-config.js antes de usar o login.');
      return;
    }
    try {
      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const { error } = await sbClient.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            hd: allowedImeDomains[0] || 'ime.eb.br',
            prompt: 'select_account',
          },
        },
      });
      if (error) throw new Error(error.message);
    } catch (err) {
      showLoginError(err.message || 'Não foi possível iniciar o login com Google (@ime.eb.br).');
    }
  });

  function launchDemoMode(requestedId = null) {
    const demoMap = window.IME_DEMO_TURMAS || { turma_28: window.IME_DEMO_DATA };
    const turmasMeta = [
      { id: 'turma_28', nome: 'Turma 28', semestre_atual: '3.2' },
      { id: 'turma_29', nome: 'Turma 29', semestre_atual: '2.2' },
      { id: 'turma_30', nome: 'Turma 30', semestre_atual: '1.2' },
      { id: 'turma_31', nome: 'Turma 31', semestre_atual: '1.1' },
    ].filter((t) => Boolean(demoMap[t.id]));

    let activeId = requestedId;
    if (!activeId || !demoMap[activeId]) activeId = turmasMeta[0]?.id || 'turma_28';
    try {
      sessionStorage.setItem('ime_demo_turma', activeId);
    } catch {}
    const activeTurma = turmasMeta.find((t) => t.id === activeId) || {
      id: 'turma_28',
      nome: 'Turma 28',
      semestre_atual: '3.2',
    };
    const ds = structuredClone(demoMap[activeId] || window.IME_DEMO_DATA);
    startDashboard(ds, {
      mode: 'demo',
      role: 'demo',
      turma: activeTurma,
      turmas: turmasMeta,
      semestreAtual: activeTurma.semestre_atual,
    });
  }

  try {
    const savedDemoTurma = sessionStorage.getItem('ime_demo_turma');
    if ((isDemoOnly || savedDemoTurma) && window.IME_DEMO_DATA) {
      launchDemoMode(savedDemoTurma || 'turma_28');
    }
  } catch {
    if (isDemoOnly && window.IME_DEMO_DATA) launchDemoMode('turma_28');
  }

  document.getElementById('btnEnterDemo')?.addEventListener('click', () => {
    if (!window.IME_DEMO_DATA) {
      showLoginError('Dataset Demo não encontrado.');
      return;
    }
    launchDemoMode('turma_28');
  });

  document.getElementById('btnDownloadLocalTemplate')?.addEventListener('click', () => {
    downloadLocalSpreadsheetTemplate(showLoginError);
  });

  const localFileInput = document.getElementById('localDataFileInput');
  document.getElementById('btnTriggerLocalFile')?.addEventListener('click', () => {
    localFileInput?.click();
  });
  localFileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    showLoginError('');
    const lower = (file.name || '').toLowerCase();
    const isSpreadsheet = /\.(xlsx|xls|csv|tsv|ods)$/.test(lower);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = isSpreadsheet
          ? parseLocalSpreadsheetToDataset(reader.result, file.name)
          : parseLocalDatasetText(String(reader.result || ''));
        const curSem =
          parsed.metadata?.semestreAtual || parsed.metadata?.semestres?.[parsed.metadata.semestres.length - 1] || '3.2';
        const turmaLabel = parsed.metadata?.turma || 'Arquivo Local';
        startDashboard(parsed, {
          mode: 'local',
          role: 'gestor',
          turma: { id: 'local', nome: turmaLabel, semestre_atual: curSem },
          turmas: [{ id: 'local', nome: turmaLabel, semestre_atual: curSem }],
          semestreAtual: curSem,
        });
      } catch (err) {
        showLoginError(`Erro ao ler arquivo local: ${err.message}`);
      }
    };
    if (isSpreadsheet) reader.readAsArrayBuffer(file);
    else reader.readAsText(file, 'utf-8');
    e.target.value = '';
  });

  function startDashboard(DATA, sessionMeta = { mode: 'demo' }) {
    if (dashboardBooted || !DATA) return;
    dashboardBooted = true;
    window.IME_DATA = DATA;

    const ctx = createDashboardContext(DATA, sessionMeta);
    gateEl?.classList.add('hidden');
    shellEl?.classList.remove('hidden');

    // Temporary admin audit countdown banner
    if (ctx.isTempAdminView) {
      if (shellEl && !document.getElementById('tempAdminCountdownBanner')) {
        const banner = document.createElement('div');
        banner.id = 'tempAdminCountdownBanner';
        banner.className =
          'bg-amber-500/15 border-b border-amber-500/35 text-amber-200 text-xs font-bold text-center py-1.5 px-3';
        shellEl.insertBefore(banner, shellEl.firstChild);
        const tick = () => {
          const remMs = ctx.tempAdminExpiresMs - Date.now();
          if (remMs <= 0) {
            banner.textContent = 'Tempo de visualização temporária encerrado. Voltando ao modo normal...';
            setTimeout(() => window.location.reload(), 1200);
            return false;
          }
          const totalSec = Math.ceil(remMs / 1000);
          const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
          const secs = String(totalSec % 60).padStart(2, '0');
          banner.textContent = `Visão temporária de auditoria (somente leitura) — volta ao normal em ${mins}:${secs}`;
          return true;
        };
        if (tick()) {
          const iv = setInterval(() => {
            if (!tick()) clearInterval(iv);
          }, 1000);
        }
      }
    }

    function syncUpdatedAtBadge() {
      const el = document.getElementById('headerUpdatedAtText');
      if (!el) return;
      const ts = ctx.activeTurma?.updated_at || ctx.DATA?.metadata?.updatedAt || null;
      el.textContent = formatUpdatedAtLabel(ts);
    }

    function syncDynamicDataLabels() {
      const tabRankingsLabel = document.getElementById('tabRankingsLabel');
      if (tabRankingsLabel) tabRankingsLabel.textContent = 'Alunos';
      const tabRankingsCount = document.getElementById('tabRankingsCount');
      if (tabRankingsCount) tabRankingsCount.textContent = String(DATA.alunos.length);
      const tabDisciplinasLabel = document.getElementById('tabDisciplinasLabel');
      if (tabDisciplinasLabel) tabDisciplinasLabel.textContent = 'Disciplinas';
      const tabDisciplinasCount = document.getElementById('tabDisciplinasCount');
      if (tabDisciplinasCount) tabDisciplinasCount.textContent = String(DATA.disciplinas.length);
      const tabVfLabel = document.getElementById('tabVfLabel');
      if (tabVfLabel) tabVfLabel.textContent = 'VFs';

      const lblAtiva = document.getElementById('lblVinculoAtiva');
      if (lblAtiva) lblAtiva.textContent = `Ativa (${DATA.alunos.filter((a) => a.vinculo === 'Ativa').length})`;
      const lblReserva = document.getElementById('lblVinculoReserva');
      if (lblReserva) lblReserva.textContent = `Reserva (${DATA.alunos.filter((a) => a.vinculo === 'Reserva').length})`;
      const lblCg = document.getElementById('lblVinculoCg');
      if (lblCg) lblCg.textContent = `CG (${DATA.alunos.filter((a) => a.vinculo === 'CG').length})`;

      const headerSemestreBadge = document.getElementById('headerSemestreBadge');
      if (headerSemestreBadge) headerSemestreBadge.textContent = `Sem. ${ctx.currentSem}`;
      syncUpdatedAtBadge();

      const overviewSub = document.getElementById('overviewEvolucaoSubtitle');
      if (overviewSub) {
        const isCum = ctx.state.overviewMetric === 'cumulativo';
        overviewSub.textContent = isCum
          ? 'CR de Graduação cumulativo acumulado até cada período'
          : `Média de Graduação por semestre (${ctx.formatSemesterRangeLabel()})`;
      }
      const cursosSub = document.getElementById('cursosEvolucaoSubtitle');
      if (cursosSub) {
        const sList = (DATA.metadata?.semestres || [ctx.currentSem]).map((s) => ctx.formatSemesterLabel(s)).join(', ');
        cursosSub.textContent = `Compare o rendimento de cada especialidade nos semestres (${sList}).`;
      }
      const thCurSemLbl = document.getElementById('thRankCurSemLabel');
      if (thCurSemLbl) thCurSemLbl.textContent = ctx.formatSemesterLabel(ctx.currentSem);
      const thMaxVf = document.getElementById('thRankMaxVf');
      if (thMaxVf) thMaxVf.setAttribute('title', `Maior nota necessária na VF entre as matérias abertas do ${ctx.currentSem}`);
      const thMaxVfLbl = document.getElementById('thRankMaxVfLabel');
      if (thMaxVfLbl) thMaxVfLbl.textContent = `Máx. VF ${ctx.currentSem}`;
      const vfRadarTitle = document.getElementById('vfRadarTitle');
      if (vfRadarTitle) vfRadarTitle.textContent = `Nota Necessária na VF — Semestre ${ctx.currentSem}`;
      const vfDiscTitle = document.getElementById('vfDisciplinesTitle');
      if (vfDiscTitle) vfDiscTitle.textContent = `Disciplinas do ${ctx.currentSem} por Nota Necessária na VF`;
      const compSub = document.getElementById('comparatorSubtitle');
      if (compSub && !ctx.state.comparatorInitialized) {
        compSub.textContent = `Aluno 1 vs Aluno 2 vs Média da Turma (${ctx.formatSemesterRangeLabel()})`;
      }
      const mpCurLbl = document.getElementById('mpKpiCurSemLbl');
      if (mpCurLbl) mpCurLbl.textContent = ctx.formatSemesterLabel(ctx.currentSem);
      const modalCurLbl = document.getElementById('modalCrCurSemLabel');
      if (modalCurLbl) modalCurLbl.textContent = ctx.formatSemesterLabel(ctx.currentSem);
      const modalCurSub = document.getElementById('modalCrCurSemSub');
      if (modalCurSub) modalCurSub.textContent = ctx.isSemesterParcial(ctx.currentSem) ? 'Em andamento' : 'Consolidado';
      const modalEvTitle = document.getElementById('modalEvolutionTitle');
      if (modalEvTitle) modalEvTitle.textContent = `Evolução vs Turma vs Curso (${ctx.formatSemesterRangeLabel()})`;

      syncDisciplinasSemestreFilter(ctx);

      const filterCursoSel = document.getElementById('filterCurso');
      if (filterCursoSel) {
        const prevVal = filterCursoSel.value || 'ALL';
        const cursos = [...new Set([...(DATA.metadata?.cursos || []), ...DATA.alunos.map((a) => a.curso).filter(Boolean)])];
        const se3Cnt = DATA.alunos.filter((a) => ['Eletrônica', 'Elétrica', 'Comunicações'].includes(a.curso)).length;
        const se4Cnt = DATA.alunos.filter((a) =>
          ['Mecânica de Armamento', 'Mecânica de Automóveis'].includes(a.curso)
        ).length;
        const seHtml =
          se3Cnt > 0 || se4Cnt > 0
            ? `<optgroup label="Seções de Ensino (SE)">
                ${se3Cnt > 0 ? `<option value="SE3">SE3 — Eletrônica, Elétrica, Com. (${se3Cnt})</option>` : ''}
                ${se4Cnt > 0 ? `<option value="SE4">SE4 — Mec. Armamento e Auto. (${se4Cnt})</option>` : ''}
              </optgroup>`
            : '';
        const espHtml = cursos
          .map((c) => {
            const cnt = DATA.alunos.filter((a) => a.curso === c).length;
            return `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${cnt})</option>`;
          })
          .join('');
        filterCursoSel.innerHTML = `<option value="ALL">Todas (${cursos.length})</option>${seHtml}<optgroup label="Especialidades / Ciclos">${espHtml}</optgroup>`;
        const stillExists = [...filterCursoSel.options].some((o) => o.value === prevVal);
        filterCursoSel.value = stillExists ? prevVal : 'ALL';
      }
    }

    function applyFilters() {
      applyScopedRanks(DATA, (a) => ctx.state.includedVinculos.has(a.vinculo));
      ctx.filteredAlunos = DATA.alunos.filter((aluno) => {
        if (!matchesCourseFilter(aluno.curso, ctx.state.filterCurso)) return false;
        if (!ctx.state.includedVinculos.has(aluno.vinculo)) return false;
        if (ctx.state.tableSearch.trim() && !ctx.matchesStudentSearch(aluno, ctx.state.tableSearch)) return false;
        return true;
      });

      updateKPIs(ctx);
      renderPodium(ctx);
      renderOverviewVfBanner(ctx);
      updateOverviewCharts(ctx);
      renderRankingsTable(ctx);
      if (ctx.state.currentTab === 'cursos') {
        updateCourseEvolutionChart(ctx);
        renderCourseMatrixTable(ctx);
        renderCourseHeadToHead(ctx);
      } else if (ctx.state.currentTab === 'vf') {
        renderVfTab(ctx);
      } else if (ctx.state.currentTab === 'disciplinas') {
        renderDisciplinasTab(ctx);
      } else if (ctx.state.currentTab === 'comparator') {
        renderStudentComparator(ctx);
      } else if (ctx.state.currentTab === 'estagio') {
        renderEstagioTab(ctx);
      }
      updateFilterResetButton(ctx);
    }

    function recalculateFullDataset({ skipGestaoRender = false } = {}) {
      recalculateDatasetPure(DATA, ctx.currentSem, {
        isSemesterParcialFn: (s) => ctx.isSemesterParcial(s),
        getDisplayName: (a) => ctx.getStudentDisplayName(a),
      });
      syncDynamicDataLabels();
      applyFilters();
      renderDisciplinasTab(ctx);
      if (ctx.gestaoState.initialized && !skipGestaoRender) {
        renderGestaoSelectors(ctx);
        renderGestaoGrid(ctx);
      }
    }

    // Register cross-module actions
    Object.assign(ctx.actions, {
      switchTab: (tab) => switchTab(ctx, tab),
      openStudentModal: (num) => openStudentModal(ctx, num),
      renderPodium: () => renderPodium(ctx),
      renderRankingsTable: () => renderRankingsTable(ctx),
      renderEstagioTab: () => renderEstagioTab(ctx),
      renderEstagioResult: () => renderEstagioResult(ctx),
      renderMeuPainelTab: () => renderMeuPainelTab(ctx),
      renderStudentComparator: () => renderStudentComparator(ctx),
      renderProximosSemestresTab: () => renderProximosSemestresTab(ctx),
      renderCourseMatrixTable: () => renderCourseMatrixTable(ctx),
      updateCourseEvolutionChart: () => updateCourseEvolutionChart(ctx),
      updateOverviewCharts: () => updateOverviewCharts(ctx),
      renderModalDisciplinesTable: () => renderModalDisciplinesTable(ctx),
      renderDisciplinasTab: () => renderDisciplinasTab(ctx),
      renderDisciplinasFullTable: () => renderDisciplinasFullTable(ctx),
      renderVfTab: () => renderVfTab(ctx),
      initCursosComparisonTab: () => initCursosComparisonTab(ctx),
      initStudentComparator: () => initStudentComparator(ctx),
      initEstagioTab: () => initEstagioTab(ctx),
      initGestaoTab: () => initGestaoTab(ctx),
      initMeuPainelTab: () => initMeuPainelTab(ctx),
      initProximosSemestresTab: () => initProximosSemestresTab(ctx),
      recalculateFullDataset,
      applyFilters,
      syncUpdatedAtBadge,
    });

    // Tab visibility (Meu Painel & Gestão)
    if (ctx.hasMeuPainel) {
      document.getElementById('navTabMeuPainelBtn')?.classList.remove('hidden');
    }
    if (ctx.canManageGrades) {
      document.getElementById('navTabGestaoBtn')?.classList.remove('hidden');
    }
    syncMobileBottomNavVisibility(ctx);

    // Header & Mobile Drawer Turma Switcher
    const turmaSwitchers = [
      document.getElementById('selectTurmaHeader'),
      document.getElementById('mobileDrawerTurmaSelect'),
    ].filter(Boolean);
    const headerTurmaBadge = document.getElementById('headerTurmaBadge');
    const canSwitchTurma =
      (ctx.isSuperAdmin || ctx.isTempAdminView || sessionMeta.mode === 'demo') && ctx.visibleTurmas.length > 0;

    if (canSwitchTurma && turmaSwitchers.length > 0) {
      const optionsHtml = ctx.visibleTurmas
        .map(
          (t) =>
            `<option value="${escapeHtml(t.id)}" ${t.id === ctx.activeTurma.id ? 'selected' : ''}>${escapeHtml(
              t.nome
            )} · ${escapeHtml(t.semestre_atual)}</option>`
        )
        .join('');
      turmaSwitchers.forEach((sel) => {
        sel.innerHTML = optionsHtml;
        sel.classList.remove('hidden');
        sel.addEventListener('change', (e) => {
          try {
            if (sessionMeta.mode === 'demo') sessionStorage.setItem('ime_demo_turma', e.target.value);
            else sessionStorage.setItem('ime_super_turma', e.target.value);
          } catch {}
          window.location.reload();
        });
      });
      headerTurmaBadge?.classList.add('hidden');
    } else if (headerTurmaBadge) {
      headerTurmaBadge.textContent = ctx.activeTurma.nome || DATA.metadata?.turma || 'Turma 28';
    }

    // Super Admin view-as toggle
    const btnAdminViewToggle = document.getElementById('btnSuperAdminViewToggle');
    if (ctx.isSuperAdmin && sessionMeta.mode === 'supabase' && btnAdminViewToggle) {
      const syncAdminViewBtn = () => {
        const isAdm = ctx.isEffectiveAdminView();
        btnAdminViewToggle.classList.remove('hidden');
        btnAdminViewToggle.classList.add('inline-flex');
        btnAdminViewToggle.innerHTML = isAdm
          ? '<i data-lucide="shield" class="w-3.5 h-3.5"></i><span>Modo Admin</span>'
          : '<i data-lucide="user" class="w-3.5 h-3.5"></i><span>Visão Aluno</span>';
        btnAdminViewToggle.className = isAdm
          ? 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 transition'
          : 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 transition';
        document.getElementById('navTabGestaoBtn')?.classList.toggle('hidden', !isAdm);
        syncMobileBottomNavVisibility(ctx);
        refreshIcons();
      };
      syncAdminViewBtn();
      btnAdminViewToggle.addEventListener('click', () => {
        ctx.superAdminViewAs = ctx.superAdminViewAs === 'admin' ? 'viewer' : 'admin';
        syncAdminViewBtn();
        if (!ctx.isEffectiveAdminView() && ctx.state.currentTab === 'gestao') {
          switchTab(ctx, 'overview');
        }
        applyFilters();
        if (ctx.state.currentTab === 'meu-painel') renderMeuPainelTab(ctx);
      });
    }

    // Auth badge & Logout/Login button (Desktop + Mobile Drawer)
    const badgeEl = document.getElementById('authSessionBadge');
    const actionLabelEl = document.getElementById('authActionLabel');
    const drawerActionLabelEl = document.getElementById('drawerAuthActionLabel');
    const btnAuthAction = document.getElementById('btnAuthAction');
    const btnDrawerAuthAction = document.getElementById('btnDrawerAuthAction');

    if (badgeEl) {
      badgeEl.classList.remove('hidden');
      if (sessionMeta.mode === 'supabase') {
        badgeEl.innerHTML = `<i data-lucide="user" class="w-3 h-3 shrink-0"></i><span class="truncate">${escapeHtml(
          sessionMeta.username || sessionMeta.email || 'Conectado'
        )}</span>`;
        const colorCls =
          ctx.userRole === 'super_admin'
            ? 'border-purple-500/40 bg-purple-500/15 text-purple-300'
            : ctx.userRole === 'gestor'
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            : 'border-sky-500/35 bg-sky-500/15 text-sky-300';
        badgeEl.className = `hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border max-w-[200px] ${colorCls}`;
        if (actionLabelEl) actionLabelEl.textContent = 'Sair';
        if (drawerActionLabelEl) drawerActionLabelEl.textContent = 'Sair da Conta';
      } else if (sessionMeta.mode === 'demo') {
        badgeEl.innerHTML = `<i data-lucide="flask-conical" class="w-3 h-3 shrink-0"></i><span>${
          isDemoOnly ? 'Portfólio Demo' : 'Modo Demo'
        }</span>`;
        badgeEl.className =
          'hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border border-amber-500/35 bg-amber-500/15 text-amber-300 max-w-[160px]';
        if (isDemoOnly) {
          btnAuthAction?.classList.add('hidden');
          btnDrawerAuthAction?.classList.add('hidden');
        } else {
          if (actionLabelEl) actionLabelEl.textContent = 'Login';
          if (drawerActionLabelEl) drawerActionLabelEl.textContent = 'Ir para Login';
        }
      } else {
        badgeEl.innerHTML = '<i data-lucide="folder" class="w-3 h-3 shrink-0"></i><span>Arquivo Local</span>';
        badgeEl.className =
          'hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border border-sky-500/35 bg-sky-500/15 text-sky-300 max-w-[160px]';
        if (actionLabelEl) actionLabelEl.textContent = 'Trocar';
        if (drawerActionLabelEl) drawerActionLabelEl.textContent = 'Trocar Arquivo';
      }
    }

    const handleAuthAction = async () => {
      try {
        sessionStorage.removeItem('ime_super_turma');
        sessionStorage.removeItem('ime_demo_turma');
      } catch {}
      if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
        try {
          await sessionMeta.sb.auth.signOut();
        } catch {}
      }
      window.location.reload();
    };
    btnAuthAction?.addEventListener('click', handleAuthAction);
    btnDrawerAuthAction?.addEventListener('click', handleAuthAction);

    // Realtime privacy subscription
    if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
      try {
        sessionMeta.sb
          .channel(`privacy_live_${ctx.activeTurma.id}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'student_profiles',
              filter: `turma_id=eq.${ctx.activeTurma.id}`,
            },
            async () => {
              try {
                const [{ data: profRows }, { data: flagRows }] = await Promise.all([
                  sessionMeta.sb
                    .from('student_profiles')
                    .select('aluno_numero, nome_exibicao, perfil_publico')
                    .eq('turma_id', ctx.activeTurma.id),
                  sessionMeta.sb.rpc('get_turma_visibility_flags', { p_turma_id: ctx.activeTurma.id }),
                ]);
                if (Array.isArray(flagRows)) {
                  ctx.activeStudentSet.clear();
                  flagRows
                    .filter((r) => Boolean(r.ativo_no_painel))
                    .forEach((r) => ctx.activeStudentSet.add(Number(r.aluno_numero)));
                  ctx.publicProfileSet.clear();
                  flagRows
                    .filter((r) => Boolean(r.perfil_publico))
                    .forEach((r) => ctx.publicProfileSet.add(Number(r.aluno_numero)));
                }
                if (Array.isArray(profRows)) {
                  const profMap = new Map(profRows.map((r) => [Number(r.aluno_numero), r]));
                  DATA.alunos.forEach((a) => {
                    const num = Number(a.numero);
                    const prof = profMap.get(num);
                    if (prof && prof.nome_exibicao) {
                      a.nome = prof.nome_exibicao;
                      if ('nomeGuerra' in a) a.nomeGuerra = prof.nome_exibicao;
                      a._perfilPublico = Boolean(prof.perfil_publico);
                    } else {
                      a.nome = `Aluno #${num}`;
                      if ('nomeGuerra' in a) a.nomeGuerra = `Aluno #${num}`;
                      a._perfilPublico = false;
                    }
                  });
                }
                for (const num of [...ctx.avatarUrlMap.keys()]) {
                  const isSelf = ctx.myAlunoNum !== null && Number(num) === Number(ctx.myAlunoNum);
                  if (!isSelf && !ctx.publicProfileSet.has(Number(num))) ctx.avatarUrlMap.delete(num);
                }
                await loadTurmaAvatarsFromSupabase(ctx);
                applyFilters();
              } catch {}
            }
          )
          .subscribe();
      } catch {}
    }

    // Bind navigation, quick search, subject modal
    bindNavigationEvents(ctx);
    bindQuickSearch(ctx);
    bindSubjectModalEvents();

    // Glossary
    document.getElementById('btnToggleGlossary')?.addEventListener('click', () => {
      document.getElementById('glossaryPanel')?.classList.toggle('hidden');
    });
    document.getElementById('btnCloseGlossary')?.addEventListener('click', () => {
      document.getElementById('glossaryPanel')?.classList.add('hidden');
    });

    // Theme & Device Mode controls (Desktop + Mobile Drawer)
    document.getElementById('selectTheme')?.addEventListener('change', (e) => applyTheme(ctx, e.target.value));
    document.getElementById('mobileDrawerThemeSelect')?.addEventListener('change', (e) => applyTheme(ctx, e.target.value));

    document.getElementById('btnModeMobile')?.addEventListener('click', () => applyDeviceMode(ctx, 'mobile'));
    document.getElementById('btnModeDesktop')?.addEventListener('click', () => applyDeviceMode(ctx, 'desktop'));
    document.getElementById('btnDrawerModeMobile')?.addEventListener('click', () => {
      applyDeviceMode(ctx, 'mobile');
      closeMobileMoreSheet();
    });
    document.getElementById('btnDrawerModeDesktop')?.addEventListener('click', () => {
      applyDeviceMode(ctx, 'desktop');
      closeMobileMoreSheet();
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (ctx.state.deviceMode === 'auto') applyDeviceMode(ctx, 'auto');
      }, 150);
    });

    // Overview Metric Toggle (Semestral vs Cumulativo)
    document.querySelectorAll('#toggleOverviewMetric button').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.state.overviewMetric = btn.getAttribute('data-metric') || 'semestral';
        updateToggleButtons('toggleOverviewMetric', ctx.state.overviewMetric, 'bg-blue-600');
        syncDynamicDataLabels();
        updateOverviewCharts(ctx);
      });
    });

    // View Toggles (Cards vs Table)
    document.querySelectorAll('#toggleRankingView button').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.state.rankingView = btn.getAttribute('data-view') || 'cards';
        renderRankingsTable(ctx);
      });
    });
    document.querySelectorAll('#toggleCourseView button').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.state.courseView = btn.getAttribute('data-cview') || 'table';
        renderCourseMatrixTable(ctx);
      });
    });
    document.querySelectorAll('#toggleModalDisciplineView button').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.state.modalDisciplineView = btn.getAttribute('data-mview') || 'cards';
        renderModalDisciplinesTable(ctx);
      });
    });

    // Global filters
    document.getElementById('filterCurso')?.addEventListener('change', (e) => {
      ctx.state.filterCurso = e.target.value;
      ctx.state.currentPage = 1;
      applyFilters();
    });
    document.querySelectorAll('.vinculo-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const v = chk.getAttribute('data-vinculo');
        if (chk.checked) ctx.state.includedVinculos.add(v);
        else ctx.state.includedVinculos.delete(v);
        ctx.state.currentPage = 1;
        applyFilters();
      });
    });
    document.getElementById('btnResetFilters')?.addEventListener('click', () => {
      ctx.state.filterCurso = 'ALL';
      ctx.state.includedVinculos = new Set(['Ativa', 'Reserva', 'CG']);
      ctx.state.vfRiskFilter = 'ALL';
      ctx.state.vfSearch = '';
      ctx.state.tableSearch = '';
      ctx.state.currentPage = 1;
      const fc = document.getElementById('filterCurso');
      if (fc) fc.value = 'ALL';
      document.querySelectorAll('.vinculo-chk').forEach((chk) => {
        chk.checked = true;
      });
      ['globalSearchInput', 'tableSearchInput', 'vfSearchInput'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      applyFilters();
    });

    // VF Search & Risk Filter pills
    document.getElementById('vfSearchInput')?.addEventListener('input', (e) => {
      ctx.state.vfSearch = e.target.value;
      renderVfTab(ctx);
    });

    // Rankings search, page size, column sort
    document.getElementById('tableSearchInput')?.addEventListener('input', (e) => {
      ctx.state.tableSearch = e.target.value;
      ctx.state.currentPage = 1;
      applyFilters();
    });
    document.getElementById('selectPageSize')?.addEventListener('change', (e) => {
      ctx.state.pageSize = e.target.value;
      ctx.state.currentPage = 1;
      renderRankingsTable(ctx);
    });
    const descFirstCols = new Set(['mediaGraduacao', 'mediaGeral', 'media32', 'maxVf32']);
    document.querySelectorAll('th[data-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.getAttribute('data-sort');
        if (ctx.state.sortColumn === col) {
          ctx.state.sortAsc = !ctx.state.sortAsc;
        } else {
          ctx.state.sortColumn = col;
          ctx.state.sortAsc = !descFirstCols.has(col);
        }
        renderRankingsTable(ctx);
      });
    });

    // Disciplinas filters
    document.getElementById('searchDisciplinasInput')?.addEventListener('input', (e) => {
      ctx.state.disciplinasSearch = e.target.value;
      renderDisciplinasFullTable(ctx);
    });
    document.getElementById('filterCursoDisciplinas')?.addEventListener('change', (e) => {
      ctx.state.disciplinasCurso = e.target.value;
      renderDisciplinasTab(ctx);
    });
    document.getElementById('filterSemestreDisciplinas')?.addEventListener('change', (e) => {
      ctx.state.disciplinasSemestre = e.target.value;
      renderDisciplinasFullTable(ctx);
    });
    document.getElementById('filterTurmaDisciplinas')?.addEventListener('change', (e) => {
      ctx.state.disciplinasTurma = e.target.value || 'CURRENT';
      syncDisciplinasSemestreFilter(ctx);
      renderDisciplinasTab(ctx);
    });

    // Student Modal events
    document.getElementById('modalSemestrePills')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.modal-sem-pill');
      if (!btn) return;
      document.querySelectorAll('#modalSemestrePills .modal-sem-pill').forEach((b) => {
        b.classList.remove('active', 'bg-blue-600', 'text-white', 'font-bold', 'text-amber-400', 'text-slate-300');
        b.classList.add('bg-slate-800', ctx.isSemesterParcial(b.getAttribute('data-sem')) ? 'text-amber-400' : 'text-slate-300');
      });
      btn.classList.add('active', 'bg-blue-600', 'text-white', 'font-bold');
      btn.classList.remove('bg-slate-800', 'text-slate-300', 'text-amber-400');
      ctx.state.modalSemesterFilter = btn.getAttribute('data-sem');
      renderModalDisciplinesTable(ctx);
    });

    document.querySelectorAll('#toggleModalMetric button').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.state.modalMetric = btn.getAttribute('data-metric');
        updateToggleButtons('toggleModalMetric', ctx.state.modalMetric, 'bg-blue-600');
        renderModalChart(ctx);
      });
    });

    document.getElementById('modalAvatarFileInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      const aluno = ctx.state.activeStudentModal;
      if (!file || !aluno) return;
      try {
        const res = await uploadStudentAvatar(ctx, aluno.numero, file);
        const modalAv = document.getElementById('modalAvatar');
        if (modalAv) modalAv.innerHTML = renderAvatarInnerHtml(ctx, aluno);
        const personalTarget = ctx.getPersonalAlunoTarget();
        if (personalTarget && Number(personalTarget.numero) === Number(aluno.numero)) {
          const mpAv = document.getElementById('mpAvatarContainer');
          if (mpAv) mpAv.innerHTML = renderAvatarInnerHtml(ctx, aluno, { forcePersonal: true });
        }
        alert(`Foto de ${aluno.nome} atualizada (${res.sizeKb} KB).`);
      } catch (err) {
        alert(`Erro ao enviar foto: ${err.message}`);
      }
    });

    document.getElementById('btnCompareFromModal')?.addEventListener('click', () => {
      const aluno = ctx.state.activeStudentModal;
      if (!aluno) return;
      ctx.state.comparatorA = aluno.numero;
      if (ctx.state.comparatorB === aluno.numero) {
        const other = DATA.alunos.find((a) => a.numero !== aluno.numero);
        if (other) ctx.state.comparatorB = other.numero;
      }
      closeStudentModal(ctx);
      switchTab(ctx, 'comparator');
    });

    document.getElementById('btnPrintModal')?.addEventListener('click', () => window.print());
    document.getElementById('studentModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'studentModal' || e.target.closest('#btnCloseModal, #btnCloseModalFooter')) {
        closeStudentModal(ctx);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ctx.state.activeStudentModal) closeStudentModal(ctx);
    });

    // Export CSV (Desktop + Mobile Drawer)
    document.getElementById('btnExportCSV')?.addEventListener('click', () => exportFilteredCSV(ctx));
    document.getElementById('btnDrawerExportCSV')?.addEventListener('click', () => {
      exportFilteredCSV(ctx);
      closeMobileMoreSheet();
    });

    // Initial computation & boot
    if (DATA._fromSpreadsheet || DATA._fromEducaRaw) {
      recalculateFullDataset({ skipGestaoRender: true });
      delete DATA._fromSpreadsheet;
      delete DATA._fromEducaRaw;
    } else {
      recomputeDerivedClientFields(DATA, ctx.currentSem);
      computePartialPreviewMetrics(DATA);
      enrichLocalDisciplinasStats(DATA);
      syncDynamicDataLabels();
    }

    applyDeviceMode(ctx, 'auto');
    syncCareerStageTab(ctx);
    initOverviewCharts(ctx);
    applyTheme(ctx, ctx.state.theme);
    applyFilters();
    renderDisciplinasTab(ctx);

    loadTurmaAvatarsFromSupabase(ctx).then(() => {
      if (ctx.state.currentTab === 'meu-painel') {
        const a = ctx.getPersonalAlunoTarget();
        const avEl = document.getElementById('mpAvatarContainer');
        if (a && avEl) avEl.innerHTML = renderAvatarInnerHtml(ctx, a, { forcePersonal: true });
      } else if (ctx.state.currentTab === 'overview') {
        renderPodium(ctx);
      }
    });

    if (ctx.hasMeuPainel && ctx.getPersonalAlunoTarget()) {
      switchTab(ctx, 'meu-painel');
    } else {
      const selfTarget = ctx.getPersonalAlunoTarget();
      if (selfTarget) loadMeuPainelData(ctx, selfTarget).catch(() => {});
    }
    refreshIcons();
  }
});
