import { escapeHtml, getFirstNameInitial, sanitizeImageUrl } from '../utils/format.js';
import { getCachedAvatarBlob, setCachedAvatarBlob } from './cache.js';

const ANONYMOUS_AVATAR_SVG =
  '<svg class="w-5 h-5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';

export async function compressAvatarImage(file, { maxSize = 128, targetBytes = 25 * 1024, hardMaxBytes = 50 * 1024 } = {}) {
  const allowed = ['image/webp', 'image/jpeg', 'image/png'];
  if (!file || !allowed.includes(file.type)) {
    throw new Error('Formato inválido. Envie apenas imagem JPG, PNG ou WebP.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Imagem original muito grande (máx. 10 MB antes da compressão).');
  }

  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível decodificar a imagem.'));
      el.src = imgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = maxSize;
    canvas.height = maxSize;
    const ctx = canvas.getContext('2d');
    const side = Math.min(img.width, img.height);
    const sx = (img.width - side) / 2;
    const sy = (img.height - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);

    const toBlob = (mime, q) => new Promise((res) => canvas.toBlob(res, mime, q));
    let mime = 'image/webp';
    let blob = await toBlob(mime, 0.78);
    if (!blob || blob.type !== 'image/webp') {
      mime = 'image/jpeg';
      blob = await toBlob(mime, 0.78);
    }

    let q = 0.68;
    while (blob && blob.size > targetBytes && q >= 0.3) {
      blob = await toBlob(mime, q);
      q -= 0.08;
    }
    if (!blob || blob.size > hardMaxBytes) {
      throw new Error(`Não foi possível comprimir a foto abaixo de ${Math.round(hardMaxBytes / 1024)} KB.`);
    }
    const ext = mime === 'image/webp' ? 'webp' : 'jpg';
    return { blob, mime, ext };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export function renderAvatarInnerHtml(ctx, aluno, { forcePersonal = false } = {}) {
  if (!aluno) return '?';
  if (!ctx.canViewStudentIdentity(aluno, { forcePersonal })) {
    return ANONYMOUS_AVATAR_SVG;
  }
  const rawUrl = ctx.avatarUrlMap.get(Number(aluno.numero));
  const safeUrl = sanitizeImageUrl(rawUrl);
  if (safeUrl) {
    return `<img src="${escapeHtml(safeUrl)}" alt="${escapeHtml(ctx.getStudentDisplayName(aluno, { forcePersonal }))}" class="w-full h-full object-cover" />`;
  }
  return escapeHtml(getFirstNameInitial(aluno.nome));
}

export async function loadTurmaAvatarsFromSupabase(ctx) {
  const { sessionMeta, activeTurma, publicProfileSet, myAlunoNum, avatarUrlMap, state } = ctx;
  if (sessionMeta.mode !== 'supabase' || !sessionMeta.sb) return;
  try {
    const { data: rows, error } = await sessionMeta.sb
      .from('student_avatars')
      .select('aluno_numero, storage_path, updated_at')
      .eq('turma_id', activeTurma.id);
    if (error || !rows?.length) return;

    const permittedRows = rows.filter(
      (r) =>
        publicProfileSet.has(Number(r.aluno_numero)) ||
        (myAlunoNum !== null && Number(r.aluno_numero) === Number(myAlunoNum))
    );
    if (!permittedRows.length) return;

    const missingRows = [];
    let changed = false;
    for (const r of permittedRows) {
      const cachedBlob = await getCachedAvatarBlob(activeTurma.id, r.aluno_numero, r.storage_path, r.updated_at);
      if (cachedBlob) {
        avatarUrlMap.set(Number(r.aluno_numero), URL.createObjectURL(cachedBlob));
        changed = true;
      } else {
        missingRows.push(r);
      }
    }

    if (missingRows.length > 0) {
      const paths = missingRows.map((r) => r.storage_path);
      const { data: signed } = await sessionMeta.sb.storage.from(sessionMeta.bucket).createSignedUrls(paths, 3600);
      if (Array.isArray(signed)) {
        await Promise.all(
          signed.map(async (item, idx) => {
            const row = missingRows[idx];
            if (!item?.signedUrl || !row) return;
            try {
              const resp = await fetch(item.signedUrl);
              if (resp.ok) {
                const blob = await resp.blob();
                await setCachedAvatarBlob(activeTurma.id, row.aluno_numero, row.storage_path, row.updated_at, blob);
                avatarUrlMap.set(Number(row.aluno_numero), URL.createObjectURL(blob));
                changed = true;
                return;
              }
            } catch {}
            avatarUrlMap.set(Number(row.aluno_numero), item.signedUrl);
            changed = true;
          })
        );
      }
    }

    if (changed) {
      ctx.actions.renderPodium?.();
      if (state.currentTab === 'meu-painel') ctx.actions.renderMeuPainelTab?.();
      if (state.currentTab === 'comparator') ctx.actions.renderStudentComparator?.();
    }
  } catch {}
}

export async function uploadStudentAvatar(ctx, alunoNumero, file) {
  const { sessionMeta, activeTurma, avatarUrlMap, state } = ctx;
  if (!ctx.canUploadAvatarFor(alunoNumero)) {
    throw new Error('Sem permissão para alterar a foto deste aluno.');
  }
  const { blob, mime, ext } = await compressAvatarImage(file);
  if (sessionMeta.mode === 'supabase' && sessionMeta.sb) {
    const storagePath = `avatars/${activeTurma.id}/${alunoNumero}.${ext}`;
    const { error: upErr } = await sessionMeta.sb.storage
      .from(sessionMeta.bucket)
      .upload(storagePath, blob, { upsert: true, contentType: mime });
    if (upErr) throw new Error(upErr.message);

    const updatedAt = new Date().toISOString();
    const { error: dbErr } = await sessionMeta.sb.from('student_avatars').upsert(
      {
        turma_id: activeTurma.id,
        aluno_numero: Number(alunoNumero),
        storage_path: storagePath,
        updated_by: sessionMeta.userId || null,
        updated_at: updatedAt,
      },
      { onConflict: 'turma_id,aluno_numero' }
    );
    if (dbErr) throw new Error(dbErr.message);

    await setCachedAvatarBlob(activeTurma.id, alunoNumero, storagePath, updatedAt, blob);
    const objUrl = URL.createObjectURL(blob);
    avatarUrlMap.set(Number(alunoNumero), objUrl);
  } else {
    const dataUrl = await new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.readAsDataURL(blob);
    });
    avatarUrlMap.set(Number(alunoNumero), dataUrl);
    try {
      const saved = JSON.parse(localStorage.getItem(ctx.demoAvatarStorageKey) || '{}');
      saved[alunoNumero] = dataUrl;
      localStorage.setItem(ctx.demoAvatarStorageKey, JSON.stringify(saved));
    } catch {}
  }

  ctx.actions.renderPodium?.();
  if (state.currentTab === 'meu-painel') ctx.actions.renderMeuPainelTab?.();
  if (state.currentTab === 'comparator') ctx.actions.renderStudentComparator?.();
  if (state.activeStudentModal && Number(state.activeStudentModal.numero) === Number(alunoNumero)) {
    const ma = document.getElementById('modalAvatar');
    if (ma) ma.innerHTML = renderAvatarInnerHtml(ctx, state.activeStudentModal);
  }
  return { sizeKb: Math.round((blob.size / 1024) * 10) / 10, mime };
}
