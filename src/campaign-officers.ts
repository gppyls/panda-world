import type { CityId } from './campaign';
import type { Campaign } from './campaign-play';
import { generalTemplate } from './scenarios';

const personalities: Record<string, readonly [number, number]> = {
  刘备: [99, 94], 曹操: [96, 89], 袁绍: [91, 82], 孙权: [94, 87],
  关羽: [91, 99], 张飞: [76, 95], 赵云: [91, 97], 诸葛亮: [98, 99],
  吕布: [65, 37], 黄忠: [81, 90], 张辽: [86, 88], 曹仁: [82, 94],
};

const renowned: Partial<Record<string, number>> = {
  刘备: 98, 曹操: 97, 袁绍: 99, 孙权: 93, 孙坚: 93, 董卓: 88, 张角: 94,
  关羽: 96, 张飞: 88, 赵云: 92, 吕布: 97, 诸葛亮: 97, 周瑜: 94, 郭嘉: 89, 荀彧: 93,
};

export function officerStats(id: string, loyalty?: number) {
  const unit = generalTemplate(id)!;
  const [charm, initialLoyalty] = personalities[unit.name] ?? [
    Math.round(35 + unit.command * .36 + unit.intellect * .32),
    63 + Math.floor(roll(unit.name) * 30),
  ];
  const allegiance = loyalty ?? initialLoyalty;
  const capacity = Math.round((50 + charm * .65 + unit.force * .55 + unit.intellect * .45 +
    allegiance * .55 + unit.command * .8) / 10) * 10;
  const renown = renowned[unit.name] ?? Math.round(18 + unit.command * .38 + Math.max(unit.force, unit.intellect) * .31);
  return { charm, loyalty: allegiance, capacity, renown };
}

export function roll(...parts: Array<string | number>) {
  let value = 2166136261;
  for (const char of parts.join('|')) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

export function factionAt(campaign: Campaign, city: CityId) {
  const base = campaign.cities[city];
  return base && base.side !== 'neutral' ? base.faction ?? base.side : undefined;
}

export function factionRuler(campaign: Campaign, faction?: string) {
  return faction ? campaign.rulers?.[faction] ?? updateRulers(campaign)[faction] : undefined;
}

export function armyName(campaign: Campaign, faction?: string) {
  if (!faction) return '未占领';
  const ruler = factionRuler(campaign, faction);
  const name = ruler && generalTemplate(ruler)?.name;
  if (name) return `${name}军`;
  return faction === 'blue' ? '我军' : faction === 'red' ? '敌军' : `${faction}军`;
}

export function updateRulers(campaign: Campaign): Record<string, string> {
  const rulers: Record<string, string> = {};
  const candidates: Record<string, string[]> = {};
  for (const [id, officer] of Object.entries(campaign.troops)) {
    const faction = officer.city && factionAt(campaign, officer.city);
    if (faction && !officer.prisoner && !officer.dead) (candidates[faction] ??= []).push(id);
  }
  const score = (id: string) => {
    const stats = officerStats(id, campaign.troops[id].loyalty);
    return stats.charm + stats.loyalty + generalTemplate(id)!.command;
  };
  for (const [faction, officers] of Object.entries(candidates)) {
    const preferred = campaign.rulers?.[faction] ?? (campaign.world ? `general:${faction}` : faction === 'blue' ? 'b1' : 'r1');
    rulers[faction] = officers.includes(preferred) ? preferred : officers.sort((a, b) => score(b) - score(a) || a.localeCompare(b))[0];
  }
  return rulers;
}

export function prisonerIds(campaign: Campaign, city: CityId) {
  return Object.keys(campaign.troops).filter(id => campaign.troops[id].prisoner?.city === city);
}

export function surrenderTerms(campaign: Campaign, city: CityId, id: string, actor: string) {
  const prisoner = campaign.troops[id];
  const faction = factionAt(campaign, city)!;
  const ruler = factionRuler(campaign, faction);
  const lord = (ruler && generalTemplate(ruler)?.name) || faction;
  const stats = officerStats(id, prisoner.loyalty);
  const persuader = officerStats(actor, campaign.troops[actor].loyalty);
  const skill = (persuader.charm + generalTemplate(actor)!.intellect) / 2;
  const guanYu = generalTemplate(id)?.name === '关羽';
  const resistance = guanYu && lord === '曹操' ? 0.1 : guanYu && lord === '袁绍' ? 0.55 : guanYu ? 0.3 : 1;
  const loss = Math.max(1, Math.round((4 + skill / 14) * resistance));
  const loyalty = Math.max(0, stats.loyalty - loss);
  const chance = Math.max(.01, Math.min(.86, (1 - loyalty / 100) * (.35 + skill / 150))) * resistance;
  return { loyalty, chance };
}

// Narrative exceptions apply only to the matching place, opponent and era.
export function historicalExecution(name: string, captor: string, site: CityId, year: number) {
  return (captor === '曹操' && site === 'xiapi' && year >= 198 && year <= 201 && ['吕布', '高顺', '陈宫'].includes(name)) ||
    (captor === '孙权' && site === 'maicheng' && year >= 219 && year <= 222 && ['关羽', '关平'].includes(name));
}
