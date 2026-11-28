import { generalTemplate } from './scenarios';
import { cityIds, cityInfo, type CityId } from './campaign';
import type { Side } from './engine';
import { campaignNeighbors, campaignOutcome, availableThisMonth, cityCapacity, cityRuler, citySoldiers, citySpirit, forgetCityCommander, lowSpiritThreshold, spiritValue, type Campaign, type RewardChoice } from './campaign-play';
import { factionAt, factionRuler, officerStats, roll, surrenderTerms, updateRulers } from './campaign-officers';
import { recordMonthChanges } from './campaign-month';
import { equipOfficer, quoteSearchOrder, searchCity } from './campaign-search';
import { equipment, equipmentSlots } from './equipment';

export type EconomyOrder =
  | { kind: 'recruit'; city: CityId; general: string }
  | { kind: 'discord'; city: CityId; general: string; target: string }
  | { kind: 'surrender'; city: CityId; general: string; prisoner: string }
  | { kind: 'pacify'; city: CityId; general: string }
  | { kind: 'rally'; city: CityId; general: string }
  | { kind: 'recruitTalent'; city: CityId; general: string }
  | { kind: 'searchTreasure'; city: CityId; general: string }
  | { kind: 'reward'; city: CityId; general: string; choice: RewardChoice }
  | { kind: 'develop'; city: CityId; general: string; field: 'agriculture' | 'commerce' }
  | { kind: 'transfer'; city: CityId; general: string; target: CityId; food: number; gold: number };

export const fieldNames = { agriculture: '开垦', commerce: '招商' };
export const spiritOrders = { pacify: '安民', rally: '整军' };
export const officerGoldReward = 100;
const stewardship: Record<string, number> = { b1: 63, b2: 55, b3: 72 };

export function friendlyNeighbors(campaign: Campaign, city: CityId, side: Side = 'blue') {
  return campaignNeighbors(campaign, city).filter(id => campaign.cities[id]?.side === side &&
    campaign.cities[id]?.faction === campaign.cities[city]?.faction);
}

export function transferRoutes(campaign: Campaign, city: CityId, side: Side = 'blue') {
  const routes = new Map<CityId, CityId[]>();
  if (campaign.cities[city]?.side !== side) return routes;
  routes.set(city, [city]);
  for (const [current, route] of routes) {
    for (const neighbor of friendlyNeighbors(campaign, current, side)) {
      if (!routes.has(neighbor)) routes.set(neighbor, [...route, neighbor]);
    }
  }
  routes.delete(city);
  return routes;
}

export function rewardableTreasures(campaign: Campaign) {
  const assigned = new Set(Object.values(campaign.troops).flatMap(officer => equipmentSlots.map(slot => officer[slot])));
  return (campaign.inventory ?? []).filter(item => !assigned.has(item) && !campaign.rewardedTreasures?.includes(item));
}

export function rewardLabel(choice: RewardChoice) {
  return choice === 'gold' ? `${officerGoldReward} 钱` : equipment[choice].name;
}

type RewardOrder = Extract<EconomyOrder, { kind: 'reward' }>;

function prepareReward(campaign: Campaign, order: RewardOrder) {
  const city = campaign.cities[order.city];
  const general = campaign.troops[order.general];
  const profile = generalTemplate(order.general);
  if (campaign.active || campaignOutcome(campaign)) throw new Error('当前无法赏赐武将。');
  if (city?.side !== 'blue' || !profile || general?.city !== order.city || general.dead || general.prisoner) {
    throw new Error('请选择本城的我军武将。');
  }
  const { choice } = order;
  const cash = choice === 'gold';
  if (cash && goldRewardUsed(campaign, order.city)) throw new Error('本月已赏赐金钱。');
  const before = officerStats(order.general, campaign.world && order.general === cityRuler(campaign, order.city) ? 100 : general.loyalty).loyalty;
  if (cash && before >= 100) throw new Error('这名武将的忠诚已满。');
  if (cash && city.gold < officerGoldReward) throw new Error(`本城至少需要 ${officerGoldReward} 钱。`);
  if (!cash && !rewardableTreasures(campaign).includes(choice)) throw new Error('请选择军械库中尚未赏赐且未装备的宝物。');
  const after = Math.min(100, before + (cash ? 8 : 15));
  const summary = `赏给${profile.name}${rewardLabel(choice)}${after > before ? `，忠诚 +${after - before}（${before} → ${after}）` : ''}。`;
  return { city, before, after, summary };
}

export function goldRewardUsed(campaign: Campaign, id: CityId) {
  const city = campaign.cities[id];
  return city?.lastGoldRewardMonth === campaign.month ||
    (city?.lastReward?.choice === 'gold' && city.lastReward.month === campaign.month);
}

function rewardOfficer(campaign: Campaign, order: RewardOrder) {
  const { city, before, after, summary } = prepareReward(campaign, order);
  const { choice, general } = order;
  const equipped = choice === 'gold' ? campaign : equipOfficer(campaign, order.city, general, choice).next;
  const next: Campaign = {
    ...equipped,
    cities: { ...equipped.cities, [order.city]: { ...city,
      gold: city.gold - (choice === 'gold' ? officerGoldReward : 0),
      ...((choice === 'gold' || goldRewardUsed(campaign, order.city)) ? { lastGoldRewardMonth: campaign.month } : {}),
      lastReward: { general, month: campaign.month, choice, before, after } } },
    troops: { ...equipped.troops, [general]: { ...equipped.troops[general], ...(after > before ? { loyalty: after } : {}) } },
    ...(choice === 'gold' ? {} : { rewardedTreasures: [...campaign.rewardedTreasures ?? [], choice] }),
  };
  return { next, summary };
}

export function recruitRange(campaign: Campaign, city: CityId, general: string) {
  const site = campaign.cities[city]!;
  const space = Math.max(0, cityCapacity(city) - citySoldiers(campaign, city));
  const actor = campaign.troops[general];
  if (actor?.city !== city || !space || !site.population) return { min: 0, max: 0 };
  const { morale, support } = citySpirit(site);
  const { intellect, command } = generalTemplate(general)!;
  const { charm, renown } = officerStats(general, actor.loyalty);
  const ability = (intellect * .3 + command * .25 + charm * .25 + renown * .2) / 100;
  const population = Math.min(1.2, Math.sqrt(site.population / 2000));
  const base = (320 + 520 * ability) * population * (.35 + support * .0085) * (.64 + morale * .0048);
  const cap = Math.min(space, site.population);
  return { min: Math.min(cap, Math.max(1, Math.floor(base * .86))), max: Math.min(cap, Math.max(1, Math.ceil(base * 1.14))) };
}

export function transferLimits(campaign: Campaign, city: CityId, general: string) {
  const origin = campaign.cities[city];
  const troop = campaign.troops[general];
  const officer = troop?.city === city && generalTemplate(general);
  if (!origin || !officer) return { food: 0, gold: 0 };
  const supplies = troop.supply ? equipment[troop.supply] : undefined;
  return {
    food: Math.min(origin.food, 400 + officer.command * 5 + (supplies?.foodCapacity ?? 0)),
    gold: Math.min(origin.gold, 200 + officer.command * 3 + (supplies?.goldCapacity ?? 0)),
  };
}

export function discordTargets(campaign: Campaign, city: CityId) {
  const own = factionAt(campaign, city);
  if (!campaign.world || !own) return [];
  return Object.entries(campaign.troops).flatMap(([id, officer]) => {
    const faction = officer.city && factionAt(campaign, officer.city);
    return faction && faction !== own && !officer.dead && !officer.prisoner &&
      factionRuler(campaign, faction) !== id && officerStats(id, officer.loyalty).loyalty > 0 ? [id] : [];
  });
}

type CityOrder = Exclude<EconomyOrder, { kind: 'recruitTalent' | 'searchTreasure' | 'reward' }>;

function performOrder(campaign: Campaign, order: CityOrder, side: Side = 'blue') {
  const city = campaign.cities[order.city];
  const general = campaign.troops[order.general];
  if (campaign.active) throw new Error('请先完成当前战斗。');
  if (campaignOutcome(campaign)) throw new Error('战役已结束。');
  if (!city || city.side !== side || general?.city !== order.city) throw new Error('请选择本城的我军武将。');
  if (!availableThisMonth(campaign, order.general)) throw new Error('这名武将本月已行动。');

  const updated = { ...city };
  const troops = { ...campaign.troops, [order.general]: { ...general, lastActionMonth: campaign.month } };
  const cities = { ...campaign.cities, [order.city]: updated };
  let summary: string;
  let preview: string | undefined;
  let lines: string[] | undefined;
  let action: string = { recruit: '征兵', surrender: '招降', develop: '开发', transfer: '移动', discord: '离间', ...spiritOrders }[order.kind];
  if (order.kind === 'recruit') {
    const { min, max } = recruitRange(campaign, order.city, order.general);
    if (!max) throw new Error('本城驻军已满，或没有可征募人口。');
    const amount = min + Math.floor(roll(campaign.world?.scenario ?? 'tutorial', campaign.month, order.city, order.general, 'recruit') * (max - min + 1));
    const stationed = citySoldiers(campaign, order.city);
    updated.soldiers = stationed + amount;
    summary = `本次征到 ${amount} 兵，已编入城池驻军。`;
    lines = [summary, `驻军 ${stationed} → ${updated.soldiers}。`];
    preview = `预计 ${min === max ? min : `${min}–${max}`} 兵，只消耗武将本月行动。`;
  } else if (order.kind === 'surrender') {
    const prisoner = campaign.troops[order.prisoner];
    if (prisoner?.prisoner?.city !== order.city) throw new Error('请选择本城关押的俘虏。');
    const cost = 60;
    if (city.gold < cost) throw new Error('招降需要 60 钱。');
    updated.gold -= cost;
    const name = generalTemplate(order.prisoner)!.name;
    const terms = surrenderTerms(campaign, order.city, order.prisoner, order.general);
    const succeeds = roll(campaign.month, order.city, order.general, order.prisoner, terms.loyalty, 'surrender') < terms.chance;
    if (succeeds) {
      const { prisoner: captivity, ...officer } = prisoner;
      troops[order.prisoner] = { ...officer, city: order.city, troops: 0, loyalty: 58, lastActionMonth: campaign.month };
    } else troops[order.prisoner] = { ...prisoner, loyalty: terms.loyalty };
    summary = succeeds ? `${name}归降，下月可行动。` : `${name}拒绝归降，忠诚降至 ${terms.loyalty}。`;
    preview = '消耗 60 钱；未成功也会降低俘虏忠诚。';
  } else if (order.kind === 'discord') {
    if (!discordTargets(campaign, order.city).includes(order.target)) throw new Error('请选择其他势力的武将，主公不可离间。');
    const target = campaign.troops[order.target];
    const before = officerStats(order.target, target.loyalty).loyalty;
    const skill = generalTemplate(order.general)!.intellect;
    const resistance = generalTemplate(order.target)!.intellect;
    const loss = Math.min(before, Math.max(2, Math.round(10 + (skill - resistance) / 6)));
    troops[order.target] = { ...target, loyalty: before - loss };
    summary = `${generalTemplate(order.target)!.name}忠诚 −${loss}（${before} → ${before-loss}）。`;
    preview = '消耗武将本月行动，降低对方忠诚。';
  } else if (order.kind === 'develop') {
    const field = city[order.field];
    if (field.level >= 5) throw new Error('该项目已满级。');
    const profile = generalTemplate(order.general);
    const potential = (campaign.world ? 39 : 30) + Math.floor((stewardship[order.general] ?? profile?.intellect ?? 60) / 5) +
      (profile?.skill === 'steward' ? 15 : 0);
    const gain = Math.min(potential, (5 - field.level) * 100 - field.progress);
    const progress = field.progress + gain;
    const level = field.level + Math.floor(progress / 100);
    updated[order.field] = { level, progress: level === 5 ? 0 : progress % 100 };
    const support = citySpirit(city).support;
    updated.support = spiritValue(support + 3);
    const popularGain = updated.support > support ? `，民心 +${updated.support - support}` : '';
    const resource = order.field === 'agriculture' ? '农业' : '商业';
    action = fieldNames[order.field];
    summary = level > field.level ? `${resource}升至 ${level} 级${popularGain}。`
      : `${fieldNames[order.field]}进度 +${gain}（${progress}/100）${popularGain}。`;
    const stateLabel = (development: typeof field) => development.level === 5 ? '5 级（满级）' : `${development.level} 级 · ${development.progress}/100`;
    const increase = fieldYield(order.field, updated[order.field]) - fieldYield(order.field, field);
    lines = [`${resource}值 +${gain}，${stateLabel(field)} → ${stateLabel(updated[order.field])}。`,
      `每日${order.field === 'agriculture' ? '粮食产出' : '金钱收入'} +${increase}${popularGain}。`];
  } else if (order.kind === 'pacify' || order.kind === 'rally') {
    const pacify = order.kind === 'pacify';
    const key = pacify ? 'support' : 'morale';
    const label = pacify ? '民心' : '士气';
    const before = citySpirit(city)[key];
    if (before >= 100) throw new Error(`${label}已满。`);
    if (!pacify && !citySoldiers(campaign, order.city)) throw new Error('本城没有士兵可整军。');
    const profile = generalTemplate(order.general)!;
    const stats = officerStats(order.general, general.loyalty);
    const gain = pacify ? 7 + Math.floor((stats.charm + profile.intellect) / 12)
      : 7 + Math.floor((profile.command + stats.loyalty) / 12);
    updated[key] = spiritValue(before + gain);
    summary = `${label} +${updated[key] - before}（${before} → ${updated[key]}），只消耗武将本月行动。`;
  } else {
    const route = transferRoutes(campaign, order.city, side).get(order.target);
    if (!route) throw new Error('两城之间须有一条全由同势力控制的路线。');
    const limit = transferLimits(campaign, order.city, order.general);
    if (!Number.isSafeInteger(order.food) || order.food < 0 || order.food > limit.food) throw new Error('携带粮食数量超过上限或不合适。');
    if (!Number.isSafeInteger(order.gold) || order.gold < 0 || order.gold > limit.gold) throw new Error('携带金钱数量超过上限或不合适。');
    const destination = campaign.cities[order.target]!;
    updated.food -= order.food;
    updated.gold -= order.gold;
    updated.soldiers = citySoldiers(campaign, order.city);
    cities[order.target] = { ...destination, food: destination.food + order.food, gold: destination.gold + order.gold,
      soldiers: citySoldiers(campaign, order.target) };
    troops[order.general].city = order.target;
    forgetCityCommander(updated, order.general);
    const targetName = cityInfo(order.target).name;
    summary = `已移往${targetName}，携带 ${order.food} 粮、${order.gold} 钱。`;
    preview = `将携带 ${order.food} 粮、${order.gold} 钱直达${targetName}。`;
    lines = [summary, route.length > 2 ? `经 ${route.length - 1} 段己方路线直达，驻军留在原城。` : '驻军留在原城。'];
  }
  const next = { ...campaign, cities, troops };
  if (order.kind === 'surrender') next.rulers = updateRulers(next);
  if (side === 'blue') next.orderResults = { ...campaign.orderResults, [order.general]: {
    city: order.city, month: campaign.month, action, lines: lines ?? [summary],
  } };
  const changed = order.kind === 'transfer' || order.kind === 'surrender' ? recordMonthChanges(campaign, next) : next;
  return { next: changed, summary, preview: preview ?? summary };
}

export function quoteEconomyOrder(campaign: Campaign, order: EconomyOrder) {
  try {
    if (order.kind === 'reward') return { summary: prepareReward(campaign, order).summary, error: '' };
    if (order.kind === 'recruitTalent' || order.kind === 'searchTreasure') {
      return { summary: quoteSearchOrder(campaign, order.city, order.general, order.kind), error: '' };
    }
    return { summary: performOrder(campaign, order).preview, error: '' };
  } catch (error) {
    return { summary: '', error: error instanceof Error ? error.message : '无法执行此指令。' };
  }
}

export function campaignEconomyOrder(campaign: Campaign, order: EconomyOrder, side: Side = 'blue') {
  if (order.kind === 'reward') return rewardOfficer(campaign, order);
  if (order.kind === 'recruitTalent' || order.kind === 'searchTreasure') {
    const { next, message } = searchCity(campaign, order.city, order.general, order.kind, side);
    return { next, summary: message };
  }
  return performOrder(campaign, order, side);
}

export function dailyEconomy(campaign: Campaign, id: CityId) {
  const city = campaign.cities[id]!;
  const soldiers = citySoldiers(campaign, id);
  const { commerce, agriculture, population } = city;
  return {
    income: 4 + fieldYield('commerce', commerce) + Math.floor(population / 2500),
    harvest: 6 + fieldYield('agriculture', agriculture) + Math.floor(population / 1800),
    ...garrisonUpkeep(soldiers),
  };
}

function fieldYield(field: keyof typeof fieldNames, development: { level: number; progress: number }) {
  const rate = field === 'agriculture' ? 7 : 4;
  return rate * development.level + Math.floor(rate * development.progress / 100);
}

function garrisonUpkeep(soldiers: number) {
  return { wages: Math.ceil(soldiers / 500), upkeep: Math.ceil(soldiers / 300) };
}

function garrisonGrowth(population: number, morale: number, support: number, room: number) {
  return morale >= 50 && support >= 50 ? Math.min(room, Math.floor(population * support / 100000)) : 0;
}

function settleDays(campaign: Campaign, days: number, growPopulation: boolean) {
  const cities = { ...campaign.cities };
  const rows = cityIds.flatMap(id => {
    const city = campaign.cities[id];
    if (!city) return [];
    const { income, harvest } = dailyEconomy(campaign, id);
    let gold = city.gold, food = city.food, soldiers = citySoldiers(campaign, id);
    let { morale, support } = citySpirit(city);
    let gained = 0;
    let upkeep = 0, wages = 0, paid = 0, wagesPaid = 0, dead = 0, deserted = 0;
    for (let day = 0; day < days; day++) {
      const { upkeep: grain, wages: payroll } = garrisonUpkeep(soldiers);
      const grainPaid = Math.min(food + harvest, grain), goldPaid = Math.min(gold + income, payroll);
      gold += income - goldPaid;
      food += harvest - grainPaid;
      upkeep += grain;
      wages += payroll;
      paid += grainPaid;
      wagesPaid += goldPaid;
      const grainShortage = (grain - grainPaid) / (grain || 1);
      const wageShortage = (payroll - goldPaid) / (payroll || 1);
      const shortage = Math.max(grainShortage, wageShortage);
      if (shortage > 0) {
        morale = spiritValue(morale - 2 - Math.ceil(shortage * 3));
        support = spiritValue(support - Math.ceil(grainShortage * 2 + wageShortage));
      } else {
        const growth = city.side === 'neutral' ? 0 : garrisonGrowth(city.population, morale, support, cityCapacity(id) - soldiers);
        soldiers += growth;
        gained += growth;
        if (morale < 74) morale++;
        if (support < 76 && ((campaign.day ?? 1) + day) % 2 === 0) support++;
      }
      if (soldiers && morale < lowSpiritThreshold && support < lowSpiritThreshold) {
        const losses = Math.min(soldiers, Math.ceil(soldiers * (.004 + shortage * .014)));
        const starvation = grainShortage > 0 ? Math.min(losses, Math.ceil(losses * grainShortage * .55)) : 0;
        dead += starvation;
        deserted += losses - starvation;
        soldiers -= losses;
      }
    }
    const population = growPopulation ? Math.min(10000, city.population + Math.max(1, Math.floor(city.population * .02))) : city.population;
    cities[id] = { ...city, gold, food, soldiers, population, morale, support };
    return [{ id, side: city.side, income: days * income, harvest: days * harvest, upkeep, wages, paid, wagesPaid, gained, lost: dead + deserted, dead, deserted, morale, support,
      populationGain: population - city.population }];
  });
  return { cities, rows };
}

export function advanceDay(campaign: Campaign) {
  const day = campaign.day ?? 1;
  if (campaign.active || campaignOutcome(campaign) || day >= 30) throw new Error('请先完成战斗或结束本月。');
  const { cities } = settleDays(campaign, 1, false);
  return { ...campaign, day: day + 1, cities };
}

export function settleMonth(campaign: Campaign) {
  if (campaign.active) throw new Error('先完成战斗，再结算本月。');
  const { cities, rows } = settleDays(campaign, 31 - (campaign.day ?? 1), true);
  const { monthEvents, ...previous } = campaign;
  const next: Campaign = { ...previous, month: campaign.month + 1, day: 1, cities,
    lastMonth: { month: campaign.month, events: monthEvents ?? [] } };
  return { next, rows };
}
