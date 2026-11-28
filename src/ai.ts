import { type State,type Unit,type Pos,type Command,type TargetAction,alive,at,apply,reachable,canTarget,tacticEffect,tacticCost,tacticsFor,preview,distance,adjacent,cost,key,isFortified,nearWater } from './engine';
function objectiveCosts(s: State, unit: Unit, objective: Pos) {
 const distances = new Map([[key(objective), 0]]);
 const pending = [{ position: objective, distance: 0 }];
 while (pending.length) {
  pending.sort((a, b) => a.distance - b.distance);
  const { position, distance } = pending.shift()!;
  if (distances.get(key(position)) !== distance) continue;
  for (const neighbor of adjacent(position)) {
   if (!Number.isFinite(cost(s, unit, neighbor))) continue;
   const blocker = at(s, position);
   const score = distance + cost(s, unit, position) + (blocker && blocker.id !== unit.id ? 4 : 0);
   if (score >= (distances.get(key(neighbor)) ?? Infinity)) continue;
   distances.set(key(neighbor), score);
   pending.push({ position: neighbor, distance: score });
  }
 }
 return distances;
}

export function choose(s:State,u:Unit):Command {
 const enemies=s.units.filter(t=>t.side!==u.side&&alive(t));
 const moves = reachable(s, u);
 const fort = s.tiles.flatMap((row, y) => row.flatMap((tile, x) => tile === 'fort' ? [{x,y}] : []))[0];
 const objective = s.attacker === u.side ? fort : undefined;
 const holding = fort && u.side !== (s.attacker ?? 'blue') && s.tiles.some(row => row.includes('rampart'));
 if (objective) {
  if (distance(u, objective) === 0) return {type:'wait',id:u.id};
  if ([...moves.values()].some(({pos}) => distance(pos, objective) === 0)) {
   return {type:'move',id:u.id,to:objective};
  }
 }
 let best:{score:number;command:Command}|null=null;
 const route = objective && objectiveCosts(s, u, objective);
 const before = route?.get(key(u)) ?? Infinity;
 const attacks: TargetAction[] = ['attack', ...tacticsFor(u).filter(tactic => tactic !== 'inspire')];
 for(const {pos} of moves.values()){
  const moving=pos.x!==u.x||pos.y!==u.y;
  const ground = s.tiles[pos.y][pos.x];
  const leavingWall = holding && moving && !isFortified(ground);
  if (leavingWall && distance(pos, fort) > 4) continue;
  const after = route?.get(key(pos));
  const progress = after !== undefined && Number.isFinite(before) ? Math.max(0, before - after) : 0;
  if (progress > 0 && after !== undefined && moving) {
   const score = progress * (u.classId === 'cavalry' ? 18 : 9) + (after <= 2 ? 30 : 0);
   if (!best || score > best.score) best = { score, command: { type:'move', id:u.id, to:pos } };
  }
  const candidate=moving?apply(s,{type:'move',id:u.id,to:pos}):s;
  const actor=candidate.units.find(t=>t.id===u.id)!;
  for(const target of enemies){
   for(const type of attacks){
    if (leavingWall && !(type === 'rockfall' && ground === 'mountain' ||
      type === 'ambush' && ground === 'forest' || type === 'flood' && nearWater(s,pos))) continue;
    if(!canTarget(candidate,actor,target,type))continue;
    const amount=type==='attack'?preview(candidate,actor,target).min:tacticEffect(candidate,actor,target,type).damage;
    const score=amount+(amount>=target.troops?150:0)-(type==='attack'?0:6+3*tacticCost(actor,type))+
     (type==='flood'&&!target.disrupted?5:0) + progress*4 - (leavingWall ? 15 : 0);
    if(!best||score>best.score)best={score,command:moving?{type:'move',id:u.id,to:pos}:{type,id:u.id,target:target.id}};
   }
  }
 }
 if(best)return best.command;
 if(holding) {
  if (!isFortified(s.tiles[u.y][u.x])) {
   const retreat = [...moves.values()].find(({pos}) => isFortified(s.tiles[pos.y][pos.x]));
   if (retreat) return {type:'move',id:u.id,to:retreat.pos};
  }
  return {type:'wait',id:u.id};
 }
 if(!u.moved){
  let target={x:u.x,y:u.y},bestDistance=Infinity;
  for(const {pos} of moves.values()){
   const d=route?(route.get(key(pos))??Infinity):Math.min(...enemies.map(t=>distance(pos,t)));
   const score=d+(s.tiles[pos.y][pos.x]==='fort'?-1:0);
   if(score<bestDistance){target=pos;bestDistance=score;}
  }
  if(target.x!==u.x||target.y!==u.y)return {type:'move',id:u.id,to:target};
 }
 return {type:'wait',id:u.id};
}
export function nextAI(s:State):Command {const u=s.units.find(u=>u.side===s.side&&alive(u)&&!u.acted);return u?choose(s,u):{type:'end'};}
