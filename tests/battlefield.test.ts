import test from 'node:test';
import assert from 'node:assert/strict';
import { battlefieldInfo, battlefieldTiles } from '../src/battlefield';
import { choose } from '../src/ai';
import { cityIds } from '../src/campaign';
import { adjacent, apply, canTarget, cost, createGame, key, inActionRange, movementAllowance, parseSave, preview, tacticEffect, tacticsFor, type Pos } from '../src/engine';

test('battlefields match local geography and every city has a cavalry route to the objective', () => {
  assert.equal(battlefieldInfo('bowang').label, '林坡伏道');
  assert.ok(battlefieldTiles('bowang').flat().filter(tile => tile === 'forest').length >= 10);
  assert.ok(battlefieldTiles('chibi').flat().includes('bridge'));
  assert.ok(battlefieldTiles('jiange').flat().includes('mountain'));
  assert.ok(!battlefieldTiles('chengdu').flat().includes('river'));
  for (const city of cityIds) {
    const state = { ...createGame(), tiles: battlefieldTiles(city) };
    const cavalry = state.units[2];
    const objective = { x: 10, y: 3 };
    const queue: Pos[] = [{ x: 2, y: 5 }];
    const reached = new Set(queue.map(key));
    for (const current of queue) for (const next of adjacent(current)) {
      if (!reached.has(key(next)) && Number.isFinite(cost(state, cavalry, next))) {
        reached.add(key(next));
        queue.push(next);
      }
    }
    assert.ok(reached.has(key(objective)), `${city} has a passable route`);
    assert.deepEqual(battlefieldTiles(city), state.tiles);
  }
});

test('tactic preview and damage reflect the target terrain and the caster position', () => {
  const state = createGame();
  const actor = state.units[0], target = state.units[3];
  Object.assign(actor, { name: '曹操', x: 1, y: 2 });
  Object.assign(target, { x: 3, y: 2 });
  state.tiles[2][3] = 'plain';
  const baseline = tacticEffect(state, actor, target, 'fire').damage;
  state.tiles[2][3] = 'forest';
  const forecast = tacticEffect(state, actor, target, 'fire').damage;
  assert.ok(forecast > baseline);
  assert.equal(apply(state, { type:'fire', id:actor.id, target:target.id }).units[3].troops, target.troops - forecast);
  state.tiles[2][3] = 'bridge';
  assert.ok(tacticEffect(state, actor, target, 'fire').damage < baseline);

  target.x = 4;
  const weak = tacticEffect(state, actor, target, 'ambush').damage;
  assert.equal(canTarget(state, actor, target, 'ambush'), false);
  state.tiles[2][1] = 'forest';
  assert.equal(canTarget(state, actor, target, 'ambush'), true);
  assert.ok(tacticEffect(state, actor, target, 'ambush').damage > weak);

  target.x = 5;
  actor.name = '张飞';
  const low = tacticEffect(state, actor, target, 'rockfall').damage;
  assert.equal(canTarget(state, actor, target, 'rockfall'), false);
  state.tiles[2][1] = 'mountain';
  assert.equal(canTarget(state, actor, target, 'rockfall'), true);
  assert.ok(tacticEffect(state, actor, target, 'rockfall').damage > low);
});

test('water attack only hits wet approaches and slows the enemy during its next phase', () => {
  const state = createGame();
  const actor = state.units[0], target = state.units[3];
  Object.assign(target, { x: 3, y: 2 });
  state.tiles[2][3] = 'plain';
  assert.equal(canTarget(state, actor, target, 'flood'), false);
  state.tiles[2][4] = 'river';
  assert.equal(canTarget(state, actor, target, 'flood'), true);
  const flooded = apply(state, { type: 'flood', id: actor.id, target: target.id });
  const resumed = parseSave(JSON.stringify(flooded));
  assert.equal(flooded.units[0].points, 1);
  assert.equal(flooded.units[0].troops, actor.troops);
  const red = apply(resumed, { type: 'end' });
  assert.equal(movementAllowance(red.units[3]), movementAllowance(target) - 1);
  assert.equal(movementAllowance(apply(red, { type: 'end' }).units[3]), movementAllowance(target));
});

test('only each officer’s own tactics can be used or contribute a displayed range', () => {
  const state = createGame();
  const guan = state.units[0], zhao = state.units[2];
  assert.deepEqual(tacticsFor(guan), ['flood', 'inspire', 'ambush']);
  assert.deepEqual(tacticsFor(zhao), ['ambush']);
  assert.equal(inActionRange(state, guan, { x: 3, y: 2 }, 'fire'), false);
  assert.equal(inActionRange(state, guan, { x: 4, y: 2 }, 'ambush'), false);
  state.tiles[guan.y][guan.x] = 'forest';
  assert.equal(inActionRange(state, guan, { x: 3, y: 2 }, 'ambush'), true);
  assert.equal(inActionRange(state, guan, { x: 5, y: 2 }, 'ambush'), false);
});

test('defenders hold behind city walls unless a nearby terrain tactic is immediately useful', () => {
  const state = createGame();
  state.side = 'red';
  state.tiles = state.tiles.map(row => row.map(() => 'plain'));
  state.tiles[3][10] = 'fort';
  state.tiles[3][9] = 'rampart';
  const attacker = { ...state.units[0], x: 5, y: 3 };
  const defender = { ...state.units[3], x: 9, y: 3 };
  state.units = [attacker, defender];
  assert.deepEqual(choose(state, defender), { type: 'wait', id: defender.id });
  state.tiles[3][8] = 'mountain';
  const next = choose(state, defender);
  assert.deepEqual(next, { type: 'move', id: defender.id, to: { x: 8, y: 3 } });
  const moved = apply(state, next);
  assert.deepEqual(choose(moved, moved.units[1]), { type: 'rockfall', id: defender.id, target: attacker.id });
  const protectedDamage = preview(state, attacker, defender).min;
  state.tiles[3][9] = 'plain';
  assert.ok(protectedDamage < preview(state, attacker, defender).min);
});
