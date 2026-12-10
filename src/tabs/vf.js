import { calcVfNecessaria } from '../domain/academicCalc.js';
import { escapeHtml, fmtNum, refreshIcons } from '../utils/format.js';

export function renderVfTab(ctx) {
  const panel = document.getElementById('vfRiskRadarPanel');
  const discPanel = document.getElementById('vfDisciplinesPanel');
  if (!panel) return;
  const { state, filteredAlunos, DATA, currentSem } = ctx;

  const q = (state.vfSearch || '').trim().toLowerCase();
  const visibleVfScoped = filteredAlunos.filter((a) => ctx.isStudentFichaVisible(a));
  const baseAlumnos = q ? visibleVfScoped.filter((a) => ctx.matchesStudentSearch(a, q)) : visibleVfScoped;

  const riskList = baseAlumnos.filter((a) => a.vfRiskLevel === 'risk').sort((a, b) => b.maxVf32 - a.maxVf32);
  const warnList = baseAlumnos.filter((a) => a.vfRiskLevel === 'warn').sort((a, b) => b.maxVf32 - a.maxVf32);
  const midList = baseAlumnos.filter((a) => a.vfRiskLevel === 'mid').sort((a, b) => b.maxVf32 - a.maxVf32);
  const safeList = baseAlumnos.filter((a) => a.vfRiskLevel === 'safe').sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  const pillCls = (key, activeBorder, activeBg, baseText) => {
    const active = state.vfRiskFilter === key;
    return active
      ? `${activeBorder} ${activeBg} ${baseText} ring-2 ring-offset-1 ring-offset-slate-900`
      : `border-slate-800 bg-slate-900/60 hover:bg-slate-800/80 ${baseText}`;
  };

  const visibleList =
    state.vfRiskFilter === 'risk'
      ? riskList
      : state.vfRiskFilter === 'warn'
      ? warnList
      : state.vfRiskFilter === 'mid'
      ? midList
      : state.vfRiskFilter === 'safe'
      ? safeList
      : [...baseAlumnos].sort((a, b) => (b.maxVf32 ?? -1) - (a.maxVf32 ?? -1) || a.nome.localeCompare(b.nome, 'pt-BR'));

  const cardStyleFor = (lvl) => {
    if (lvl === 'risk') return { border: 'border-rose-500/35 bg-rose-500/5', badge: 'text-rose-400' };
    if (lvl === 'warn') return { border: 'border-amber-500/30 bg-amber-500/5', badge: 'text-amber-300' };
    if (lvl === 'mid') return { border: 'border-sky-500/25 bg-sky-500/5', badge: 'text-sky-300' };
    return { border: 'border-emerald-500/20 bg-emerald-500/5', badge: 'text-emerald-400' };
  };

  panel.innerHTML = `
    <div class="flex flex-wrap items-center gap-2 text-xs font-bold pt-2 border-t border-slate-800/80">
      <button type="button" data-vfrisk="ALL" class="px-3 py-1.5 rounded-xl border transition ${state.vfRiskFilter === 'ALL' ? 'border-blue-500 bg-blue-500/20 text-blue-300 ring-2 ring-offset-1 ring-offset-slate-900' : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'}">
        Todos (${baseAlumnos.length})
      </button>
      <button type="button" data-vfrisk="safe" class="px-3 py-1.5 rounded-xl border transition font-mono-numbers ${pillCls('safe', 'border-emerald-500', 'bg-emerald-500/20', 'text-emerald-300')}">
        ≤ 4.00 (${safeList.length})
      </button>
      <button type="button" data-vfrisk="mid" class="px-3 py-1.5 rounded-xl border transition font-mono-numbers ${pillCls('mid', 'border-sky-500', 'bg-sky-500/20', 'text-sky-300')}">
        4.01–5.00 (${midList.length})
      </button>
      <button type="button" data-vfrisk="warn" class="px-3 py-1.5 rounded-xl border transition font-mono-numbers ${pillCls('warn', 'border-amber-500', 'bg-amber-500/20', 'text-amber-300')}">
        5.01–6.00 (${warnList.length})
      </button>
      <button type="button" data-vfrisk="risk" class="px-3 py-1.5 rounded-xl border transition font-mono-numbers ${pillCls('risk', 'border-rose-500', 'bg-rose-500/20', 'text-rose-300')}">
        &gt; 6.00 (${riskList.length})
      </button>
      <span class="ml-auto text-[11px] text-slate-400 font-normal">Exibindo ${visibleList.length} aluno(s)</span>
    </div>

    ${
      visibleList.length > 0
        ? `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 pt-2">
        ${visibleList
          .map((a) => {
            const st = cardStyleFor(a.vfRiskLevel);
            const subs = a.vfRiskSubjects || [];
            const above4 = subs.filter((s) => s.valor > 4.0);
            const preview = (above4.length > 0 ? above4 : subs).slice(0, 4);
            const extraCount = subs.length - preview.length;
            return `
              <button type="button" data-open-student="${Number(a.numero)}" class="text-left p-3.5 rounded-2xl border ${st.border} hover:border-blue-500/60 transition space-y-2 flex flex-col justify-between">
                <div class="space-y-1.5 w-full">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="text-xs font-extrabold text-slate-100 truncate">${escapeHtml(ctx.getStudentDisplayName(a, { showSelfPrivacyHint: true }))}</div>
                      <div class="text-[10px] text-slate-400 truncate mt-0.5">${escapeHtml(a.curso)} · #${a.rankGraduacao}</div>
                    </div>
                    <div class="text-right shrink-0">
                      <span class="text-xs font-extrabold font-mono-numbers block ${st.badge}">${a.maxVf32 !== null ? `Máx ${fmtNum(a.maxVf32)}` : '-'}</span>
                      <span class="text-[10px] text-slate-400 font-mono-numbers">${a.avgVf32 !== null ? `Méd ${fmtNum(a.avgVf32)}` : ''}</span>
                    </div>
                  </div>
                  <div class="space-y-1 pt-1.5 border-t border-slate-800/70">
                    ${preview
                      .map((s) => {
                        const sCls =
                          s.valor > 6.0
                            ? 'text-rose-400'
                            : s.valor > 5.0
                            ? 'text-amber-300'
                            : s.valor > 4.0
                            ? 'text-sky-300'
                            : 'text-emerald-400';
                        return `
                          <div class="flex items-center justify-between gap-2 text-[11px]">
                            <span class="text-slate-300 truncate">${escapeHtml(s.nome)}</span>
                            <span class="font-mono-numbers font-bold shrink-0 ${sCls}">${fmtNum(s.valor)}</span>
                          </div>
                        `;
                      })
                      .join('')}
                    ${extraCount > 0 ? `<div class="text-[10px] text-slate-500">+ ${extraCount} matéria(s) · toque para ver ficha</div>` : ''}
                    ${subs.length === 0 ? '<div class="text-[11px] text-slate-500">Sem matérias pendentes com VE+VC</div>' : ''}
                  </div>
                </div>
              </button>
            `;
          })
          .join('')}
      </div>
    `
        : '<div class="py-8 text-center text-xs text-slate-400 border-t border-slate-800/80">Nenhum aluno nesta faixa de VF para os filtros atuais.</div>'
    }
  `;

  panel.querySelectorAll('button[data-vfrisk]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vfRiskFilter = btn.getAttribute('data-vfrisk');
      renderVfTab(ctx);
    });
  });

  panel.querySelectorAll('button[data-open-student]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const num = Number(btn.getAttribute('data-open-student'));
      if (Number.isFinite(num)) ctx.actions.openStudentModal?.(num);
    });
  });

  if (discPanel) {
    const scopedDiscMap = new Map();
    filteredAlunos.forEach((a) => {
      (a.disciplinas || []).forEach((d) => {
        if (d.semestre !== currentSem) return;
        const vfInfo = calcVfNecessaria(d);
        if (!vfInfo || vfInfo.tipo !== 'exact') return;
        const k = `${d.codigo}||${d.disciplina}||${d.semestre}`;
        if (!scopedDiscMap.has(k)) {
          const meta = DATA.disciplinas.find((x) => x.codigo === d.codigo && x.semestre === d.semestre);
          scopedDiscMap.set(k, {
            codigo: d.codigo,
            nome: d.nome,
            cursoLabel: meta?.cursoLabel || a.curso,
            vals: [],
            notas: [],
          });
        }
        scopedDiscMap.get(k).vals.push(vfInfo.valor);
        if (d.notaEfetiva !== null) scopedDiscMap.get(k).notas.push(d.notaEfetiva);
      });
    });

    const discs32 = [...scopedDiscMap.values()]
      .map((item) => {
        const avgVf = item.vals.reduce((s, v) => s + v, 0) / item.vals.length;
        const avgNota = item.notas.length ? item.notas.reduce((s, v) => s + v, 0) / item.notas.length : null;
        return {
          codigo: item.codigo,
          nome: item.nome,
          cursoLabel: item.cursoLabel,
          qtdAlunos: item.vals.length,
          media: avgNota,
          vfMediaNec: Math.round(avgVf * 100) / 100,
          vfEmRisco: item.vals.filter((v) => v > 5.0).length,
          vfRiscoAlto: item.vals.filter((v) => v > 6.0).length,
        };
      })
      .sort((a, b) => b.vfMediaNec - a.vfMediaNec || b.vfEmRisco - a.vfEmRisco);

    discPanel.innerHTML =
      discs32
        .map((d) => {
          const high = d.vfEmRisco > 0;
          return `
            <div class="p-3 rounded-xl bg-slate-900/70 border ${high ? 'border-amber-500/30' : 'border-slate-800'} flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs font-bold text-slate-100 truncate" title="${escapeHtml(d.nome)}">${escapeHtml(d.nome)}</div>
                <div class="text-[10px] text-slate-400 mt-0.5 truncate">${escapeHtml(d.cursoLabel)} · ${d.qtdAlunos} al. · méd ${fmtNum(d.media)}</div>
              </div>
              <div class="text-right shrink-0 font-mono-numbers">
                <div class="text-xs font-extrabold ${d.vfMediaNec > 5.0 ? 'text-rose-400' : d.vfMediaNec > 4.2 ? 'text-amber-300' : 'text-emerald-400'}">VF ${fmtNum(d.vfMediaNec)}</div>
                <div class="text-[10px] ${high ? 'text-amber-300 font-bold' : 'text-slate-500'}">${d.vfEmRisco} &gt; 5.00${d.vfRiscoAlto > 0 ? ` · ${d.vfRiscoAlto} &gt; 6.00` : ''}</div>
              </div>
            </div>
          `;
        })
        .join('') ||
      `<div class="col-span-full text-xs text-slate-400">Nenhuma disciplina do ${escapeHtml(currentSem)} com VE+VC pendente de VF para este filtro.</div>`;
  }

  refreshIcons();
}
