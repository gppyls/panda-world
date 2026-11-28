import { cityIds, cityInfo } from './campaign';
import { armyName, factionAt, factionRuler } from './campaign-officers';
import type { Campaign } from './campaign-play';
import { generalTemplate } from './scenarios';

export type MonthEvent = { kind: 'city' | 'officer'; text: string };

export function recordMonthChanges(before: Campaign, after: Campaign): Campaign {
  const events: MonthEvent[] = [];
  for (const city of cityIds) {
    const previous = factionAt(before, city);
    const current = factionAt(after, city);
    if (previous !== current) events.push({ kind: 'city', text: `${cityInfo(city).name}  ${armyName(before, previous)} → ${armyName(after, current)}` });
  }
  for (const [faction, next] of Object.entries(after.rulers ?? {})) {
    const prior = factionRuler(before, faction);
    if (prior && prior !== next) events.push({ kind: 'officer', text: `${armyName(before, faction)} → ${armyName(after, faction)} · 主公继任` });
  }
  for (const [id, officer] of Object.entries(after.troops)) {
    const previous = before.troops[id];
    if (previous === officer) continue;
    const name = generalTemplate(id)?.name ?? id;
    const faction = officer.city ? factionAt(after, officer.city) : undefined;
    const origin = previous?.city ? factionAt(before, previous.city) : undefined;
    const at = officer.city ? cityInfo(officer.city).name : '';
    let text = '';
    if (officer.dead && !previous?.dead) text = `${armyName(before, origin)}·${name}阵亡`;
    else if (officer.prisoner && !previous?.prisoner) {
      text = `${armyName(before, officer.prisoner.allegiance)}·${name}被俘，关押于${cityInfo(officer.prisoner.city).name}`;
    } else if (officer.fugitive && !previous?.fugitive) {
      text = `${armyName(before, origin)}·${name}逃至${cityInfo(officer.fugitive).name}藏身`;
    } else if (officer.city && previous?.prisoner) {
      text = previous.prisoner.allegiance === faction ? `${armyName(after, faction)}·${name}获释，驻${at}` : `${name}归降${armyName(after, faction)}，驻${at}`;
    } else if (officer.city && (!previous || previous.fugitive)) {
      text = `${name}加入${armyName(after, faction)}，驻${at}`;
    } else if (officer.city && previous?.city && previous.city !== officer.city) {
      const withdrew = factionAt(after, previous.city) !== origin;
      text = `${armyName(after, faction)}·${name}由${cityInfo(previous.city).name}${withdrew ? '撤往' : '进驻'}${at}`;
    }
    if (text) events.push({ kind: 'officer', text });
  }
  return events.length ? { ...after, monthEvents: [...before.monthEvents ?? [], ...events] } : after;
}
