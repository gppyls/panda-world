import type { CityId } from './campaign';

export const equipmentCategories = ['刀剑', '长兵', '弓弩', '坐骑', '盔甲', '运输器械'] as const;
export type EquipmentCategory = typeof equipmentCategories[number];
export const equipmentSlots = ['weapon', 'mount', 'armor', 'supply'] as const;
export type EquipmentSlot = typeof equipmentSlots[number];
export type EquippedItems = Partial<Record<EquipmentSlot, EquipmentId>>;
export const equipmentSlotNames: Record<EquipmentSlot, string> = { weapon: '武器', mount: '坐骑', armor: '盔甲', supply: '运输器械' };

type Equipment = {
  name: string;
  category: EquipmentCategory;
  slot: EquipmentSlot;
  origin: CityId;
  force: number;
  move: number;
  command: number;
  pierce: number;
  archerRange: number;
  forest: boolean;
  physicalProtection?: number;
  foodCapacity?: number;
  goldCapacity?: number;
  effect: string;
};

function weapon(name: string, category: Extract<EquipmentCategory, '刀剑' | '长兵' | '弓弩'>, origin: CityId, force: number,
  { pierce = 0, archerRange = 0 } = {}): Equipment {
  const effects = [`武力 +${force}`];
  if (pierce) effects.push(`抵消 ${Math.round(pierce * 100)}% 地形减伤`);
  if (archerRange) effects.push(`弓兵普攻最大射程 +${archerRange}`);
  return { name, category, slot: 'weapon', origin, force, pierce, archerRange, move: 0, command: 0, forest: false, effect: effects.join('，') };
}

function mount(name: string, origin: CityId, move: number, { command = 0, forest = false } = {}): Equipment {
  const effects: string[] = [];
  if (move) effects.push(`移动 +${move}`);
  if (command) effects.push(`统率 +${command}`);
  if (forest) effects.push('林地通行更快');
  return { name, category: '坐骑', slot: 'mount', origin, move, command, forest, force: 0, pierce: 0, archerRange: 0, effect: effects.join('，') };
}

function armor(name: string, origin: CityId, physicalProtection: number): Equipment {
  return { name, category: '盔甲', slot: 'armor', origin, physicalProtection,
    move: 0, command: 0, force: 0, pierce: 0, archerRange: 0, forest: false,
    effect: `受到的普攻和反击伤害 −${Math.round(physicalProtection * 100)}%` };
}

function transport(name: string, origin: CityId, foodCapacity: number, goldCapacity: number): Equipment {
  return { name, category: '运输器械', slot: 'supply', origin, foodCapacity, goldCapacity,
    move: 0, command: 0, force: 0, pierce: 0, archerRange: 0, forest: false,
    effect: `调动运粮上限 +${foodCapacity}，运钱上限 +${goldCapacity}` };
}

export const equipment = {
  redHare: mount('赤兔', 'xiapi', 2),
  dilu: mount('的卢', 'xinye', 1, { command: 5 }),
  lightning: mount('闪电', 'xuchang', 1, { forest: true }),
  dragon: weapon('青龙偃月刀', '长兵', 'zhuojun', 10),
  qinggang: weapon('青釭剑', '刀剑', 'xuchang', 5, { pierce: .5 }),
  twinSwords: weapon('双股剑', '刀剑', 'zhuojun', 7, { pierce: .10 }),
  heavenSword: weapon('倚天剑', '刀剑', 'xuchang', 9, { pierce: .25 }),
  sevenStars: weapon('七星宝刀', '刀剑', 'luoyang', 8, { pierce: .30 }),
  ancientSaber: weapon('古锭刀', '刀剑', 'changsha', 9),
  ringSaber: weapon('环首刀', '刀剑', 'chenliu', 6, { pierce: .08 }),
  gooseSaber: weapon('雁翎刀', '刀剑', 'jiangling', 7, { pierce: .10 }),
  broadSaber: weapon('截头大刀', '刀剑', 'baima', 8),
  phoenixBlade: weapon('凤嘴刀', '长兵', 'hanzhong', 8, { pierce: .14 }),
  serpentSpear: weapon('丈八蛇矛', '长兵', 'pingyuan', 10, { pierce: .10 }),
  paintedHalberd: weapon('方天画戟', '长兵', 'hulao', 11),
  silverSpear: weapon('亮银枪', '长兵', 'beiping', 8, { pierce: .12 }),
  tripleBlade: weapon('三尖刀', '长兵', 'shouchun', 8, { pierce: .10 }),
  twinHalberds: weapon('双铁戟', '长兵', 'wancheng', 9),
  meteorHammer: weapon('流星锤', '长兵', 'chencang', 7, { pierce: .18 }),
  spikedMace: weapon('铁蒺藜骨朵', '长兵', 'yizhou', 8, { pierce: .12 }),
  armorSpear: weapon('透甲枪', '长兵', 'wuwei', 6, { pierce: .32 }),
  ironSpear: weapon('铁脊蛇矛', '长兵', 'wu', 8, { pierce: .18 }),
  ironWhip: weapon('铁鞭', '长兵', 'chaisang', 7, { pierce: .20 }),
  longBow: weapon('长梢弓', '弓弩', 'changsha', 6, { archerRange: 1 }),
  tigerBow: weapon('虎筋弓', '弓弩', 'beihai', 8),
  hornBow: weapon('乌角弓', '弓弩', 'beiping', 6, { pierce: .15 }),
  heavyCrossbow: weapon('强弩', '弓弩', 'jiange', 4, { pierce: .08, archerRange: 1 }),
  repeatingCrossbow: weapon('连弩', '弓弩', 'chengdu', 7, { pierce: .12 }),
  shadowless: mount('绝影', 'wancheng', 2),
  whiteCrane: mount('白鹤', 'chenliu', 1, { command: 6 }),
  purpleHorse: mount('紫骍', 'wuwei', 0, { command: 10 }),
  spottedHorse: mount('花鬃马', 'changsha', 1, { command: 3, forest: true }),
  blackCourser: mount('黑骏', 'jinyang', 1, { command: 7 }),
  westernHorse: mount('西凉骏', 'tianshui', 1, { command: 4 }),
  snowHorse: mount('踏雪', 'nanpi', 1, { forest: true }),
  greenRoan: mount('青骢', 'xiangping', 2),
  hillHorse: mount('山行驹', 'bajun', 0, { command: 7, forest: true }),
  leatherArmor: armor('皮甲', 'julu', .06),
  lamellarArmor: armor('札甲', 'ye', .09),
  scaleArmor: armor('鱼鳞甲', 'jiangxia', .12),
  sleeveArmor: armor('筒袖铠', 'chengdu', .14),
  doubleArmor: armor('两当铠', 'luoyang', .11),
  brightArmor: armor('明光铠', 'xuchang', .16),
  ironArmor: armor('熟铁铠', 'jiangling', .13),
  darkArmor: armor('玄甲', 'jiange', .15),
  guardArmor: armor('护心铠', 'jiaozhi', .10),
  freightCart: transport('辎重车', 'xuchang', 300, 150),
  lightCart: transport('轻辎车', 'runan', 180, 260),
  woodenOx: transport('木牛', 'hanzhong', 600, 180),
  flowingHorse: transport('流马', 'wuzhang', 450, 350),
} as const;

export type EquipmentId = keyof typeof equipment;
export const equipmentIds = Object.keys(equipment) as EquipmentId[];
