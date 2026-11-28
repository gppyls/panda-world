import { cityInfo, type CityId } from './campaign';
import { createGame, strategyCapacity, type Unit } from './engine';
import { canDiscoverTalent, novelGeneral, novelGenerals } from './novel-roster';

type Lord = readonly [name: string, capital: CityId, additional?: readonly CityId[], officers?: readonly string[]];

const allies: Lord[] = [
  ['曹操','qiao',[],['夏侯惇','曹仁','曹洪','夏侯渊','乐进','李典']],
  ['袁绍','nanpi',[],['颜良','文丑','许攸','逢纪']], ['袁术','wancheng'],
  ['韩馥','ye',[],['潘凤']], ['孔伷','runan'], ['刘岱','xiaopei'], ['王匡','henei',[],['方悦']],
  ['张邈','chenliu'], ['乔瑁','puyang'], ['袁遗','shanyang'], ['鲍信','jibei'],
  ['孔融','beihai',[],['武安国']], ['张超','guangling'], ['陶谦','xuzhou',[],['曹豹']],
  ['马腾','wuwei',[],['韩遂']], ['公孙瓒','beiping',[],['邹靖']], ['张杨','shangdang'],
  ['孙坚','changsha',[],['程普','黄盖','韩当','祖茂']],
];

export const scenarios = {
  yellow: { title: '黄巾起义', year: 184, lords: [
    ['张角','julu',['ye','yijing'],['张宝','张梁']], ['何进','luoyang',['changan','hulao'],['皇甫嵩']],
    ['刘备','zhuojun',[],['关羽','张飞']], ['曹操','qiao',[],['夏侯惇']],
    ['孙坚','wu',[],['程普']], ['刘焉','chengdu',['bajun']], ['马腾','wuwei'], ['公孙瓒','beiping'],
    ['朱儁','runan'], ['孔融','beihai'],
  ] },
  dong: { title: '董卓进京与讨董会盟', year: 190, lords: [
    ['董卓','luoyang',['changan','hulao'],['李傕','华雄','李儒','吕布','郭汜','张济','樊稠']],
    ...allies, ['刘备','pingyuan',[],['关羽','张飞']],
  ] },
  guandu: { title: '官渡之战', year: 200, lords: [
    ['曹操','xuchang',['chenliu','guandu','puyang'],['曹仁','曹洪','夏侯惇','于禁','乐进','荀彧','荀攸','郭嘉','程昱','徐晃','许褚','李典']],
    ['袁绍','ye',['nanpi','baima','wuchao'],['袁谭','颜良','淳于琼','文丑','张郃','高览','田丰','沮授','审配','许攸','逢纪','郭图','辛评']],
    ['刘备','runan',[],['关羽','张飞']],
    ['孙策','wu',['kuaiji','yuzhang'],['周瑜','太史慈']], ['刘表','xiangyang',['jiangling','jiangxia'],['黄祖']],
    ['刘璋','chengdu',['bajun'],['严颜']], ['张鲁','hanzhong',['yangping']], ['马腾','wuwei',['tianshui']],
    ['韩遂','anding'], ['公孙度','xiangping'], ['士燮','jiaozhi',['cangwu']], ['刘勋','wan'],
  ] },
  chibi: { title: '赤壁之战', year: 208, lords: [
    ['曹操','xuchang',['ye','luoyang','wancheng','fancheng','xiangyang','xinye','hefei','jiangling'],
      ['曹仁','张辽','曹洪','徐晃','于禁','夏侯惇','乐进','张郃','许褚','荀彧','荀攸','程昱','贾诩','满宠','文聘','李典']],
    ['刘备','jiangxia',[],['关羽','张飞','赵云','诸葛亮']], ['孙权','wu',['jianye','kuaiji','chaisang','ruxu','yuzhang'],
      ['周瑜','黄盖','韩当','程普','周泰','吕蒙','鲁肃','甘宁']],
    ['刘璋','chengdu',['bajun','jiange'],['严颜']], ['张鲁','hanzhong',['yangping']], ['马腾','wuwei',['tianshui']],
    ['韩遂','anding'], ['公孙康','xiangping'], ['士燮','jiaozhi',['cangwu','nanhai']],
    ['韩玄','changsha',[],['黄忠']], ['金旋','wuling'], ['刘度','lingling'], ['赵范','guiyang'],
  ] },
} satisfies Record<string, { title: string; year: number; lords: Lord[] }>;

export type ScenarioId = keyof typeof scenarios;
export const scenarioIds = Object.keys(scenarios) as ScenarioId[];

const pingyuanTestSettings = { soldiers: 5000, gold: 100000, food: 100000, recruitTalent: .90, searchTreasure: .85 } as const;

export function temporaryPingyuanTestSettings(scenario: ScenarioId | undefined, player: string | undefined, city: CityId) {
  if (scenario === 'dong' && player === '刘备' && city === 'pingyuan') return pingyuanTestSettings;
}

export const freeCities: Record<ScenarioId, readonly CityId[]> = {
  yellow: ['chenliu','xinye','wuling','shouchun','hanzhong','yuzhang'],
  dong: ['xuchang','xinye','shouchun','jiange','anding','lingling'],
  guandu: ['xinye','fancheng','hefei','shouchun','wuling','lingling'],
  chibi: ['shouchun','wan','shangyong','baidi','jieting','nanan'],
};

const legacyUnits = createGame().units;
export function generalTemplate(id: string): Unit | undefined {
  const legacy = legacyUnits.find(unit => unit.id === id);
  if (legacy) return legacy;
  if (!id.startsWith('general:')) return undefined;
  const profile = novelGeneral(id.slice(8));
  if (!profile || id !== `general:${profile.name}`) return undefined;
  const { name, classId, force, command, intellect, skill } = profile;
  return { id, name: profile.displayName ?? name, classId, force, command, intellect, skill, side: 'blue', x: 1, y: 2,
    troops: 240, maxTroops: 240, moved: false, acted: false, counterUsed: false, points: strategyCapacity(intellect), inspired: false };
}

export const recruitableNames = novelGenerals.map(({name}) => name);

export function talentFor(year: number, city: CityId, occupied: readonly CityId[]) {
  return novelGenerals.filter(profile => {
    if (!canDiscoverTalent(profile, year)) return false;
    const origin = profile.city;
    if (occupied.includes(origin)) return origin === city;
    const source = cityInfo(origin);
    const distance = (id: CityId) => Math.hypot(cityInfo(id).x - source.x, cityInfo(id).y - source.y);
    const closest = [...occupied].filter(id => cityInfo(id).region === source.region).sort((a, b) => distance(a) - distance(b))[0];
    return closest === city;
  }).map(({name}) => `general:${name}`);
}

const palette = [
  '#79cde6','#f3b270','#c6aafb','#8fd39e','#f5a4b1','#eee186','#74d5cb','#e49e73','#a7c6ff','#d7db8c',
  '#eca8df','#a8d38d','#f1908c','#c9b499','#94b9a4','#d4b8ed','#efad66','#9fc8d9','#cfb967',
];
export function lordColor(index: number) {
  return palette[index % palette.length];
}
