import { SE_GROUPS } from '../config/constants.js';
import { buildSemesterOrder, numOrNull, r2, semOrder } from '../utils/format.js';

export function matchesCourseFilter(curso, filterVal) {
  if (filterVal === 'ALL') return true;
  if (SE_GROUPS[filterVal]) return SE_GROUPS[filterVal].cursos.includes(curso);
  return curso === filterVal;
}

export function classifyDisciplineCourse(d, cursosArr) {
  if (d.militar) return 'Militar';
  if (cursosArr.length >= 8) return 'Básico (Comum)';
  const allSE3 = cursosArr.length > 1 && cursosArr.every((c) => SE_GROUPS.SE3.cursos.includes(c));
  if (allSE3) return 'SE3 (Comum)';
  const allSE4 = cursosArr.length > 1 && cursosArr.every((c) => SE_GROUPS.SE4.cursos.includes(c));
  if (allSE4) return 'SE4 (Comum)';
  return cursosArr.join(' · ');
}

export function calcVfNecessaria(d) {
  if (!d || d.nf !== null || d.vf !== null || d.isPratica) return null;
  const ve = d.mve ?? d.ve;
  const vc = d.vc;
  const hasVe = ve !== null && ve !== undefined;
  const hasVc = vc !== null && vc !== undefined;
  if (!hasVe && !hasVc) return null;

  if (hasVe && hasVc) {
    const paraMedia5 = (20 - ve - vc) / 2;
    const precisa = Math.max(4.0, paraMedia5);
    const precisaArred = Math.round(precisa * 100) / 100;
    const limitadaPorMinimo = paraMedia5 <= 4.0;
    return {
      tipo: 'exact',
      valor: precisaArred,
      limitadaPorMinimo,
      label: `VF ≥ ${precisaArred.toFixed(2)}`,
      detalhe: limitadaPorMinimo
        ? `Mínimo 4,00 na VF (média fica ${((ve + vc + 8) / 4).toFixed(2)})`
        : 'Para fechar média 5,00 (VE×1 + VC×1 + VF×2)',
    };
  }

  if (hasVe) {
    const faltaConjunto = Math.max(0, 20 - ve);
    return {
      tipo: 'partial',
      valor: null,
      label: `VC+2×VF ≥ ${faltaConjunto.toFixed(2)}`,
      detalhe: 'Aguardando VC (e VF ≥ 4,00)',
    };
  }

  const faltaConjunto = Math.max(0, 20 - vc);
  return {
    tipo: 'partial',
    valor: null,
    label: `VE+2×VF ≥ ${faltaConjunto.toFixed(2)}`,
    detalhe: 'Aguardando VE (e VF ≥ 4,00)',
  };
}

export function getVfColorStyle(vfInfo) {
  if (!vfInfo || vfInfo.tipo !== 'exact') {
    return {
      text: 'text-slate-300',
      pill: 'bg-slate-800 text-slate-300 border-slate-700',
      cardBorder: 'border-slate-800/80',
    };
  }
  const v = vfInfo.valor;
  if (v <= 4.0) {
    return {
      text: 'text-emerald-400',
      pill: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      cardBorder: 'border-emerald-500/25',
    };
  }
  if (v <= 5.0) {
    return {
      text: 'text-sky-400',
      pill: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
      cardBorder: 'border-sky-500/25',
    };
  }
  if (v <= 6.0) {
    return {
      text: 'text-amber-300',
      pill: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      cardBorder: 'border-amber-500/30',
    };
  }
  return {
    text: 'text-rose-400',
    pill: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    cardBorder: 'border-rose-500/35',
  };
}

export function computeDynamicBounds(datasets, minSpan = 1.0, pad = 0.2) {
  const vals = [];
  datasets.forEach((ds) => {
    const arr = Array.isArray(ds) ? ds : ds?.data || [];
    arr.forEach((v) => {
      if (typeof v === 'number' && !Number.isNaN(v)) vals.push(v);
    });
  });
  if (!vals.length) return { min: 6.0, max: 9.5, stepSize: 0.5 };
  let minV = Math.min(...vals);
  let maxV = Math.max(...vals);
  if (maxV - minV < minSpan) {
    const mid = (minV + maxV) / 2;
    minV = mid - minSpan / 2;
    maxV = mid + minSpan / 2;
  }
  const min = Math.max(0, Math.floor((minV - pad) * 4) / 4);
  const max = Math.min(10, Math.ceil((maxV + pad) * 4) / 4);
  const span = max - min;
  const stepSize = span <= 1.75 ? 0.25 : span <= 3.5 ? 0.5 : 1.0;
  return { min, max, stepSize };
}

export function ensureSemesterInMetadata(DATA, sem) {
  if (!DATA.metadata.semestres) DATA.metadata.semestres = [];
  if (!DATA.metadata.semestres.includes(sem)) {
    DATA.metadata.semestres.push(sem);
    DATA.metadata.semestres.sort((a, b) => semOrder(a) - semOrder(b));
    DATA.metadata.semestresNomes = DATA.metadata.semestresNomes || {};
    DATA.metadata.semestresNomes[sem] = `${semOrder(sem)}º Semestre (${sem})`;
  }
}

export function recomputeDisciplineEntry(d) {
  const ve = numOrNull(d.ve);
  const vc = numOrNull(d.vc);
  const vf = numOrNull(d.vf);
  const mve = numOrNull(d.mve);
  d.ve = ve;
  d.vc = vc;
  d.vf = vf;
  d.mve = mve;

  if (d.isPratica) {
    const val = mve ?? ve ?? numOrNull(d.nf);
    d.nf = val;
    d.notaEfetiva = val;
    d.isParcial = val === null;
    d.situacao = val === null ? 'Em Andamento (Parcial)' : val >= 5.0 ? 'Aprovado' : 'Reprovado';
    return;
  }

  if (vf !== null) {
    const erp = numOrNull(d.erp);
    const ero = numOrNull(d.ero);
    d.erp = erp;
    d.ero = ero;
    if (ve !== null && vc !== null) {
      d.med = r2((ve + vc + 2 * vf) / 4);
    }
    if (!d._manualNf) {
      let computedNf = d.med ?? numOrNull(d.nf);
      if (computedNf !== null && (computedNf < 5.0 || vf < 4.0) && erp !== null) {
        if (erp >= 7.0) {
          computedNf = r2(erp / 2);
        } else if (ero !== null) {
          computedNf = r2((erp + ero) / 4);
        }
      }
      d.nf = computedNf;
    } else {
      d.nf = numOrNull(d.nf);
    }
    d.notaEfetiva = d.nf;
    d.isParcial = d.nf === null;
    if (d.nf === null) {
      d.situacao = 'Em Andamento (Parcial)';
    } else if (d.med !== null && (d.med < 5.0 || vf < 4.0)) {
      if (erp !== null && erp >= 7.0) d.situacao = 'Aprovado';
      else if (erp !== null && ero !== null) d.situacao = (erp + ero) / 2 >= 5.0 ? 'Aprovado' : 'Reprovado';
      else d.situacao = 'Exame';
    } else {
      d.situacao = d.nf >= 5.0 && vf >= 4.0 ? 'Aprovado' : 'Reprovado';
    }
    return;
  }

  const rawNf = numOrNull(d.nf);
  const isNfOnlyDisc = rawNf !== null && ve === null && vc === null && vf === null && mve === null;
  const manualNf = d._manualNf || isNfOnlyDisc ? rawNf : null;
  if (manualNf !== null) {
    d.nf = manualNf;
    d.notaEfetiva = manualNf;
    d._manualNf = true;
    d.isParcial = false;
    d.situacao = manualNf >= 5.0 ? 'Aprovado' : 'Reprovado';
    return;
  }

  d.nf = null;
  d.med = null;
  d.isParcial = true;
  const partialVals = [mve ?? ve, vc].filter((v) => v !== null);
  d.notaEfetiva = partialVals.length ? r2(partialVals.reduce((s, v) => s + v, 0) / partialVals.length) : null;
  d.situacao = 'Em Andamento (Parcial)';
}

export function computeCourseStatsForDataset(DATA, cursoLabel, members, isSEGroup = false, short = null, getDisplayName = (a) => a.nome) {
  const sems = DATA.metadata?.semestres || [];
  if (!members.length) {
    const emptySem = {};
    sems.forEach((s) => {
      emptySem[s] = null;
    });
    return {
      curso: cursoLabel,
      short: short || cursoLabel,
      qtdAlunos: 0,
      mediaGraduacao: null,
      mediaGeral: null,
      menorCR: null,
      maiorCR: null,
      melhorAluno: '-',
      semestres: { ...emptySem },
      semestresCumulativo: { ...emptySem },
      isSEGroup,
    };
  }

  const avg = (arr) => (arr.length ? r2(arr.reduce((s, v) => s + v, 0) / arr.length) : null);
  const semestres = {};
  const semestresCumulativo = {};
  sems.forEach((sem) => {
    const sVals = members
      .map((a) => a.evolucao.find((e) => e.semestre === sem)?.mediaGradSemestre)
      .filter((v) => v !== null && v !== undefined);
    const cVals = members
      .map((a) => a.evolucao.find((e) => e.semestre === sem)?.mediaGradCumulativo)
      .filter((v) => v !== null && v !== undefined);
    semestres[sem] = avg(sVals);
    semestresCumulativo[sem] = avg(cVals);
  });

  const sorted = [...members].sort((a, b) => b.mediaGraduacao - a.mediaGraduacao);
  return {
    curso: cursoLabel,
    short: short || cursoLabel,
    qtdAlunos: members.length,
    mediaGraduacao: avg(members.map((a) => a.mediaGraduacao)),
    mediaGeral: avg(members.map((a) => a.mediaGeral)),
    menorCR: sorted[sorted.length - 1]?.mediaGraduacao ?? null,
    maiorCR: sorted[0]?.mediaGraduacao ?? null,
    melhorAluno: sorted[0] ? getDisplayName(sorted[0]) : '-',
    melhorAlunoObj: sorted[0] || null,
    semestres,
    semestresCumulativo,
    isSEGroup,
  };
}

export function applyScopedRanks(DATA, inScope = () => true) {
  const all = DATA.alunos || [];
  const scoped = all.filter((a) => inScope(a));
  const rankBy = (list, key, tie, field) => {
    [...list].sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0) || (b[tie] ?? 0) - (a[tie] ?? 0)).forEach((a, i) => {
      a[field] = i + 1;
    });
  };
  rankBy(scoped, 'mediaGraduacao', 'mediaGeral', 'rankGraduacao');
  rankBy(scoped, 'mediaGeral', 'mediaGraduacao', 'rankGeral');
  rankBy(scoped, 'mediaGradPrevia', 'mediaGraduacao', 'rankGradPrevia');
  rankBy(scoped, 'mediaGeralPrevia', 'mediaGeral', 'rankGeralPrevia');
  new Set(scoped.map((a) => a.curso).filter(Boolean)).forEach((c) => {
    const grp = scoped.filter((a) => a.curso === c);
    rankBy(grp, 'mediaGraduacao', 'mediaGeral', 'rankCurso');
    rankBy(grp, 'mediaGradPrevia', 'mediaGraduacao', 'rankCursoPrevia');
  });
  scoped.forEach((a) => {
    a.deltaRankGrad = (a.rankGraduacao || 0) - (a.rankGradPrevia || 0);
    a.deltaRankGeral = (a.rankGeral || 0) - (a.rankGeralPrevia || 0);
    a.deltaRankCurso = (a.rankCurso || 0) - (a.rankCursoPrevia || 0);
  });
}

export function computePartialPreviewMetrics(DATA) {
  const avgArr = (arr) => (arr.length ? r2(arr.reduce((s, v) => s + v, 0) / arr.length) : null);
  (DATA.alunos || []).forEach((aluno) => {
    const dis = aluno.disciplinas || [];
    const gradAll = dis
      .filter((d) => !d.militar && d.notaEfetiva !== null && d.notaEfetiva !== undefined)
      .map((d) => Number(d.notaEfetiva));
    const milAll = dis
      .filter((d) => d.militar && d.notaEfetiva !== null && d.notaEfetiva !== undefined)
      .map((d) => Number(d.notaEfetiva));
    const mGradPrev = avgArr(gradAll) ?? aluno.mediaGraduacao ?? 0;
    const mMilPrev = aluno.cg ? null : avgArr(milAll) ?? aluno.mediaMilitar ?? null;
    aluno.mediaGradPrevia = mGradPrev;
    aluno.mediaMilPrevia = mMilPrev;
    aluno.mediaGeralPrevia = aluno.cg || mMilPrev === null ? mGradPrev : r2(0.8 * mGradPrev + 0.2 * mMilPrev);
  });

  [...(DATA.alunos || [])]
    .sort((a, b) => b.mediaGradPrevia - a.mediaGradPrevia || b.mediaGraduacao - a.mediaGraduacao)
    .forEach((a, i) => {
      a.rankGradPrevia = i + 1;
      a.deltaRankGrad = (a.rankGraduacao || i + 1) - a.rankGradPrevia;
    });

  [...(DATA.alunos || [])]
    .sort((a, b) => b.mediaGeralPrevia - a.mediaGeralPrevia || b.mediaGeral - a.mediaGeral)
    .forEach((a, i) => {
      a.rankGeralPrevia = i + 1;
      a.deltaRankGeral = (a.rankGeral || i + 1) - a.rankGeralPrevia;
    });

  const cursos = new Set((DATA.alunos || []).map((a) => a.curso).filter(Boolean));
  cursos.forEach((c) => {
    DATA.alunos
      .filter((a) => a.curso === c)
      .sort((a, b) => b.mediaGradPrevia - a.mediaGradPrevia || b.mediaGraduacao - a.mediaGraduacao)
      .forEach((a, i) => {
        a.rankCursoPrevia = i + 1;
        a.deltaRankCurso = (a.rankCurso || i + 1) - a.rankCursoPrevia;
      });
  });
}

export function enrichLocalDisciplinasStats(DATA) {
  const discEntries = new Map();
  const grupoDeltas = new Map();

  (DATA.alunos || []).forEach((al) => {
    const alNum = Number(al.numero);
    (al.disciplinas || []).forEach((ad) => {
      const semS = String(ad.semestre || '');
      const codS = String(ad.codigo || '');
      const k = `${semS}||${codS}`;
      if (!discEntries.has(k)) discEntries.set(k, []);
      discEntries.get(k).push(ad);
      if (!ad.militar && ad.delta !== null && ad.delta !== undefined && !Number.isNaN(ad.delta) && alNum) {
        const gEq = String(ad.grupoEquivalente || ad.nome || '').trim();
        const ordAd = ad.semestreOrdem || buildSemesterOrder(semS);
        if (gEq && ordAd > 0) {
          const gk = `${ordAd}||${gEq}`;
          if (!grupoDeltas.has(gk)) grupoDeltas.set(gk, new Map());
          grupoDeltas.get(gk).set(alNum, Number(ad.delta));
        }
      }
    });
  });

  const pearson = (m1, m2) => {
    const common = [];
    m1.forEach((v, k) => {
      if (m2.has(k)) common.push([v, m2.get(k)]);
    });
    const n = common.length;
    if (n < 8) return { r: null, n };
    const mx = common.reduce((s, p) => s + p[0], 0) / n;
    const my = common.reduce((s, p) => s + p[1], 0) / n;
    let num = 0;
    let sx = 0;
    let sy = 0;
    common.forEach(([x, y]) => {
      const dx = x - mx;
      const dy = y - my;
      num += dx * dy;
      sx += dx * dx;
      sy += dy * dy;
    });
    const den = Math.sqrt(sx * sy);
    if (den <= 1e-12) return { r: null, n };
    return { r: num / den, n };
  };

  (DATA.disciplinas || []).forEach((d) => {
    const semS = String(d.semestre || '');
    const codS = String(d.codigo || '');
    const entries = discEntries.get(`${semS}||${codS}`) || [];
    const totalE = entries.length;
    const closedE = entries.filter((e) => !e.isParcial && e.notaEfetiva !== null && e.notaEfetiva !== undefined);
    let taxa = null;
    if (closedE.length > 0 && closedE.length >= Math.ceil(totalE * 0.5)) {
      const directOk = closedE.filter(
        (e) =>
          (e.erp === null || e.erp === undefined) &&
          (e.ero === null || e.ero === undefined) &&
          !['Reprovado', 'Exame'].includes(String(e.situacao || '')) &&
          Number(e.notaEfetiva) >= 5.0
      ).length;
      taxa = Math.round((directOk / closedE.length) * 1000) / 10;
    }
    d.taxaAprovacaoDireta = taxa;

    const corrs = [];
    const gCur = String(d.grupoEquivalente || d.nome || '').trim();
    const curOrd = d.semestreOrdem || buildSemesterOrder(semS);
    if (!d.militar && gCur && curOrd > 1) {
      const curMap = grupoDeltas.get(`${curOrd}||${gCur}`);
      if (curMap && curMap.size >= 8) {
        const bestByPrev = new Map();
        grupoDeltas.forEach((prevMap, gk) => {
          const sep = gk.indexOf('||');
          const prevOrd = Number(gk.slice(0, sep));
          const prevGrp = gk.slice(sep + 2);
          if (prevOrd >= curOrd || prevGrp === gCur) return;
          const { r, n } = pearson(curMap, prevMap);
          if (r !== null && r >= 0.35) {
            const prev = bestByPrev.get(prevGrp);
            if (!prev || r > prev.r) bestByPrev.set(prevGrp, { nome: prevGrp, r: Math.round(r * 100) / 100, n });
          }
        });
        corrs.push(...[...bestByPrev.values()].sort((a, b) => b.r - a.r).slice(0, 3));
      }
    }
    d.correlacoes = corrs;
  });
}

export function recomputeDerivedClientFields(DATA, currentSem) {
  const discVfAgg = new Map();
  const discCoursesMap = new Map();
  (DATA.alunos || []).forEach((aluno) => {
    const exactList = [];
    (aluno.disciplinas || []).forEach((d) => {
      const dKey = `${d.codigo}||${d.disciplina}||${d.semestre}`;
      if (!discCoursesMap.has(dKey)) discCoursesMap.set(dKey, new Set());
      discCoursesMap.get(dKey).add(aluno.curso);

      if (d.semestre !== currentSem) return;
      const vfInfo = calcVfNecessaria(d);
      if (vfInfo && vfInfo.tipo === 'exact') {
        exactList.push({
          nome: d.nome,
          codigo: d.codigo,
          valor: vfInfo.valor,
          militar: d.militar,
        });
        if (!discVfAgg.has(dKey)) discVfAgg.set(dKey, []);
        discVfAgg.get(dKey).push(vfInfo.valor);
      }
    });
    exactList.sort((a, b) => b.valor - a.valor);
    aluno.vfRiskSubjects = exactList;
    if (exactList.length > 0) {
      aluno.maxVf32 = exactList[0].valor;
      aluno.avgVf32 = Math.round((exactList.reduce((s, x) => s + x.valor, 0) / exactList.length) * 100) / 100;
      aluno.vfRiskCount = exactList.filter((x) => x.valor > 5.0).length;
      aluno.vfRiskLevel =
        aluno.maxVf32 > 6.0 ? 'risk' : aluno.maxVf32 > 5.0 ? 'warn' : aluno.maxVf32 > 4.0 ? 'mid' : 'safe';
    } else {
      aluno.maxVf32 = null;
      aluno.avgVf32 = null;
      aluno.vfRiskCount = 0;
      aluno.vfRiskLevel = 'none';
    }
  });

  (DATA.disciplinas || []).forEach((d) => {
    const dKey = `${d.codigo}||${d.disciplina}||${d.semestre}`;
    const cursosArr = [...(discCoursesMap.get(dKey) || [])].sort();
    d.cursos = cursosArr;
    d.cursoLabel = classifyDisciplineCourse(d, cursosArr);

    const vals = discVfAgg.get(dKey);
    if (vals && vals.length) {
      d.vfMediaNec = Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) / 100;
      d.vfEmRisco = vals.filter((v) => v > 5.0).length;
      d.vfRiscoAlto = vals.filter((v) => v > 6.0).length;
    } else {
      d.vfMediaNec = null;
      d.vfEmRisco = 0;
      d.vfRiscoAlto = 0;
    }
  });
}

export function recalculateDatasetPure(DATA, currentSem, { isSemesterParcialFn, getDisplayName } = {}) {
  ensureSemesterInMetadata(DATA, currentSem);
  const semList = DATA.metadata.semestres;

  const isSemParcial =
    isSemesterParcialFn ||
    ((sem) => {
      if (sem !== currentSem) return false;
      let curCount = 0;
      let anyOpen = false;
      (DATA.alunos || []).forEach((a) => {
        (a.disciplinas || []).forEach((d) => {
          if (d.semestre === sem) {
            curCount++;
            if (d.isParcial) anyOpen = true;
          }
        });
      });
      return curCount === 0 ? true : anyOpen;
    });

  const discAggMap = new Map();
  const existingMetaMap = new Map();
  (DATA.disciplinas || []).forEach((d) => {
    existingMetaMap.set(`${d.codigo}||${d.semestre}`, d);
  });

  DATA.alunos.forEach((aluno) => {
    (aluno.disciplinas || []).forEach((d) => {
      if (d.semestre === currentSem || DATA._fromSpreadsheet) {
        recomputeDisciplineEntry(d);
      }
      const key = `${d.codigo}||${d.semestre}`;
      if (!discAggMap.has(key)) {
        const prev = existingMetaMap.get(key);
        discAggMap.set(key, {
          codigo: d.codigo,
          disciplina: d.disciplina || `${d.nome} (${d.codigo})`,
          nome: d.nome,
          grupoEquivalente: d.grupoEquivalente || prev?.grupoEquivalente || d.nome,
          semestre: d.semestre,
          semestreOrdem: d.semestreOrdem || semOrder(d.semestre),
          ciclo: d.ciclo || prev?.ciclo || (d.militar ? 'Militar' : 'Profissional'),
          tipo: d.tipo || prev?.tipo || (d.militar ? 'Militar' : 'Profissional'),
          militar: Boolean(d.militar),
          isParcial: false,
          entries: [],
        });
      }
      discAggMap.get(key).entries.push(d);
    });
  });

  const newDisciplinas = [];
  discAggMap.forEach((group) => {
    const vals = group.entries.map((e) => e.notaEfetiva).filter((v) => v !== null && !Number.isNaN(v));
    const avg = vals.length ? r2(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
    const variance =
      vals.length && avg !== null ? vals.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / vals.length : 0;
    const anyParcial = group.entries.some((e) => e.isParcial);
    group.entries.forEach((e) => {
      e.mediaTurma = avg;
      e.delta = e.notaEfetiva !== null && avg !== null ? r2(e.notaEfetiva - avg) : null;
    });
    newDisciplinas.push({
      codigo: group.codigo,
      disciplina: group.disciplina,
      nome: group.nome,
      grupoEquivalente: group.grupoEquivalente,
      semestre: group.semestre,
      semestreOrdem: group.semestreOrdem,
      ciclo: group.ciclo,
      tipo: group.tipo,
      militar: group.militar,
      isParcial: anyParcial,
      qtdAlunos: group.entries.length,
      media: avg,
      desvioPadrao: r2(Math.sqrt(variance)),
      menorNota: vals.length ? r2(Math.min(...vals)) : null,
      maiorNota: vals.length ? r2(Math.max(...vals)) : null,
    });
  });
  DATA.disciplinas = newDisciplinas;

  const avgArr = (arr) => (arr.length ? r2(arr.reduce((s, v) => s + v, 0) / arr.length) : null);

  DATA.alunos.forEach((aluno) => {
    const dis = aluno.disciplinas || [];
    const gradClosed = dis.filter((d) => !d.militar && !d.isParcial && d.notaEfetiva !== null).map((d) => d.notaEfetiva);
    const gradAll = dis.filter((d) => !d.militar && d.notaEfetiva !== null).map((d) => d.notaEfetiva);
    const milClosed = dis.filter((d) => d.militar && !d.isParcial && d.notaEfetiva !== null).map((d) => d.notaEfetiva);
    const milAll = dis.filter((d) => d.militar && d.notaEfetiva !== null).map((d) => d.notaEfetiva);
    const curSemVals = dis
      .filter((d) => d.semestre === currentSem && !d.militar && d.notaEfetiva !== null)
      .map((d) => d.notaEfetiva);
    const allValid = dis.map((d) => d.notaEfetiva).filter((v) => v !== null);

    const mGrad = avgArr(gradAll) ?? avgArr(gradClosed) ?? 0;
    const mMil = aluno.cg ? null : avgArr(milAll) ?? avgArr(milClosed) ?? null;
    aluno.mediaGraduacao = mGrad;
    aluno.mediaMilitar = mMil;
    aluno.mediaGeral = aluno.cg || mMil === null ? mGrad : r2(0.8 * mGrad + 0.2 * mMil);
    aluno.media32 = avgArr(curSemVals);
    aluno.concluidas = dis.filter((d) => !d.isParcial).length;
    aluno.matriculadas = dis.filter((d) => d.isParcial).length;
    aluno.totalDisciplinas = dis.length;
    aluno.maiorNota = allValid.length ? r2(Math.max(...allValid)) : 0;
    aluno.menorNota = allValid.length ? r2(Math.min(...allValid)) : 0;

    let cumSum = 0;
    let cumCnt = 0;
    aluno.evolucao = semList
      .map((sem, idx) => {
        const semGrad = dis.filter((d) => d.semestre === sem && !d.militar && d.notaEfetiva !== null);
        semGrad.forEach((d) => {
          cumSum += d.notaEfetiva;
          cumCnt += 1;
        });
        return {
          semestre: sem,
          ordem: idx + 1,
          mediaGradSemestre: avgArr(semGrad.map((d) => d.notaEfetiva)),
          mediaGradCumulativo: cumCnt > 0 ? r2(cumSum / cumCnt) : null,
          qtdDisciplinasSemestre: semGrad.length,
          qtdDisciplinasCumulativo: cumCnt,
          mediaTurmaGrad: null,
          mediaTurmaCumulativa: null,
          mediaCursoGrad: null,
          mediaCursoCumulativa: null,
        };
      })
      .filter((ev) => ev.qtdDisciplinasSemestre > 0 || ev.semestre === currentSem);
  });

  [...DATA.alunos].sort((a, b) => b.mediaGraduacao - a.mediaGraduacao).forEach((a, i) => {
    a.rankGraduacao = i + 1;
  });
  [...DATA.alunos].sort((a, b) => b.mediaGeral - a.mediaGeral).forEach((a, i) => {
    a.rankGeral = i + 1;
  });
  (DATA.metadata.cursos || []).forEach((c) => {
    DATA.alunos
      .filter((a) => a.curso === c)
      .sort((a, b) => b.mediaGraduacao - a.mediaGraduacao)
      .forEach((a, i) => {
        a.rankCurso = i + 1;
      });
  });

  computePartialPreviewMetrics(DATA);

  DATA.semestresBenchmark = semList.map((sem) => {
    const sVals = DATA.alunos
      .map((a) => a.evolucao.find((e) => e.semestre === sem)?.mediaGradSemestre)
      .filter((v) => v !== null && v !== undefined);
    const cVals = DATA.alunos
      .map((a) => a.evolucao.find((e) => e.semestre === sem)?.mediaGradCumulativo)
      .filter((v) => v !== null && v !== undefined);
    const mTurmaSem = avgArr(sVals);
    const mTurmaCum = avgArr(cVals);
    DATA.alunos.forEach((a) => {
      const ev = a.evolucao.find((e) => e.semestre === sem);
      if (ev) {
        ev.mediaTurmaGrad = mTurmaSem;
        ev.mediaTurmaCumulativa = mTurmaCum;
      }
    });
    return {
      semestre: sem,
      mediaGraduacaoTurma: mTurmaSem,
      mediaGraduacaoTurmaCumulativa: mTurmaCum,
      qtdAlunos: sVals.length,
      isParcial: isSemParcial(sem),
    };
  });

  DATA.cursosComparativo = (DATA.metadata.cursos || []).map((curso) => {
    const members = DATA.alunos.filter((a) => a.curso === curso);
    const obj = computeCourseStatsForDataset(DATA, curso, members, false, null, getDisplayName);
    semList.forEach((sem) => {
      members.forEach((a) => {
        const ev = a.evolucao.find((e) => e.semestre === sem);
        if (ev) {
          ev.mediaCursoGrad = obj.semestres[sem];
          ev.mediaCursoCumulativa = obj.semestresCumulativo[sem];
        }
      });
    });
    return obj;
  });

  const milVals = DATA.alunos.map((a) => a.mediaMilitar).filter((v) => v !== null && v !== undefined);
  DATA.metadata.totalAlunos = DATA.alunos.length;
  DATA.metadata.totalDisciplinas = DATA.disciplinas.length;
  DATA.metadata.semestreAtual = currentSem;
  DATA.metadata.mediaGraduacaoTurma = avgArr(DATA.alunos.map((a) => a.mediaGraduacao)) ?? 0;
  DATA.metadata.mediaGeralTurma = avgArr(DATA.alunos.map((a) => a.mediaGeral)) ?? 0;
  DATA.metadata.mediaMilitarTurma = avgArr(milVals);
  DATA.metadata.vinculos = {
    Ativa: DATA.alunos.filter((a) => a.vinculo === 'Ativa').length,
    Reserva: DATA.alunos.filter((a) => a.vinculo === 'Reserva').length,
    CG: DATA.alunos.filter((a) => a.vinculo === 'CG').length,
  };

  recomputeDerivedClientFields(DATA, currentSem);
  enrichLocalDisciplinasStats(DATA);
}

export function buildCleanPayloadForStorage(DATA, currentSem, activeTurma) {
  const clone = structuredClone(DATA);
  let hadPersonalDraft = false;

  // 1. Restaurar quaisquer rascunhos pessoais para o estado oficial antes de recalcular
  (clone.alunos || []).forEach((a) => {
    (a.disciplinas || []).forEach((d) => {
      if (d._hasPersonalDraft && d._official) {
        Object.assign(d, d._official);
        hadPersonalDraft = true;
      }
      delete d._hasPersonalDraft;
      delete d._official;
    });
  });

  // 2. Se havia rascunho pessoal sobreposto na memória, recomputar métricas oficiais limpas no clone
  if (hadPersonalDraft) {
    recalculateDatasetPure(clone, currentSem, { getDisplayName: (a) => `Aluno #${a.numero}` });
  }

  clone.metadata.semestreAtual = currentSem;
  clone.metadata.turma = activeTurma?.nome || clone.metadata.turma;
  clone.metadata.updatedAt = new Date().toISOString();

  const nameToAnon = new Map();
  (clone.alunos || []).forEach((a) => {
    const anon = `Aluno #${a.numero}`;
    if (a.nome) nameToAnon.set(a.nome, anon);
    if (a.nomeGuerra) nameToAnon.set(a.nomeGuerra, anon);
  });

  clone.cursosComparativo = (clone.cursosComparativo || []).map(({ melhorAlunoObj, ...c }) => {
    if (c.melhorAluno && nameToAnon.has(c.melhorAluno)) {
      c.melhorAluno = nameToAnon.get(c.melhorAluno);
    }
    return c;
  });

  clone.disciplinas = (clone.disciplinas || []).map(
    ({ cursos, cursoLabel, vfMediaNec, vfEmRisco, vfRiscoAlto, ...rest }) => rest
  );

  clone.alunos = (clone.alunos || []).map((raw) => {
    const {
      vfRiskSubjects,
      maxVf32,
      avgVf32,
      vfRiskCount,
      vfRiskLevel,
      _perfilPublico,
      _ativoNoPainel,
      mediaGradPrevia,
      mediaMilPrevia,
      mediaGeralPrevia,
      rankGradPrevia,
      rankGeralPrevia,
      rankCursoPrevia,
      deltaRankGrad,
      deltaRankGeral,
      deltaRankCurso,
      ...a
    } = raw;
    const anon = `Aluno #${a.numero}`;
    const cleanAluno = {
      ...a,
      nome: anon,
      disciplinas: (a.disciplinas || []).map(({ _manualNf, _official, _hasPersonalDraft, ...d }) => d),
    };
    if ('nomeGuerra' in cleanAluno) cleanAluno.nomeGuerra = anon;
    return cleanAluno;
  });

  delete clone._fromSpreadsheet;
  delete clone._fromEducaRaw;
  return clone;
}
