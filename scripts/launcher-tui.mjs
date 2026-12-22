/**
 * 零依赖终端二维码与真彩启动仪表盘（支持 Windows Terminal 亚克力与原生 conhost 降级）。
 * 设计目标：启动快、界面自明、全角字符对齐稳定、非交互/打包模式零副作用。
 */
import { readFileSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// ==================== 1. 轻量级标准 QR Code（Model 2, Byte 模式, EC Level L, Version 1-6） ====================

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

// Level L 参数表：覆盖最多 134 字节 URL，局域网地址通常在 20~35 字节（Version 2-3）。
const QR_VERSIONS = [
  null,
  { version: 1, size: 21, dataBytes: 19, ecPerBlock: 7, blocks: 1, align: [] },
  { version: 2, size: 25, dataBytes: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { version: 3, size: 29, dataBytes: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { version: 4, size: 33, dataBytes: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { version: 5, size: 37, dataBytes: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { version: 6, size: 41, dataBytes: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
];

function formatInfoBits(mask) {
  // EC Level L = 01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function buildQrCodewords(bytes, spec) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const byte of bytes) pushBits(byte, 8);
  const maxBits = spec.dataBytes * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  let padToggle = 0;
  while (data.length < spec.dataBytes) {
    data.push(padToggle === 0 ? 0xec : 0x11);
    padToggle ^= 1;
  }

  const blockSize = Math.floor(spec.dataBytes / spec.blocks);
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const slice = data.slice(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeEc(slice, spec.ecPerBlock));
  }
  const result = [];
  for (let i = 0; i < blockSize; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) result.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) result.push(ecBlocks[b][i]);
  }
  return result;
}

export function createQrMatrix(text) {
  const bytes = Buffer.from(String(text || ''), 'utf8');
  const spec = QR_VERSIONS.slice(1).find(item => bytes.length + 2 <= item.dataBytes);
  if (!spec) return null;

  const { size, align } = spec;
  const modules = Array.from({ length: size }, () => new Int8Array(size));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
  const setFunc = (r, c, dark) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = dark ? 1 : 0;
    isFunc[r][c] = 1;
  };

  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setFunc(r, c, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const r of align) {
    for (const c of align) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          setFunc(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i <= 8; i += 1) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  for (let i = size - 8; i < size; i += 1) {
    setFunc(8, i, false);
    setFunc(i, 8, false);
  }
  setFunc(size - 8, 8, true);

  // Place data bits
  const codewords = buildQrCodewords(bytes, spec);
  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        const bit = bitIdx < codewords.length * 8
          ? (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1
          : 0;
        modules[r][c] = bit;
        bitIdx += 1;
      }
    }
    upward = !upward;
  }

  // Evaluate 8 masks and choose lowest penalty
  const maskPredicates = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  const applyFormat = (grid, mask) => {
    const bits = formatInfoBits(mask);
    for (let i = 0; i <= 5; i += 1) grid[8][i] = (bits >> (14 - i)) & 1;
    grid[8][7] = (bits >> 8) & 1;
    grid[8][8] = (bits >> 7) & 1;
    grid[7][8] = (bits >> 6) & 1;
    for (let i = 9; i < 15; i += 1) grid[14 - i][8] = (bits >> (14 - i)) & 1;
    for (let i = 0; i < 8; i += 1) grid[8][size - 1 - i] = (bits >> i) & 1;
    for (let i = 0; i < 7; i += 1) grid[size - 1 - i][8] = (bits >> (14 - i)) & 1;
    grid[size - 8][8] = 1;
  };

  const penalty = grid => {
    let score = 0;
    for (let r = 0; r < size; r += 1) {
      let run = 1;
      for (let c = 1; c < size; c += 1) {
        if (grid[r][c] === grid[r][c - 1]) run += 1;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      if (run >= 5) score += run - 2;
    }
    for (let c = 0; c < size; c += 1) {
      let run = 1;
      for (let r = 1; r < size; r += 1) {
        if (grid[r][c] === grid[r - 1][c]) run += 1;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      if (run >= 5) score += run - 2;
    }
    let dark = 0;
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (grid[r][c]) dark += 1;
        if (r + 1 < size && c + 1 < size) {
          const v = grid[r][c];
          if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
        }
      }
    }
    const ratio = Math.abs((dark * 100) / (size * size) - 50);
    score += Math.floor(ratio / 5) * 10;
    return score;
  };

  let bestGrid = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map(row => Int8Array.from(row));
    const pred = maskPredicates[mask];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (!isFunc[r][c] && pred(r, c)) candidate[r][c] ^= 1;
      }
    }
    applyFormat(candidate, mask);
    const score = penalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }
  return bestGrid;
}

/**
 * 将 URL 渲染为半块字符终端二维码（白底黑码 + 1 格静区，毛玻璃和暗色背景下均可高对比扫码）。
 * @param {string} text
 * @returns {{ lines: string[], width: number } | null}
 */
export function renderQrHalfBlocks(text) {
  const matrix = createQrMatrix(text);
  if (!matrix) return null;
  const size = matrix.length;
  const quiet = 1;
  const total = size + quiet * 2;
  const at = (r, c) => {
    const mr = r - quiet;
    const mc = c - quiet;
    if (mr < 0 || mr >= size || mc < 0 || mc >= size) return 0;
    return matrix[mr][mc];
  };
  // 深墨黑前景色 + 柔和亮白背景色：扫码对比度高且不刺眼
  const style = '\x1b[38;2;15;18;28m\x1b[48;2;241;245;249m';
  const halfQuietStyle = '\x1b[38;2;241;245;249m';
  const reset = '\x1b[0m';
  const lines = [];
  for (let r = 0; r < total; r += 2) {
    if (r + 1 >= total) {
      // 奇数高度的最后一行属于底部 1 格静区，仅绘制上半白块，保持上下静区完全对称
      lines.push(`${halfQuietStyle}${'▀'.repeat(total)}${reset}`);
      continue;
    }
    let row = style;
    for (let c = 0; c < total; c += 1) {
      const top = at(r, c);
      const bot = at(r + 1, c);
      if (top && bot) row += '█';
      else if (top && !bot) row += '▀';
      else if (!top && bot) row += '▄';
      else row += ' ';
    }
    row += reset;
    lines.push(row);
  }
  return { lines, width: total };
}

// ==================== 2. ANSI 真彩样式与宽字符对齐工具 ====================

const ESC = '\x1b[';
const RESET = '\x1b[0m';
const fg = (r, g, b) => `${ESC}38;2;${r};${g};${b}m`;
const bg = (r, g, b) => `${ESC}48;2;${r};${g};${b}m`;

export const DEFAULT_LAUNCHER_THEME = 'blue';
export const DEFAULT_LAUNCHER_THEME_FILE = join('local-data', 'launcher-theme.json');
export const LAUNCHER_THEME_PRESETS = [
  { id: 'blue', hex: '#0D8BF2' },
  { id: 'orange', hex: '#F97316' },
  { id: 'amber', hex: '#F59E0B' },
  { id: 'crimson', hex: '#F43F5E' },
  { id: 'emerald', hex: '#10B981' },
  { id: 'violet', hex: '#A855F7' },
];

const HEX_COLOR_RE = /^#?([0-9a-f]{6})$/i;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function parseLauncherHex(input) {
  if (typeof input !== 'string') return null;
  const match = HEX_COLOR_RE.exec(input.trim());
  if (!match) return null;
  const hex = `#${match[1].toLowerCase()}`;
  return {
    hex,
    rgb: [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ],
  };
}

function resolveThemeKey(input) {
  if (typeof input !== 'string') return null;
  const text = input.trim().toLowerCase();
  if (!text) return null;
  const preset = LAUNCHER_THEME_PRESETS.find(item => item.id === text || item.hex.toLowerCase() === text);
  if (preset) return preset.id;
  const parsed = parseLauncherHex(text);
  return parsed ? parsed.hex : null;
}

export function normalizeLauncherTheme(input) {
  return resolveThemeKey(input) || DEFAULT_LAUNCHER_THEME;
}

export function nextLauncherTheme(currentTheme) {
  const key = resolveThemeKey(currentTheme) || DEFAULT_LAUNCHER_THEME;
  const index = LAUNCHER_THEME_PRESETS.findIndex(item => item.id === key);
  if (index < 0) return LAUNCHER_THEME_PRESETS[0].id;
  return LAUNCHER_THEME_PRESETS[(index + 1) % LAUNCHER_THEME_PRESETS.length].id;
}

function rgbToHsl([r, g, b]) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (delta > 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 1);
  const light = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hue < 60) { rp = c; gp = x; }
  else if (hue < 120) { rp = x; gp = c; }
  else if (hue < 180) { gp = c; bp = x; }
  else if (hue < 240) { gp = x; bp = c; }
  else if (hue < 300) { rp = x; bp = c; }
  else { rp = c; bp = x; }
  return [
    Math.round((rp + m) * 255),
    Math.round((gp + m) * 255),
    Math.round((bp + m) * 255),
  ];
}

/**
 * 由单个主强调色派生整套 TUI 调色板；支持预设 id、预设色值或任意 #RRGGBB，非法输入回退 blue。
 */
export function createLauncherPalette(themeIdOrHex = DEFAULT_LAUNCHER_THEME) {
  const theme = resolveThemeKey(themeIdOrHex) || DEFAULT_LAUNCHER_THEME;
  const preset = LAUNCHER_THEME_PRESETS.find(item => item.id === theme);
  const base = parseLauncherHex(preset ? preset.hex : theme) || parseLauncherHex(LAUNCHER_THEME_PRESETS[0].hex);
  const [h, s, l] = rgbToHsl(base.rgb);
  const accentLightRgb = hslToRgb(h, s, Math.min(0.92, l + 0.1));
  const accentSoftRgb = hslToRgb(h, s, Math.min(0.96, l + 0.2));
  const pillPinBg = hslToRgb(h, Math.min(s, 0.75), 0.2);
  const pillPinFg = hslToRgb(h, Math.min(s, 0.9), 0.8);
  const keyCapBg = hslToRgb(h, Math.min(s, 0.65), 0.18);
  return {
    theme,
    themeHex: base.hex,
    brandGradient: [base.rgb, accentSoftRgb],
    // 中性色保持稳定中性，确保暗底或亮色壁纸下都清晰可读
    border: fg(47, 54, 71),
    muted: fg(147, 157, 181),
    subtle: fg(186, 196, 218),
    text: fg(240, 242, 248),
    bright: `${ESC}1m${fg(248, 250, 255)}`,
    // 主强调色派生
    borderAccent: fg(...base.rgb),
    accent: fg(...base.rgb),
    accentLight: fg(...accentLightRgb),
    accentSoft: fg(...accentSoftRgb),
    // 语义色独立于主色，避免成功/警告/错误语义被主题改色
    green: fg(52, 211, 153),
    amber: fg(251, 191, 36),
    red: fg(248, 113, 113),
    pillGreen: `${bg(16, 56, 44)}${fg(94, 234, 178)}`,
    pillAmber: `${bg(66, 48, 16)}${fg(253, 224, 71)}`,
    pillRed: `${bg(74, 25, 32)}${fg(252, 165, 165)}`,
    pillPin: `${bg(...pillPinBg)}${ESC}1m${fg(...pillPinFg)}`,
    keyCap: `${bg(...keyCapBg)}${fg(...accentSoftRgb)}`,
  };
}

export const PALETTE = createLauncherPalette(DEFAULT_LAUNCHER_THEME);

/**
 * 读取启动台主题：NAI_LAUNCHER_THEME 有效时优先，其次 local-data/launcher-theme.json，非法或缺失回退 blue。
 */
export function loadLauncherTheme({
  env = process.env,
  filePath = DEFAULT_LAUNCHER_THEME_FILE,
} = {}) {
  const fromEnv = resolveThemeKey(env?.NAI_LAUNCHER_THEME);
  if (fromEnv) return fromEnv;
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    const fromFile = resolveThemeKey(parsed?.theme);
    if (fromFile) return fromFile;
  } catch { /* 配置缺失或损坏时回退默认主题 */ }
  return DEFAULT_LAUNCHER_THEME;
}

/**
 * 原子写入主题配置（临时文件 + rename），失败静默返回 false，不影响启动台运行。
 */
export async function saveLauncherTheme(theme, { filePath = DEFAULT_LAUNCHER_THEME_FILE } = {}) {
  const normalized = resolveThemeKey(theme);
  if (!normalized) return false;
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  try {
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(tmpPath, `${JSON.stringify({ theme: normalized })}\n`, 'utf8');
    await rename(tmpPath, filePath);
    return true;
  } catch {
    try { await rm(tmpPath, { force: true }); } catch { /* ignore */ }
    return false;
  }
}

const ANSI_OSC_RE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const ANSI_CSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;

export function stripAnsi(text) {
  return String(text || '').replace(ANSI_OSC_RE, '').replace(ANSI_CSI_RE, '');
}

function isWideCodePoint(cp) {
  return (
    (cp >= 0x1100 && cp <= 0x115f)
    || cp === 0x231a || cp === 0x231b
    || (cp >= 0x23e9 && cp <= 0x23f3)
    || (cp >= 0x23f8 && cp <= 0x23fa)
    || cp === 0x25fd || cp === 0x25fe
    || cp === 0x2614 || cp === 0x2615
    || (cp >= 0x2648 && cp <= 0x2653)
    || cp === 0x267f || cp === 0x2693 || cp === 0x26a1
    || cp === 0x26aa || cp === 0x26ab
    || cp === 0x26bd || cp === 0x26be
    || cp === 0x26c4 || cp === 0x26c5
    || cp === 0x26ce || cp === 0x26d4 || cp === 0x26ea
    || cp === 0x26f2 || cp === 0x26f3 || cp === 0x26f5 || cp === 0x26fa || cp === 0x26fd
    || cp === 0x2705 || cp === 0x270a || cp === 0x270b || cp === 0x2728
    || cp === 0x274c || cp === 0x274e
    || (cp >= 0x2753 && cp <= 0x2755)
    || cp === 0x2757
    || (cp >= 0x2795 && cp <= 0x2797)
    || cp === 0x27b0 || cp === 0x27bf
    || cp === 0x2b1b || cp === 0x2b1c || cp === 0x2b50 || cp === 0x2b55
    || (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f)
    || (cp >= 0xac00 && cp <= 0xd7a3)
    || (cp >= 0xf900 && cp <= 0xfaff)
    || (cp >= 0xfe10 && cp <= 0xfe19)
    || (cp >= 0xfe30 && cp <= 0xfe6f)
    || (cp >= 0xff00 && cp <= 0xff60)
    || (cp >= 0xffe0 && cp <= 0xffe6)
    || (cp >= 0x1f300 && cp <= 0x1faff)
  );
}

export function displayWidth(text) {
  const plain = stripAnsi(text);
  let width = 0;
  for (const ch of plain) {
    const cp = ch.codePointAt(0);
    if (cp === 0xfe0f || cp === 0xfe0e || cp === 0x200d) continue;
    width += isWideCodePoint(cp) ? 2 : 1;
  }
  return width;
}

export function padEndDisplay(text, targetWidth) {
  const width = displayWidth(text);
  return width >= targetWidth ? text : `${text}${' '.repeat(targetWidth - width)}`;
}

export function centerDisplay(text, targetWidth) {
  const width = displayWidth(text);
  if (width >= targetWidth) return text;
  const left = Math.floor((targetWidth - width) / 2);
  const right = targetWidth - width - left;
  return `${' '.repeat(left)}${text}${' '.repeat(right)}`;
}

export function truncateDisplay(text, maxWidth) {
  if (maxWidth <= 0) return '';
  const plain = stripAnsi(text);
  if (displayWidth(plain) <= maxWidth) return plain;
  let out = '';
  let w = 0;
  for (const ch of plain) {
    const cw = isWideCodePoint(ch.codePointAt(0)) ? 2 : 1;
    if (w + cw > maxWidth - 1) break;
    out += ch;
    w += cw;
  }
  return `${out}…`;
}

export function gradientText(text, startRgb, endRgb, bold = true) {
  const chars = [...String(text)];
  const denom = Math.max(1, chars.length - 1);
  return chars.map((ch, i) => {
    const t = i / denom;
    const r = Math.round(startRgb[0] + (endRgb[0] - startRgb[0]) * t);
    const g = Math.round(startRgb[1] + (endRgb[1] - startRgb[1]) * t);
    const b = Math.round(startRgb[2] + (endRgb[2] - startRgb[2]) * t);
    return `${bold ? '\x1b[1m' : ''}${fg(r, g, b)}${ch}`;
  }).join('') + RESET;
}

export function oscLink(url, label = url) {
  return `\x1b]8;;${url}\x1b\\${label}\x1b]8;;\x1b\\`;
}

// ==================== 2.5 五语本地化词典与系统语言检测 ====================

export const SUPPORTED_LAUNCHER_LANGUAGES = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko'];

/**
 * 将 BCP-47 / POSIX locale 字符串归一化为项目支持的 5 种语言之一。
 * 未匹配语种统一回退为英文，避免海外用户看到无法识别的中文。
 */
export function mapLocaleToLanguage(raw) {
  const cleaned = String(raw || '').trim().replace(/_/g, '-').replace(/\..*$/, '').replace(/@.*$/, '');
  if (!cleaned || /^(c|posix)$/i.test(cleaned)) return '';
  const lower = cleaned.toLowerCase();
  if (lower === 'zh-tw' || lower === 'zh-hk' || lower === 'zh-mo' || lower.startsWith('zh-hant')) return 'zh-TW';
  if (lower === 'zh' || lower.startsWith('zh-')) return 'zh-CN';
  if (lower === 'ja' || lower.startsWith('ja-')) return 'ja';
  if (lower === 'ko' || lower.startsWith('ko-')) return 'ko';
  return 'en';
}

export function detectLauncherLanguage({
  env = process.env,
  intlLocale = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().locale; } catch { return ''; }
  })(),
} = {}) {
  const explicit = mapLocaleToLanguage(env.NAI_LANG);
  if (explicit) return explicit;
  const posix = mapLocaleToLanguage(env.LC_ALL || env.LC_MESSAGES || env.LANG);
  if (posix) return posix;
  return mapLocaleToLanguage(intlLocale) || 'en';
}

const LAUNCHER_MESSAGES = {
  'zh-CN': {
    titleStarting: 'NAI Atelier · 启动中',
    titleError: 'NAI Atelier · 启动失败',
    badgeStarting: 'STARTING',
    badgeRunning: 'RUNNING',
    badgeError: 'ERROR',
    logsTitle: '实时日志',
    logsHint: count => `（最近 ${count} 条，按 3 / Esc 返回卡片）`,
    logsEmpty: '暂无输出日志',
    initDefault: '正在准备本地工作空间...',
    startingFallback: '正在初始化本地服务...',
    stepDeps: '检查依赖与构建产物',
    stepDepsCheck: '检查依赖与产物...',
    stepDepsUnchanged: '代码未变化',
    stepDepsBuilding: '构建最新版本...',
    stepDepsBuilt: sec => `构建完成 ${sec}s`,
    stepDepsBuildFailed: '构建失败',
    stepWorker: '启动核心页面服务',
    stepWorkerParallel: '并行启动中...',
    stepWorkerWrangler: 'Wrangler 回退启动...',
    stepGateway: '启动图片与代理网关',
    stepGatewayInit: '初始化网关与缓存...',
    stepGatewayPort: port => `端口 ${port}`,
    statusDepsRestore: '本地运行依赖缺失，正在按项目配置恢复...',
    statusBuilding: '正在构建最新版本（本地快速构建）...',
    statusParallel: '核心页面服务与图片网关正在并行启动...',
    entryLabel: '入口',
    errorTitle: '启动未能完成',
    errorDefault: '请查看下方详细错误信息',
    labelLocal: '电脑访问',
    labelMobile: '手机访问',
    labelPin: '访问密码',
    labelProxy: '出站代理',
    labelData: '数据目录',
    labelTags: 'Tag 词库',
    noLan: '未检测到局域网地址',
    proxyDirect: '直连（未检测到代理）',
    tagsReadyCount: count => (count >= 10_000 ? `已就绪 · ${(count / 10_000).toFixed(1)} 万条` : count > 0 ? `已就绪 · ${count} 条` : '已就绪'),
    tagsMissing: '未安装（设置中下载）',
    noticeTagsMissing: '未检测到 Tag 词库（请在「设置 → Tag 词库」安装）',
    noticeWranglerFallback: '已自动回退至 Wrangler 模式运行',
    scanHint: '手机扫码直连',
    keyOpen: '打开页面',
    keyRestart: '重启',
    keyLogs: '日志',
    keyBack: '返回卡片',
    keyQuit: '退出',
    keyTheme: '主题',
    toastOpened: url => `已唤起浏览器：${url}`,
    toastRestarting: '正在重启本地服务...',
  },
  'zh-TW': {
    titleStarting: 'NAI Atelier · 啟動中',
    titleError: 'NAI Atelier · 啟動失敗',
    badgeStarting: 'STARTING',
    badgeRunning: 'RUNNING',
    badgeError: 'ERROR',
    logsTitle: '即時日誌',
    logsHint: count => `（最近 ${count} 筆，按 3 / Esc 返回卡片）`,
    logsEmpty: '暫無輸出日誌',
    initDefault: '正在準備本機工作空間...',
    startingFallback: '正在初始化本機服務...',
    stepDeps: '檢查相依套件與建置產物',
    stepDepsCheck: '檢查套件與產物...',
    stepDepsUnchanged: '程式碼未變更',
    stepDepsBuilding: '建置最新版本...',
    stepDepsBuilt: sec => `建置完成 ${sec}s`,
    stepDepsBuildFailed: '建置失敗',
    stepWorker: '啟動核心頁面服務',
    stepWorkerParallel: '平行啟動中...',
    stepWorkerWrangler: 'Wrangler 回退啟動...',
    stepGateway: '啟動圖片與代理閘道',
    stepGatewayInit: '初始化閘道與快取...',
    stepGatewayPort: port => `連接埠 ${port}`,
    statusDepsRestore: '本機執行相依套件缺失，正在依專案設定還原...',
    statusBuilding: '正在建置最新版本（本機快速建置）...',
    statusParallel: '核心頁面服務與圖片閘道正在平行啟動...',
    entryLabel: '入口',
    errorTitle: '啟動未能完成',
    errorDefault: '請檢視下方詳細錯誤資訊',
    labelLocal: '電腦存取',
    labelMobile: '手機存取',
    labelPin: '存取密碼',
    labelProxy: '出站代理',
    labelData: '資料目錄',
    labelTags: 'Tag 詞庫',
    noLan: '未偵測到區網位址',
    proxyDirect: '直連（未偵測到代理）',
    tagsReadyCount: count => (count >= 10_000 ? `已就緒 · ${(count / 10_000).toFixed(1)} 萬筆` : count > 0 ? `已就緒 · ${count} 筆` : '已就緒'),
    tagsMissing: '未安裝（於設定下載）',
    noticeTagsMissing: '未偵測到 Tag 詞庫（請在「設定 → Tag 詞庫」安裝）',
    noticeWranglerFallback: '已自動回退至 Wrangler 模式執行',
    scanHint: '手機掃碼直連',
    keyOpen: '開啟頁面',
    keyRestart: '重啟',
    keyLogs: '日誌',
    keyBack: '返回卡片',
    keyQuit: '結束',
    keyTheme: '主題',
    toastOpened: url => `已開啟瀏覽器：${url}`,
    toastRestarting: '正在重新啟動本機服務...',
  },
  en: {
    titleStarting: 'NAI Atelier · Starting',
    titleError: 'NAI Atelier · Error',
    badgeStarting: 'STARTING',
    badgeRunning: 'RUNNING',
    badgeError: 'ERROR',
    logsTitle: 'Live Logs',
    logsHint: count => `(${count} lines · press 3 / Esc to return)`,
    logsEmpty: 'No logs yet',
    initDefault: 'Preparing local workspace...',
    startingFallback: 'Initializing local server...',
    stepDeps: 'Check dependencies & build',
    stepDepsCheck: 'Checking...',
    stepDepsUnchanged: 'Up to date',
    stepDepsBuilding: 'Building latest...',
    stepDepsBuilt: sec => `Built in ${sec}s`,
    stepDepsBuildFailed: 'Build failed',
    stepWorker: 'Start core page worker',
    stepWorkerParallel: 'Starting...',
    stepWorkerWrangler: 'Wrangler fallback...',
    stepGateway: 'Start media & proxy gateway',
    stepGatewayInit: 'Initializing...',
    stepGatewayPort: port => `Port ${port}`,
    statusDepsRestore: 'Restoring missing runtime dependencies...',
    statusBuilding: 'Building latest local bundle...',
    statusParallel: 'Starting core worker and media gateway...',
    entryLabel: 'URL',
    errorTitle: 'Failed to start server',
    errorDefault: 'See the detailed error below',
    labelLocal: 'Local',
    labelMobile: 'Mobile',
    labelPin: 'PIN',
    labelProxy: 'Proxy',
    labelData: 'Data',
    labelTags: 'Tags',
    noLan: 'No LAN address found',
    proxyDirect: 'Direct (no proxy)',
    tagsReadyCount: count => (count >= 10_000 ? `Ready · ${Math.round(count / 1000)}k tags` : count > 0 ? `Ready · ${count} tags` : 'Ready'),
    tagsMissing: 'Not installed (Settings)',
    noticeTagsMissing: 'Tag dictionary missing (install in Settings)',
    noticeWranglerFallback: 'Running in Wrangler fallback mode',
    scanHint: 'Scan on phone',
    keyOpen: 'Open',
    keyRestart: 'Restart',
    keyLogs: 'Logs',
    keyBack: 'Back',
    keyQuit: 'Quit',
    keyTheme: 'Theme',
    toastOpened: url => `Opened browser: ${url}`,
    toastRestarting: 'Restarting local server...',
  },
  ja: {
    titleStarting: 'NAI Atelier · 起動中',
    titleError: 'NAI Atelier · 起動失敗',
    badgeStarting: 'STARTING',
    badgeRunning: 'RUNNING',
    badgeError: 'ERROR',
    logsTitle: 'ライブログ',
    logsHint: count => `（直近 ${count} 件・3 / Esc で戻る）`,
    logsEmpty: 'ログはまだありません',
    initDefault: 'ローカル環境を準備中...',
    startingFallback: 'ローカルサーバーを初期化中...',
    stepDeps: '依存関係とビルドを確認',
    stepDepsCheck: '確認中...',
    stepDepsUnchanged: '変更なし',
    stepDepsBuilding: '最新版をビルド中...',
    stepDepsBuilt: sec => `ビルド完了 ${sec}s`,
    stepDepsBuildFailed: 'ビルド失敗',
    stepWorker: 'コアページサービスを起動',
    stepWorkerParallel: '並列起動中...',
    stepWorkerWrangler: 'Wrangler で起動中...',
    stepGateway: '画像・プロキシゲートウェイを起動',
    stepGatewayInit: '初期化中...',
    stepGatewayPort: port => `ポート ${port}`,
    statusDepsRestore: '不足している依存パッケージを復元中...',
    statusBuilding: '最新版をローカルビルド中...',
    statusParallel: 'コアサービスと画像ゲートウェイを並列起動中...',
    entryLabel: 'URL',
    errorTitle: '起動できませんでした',
    errorDefault: '下の詳細エラーを確認してください',
    labelLocal: 'PC',
    labelMobile: 'スマホ',
    labelPin: 'PIN',
    labelProxy: 'プロキシ',
    labelData: 'データ',
    labelTags: 'タグ辞書',
    noLan: 'LAN アドレス未検出',
    proxyDirect: '直接接続（プロキシなし）',
    tagsReadyCount: count => (count >= 10_000 ? `準備完了 · ${(count / 10_000).toFixed(1)}万件` : count > 0 ? `準備完了 · ${count}件` : '準備完了'),
    tagsMissing: '未導入（設定で取得）',
    noticeTagsMissing: 'タグ辞書が未導入です（設定から導入）',
    noticeWranglerFallback: 'Wrangler フォールバックモードで稼働中',
    scanHint: 'スマホでスキャン',
    keyOpen: '開く',
    keyRestart: '再起動',
    keyLogs: 'ログ',
    keyBack: '戻る',
    keyQuit: '終了',
    keyTheme: 'テーマ',
    toastOpened: url => `ブラウザを開きました: ${url}`,
    toastRestarting: 'ローカルサーバーを再起動中...',
  },
  ko: {
    titleStarting: 'NAI Atelier · 시작 중',
    titleError: 'NAI Atelier · 시작 실패',
    badgeStarting: 'STARTING',
    badgeRunning: 'RUNNING',
    badgeError: 'ERROR',
    logsTitle: '실시간 로그',
    logsHint: count => `(최근 ${count}줄 · 3 / Esc 복귀)`,
    logsEmpty: '출력 로그가 없습니다',
    initDefault: '로컬 작업 공간을 준비하는 중...',
    startingFallback: '로컬 서버 초기화 중...',
    stepDeps: '의존성 및 빌드 확인',
    stepDepsCheck: '확인 중...',
    stepDepsUnchanged: '변경 없음',
    stepDepsBuilding: '최신 버전 빌드 중...',
    stepDepsBuilt: sec => `빌드 완료 ${sec}s`,
    stepDepsBuildFailed: '빌드 실패',
    stepWorker: '핵심 페이지 서비스 시작',
    stepWorkerParallel: '병렬 시작 중...',
    stepWorkerWrangler: 'Wrangler 대체 시작...',
    stepGateway: '이미지·프록시 게이트웨이 시작',
    stepGatewayInit: '초기화 중...',
    stepGatewayPort: port => `포트 ${port}`,
    statusDepsRestore: '누락된 실행 의존성을 복구하는 중...',
    statusBuilding: '최신 버전을 로컬 빌드하는 중...',
    statusParallel: '핵심 서비스와 이미지 게이트웨이를 병렬 시작 중...',
    entryLabel: '주소',
    errorTitle: '서버를 시작하지 못했습니다',
    errorDefault: '아래 상세 오류를 확인해 주세요',
    labelLocal: 'PC',
    labelMobile: '모바일',
    labelPin: 'PIN',
    labelProxy: '프록시',
    labelData: '데이터',
    labelTags: '태그 사전',
    noLan: 'LAN 주소 없음',
    proxyDirect: '직접 연결 (프록시 없음)',
    tagsReadyCount: count => (count >= 10_000 ? `준비됨 · ${(count / 10_000).toFixed(1)}만개` : count > 0 ? `준비됨 · ${count}개` : '준비됨'),
    tagsMissing: '미설치 (설정에서 다운로드)',
    noticeTagsMissing: '태그 사전 미설치 (설정에서 다운로드)',
    noticeWranglerFallback: 'Wrangler 대체 모드로 실행 중',
    scanHint: '모바일 스캔 연결',
    keyOpen: '열기',
    keyRestart: '재시작',
    keyLogs: '로그',
    keyBack: '돌아가기',
    keyQuit: '종료',
    keyTheme: '테마',
    toastOpened: url => `브라우저 열림: ${url}`,
    toastRestarting: '로컬 서버를 재시작하는 중...',
  },
};

export function getLauncherMessages(language = 'zh-CN') {
  return LAUNCHER_MESSAGES[language] || LAUNCHER_MESSAGES.en;
}

// ==================== 3. 仪表盘卡片渲染器 ====================

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export function shouldEnableLauncherTui({
  stdout = process.stdout,
  env = process.env,
  packaged = env.NAI_PACKAGED === '1',
} = {}) {
  if (packaged) return false;
  if (env.CI || env.NAI_PLAIN_LOG === '1' || env.NAI_TUI === '0') return false;
  if (!stdout?.isTTY) return false;
  return true;
}

export function renderLauncherFrame(state, {
  columns = 76,
  spinnerIndex = 0,
  showHotkeys = true,
  mode = 'dashboard',
  logs = [],
  language = state.language || 'zh-CN',
  palette = PALETTE,
} = {}) {
  const m = getLauncherMessages(language);
  const boxWidth = Math.max(58, Math.min(76, (columns || 76) - 2));
  const inner = boxWidth - 2;
  const P = palette;
  const [brandStart, brandEnd] = P.brandGradient || PALETTE.brandGradient;
  const B = P.border;
  const BA = P.borderAccent;

  const hLine = (left, fill, right, color = B) => `${color}${left}${fill.repeat(inner)}${right}${RESET}`;
  const row = (content, padLeft = 2) => {
    const body = `${' '.repeat(padLeft)}${content}`;
    return `${B}│${RESET}${padEndDisplay(body, inner)}${B}│${RESET}`;
  };
  const brand = `${gradientText('✦  N A I   A T E L I E R', brandStart, brandEnd)}`
    + (state.version ? `  ${P.muted}v${state.version}${RESET}` : '');

  let badge = '';
  if (state.phase === 'running') {
    const sec = state.elapsedSec ? ` · ${state.elapsedSec}s` : '';
    badge = `${P.pillGreen} ● ${m.badgeRunning}${sec} ${RESET}`;
  } else if (state.phase === 'error') {
    badge = `${P.pillRed} ✕ ${m.badgeError} ${RESET}`;
  } else {
    const spin = SPINNER_FRAMES[spinnerIndex % SPINNER_FRAMES.length];
    badge = `${P.pillAmber} ${spin} ${m.badgeStarting} ${RESET}`;
  }

  const headerGap = Math.max(1, inner - 4 - displayWidth(brand) - displayWidth(badge));
  const lines = [
    hLine('╭', '─', '╮', BA),
    row(`${brand}${' '.repeat(headerGap)}${badge}`),
    hLine('├', '─', '┤', B),
  ];

  if (mode === 'logs') {
    lines.push(row(`${P.accentLight}${m.logsTitle}${RESET}  ${P.muted}${m.logsHint(logs.length)}${RESET}`));
    lines.push(row(''));
    const maxLogRows = 14;
    const visible = logs.slice(-maxLogRows);
    if (visible.length === 0) {
      lines.push(row(`${P.muted}${m.logsEmpty}${RESET}`));
    } else {
      for (const entry of visible) {
        const prefix = entry.level === 'error'
          ? `${P.red}│${RESET} `
          : entry.level === 'warn'
            ? `${P.amber}│${RESET} `
            : `${P.muted}│${RESET} `;
        const text = truncateDisplay(entry.text, inner - 6);
        lines.push(row(`${prefix}${P.subtle}${text}${RESET}`));
      }
    }
    for (let i = visible.length; i < Math.min(8, maxLogRows); i += 1) lines.push(row(''));
  } else if (state.phase === 'starting') {
    const spin = SPINNER_FRAMES[spinnerIndex % SPINNER_FRAMES.length];
    lines.push(row(''));
    const statusLine = state.statusKey && typeof m[state.statusKey] === 'string'
      ? m[state.statusKey]
      : (state.statusText || m.startingFallback);
    lines.push(row(`${P.accentLight}${spin}${RESET}  ${P.bright}${truncateDisplay(statusLine, inner - 7)}${RESET}`));
    lines.push(row(''));
    for (const step of state.steps || []) {
      const icon = step.status === 'done'
        ? `${P.green}✓${RESET}`
        : step.status === 'active'
          ? `${P.accentLight}${spin}${RESET}`
          : step.status === 'error'
            ? `${P.red}✕${RESET}`
            : `${P.muted}○${RESET}`;
      const labelColor = step.status === 'done'
        ? P.subtle
        : step.status === 'active'
          ? P.text
          : step.status === 'error'
            ? P.red
            : P.muted;
      const stepLabel = step.labelKey ? m[step.labelKey] : step.label;
      const stepDetail = step.detailKey
        ? (typeof m[step.detailKey] === 'function' ? m[step.detailKey](...(step.detailArgs || [])) : m[step.detailKey])
        : step.detail;
      const detail = stepDetail ? `  ${P.muted}${stepDetail}${RESET}` : '';
      lines.push(row(`  ${icon}  ${labelColor}${stepLabel}${RESET}${detail}`));
    }
    lines.push(row(''));
    if (state.displayUrl) {
      lines.push(row(`${P.muted}${m.entryLabel}${RESET}  ${P.accentLight}${oscLink(state.displayUrl)}${RESET}`));
    }
    lines.push(row(''));
  } else if (state.phase === 'error') {
    lines.push(row(''));
    lines.push(row(`${P.red}✕ ${m.errorTitle}${RESET}`));
    lines.push(row(`${P.text}${truncateDisplay(state.errorMessage || m.errorDefault, inner - 4)}${RESET}`));
    lines.push(row(''));
  } else {
    // 就绪仪表盘：有局域网地址且宽度足够时，右侧渲染高清手机扫码二维码
    const primaryLan = state.lanUrls?.[0] || '';
    const qr = primaryLan && inner >= 68 ? renderQrHalfBlocks(primaryLan) : null;
    const rightColWidth = qr ? qr.width + 2 : 0;
    // 左栏：2 格左边距 + 内容区；中竖线 1 列；右栏：居中二维码 + 1 格右边距
    const leftContentWidth = qr ? inner - rightColWidth - 4 : inner - 4;
    // 按当前语言最长标签自动对齐左栏，防止 5 语标签宽度差异撑乱排版
    const labelWidth = Math.max(
      displayWidth(m.labelLocal),
      displayWidth(m.labelMobile),
      displayWidth(m.labelPin),
      displayWidth(m.labelProxy),
      displayWidth(m.labelData),
      displayWidth(m.labelTags),
    );
    const field = (label, value) => `${P.muted}${padEndDisplay(label, labelWidth)}${RESET}  ${value}`;
    const valueBudget = Math.max(16, leftContentWidth - labelWidth - 2);
    const localUrlText = state.displayUrl || 'http://localhost:3000';
    const pinSpaced = state.lanPin ? String(state.lanPin).split('').join(' ') : '----';
    const proxyDisplay = state.proxyLabel
      ? `${P.green}${truncateDisplay(state.proxyLabel, valueBudget)}${RESET}`
      : `${P.muted}${truncateDisplay(m.proxyDirect, valueBudget)}${RESET}`;
    const tagText = state.tagSummary
      || (state.tagInstalled === true
        ? m.tagsReadyCount(state.tagCount || 0)
        : state.tagInstalled === false
          ? ''
          : '');
    const tagDisplay = tagText
      ? `${P.subtle}${truncateDisplay(tagText, valueBudget)}${RESET}`
      : `${P.amber}${truncateDisplay(m.tagsMissing, valueBudget)}${RESET}`;
    const noticeText = state.noticeKey ? m[state.noticeKey] : state.notice;
    const leftRows = [
      field(m.labelLocal, `${P.accentLight}${oscLink(localUrlText, truncateDisplay(localUrlText, valueBudget))}${RESET}`),
      primaryLan
        ? field(m.labelMobile, `${P.text}${oscLink(primaryLan, truncateDisplay(primaryLan, valueBudget))}${RESET}`)
        : field(m.labelMobile, `${P.amber}${truncateDisplay(m.noLan, valueBudget)}${RESET}`),
      ...(state.lanUrls?.slice(1, 2) || []).map(extra => `${' '.repeat(labelWidth + 2)}${P.subtle}${oscLink(extra, truncateDisplay(extra, valueBudget))}${RESET}`),
      primaryLan
        ? field(m.labelPin, `${P.pillPin}  ${pinSpaced}  ${RESET}`)
        : '',
      '',
      field(m.labelProxy, proxyDisplay),
      field(m.labelData, `${P.subtle}${truncateDisplay(state.dataPath || './local-data/', valueBudget)}${RESET}`),
      field(m.labelTags, tagDisplay),
      ...(noticeText ? ['', `${P.amber}▲ ${truncateDisplay(noticeText, Math.max(16, leftContentWidth - 2))}${RESET}`] : []),
    ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

    if (qr) {
      // 将上方分割线升级为带 ┬ 衔接的双栏顶线
      const leftDividerLen = leftContentWidth + 2;
      const rightDividerLen = rightColWidth + 1;
      lines[lines.length - 1] = `${B}├${'─'.repeat(leftDividerLen)}┬${'─'.repeat(rightDividerLen)}┤${RESET}`;

      const rightRows = [
        ...qr.lines.map(line => centerDisplay(line, rightColWidth)),
        centerDisplay(`${P.muted}${m.scanHint}${RESET}`, rightColWidth),
      ];
      const totalRows = Math.max(leftRows.length, rightRows.length);
      const leftPadTop = Math.max(0, Math.floor((totalRows - leftRows.length) / 2));
      for (let i = 0; i < totalRows; i += 1) {
        const lText = leftRows[i - leftPadTop] ?? '';
        const rText = rightRows[i] ?? '';
        const leftCell = padEndDisplay(lText, leftContentWidth);
        const rightCell = padEndDisplay(rText, rightColWidth);
        lines.push(`${B}│${RESET}  ${leftCell}${B}│${RESET}${rightCell} ${B}│${RESET}`);
      }
      if (state.toast) {
        lines.push(`${B}├${'─'.repeat(leftDividerLen)}┴${'─'.repeat(rightDividerLen)}┤${RESET}`);
        lines.push(row(`${P.accentLight}›${RESET} ${P.subtle}${truncateDisplay(state.toast, inner - 6)}${RESET}`));
      } else if (showHotkeys) {
        lines.push(`${B}├${'─'.repeat(leftDividerLen)}┴${'─'.repeat(rightDividerLen)}┤${RESET}`);
      }
    } else {
      for (const lText of leftRows) lines.push(row(lText));
      lines.push(row(''));
      if (state.toast) {
        lines.push(hLine('├', '─', '┤', B));
        lines.push(row(`${P.accentLight}›${RESET} ${P.subtle}${truncateDisplay(state.toast, inner - 6)}${RESET}`));
      }
    }
  }

  if (showHotkeys && state.phase !== 'error') {
    const lastPlain = stripAnsi(lines[lines.length - 1] || '');
    if (!lastPlain.startsWith('├')) lines.push(hLine('├', '─', '┤', B));
    const errorCount = logs.filter(item => item.level === 'error').length;
    const warnCount = logs.filter(item => item.level === 'warn').length;
    const alertBadge = mode === 'logs'
      ? ''
      : errorCount > 0
        ? ` ${P.red}●${errorCount}${RESET}`
        : warnCount > 0
          ? ` ${P.amber}●${warnCount}${RESET}`
          : '';
    const keys = [
      `${P.keyCap} 1 ${RESET} ${P.subtle}${m.keyOpen}${RESET}`,
      `${P.keyCap} 2 ${RESET} ${P.subtle}${m.keyRestart}${RESET}`,
      `${P.keyCap} 3 ${RESET} ${P.subtle}${mode === 'logs' ? m.keyBack : m.keyLogs}${RESET}${alertBadge}`,
      `${P.keyCap} 4 ${RESET} ${P.subtle}${m.keyQuit}${RESET}`,
      `${P.keyCap} 5 ${RESET} ${P.subtle}${m.keyTheme}${RESET}`,
    ].join('   ');
    lines.push(row(centerDisplay(keys, inner - 4)));
  }

  const lastPlainBeforeBottom = stripAnsi(lines[lines.length - 1] || '');
  if (state.phase === 'running' && mode === 'dashboard' && !showHotkeys && !state.toast && lastPlainBeforeBottom.includes('│') && lines[2]?.includes('┬')) {
    const splitPos = stripAnsi(lines[2]).indexOf('┬') - 1;
    lines.push(`${B}╰${'─'.repeat(splitPos)}┴${'─'.repeat(inner - splitPos - 1)}╯${RESET}`);
  } else {
    lines.push(hLine('╰', '─', '╯', B));
  }
  return lines.join('\n');
}

// ==================== 4. 交互式 TUI 控制器 ====================

/**
 * 解析启动器 TUI 快捷键动作：
 * - 首选数字键 1/2/3/4/5（含全角）与 Ctrl+O/R/L/Q/T/C，在中文/日文/韩文输入法下也不会触发候选框；
 * - 兼容保留英文 O/R/L/Q/T（含全角）与日志视图下的 Esc 返回；忽略其他散落中文字符。
 */
export function resolveLauncherHotkeyAction(input, { mode = 'dashboard' } = {}) {
  const raw = typeof input === 'string' ? input : Buffer.isBuffer(input) ? input.toString('utf8') : '';
  if (!raw) return null;
  if (raw === '\x03' || raw === '\x11') return 'quit';
  if (raw === '\x0f') return 'open';
  if (raw === '\x12') return 'restart';
  if (raw === '\x0c') return 'logs';
  if (raw === '\x14') return 'theme';
  if (raw === '\x1b') return mode === 'logs' ? 'logs' : null;

  // 归一化单个全角 ASCII 字符（FF01..FF5E -> 0021..007E）
  const normalized = raw.length === 1 && raw.charCodeAt(0) >= 0xFF01 && raw.charCodeAt(0) <= 0xFF5E
    ? String.fromCharCode(raw.charCodeAt(0) - 0xFEE0)
    : raw;
  const lower = normalized.toLowerCase();
  if (lower === '1' || lower === 'o') return 'open';
  if (lower === '2' || lower === 'r') return 'restart';
  if (lower === '3' || lower === 'l') return 'logs';
  if (lower === '4' || lower === 'q') return 'quit';
  if (lower === '5' || lower === 't') return 'theme';
  return null;
}

export function createLauncherTui({
  version = '',
  displayUrl = 'http://localhost:3000',
  language = detectLauncherLanguage(),
  enabled = shouldEnableLauncherTui(),
  theme = DEFAULT_LAUNCHER_THEME,
  onOpenBrowser = null,
  onRestart = null,
  onQuit = null,
  onThemeChange = null,
} = {}) {
  if (!enabled) {
    return {
      active: false,
      start() {},
      setLanguage() {},
      setStatus() {},
      setStatusKey() {},
      setStep() {},
      setMeta() {},
      markRunning() {},
      markError() {},
      toast() {},
      log() {},
      cycleTheme() {},
      stop() {},
    };
  }

  const state = {
    language,
    version,
    displayUrl,
    phase: 'starting',
    statusKey: 'initDefault',
    statusText: '',
    elapsedSec: '',
    proxyLabel: '',
    dataPath: './local-data/',
    tagInstalled: null,
    tagCount: 0,
    tagSummary: '',
    lanUrls: [],
    lanPin: '',
    noticeKey: '',
    notice: '',
    toast: '',
    errorMessage: '',
    steps: [
      { id: 'deps', labelKey: 'stepDeps', status: 'pending', detail: '', detailKey: '', detailArgs: [] },
      { id: 'worker', labelKey: 'stepWorker', status: 'pending', detail: '', detailKey: '', detailArgs: [] },
      { id: 'gateway', labelKey: 'stepGateway', status: 'pending', detail: '', detailKey: '', detailArgs: [] },
    ],
  };

  let mode = 'dashboard';
  let currentTheme = normalizeLauncherTheme(theme);
  let palette = createLauncherPalette(currentTheme);
  let spinnerIndex = 0;
  let timer = null;
  let toastTimer = null;
  let stopped = false;
  let captured = false;
  let rawModeAttached = false;
  let altScreenEntered = false;
  let lastRenderedFrame = '';
  const logs = [];
  const origConsole = {
    log: console.log.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  };

  const pushLog = (level, args) => {
    const raw = args.map(item => (typeof item === 'string' ? item : String(item))).join(' ');
    const now = Date.now();
    for (const part of raw.split(/\r?\n/)) {
      const clean = stripAnsi(part).trim();
      if (!clean) continue;
      const prev = logs[logs.length - 1];
      if (prev && prev.text === clean && prev.level === level && now - prev.at < 2000) continue;
      logs.push({ level, text: clean, at: now });
      if (logs.length > 200) logs.shift();
    }
    if (mode === 'logs' || (state.phase === 'running' && (level === 'error' || level === 'warn'))) render();
  };

  const setTitle = title => {
    try { process.stdout.write(`\x1b]0;${title}\x07`); } catch { /* ignore */ }
  };

  const render = () => {
    if (stopped) return;
    const cols = process.stdout.columns || 78;
    const rows = process.stdout.rows || 23;
    const frame = renderLauncherFrame(state, {
      columns: cols,
      spinnerIndex,
      showHotkeys: Boolean(process.stdin.isTTY),
      mode,
      logs,
      palette,
    });
    lastRenderedFrame = frame;
    const frameLines = frame.split('\n');
    const cardWidth = displayWidth(frameLines[0] || '');
    const padLeft = Math.max(0, Math.floor((cols - cardWidth) / 2));
    const padTop = Math.max(0, Math.floor((rows - frameLines.length) / 2));
    const leftPrefix = ' '.repeat(padLeft);
    const topLines = Array.from({ length: padTop }, () => '\x1b[K');
    const bodyLines = frameLines.map(line => `${leftPrefix}${line}\x1b[K`);
    // 同步输出 + 双向居中原地覆写 + 清理下方残影，彻底杜绝滚屏历史堆叠
    process.stdout.write(`\x1b[?2026h\x1b[?25l\x1b[H${[...topLines, ...bodyLines].join('\n')}\x1b[J\x1b[?2026l`);
  };

  const handleKeyData = chunk => {
    if (stopped) return;
    const action = resolveLauncherHotkeyAction(chunk, { mode });
    if (action === 'quit') {
      onQuit?.();
      return;
    }
    if (action === 'open') {
      if (state.displayUrl) {
        onOpenBrowser?.(state.displayUrl);
        api.toast(getLauncherMessages(state.language).toastOpened(state.displayUrl));
      }
      return;
    }
    if (action === 'restart') {
      api.toast(getLauncherMessages(state.language).toastRestarting);
      onRestart?.();
      return;
    }
    if (action === 'logs') {
      mode = mode === 'logs' ? 'dashboard' : 'logs';
      render();
    }
    if (action === 'theme') {
      api.cycleTheme();
    }
  };

  const handleResize = () => {
    if (!stopped) render();
  };

  const api = {
    active: true,
    start() {
      if (captured) return;
      captured = true;
      console.log = (...args) => pushLog('info', args);
      console.warn = (...args) => pushLog('warn', args);
      console.error = (...args) => pushLog('error', args);
      // 切入备用屏幕缓冲区：不污染滚屏历史，保持单屏零滚动条
      try {
        process.stdout.write('\x1b[?1049h\x1b[?25l');
        altScreenEntered = true;
      } catch { /* ignore */ }
      setTitle(getLauncherMessages(state.language).titleStarting);
      process.stdout.on('resize', handleResize);
      if (process.stdin.isTTY) {
        try {
          process.stdin.setRawMode(true);
          process.stdin.resume();
          process.stdin.on('data', handleKeyData);
          rawModeAttached = true;
        } catch { /* ignore */ }
      }
      render();
      timer = setInterval(() => {
        if (state.phase === 'starting') {
          spinnerIndex = (spinnerIndex + 1) % SPINNER_FRAMES.length;
          render();
        }
      }, 95);
      timer.unref?.();
    },
    setLanguage(nextLanguage) {
      const normalized = mapLocaleToLanguage(nextLanguage);
      if (!normalized || normalized === state.language) return;
      state.language = normalized;
      if (state.phase === 'starting') setTitle(getLauncherMessages(state.language).titleStarting);
      else if (state.phase === 'error') setTitle(getLauncherMessages(state.language).titleError);
      render();
    },
    setStatus(text) {
      state.statusKey = '';
      state.statusText = text;
      pushLog('info', [text]);
      render();
    },
    setStatusKey(key) {
      state.statusKey = key;
      const msg = getLauncherMessages(state.language)[key];
      if (typeof msg === 'string') pushLog('info', [msg]);
      render();
    },
    setStep(id, status, detail = '', detailKey = '', detailArgs = []) {
      const target = state.steps.find(item => item.id === id);
      if (target) {
        target.status = status;
        target.detail = detail || '';
        target.detailKey = detailKey || '';
        target.detailArgs = detailArgs || [];
      }
      render();
    },
    setMeta(patch) {
      Object.assign(state, patch);
      render();
    },
    markRunning({ elapsedSec = '', fallbackNoticeKey = '' } = {}) {
      state.phase = 'running';
      if (elapsedSec) state.elapsedSec = elapsedSec;
      if (fallbackNoticeKey && !state.noticeKey && !state.notice) state.noticeKey = fallbackNoticeKey;
      if (timer) { clearInterval(timer); timer = null; }
      const portMatch = state.displayUrl.match(/:(\d+)$/);
      setTitle(portMatch ? `NAI Atelier · :${portMatch[1]}` : 'NAI Atelier');
      render();
    },
    markError(message) {
      state.phase = 'error';
      state.errorMessage = message;
      pushLog('error', [message]);
      setTitle(getLauncherMessages(state.language).titleError);
      render();
    },
    cycleTheme() {
      currentTheme = nextLauncherTheme(currentTheme);
      palette = createLauncherPalette(currentTheme);
      render();
      try {
        const result = onThemeChange?.(currentTheme);
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch { /* 主题持久化失败不影响启动台运行 */ }
      return currentTheme;
    },
    toast(text, durationMs = 3500) {
      state.toast = text;
      if (toastTimer) clearTimeout(toastTimer);
      if (text && durationMs > 0) {
        toastTimer = setTimeout(() => {
          state.toast = '';
          render();
        }, durationMs);
        toastTimer.unref?.();
      }
      render();
    },
    log(level, text) {
      pushLog(level, [text]);
    },
    stop({ preserveScreen = false } = {}) {
      if (stopped) return;
      stopped = true;
      if (timer) { clearInterval(timer); timer = null; }
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      process.stdout.off('resize', handleResize);
      if (rawModeAttached) {
        try {
          process.stdin.off('data', handleKeyData);
          process.stdin.setRawMode(false);
          process.stdin.pause();
        } catch { /* ignore */ }
        rawModeAttached = false;
      }
      if (captured) {
        console.log = origConsole.log;
        console.warn = origConsole.warn;
        console.error = origConsole.error;
        captured = false;
      }
      try {
        if (altScreenEntered) {
          process.stdout.write('\x1b[?25h\x1b[?1049l');
          altScreenEntered = false;
          if (preserveScreen && lastRenderedFrame) {
            process.stdout.write(`\n${lastRenderedFrame}\n`);
          }
        } else {
          process.stdout.write(preserveScreen ? '\x1b[?25h\n' : '\x1b[?25h');
        }
      } catch { /* ignore */ }
    },
  };
  return api;
}
