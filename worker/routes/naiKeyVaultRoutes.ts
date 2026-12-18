// NovelAI 多密钥保管箱路由（local-data / D1 settings 表 KV 存储）。
//
// 保管箱整体（密钥清单 + 备注）从浏览器 localStorage 迁移到这里由 Worker 保管，
// settings 表中对应一行：key = 'nai_key_vault'，value = NaiKeyEntry[] 的 JSON。
// 「当前使用的密钥」仍走既有的 nai_api_key 槽位（见 services/naiKeyVault.ts），
// 激活钥由前端保存；接入查询只按本次请求携带的 Key 返回目标。
//
// 语义对齐前端原实现（services/naiKeyVault.ts）：
//   - 官方 Key 检查 pst- 前缀；成员 Key 必须绑定有效网关；空值／重复值拒绝；
//   - name trim 后空则生成「密钥 N」序号名，超过 30 字截断；
//   - 新增返回 { status, entry }，改名 / 删除返回 { entries }，便于调用方刷新整箱。
import { json, error, parseStoredJson, type D1Database, type RouteContext } from './types';
import { NAI_BILLING_PER_USE, normalizeNaiBillingMode, normalizeNaiGatewayUrl, validateNaiApiKey, resolveNaiGatewayUrl } from '../naiConnection.mjs';

export interface NaiKeyEntry {
  id: string;
  name: string;
  key: string;
  createdAt: number;
  gatewayUrl?: string;
  /** 'per-use' = 按次渠道：生成照走 gatewayUrl，但不查询点数/额度。 */
  billingMode?: string;
}

export interface NaiKeyPoolConfig {
  enabled: boolean;
  memberIds: string[];
  /** 多标签页并发生成时，自动优先挑选当前未在生图的空闲池内密钥（默认开启）。 */
  avoidBusy?: boolean;
}

const VAULT_SETTINGS_KEY = 'nai_key_vault';
const POOL_SETTINGS_KEY = 'nai_key_pool';

/** 把响应体解析为普通对象；非 JSON / 非对象一律视为空对象。 */
const readJsonBody = async (request: Request): Promise<Record<string, unknown>> => {
  try {
    const raw: unknown = await request.json();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  } catch {
    // 响应体不是 JSON 时按空对象处理，让校验分支给出明确文案。
  }
  return {};
};

/**
 * settings 表值可能因备份恢复/手工编辑而损坏，逐条校验后规范化，
 * 损毁条目丢弃、缺省字段补默认值，避免端点 500 且保证写回内容可预期。
 */
export const readVault = async (db: D1Database): Promise<NaiKeyEntry[]> => {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?')
    .bind(VAULT_SETTINGS_KEY)
    .first<{ value: string }>();
  const parsed: unknown = parseStoredJson(row?.value, []);
  if (!Array.isArray(parsed)) return [];
  const entries: NaiKeyEntry[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const key = typeof rec.key === 'string' ? rec.key.trim() : '';
    if (!key) continue;
    const rawName = typeof rec.name === 'string' ? rec.name.trim() : '';
    entries.push({
      id: typeof rec.id === 'string' && rec.id ? rec.id : crypto.randomUUID(),
      name: rawName.slice(0, 30) || '未命名密钥',
      key,
      createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
      // 损坏地址保留到请求校验，不能丢掉绑定后回退官方。
      ...(rec.gatewayUrl != null ? { gatewayUrl: rec.gatewayUrl as string } : {}),
      ...(normalizeNaiBillingMode(rec.billingMode) ? { billingMode: normalizeNaiBillingMode(rec.billingMode) } : {}),
    });
  }
  return entries;
};

const writeVault = async (db: D1Database, entries: NaiKeyEntry[]) => {
  await db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
    .bind(VAULT_SETTINGS_KEY, JSON.stringify(entries))
    .run();
};

const sanitizeKeyPool = (raw: unknown, vault: NaiKeyEntry[]): NaiKeyPoolConfig => {
  const rec = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const eligibleIds = new Set(vault.filter(entry => entry.billingMode !== NAI_BILLING_PER_USE).map(entry => entry.id));
  const memberIds: string[] = [];
  const seen = new Set<string>();
  if (Array.isArray(rec.memberIds)) {
    for (const item of rec.memberIds) {
      if (typeof item === 'string' && eligibleIds.has(item) && !seen.has(item)) {
        seen.add(item);
        memberIds.push(item);
      }
    }
  }
  return {
    enabled: rec.enabled === true && memberIds.length > 0,
    memberIds,
    avoidBusy: rec.avoidBusy !== false,
  };
};

export const readKeyPool = async (db: D1Database, vault?: NaiKeyEntry[]): Promise<NaiKeyPoolConfig> => {
  const entries = vault ?? await readVault(db);
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?')
    .bind(POOL_SETTINGS_KEY)
    .first<{ value: string }>();
  return sanitizeKeyPool(parseStoredJson(row?.value, null), entries);
};

const writeKeyPool = async (db: D1Database, pool: NaiKeyPoolConfig) => {
  await db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
    .bind(POOL_SETTINGS_KEY, JSON.stringify(pool))
    .run();
};

export async function handleNaiKeyVaultRoute(ctx: RouteContext): Promise<Response | null> {
  const { db, path, method, request } = ctx;

  if (path === '/api/nai-key-vault' && method === 'GET') {
    return json({ entries: await readVault(db) });
  }

  if (path === '/api/nai-key-vault/connection' && method === 'GET') {
    const authorization = request.headers.get('authorization') || '';
    if (!authorization.startsWith('Bearer ')) return error('缺少 NovelAI API Key', 401);
    try { return json({ gatewayUrl: resolveNaiGatewayUrl(authorization, await readVault(db)) }); }
    catch (cause) { return error(cause instanceof Error ? cause.message : '密钥接入配置无效', 400); }
  }

  if (path === '/api/nai-key-vault/pool' && method === 'GET') {
    return json({ pool: await readKeyPool(db) });
  }

  if (path === '/api/nai-key-vault/pool' && method === 'PUT') {
    const body = await readJsonBody(request);
    const vault = await readVault(db);
    const pool = sanitizeKeyPool(body, vault);
    await writeKeyPool(db, pool);
    return json({ pool });
  }

  // 单条新增：接入地址与 Key 一次校验、保存。
  if (path === '/api/nai-key-vault' && method === 'POST') {
    const body = await readJsonBody(request);
    const trimmedKey = typeof body.key === 'string' ? body.key.trim() : '';
    if (!trimmedKey) return error('密钥不能为空', 400);
    const billingMode = normalizeNaiBillingMode(body.billingMode);
    let gatewayUrl;
    try { gatewayUrl = normalizeNaiGatewayUrl(body.gatewayUrl); }
    catch (cause) { return error(cause instanceof Error ? cause.message : '密钥接入配置无效', 400); }
    if (billingMode === NAI_BILLING_PER_USE && !gatewayUrl) return error('按次渠道需要填写生成地址', 400);
    try { validateNaiApiKey(trimmedKey, gatewayUrl); }
    catch (cause) { return error(cause instanceof Error ? cause.message : '密钥接入配置无效', 400); }
    const vault = await readVault(db);
    if (vault.some(entry => entry.key === trimmedKey)) return error('这把密钥已经在保管箱里了', 400);
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const entry: NaiKeyEntry = {
      id: crypto.randomUUID(),
      name: rawName.slice(0, 30) || `密钥 ${vault.length + 1}`,
      key: trimmedKey,
      createdAt: Date.now(),
      ...(gatewayUrl ? { gatewayUrl } : {}),
      ...(billingMode ? { billingMode } : {}),
    };
    await writeVault(db, [...vault, entry]);
    return json({ status: 'added', entry });
  }

  // 增量迁移合流：供「首次 list() 时 localStorage 旧库 → 服务端」一次性合流。
  // 必须以现有服务端库为权威基准，仅追加服务端尚不存在的全新 Key；绝不覆盖或删除已有条目。
  // 必须在本文件 :id 分支之前精确匹配（两者同为 PUT，靠是否带子路径区分）。
  if (path === '/api/nai-key-vault' && method === 'PUT') {
    const body = await readJsonBody(request);
    const rawEntries = Array.isArray(body.entries) ? body.entries : null;
    if (!rawEntries) return error('迁移数据格式不正确', 400);
    const cleaned: NaiKeyEntry[] = [];
    for (const raw of rawEntries) {
      if (!raw || typeof raw !== 'object') return error('迁移数据包含无效条目', 400);
      const rec = raw as Record<string, unknown>;
      const key = typeof rec.key === 'string' ? rec.key.trim() : '';
      const billingMode = normalizeNaiBillingMode(rec.billingMode);
      let gatewayUrl;
      try { gatewayUrl = normalizeNaiGatewayUrl(rec.gatewayUrl); }
      catch { return error('迁移数据包含无效接入配置（官方 Key 应以 pst- 开头，成员 Key 需网关地址），已中止，本地数据未删除', 400); }
      if (billingMode === NAI_BILLING_PER_USE && !gatewayUrl) return error('迁移数据中的按次渠道缺少生成地址，已中止，本地数据未删除', 400);
      try { validateNaiApiKey(key, gatewayUrl); }
      catch { return error('迁移数据包含无效接入配置（官方 Key 应以 pst- 开头，成员 Key 需网关地址），已中止，本地数据未删除', 400); }
      const rawName = typeof rec.name === 'string' ? rec.name.trim() : '';
      cleaned.push({
        id: typeof rec.id === 'string' && rec.id ? rec.id : crypto.randomUUID(),
        name: rawName.slice(0, 30) || '未命名密钥',
        key,
        createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
        ...(gatewayUrl ? { gatewayUrl } : {}),
        ...(billingMode ? { billingMode } : {}),
      });
    }
    const existing = await readVault(db);
    const existingKeys = new Set(existing.map(entry => entry.key));
    const toAppend: NaiKeyEntry[] = [];
    for (const entry of cleaned) {
      if (!existingKeys.has(entry.key)) {
        existingKeys.add(entry.key);
        toAppend.push(entry);
      }
    }
    const merged = [...existing, ...toAppend];
    await writeVault(db, merged);
    return json({ entries: merged });
  }

  // 以下为带 :id 子路径的改名 / 删除。
  const entryIdMatch = path.match(/^\/api\/nai-key-vault\/([^/]+)$/);
  if (entryIdMatch && method === 'PUT') {
    const id = decodeURIComponent(entryIdMatch[1]);
    const body = await readJsonBody(request);
    const vault = await readVault(db);
    const target = vault.find(entry => entry.id === id);
    if (!target) return error('密钥不存在或已被删除', 404);
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const trimmedName = rawName.slice(0, 30);
    const next = vault.map(entry => entry.id === id ? { ...entry, name: trimmedName || entry.name } : entry);
    await writeVault(db, next);
    return json({ entries: next });
  }

  if (entryIdMatch && method === 'DELETE') {
    const id = decodeURIComponent(entryIdMatch[1]);
    const vault = await readVault(db);
    const next = vault.filter(entry => entry.id !== id);
    if (next.length === vault.length) return error('密钥不存在或已被删除', 404);
    await writeVault(db, next);
    const existingPool = await readKeyPool(db, vault);
    if (existingPool.memberIds.includes(id)) {
      await writeKeyPool(db, sanitizeKeyPool(existingPool, next));
    }
    return json({ entries: next });
  }

  return null;
}
