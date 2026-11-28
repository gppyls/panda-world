import test from 'node:test';
import assert from 'node:assert/strict';
import { settleMonth } from '../src/campaign-economy';
import { campaignCommand, cityGarrison, citySoldiers, expeditionQuote, expeditionTargets, launchExpedition, newCampaign, parseCampaign, retreatExpedition } from '../src/campaign-play';

test('launch validates route and troops, charges food once, and resumes the same battle', () => {
  const start = newCampaign();
  assert.throws(() => launchExpedition(start, 'xinye', 'wancheng', ['b1']), /相邻/);
  assert.throws(() => launchExpedition(start, 'xinye', 'bowang', []), /至少/);
  assert.throws(() => launchExpedition(start, 'xinye', 'bowang', ['b1', 'r1']), /选择/);
  const detachment = [{ id: 'b1', troops: 200 }, { id: 'b3', troops: 150 }];
  const quote = expeditionQuote(start, 'xinye', 'bowang', detachment);
  assert.deepEqual(quote.staying.map(unit => unit.id), ['b2']);
  assert.equal(quote.food, 44);
  assert.equal(quote.gold, 22);
  assert.throws(() => launchExpedition(start, 'xinye', 'bowang', [{ id: 'b1', troops: 1000 }]), /超过/);
  const launched = launchExpedition(start, 'xinye', 'bowang', detachment);
  assert.equal(start.cities.xinye?.food, 960);
  assert.equal(launched.cities.xinye?.food, 916);
  assert.equal(launched.cities.xinye?.gold, 578);
  assert.equal(citySoldiers(launched, 'xinye'), 370);
  assert.deepEqual(launched.active?.battle.units.map(unit => unit.id), ['b1', 'b3', 'r1']);
  assert.throws(() => launchExpedition(launched, 'xinye', 'bowang', ['b1']), /当前战斗/);
  const moved = campaignCommand(launched, { type: 'move', id: 'b1', to: { x: 2, y: 2 } });
  const restored = parseCampaign(JSON.stringify(moved));
  assert.deepEqual(restored, moved);
  assert.equal(restored.cities.xinye?.food, 916);
});

test('capture writes back casualties, moves the garrison and opens the second expedition', () => {
  const opening = newCampaign();
  opening.cities.bowang!.soldiers = 500;
  const start = launchExpedition(opening, 'xinye', 'bowang', [{ id: 'b1', troops: 240 }]);
  start.active!.battle.seed = 123;
  // Place the surviving unit on the objective to test terminal settlement.
  const [attacker, defender] = start.active!.battle.units;
  Object.assign(attacker, { x: 10, y: 3, troops: 160 });
  assert.ok(defender.troops < citySoldiers(opening, 'bowang'));
  defender.troops -= 60;
  const won = campaignCommand(start, { type: 'end' });
  assert.equal(won.cities.bowang?.side, 'blue');
  assert.equal(won.active, null);
  assert.deepEqual(won.troops.b1, { city: 'bowang', troops: 160, lastActionMonth: 1 });
  assert.deepEqual(won.troops.r1, { city: 'wancheng', troops: 0, lastActionMonth: 0 });
  assert.deepEqual(won.report?.losses[0], { id: 'b1', before: 240, after: 160 });
  assert.deepEqual(won.report?.occupation, { arriving: 160, local: 440, stationed: 600 });
  assert.equal(citySoldiers(won, 'bowang'), 600);
  assert.equal(citySoldiers(won, 'wancheng'), citySoldiers(opening, 'wancheng'));
  assert.deepEqual(cityGarrison(won, 'xinye').map(unit => unit.id), ['b2', 'b3']);
  assert.deepEqual(expeditionTargets(won, 'bowang'), ['wancheng']);
  assert.throws(() => campaignCommand(won, { type: 'end' }), /没有战斗/);
  const restored = parseCampaign(JSON.stringify(won));
  assert.throws(() => launchExpedition(restored, 'bowang', 'wancheng', ['b1']), /已行动/);
  const settled = settleMonth(restored).next;
  const next = launchExpedition(settled, 'bowang', 'wancheng', ['b1']);
  assert.equal(next.active?.battle.units.length, 4);
  assert.equal(next.active?.battle.units[0].troops, cityGarrison(settled, 'bowang')[0].maxTroops);
  assert.equal(citySoldiers(won, 'xinye'), 480);
  assert.equal(next.cities.bowang?.food, settled.cities.bowang!.food - next.active!.food);
  Object.assign(next.active!.battle.units[0], { x: 10, y: 3 });
  const completed = campaignCommand(next, { type: 'end' });
  assert.equal(completed.cities.wancheng?.side, 'blue');
  assert.equal(completed.troops.r1.city, null);
  assert.equal(completed.troops.r1.troops, 0);
  assert.ok(completed.troops.r1.prisoner || completed.troops.r1.dead);
  assert.deepEqual(parseCampaign(JSON.stringify(completed)), completed);
});

test('a takeover keeps local reserves up to the garrison limit even without a defending formation', () => {
  const start = newCampaign();
  start.troops.r1.city = 'wancheng';
  start.cities.bowang!.soldiers = 4000;
  const occupied = launchExpedition(start, 'xinye', 'bowang', [{ id: 'b1', troops: 240 }]);
  assert.equal(occupied.active, null);
  assert.deepEqual(occupied.report?.occupation, { arriving: 240, local: 4000, stationed: 4000 });
  assert.equal(citySoldiers(occupied, 'bowang'), 4000);
  assert.equal(citySoldiers(occupied, 'wancheng'), citySoldiers(start, 'wancheng'));
});

test('retreat and turn-limit defeat retain enemy ownership and actual losses', () => {
  const start = launchExpedition(newCampaign(), 'xinye', 'bowang', [{ id: 'b3', troops: 240 }]);
  start.active!.battle.units[0].troops = 100;
  for (const outcome of ['retreat', 'defeat'] as const) {
    start.active!.battle.round = 20;
    start.active!.battle.side = 'red';
    const settled = outcome === 'retreat' ? retreatExpedition(start) : campaignCommand(start, { type: 'end' });
    assert.equal(settled.report?.outcome, outcome);
    assert.equal(settled.cities.bowang?.side, 'red');
    assert.equal(settled.cities.xinye?.food, 930);
    assert.equal(citySoldiers(settled, 'xinye'), 580);
    assert.equal(settled.report?.losses[0].after, 100);
    assert.deepEqual(parseCampaign(JSON.stringify(settled)), settled);
  }
});

test('an empty enemy site settles immediately without creating a dead battle', () => {
  const start = newCampaign();
  start.cities.bowang!.soldiers = 0;
  const captured = launchExpedition(start, 'xinye', 'bowang', ['b1']);
  assert.equal(captured.active, null);
  assert.equal(captured.report?.outcome, 'victory');
  assert.equal(captured.cities.bowang?.side, 'blue');
  assert.equal(captured.troops.r1.city ?? captured.troops.r1.prisoner?.city, captured.troops.r1.prisoner ? 'bowang' : 'wancheng');
});
