import { escapeHtml, fmtNum } from '../utils/format.js';

export function bindQuickSearch(ctx) {
  const globalSearchInput = document.getElementById('globalSearchInput');
  const quickSearchResults = document.getElementById('quickSearchResults');

  if (globalSearchInput && quickSearchResults) {
    globalSearchInput.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      if (!q) {
        quickSearchResults.classList.add('hidden');
        return;
      }

      const matches = ctx.DATA.alunos
        .filter((a) => ctx.isStudentFichaVisible(a) && ctx.matchesStudentSearch(a, q))
        .slice(0, 8);

      if (matches.length === 0) {
        quickSearchResults.innerHTML = '<div class="px-3 py-2 text-slate-500 text-xs">Nenhum aluno encontrado</div>';
      } else {
        quickSearchResults.innerHTML = matches
          .map(
            (a) => `
          <div class="px-3 py-2 hover:bg-slate-800 cursor-pointer flex items-center justify-between text-xs" data-open-student="${Number(a.numero)}">
            <div class="min-w-0">
              <span class="font-bold text-white truncate">${escapeHtml(ctx.getStudentDisplayName(a, { showSelfPrivacyHint: true }))}</span>
              <span class="text-slate-400 text-[10px] ml-1.5">${escapeHtml(a.curso)}</span>
            </div>
            <span class="font-bold text-blue-400 font-mono-numbers shrink-0">${fmtNum(a.mediaGraduacao)}</span>
          </div>
        `
          )
          .join('');
        quickSearchResults.querySelectorAll('[data-open-student]').forEach((item) => {
          item.addEventListener('click', () => {
            const num = Number(item.getAttribute('data-open-student'));
            quickSearchResults.classList.add('hidden');
            if (Number.isFinite(num)) ctx.actions.openStudentModal?.(num);
          });
        });
      }
      quickSearchResults.classList.remove('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!globalSearchInput.contains(e.target) && !quickSearchResults.contains(e.target)) {
        quickSearchResults.classList.add('hidden');
      }
    });
  }

  const btnMobileSearchToggle = document.getElementById('btnMobileSearchToggle');
  const mobileSearchDrawer = document.getElementById('mobileSearchDrawer');
  const btnCloseMobileSearch = document.getElementById('btnCloseMobileSearch');
  const mobileSearchInput = document.getElementById('mobileSearchInput');
  const mobileSearchResults = document.getElementById('mobileSearchResults');

  if (btnMobileSearchToggle && mobileSearchDrawer) {
    btnMobileSearchToggle.addEventListener('click', () => {
      const isHidden = mobileSearchDrawer.classList.contains('hidden');
      if (isHidden) {
        mobileSearchDrawer.classList.remove('hidden');
        if (mobileSearchInput) {
          mobileSearchInput.value = '';
          mobileSearchInput.focus();
        }
        if (mobileSearchResults) {
          mobileSearchResults.textContent = '';
          mobileSearchResults.classList.add('hidden');
        }
      } else {
        mobileSearchDrawer.classList.add('hidden');
      }
    });

    btnCloseMobileSearch?.addEventListener('click', () => {
      mobileSearchDrawer.classList.add('hidden');
    });

    mobileSearchInput?.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      if (!q) {
        mobileSearchResults?.classList.add('hidden');
        return;
      }

      const matches = ctx.DATA.alunos
        .filter((a) => ctx.isStudentFichaVisible(a) && ctx.matchesStudentSearch(a, q))
        .slice(0, 8);

      if (!mobileSearchResults) return;
      if (matches.length === 0) {
        mobileSearchResults.innerHTML = '<div class="px-4 py-3 text-slate-500 text-xs">Nenhum aluno encontrado</div>';
      } else {
        mobileSearchResults.innerHTML = matches
          .map(
            (a) => `
          <div class="px-4 py-2.5 hover:bg-slate-800/80 active:bg-slate-800 cursor-pointer flex items-center justify-between text-xs transition" data-open-student="${Number(a.numero)}">
            <div class="min-w-0">
              <span class="font-bold text-white block truncate">${escapeHtml(ctx.getStudentDisplayName(a, { showSelfPrivacyHint: true }))}</span>
              <div class="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400">
                <span class="font-mono-numbers">#${Number(a.numero)}</span>
                <span>·</span>
                <span class="truncate">${escapeHtml(a.curso)}</span>
              </div>
            </div>
            <div class="text-right shrink-0 ml-2">
              <span class="text-[10px] text-slate-400 block uppercase font-semibold">CR Grad</span>
              <span class="font-bold text-blue-400 font-mono-numbers text-sm">${fmtNum(a.mediaGraduacao)}</span>
            </div>
          </div>
        `
          )
          .join('');
        mobileSearchResults.querySelectorAll('[data-open-student]').forEach((item) => {
          item.addEventListener('click', () => {
            const num = Number(item.getAttribute('data-open-student'));
            mobileSearchDrawer.classList.add('hidden');
            if (Number.isFinite(num)) ctx.actions.openStudentModal?.(num);
          });
        });
      }
      mobileSearchResults.classList.remove('hidden');
    });
  }
}
