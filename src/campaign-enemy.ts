import { cityIds, cityInfo, type CityId } from './campaign';
import { campaignEconomyOrder, dailyEconomy, friendlyNeighbors, recruitRange, settleMonth } from './campaign-economy';
import { availableThisMonth, battleUnitLimit, campaignNeighbors, campaignOutcome, cityGarrison, citySoldiers, citySpirit, expeditionQuote, expeditionTargets, launchExpedition, resolveRivalExpedition, type Campaign, type Deployment } from './campaign-play';

import { armyName, prisonerIds } from './campaign-officers';

const name = (id: CityId) => cityInfo(id).name;
const ready = (campaign: Campaign, id: CityId) =>
  cityGarrison(campaign, id).filter(unit => availableThisMonth(campaign, unit.id)).sort((a, b) => b.maxTroops - a.maxTroops);

function enemyDeployment(campaign: Campaign, from: CityId, allowSolo = false): Deployment[] {
  const officers = cityGarrison(campaign, from);
  const city = campaign.cities[from]!;
  let remaining = Math.max(0, Math.min(citySoldiers(campaign, from) - 100, city.food * 8, city.gold * 16));
  return ready(campaign, from).slice(0, Math.min(battleUnitLimit, Math.max(allowSolo ? 1 : 0, officers.length - 1))).flatMap(unit => {
    const troops = Math.min(remaining, unit.maxTroops);
    remaining -= troops;
    return troops > 0 ? [{ id: unit.id, troops }] : [];
  });
}

export function beginEnemyTurn(campaign: Campaign) {
  if (campaign.active || campaignOutcome(campaign)) throw new Error('当前无法结束本月。');
  const bases = cityIds.filter(id => campaign.cities[id]?.side === 'red');
  const playerTargets = (state: Campaign, id: CityId) =>
    expeditionTargets(state, id, 'red').filter(target => state.cities[target]?.side === 'blue');
  const border = bases.filter(id => playerTargets(campaign, id).length > 0);
  let current = campaign;
  const events: string[] = [];

  if (campaign.world) {
    const occupations = new Map<string, number>();
    for (const from of bases) {
      const faction = current.cities[from]!.faction!;
      if ((occupations.get(faction) ?? 0) >= 2) continue;
      const target = expeditionTargets(current, from, 'red').find(id => current.cities[id]?.side === 'neutral');
      const [unit] = enemyDeployment(current, from, !border.includes(from));
      if (!target || !unit) continue;
      const priorReport = current.report;
      current = { ...launchExpedition(current, from, target, [unit], 'red'), report: priorReport };
      occupations.set(faction, (occupations.get(faction) ?? 0) + 1);
      events.push(`${armyName(current, faction)}占领${name(target)}`);
    }
  }

  // Use the same orders as the player and keep a ready officer at the front.
  for (const id of bases) {
    const officers = cityGarrison(current, id);
    const readyOfficers = ready(current, id);
    const general = readyOfficers.at(-1);
    const troopCapacity = officers.reduce((sum, unit) => sum + unit.maxTroops, 0);
    if (general) {
      const soldiers = citySoldiers(current, id);
      const city = current.cities[id]!;
      const { income, harvest, wages, upkeep } = dailyEconomy(current, id);
      const { max } = recruitRange(current, id, general.id);
      const { morale, support } = citySpirit(city);
      const canSpareOfficer = readyOfficers.length > 1 || !border.includes(id);
      if (canSpareOfficer && ((soldiers > 0 && morale < 40) || support < 40)) {
        const kind = soldiers > 0 && morale <= support ? 'rally' : 'pacify';
        const { next, summary } = campaignEconomyOrder(current, { kind, city: id, general: general.id }, 'red');
        current = next;
        events.push(`${name(id)} · ${summary}`);
      } else if (max > 0 && soldiers * 2 <= troopCapacity && (readyOfficers.length > 1 || soldiers === 0) &&
        (soldiers === 0 || (income > wages && harvest > upkeep))) {
        const next = campaignEconomyOrder(current, { kind: 'recruit', city: id, general: general.id }, 'red').next;
        events.push(`${name(id)}征召 ${citySoldiers(next, id) - soldiers} 兵`);
        current = next;
      } else if (current.world && canSpareOfficer && officers.length < 3 && city.gold >= 240) {
        const { next, summary } = campaignEconomyOrder(current, { kind: 'recruitTalent', city: id, general: general.id }, 'red');
        current = next;
        events.push(`${name(id)} · ${summary}`);
      } else if (canSpareOfficer) {
        const preferred = harvest - upkeep < income - wages ? 'agriculture' : 'commerce';
        const field = current.world && city[preferred].level === 5 ? (preferred === 'agriculture' ? 'commerce' : 'agriculture') : preferred;
        if (city[field].level < 5 && (current.world || income <= wages || harvest <= upkeep || citySpirit(city).support < 55)) {
          const { next, summary } = campaignEconomyOrder(current, { kind: 'develop', city: id, general: general.id, field }, 'red');
          current = next;
          events.push(`${name(id)} · ${summary}`);
        }
      }
    }
    const [prisoner] = prisonerIds(current, id);
    const diplomat = ready(current, id).at(-1);
    if (prisoner && diplomat && current.cities[id]!.gold >= 60 && (!border.includes(id) || ready(current, id).length > 1)) {
      const { next, summary } = campaignEconomyOrder(current, { kind: 'surrender', city: id, general: diplomat.id, prisoner }, 'red');
      current = next;
      events.push(`${name(id)} · ${summary}`);
    }
  }

  if (current.world) {
    const fought = new Set<string>();
    for (const from of bases) {
      const faction = current.cities[from]!.faction!;
      if (fought.has(faction) || faction !== campaign.cities[from]!.faction || border.includes(from)) continue;
      const units = enemyDeployment(current, from);
      if (!units.length) continue;
      const targets = campaignNeighbors(current, from).filter(to =>
        current.cities[to]?.side === 'red' && current.cities[to]?.faction !== faction);
      for (const to of targets.sort((a, b) => citySoldiers(current, a) - citySoldiers(current, b))) {
        const next = resolveRivalExpedition(current, from, to, units);
        if (!next) continue;
        current = next;
        events.push(`${armyName(current, faction)}攻占${name(to)}`);
        fought.add(faction);
        break;
      }
    }
  }

  const attacks = border.flatMap(from => {
    const units = enemyDeployment(current, from);
    return playerTargets(current, from).flatMap(to => {
      const quote = expeditionQuote(current, from, to, units, 'red');
      const defenders = quote.defending.reduce((sum, unit) => sum + unit.troops, 0);
      return !quote.error && defenders <= quote.troops * .8
        ? [{ from, to, units, advantage: quote.troops - defenders }]
        : [];
    });
  }).sort((a, b) => b.advantage - a.advantage);

  const attack = attacks[0];
  if (attack) {
    events.push(`${name(attack.from)}出兵进攻${name(attack.to)}`);
    return launchExpedition({ ...current, enemyLog: events.slice(-8) }, attack.from, attack.to, attack.units, 'red');
  }

  // A quiet rear city can send one ready formation forward and still keep a local reserve.
  for (const from of bases.filter(id => !border.includes(id))) {
    const target = friendlyNeighbors(current, from, 'red').find(id =>
      border.includes(id) && cityGarrison(current, id).length < 2);
    const [unit] = ready(current, from);
    if (!target || !unit || cityGarrison(current, from).length < 2) continue;
    const { next } = campaignEconomyOrder(current, { kind: 'transfer', city: from, general: unit.id, target, food: 0, gold: 0 }, 'red');
    current = next;
    events.push(`${unit.name}由${name(from)}调往${name(target)}协防`);
  }

  if (!events.length) events.push('敌军保留驻军，本月未发起进攻。');
  return { ...current, enemyLog: events.slice(-8) };
}

// When a defense interrupts month-end, only the terminal battle transaction completes it.
export function finishEnemyTurn(campaign: Campaign) {
  if (campaign.active || campaignOutcome(campaign)) return { next: campaign, rows: null };
  return settleMonth(campaign);
}
