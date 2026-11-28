import test from 'node:test';
import assert from 'node:assert/strict';
import { cityIds, cityInfo } from '../src/campaign';
import { newWorld, parseCampaign } from '../src/campaign-play';
import { searchCity } from '../src/campaign-search';
import { apply, canTarget, createGame, fireDamage, parseSave, preview, tacticsFor } from '../src/engine';
import { generalSkills } from '../src/general-skills';
import { canDiscoverTalent, novelGeneral, novelGenerals, recruitMinimumAge, talentWindow } from '../src/novel-roster';
import { generalTemplate, scenarioIds, scenarios, talentFor } from '../src/scenarios';

test('novel roster has unique names, valid age estimates and recruitable talent through the final arc', () => {
  assert.ok(novelGenerals.length >= 500);
  assert.equal(novelGenerals.length, new Set(novelGenerals.map(unit => unit.name)).size);
  for (const profile of novelGenerals) {
    assert.ok(cityIds.includes(profile.city));
    assert.ok(!profile.lastYear || profile.lastYear >= profile.firstYear, profile.name);
    assert.ok(Number.isInteger(profile.birthYear) && profile.birthYear < profile.firstYear, profile.name);
    assert.equal(canDiscoverTalent(profile, profile.birthYear + recruitMinimumAge - 1), false);
    assert.equal(canDiscoverTalent(profile, talentWindow(profile).through + 1), false);
    assert.ok(profile.skill in generalSkills);
    if (profile.skill === 'marksman') assert.equal(profile.classId, 'archer', profile.name);
    assert.ok([profile.force, profile.command, profile.intellect].every(value => Number.isInteger(value) && value >= 1 && value <= 100));
    assert.ok(generalTemplate(`general:${profile.name}`));
    assert.ok(tacticsFor(profile).length >= 1 && tacticsFor(profile).length <= 3);
  }
  const active = cityIds.filter(id => cityInfo(id).kind === '城池');
  assert.ok(talentFor(184, 'julu', active).includes('general:张角'));
  assert.ok(!talentFor(190, 'julu', active).includes('general:张角'));
  assert.ok(!talentFor(208, 'tianshui', active).includes('general:姜维'));
  assert.ok(talentFor(227, 'tianshui', active).includes('general:姜维'));
  assert.ok(talentFor(265, 'luoyang', active).includes('general:司马炎'));
  assert.equal(novelGeneral('貂蝉')?.signature, '连环计');
  for (const id of scenarioIds) {
    const campaign = newWorld(id, scenarios[id].lords[0][0]);
    assert.deepEqual(parseCampaign(JSON.stringify(campaign)), campaign);
  }
});

test('adult talent can be recruited before its debut, and minors are skipped even in pending searches', () => {
  const opening = newWorld('guandu', '曹操');
  const visit = (name: string) => searchCity({
    ...opening, finds: { xuchang: { searches: 1, candidate: `general:${name}` } },
  }, 'xuchang', 'general:曹操', 'recruitTalent').next;
  assert.ok(200 < novelGeneral('吕蒙')!.firstYear);
  assert.equal(visit('吕蒙').troops['general:吕蒙']?.city, 'xuchang');
  assert.equal(visit('曹丕').troops['general:曹丕'], undefined);
  assert.equal(canDiscoverTalent(novelGeneral('姜维')!, 208), false);
  assert.equal(canDiscoverTalent(novelGeneral('姜维')!, 220), true);
  assert.equal(canDiscoverTalent(novelGeneral('孙尚香')!, 200), false);
  assert.equal(canDiscoverTalent(novelGeneral('孙尚香')!, 208), true);
  assert.equal(canDiscoverTalent(novelGeneral('祝融夫人')!, 216), true);
  assert.equal(visit('黄月英').troops['general:黄月英']?.city, 'xuchang');
  assert.equal(generalTemplate('general:祝融')?.name, '祝融夫人');
  assert.equal(generalTemplate('general:祝融夫人'), undefined);
});

test('the complete roster follows the requested formation balance and keeps recognizable specialties', () => {
  for (const [classId, target] of [['infantry', .45], ['cavalry', .25], ['archer', .20], ['naval', .10]] as const) {
    const portion = novelGenerals.filter(general => general.classId === classId).length / novelGenerals.length;
    assert.ok(Math.abs(portion - target) < .01, `${classId}: ${portion}`);
  }
  for (const [name, expected] of [
    ['关羽','cavalry'], ['刘备','cavalry'], ['张飞','infantry'], ['董卓','cavalry'], ['赵云','archer'],
    ['黄忠','archer'], ['曹性','archer'], ['周瑜','naval'], ['丁奉','naval'], ['高顺','infantry'], ['陈琳','infantry'],
  ] as const) {
    assert.equal(novelGeneral(name)?.classId, expected);
  }
  assert.equal(createGame().units.find(unit => unit.name === '关羽')?.classId, 'cavalry');
});

test('named special abilities change actual range, tactics cost, damage and recoverable troops', () => {
  const state = createGame();
  const ally = state.units[0];
  const target = state.units[3];
  Object.assign(ally, { x: 3, y: 3, classId: 'archer', skill: 'marksman' });
  Object.assign(target, { x: 7, y: 3 });
  assert.ok(canTarget(state, ally, target, 'attack'));
  assert.equal(canTarget(state, { ...ally, skill: undefined }, target, 'attack'), false);

  ally.name = '诸葛亮';
  ally.skill = 'strategist';
  target.x = 6;
  target.y = 3;
  ally.points = 1;
  assert.ok(canTarget(state, ally, target, 'fire'));
  const attacked = apply(state, { type: 'fire', id: ally.id, target: target.id });
  assert.equal(attacked.units[0].points, 0);
  assert.equal(attacked.units[3].troops, target.troops - fireDamage(ally, target, state));
  assert.ok(fireDamage({ ...ally, skill: 'firelord' }, target) > fireDamage(ally, target));

  ally.skill = 'healer';
  const patient = state.units[1];
  Object.assign(patient, { x: 3, y: 4, troops: 105, startingTroops: 120 });
  const healed = apply(state, { type: 'inspire', id: ally.id, target: patient.id });
  assert.equal(healed.units[1].troops, 120);
  assert.deepEqual(parseSave(JSON.stringify(healed)), healed);

  ally.skill = 'guard';
  assert.ok(preview(state, target, ally).min < preview(state, target, { ...ally, skill: undefined }).min);
});
