import { COURSE_CLASS_MAP } from '../config/constants.js';
import { calcVfNecessaria, computeDynamicBounds, getVfColorStyle } from '../domain/academicCalc.js';
import { getChartPalette, isNarrowViewport } from '../charts/chartTheme.js';
import { renderAvatarInnerHtml } from '../services/avatars.js';
import {
  buildSemesterOrder,
  escapeHtml,
  fmtNum,
  formatRankDeltaHtml,
  refreshIcons,
} from '../utils/format.js';

export function renderModalChart(ctx) {
  const aluno = ctx.state.activeStudentModal;
  if (!aluno) return;

  const canvasCtx = document.getElementById('chartModalStudent')?.getContext('2d');
  if (!canvasCtx) return;

  if (ctx.charts.modalStudent) ctx.charts.modalStudent.destroy();

  const pal = getChartPalette(ctx.state.theme);
  const compact = isNarrowViewport();
  const semestres = ctx.DATA.metadata.semestres || [];
  const isSem = ctx.state.modalMetric === 'semestral';

  const studentVals = semestres.map((s) => {
    const ev = aluno.evolucao.find((e) => e.semestre === s);
    if (!ev) return null;
    return isSem ? ev.mediaGradSemestre : ev.mediaGradCumulativo;
  });

  const scopedCursos = ctx.getScopedCursosComparativo();
  const scopedBench = ctx.getScopedSemestresBenchmark();
  const cursoVals = semestres.map((s) => {
    const c = scopedCursos.find((cc) => cc.curso === aluno.curso);
    if (!c) return null;
    return isSem ? c.semestres[s] : c.semestresCumulativo[s];
  });

  const turmaVals = isSem
    ? scopedBench.map((s) => s.mediaGraduacaoTurma)
    : scopedBench.map((s) => s.mediaGraduacaoTurmaCumulativa);

  const studentDisplay = ctx.getStudentDisplayName(aluno);
  const alunoLabel = isSem ? `${studentDisplay} (Semestral)` : `${studentDisplay} (CR Cumulativo)`;
  const modalBounds = computeDynamicBounds([studentVals, cursoVals, turmaVals], 0.8, 0.2);

  ctx.charts.modalStudent = new window.Chart(canvasCtx, {
    type: 'line',
    data: {
      labels: semestres.map((s) => (compact ? s : ctx.formatSemesterLabel(s, { prefix: 'Sem. ' }))),
      datasets: [
        {
          label: alunoLabel,
          data: studentVals,
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.1)',
          fill: true,
          pointRadius: compact ? 4 : 5,
          borderWidth: 3,
          tension: 0.25,
        },
        {
          label: `Média ${aluno.curso}`,
          data: cursoVals,
          borderColor: '#10b981',
          pointRadius: compact ? 3 : 4,
          borderWidth: 2,
          borderDash: [4, 4],
          tension: 0.25,
        },
        {
          label: 'Média da Turma',
          data: turmaVals,
          borderColor: '#64748b',
          pointRadius: 3,
          borderWidth: 1.5,
          borderDash: [2, 2],
          tension: 0.25,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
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
          min: modalBounds.min,
          max: modalBounds.max,
          grid: { color: pal.gridColor },
          ticks: {
            color: pal.tickColor,
            stepSize: modalBounds.stepSize,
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

export function renderModalDisciplinesCards(ctx, discs) {
  const container = document.getElementById('modalDisciplinesCardsContainer');
  if (!container) return;

  if (discs.length === 0) {
    container.innerHTML = '<div class="py-6 text-center text-slate-500 text-xs">Nenhuma disciplina neste período.</div>';
    return;
  }

  container.innerHTML = discs
    .map((d) => {
      let deltaBadge = '<span class="text-slate-500 font-mono-numbers text-xs">-</span>';
      if (d.delta !== null && d.delta !== undefined) {
        const sign = d.delta >= 0 ? '+' : '';
        const cls =
          d.delta >= 0
            ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
            : 'text-rose-400 bg-rose-500/10 border-rose-500/20';
        deltaBadge = `<span class="px-2 py-0.5 rounded text-[11px] font-bold font-mono-numbers border ${cls}">${sign}${d.delta.toFixed(2)}</span>`;
      }

      let sitCls = 'text-slate-400';
      if (d.situacao === 'Aprovado') sitCls = 'text-emerald-400';
      else if (String(d.situacao || '').includes('Parcial')) sitCls = 'text-amber-400';
      else if (d.situacao === 'Reprovado') sitCls = 'text-rose-400';

      const isCurPar = ctx.isSemesterParcial(d.semestre);
      const semBadge = isCurPar
        ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">${escapeHtml(d.semestre)}</span>`
        : `<span class="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300 font-mono-numbers">${escapeHtml(d.semestre)}</span>`;

      const vfInfo = calcVfNecessaria(d);
      const vfTag = vfInfo
        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono-numbers font-bold text-[10px] ${getVfColorStyle(vfInfo).pill}" title="${escapeHtml(vfInfo.detalhe)}"><i data-lucide="target" class="w-3 h-3"></i>${escapeHtml(vfInfo.label)}</span>`
        : '';

      return `
        <div class="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-400">
                ${semBadge}
                <span class="font-mono-numbers font-semibold">${escapeHtml(d.codigo)}</span>
                ${d.militar ? '<span class="text-emerald-400 font-semibold">· Militar</span>' : d.isPratica ? '<span class="text-indigo-400 font-semibold">· Prática</span>' : ''}
              </div>
              <h5 class="font-bold text-slate-100 text-xs sm:text-sm mt-1 leading-snug">${escapeHtml(d.nome)}</h5>
            </div>
            <div class="text-right shrink-0">
              <span class="text-[10px] uppercase font-bold text-slate-400 block">Nota</span>
              <span class="text-base font-extrabold text-blue-400 font-mono-numbers">${d.notaEfetiva !== null ? fmtNum(d.notaEfetiva) : '-'}</span>
            </div>
          </div>

          <div class="flex items-center justify-between text-xs bg-slate-900/80 px-2.5 py-1.5 rounded-lg border border-slate-800/60 font-mono-numbers flex-wrap gap-2">
            <div class="text-slate-300 text-[11px] space-x-2">
              <span>VE: <strong class="text-slate-100">${d.ve !== null ? fmtNum(d.ve) : '-'}</strong></span>
              <span>VC: <strong class="text-slate-100">${d.vc !== null ? fmtNum(d.vc) : '-'}</strong></span>
              <span>VF: <strong class="text-slate-100">${d.vf !== null ? fmtNum(d.vf) : '-'}</strong></span>
            </div>
            <div class="flex items-center gap-2 text-[11px]">
              <span class="text-slate-400">Turma: ${fmtNum(d.mediaTurma)}</span>
              ${deltaBadge}
            </div>
          </div>

          <div class="flex items-center justify-between text-[11px] pt-0.5 flex-wrap gap-1.5">
            <span class="font-semibold ${sitCls}">${escapeHtml(d.situacao)}</span>
            ${vfTag}
          </div>
        </div>
      `;
    })
    .join('');
}

export function renderModalDisciplinesTable(ctx) {
  const aluno = ctx.state.activeStudentModal;
  if (!aluno) return;

  let discs = aluno.disciplinas || [];
  if (ctx.state.modalSemesterFilter !== 'ALL') {
    discs = discs.filter((d) => d.semestre === ctx.state.modalSemesterFilter);
  }

  const discBody = document.getElementById('modalDisciplinasBody');
  if (discBody) {
    discBody.innerHTML = discs
      .map((d) => {
        let deltaBadge = '<span class="text-slate-500 font-mono-numbers">-</span>';
        if (d.delta !== null && d.delta !== undefined) {
          const sign = d.delta >= 0 ? '+' : '';
          const cls =
            d.delta >= 0
              ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
              : 'text-rose-400 bg-rose-500/10 border-rose-500/20';
          deltaBadge = `<span class="px-2 py-0.5 rounded text-[11px] font-bold font-mono-numbers border ${cls}">${sign}${d.delta.toFixed(2)}</span>`;
        }

        let sitCls = 'text-slate-400';
        if (d.situacao === 'Aprovado') sitCls = 'text-emerald-400';
        else if (String(d.situacao || '').includes('Parcial')) sitCls = 'text-amber-400';
        else if (d.situacao === 'Reprovado') sitCls = 'text-rose-400';

        const semBadge = ctx.isSemesterParcial(d.semestre)
          ? `<span class="text-amber-400 font-bold">${escapeHtml(d.semestre)}</span>`
          : escapeHtml(d.semestre);

        const vfInfo = calcVfNecessaria(d);
        const vfPill = vfInfo
          ? `<div class="mt-0.5"><span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono-numbers text-[10px] font-bold ${getVfColorStyle(vfInfo).pill}" title="${escapeHtml(vfInfo.detalhe)}"><i data-lucide="target" class="w-2.5 h-2.5"></i>${escapeHtml(vfInfo.label)}</span></div>`
          : '';

        return `
          <tr class="table-hover-row border-b border-slate-800/40">
            <td class="py-2 px-3 text-slate-400 font-mono-numbers">${semBadge}</td>
            <td class="py-2 px-2 text-slate-400 font-mono-numbers text-[11px]">${escapeHtml(d.codigo)}</td>
            <td class="py-2 px-4 font-bold text-slate-200">
              ${escapeHtml(d.nome)}
              ${d.militar ? '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px] font-semibold border border-emerald-500/20">Militar</span>' : d.isPratica ? '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 text-[10px] font-semibold border border-indigo-500/20">Prática</span>' : ''}
            </td>
            <td class="py-2 px-2 text-center text-slate-400 font-mono-numbers">${d.ve !== null ? fmtNum(d.ve) : '-'}</td>
            <td class="py-2 px-2 text-center text-slate-400 font-mono-numbers">${d.vc !== null ? fmtNum(d.vc) : '-'}</td>
            <td class="py-2 px-2 text-center text-slate-400 font-mono-numbers">${d.vf !== null ? fmtNum(d.vf) : '-'}</td>
            <td class="py-2 px-3 text-right font-extrabold text-blue-400 font-mono-numbers text-sm">${d.notaEfetiva !== null ? fmtNum(d.notaEfetiva) : '-'}</td>
            <td class="py-2 px-3 text-right text-slate-400 font-mono-numbers">${fmtNum(d.mediaTurma)}</td>
            <td class="py-2 px-3 text-center">${deltaBadge}</td>
            <td class="py-2 px-3 text-center font-bold text-[11px] ${sitCls}">${escapeHtml(d.situacao)}${vfPill}</td>
          </tr>
        `;
      })
      .join('');
  }

  const vfSummaryEl = document.getElementById('modalVfSummary');
  if (vfSummaryEl) {
    const abertas = discs.map((d, idx) => ({ d, idx, vfInfo: calcVfNecessaria(d) })).filter((item) => item.vfInfo !== null);
    if (abertas.length > 0) {
      vfSummaryEl.classList.remove('hidden');
      vfSummaryEl.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold text-amber-300 flex items-center gap-1.5">
            <i data-lucide="target" class="w-3.5 h-3.5 text-amber-400"></i>
            <span>Simulador de VF (mín. 4,00 na VF e média 5,00)</span>
          </span>
          <span id="modalSimProjResult" class="text-[11px] text-slate-300 font-mono-numbers">Pesos: VE (1) · VC (1) · VF (2)</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${abertas
            .map(({ d, vfInfo }) => {
              const st = getVfColorStyle(vfInfo);
              const canSim = vfInfo.tipo === 'exact';
              return `
                <div class="p-2 rounded-xl bg-slate-950/70 border ${st.cardBorder} flex items-center justify-between gap-2 text-xs">
                  <div class="min-w-0 flex-1">
                    <div class="font-bold text-slate-200 truncate" title="${escapeHtml(d.nome)}">${escapeHtml(d.nome)}</div>
                    <div class="text-[10px] text-slate-400">${escapeHtml(vfInfo.detalhe)}</div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <span class="font-extrabold font-mono-numbers ${st.text}">${escapeHtml(vfInfo.label)}</span>
                    ${
                      canSim
                        ? `<input type="number" min="0" max="10" step="0.1" placeholder="Sim." data-sim-code="${escapeHtml(d.codigo)}" data-sim-ve="${Number(d.mve ?? d.ve)}" data-sim-vc="${Number(d.vc)}" data-sim-mil="${d.militar ? 1 : 0}" class="modal-vf-sim-input w-14 px-1.5 py-1 text-[11px] text-center font-mono-numbers bg-slate-900 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" title="Simular nota na VF" />`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;

      const updateSimProjection = () => {
        const inputs = [...vfSummaryEl.querySelectorAll('.modal-vf-sim-input')];
        const simGrades = new Map();
        inputs.forEach((inp) => {
          const raw = inp.value.trim();
          if (raw === '') return;
          const v = Math.min(10, Math.max(0, parseFloat(raw.replace(',', '.'))));
          if (!Number.isNaN(v)) {
            const ve = parseFloat(inp.getAttribute('data-sim-ve'));
            const vc = parseFloat(inp.getAttribute('data-sim-vc'));
            const med = Math.round(((ve + vc + 2 * v) / 4) * 100) / 100;
            simGrades.set(inp.getAttribute('data-sim-code'), med);
          }
        });
        const projEl = document.getElementById('modalSimProjResult');
        if (!projEl) return;
        if (simGrades.size === 0) {
          projEl.textContent = 'Pesos: VE (1) · VC (1) · VF (2)';
          return;
        }
        const grad32 = (aluno.disciplinas || []).filter((x) => x.semestre === ctx.currentSem && !x.militar);
        const vals32 = grad32
          .map((x) => (simGrades.has(x.codigo) ? simGrades.get(x.codigo) : x.notaEfetiva))
          .filter((v) => v !== null);
        const avg32 = vals32.length ? vals32.reduce((s, v) => s + v, 0) / vals32.length : null;

        const gradAll = (aluno.disciplinas || []).filter((x) => !x.militar);
        const valsAll = gradAll
          .map((x) => {
            if (x.semestre === ctx.currentSem && simGrades.has(x.codigo)) return simGrades.get(x.codigo);
            return x.semestre !== ctx.currentSem ? x.nf : x.notaEfetiva;
          })
          .filter((v) => v !== null);
        const avgAll = valsAll.length ? valsAll.reduce((s, v) => s + v, 0) / valsAll.length : null;

        projEl.innerHTML = `<span class="text-blue-300 font-bold">Projeção ${escapeHtml(ctx.currentSem)}: ${fmtNum(avg32)}</span> · <span class="text-emerald-300 font-bold">CR c/ ${escapeHtml(ctx.currentSem)}: ${fmtNum(avgAll)}</span>`;
      };

      vfSummaryEl.querySelectorAll('.modal-vf-sim-input').forEach((inp) => {
        inp.addEventListener('input', updateSimProjection);
      });
    } else {
      vfSummaryEl.classList.add('hidden');
      vfSummaryEl.textContent = '';
    }
  }

  renderModalDisciplinesCards(ctx, discs);

  const cardsEl = document.getElementById('modalDisciplinesCardsContainer');
  const tableEl = document.getElementById('modalDisciplinesTableContainer');
  if (cardsEl && tableEl) {
    cardsEl.classList.toggle('hidden', ctx.state.modalDisciplineView !== 'cards');
    tableEl.classList.toggle('hidden', ctx.state.modalDisciplineView === 'cards');
  }

  const toggleEl = document.getElementById('toggleModalDisciplineView');
  if (toggleEl) {
    toggleEl.querySelectorAll('button').forEach((btn) => {
      const active = btn.getAttribute('data-mview') === ctx.state.modalDisciplineView;
      btn.className = active
        ? 'px-2 py-0.5 text-[11px] font-bold rounded-md bg-blue-600 text-white transition flex items-center gap-1 shadow-sm'
        : 'px-2 py-0.5 text-[11px] font-bold rounded-md text-slate-400 hover:text-white transition flex items-center gap-1';
    });
  }

  refreshIcons();
}

export function openStudentModal(ctx, num) {
  const aluno = ctx.DATA.alunos.find((a) => a.numero === num);
  if (!aluno || !ctx.isStudentFichaVisible(aluno)) return;

  ctx.state.activeStudentModal = aluno;
  ctx.state.modalSemesterFilter = 'ALL';
  const modal = document.getElementById('studentModal');
  if (!modal) return;

  document.getElementById('modalStudentName').textContent = ctx.getStudentDisplayName(aluno, { showSelfPrivacyHint: true });
  document.getElementById('modalAvatar').innerHTML = renderAvatarInnerHtml(ctx, aluno);
  document.getElementById('lblModalUploadAvatar')?.classList.toggle('hidden', !ctx.canUploadAvatarFor(aluno.numero));
  document.getElementById('modalStudentNum').textContent = String(aluno.numero);

  const cBadge = document.getElementById('modalStudentCursoBadge');
  cBadge.className = `text-xs px-2.5 py-0.5 rounded-full font-bold ${COURSE_CLASS_MAP[aluno.curso] || 'badge-computacao'}`;
  cBadge.textContent = aluno.curso;

  let vCls = 'badge-ativa';
  if (aluno.vinculo === 'Reserva') vCls = 'badge-reserva';
  if (aluno.vinculo === 'CG') vCls = 'badge-cg';
  const vBadge = document.getElementById('modalStudentVinculoBadge');
  vBadge.className = `text-xs px-2 py-0.5 rounded-full font-bold ${vCls}`;
  vBadge.textContent = aluno.vinculo;

  document.getElementById('modalStudentRanks').innerHTML =
    `Classificação: #${aluno.rankGraduacao} Grad · #${aluno.rankGeral} Geral · #${aluno.rankCurso} Curso ` +
    `<span class="text-cyan-300 font-semibold">(Prévia ${escapeHtml(ctx.currentSem)}: #${aluno.rankGradPrevia ?? aluno.rankGraduacao} Grad · #${aluno.rankGeralPrevia ?? aluno.rankGeral} Geral)</span>`;

  document.getElementById('modalCrGrad').textContent = fmtNum(aluno.mediaGraduacao);
  document.getElementById('modalRankGradLabel').innerHTML =
    `Classificação: ${aluno.rankGraduacao}º de ${ctx.DATA.alunos.length} ` +
    `<span class="block text-cyan-300 mt-0.5">Prévia ${escapeHtml(ctx.currentSem)}: ${fmtNum(aluno.mediaGradPrevia ?? aluno.mediaGraduacao)} (#${aluno.rankGradPrevia ?? aluno.rankGraduacao}º ${formatRankDeltaHtml(aluno.deltaRankGrad)})</span>`;

  document.getElementById('modalCrGeral').textContent = fmtNum(aluno.mediaGeral);
  document.getElementById('modalRankGeralLabel').innerHTML =
    `Classificação: ${aluno.rankGeral}º de ${ctx.DATA.alunos.length} ` +
    `<span class="block text-indigo-300 mt-0.5">Prévia ${escapeHtml(ctx.currentSem)}: ${fmtNum(aluno.mediaGeralPrevia ?? aluno.mediaGeral)} (#${aluno.rankGeralPrevia ?? aluno.rankGeral}º ${formatRankDeltaHtml(aluno.deltaRankGeral)})</span>`;

  document.getElementById('modalCr32').textContent = fmtNum(aluno.media32);
  const modalCurLbl = document.getElementById('modalCrCurSemLabel');
  if (modalCurLbl) modalCurLbl.textContent = ctx.formatSemesterLabel(ctx.currentSem);
  const modalCurSub = document.getElementById('modalCrCurSemSub');
  if (modalCurSub) modalCurSub.textContent = ctx.isSemesterParcial(ctx.currentSem) ? 'Em andamento' : 'Consolidado';
  const modalEvTitle = document.getElementById('modalEvolutionTitle');
  if (modalEvTitle) modalEvTitle.textContent = `Evolução vs Turma vs Curso (${ctx.formatSemesterRangeLabel()})`;

  const pillsContainer = document.getElementById('modalSemestrePills');
  if (pillsContainer) {
    const pillSems = [
      ...new Set([
        ...(ctx.DATA.metadata?.semestres || []),
        ...(aluno.disciplinas || []).map((d) => d.semestre).filter(Boolean),
      ]),
    ].sort((a, b) => buildSemesterOrder(a) - buildSemesterOrder(b));
    pillsContainer.innerHTML = [
      '<button type="button" data-sem="ALL" class="modal-sem-pill active px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold text-xs">Todos</button>',
      ...pillSems.map((s) => {
        const textCls = ctx.isSemesterParcial(s) ? 'text-amber-400' : 'text-slate-300';
        return `<button type="button" data-sem="${escapeHtml(s)}" class="modal-sem-pill px-2.5 py-1 rounded-lg bg-slate-800 ${textCls} hover:bg-slate-700 text-xs">${escapeHtml(s)}</button>`;
      }),
    ].join('');
  }

  document.getElementById('modalDisciplinasCount').textContent = String(aluno.totalDisciplinas);
  document.getElementById('modalExtremes').innerHTML =
    `Máx: <strong class="text-emerald-400 font-mono-numbers">${fmtNum(aluno.maiorNota)}</strong> · Mín: <strong class="text-rose-400 font-mono-numbers">${fmtNum(aluno.menorNota)}</strong>`;

  renderModalDisciplinesTable(ctx);

  const bodyScroll = modal.querySelector('.modal-scroll-body');
  if (bodyScroll) bodyScroll.scrollTop = 0;

  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
  refreshIcons();

  requestAnimationFrame(() => {
    renderModalChart(ctx);
  });
}

export function closeStudentModal(ctx) {
  const modal = document.getElementById('studentModal');
  if (modal) modal.classList.add('hidden');
  document.body.classList.remove('overflow-hidden');
  ctx.state.activeStudentModal = null;
}

export function exportFilteredCSV(ctx) {
  const headers = [
    'Rank_Graduacao',
    'Rank_Geral',
    'Rank_Curso',
    'Numero',
    'Nome',
    'Curso',
    'Vinculo',
    'CR_Graduacao',
    'CR_Geral_80_20',
    `CR_${ctx.currentSem.replace('.', '_')}`,
    'Disciplinas_Concluidas',
    'Maior_Nota',
    'Menor_Nota',
  ];
  const rows = ctx.filteredAlunos
    .filter((a) => ctx.isStudentFichaVisible(a))
    .map((a) => [
      a.rankGraduacao,
      a.rankGeral,
      a.rankCurso,
      a.numero,
      `"${ctx.getStudentDisplayName(a).replace(/"/g, '""')}"`,
      `"${String(a.curso || '').replace(/"/g, '""')}"`,
      a.vinculo,
      a.mediaGraduacao,
      a.mediaGeral,
      a.media32 !== null ? a.media32 : '',
      a.concluidas,
      a.maiorNota,
      a.menorNota,
    ]);

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `painel_${ctx.activeTurma.id}_${ctx.state.filterCurso}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
