import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAI } from '../src/ai';
import { beginEnemyTurn, finishEnemyTurn } from '../src/campaign-enemy';
import { campaignEconomyOrder, settleMonth } from '../src/campaign-economy';
import { campaignCommand, campaignOutcome, cityGarrison, citySoldiers, defensePlan, deployDefense, launchExpedition, newCampaign, newWorld, parseCampaign, retreatExpedition, type Campaign } from '../src/campaign-play';

test('rivals expand into vacant cities and fight other computer factions', () => {
  const start = newWorld('dong', '刘备');
  const next = beginEnemyTurn(start);
  const changed = Object.entries(start.cities).filter(([id, city]) =>
    next.cities[id as keyof Campaign['cities']]?.faction !== city.faction);
  assert.ok(changed.filter(([, city]) => city.side === 'neutral').length >= 5);
  assert.ok(changed.some(([, city]) => city.side === 'red'));
  assert.deepEqual(parseCampaign(JSON.stringify(next)), next);
});

test('enemy sends reinforcements, replenishes losses, and keeps a reserve', () => {
  const start = newCampaign();
  const enemy = beginEnemyTurn(start);
  assert.equal(enemy.active, null);
  assert.equal(cityGarrison(enemy, 'bowang').length, 2);
  assert.equal(cityGarrison(enemy, 'wancheng').length, 1);
  assert.ok(enemy.enemyLog.some(event => event.includes('协防')));
  const month2 = finishEnemyTurn(enemy).next;
  month2.cities.bowang!.soldiers = 180;
  const reinforced = beginEnemyTurn(month2);
  assert.ok(citySoldiers(reinforced, 'bowang') > 180);
  assert.equal(reinforced.cities.bowang!.gold, month2.cities.bowang!.gold);
  assert.ok(cityGarrison(reinforced, 'bowang').some(unit => reinforced.troops[unit.id].lastActionMonth === 2));
  assert.equal(reinforced.active, null);
});

function exposedCapital(guard: number) {
  const first = finishEnemyTurn(beginEnemyTurn(newCampaign())).next;
  first.cities.xinye!.soldiers = guard;
  return first;
}

test('enemy siege reloads before income, and a successful 20-round defense allows settlement once', () => {
  const start = exposedCapital(150);
  const attacked = beginEnemyTurn(start);
  assert.equal(attacked.active?.battle.attacker, 'red');
  assert.equal(attacked.active?.to, 'xinye');
  assert.equal(attacked.active?.battle.side, 'red');
  assert.equal(attacked.active?.defense, 'pending');
  assert.equal(attacked.month, start.month);
  assert.equal(attacked.cities.xinye!.gold, start.cities.xinye!.gold);
  assert.equal(attacked.cities.bowang!.food, start.cities.bowang!.food - attacked.active!.food);
  assert.equal(finishEnemyTurn(attacked).rows, null);
  assert.throws(() => beginEnemyTurn(attacked), /无法/);
  const resumed = parseCampaign(JSON.stringify(attacked));
  assert.deepEqual(resumed, attacked);
  assert.throws(() => campaignCommand(resumed, { type: 'end' }), /请先确认守城配兵/);
  assert.throws(() => deployDefense(resumed, [{ id: 'b1', troops: 151 }]), /超过本城驻军/);
  assert.throws(() => deployDefense(resumed, [{ id: 'r1', troops: 150 }]), /本城守将/);
  const allocated = deployDefense(resumed, [{ id: 'b1', troops: 120 }, { id: 'b3', troops: 25 }]);
  assert.equal(allocated.active?.defense, 'deployed');
  assert.deepEqual(parseCampaign(JSON.stringify(allocated)), allocated);
  assert.equal(citySoldiers(allocated, 'xinye'), 150);
  const field = allocated.active!.battle;
  field.units.find(unit => unit.id === 'b1')!.troops = 90;
  Object.assign(field, { round: 20, side: 'blue' });
  const held = campaignCommand(allocated, { type: 'end' });
  assert.equal(citySoldiers(held, 'xinye'), 120);
  assert.equal(held.cities.xinye!.side, 'blue');
  assert.equal(held.report?.outcome, 'victory');
  assert.equal(held.report?.attacker, 'red');
  const result = finishEnemyTurn(held).next;
  assert.equal(result.month, start.month + 1);
  assert.equal(result.cities.xinye!.gold, start.cities.xinye!.gold + 240);
  assert.deepEqual(parseCampaign(JSON.stringify(result)), result);
});

test('enemy captures an empty city immediately and ends the campaign if it was the last one', () => {
  const start = exposedCapital(0);
  const overrun = beginEnemyTurn(start);
  assert.equal(overrun.active, null);
  assert.equal(campaignOutcome(overrun), 'defeat');
  assert.equal(overrun.cities.xinye!.side, 'red');
  assert.equal(overrun.report?.outcome, 'defeat');
  assert.equal(overrun.report?.attacker, 'red');
  assert.equal(finishEnemyTurn(overrun).next.month, start.month);
  assert.throws(() => beginEnemyTurn(overrun), /无法/);
  assert.deepEqual(parseCampaign(JSON.stringify(overrun)), overrun);
});

test('enemy can seize the tactical objective, and abandoning a defense yields the same city ownership', () => {
  const pending = beginEnemyTurn(exposedCapital(150));
  const attacked = deployDefense(pending, defensePlan(pending, 'xinye').suggested);
  const field = attacked.active!.battle;
  const attacking = field.units.find(unit => unit.side === 'red')!;
  Object.assign(attacking, { x: 10, y: 3 });
  assert.equal(nextAI(field).type, 'wait');
  const captured = campaignCommand(attacked, { type: 'end' });
  const abandoned = retreatExpedition(attacked);
  for (const result of [captured, abandoned]) {
    assert.equal(campaignOutcome(result), 'defeat');
    assert.equal(result.cities.xinye!.side, 'red');
    assert.equal(result.troops.b1.city, null);
    assert.equal(citySoldiers(result, 'xinye'), attacking.troops + 150);
    assert.deepEqual(parseCampaign(JSON.stringify(result)), result);
  }
});

function playBattle(expedition: Campaign, blueOrder = ['b1', 'b2', 'b3']) {
  let current = expedition.active?.defense === 'pending'
    ? deployDefense(expedition, defensePlan(expedition, expedition.active.to).suggested) : expedition;
  for (let step = 0; current.active && step < 400; step++) {
    const battle = current.active.battle;
    const units = battle.side === 'blue' ? [...battle.units].sort((a, b) =>
      blueOrder.indexOf(a.id) - blueOrder.indexOf(b.id)) : battle.units;
    current = campaignCommand(current, nextAI({ ...battle, units, attacker: battle.attacker ?? 'blue' }));
  }
  assert.equal(current.active, null);
  return current;
}

test('both opening paths can capture Bowang and win a prepared siege using legal moves', () => {
  const starting = newCampaign();
  const initial = launchExpedition(starting, 'xinye', 'bowang', ['b1', 'b2', 'b3']);
  const retreated = retreatExpedition(initial);
  assert.equal(retreated.cities.xinye!.side, 'blue');
  for (const campaign of [starting, finishEnemyTurn(beginEnemyTurn(retreated)).next]) {
    const bowang = playBattle(launchExpedition(campaign, 'xinye', 'bowang', ['b1', 'b2', 'b3']),
      campaign.month === 1 ? ['b1', 'b2', 'b3'] : ['b2', 'b3', 'b1']);
    assert.equal(bowang.report?.outcome, 'victory');
    let next = finishEnemyTurn(playBattle(beginEnemyTurn(bowang))).next;
    const attackers = ['b1', 'b2', 'b3'].filter(id => next.troops[id].city === 'bowang' && next.troops[id].troops > 0);
    for (const general of attackers) next = campaignEconomyOrder(next, { kind: 'recruit', city: 'bowang', general }).next;
    next = settleMonth(next).next;
    const win = playBattle(launchExpedition(next, 'bowang', 'wancheng', attackers), ['b2', 'b1', 'b3']);
    assert.equal(campaignOutcome(win), 'victory');
    assert.deepEqual(parseCampaign(JSON.stringify(win)), win);
    assert.throws(() => beginEnemyTurn(win), /无法/);
  }
});
