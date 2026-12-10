import { getChartPalette, isNarrowViewport } from '../charts/chartTheme.js';
import { escapeHtml, fmtNum, normStr, refreshIcons } from '../utils/format.js';

export function normDiscGroupKey(d) {
  return normStr(d?.grupoEquivalente || d?.grupo_equivalente || d?.nome || '');
}

export function openSubjectModal(ctx, d) {
  const modal = document.getElementById('subjectModal');
  if (!modal || !d) return;

  const { DATA, activeTurma, crossTurmaStatsState, charts, state } = ctx;
  const gKey = normDiscGroupKey(d);
  const titleEl = document.getElementById('subjModalTitle');
  const badgeEl = document.getElementById('subjModalBadge');
  const subEl = document.getElementById('subjModalSubtitle');
  if (titleEl) titleEl.textContent = d.nome || d.disciplina || 'Disciplina';
  if (badgeEl) badgeEl.textContent = d.militar ? 'Militar' : d.cursoLabel || d.ciclo || 'Básico';
  const turmaLbl = d.turma_nome || activeTurma.nome || activeTurma.id;
  const taxaSubjTxt =
    d.taxaAprovacaoDireta !== null && d.taxaAprovacaoDireta !== undefined
      ? ` · Aprov. direta: ${Number(d.taxaAprovacaoDireta).toFixed(0)}%`
      : '';
  if (subEl) subEl.textContent = `Cód. ${d.codigo} · Sem. ${d.semestre} · ${turmaLbl}${taxaSubjTxt}`;

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setTxt('subjModalMedia', d.media !== null && d.media !== undefined ? fmtNum(d.media) : '-');
  setTxt('subjModalTurmaLbl', turmaLbl);
  setTxt('subjModalDp', d.desvioPadrao !== null && d.desvioPadrao !== undefined ? fmtNum(d.desvioPadrao) : '-');
  setTxt('subjModalQtdLbl', `${d.qtdAlunos || 0} alunos avaliados`);
  setTxt('subjModalMinMax', `${fmtNum(d.menorNota)} / ${fmtNum(d.maiorNota)}`);

  const myNum = ctx.getEffectiveAlunoNumero();
  const myAluno = myNum !== null ? DATA.alunos.find((a) => String(a.numero) === String(myNum)) : null;
  const myEntry = myAluno
    ? (myAluno.disciplinas || []).find(
        (x) => (x.codigo === d.codigo && x.semestre === d.semestre) || normDiscGroupKey(x) === gKey
      )
    : null;

  if (myEntry && myEntry.notaEfetiva !== null && myEntry.notaEfetiva !== undefined) {
    setTxt('subjModalExtraTitle', 'Sua Nota');
    setTxt('subjModalExtraVal', fmtNum(myEntry.notaEfetiva));
    const diff = d.media !== null && d.media !== undefined ? myEntry.notaEfetiva - d.media : null;
    setTxt('subjModalExtraSub', diff !== null ? `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} vs média` : myEntry.situacao);
  } else {
    setTxt('subjModalExtraTitle', 'Situação');
    setTxt('subjModalExtraVal', d.isParcial ? 'Parcial' : 'Fechada');
    setTxt('subjModalExtraSub', d.cursoLabel || d.ciclo || '-');
  }

  const turmaEntries = [];
  const curMatch = (DATA.disciplinas || []).find((x) => normDiscGroupKey(x) === gKey);
  if (curMatch && curMatch.media !== null) {
    turmaEntries.push({
      turma_id: activeTurma.id,
      turma_nome: activeTurma.nome || activeTurma.id,
      semestre: curMatch.semestre,
      qtdAlunos: curMatch.qtdAlunos || 0,
      media: curMatch.media,
      desvioPadrao: curMatch.desvioPadrao,
      menorNota: curMatch.menorNota,
      maiorNota: curMatch.maiorNota,
    });
  }
  const others = crossTurmaStatsState.byGroup.get(gKey) || [];
  others.forEach((o) => turmaEntries.push(o));
  const dedupMap = new Map();
  turmaEntries.forEach((t) => {
    const prev = dedupMap.get(t.turma_id);
    if (!prev || (t.qtdAlunos || 0) > (prev.qtdAlunos || 0)) dedupMap.set(t.turma_id, t);
  });
  const allTurmas = [...dedupMap.values()].sort((a, b) => String(a.turma_id).localeCompare(String(b.turma_id)));

  const tbody = document.getElementById('subjModalTurmasBody');
  if (tbody) {
    tbody.innerHTML =
      allTurmas
        .map(
          (t) => `
      <tr class="border-b border-slate-800/50">
        <td class="py-2 px-3 font-bold text-slate-100">${escapeHtml(t.turma_nome)}</td>
        <td class="py-2 px-3 font-mono-numbers text-slate-400">${escapeHtml(t.semestre)}</td>
        <td class="py-2 px-3 text-center font-mono-numbers text-slate-300">${Number(t.qtdAlunos) || 0}</td>
        <td class="py-2 px-3 text-right font-extrabold font-mono-numbers text-cyan-300">${fmtNum(t.media)}</td>
        <td class="py-2 px-3 text-right font-mono-numbers text-slate-400">${fmtNum(t.desvioPadrao)}</td>
        <td class="py-2 px-3 text-right font-mono-numbers text-[11px]"><span class="text-rose-400">${fmtNum(t.menorNota)}</span> / <span class="text-emerald-400">${fmtNum(t.maiorNota)}</span></td>
      </tr>
    `
        )
        .join('') || '<tr><td colspan="6" class="py-4 text-center text-slate-500">Sem comparativo disponível.</td></tr>';
  }

  modal.classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
  const bodyScroll = modal.querySelector('.modal-scroll-body');
  if (bodyScroll) bodyScroll.scrollTop = 0;
  refreshIcons();

  const pal = getChartPalette(state.theme);
  const compact = isNarrowViewport();

  const isCurTurmaRow = !d.turma_id || String(d.turma_id) === String(activeTurma.id);
  const notasTurmaAtual = isCurTurmaRow
    ? ctx
        .getVinculoScopedAlunos()
        .map((a) => (a.disciplinas || []).find((x) => x.codigo === d.codigo && x.semestre === d.semestre)?.notaEfetiva)
        .filter((v) => v !== null && v !== undefined && !Number.isNaN(v))
    : [];

  const distWrap = document.getElementById('subjDistWrap');
  const distEmpty = document.getElementById('subjDistEmpty');
  if (notasTurmaAtual.length > 0) {
    distWrap?.classList.remove('hidden');
    distEmpty?.classList.add('hidden');
  } else {
    distWrap?.classList.add('hidden');
    distEmpty?.classList.remove('hidden');
  }

  requestAnimationFrame(() => {
    if (charts.subjCrossTurma) {
      charts.subjCrossTurma.destroy();
      charts.subjCrossTurma = null;
    }
    const ctxCross = document.getElementById('chartSubjCrossTurma')?.getContext('2d');
    if (ctxCross && window.Chart) {
      charts.subjCrossTurma = new window.Chart(ctxCross, {
        type: 'bar',
        data: {
          labels: allTurmas.map((t) => t.turma_nome),
          datasets: [
            {
              label: 'Média da Turma',
              data: allTurmas.map((t) => t.media),
              backgroundColor: allTurmas.map((t) => (String(t.turma_id) === String(activeTurma.id) ? '#3b82f6' : '#06b6d4')),
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { left: 6, right: 6 } },
          plugins: { legend: { display: false } },
          scales: {
            y: { min: 0, max: 10, grid: { color: pal.gridColor }, ticks: { color: pal.tickColor, font: { size: 10 } } },
            x: { grid: { display: false }, ticks: { color: pal.axisLabelColor, font: { size: compact ? 10 : 11, weight: 'bold' } } },
          },
        },
      });
    }

    if (charts.subjDist) {
      charts.subjDist.destroy();
      charts.subjDist = null;
    }
    if (notasTurmaAtual.length > 0) {
      const bins = [0, 0, 0, 0, 0, 0];
      notasTurmaAtual.forEach((v) => {
        if (v < 5) bins[0]++;
        else if (v < 6) bins[1]++;
        else if (v < 7) bins[2]++;
        else if (v < 8) bins[3]++;
        else if (v < 9) bins[4]++;
        else bins[5]++;
      });
      const ctxDist = document.getElementById('chartSubjDist')?.getContext('2d');
      if (ctxDist && window.Chart) {
        charts.subjDist = new window.Chart(ctxDist, {
          type: 'bar',
          data: {
            labels: ['< 5.0', '5.0–5.9', '6.0–6.9', '7.0–7.9', '8.0–8.9', '9.0–10'],
            datasets: [
              {
                label: 'Alunos',
                data: bins,
                backgroundColor: ['#f43f5e', '#f59e0b', '#eab308', '#3b82f6', '#06b6d4', '#10b981'],
                borderRadius: 6,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { left: 6, right: 6 } },
            plugins: { legend: { display: false } },
            scales: {
              y: { beginAtZero: true, grid: { color: pal.gridColor }, ticks: { stepSize: 1, color: pal.tickColor, font: { size: 10 } } },
              x: { grid: { display: false }, ticks: { color: pal.axisLabelColor, font: { size: 10 } } },
            },
          },
        });
      }
    }
  });
}

export function closeSubjectModal() {
  document.getElementById('subjectModal')?.classList.add('hidden');
  const studModal = document.getElementById('studentModal');
  if (!studModal || studModal.classList.contains('hidden')) {
    document.body.classList.remove('overflow-hidden');
  }
}

export function bindSubjectModalEvents() {
  document.getElementById('subjectModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'subjectModal' || e.target.closest('#btnCloseSubjModal, #btnCloseSubjModalFooter')) {
      closeSubjectModal();
    }
  });
  document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('subjectModal');
    if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
      closeSubjectModal();
    }
  });
}
