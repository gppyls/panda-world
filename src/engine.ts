import { equipment, equipmentIds, equipmentSlots, type EquippedItems } from './equipment';
import { generalSkills, type GeneralSkill } from './general-skills';
export type Side = 'blue' | 'red';
export type Terrain = 'plain' | 'forest' | 'mountain' | 'river' | 'bridge' | 'fort' | 'rampart';
export type ClassId = 'infantry' | 'archer' | 'cavalry' | 'naval';
export type Pos = {x:number;y:number};
export type Unit = Pos & EquippedItems & {id:string;name:string;side:Side;classId:ClassId;troops:number;maxTroops:number;force:number;command:number;intellect:number;moved:boolean;acted:boolean;counterUsed:boolean;points:number;inspired:boolean;disrupted?:true;skill?:GeneralSkill;startingTroops?:number};
export type State = {version:1;attacker?:Side;round:number;side:Side;winner:Side|null;seed:number;units:Unit[];tiles:Terrain[][];log:string[]};
export const tactics = {
 fire: { name:'火攻', hint:'敌在林地时更强；山地与桥上火势弱。' },
 ambush: { name:'伏击', hint:'从林地出手最强，开阔地效果弱。' },
 rockfall: { name:'落石', hint:'从山地施放更强、更远。' },
 flood: { name:'水攻', hint:'只打桥上或河岸敌军，使其下回合移动力 −1。' },
 inspire: { name:'鼓舞', hint:'友军下一次普攻增强；军医还可恢复士兵。' },
} as const;
export type Tactic = keyof typeof tactics;
export type TargetAction = 'attack' | Tactic;
const roleTactics: Record<GeneralSkill, readonly Tactic[]> = {
 vanguard: ['ambush'], guard: ['inspire','rockfall'], marksman: ['ambush','rockfall'],
 swift: ['ambush'], strategist: ['fire','rockfall','inspire'], firelord: ['fire','ambush'],
 rally: ['inspire','rockfall'], steward: ['inspire'], counter: ['ambush'], ambush: ['ambush','rockfall'],
 breaker: ['rockfall','ambush'], mind: ['fire','inspire'], steadfast: ['inspire','ambush'],
 water: ['flood','fire'], healer: ['inspire'],
};
const personalTactics: Readonly<Partial<Record<string, readonly Tactic[]>>> = {
 关羽: ['flood','inspire','ambush'], 张飞: ['ambush','rockfall'], 赵云: ['ambush'],
 黄忠: ['rockfall','inspire'], 马超: ['ambush'], 刘备: ['inspire','ambush'],
 曹操: ['fire','inspire','ambush'], 袁绍: ['inspire','rockfall'], 孙权: ['flood','inspire'],
 曹仁: ['rockfall','inspire'], 夏侯渊: ['ambush','fire'], 张辽: ['ambush','inspire'],
 诸葛亮: ['fire','rockfall','inspire'], 周瑜: ['fire','flood','inspire'], 陆逊: ['fire','ambush','flood'],
 黄月英: ['rockfall','inspire'],
 郭嘉: ['fire','ambush','inspire'], 荀攸: ['fire','rockfall'], 荀彧: ['inspire'],
 沮授: ['rockfall','inspire'], 田丰: ['rockfall','ambush'], 许攸: ['fire','ambush'],
 吕蒙: ['flood','ambush'], 甘宁: ['ambush','flood'], 许褚: ['ambush'], 典韦: ['rockfall'],
};

export function tacticsFor(unit: Pick<Unit, 'name' | 'classId' | 'skill'>): readonly Tactic[] {
 const individual = Object.hasOwn(personalTactics, unit.name) ? personalTactics[unit.name] : undefined;
 return individual ?? (unit.skill ? roleTactics[unit.skill] :
  unit.classId === 'cavalry' ? ['ambush'] : unit.classId === 'archer' ? ['rockfall'] :
  unit.classId === 'naval' ? ['flood'] : ['inspire']);
}
export type Command = {type:'move';id:string;to:Pos}|{type:TargetAction;id:string;target:string}|{type:'wait';id:string}|{type:'end'};
export const COLS=12, ROWS=8;
const damageMultiplier = 1.10;
export const classes: Record<ClassId, {label:string; move:number; min:number; max:number}> = {
 infantry: { label:'步兵', move:3, min:1, max:1 },
 archer: { label:'弓兵', move:3, min:2, max:3 },
 cavalry: { label:'骑兵', move:5, min:1, max:1 },
 naval: { label:'水军', move:3, min:1, max:2 },
};
export const distance=(a:Pos,b:Pos)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
export const adjacent=(p:Pos):Pos[]=>[{x:p.x+1,y:p.y},{x:p.x-1,y:p.y},{x:p.x,y:p.y+1},{x:p.x,y:p.y-1}];
export const key=(p:Pos)=>`${p.x},${p.y}`;
export const inside=(p:Pos)=>Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.x<COLS&&p.y>=0&&p.y<ROWS;
export const alive=(u:Unit)=>u.troops>0;
export const at=(s:State,p:Pos)=>s.units.find(u=>alive(u)&&u.x===p.x&&u.y===p.y);
export function strategyCapacity(intellect: number) {
 return 3 + Number(intellect >= 86) + Number(intellect >= 95);
}

export function strategyRecovery(intellect: number) {
 return intellect >= 88 ? 2 : 1;
}

function unit(id:string,name:string,side:Side,classId:ClassId,x:number,y:number,force:number,command:number,intellect:number):Unit{return {id,name,side,classId,x,y,troops:240,maxTroops:240,force,command,intellect,moved:false,acted:false,counterUsed:false,points:strategyCapacity(intellect),inspired:false};}
export function createGame():State {
 const tiles:Terrain[][]=Array.from({length:ROWS},()=>Array<Terrain>(COLS).fill('plain'));
 for(let y=0;y<ROWS;y++)tiles[y][6]=y===3||y===4?'bridge':'river';
 for(const [x,y] of [[3,1],[4,1],[3,2],[8,5],[8,6],[9,6]])tiles[y][x]='forest';
 for(const [x,y] of [[4,6],[4,7],[9,0],[10,0]])tiles[y][x]='mountain';
 tiles[3][10]='fort';
 return {version:1,round:1,side:'blue',winner:null,seed:20261029,tiles,units:[unit('b1','关羽','blue','cavalry',1,2,97,90,78),unit('b2','黄忠','blue','archer',1,4,91,83,70),unit('b3','赵云','blue','cavalry',2,5,95,88,76),unit('r1','曹仁','red','infantry',9,2,84,90,71),unit('r2','夏侯渊','red','archer',10,4,89,81,64),unit('r3','张辽','red','cavalry',9,5,92,91,78)],log:['渡口争夺：占领东侧城寨，或击败全部守军。']};
}
export function cost(s:State,u:Unit,p:Pos):number {
 if(!inside(p))return Infinity;
 const t=s.tiles[p.y][p.x];
 if(t==='river')return u.classId==='naval' ? .5 : Infinity;
 if(t==='bridge')return u.classId==='naval' ? .5 : 2;
 if(t==='mountain'&&u.classId==='cavalry')return Infinity;
 if(t==='forest'){
  const adaptedMount = u.mount ? equipment[u.mount].forest : false;
  if(u.classId==='infantry')return adaptedMount ? .25 : .5;
  return (u.classId==='cavalry'?3:2) - Number(adaptedMount);
 }
 return t==='mountain'?2:1;
}
// Dijkstra: weighted terrain, occupied cells block both crossing and stopping.
type ReachStep = { cost: number; pos: Pos; previous?: string };
export function movementAllowance(unit: Unit) {
 return classes[unit.classId].move + (unit.mount ? equipment[unit.mount].move : 0) + Number(unit.skill === 'swift') - Number(unit.disrupted === true);
}

export function reachable(s:State,u:Unit):Map<string,ReachStep> {
 const result=new Map<string,ReachStep>([[key(u),{cost:0,pos:{x:u.x,y:u.y}}]]);
 if(u.moved||u.acted||!alive(u)||s.winner||s.side!==u.side)return result;
 const pending=[{cost:0,pos:{x:u.x,y:u.y}}];
 while(pending.length){pending.sort((a,b)=>a.cost-b.cost);const cur=pending.shift()!;if(cur.cost!==result.get(key(cur.pos))?.cost)continue;
 for(const p of adjacent(cur.pos)){const n=cur.cost+cost(s,u,p);if(n>movementAllowance(u)||at(s,p))continue;const previous=result.get(key(p));if(!previous||n<previous.cost){result.set(key(p),{cost:n,pos:p,previous:key(cur.pos)});pending.push({cost:n,pos:p});}}
 }return result;
}
export function movementRoute(s: State, u: Unit, to: Pos) {
 const steps = reachable(s, u);
 const route: Pos[] = [];
 let step = steps.get(key(to));
 if (!step?.previous) return [];
 while (step) {
  route.push(step.pos);
  step = step.previous ? steps.get(step.previous) : undefined;
 }
 return route.reverse();
}

export function inAttackRange(unit: Unit, pos: Pos) {
 const [min, max] = attackRange(unit);
 const range = unit.classId === 'cavalry'
  ? Math.max(Math.abs(unit.x - pos.x), Math.abs(unit.y - pos.y))
  : distance(unit, pos);
 return range >= min && range <= max;
}

export function attackRange(unit: Pick<Unit, 'classId' | 'skill' | 'weapon'>): readonly [number, number] {
 const { min, max } = classes[unit.classId];
 const archerBonus = unit.classId === 'archer' ? Number(unit.skill === 'marksman') +
  (unit.weapon ? equipment[unit.weapon].archerRange : 0) : 0;
 return [min, max + archerBonus];
}

export function attackRangeLabel(unit: Pick<Unit, 'classId' | 'skill' | 'weapon'>) {
 if (unit.classId === 'cavalry') return '周围八格';
 if (unit.classId === 'infantry') return '上下左右四格';
 const [min, max] = attackRange(unit);
 return min === max ? `${min} 格` : `${min}–${max} 格`;
}

export function fireCost(unit: Unit) {
 return unit.skill === 'strategist' ? 1 : 2;
}

function tacticDamageMultiplier(unit: Unit, target: Unit) {
 const mastery = Math.max(0, unit.intellect - 82) / 18;
 const resistance = Math.max(0, target.intellect - 86) / 14;
 return damageMultiplier * (1 + .42 * mastery ** 2) *
  (1 - .16 * resistance ** 2) * (target.skill === 'mind' ? .7 : 1);
}

export function fireDamage(unit: Unit, target: Unit, state?: State) {
 const raw = 29 + unit.intellect * 1.35 - target.intellect * .36 + (unit.skill === 'firelord' ? 22 : 0);
 const tile = state?.tiles[target.y][target.x] ?? 'plain';
 const ground = { plain: 1, forest: 1.4, mountain: .75, river: .55, bridge: .55, fort: .85, rampart: .7 }[tile];
 return Math.round(Math.max(10 * damageMultiplier, raw * ground * tacticDamageMultiplier(unit, target)));
}

export function inspireHealing(unit: Unit, target: Unit) {
 return unit.skill === 'healer' ? Math.max(0, Math.min(35, (target.startingTroops ?? target.maxTroops) - target.troops)) : 0;
}

export function tacticCost(unit: Unit, type: Tactic) {
 if (type === 'fire') return fireCost(unit);
 if (type === 'ambush') return unit.skill === 'ambush' ? 1 : 2;
 if (type === 'flood') return unit.skill === 'water' ? 1 : 2;
 return type === 'inspire' ? 1 : 2;
}

export function nearWater(s: State, pos: Pos) {
 return s.tiles[pos.y][pos.x] === 'bridge' || s.tiles[pos.y][pos.x] === 'river' || adjacent(pos).some(p =>
  inside(p) && (s.tiles[p.y][p.x] === 'river' || s.tiles[p.y][p.x] === 'bridge'));
}

export const isFortified = (terrain: Terrain) => terrain === 'fort' || terrain === 'rampart';

export function actionRange(s: State, unit: Unit, type: TargetAction): readonly [number, number] {
 const source = s.tiles[unit.y][unit.x];
 switch (type) {
  case 'attack': return attackRange(unit);
  case 'inspire': return [0, unit.skill === 'rally' || unit.name === '刘备' ? 3 : 2];
  case 'fire': return [1, Math.max(attackRange(unit)[1] + 1, unit.skill === 'strategist' || unit.skill === 'firelord' ? 4 : 3)];
  case 'ambush': return [1, source === 'forest' ? 3 : 2];
  case 'rockfall': return [1, source === 'mountain' ? 4 : 3];
  case 'flood': return [1, unit.skill === 'water' || unit.name === '关羽' ? 4 : 3];
 }
}

export function inActionRange(s: State, unit: Unit, pos: Pos, type: TargetAction) {
 if (!inside(pos)) return false;
 if (type === 'attack') return inAttackRange(unit, pos);
 if (!tacticsFor(unit).includes(type) || unit.points < tacticCost(unit, type)) return false;
 const [minimum, maximum] = actionRange(s, unit, type);
 const range = distance(unit, pos);
 return range >= minimum && range <= maximum && (type !== 'flood' || nearWater(s, pos));
}

export function tacticEffect(s: State, unit: Unit, target: Unit, type: Tactic) {
 const source = s.tiles[unit.y][unit.x], ground = s.tiles[target.y][target.x];
 if (type === 'inspire') return { damage: 0, healing: inspireHealing(unit, target), note: '普攻 +20%' };
 const intellect = unit.intellect * 1.0 - target.intellect * .28;
 let raw: number;
 let note: string;
 if (type === 'fire') {
  return { damage: fireDamage(unit, target, s), healing: 0,
   note: ground === 'forest' ? '林地助燃' : ground === 'bridge' || ground === 'river' ? '水边抑火' :
    ground === 'mountain' || isFortified(ground) ? '地形削弱火势' : '' };
 }
 if (type === 'ambush') {
  raw = (16 + unit.force * .34 + intellect) * (source === 'forest' ? 1.48 : .68) * (isFortified(ground) ? .7 : 1);
  note = source === 'forest' ? '林中伏击增强' : '缺少林木掩护';
 } else if (type === 'rockfall') {
  raw = (20 + intellect + unit.command * .28) * (source === 'mountain' ? 1.50 : .78) *
   (ground === 'mountain' ? .78 : isFortified(ground) ? .85 : 1);
  note = source === 'mountain' ? '高地增强' : '地势低，威力削弱';
 } else {
  raw = (23 + intellect) * (ground === 'bridge' ? 1.45 : 1) * (unit.skill === 'water' ? 1.25 : 1) *
   (isFortified(ground) ? .8 : 1);
  note = ground === 'bridge' ? '桥上水攻增强 · 移动 −1' : '下回合移动 −1';
 }
 return { damage: Math.round(Math.max(8 * damageMultiplier, raw * tacticDamageMultiplier(unit, target))), healing: 0, note };
}

export function canTarget(s:State,u:Unit,t:Unit,type:TargetAction):boolean {
 if(s.winner||u.side!==s.side||u.acted||!alive(u)||!alive(t))return false;
 if(!inActionRange(s,u,t,type))return false;
 return type === 'inspire' ? u.side === t.side && (!t.inspired || inspireHealing(u,t)>0) : u.side !== t.side;
}
const terrainArmor: Record<Terrain, number> = { plain:1, forest:.85, mountain:.8, river:1, bridge:1, fort:.68, rampart:.64 };
function terrainFactor(s:State,t:Unit){return terrainArmor[s.tiles[t.y][t.x]];}
function isTactician(unit: Unit) {
 return unit.intellect >= 76 && unit.intellect - unit.force >= 12;
}

function baseDamage(s: State, u: Unit, t: Unit, initiating = true) {
 const weapon = u.weapon ? equipment[u.weapon] : null;
 const force = u.force + (weapon?.force ?? 0);
 const command = t.command + (t.mount ? equipment[t.mount].command : 0);
 const terrain = 1 - (1 - terrainFactor(s, t)) * (1 - (weapon?.pierce ?? 0)) * (u.skill === 'breaker' ? .5 : 1);
 const tile = s.tiles[u.y][u.x];
 let bonus = 1;
 if (u.skill === 'vanguard' && initiating && u.moved) bonus = 1.15;
 if (u.skill === 'ambush' && tile === 'forest') bonus = 1.25;
 if ((u.classId === 'naval' || u.skill === 'water') && (tile === 'bridge' || tile === 'river')) bonus = 1.25;
 if (u.skill === 'steadfast' && u.troops * 2 <= u.maxTroops) bonus = 1.3;
 const armor = t.armor ? equipment[t.armor].physicalProtection ?? 0 : 0;
 const protection = (t.skill === 'guard' ? .85 : 1) * (isTactician(t) ? 1.2 : 1) * (1 - armor);
 const mastery = Math.max(0, u.force - 80) / 20;
 const strength = Math.max(12, 26 + force * 1.05 - command * .26) *
  (1 + .46 * mastery ** 2) * (isTactician(u) ? .76 : 1);
 return damageMultiplier * strength * (.65 + .35 * u.troops / u.maxTroops) * terrain * bonus * protection * (u.inspired ? 1.2 : 1);
}
export function preview(s:State,u:Unit,t:Unit){const d=baseDamage(s,u,t);return {min:Math.max(1,Math.round(d*.95)),max:Math.max(1,Math.round(d*1.05))};}
function rand(s:State){let x=s.seed|0;x^=x<<13;x^=x>>>17;x^=x<<5;s.seed=x>>>0;return s.seed/4294967296;}
function damage(s:State,u:Unit,t:Unit,factor=1){return Math.max(1,Math.round(baseDamage(s,u,t,factor === 1)*(.95+rand(s)*.1)*factor));}
function note(s:State,msg:string){s.log.push(msg);s.log=s.log.slice(-40);}
function checkWinner(s:State){for(const side of ['blue','red'] as Side[])if(!s.units.some(u=>u.side===side&&alive(u)))s.winner=side==='blue'?'red':'blue';if(s.winner)note(s,s.winner==='blue'?'我军取胜！':'战斗失利，整军后再来。');}
export function apply(s:State,c:Command):State {
 if(s.winner)throw new Error('战斗已经结束');
 // Always work on a copy: rejected commands never alter saves or RNG.
 const n:State=JSON.parse(JSON.stringify(s));
 if(c.type==='end'){
  const attacker = n.attacker ?? 'blue';
  if (n.side === attacker && n.units.some(u => u.side === attacker && alive(u) && n.tiles[u.y][u.x] === 'fort')) {
   n.winner = attacker;
   note(n, attacker === 'blue' ? '成功占领据点！' : '敌军攻占据点！');
   return n;
  }
  if (n.side !== attacker && n.round >= 20) {
   n.winner = n.side;
   note(n, '二十回合已到，守军守住了据点。');
   return n;
  }
  for(const u of n.units)if(u.side===n.side)delete u.disrupted;
  n.side=n.side==='blue'?'red':'blue';if(n.side===attacker)n.round++;
  for (const u of n.units) {
   u.counterUsed = false;
   if (u.side !== n.side) continue;
   u.acted = false;
   u.moved = false;
   if (alive(u)) u.points = Math.min(strategyCapacity(u.intellect), u.points + strategyRecovery(u.intellect));
  }
  note(n,`第 ${n.round} 回合 · ${n.side==='blue'?'我军':'敌军'}阶段`);return n;
 }
 const u=n.units.find(v=>v.id===c.id);
 if(!u||!alive(u)||u.side!==n.side||u.acted)throw new Error('这支部队当前无法行动');
 if(c.type==='move'){
  if(u.moved||!inside(c.to)||at(n,c.to)||!reachable(n,u).has(key(c.to)))throw new Error('无法移动到此处');
  u.x=c.to.x;u.y=c.to.y;u.moved=true;note(n,`${u.name}移动至 ${u.x+1},${u.y+1}`);return n;
 }
 if(c.type==='wait'){u.acted=true;note(n,`${u.name}待机`);return n;}
 if(c.type!=='attack'&&!tacticsFor(u).includes(c.type))throw new Error('这名武将没有这项战术');
 const t=n.units.find(v=>v.id===c.target);
 if(!t||!canTarget(n,u,t,c.type))throw new Error('目标不在范围内或计策值不足');
 if(c.type==='inspire'){
  u.points--;
  const recovered = inspireHealing(u,t);
  t.troops += recovered;
  t.inspired=true;
  note(n,`${u.name}鼓舞${t.name}${recovered ? `，恢复 ${recovered} 兵` : '，下一次攻击 +20%'}`);
 }
 else if(c.type!=='attack'){
  u.points -= tacticCost(u,c.type);
  const effect = tacticEffect(n,u,t,c.type);
  const amount = Math.min(t.troops,effect.damage);
  t.troops -= amount;
  if (c.type === 'flood' && alive(t)) t.disrupted = true;
  note(n,`${u.name}${tactics[c.type].name}命中${t.name}，损失 ${amount} 兵${effect.note ? ' · ' + effect.note : ''}`);
 }
 else {
  const amount=Math.min(t.troops,damage(n,u,t));t.troops-=amount;u.inspired=false;note(n,`${u.name}攻击${t.name}，损失 ${amount} 兵`);
  if(alive(t)&&!t.counterUsed&&inAttackRange(t,u)){const counter=Math.min(u.troops,damage(n,t,u,t.skill === 'counter' ? .75 : .5));u.troops-=counter;t.counterUsed=true;t.inspired=false;note(n,`${t.name}反击，${u.name}损失 ${counter} 兵`);}
 }
 u.acted=true;checkWinner(n);return n;
}
export function parseSave(raw:string, expectedUnitCount = 6):State {
 const s:unknown=JSON.parse(raw);if(!s||typeof s!=='object')throw new Error('存档格式错误');const n=s as State;
 if(n.version!==1||!Number.isInteger(n.round)||n.round<1||n.round>20||!['blue','red'].includes(n.side)||!Number.isInteger(n.seed)||n.seed<0||n.seed>4294967295||![null,'blue','red'].includes(n.winner))throw new Error('存档版本或状态无效');
 if (n.attacker !== undefined && !['blue', 'red'].includes(n.attacker)) throw new Error('存档攻方无效');
 if(!Array.isArray(n.tiles)||n.tiles.length!==ROWS||n.tiles.some(row=>!Array.isArray(row)||row.length!==COLS||row.some(t=>!Object.hasOwn(terrainArmor,t))))throw new Error('存档地图损坏');
 if(!Array.isArray(n.units)||n.units.length!==expectedUnitCount||!Array.isArray(n.log)||n.log.some(v=>typeof v!=='string'))throw new Error('存档部队损坏');
 const ids=new Set<string>(),positions=new Set<string>();
 for(const u of n.units){if(!u||typeof u.id!=='string'||ids.has(u.id)||typeof u.name!=='string'||!['blue','red'].includes(u.side)||!Object.prototype.hasOwnProperty.call(classes,u.classId)||!inside(u)||!Number.isInteger(u.troops)||u.troops<0||!Number.isInteger(u.maxTroops)||u.maxTroops<1||u.troops>u.maxTroops||![u.force,u.command,u.intellect].every(v=>Number.isInteger(v)&&v>=1&&v<=100)||!Number.isInteger(u.points)||u.points<0||u.points>strategyCapacity(u.intellect)||![u.acted,u.moved,u.counterUsed,u.inspired].every(v=>typeof v==='boolean'))throw new Error('存档部队数据无效');if (u.skill !== undefined && !Object.prototype.hasOwnProperty.call(generalSkills, u.skill)) throw new Error('武将技能无效');
 if (u.startingTroops !== undefined && (!Number.isInteger(u.startingTroops) || u.startingTroops < u.troops || u.startingTroops > u.maxTroops)) throw new Error('初始兵力无效');
 if (u.disrupted !== undefined && u.disrupted !== true) throw new Error('部队迟滞状态无效');
 for (const slot of equipmentSlots) {
  const item = u[slot];
  if (item !== undefined && (!equipmentIds.includes(item) || equipment[item].slot !== slot)) throw new Error('装备数据无效');
 }ids.add(u.id);if(alive(u)){if(positions.has(key(u))||!Number.isFinite(cost(n,u,u)))throw new Error('存档位置无效');positions.add(key(u));}}
 return n;
}
