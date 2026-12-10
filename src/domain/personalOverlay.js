import {
  calcWeightedMve,
  escapeHtml,
  fmtNum,
  formatRankDeltaHtml,
  normalizeVeItems,
  r2,
} from '../utils/format.js';
import { recomputeDisciplineEntry } from './academicCalc.js';

export function computePersonalDisciplineSummary(d, rec) {
  const veItems = normalizeVeItems(rec?.ve_items, d.mve ?? d.ve);
  const mve = calcWeightedMve(veItems);
  const vc = rec && rec.vc !== null && rec.vc !== undefined && rec.vc !== '' ? Number(rec.vc) : null;
  const vf = rec && rec.vf !== null && rec.vf !== undefined && rec.vf !== '' ? Number(rec.vf) : null;
  const erp =
    rec && rec.erp !== null && rec.erp !== undefined && rec.erp !== ''
      ? Number(rec.erp)
      : d.erp !== null && d.erp !== undefined
      ? Number(d.erp)
      : null;
  const ero =
    rec && rec.ero !== null && rec.ero !== undefined && rec.ero !== ''
      ? Number(rec.ero)
      : d.ero !== null && d.ero !== undefined
      ? Number(d.ero)
      : null;

  let parcialOrNf = null;
  let status = 'incompleto';
  let vfMin = null;
  let eroMin = null;
  let inExam = false;

  const isTfmOrNfOnly =
    (d.militar && /treinamento\s+f[ií]sico|\btfm\b/i.test(d.nome || d.disciplina || '')) ||
    (mve === null && vc === null && vf === null && d.nf !== null && d.nf !== undefined);

  if (d.isPratica) {
    parcialOrNf = mve ?? (d.nf !== null && d.nf !== undefined ? Number(d.nf) : null);
    if (parcialOrNf !== null) parcialOrNf = r2(parcialOrNf);
    status = parcialOrNf === null ? 'pratica' : parcialOrNf >= 5.0 ? 'aprovado' : 'reprovado';
  } else if (isTfmOrNfOnly) {
    parcialOrNf = d.nf !== null && d.nf !== undefined ? r2(Number(d.nf)) : null;
    status = parcialOrNf === null ? 'tfm_pendente' : parcialOrNf >= 5.0 ? 'aprovado' : 'reprovado';
  } else if (vf !== null && mve !== null && vc !== null) {
    const med = r2((mve + vc + 2 * vf) / 4);
    if (med >= 5.0 && vf >= 4.0) {
      parcialOrNf = med;
      status = 'aprovado';
    } else {
      inExam = true;
      if (erp !== null) {
        if (erp >= 7.0) {
          parcialOrNf = r2(erp / 2);
          status = 'aprovado_exame';
        } else if (ero !== null) {
          const examAvg = r2((erp + ero) / 2);
          parcialOrNf = r2((erp + ero) / 4);
          status = examAvg >= 5.0 ? 'aprovado_exame' : 'reprovado';
        } else {
          eroMin = r2(Math.max(0, 10 - erp));
          parcialOrNf = med;
          status = 'exame_oral';
        }
      } else {
        parcialOrNf = med;
        status = 'exame';
      }
    }
  } else if (mve !== null && vc !== null) {
    parcialOrNf = r2((mve + vc) / 2);
    vfMin = r2(Math.max(4.0, (20 - mve - vc) / 2));
    status = 'pendente_vf';
  } else if (mve !== null) {
    parcialOrNf = r2(mve);
    status = 'incompleto';
  } else if (vc !== null) {
    parcialOrNf = r2(vc);
    status = 'incompleto';
  }

  const vfInfo = { status, vfMin, eroMin, inExam };
  return { veItems, mve, vc, vf, erp, ero, parcialOrNf, vfInfo, inExam };
}

export function updateMpPersonalCurSemKpi(ctx, aluno) {
  const { DATA, currentSem, mpState } = ctx;
  const curDiscs = (aluno?.disciplinas || []).filter((d) => d.semestre === currentSem && !d.militar);
  const vals = [];
  curDiscs.forEach((d) => {
    const rec = mpState.grades[d.codigo];
    const summary = computePersonalDisciplineSummary(d, rec);
    if (summary.parcialOrNf !== null) vals.push(summary.parcialOrNf);
    else if (d.notaEfetiva !== null && d.notaEfetiva !== undefined) vals.push(Number(d.notaEfetiva));
  });

  const avg = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : aluno?.media32;
  const el = document.getElementById('mpKpiCurSem');
  if (el) el.textContent = avg !== null && avg !== undefined ? fmtNum(avg) : '-';
  const subCurEl = document.getElementById('mpKpiCurSemSub');
  if (subCurEl) {
    subCurEl.textContent = curDiscs.length ? `${vals.length}/${curDiscs.length} matérias com nota` : 'Semestre atual';
  }

  if (!aluno) return;

  const closedGradVals = (aluno.disciplinas || [])
    .filter((d) => d.semestre !== currentSem && !d.militar && d.notaEfetiva !== null && d.notaEfetiva !== undefined)
    .map((d) => Number(d.notaEfetiva));
  const allGradVals = [...closedGradVals, ...vals];
  const myGradPrevia = allGradVals.length
    ? r2(allGradVals.reduce((s, v) => s + v, 0) / allGradVals.length)
    : aluno.mediaGradPrevia ?? aluno.mediaGraduacao ?? 0;

  const closedMilVals = (aluno.disciplinas || [])
    .filter((d) => d.semestre !== currentSem && d.militar && d.notaEfetiva !== null && d.notaEfetiva !== undefined)
    .map((d) => Number(d.notaEfetiva));
  const curMilDiscs = (aluno.disciplinas || []).filter((d) => d.semestre === currentSem && d.militar);
  const curMilVals = [];
  curMilDiscs.forEach((d) => {
    const rec = mpState.grades[d.codigo];
    const summary = computePersonalDisciplineSummary(d, rec);
    if (summary.parcialOrNf !== null) curMilVals.push(summary.parcialOrNf);
    else if (d.notaEfetiva !== null && d.notaEfetiva !== undefined) curMilVals.push(Number(d.notaEfetiva));
  });
  const allMilVals = [...closedMilVals, ...curMilVals];
  const myMilPrevia = aluno.cg
    ? null
    : allMilVals.length
    ? r2(allMilVals.reduce((s, v) => s + v, 0) / allMilVals.length)
    : aluno.mediaMilPrevia ?? aluno.mediaMilitar ?? myGradPrevia;
  const myGeralPrevia = aluno.cg ? myGradPrevia : r2(0.8 * myGradPrevia + 0.2 * (myMilPrevia ?? myGradPrevia));

  const kGrad = document.getElementById('mpKpiGrad');
  const kGeral = document.getElementById('mpKpiGeral');
  const kRank = document.getElementById('mpKpiRank');
  if (kGrad) kGrad.textContent = fmtNum(aluno.mediaGraduacao);
  if (kGeral) kGeral.textContent = fmtNum(aluno.mediaGeral);
  if (kRank) kRank.textContent = `#${aluno.rankGraduacao}º Grad · #${aluno.rankCurso}º Curso`;

  const rankGradPrev =
    1 +
    (DATA.alunos || []).filter((a) => {
      if (Number(a.numero) === Number(aluno.numero) || !ctx.state.includedVinculos.has(a.vinculo)) return false;
      const sc = a.mediaGradPrevia ?? a.mediaGraduacao ?? 0;
      return sc > myGradPrevia || (sc === myGradPrevia && (a.mediaGraduacao || 0) > (aluno.mediaGraduacao || 0));
    }).length;
  const rankGeralPrev =
    1 +
    (DATA.alunos || []).filter((a) => {
      if (Number(a.numero) === Number(aluno.numero) || !ctx.state.includedVinculos.has(a.vinculo)) return false;
      const sc = a.mediaGeralPrevia ?? a.mediaGeral ?? 0;
      return sc > myGeralPrevia || (sc === myGeralPrevia && (a.mediaGeral || 0) > (aluno.mediaGeral || 0));
    }).length;
  const rankCursoPrev =
    1 +
    (DATA.alunos || []).filter((a) => {
      if (Number(a.numero) === Number(aluno.numero) || a.curso !== aluno.curso || !ctx.state.includedVinculos.has(a.vinculo)) return false;
      const sc = a.mediaGradPrevia ?? a.mediaGraduacao ?? 0;
      return sc > myGradPrevia || (sc === myGradPrevia && (a.mediaGraduacao || 0) > (aluno.mediaGraduacao || 0));
    }).length;

  const deltaGrad = (aluno.rankGraduacao || rankGradPrev) - rankGradPrev;
  const elGradPrev = document.getElementById('mpKpiGradPrevia');
  const elGeralPrev = document.getElementById('mpKpiGeralPrevia');
  const elRankPrev = document.getElementById('mpKpiRankPrevia');
  const subEl = document.getElementById('mpStudentSubtitle');

  if (elGradPrev) elGradPrev.textContent = `Prévia c/ ${currentSem}: ${fmtNum(myGradPrevia)}`;
  if (elGeralPrev) elGeralPrev.textContent = `Prévia c/ ${currentSem}: ${fmtNum(myGeralPrevia)}`;
  if (elRankPrev) {
    elRankPrev.innerHTML = `Prévia: #${rankGradPrev}º Grad · #${rankCursoPrev}º Curso (${formatRankDeltaHtml(deltaGrad)})`;
  }
  if (subEl) {
    subEl.innerHTML = `Matrícula ${Number(aluno.numero)} · ${escapeHtml(aluno.vinculo)} · Atual: #${Number(
      aluno.rankGraduacao
    )} Grad (#${Number(aluno.rankGeral)} Geral) · <span class="text-cyan-300 font-semibold">Prévia c/ ${escapeHtml(
      currentSem
    )}: #${rankGradPrev} Grad (#${rankGeralPrev} Geral)</span>`;
  }
}

export function applyPersonalGradesOverlay(ctx, aluno, gradesMap, opts = {}) {
  if (!aluno || !gradesMap) return false;
  const { currentSem, state } = ctx;
  const curDiscs = (aluno.disciplinas || []).filter((d) => d.semestre === currentSem);
  let anyApplied = false;

  curDiscs.forEach((d) => {
    if (!d._official) {
      d._official = {
        ve: d.ve,
        vc: d.vc,
        vf: d.vf,
        mve: d.mve,
        med: d.med,
        erp: d.erp,
        ero: d.ero,
        nf: d.nf,
        notaEfetiva: d.notaEfetiva,
        isParcial: d.isParcial,
        situacao: d.situacao,
        _manualNf: d._manualNf,
      };
    }
    const off = d._official;
    const rec = gradesMap[d.codigo];

    // Restaura base oficial antes de mesclar rascunhos pessoais nos campos ainda não publicados
    d.ve = off.ve;
    d.vc = off.vc;
    d.vf = off.vf;
    d.mve = off.mve;
    d.med = off.med;
    d.erp = off.erp;
    d.ero = off.ero;
    d.nf = off.nf;
    d.notaEfetiva = off.notaEfetiva;
    d.isParcial = off.isParcial;
    d.situacao = off.situacao;
    d._manualNf = off._manualNf;
    d._hasPersonalDraft = false;

    if (!rec) return;

    // Matéria já fechada oficialmente (nota final publicada): rascunho pessoal nunca reabre nem altera.
    if (off.isParcial === false && off.nf !== null && off.nf !== undefined) return;

    const hasOffVe = (off.mve ?? off.ve) !== null && (off.mve ?? off.ve) !== undefined;
    const hasOffVc = off.vc !== null && off.vc !== undefined;
    const hasOffVf = off.vf !== null && off.vf !== undefined;
    const hasOffErp = off.erp !== null && off.erp !== undefined;
    const hasOffEro = off.ero !== null && off.ero !== undefined;

    const personalMve = calcWeightedMve(normalizeVeItems(rec.ve_items, null));
    const personalVc = rec.vc !== null && rec.vc !== undefined && rec.vc !== '' ? Number(rec.vc) : null;
    const personalVf = rec.vf !== null && rec.vf !== undefined && rec.vf !== '' ? Number(rec.vf) : null;
    const personalErp = rec.erp !== null && rec.erp !== undefined && rec.erp !== '' ? Number(rec.erp) : null;
    const personalEro = rec.ero !== null && rec.ero !== undefined && rec.ero !== '' ? Number(rec.ero) : null;

    let changed = false;
    if (!hasOffVe && personalMve !== null) {
      d.ve = personalMve;
      if (d.isPratica) d.mve = personalMve;
      changed = true;
    }
    if (!hasOffVc && personalVc !== null && !Number.isNaN(personalVc)) {
      d.vc = r2(personalVc);
      changed = true;
    }
    if (!hasOffVf && personalVf !== null && !Number.isNaN(personalVf)) {
      d.vf = r2(personalVf);
      changed = true;
    }
    if (!hasOffErp && personalErp !== null && !Number.isNaN(personalErp)) {
      d.erp = r2(personalErp);
      changed = true;
    }
    if (!hasOffEro && personalEro !== null && !Number.isNaN(personalEro)) {
      d.ero = r2(personalEro);
      changed = true;
    }

    if (changed) {
      d._hasPersonalDraft = true;
      recomputeDisciplineEntry(d);
      anyApplied = true;
    }
  });

  if (anyApplied || opts.forceRecalc) {
    ctx.actions.recalculateFullDataset?.({ skipGestaoRender: true });
    if (state.currentTab === 'estagio' && state.estagioInitialized) {
      ctx.actions.renderEstagioTab?.();
    }
    if (state.currentTab === 'comparator' && state.comparatorInitialized) {
      ctx.actions.renderStudentComparator?.();
    }
    if (state.currentTab === 'proximos') {
      ctx.actions.renderProximosSemestresTab?.();
    }
  }
  return anyApplied;
}
