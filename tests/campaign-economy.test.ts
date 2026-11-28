import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceDay, campaignEconomyOrder, dailyEconomy, discordTargets, quoteEconomyOrder, recruitRange, rewardableTreasures, settleMonth, transferLimits, transferRoutes } from '../src/campaign-economy';
import { citySoldiers, launchExpedition, newCampaign, newWorld, parseCampaign } from '../src/campaign-play';
import { equipOfficer } from '../src/campaign-search';

test('discord lowers a rival officer’s loyalty, consumes a turn, and excludes the ruler', () => {
  const initial = newWorld('guandu', '曹操');
  const order = { kind: 'discord', city: 'xuchang', general: 'general:郭嘉', target: 'general:颜良' } as const;
  initial.troops[order.target].loyalty = 80;
  assert.ok(discordTargets(initial, order.city).includes(order.target));
  assert.throws(() => campaignEconomyOrder(initial, { ...order, target: 'general:袁绍' }), /主公不可离间/);
  const { next } = campaignEconomyOrder(initial, order);
  assert.ok(next.troops[order.target].loyalty! < 80);
  assert.equal(next.troops[order.target].city, initial.troops[order.target].city);
  assert.equal(next.troops[order.general].lastActionMonth, 1);
  assert.throws(() => campaignEconomyOrder(next, order), /已行动/);
  assert.deepEqual(parseCampaign(JSON.stringify(next)), next);
});

test('recruitment rolls within a local range and consumes only the officer action', () => {
  const start = newCampaign();
  const city = start.cities.xinye!;
  city.gold = 0;
  city.food = 0;
  const order = { kind: 'recruit', city: 'xinye', general: 'b1' } as const;
  const range = recruitRange(start, 'xinye', 'b1');
  assert.match(quoteEconomyOrder(start, order).summary, new RegExp(`${range.min}–${range.max}`));
  const { next } = campaignEconomyOrder(start, order);
  const gain = citySoldiers(next, 'xinye') - citySoldiers(start, 'xinye');
  assert.ok(gain >= range.min && gain <= range.max);
  assert.match(next.orderResults!.b1.lines[0], new RegExp(`征到 ${gain} 兵`));
  assert.equal(next.cities.xinye?.gold, 0);
  assert.equal(next.cities.xinye?.food, 0);
  assert.equal(next.cities.xinye?.population, city.population);
  assert.equal(next.troops.b2.lastActionMonth, 0);
  assert.throws(() => campaignEconomyOrder(next, order), /已行动/);
  assert.throws(() => launchExpedition(next, 'xinye', 'bowang', ['b1']), /已行动/);
  const small = structuredClone(start);
  Object.assign(small.cities.xinye!, { population: 100, support: 20, morale: 30 });
  assert.ok(recruitRange(small, 'xinye', 'b1').max < range.min);
  const rolls = Array.from({ length: 12 }, (_, month) =>
    citySoldiers(campaignEconomyOrder({ ...start, month: month + 1 }, order).next, 'xinye'));
  assert.ok(new Set(rolls).size > 1);
  city.soldiers = 10000;
  assert.throws(() => campaignEconomyOrder(start, order), /已满/);
});

test('a renowned recruiter can raise two to three formations in a typical city', () => {
  const start = newWorld('dong', '曹操');
  const general = 'general:曹操';
  const { min, max } = recruitRange(start, 'qiao', general);
  const formed = recruitRange(start, 'qiao', 'general:曹洪');
  assert.ok(min >= 600 && max <= 960);
  assert.ok(min > formed.min && max > formed.max);
  start.cities.qiao!.soldiers = 9990;
  assert.deepEqual(recruitRange(start, 'qiao', general), { min: 10, max: 10 });
});

test('development advances production and monthly income resumes generals without reapplied settlement on load', () => {
  const start = newCampaign();
  start.cities.xinye!.agriculture.progress = 70;
  start.cities.xinye!.gold = 0;
  start.cities.xinye!.food = 0;
  const { next } = campaignEconomyOrder(start, { kind: 'develop', city: 'xinye', general: 'b1', field: 'agriculture' });
  assert.deepEqual(next.cities.xinye?.agriculture, { level: 2, progress: 12 });
  assert.equal(next.cities.xinye?.gold, 0);
  assert.equal(next.cities.xinye?.food, 0);
  assert.equal(next.cities.xinye?.support, 79);
  assert.ok(dailyEconomy(next, 'xinye').harvest > dailyEconomy(start, 'xinye').harvest);
  const commerce = campaignEconomyOrder(start, { kind: 'develop', city: 'xinye', general: 'b1', field: 'commerce' }).next;
  assert.equal(commerce.cities.xinye?.gold, 0);
  assert.ok(dailyEconomy(commerce, 'xinye').income > dailyEconomy(start, 'xinye').income);
  const onDayTwo = advanceDay(next);
  assert.equal(onDayTwo.day, 2);
  assert.equal(onDayTwo.cities.xinye?.gold, 7);
  assert.equal(onDayTwo.cities.xinye?.food, 19);
  const settled = settleMonth(onDayTwo);
  assert.deepEqual(settled.next, settleMonth(next).next);
  assert.deepEqual(settled.rows.find(row => row.id === 'xinye'), {
    id: 'xinye', side: 'blue', income: 261, harvest: 638, upkeep: 87, wages: 58, paid: 87, wagesPaid: 58, gained: 87, lost: 0, dead: 0, deserted: 0, morale: 74, support: 79, populationGain: 84,
  });
  const restored = parseCampaign(JSON.stringify(settled.next));
  assert.equal(restored.month, 2);
  assert.equal(restored.cities.xinye?.gold, 210);
  assert.equal(restored.cities.xinye?.food, 570);
  assert.doesNotThrow(() => launchExpedition(restored, 'xinye', 'bowang', ['b1']));
});

test('transfer moves an officer with independently limited grain and gold to an adjacent friendly city', () => {
  const start = newCampaign();
  const order = { kind: 'transfer', city: 'xinye', general: 'b1', target: 'bowang', food: 50, gold: 100 } as const;
  assert.throws(() => campaignEconomyOrder(start, order), /同势力/);
  start.cities.bowang!.side = 'blue';
  const limits = transferLimits(start, 'xinye', 'b1');
  assert.ok(limits.food < start.cities.xinye!.food && limits.gold < start.cities.xinye!.gold);
  assert.throws(() => campaignEconomyOrder(start, { ...order, food: limits.food + 1 }), /粮食/);
  assert.throws(() => campaignEconomyOrder(start, { ...order, gold: limits.gold + 1 }), /金钱/);
  const { next } = campaignEconomyOrder(start, order);
  assert.deepEqual(next.troops.b1, { city: 'bowang', troops: 240, lastActionMonth: 1 });
  assert.equal(next.cities.xinye?.food, 910);
  assert.equal(next.cities.bowang?.food, 450);
  assert.equal(next.cities.xinye?.gold, 500);
  assert.equal(next.cities.bowang?.gold, 340);
  assert.match(next.orderResults!.b1.lines[0], /50 粮、100 钱/);
  assert.equal(citySoldiers(next, 'xinye'), 720);
  assert.equal(citySoldiers(next, 'bowang'), 240);
});

test('convoys deliver both resources directly across connected friendly cities and cannot pass an enemy city', () => {
  const start = newWorld('guandu', '曹操');
  const order = { kind: 'transfer', city: 'xuchang', general: 'general:曹操', target: 'guandu', food: 250, gold: 150 } as const;
  assert.deepEqual(transferRoutes(start, 'xuchang').get('guandu'), ['xuchang', 'chenliu', 'guandu']);
  const { next } = campaignEconomyOrder(start, order);
  assert.deepEqual(next.cities.chenliu, start.cities.chenliu);
  assert.equal(next.cities.xuchang!.food, start.cities.xuchang!.food - 250);
  assert.equal(next.cities.xuchang!.gold, start.cities.xuchang!.gold - 150);
  assert.equal(next.cities.guandu!.food, start.cities.guandu!.food + 250);
  assert.equal(next.cities.guandu!.gold, start.cities.guandu!.gold + 150);
  assert.equal(next.troops[order.general].city, 'guandu');
  assert.equal(next.troops[order.general].lastActionMonth, 1);
  assert.match(next.orderResults![order.general].lines[1], /2 段/);
  assert.deepEqual(parseCampaign(JSON.stringify(next)), next);
  const interrupted = structuredClone(start);
  Object.assign(interrupted.cities.chenliu!, { side: 'red', faction: '袁绍' });
  assert.match(quoteEconomyOrder(interrupted, order).error, /同势力/);
  assert.ok(!transferRoutes(start, 'xuchang').has('wancheng'));
});

test('each city can pay an officer once a month without using the officer action', () => {
  const start = newWorld('guandu', '曹操');
  const general = 'general:许褚';
  start.troops[general].loyalty = 89;
  start.inventory = ['qinggang', 'lightning'];
  const recruited = campaignEconomyOrder(start, { kind: 'recruit', city: 'xuchang', general }).next;
  const order = { kind: 'reward', city: 'xuchang', general, choice: 'gold' } as const;
  assert.match(quoteEconomyOrder(recruited, order).summary, /忠诚 \+8/);
  const { next } = campaignEconomyOrder(recruited, order);
  assert.equal(next.troops[general].loyalty, 97);
  assert.equal(next.troops[general].lastActionMonth, 1);
  assert.deepEqual(next.orderResults, recruited.orderResults);
  assert.equal(next.cities.xuchang!.gold, recruited.cities.xuchang!.gold - 100);
  assert.equal(next.cities.xuchang!.lastReward?.general, general);
  assert.throws(() => campaignEconomyOrder(advanceDay(next), { ...order, general: 'general:曹操' }), /本月已赏赐/);
  const gifted = campaignEconomyOrder(next, { ...order, choice: 'qinggang' }).next;
  const giftedAgain = campaignEconomyOrder(gifted, { ...order, general: 'general:曹操', choice: 'lightning' }).next;
  assert.throws(() => campaignEconomyOrder(giftedAgain, order), /本月已赏赐/);
  assert.equal(giftedAgain.troops['general:曹操'].mount, 'lightning');
  const separateCity = campaignEconomyOrder(giftedAgain, { ...order, city: 'chenliu', general: 'general:曹仁' }).next;
  assert.equal(separateCity.troops['general:曹仁'].loyalty, 100);
  separateCity.troops[general].loyalty = 97;
  const secondMonth = campaignEconomyOrder(settleMonth(separateCity).next, order).next;
  assert.equal(secondMonth.troops[general].loyalty, 100);
  assert.equal(secondMonth.cities.xuchang!.lastReward?.month, 2);
  assert.deepEqual(parseCampaign(JSON.stringify(secondMonth)), secondMonth);
});

test('treasure rewards equip a searched item and can increase loyalty only once per item', () => {
  const start = newCampaign();
  start.inventory = ['dragon', 'lightning'];
  start.troops.b1.loyalty = 60;
  const order = { kind: 'reward', city: 'xinye', general: 'b1', choice: 'lightning' } as const;
  const withWeapon = equipOfficer(start, 'xinye', 'b2', 'dragon').next;
  assert.deepEqual(rewardableTreasures(withWeapon), ['lightning']);
  assert.throws(() => campaignEconomyOrder(withWeapon, { ...order, choice: 'dragon' }), /未装备/);
  const { next } = campaignEconomyOrder(withWeapon, order);
  assert.equal(next.troops.b1.mount, 'lightning');
  assert.equal(next.troops.b1.loyalty, 75);
  assert.equal(next.troops.b1.lastActionMonth, 0);
  assert.equal(next.troops.b2.weapon, 'dragon');
  assert.equal(next.cities.xinye!.gold, start.cities.xinye!.gold);
  assert.deepEqual(parseCampaign(JSON.stringify(next)), next);
  const unequipped = equipOfficer(next, 'xinye', 'b1', 'lightning').next;
  assert.deepEqual(rewardableTreasures(unequipped), []);
  assert.throws(() => campaignEconomyOrder(settleMonth(unequipped).next, order), /尚未赏赐/);
});

test('legacy saves migrate without resetting an active battle, ownership or paid expedition grain', () => {
  const start = launchExpedition(newCampaign(), 'xinye', 'bowang', ['b1']);
  const legacy = JSON.parse(JSON.stringify(start));
  legacy.version = 1;
  delete legacy.month;
  delete legacy.rulers;
  delete legacy.active.gold;
  legacy.active.food = 24;
  legacy.cities.xinye.food = 936;
  legacy.cities.xinye.gold = 600;
  for (const unit of legacy.active.battle.units) {
    delete unit.startingTroops;
    unit.troops = 240;
    unit.maxTroops = 240;
  }
  for (const city of Object.values(legacy.cities) as Array<Record<string, unknown>>) {
    delete city.soldiers;
    delete city.population;
    delete city.agriculture;
    delete city.commerce;
  }
  for (const troop of Object.values(legacy.troops) as Array<Record<string, unknown>>) delete troop.lastActionMonth;
  const migrated = parseCampaign(JSON.stringify(legacy));
  assert.equal(migrated.active?.food, 24);
  assert.equal(migrated.cities.xinye?.food, 936);
  assert.equal(citySoldiers(migrated, 'xinye'), 720);
  assert.equal(migrated.active?.battle.units[0].troops, 240);
  assert.equal(migrated.troops.b1.lastActionMonth, 1);
  assert.throws(() => settleMonth(migrated), /战斗/);
});

test('an empty treasury does not block a small frontier garrison from restocking', () => {
  const start = newWorld('guandu', '曹操');
  Object.assign(start.cities.guandu!, { gold: 0, food: 0, population: 100 });
  const recovered = settleMonth(start).next;
  assert.ok(recovered.cities.guandu!.gold >= 150);
  assert.ok(recovered.cities.guandu!.food >= 250);
  assert.equal(citySoldiers(recovered, 'guandu'), citySoldiers(start, 'guandu'));
});

test('each development result records the actual gain and daily yield, including the level cap', () => {
  const start = newCampaign();
  start.cities.xinye!.commerce = { level: 4, progress: 95 };
  const order = { kind: 'develop', city: 'xinye', general: 'b1', field: 'commerce' } as const;
  const { next } = campaignEconomyOrder(start, order);
  const result = next.orderResults!.b1;
  assert.equal(result.action, '招商');
  assert.match(result.lines[0], /商业值 \+5.*4 级.*95\/100.*5 级/);
  assert.match(result.lines[1], /每日金钱收入 \+1/);
  assert.deepEqual(parseCampaign(JSON.stringify(next)).orderResults, next.orderResults);
});

test('pacification and rally separately improve support and morale without spending resources', () => {
  const start = newCampaign();
  const city = start.cities.xinye!;
  Object.assign(city, { morale: 28, support: 34, gold: 0, food: 0 });
  const pacify = { kind: 'pacify', city: 'xinye', general: 'b1' } as const;
  const { next } = campaignEconomyOrder(start, pacify);
  assert.ok(next.cities.xinye!.support! > 34);
  assert.equal(next.cities.xinye!.morale, 28);
  assert.equal(next.orderResults!.b1.action, '安民');
  assert.throws(() => campaignEconomyOrder(next, { ...pacify, kind: 'rally' }), /已行动/);
  const rallied = campaignEconomyOrder(next, { ...pacify, kind: 'rally', general: 'b2' }).next;
  assert.ok(rallied.cities.xinye!.morale! > 28);
  assert.equal(rallied.cities.xinye!.support, next.cities.xinye!.support);
  assert.equal(rallied.orderResults!.b2.action, '整军');
  assert.equal(rallied.cities.xinye!.gold, 0);
  assert.equal(rallied.cities.xinye!.food, 0);
  city.soldiers = 0;
  assert.throws(() => campaignEconomyOrder(start, { ...pacify, kind: 'rally' }), /没有士兵/);
});
