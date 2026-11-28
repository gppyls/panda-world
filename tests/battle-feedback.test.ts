import test from 'node:test';
import assert from 'node:assert/strict';
import { attackForecast, damageMarkers } from '../src/battle-feedback';
import { apply, createGame, movementRoute } from '../src/engine';

test('movement preview reproduces a legal route through a bridge, avoiding blocked and occupied tiles', () => {
  const state = createGame();
  const rider = state.units[2];
  Object.assign(rider, { x: 5, y: 5 });
  state.tiles[4][5] = 'mountain';
  state.units[0].x = 6;
  state.units[0].y = 4;
  const target = { x: 7, y: 5 };
  assert.deepEqual(movementRoute(state, rider, target), []);
  state.units[0].x = 1;
  const bridge = { x: 7, y: 4 };
  state.tiles[4][5] = 'plain';
  const route = movementRoute(state, rider, bridge);
  assert.deepEqual(route, [{ x: 5, y: 5 }, { x: 5, y: 4 }, { x: 6, y: 4 }, bridge]);
  const moved = apply(state, { type: 'move', id: rider.id, to: bridge });
  assert.equal(moved.units[2].x, bridge.x);
  assert.equal(moved.units[2].y, bridge.y);
});

test('attack preview distinguishes a possible counter from a finishing blow and reports actual losses', () => {
  const state = createGame();
  const attacker = state.units[0];
  const target = state.units[3];
  Object.assign(attacker, { x: 3, y: 3 });
  Object.assign(target, { x: 4, y: 3 });
  assert.match(attackForecast(state, attacker, target).reaction, /将反击/);
  const next = apply(state, { type: 'attack', id: attacker.id, target: target.id });
  const markers = damageMarkers(state, next, attacker.id);
  assert.equal(markers.length, 2);
  assert.equal(markers.find(marker => marker.counter)?.amount, attacker.troops - next.units[0].troops);
  target.troops = 1;
  assert.deepEqual(attackForecast(state, attacker, target), { damage: '1', reaction: '预计击溃目标' });
});

test('a defending cavalry unit can counter an archer across a diagonal', () => {
  const state = createGame();
  const archer = Object.assign(state.units[1], { x: 3, y: 3 });
  const cavalry = Object.assign(state.units[5], { x: 4, y: 4 });
  assert.match(attackForecast(state, archer, cavalry).reaction, /将反击/);
  const next = apply(state, { type: 'attack', id: archer.id, target: cavalry.id });
  assert.equal(next.units[5].counterUsed, true);
  assert.ok(next.units[1].troops < archer.troops);
});
