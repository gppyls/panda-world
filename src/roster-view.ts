import type { GameApp } from './app';
import { cityInfo, regionCenters, type Region } from './campaign';
import { campaignYear, officerRecord } from './campaign-search';
import { attackRangeLabel, classes, tactics, tacticsFor } from './engine';
import { generalSkills } from './general-skills';
import { novelGeneral, novelGenerals, talentWindow } from './novel-roster';
import { armyName, factionAt, factionRuler, officerStats } from './campaign-officers';

export function drawRoster(app: GameApp) {
  const year = campaignYear(app.campaign);
  const roster = app.rosterRegion ? novelGenerals.filter(general => cityInfo(general.city).region === app.rosterRegion) : novelGenerals;
  const region = app.rosterRegion ?? '全部';

  app.text('武将志', 48, 85, 36, '#f0e3c4', '700');
  app.text(`共 ${novelGenerals.length} 人 · 当前年份 ${year}`, 245, 84, 23, '#d9b575');
  app.button('返回地图', 1030, 46, 202, () => app.showCampaign(), true, false, 54);
  app.box(48, 132, 710, 650, '#1b2d33');
  app.box(778, 132, 454, 650, '#1b2d33');

  const filters = ['全部', ...Object.keys(regionCenters)] as Array<'全部' | Region>;
  filters.forEach((id, i) => {
    app.button(id, 70 + i * 74, 154, 69, () => {
      app.rosterRegion = id === '全部' ? null : id;
      app.rosterName = '';
      app.draw();
    }, true, region === id, 44);
  });
  app.text(`${region} · ${roster.length} 人`, 70, 238, 22, '#dce5de');
  app.paged(`roster:${region}`, roster, 18, 553, 720, (general, i) => {
    const x = 70 + (i % 3) * 222;
    const y = 260 + Math.floor(i / 3) * 68;
    const record = officerRecord(app.campaign, general.name);
    const status = record?.city ? ' · 已招募' : record?.prisoner ? ' · 被俘' : record?.dead ? ' · 阵亡' : record?.fugitive ? ' · 在野' : '';
    app.button((general.displayName ?? general.name) + status, x, y, 212, () => { app.rosterName = general.name; app.draw(); },
      true, app.rosterName === general.name, 56);
  });

  const general = novelGeneral(app.rosterName) ?? roster[0];
  if (!general) return;
  const id = `general:${general.name}`;
  const unit = officerRecord(app.campaign, general.name);
  const { from, through } = talentWindow(general);
  const age = year - general.birthYear;
  const ruler = unit?.city && factionRuler(app.campaign, factionAt(app.campaign, unit.city));
  const stats = officerStats(id, app.campaign.world && ruler === id ? 100 : unit?.loyalty);
  const army = unit?.city ? armyName(app.campaign, factionAt(app.campaign, unit.city)) : '';
  const status = unit?.dead ? '已阵亡' : unit?.prisoner ? `被俘 · ${cityInfo(unit.prisoner.city).name}`
    : unit?.fugitive ? `在野 · 藏身${cityInfo(unit.fugitive).name}`
      : unit?.city ? `已招募 · ${army} · 驻${cityInfo(unit.city).name}` : unit ? '已离队'
        : age < 0 ? '尚未出生' : year < from ? '未满招募年龄' : year > through ? '已过可搜访年代' : '在野 · 可搜访';
  const birth = general.birthYearEstimated ? `约 ${general.birthYear} 年生` : `${general.birthYear} 年生`;
  const ageLabel = age >= 0 && (unit?.city || (!unit && year <= through)) ? ` · 当年${general.birthYearEstimated ? '约' : ''} ${age} 岁` : '';
  const labels = [
    [status, '#d9b575'],
    [`${general.role === '水军' ? '' : `${general.role} · `}${classes[general.classId].label} · 普攻 ${attackRangeLabel(general)}`, '#dce5de'],
    [`武力 ${general.force}    统率 ${general.command}    智力 ${general.intellect}`, '#dce5de'],
    [`魅力 ${stats.charm}    忠诚 ${stats.loyalty}    带兵 ${stats.capacity}`, '#b5c7b8'],
    [birth + ageLabel, '#b5c7b8'],
    [from <= through ? `适龄搜访 ${from}–${through} 年` : '没有适龄搜访时段', '#b5c7b8'],
  ] as const;
  app.text(general.displayName ?? general.name, 804, 211, 37, '#f0e3c4', '700');
  labels.forEach(([label, color], i) => app.text(label, 804, 251 + i * 43, 22, color));
  const skill = generalSkills[general.skill];
  app.box(800, 492, 410, 190, '#24383c', 8);
  app.text(general.signature ?? skill.name, 822, 539, 25, '#efd69b', '700');
  if (general.signature) app.text(skill.name, 822, 577, 20, '#d7cdb1');
  for (let i = 0; i < skill.description.length; i += 17) {
    app.text(skill.description.slice(i, i + 17), 822, 618 + i / 17 * 25, 19, '#dce5de');
  }
  app.text(`战术：${tacticsFor(general).map(action => tactics[action].name).join(' · ')}`, 804, 730, 20, '#e2cb9b', '600');
}
