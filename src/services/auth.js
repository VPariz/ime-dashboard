import { DEFAULT_CURSOS_IME } from '../config/constants.js';
import {
  buildSemesterOrder,
  escapeHtml,
  refreshIcons,
  stripAccentsStr,
  titleCaseWord,
} from '../utils/format.js';
import {
  getCachedTurmaDataset,
  parseDatasetBlob,
  setCachedTurmaDataset,
} from './cache.js';

const RATE_LIMIT_KEY = 'ime_login_ratelimit_v1';

export function getLoginRateLimitState() {
  try {
    const raw = sessionStorage.getItem(RATE_LIMIT_KEY);
    if (!raw) return { failures: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw);
    return {
      failures: Number(parsed.failures) || 0,
      lockedUntil: Number(parsed.lockedUntil) || 0,
    };
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
}

export function recordLoginFailure() {
  const cur = getLoginRateLimitState();
  const failures = cur.failures + 1;
  let lockedUntil = 0;
  if (failures >= 3) {
    // Cooldown progressivo: 10s, 30s, 60s, 120s
    const waitSec = Math.min(120, Math.round(10 * Math.pow(2, failures - 3)));
    lockedUntil = Date.now() + waitSec * 1000;
  }
  try {
    sessionStorage.setItem(RATE_LIMIT_KEY, JSON.stringify({ failures, lockedUntil }));
  } catch {}
  return { failures, lockedUntil };
}

export function resetLoginFailures() {
  try {
    sessionStorage.removeItem(RATE_LIMIT_KEY);
  } catch {}
}

export function isValidImeInstitutionalEmail(rawEmail, allowedImeDomains = ['ime.eb.br']) {
  const email = String(rawEmail || '').trim().toLowerCase();
  const atIdx = email.lastIndexOf('@');
  if (atIdx <= 0) return false;
  const localPart = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  if (!/^[a-z0-9._+-]+$/.test(localPart)) return false;
  return allowedImeDomains.includes(domain);
}

export function normalizeUsernameToEmail(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed.toLowerCase();
  const cleaned = stripAccentsStr(trimmed)
    .replace(/[^a-zA-Z0-9\s_]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .toLowerCase();
  return cleaned ? `${cleaned}@ime.local` : '';
}

export function generateRandomStrongPassword(length = 12) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;
  const pick = (charset) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return charset[arr[0] % charset.length];
  };
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < Math.max(10, length)) {
    chars.push(pick(all));
  }
  const rand = new Uint32Array(chars.length);
  crypto.getRandomValues(rand);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function buildDefaultCredentials(nome, turmaIdOrNum, { randomPassword = true } = {}) {
  const numMatch = String(turmaIdOrNum || '').match(/\d+/);
  const turmaNum = numMatch ? numMatch[0] : '28';
  const words = stripAccentsStr(String(nome || ''))
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const selected =
    words.length >= 2
      ? [titleCaseWord(words[0]), titleCaseWord(words[words.length - 1])]
      : [titleCaseWord(words[0] || 'Aluno')];
  const loginDisplay = [...selected, turmaNum].join(' ');
  const underscorePart = [...selected, turmaNum].join('_');
  return {
    loginDisplay,
    internalEmail: `${underscorePart.toLowerCase()}@ime.local`,
    defaultPassword: randomPassword ? generateRandomStrongPassword(12) : `senha_${underscorePart}`,
  };
}

export function validateStrongPassword(newPw, confirmPw, currentPw = '') {
  const p = String(newPw || '');
  const checks = {
    length: p.length >= 8,
    upper: /[A-Z]/.test(p),
    lower: /[a-z]/.test(p),
    digit: /[0-9]/.test(p),
    symbol: /[^A-Za-z0-9]/.test(p),
    notDefault: !currentPw || p !== String(currentPw),
    matches: p.length > 0 && p === String(confirmPw || ''),
  };
  const ok = Object.values(checks).every(Boolean);
  return { ok, checks };
}

export function createEmptyTurmaDataset(turmaObj, baseCursos = DEFAULT_CURSOS_IME) {
  const nome = turmaObj?.nome || 'Nova Turma';
  const curSem = turmaObj?.semestre_atual || '1.1';
  const maxOrd = buildSemesterOrder(curSem);
  const sems = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2'].filter((s) => buildSemesterOrder(s) <= maxOrd);
  if (!sems.includes(curSem)) sems.push(curSem);
  const sNomes = {};
  sems.forEach((s) => {
    sNomes[s] = `${buildSemesterOrder(s)}º Semestre (${s})`;
  });
  return {
    metadata: {
      titulo: `Painel Acadêmico • ${nome}`,
      turma: nome,
      semestreAtual: curSem,
      totalAlunos: 0,
      totalDisciplinas: 0,
      mediaGraduacaoTurma: 0,
      mediaGeralTurma: 0,
      mediaMilitarTurma: 0,
      cursos: [...baseCursos],
      semestres: sems,
      semestresNomes: sNomes,
      vinculos: { Ativa: 0, Reserva: 0, CG: 0 },
    },
    cursosComparativo: [],
    semestresBenchmark: [],
    disciplinas: [],
    alunos: [],
  };
}

export function promptMandatoryPasswordChange(sb, sessionInfo, currentPassword = '') {
  return new Promise((resolve, reject) => {
    const modal = document.getElementById('forcePasswordModal');
    const form = document.getElementById('forcePasswordForm');
    const inpNew = document.getElementById('newStrongPassword');
    const inpConf = document.getElementById('confirmStrongPassword');
    const errEl = document.getElementById('forcePasswordError');
    const subEl = document.getElementById('forcePasswordUserSubtitle');
    const btnSubmit = document.getElementById('btnForcePasswordSubmit');
    const btnCancel = document.getElementById('btnForcePasswordCancel');
    const checklist = document.getElementById('strongPwChecklist');

    if (!modal || !form) {
      resolve();
      return;
    }

    if (subEl) {
      subEl.textContent = `Olá, ${sessionInfo.username || sessionInfo.email}! Por segurança, defina uma nova senha forte antes de continuar.`;
    }
    if (inpNew) inpNew.value = '';
    if (inpConf) inpConf.value = '';
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }

    const updateChecklistUI = () => {
      const res = validateStrongPassword(inpNew?.value || '', inpConf?.value || '', currentPassword);
      if (checklist) {
        Object.entries(res.checks).forEach(([rule, passed]) => {
          const li = checklist.querySelector(`[data-pw-rule="${rule}"]`);
          if (!li) return;
          li.className = passed ? 'text-emerald-400 font-bold' : 'text-slate-400';
          li.textContent = (passed ? '✓ ' : '• ') + li.textContent.replace(/^[✓•]\s*/, '');
        });
      }
      return res;
    };
    updateChecklistUI();

    const onInput = () => updateChecklistUI();
    inpNew?.addEventListener('input', onInput);
    inpConf?.addEventListener('input', onInput);

    const cleanup = () => {
      inpNew?.removeEventListener('input', onInput);
      inpConf?.removeEventListener('input', onInput);
      form.removeEventListener('submit', onSubmit);
      btnCancel?.removeEventListener('click', onCancel);
      modal.classList.add('hidden');
    };

    const onCancel = async () => {
      cleanup();
      try { await sb.auth.signOut(); } catch {}
      reject(new Error('Troca de senha cancelada pelo usuário.'));
    };

    const onSubmit = async (e) => {
      e.preventDefault();
      const res = updateChecklistUI();
      if (!res.ok) {
        if (errEl) {
          errEl.textContent = !res.checks.notDefault
            ? 'A nova senha precisa ser diferente da senha temporária.'
            : 'Atenda a todos os requisitos de senha forte acima.';
          errEl.classList.remove('hidden');
        }
        return;
      }
      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.textContent = 'Salvando nova senha...';
      }
      try {
        const { error: updErr } = await sb.auth.updateUser({ password: inpNew.value });
        if (updErr) throw new Error(updErr.message);
        const { error: rpcErr } = await sb.rpc('complete_password_change');
        if (rpcErr) throw new Error(rpcErr.message);
        cleanup();
        resolve();
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || 'Erro ao salvar nova senha.';
          errEl.classList.remove('hidden');
        }
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.textContent = 'Salvar Nova Senha e Entrar';
        }
      }
    };

    form.addEventListener('submit', onSubmit);
    btnCancel?.addEventListener('click', onCancel);
    modal.classList.remove('hidden');
    refreshIcons();
    inpNew?.focus();
  });
}

export function promptMandatoryImeGoogleLink(sb, sessionInfo, allowedImeDomains, initialError = '') {
  return new Promise((_resolve, reject) => {
    const modal = document.getElementById('linkImeGoogleModal');
    const subEl = document.getElementById('linkImeSubtitle');
    const errEl = document.getElementById('linkImeError');
    const btnLink = document.getElementById('btnLinkImeGoogle');
    const btnCancel = document.getElementById('btnLinkImeCancel');
    if (!modal || !btnLink) {
      reject(new Error('Modal de vínculo institucional não encontrado.'));
      return;
    }

    if (subEl) {
      subEl.innerHTML = `Olá, <strong class="text-white">${escapeHtml(sessionInfo.username || sessionInfo.email)}</strong>! Para concluir a verificação em 2 fatores, vincule sua conta Google institucional (<code>@${escapeHtml(allowedImeDomains[0] || 'ime.eb.br')}</code>).`;
    }
    if (errEl) {
      if (initialError) {
        errEl.textContent = initialError;
        errEl.classList.remove('hidden');
      } else {
        errEl.textContent = '';
        errEl.classList.add('hidden');
      }
    }

    const cleanup = () => {
      btnLink.removeEventListener('click', onLinkClick);
      btnCancel?.removeEventListener('click', onCancel);
      modal.classList.add('hidden');
    };

    const onCancel = async () => {
      cleanup();
      try { await sb.auth.signOut(); } catch {}
      reject(new Error('É obrigatório vincular sua conta Google institucional para acessar.'));
    };

    const onLinkClick = async () => {
      btnLink.disabled = true;
      if (errEl) errEl.classList.add('hidden');
      try {
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const { error } = await sb.auth.linkIdentity({
          provider: 'google',
          options: {
            redirectTo,
            queryParams: {
              hd: allowedImeDomains[0] || 'ime.eb.br',
              prompt: 'select_account',
            },
          },
        });
        if (error) throw new Error(error.message);
      } catch (err) {
        btnLink.disabled = false;
        if (errEl) {
          errEl.textContent = err.message || 'Erro ao iniciar vínculo com Google institucional.';
          errEl.classList.remove('hidden');
        }
      }
    };

    btnLink.addEventListener('click', onLinkClick);
    btnCancel?.addEventListener('click', onCancel);
    modal.classList.remove('hidden');
    refreshIcons();
  });
}

export function promptGoogleOnboardingClaim(sb, googleEmail) {
  return new Promise(async (resolve, reject) => {
    const modal = document.getElementById('googleClaimModal');
    const form = document.getElementById('googleClaimForm');
    const subEl = document.getElementById('googleClaimSubtitle');
    const turmaSel = document.getElementById('claimTurmaSelect');
    const searchInp = document.getElementById('claimStudentSearch');
    const studentSel = document.getElementById('claimStudentSelect');
    const errEl = document.getElementById('googleClaimError');
    const btnSubmit = document.getElementById('btnGoogleClaimSubmit');
    const btnCancel = document.getElementById('btnGoogleClaimCancel');

    if (!modal || !form || !turmaSel || !studentSel) {
      reject(new Error('Modal de identificação não encontrado.'));
      return;
    }

    if (subEl) {
      subEl.innerHTML = `Conectado como <strong class="text-white">${escapeHtml(googleEmail)}</strong>. Selecione sua turma e seu nome para vincular este acesso (apenas no 1º acesso).`;
    }
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    if (searchInp) searchInp.value = '';

    let onboardingData = { turmas: [], students: [] };
    try {
      const { data, error } = await sb.rpc('get_onboarding_turmas_and_students');
      if (error) throw new Error(error.message);
      if (data && typeof data === 'object') onboardingData = data;
    } catch (err) {
      try { await sb.auth.signOut(); } catch {}
      reject(new Error(err.message || 'Erro ao carregar lista de alunos para identificação.'));
      return;
    }

    const turmas = Array.isArray(onboardingData.turmas) ? onboardingData.turmas : [];
    const students = Array.isArray(onboardingData.students) ? onboardingData.students : [];
    if (turmas.length === 0 || students.length === 0) {
      try { await sb.auth.signOut(); } catch {}
      reject(new Error('Nenhum aluno pendente de vínculo encontrado. Peça suporte ao administrador.'));
      return;
    }

    turmaSel.textContent = '';
    turmas.forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.nome || t.id;
      turmaSel.appendChild(opt);
    });

    const renderStudentsList = () => {
      const selectedTurma = turmaSel.value;
      const term = stripAccentsStr((searchInp?.value || '').trim()).toLowerCase();
      const filtered = students.filter((s) => {
        if (s.turma_id !== selectedTurma) return false;
        if (!term) return true;
        const nomeNorm = stripAccentsStr(s.nome_exibicao || '').toLowerCase();
        const numStr = String(s.aluno_numero || '');
        return nomeNorm.includes(term) || numStr.includes(term);
      });
      studentSel.textContent = '';
      filtered.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = String(s.aluno_numero);
        opt.textContent = `${s.nome_exibicao} (#${s.aluno_numero})`;
        studentSel.appendChild(opt);
      });
      if (filtered.length > 0) studentSel.selectedIndex = 0;
    };

    renderStudentsList();

    const cleanup = () => {
      turmaSel.removeEventListener('change', renderStudentsList);
      searchInp?.removeEventListener('input', renderStudentsList);
      form.removeEventListener('submit', onSubmit);
      btnCancel?.removeEventListener('click', onCancel);
      modal.classList.add('hidden');
    };

    const onCancel = async () => {
      cleanup();
      try { await sb.auth.signOut(); } catch {}
      reject(new Error('Identificação cancelada pelo usuário.'));
    };

    const onSubmit = async (e) => {
      e.preventDefault();
      const turmaId = turmaSel.value;
      const alunoNum = parseInt(studentSel.value, 10);
      if (!turmaId || !Number.isFinite(alunoNum)) {
        if (errEl) {
          errEl.textContent = 'Selecione sua turma e o seu nome na lista.';
          errEl.classList.remove('hidden');
        }
        return;
      }
      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.textContent = 'Vinculando acesso...';
      }
      if (errEl) errEl.classList.add('hidden');

      try {
        const { data, error } = await sb.rpc('claim_student_google_account', {
          p_turma_id: turmaId,
          p_aluno_numero: alunoNum,
        });
        if (error) throw new Error(error.message);
        cleanup();
        resolve(data);
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || 'Erro ao vincular sua conta.';
          errEl.classList.remove('hidden');
        }
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.textContent = 'Confirmar e Entrar';
        }
      }
    };

    turmaSel.addEventListener('change', renderStudentsList);
    searchInp?.addEventListener('input', renderStudentsList);
    form.addEventListener('submit', onSubmit);
    btnCancel?.addEventListener('click', onCancel);
    modal.classList.remove('hidden');
    refreshIcons();
    searchInp?.focus();
  });
}

export async function resolveSupabaseSessionAndLoad(sb, user, rawEnteredPassword = '', sbCfg = {}) {
  const isDemoOnly = Boolean(sbCfg.demoOnly);
  const requireInstitutionalGoogle = Boolean(sbCfg.requireInstitutionalGoogle);
  const requireImeGoogleLink = Boolean(sbCfg.requireImeGoogleLink);
  const allowedImeDomains =
    Array.isArray(sbCfg.allowedEmailDomains) && sbCfg.allowedEmailDomains.length > 0
      ? sbCfg.allowedEmailDomains.map((d) => String(d).trim().toLowerCase().replace(/^@/, ''))
      : ['ime.eb.br'];

  if (isDemoOnly) {
    throw new Error('Autenticação desabilitada no modo vitrine (demoOnly).');
  }
  const identities = Array.isArray(user?.identities) ? user.identities : [];
  const googleIdentity = identities.find((i) => i.provider === 'google');
  const googleEmail = String(googleIdentity?.identity_data?.email || user?.email || '').trim().toLowerCase();
  const isGoogleOnlySession =
    (user?.app_metadata?.provider === 'google' || Boolean(googleIdentity)) &&
    !identities.some((i) => i.provider === 'email');

  if ((isGoogleOnlySession || requireInstitutionalGoogle) && !isValidImeInstitutionalEmail(googleEmail, allowedImeDomains)) {
    try { await sb.auth.signOut(); } catch {}
    throw new Error('Acesso restrito: entre usando seu e-mail Google institucional.');
  }

  const bucket = sbCfg.bucket || 'ime-private';
  let role = 'viewer';
  let userTurmaId = null;
  let alunoNumero = null;
  let username = null;
  let mustChangePassword = false;
  let acceptedTermsAt = null;
  let imeVerifiedAt = null;
  let tempAdminUntil = null;
  let hasRoleRow = false;
  let turmas = [];

  try {
    let { data: roleRow, error: roleErr } = await sb
      .from('user_roles')
      .select('role, turma_id, aluno_numero, username, must_change_password, accepted_terms_at, ime_email, ime_verified_at, temp_admin_until')
      .eq('user_id', user.id)
      .maybeSingle();

    if (roleErr && /temp_admin_until/i.test(roleErr.message || '')) {
      const retry = await sb
        .from('user_roles')
        .select('role, turma_id, aluno_numero, username, must_change_password, accepted_terms_at, ime_email, ime_verified_at')
        .eq('user_id', user.id)
        .maybeSingle();
      roleRow = retry.data;
      roleErr = retry.error;
    }

    if (!roleErr && roleRow) {
      hasRoleRow = true;
      role = roleRow.role || 'viewer';
      userTurmaId = roleRow.turma_id || null;
      alunoNumero = roleRow.aluno_numero ?? null;
      username = roleRow.username || null;
      mustChangePassword = Boolean(roleRow.must_change_password);
      acceptedTermsAt = roleRow.accepted_terms_at || null;
      imeVerifiedAt = roleRow.ime_verified_at || null;
      tempAdminUntil = roleRow.temp_admin_until || null;
    } else if (!roleErr && !roleRow) {
      if (isValidImeInstitutionalEmail(googleEmail, allowedImeDomains)) {
        await promptGoogleOnboardingClaim(sb, googleEmail);
        const { data: claimedRow } = await sb
          .from('user_roles')
          .select('role, turma_id, aluno_numero, username, must_change_password, accepted_terms_at, ime_email, ime_verified_at')
          .eq('user_id', user.id)
          .maybeSingle();
        if (claimedRow) {
          hasRoleRow = true;
          role = claimedRow.role || 'viewer';
          userTurmaId = claimedRow.turma_id || null;
          alunoNumero = claimedRow.aluno_numero ?? null;
          username = claimedRow.username || null;
          mustChangePassword = Boolean(claimedRow.must_change_password);
          acceptedTermsAt = claimedRow.accepted_terms_at || null;
          imeVerifiedAt = claimedRow.ime_verified_at || null;
        }
      } else {
        const { error: probeErr } = await sb.from('turmas').select('id').limit(1);
        if (!probeErr) {
          throw new Error('Sua conta ainda não possui papel atribuído em user_roles. Peça ao Super Admin.');
        }
      }
    }
  } catch (err) {
    if (err.message?.includes('user_roles')) throw err;
  }

  // Troca obrigatória de senha temporária no 1º acesso (apenas contas por login+senha)
  if (hasRoleRow && mustChangePassword && !isGoogleOnlySession) {
    await promptMandatoryPasswordChange(sb, { username, email: user.email }, rawEnteredPassword);
    mustChangePassword = false;
  }

  // Aceite automático dos Termos de Uso (LGPD) no 1º acesso
  if (hasRoleRow && !acceptedTermsAt) {
    try {
      await sb.rpc('accept_terms_of_use');
      acceptedTermsAt = new Date().toISOString();
    } catch (err) {
      console.warn('Auto-aceite de termos silencioso:', err);
    }
  }

  // 2º Fator obrigatório: vínculo com conta Google institucional (se ativado)
  if (requireImeGoogleLink && hasRoleRow && !imeVerifiedAt) {
    if (googleIdentity && isValidImeInstitutionalEmail(googleEmail, allowedImeDomains)) {
      const { error: linkErr } = await sb.rpc('confirm_ime_google_link');
      if (linkErr) {
        try { await sb.auth.unlinkIdentity(googleIdentity); } catch {}
        await promptMandatoryImeGoogleLink(sb, { username, email: user.email }, allowedImeDomains, linkErr.message);
      }
      imeVerifiedAt = new Date().toISOString();
    } else {
      let initialErr = '';
      if (googleIdentity && !isValidImeInstitutionalEmail(googleEmail, allowedImeDomains)) {
        initialErr = `A conta vinculada (${googleEmail}) não é institucional. Vincule seu e-mail institucional.`;
        try { await sb.auth.unlinkIdentity(googleIdentity); } catch {}
      }
      await promptMandatoryImeGoogleLink(sb, { username, email: user.email }, allowedImeDomains, initialErr);
    }
  }

  try {
    const { data: turmaRows, error: turmaErr } = await sb
      .from('turmas')
      .select('*')
      .order('id', { ascending: true });
    if (!turmaErr && Array.isArray(turmaRows) && turmaRows.length > 0) {
      turmas = turmaRows;
    }
  } catch {
    turmas = [];
  }

  const hasTempAdmin = Boolean(tempAdminUntil && new Date(tempAdminUntil).getTime() > Date.now());
  let preferredTurmaId = null;
  try {
    preferredTurmaId = sessionStorage.getItem('ime_super_turma');
  } catch {}
  let activeTurma = null;
  if (turmas.length > 0) {
    activeTurma =
      turmas.find((t) => t.id === ((role === 'super_admin' || hasTempAdmin) && preferredTurmaId ? preferredTurmaId : userTurmaId)) ||
      turmas[0];
  } else {
    activeTurma = {
      id: userTurmaId || 'turma_28',
      nome: 'Turma 28',
      semestre_atual: '3.2',
      storage_path: sbCfg.objectPath || 'turma_28/data.json',
    };
    turmas = [activeTurma];
  }

  let authorizedProfiles = [];
  let publicAlunoNumeros = [];
  let activeAlunoNumeros = [];
  try {
    const [{ data: profRows, error: profErr }, { data: flagRows, error: flagErr }] = await Promise.all([
      sb.from('student_profiles').select('aluno_numero, nome_exibicao, perfil_publico').eq('turma_id', activeTurma.id),
      sb.rpc('get_turma_visibility_flags', { p_turma_id: activeTurma.id }),
    ]);
    if (!profErr && Array.isArray(profRows)) {
      authorizedProfiles = profRows;
      publicAlunoNumeros = profRows.filter((r) => Boolean(r.perfil_publico)).map((r) => Number(r.aluno_numero));
    }
    if (!flagErr && Array.isArray(flagRows)) {
      activeAlunoNumeros = flagRows.filter((r) => Boolean(r.ativo_no_painel)).map((r) => Number(r.aluno_numero));
      if (publicAlunoNumeros.length === 0) {
        publicAlunoNumeros = flagRows.filter((r) => Boolean(r.perfil_publico)).map((r) => Number(r.aluno_numero));
      }
    } else if (Array.isArray(profRows)) {
      activeAlunoNumeros = profRows.map((r) => Number(r.aluno_numero));
    }
  } catch {}

  const objectPath = activeTurma.storage_path || `${activeTurma.id}/data.json`;
  let parsed = null;
  let isStarterEmpty = false;

  if (activeTurma.updated_at) {
    const cached = await getCachedTurmaDataset(activeTurma.id, activeTurma.updated_at);
    if (cached && Array.isArray(cached.alunos)) {
      parsed = cached;
    }
  }

  if (!parsed) {
    const gzPath = objectPath.endsWith('.gz') ? objectPath : `${objectPath}.gz`;
    let data = null;
    let error = null;

    const gzRes = await sb.storage.from(bucket).download(gzPath);
    if (!gzRes.error && gzRes.data) {
      data = gzRes.data;
    } else {
      const rawRes = await sb.storage.from(bucket).download(objectPath);
      data = rawRes.data;
      error = rawRes.error;
      if (error && activeTurma.id === 'turma_28' && objectPath !== 'data.json') {
        const fb = await sb.storage.from(bucket).download('data.json');
        if (!fb.error && fb.data) {
          data = fb.data;
          error = null;
        }
      }
    }

    if (error || !data) {
      if (role === 'gestor' || role === 'super_admin') {
        parsed = createEmptyTurmaDataset(activeTurma);
        isStarterEmpty = true;
      } else {
        throw new Error(`A turma "${activeTurma.nome}" ainda não possui notas publicadas.`);
      }
    } else {
      parsed = await parseDatasetBlob(data);
      if (!parsed || !Array.isArray(parsed.alunos)) {
        throw new Error('Arquivo JSON inválido no bucket privado.');
      }
      if (activeTurma.updated_at) {
        setCachedTurmaDataset(activeTurma.id, activeTurma.updated_at, parsed);
      }
    }
  }

  const profileByNum = new Map(authorizedProfiles.map((r) => [Number(r.aluno_numero), r]));
  const anonToRealMap = new Map();
  parsed.alunos.forEach((a) => {
    const num = Number(a.numero);
    const anonLabel = `Aluno #${num}`;
    const prof = profileByNum.get(num);
    if (prof && prof.nome_exibicao) {
      anonToRealMap.set(anonLabel, prof.nome_exibicao);
      a.nome = prof.nome_exibicao;
      if ('nomeGuerra' in a) a.nomeGuerra = prof.nome_exibicao;
      a._perfilPublico = Boolean(prof.perfil_publico);
    } else {
      a.nome = anonLabel;
      if ('nomeGuerra' in a) a.nomeGuerra = anonLabel;
      a._perfilPublico = false;
    }
  });

  (parsed.cursosComparativo || []).forEach((c) => {
    if (c.melhorAluno && anonToRealMap.has(c.melhorAluno)) {
      c.melhorAluno = anonToRealMap.get(c.melhorAluno);
    }
  });

  return {
    dataset: parsed,
    sessionMeta: {
      mode: 'supabase',
      email: user.email || 'Autenticado',
      username: username || user.user_metadata?.username || user.email || 'Autenticado',
      role,
      userId: user.id,
      alunoNumero,
      turma: activeTurma,
      turmas,
      semestreAtual: activeTurma.semestre_atual || parsed.metadata?.semestreAtual || '3.2',
      storagePath: objectPath,
      bucket,
      sb,
      isStarterEmpty,
      publicAlunoNumeros,
      activeAlunoNumeros,
      authorizedProfiles,
      tempAdminUntil,
    },
  };
}
