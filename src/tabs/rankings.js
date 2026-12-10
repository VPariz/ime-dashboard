import {
  escapeHtml,
  fmtNum,
  formatRankDeltaHtml,
  getCourseBadge,
  getVinculoBadge,
  refreshIcons,
  renderRankMedalHtml,
} from '../utils/format.js';

export function renderRankingCards(ctx, displayed) {
  const container = document.getElementById('rankingCardsContainer');
  if (!container) return;

  if (displayed.length === 0) {
    const emptyMsg =
      ctx.sessionMeta.mode === 'supabase' && ctx.filteredAlunos.length > 0
        ? `Nenhum integrante desta seleção acessou o painel ainda (os ${ctx.filteredAlunos.length} alunos seguem nas médias estatísticas).`
        : 'Nenhum aluno encontrado para os filtros selecionados.';
    container.innerHTML = `<div class="col-span-full py-8 text-center text-slate-500 glass-panel rounded-2xl border border-slate-800 px-4 text-xs">${escapeHtml(emptyMsg)}</div>`;
    return;
  }

  container.innerHTML = displayed
    .map((aluno) => {
      let posBorder = 'border-slate-700 bg-slate-800/80 text-slate-200';
      if (aluno.rankGraduacao === 1) posBorder = 'border-amber-400/50 bg-amber-500/10 text-amber-300';
      else if (aluno.rankGraduacao === 2) posBorder = 'border-slate-300/50 bg-slate-400/10 text-slate-200';
      else if (aluno.rankGraduacao === 3) posBorder = 'border-amber-600/50 bg-amber-700/10 text-amber-400';

      const m32 = aluno.media32 !== null ? fmtNum(aluno.media32) : '-';
      let vfChip = '';
      if (aluno.maxVf32 !== null) {
        const vfCls =
          aluno.vfRiskLevel === 'risk'
            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
            : aluno.vfRiskLevel === 'warn'
            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            : aluno.vfRiskLevel === 'mid'
            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
        vfChip = `<span class="px-2 py-0.5 rounded-md border text-[10px] font-bold font-mono-numbers ${vfCls}">VF ${fmtNum(aluno.maxVf32)}</span>`;
      }

      const displayName = ctx.getStudentDisplayName(aluno, { showSelfPrivacyHint: true });

      return `
        <div class="ranking-card glass-panel p-4 rounded-2xl border border-slate-800 space-y-3 cursor-pointer hover:border-blue-500/50 shadow-lg relative overflow-hidden" data-open-student="${Number(aluno.numero)}">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-start gap-2.5 min-w-0">
              <div class="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center font-extrabold text-xs border ${posBorder} font-mono-numbers">
                ${renderRankMedalHtml(aluno.rankGraduacao, true)}
              </div>
              <div class="min-w-0">
                <h4 class="font-bold text-slate-100 text-sm leading-snug truncate">${escapeHtml(displayName)}</h4>
                <div class="text-[11px] text-slate-400 mt-0.5 truncate">
                  <span class="font-mono-numbers">#${Number(aluno.numero)}</span> · ${escapeHtml(aluno.curso)} · <span class="font-semibold">${escapeHtml(aluno.vinculo)}</span>
                </div>
              </div>
            </div>

            <div class="text-right shrink-0">
              <span class="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">CR Grad</span>
              <span class="text-xl font-black text-blue-400 font-mono-numbers leading-tight">${fmtNum(aluno.mediaGraduacao)}</span>
              <span class="block text-[10px] font-bold text-cyan-300 font-mono-numbers">Prév ${fmtNum(aluno.mediaGradPrevia ?? aluno.mediaGraduacao)} (#${aluno.rankGradPrevia ?? aluno.rankGraduacao} ${formatRankDeltaHtml(aluno.deltaRankGrad)})</span>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-center">
            <div>
              <span class="block text-[10px] text-slate-400 uppercase font-semibold">Geral</span>
              <span class="font-bold text-slate-200 text-xs font-mono-numbers">#${aluno.rankGeral}</span>
              <span class="block text-[10px] text-indigo-300 font-mono-numbers">${fmtNum(aluno.mediaGeralPrevia ?? aluno.mediaGeral)}</span>
            </div>
            <div>
              <span class="block text-[10px] text-slate-400 uppercase font-semibold">Curso</span>
              <span class="font-bold text-indigo-400 text-xs font-mono-numbers">#${aluno.rankCurso}</span>
              <span class="block text-[10px] text-cyan-300 font-mono-numbers">#${aluno.rankCursoPrevia ?? aluno.rankCurso} ${formatRankDeltaHtml(aluno.deltaRankCurso)}</span>
            </div>
            <div>
              <span class="block text-[10px] text-slate-400 uppercase font-semibold">Sem. ${escapeHtml(ctx.currentSem)}</span>
              <span class="font-bold text-amber-400 text-xs font-mono-numbers">${m32}</span>
              <span class="block text-[10px] text-slate-400">Parcial</span>
            </div>
          </div>

          <div class="flex items-center justify-between text-xs pt-1 text-slate-400 border-t border-slate-800/60 gap-2">
            <div class="font-mono-numbers text-[11px] flex items-center gap-1.5 flex-wrap">
              <span><strong class="text-emerald-400">${fmtNum(aluno.maiorNota)}</strong> / <strong class="text-rose-400">${fmtNum(aluno.menorNota)}</strong></span>
              ${vfChip}
            </div>
            <span class="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-400 shrink-0">
              Ficha <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
            </span>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-open-student]').forEach((card) => {
    card.addEventListener('click', () => {
      const num = Number(card.getAttribute('data-open-student'));
      if (Number.isFinite(num)) ctx.actions.openStudentModal?.(num);
    });
  });
}

export function renderPaginationControls(ctx, total, limit) {
  const totalPages = Math.ceil(total / limit);
  const container = document.getElementById('paginationButtons');
  const pageInfo = document.getElementById('pageInfo');
  if (pageInfo) pageInfo.textContent = `Página ${ctx.state.currentPage} de ${totalPages} (${total} alunos)`;
  if (!container) return;

  let btns = '';
  for (let i = 1; i <= totalPages; i++) {
    const active =
      i === ctx.state.currentPage
        ? 'bg-blue-600 text-white font-bold'
        : 'bg-slate-800 text-slate-300 hover:bg-slate-700';
    btns += `<button type="button" class="px-2.5 py-1 rounded-md text-xs ${active}" data-page="${i}">${i}</button>`;
  }
  container.innerHTML = btns;
  container.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.state.currentPage = Number(btn.getAttribute('data-page')) || 1;
      renderRankingsTable(ctx);
    });
  });
}

export function renderRankingsTable(ctx) {
  const tbody = document.getElementById('rankingTableBody');
  if (!tbody) return;
  const { state, filteredAlunos, sessionMeta } = ctx;

  const sorted = [...filteredAlunos]
    .filter((a) => ctx.isStudentFichaVisible(a))
    .sort((a, b) => {
      const valA = a[state.sortColumn];
      const valB = b[state.sortColumn];
      const nullA = valA === null || valA === undefined;
      const nullB = valB === null || valB === undefined;
      if (nullA && nullB) return 0;
      if (nullA) return 1;
      if (nullB) return -1;
      if (typeof valA === 'string') {
        return state.sortAsc ? valA.localeCompare(valB, 'pt-BR') : valB.localeCompare(valA, 'pt-BR');
      }
      return state.sortAsc ? valA - valB : valB - valA;
    });

  const resultsCountEl = document.getElementById('tableResultsCount');
  if (resultsCountEl) {
    resultsCountEl.textContent =
      sessionMeta.mode === 'supabase' && sorted.length < filteredAlunos.length
        ? `${sorted.length} de ${filteredAlunos.length} ativos (demais nas médias)`
        : `${sorted.length} alunos listados`;
  }

  let displayed = sorted;
  if (state.pageSize !== 'ALL') {
    const limit = parseInt(state.pageSize, 10);
    const start = (state.currentPage - 1) * limit;
    displayed = sorted.slice(start, start + limit);
    renderPaginationControls(ctx, sorted.length, limit);
  } else {
    const pageInfo = document.getElementById('pageInfo');
    if (pageInfo) pageInfo.textContent = `Exibindo todos os ${sorted.length} alunos`;
    const pagBtns = document.getElementById('paginationButtons');
    if (pagBtns) pagBtns.textContent = '';
  }

  if (displayed.length === 0) {
    const emptyMsg =
      sessionMeta.mode === 'supabase' && filteredAlunos.length > 0 && sorted.length === 0
        ? `Nenhum integrante desta seleção acessou o painel ainda (os ${filteredAlunos.length} alunos seguem nas médias estatísticas).`
        : 'Nenhum aluno encontrado para os filtros selecionados.';
    tbody.innerHTML = `<tr><td colspan="13" class="py-8 text-center text-slate-500">${escapeHtml(emptyMsg)}</td></tr>`;
  } else {
    tbody.innerHTML = displayed
      .map((aluno) => {
        const m32 = aluno.media32 !== null ? fmtNum(aluno.media32) : '-';
        let maxVfCell = '<span class="text-slate-500">-</span>';
        if (aluno.maxVf32 !== null) {
          const vfColor =
            aluno.vfRiskLevel === 'risk'
              ? 'text-rose-400 font-extrabold'
              : aluno.vfRiskLevel === 'warn'
              ? 'text-amber-300 font-bold'
              : aluno.vfRiskLevel === 'mid'
              ? 'text-sky-300 font-semibold'
              : 'text-emerald-400 font-semibold';
          const topSubj = aluno.vfRiskSubjects?.[0]?.nome || '';
          maxVfCell = `<span class="${vfColor}" title="${escapeHtml(topSubj)}">${fmtNum(aluno.maxVf32)}</span>`;
        }

        return `
          <tr class="table-hover-row border-b border-slate-800/40 cursor-pointer" data-open-student="${Number(aluno.numero)}">
            <td class="py-3 px-4 font-bold text-white font-mono-numbers">
              <div>${renderRankMedalHtml(aluno.rankGraduacao)}</div>
              <div class="text-[10px] font-semibold text-cyan-300">Prév: #${aluno.rankGradPrevia ?? aluno.rankGraduacao} ${formatRankDeltaHtml(aluno.deltaRankGrad)}</div>
            </td>
            <td class="py-3 px-3 text-slate-400 font-mono-numbers">
              <div>#${aluno.rankGeral}</div>
              <div class="text-[10px] text-indigo-300">Prév: #${aluno.rankGeralPrevia ?? aluno.rankGeral}</div>
            </td>
            <td class="py-3 px-3 text-slate-400 font-mono-numbers">
              <div>#${aluno.rankCurso}</div>
              <div class="text-[10px] text-cyan-300">Prév: #${aluno.rankCursoPrevia ?? aluno.rankCurso}</div>
            </td>
            <td class="py-3 px-4 font-bold text-slate-100 hover:text-blue-400">
              ${escapeHtml(ctx.getStudentDisplayName(aluno, { showSelfPrivacyHint: true }))}
            </td>
            <td class="py-3 px-3">${getCourseBadge(aluno.curso)}</td>
            <td class="py-3 px-3">${getVinculoBadge(aluno.vinculo)}</td>
            <td class="py-3 px-4 text-right font-extrabold text-blue-400 font-mono-numbers text-sm">
              <div>${fmtNum(aluno.mediaGraduacao)}</div>
              <div class="text-[10px] font-semibold text-cyan-300">Prév: ${fmtNum(aluno.mediaGradPrevia ?? aluno.mediaGraduacao)}</div>
            </td>
            <td class="py-3 px-4 text-right font-bold text-slate-300 font-mono-numbers">
              <div>${fmtNum(aluno.mediaGeral)}</div>
              <div class="text-[10px] font-semibold text-indigo-300">Prév: ${fmtNum(aluno.mediaGeralPrevia ?? aluno.mediaGeral)}</div>
            </td>
            <td class="py-3 px-4 text-right font-mono-numbers text-amber-400 font-bold">${m32}</td>
            <td class="py-3 px-3 text-right font-mono-numbers">${maxVfCell}</td>
            <td class="py-3 px-3 text-center text-slate-400 font-mono-numbers">${aluno.concluidas}</td>
            <td class="py-3 px-3 text-right font-mono-numbers text-slate-400 text-[11px]">
              <span class="text-emerald-400">${fmtNum(aluno.maiorNota)}</span> / <span class="text-rose-400">${fmtNum(aluno.menorNota)}</span>
            </td>
            <td class="py-3 px-4 text-center">
              <button type="button" class="px-2.5 py-1 text-[11px] font-semibold bg-blue-600/20 hover:bg-blue-600 border border-blue-500/40 hover:border-blue-500 text-blue-300 hover:text-white rounded-lg transition" data-open-student="${Number(aluno.numero)}">
                Ver Ficha
              </button>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('tr[data-open-student]').forEach((row) => {
      row.addEventListener('click', () => {
        const num = Number(row.getAttribute('data-open-student'));
        if (Number.isFinite(num)) ctx.actions.openStudentModal?.(num);
      });
    });
  }

  renderRankingCards(ctx, displayed);

  const cardsEl = document.getElementById('rankingCardsContainer');
  const tableEl = document.getElementById('rankingTableContainer');
  if (cardsEl && tableEl) {
    cardsEl.classList.toggle('hidden', state.rankingView !== 'cards');
    tableEl.classList.toggle('hidden', state.rankingView === 'cards');
  }

  const toggleEl = document.getElementById('toggleRankingView');
  if (toggleEl) {
    toggleEl.querySelectorAll('button').forEach((btn) => {
      const active = btn.getAttribute('data-view') === state.rankingView;
      btn.className = active
        ? 'px-2.5 py-1 text-xs font-bold rounded-lg bg-blue-600 text-white transition flex items-center gap-1.5 shadow-sm'
        : 'px-2.5 py-1 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition flex items-center gap-1.5';
    });
  }

  document.querySelectorAll('th[data-sort]').forEach((th) => {
    const col = th.getAttribute('data-sort');
    const icon = th.querySelector('i[data-lucide]');
    if (col === state.sortColumn) {
      th.classList.add('text-blue-400');
      if (icon) icon.setAttribute('data-lucide', state.sortAsc ? 'arrow-up' : 'arrow-down');
    } else {
      th.classList.remove('text-blue-400');
      if (icon) icon.setAttribute('data-lucide', 'chevrons-up-down');
    }
  });

  refreshIcons();
}
