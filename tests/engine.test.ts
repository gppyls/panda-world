import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,apply,attackRange,cost,inActionRange,reachable,canTarget,parseSave,key,movementAllowance,preview,strategyCapacity,tacticEffect,type State} from '../src/engine';
import {choose,nextAI} from '../src/ai';
import {generalTemplate} from '../src/scenarios';
import {officerStats} from '../src/campaign-officers';
function plain(){const s=createGame();s.tiles=s.tiles.map(row=>row.map(()=>'plain'));return s;}
test('weighted terrain, river, occupancy and cavalry restrictions', () => {
  const state = plain();
  const infantry = Object.assign(state.units[0], { classId: 'infantry' as const, x: 0, y: 0 });
  state.tiles[0][1] = 'forest';
  state.tiles[1][0] = 'river';
  Object.assign(state.units[1], { x: 2, y: 0 });
  const moves = reachable(state, infantry);
  assert.equal(moves.get('1,0')?.cost, .5);
  assert.ok(!moves.has('2,0'));
  assert.ok(!moves.has('0,1'));
  assert.equal(moves.get('1,1')?.cost, 1.5);
  const cavalry = Object.assign(state.units[2], { x: 3, y: 3 });
  state.tiles[3][4] = 'mountain';
  assert.ok(!reachable(state, cavalry).has('4,3'));
});
test('illegal commands are atomic; move cannot be repeated',()=>{const s=plain(),original=JSON.stringify(s);assert.throws(()=>apply(s,{type:'move',id:'b1',to:{x:11,y:7}}));assert.equal(JSON.stringify(s),original);const n=apply(s,{type:'move',id:'b1',to:{x:2,y:2}});assert.equal(n.units[0].moved,true);assert.throws(()=>apply(n,{type:'move',id:'b1',to:{x:3,y:2}}));assert.equal(s.units[0].moved,false);});
test('archer has minimum range and ranged attacks avoid melee counter',()=>{const s=plain(),u=s.units[1],t=s.units[3];u.x=3;u.y=3;t.x=4;t.y=3;assert.equal(canTarget(s,u,t,'attack'),false);t.x=5;assert.equal(canTarget(s,u,t,'attack'),true);const n=apply(s,{type:'attack',id:u.id,target:t.id});assert.equal(n.units[1].troops,u.troops);assert.ok(n.units[3].troops<t.troops);});
test('one counter per defending phase and seeded combat is repeatable',()=>{const s=plain();s.units[0].x=3;s.units[0].y=3;s.units[2].x=4;s.units[2].y=4;s.units[3].x=4;s.units[3].y=3;const a=apply(s,{type:'attack',id:'b1',target:'r1'});assert.ok(a.units[0].troops<s.units[0].troops);assert.equal(a.units[3].counterUsed,true);assert.deepEqual(a,apply(parseSave(JSON.stringify(s)),{type:'attack',id:'b1',target:'r1'}));const b=apply(a,{type:'attack',id:'b3',target:'r1'});assert.equal(b.units[2].troops,a.units[2].troops);assert.throws(()=>apply(a,{type:'attack',id:'b1',target:'r1'}));});
test('fire consumes points, does not counter and cannot target allies',()=>{const s=plain();s.units[0].name='曹操';s.units[3].x=3;s.units[3].y=2;const n=apply(s,{type:'fire',id:'b1',target:'r1'});assert.equal(n.units[0].points,1);assert.equal(n.units[0].troops,240);assert.ok(n.units[3].troops<240);assert.throws(()=>apply(s,{type:'fire',id:'b1',target:'b1'}));});
test('inspire cannot stack and is consumed by next normal attack',()=>{const s=plain();s.units[3].x=2;s.units[3].y=2;let n=apply(s,{type:'inspire',id:'b1',target:'b1'});assert.equal(n.units[0].inspired,true);n=apply(apply(n,{type:'end'}),{type:'end'});assert.equal(canTarget(n,n.units[0],n.units[0],'inspire'),false);n=apply(n,{type:'attack',id:'b1',target:'r1'});assert.equal(n.units[0].inspired,false);});
test('capture checked on blue end, twenty rounds favors defender',()=>{const s=createGame();s.units[0].x=10;s.units[0].y=3;assert.equal(apply(s,{type:'end'}).winner,'blue');const n=createGame();n.round=20;n.side='red';assert.equal(apply(n,{type:'end'}).winner,'red');});
test('elimination victory and zero soldiers never become negative',()=>{const s=plain();s.units[0].x=3;s.units[0].y=3;s.units[3].x=4;s.units[3].y=3;s.units[3].troops=1;s.units[4].troops=0;s.units[5].troops=0;const n=apply(s,{type:'attack',id:'b1',target:'r1'});assert.equal(n.winner,'blue');assert.equal(n.units[3].troops,0);assert.equal(n.units[0].troops,240);});
test('save validation rejects malformed state and overlapping units',()=>{assert.deepEqual(parseSave(JSON.stringify(createGame())),createGame());assert.throws(()=>parseSave('{}'));const s=createGame();s.units[1].x=s.units[0].x;s.units[1].y=s.units[0].y;assert.throws(()=>parseSave(JSON.stringify(s)));s.units[0].troops=-1;assert.throws(()=>parseSave(JSON.stringify(s)));});
test('AI completes an entire deterministic match without illegal actions',()=>{let s:State=createGame();let steps=0;while(!s.winner&&steps<1500){const cmd=nextAI(s);s=apply(s,cmd);parseSave(JSON.stringify(s));steps++;}assert.ok(s.winner);assert.ok(steps<1500);for(const u of s.units)assert.ok(u.troops>=0);assert.equal(new Set(s.units.filter(u=>u.troops>0).map(key)).size,s.units.filter(u=>u.troops>0).length);});

test('tactics can be reused across rounds and each side recovers points on its own turn', () => {
  const state = plain();
  Object.assign(state.units[0], { name: '曹操', x: 2, y: 2 });
  Object.assign(state.units[3], { x: 3, y: 2, points: 0 });
  const fire = { type: 'fire', id: 'b1', target: 'r1' } as const;
  const first = apply(state, fire);
  assert.equal(first.units[0].points, 1);
  assert.throws(() => apply(first, fire));
  const redPhase = apply(first, { type: 'end' });
  assert.equal(redPhase.units[0].points, 1);
  assert.equal(redPhase.units[3].points, 1);
  const second = apply(redPhase, { type: 'end' });
  assert.equal(second.units[0].points, 2);
  assert.equal(apply(second, fire).units[0].points, 0);
  Object.assign(state.units[0], { intellect: 99, points: 2 });
  const scholar = apply(apply(state, { type: 'end' }), { type: 'end' });
  assert.equal(scholar.units[0].points, 4);
  assert.equal(strategyCapacity(scholar.units[0].intellect), 5);
  assert.deepEqual(parseSave(JSON.stringify(scholar)), scholar);
});

test('martial officers hit advisers hard and advisers do their strongest damage with tactics', () => {
  const state = plain();
  const martial = state.units[0];
  const adviser = { ...generalTemplate('general:诸葛亮')!, x: 2, y: 2, side: 'red' as const };
  assert.ok(preview(state, martial, adviser).min >= 100);
  assert.ok(preview(state, martial, adviser).min > preview(state, martial, state.units[3]).min);
  assert.ok(tacticEffect(state, adviser, martial, 'fire').damage > preview(state, adviser, martial).max * 2);
  const exposed = preview(state, martial, adviser).max;
  state.tiles[adviser.y][adviser.x] = 'rampart';
  assert.ok(preview(state, martial, adviser).max < exposed * .7);
});

test('elite force and intellect separate specialists from ordinary officers', () => {
  const state = plain();
  const [attacker, , , defender] = state.units;
  const target = { ...defender, intellect: 75 };
  const martial = { ...attacker, force: 80, skill: undefined };
  const strategist = { ...attacker, intellect: 82, skill: undefined };
  assert.ok(preview(state, { ...martial, force: 98 }, target).min > preview(state, martial, target).max * 1.5);
  for (const tactic of ['fire', 'ambush', 'rockfall', 'flood'] as const) {
    const elite = { ...strategist, intellect: 98 };
    const damage = tacticEffect(state, elite, target, tactic).damage;
    assert.ok(damage > tacticEffect(state, strategist, target, tactic).damage * 1.45, tactic);
    assert.ok(tacticEffect(state, elite, { ...target, intellect: 98 }, tactic).damage < damage * .85, tactic);
  }
});

test('water units cross rivers and have distinct range while cavalry moves farther on land', () => {
  const state = plain();
  const [front, archer, cavalry] = state.units;
  const infantry = { ...front, classId: 'infantry' as const };
  const naval = { ...generalTemplate('general:甘宁')!, x: infantry.x, y: infantry.y };
  state.units.splice(0, 1, naval);
  const river = { x: 2, y: 2 };
  state.tiles[river.y][river.x] = 'river';
  assert.equal(naval.classId, 'naval');
  assert.equal(generalTemplate('general:周瑜')!.classId, 'naval');
  assert.ok(!reachable(state, infantry).has(key(river)));
  assert.equal(reachable(state, naval).get(key(river))?.cost, .5);
  assert.deepEqual(attackRange(archer), [2, 3]);
  assert.deepEqual(attackRange(naval), [1, 2]);
  assert.equal(movementAllowance(cavalry), 5);
  assert.equal(movementAllowance(infantry), 3);
  const moved = apply(state, { type: 'move', id: naval.id, to: river });
  const opponent = moved.units[3];
  assert.ok(preview(moved, moved.units[0], opponent).min > preview(state, naval, opponent).min);
  assert.deepEqual(parseSave(JSON.stringify(moved)), moved);
});

test('infantry can move six forest tiles and water units can sail six river tiles on a three-point allowance', () => {
  const state = plain();
  const infantry = Object.assign(state.units[0], { classId: 'infantry' as const, x: 0, y: 0 });
  const archer = { ...infantry, classId: 'archer' as const };
  const cavalry = { ...infantry, classId: 'cavalry' as const };
  const naval = { ...infantry, classId: 'naval' as const };
  const sixTiles = { x: 6, y: 0 };
  state.tiles[0].fill('forest', 1);
  assert.equal(reachable(state, infantry).get(key(sixTiles))?.cost, 3);
  assert.ok(!reachable(state, infantry).has('7,0'));
  assert.equal(cost(state, archer, sixTiles), 2);
  assert.equal(cost(state, cavalry, sixTiles), 3);
  state.tiles[0].fill('river', 1);
  assert.equal(reachable(state, naval).get(key(sixTiles))?.cost, 3);
  assert.ok(!reachable(state, infantry).has('1,0'));
  state.tiles[0][1] = 'bridge';
  assert.equal(cost(state, infantry, { x: 1, y: 0 }), 2);
  assert.equal(cost(state, naval, { x: 1, y: 0 }), .5);
});

test('cavalry attacks one target in any of eight surrounding cells while infantry needs an orthogonal target', () => {
  const state = plain();
  const cavalry = Object.assign(state.units[2], { x: 4, y: 4, moved: true });
  const infantry = { ...cavalry, classId: 'infantry' as const };
  const expectedCavalry = ['3,3', '4,3', '5,3', '3,4', '5,4', '3,5', '4,5', '5,5'];
  const expectedInfantry = ['4,3', '3,4', '5,4', '4,5'];
  const results = (unit: typeof cavalry) => state.tiles.flatMap((row, y) =>
    row.flatMap((_, x) => inActionRange(state, unit, { x, y }, 'attack') ? [key({ x, y })] : []));
  assert.deepEqual(results(cavalry), expectedCavalry);
  assert.deepEqual(results(infantry), expectedInfantry);
  const target = Object.assign(state.units[3], { x: 5, y: 5 });
  const neighboringEnemy = Object.assign(state.units[4], { x: 3, y: 3 });
  const attack = choose(state, cavalry);
  assert.equal(attack.type, 'attack');
  assert.ok(attack.type === 'attack' && [target.id, neighboringEnemy.id].includes(attack.target));
  const after = apply(state, { type: 'attack', id: cavalry.id, target: target.id });
  assert.ok(after.units[3].troops < target.troops);
  assert.equal(after.units[4].troops, neighboringEnemy.troops);
  assert.equal(after.units[2].troops, cavalry.troops);
  assert.equal(canTarget(state, cavalry, target, 'ambush'), true);
});

test('the shared damage increase gives ordinary attacks a five-to-six hit finish in covered terrain', () => {
  const archer = generalTemplate('general:李典')!;
  const guard = generalTemplate('general:曹洪')!;
  const archerTroops = officerStats(archer.id).capacity;
  const guardTroops = officerStats(guard.id).capacity;
  Object.assign(archer, { x: 3, y: 3, troops: archerTroops, maxTroops: archerTroops });
  Object.assign(guard, { x: 5, y: 3, troops: guardTroops, maxTroops: guardTroops, side: 'red' });
  const base = plain();
  assert.deepEqual(preview(base, archer, guard), { min: 77, max: 85 });
  assert.equal(tacticEffect(base, archer, guard, 'fire').damage, 99);
  for (const [terrain, expected] of [['plain', 4], ['forest', 5], ['rampart', 6]] as const) {
    let state = plain();
    state.tiles[guard.y][guard.x] = terrain;
    state.units = [archer, guard];
    let hits = 0;
    while (!state.winner && hits < 7) {
      state = apply(state, { type: 'attack', id: archer.id, target: guard.id });
      hits++;
      if (!state.winner) state = apply(apply(state, { type: 'end' }), { type: 'end' });
    }
    assert.equal(state.winner, 'blue');
    assert.equal(hits, expected, terrain);
  }
});
