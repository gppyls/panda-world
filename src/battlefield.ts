import { cityInfo, type CityId } from './campaign';
import { COLS, ROWS, type Terrain } from './engine';

export const terrainInfo: Record<Terrain, { name: string; hint: string }> = {
  plain: { name: '平地', hint: '通行顺畅，伏击威力较低。' },
  forest: { name: '林地', hint: '步兵移动距离翻倍，其他兵种减速。火攻和伏击更强。' },
  mountain: { name: '山地', hint: '骑兵不可进入；居高可加强落石，火攻较弱。' },
  river: { name: '河流', hint: '水军移动距离翻倍，其他兵种需绕行桥梁。' },
  bridge: { name: '桥梁', hint: '水军通行更快，其他兵种过桥减速。' },
  fort: { name: '城寨', hint: '有地形防护；攻方占住后结束阶段即可取胜。' },
  rampart: { name: '城防阵地', hint: '城垣掩护，普攻伤害约减少三成半，对多数战术也有防护。' },
};

const profiles = {
  plain: { label: '平原旷野', note: '开阔地形，适合骑兵快速推进。' },
  forest: { label: '林坡伏道', note: '步兵穿林更快，其他兵种在林地减速。' },
  river: { label: '河岸渡口', note: '水军可快速走水路，其他兵种过桥减速。' },
  mountain: { label: '山地隘口', note: '山脊限制骑兵，步兵可抢占高地施放落石。' },
  gorge: { label: '峡谷江岸', note: '河谷夹着山林，桥头和高地都是争夺目标。' },
};
type Profile = keyof typeof profiles;

const locations: Partial<Record<CityId, Profile>> = {
  bowang: 'forest', xinye: 'forest', yiling: 'forest', xiaoting: 'forest', changban: 'forest',
  guandu: 'river', baima: 'river', xiapi: 'river', wancheng: 'river', nanpi: 'plain', xiangping: 'plain',
  fancheng: 'river', xiangyang: 'river', jiangling: 'river', jiangxia: 'river', chibi: 'river',
  xiaoyao: 'river', jianye: 'river', hefei: 'river', chaisang: 'river', jiaozhi: 'river',
  hanzhong: 'mountain', dingjun: 'mountain', jieting: 'mountain', wuzhang: 'mountain',
  chengdu: 'plain', bajun: 'gorge', baidi: 'gorge', maicheng: 'gorge', shangyong: 'gorge',
  changshan: 'forest', shangdang: 'mountain', yijing: 'plain', xicheng: 'gorge',
};

function profileFor(city: CityId): Profile {
  const site = cityInfo(city);
  return locations[city] ?? (site.kind === '渡口' ? 'river' : site.kind === '关隘' ? 'mountain' :
    ({ 北方: 'plain', 中原: 'plain', 关陇: 'mountain', 巴蜀: 'gorge', 荆襄: 'forest', 江东: 'river', 南中: 'forest', 岭南: 'forest' } as const)[site.region]);
}

export function battlefieldInfo(city: CityId) {
  return profiles[profileFor(city)];
}

type Tiles = Terrain[][];

export function battlefieldTiles(city: CityId): Tiles {
  const tiles: Tiles = Array.from({ length: ROWS }, () => Array<Terrain>(COLS).fill('plain'));
  const profile = profileFor(city);
  const variant = [...city].reduce((seed, character) => (seed * 31 + character.charCodeAt(0)) >>> 0, 0);
  const paint = (terrain: Terrain, cells: readonly (readonly [number, number])[]) => {
    for (const [x, y] of cells) if (tiles[y][x] === 'plain') tiles[y][x] = terrain;
  };
  if (city === 'bowang' || city === 'xinye') {
    paint('forest', [[3,0],[3,1],[4,1],[4,2],[5,2],[6,1],[7,1],[7,5],[8,5],[9,5],[9,6],[10,6]]);
    paint('mountain', [[5,0],[6,0],[8,7],[9,7]]);
  } else {
    if (profile === 'river' || profile === 'gorge') {
      const x = city === 'wancheng' ? 8 : 5 + variant % 3;
      const wide = city !== 'wancheng' && profile === 'river' && variant % 2 === 0;
      const bridgeRows = city === 'wancheng' ? [2, 5] : [1 + variant % 2, 4 + (variant >>> 2) % 3];
      for (let y = 0; y < ROWS; y++) {
        const terrain = bridgeRows.includes(y) ? 'bridge' : 'river';
        tiles[y][x] = terrain;
        if (wide) tiles[y][x + 1] = terrain;
      }
    }
    if (profile === 'mountain' || profile === 'gorge') {
      const x = 3 + variant % 2;
      paint('mountain', [[x,0],[x+1,0],[x,1],[x+1,1],[x+2,1],[x+2,2],[x+2,7],[x+3,6],[x+3,7],[8,0],[8,7]]);
      paint('forest', [[3,4],[4,5],[5,5],[7,2],[8,4]]);
    } else if (profile === 'forest') {
      const x = 3 + variant % 2;
      paint('forest', [[x,0],[x+1,0],[x,1],[x+1,1],[x+1,2],[x+2,2],[x+3,4],[x+2,5],[x+3,5],[x+3,6],[8,6],[8,7]]);
      paint('mountain', [[4,7],[5,7],[8,1]]);
    } else {
      const x = 3 + variant % 3;
      paint('forest', [[x,0],[x,1],[x+1,1],[x+1,6],[x+2,6],[8,7]]);
    }
  }
  const kind = cityInfo(city).kind;
  if (kind === '城池' || kind === '关隘' || kind === '军寨') {
    if (profile === 'mountain' || profile === 'gorge') paint('mountain', [[8,2],[8,4]]);
    if (profile === 'forest') paint('forest', [[8,2],[8,5]]);
    for (const [x, y] of [[9,2],[10,2],[9,3],[9,4],[10,4],[9,5],[10,5]]) tiles[y][x] = 'rampart';
  }
  tiles[3][10] = 'fort';
  return tiles;
}
