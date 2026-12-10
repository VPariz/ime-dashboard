import {
  ACADEMIC_TRACKS,
  COURSE_AFFINITY_TRACKS,
  UPPER_YEAR_CURRICULUM_PREVIEW,
} from '../config/constants.js';
import {
  buildSemesterOrder,
  classifyDisciplineTracks,
  escapeHtml,
  fmtNum,
  getPrerequisiteTracksForSubject,
  r2,
  refreshIcons,
  stripAccentsStr,
} from '../utils/format.js';
import { loadCrossTurmaDisciplinaStats } from './disciplinas.js';

let proxTabBound = false;
let showThirdYearExplorer = false;
let proxGroupMode = 'semestre'; // 'semestre' | 'trilha'

export function initProximosSemestresTab(ctx) {
  const sel = document.getElementById('proxCourseSelect');
  const aluno = ctx.getPersonalAlunoTarget();
  if (!proxTabBound && sel) {
    proxTabBound = true;
    if (aluno && aluno.curso && aluno.curso !== 'Ciclo Básico') {
      const optExists = [...sel.options].some((o) => o.value === aluno.curso);
      if (optExists) sel.value = aluno.curso;
    }
    sel.addEventListener('change', () => renderProximosSemestresTab(ctx));
  }
  if (!ctx.crossTurmaStatsState.loaded && !ctx.crossTurmaStatsState.loading) {
    loadCrossTurmaDisciplinaStats(ctx)
      .then(() => {
        if (ctx.state.currentTab === 'proximos') renderProximosSemestresTab(ctx);
      })
      .catch(() => {});
  }
  renderProximosSemestresTab(ctx);
}

export function renderProximosSemestresTab(ctx) {
  const areasGrid = document.getElementById('proxAreasGrid');
  const semContainer = document.getElementById('proxSemestersContainer');
  const affinityBanner = document.getElementById('proxAffinityBanner');
  const headingEl = document.getElementById('proxSubjectsHeading');
  const sel = document.getElementById('proxCourseSelect');
  if (!areasGrid || !semContainer) return;

  const selectedCourse = sel?.value || 'Computação';
  const aluno = ctx.getPersonalAlunoTarget();
  const myDiscs = (aluno?.disciplinas || []).filter(
    (d) => !d.militar && d.notaEfetiva !== null && d.notaEfetiva !== undefined
  );

  // 1. Radar por Área / Trilha
  const trackStats = new Map();
  ACADEMIC_TRACKS.forEach((tr) => trackStats.set(tr.id, { ...tr, items: [], avgNote: null, avgDelta: null }));

  myDiscs.forEach((d) => {
    const trs = classifyDisciplineTracks(d.grupoEquivalente || d.nome);
    trs.forEach((tid) => {
      const bucket = trackStats.get(tid);
      if (bucket) bucket.items.push(d);
    });
  });

  const populatedTracks = [];
  trackStats.forEach((st) => {
    if (st.items.length === 0) return;
    const notes = st.items.map((x) => Number(x.notaEfetiva)).filter((v) => !Number.isNaN(v));
    const deltas = st.items
      .map((x) => x.delta)
      .filter((v) => v !== null && v !== undefined && !Number.isNaN(v))
      .map(Number);
    st.avgNote = notes.length ? r2(notes.reduce((a, b) => a + b, 0) / notes.length) : null;
    st.avgDelta = deltas.length ? r2(deltas.reduce((a, b) => a + b, 0) / deltas.length) : null;
    populatedTracks.push(st);
  });

  const dotSpan = (colorCls) => `<span class="w-1.5 h-1.5 rounded-full ${colorCls} shrink-0"></span>`;

  if (!aluno || populatedTracks.length === 0) {
    areasGrid.innerHTML =
      '<div class="col-span-full p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400">Entre com sua conta (ou explore o Modo Demo) para visualizar seu radar por área com base nas suas notas.</div>';
  } else {
    populatedTracks.sort((a, b) => (b.avgDelta ?? -99) - (a.avgDelta ?? -99));
    areasGrid.innerHTML = populatedTracks
      .map((st) => {
        const dVal = st.avgDelta;
        const badge =
          dVal === null
            ? { dot: 'bg-slate-400', text: 'Sem ref.', cls: 'bg-slate-800 text-slate-300 border-slate-700' }
            : dVal >= 0.4
            ? { dot: 'bg-emerald-400', text: `Base forte (+${fmtNum(dVal)})`, cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' }
            : dVal >= -0.5
            ? { dot: 'bg-amber-400', text: `Na média (${dVal >= 0 ? '+' : ''}${fmtNum(dVal)})`, cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' }
            : { dot: 'bg-rose-400', text: `Reforçar (${fmtNum(dVal)})`, cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' };
        const recentTags = [...st.items]
          .sort((a, b) => (b.semestreOrdem || 0) - (a.semestreOrdem || 0))
          .slice(0, 4)
          .map(
            (x) =>
              `<span class="px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[10px] text-slate-300">${escapeHtml(x.nome)} <strong class="text-white">${fmtNum(x.notaEfetiva)}</strong></span>`
          )
          .join('');
        return `
          <div class="p-3.5 rounded-xl bg-slate-900/65 border border-slate-800 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="font-bold text-xs text-white flex items-center gap-1.5 truncate">
                <i data-lucide="${escapeHtml(st.icon)}" class="w-3.5 h-3.5 ${st.color} shrink-0"></i>
                <span class="truncate">${escapeHtml(st.label)}</span>
              </div>
              <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold font-mono-numbers shrink-0 ${badge.cls}">
                ${dotSpan(badge.dot)}
                <span>${escapeHtml(badge.text)}</span>
              </span>
            </div>
            <div class="flex items-center justify-between text-[11px] text-slate-400">
              <span>Sua média: <strong class="text-slate-100 font-mono-numbers">${fmtNum(st.avgNote)}</strong></span>
              <span>${st.items.length} matéria(s)</span>
            </div>
            <div class="flex flex-wrap gap-1 pt-1">${recentTags}</div>
          </div>
        `;
      })
      .join('');
  }

  // 2. Afinidade com Engenharia Selecionada
  if (affinityBanner) {
    const affTracks = COURSE_AFFINITY_TRACKS[selectedCourse] || ['calculo', 'fisica_ondas'];
    const affItems = myDiscs.filter((d) => {
      const trs = classifyDisciplineTracks(d.grupoEquivalente || d.nome);
      return trs.some((t) => affTracks.includes(t));
    });
    const affDeltas = affItems
      .map((x) => x.delta)
      .filter((v) => v !== null && v !== undefined && !Number.isNaN(v))
      .map(Number);
    if (aluno && affDeltas.length > 0) {
      const meanD = r2(affDeltas.reduce((a, b) => a + b, 0) / affDeltas.length);
      const tone =
        meanD >= 0.4
          ? { dot: 'bg-emerald-400', label: 'Alta afinidade com a base desta engenharia' }
          : meanD >= -0.4
          ? { dot: 'bg-amber-400', label: 'Afinidade equilibrada com a média da turma' }
          : { dot: 'bg-rose-400', label: 'Atenção: base histórica abaixo da média nesta engenharia' };
      const trNames = affTracks
        .map((id) => ACADEMIC_TRACKS.find((t) => t.id === id)?.label)
        .filter(Boolean)
        .join(', ');
      affinityBanner.innerHTML = `
        <div>
          <div class="font-extrabold text-white flex items-center gap-2">
            ${dotSpan(tone.dot)}
            <span>Afinidade com ${escapeHtml(selectedCourse)}: <span class="font-mono-numbers">${meanD >= 0 ? '+' : ''}${fmtNum(meanD)}</span> vs turma</span>
          </div>
          <div class="text-[11px] text-slate-300 mt-0.5">${escapeHtml(tone.label)} · Base: ${escapeHtml(trNames)} (${affDeltas.length} matérias).</div>
        </div>
      `;
      affinityBanner.classList.remove('hidden');
    } else {
      affinityBanner.classList.add('hidden');
    }
  }

  // 3. Grade dos Próximos Semestres
  const curOrd = buildSemesterOrder(ctx.currentSem);
  const allStats =
    ctx.crossTurmaStatsState.allRows && ctx.crossTurmaStatsState.allRows.length > 0
      ? ctx.crossTurmaStatsState.allRows
      : (ctx.DATA.disciplinas || []).map((d) => ({
          turma_id: ctx.activeTurma.id,
          turma_nome: ctx.activeTurma.nome,
          semestre: d.semestre,
          codigo: d.codigo,
          nome: d.nome,
          grupo_equivalente: d.grupoEquivalente || d.nome,
          curso_label: d.cursoLabel || (d.militar ? 'Militar' : 'Básico / Comum'),
          militar: d.militar,
          qtd_alunos: d.qtdAlunos || 0,
          media: d.media,
          taxaAprovacaoDireta: d.taxaAprovacaoDireta ?? null,
          correlacoes: Array.isArray(d.correlacoes) ? d.correlacoes : [],
        }));

  const courseMatchesRow = (row, courseName) => {
    if (row.militar) return false;
    const semOrd = buildSemesterOrder(row.semestre);
    const lbl = String(row.curso_label || row.cursoLabel || '').trim();
    if (semOrd <= 4) {
      return !lbl || lbl === 'Básico' || lbl === 'Básico / Comum' || lbl === 'Ciclo Básico' || lbl.includes(courseName);
    }
    if (!lbl) return false;
    if (lbl === 'Básico / Comum') return true;
    return lbl
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .includes(courseName.toLowerCase());
  };

  const futureRows = allStats.filter((r) => buildSemesterOrder(r.semestre) > curOrd && courseMatchesRow(r, selectedCourse));
  const hasThirdYearRows = allStats.some(
    (r) => buildSemesterOrder(r.semestre) >= 5 && buildSemesterOrder(r.semestre) <= 6 && courseMatchesRow(r, selectedCourse)
  );

  const bySem = new Map();
  const ingestRowIntoBySem = (r) => {
    if (!bySem.has(r.semestre)) bySem.set(r.semestre, new Map());
    const gKey = r.grupo_equivalente || r.grupoEquivalente || r.nome;
    const semMap = bySem.get(r.semestre);
    if (!semMap.has(gKey)) {
      semMap.set(gKey, {
        nome: r.nome,
        grupo: gKey,
        codigo: r.codigo,
        curso_label: r.curso_label || r.cursoLabel,
        wSum: 0,
        wCnt: 0,
        taxaSum: 0,
        taxaCnt: 0,
        corrsMap: new Map(),
        turmas: new Set(),
        isStaticPreview: Boolean(r.isStaticPreview),
      });
    }
    const entry = semMap.get(gKey);
    const w = Number(r.qtd_alunos || r.qtdAlunos) || 1;
    if (r.media !== null && r.media !== undefined) {
      entry.wSum += Number(r.media) * w;
      entry.wCnt += w;
    }
    const tx = r.taxaAprovacaoDireta ?? r.taxa_aprovacao_direta;
    if (tx !== null && tx !== undefined) {
      entry.taxaSum += Number(tx) * w;
      entry.taxaCnt += w;
    }
    if (Array.isArray(r.correlacoes)) {
      r.correlacoes.forEach((c) => {
        if (!c || !c.nome || c.r === undefined || c.r === null) return;
        const prev = entry.corrsMap.get(c.nome);
        if (!prev || Number(c.r) > prev.r) {
          entry.corrsMap.set(c.nome, { nome: String(c.nome), r: Number(c.r), n: Number(c.n) || 0 });
        }
      });
    }
    if (r.turma_nome) entry.turmas.add(r.turma_nome);
  };

  futureRows.forEach(ingestRowIntoBySem);

  const upperSpec = UPPER_YEAR_CURRICULUM_PREVIEW[selectedCourse] || {};
  ['4.1', '4.2', '5.1', '5.2'].forEach((sem) => {
    if (buildSemesterOrder(sem) > curOrd && !bySem.has(sem) && Array.isArray(upperSpec[sem])) {
      upperSpec[sem].forEach((subjName, idx) => {
        ingestRowIntoBySem({
          semestre: sem,
          codigo: `${sem.replace('.', '')}${String(idx + 1).padStart(2, '0')}`,
          nome: subjName,
          grupo_equivalente: subjName,
          curso_label: selectedCourse,
          militar: false,
          media: null,
          isStaticPreview: true,
        });
      });
    }
  });

  if (curOrd >= 5 && showThirdYearExplorer) {
    allStats
      .filter((r) => buildSemesterOrder(r.semestre) >= 5 && buildSemesterOrder(r.semestre) <= 6 && courseMatchesRow(r, selectedCourse))
      .forEach(ingestRowIntoBySem);
  }

  if (headingEl) {
    headingEl.textContent =
      curOrd >= 5 ? `Próximos Semestres (4º/5º Ano) · ${selectedCourse}` : `Próximos Semestres · ${selectedCourse}`;
  }

  if (bySem.size === 0) {
    semContainer.innerHTML = `<div class="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400">Ainda não há disciplinas futuras cadastradas para <strong>${escapeHtml(selectedCourse)}</strong>.</div>`;
    refreshIcons();
    return;
  }

  const toggleThirdBtnHtml =
    curOrd >= 5 && hasThirdYearRows
      ? `<div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-200">
          <span>Os semestres <strong>4.1–5.2</strong> exibem a grade curricular oficial do IME para <strong>${escapeHtml(selectedCourse)}</strong> (agrupável por semestre ou por área/similaridade).</span>
          <button type="button" id="btnToggleThirdYearExplorer" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] transition shrink-0">
            ${showThirdYearExplorer ? 'Ocultar Grade do 3º Ano' : 'Ver Grade Real do 3º Ano (3.1–3.2)'}
          </button>
        </div>`
      : '';

  const groupToggleHtml = `
    <div class="flex flex-wrap items-center justify-between gap-2 pb-1">
      <div class="text-[11px] text-slate-400">Agrupamento da grade:</div>
      <div class="inline-flex items-center p-0.5 rounded-lg bg-slate-950/90 border border-slate-800 text-[11px] font-bold">
        <button type="button" data-prox-group="semestre" class="px-2.5 py-1 rounded-md transition ${proxGroupMode === 'semestre' ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-slate-200'}">Por Semestre</button>
        <button type="button" data-prox-group="trilha" class="px-2.5 py-1 rounded-md transition ${proxGroupMode === 'trilha' ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-slate-200'}">Por Área / Similaridade</button>
      </div>
    </div>
  `;

  const renderSubjectCard = (it, sem, { showSemPill = false } = {}) => {
    const histAvg = it.wCnt > 0 ? r2(it.wSum / it.wCnt) : null;
    const taxaAprov = it.taxaCnt > 0 ? Math.round(it.taxaSum / it.taxaCnt) : null;
    const empCorrs = [...it.corrsMap.values()].sort((a, b) => b.r - a.r);

    const matchedMap = new Map();
    empCorrs.forEach((c) => {
      const normTarget = stripAccentsStr(c.nome).toUpperCase();
      const found = myDiscs
        .filter((d) => stripAccentsStr(d.grupoEquivalente || d.nome).toUpperCase() === normTarget)
        .sort((a, b) => (b.semestreOrdem || 0) - (a.semestreOrdem || 0))[0];
      if (found) matchedMap.set(`${found.semestre}||${found.codigo}`, { disc: found, empR: c.r });
    });

    if (matchedMap.size < 2) {
      const prereqTrackIds = getPrerequisiteTracksForSubject(it.grupo || it.nome);
      myDiscs
        .filter((d) => classifyDisciplineTracks(d.grupoEquivalente || d.nome).some((t) => prereqTrackIds.includes(t)))
        .sort((a, b) => (b.semestreOrdem || 0) - (a.semestreOrdem || 0))
        .forEach((d) => {
          if (matchedMap.size >= 3) return;
          const dk = `${d.semestre}||${d.codigo}`;
          if (!matchedMap.has(dk)) matchedMap.set(dk, { disc: d, empR: null });
        });
    }

    const myBaseEntries = [...matchedMap.values()].slice(0, 3);
    const baseDeltas = myBaseEntries
      .map((x) => x.disc.delta)
      .filter((v) => v !== null && v !== undefined && !Number.isNaN(v))
      .map(Number);
    const baseMeanD = baseDeltas.length ? r2(baseDeltas.reduce((a, b) => a + b, 0) / baseDeltas.length) : null;
    const maxEmpR = myBaseEntries.reduce((mx, x) => Math.max(mx, x.empR ?? 0), 0);
    const hasEmpiricalData = empCorrs.length > 0;

    let prepBadge = '';
    if (baseMeanD !== null) {
      if (baseMeanD >= 0.4) {
        prepBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">${dotSpan('bg-emerald-400')}Base forte (+${fmtNum(baseMeanD)})</span>`;
      } else if (baseMeanD >= -0.5) {
        prepBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">${dotSpan('bg-amber-400')}Na média (${baseMeanD >= 0 ? '+' : ''}${fmtNum(baseMeanD)})</span>`;
      } else if (!hasEmpiricalData || maxEmpR >= 0.4) {
        prepBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-bold">${dotSpan('bg-rose-400')}Reforçar (${fmtNum(baseMeanD)})</span>`;
      } else {
        prepBadge = `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-bold">${dotSpan('bg-slate-400')}Corr. fraca (${fmtNum(baseMeanD)})</span>`;
      }
    }

    const baseChipsHtml =
      myBaseEntries.length > 0
        ? myBaseEntries
            .map(({ disc: b, empR }) => {
              const bd = b.delta !== null && b.delta !== undefined ? ` (${b.delta >= 0 ? '+' : ''}${fmtNum(b.delta)})` : '';
              const rTag = empR !== null ? ` <span class="text-cyan-400 font-bold">r=${empR.toFixed(2)}</span>` : '';
              return `<span class="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-300">${escapeHtml(b.nome)}: <strong class="text-white">${fmtNum(b.notaEfetiva)}</strong><span class="text-slate-400">${bd}</span>${rTag}</span>`;
            })
            .join('')
        : '<span class="text-[10.5px] text-slate-500">Sem matérias-base diretas cursadas ainda.</span>';

    const avgCls =
      histAvg === null
        ? 'text-slate-400'
        : histAvg >= 7.5
        ? 'text-emerald-300'
        : histAvg >= 6.0
        ? 'text-blue-300'
        : 'text-amber-300';
    const taxaChipHtml =
      taxaAprov !== null
        ? `<span class="px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700 text-[10px] font-bold font-mono-numbers ${taxaAprov >= 80 ? 'text-emerald-300' : taxaAprov >= 60 ? 'text-amber-300' : 'text-rose-300'}">${taxaAprov}% direto</span>`
        : '';
    const semPillHtml = showSemPill
      ? `<span class="px-2 py-0.5 rounded-md bg-teal-500/15 border border-teal-500/30 text-[10px] font-bold font-mono-numbers text-teal-300">Sem ${escapeHtml(sem)}</span>`
      : '';
    const statPillHtml = it.isStaticPreview
      ? `${semPillHtml}<span class="px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700 text-[10px] font-bold text-slate-300">Grade IME</span>`
      : `${semPillHtml}<span class="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10.5px] font-bold font-mono-numbers ${avgCls}">Méd ${histAvg !== null ? fmtNum(histAvg) : '-'}</span>${taxaChipHtml}`;

    const subjTrackIds = classifyDisciplineTracks(it.grupo || it.nome);
    const trackPillsHtml = subjTrackIds
      .slice(0, 2)
      .map((tid) => ACADEMIC_TRACKS.find((t) => t.id === tid))
      .filter(Boolean)
      .map(
        (tr) =>
          `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[9.5px] font-semibold text-slate-300"><i data-lucide="${escapeHtml(tr.icon)}" class="w-2.5 h-2.5 ${tr.color}"></i>${escapeHtml(tr.label)}</span>`
      )
      .join('');

    return `
      <div class="p-3.5 rounded-xl bg-slate-900/65 border border-slate-800 space-y-2">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-extrabold text-white">${escapeHtml(it.nome)}</div>
            <div class="text-[10px] text-slate-400 font-mono-numbers">${it.isStaticPreview ? escapeHtml(selectedCourse) : `${escapeHtml(it.codigo)}${it.turmas.size ? ` · Ref.: ${escapeHtml([...it.turmas].join(', '))}` : ''}`}</div>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            ${statPillHtml}
            ${prepBadge}
          </div>
        </div>
        ${trackPillsHtml ? `<div class="flex flex-wrap gap-1">${trackPillsHtml}</div>` : ''}
        <div class="space-y-1 pt-1 border-t border-slate-800/70">
          <div class="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Base no seu histórico:</div>
          <div class="flex flex-wrap gap-1">${baseChipsHtml}</div>
        </div>
      </div>
    `;
  };

  const semsSorted = [...bySem.keys()].sort((a, b) => buildSemesterOrder(a) - buildSemesterOrder(b));
  let sectionsHtml = '';

  if (proxGroupMode === 'trilha') {
    const byTrack = new Map();
    semsSorted.forEach((sem) => {
      [...bySem.get(sem).values()].forEach((it) => {
        const tids = classifyDisciplineTracks(it.grupo || it.nome);
        const primaryId = tids[0] || 'outras';
        if (!byTrack.has(primaryId)) byTrack.set(primaryId, []);
        byTrack.get(primaryId).push({ it, sem });
      });
    });

    const orderedTracks = [
      ...ACADEMIC_TRACKS.filter((t) => byTrack.has(t.id)),
      ...(byTrack.has('outras')
        ? [{ id: 'outras', label: 'Outras / Específicas da Engenharia', icon: 'layers', color: 'text-slate-300' }]
        : []),
    ];

    sectionsHtml = orderedTracks
      .map((tr) => {
        const entries = byTrack.get(tr.id).sort((a, b) => buildSemesterOrder(a.sem) - buildSemesterOrder(b.sem) || a.it.nome.localeCompare(b.it.nome, 'pt-BR'));
        const cardsHtml = entries.map(({ it, sem }) => renderSubjectCard(it, sem, { showSemPill: true })).join('');
        return `
          <div class="space-y-2.5">
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-extrabold text-white">
                <i data-lucide="${escapeHtml(tr.icon)}" class="w-3.5 h-3.5 ${tr.color}"></i>
                <span>${escapeHtml(tr.label)}</span>
              </span>
              <span class="text-xs text-slate-400">${entries.length} disciplina(s)</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">${cardsHtml}</div>
          </div>
        `;
      })
      .join('');
  } else {
    sectionsHtml = semsSorted
      .map((sem) => {
        const items = [...bySem.get(sem).values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        const isSemStaticOnly = items.every((it) => it.isStaticPreview);
        const cardsHtml = items.map((it) => renderSubjectCard(it, sem)).join('');

        return `
          <div class="space-y-2.5">
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-1 rounded-lg bg-teal-500/15 border border-teal-500/30 text-teal-300 text-xs font-extrabold font-mono-numbers">Semestre ${escapeHtml(sem)}</span>
              <span class="text-xs text-slate-400">${items.length} disciplina(s)${isSemStaticOnly ? ' · grade oficial IME' : ''}</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">${cardsHtml}</div>
          </div>
        `;
      })
      .join('');
  }

  semContainer.innerHTML = toggleThirdBtnHtml + groupToggleHtml + sectionsHtml;

  document.getElementById('btnToggleThirdYearExplorer')?.addEventListener('click', () => {
    showThirdYearExplorer = !showThirdYearExplorer;
    renderProximosSemestresTab(ctx);
  });
  semContainer.querySelectorAll('button[data-prox-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-prox-group');
      if (next && next !== proxGroupMode) {
        proxGroupMode = next;
        renderProximosSemestresTab(ctx);
      }
    });
  });
  refreshIcons();
}
