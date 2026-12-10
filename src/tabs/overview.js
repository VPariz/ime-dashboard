import { escapeHtml, fmtNum, getCourseBadge, getVinculoBadge, refreshIcons, renderRankMedalHtml } from '../utils/format.js';
import { renderAvatarInnerHtml } from '../services/avatars.js';

export function updateKPIs(ctx) {
  const { DATA, filteredAlunos } = ctx;
  const total = filteredAlunos.length;
  const countEl = document.getElementById('filteredStudentCount');
  if (countEl) countEl.textContent = `${total} de ${DATA.alunos.length}`;
  const kpiTotalEl = document.getElementById('kpiTotalAlunos');
  if (kpiTotalEl) kpiTotalEl.textContent = String(total);

  if (total === 0) {
    document.getElementById('kpiMediaGrad').textContent = '-';
    document.getElementById('kpiMediaGeral').textContent = '-';
    document.getElementById('kpiMediaMil').textContent = '-';
    document.getElementById('kpiCountAtiva').textContent = '0 Ativa';
    document.getElementById('kpiCountReserva').textContent = '0 Reserva';
    document.getElementById('kpiCountCG').textContent = '0 CG';
    return;
  }

  const sumGrad = filteredAlunos.reduce((acc, a) => acc + (a.mediaGraduacao || 0), 0);
  document.getElementById('kpiMediaGrad').textContent = (sumGrad / total).toFixed(2);

  const sumGeral = filteredAlunos.reduce((acc, a) => acc + (a.mediaGeral || 0), 0);
  document.getElementById('kpiMediaGeral').textContent = (sumGeral / total).toFixed(2);

  const milStudents = filteredAlunos.filter((a) => !a.cg && a.mediaMilitar !== null && a.mediaMilitar !== undefined);
  if (milStudents.length > 0) {
    const sumMil = milStudents.reduce((acc, a) => acc + Number(a.mediaMilitar), 0);
    document.getElementById('kpiMediaMil').textContent = (sumMil / milStudents.length).toFixed(2);
    document.getElementById('kpiMilSubtext').textContent = `${milStudents.length} alunos avaliados`;
  } else {
    document.getElementById('kpiMediaMil').textContent = '-';
    document.getElementById('kpiMilSubtext').textContent = 'Sem notas militares (CG)';
  }

  const countAtiva = filteredAlunos.filter((a) => a.vinculo === 'Ativa').length;
  const countReserva = filteredAlunos.filter((a) => a.vinculo === 'Reserva').length;
  const countCG = filteredAlunos.filter((a) => a.vinculo === 'CG').length;

  document.getElementById('kpiCountAtiva').textContent = `${countAtiva} Ativa`;
  document.getElementById('kpiCountReserva').textContent = `${countReserva} Reserva`;
  document.getElementById('kpiCountCG').textContent = `${countCG} CG`;
}

export function updateFilterResetButton(ctx) {
  const btnReset = document.getElementById('btnResetFilters');
  if (!btnReset) return;
  const isFiltered =
    ctx.state.filterCurso !== 'ALL' || ctx.state.includedVinculos.size !== 3 || ctx.state.tableSearch !== '';
  btnReset.classList.toggle('hidden', !isFiltered);
  btnReset.classList.toggle('flex', isFiltered);
}

export function renderOverviewVfBanner(ctx) {
  const el = document.getElementById('overviewVfBanner');
  if (!el) return;
  const { filteredAlunos, currentSem } = ctx;

  const safe = filteredAlunos.filter((a) => a.vfRiskLevel === 'safe').length;
  const mid = filteredAlunos.filter((a) => a.vfRiskLevel === 'mid').length;
  const warn = filteredAlunos.filter((a) => a.vfRiskLevel === 'warn').length;
  const risk = filteredAlunos.filter((a) => a.vfRiskLevel === 'risk').length;

  el.innerHTML = `
    <div class="flex items-center gap-2.5">
      <span class="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
        <i data-lucide="target" class="w-4 h-4 text-amber-400"></i>
      </span>
      <div>
        <div class="text-xs font-bold text-slate-100">Situação na VF (${escapeHtml(currentSem)})</div>
        <div class="text-[11px] text-slate-400">Mínimo 4,00 na VF e média 5,00 · toque em uma faixa para filtrar</div>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs font-bold font-mono-numbers">
      <button type="button" data-goto-vf="safe" class="px-2.5 py-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 transition">≤ 4.00 (${safe})</button>
      <button type="button" data-goto-vf="mid" class="px-2.5 py-1 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 transition">4.01–5.00 (${mid})</button>
      <button type="button" data-goto-vf="warn" class="px-2.5 py-1 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 transition">5.01–6.00 (${warn})</button>
      <button type="button" data-goto-vf="risk" class="px-2.5 py-1 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 transition">&gt; 6.00 (${risk})</button>
    </div>
  `;

  el.querySelectorAll('button[data-goto-vf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.state.vfRiskFilter = btn.getAttribute('data-goto-vf');
      ctx.actions.switchTab?.('vf');
    });
  });
  refreshIcons();
}

export function renderPodium(ctx) {
  const container = document.getElementById('podiumContainer');
  if (!container) return;

  const top3 = [...ctx.filteredAlunos]
    .filter((a) => ctx.isStudentFichaVisible(a))
    .sort((a, b) => a.rankGraduacao - b.rankGraduacao)
    .slice(0, 3);

  if (top3.length === 0) {
    if (ctx.DATA.alunos.length === 0) {
      container.innerHTML = `<div class="col-span-3 glass-panel p-6 rounded-2xl border border-amber-500/30 text-center space-y-2">
        <div class="text-sm font-bold text-amber-300">${escapeHtml(ctx.activeTurma.nome)} (Semestre ${escapeHtml(ctx.currentSem)}) ainda sem notas lançadas</div>
        <p class="text-xs text-slate-400">${ctx.canManageGrades ? 'Acesse a aba <strong>Gestão</strong> para importar uma planilha ou cadastrar alunos.' : 'Aguardando a coordenação publicar os primeiros dados desta turma.'}</p>
      </div>`;
    } else {
      container.innerHTML = '<div class="col-span-3 text-center py-6 text-slate-500 text-xs">Nenhum aluno encontrado para os filtros selecionados.</div>';
    }
    return;
  }

  const medals = [
    { rank: 1, label: '1º Graduação', border: 'border-blue-500/50', glow: 'bg-blue-500/10', text: 'text-blue-400' },
    { rank: 2, label: '2º Graduação', border: 'border-slate-400/50', glow: 'bg-slate-400/10', text: 'text-slate-300' },
    { rank: 3, label: '3º Graduação', border: 'border-amber-700/50', glow: 'bg-amber-700/10', text: 'text-amber-500' },
  ];

  container.innerHTML = top3
    .map((aluno, idx) => {
      const m = medals[idx] || medals[2];
      return `
        <div class="glass-card p-4 rounded-2xl border ${m.border} cursor-pointer hover:scale-[1.01] transition" data-open-student="${Number(aluno.numero)}">
          <div class="flex items-center justify-between mb-3">
            <span class="text-xs font-bold ${m.text} inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full ${m.glow}">
              ${renderRankMedalHtml(m.rank)} <span>${escapeHtml(m.label)}</span>
            </span>
            <span class="text-[11px] text-slate-400 font-mono-numbers">#${aluno.rankGraduacao} Grad</span>
          </div>
          <div class="flex items-center gap-3">
            <div class="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-extrabold text-white text-base overflow-hidden shrink-0">
              ${renderAvatarInnerHtml(ctx, aluno)}
            </div>
            <div class="flex-1 min-w-0">
              <h4 class="font-extrabold text-sm text-white truncate">${escapeHtml(ctx.getStudentDisplayName(aluno, { showSelfPrivacyHint: true }))}</h4>
              <div class="flex items-center gap-1.5 mt-1 flex-wrap">
                ${getCourseBadge(aluno.curso)}
                ${getVinculoBadge(aluno.vinculo)}
              </div>
            </div>
          </div>
          <div class="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
            <div>
              <span class="text-blue-400 text-[10px] uppercase font-bold block">CR Graduação</span>
              <span class="font-extrabold text-white font-mono-numbers text-base">${fmtNum(aluno.mediaGraduacao)}</span>
            </div>
            <div class="text-right">
              <span class="text-slate-400 text-[10px] uppercase font-bold block">CR Geral</span>
              <span class="font-bold text-slate-300 font-mono-numbers text-sm">${fmtNum(aluno.mediaGeral)}</span>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-open-student]').forEach((el) => {
    el.addEventListener('click', () => {
      const num = Number(el.getAttribute('data-open-student'));
      if (Number.isFinite(num)) ctx.actions.openStudentModal?.(num);
    });
  });
  refreshIcons();
}
