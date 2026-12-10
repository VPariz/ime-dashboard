import { escapeHtml, fmtNum, normStr, numOrNull, refreshIcons, semOrder } from '../utils/format.js';
import { parseLocalDatasetText } from '../utils/spreadsheet.js';
import { compressJsonToGzipBlob, setCachedTurmaDataset } from '../services/cache.js';
import {
  buildCleanPayloadForStorage,
  calcVfNecessaria,
  ensureSemesterInMetadata,
  getVfColorStyle,
  recomputeDisciplineEntry,
} from '../domain/academicCalc.js';
import { initSuperAdminPanel, setGestaoStatus } from './superAdmin.js';

function markGestaoDirty(ctx, isDirty = true) {
  ctx.gestaoState.dirty = isDirty;
  const b = document.getElementById('gestaoDirtyBadge');
  if (b) b.classList.toggle('hidden', !isDirty);
}

export function renderGestaoSelectors(ctx) {
  const { DATA, gestaoState } = ctx;
  const currentSem = ctx.currentSem;
  ensureSemesterInMetadata(DATA, currentSem);

  const pillsEl = document.getElementById('gestaoSemestrePills');
  if (pillsEl) {
    pillsEl.innerHTML = DATA.metadata.semestres
      .map((s) => {
        const isCurrent = s === currentSem;
        const isActive = s === gestaoState.selectedSemestre;
        const baseCls = isActive
          ? isCurrent
            ? 'bg-emerald-600 text-white border-emerald-500'
            : 'bg-blue-600 text-white border-blue-500'
          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800';
        const iconName = isCurrent ? 'unlock' : 'lock';
        return `<button type="button" data-gsem="${escapeHtml(
          s
        )}" class="gestao-sem-pill px-2.5 py-1 rounded-lg border font-bold text-xs transition flex items-center gap-1 ${baseCls}">
          <i data-lucide="${iconName}" class="w-3 h-3"></i>
          <span>${escapeHtml(s)}</span>
        </button>`;
      })
      .join('');
    pillsEl.querySelectorAll('.gestao-sem-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        gestaoState.selectedSemestre = btn.getAttribute('data-gsem');
        renderGestaoSelectors(ctx);
        renderGestaoGrid(ctx);
      });
    });
  }

  const sem = gestaoState.selectedSemestre;
  const discSel = document.getElementById('gestaoDisciplinaSelect');
  if (discSel) {
    const discs = [];
    const seen = new Set();
    DATA.alunos.forEach((a) => {
      (a.disciplinas || []).forEach((d) => {
        if (d.semestre !== sem) return;
        const k = `${d.codigo}||${d.nome}`;
        if (!seen.has(k)) {
          seen.add(k);
          discs.push({ key: k, codigo: d.codigo, nome: d.nome });
        }
      });
    });
    discs.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (!discs.some((d) => d.key === gestaoState.selectedDisciplinaKey)) {
      gestaoState.selectedDisciplinaKey = discs[0]?.key || '';
    }
    discSel.innerHTML = discs.length
      ? discs
          .map(
            (d) =>
              `<option value="${escapeHtml(d.key)}" ${
                d.key === gestaoState.selectedDisciplinaKey ? 'selected' : ''
              }>${escapeHtml(d.nome)} (${escapeHtml(d.codigo)})</option>`
          )
          .join('')
      : `<option value="">Nenhuma disciplina em ${escapeHtml(sem)}</option>`;
  }

  const aluSel = document.getElementById('gestaoAlunoSelect');
  if (aluSel) {
    const sortedAl = [...DATA.alunos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (!sortedAl.some((a) => String(a.numero) === String(gestaoState.selectedAlunoNum))) {
      gestaoState.selectedAlunoNum = sortedAl[0]?.numero || null;
    }
    aluSel.innerHTML = sortedAl
      .map(
        (a) =>
          `<option value="${Number(a.numero)}" ${
            String(a.numero) === String(gestaoState.selectedAlunoNum) ? 'selected' : ''
          }>${escapeHtml(a.nome)} (${escapeHtml(a.curso)})</option>`
      )
      .join('');
  }

  const newSubjCurso = document.getElementById('newSubjCurso');
  if (newSubjCurso) {
    newSubjCurso.innerHTML =
      '<option value="ALL">Toda a Turma (Comum)</option>' +
      (DATA.metadata.cursos || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  }
  const newStudCurso = document.getElementById('newStudCurso');
  if (newStudCurso) {
    newStudCurso.innerHTML = (DATA.metadata.cursos || [])
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('');
  }
  refreshIcons();
}

export function renderGestaoGrid(ctx) {
  const { DATA, gestaoState } = ctx;
  const currentSem = ctx.currentSem;
  const tbody = document.getElementById('gestaoGridBody');
  if (!tbody) return;

  const sem = gestaoState.selectedSemestre;
  const isEditable = sem === currentSem;
  document.getElementById('gestaoLockAlert')?.classList.toggle('hidden', isEditable);
  const lockSemSpan = document.getElementById('gestaoLockSemSpan');
  if (lockSemSpan) lockSemSpan.textContent = currentSem;

  const addSubjBtn = document.getElementById('btnGestaoAddSubjectToggle');
  if (addSubjBtn) addSubjBtn.disabled = !isEditable;
  const lblCurSemBtn = document.getElementById('lblGestaoCurSemBtn');
  if (lblCurSemBtn) lblCurSemBtn.textContent = currentSem;

  const q = normStr(gestaoState.search);
  const rows = [];
  const mainCol = document.getElementById('thGestaoMainCol');

  if (gestaoState.viewMode === 'disciplina') {
    if (mainCol) mainCol.textContent = 'Aluno / Curso';
    const [code, ...nameParts] = (gestaoState.selectedDisciplinaKey || '').split('||');
    const dName = nameParts.join('||');
    DATA.alunos.forEach((a) => {
      const entry = (a.disciplinas || []).find((d) => d.semestre === sem && d.codigo === code && (!dName || d.nome === dName));
      if (!entry) return;
      if (q && !normStr(`${a.nome} ${a.curso} ${a.numero}`).includes(q)) return;
      rows.push({ aluno: a, entry, label: a.nome, sub: `${a.curso} · Nº ${a.numero}` });
    });
    rows.sort((r1, r2) => r1.aluno.nome.localeCompare(r2.aluno.nome, 'pt-BR'));
  } else {
    if (mainCol) mainCol.textContent = 'Disciplina';
    const aluno = DATA.alunos.find((a) => String(a.numero) === String(gestaoState.selectedAlunoNum));
    if (aluno) {
      (aluno.disciplinas || [])
        .filter((d) => d.semestre === sem)
        .forEach((entry) => {
          if (q && !normStr(`${entry.nome} ${entry.codigo}`).includes(q)) return;
          rows.push({ aluno, entry, label: entry.nome, sub: `${entry.codigo} · ${entry.tipo || ''}` });
        });
    }
    rows.sort((r1, r2) => r1.entry.nome.localeCompare(r2.entry.nome, 'pt-BR'));
  }

  const praticaWrap = document.getElementById('gestaoPraticaToggleWrap');
  const praticaChk = document.getElementById('chkGestaoDisciplinaPratica');
  if (praticaWrap && praticaChk) {
    const showPraticaToggle = gestaoState.viewMode === 'disciplina' && rows.length > 0;
    praticaWrap.classList.toggle('hidden', !showPraticaToggle);
    if (showPraticaToggle) {
      praticaChk.checked = rows.every((r) => Boolean(r.entry.isPratica));
      praticaChk.disabled = !isEditable;
      praticaWrap.classList.toggle('opacity-50', !isEditable);
      praticaWrap.classList.toggle('cursor-not-allowed', !isEditable);
    }
  }

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-8 text-center text-slate-500">Nenhum registro encontrado para ${escapeHtml(
      sem
    )}.</td></tr>`;
    return;
  }

  const formatRowStatusHtml = (d) => {
    if (d.nf !== null) {
      const sitCls = d.situacao === 'Aprovado' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300';
      return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${sitCls}">${escapeHtml(d.situacao)}</span>`;
    }
    const vfInfo = calcVfNecessaria(d);
    if (vfInfo) {
      const vfStyle = getVfColorStyle(vfInfo);
      return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${vfStyle.pill}">${escapeHtml(
        vfInfo.label
      )}</span>`;
    }
    return `<span class="text-[11px] text-slate-400">Parcial (${fmtNum(d.notaEfetiva)})</span>`;
  };

  tbody.innerHTML = rows
    .map((row, idx) => {
      const d = row.entry;
      const isPrat = Boolean(d.isPratica);
      const disAttr = isEditable ? '' : 'disabled';
      const disVcVfAttr = isEditable && !isPrat ? '' : 'disabled';
      const editableCls =
        'excel-cell w-16 text-center font-mono-numbers text-xs py-1 px-1.5 rounded-lg border bg-slate-900 border-slate-700 text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500';
      const disabledCls =
        'excel-cell w-16 text-center font-mono-numbers text-xs py-1 px-1.5 rounded-lg border bg-slate-950/60 border-slate-800/70 text-slate-500 cursor-not-allowed';
      const inpCls = isEditable ? editableCls : disabledCls;
      const vcVfCls = isEditable && !isPrat ? editableCls : disabledCls;
      const vcVfPh = isPrat ? '—' : '';
      const praticaBadge = isPrat
        ? ' <span class="inline-block ml-1 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[9px] font-bold text-cyan-300 align-middle">Prática</span>'
        : '';

      return `
        <tr class="hover:bg-slate-900/40 transition" data-row-idx="${idx}">
          <td class="py-2 px-3">
            <div class="font-bold text-slate-100 text-xs">${escapeHtml(row.label)}${praticaBadge}</div>
            <div class="text-[10px] text-slate-400">${escapeHtml(row.sub)}</div>
          </td>
          <td class="py-1.5 px-1.5 text-center"><input type="number" step="0.01" min="0" max="10" ${disAttr} data-row="${idx}" data-field="ve" value="${
        d.ve ?? ''
      }" class="${inpCls}"></td>
          <td class="py-1.5 px-1.5 text-center"><input type="number" step="0.01" min="0" max="10" ${disVcVfAttr} data-row="${idx}" data-field="vc" value="${
        isPrat ? '' : d.vc ?? ''
      }" placeholder="${vcVfPh}" class="${vcVfCls}"></td>
          <td class="py-1.5 px-1.5 text-center"><input type="number" step="0.01" min="0" max="10" ${disVcVfAttr} data-row="${idx}" data-field="vf" value="${
        isPrat ? '' : d.vf ?? ''
      }" placeholder="${vcVfPh}" class="${vcVfCls}"></td>
          <td class="py-1.5 px-1.5 text-center"><input type="number" step="0.01" min="0" max="10" ${disAttr} data-row="${idx}" data-field="mve" value="${
        d.mve ?? ''
      }" class="${inpCls}"></td>
          <td class="py-1.5 px-1.5 text-center"><input type="number" step="0.01" min="0" max="10" ${disAttr} data-row="${idx}" data-field="nf" value="${
        d.nf ?? ''
      }" placeholder="${d.notaEfetiva !== null ? fmtNum(d.notaEfetiva) : '-'}" class="${inpCls}"></td>
          <td class="py-2 px-3 text-center" id="gestaoRowStatus_${idx}">${formatRowStatusHtml(d)}</td>
        </tr>
      `;
    })
    .join('');

  if (!isEditable) return;

  const recalcRowAndSave = (inp) => {
    const rIdx = parseInt(inp.getAttribute('data-row'), 10);
    const field = inp.getAttribute('data-field');
    const target = rows[rIdx]?.entry;
    if (!target) return;
    const val = numOrNull(inp.value);
    if (field === 'nf') {
      target._manualNf = val !== null;
      target.nf = val;
    } else {
      target[field] = val;
      if (field === 'vf' && val !== null) target._manualNf = false;
    }
    recomputeDisciplineEntry(target);
    // Atualiza base oficial quando editado pelo Gestor
    if (target._official) {
      target._official = {
        ...target._official,
        ve: target.ve,
        vc: target.vc,
        vf: target.vf,
        mve: target.mve,
        med: target.med,
        erp: target.erp,
        ero: target.ero,
        nf: target.nf,
        notaEfetiva: target.notaEfetiva,
        isParcial: target.isParcial,
        situacao: target.situacao,
        _manualNf: target._manualNf,
      };
      target._hasPersonalDraft = false;
    }
    if (field !== 'nf') {
      const nfCell = tbody.querySelector(`input[data-row="${rIdx}"][data-field="nf"]`);
      if (nfCell) {
        nfCell.value = target.nf ?? '';
        nfCell.placeholder = target.notaEfetiva !== null ? fmtNum(target.notaEfetiva) : '-';
      }
    }
    const statusCell = document.getElementById(`gestaoRowStatus_${rIdx}`);
    if (statusCell) statusCell.innerHTML = formatRowStatusHtml(target);
    markGestaoDirty(ctx, true);
    ctx.actions.recalculateFullDataset?.({ skipGestaoRender: true });
  };

  tbody.querySelectorAll('.excel-cell').forEach((inp) => {
    inp.addEventListener('change', () => recalcRowAndSave(inp));
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === 'ArrowUp') {
        e.preventDefault();
        recalcRowAndSave(inp);
        const rIdx = parseInt(inp.getAttribute('data-row'), 10);
        const field = inp.getAttribute('data-field');
        const nextIdx = e.key === 'ArrowUp' ? rIdx - 1 : rIdx + 1;
        const nextEl = tbody.querySelector(`input[data-row="${nextIdx}"][data-field="${field}"]`);
        if (nextEl) {
          nextEl.focus();
          nextEl.select();
        }
      }
    });
  });
}

function autoDetectMapping(headers) {
  const find = (patterns) =>
    headers.find((h) => {
      const n = normStr(h);
      return patterns.some((p) => (p instanceof RegExp ? p.test(n) : n === p || n.includes(p)));
    }) || '';
  return {
    numero: find([/^MATRICULA$/, /^NUMERO$/, /^NUM$/, /^ID$/, /^RA$/]),
    nome: find([/^NOME/, /ALUNO/, /ESTUDANTE/]),
    codigo: find([/^COD/, /^CODIGO/]),
    disciplina: find([/DISCIPLINA/, /MATERIA/, /ASIGNATURA/, /^NOME_DISC/]),
    semestre: find([/SEMESTRE/, /^SEM$/]),
    curso: find([/CURSO/, /ESPECIALIDADE/, /^ENG/]),
    vinculo: find([/VINCULO/, /CATEGORIA/]),
    ve: find([/^VE$/, /^NOTA_VE/, /AVALIACAO VE/]),
    vc: find([/^VC$/, /^NOTA_VC/, /AVALIACAO VC/]),
    vf: find([/^VF$/, /^NOTA_VF/, /PROVA FINAL/]),
    nf: find([/^NF$/, /^NOTA_FINAL/, /^MEDIA_FINAL/]),
    mve: find([/^MVE$/, /PRATICA/]),
  };
}

function loadImportSheetRows(ctx, sheetName) {
  const { gestaoState } = ctx;
  const wb = gestaoState.importWorkbook;
  if (!wb || !window.XLSX) return;
  gestaoState.importSheetName = sheetName;
  const sheet = wb.Sheets[sheetName];
  const rows = window.XLSX.utils.sheet_to_json(sheet, { defval: '' });
  gestaoState.importRows = rows;
  const headers = rows.length ? Object.keys(rows[0]) : [];
  gestaoState.importHeaders = headers;

  const autoMap = autoDetectMapping(headers);
  const optionsHtml =
    '<option value="">-- Ignorar --</option>' +
    headers.map((h) => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`).join('');
  document.querySelectorAll('.imp-col-map').forEach((sel) => {
    const k = sel.getAttribute('data-map');
    sel.innerHTML = optionsHtml;
    if (autoMap[k]) sel.value = autoMap[k];
  });

  const previewWrap = document.getElementById('impPreviewTableWrap');
  if (previewWrap) {
    if (!rows.length) {
      previewWrap.innerHTML = '<div class="p-4 text-slate-400 text-xs">Planilha vazia.</div>';
    } else {
      const sample = rows.slice(0, 5);
      previewWrap.innerHTML = `
        <table class="w-full text-left border-collapse">
          <thead class="bg-slate-900 text-slate-300"><tr>${headers
            .map((h) => `<th class="py-1.5 px-2.5 border-b border-slate-800 whitespace-nowrap">${escapeHtml(h)}</th>`)
            .join('')}</tr></thead>
          <tbody class="divide-y divide-slate-800/60">${sample
            .map(
              (r) =>
                `<tr>${headers
                  .map((h) => `<td class="py-1.5 px-2.5 whitespace-nowrap text-slate-300">${escapeHtml(r[h])}</td>`)
                  .join('')}</tr>`
            )
            .join('')}</tbody>
        </table>
      `;
    }
  }
  const report = document.getElementById('impMatchReport');
  if (report) {
    report.textContent = `${rows.length} linhas detectadas na aba "${sheetName}". Apenas linhas de ${ctx.currentSem} (ou sem coluna Semestre) serão aplicadas.`;
  }
}

export function initGestaoTab(ctx) {
  const { DATA, sessionMeta, gestaoState, userRole, isSuperAdmin, activeTurma } = ctx;
  if (gestaoState.initialized) {
    renderGestaoSelectors(ctx);
    renderGestaoGrid(ctx);
    return;
  }
  gestaoState.initialized = true;

  const rolePill = document.getElementById('gestaoRolePill');
  if (rolePill) {
    rolePill.textContent =
      userRole === 'super_admin' ? 'Admin Geral' : userRole === 'gestor' ? 'Admin da Turma' : 'Simulação Local';
  }
  const lockPill = document.getElementById('gestaoSemestreLockPill');
  if (lockPill) lockPill.textContent = `Semestre Editável: ${ctx.currentSem}`;
  const impLbl = document.getElementById('impSemAtualLabel');
  if (impLbl) impLbl.textContent = ctx.currentSem;
  if (sessionMeta.mode !== 'supabase') {
    const pubLbl = document.getElementById('btnGestaoPublishLabel');
    if (pubLbl) pubLbl.textContent = 'Aplicar & Exportar';
  }

  initSuperAdminPanel(ctx, { markGestaoDirty: (d) => markGestaoDirty(ctx, d) });
  renderGestaoSelectors(ctx);
  renderGestaoGrid(ctx);

  document.querySelectorAll('.gestao-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-gmode');
      gestaoState.viewMode = mode;
      document.querySelectorAll('.gestao-mode-btn').forEach((b) => {
        const active = b.getAttribute('data-gmode') === mode;
        b.className = active
          ? 'gestao-mode-btn active px-2.5 py-1 rounded-lg bg-blue-600 text-white transition'
          : 'gestao-mode-btn px-2.5 py-1 rounded-lg text-slate-400 hover:text-white transition';
      });
      document.getElementById('gestaoDisciplinaSelect')?.classList.toggle('hidden', mode !== 'disciplina');
      document.getElementById('gestaoAlunoSelect')?.classList.toggle('hidden', mode !== 'aluno');
      renderGestaoGrid(ctx);
    });
  });

  document.getElementById('gestaoDisciplinaSelect')?.addEventListener('change', (e) => {
    gestaoState.selectedDisciplinaKey = e.target.value;
    renderGestaoGrid(ctx);
  });

  document.getElementById('chkGestaoDisciplinaPratica')?.addEventListener('change', (e) => {
    if (gestaoState.selectedSemestre !== ctx.currentSem || gestaoState.viewMode !== 'disciplina') {
      renderGestaoGrid(ctx);
      return;
    }
    const [code, ...nameParts] = (gestaoState.selectedDisciplinaKey || '').split('||');
    const dName = nameParts.join('||');
    if (!code) return;
    const nextPratica = Boolean(e.target.checked);
    let affected = 0;

    DATA.alunos.forEach((a) => {
      (a.disciplinas || []).forEach((d) => {
        if (d.semestre !== ctx.currentSem || d.codigo !== code || (dName && d.nome !== dName)) return;
        d.isPratica = nextPratica;
        d._manualNf = false;
        if (nextPratica) {
          d.vc = null;
          d.vf = null;
          d.med = null;
          if (d.mve === null && d.ve !== null) d.mve = d.ve;
        } else if (d.ve === null && d.mve !== null) {
          d.ve = d.mve;
        }
        recomputeDisciplineEntry(d);
        affected++;
      });
    });

    if (affected > 0) {
      markGestaoDirty(ctx, true);
      ctx.actions.recalculateFullDataset?.();
      const label = dName || code;
      setGestaoStatus(
        nextPratica
          ? `Disciplina "${label}" marcada como Prática (somente VE/MVE) para ${affected} aluno(s) em ${ctx.currentSem}.`
          : `Disciplina "${label}" alterada para avaliação padrão (VE + VC + VF) para ${affected} aluno(s) em ${ctx.currentSem}.`,
        'ok'
      );
    }
  });

  document.getElementById('gestaoAlunoSelect')?.addEventListener('change', (e) => {
    gestaoState.selectedAlunoNum = e.target.value;
    renderGestaoGrid(ctx);
  });
  document.getElementById('gestaoSearchInput')?.addEventListener('input', (e) => {
    gestaoState.search = e.target.value;
    renderGestaoGrid(ctx);
  });

  document.getElementById('btnGestaoAddSubjectToggle')?.addEventListener('click', () => {
    document.getElementById('gestaoAddSubjectForm')?.classList.toggle('hidden');
  });
  document.getElementById('btnGestaoAddStudentToggle')?.addEventListener('click', () => {
    document.getElementById('gestaoAddStudentForm')?.classList.toggle('hidden');
  });

  document.getElementById('gestaoAddSubjectForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const codigo = (document.getElementById('newSubjCodigo')?.value || '').trim();
    const nome = (document.getElementById('newSubjNome')?.value || '').trim().toUpperCase();
    const targetCurso = document.getElementById('newSubjCurso')?.value || 'ALL';
    const tipoRaw = document.getElementById('newSubjTipo')?.value || 'Profissional';
    if (!codigo || !nome) return;

    const isMil = tipoRaw === 'Militar';
    const isPrat = tipoRaw === 'Prática';
    const tipo = isPrat ? 'Profissional' : tipoRaw;
    let count = 0;

    DATA.alunos.forEach((a) => {
      if (targetCurso !== 'ALL' && a.curso !== targetCurso) return;
      const already = (a.disciplinas || []).some((d) => d.semestre === ctx.currentSem && d.codigo === codigo);
      if (already) return;
      a.disciplinas = a.disciplinas || [];
      a.disciplinas.push({
        semestre: ctx.currentSem,
        semestreOrdem: semOrder(ctx.currentSem),
        disciplina: `${nome} (${codigo})`,
        nome,
        codigo,
        grupoEquivalente: nome,
        tipo,
        ciclo: isMil ? 'Militar' : tipo,
        militar: isMil,
        ve: null,
        vc: null,
        vf: null,
        med: null,
        erp: null,
        ero: null,
        nf: null,
        notaEfetiva: null,
        isParcial: true,
        isPratica: isPrat,
        mve: null,
        situacao: 'Em Andamento (Parcial)',
        mediaTurma: null,
        delta: null,
      });
      count++;
    });

    gestaoState.selectedSemestre = ctx.currentSem;
    gestaoState.selectedDisciplinaKey = `${codigo}||${nome}`;
    markGestaoDirty(ctx, true);
    ctx.actions.recalculateFullDataset?.();
    e.target.reset();
    document.getElementById('gestaoAddSubjectForm')?.classList.add('hidden');
    setGestaoStatus(`Disciplina "${nome}" adicionada em ${ctx.currentSem} para ${count} aluno(s).`, 'ok');
  });

  document.getElementById('gestaoAddStudentForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const numero = parseInt(document.getElementById('newStudNumero')?.value, 10);
    const nome = (document.getElementById('newStudNome')?.value || '').trim().toUpperCase();
    const curso = document.getElementById('newStudCurso')?.value || DATA.metadata.cursos?.[0] || 'Computação';
    const vinculo = document.getElementById('newStudVinculo')?.value || 'Ativa';
    if (!numero || !nome) return;
    if (DATA.alunos.some((a) => Number(a.numero) === numero)) {
      setGestaoStatus(`Já existe um aluno com matrícula ${numero}.`, 'warn');
      return;
    }
    DATA.alunos.push({
      numero,
      nome,
      curso,
      cg: vinculo === 'CG',
      reserva: vinculo === 'Reserva',
      vinculo,
      mediaGraduacao: 0,
      mediaGeral: 0,
      mediaMilitar: vinculo === 'CG' ? null : 0,
      media32: null,
      concluidas: 0,
      matriculadas: 0,
      totalDisciplinas: 0,
      maiorNota: 0,
      menorNota: 0,
      evolucao: [],
      disciplinas: [],
      rankGraduacao: DATA.alunos.length + 1,
      rankGeral: DATA.alunos.length + 1,
      rankCurso: 1,
    });
    gestaoState.selectedAlunoNum = numero;
    markGestaoDirty(ctx, true);
    ctx.actions.recalculateFullDataset?.();
    e.target.reset();
    document.getElementById('gestaoAddStudentForm')?.classList.add('hidden');
    setGestaoStatus(`Aluno "${nome}" adicionado em ${curso}.`, 'ok');
  });

  document.getElementById('btnGestaoDownloadModel')?.addEventListener('click', () => {
    if (!window.XLSX) {
      setGestaoStatus('Biblioteca Excel (SheetJS) não carregada.', 'err');
      return;
    }
    const rows = [];
    DATA.alunos.forEach((a) => {
      (a.disciplinas || [])
        .filter((d) => d.semestre === ctx.currentSem)
        .forEach((d) => {
          rows.push({
            Matricula: a.numero,
            Nome: a.nome,
            Curso: a.curso,
            Vinculo: a.vinculo,
            Semestre: d.semestre,
            Codigo: d.codigo,
            Disciplina: d.nome,
            VE: d.ve ?? '',
            VC: d.vc ?? '',
            VF: d.vf ?? '',
            MVE: d.mve ?? '',
            NF: d.nf ?? '',
            Situacao: d.situacao || '',
          });
        });
    });
    const ws = window.XLSX.utils.json_to_sheet(rows);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, `Notas_${ctx.currentSem}`);
    window.XLSX.writeFile(wb, `modelo_notas_${activeTurma.id || 'turma'}_${ctx.currentSem}.xlsx`);
  });

  document.getElementById('btnGestaoExportJson')?.addEventListener('click', () => {
    const payload = buildCleanPayloadForStorage(DATA, ctx.currentSem, activeTurma);
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `data_${activeTurma.id || 'turma'}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  document.getElementById('btnGestaoPublish')?.addEventListener('click', async () => {
    ctx.actions.recalculateFullDataset?.();
    if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb) {
      markGestaoDirty(ctx, false);
      setGestaoStatus(
        'Recalculado e aplicado no painel (Modo Demo/Local). Use "Baixar data.json" para guardar o arquivo atualizado.',
        'ok'
      );
      return;
    }
    const btn = document.getElementById('btnGestaoPublish');
    const lbl = document.getElementById('btnGestaoPublishLabel');
    const prev = lbl ? lbl.textContent : 'Salvar no Supabase';
    if (btn) btn.disabled = true;
    if (lbl) lbl.textContent = 'Enviando...';
    try {
      const payload = buildCleanPayloadForStorage(DATA, ctx.currentSem, activeTurma);
      const packed = await compressJsonToGzipBlob(payload);
      let uploadedPath = sessionMeta.storagePath;
      let usedGzip = false;

      if (packed.compressed) {
        const gzPath = sessionMeta.storagePath.endsWith('.gz')
          ? sessionMeta.storagePath
          : `${sessionMeta.storagePath}.gz`;
        const { error: gzErr } = await sessionMeta.sb.storage
          .from(sessionMeta.bucket)
          .upload(gzPath, packed.blob, { upsert: true, contentType: 'application/gzip' });
        if (!gzErr) {
          uploadedPath = gzPath;
          usedGzip = true;
        }
      }

      if (!usedGzip) {
        const rawBlob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
        const { error } = await sessionMeta.sb.storage
          .from(sessionMeta.bucket)
          .upload(sessionMeta.storagePath, rawBlob, { upsert: true, contentType: 'application/json' });
        if (error) throw new Error(error.message);
      }

      try {
        const { data: newTs } = await sessionMeta.sb.rpc('bump_my_turma_version', { p_turma_id: activeTurma.id });
        if (newTs) {
          activeTurma.updated_at = newTs;
          DATA.metadata.updatedAt = newTs;
          setCachedTurmaDataset(activeTurma.id, newTs, payload);
          ctx.actions.syncUpdatedAtBadge?.();
        }
      } catch {}

      try {
        const tname = payload.metadata?.turma || activeTurma.nome || activeTurma.id;
        const nowIso = new Date().toISOString();
        const discCourseMap = new Map();
        (payload.alunos || []).forEach((al) => {
          const cName = String(al.curso || '').trim();
          if (!cName) return;
          (al.disciplinas || []).forEach((ad) => {
            const k = `${ad.semestre || ''}||${ad.codigo || ''}`;
            if (!discCourseMap.has(k)) discCourseMap.set(k, new Set());
            discCourseMap.get(k).add(cName);
          });
        });
        const statRows = (payload.disciplinas || [])
          .filter((d) => d.semestre && d.codigo)
          .map((d) => {
            const cs = [...(discCourseMap.get(`${d.semestre}||${d.codigo}`) || [])].sort();
            const cLbl = d.militar
              ? 'Militar'
              : cs.length === 1
              ? cs[0]
              : cs.length >= 2 && cs.length <= 4
              ? cs.join(', ')
              : cs.length > 4
              ? 'Básico / Comum'
              : d.ciclo || 'Básico';
            return {
              turma_id: activeTurma.id,
              turma_nome: tname,
              semestre: String(d.semestre),
              codigo: String(d.codigo),
              nome: String(d.nome || ''),
              grupo_equivalente: String(d.grupoEquivalente || d.nome || ''),
              curso_label: cLbl,
              militar: Boolean(d.militar),
              is_parcial: Boolean(d.isParcial),
              qtd_alunos: Number(d.qtdAlunos) || 0,
              media: d.media ?? null,
              desvio_padrao: d.desvioPadrao ?? null,
              menor_nota: d.menorNota ?? null,
              maior_nota: d.maiorNota ?? null,
              taxa_aprovacao_direta: d.taxaAprovacaoDireta ?? null,
              correlacoes: Array.isArray(d.correlacoes) ? d.correlacoes : [],
              updated_at: nowIso,
            };
          });
        if (statRows.length > 0) {
          const { error: statErr } = await sessionMeta.sb
            .from('turma_disciplina_stats')
            .upsert(statRows, { onConflict: 'turma_id,semestre,codigo' });
          if (statErr && /taxa_aprovacao_direta|correlacoes|curso_label/i.test(statErr.message || '')) {
            const fallbackRows = statRows.map((r) => {
              const copy = { ...r };
              if (/taxa_aprovacao_direta/i.test(statErr.message)) delete copy.taxa_aprovacao_direta;
              if (/correlacoes/i.test(statErr.message)) delete copy.correlacoes;
              if (/curso_label/i.test(statErr.message)) delete copy.curso_label;
              return copy;
            });
            await sessionMeta.sb
              .from('turma_disciplina_stats')
              .upsert(fallbackRows, { onConflict: 'turma_id,semestre,codigo' });
          }
        }
      } catch {}

      markGestaoDirty(ctx, false);
      const kbFinal = (packed.finalBytes / 1024).toFixed(0);
      const kbRaw = (packed.rawBytes / 1024).toFixed(0);
      const sizeNote = usedGzip ? ` (${kbFinal} KB gzip vs ${kbRaw} KB JSON)` : ` (${kbRaw} KB)`;
      setGestaoStatus(`Dataset publicado em "${uploadedPath}"${sizeNote} sem vazar rascunhos pessoais.`, 'ok');
    } catch (err) {
      setGestaoStatus(
        `Erro ao publicar no Supabase (verifique se sua conta é Gestor/Super Admin desta turma): ${err.message}`,
        'err'
      );
    } finally {
      if (btn) btn.disabled = false;
      if (lbl) lbl.textContent = prev;
    }
  });

  // Multi-Format File Importer (.xlsx, .xls, .csv, .ods, .json, .js)
  const impInput = document.getElementById('gestaoImportFileInput');
  const impWs = document.getElementById('gestaoImportWorkspace');
  const sheetSel = document.getElementById('impSheetSelect');

  document.getElementById('btnImpCancel')?.addEventListener('click', () => {
    impWs?.classList.add('hidden');
    gestaoState.importWorkbook = null;
    gestaoState.importJsonPayload = null;
    if (impInput) impInput.value = '';
  });

  sheetSel?.addEventListener('change', (e) => loadImportSheetRows(ctx, e.target.value));

  impInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    const sumEl = document.getElementById('impFileSummary');
    if (sumEl) sumEl.textContent = `Arquivo: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;

    if (ext === 'json' || ext === 'js') {
      const txt = await file.text();
      try {
        const parsed = parseLocalDatasetText(txt);
        gestaoState.importFileType = 'json';
        gestaoState.importJsonPayload = parsed;
        document.getElementById('impSpreadsheetMapper')?.classList.add('hidden');
        document.getElementById('impJsonOptions')?.classList.remove('hidden');
        const prevWrap = document.getElementById('impPreviewTableWrap');
        if (prevWrap) prevWrap.innerHTML = '';
        sheetSel?.classList.add('hidden');
        document.getElementById('impSheetSelectLabel')?.classList.add('hidden');
        const infoEl = document.getElementById('impJsonInfo');
        if (infoEl) {
          infoEl.textContent = `Dataset estruturado detectado: ${parsed.alunos.length} alunos e ${
            (parsed.disciplinas || []).length
          } disciplinas. Apenas notas de ${ctx.currentSem} serão mescladas (trava ativa).`;
        }
        document.getElementById('impSaFullReplaceWrap')?.classList.toggle('hidden', !isSuperAdmin);
        const rep = document.getElementById('impMatchReport');
        if (rep) rep.textContent = 'Pronto para aplicar importação JSON.';
        impWs?.classList.remove('hidden');
      } catch (err) {
        setGestaoStatus(`Erro ao ler JSON/JS: ${err.message}`, 'err');
      }
      return;
    }

    if (!window.XLSX) {
      setGestaoStatus('SheetJS (xlsx) ainda não carregado. Verifique sua conexão.', 'err');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const wb = window.XLSX.read(buf, { type: 'array' });
      gestaoState.importFileType = 'sheet';
      gestaoState.importWorkbook = wb;
      document.getElementById('impSpreadsheetMapper')?.classList.remove('hidden');
      document.getElementById('impJsonOptions')?.classList.add('hidden');

      const names = wb.SheetNames || [];
      if (sheetSel) {
        sheetSel.innerHTML = names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
        const showMulti = names.length > 1;
        sheetSel.classList.toggle('hidden', !showMulti);
        document.getElementById('impSheetSelectLabel')?.classList.toggle('hidden', !showMulti);
      }
      if (names.length > 0) loadImportSheetRows(ctx, names[0]);
      impWs?.classList.remove('hidden');
    } catch (err) {
      setGestaoStatus(`Não foi possível ler a planilha: ${err.message}`, 'err');
    }
  });

  document.getElementById('btnImpApply')?.addEventListener('click', () => {
    const currentSem = ctx.currentSem;
    if (gestaoState.importFileType === 'json' && gestaoState.importJsonPayload) {
      const src = gestaoState.importJsonPayload;
      const fullReplace = isSuperAdmin && document.getElementById('impSaFullReplace')?.checked;
      if (fullReplace) {
        DATA.alunos = structuredClone(src.alunos);
        DATA.disciplinas = structuredClone(src.disciplinas || []);
        if (src.metadata?.cursos?.length) DATA.metadata.cursos = [...src.metadata.cursos];
        if (src.metadata?.semestres?.length) DATA.metadata.semestres = [...src.metadata.semestres];
        markGestaoDirty(ctx, true);
        ctx.actions.recalculateFullDataset?.();
        impWs?.classList.add('hidden');
        setGestaoStatus(
          `Dataset completo substituído pelo Super Admin (${DATA.alunos.length} alunos). Clique em "Salvar no Supabase" para publicar.`,
          'ok'
        );
        return;
      }

      const overwriteNulls = Boolean(document.getElementById('impJsonOverwriteNulls')?.checked);
      const gradeFields = ['ve', 'vc', 'vf', 'mve', 'med', 'erp', 'ero', 'nf', 'notaEfetiva'];
      let updatedEntries = 0;
      let preservedFields = 0;
      const alunoMapByNum = new Map(DATA.alunos.map((a) => [String(a.numero), a]));
      const alunoMapByName = new Map(DATA.alunos.map((a) => [normStr(a.nome), a]));

      src.alunos.forEach((sa) => {
        const target = alunoMapByNum.get(String(sa.numero)) || alunoMapByName.get(normStr(sa.nome));
        if (!target) return;
        (sa.disciplinas || [])
          .filter((d) => d.semestre === currentSem)
          .forEach((sd) => {
            target.disciplinas = target.disciplinas || [];
            const idx = target.disciplinas.findIndex((td) => td.semestre === currentSem && td.codigo === sd.codigo);
            if (idx >= 0) {
              const cur = target.disciplinas[idx];
              const inc = structuredClone(sd);
              const merged = structuredClone(cur);
              ['disciplina', 'nome', 'grupoEquivalente', 'tipo', 'ciclo', 'semestre', 'semestreOrdem', 'codigo'].forEach(
                (k) => {
                  if (inc[k] !== undefined && inc[k] !== null && inc[k] !== '') merged[k] = inc[k];
                }
              );
              if (typeof inc.militar === 'boolean') merged.militar = inc.militar;
              if (typeof inc.isPratica === 'boolean') {
                if (overwriteNulls || inc.isPratica === true || numOrNull(inc.vc) !== null || numOrNull(inc.vf) !== null) {
                  merged.isPratica = inc.isPratica;
                }
              }
              gradeFields.forEach((f) => {
                const incVal = numOrNull(inc[f]);
                const curVal = numOrNull(cur[f]);
                if (overwriteNulls) merged[f] = incVal;
                else if (incVal !== null) merged[f] = incVal;
                else if (curVal !== null) {
                  merged[f] = curVal;
                  preservedFields++;
                } else merged[f] = null;
              });
              if (numOrNull(inc.nf) !== null && numOrNull(merged.vf) === null && !merged.isPratica) {
                merged._manualNf = true;
              } else if (overwriteNulls && numOrNull(inc.nf) === null) {
                merged._manualNf = false;
              }
              recomputeDisciplineEntry(merged);
              target.disciplinas[idx] = merged;
            } else {
              const created = structuredClone(sd);
              if (numOrNull(created.nf) !== null && numOrNull(created.vf) === null && !created.isPratica) {
                created._manualNf = true;
              }
              recomputeDisciplineEntry(created);
              target.disciplinas.push(created);
            }
            updatedEntries++;
          });
      });

      markGestaoDirty(ctx, true);
      ctx.actions.recalculateFullDataset?.();
      impWs?.classList.add('hidden');
      if (impInput) impInput.value = '';
      const preservedMsg =
        !overwriteNulls && preservedFields > 0
          ? ` (${preservedFields} campo(s) preenchido(s) preservado(s) contra sobrescrita por vazio).`
          : '.';
      setGestaoStatus(
        `Importação JSON aplicada: ${updatedEntries} registros atualizados em ${currentSem}${preservedMsg}`,
        'ok'
      );
      return;
    }

    const rows = gestaoState.importRows || [];
    if (!rows.length) return;
    const map = {};
    document.querySelectorAll('.imp-col-map').forEach((sel) => {
      map[sel.getAttribute('data-map')] = sel.value;
    });
    if (!map.numero && !map.nome) {
      setGestaoStatus('Mapeie ao menos Matrícula ou Nome do Aluno para importar.', 'warn');
      return;
    }
    if (!map.codigo && !map.disciplina) {
      setGestaoStatus('Mapeie ao menos Código ou Nome da Disciplina para importar.', 'warn');
      return;
    }

    const createSubj = document.getElementById('impCreateMissingSubjects')?.checked;
    const createStud = document.getElementById('impCreateMissingStudents')?.checked;
    let updated = 0;
    let skippedLockedSem = 0;
    let skippedNotFound = 0;

    rows.forEach((r) => {
      if (map.semestre && String(r[map.semestre] ?? '').trim() !== '') {
        const rowSem = String(r[map.semestre]).trim();
        if (rowSem !== currentSem) {
          skippedLockedSem++;
          return;
        }
      }
      const numVal = map.numero ? String(r[map.numero] ?? '').trim() : '';
      const nameVal = map.nome ? String(r[map.nome] ?? '').trim() : '';
      if (!numVal && !nameVal) return;

      let aluno =
        (numVal && DATA.alunos.find((a) => String(a.numero) === numVal)) ||
        (nameVal && DATA.alunos.find((a) => normStr(a.nome) === normStr(nameVal)));

      if (!aluno && createStud && nameVal) {
        const newNum = parseInt(numVal, 10) || 99000 + DATA.alunos.length + 1;
        const cursoVal =
          (map.curso ? String(r[map.curso] ?? '').trim() : '') || DATA.metadata.cursos?.[0] || 'Computação';
        const vincVal = (map.vinculo ? String(r[map.vinculo] ?? '').trim() : '') || 'Ativa';
        aluno = {
          numero: newNum,
          nome: nameVal.toUpperCase(),
          curso: DATA.metadata.cursos.includes(cursoVal) ? cursoVal : DATA.metadata.cursos?.[0] || 'Computação',
          cg: vincVal === 'CG',
          reserva: vincVal === 'Reserva',
          vinculo: ['Ativa', 'Reserva', 'CG'].includes(vincVal) ? vincVal : 'Ativa',
          mediaGraduacao: 0,
          mediaGeral: 0,
          mediaMilitar: vincVal === 'CG' ? null : 0,
          media32: null,
          concluidas: 0,
          matriculadas: 0,
          totalDisciplinas: 0,
          maiorNota: 0,
          menorNota: 0,
          evolucao: [],
          disciplinas: [],
          rankGraduacao: DATA.alunos.length + 1,
          rankGeral: DATA.alunos.length + 1,
          rankCurso: 1,
        };
        DATA.alunos.push(aluno);
      }
      if (!aluno) {
        skippedNotFound++;
        return;
      }

      const codVal = map.codigo ? String(r[map.codigo] ?? '').trim() : '';
      const discNameRaw = map.disciplina ? String(r[map.disciplina] ?? '').trim() : '';
      if (!codVal && !discNameRaw) {
        skippedNotFound++;
        return;
      }

      aluno.disciplinas = aluno.disciplinas || [];
      let entry = aluno.disciplinas.find(
        (d) =>
          d.semestre === currentSem &&
          ((codVal && d.codigo === codVal) || (discNameRaw && normStr(d.nome) === normStr(discNameRaw)))
      );

      if (!entry && createSubj) {
        const finalName = (discNameRaw || codVal).toUpperCase();
        const finalCod = codVal || normStr(finalName).slice(0, 6).replace(/\s+/g, '');
        const isPrat = Boolean(map.mve && numOrNull(r[map.mve]) !== null);
        entry = {
          semestre: currentSem,
          semestreOrdem: semOrder(currentSem),
          disciplina: `${finalName} (${finalCod})`,
          nome: finalName,
          codigo: finalCod,
          grupoEquivalente: finalName,
          tipo: 'Profissional',
          ciclo: 'Profissional',
          militar: false,
          ve: null,
          vc: null,
          vf: null,
          med: null,
          erp: null,
          ero: null,
          nf: null,
          notaEfetiva: null,
          isParcial: true,
          isPratica: isPrat,
          mve: null,
          situacao: 'Em Andamento (Parcial)',
          mediaTurma: null,
          delta: null,
        };
        aluno.disciplinas.push(entry);
      }
      if (!entry) {
        skippedNotFound++;
        return;
      }

      if (map.ve && String(r[map.ve] ?? '').trim() !== '') entry.ve = numOrNull(r[map.ve]);
      if (map.vc && String(r[map.vc] ?? '').trim() !== '') entry.vc = numOrNull(r[map.vc]);
      if (map.vf && String(r[map.vf] ?? '').trim() !== '') {
        entry.vf = numOrNull(r[map.vf]);
        entry._manualNf = false;
      }
      if (map.mve && String(r[map.mve] ?? '').trim() !== '') entry.mve = numOrNull(r[map.mve]);
      if (map.nf && String(r[map.nf] ?? '').trim() !== '') {
        const nfVal = numOrNull(r[map.nf]);
        if (nfVal !== null) {
          entry.nf = nfVal;
          entry._manualNf = true;
        }
      }
      recomputeDisciplineEntry(entry);
      updated++;
    });

    markGestaoDirty(ctx, true);
    ctx.actions.recalculateFullDataset?.();
    impWs?.classList.add('hidden');
    setGestaoStatus(
      `Importação aplicada em ${currentSem}: ${updated} nota(s) atualizada(s)` +
        (skippedLockedSem ? ` · ${skippedLockedSem} linha(s) de semestres fechados ignoradas` : '') +
        (skippedNotFound ? ` · ${skippedNotFound} sem correspondência.` : '.'),
      updated > 0 ? 'ok' : 'warn'
    );
  });
}
