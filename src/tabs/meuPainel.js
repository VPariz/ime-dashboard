import { COURSE_CLASS_MAP } from '../config/constants.js';
import {
  buildSemesterOrder,
  escapeHtml,
  fmtNum,
  getAllowedSubturmasForSemester,
  getMaxCareerPrefsCount,
  normalizeVeItems,
  r2,
  refreshIcons,
} from '../utils/format.js';
import { renderAvatarInnerHtml, uploadStudentAvatar } from '../services/avatars.js';
import {
  applyPersonalGradesOverlay,
  computePersonalDisciplineSummary,
  updateMpPersonalCurSemKpi,
} from '../domain/personalOverlay.js';
import { loadCrossTurmaDisciplinaStats } from './disciplinas.js';
import {
  getEstagioCursoStore,
  getEstagioRankedAlunos,
  loadCareerFromSupabase,
  saveEstagioData,
} from './career.js';

function getMpGradesStorageKey(ctx, alunoNum) {
  return `ime_personal_grades_${ctx.activeTurma.id}_${ctx.currentSem}_${alunoNum}_v1`;
}

function getMpSubturmaStorageKey(ctx, alunoNum) {
  return `ime_personal_subturma_${ctx.activeTurma.id}_${ctx.currentSem}_${alunoNum}_v1`;
}

function getMpCalendarStorageKey(ctx, grupo) {
  return `ime_calendar_${ctx.activeTurma.id}_${ctx.currentSem}_${grupo}_v1`;
}

function getAcademicGroupForAluno(ctx, aluno) {
  const allowed = getAllowedSubturmasForSemester(ctx.currentSem);
  if (allowed) return ctx.mpState.subturma || allowed[0];
  return aluno?.curso || 'Geral';
}

function setMpGradesStatus(msg, tone = 'info') {
  const el = document.getElementById('mpGradesStatus');
  if (!el) return;
  el.textContent = msg;
  el.className =
    tone === 'ok'
      ? 'text-xs text-emerald-400 font-bold'
      : tone === 'err'
      ? 'text-xs text-rose-400 font-bold'
      : tone === 'warn'
      ? 'text-xs text-amber-300 font-semibold'
      : 'text-xs text-slate-400 font-medium';
}

export async function loadMeuPainelCalendar(ctx, aluno) {
  const { sessionMeta, activeTurma, currentSem, mpState } = ctx;
  const grupo = getAcademicGroupForAluno(ctx, aluno);

  if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
    try {
      const { data: rows, error } = await sessionMeta.sb
        .from('calendar_events')
        .select('*')
        .eq('turma_id', activeTurma.id)
        .eq('semestre', currentSem)
        .eq('grupo_academico', grupo)
        .order('event_date', { ascending: true });
      if (!error && Array.isArray(rows)) {
        mpState.calendarEvents = rows;
      }
    } catch {}
    return;
  }

  try {
    const key = getMpCalendarStorageKey(ctx, grupo);
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        mpState.calendarEvents = parsed;
        return;
      }
    }
    const today = new Date();
    const plusDays = (n) => new Date(today.getTime() + n * 86400000).toISOString().slice(0, 10);
    const curDiscs = (aluno?.disciplinas || []).filter((d) => d.semestre === currentSem && !d.militar);
    const disc1 = curDiscs[0]?.disciplina || 'Cálculo III';
    const disc2 = curDiscs[1]?.disciplina || 'Física II';
    const seed = [
      {
        id: `demo_ev_1_${grupo}`,
        turma_id: activeTurma.id,
        semestre: currentSem,
        grupo_academico: grupo,
        titulo: `Prova VE1 de ${disc1}`,
        tipo: 'VE',
        disciplina_nome: disc1,
        event_date: plusDays(5),
        anotacao: 'Revisar capítulos 3 e 4 e resolver provas anteriores.',
        is_private: false,
        owner_aluno_numero: aluno?.numero || null,
        created_by: 'demo-user',
      },
      {
        id: `demo_ev_2_${grupo}`,
        turma_id: activeTurma.id,
        semestre: currentSem,
        grupo_academico: grupo,
        titulo: `Lista de exercícios — ${disc2}`,
        tipo: 'Lista',
        disciplina_nome: disc2,
        event_date: plusDays(9),
        anotacao: 'Questões 2, 5, 8 e 11 antes da monitoria.',
        is_private: true,
        owner_aluno_numero: aluno?.numero || null,
        created_by: 'demo-user',
      },
    ];
    mpState.calendarEvents = seed;
    localStorage.setItem(key, JSON.stringify(seed));
  } catch {
    mpState.calendarEvents = [];
  }
}

function subscribeCalendarRealtime(ctx, aluno) {
  const { sessionMeta, activeTurma, currentSem, mpState } = ctx;
  if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb) return;
  if (mpState.calendarChannel) {
    try {
      sessionMeta.sb.removeChannel(mpState.calendarChannel);
    } catch {}
    mpState.calendarChannel = null;
  }
  mpState.calendarChannel = sessionMeta.sb
    .channel(`calendar_live_${activeTurma.id}_${currentSem}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'calendar_events',
        filter: `turma_id=eq.${activeTurma.id}`,
      },
      async () => {
        await loadMeuPainelCalendar(ctx, aluno);
        renderMeuPainelCalendar(ctx, aluno);
      }
    )
    .subscribe();
}

export async function loadMeuPainelData(ctx, aluno) {
  if (!aluno) return;
  const { sessionMeta, activeTurma, currentSem, mpState, crossTurmaStatsState, state } = ctx;
  const curDiscs = (aluno.disciplinas || []).filter((d) => d.semestre === currentSem);

  // 1. Subturma (1.1-2.2)
  const allowedSubturmas = getAllowedSubturmasForSemester(currentSem);
  mpState.subturma = null;
  if (allowedSubturmas) {
    if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
      try {
        const { data } = await sessionMeta.sb
          .from('student_subturmas')
          .select('subturma')
          .eq('turma_id', activeTurma.id)
          .eq('semestre', currentSem)
          .eq('aluno_numero', aluno.numero)
          .maybeSingle();
        if (data?.subturma && allowedSubturmas.includes(data.subturma)) {
          mpState.subturma = data.subturma;
        }
      } catch {}
    } else {
      try {
        const saved = localStorage.getItem(getMpSubturmaStorageKey(ctx, aluno.numero));
        if (saved && allowedSubturmas.includes(saved)) mpState.subturma = saved;
      } catch {}
    }
  }

  // 2. Notas pessoais do semestre atual (notas oficiais do JSON têm prioridade absoluta e ficam travadas)
  const officialByCod = new Map(curDiscs.map((d) => [d.codigo, d._official || d]));
  const nextGrades = {};
  curDiscs.forEach((d) => {
    const off = d._official || d;
    const offVe = off.mve ?? off.ve;
    nextGrades[d.codigo] = {
      ve_items: normalizeVeItems(null, offVe),
      vc: off.vc !== null && off.vc !== undefined ? Number(off.vc) : null,
      vf: off.vf !== null && off.vf !== undefined ? Number(off.vf) : null,
      erp: off.erp !== null && off.erp !== undefined ? Number(off.erp) : null,
      ero: off.ero !== null && off.ero !== undefined ? Number(off.ero) : null,
    };
  });

  const mergeDraftIntoOfficial = (cod, rec) => {
    const off = officialByCod.get(cod);
    const hasOffVe = off && (off.mve ?? off.ve) !== null && (off.mve ?? off.ve) !== undefined;
    const hasOffVc = off && off.vc !== null && off.vc !== undefined;
    const hasOffVf = off && off.vf !== null && off.vf !== undefined;
    const hasOffErp = off && off.erp !== null && off.erp !== undefined;
    const hasOffEro = off && off.ero !== null && off.ero !== undefined;
    const prev = nextGrades[cod] || { ve_items: normalizeVeItems(null, null), vc: null, vf: null, erp: null, ero: null };
    nextGrades[cod] = {
      ve_items: hasOffVe ? prev.ve_items : normalizeVeItems(rec?.ve_items, null),
      vc: hasOffVc ? prev.vc : rec?.vc !== null && rec?.vc !== undefined && rec?.vc !== '' ? Number(rec.vc) : null,
      vf: hasOffVf ? prev.vf : rec?.vf !== null && rec?.vf !== undefined && rec?.vf !== '' ? Number(rec.vf) : null,
      erp: hasOffErp ? prev.erp : rec?.erp !== null && rec?.erp !== undefined && rec?.erp !== '' ? Number(rec.erp) : null,
      ero: hasOffEro ? prev.ero : rec?.ero !== null && rec?.ero !== undefined && rec?.ero !== '' ? Number(rec.ero) : null,
    };
  };

  if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
    try {
      let { data: rows, error } = await sessionMeta.sb
        .from('student_current_grades')
        .select('codigo, ve_items, vc, vf, erp, ero')
        .eq('turma_id', activeTurma.id)
        .eq('semestre', currentSem)
        .eq('aluno_numero', aluno.numero);
      if (error && /erp|ero/i.test(error.message || '')) {
        const retry = await sessionMeta.sb
          .from('student_current_grades')
          .select('codigo, ve_items, vc, vf')
          .eq('turma_id', activeTurma.id)
          .eq('semestre', currentSem)
          .eq('aluno_numero', aluno.numero);
        rows = retry.data;
      }
      (rows || []).forEach((r) => mergeDraftIntoOfficial(r.codigo, r));
    } catch {}
  } else {
    try {
      const raw = localStorage.getItem(getMpGradesStorageKey(ctx, aluno.numero));
      if (raw) {
        const parsed = JSON.parse(raw);
        Object.entries(parsed || {}).forEach(([cod, rec]) => mergeDraftIntoOfficial(cod, rec));
      }
    } catch {}
  }

  mpState.grades = nextGrades;
  mpState.dirtyGrades = false;
  applyPersonalGradesOverlay(ctx, aluno, mpState.grades);

  if (!crossTurmaStatsState.loaded && !crossTurmaStatsState.loading) {
    loadCrossTurmaDisciplinaStats(ctx)
      .then(() => {
        if (state.currentTab === 'meu-painel' && ctx.getEffectiveAlunoNumero() === Number(aluno.numero)) {
          renderMeuPainelGrades(ctx, aluno);
        }
      })
      .catch(() => {});
  }

  await loadMeuPainelCalendar(ctx, aluno);
  subscribeCalendarRealtime(ctx, aluno);
}

async function saveStudentSubturma(ctx, aluno, chosen) {
  const { sessionMeta, activeTurma, currentSem, mpState } = ctx;
  mpState.subturma = chosen;
  mpState.changingSubturma = false;

  if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
    try {
      const { error } = await sessionMeta.sb.from('student_subturmas').upsert(
        {
          turma_id: activeTurma.id,
          semestre: currentSem,
          aluno_numero: aluno.numero,
          subturma: chosen,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'turma_id,semestre,aluno_numero' }
      );
      if (error) throw new Error(error.message);
    } catch (err) {
      alert(`Erro ao salvar subturma: ${err.message}`);
    }
  } else {
    try {
      localStorage.setItem(getMpSubturmaStorageKey(ctx, aluno.numero), chosen);
    } catch {}
  }
  await loadMeuPainelCalendar(ctx, aluno);
  renderMeuPainelTab(ctx);
}

async function saveMeuPainelGrades(ctx, aluno) {
  if (!aluno) return;
  const { sessionMeta, activeTurma, currentSem, mpState } = ctx;
  const curDiscs = (aluno.disciplinas || []).filter((d) => d.semestre === currentSem);
  const btn = document.getElementById('btnMpSaveGrades');
  if (btn) btn.disabled = true;
  setMpGradesStatus('Salvando...', 'info');

  try {
    if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
      const rows = curDiscs.map((d) => {
        const rec = mpState.grades[d.codigo] || {};
        return {
          turma_id: activeTurma.id,
          semestre: currentSem,
          aluno_numero: aluno.numero,
          codigo: d.codigo,
          ve_items: normalizeVeItems(rec.ve_items, null),
          vc: rec.vc !== null && rec.vc !== undefined && rec.vc !== '' ? Number(rec.vc) : null,
          vf: rec.vf !== null && rec.vf !== undefined && rec.vf !== '' ? Number(rec.vf) : null,
          erp: rec.erp !== null && rec.erp !== undefined && rec.erp !== '' ? Number(rec.erp) : null,
          ero: rec.ero !== null && rec.ero !== undefined && rec.ero !== '' ? Number(rec.ero) : null,
          updated_at: new Date().toISOString(),
        };
      });
      if (rows.length > 0) {
        let { error } = await sessionMeta.sb
          .from('student_current_grades')
          .upsert(rows, { onConflict: 'turma_id,semestre,aluno_numero,codigo' });
        if (error && /erp|ero/i.test(error.message || '')) {
          const fallbackRows = rows.map(({ erp, ero, ...rest }) => rest);
          const retry = await sessionMeta.sb
            .from('student_current_grades')
            .upsert(fallbackRows, { onConflict: 'turma_id,semestre,aluno_numero,codigo' });
          error = retry.error;
        }
        if (error) throw new Error(error.message);
      }
    } else {
      localStorage.setItem(getMpGradesStorageKey(ctx, aluno.numero), JSON.stringify(mpState.grades));
    }
    mpState.dirtyGrades = false;
    applyPersonalGradesOverlay(ctx, aluno, mpState.grades, { forceRecalc: true });
    updateMpPersonalCurSemKpi(ctx, aluno);
    const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    setMpGradesStatus(`Salvo às ${now} · médias e classificação atualizadas`, 'ok');
  } catch (err) {
    setMpGradesStatus(`Erro ao salvar: ${err.message}`, 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
}

export function renderMeuPainelGrades(ctx, aluno) {
  const { DATA, currentSem, activeTurma, mpState, crossTurmaStatsState } = ctx;
  const container = document.getElementById('mpGradesContainer');
  const semSpan = document.getElementById('mpGradesSemSpan');
  if (semSpan) semSpan.textContent = currentSem;
  if (!container) return;

  const curDiscs = (aluno?.disciplinas || [])
    .filter((d) => d.semestre === currentSem)
    .sort((a, b) => Number(Boolean(a.militar)) - Number(Boolean(b.militar)) || a.nome.localeCompare(b.nome, 'pt-BR'));

  if (!curDiscs.length) {
    container.innerHTML = `
      <div class="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400">
        Nenhuma disciplina cadastrada para o semestre <strong>${escapeHtml(
          currentSem
        )}</strong> ainda. Assim que a coordenação publicar a grade, seus campos de VE, VC e VF aparecerão aqui.
      </div>`;
    return;
  }

  const getDiscBenchmarks = (d) => {
    const catEntry = (DATA.disciplinas || []).find((x) => x.codigo === d.codigo && x.semestre === currentSem);
    const turmaAvg =
      d.mediaTurma !== null && d.mediaTurma !== undefined
        ? Number(d.mediaTurma)
        : catEntry && catEntry.media !== null && catEntry.media !== undefined
        ? Number(catEntry.media)
        : null;

    let prevAvg = null;
    const histRows = (crossTurmaStatsState.allRows || []).filter(
      (r) =>
        r.turma_id !== activeTurma.id &&
        r.media !== null &&
        r.media !== undefined &&
        (r.codigo === d.codigo || (d.grupoEquivalente && r.grupo_equivalente === d.grupoEquivalente))
    );
    if (histRows.length > 0) {
      let wSum = 0;
      let wCnt = 0;
      histRows.forEach((r) => {
        const w = Number(r.qtd_alunos) || 1;
        wSum += Number(r.media) * w;
        wCnt += w;
      });
      if (wCnt > 0) prevAvg = r2(wSum / wCnt);
    }
    return { turmaAvg, prevAvg };
  };

  const buildComparisonBadgesHtml = (d, noteVal) => {
    const { turmaAvg, prevAvg } = getDiscBenchmarks(d);
    const chips = [];
    if (turmaAvg !== null) {
      if (noteVal !== null && noteVal !== undefined) {
        const delta = r2(noteVal - turmaAvg);
        const sign = delta > 0 ? '+' : '';
        const cls =
          delta > 0.05
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            : delta < -0.05
            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
            : 'bg-slate-800 text-slate-300 border-slate-700';
        chips.push(
          `<span class="px-2 py-0.5 rounded-md border ${cls}" title="Sua nota vs média atual da turma (${fmtNum(
            turmaAvg
          )})">vs Turma: ${sign}${fmtNum(delta)} (${fmtNum(turmaAvg)})</span>`
        );
      } else {
        chips.push(
          `<span class="px-2 py-0.5 rounded-md border bg-slate-800/70 text-slate-400 border-slate-700">Turma: ${fmtNum(
            turmaAvg
          )}</span>`
        );
      }
    }
    if (prevAvg !== null) {
      if (noteVal !== null && noteVal !== undefined) {
        const deltaP = r2(noteVal - prevAvg);
        const signP = deltaP > 0 ? '+' : '';
        const clsP =
          deltaP > 0.05
            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
            : deltaP < -0.05
            ? 'bg-rose-500/10 text-rose-300 border-rose-500/25'
            : 'bg-slate-800 text-slate-300 border-slate-700';
        chips.push(
          `<span class="px-2 py-0.5 rounded-md border ${clsP}" title="Sua nota vs média histórica de turmas anteriores (${fmtNum(
            prevAvg
          )})">vs Anteriores: ${signP}${fmtNum(deltaP)} (${fmtNum(prevAvg)})</span>`
        );
      } else {
        chips.push(
          `<span class="px-2 py-0.5 rounded-md border bg-slate-800/70 text-slate-400 border-slate-700">Anteriores: ${fmtNum(
            prevAvg
          )}</span>`
        );
      }
    }
    return chips.join('');
  };

  const formatMpVfBadge = (summary) => {
    const st = summary.vfInfo?.status;
    if (st === 'aprovado') {
      return { text: `Aprovado (${fmtNum(summary.parcialOrNf)})`, cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    }
    if (st === 'aprovado_exame') {
      return { text: `Aprovado c/ Exame (${fmtNum(summary.parcialOrNf)})`, cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    }
    if (st === 'exame') {
      return { text: 'Exame (precisa 7,0 na ERP)', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
    }
    if (st === 'exame_oral') {
      return { text: `Oral (precisa ${fmtNum(summary.vfInfo.eroMin)} na ERO)`, cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
    }
    if (st === 'reprovado') {
      return { text: `Reprovado (${fmtNum(summary.parcialOrNf)})`, cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
    }
    if (st === 'pratica') {
      return { text: 'Prática (sem VF)', cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' };
    }
    if (st === 'tfm_pendente') {
      return { text: 'TFM / Nota única', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    }
    if (summary.vfInfo?.vfMin !== null && summary.vfInfo?.vfMin !== undefined) {
      const min = summary.vfInfo.vfMin;
      const cls =
        min > 6
          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
          : min > 5
          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
          : 'bg-blue-500/15 text-blue-300 border-blue-500/30';
      return { text: `Precisa ${fmtNum(min)} na VF`, cls };
    }
    return { text: 'Informe VE e VC', cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' };
  };

  const lockIconHtml = '<i data-lucide="lock" class="w-3 h-3 text-emerald-400/80 inline-block"></i>';

  container.innerHTML = curDiscs
    .map((d) => {
      const rec = mpState.grades[d.codigo] || {
        ve_items: normalizeVeItems(null, d.mve ?? d.ve),
        vc: d.vc ?? null,
        vf: d.vf ?? null,
        erp: d.erp ?? null,
        ero: d.ero ?? null,
      };
      mpState.grades[d.codigo] = rec;
      const summary = computePersonalDisciplineSummary(d, rec);
      const codSafe = escapeHtml(d.codigo);

      const off = d._official || d;
      const isVeOfficial = (off.mve ?? off.ve) !== null && (off.mve ?? off.ve) !== undefined;
      const isVcOfficial = off.vc !== null && off.vc !== undefined;
      const isVfOfficial = off.vf !== null && off.vf !== undefined;
      const isErpOfficial = off.erp !== null && off.erp !== undefined;
      const isEroOfficial = off.ero !== null && off.ero !== undefined;

      const veRowsHtml = summary.veItems
        .map(
          (it, idx) => `
        <div class="flex items-center gap-1.5 bg-slate-950/80 border ${
          isVeOfficial ? 'border-slate-800/60 opacity-85' : 'border-slate-800'
        } rounded-xl px-2 py-1.5">
          <span class="text-[10px] font-bold text-slate-400 shrink-0">VE${idx + 1}</span>
          <input type="number" min="0" max="10" step="0.1" data-mp-cod="${codSafe}" data-mp-ve-idx="${idx}" data-mp-field="nota"
            value="${it.nota !== null && it.nota !== undefined ? it.nota : ''}" placeholder="Nota"
            ${isVeOfficial ? 'disabled readonly title="Nota oficial publicada"' : ''}
            class="mp-grade-inp w-14 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-xs font-mono-numbers text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
              isVeOfficial ? 'cursor-not-allowed text-slate-300' : ''
            }">
          <span class="text-[10px] text-slate-500">×</span>
          <input type="number" min="0.1" max="10" step="0.5" data-mp-cod="${codSafe}" data-mp-ve-idx="${idx}" data-mp-field="peso"
            value="${it.peso ?? 1}" title="${isVeOfficial ? 'Nota oficial publicada' : `Peso da VE${idx + 1}`}"
            ${isVeOfficial ? 'disabled readonly' : ''}
            class="mp-grade-inp w-12 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-xs font-mono-numbers text-cyan-300 focus:outline-none focus:ring-1 focus:ring-cyan-500 ${
              isVeOfficial ? 'cursor-not-allowed opacity-75' : ''
            }">
          ${
            !isVeOfficial && summary.veItems.length > 2
              ? `<button type="button" data-mp-rm-ve="${codSafe}" data-mp-ve-idx="${idx}" class="text-slate-500 hover:text-rose-400 text-xs font-bold px-1" title="Remover VE${
                  idx + 1
                }">×</button>`
              : ''
          }
        </div>
      `
        )
        .join('');

      const vfBadge = formatMpVfBadge(summary);
      const compBadgesHtml = buildComparisonBadgesHtml(d, summary.parcialOrNf);

      const isTfmCard = Boolean(
        (d.militar && /treinamento\s+f[ií]sico|\btfm\b/i.test(d.nome || d.disciplina || '')) ||
          ((d.mve ?? d.ve) === null && d.vc === null && d.vf === null && d.nf !== null && d.nf !== undefined)
      );

      if (isTfmCard) {
        return `
          <div class="p-3.5 sm:p-4 rounded-xl bg-slate-900/65 border border-slate-800 space-y-2.5" data-mp-disc-card="${codSafe}">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-bold text-slate-100 truncate">${escapeHtml(d.disciplina)}</div>
                <div class="text-[10.5px] text-slate-400 font-mono-numbers">${codSafe}${
          d.militar ? ' · <span class="text-emerald-400 font-bold">Militar (Nota Única)</span>' : ' · Nota Única'
        }</div>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span class="px-2 py-0.5 rounded-lg bg-slate-800 text-white font-mono-numbers" data-mp-parcial="${codSafe}">NF: ${
          summary.parcialOrNf !== null ? fmtNum(summary.parcialOrNf) : '-'
        }</span>
                <span class="px-2 py-0.5 rounded-lg border ${vfBadge.cls}" data-mp-vf-badge="${codSafe}">${escapeHtml(
          vfBadge.text
        )}</span>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold font-mono-numbers" data-mp-comp="${codSafe}">
              ${compBadgesHtml}
            </div>
          </div>
        `;
      }

      return `
        <div class="p-3.5 sm:p-4 rounded-xl bg-slate-900/65 border border-slate-800 space-y-3" data-mp-disc-card="${codSafe}">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-bold text-slate-100 truncate">${escapeHtml(d.disciplina)}</div>
              <div class="text-[10.5px] text-slate-400 font-mono-numbers">${codSafe}${
        d.isPratica ? ' · Prática' : ''
      }${d.militar ? ' · <span class="text-emerald-400 font-bold">Militar</span>' : ''}</div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span class="px-2 py-0.5 rounded-lg bg-slate-800 text-cyan-300 font-mono-numbers" data-mp-mve="${codSafe}">MVE: ${
        summary.mve !== null ? fmtNum(summary.mve) : '-'
      }</span>
              <span class="px-2 py-0.5 rounded-lg bg-slate-800 text-white font-mono-numbers" data-mp-parcial="${codSafe}">Média: ${
        summary.parcialOrNf !== null ? fmtNum(summary.parcialOrNf) : '-'
      }</span>
              <span class="px-2 py-0.5 rounded-lg border ${vfBadge.cls}" data-mp-vf-badge="${codSafe}">${escapeHtml(
        vfBadge.text
      )}</span>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold font-mono-numbers" data-mp-comp="${codSafe}">
            ${compBadgesHtml}
          </div>

          <div class="flex flex-wrap items-center gap-2">
            ${veRowsHtml}
            ${
              !isVeOfficial && summary.veItems.length < 7
                ? `<button type="button" data-mp-add-ve="${codSafe}" class="px-2.5 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-xs font-bold transition flex items-center gap-1" title="Adicionar nota de VE (máx. 7)">+ VE</button>`
                : !isVeOfficial
                ? '<span class="text-[10px] text-slate-500 font-semibold px-1">Máx. 7 VEs</span>'
                : `<span class="inline-flex items-center gap-1 text-[10px] text-emerald-400/80 font-semibold px-1">${lockIconHtml} VE oficial</span>`
            }
          </div>

          <div class="flex flex-wrap items-center gap-3 pt-1.5 border-t border-slate-800/70 text-xs">
            <label class="inline-flex items-center gap-1.5 text-slate-300 font-semibold">
              <span>VC:</span>
              <input type="number" min="0" max="10" step="0.1" data-mp-cod="${codSafe}" data-mp-field="vc"
                value="${summary.vc !== null ? summary.vc : ''}" placeholder="0.0"
                ${isVcOfficial ? 'disabled readonly title="VC oficial já publicada"' : ''}
                class="mp-grade-inp w-16 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono-numbers text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                  isVcOfficial ? 'cursor-not-allowed opacity-80' : ''
                }">
              ${isVcOfficial ? `<span title="Nota oficial">${lockIconHtml}</span>` : ''}
            </label>
            ${
              !d.isPratica
                ? `<label class="inline-flex items-center gap-1.5 text-slate-300 font-semibold">
              <span>VF:</span>
              <input type="number" min="0" max="10" step="0.1" data-mp-cod="${codSafe}" data-mp-field="vf"
                value="${summary.vf !== null ? summary.vf : ''}" placeholder="0.0"
                ${isVfOfficial ? 'disabled readonly title="VF oficial já publicada"' : ''}
                class="mp-grade-inp w-16 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono-numbers text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                  isVfOfficial ? 'cursor-not-allowed opacity-80' : ''
                }">
              ${isVfOfficial ? `<span title="Nota oficial">${lockIconHtml}</span>` : ''}
            </label>`
                : ''
            }
            <span class="text-[10.5px] text-slate-500 sm:ml-auto">Campos bloqueados já têm nota oficial publicada</span>
          </div>

          <div data-mp-exam-box="${codSafe}" class="${
        summary.inExam ? '' : 'hidden'
      } p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center gap-3 text-xs">
            <span class="font-bold text-amber-300">Simulador de Exame:</span>
            <label class="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
              <span>ERP (Escrita):</span>
              <input type="number" min="0" max="10" step="0.1" data-mp-cod="${codSafe}" data-mp-field="erp"
                value="${summary.erp !== null ? summary.erp : ''}" placeholder="7.0"
                ${isErpOfficial ? 'disabled readonly title="ERP oficial publicada"' : ''}
                class="mp-grade-inp w-16 bg-slate-950 border border-amber-500/40 rounded-lg px-2 py-1 text-xs font-mono-numbers text-amber-200 focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                  isErpOfficial ? 'cursor-not-allowed opacity-80' : ''
                }">
              ${isErpOfficial ? lockIconHtml : ''}
            </label>
            <label class="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
              <span>ERO (Oral):</span>
              <input type="number" min="0" max="10" step="0.1" data-mp-cod="${codSafe}" data-mp-field="ero"
                value="${summary.ero !== null ? summary.ero : ''}" placeholder="0.0"
                ${isEroOfficial ? 'disabled readonly title="ERO oficial publicada"' : ''}
                class="mp-grade-inp w-16 bg-slate-950 border border-amber-500/40 rounded-lg px-2 py-1 text-xs font-mono-numbers text-amber-200 focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                  isEroOfficial ? 'cursor-not-allowed opacity-80' : ''
                }">
              ${isEroOfficial ? lockIconHtml : ''}
            </label>
            <span class="text-[10.5px] text-amber-200/80">ERP ≥ 7,0 aprova (NF = ERP/2). Se ERP &lt; 7,0: Oral precisa ERO ≥ 10 − ERP (NF = (ERP+ERO)/4).</span>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-mp-add-ve]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cod = btn.getAttribute('data-mp-add-ve');
      const rec = mpState.grades[cod];
      if (!rec || rec.ve_items.length >= 7) return;
      rec.ve_items.push({ nota: null, peso: 1 });
      mpState.dirtyGrades = true;
      setMpGradesStatus('Alterações não salvas', 'warn');
      renderMeuPainelGrades(ctx, aluno);
    });
  });

  container.querySelectorAll('[data-mp-rm-ve]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cod = btn.getAttribute('data-mp-rm-ve');
      const idx = Number(btn.getAttribute('data-mp-ve-idx'));
      const rec = mpState.grades[cod];
      if (!rec || rec.ve_items.length <= 2) return;
      rec.ve_items.splice(idx, 1);
      mpState.dirtyGrades = true;
      setMpGradesStatus('Alterações não salvas', 'warn');
      renderMeuPainelGrades(ctx, aluno);
      updateMpPersonalCurSemKpi(ctx, aluno);
    });
  });

  container.querySelectorAll('.mp-grade-inp').forEach((inp) => {
    inp.addEventListener('input', () => {
      const cod = inp.getAttribute('data-mp-cod');
      const field = inp.getAttribute('data-mp-field');
      const rec = mpState.grades[cod];
      const disc = curDiscs.find((x) => x.codigo === cod);
      if (!rec || !disc) return;

      const off = disc._official || disc;
      if (field === 'vc' && off.vc !== null && off.vc !== undefined) return;
      if (field === 'vf' && off.vf !== null && off.vf !== undefined) return;
      if (field === 'erp' && off.erp !== null && off.erp !== undefined) return;
      if (field === 'ero' && off.ero !== null && off.ero !== undefined) return;
      if ((field === 'nota' || field === 'peso') && (off.mve ?? off.ve) !== null && (off.mve ?? off.ve) !== undefined)
        return;

      const raw = inp.value.trim();
      const val = raw === '' ? null : Number(raw);
      if (field === 'vc') {
        rec.vc = val !== null && !Number.isNaN(val) ? Math.max(0, Math.min(10, val)) : null;
      } else if (field === 'vf') {
        rec.vf = val !== null && !Number.isNaN(val) ? Math.max(0, Math.min(10, val)) : null;
      } else if (field === 'erp') {
        rec.erp = val !== null && !Number.isNaN(val) ? Math.max(0, Math.min(10, val)) : null;
      } else if (field === 'ero') {
        rec.ero = val !== null && !Number.isNaN(val) ? Math.max(0, Math.min(10, val)) : null;
      } else {
        const idx = Number(inp.getAttribute('data-mp-ve-idx'));
        if (!rec.ve_items[idx]) return;
        if (field === 'nota') {
          rec.ve_items[idx].nota = val !== null && !Number.isNaN(val) ? Math.max(0, Math.min(10, val)) : null;
        } else if (field === 'peso') {
          rec.ve_items[idx].peso = val !== null && !Number.isNaN(val) && val > 0 ? Math.min(10, val) : 1;
        }
      }

      const summary = computePersonalDisciplineSummary(disc, rec);
      const escCod = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(cod) : cod.replace(/"/g, '\\"');
      const mveEl = container.querySelector(`[data-mp-mve="${escCod}"]`);
      const parEl = container.querySelector(`[data-mp-parcial="${escCod}"]`);
      const vfEl = container.querySelector(`[data-mp-vf-badge="${escCod}"]`);
      const compEl = container.querySelector(`[data-mp-comp="${escCod}"]`);
      const examBoxEl = container.querySelector(`[data-mp-exam-box="${escCod}"]`);
      if (mveEl) mveEl.textContent = `MVE: ${summary.mve !== null ? fmtNum(summary.mve) : '-'}`;
      if (parEl) parEl.textContent = `Média: ${summary.parcialOrNf !== null ? fmtNum(summary.parcialOrNf) : '-'}`;
      if (compEl) compEl.innerHTML = buildComparisonBadgesHtml(disc, summary.parcialOrNf);
      if (examBoxEl) examBoxEl.classList.toggle('hidden', !summary.inExam);
      if (vfEl) {
        const b = formatMpVfBadge(summary);
        vfEl.textContent = b.text;
        vfEl.className = `px-2 py-0.5 rounded-lg border ${b.cls}`;
      }
      mpState.dirtyGrades = true;
      setMpGradesStatus('Alterações não salvas', 'warn');
      updateMpPersonalCurSemKpi(ctx, aluno);

      if (mpState.overlaySyncTimer) clearTimeout(mpState.overlaySyncTimer);
      mpState.overlaySyncTimer = setTimeout(() => {
        applyPersonalGradesOverlay(ctx, aluno, mpState.grades, { forceRecalc: true });
        updateMpPersonalCurSemKpi(ctx, aluno);
      }, 250);
    });
  });

  updateMpPersonalCurSemKpi(ctx, aluno);
  refreshIcons();
}

export function renderMeuPainelCalendar(ctx, aluno) {
  const { sessionMeta, mpState, isSuperAdmin, userRole } = ctx;
  const isGestor = userRole === 'gestor';
  const listEl = document.getElementById('mpCalendarList');
  const badgeEl = document.getElementById('mpCalendarGroupBadge');
  const grupo = getAcademicGroupForAluno(ctx, aluno);
  if (badgeEl) badgeEl.textContent = grupo;
  if (!listEl) return;

  const filtered = (mpState.calendarEvents || [])
    .filter((ev) => {
      if (mpState.calendarFilter === 'SHARED') return !ev.is_private;
      if (mpState.calendarFilter === 'PRIVATE') return Boolean(ev.is_private);
      return true;
    })
    .sort((a, b) => String(a.event_date || a.data_evento || '').localeCompare(String(b.event_date || b.data_evento || '')));

  if (!filtered.length) {
    listEl.innerHTML = `
      <div class="p-4 rounded-xl bg-slate-900/50 border border-slate-800 text-xs text-slate-400 text-center">
        Nenhum evento neste filtro. Adicione provas, trabalhos ou listas acima.
      </div>`;
    return;
  }

  const typeColors = {
    VE: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    VC: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
    VF: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    Trabalho: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    Lista: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    Outro: 'bg-slate-700/60 text-slate-300 border-slate-600',
  };

  listEl.innerHTML = filtered
    .map((ev) => {
      const canDelete =
        sessionMeta.mode !== 'supabase' ||
        (ev.created_by && ev.created_by === sessionMeta.userId) ||
        isGestor ||
        isSuperAdmin;
      const rawDt = ev.event_date || ev.data_evento;
      const dtFmt = rawDt ? String(rawDt).split('-').reverse().join('/') : '--/--';
      const discLabel = ev.disciplina_nome || ev.disciplina;
      const tCls = typeColors[ev.tipo] || typeColors.Outro;
      return `
        <div class="p-3 rounded-xl bg-slate-900/75 border border-slate-800 space-y-1.5">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
              <span class="text-[11px] font-extrabold font-mono-numbers px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200">${escapeHtml(
                dtFmt
              )}</span>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${tCls}">${escapeHtml(
        ev.tipo || 'Outro'
      )}</span>
              ${discLabel ? `<span class="text-[11px] font-semibold text-cyan-300">${escapeHtml(discLabel)}</span>` : ''}
              ${
                ev.is_private
                  ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">Privado</span>'
                  : ''
              }
            </div>
            ${
              canDelete
                ? `<button type="button" data-mp-del-ev="${escapeHtml(
                    ev.id
                  )}" class="text-slate-500 hover:text-rose-400 text-xs font-bold px-1.5 py-0.5 rounded hover:bg-rose-500/10 transition shrink-0" title="Excluir evento">Excluir</button>`
                : ''
            }
          </div>
          <div class="text-xs font-bold text-slate-100">${escapeHtml(ev.titulo)}</div>
          ${
            ev.anotacao
              ? `<p class="text-[11.5px] text-slate-300 whitespace-pre-wrap leading-relaxed">${escapeHtml(ev.anotacao)}</p>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-mp-del-ev]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-mp-del-ev');
      if (!id) return;
      if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
        const { error } = await sessionMeta.sb.from('calendar_events').delete().eq('id', id);
        if (error) {
          alert(`Erro ao excluir evento: ${error.message}`);
          return;
        }
        mpState.calendarEvents = mpState.calendarEvents.filter((x) => String(x.id) !== String(id));
      } else {
        mpState.calendarEvents = mpState.calendarEvents.filter((x) => String(x.id) !== String(id));
        try {
          localStorage.setItem(getMpCalendarStorageKey(ctx, grupo), JSON.stringify(mpState.calendarEvents));
        } catch {}
      }
      renderMeuPainelCalendar(ctx, aluno);
    });
  });
}

export function renderMeuPainelCareer(ctx, aluno) {
  const { activeCareerStage, state } = ctx;
  const card = document.getElementById('mpCareerShortcutCard');
  const calCol = card?.previousElementSibling;
  const titleEl = document.getElementById('mpCareerTitle');
  const subEl = document.getElementById('mpCareerSubtitle');
  const bodyEl = document.getElementById('mpCareerBody');
  if (!card || !bodyEl) return;

  if (!activeCareerStage?.enabled) {
    card.classList.add('hidden');
    if (calCol) {
      calCol.classList.remove('lg:col-span-7');
      calCol.classList.add('lg:col-span-12');
    }
    return;
  }

  card.classList.remove('hidden');
  if (calCol) {
    calCol.classList.remove('lg:col-span-12');
    calCol.classList.add('lg:col-span-7');
  }

  if (titleEl) titleEl.textContent = `Minhas Escolhas · ${activeCareerStage.tabLabel}`;
  if (subEl) subEl.textContent = activeCareerStage.subtitle;

  const scopeKey = activeCareerStage.scopeMode === 'turma' ? 'TURMA_COMPLETA' : aluno.curso || state.estagioCurso;
  const store = getEstagioCursoStore(ctx, scopeKey);
  const rawMyPrefs = store.prefs[aluno.numero] || [];
  const vagas = store.vagas || [];
  const vagaNameSet = new Set(vagas.map((v) => v.nome));

  const ranked = getEstagioRankedAlunos(ctx, scopeKey);
  const remaining = new Map(vagas.map((v) => [v.nome, Number(v.qtd) || 0]));
  let myAlloc = 'Ainda não alocado';
  ranked.forEach((a) => {
    const prefs = (store.prefs[a.numero] || []).filter(Boolean);
    let got = null;
    for (let i = 0; i < prefs.length; i++) {
      if ((remaining.get(prefs[i]) || 0) > 0) {
        remaining.set(prefs[i], remaining.get(prefs[i]) - 1);
        got = `${prefs[i]} (${i + 1}ª opção)`;
        break;
      }
    }
    if (Number(a.numero) === Number(aluno.numero) && got) myAlloc = got;
  });

  const maxOpts = getMaxCareerPrefsCount(vagas.length, ranked.length);
  const myPrefs = rawMyPrefs.slice(0, maxOpts);
  const orphanPrefs = rawMyPrefs.filter((p) => p && !vagaNameSet.has(p));
  const isProvisional = store.isProvisional !== false;

  const selectsHtml =
    maxOpts === 0
      ? '<div class="text-xs text-amber-300">Nenhuma vaga cadastrada ainda pelo Gestor.</div>'
      : Array.from({ length: maxOpts }, (_, idx) => {
          const curVal = vagaNameSet.has(myPrefs[idx]) ? myPrefs[idx] : '';
          const usedElsewhere = new Set(myPrefs.filter((v, i) => v && vagaNameSet.has(v) && i !== idx));
          const opts = ['<option value="">— Selecionar —</option>']
            .concat(
              vagas.map(
                (v) =>
                  `<option value="${escapeHtml(v.nome)}" ${curVal === v.nome ? 'selected' : ''} ${
                    usedElsewhere.has(v.nome) ? 'disabled' : ''
                  }>${escapeHtml(v.nome)} (${Number(v.qtd)} vaga${Number(v.qtd) > 1 ? 's' : ''})${
                    usedElsewhere.has(v.nome) ? ' · já escolhida' : ''
                  }</option>`
              )
            )
            .join('');
          return `
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-extrabold text-cyan-300 w-10 shrink-0">${idx + 1}ª op.</span>
              <select data-mp-career-idx="${idx}" class="mp-career-sel flex-1 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-cyan-500">
                ${opts}
              </select>
            </div>
          `;
        }).join('');

  const statusPillHtml = isProvisional
    ? '<div class="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 font-semibold">Vagas provisórias (sujeitas a alteração)</div>'
    : '<div class="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200 font-semibold">Vagas oficiais confirmadas</div>';

  const orphanHtml = orphanPrefs.length
    ? `<div class="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-200">Vagas atualizadas — opção removida: <strong>${orphanPrefs
        .map(escapeHtml)
        .join(', ')}</strong>.</div>`
    : '';

  bodyEl.innerHTML = `
    ${statusPillHtml}
    ${orphanHtml}
    <div class="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-between gap-2 text-xs">
      <span class="text-slate-300 font-semibold">Previsão atual:</span>
      <span class="font-extrabold text-cyan-300 text-right">${escapeHtml(myAlloc)}</span>
    </div>
    <div class="space-y-2 max-h-72 overflow-y-auto pr-1">${selectsHtml}</div>
    <div id="mpCareerSaveMsg" class="text-[11px] text-slate-400"></div>
  `;

  bodyEl.querySelectorAll('.mp-career-sel').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const idx = Number(sel.getAttribute('data-mp-career-idx'));
      if (!store.prefs[aluno.numero]) store.prefs[aluno.numero] = [];
      store.prefs[aluno.numero][idx] = sel.value;
      if (activeCareerStage.scopeMode !== 'turma') state.estagioCurso = scopeKey;
      await saveEstagioData(ctx);
      renderMeuPainelCareer(ctx, aluno);
      const msg = document.getElementById('mpCareerSaveMsg');
      if (msg) {
        msg.textContent = 'Preferências salvas.';
        msg.className = 'text-[11px] text-emerald-400 font-bold';
      }
    });
  });
}

function syncPrivacyToggleUI(ctx, aluno) {
  const { sessionMeta, publicProfileSet, state } = ctx;
  const toggle = document.getElementById('mpPrivacyOptInToggle');
  const badge = document.getElementById('mpPrivacyStatusBadge');
  const helpText = document.getElementById('mpPrivacyHelpText');
  const saveStatus = document.getElementById('mpPrivacySaveStatus');
  if (!toggle || !aluno) return;

  const isPublic = ctx.isStudentPublicToPeers(aluno);
  toggle.checked = isPublic;

  if (badge) {
    badge.className = isPublic
      ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
      : 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-800 text-slate-300 border border-slate-700';
    badge.innerHTML = isPublic
      ? '<i data-lucide="globe" class="w-3 h-3"></i><span>Visível para a turma</span>'
      : `<i data-lucide="lock" class="w-3 h-3"></i><span>Anônimo (Aluno #${Number(aluno.numero)})</span>`;
  }
  if (helpText) {
    helpText.innerHTML = isPublic
      ? 'Seu nome e foto aparecem nas listagens, fichas e rankings para integrantes autenticados da turma.'
      : `Enquanto desativado, colegas veem apenas <strong class="text-slate-200">Aluno #${Number(
          aluno.numero
        )}</strong> e avatar genérico (LGPD).`;
  }

  if (toggle.getAttribute('data-privacy-bound') !== '1') {
    toggle.setAttribute('data-privacy-bound', '1');
    toggle.addEventListener('change', async () => {
      const currentAluno = ctx.getPersonalAlunoTarget();
      if (!currentAluno) return;
      const nextPublic = Boolean(toggle.checked);
      toggle.disabled = true;
      if (saveStatus) {
        saveStatus.textContent = 'Salvando...';
        saveStatus.className = 'text-[11px] font-semibold text-amber-300';
        saveStatus.classList.remove('hidden');
      }

      try {
        if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
          const { error } = await sessionMeta.sb.rpc('set_my_privacy_opt_in', {
            p_perfil_publico: nextPublic,
          });
          if (error) throw new Error(error.message);
          if (nextPublic) publicProfileSet.add(Number(currentAluno.numero));
          else publicProfileSet.delete(Number(currentAluno.numero));
        } else {
          ctx.demoSelfPublicOptIn = nextPublic;
        }

        syncPrivacyToggleUI(ctx, currentAluno);
        ctx.actions.applyFilters?.();
        if (state.currentTab === 'disciplinas') ctx.actions.renderDisciplinasTab?.();
        if (saveStatus) {
          saveStatus.textContent = nextPublic ? 'Consentimento registrado.' : 'Modo anônimo ativado.';
          saveStatus.className = 'text-[11px] font-semibold text-emerald-400';
        }
        refreshIcons();
      } catch (err) {
        toggle.checked = !nextPublic;
        syncPrivacyToggleUI(ctx, currentAluno);
        if (saveStatus) {
          saveStatus.textContent = `Erro: ${err.message}`;
          saveStatus.className = 'text-[11px] font-semibold text-rose-400';
        }
      } finally {
        toggle.disabled = false;
      }
    });
  }
}

export function renderMeuPainelTab(ctx) {
  const aluno = ctx.getPersonalAlunoTarget();
  if (!aluno) return;
  const { currentSem, mpState } = ctx;

  const avEl = document.getElementById('mpAvatarContainer');
  if (avEl) avEl.innerHTML = renderAvatarInnerHtml(ctx, aluno, { forcePersonal: true });
  syncPrivacyToggleUI(ctx, aluno);

  const nameEl = document.getElementById('mpStudentName');
  const courseEl = document.getElementById('mpStudentCourseBadge');
  const subEl = document.getElementById('mpStudentSubtitle');
  const subPill = document.getElementById('mpStudentSubturmaPill');
  const btnChangeSub = document.getElementById('btnMpChangeSubturma');
  const banner = document.getElementById('mpSubturmaBanner');
  const bannerBtns = document.getElementById('mpSubturmaButtons');
  const bannerTitle = document.getElementById('mpSubturmaTitle');

  if (nameEl) nameEl.textContent = aluno.nome;
  if (courseEl) {
    courseEl.className = `text-[11px] px-2.5 py-0.5 rounded-full font-bold ${
      COURSE_CLASS_MAP[aluno.curso] || 'badge-computacao'
    }`;
    courseEl.textContent = aluno.curso;
  }
  if (subEl) {
    subEl.textContent = `Matrícula ${aluno.numero} · ${aluno.vinculo} · #${aluno.rankGraduacao} Graduação · #${aluno.rankGeral} Geral`;
  }

  const allowedSubturmas = getAllowedSubturmasForSemester(currentSem);
  if (allowedSubturmas) {
    const showBanner = !mpState.subturma || mpState.changingSubturma;
    banner?.classList.toggle('hidden', !showBanner);
    subPill?.classList.toggle('hidden', !mpState.subturma);
    btnChangeSub?.classList.toggle('hidden', !mpState.subturma);
    if (subPill && mpState.subturma) subPill.textContent = mpState.subturma;
    if (bannerTitle) {
      bannerTitle.textContent = `Escolha sua subturma do ${
        buildSemesterOrder(currentSem) <= 2 ? '1º Ano' : '2º Ano'
      } (${currentSem})`;
    }
    if (bannerBtns) {
      bannerBtns.innerHTML = allowedSubturmas
        .map((st) => {
          const active = mpState.subturma === st;
          return `<button type="button" data-mp-pick-sub="${escapeHtml(
            st
          )}" class="px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
            active
              ? 'bg-amber-500 text-slate-950 border-amber-400'
              : 'bg-slate-900 hover:bg-amber-500/20 text-amber-200 border-amber-500/40'
          }">${escapeHtml(st)}</button>`;
        })
        .join('');
      bannerBtns.querySelectorAll('[data-mp-pick-sub]').forEach((btn) => {
        btn.addEventListener('click', () => saveStudentSubturma(ctx, aluno, btn.getAttribute('data-mp-pick-sub')));
      });
    }
  } else {
    banner?.classList.add('hidden');
    subPill?.classList.add('hidden');
    btnChangeSub?.classList.add('hidden');
  }

  const kGrad = document.getElementById('mpKpiGrad');
  const kGeral = document.getElementById('mpKpiGeral');
  const kCurLbl = document.getElementById('mpKpiCurSemLbl');
  const kRank = document.getElementById('mpKpiRank');
  if (kGrad) kGrad.textContent = fmtNum(aluno.mediaGraduacao);
  if (kGeral) kGeral.textContent = fmtNum(aluno.mediaGeral);
  if (kCurLbl) kCurLbl.textContent = ctx.formatSemesterLabel(currentSem);
  if (kRank) kRank.textContent = `#${aluno.rankGraduacao}º Grad · #${aluno.rankCurso}º Curso`;

  renderMeuPainelGrades(ctx, aluno);
  renderMeuPainelCalendar(ctx, aluno);
  renderMeuPainelCareer(ctx, aluno);
  refreshIcons();
}

export async function initMeuPainelTab(ctx) {
  const aluno = ctx.getPersonalAlunoTarget();
  if (!aluno) {
    ctx.actions.switchTab?.('overview');
    return;
  }

  const { mpState, sessionMeta, activeTurma, currentSem, activeCareerStage } = ctx;

  if (!mpState.initialized) {
    mpState.initialized = true;

    document.getElementById('btnMpChangeSubturma')?.addEventListener('click', () => {
      mpState.changingSubturma = !mpState.changingSubturma;
      renderMeuPainelTab(ctx);
    });

    document.getElementById('btnMpSaveGrades')?.addEventListener('click', () => {
      const curAluno = ctx.getPersonalAlunoTarget();
      if (curAluno) saveMeuPainelGrades(ctx, curAluno);
    });

    document.getElementById('btnMpGotoCareer')?.addEventListener('click', () => {
      ctx.actions.switchTab?.('estagio');
    });

    document.getElementById('mpCalendarFilter')?.addEventListener('change', (e) => {
      mpState.calendarFilter = e.target.value || 'ALL';
      const curAluno = ctx.getPersonalAlunoTarget();
      if (curAluno) renderMeuPainelCalendar(ctx, curAluno);
    });

    document.getElementById('mpAvatarFileInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      const curAluno = ctx.getPersonalAlunoTarget();
      const statusEl = document.getElementById('mpAvatarStatus');
      if (!file || !curAluno) return;
      if (statusEl) {
        statusEl.textContent = 'Comprimindo e enviando foto...';
        statusEl.className = 'text-[11px] text-cyan-300 font-semibold mt-0.5';
        statusEl.classList.remove('hidden');
      }
      try {
        const res = await uploadStudentAvatar(ctx, curAluno.numero, file);
        const avEl = document.getElementById('mpAvatarContainer');
        if (avEl) avEl.innerHTML = renderAvatarInnerHtml(ctx, curAluno, { forcePersonal: true });
        if (statusEl) {
          statusEl.textContent = `Foto salva (${res.sizeKb} KB).`;
          statusEl.className = 'text-[11px] text-emerald-400 font-bold mt-0.5';
        }
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = err.message || 'Erro ao enviar foto.';
          statusEl.className = 'text-[11px] text-rose-400 font-bold mt-0.5';
        }
      }
    });

    document.getElementById('mpCalendarForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const curAluno = ctx.getPersonalAlunoTarget();
      if (!curAluno) return;
      const grupo = getAcademicGroupForAluno(ctx, curAluno);
      const dataEvento = document.getElementById('mpCalDate')?.value || '';
      const tipo = document.getElementById('mpCalTipo')?.value || 'VE';
      const disciplina = (document.getElementById('mpCalDisciplina')?.value || '').trim().slice(0, 80);
      const titulo = (document.getElementById('mpCalTitulo')?.value || '').trim().slice(0, 120);
      const anotacao = (document.getElementById('mpCalAnotacao')?.value || '').trim().slice(0, 1000);
      const isPrivate = Boolean(document.getElementById('mpCalPrivate')?.checked);
      if (!dataEvento || !titulo) return;

      const payload = {
        turma_id: activeTurma.id,
        semestre: ctx.currentSem,
        grupo_academico: grupo,
        titulo,
        tipo,
        disciplina_nome: disciplina || null,
        event_date: dataEvento,
        anotacao: anotacao || null,
        is_private: isPrivate,
        owner_aluno_numero: Number(curAluno.numero) || null,
        created_by: sessionMeta.userId || null,
        updated_at: new Date().toISOString(),
      };

      if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
        const { data: inserted, error } = await sessionMeta.sb
          .from('calendar_events')
          .insert(payload)
          .select('*')
          .single();
        if (error) {
          alert(`Erro ao salvar evento: ${error.message}`);
          return;
        }
        if (inserted) mpState.calendarEvents.push(inserted);
      } else {
        const localEv = { ...payload, id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` };
        mpState.calendarEvents.push(localEv);
        try {
          localStorage.setItem(getMpCalendarStorageKey(ctx, grupo), JSON.stringify(mpState.calendarEvents));
        } catch {}
      }

      document.getElementById('mpCalendarForm')?.reset();
      renderMeuPainelCalendar(ctx, curAluno);
    });
  }

  const loadKey = `${activeTurma.id}_${currentSem}_${aluno.numero}`;
  if (mpState.loadedForKey !== loadKey) {
    mpState.loadedForKey = loadKey;
    await loadMeuPainelData(ctx, aluno);
    if (
      sessionMeta.mode === 'supabase' &&
      activeCareerStage?.enabled &&
      ctx.careerLoadedStageKey !== activeCareerStage.key
    ) {
      await loadCareerFromSupabase(ctx, { silent: true });
    }
  }
  renderMeuPainelTab(ctx);
}
