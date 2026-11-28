import test from 'node:test';
import assert from 'node:assert/strict';
import { cityIds, cityInfo, type CityId } from '../src/campaign';
import { beginEnemyTurn } from '../src/campaign-enemy';
import { campaignEconomyOrder, rewardableTreasures, transferLimits } from '../src/campaign-economy';
import { roll } from '../src/campaign-officers';
import { assignCityCommander, battleUnitLimit, campaignHome, campaignNeighbors, cityCommander, cityGarrison, defensePlan, deployDefense, expeditionQuote, expeditionTargets, launchExpedition, newCampaign, newWorld, parseCampaign, retreatExpedition } from '../src/campaign-play';
import { equipOfficer, searchCity, searchWeight } from '../src/campaign-search';
import { attackRange, movementAllowance, preview, cost, key } from '../src/engine';
import { equipment, equipmentIds } from '../src/equipment';
import { scenarios, scenarioIds } from '../src/scenarios';
import { canDiscoverTalent, novelGeneral, novelGenerals } from '../src/novel-roster';

test('the playable map has alternate routes into the interior in every scenario', () => {
  for (const scenario of scenarioIds) {
    const world = newWorld(scenario, scenarios[scenario].lords[0][0]);
    const playable = cityIds.filter(id => world.cities[id]);
    const neighbors = new Map(playable.map(id => [id, campaignNeighbors(world, id)]));
    const reachableFrom = (start: CityId, blocked?: CityId) => {
      const queue = [start];
      const seen = new Set<CityId>(queue);
      for (const id of queue) {
        for (const next of neighbors.get(id)!) {
          if (next !== blocked && !seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      return seen;
    };
    assert.ok(neighbors.get('beiping')?.includes('nanpi'));
    assert.ok(reachableFrom('luoyang', 'yijing').has('xiangping'));
    assert.ok(reachableFrom('luoyang', 'ye').has('xiangping'));
    assert.ok(reachableFrom('luoyang', 'chencang').has('wuwei'));
    assert.equal(reachableFrom('luoyang').size, playable.length);
    for (const blocked of playable) {
      const largest = Math.max(...playable.filter(id => id !== blocked).map(id => reachableFrom(id, blocked).size));
      assert.ok(playable.length - 1 - largest <= 3, `${scenario}: ${cityInfo(blocked).name}`);
    }
  }
});

test('older maps gain the new cities and preserve ownership, reserves and an ongoing expedition', () => {
  const world = newWorld('dong', '刘备');
  const old = launchExpedition(world, 'pingyuan', 'nanpi', ['general:刘备']);
  old.cities.jinyang = old.cities.shangdang;
  old.troops['general:张杨'].city = 'jinyang';
  old.cities.yijing = { ...old.cities.yijing!, side: 'red', faction: '袁绍', soldiers: 6500 };
  const added = ['changshan', 'shangdang', 'gucheng', 'yiling', 'xicheng', 'yongchang'] as const;
  for (const city of added) delete old.cities[city];
  delete old.mapRevision;

  const loaded = parseCampaign(JSON.stringify(old));
  assert.equal(loaded.mapRevision, 1);
  for (const city of added) assert.equal(loaded.cities[city]?.side, 'neutral');
  for (const [city, state] of Object.entries(old.cities)) assert.deepEqual(loaded.cities[city as CityId], state);
  assert.deepEqual(loaded.active, old.active);
  assert.deepEqual(loaded.troops, old.troops);
  assert.equal(campaignHome(newWorld('dong', '张杨')), 'shangdang');
  assert.equal(novelGeneral('赵云')?.city, 'changshan');
  assert.ok(cityIds.every(id => cityInfo(id).description && cityInfo(id).chapter >= 1 && cityInfo(id).chapter <= 120));
  delete loaded.cities.changshan;
  assert.throws(() => parseCampaign(JSON.stringify(loaded)), /存档损坏/);
});

test('all scenario starts restore and have unique seats, a ruler in each capital and free cities', () => {
  for (const id of scenarioIds) {
    const setup = scenarios[id];
    assert.equal(new Set(setup.lords.map(([, capital]) => capital)).size, setup.lords.length);
    const startingNames = setup.lords.flatMap(([lord, , , officers]) => [lord, ...officers ?? []]);
    assert.equal(new Set(startingNames).size, startingNames.length);
    const pool = novelGenerals.filter(profile => !startingNames.includes(profile.name) && canDiscoverTalent(profile, setup.year));
    assert.ok(pool.some(profile => profile.firstYear > setup.year));
    for (const name of startingNames) {
      const profile = novelGeneral(name);
      assert.ok(profile && profile.firstYear <= setup.year && (profile.lastYear ?? Infinity) >= setup.year, `${id}:${name}`);
      assert.ok(canDiscoverTalent(profile, setup.year), `${id}:${name}`);
    }
    for (const [lord, capital, additional, officers] of setup.lords) {
      const start = newWorld(id, lord);
      assert.equal(start.cities[capital]?.faction, lord);
      assert.equal(campaignHome(start), capital);
      assert.ok(cityIds.filter(id => cityInfo(id).kind === '城池').every(id => start.cities[id]));
      assert.equal(cityGarrison(start, capital)[0]?.name, lord);
      assert.equal(cityCommander(start, capital), `general:${lord}`);
      for (const city of (additional ?? []).slice(0, officers?.length ?? 0)) {
        assert.ok(cityGarrison(start, city).length > 0, `${id}/${city} should have a local guard`);
      }
      assert.ok(Object.entries(start.cities).some(([city, owner]) =>
        owner.side === 'neutral' && Object.values(start.troops).every(unit => unit.city !== city)));
      assert.deepEqual(parseCampaign(JSON.stringify(start)), start);
      assert.doesNotThrow(() => parseCampaign(JSON.stringify(beginEnemyTurn(start))));
    }
  }
  assert.equal(scenarios.dong.lords.length, 20);
  const liu = newWorld('dong', '刘备');
  assert.equal(campaignHome(liu), 'pingyuan');
  assert.equal(liu.rulers?.刘备, 'general:刘备');
  assert.deepEqual(new Set(cityGarrison(liu, 'pingyuan').map(unit => unit.name)), new Set(['刘备', '关羽', '张飞']));
  assert.ok(cityGarrison(liu, 'beiping').every(unit => unit.name !== '刘备'));
  assert.equal(scenarios.guandu.lords.length, 12);
  const guandu = newWorld('guandu', '曹操');
  assert.equal(guandu.cities[guandu.troops['general:荀攸'].city!]?.faction, '曹操');
  assert.equal(guandu.cities[guandu.troops['general:沮授'].city!]?.faction, '袁绍');
  assert.equal(guandu.cities[guandu.troops['general:张郃'].city!]?.faction, '袁绍');
  assert.ok(!newWorld('chibi', '曹操').troops['general:郭嘉']);
  assert.equal(scenarios.chibi.lords.length, 13);
  assert.ok(!newWorld('yellow', '刘备').troops['general:诸葛亮']);
});

test('Dong Zhuo leads at his seat and appointed commanders lead other city garrisons', () => {
  const start = newWorld('dong', '董卓');
  assert.throws(() => assignCityCommander(start, 'luoyang', 'general:吕布'), /主公/);
  const transfer = { kind: 'transfer', city: 'luoyang', general: 'general:李儒', target: 'hulao', food: 50, gold: 50 } as const;
  const moved = campaignEconomyOrder(start, transfer).next;
  const appointed = assignCityCommander(moved, 'hulao', transfer.general);
  assert.equal(cityCommander(appointed, 'hulao'), transfer.general);
  assert.equal(cityGarrison(appointed, 'hulao')[0].id, transfer.general);
  assert.equal(appointed.troops[transfer.general].lastActionMonth, moved.month);
  assert.deepEqual(parseCampaign(JSON.stringify(appointed)), appointed);
  const attacker = campaignNeighbors(appointed, 'hulao').find(city => appointed.cities[city]?.side === 'red')!;
  assert.ok(attacker);
  assert.equal(expeditionQuote(appointed, attacker, 'hulao', [], 'red').defending[0].id, transfer.general);
  const returned = campaignEconomyOrder({ ...appointed, month: 2 }, { ...transfer, city: 'hulao', target: 'luoyang' }).next;
  assert.equal(returned.cities.hulao!.commander, undefined);
  assert.equal(cityCommander(returned, 'luoyang'), 'general:董卓');
  assert.deepEqual(parseCampaign(JSON.stringify(returned)), returned);
});

test('both sides can field eight valid formations, and older three-defender battles still reload', () => {
  const start = newWorld('guandu', '曹操');
  for (const officer of Object.values(start.troops)) {
    const faction = officer.city && start.cities[officer.city]?.faction;
    if (faction === '曹操') officer.city = 'guandu';
    else if (faction === '袁绍') officer.city = 'baima';
  }
  for (const city of ['guandu', 'baima'] as const) start.cities[city]!.soldiers = 2800;
  const formations = (from: 'guandu' | 'baima') => cityGarrison(start, from).map(unit => ({ id: unit.id, troops: unit.maxTroops }));
  for (const [from, to, side] of [['guandu', 'baima', 'blue'], ['baima', 'guandu', 'red']] as const) {
    const troops = formations(from);
    assert.throws(() => launchExpedition(start, from, to, troops.slice(0, battleUnitLimit + 1), side), /最多派 8/);
    const active = launchExpedition(start, from, to, troops.slice(0, battleUnitLimit), side);
    const battle = active.active!.battle;
    assert.equal(battle.units.length, 16);
    assert.equal(battle.units.filter(unit => unit.side === side).length, 8);
    if (side === 'red') {
      assert.equal(active.active?.defense, 'deployed');
      assert.ok(battle.units.filter(unit => unit.side === 'blue').every(unit => unit.troops === unit.maxTroops));
    }
    assert.equal(new Set(battle.units.map(key)).size, 16);
    assert.ok(battle.units.every(unit => Number.isFinite(cost(battle, unit, unit))));
    assert.equal(battle.units[8].id, cityCommander(start, to));
    assert.deepEqual(parseCampaign(JSON.stringify(active)), active);
    const settled = retreatExpedition(active);
    assert.equal(settled.report?.losses.length, 16);
    assert.deepEqual(parseCampaign(JSON.stringify(settled)), settled);
  }
  const old = launchExpedition(start, 'guandu', 'baima', formations('guandu').slice(0, 3));
  delete old.active!.unitLimit;
  old.active!.battle.units = old.active!.battle.units.slice(0, 6);
  assert.deepEqual(parseCampaign(JSON.stringify(old)), old);

  start.cities.guandu!.soldiers = 300;
  const pending = launchExpedition(start, 'baima', 'guandu', formations('baima').slice(0, 8), 'red');
  assert.equal(pending.active?.defense, 'pending');
  const { officers, suggested } = defensePlan(pending, 'guandu');
  assert.equal(suggested.reduce((sum, unit) => sum + unit.troops, 0), 300);
  assert.throws(() => deployDefense(pending, officers.slice(0, 9).map(unit => ({ id: unit.id, troops: 15 }))), /最多可安排 8/);
  const alternative = officers.at(-1)!;
  assert.ok(!suggested.some(unit => unit.id === alternative.id));
  const deployed = deployDefense(pending, [{ id: alternative.id, troops: 150 }]);
  assert.equal(deployed.active?.battle.units.find(unit => unit.side === 'blue')?.id, alternative.id);
  assert.deepEqual(parseCampaign(JSON.stringify(deployed)), deployed);
});

test('a visible route permits direct occupation, charges grain, and gives the neutral city its own garrison', () => {
  const original = newWorld('dong', '袁术');
  const city = campaignHome(original);
  const neutral = expeditionTargets(original, city).find(id => original.cities[id]?.side === 'neutral');
  assert.ok(neutral);
  assert.ok(campaignNeighbors(original, city).includes(neutral));
  const claim = launchExpedition(original, city, neutral, ['general:袁术']);
  assert.equal(claim.active, null);
  assert.equal(claim.cities[neutral]?.faction, '袁术');
  assert.equal(claim.troops['general:袁术'].city, neutral);
  assert.equal(claim.cities[city]?.food, original.cities[city]!.food - 30);
  assert.equal(claim.report?.unoccupied, true);
  assert.deepEqual(parseCampaign(JSON.stringify(claim)), claim);
});

test('Liu Bei test starts have extra resources and high find rates only in Pingyuan', () => {
  const start = newWorld('dong', '刘备');
  assert.equal(start.cities.pingyuan?.soldiers, 5000);
  assert.equal(start.cities.pingyuan?.gold, 100000);
  assert.equal(start.cities.pingyuan?.food, 100000);
  const otherPlayer = newWorld('dong', '曹操');
  assert.equal(otherPlayer.cities.pingyuan?.gold, 600);
  assert.equal(otherPlayer.cities.pingyuan?.food, 820);
  assert.deepEqual(start.cities.runan, otherPlayer.cities.runan);
  assert.equal(newWorld('guandu', '刘备').cities.runan?.gold, 600);
  const id = 'general:刘备';
  for (const [order, chance] of [['recruitTalent', .90], ['searchTreasure', .85]] as const) {
    for (let searches = 0; searches < 48; searches++) {
      const seeded = { ...start, finds: { pingyuan: { searches } } };
      const { next } = searchCity(seeded, 'pingyuan', id, order);
      const found = order === 'recruitTalent' ? Object.keys(next.troops).length > Object.keys(start.troops).length : next.inventory?.length === 1;
      assert.equal(found, roll('dong', 1, 'pingyuan', searches, id, order, 'availability') < chance);
    }
  }
  start.cities.pingyuan!.gold = 611;
  start.cities.pingyuan!.food = 839;
  assert.deepEqual(parseCampaign(JSON.stringify(start)), start);
});

test('other lords can claim neutral cities without replacing the last player report', () => {
  const start = newWorld('dong', '袁术');
  const after = beginEnemyTurn(start);
  const claimed = cityIds.filter(id => start.cities[id]?.side === 'neutral' && after.cities[id]?.side === 'red');
  assert.ok(claimed.length > 0);
  assert.equal(after.report, null);
  for (const id of claimed) {
    assert.ok(after.cities[id]?.faction);
    assert.ok(cityGarrison(after, id).some(unit => unit.troops > 0));
  }
  assert.deepEqual(parseCampaign(JSON.stringify(after)), after);
});

test('search recruits a dated officer and gear persists and applies to the next expedition', () => {
  const opening = newWorld('dong', '曹操');
  assert.ok(searchWeight('qiao', 'qiao') > searchWeight('xuchang', 'qiao'));
  assert.ok(searchWeight('xuchang', 'qiao') > searchWeight('xiangping', 'qiao'));
  const visits = Array.from({ length: 40 }, (_, searches) => searchCity({ ...opening, finds: { qiao: { searches } } }, 'qiao', 'general:曹操', 'recruitTalent').next);
  const found = visits.find(visit => Object.keys(visit.troops).length > Object.keys(opening.troops).length)!;
  assert.ok(found);
  const recruit = Object.keys(found.troops).find(id => !opening.troops[id])!;
  assert.equal(found.finds?.qiao?.candidate, undefined);
  assert.equal(found.cities.qiao?.gold, 500);
  assert.equal(found.troops[recruit].lastActionMonth, found.month);
  assert.equal(found.troops[recruit].troops, 0);
  assert.match(found.orderResults!['general:曹操'].lines[0], new RegExp(recruit.slice(8)));
  assert.ok(visits.some(visit => visit.orderResults!['general:曹操'].lines[0] === '没有找到可招募的人才。'));
  assert.ok(visits.every(visit => !visit.inventory?.length));
  const rich = newWorld('guandu', '曹操');
  const treasureVisits = Array.from({ length: 32 }, (_, searches) => searchCity({ ...rich, finds: { xuchang: { searches } } }, 'xuchang', 'general:曹操', 'searchTreasure').next);
  assert.ok(treasureVisits.some(visit => visit.inventory?.length === 1));
  assert.ok(treasureVisits.some(visit => visit.orderResults!['general:曹操'].lines[0] === '本次没有找到宝物。'));
  assert.ok(treasureVisits.every(visit => Object.keys(visit.troops).length === Object.keys(rich.troops).length));
  const setup = equipOfficer({ ...found, inventory: ['lightning', 'qinggang'] }, 'qiao', recruit, 'lightning').next;
  const equipped = equipOfficer(setup, 'qiao', recruit, 'qinggang').next;
  equipped.month += 1;
  const target = expeditionTargets(equipped, 'qiao').find(id => cityGarrison(equipped, id).length > 0)!;
  const sent = launchExpedition(equipped, 'qiao', target, [recruit]);
  const battle = sent.active!.battle;
  const unit = battle.units[0];
  const defender = battle.units[1];
  const wood = { x: 4, y: 1 };
  battle.tiles[wood.y][wood.x] = 'forest';
  battle.tiles[defender.y][defender.x] = 'fort';
  assert.equal(movementAllowance(unit), movementAllowance({ ...unit, mount: undefined }) + 1);
  assert.ok(cost(battle, unit, wood) < cost(battle, { ...unit, mount: undefined }, wood));
  assert.ok(preview(battle, unit, defender).min > preview(battle, { ...unit, weapon: undefined }, defender).min);
  assert.deepEqual(parseCampaign(JSON.stringify(sent)), sent);
});

test('the expanded treasure pool remains searchable after finding the original five items', () => {
  const opening = newWorld('dong', '刘备');
  opening.inventory = ['redHare', 'dilu', 'lightning', 'dragon', 'qinggang'];
  assert.equal(equipmentIds.length, new Set(equipmentIds.map(id => equipment[id].name)).size);
  assert.ok(equipmentIds.every(id => cityIds.includes(equipment[id].origin)));
  const finds = Array.from({ length: 24 }, (_, searches) => searchCity({ ...opening, finds: { pingyuan: { searches } } },
    'pingyuan', 'general:刘备', 'searchTreasure').next.inventory?.[5]);
  assert.ok(new Set(finds.filter(Boolean)).size >= 5);
  const full = { ...opening, inventory: equipmentIds };
  assert.throws(() => searchCity(full, 'pingyuan', 'general:刘备', 'searchTreasure'), /全部找到/);
});

test('bows, armor and transport take separate equipment roles and apply their displayed effects', () => {
  const start = newCampaign();
  Object.assign(start.cities.xinye!, { food: 4000, gold: 2000 });
  start.inventory = ['heavyCrossbow', 'scaleArmor', 'flowingHorse', 'dilu'];
  const unassisted = transferLimits(start, 'xinye', 'b2');
  let armed = start;
  for (const id of start.inventory) armed = equipOfficer(armed, 'xinye', 'b2', id).next;
  assert.deepEqual(rewardableTreasures(armed), []);
  assert.deepEqual(transferLimits(armed, 'xinye', 'b2'), { food: unassisted.food + 450, gold: unassisted.gold + 350 });
  const fight = launchExpedition(armed, 'xinye', 'bowang', ['b2']);
  const battle = fight.active!.battle;
  const [archer, enemy] = battle.units;
  assert.equal(archer.armor, 'scaleArmor');
  assert.equal(archer.supply, 'flowingHorse');
  assert.equal(archer.mount, 'dilu');
  assert.deepEqual(attackRange(archer), [2, 4]);
  assert.ok(preview(battle, enemy, archer).max < preview(battle, enemy, { ...archer, armor: undefined }).max);
  assert.deepEqual(parseCampaign(JSON.stringify(fight)), fight);
  assert.throws(() => parseCampaign(JSON.stringify({
    ...armed, troops: { ...armed.troops, b2: { ...armed.troops.b2, armor: 'flowingHorse' } },
  })), /存档损坏/);
});
