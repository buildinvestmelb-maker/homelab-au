import type { ArchitecturalScene } from '../types/architecture';
import type {
  EstateGuidelineProfile,
  HomeDesignModel,
  LotGeometry,
  SavedHomeProject,
} from '../types/homeDesign';
import {
  validateEmailInput,
  validateProjectNameInput,
} from '../engines/compliance/dualGateEngine';

export interface HomeLabUserSession {
  userId: string;
  email: string;
  displayName: string;
  provider: 'supabase' | 'local-vault';
  accessToken?: string;
  refreshToken?: string;
  isGuest?: boolean;
}

export interface WorkspaceDraftSnapshot {
  ownerId: string;
  activeProjectId: string | null;
  projectName: string;
  projectNotes: string;
  lot: LotGeometry;
  estate: EstateGuidelineProfile;
  design: HomeDesignModel;
  scene: ArchitecturalScene;
  pascalSceneGraph?: unknown;
  savedAt: string;
}

const DB_NAME = 'homelab_da_vault_v1';
const DB_VERSION = 1;
const STORE_ACCOUNTS = 'accounts';
const STORE_PROJECTS = 'projects';
const SESSION_STORAGE_KEY = 'homelab_da_active_session_v1';
const GUEST_WORKSPACE_ID_KEY = 'homelab_guest_workspace_id_v1';
const DRAFT_STORAGE_PREFIX = 'homelab_draft_v1:';
let fallbackGuestId: string | null = null;

interface LocalAccountRecord {
  email: string;
  userId: string;
  displayName: string;
  saltHex: string;
  passwordHashHex: string;
  createdAt: string;
}

function getSupabaseEnv(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey || !url.startsWith('https://')) return null;
  return { url: url.replace(/\/+$/, ''), anonKey };
}

export function isSupabaseCloudConfigured(): boolean {
  return getSupabaseEnv() !== null;
}

async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < enc.length; i += 1) {
    h ^= enc[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function randomHex(bytes = 12): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i += 1) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Memory fallback for test environments (jsdom) where IndexedDB is absent
const memoryAccounts = new Map<string, LocalAccountRecord>();
const memoryProjects = new Map<string, SavedHomeProject>();

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_ACCOUNTS)) {
          db.createObjectStore(STORE_ACCOUNTS, { keyPath: 'email' });
        }
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
          store.createIndex('ownerId', 'ownerId', { unique: false });
        }
      };
      req.addEventListener('success', () => resolve(req.result));
      req.addEventListener('error', () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openVaultDb();
  if (!db) {
    if (storeName === STORE_ACCOUNTS) return (memoryAccounts.get(key) as T | undefined) ?? null;
    return (memoryProjects.get(key) as T | undefined) ?? null;
  }
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.addEventListener('success', () => resolve((req.result as T | undefined) ?? null));
    req.addEventListener('error', () => resolve(null));
  });
}

async function idbPut<T>(storeName: string, value: T, keyForMemory: string): Promise<void> {
  const db = await openVaultDb();
  if (!db) {
    if (storeName === STORE_ACCOUNTS) {
      memoryAccounts.set(keyForMemory, value as unknown as LocalAccountRecord);
    } else {
      memoryProjects.set(keyForMemory, value as unknown as SavedHomeProject);
    }
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.addEventListener('complete', () => resolve());
    tx.addEventListener('error', () =>
      reject(new Error('Local storage could not save your project. Please retry.')),
    );
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openVaultDb();
  if (!db) {
    if (storeName === STORE_PROJECTS) memoryProjects.delete(key);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.addEventListener('complete', () => resolve());
    tx.addEventListener('error', () =>
      reject(new Error('Could not remove project record. Please retry.')),
    );
  });
}

async function idbGetProjectsForOwner(ownerId: string): Promise<SavedHomeProject[]> {
  const db = await openVaultDb();
  if (!db) {
    return Array.from(memoryProjects.values())
      .filter((p) => p.ownerId === ownerId)
      .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const idx = tx.objectStore(STORE_PROJECTS).index('ownerId');
    const req = idx.getAll(IDBKeyRange.only(ownerId));
    req.addEventListener('success', () => {
      const list = ((req.result as SavedHomeProject[]) ?? [])
        .filter((p) => p.ownerId === ownerId)
        .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      resolve(list);
    });
    req.addEventListener('error', () => resolve([]));
  });
}

export function loadActiveSession(): HomeLabUserSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HomeLabUserSession;
    if (!parsed?.userId || !parsed?.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

function persistSession(session: HomeLabUserSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Safe fallback if storage is blocked
  }
}

export function signOutUser(): void {
  persistSession(null);
}

export interface CloudSessionTokens {
  access_token: string;
  refresh_token?: string;
  user?: {
    id?: string;
    email?: string;
    display_name?: string;
    user_metadata?: {
      display_name?: string;
    };
  };
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Applies a verified Supabase access/refresh token pair (e.g. from single-use OS Bridge SSO
 * handoff exchange) and immediately activates Cloud Sync with zero second sign-in.
 */
export async function setSession(
  tokens: CloudSessionTokens,
): Promise<HomeLabUserSession | null> {
  const accessToken = typeof tokens?.access_token === 'string' ? tokens.access_token.trim() : '';
  const refreshToken =
    typeof tokens?.refresh_token === 'string' && tokens.refresh_token.trim()
      ? tokens.refresh_token.trim()
      : undefined;

  if (!accessToken) {
    return null;
  }

  let userId = typeof tokens.user?.id === 'string' ? tokens.user.id.trim() : '';
  let email = typeof tokens.user?.email === 'string' ? tokens.user.email.trim().toLowerCase() : '';
  let displayName =
    tokens.user?.display_name?.trim() ||
    tokens.user?.user_metadata?.display_name?.trim() ||
    '';

  if (!userId || !email) {
    const supa = getSupabaseEnv();
    if (supa) {
      try {
        const res = await fetch(`${supa.url}/auth/v1/user`, {
          method: 'GET',
          headers: {
            apikey: supa.anonKey,
            Authorization: `Bearer ${accessToken}`,
          },
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            id?: string;
            email?: string;
            user_metadata?: { display_name?: string };
          };
          userId = userId || data.id?.trim() || '';
          email = email || data.email?.trim().toLowerCase() || '';
          displayName = displayName || data.user_metadata?.display_name?.trim() || '';
        }
      } catch {
        // Fall through to JWT claim extraction below
      }
    }
  }

  if (!userId || !email) {
    const claims = decodeJwtPayload(accessToken);
    if (claims) {
      if (!userId && typeof claims.sub === 'string') {
        userId = claims.sub.trim();
      }
      if (!email && typeof claims.email === 'string') {
        email = claims.email.trim().toLowerCase();
      }
      if (
        !displayName &&
        claims.user_metadata &&
        typeof claims.user_metadata === 'object' &&
        typeof (claims.user_metadata as Record<string, unknown>).display_name === 'string'
      ) {
        displayName = ((claims.user_metadata as Record<string, unknown>).display_name as string).trim();
      }
    }
  }

  if (!userId || !email) {
    return null;
  }

  const session: HomeLabUserSession = {
    userId,
    email,
    displayName: displayName || email.split('@')[0] || 'Lab Member',
    provider: 'supabase',
    accessToken,
    refreshToken,
    isGuest: false,
  };
  persistSession(session);
  return session;
}

const inFlightHandoffs = new Map<string, Promise<HomeLabUserSession | null>>();
const completedHandoffCodes = new Set<string>();

/**
 * Exchanges a single-use OS Bridge SSO `handoffCode` via `POST /api/auth/exchange`
 * strictly once per code and activates the returned Supabase session in `cloudHomeStore`.
 */
export async function exchangeOsAuthHandoff(
  handoffCode: string,
): Promise<HomeLabUserSession | null> {
  const code = typeof handoffCode === 'string' ? handoffCode.trim() : '';
  if (!code || code.length < 32 || code.length > 128 || /\s/.test(code)) {
    return null;
  }

  const existing = inFlightHandoffs.get(code);
  if (existing) {
    return existing;
  }
  if (completedHandoffCodes.has(code)) {
    return null;
  }

  const work = (async (): Promise<HomeLabUserSession | null> => {
    try {
      const res = await fetch('/api/auth/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoffCode: code }),
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        access_token?: string;
        refresh_token?: string;
        user?: {
          id?: string;
          email?: string;
          display_name?: string;
        };
      };
      if (!data.ok || !data.access_token) {
        return null;
      }
      return await setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        user: data.user,
      });
    } catch {
      return null;
    } finally {
      if (completedHandoffCodes.size > 50) {
        completedHandoffCodes.clear();
      }
      completedHandoffCodes.add(code);
    }
  })();

  inFlightHandoffs.set(code, work);
  try {
    return await work;
  } finally {
    inFlightHandoffs.delete(code);
  }
}

/**
 * Auto-provisions a stable device-local guest workspace session so visitors can
 * immediately design, edit, and save in Home.lab without a required login wall.
 */
export function getOrCreateGuestSession(): HomeLabUserSession {
  let guestId = fallbackGuestId;
  if (typeof window !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(GUEST_WORKSPACE_ID_KEY)?.trim();
      if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
        guestId = existing;
      } else {
        guestId = `guest_${randomHex(10)}`;
        window.localStorage.setItem(GUEST_WORKSPACE_ID_KEY, guestId);
      }
    } catch {
      guestId = guestId ?? `guest_${randomHex(10)}`;
    }
  } else {
    guestId = guestId ?? `guest_${randomHex(10)}`;
  }
  fallbackGuestId = guestId;
  return {
    userId: guestId,
    email: 'local@home.lab',
    displayName: 'Local Studio',
    provider: 'local-vault',
    isGuest: true,
  };
}

export function saveWorkspaceDraft(
  ownerId: string,
  draft: Omit<WorkspaceDraftSnapshot, 'ownerId'>,
): void {
  if (typeof window === 'undefined' || !ownerId.trim()) return;
  try {
    const payload: WorkspaceDraftSnapshot = {
      ...draft,
      ownerId,
    };
    window.localStorage.setItem(`${DRAFT_STORAGE_PREFIX}${ownerId}`, JSON.stringify(payload));
  } catch {
    // Safe fallback if browser storage quota is exceeded or blocked
  }
}

export function loadWorkspaceDraft(ownerId: string): WorkspaceDraftSnapshot | null {
  if (typeof window === 'undefined' || !ownerId.trim()) return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${ownerId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceDraftSnapshot;
    if (!parsed || parsed.ownerId !== ownerId || !parsed.lot || !parsed.estate || !parsed.scene) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearWorkspaceDraft(ownerId: string): void {
  if (typeof window === 'undefined' || !ownerId.trim()) return;
  try {
    window.localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${ownerId}`);
  } catch {
    // Safe no-op
  }
}

export async function signUpAccount(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<HomeLabUserSession> {
  const emailErr = validateEmailInput(input.email);
  if (emailErr) throw new Error(emailErr);
  if (!input.password || input.password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  const cleanName = input.displayName.trim();
  if (!cleanName || !/[a-zA-Z0-9]/.test(cleanName)) {
    throw new Error('Please enter your name or studio name using letters or numbers.');
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const supa = getSupabaseEnv();

  if (supa) {
    const res = await fetch(`${supa.url}/auth/v1/signup`, {
      method: 'POST',
      headers: {
        apikey: supa.anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: normalizedEmail,
        password: input.password,
        data: { display_name: cleanName },
      }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      user?: { id?: string; email?: string };
      error_description?: string;
      msg?: string;
    };
    if (!res.ok) {
      throw new Error(
        body.error_description || body.msg || 'Unable to create cloud account right now. Please try again.',
      );
    }
    if (!body.user?.id || !body.access_token) {
      throw new Error(
        'Account created. Please confirm your email link or sign in with your email and password.',
      );
    }
    const session: HomeLabUserSession = {
      userId: body.user.id,
      email: normalizedEmail,
      displayName: cleanName,
      provider: 'supabase',
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
    };
    persistSession(session);
    return session;
  }

  const existing = await idbGet<LocalAccountRecord>(STORE_ACCOUNTS, normalizedEmail);
  if (existing) {
    throw new Error('An account with that email already exists. Please sign in instead.');
  }

  const saltHex = randomHex(16);
  const passwordHashHex = await sha256Hex(`${saltHex}:${input.password}`);
  const account: LocalAccountRecord = {
    email: normalizedEmail,
    userId: `usr_${randomHex(10)}`,
    displayName: cleanName,
    saltHex,
    passwordHashHex,
    createdAt: new Date().toISOString(),
  };
  await idbPut(STORE_ACCOUNTS, account, normalizedEmail);

  const session: HomeLabUserSession = {
    userId: account.userId,
    email: account.email,
    displayName: account.displayName,
    provider: 'local-vault',
  };
  persistSession(session);
  return session;
}

export async function signInAccount(input: {
  email: string;
  password: string;
}): Promise<HomeLabUserSession> {
  const emailErr = validateEmailInput(input.email);
  if (emailErr) throw new Error(emailErr);
  if (!input.password) {
    throw new Error('Please enter your password.');
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const supa = getSupabaseEnv();

  if (supa) {
    const res = await fetch(`${supa.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: supa.anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: normalizedEmail, password: input.password }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      user?: { id?: string; email?: string; user_metadata?: { display_name?: string } };
      error_description?: string;
    };
    if (!res.ok || !body.access_token || !body.user?.id) {
      throw new Error(body.error_description || 'Incorrect email or password.');
    }
    const session: HomeLabUserSession = {
      userId: body.user.id,
      email: normalizedEmail,
      displayName: body.user.user_metadata?.display_name || normalizedEmail.split('@')[0],
      provider: 'supabase',
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
    };
    persistSession(session);
    return session;
  }

  const existing = await idbGet<LocalAccountRecord>(STORE_ACCOUNTS, normalizedEmail);
  if (!existing) {
    throw new Error('No account found for that email address. Please create an account first.');
  }
  const hash = await sha256Hex(`${existing.saltHex}:${input.password}`);
  if (hash !== existing.passwordHashHex) {
    throw new Error('Incorrect email or password.');
  }

  const session: HomeLabUserSession = {
    userId: existing.userId,
    email: existing.email,
    displayName: existing.displayName,
    provider: 'local-vault',
  };
  persistSession(session);
  return session;
}

// In-flight idempotency registry preventing double-save on rapid clicks
const inFlightSaves = new Map<string, Promise<SavedHomeProject>>();

export async function listUserProjects(session: HomeLabUserSession): Promise<SavedHomeProject[]> {
  if (!session?.userId) return [];
  const supa = getSupabaseEnv();
  if (supa && session.provider === 'supabase' && session.accessToken) {
    const res = await fetch(
      `${supa.url}/rest/v1/homelab_projects?select=payload&order=updated_at.desc`,
      {
        headers: {
          apikey: supa.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
        },
      },
    );
    if (!res.ok) {
      throw new Error('Could not load saved home designs from cloud storage. Please retry.');
    }
    const rows = (await res.json()) as Array<{ payload: SavedHomeProject }>;
    return rows
      .map((r) => r.payload)
      .filter((p) => p && p.ownerId === session.userId);
  }
  return idbGetProjectsForOwner(session.userId);
}

/**
 * Strict Private Data Wall lookup by direct project ID / URL.
 * Always returns null if unauthenticated or if the project belongs to another user.
 */
export async function getPrivateProjectById(
  session: HomeLabUserSession | null,
  projectId: string,
): Promise<SavedHomeProject | null> {
  if (!session?.userId || !projectId.trim()) return null;
  const supa = getSupabaseEnv();

  if (supa && session.provider === 'supabase' && session.accessToken) {
    const res = await fetch(
      `${supa.url}/rest/v1/homelab_projects?id=eq.${encodeURIComponent(projectId)}&select=payload&limit=1`,
      {
        headers: {
          apikey: supa.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
        },
      },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ payload: SavedHomeProject }>;
    const found = rows[0]?.payload ?? null;
    if (!found || found.ownerId !== session.userId) return null;
    return found;
  }

  const local = await idbGet<SavedHomeProject>(STORE_PROJECTS, projectId);
  if (!local || local.ownerId !== session.userId) {
    return null;
  }
  return local;
}

export async function saveUserProjectIdempotent(
  session: HomeLabUserSession,
  projectInput: Omit<SavedHomeProject, 'ownerId' | 'createdAt' | 'updatedAt'> & {
    createdAt?: string;
  },
  idempotencyKey: string,
): Promise<SavedHomeProject> {
  if (!session?.userId) {
    throw new Error('Please sign in to save your home design securely.');
  }
  const nameErr = validateProjectNameInput(projectInput.name);
  if (nameErr) throw new Error(nameErr);

  const lockKey = `${session.userId}:${idempotencyKey}`;
  const existingInFlight = inFlightSaves.get(lockKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const work = (async () => {
    const now = new Date().toISOString();
    // Enforce ownership on updates & deduplicate by idempotencyKey
    const existingList = await listUserProjects(session);
    const byIdem = existingList.find(
      (p) => p.idempotencyKey && p.idempotencyKey === idempotencyKey,
    );
    if (byIdem) {
      return byIdem;
    }

    const existingById = existingList.find((p) => p.id === projectInput.id);
    const record: SavedHomeProject = {
      ...projectInput,
      id: existingById ? existingById.id : projectInput.id || `hl_${randomHex(8)}`,
      ownerId: session.userId,
      idempotencyKey,
      name: projectInput.name.trim(),
      createdAt: existingById?.createdAt || projectInput.createdAt || now,
      updatedAt: now,
    };

    const supa = getSupabaseEnv();
    if (supa && session.provider === 'supabase' && session.accessToken) {
      const row = {
        id: record.id,
        user_id: session.userId,
        idempotency_key: idempotencyKey,
        name: record.name,
        state: record.lot.state,
        estate_id: record.estate.id,
        estate_name: record.estate.estateName,
        lot_area_sqm: Number((record.lot.widthM * record.lot.depthM).toFixed(1)),
        gfa_sqm: record.complianceSummary.gfaSqm,
        gate1_passed: record.complianceSummary.gate1Passed,
        gate2_passed: record.complianceSummary.gate2Passed,
        payload: record,
        updated_at: now,
      };
      const res = await fetch(`${supa.url}/rest/v1/homelab_projects?on_conflict=id`, {
        method: 'POST',
        headers: {
          apikey: supa.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(row),
      });
      if (!res.ok) {
        throw new Error(
          'Cloud storage is temporarily unavailable. Your in-progress design is still safe on screen — please retry.',
        );
      }
      return record;
    }

    // Double-check strict ownership in local vault before overwriting any ID
    const rawExisting = await idbGet<SavedHomeProject>(STORE_PROJECTS, record.id);
    if (rawExisting && rawExisting.ownerId !== session.userId) {
      record.id = `hl_${randomHex(8)}`;
    }
    await idbPut(STORE_PROJECTS, record, record.id);
    return record;
  })();

  inFlightSaves.set(lockKey, work);
  try {
    return await work;
  } finally {
    inFlightSaves.delete(lockKey);
  }
}

export async function deleteUserProject(
  session: HomeLabUserSession,
  projectId: string,
): Promise<void> {
  if (!session?.userId) throw new Error('Please sign in first.');
  const supa = getSupabaseEnv();
  if (supa && session.provider === 'supabase' && session.accessToken) {
    const res = await fetch(
      `${supa.url}/rest/v1/homelab_projects?id=eq.${encodeURIComponent(projectId)}&user_id=eq.${encodeURIComponent(session.userId)}`,
      {
        method: 'DELETE',
        headers: {
          apikey: supa.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
        },
      },
    );
    if (!res.ok) {
      throw new Error('Could not delete project right now. Please retry.');
    }
    return;
  }

  const existing = await idbGet<SavedHomeProject>(STORE_PROJECTS, projectId);
  if (!existing || existing.ownerId !== session.userId) {
    throw new Error('You do not have permission to delete this project.');
  }
  await idbDelete(STORE_PROJECTS, projectId);
}
