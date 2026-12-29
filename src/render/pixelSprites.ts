import { Texture } from 'pixi.js';

/**
 * Handcrafted 16x16 procedural pixel art sprite & tile atlas generator.
 * Produces crisp nearest-neighbor PixiJS Textures AND data URLs for DOM cards/Codex,
 * ensuring 100% consistent Dead Cells / Hyper Light Drifter inspired pixel aesthetics.
 */

type PaletteMap = Record<string, string>;

const OPERATOR_ART: Record<string, { grid: string[]; palette: PaletteMap }> = {
  drummer: {
    palette: {
      '.': '',
      K: '#090d16',
      A: '#f59e0b',
      B: '#fbbf24',
      H: '#fef08a',
      S: '#334155',
      C: '#3ee8ff',
      W: '#f8fafc',
    },
    grid: [
      '.....KKKKKK.....',
      '....KBBBBBBK....',
      '...KBBHHHHBBK...',
      '...KSSCCCCSSK...',
      '...KSSSSSSSSK...',
      '....KAAAAAAK....',
      '..KKKAAWWAAKKK..',
      '.KWWKAAWWAAKWWK.',
      '.KW.KBBBBBBK.WK.',
      '....KAAKKAAK....',
      '...KAAK..KAAK...',
      '...KSSK..KSSK...',
      '...KSSK..KSSK...',
      '..KBBK....KBBK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
  blade: {
    palette: {
      '.': '',
      K: '#090d16',
      R: '#ef4444',
      D: '#991b1b',
      H: '#fecaca',
      S: '#1e293b',
      C: '#3ee8ff',
      W: '#ffffff',
    },
    grid: [
      '............KK..',
      '.....KKKKKK.KWK.',
      '....KRRRRRRKCK..',
      '...KRRHHHHRCK...',
      '...KSSWSSWSCK...',
      '....KDDDDDCK....',
      '...KRRRRRRCK....',
      '..KRRDDDDCCK....',
      '..KDKRRRRKK.....',
      '....KDDDDK......',
      '...KSSKKSSK.....',
      '...KSSK.KSSK....',
      '...KRRK.KRRK....',
      '..KDDK...KDDK...',
      '..KKKK...KKKK...',
      '................',
    ],
  },
  thunder_hammer: {
    palette: {
      '.': '',
      K: '#090d16',
      O: '#ea580c',
      B: '#fb923c',
      H: '#fed7aa',
      S: '#334155',
      Y: '#facc15',
    },
    grid: [
      '..........KKKKK.',
      '....KKKKKKYYYYK.',
      '...KOOOOOKOOOOOK',
      '...KOBHHBKOOOOOK',
      '...KSSYYSSKKKKK.',
      '..KKOOOOOOKK.K..',
      '.KBBKOOOOOKBKK..',
      '.KBBKBBBBBKBBK..',
      '..KKKOOOOOKKK...',
      '...KSSSSSSSK....',
      '...KSSKKKSSK....',
      '...KOOK.KOOK....',
      '..KBBK...KBBK...',
      '..KSSK...KSSK...',
      '..KKKK...KKKK...',
      '................',
    ],
  },
  bastion: {
    palette: {
      '.': '',
      K: '#090d16',
      B: '#2563eb',
      L: '#60a5fa',
      H: '#dbeafe',
      G: '#f59e0b',
      S: '#334155',
    },
    grid: [
      '....KKKKKKKK....',
      '...KBBBBBBBBK...',
      '..KBBLHHHHLLBK..',
      '..KBSSGGGGSSBK..',
      '..KKBBBBBBBBKK..',
      '.KGGKBBBBBBKGGK.',
      '.KGHLKLLLLKLHGK.',
      '.KGBBKBBBBKBBGK.',
      '.KGBBKGHHGKBBGK.',
      '.KGBBKBBBBKBBGK.',
      '.KGGGKSSSSKGGGK.',
      '..KKKKSSKKSSKK..',
      '....KBBK..KBBK..',
      '...KSSK....KSSK.',
      '...KKKK....KKKK.',
      '................',
    ],
  },
  hawkeye: {
    palette: {
      '.': '',
      K: '#090d16',
      G: '#16a34a',
      L: '#4ade80',
      H: '#dcfce7',
      S: '#1e293b',
      C: '#3ee8ff',
    },
    grid: [
      '.....KKKKKK.....',
      '....KGGGGGGK....',
      '...KGGLLLLGGK...',
      '...KSSCHHCSSK...',
      '....KSSSSSSK.KK.',
      '...KGGGGGGGK.KCK',
      '..KGGKLLLLKCKCK.',
      '..KLLKGGGGKKCK..',
      '...KKKSSSSKCK...',
      '....KGGKKGGK.KK.',
      '...KSSK..KSSK...',
      '...KGGK..KGGK...',
      '...KSSK..KSSK...',
      '..KGGK....KGGK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
  mortar: {
    palette: {
      '.': '',
      K: '#090d16',
      A: '#d97706',
      Y: '#fbbf24',
      H: '#fef3c7',
      S: '#475569',
      D: '#1e293b',
    },
    grid: [
      '.........KKKK...',
      '....KKKKKSSSHK..',
      '...KAAAAKSSSK...',
      '...KAAYYKSSK....',
      '...KDDHHKDK.....',
      '..KKAAAAAKKK....',
      '.KSSKYYYYKSSK...',
      '.KSSKAAAAKSSK...',
      '..KKKDDDDKKK....',
      '...KSSSSSSSK....',
      '...KSSKKKSSK....',
      '...KAAK.KAAK....',
      '..KDDK...KDDK...',
      '..KSSK...KSSK...',
      '..KKKK...KKKK...',
      '................',
    ],
  },
  tesla: {
    palette: {
      '.': '',
      K: '#090d16',
      P: '#9333ea',
      L: '#c084fc',
      H: '#f3e8ff',
      C: '#3ee8ff',
      Y: '#fde047',
    },
    grid: [
      '.KK..........KK.',
      'KCCK.KKKKKK.KCCK',
      '.KK.KPPPPPPK.KK.',
      '..KKPPPLLLPPKK..',
      '..KPKSSCCSSKPK..',
      '...KKPPPPPPKK...',
      '...KPPYYYYPPK...',
      '..KLLKPPPPKLLK..',
      '..KCCKLLLLKCCK..',
      '...KKKPPPPKKK...',
      '....KPPKKPPK....',
      '...KPPK..KPPK...',
      '...KLLK..KLLK...',
      '..KPPK....KPPK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
  laser: {
    palette: {
      '.': '',
      K: '#090d16',
      M: '#db2777',
      L: '#f472b6',
      H: '#fdf2f8',
      C: '#3ee8ff',
      S: '#1e293b',
    },
    grid: [
      '......KKKK......',
      '.....KHHHHK.....',
      '....KMLLLLMK....',
      '...KMMCCCCMMK...',
      '...KSSHHHHSSK...',
      '....KMMMMMMK....',
      '..KKKMMHHMMKKK..',
      '.KCCKLLLLLLKCCK.',
      '..KKKMMMMMMKKK..',
      '....KSSKKSSK....',
      '...KMMK..KMMK...',
      '...KSSK..KSSK...',
      '...KLLK..KLLK...',
      '..KMMK....KMMK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
  canticle: {
    palette: {
      '.': '',
      K: '#090d16',
      E: '#10b981',
      L: '#6ee7b7',
      W: '#f8fafc',
      G: '#fde047',
      S: '#1e293b',
    },
    grid: [
      '....KKGGGGKK....',
      '....KWWWWWWK....',
      '...KWWEEEEWWK...',
      '...KWSSGGSSWK...',
      '....KWWWWWWK..K.',
      '...KEEEEEEEKKGK.',
      '..KLLKWWWWKLLGK.',
      '..KWWKEEEEKWWK..',
      '...KKKLLLLKKK...',
      '...KWWKKKKWWK...',
      '...KWWK..KWWK...',
      '...KEEK..KEEK...',
      '...KWWK..KWWK...',
      '..KEEK....KEEK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
  frost: {
    palette: {
      '.': '',
      K: '#090d16',
      C: '#06b6d4',
      L: '#67e8f9',
      H: '#ecfeff',
      B: '#1d4ed8',
      S: '#1e293b',
    },
    grid: [
      '......KHHK......',
      '....KKLLLLKK....',
      '...KCCCHHCCCk...',
      '...KCCLLLLCCK...',
      '...KSSHHHHSSK...',
      '...KCCCCCCCCK...',
      '..KLLKBBBBKLLK..',
      '.KHHKCLHHLCKHHK.',
      '..KKKCCCCCCKKK..',
      '...KBBKKKKBBK...',
      '...KCCK..KCCK...',
      '...KLLK..KLLK...',
      '...KBBK..KBBK...',
      '..KCCK....KCCK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
  gravity: {
    palette: {
      '.': '',
      K: '#090d16',
      V: '#7c3aed',
      L: '#a78bfa',
      H: '#ede9fe',
      D: '#1e1b4b',
      C: '#38bdf8',
    },
    grid: [
      '.....KKKKKK.....',
      '...KKLLLLLLKK...',
      '..KLLKDDDDKLLK..',
      '..KVKDDHHDDKVK..',
      '..KVKDHCCDHVK...',
      '..KLLKDDDDKLLK..',
      '...KKVVVVVVKK...',
      '..KVVVVLLVVVVK..',
      '..KDDKVVVVKKDK..',
      '....KVVKKVVK....',
      '...KLLK..KLLK...',
      '...KDDK..KDDK...',
      '...KVVK..KVVK...',
      '..KDDK....KDDK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
  venom: {
    palette: {
      '.': '',
      K: '#090d16',
      G: '#65a30d',
      L: '#a3e635',
      H: '#ecfccb',
      S: '#1e293b',
      D: '#365314',
    },
    grid: [
      '.....KKKKKK.....',
      '....KSSSSSSK....',
      '...KSSLLLLSSK...',
      '...KSKHSSHKsK...',
      '...KSSGGGGSSK...',
      '..KKKDDDDDDKKK..',
      '.KLLKGGGGGGKLLK.',
      '.KHHKGGLLGGKHHK.',
      '..KKKSSSSSSKKK..',
      '....KGGKKGGK....',
      '...KSSK..KSSK...',
      '...KGGK..KGGK...',
      '...KSSK..KSSK...',
      '..KDDK....KDDK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
};

const ENEMY_ART: Record<string, { grid: string[]; palette: PaletteMap }> = {
  grunt: {
    palette: { '.': '', K: '#090d16', R: '#e04f5f', L: '#ff9aa2', D: '#881337', W: '#fef08a' },
    grid: [
      '................',
      '....KKKKKKKK....',
      '...KRRRRRRRRK...',
      '..KRRLLLLLLRRK..',
      '..KRRRRRRRRRRK..',
      '..KRRWWKKWWRRK..',
      '..KRRRRRRRRRRK..',
      '...KDDDDDDDDK...',
      '..KRRKDDDDKRRK..',
      '..KDDKRRRRKDDK..',
      '...KKKDDDDKKK...',
      '....KDDKKDDK....',
      '...KRRK..KRRK...',
      '...KKKK..KKKK...',
      '................',
      '................',
    ],
  },
  runner: {
    palette: { '.': '', K: '#090d16', O: '#f59e0b', L: '#fde68a', D: '#92400e', W: '#ffffff' },
    grid: [
      '................',
      '................',
      '...KK......KK...',
      '..KOOOKKKKOOOK..',
      '..KOOLLLLLLOOK..',
      '.KOOOWKOOOWKOOK.',
      '.KOOOOOOOOOOOOK.',
      '..KDDDDDDDDDDK..',
      '.KOOOKKKKKKOOOK.',
      '.KDDK......KDDK.',
      '..KK........KK..',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  heavy: {
    palette: { '.': '', K: '#090d16', S: '#64748b', L: '#cbd5e1', D: '#334155', R: '#ef4444' },
    grid: [
      '...KKKKKKKKKK...',
      '..KSSSSSSSSSSK..',
      '.KSSLLLLLLLLSSK.',
      '.KSSDDDDDDDDSSK.',
      '.KSSDRRSSRRDSSK.',
      '.KSSDDDDDDDDSSK.',
      'KLLSSSSSSSSSSLLK',
      'KLLSSLLLLLLSSLLK',
      'KDDSSSSSSSSSSDDK',
      'KDDSSDDDDDDSSDDK',
      '.KKSSSSSSSSSSKK.',
      '..KDDKKKKKKDDK..',
      '..KSSK....KSSK..',
      '..KDDK....KDDK..',
      '..KKKK....KKKK..',
      '................',
    ],
  },
  drone: {
    palette: { '.': '', K: '#090d16', C: '#38bdf8', L: '#e0f2fe', D: '#0369a1', R: '#f43f5e' },
    grid: [
      '................',
      '.KKKK......KKKK.',
      'KLLLLK....KLLLLK',
      '.KKKK.KKKK.KKKK.',
      '....KKCCCCKK....',
      '...KCCLLLLCCK...',
      '..KCCCDRRDCCCK..',
      '..KCCCDRRDCCCK..',
      '...KCCCCCCCCK...',
      '....KKDDDDKK....',
      '.....KCCCCK.....',
      '......KKKK......',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  stealth: {
    palette: { '.': '', K: '#090d16', I: '#6366f1', L: '#c7d2fe', D: '#312e81', C: '#3ee8ff' },
    grid: [
      '.....KKKKKK.....',
      '...KKIIIIIIKK...',
      '..KIILLLLLLIIK..',
      '..KIIDDDDDDIIK..',
      '..KIDCCDDCCDIK..',
      '..KIIDDDDDDIIK..',
      '...KIIIIIIIIK...',
      '..KIIDDDDDDIIK..',
      '..KDDIIIIIIKDK..',
      '...KDDDDDDDDK...',
      '..KIIK.KK.KIIK..',
      '..KDK..KK..KDK..',
      '...K........K...',
      '................',
      '................',
      '................',
    ],
  },
  bomber: {
    palette: { '.': '', K: '#090d16', O: '#f97316', Y: '#fde047', R: '#ef4444', D: '#431407' },
    grid: [
      '.......KK.......',
      '......KYYK......',
      '.......KK.......',
      '....KKKKKKKK....',
      '...KOOOOOOOOOK..',
      '..KOOYYYYYYOOK..',
      '..KOOYRRRRYYOK..',
      '..KOORRRRRROOK..',
      '..KOOYRRRRYYOK..',
      '..KOOOOOOOOOOK..',
      '...KDDDDDDDDK...',
      '....KDDKKDDK....',
      '...KOOK..KOOK...',
      '...KKKK..KKKK...',
      '................',
      '................',
    ],
  },
  summoner: {
    palette: { '.': '', K: '#090d16', M: '#c026d3', L: '#f5d0fe', D: '#701a75', C: '#3ee8ff' },
    grid: [
      '......KKKK......',
      '.....KLLLLK.....',
      '....KMMMMMMK....',
      '...KMMCCCCMMK...',
      '...KMDDDDDDMK...',
      '....KMMMMMMK....',
      '..KKKMMLLMMKKK..',
      '.KCCKMMMMMMKCCK.',
      '..KKKDDDDDDKKK..',
      '...KMMMMMMMMK...',
      '...KDDKKKKDDK...',
      '..KMMK....KMMK..',
      '..KDDK....KDDK..',
      '..KKKK....KKKK..',
      '................',
      '................',
    ],
  },
  resistor: {
    palette: { '.': '', K: '#090d16', T: '#14b8a6', L: '#99f6e4', D: '#115e59', W: '#ffffff' },
    grid: [
      '....KKKKKKKK....',
      '...KTTTTTTTTK...',
      '..KTTLLLLLLTTK..',
      '..KTDDWTTWDDTK..',
      '..KTTTTTTTTTTK..',
      '.KLLTTTTTTTTLLK.',
      '.KLLTTLLLLTTLLK.',
      '.KDDTTTTTTTTDDK.',
      '..KKDDDDDDDDKK..',
      '...KTTKKKKTTK...',
      '...KDDK..KDDK...',
      '...KTTK..KTTK...',
      '...KKKK..KKKK...',
      '................',
      '................',
      '................',
    ],
  },
  herald: {
    palette: { '.': '', K: '#090d16', Y: '#eab308', L: '#fef9c3', D: '#854d0e', W: '#ffffff' },
    grid: [
      '.....KKKKKK.....',
      '....KYYYYYYK....',
      '...KYYLLLLYYK...',
      '...KYWKKKKWYK...',
      '....KYYYYYYK.KK.',
      '...KDDDDDDDDKLLK',
      '..KYYKYYYYKYYLLK',
      '..KLLKYYYYKYYKK.',
      '...KKKDDDDKKK...',
      '....KYYKKYYK....',
      '...KDDK..KDDK...',
      '...KYYK..KYYK...',
      '...KKKK..KKKK...',
      '................',
      '................',
      '................',
    ],
  },
  mender: {
    palette: { '.': '', K: '#090d16', G: '#22c55e', L: '#dcfce7', D: '#166534', W: '#ffffff' },
    grid: [
      '.....KKKKKK.....',
      '....KGGGGGGK....',
      '...KGGWWWWGGK...',
      '...KGWGGGGWGK...',
      '...KGGWWWWGGK...',
      '....KGGGGGGK....',
      '..KKKGGLLGGKKK..',
      '.KLLKGGGGGGKLLK.',
      '..KKKDDDDDDKKK..',
      '....KGGKKGGK....',
      '...KDDK..KDDK...',
      '...KGGK..KGGK...',
      '...KKKK..KKKK...',
      '................',
      '................',
      '................',
    ],
  },
  elite_knight: {
    palette: { '.': '', K: '#090d16', R: '#b91c1c', L: '#fca5a5', G: '#fbbf24', D: '#450a0a' },
    grid: [
      '..KK..KKKK..KK..',
      '..KGGKRRRRKGGK..',
      '...KKRRLLRRKK...',
      '..KRRRRRRRRRRK..',
      '..KRRGGKKGGRRK..',
      '.KGGKRRRRRRKGGK.',
      '.KRRKRRLLRRKRRK.',
      '.KDDKRRRRRRKDDK.',
      '.KGGKDDDDDDKGGK.',
      '..KKKRRRRRRKKK..',
      '...KDDKKKKDDK...',
      '..KRRK....KRRK..',
      '..KGGK....KGGK..',
      '..KKKK....KKKK..',
      '................',
      '................',
    ],
  },
  mini_beat: {
    palette: { '.': '', K: '#090d16', M: '#e879f9', L: '#fae8ff', W: '#ffffff' },
    grid: [
      '................',
      '................',
      '................',
      '.....KKKKKK.....',
      '....KMMMMMMK....',
      '...KMMLLLLMMK...',
      '...KMWKMMKWMK...',
      '...KMMMMMMMMK...',
      '....KMMMMMMK....',
      '.....KKKKKK.....',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  boss_ch1: {
    palette: { '.': '', K: '#090d16', R: '#e11d48', L: '#fda4af', G: '#fbbf24', D: '#4c0519', C: '#3ee8ff' },
    grid: [
      '.KK..KKGGKK..KK.',
      'KGGKKRRRRRRKKGGK',
      '.KKRRRRLLRRRRKK.',
      '.KRRRDDDDDDRRRK.',
      '.KRRDCKRRKCDRRK.',
      'KGGKRRRRRRRRKGGK',
      'KRRKRRGGGGKRRKRR',
      'KRRKRRGLLGKRRKRR',
      'KDDKRRRRRRRRKDDK',
      'KGGKDDDDDDDDKGGK',
      '.KKKRRRRRRRRKKK.',
      '..KRRKDDDDKRRK..',
      '..KGGK....KGGK..',
      '.KRRK......KRRK.',
      '.KKKK......KKKK.',
      '................',
    ],
  },
  boss_ch2: {
    palette: { '.': '', K: '#090d16', O: '#d97706', Y: '#fde68a', R: '#ef4444', D: '#451a03', W: '#ffffff' },
    grid: [
      '..KK.KKWWKK.KK..',
      '.KYYKOOOOOOKYYK.',
      '.KOOYOOOOOOYOOK.',
      '.KOODDDDDDDDOOK.',
      '.KODRRKDDKRRDOK.',
      'KYYKOOOOOOOOOKYK',
      'KOOKOOYYYYOOKOOK',
      'KOOKOOYWWYOOKOOK',
      'KDDKOOOOOOOOOKDK',
      'KYYKDDDDDDDDKYKK',
      '.KKKOOOOOOOOOKK.',
      '..KOOKDDDDKOOK..',
      '..KYYK....KYYK..',
      '.KDDK......KDDK.',
      '.KKKK......KKKK.',
      '................',
    ],
  },
  boss_ch3: {
    palette: { '.': '', K: '#090d16', P: '#9333ea', L: '#e9d5ff', C: '#3ee8ff', D: '#2e1065', R: '#f43f5e' },
    grid: [
      'KCCK.KKLLKK.KCCK',
      '.KKPPPLLLLPPPKK.',
      '.KPPCCCCCCCCPPK.',
      '.KPPDDDDDDDDPPK.',
      '.KPDRRKDDKRRDPK.',
      'KCCKPPPPPPPPKCCK',
      'KPPKPPLCCLPKKPPK',
      'KPPKPPCWWCPKKPPK',
      'KDDKPPPPPPPPKDDK',
      'KCCKDDDDDDDDKCCK',
      '.KKKPPPPPPPPKKK.',
      '..KPPKDDDDKPPK..',
      '..KCCK....KCCK..',
      '.KPPK......KPPK.',
      '.KKKK......KKKK.',
      '................',
    ],
  },
};

function renderGridToCanvas(grid: string[], palette: PaletteMap, scale = 1): HTMLCanvasElement {
  const h = grid.length;
  const w = grid[0]?.length ?? 16;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < h; y++) {
    const row = grid[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x]?.toUpperCase();
      const col = palette[ch] || palette[row[x]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return canvas;
}

const textureCache = new Map<string, Texture>();
const dataUrlCache = new Map<string, string>();

export function getOperatorTexture(opId: string): Texture | null {
  const key = `op:${opId}`;
  if (textureCache.has(key)) return textureCache.get(key)!;
  const art = OPERATOR_ART[opId];
  if (!art || typeof document === 'undefined') return null;

  const canvas = renderGridToCanvas(art.grid, art.palette, 2);
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  textureCache.set(key, tex);
  return tex;
}

export function getEnemyTexture(enemyId: string): Texture | null {
  const key = `en:${enemyId}`;
  if (textureCache.has(key)) return textureCache.get(key)!;
  const art = ENEMY_ART[enemyId] ?? ENEMY_ART.grunt;
  if (!art || typeof document === 'undefined') return null;

  const canvas = renderGridToCanvas(art.grid, art.palette, 2);
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  textureCache.set(key, tex);
  return tex;
}

export function getOperatorDataUrl(opId: string): string {
  const key = `op:${opId}`;
  if (dataUrlCache.has(key)) return dataUrlCache.get(key)!;
  const art = OPERATOR_ART[opId];
  if (!art || typeof document === 'undefined') return '';
  const url = renderGridToCanvas(art.grid, art.palette, 3).toDataURL();
  dataUrlCache.set(key, url);
  return url;
}

export function getEnemyDataUrl(enemyId: string): string {
  const key = `en:${enemyId}`;
  if (dataUrlCache.has(key)) return dataUrlCache.get(key)!;
  const art = ENEMY_ART[enemyId] ?? ENEMY_ART.grunt;
  if (!art || typeof document === 'undefined') return '';
  const url = renderGridToCanvas(art.grid, art.palette, 3).toDataURL();
  dataUrlCache.set(key, url);
  return url;
}
