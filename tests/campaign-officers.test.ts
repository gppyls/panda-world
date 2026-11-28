import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceDay, campaignEconomyOrder, settleMonth } from '../src/campaign-economy';
import { armyName, factionAt, officerStats, prisonerIds, surrenderTerms } from '../src/campaign-officers';
import { campaignCommand, cityGarrison, cityRuler, citySoldiers, defensePlan, deployDefense, factionColor, launchExpedition, newCampaign, newWorld, parseCampaign, retreatExpedition } from '../src/campaign-play';

test('an ousted ruler can be imprisoned at the conquered city and gets a successor', () => {
  const attacking = launchExpedition(newCampaign(), 'xinye', 'bowang', [{ id: 'b1', troops: 200 }]);
  const results = Array.from({ length: 40 }, (_, i) => {
    const attempt = structuredClone(attacking);
    attempt.active!.battle.seed = i + 1;
    Object.assign(attempt.active!.battle.units[0], { x: 10, y: 3 });
    return campaignCommand(attempt, { type: 'end' });
  });
  const victory = results.find(result => result.troops.r1.prisoner);
  assert.ok(victory);
  assert.deepEqual(prisonerIds(victory, 'bowang'), ['r1']);
  assert.ok(!cityGarrison(victory, 'bowang').some(unit => unit.id === 'r1'));
  assert.notEqual(victory.rulers!.red, 'r1');
  assert.deepEqual(victory.report?.succession, [{ previous: 'r1', next: victory.rulers!.red }]);
  assert.deepEqual(parseCampaign(JSON.stringify(victory)), victory);
});

test('the successor supplies the army name across surviving cities without changing their allegiance', () => {
  const start = newWorld('dong', '董卓');
  const siege = launchExpedition(start, 'henei', 'luoyang', ['general:王匡'], 'red');
  const attacking = deployDefense(siege, defensePlan(siege, 'luoyang').suggested);
  const battle = attacking.active!.battle;
  battle.seed = 1;
  Object.assign(battle.units[0], { x: 10, y: 3 });
  const result = campaignCommand(attacking, { type: 'end' });
  assert.equal(result.troops['general:董卓'].prisoner?.allegiance, '董卓');
  assert.equal(cityRuler(result, 'hulao'), 'general:华雄');
  assert.equal(result.world?.player, '董卓');
  for (const city of ['changan', 'hulao'] as const) {
    assert.equal(factionAt(result, city), '董卓');
    assert.equal(factionColor(result, city), factionColor(start, city));
    assert.equal(armyName(result, factionAt(result, city)), '华雄军');
  }
  assert.equal(armyName(result, factionAt(result, 'luoyang')), '王匡军');
  assert.ok(result.monthEvents?.some(event => event.text === '董卓军 → 华雄军 · 主公继任'));
  assert.ok(result.monthEvents?.some(event => event.text === '洛阳  董卓军 → 王匡军'));
  assert.equal(armyName(parseCampaign(JSON.stringify(result)), '董卓'), '华雄军');
});

test('defeated attackers are captured less often and the AI cannot execute without a matching event', () => {
  const attacking = launchExpedition(newCampaign(), 'xinye', 'bowang', [{ id: 'b1', troops: 200 }]);
  let prisoner = 0, deaths = 0, defendingPrisoners = 0;
  for (let seed = 1; seed <= 250; seed++) {
    const attempt = structuredClone(attacking);
    attempt.active!.battle.seed = seed;
    const loss = retreatExpedition(attempt);
    if (loss.troops.b1.prisoner) {
      prisoner++;
      assert.equal(loss.troops.b1.prisoner.city, 'bowang');
      assert.notEqual(loss.rulers!.blue, 'b1');
    }
    if (loss.troops.b1.dead) deaths++;
    Object.assign(attempt.active!.battle.units[0], { x: 10, y: 3 });
    if (campaignCommand(attempt, { type: 'end' }).troops.r1.prisoner) defendingPrisoners++;
  }
  assert.ok(prisoner > 0 && prisoner < defendingPrisoners);
  assert.equal(deaths, 0);
});

test('a defeated garrison may withdraw or hide, and neither is a surrender', () => {
  const attack = (campaign: ReturnType<typeof newCampaign>, seed: number) => {
    const battle = launchExpedition(campaign, 'xinye', 'bowang', ['b1']);
    Object.assign(battle.active!.battle.units[0], { x: 10, y: 3 });
    battle.active!.battle.seed = seed;
    return campaignCommand(battle, { type: 'end' });
  };
  const initial = newCampaign();
  const withdrew = Array.from({ length: 30 }, (_, i) => attack(initial, i + 1)).find(next => next.troops.r1.city === 'wancheng');
  assert.ok(withdrew);
  assert.ok(withdrew.report?.fates?.some(fate => fate.id === 'r1' && fate.status === 'escaped' && fate.city === 'wancheng'));
  const world = newWorld('dong', '曹操');
  const id = 'general:张邈';
  const outcomes = Array.from({ length: 100 }, (_, i) => {
    const expedition = launchExpedition(world, 'qiao', 'chenliu', ['general:曹操']);
    Object.assign(expedition.active!.battle.units[0], { x: 10, y: 3 });
    expedition.active!.battle.seed = i + 1;
    return campaignCommand(expedition, { type: 'end' });
  });
  const fugitives = outcomes.filter(result => result.troops[id].fugitive);
  assert.ok(fugitives.length > outcomes.filter(result => result.troops[id].dead).length);
  assert.ok(outcomes.filter(result => result.troops[id].prisoner).length > fugitives.length);
  const fugitive = fugitives[0];
  assert.ok(fugitive);
  assert.equal(fugitive.troops[id].city, null);
  assert.ok(fugitive.monthEvents?.some(event => event.kind === 'officer' && /张邈逃至/.test(event.text)));
  const settled = settleMonth(fugitive).next;
  assert.deepEqual(settled.lastMonth?.events, fugitive.monthEvents);
  assert.ok(settled.lastMonth?.events.some(event => event.kind === 'city' && /陈留.*张邈军 → 曹操军/.test(event.text)));
  assert.equal(settled.monthEvents, undefined);
  assert.deepEqual(parseCampaign(JSON.stringify(settled)), settled);
});
test('prisoner loyalty is persistent and Guan Yu resists Cao Cao longer than Yuan Shao', () => {
  const cao = newWorld('guandu', '曹操');
  const yuan = newWorld('guandu', '袁绍');
  const id = 'general:关羽';
  for (const [game, city] of [[cao, 'xuchang'], [yuan, 'ye']] as const) {
    game.troops[id] = { city: null, troops: 0, lastActionMonth: 0, prisoner: { city, allegiance: '刘备' } };
  }
  const caoTerms = surrenderTerms(cao, 'xuchang', id, 'general:曹操');
  const yuanTerms = surrenderTerms(yuan, 'ye', id, 'general:袁绍');
  assert.ok(caoTerms.loyalty > yuanTerms.loyalty && caoTerms.chance < yuanTerms.chance);
  assert.ok(officerStats(id, 99).capacity > officerStats(id, 50).capacity);
  yuan.troops[id].loyalty = 20;
  const result = campaignEconomyOrder(yuan, { kind: 'surrender', city: 'ye', general: 'general:袁绍', prisoner: id }).next;
  assert.equal(result.cities.ye!.gold, yuan.cities.ye!.gold - 60);
  assert.ok(!result.troops[id].prisoner || result.troops[id].loyalty! < 20);
  assert.deepEqual(parseCampaign(JSON.stringify(result)), result);
});

test('supply shortages lower morale and support, with losses only once both are low', () => {
  const city = newCampaign();
  city.cities.xinye!.soldiers = 10000;
  city.cities.xinye!.food = 0;
  city.cities.xinye!.gold = 0;
  const next = advanceDay(city);
  assert.equal(next.cities.xinye!.food, 0);
  assert.equal(next.cities.xinye!.gold, 0);
  assert.equal(citySoldiers(next, 'xinye'), 10000);
  assert.ok(next.cities.xinye!.morale! < city.cities.xinye!.morale!);
  assert.ok(next.cities.xinye!.support! < city.cities.xinye!.support!);
  const receipt = settleMonth(next).rows.find(row => row.id === 'xinye')!;
  assert.ok(receipt.dead > 0 && receipt.deserted > 0);
  Object.assign(city.cities.xinye!, { morale: 20, support: 30, gold: 1000, food: 1000 });
  const supplied = advanceDay(city);
  assert.ok(citySoldiers(supplied, 'xinye') < 10000);
  assert.ok(supplied.cities.xinye!.morale! > 20);
  assert.equal(cityGarrison(next, 'xinye').length, 3);
});
