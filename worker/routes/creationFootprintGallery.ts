import { HISTORY_ALL } from './historyRecycleSchema';
import { readArtistHistorySnapshotEntries } from './artistUsageIndex';
import type { FootprintGallery, FootprintShot } from '../../services/usageStats';
import type { D1Database } from './types';

// 足迹画廊只读当前保留的历史（回收站里的图不在画廊展示），节奏统计与总数口径一致读取全部历史。
// 不用窗口函数：独立 Android 走系统 SQLite，旧版本不支持；改用 SQLite 的 MAX 裸列取值与小范围索引查询。
// 只取定位字段：排序时 SQLite 会为每行计算输出列，解析 params JSON 会让全年查询慢一倍。
const SHOT_COLUMNS = 'id, external_source, external_id, created_at, is_favorite';
const CREATIVE = "COALESCE(source_chain_id, '') NOT LIKE 'artist-sample:%'";
const RANGE = `user_id = ? AND created_at >= ? AND created_at <= ? AND ${CREATIVE}`;
const PICK_ORDER = "CASE WHEN COALESCE(external_source, '') IN ('st-chatu8', 'st-baibai') THEN 0 ELSE 1 END DESC, COALESCE(is_favorite, 0) DESC, created_at DESC, id DESC";
const PICK_SCORE = "((CASE WHEN COALESCE(external_source, '') IN ('st-chatu8', 'st-baibai') THEN 0 ELSE 1 END) * 200000000000000 + COALESCE(is_favorite, 0) * 100000000000000 + created_at)";
const CHAIN_KEY = "COALESCE(NULLIF(source_chain_name, ''), COALESCE(NULLIF(source_chain_id, ''), 'playground'))";
const CHAIN_WHERE = `AND COALESCE(NULLIF(source_chain_id, ''), 'playground') <> 'playground'
  AND COALESCE(source_chain_type, '') <> 'playground'
  AND COALESCE(source_chain_id, '') NOT LIKE 'roll:%'
  AND COALESCE(source_chain_name, '') NOT LIKE '%.png'
  AND COALESCE(source_chain_name, '') NOT LIKE '%.jpg'
  AND COALESCE(source_chain_name, '') NOT LIKE '%.jpeg'
  AND COALESCE(source_chain_name, '') NOT LIKE '%.webp'
  AND COALESCE(source_chain_name, '') NOT LIKE '%.gif'`;
const DAY = 86400000;
const FAVORITES_LIMIT = 16;

type ShotRow = { id: string; external_source?: string; external_id?: string; created_at: number; is_favorite?: number; width?: number | null; height?: number | null };

interface Options { from: number; to: number; offsetSeconds: number; now: number }

const settle = async <T,>(task: Promise<T>, fallback: T): Promise<T> => {
  try { return await task; } catch (cause) { console.warn('[footprint-gallery]', cause); return fallback; }
};

export async function readFootprintGallery(db: D1Database, userId: string, options: Options, imageUrlOf: (row: ShotRow) => string): Promise<FootprintGallery> {
  const { from, to, offsetSeconds, now } = options;
  const shot = (row: ShotRow): FootprintShot => {
    const width = Number(row.width) || 0, height = Number(row.height) || 0;
    return { id: row.id, imageUrl: imageUrlOf(row), createdAt: Number(row.created_at) || 0, favorite: Number(row.is_favorite || 0) === 1, ...(width > 0 && height > 0 ? { width, height } : {}) };
  };
  const dayExpr = "date(created_at / 1000 + ?, 'unixepoch')";
  const localDayBounds = (date: string) => {
    const [year, month, day] = date.split('-').map(Number);
    const start = Date.UTC(year, month - 1, day) - offsetSeconds * 1000;
    return { start, end: start + DAY - 1 };
  };
  const shotsBetween = async (start: number, end: number, limit: number) => (await db.prepare(`SELECT ${SHOT_COLUMNS} FROM local_generation_history
    WHERE ${RANGE} ORDER BY ${PICK_ORDER} LIMIT ?`).bind(userId, start, end, limit).all<ShotRow>()).results.map(shot);

  const highlights = settle((async () => (await db.prepare(`SELECT ${SHOT_COLUMNS} FROM local_generation_history WHERE ${RANGE}
    ORDER BY COALESCE(is_favorite, 0) DESC, COALESCE(favorite_at, created_at) DESC, created_at DESC LIMIT 15`)
    .bind(userId, from, to).all<ShotRow>()).results.map(shot))(), []);

  // 周视图每日一条胶片（最多 6 张），月/年视图每日一张封面；全部年份最多回看 400 天。
  const days = settle((async () => {
    if (to - from <= 8 * DAY) {
      const rows = (await db.prepare(`SELECT ${dayExpr} AS day, ${SHOT_COLUMNS} FROM local_generation_history WHERE ${RANGE}
        ORDER BY ${PICK_ORDER} LIMIT 2000`).bind(offsetSeconds, userId, from, to).all<ShotRow & { day: string }>()).results;
      const byDay = new Map<string, FootprintShot[]>();
      for (const row of rows) {
        const list = byDay.get(row.day) || [];
        if (list.length < 6) list.push(shot(row));
        byDay.set(row.day, list);
      }
      return [...byDay].sort(([left], [right]) => left.localeCompare(right)).map(([date, shots]) => ({ date, shots }));
    }
    const rows = (await db.prepare(`SELECT ${dayExpr} AS day, ${SHOT_COLUMNS}, MAX(${PICK_SCORE}) AS pick
      FROM local_generation_history WHERE ${RANGE} GROUP BY day ORDER BY day`)
      .bind(offsetSeconds, userId, Math.max(from, to - 400 * DAY), to).all<ShotRow & { day: string }>()).results;
    return rows.map(row => ({ date: row.day, shots: [shot(row)] }));
  })(), []);

  const months = settle((async () => (await db.prepare(`SELECT strftime('%Y-%m', created_at / 1000 + ?, 'unixepoch') AS month, ${SHOT_COLUMNS},
    MAX(${PICK_SCORE}) AS pick
    FROM local_generation_history WHERE ${RANGE} GROUP BY month ORDER BY month`)
    .bind(offsetSeconds, userId, from, to).all<ShotRow & { month: string }>()).results.map(row => ({ month: row.month, cover: shot(row) })))(), []);

  const peak = settle((async () => {
    const row = await db.prepare(`SELECT ${dayExpr} AS day, COUNT(*) AS images FROM ${HISTORY_ALL} WHERE ${RANGE}
      GROUP BY day ORDER BY images DESC, day DESC LIMIT 1`).bind(offsetSeconds, userId, from, to).first<{ day: string; images: number }>();
    if (!row?.day) return null;
    const bounds = localDayBounds(row.day);
    return { date: row.day, images: Number(row.images) || 0, shots: await shotsBetween(bounds.start, bounds.end, 8) };
  })(), null);

  const rhythm = settle((async () => {
    const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    const rows = (await db.prepare(`SELECT CAST(strftime('%w', created_at / 1000 + ?, 'unixepoch') AS INTEGER) AS weekday,
      CAST(strftime('%H', created_at / 1000 + ?, 'unixepoch') AS INTEGER) AS hour, COUNT(*) AS images
      FROM ${HISTORY_ALL} WHERE ${RANGE} GROUP BY weekday, hour`).bind(offsetSeconds, offsetSeconds, userId, from, to).all<{ weekday: number; hour: number; images: number }>()).results;
    for (const row of rows) {
      const weekday = (Number(row.weekday) + 6) % 7, hour = Number(row.hour);
      if (grid[weekday] && hour >= 0 && hour < 24) grid[weekday][hour] += Number(row.images) || 0;
    }
    return grid;
  })(), Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0)));

  const chains = settle((async () => {
    // 每串一张封面（收藏优先）用 MAX 裸列一次取回；放宽到 30 串以覆盖包含回收站排序后的前 10 名；排第一的海报单独补三联拼图。
    const covers = (await db.prepare(`SELECT ${CHAIN_KEY} AS chain_key, ${SHOT_COLUMNS}, COUNT(*) AS images,
      MAX(${PICK_SCORE}) AS pick
      FROM local_generation_history WHERE ${RANGE} ${CHAIN_WHERE} GROUP BY chain_key ORDER BY images DESC, pick DESC LIMIT 30`)
      .bind(userId, from, to).all<ShotRow & { chain_key: string }>()).results;
    if (!covers.length) return [];
    const lead = (await db.prepare(`SELECT ${SHOT_COLUMNS} FROM local_generation_history WHERE ${RANGE} ${CHAIN_WHERE} AND ${CHAIN_KEY} = ?
      ORDER BY ${PICK_ORDER} LIMIT 3`).bind(userId, from, to, covers[0].chain_key).all<ShotRow>()).results.map(shot);
    return covers.map((row, index) => ({ key: row.chain_key, shots: index === 0 && lead.length ? lead : [shot(row)] }));
  })(), []);

  // 画师/角色/标签封面沿用足迹统计的快照与排序，只取当前仍保留的图片。
  const participants = settle((async () => {
    const entries = (await readArtistHistorySnapshotEntries(db, userId, from, to)).sort((left, right) => right.snapshot.at - left.snapshot.at);
    type Bucket = { name: string; images: number; lastAt: number; ids: string[] };
    const collect = (names: (entry: typeof entries[number]) => string[]) => {
      const map = new Map<string, Bucket>();
      for (const entry of entries) for (const name of names(entry)) {
        const bucket = map.get(name) || { name, images: 0, lastAt: entry.snapshot.at, ids: [] };
        bucket.images++;
        if (bucket.ids.length < 4) bucket.ids.push(entry.id);
        map.set(name, bucket);
      }
      return [...map.values()].sort((left, right) => right.images - left.images || right.lastAt - left.lastAt).slice(0, 12);
    };
    const artists = collect(entry => entry.snapshot.artists || []);
    const characters = collect(entry => [...new Set((entry.snapshot.characters || []).map(character => character.name))]);
    const tags = collect(entry => entry.snapshot.tags || []);
    const ids = [...new Set([...artists, ...characters, ...tags].flatMap(bucket => bucket.ids))];
    const rows = new Map<string, ShotRow>();
    for (let index = 0; index < ids.length; index += 90) {
      const page = ids.slice(index, index + 90);
      const result = await db.prepare(`SELECT ${SHOT_COLUMNS} FROM local_generation_history WHERE user_id = ? AND id IN (${page.map(() => '?').join(',')})`)
        .bind(userId, ...page).all<ShotRow>();
      for (const row of result.results) rows.set(row.id, row);
    }
    const covers = (buckets: Bucket[]) => buckets.flatMap(bucket => {
      const available = bucket.ids.map(id => rows.get(id)).filter((row): row is ShotRow => Boolean(row));
      const picked = available.find(row => Number(row.is_favorite || 0) === 1) || available[0];
      return picked ? [{ name: bucket.name, shot: shot(picked) }] : [];
    });
    return { artists: covers(artists), characters: covers(characters), tags: covers(tags) };
  })(), { artists: [], characters: [], tags: [] });

  // 当前周期收藏精选长廊：只取亲手点过红心的保留作品；优先跨不同日期均匀抽样，避免同日连拍刷屏，按时间轴从早到晚展示画风演进。
  const favorites = settle((async () => {
    const rows = (await db.prepare(`SELECT ${dayExpr} AS day, ${SHOT_COLUMNS}
      FROM local_generation_history WHERE ${RANGE} AND COALESCE(is_favorite, 0) = 1
      ORDER BY created_at ASC, id ASC LIMIT 400`).bind(offsetSeconds, userId, from, to).all<ShotRow & { day: string }>()).results;
    if (!rows.length) return [];
    const byDay = new Map<string, ShotRow[]>();
    for (const row of rows) {
      const list = byDay.get(row.day) || [];
      list.push(row);
      byDay.set(row.day, list);
    }
    const isExternal = (row: ShotRow) => row.external_source === 'st-chatu8' || row.external_source === 'st-baibai';
    const pickDayBest = (list: ShotRow[]) => [...list].reverse().find(row => !isExternal(row)) || list[list.length - 1];
    let picked: ShotRow[];
    if (byDay.size >= FAVORITES_LIMIT) {
      const daysList = [...byDay.values()];
      picked = Array.from({ length: FAVORITES_LIMIT }, (_, index) => {
        const pos = Math.round(index * (daysList.length - 1) / (FAVORITES_LIMIT - 1));
        return pickDayBest(daysList[pos]);
      });
    } else if (rows.length <= FAVORITES_LIMIT) {
      picked = rows;
    } else {
      // 不同天数不足上限：每天先保一张，剩余名额按时间均匀从其余收藏里补齐。
      const selected = new Set<string>();
      for (const list of byDay.values()) selected.add(pickDayBest(list).id);
      const rest = rows.filter(row => !selected.has(row.id));
      const need = FAVORITES_LIMIT - selected.size;
      for (let index = 0; index < need && rest.length; index++) {
        const pos = need === 1 ? rest.length - 1 : Math.round(index * (rest.length - 1) / (need - 1));
        selected.add(rest[pos].id);
      }
      picked = rows.filter(row => selected.has(row.id));
    }
    return picked.map(shot);
  })(), []);

  // 那年今日：从一年前开始往回找最近一个有作品的同月同日。
  const memory = settle((async () => {
    const local = new Date(now + offsetSeconds * 1000);
    const candidates = [1, 2, 3, 4, 5].flatMap(yearsAgo => {
      const target = new Date(Date.UTC(local.getUTCFullYear() - yearsAgo, local.getUTCMonth(), local.getUTCDate()));
      if (target.getUTCMonth() !== local.getUTCMonth()) return [];
      return [{ yearsAgo, date: target.toISOString().slice(0, 10) }];
    });
    const found = await Promise.all(candidates.map(async candidate => {
      const bounds = localDayBounds(candidate.date);
      return { ...candidate, shots: await shotsBetween(bounds.start, bounds.end, 6) };
    }));
    return found.find(item => item.shots.length > 0) || null;
  })(), null);

  const [highlightRows, dayRows, monthRows, peakRow, rhythmGrid, chainRows, participantRows, favoriteRows, memoryRow] = await Promise.all([
    highlights, days, months, peak, rhythm, chains, participants, favorites, memory,
  ]);
  return {
    highlights: highlightRows,
    days: dayRows,
    months: monthRows,
    peak: peakRow,
    rhythm: rhythmGrid,
    chains: chainRows.filter(row => row.shots.length > 0),
    artists: participantRows.artists,
    characters: participantRows.characters,
    tags: participantRows.tags,
    favorites: favoriteRows,
    memory: memoryRow,
  };
}
