import { COURSE_CLASS_MAP, COURSE_TO_SE, SE_GROUPS, ACADEMIC_TRACKS } from '../config/constants.js';

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

export function sanitizeImageUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (s.startsWith('blob:') || s.startsWith('data:image/')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:') return parsed.href;
  } catch {
    return '';
  }
  return '';
}

export function r2(v) {
  return Math.round(Number(v) * 100) / 100;
}

export function fmtNum(val) {
  if (val === null || val === undefined || isNaN(val)) return '-';
  return Number(val).toFixed(2);
}

export function numOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : parseFloat(String(val).trim().replace(',', '.'));
  return Number.isNaN(n) ? null : Math.max(0, Math.min(10, r2(n)));
}

export function stripAccentsStr(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normStr(s) {
  return stripAccentsStr(s).trim().toUpperCase();
}

export function titleCaseWord(word) {
  return word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : '';
}

export function buildSemesterOrder(sem) {
  const parts = String(sem || '').split('.');
  const ano = parseInt(parts[0], 10);
  const per = parseInt(parts[1], 10);
  if (Number.isNaN(ano)) return 99;
  return ano * 2 - (per === 1 ? 1 : 0);
}

export const semOrder = buildSemesterOrder;

export function getNextSemesterCode(sem) {
  const parts = String(sem || '1.1').split('.');
  const ano = parseInt(parts[0], 10) || 1;
  const per = parseInt(parts[1], 10) || 1;
  return per === 1 ? `${ano}.2` : `${ano + 1}.1`;
}

export function getFirstNameInitial(nome) {
  const clean = String(nome || '').trim().replace(/^aluno\s*#?\d*\s*/i, '');
  const firstWord = (clean.split(/\s+/)[0] || String(nome || 'A')).trim();
  return (firstWord.charAt(0) || 'A').toUpperCase();
}

export function getAllowedSubturmasForSemester(sem) {
  const ord = buildSemesterOrder(sem);
  if (ord <= 2) return ['Turma A', 'Turma B'];
  if (ord <= 4) return ['Turma A', 'Turma B', 'Turma C'];
  return null;
}

export function getMaxCareerPrefsCount(vagasCount, rankedCount) {
  const v = Number(vagasCount) || 0;
  const r = Number(rankedCount) || 0;
  if (v <= 0) return 0;
  if (r <= 0) return Math.min(v, 10);
  return Math.max(1, Math.min(v, r));
}

export function normalizeVeItems(rawItems, fallbackVe = null) {
  const items = Array.isArray(rawItems)
    ? rawItems
        .slice(0, 7)
        .map((it) => ({
          nota: it && it.nota !== '' && it.nota !== null && it.nota !== undefined && !Number.isNaN(Number(it.nota))
            ? Math.max(0, Math.min(10, Math.round(Number(it.nota) * 100) / 100))
            : null,
          peso: it && it.peso !== '' && it.peso !== null && it.peso !== undefined && Number(it.peso) > 0
            ? Math.min(10, Math.round(Number(it.peso) * 100) / 100)
            : 1,
        }))
    : [];
  if (items.length === 0 && fallbackVe !== null && fallbackVe !== undefined && !Number.isNaN(Number(fallbackVe))) {
    items.push({ nota: Math.round(Number(fallbackVe) * 100) / 100, peso: 1 });
  }
  while (items.length < 2) items.push({ nota: null, peso: 1 });
  return items;
}

export function calcWeightedMve(veItems) {
  const valid = (Array.isArray(veItems) ? veItems : []).filter(
    (it) => it && it.nota !== null && it.nota !== undefined && !Number.isNaN(Number(it.nota))
  );
  if (!valid.length) return null;
  let wSum = 0;
  let totalW = 0;
  valid.forEach((it) => {
    const w = Number(it.peso) > 0 ? Number(it.peso) : 1;
    wSum += Number(it.nota) * w;
    totalW += w;
  });
  return totalW > 0 ? Math.round((wSum / totalW) * 100) / 100 : null;
}

export function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

export function getCourseBadge(curso) {
  const safeCurso = escapeHtml(curso);
  if (curso === 'SE3' || curso === SE_GROUPS.SE3.curso) {
    return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap bg-purple-500/20 text-purple-300 border border-purple-500/40">${safeCurso}</span>`;
  }
  if (curso === 'SE4' || curso === SE_GROUPS.SE4.curso) {
    return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap bg-rose-500/20 text-rose-300 border border-rose-500/40">${safeCurso}</span>`;
  }
  const cls = COURSE_CLASS_MAP[curso] || 'badge-computacao';
  const se = COURSE_TO_SE[curso];
  const seTag = se ? ` <span class="opacity-70 text-[10px]">· ${escapeHtml(se)}</span>` : '';
  return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${cls}">${safeCurso}${seTag}</span>`;
}

export function getVinculoBadge(vinculo) {
  let cls = 'badge-ativa';
  if (vinculo === 'Reserva') cls = 'badge-reserva';
  if (vinculo === 'CG') cls = 'badge-cg';
  return `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}">${escapeHtml(vinculo)}</span>`;
}

export function formatRankDeltaHtml(delta) {
  if (!delta) return `<span class="text-slate-500">=</span>`;
  if (delta > 0) return `<span class="text-emerald-400 font-bold">+${delta}</span>`;
  return `<span class="text-rose-400 font-bold">${delta}</span>`;
}

export function formatUpdatedAtLabel(isoStr) {
  if (!isoStr) return 'Atualizado: —';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return 'Atualizado: —';
  const dStr = dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const tStr = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `Atualizado em ${dStr} às ${tStr}`;
}

export function updateToggleButtons(containerId, activeMetric, activeClass = 'bg-blue-600') {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.querySelectorAll('button').forEach((btn) => {
    if (btn.getAttribute('data-metric') === activeMetric) {
      btn.className = `px-2.5 sm:px-3 py-1 text-xs font-bold rounded-lg ${activeClass} text-white transition inline-flex items-center gap-1`;
    } else {
      btn.className = 'px-2.5 sm:px-3 py-1 text-xs font-bold rounded-lg text-slate-400 hover:text-white transition inline-flex items-center gap-1';
    }
  });
}

export function classifyDisciplineTracks(nomeRaw) {
  const norm = stripAccentsStr(String(nomeRaw || '')).toUpperCase();
  const matched = [];
  ACADEMIC_TRACKS.forEach((tr) => {
    if (tr.keywords.some((kw) => norm.includes(kw))) matched.push(tr.id);
  });
  return matched;
}

export function getPrerequisiteTracksForSubject(nomeRaw) {
  const norm = stripAccentsStr(String(nomeRaw || '')).toUpperCase();
  const base = new Set(classifyDisciplineTracks(nomeRaw));
  if (norm.includes('ELETROMAGNETISMO') || norm.includes('COMUNICACOES') || norm.includes('TELECOMUNICACOES') || norm.includes('OPTIC')) {
    base.add('fisica_ondas');
    base.add('calculo');
  }
  if (norm.includes('MODELAGEM') || norm.includes('CONTROLE') || norm.includes('SINAIS') || norm.includes('DINAMICOS')) {
    base.add('calculo');
    base.add('algebra_prob');
    base.add('sinais_controle');
  }
  if (norm.includes('CIRCUITOS') || norm.includes('ELETRONICA') || norm.includes('CONVERSAO')) {
    base.add('circuitos_elo');
    base.add('fisica_ondas');
  }
  if (norm.includes('PROBABILISTIC') || norm.includes('ESTATISTICA') || norm.includes('INTELIGENCIA ARTIFICIAL') || norm.includes('AJUSTAMENTO') || norm.includes('CIENCIA DE DADOS')) {
    base.add('algebra_prob');
    base.add('calculo');
  }
  if (norm.includes('PROGRAMACAO') || norm.includes('ESTRUTURA DE DADOS') || norm.includes('REDES') || norm.includes('SISTEMAS OPERACIONAIS') || norm.includes('BANCO DE DADOS')) {
    base.add('computacao');
  }
  if (norm.includes('ESTRUTURAS') || norm.includes('SOLIDOS') || norm.includes('MAQUINAS') || norm.includes('CONCRETO') || norm.includes('FLUIDOS') || norm.includes('HIDRAULICA')) {
    base.add('mecanica_estruturas');
    base.add('fisica_ondas');
    base.add('calculo');
  }
  if (norm.includes('FISICO-QUIMICA') || norm.includes('FISICO QUIMICA') || norm.includes('TERMODINAMICA') || norm.includes('TRANSPORTE')) {
    base.add('quimica_materiais');
    base.add('fisica_ondas');
    base.add('calculo');
  }
  return [...base];
}

export function renderRankMedalHtml(rank, compact = false) {
  if (rank === 1) {
    return `<span class="inline-flex items-center gap-1 text-amber-300 font-extrabold"><i data-lucide="trophy" class="w-3.5 h-3.5 text-amber-400 shrink-0"></i>${compact ? '1º' : '1º'}</span>`;
  }
  if (rank === 2) {
    return `<span class="inline-flex items-center gap-1 text-slate-200 font-extrabold"><i data-lucide="medal" class="w-3.5 h-3.5 text-slate-300 shrink-0"></i>${compact ? '2º' : '2º'}</span>`;
  }
  if (rank === 3) {
    return `<span class="inline-flex items-center gap-1 text-amber-500 font-extrabold"><i data-lucide="medal" class="w-3.5 h-3.5 text-amber-600 shrink-0"></i>${compact ? '3º' : '3º'}</span>`;
  }
  return `#${rank}`;
}
