// Supabase Edge Function: admin-users
// Permite APENAS ao super_admin criar contas em lote (Nome + Turma) e resetar senhas
// usando SUPABASE_SERVICE_ROLE_KEY com segurança no servidor.
// Deploy: supabase functions deploy admin-users --no-verify-jwt
// (Validação do JWT e do papel super_admin é feita internamente via admin.auth.getUser)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://vpariz.github.io',
  'http://localhost:8000',
  'http://localhost:8765',
  'http://127.0.0.1:8000',
  'http://127.0.0.1:8765',
];

function getAllowedOrigins(): string[] {
  const raw = (Deno.env.get('ALLOWED_ORIGINS') || '').trim();
  if (!raw) return DEFAULT_ALLOWED_ORIGINS;
  return raw.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = (req.headers.get('Origin') || '').replace(/\/$/, '');
  const allowed = getAllowedOrigins();
  const isAllowed = Boolean(origin && allowed.includes(origin));
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : allowed[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function titleCase(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function randomCharFrom(charset: string): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return charset[arr[0] % charset.length];
}

function generateStrongTempPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;

  const chars = [
    randomCharFrom(upper),
    randomCharFrom(lower),
    randomCharFrom(digits),
    randomCharFrom(symbols),
  ];
  while (chars.length < Math.max(10, length)) {
    chars.push(randomCharFrom(all));
  }
  // Fisher-Yates com CSPRNG
  const rand = new Uint32Array(chars.length);
  crypto.getRandomValues(rand);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function buildDefaultCredentials(nome: string, turmaId: string) {
  const numMatch = String(turmaId || '').match(/\d+/);
  const turmaNum = numMatch ? numMatch[0] : '28';
  const cleanWords = stripAccents(String(nome || ''))
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const selected = cleanWords.length >= 2
    ? [titleCase(cleanWords[0]), titleCase(cleanWords[cleanWords.length - 1])]
    : [titleCase(cleanWords[0] || 'Aluno')];

  const loginDisplay = [...selected, turmaNum].join(' ');
  const underscorePart = [...selected, turmaNum].join('_');
  const internalEmail = `${underscorePart.toLowerCase()}@ime.local`;
  const defaultPassword = generateStrongTempPassword(12);
  return { loginDisplay, internalEmail, defaultPassword };
}

function jsonResp(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...buildCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResp(req, { error: 'Método não permitido.' }, 405);
  }

  const origin = (req.headers.get('Origin') || '').replace(/\/$/, '');
  if (origin && !getAllowedOrigins().includes(origin)) {
    return jsonResp(req, { error: 'Origem não autorizada.' }, 403);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceKey) {
      return jsonResp(req, { error: 'Variáveis SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY ausentes.' }, 500);
    }

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResp(req, { error: 'Token de autenticação ausente.' }, 401);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Validar JWT e confirmar que o chamador é super_admin
    const { data: userData, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return jsonResp(req, { error: 'Sessão inválida ou expirada.' }, 401);
    }

    const { data: callerRole, error: roleErr } = await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', userData.user.id)
      .maybeSingle();

    if (roleErr || callerRole?.role !== 'super_admin') {
      return jsonResp(req, { error: 'Acesso negado: ação exclusiva do Super Admin.' }, 403);
    }

    const body = await req.json();
    const action = body?.action;

    // 2. Ação: provision_turma_users
    if (action === 'provision_turma_users') {
      const turmaId = String(body.turma_id || '').trim();
      const alunos = Array.isArray(body.alunos) ? body.alunos : [];
      if (!turmaId || alunos.length === 0) {
        return jsonResp(req, { error: 'Informe turma_id e lista de alunos.' }, 400);
      }
      if (alunos.length > 300) {
        return jsonResp(req, { error: 'Limite máximo de 300 alunos por chamada.' }, 400);
      }

      const { data: existingRoles } = await admin
        .from('user_roles')
        .select('user_id, email, aluno_numero')
        .eq('turma_id', turmaId);

      const existingByNum = new Map<number, string>();
      const usedEmails = new Set<string>();
      (existingRoles || []).forEach((r) => {
        if (r.aluno_numero != null) existingByNum.set(Number(r.aluno_numero), r.user_id);
        if (r.email) usedEmails.add(String(r.email).toLowerCase());
      });

      const created: Array<{ numero: number; username: string; password: string; status: string }> = [];
      const skipped: Array<{ numero: number; nome: string; reason: string }> = [];

      for (const a of alunos) {
        const numero = Number(a.numero);
        const nome = String(a.nome || '').trim();
        if (!numero || !nome) continue;

        if (existingByNum.has(numero)) {
          skipped.push({ numero, nome, reason: 'já possui conta vinculada' });
          continue;
        }

        let creds = buildDefaultCredentials(nome, turmaId);
        if (usedEmails.has(creds.internalEmail)) {
          const suffix = String(numero);
          const base = creds.loginDisplay.replace(/\s+(\d+)$/, ` ${suffix} $1`);
          const under = base.replace(/\s+/g, '_');
          creds = {
            loginDisplay: base,
            internalEmail: `${under.toLowerCase()}@ime.local`,
            defaultPassword: generateStrongTempPassword(12),
          };
        }

        const { data: createdAuth, error: createErr } = await admin.auth.admin.createUser({
          email: creds.internalEmail,
          password: creds.defaultPassword,
          email_confirm: true,
          user_metadata: { username: creds.loginDisplay, turma_id: turmaId, aluno_numero: numero },
        });

        if (createErr || !createdAuth?.user) {
          skipped.push({ numero, nome, reason: createErr?.message || 'erro ao criar usuário' });
          continue;
        }

        const { error: upsertErr } = await admin.from('user_roles').upsert({
          user_id: createdAuth.user.id,
          email: creds.internalEmail,
          username: creds.loginDisplay,
          role: 'viewer',
          turma_id: turmaId,
          aluno_numero: numero,
          must_change_password: true,
        }, { onConflict: 'user_id' });

        if (upsertErr) {
          skipped.push({ numero, nome, reason: upsertErr.message });
          continue;
        }

        usedEmails.add(creds.internalEmail);
        created.push({
          numero,
          username: creds.loginDisplay,
          password: creds.defaultPassword,
          status: 'criado',
        });
      }

      await admin.from('audit_logs').insert({
        actor_user_id: userData.user.id,
        action: 'provision_turma_users',
        target: turmaId,
        details: { created_count: created.length, skipped_count: skipped.length },
      });

      return jsonResp(req, { ok: true, created_count: created.length, skipped_count: skipped.length, created, skipped });
    }

    // 3. Ação: reset_password
    if (action === 'reset_password') {
      const targetUserId = String(body.user_id || '').trim();
      if (!targetUserId) {
        return jsonResp(req, { error: 'Informe user_id.' }, 400);
      }

      const { data: targetRow, error: targetErr } = await admin
        .from('user_roles')
        .select('user_id, email, username, turma_id')
        .eq('user_id', targetUserId)
        .maybeSingle();

      if (targetErr || !targetRow) {
        return jsonResp(req, { error: 'Usuário não encontrado em user_roles.' }, 404);
      }

      let nextPassword = String(body.new_password || '').trim();
      if (!nextPassword) {
        nextPassword = generateStrongTempPassword(12);
      } else if (nextPassword.length < 8) {
        return jsonResp(req, { error: 'A senha temporária deve ter no mínimo 8 caracteres.' }, 400);
      }

      const forceChange = body.force_change !== false;
      const { error: updAuthErr } = await admin.auth.admin.updateUserById(targetUserId, {
        password: nextPassword,
      });
      if (updAuthErr) {
        return jsonResp(req, { error: updAuthErr.message }, 400);
      }

      await admin
        .from('user_roles')
        .update({ must_change_password: forceChange })
        .eq('user_id', targetUserId);

      await admin.from('audit_logs').insert({
        actor_user_id: userData.user.id,
        action: 'reset_password',
        target: targetUserId,
        details: { username: targetRow.username || targetRow.email, force_change: forceChange },
      });

      return jsonResp(req, {
        ok: true,
        user_id: targetUserId,
        username: targetRow.username || targetRow.email,
        temp_password: nextPassword,
        must_change_password: forceChange,
      });
    }

    // 4. Ação: delete_user
    if (action === 'delete_user') {
      const targetUserId = String(body.user_id || '').trim();
      if (!targetUserId) return jsonResp(req, { error: 'Informe user_id.' }, 400);
      if (targetUserId === userData.user.id) {
        return jsonResp(req, { error: 'Você não pode remover sua própria conta de Super Admin.' }, 400);
      }
      const { error: delErr } = await admin.auth.admin.deleteUser(targetUserId);
      if (delErr) return jsonResp(req, { error: delErr.message }, 400);

      await admin.from('audit_logs').insert({
        actor_user_id: userData.user.id,
        action: 'delete_user',
        target: targetUserId,
        details: {},
      });

      return jsonResp(req, { ok: true, deleted: targetUserId });
    }

    return jsonResp(req, { error: `Ação desconhecida: ${action}` }, 400);
  } catch (err) {
    return jsonResp(req, { error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
