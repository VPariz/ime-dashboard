import {
  COURSE_TO_SE,
  DEFAULT_CURSOS_IME,
  ESTAGIO_DEFAULT_OMS_BY_CURSO,
  SE_GROUPS,
} from '../config/constants.js';
import { buildSemesterOrder } from '../utils/format.js';
import { computeCourseStatsForDataset } from '../domain/academicCalc.js';

export function getTurmaCareerStage(DATA, sem) {
  const ord = buildSemesterOrder(sem);
  if (ord <= 4) {
    return {
      key: 'engenharia',
      enabled: true,
      tabLabel: 'Engenharia',
      mobileLabel: 'Engenharia',
      heading: 'Escolha de Especialidade de Engenharia',
      badge: `Ativa + Reserva · ${sem} (escolha no início do 3.1)`,
      subtitle: 'Simule a classificação pela Média Geral da turma e as vagas por Engenharia antes da escolha no início do 3.1.',
      scopeMode: 'turma',
      scopeKey: 'TURMA_COMPLETA',
      vinculosAllowed: ['Ativa', 'Reserva'],
      itemPlaceholder: 'Ex: Computação, Eletrônica, Fortificação...',
      addBtnLabel: '+ Eng.',
      defaultCriterio: 'geral',
      buildDefaultVagas: () => {
        const specCursos = (DATA.metadata?.cursos || []).filter((c) => c !== 'Ciclo Básico');
        const cursos = specCursos.length > 1 ? specCursos : DEFAULT_CURSOS_IME;
        const totalElegiveis = Math.max(20, DATA.alunos.filter((a) => a.vinculo !== 'CG').length || DATA.alunos.length);
        const baseQtd = Math.max(2, Math.round(totalElegiveis / Math.max(1, cursos.length)));
        return cursos.map((c, i) => ({ id: `eng_${i + 1}`, nome: c, qtd: baseQtd }));
      },
    };
  }
  if (ord <= 8) {
    return {
      key: 'estagio',
      enabled: true,
      tabLabel: 'Estágio',
      mobileLabel: 'Estágio',
      heading: 'Escolha de Vagas de Estágio por Engenharia',
      badge: `Somente Ativa · ${sem} – 4.2`,
      subtitle: 'Vagas provisórias (editáveis pelos alunos da turma): ajuste locais/quantidades, defina sua ordem de preferência e simule a alocação pela Média de Graduação.',
      scopeMode: 'curso',
      vinculosAllowed: ['Ativa'],
      itemPlaceholder: 'Ex: Intercâmbio, CTEx, CDS, IMBEL...',
      addBtnLabel: '+ Vaga',
      defaultCriterio: 'cumulativo',
      buildDefaultVagas: (curso) => {
        const nAlunos = DATA.alunos.filter((a) => a.curso === curso && a.vinculo === 'Ativa').length;
        const totalSlots = nAlunos > 0 ? nAlunos : 3;
        const pool = ESTAGIO_DEFAULT_OMS_BY_CURSO[curso] || ['Intercâmbio', 'CTEx (RJ)', 'IMBEL', 'CDS (Brasília)'];
        return Array.from({ length: totalSlots }, (_, i) => ({
          id: `est_${i + 1}`,
          nome: i === 0 ? 'Intercâmbio' : pool[i] || `OM Adicional ${i} (Provisório)`,
          qtd: 1,
        }));
      },
    };
  }
  return {
    key: 'om',
    enabled: true,
    tabLabel: 'Escolha de OM',
    mobileLabel: 'OM',
    heading: 'Escolha de Organização Militar (OM) por Engenharia',
    badge: 'Somente Ativa · Escolha pós-5.2',
    subtitle: 'Cadastre as vagas de OM por Engenharia, defina as preferências dos alunos da Ativa e simule a alocação final.',
    scopeMode: 'curso',
    vinculosAllowed: ['Ativa'],
    itemPlaceholder: 'Ex: CTEx, CDS, DCT, 1º CTA, IMBEL...',
    addBtnLabel: '+ OM',
    defaultCriterio: 'geral',
    buildDefaultVagas: (curso) => {
      const nAlunos = DATA.alunos.filter((a) => a.curso === curso && a.vinculo === 'Ativa').length;
      const numOMs = Math.max(4, Math.min(10, Math.max(4, nAlunos)));
      return Array.from({ length: numOMs }, (_, i) => ({
        id: `om_${curso}_${i + 1}`,
        nome: `OM ${i + 1}`,
        qtd: 1,
      }));
    },
  };
}

export function createDashboardContext(DATA, sessionMeta = { mode: 'demo' }) {
  const userRole = sessionMeta.role || (sessionMeta.mode === 'demo' ? 'demo' : 'viewer');
  const isSuperAdmin = userRole === 'super_admin';
  const tempAdminExpiresMs = sessionMeta.tempAdminUntil ? new Date(sessionMeta.tempAdminUntil).getTime() : 0;
  const isTempAdminView = Boolean(!isSuperAdmin && tempAdminExpiresMs > Date.now());
  const canManageGrades = userRole === 'gestor' || userRole === 'super_admin' || sessionMeta.mode === 'demo';
  const myAlunoNum = sessionMeta.alunoNumero ?? null;
  const publicProfileSet = new Set((sessionMeta.publicAlunoNumeros || []).map(Number));
  const activeStudentSet = new Set((sessionMeta.activeAlunoNumeros || []).map(Number));

  const currentSem =
    sessionMeta.semestreAtual ||
    DATA.metadata?.semestreAtual ||
    DATA.metadata?.semestres?.[DATA.metadata.semestres.length - 1] ||
    '3.2';

  const activeTurma = sessionMeta.turma || {
    id: 'turma_28',
    nome: DATA.metadata?.turma || 'Turma 28',
    semestre_atual: currentSem,
    storage_path: 'turma_28/data.json',
  };
  const visibleTurmas = sessionMeta.turmas || [activeTurma];
  const activeCareerStage = getTurmaCareerStage(DATA, currentSem);
  const demoAvatarStorageKey = `ime_avatars_demo_${activeTurma.id}_v1`;
  const avatarUrlMap = new Map();

  if (sessionMeta.mode !== 'supabase') {
    try {
      const savedAv = JSON.parse(localStorage.getItem(demoAvatarStorageKey) || '{}');
      Object.entries(savedAv).forEach(([num, url]) => avatarUrlMap.set(Number(num), url));
    } catch {}
  }

  const getCareerStoreKey = (stageKey) => {
    if (sessionMeta.mode === 'demo') return `ime_career_demo_${activeTurma.id}_${stageKey}_v2`;
    return `ime_career_${activeTurma.id || 't28'}_${stageKey}_v2`;
  };

  const loadCareerStoreForStage = (stage) => {
    if (!stage?.enabled) return {};
    const key = getCareerStoreKey(stage.key);
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch {}
    return {};
  };

  const ctx = {
    DATA,
    sessionMeta,
    userRole,
    isSuperAdmin,
    tempAdminExpiresMs,
    isTempAdminView,
    canManageGrades,
    myAlunoNum,
    publicProfileSet,
    activeStudentSet,
    superAdminViewAs: 'admin',
    demoSelfPublicOptIn: true,
    demoCareerViewAs: 'gestor',
    currentSem,
    activeTurma,
    visibleTurmas,
    activeCareerStage,
    careerRealtimeChannel: null,
    careerLoadedStageKey: null,
    avatarUrlMap,
    demoAvatarStorageKey,
    hasMeuPainel: Boolean(myAlunoNum !== null || sessionMeta.mode === 'demo' || sessionMeta.mode === 'local'),
    filteredAlunos: [...(DATA.alunos || [])],

    state: {
      currentTab: 'overview',
      filterCurso: 'ALL',
      includedVinculos: new Set(['Ativa', 'Reserva', 'CG']),
      vfRiskFilter: 'ALL',
      vfSearch: '',
      tableSearch: '',
      sortColumn: 'rankGraduacao',
      sortAsc: true,
      pageSize: 'ALL',
      currentPage: 1,
      disciplinasSearch: '',
      disciplinasSemestre: 'ALL',
      disciplinasCurso: 'ALL',
      disciplinasTurma: 'CURRENT',
      comparatorA: DATA.alunos?.[0]?.numero || null,
      comparatorB: DATA.alunos?.[1]?.numero || null,
      comparatorInitialized: false,
      comparatorSemester: 'ALL',
      comparatorOnlyCommon: false,
      comparatorSubjectSearch: '',
      comparatorTypeFilter: 'ALL',
      comparatorSubjectSort: 'semestre',
      courseA: DATA.metadata?.cursos?.[0] || 'Computação',
      courseB: DATA.metadata?.cursos?.[1] || DATA.metadata?.cursos?.[0] || 'Eletrônica',
      activeCoursesInChart: new Set(DATA.metadata?.cursos || []),
      activeStudentModal: null,
      modalSemesterFilter: 'ALL',
      overviewMetric: 'semestral',
      courseMetric: 'semestral',
      modalMetric: 'semestral',
      comparatorMetric: 'semestral',
      theme: localStorage.getItem('ime_theme') || 'dark',
      deviceMode: 'auto',
      rankingView: 'cards',
      courseView: 'table',
      modalDisciplineView: 'cards',
      estagioCurso: DATA.metadata?.cursos?.[0] || 'Computação',
      estagioCriterio: activeCareerStage?.defaultCriterio || 'cumulativo',
      estagioExpandedAluno: null,
      estagioInitialized: false,
      estagioData: loadCareerStoreForStage(activeCareerStage),
    },

    charts: {
      cursos: null,
      evolucao: null,
      vinculo: null,
      distribuicao: null,
      cursosEvolucao: null,
      courseH2H: null,
      comparator: null,
      modalStudent: null,
      subjCrossTurma: null,
      subjDist: null,
    },

    crossTurmaStatsState: {
      loaded: false,
      loading: false,
      byGroup: new Map(),
      allRows: [],
      turmasMeta: new Map(),
    },

    mpState: {
      initialized: false,
      loadedForKey: null,
      grades: {},
      subturma: null,
      changingSubturma: false,
      calendarEvents: [],
      calendarFilter: 'ALL',
      calendarChannel: null,
      dirtyGrades: false,
      overlaySyncTimer: null,
    },

    gestaoState: {
      initialized: false,
      selectedSemestre: currentSem,
      viewMode: 'disciplina',
      selectedDisciplinaKey: '',
      selectedAlunoNum: DATA.alunos?.[0]?.numero || null,
      search: '',
      dirty: false,
      importWorkbook: null,
      importSheetName: '',
      importRows: [],
      importHeaders: [],
      importJsonPayload: null,
      importFileType: null,
    },

    actions: {},
    getCareerStoreKey,
    loadCareerStoreForStage,

    isTrueSuperAdminView() {
      return ctx.isSuperAdmin && ctx.superAdminViewAs === 'admin';
    },

    isEffectiveAdminView() {
      return ctx.isTrueSuperAdminView() || (ctx.isTempAdminView && ctx.tempAdminExpiresMs > Date.now());
    },

    getEffectiveAlunoNumero() {
      if (ctx.sessionMeta.mode === 'supabase') return ctx.myAlunoNum;
      if (ctx.sessionMeta.mode === 'demo' || ctx.sessionMeta.mode === 'local') {
        const first = ctx.DATA.alunos?.[0];
        return first ? first.numero : null;
      }
      return null;
    },

    getPersonalAlunoTarget() {
      const num = ctx.getEffectiveAlunoNumero();
      if (num !== null) {
        const found = ctx.DATA.alunos.find((a) => String(a.numero) === String(num));
        if (found) return found;
      }
      if (ctx.sessionMeta.mode === 'demo' || ctx.sessionMeta.mode === 'local') {
        return ctx.DATA.alunos?.[0] || null;
      }
      return null;
    },

    isOwnStudentRecord(aluno) {
      if (!aluno) return false;
      const myNum = ctx.getEffectiveAlunoNumero();
      return myNum !== null && Number(aluno.numero) === Number(myNum);
    },

    isStudentFichaVisible(aluno) {
      if (!aluno) return false;
      if (ctx.sessionMeta.mode !== 'supabase') return true;
      if (ctx.activeTurma?.id === 'turma_28') return true;
      if (ctx.isOwnStudentRecord(aluno)) return true;
      if (ctx.isEffectiveAdminView()) return true;
      return ctx.activeStudentSet.has(Number(aluno.numero));
    },

    isStudentPublicToPeers(aluno) {
      if (!aluno) return false;
      if (ctx.sessionMeta.mode !== 'supabase') {
        if (ctx.sessionMeta.mode === 'demo' && ctx.isOwnStudentRecord(aluno)) {
          return ctx.demoSelfPublicOptIn;
        }
        return true;
      }
      return ctx.publicProfileSet.has(Number(aluno.numero));
    },

    canViewStudentIdentity(aluno, { forcePersonal = false } = {}) {
      if (!aluno) return false;
      if (ctx.activeTurma?.id === 'turma_28' && ctx.sessionMeta.mode === 'supabase') return true;
      if (ctx.isOwnStudentRecord(aluno)) return true;
      if (ctx.isTrueSuperAdminView()) return true;
      return ctx.isStudentPublicToPeers(aluno);
    },

    canUploadAvatarFor(alunoNumero) {
      if (ctx.isEffectiveAdminView() || ctx.userRole === 'gestor') return true;
      if (ctx.sessionMeta.mode === 'demo') {
        if (ctx.demoCareerViewAs !== 'viewer') return true;
        const target = ctx.getPersonalAlunoTarget();
        return Boolean(target && String(target.numero) === String(alunoNumero));
      }
      return ctx.myAlunoNum !== null && String(ctx.myAlunoNum) === String(alunoNumero);
    },

    getStudentDisplayName(aluno, { showSelfPrivacyHint = false, forcePersonal = false } = {}) {
      if (!aluno) return '-';
      if (ctx.activeTurma?.id === 'turma_28' && ctx.sessionMeta.mode === 'supabase') return aluno.nome;
      if (forcePersonal && ctx.isOwnStudentRecord(aluno)) return aluno.nome;
      if (ctx.isOwnStudentRecord(aluno)) {
        if (showSelfPrivacyHint && !ctx.isStudentPublicToPeers(aluno)) {
          return `${aluno.nome} (Você · Anônimo)`;
        }
        return aluno.nome;
      }
      if (ctx.isTrueSuperAdminView() && ctx.sessionMeta.mode === 'supabase') {
        const isPub = ctx.isStudentPublicToPeers(aluno);
        const isAct = ctx.activeStudentSet.has(Number(aluno.numero));
        if (isPub) return `${aluno.nome} (#${aluno.numero} · Público)`;
        if (isAct) return `Aluno #${aluno.numero} (${aluno.nome} · Anônimo)`;
        return `Aluno #${aluno.numero} (${aluno.nome} · Inativo)`;
      }
      if (ctx.isStudentPublicToPeers(aluno)) return aluno.nome;
      return `Aluno #${aluno.numero}`;
    },

    matchesStudentSearch(aluno, rawQuery) {
      const q = String(rawQuery || '').trim().toLowerCase();
      if (!q) return true;
      const visibleName = ctx.getStudentDisplayName(aluno).toLowerCase();
      const se = (COURSE_TO_SE[aluno.curso] || '').toLowerCase();
      return (
        visibleName.includes(q) ||
        String(aluno.numero).includes(q) ||
        (aluno.curso || '').toLowerCase().includes(q) ||
        se.includes(q)
      );
    },

    isSemesterParcial(sem) {
      if (sem !== ctx.currentSem) return false;
      let curCount = 0;
      let anyOpen = false;
      (ctx.DATA.alunos || []).forEach((a) => {
        (a.disciplinas || []).forEach((d) => {
          if (d.semestre === sem) {
            curCount++;
            if (d.isParcial) anyOpen = true;
          }
        });
      });
      if (curCount === 0) return true;
      return anyOpen;
    },

    formatSemesterLabel(sem, opts = {}) {
      const { prefix = '', showParcial = true } = opts;
      const parSuffix = showParcial && ctx.isSemesterParcial(sem) ? ' (Parcial)' : '';
      return `${prefix}${sem}${parSuffix}`;
    },

    formatSemesterRangeLabel() {
      const sems = ctx.DATA.metadata?.semestres || [ctx.currentSem];
      if (sems.length <= 1) return sems[0] || ctx.currentSem;
      return `${sems[0]} ao ${sems[sems.length - 1]}`;
    },

    getVinculoScopedAlunos() {
      return ctx.DATA.alunos.filter((a) => ctx.state.includedVinculos.has(a.vinculo));
    },

    getScopedCursosComparativo() {
      const scoped = ctx.getVinculoScopedAlunos();
      return (ctx.DATA.metadata?.cursos || []).map((curso) => {
        const members = scoped.filter((a) => a.curso === curso);
        return computeCourseStatsForDataset(ctx.DATA, curso, members, false, null, (a) => ctx.getStudentDisplayName(a));
      });
    },

    getScopedSemestresBenchmark() {
      const scoped = ctx.getVinculoScopedAlunos();
      const avg = (arr) => (arr.length ? Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 100) / 100 : null);
      return (ctx.DATA.metadata?.semestres || []).map((sem) => {
        const sVals = scoped
          .map((a) => a.evolucao.find((e) => e.semestre === sem)?.mediaGradSemestre)
          .filter((v) => v !== null && v !== undefined);
        const cVals = scoped
          .map((a) => a.evolucao.find((e) => e.semestre === sem)?.mediaGradCumulativo)
          .filter((v) => v !== null && v !== undefined);
        return {
          semestre: sem,
          mediaGraduacaoTurma: avg(sVals),
          mediaGraduacaoTurmaCumulativa: avg(cVals),
          qtdAlunos: sVals.length,
          isParcial: ctx.isSemesterParcial(sem),
        };
      });
    },

    getGroupCourseObj(seKey) {
      const grp = SE_GROUPS[seKey];
      if (!grp) return null;
      const members = ctx.getVinculoScopedAlunos().filter((a) => grp.cursos.includes(a.curso));
      return computeCourseStatsForDataset(ctx.DATA, grp.curso, members, true, grp.short, (a) => ctx.getStudentDisplayName(a));
    },
  };

  return ctx;
}
