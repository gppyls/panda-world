import { equipment, equipmentIds, equipmentSlots, type EquipmentId, type EquippedItems } from './equipment';
import { freeCities, generalTemplate, lordColor, scenarios, scenarioIds, temporaryPingyuanTestSettings, type ScenarioId } from './scenarios';
import { cityIds, cityInfo, neighboringCities, type CityId } from './campaign';
import { apply, COLS, createGame, parseSave, type Command, type Side, type State } from './engine';
import { battlefieldInfo, battlefieldTiles } from './battlefield';
import { factionAt, factionRuler, historicalExecution, officerStats, roll, updateRulers } from './campaign-officers';
import { recordMonthChanges, type MonthEvent } from './campaign-month';

const templates = createGame().units;
const scenarioCities = cityIds.filter(id => cityInfo(id).setup);
const legacyBattleUnitLimit = 3;
export const battleUnitLimit = 8;
export type RewardChoice = 'gold' | EquipmentId;
type OfficerReward = { general: string; month: number; choice: RewardChoice; before: number; after: number };
export type Development = { level: number; progress: number };
type CityProgress = {
  side: Side | 'neutral';
  faction?: string;
  gold: number;
  food: number;
  population: number;
  soldiers?: number;
  morale?: number;
  support?: number;
  commander?: string;
  lastReward?: OfficerReward;
  lastGoldRewardMonth?: number;
  agriculture: Development;
  commerce: Development;
};
type TroopProgress = EquippedItems & {
  city: CityId | null; troops: number; lastActionMonth: number;
  loyalty?: number; prisoner?: { city: CityId; allegiance: string }; dead?: true; fugitive?: CityId;
};
const initialPopulation: Partial<Record<CityId, number>> = { xinye: 4200, bowang: 2200, wancheng: 6800 };

function initialEconomy(id: CityId) {
  return {
    population: initialPopulation[id] ?? 2000,
    morale: 74,
    support: 76,
    agriculture: { level: 1, progress: 0 },
    commerce: { level: 1, progress: 0 },
  };
}
type Expedition = {
  from: CityId; to: CityId; food: number; gold?: number; unitLimit?: typeof battleUnitLimit;
  defense?: 'pending' | 'deployed'; battle: State;
};
export type Deployment = { id: string; troops: number };
type Loss = { id: string; before: number; after: number };
export type BattleReport = {
  from: CityId;
  to: CityId;
  attacker?: Side;
  unoccupied?: true;
  outcome: 'victory' | 'defeat' | 'retreat';
  food: number;
  gold?: number;
  fallback: CityId | null;
  losses: Loss[];
  occupation?: { arriving: number; local: number; stationed: number };
  fates?: ({ id: string; status: 'captured' | 'dead' | 'released' } |
    { id: string; status: 'escaped'; city: CityId; inHiding?: true })[];
  succession?: { previous: string; next: string }[];
};
export type Campaign = {
  version: 3;
  month: number;
  day?: number;
  enemyLog: string[];
  cities: Partial<Record<CityId, CityProgress>>;
  troops: Record<string, TroopProgress>;
  active: Expedition | null;
  report: BattleReport | null;
  world?: { scenario: ScenarioId; player: string };
  fullWorld?: true;
  mapRevision?: 1;
  finds?: Partial<Record<CityId, { searches: number; candidate?: string }>>;
  inventory?: EquipmentId[];
  rewardedTreasures?: EquipmentId[];
  rulers?: Record<string, string>;
  orderResults?: Record<string, OfficerOrderResult>;
  monthEvents?: MonthEvent[];
  lastMonth?: { month: number; events: MonthEvent[] };
};

export type OfficerOrderResult = {
  city: CityId; month: number; action: string; lines: string[];
};

export function officerOrderResult(campaign: Campaign, id: string, city: CityId) {
  const result = campaign.orderResults?.[id];
  return result?.city === city || campaign.troops[id]?.city === city ? result : undefined;
}

export const campaignSaveKey = 'panda-world.campaign.v1';

const majorGarrisons: Partial<Record<ScenarioId, Record<string, readonly [capital: number, other: number]>>> = {
  dong: { 董卓: [1100, 540], 曹操: [700, 360], 袁绍: [860, 420], 孙坚: [580, 400] },
  guandu: { 曹操: [1300, 680], 袁绍: [1580, 820] },
  chibi: { 曹操: [1620, 660], 孙权: [1120, 580], 刘备: [660, 300] },
};

export function newCampaign(): Campaign {
  const cities: Campaign['cities'] = {};
  const troops: Campaign['troops'] = {};
  for (const id of scenarioCities) {
    const { side, food, gold, units } = cityInfo(id).setup!;
    const stationed = templates.filter(unit => units.includes(unit.id));
    cities[id] = { side, food, gold, soldiers: stationed.reduce((n, unit) => n + unit.troops, 0), ...initialEconomy(id) };
    for (const unit of stationed) {
      troops[unit.id] = { city: id, troops: unit.troops, lastActionMonth: 0 };
    }
  }
  const campaign: Campaign = { version: 3, month: 1, enemyLog: [], cities, troops, active: null, report: null };
  return { ...campaign, rulers: updateRulers(campaign) };
}

export function newWorld(scenario: ScenarioId, player: string): Campaign {
  const setup = scenarios[scenario];
  if (!setup.lords.some(([lord]) => lord === player)) throw new Error('请选择本剧本的势力。');
  const campaign: Campaign = { ...newCampaign(), world: { scenario, player }, fullWorld: true, mapRevision: 1, cities: {}, troops: {} };
  for (const [lord, capital, additional, officers] of setup.lords) {
    const side = lord === player ? 'blue' : 'red';
    const opening = majorGarrisons[scenario]?.[lord];
    for (const [index, id] of [capital, ...additional ?? []].entries()) {
      const soldiers = opening?.[index === 0 ? 0 : 1] ??
        (index === 0 ? ((officers?.length ?? 0) > 0 ? 480 : 240) : index <= (officers?.length ?? 0) ? 240 : 0);
      const testing = side === 'blue' ? temporaryPingyuanTestSettings(scenario, player, id) : undefined;
      campaign.cities[id] = { side, faction: lord, gold: testing?.gold ?? (id === capital ? 600 : 420),
        food: testing?.food ?? 820, soldiers: testing?.soldiers ?? soldiers, ...initialEconomy(id) };
    }
    campaign.troops[`general:${lord}`] = { city: capital, troops: 240, lastActionMonth: 0 };
    const others = officers ?? [];
    others.forEach((name, index) => {
      campaign.troops[`general:${name}`] = { city: additional?.[index] ?? capital, troops: 240, lastActionMonth: 0 };
    });
  }
  populateFreeCities(campaign);
  return { ...campaign, rulers: updateRulers({ ...campaign, rulers: undefined }) };
}

function populateFreeCities(campaign: Campaign) {
  const extra = campaign.world ? freeCities[campaign.world.scenario] : [];
  for (const city of cityIds) {
    const { kind } = cityInfo(city);
    if (!campaign.cities[city] && (kind === '城池' || kind === '军寨' || extra.includes(city))) {
      campaign.cities[city] = neutralCity(city);
    }
  }
}

function neutralCity(city: CityId): CityProgress {
  return { side: 'neutral', gold: 150, food: 300, soldiers: 0, ...initialEconomy(city) };
}

export function campaignHome(campaign: Campaign): CityId {
  if (!campaign.world) return 'xinye';
  const capital = scenarios[campaign.world.scenario].lords.find(([lord]) => lord === campaign.world!.player)![1];
  if (campaign.cities[capital]?.side === 'blue') return capital;
  return cityIds.find(id => campaign.cities[id]?.side === 'blue') ?? capital;
}

export function factionColor(campaign: Campaign, id: CityId) {
  const owner = campaign.cities[id];
  if (!owner?.faction || !campaign.world) return owner?.side === 'blue' ? '#91d8eb' : owner?.side === 'red' ? '#ffa98b' : '#e3dfc7';
  const index = scenarios[campaign.world.scenario].lords.findIndex(([lord]) => lord === owner.faction);
  return lordColor(index);
}

// Connect playable cities along existing routes, passing through unoccupied map landmarks.
export function campaignNeighbors(campaign: Campaign, id: CityId): CityId[] {
  if (!campaign.world || !campaign.cities[id]) return neighboringCities(id);
  const visited = new Set<CityId>([id]);
  const queue: CityId[] = [id];
  const result: CityId[] = [];
  for (const current of queue) {
    for (const next of neighboringCities(current)) {
      if (visited.has(next)) continue;
      visited.add(next);
      if (campaign.cities[next]) result.push(next);
      else queue.push(next);
    }
  }
  return result;
}

export function cityGarrison(campaign: Campaign, id: CityId) {
  const city = campaign.cities[id];
  const ruler = cityRuler(campaign, id);
  const commander = ruler ?? city?.commander;
  return Object.entries(campaign.troops).sort(([a], [b]) => Number(b === commander) - Number(a === commander) ||
    a.localeCompare(b)).flatMap(([key, troop]) => {
    const template = generalTemplate(key);
    if (troop.city !== id || !template || troop.dead || troop.prisoner) return [];
    const { charm, loyalty, capacity, renown } = officerStats(key, troop.loyalty);
    const items: EquippedItems = {};
    for (const slot of equipmentSlots) {
      if (troop[slot]) items[slot] = troop[slot];
    }
    return [{ ...template, ...items, side: city && city.side !== 'neutral' ? city.side : template.side, troops: troop.troops,
      maxTroops: capacity, charm, loyalty: campaign.world && key === ruler ? 100 : loyalty, renown }];
  });
}

function isStationed(campaign: Campaign, city: CityId, id: string) {
  const officer = campaign.troops[id];
  return officer?.city === city && !officer.dead && !officer.prisoner && Boolean(generalTemplate(id));
}

export function cityRuler(campaign: Campaign, city: CityId) {
  const ruler = factionRuler(campaign, factionAt(campaign, city));
  return ruler && isStationed(campaign, city, ruler) ? ruler : undefined;
}

export function cityCommander(campaign: Campaign, city: CityId) {
  const ruler = cityRuler(campaign, city);
  if (ruler) return ruler;
  const assigned = campaign.cities[city]?.commander;
  if (assigned && isStationed(campaign, city, assigned)) return assigned;
  let best: string | undefined;
  let capacity = 0;
  for (const [id, officer] of Object.entries(campaign.troops)) {
    if (!isStationed(campaign, city, id)) continue;
    const score = officerStats(id, officer.loyalty).capacity;
    if (score < capacity || (score === capacity && best && id.localeCompare(best) >= 0)) continue;
    best = id;
    capacity = score;
  }
  return best;
}

export function assignCityCommander(campaign: Campaign, city: CityId, id: string): Campaign {
  const base = campaign.cities[city];
  if (campaign.active || campaignOutcome(campaign) || base?.side !== 'blue' || !isStationed(campaign, city, id)) {
    throw new Error('请选择本城的我军驻将。');
  }
  if (cityRuler(campaign, city)) throw new Error('主公驻城时自动担任主将。');
  return { ...campaign, cities: { ...campaign.cities, [city]: { ...base, commander: id } } };
}

export function forgetCityCommander(city: CityProgress, id: string) {
  if (city.commander === id) delete city.commander;
}

export function cityCapacity(id: CityId) {
  const { kind } = cityInfo(id);
  return kind === '城池' || kind === '军寨' ? 10000 : 4000;
}

export function citySoldiers(campaign: Campaign, id: CityId) {
  // Older saves recorded the garrison as officers' individually assigned soldiers.
  return campaign.cities[id]?.soldiers ?? cityGarrison(campaign, id).reduce((total, unit) => total + unit.troops, 0);
}

export function citySpirit(city: CityProgress) {
  return { morale: city.morale ?? 74, support: city.support ?? 76 };
}

export const lowSpiritThreshold = 40;

export function spiritValue(value: number) {
  return Math.max(0, Math.min(100, value));
}

export function availableThisMonth(campaign: Campaign, id: string) {
  return campaign.troops[id]?.lastActionMonth < campaign.month;
}

export function allPlayerOfficersActed(campaign: Campaign) {
  const stationed = Object.entries(campaign.troops).filter(([, officer]) =>
    officer.city && campaign.cities[officer.city]?.side === 'blue' && !officer.dead && !officer.prisoner);
  return stationed.length > 0 && stationed.every(([id]) => !availableThisMonth(campaign, id));
}

export function campaignOutcome(campaign: Campaign) {
  if (campaign.world ? Object.values(campaign.cities).every(city => city.side === 'blue') : campaign.cities.wancheng?.side === 'blue') return 'victory';
  if (!Object.values(campaign.cities).some(city => city.side === 'blue')) return 'defeat';
  return null;
}

export function expeditionTargets(campaign: Campaign, from: CityId, attacker: Side = 'blue') {
  if (campaignOutcome(campaign) || campaign.cities[from]?.side !== attacker) return [];
  return campaignNeighbors(campaign, from).filter(id => {
    const destination = campaign.cities[id];
    return destination && (attacker === 'red' ? destination.side === 'blue' || destination.side === 'neutral' : destination.side !== 'blue');
  });
}

export function expeditionSupply(troops: number) {
  return { food: Math.ceil(troops / 8), gold: Math.ceil(troops / 16) };
}

export function expeditionQuote(campaign: Campaign, from: CityId, to: CityId, selected: readonly (string | Deployment)[], attacker: Side = 'blue') {
  const garrison = cityGarrison(campaign, from);
  const reserve = citySoldiers(campaign, from);
  let allocated = 0;
  const deployed = garrison.flatMap(unit => {
    const pick = selected.find(entry => (typeof entry === 'string' ? entry : entry.id) === unit.id);
    if (!pick) return [];
    const troops = typeof pick === 'string'
      ? Math.min(unit.maxTroops, Math.ceil(reserve / selected.length), Math.max(0, reserve - allocated))
      : pick.troops;
    allocated += troops;
    return [{ ...unit, troops }];
  });
  const staying = garrison.filter(unit => !deployed.some(member => member.id === unit.id));
  const defending = attacker === 'red' && campaign.cities[to]?.side === 'blue'
    ? defensePlan(campaign, to).suggested : battleDefenders(campaign, to);
  const troops = deployed.reduce((total, unit) => total + unit.troops, 0);
  const { food, gold } = expeditionSupply(troops);
  let error = '';
  if (campaign.active) error = '请先完成当前战斗。';
  else if (!expeditionTargets(campaign, from, attacker).includes(to)) error = '请选择相邻的敌军据点。';
  else if (!deployed.length || selected.length !== deployed.length) error = '请选择至少一支有兵力的部队。';
  else if (deployed.length > battleUnitLimit) error = `每次最多派 ${battleUnitLimit} 支部队。`;
  else if (deployed.some(unit => !availableThisMonth(campaign, unit.id))) error = '所选武将本月已行动。';
  else if (deployed.some(unit => !Number.isSafeInteger(unit.troops) || unit.troops < 1 || unit.troops > unit.maxTroops)) error = '带兵数须大于 0，且不能超过武将上限。';
  else if (troops > reserve) error = '本城可用兵力不足。';
  else if (food > campaign.cities[from]!.food) error = '粮食不足。';
  else if (gold > campaign.cities[from]!.gold) error = '金钱不足。';
  return { deployed, staying, defending, troops, food, gold, remaining: reserve - troops, error };
}

function rankedDefenders(campaign: Campaign, to: CityId, preferCommander = true) {
  const commander = preferCommander ? cityCommander(campaign, to) : undefined;
  return cityGarrison(campaign, to).sort((a, b) => Number(b.id === commander) - Number(a.id === commander) ||
    b.maxTroops - a.maxTroops || a.id.localeCompare(b.id));
}

function battleDefenders(campaign: Campaign, to: CityId, limit: number = battleUnitLimit, preferCommander = true) {
  let reserve = citySoldiers(campaign, to);
  // Keep small garrisons together and use the extra formation slots when enough soldiers are available.
  const slots = Math.min(limit, Math.max(legacyBattleUnitLimit, Math.floor(reserve / 100)));
  const commanders = rankedDefenders(campaign, to, preferCommander).slice(0, slots);
  return commanders.flatMap((unit, i) => {
    const troops = Math.min(unit.maxTroops, Math.ceil(reserve / (commanders.length - i)));
    reserve -= troops;
    return troops > 0 ? [{ ...unit, troops }] : [];
  });
}

export function defensePlan(campaign: Campaign, to: CityId) {
  const reserve = citySoldiers(campaign, to);
  const officers = rankedDefenders(campaign, to);
  const assigned = officers.slice(0, battleUnitLimit);
  const capacity = assigned.reduce((sum, officer) => sum + officer.maxTroops, 0);
  let remaining = Math.min(reserve, capacity);
  const suggested = assigned.map((officer, i) => {
    const troops = Math.min(officer.maxTroops, Math.ceil(remaining / (assigned.length - i)));
    remaining -= troops;
    return { ...officer, troops };
  });
  for (const officer of suggested) {
    const extra = Math.min(remaining, officer.maxTroops - officer.troops);
    officer.troops += extra;
    remaining -= extra;
  }
  return { officers, reserve, capacity, suggested: suggested.filter(unit => unit.troops > 0) };
}

export function defenseQuote(campaign: Campaign, selected: readonly Deployment[]) {
  const active = campaign.active;
  const plan = active ? defensePlan(campaign, active.to) : { officers: [], reserve: 0 };
  const deployed = plan.officers.flatMap(officer => {
    const pick = selected.find(unit => unit.id === officer.id);
    return pick ? [{ ...officer, troops: pick.troops }] : [];
  });
  const troops = deployed.reduce((sum, officer) => sum + officer.troops, 0);
  let error = '';
  if (active?.defense !== 'pending') error = '当前没有待配兵的守城战。';
  else if (!deployed.length || selected.length !== deployed.length) error = '请选择至少一名本城守将。';
  else if (deployed.length > battleUnitLimit) error = `最多可安排 ${battleUnitLimit} 名守将。`;
  else if (deployed.some(officer => !Number.isSafeInteger(officer.troops) || officer.troops < 1 || officer.troops > officer.maxTroops)) {
    error = '守军带兵须大于 0，且不能超过武将上限。';
  } else if (troops > plan.reserve) error = '分配兵力超过本城驻军。';
  return { deployed, troops, remaining: plan.reserve - troops, error };
}

const attackerPositions = [[1,2],[1,4],[2,5],[1,1],[1,6],[2,3],[2,1],[2,7]] as const;
const defenderPositions = [[10,2],[10,4],[9,5],[9,2],[9,4],[10,5],[9,3],[10,3]] as const;

function placeFormations(units: ReturnType<typeof cityGarrison>, positions: typeof attackerPositions | typeof defenderPositions, attacker: Side) {
  const useLegacyPositions = units.every(unit => !unit.id.startsWith('general:') && unit.side === generalTemplate(unit.id)?.side);
  return units.map(({ charm, loyalty, renown, ...unit }, index) => {
    const [x, y] = useLegacyPositions
      ? [attacker === 'red' ? COLS - 1 - unit.x : unit.x, unit.y]
      : positions[index];
    return { ...unit, x, y, startingTroops: unit.troops };
  });
}

function expeditionBattle(to: CityId, attacker: Side, deployed: ReturnType<typeof cityGarrison>, defending: ReturnType<typeof cityGarrison>): State {
  const tiles = battlefieldTiles(to);
  return {
    version: 1, round: 1, side: attacker, winner: defending.length ? null : attacker,
    ...(attacker === 'red' ? { attacker } : {}),
    seed: to === 'bowang' ? 20261125 : 20261126,
    units: [...placeFormations(deployed, attackerPositions, attacker), ...placeFormations(defending, defenderPositions, attacker)],
    tiles,
    log: [attacker === 'red' ? (defending.length ? '敌军来袭，守住据点！' : '城内没有可战守军，敌军占领据点。') :
      defending.length ? battlefieldInfo(to).note : '守方无可战部队，我军接管据点。'],
  };
}

export function launchExpedition(campaign: Campaign, from: CityId, to: CityId, selected: readonly (string | Deployment)[], attacker: Side = 'blue'): Campaign {
  const quote = expeditionQuote(campaign, from, to, selected, attacker);
  if (quote.error) throw new Error(quote.error);
  const source = campaign.cities[from]!;
  const battle = expeditionBattle(to, attacker, quote.deployed, quote.defending);
  const plan = attacker === 'red' && quote.defending.length ? defensePlan(campaign, to) : undefined;
  const defense = plan ? (plan.reserve < plan.capacity ? 'pending' : 'deployed') : undefined;
  const troops = { ...campaign.troops };
  for (const unit of quote.deployed) troops[unit.id] = { ...troops[unit.id], lastActionMonth: campaign.month };
  const next: Campaign = {
    ...campaign,
    troops,
    cities: { ...campaign.cities, [from]: { ...source, soldiers: quote.remaining, food: source.food - quote.food, gold: source.gold - quote.gold },
      [to]: { ...campaign.cities[to]!, soldiers: citySoldiers(campaign, to) } },
    active: { from, to, food: quote.food, gold: quote.gold, unitLimit: battleUnitLimit, battle, ...(defense ? { defense } : {}) },
  };
  return battle.winner ? settle(next, battle, attacker === 'blue' ? 'victory' : 'defeat') : next;
}

export function deployDefense(campaign: Campaign, selected: readonly Deployment[]): Campaign {
  const quote = defenseQuote(campaign, selected);
  if (quote.error) throw new Error(quote.error);
  const active = campaign.active!;
  const units = [...active.battle.units.filter(unit => unit.side === 'red'),
    ...placeFormations(quote.deployed, defenderPositions, 'red')];
  return { ...campaign, active: { ...active, defense: 'deployed', battle: { ...active.battle, units } } };
}

export function resolveRivalExpedition(campaign: Campaign, from: CityId, to: CityId, units: Deployment[]) {
  const source = campaign.cities[from], defender = campaign.cities[to];
  if (source?.side !== 'red' || defender?.side !== 'red' || source.faction === defender.faction) return null;
  const rival = { ...campaign, cities: { ...campaign.cities, [to]: { ...defender, side: 'blue' as const } } };
  const quote = expeditionQuote(rival, from, to, units, 'red');
  if (quote.error) return null;
  const strength = (army: typeof quote.deployed) => army.reduce((sum, unit) =>
    sum + unit.troops * (.55 + (unit.force + unit.command + unit.intellect) / 500), 0);
  const attack = strength(quote.deployed), defense = strength(quote.defending) * 1.24;
  if (attack < defense * 1.12) return null;
  const next = launchExpedition(rival, from, to, units, 'red');
  if (!next.active) return { ...next, report: campaign.report };
  const battle = next.active.battle;
  const ratio = defense / attack;
  const resolved = { ...battle, units: battle.units.map(unit => ({ ...unit, troops: Math.floor(unit.troops *
    (unit.side === 'red' ? 1 - ratio * .43 : .22 + ratio * .18)) })) };
  return { ...settle({ ...next, cities: { ...next.cities, [to]: { ...next.cities[to]!, side: 'red' } } }, resolved, 'defeat'), report: campaign.report };
}

export function campaignCommand(campaign: Campaign, command: Command): Campaign {
  const active = campaign.active;
  if (!active) throw new Error('当前没有战斗。');
  if (active.defense === 'pending') throw new Error('请先确认守城配兵。');
  const battle = apply(active.battle, command);
  if (battle.winner) return settle(campaign, battle, battle.winner === 'blue' ? 'victory' : 'defeat');
  return { ...campaign, active: { ...active, battle } };
}

export function retreatExpedition(campaign: Campaign): Campaign {
  if (!campaign.active) throw new Error('当前没有战斗。');
  if (campaign.active.defense === 'pending') throw new Error('请先确认守城配兵。');
  return settle(campaign, campaign.active.battle, 'retreat');
}

function settle(campaign: Campaign, battle: State, outcome: BattleReport['outcome']): Campaign {
  const { from, to, food, gold } = campaign.active!;
  const attacker = battle.attacker ?? 'blue';
  const captured = attacker === 'blue' ? outcome === 'victory' : outcome !== 'victory';
  const losingCity = campaign.cities[to]!;
  const source = campaign.cities[from]!;
  const attackFaction = factionAt(campaign, from)!;
  const defendFaction = factionAt(campaign, to);
  const fallback = captured && defendFaction
    ? [...campaignNeighbors(campaign, to), ...cityIds].find(id => id !== to && factionAt(campaign, id) === defendFaction) ?? null
    : null;
  const neighboringRefuges = captured && defendFaction && !fallback
    ? campaignNeighbors(campaign, to).filter(id => campaign.cities[id]) : [];
  const refuge = neighboringRefuges.find(id => campaign.cities[id]?.side === 'neutral') ??
    neighboringRefuges.find(id => id !== from) ?? neighboringRefuges[0];
  const troops = { ...campaign.troops };
  const cities = { ...campaign.cities };
  const deployed = battle.units.filter(unit => unit.side === attacker);
  const defenders = battle.units.filter(unit => unit.side !== attacker);
  const initial = (unit: State['units'][number]) => unit.startingTroops ?? troops[unit.id].troops;
  const sum = (units: State['units']) => units.reduce((n, unit) => n + unit.troops, 0);
  const losses = battle.units.map(unit => ({ id: unit.id, before: initial(unit), after: unit.troops }));
  const returning = sum(deployed);
  const sourceSoldiers = citySoldiers(campaign, from) - (gold === undefined ? deployed.reduce((n, unit) => n + initial(unit), 0) : 0);
  const defenderLosses = defenders.reduce((n, unit) => n + initial(unit) - unit.troops, 0);
  const defenseSurvivors = Math.max(0, citySoldiers(campaign, to) - defenderLosses);
  const occupiedGarrison = Math.min(cityCapacity(to), returning + defenseSurvivors);
  const sourceSpirit = citySpirit(source), defenderSpirit = citySpirit(losingCity);
  cities[from] = { ...source, soldiers: Math.min(cityCapacity(from), Math.max(0, sourceSoldiers) + (captured ? 0 : returning)),
    morale: spiritValue(sourceSpirit.morale + (captured ? 5 : -10)) };
  cities[to] = captured ? { ...losingCity, side: attacker, soldiers: occupiedGarrison,
    morale: spiritValue(sourceSpirit.morale + 5), support: spiritValue(defenderSpirit.support - (defendFaction ? 16 : 5)),
    ...(source.faction ? { faction: source.faction } : {}) } :
    { ...losingCity, soldiers: defenseSurvivors, morale: spiritValue(defenderSpirit.morale + 5) };
  if (captured) {
    delete cities[to]!.commander;
    for (const unit of deployed) forgetCityCommander(cities[from]!, unit.id);
  }
  const priorRulers = campaign.rulers ?? updateRulers(campaign);
  const fates: NonNullable<BattleReport['fates']> = [];
  const year = (campaign.world ? scenarios[campaign.world.scenario].year : 208) + Math.floor((campaign.month - 1) / 12);
  function loseOfficer(id: string, allegiance: string, captor: string, captorSide: Side, defending: boolean, returned: CityId | null, remaining: number) {
    const ruler = priorRulers[captor];
    const captorName = ruler ? generalName(ruler) : captor;
    const historical = historicalExecution(generalName(id), captorName, to, year);
    const fatal = captorSide === 'red' ? (historical ? (defending ? .18 : .05) : 0) : defending ? .04 : .012;
    const capture = defending ? (returned ? .34 : .58) : .17;
    const result = roll(campaign.month, from, to, id, battle.seed, battle.round, outcome);
    const officer = troops[id];
    if (result < fatal) {
      troops[id] = { ...officer, city: null, troops: 0, dead: true };
      fates.push({ id, status: 'dead' });
    } else if (result < fatal + capture || (!returned && !refuge)) {
      troops[id] = { ...officer, city: null, troops: 0, prisoner: { city: to, allegiance } };
      fates.push({ id, status: 'captured' });
    } else if (returned) {
      troops[id] = { ...officer, city: returned, troops: remaining };
      if (defending) fates.push({ id, status: 'escaped', city: returned });
    } else if (refuge) {
      troops[id] = { ...officer, city: null, troops: 0, fugitive: refuge };
      fates.push({ id, status: 'escaped', city: refuge, inHiding: true });
    }
  }

  for (const unit of deployed) {
    if (captured || !defendFaction) troops[unit.id] = { ...troops[unit.id], city: captured ? to : from, troops: unit.troops };
    else loseOfficer(unit.id, attackFaction, defendFaction, losingCity.side as Side, false, from, unit.troops);
  }
  for (const unit of cityGarrison(campaign, to)) {
    const remaining = defenders.find(member => member.id === unit.id)?.troops ?? unit.troops;
    if (captured && defendFaction) loseOfficer(unit.id, defendFaction, attackFaction, attacker, true, fallback, 0);
    else troops[unit.id] = { ...troops[unit.id], troops: remaining };
  }
  if (captured) for (const [id, officer] of Object.entries(campaign.troops)) {
    if (officer.prisoner?.city !== to || officer.prisoner.allegiance !== attackFaction) continue;
    const { prisoner, ...rest } = officer;
    troops[id] = { ...rest, city: to, lastActionMonth: campaign.month };
    fates.push({ id, status: 'released' });
  }
  const rulers = updateRulers({ ...campaign, cities, troops });
  const succession = Object.entries(rulers).flatMap(([faction, next]) =>
    priorRulers[faction] && priorRulers[faction] !== next ? [{ previous: priorRulers[faction], next }] : []);
  return recordMonthChanges(campaign, {
    ...campaign, cities, troops, rulers, active: null,
    report: { from, to, food, outcome, fallback, losses, ...(gold !== undefined ? { gold } : {}),
      ...(captured ? { occupation: { arriving: returning, local: defenseSurvivors, stationed: occupiedGarrison } } : {}),
      ...(fates.length ? { fates } : {}), ...(succession.length ? { succession } : {}),
      ...(losingCity.side === 'neutral' ? { unoccupied: true as const } : {}), ...(attacker === 'red' ? { attacker } : {}) },
  });
}

export function generalName(id: string) {
  return generalTemplate(id)?.name ?? id;
}

export function parseCampaign(raw: string): Campaign {
  const decoded = JSON.parse(raw) as Omit<Campaign, 'version'> & { version: number };
  if (decoded?.version === 1) {
    // Version 1 has no calendar. Keep its active battle, ownership and resources.
    decoded.version = 2;
    decoded.month = 1;
    for (const id of scenarioCities) {
      if (decoded.cities?.[id]) Object.assign(decoded.cities[id]!, initialEconomy(id));
    }
    const inBattle = decoded.active?.battle?.units;
    const deployed = new Set(Array.isArray(inBattle) ? inBattle.filter(unit => unit?.side === 'blue').map(unit => unit.id) : []);
    for (const template of templates) {
      const troop = decoded.troops?.[template.id];
      if (troop) troop.lastActionMonth = deployed.has(template.id) ? 1 : 0;
    }
  }
  if (decoded?.version === 2) {
    decoded.version = 3;
    decoded.enemyLog = [];
  }
  const value = decoded as Campaign;
  const fail = () => { throw new Error('战役存档损坏。'); };
  const isAmount = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (value?.version !== 3 || !Array.isArray(value.enemyLog) || value.enemyLog.length > 8 ||
    value.enemyLog.some(line => typeof line !== 'string' || line.length > 100) || !isAmount(value.month) || value.month < 1 || !value.cities || !value.troops) fail();
  if (value.day !== undefined && (!isAmount(value.day) || value.day < 1 || value.day > 30)) fail();
  const world = value.world;
  if (world && (!scenarioIds.includes(world.scenario) ||
    !scenarios[world.scenario].lords.some(([lord]) => lord === world.player))) fail();
  if (world && value.fullWorld === undefined) {
    populateFreeCities(value);
    value.fullWorld = true;
  }
  if (world && value.fullWorld !== true) fail();
  if (world && value.mapRevision === undefined) {
    const addedCities = ['changshan', 'shangdang', 'gucheng', 'yiling', 'xicheng', 'yongchang'] as const;
    for (const id of addedCities) {
      if (!Object.hasOwn(value.cities, id)) value.cities[id] = neutralCity(id);
    }
    value.mapRevision = 1;
  }
  if (world ? value.mapRevision !== 1 : value.mapRevision !== undefined) fail();
  const allowedLords = world ? scenarios[world.scenario].lords.map(([lord]) => lord) : [];
  const expectedCities = world ? Object.keys(newWorld(world.scenario, world.player).cities) as CityId[] : scenarioCities;
  if (Object.keys(value.cities).length !== expectedCities.length) fail();
  if (!world && templates.some(unit => !value.troops[unit.id])) fail();
  const inventory = value.inventory ?? [];
  if (!Array.isArray(inventory) || new Set(inventory).size !== inventory.length || inventory.some(id => !equipmentIds.includes(id))) fail();
  const rewarded = value.rewardedTreasures ?? [];
  if (!Array.isArray(rewarded) || new Set(rewarded).size !== rewarded.length || rewarded.some(id => !inventory.includes(id))) fail();
  const equipped = new Set<EquipmentId>();
  for (const [id, find] of Object.entries(value.finds ?? {})) {
    if (!expectedCities.includes(id as CityId) || !find || !isAmount(find.searches) ||
      (find.candidate !== undefined && (!generalTemplate(find.candidate) || value.troops[find.candidate]))) fail();
  }
  const validDevelopment = (value: Development) => value && Number.isInteger(value.level) &&
    value.level >= 1 && value.level <= 5 && isAmount(value.progress) && value.progress < 100 &&
    (value.level < 5 || value.progress === 0);
  for (const id of expectedCities) {
    const city = value.cities[id];
    if (!city || !['blue', 'red', ...(world ? ['neutral'] : [])].includes(city.side) || !isAmount(city.food) || !isAmount(city.gold) || !isAmount(city.population) || city.population > 10000 ||
      (city.soldiers !== undefined && (!isAmount(city.soldiers) || city.soldiers > cityCapacity(id))) ||
      (city.commander !== undefined && (typeof city.commander !== 'string' || !isStationed(value, id, city.commander))) ||
      [city.morale, city.support].some(value => value !== undefined && (!isAmount(value) || value > 100)) ||
      !validDevelopment(city.agriculture) || !validDevelopment(city.commerce) ||
      (world && (city.side === 'neutral' ? city.faction !== undefined :
        !city.faction || !allowedLords.includes(city.faction) || (city.side === 'blue') !== (city.faction === world.player)))) fail();
    const cashMonth = city?.lastGoldRewardMonth;
    if (cashMonth !== undefined && (!isAmount(cashMonth) || cashMonth < 1 || cashMonth > value.month)) fail();
    const receipt = city?.lastReward;
    if (receipt !== undefined && (!receipt || typeof receipt.general !== 'string' || !value.troops[receipt.general] ||
      !isAmount(receipt.month) || receipt.month < 1 || receipt.month > value.month ||
      !isAmount(receipt.before) || !isAmount(receipt.after) || receipt.before > receipt.after || receipt.after > 100 ||
      (receipt.choice !== 'gold' && !rewarded.includes(receipt.choice)))) fail();
  }
  for (const [id, saved] of Object.entries(value.troops)) {
    const unit = generalTemplate(id);
    if (!unit || !saved || !isAmount(saved.troops) || saved.troops > 400 ||
      !isAmount(saved.lastActionMonth) || saved.lastActionMonth > value.month) fail();
    if (saved.loyalty !== undefined && (!isAmount(saved.loyalty) || saved.loyalty > 100)) fail();
    if (saved.dead !== undefined && (saved.dead !== true || saved.city !== null || saved.prisoner)) fail();
    if (saved.fugitive !== undefined && (saved.city !== null || saved.dead || saved.prisoner || !expectedCities.includes(saved.fugitive))) fail();
    if (saved.prisoner && (saved.city !== null || !expectedCities.includes(saved.prisoner.city) ||
      !factionAt(value, saved.prisoner.city) || factionAt(value, saved.prisoner.city) === saved.prisoner.allegiance ||
      !(world ? allowedLords : ['blue', 'red']).includes(saved.prisoner.allegiance))) fail();
    if (saved.city === null ? saved.troops !== 0 : !expectedCities.includes(saved.city) || value.cities[saved.city]?.side === 'neutral') fail();
    for (const slot of equipmentSlots) {
      const item = saved[slot];
      if (!item) continue;
      if (!inventory.includes(item) || equipment[item].slot !== slot || equipped.has(item)) fail();
      equipped.add(item);
    }
  }
  if (value.rulers !== undefined && (!value.rulers || typeof value.rulers !== 'object' || Array.isArray(value.rulers) ||
    Object.entries(value.rulers).some(([faction, ruler]) => {
      const officer = value.troops[ruler];
      return !officer?.city || officer.dead || officer.prisoner || factionAt(value, officer.city) !== faction;
    }))) fail();
  if (value.orderResults !== undefined && (!value.orderResults || typeof value.orderResults !== 'object' || Array.isArray(value.orderResults) ||
    Object.entries(value.orderResults).some(([id, result]) => !value.troops[id] || !result ||
      !expectedCities.includes(result.city) || !isAmount(result.month) || result.month < 1 || result.month > value.month ||
      typeof result.action !== 'string' || result.action.length < 1 || result.action.length > 12 ||
      !Array.isArray(result.lines) || result.lines.length < 1 || result.lines.length > 3 ||
      result.lines.some(line => typeof line !== 'string' || !line || line.length > 72)))) fail();
  const validEvents = (events: MonthEvent[]) => Array.isArray(events) && events.every(event =>
    event && ['city','officer'].includes(event.kind) && typeof event.text === 'string' && event.text.length > 0 && event.text.length <= 100);
  if (value.monthEvents !== undefined && !validEvents(value.monthEvents)) fail();
  if (value.lastMonth !== undefined && (!value.lastMonth || !isAmount(value.lastMonth.month) ||
    value.lastMonth.month !== value.month - 1 || value.lastMonth.month < 1 || !validEvents(value.lastMonth.events))) fail();
  if (value.active !== null) {
    const { from, to, food, gold, unitLimit, defense, battle } = value.active;
    if (!Array.isArray(battle?.units) || battle.winner !== null ||
      (unitLimit !== undefined && unitLimit !== battleUnitLimit)) fail();
    const limit = unitLimit ?? legacyBattleUnitLimit;
    const attacker = battle.attacker ?? 'blue';
    const attackingGarrison = cityGarrison(value, from);
    const fromCity = value.cities[from], toCity = value.cities[to];
    if (defense !== undefined && (gold === undefined || unitLimit === undefined || attacker !== 'red' || toCity?.side !== 'blue' ||
      (defense !== 'pending' && defense !== 'deployed'))) fail();
    const plan = defense ? defensePlan(value, to) : undefined;
    const defendingGarrison = plan?.suggested ?? (gold === undefined
      ? cityGarrison(value, to).filter(unit => unit.troops > 0).sort((a, b) => b.troops - a.troops || a.id.localeCompare(b.id)).slice(0, legacyBattleUnitLimit)
      : battleDefenders(value, to, limit));
    // A saved expedition can predate the addition of a neutral city along its route.
    const validRoute = world ? fromCity?.side === attacker && toCity && toCity.side !== attacker && toCity.side !== 'neutral'
      : expeditionTargets(value, from, attacker).includes(to);
    if (!validRoute || !isAmount(food)) fail();
    const parsed = parseSave(JSON.stringify(battle), battle.units.length);
    const attackers = parsed.units.filter(unit => unit.side === attacker);
    const defenders = parsed.units.filter(unit => unit.side !== attacker);
    const matches = (actual: State['units'], expected: State['units'], attacking: boolean) => actual.every(actualUnit =>
      expected.some(unit => unit.id === actualUnit.id && equipmentSlots.every(slot => unit[slot] === actualUnit[slot]) &&
        (gold === undefined ? actualUnit.troops <= unit.troops && actualUnit.maxTroops === generalTemplate(unit.id)?.maxTroops :
          actualUnit.maxTroops === unit.maxTroops && (attacking ? Boolean(actualUnit.startingTroops) : actualUnit.startingTroops === unit.troops))));
    const validDefenders = (expected: State['units']) =>
      expected.length > 0 && defenders.length === expected.length && matches(defenders, expected, false);
    const validDefense = defense === 'deployed' && plan && plan.reserve < plan.capacity
      ? matches(defenders, plan.officers, true) &&
        defenders.reduce((sum, unit) => sum + (unit.startingTroops ?? 0), 0) <= plan.reserve
      : validDefenders(defendingGarrison) ||
        (unitLimit === undefined && gold !== undefined && validDefenders(battleDefenders(value, to, legacyBattleUnitLimit, false)));
    if (defense === 'pending' && (!plan || plan.reserve >= plan.capacity || parsed.round !== 1 || parsed.side !== 'red' ||
      parsed.units.some(unit => unit.acted || unit.moved || unit.troops !== unit.startingTroops))) fail();
    if (attackers.length > limit || defenders.length > limit || attackers.some(unit => availableThisMonth(value, unit.id)) ||
      !attackers.some(unit => unit.troops > 0) || !defenders.some(unit => unit.troops > 0) ||
      !matches(attackers, attackingGarrison, true) || !validDefense) fail();
    if (gold === undefined) {
      if (food !== Math.ceil(attackers.reduce((n, unit) => n + value.troops[unit.id].troops, 0) / 10)) fail();
    } else {
      const deployed = attackers.reduce((n, unit) => n + (unit.startingTroops ?? 0), 0);
      const supply = expeditionSupply(deployed);
      if (!fromCity || fromCity.soldiers === undefined || toCity?.soldiers === undefined ||
        deployed + fromCity.soldiers > cityCapacity(from) || !isAmount(gold) || food !== supply.food || gold !== supply.gold) fail();
    }
  }
  if (value.report !== null) {
    const { from, to, outcome, food, gold, fallback, losses, attacker, unoccupied, occupation, fates, succession } = value.report;
    if ((unoccupied !== undefined && (unoccupied !== true || (outcome !== 'victory' && attacker !== 'red'))) || (attacker !== undefined && attacker !== 'red' && attacker !== 'blue') || !expectedCities.includes(from) || !expectedCities.includes(to) || (!world && !campaignNeighbors(value, from).includes(to)) ||
      !['victory', 'defeat', 'retreat'].includes(outcome) || !isAmount(food) || (gold !== undefined && !isAmount(gold)) ||
      (fallback !== null && !expectedCities.includes(fallback)) || !Array.isArray(losses) ||
      losses.length > battleUnitLimit * 2 || losses.some(row => !row || !generalTemplate(row.id) ||
        !isAmount(row.before) || !isAmount(row.after) || row.after > row.before) ||
      (fates !== undefined && (!Array.isArray(fates) || fates.some(fate => !fate || !value.troops[fate.id] ||
        (fate.status === 'escaped' ? !expectedCities.includes(fate.city) || (fate.inHiding !== undefined && fate.inHiding !== true) :
          !['captured', 'dead', 'released'].includes(fate.status))))) ||
      (succession !== undefined && (!Array.isArray(succession) || succession.some(entry => !entry || !value.troops[entry.previous] || !value.troops[entry.next])))) fail();
    if (occupation !== undefined && (!occupation || (attacker === 'red' ? outcome === 'victory' : outcome !== 'victory') ||
      !isAmount(occupation.arriving) || !isAmount(occupation.local) ||
      occupation.stationed !== Math.min(cityCapacity(to), occupation.arriving + occupation.local))) fail();
  }
  return value;
}
