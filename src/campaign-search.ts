import { cityIds, cityInfo, neighboringCities, type CityId } from './campaign';
import { availableThisMonth, campaignOutcome, type Campaign } from './campaign-play';
import { equipment, equipmentIds, type EquipmentId } from './equipment';
import { generalTemplate, scenarios, temporaryPingyuanTestSettings } from './scenarios';
import { canDiscoverTalent, novelGeneral, novelGenerals } from './novel-roster';
import type { Side } from './engine';
import { roll, updateRulers } from './campaign-officers';
import { recordMonthChanges } from './campaign-month';

function localCity(campaign: Campaign, id: CityId, side: Side = 'blue') {
  if (campaign.active || campaignOutcome(campaign)) throw new Error('当前无法执行内政。');
  const city = campaign.cities[id];
  if (city?.side !== side) throw new Error('请先取得这座城。');
  return city;
}

function localOfficer(campaign: Campaign, city: CityId, id: string) {
  const troop = campaign.troops[id];
  if (!troop || troop.city !== city) throw new Error('请选择本城武将。');
  return troop;
}

export function officerRecord(campaign: Campaign, name: string) {
  return campaign.troops[`general:${novelGeneral(name)?.name ?? name}`] ??
    Object.entries(campaign.troops).find(([id]) => !id.startsWith('general:') && generalTemplate(id)?.name === name)?.[1];
}

export function campaignYear(campaign: Campaign) {
  return (campaign.world ? scenarios[campaign.world.scenario].year : 208) + Math.floor((campaign.month - 1) / 12);
}

function locationWeight(city: CityId, origin: CityId) {
  if (city === origin) return 120;
  if (neighboringCities(origin).includes(city)) return 35;
  const a = cityInfo(city), b = cityInfo(origin);
  return Math.hypot(a.x - b.x, a.y - b.y) <= 180 ? 8 : 1;
}

const locationWeights = Object.fromEntries(cityIds.map(origin =>
  [origin, Object.fromEntries(cityIds.map(city => [city, locationWeight(city, origin)]))])) as Record<CityId, Record<CityId, number>>;

export function searchWeight(city: CityId, origin: CityId) {
  return locationWeights[origin][city];
}

function draw<T>(city: CityId, choices: readonly { item: T; origin: CityId }[], chance: number, normalizeToCity = false) {
  // A common denominator means the same item's odds rise as its weight rises,
  // even when a city is close to many other eligible finds.
  const total = (site: CityId) => choices.reduce((sum, choice) => sum + searchWeight(site, choice.origin), 0);
  let position = chance * (normalizeToCity ? total(city) : Math.max(...cityIds.map(total)));
  for (const choice of choices) {
    position -= searchWeight(city, choice.origin);
    if (position < 0) return choice.item;
  }
}

export type SearchOrder = 'recruitTalent' | 'searchTreasure';
export const searchCost = 100;

function searcher(campaign: Campaign, city: CityId, officer: string, order: SearchOrder, side: Side = 'blue') {
  const resources = localCity(campaign, city, side);
  const actor = localOfficer(campaign, city, officer);
  const action = order === 'recruitTalent' ? '招募人才' : '搜寻宝物';
  if (!availableThisMonth(campaign, officer)) throw new Error('该武将本月已行动。');
  if (resources.gold < searchCost) throw new Error(`${action}需要 ${searchCost} 钱。`);
  const inventory = campaign.inventory ?? [];
  if (order === 'searchTreasure' && inventory.length === equipmentIds.length) throw new Error('现有宝物已经全部找到。');
  return { resources, actor, action, inventory };
}

export function quoteSearchOrder(campaign: Campaign, city: CityId, officer: string, order: SearchOrder) {
  searcher(campaign, city, officer, order);
  return `消耗 ${searchCost} 钱及本月行动。完成后显示结果。`;
}

export function searchCity(campaign: Campaign, city: CityId, officer: string, order: SearchOrder, side: Side = 'blue') {
  const { resources, actor, action, inventory } = searcher(campaign, city, officer, order, side);
  const recruit = order === 'recruitTalent';
  const progress = campaign.finds?.[city] ?? { searches: 0 };
  const testing = temporaryPingyuanTestSettings(campaign.world?.scenario, campaign.world?.player, city);
  const seed = [campaign.world?.scenario ?? 'tutorial', campaign.month, city, progress.searches, officer, order] as const;
  const chance = roll(...seed, 'availability');
  const choice = roll(...seed, 'choice');
  let candidate: string | undefined;
  let treasure: EquipmentId | undefined;
  if (recruit) {
    const year = campaignYear(campaign);
    const pending = new Set(Object.values(campaign.finds ?? {}).map(entry => entry.candidate));
    const knownOfficers = new Set<string>();
    const fugitives: { item: string; origin: CityId }[] = [];
    for (const [id, record] of Object.entries(campaign.troops)) {
      const profile = novelGeneral(generalTemplate(id)!.name);
      if (!profile) continue;
      knownOfficers.add(profile.name);
      if (record.fugitive && canDiscoverTalent(profile, year, true)) {
        fugitives.push({ item: id, origin: record.fugitive });
      }
    }
    const legacy = progress.candidate;
    const legacyProfile = legacy && novelGeneral(generalTemplate(legacy)!.name);
    if (legacy && legacyProfile && canDiscoverTalent(legacyProfile, year) && !knownOfficers.has(legacyProfile.name)) candidate = legacy;
    else if (chance < (testing?.recruitTalent ?? (campaign.world ? .87 : .8))) {
      const talents = novelGenerals.flatMap(profile => {
        const id = `general:${profile.name}`;
        if (!canDiscoverTalent(profile, year) || knownOfficers.has(profile.name) || pending.has(id)) return [];
        return [{ item: id, origin: profile.city }];
      });
      candidate = draw(city, [...fugitives, ...talents], choice, Boolean(testing));
    }
  } else {
    const remaining = equipmentIds.filter(id => !inventory.includes(id));
    if (chance < (testing?.searchTreasure ?? .65)) {
      treasure = draw(city, remaining.map(id => ({ item: id, origin: equipment[id].origin })), choice, Boolean(testing));
    }
  }
  const troops = { ...campaign.troops, [officer]: { ...actor, lastActionMonth: campaign.month } };
  if (candidate) {
    const { fugitive, ...former } = campaign.troops[candidate] ?? {};
    troops[candidate] = { ...former, city, troops: 0, lastActionMonth: campaign.month, ...(fugitive ? { loyalty: 62 } : {}) };
  }
  const message = recruit
    ? candidate ? `招募到${generalTemplate(candidate)!.name}，下月可行动。` : '没有找到可招募的人才。'
    : treasure ? `找到${equipment[treasure].name}，已收入军械库。` : '本次没有找到宝物。';
  const next: Campaign = {
    ...campaign, troops,
    cities: { ...campaign.cities, [city]: { ...resources, gold: resources.gold - searchCost } },
    finds: { ...campaign.finds, [city]: { searches: progress.searches + 1,
      ...(!recruit && progress.candidate ? { candidate: progress.candidate } : {}) } },
    inventory: treasure ? [...inventory, treasure] : inventory,
    orderResults: { ...campaign.orderResults, [officer]: { city, month: campaign.month, action,
      lines: [message, `花费 ${searchCost} 钱，已使用本月行动。`] } },
  };
  if (candidate) next.rulers = updateRulers(next);
  return { next: candidate ? recordMonthChanges(campaign, next) : next, message };
}

export function equipmentHolder(campaign: Campaign, id: EquipmentId) {
  return Object.entries(campaign.troops).find(([, troop]) => troop[equipment[id].slot] === id);
}

export function equipOfficer(campaign: Campaign, city: CityId, officer: string, id: EquipmentId) {
  localCity(campaign, city);
  const unit = localOfficer(campaign, city, officer);
  if (!campaign.inventory?.includes(id)) throw new Error('尚未获得这件装备。');
  const slot = equipment[id].slot;
  const currentOwner = equipmentHolder(campaign, id);
  const troops = { ...campaign.troops };
  if (currentOwner && currentOwner[0] !== officer && currentOwner[1].city && campaign.cities[currentOwner[1].city]?.side !== 'blue') {
    throw new Error('这件装备目前由敌方武将持有。');
  }
  if (currentOwner) {
    const [owner, troop] = currentOwner;
    const { [slot]: removed, ...unequipped } = troop;
    troops[owner] = unequipped;
  }
  if (currentOwner?.[0] !== officer) troops[officer] = { ...unit, [slot]: id };
  return { next: { ...campaign, troops },
    message: currentOwner?.[0] === officer ? `已卸下${equipment[id].name}。` : `已装备${equipment[id].name}。` };
}
