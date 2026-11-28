import type { GameApp } from './app';
import { battlefieldInfo } from './battlefield';
import { cityInfo } from './campaign';
import { armyName, factionAt } from './campaign-officers';
import { campaignOutcome, availableThisMonth, battleUnitLimit, cityGarrison, citySoldiers, defensePlan, defenseQuote, expeditionQuote, generalName } from './campaign-play';
import { attackRangeLabel, classes, movementAllowance } from './engine';

function drawFormationRows(app: GameApp, officers: ReturnType<typeof cityGarrison>, selected: Map<string, number>,
  inReserve: number, suggested: number, defending = false) {
  app.paged('deployment-units', officers, battleUnitLimit, 608, 174, (unit, i) => {
    const y = 228 + i * 49;
    const count = selected.get(unit.id) ?? 0;
    const picked = count > 0;
    const available = defending || availableThisMonth(app.campaign, unit.id);
    const maximum = Math.min(unit.maxTroops, inReserve + count);
    const status = picked ? '✓ 出战' : available ? '留守' : '已行动';
    const choose = (troops: number) => {
      if (troops > 0) selected.set(unit.id, troops);
      else selected.delete(unit.id);
      app.message = '';
      app.draw();
    };
    app.button(`${status}  ${unit.name} · ${count}/${unit.maxTroops}`, 76, y, 306,
      () => choose(picked ? 0 : Math.min(maximum, suggested)),
      available && (picked || (selected.size < battleUnitLimit && maximum > 0)), picked, 43);
    if (picked) {
      const adjust = (delta: number) => choose(Math.max(1, Math.min(maximum, count + delta)));
      for (const [index, delta] of [-50, -1, 1, 50].entries()) {
        app.button(delta > 0 ? `+${delta}` : `−${-delta}`, 392 + index * 91, y, 84,
          () => adjust(delta), delta > 0 ? count < maximum : count > 1, false, 43);
      }
    } else app.text(`${classes[unit.classId].label} · 移动 ${movementAllowance(unit)} · 普攻 ${attackRangeLabel(unit)}`, 400, y + 28, 19, '#b7c9ba');
  });
}

export function drawExpedition(app: GameApp) {
  const draft = app.expedition!;
  const source = cityInfo(draft.from).name;
  const target = cityInfo(draft.to).name;
  const terrain = battlefieldInfo(draft.to);
  const quote = expeditionQuote(app.campaign, draft.from, draft.to, [...draft.selected].map(([id, troops]) => ({ id, troops })));
  const inReserve = quote.remaining;
  const reserve = citySoldiers(app.campaign, draft.from);
  const available = app.campaign.cities[draft.from]!.food;

  app.text(`出征编队 · ${source} → ${target}`, 48, 87, 36, '#f0e3c4', '700');
  app.button('返回城池', 1040, 44, 192, () => app.showCampaign(true), true, false, 54);
  app.box(48, 144, 730, 648, '#1b2d33');
  app.text(`分配出战兵力 · 本城 ${reserve} 兵`, 76, 196, 25, '#e8dec1', '600');
  const officers = cityGarrison(app.campaign, draft.from);
  const ready = officers.filter(unit => availableThisMonth(app.campaign, unit.id)).length;
  const suggested = Math.ceil(reserve / Math.max(1, Math.min(battleUnitLimit, ready)));
  drawFormationRows(app, officers, draft.selected, inReserve, suggested);
  if (inReserve === 0) app.text('本次出征后，城中没有剩余士兵。', 836, 450, 18, '#e8b58c');
  app.text(`守军 ${quote.defending.length} 队 · ${quote.defending.reduce((n, unit) => n + unit.troops, 0)} 兵`, 76, 652, 23, '#ffa98b');
  const defenders = quote.defending.map(unit => unit.name);
  const noDefenders = app.campaign.cities[draft.to]?.side === 'neutral' ? '无人占领，抵达后直接接管' : '守方无可战部队';
  app.text(defenders.slice(0, 4).join('、') || noDefenders, 76, 685, 21, '#c7d6c9');
  if (defenders.length > 4) app.text(defenders.slice(4).join('、'), 76, 713, 21, '#c7d6c9');
  app.text(`战场 · ${terrain.label}`, 76, 750, 21, '#e9d0a1', '600');
  app.text(terrain.note, 76, 777, 18, '#b7c9be');

  app.box(806, 144, 426, 570, '#1b2d33');
  app.text('出征预览', 836, 196, 25, '#e8dec1', '600');
  const figures = [
    `出战    ${quote.deployed.length} / ${battleUnitLimit} 队 · ${quote.troops} 兵`,
    `留守    ${inReserve} 兵`,
    `军粮    ${quote.food} · 余 ${available - quote.food}`,
    `军费    ${quote.gold} · 余 ${app.campaign.cities[draft.from]!.gold - quote.gold}`,
  ];
  figures.forEach((line, i) => app.text(line, 836, 255 + i * 48, 24, '#d9e3d6'));
  app.button('到地图更换目标', 836, 483, 366, () => app.openExpedition(draft.from), true, false, 46);
  app.text(app.message || quote.error, 836, 581, 17, '#ffb79d');
  app.button(app.campaign.cities[draft.to]?.side === 'neutral' ? '出兵占领' : '确认出征', 836, 609, 366, () => app.confirmExpedition(), !quote.error, true, 64);
}

export function drawDefense(app: GameApp) {
  const active = app.campaign.active!;
  const plan = defensePlan(app.campaign, active.to);
  const selected = app.defenseDraft;
  const quote = defenseQuote(app.campaign, [...selected].map(([id, troops]) => ({ id, troops })));
  const attackers = active.battle.units.filter(unit => unit.side === 'red');
  const terrain = battlefieldInfo(active.to);

  app.text(`守城配兵 · ${cityInfo(active.to).name}`, 48, 87, 36, '#f0e3c4', '700');
  app.button('返回地图', 1040, 44, 192, () => app.showCampaign(), true, false, 54);
  app.box(48, 144, 730, 620, '#1b2d33');
  app.text(`本城驻军 ${plan.reserve} 兵 · 建议编队上限 ${plan.capacity}`, 76, 196, 23, '#e8dec1', '600');
  drawFormationRows(app, plan.officers, selected, quote.remaining, plan.reserve, true);
  app.text('点武将可取消或加入守军，再用右侧按钮调整兵力。', 76, 665, 19, '#b5c7b8');
  app.text(`战场 · ${terrain.label}`, 76, 715, 20, '#e9d0a1', '600');

  app.box(806, 144, 426, 620, '#1b2d33');
  app.text(`${cityInfo(active.from).name}敌军来袭`, 836, 196, 25, '#e8dec1', '600');
  app.text(`敌军 ${attackers.length} 队 · ${attackers.reduce((sum, unit) => sum + unit.troops, 0)} 兵`, 836, 251, 24, '#ffa98b');
  app.text(`已分配 ${quote.deployed.length} 队 · ${quote.troops} 兵`, 836, 322, 24, '#d9e3d6');
  app.text(`城内预备兵 ${quote.remaining} 兵`, 836, 370, 24, '#d9e3d6');
  app.button('恢复建议配兵', 836, 468, 366, () => app.resumeExpedition(), true, false, 55);
  app.text(app.message || quote.error, 836, 581, 17, '#ffb79d');
  app.button('确认守城', 836, 609, 366, () => app.confirmDefense(), !quote.error, true, 64);
}

export function drawBattleReport(app: GameApp) {
  const report = app.campaign.report!;
  const victorious = report.outcome === 'victory';
  const defense = report.attacker === 'red';
  const title = report.unoccupied ? '据点接管' : defense ? (victorious ? '守城成功' : '据点失守')
    : victorious ? '战斗胜利' : report.outcome === 'retreat' ? '主动撤退' : '战斗失利';
  app.text(title, 48, 83, 38, victorious ? '#f2d596' : '#ffb79d', '700');
  app.text(`${cityInfo(report.from).name} → ${cityInfo(report.to).name}`, 48, 123, 23);
  app.box(48, 152, 758, 582, '#1b2d33');
  app.text('武将', 78, 207, 22, '#e8dec1', '600');
  app.text('出战兵力', 350, 207, 20, '#a8bdb3', 'normal', 'right');
  app.text('剩余兵力', 546, 207, 20, '#a8bdb3', 'normal', 'right');
  app.text('战斗损失', 766, 207, 20, '#a8bdb3', 'normal', 'right');
  app.paged('report-losses', report.losses, battleUnitLimit, 638, 677, ({id, before, after}, i) => {
    const y = 231 + i * 53;
    app.box(72, y, 710, 47, '#24383c', 6);
    app.text(generalName(id), 87, y + 31, 22, app.campaign.cities[app.campaign.troops[id]?.city ?? report.to]?.side === 'blue' ? '#91d8eb' : '#e8d7b7');
    app.text(String(before), 350, y + 31, 22, '#dce5de', 'normal', 'right');
    app.text(String(after), 546, y + 31, 22, '#dce5de', 'normal', 'right');
    app.text(String(before - after), 766, y + 31, 22, '#ffa98b', 'normal', 'right');
  });

  app.box(832, 152, 400, 582, '#1b2d33');
  const destination = cityInfo(report.to).name;
  const owner = armyName(app.campaign, factionAt(app.campaign, report.to));
  app.text(`${destination}由${owner}控制`, 858, 213, 26, '#f0d29a', '700');
  app.text(`${defense ? '敌军' : '我军'}耗粮 ${report.food} · 军费 ${report.gold ?? 0}`, 858, 273, 22);
  if (defense) {
    const result = victorious ? '敌军败退，我军守住据点。'
      : report.occupation ? `${cityInfo(report.from).name}攻占了据点。`
        : report.fallback ? `我军退往${cityInfo(report.fallback).name}。` : '我军无城可退，余部解散。';
    app.text(result, 858, 325, 21);
    if (!report.occupation) app.text(`${cityInfo(report.from).name}发起进攻`, 858, 373, 19, '#ffa98b');
  } else {
    app.text(victorious ? `出战武将已进驻${destination}` : `余部已返回${cityInfo(report.from).name}`, 858, 325, 21);
    if (victorious && !report.unoccupied && !report.occupation) app.text(report.fallback ? `撤退部队可退往${cityInfo(report.fallback).name}。` : '当地守军已经瓦解。', 858, 373, 21);
  }
  if (report.occupation) {
    const { arriving, local, stationed } = report.occupation;
    const limit = stationed < arriving + local ? ' · 已达驻军上限' : '';
    app.text(`新驻军 ${stationed} 兵${limit}`, 858, 365, 21, '#f0d29a');
    app.text(`攻方余兵 ${arriving} ＋ 城内余兵 ${local}`, 858, 395, 18, '#b8cbbe');
  }
  const result = campaignOutcome(app.campaign);
  if (result) app.text(result === 'victory' ? app.campaign.world ? '战役胜利 · 已统一据点' : '战役胜利 · 已攻取宛城' : '战役失败 · 最后一城失守', 858, 431, 23, '#f0d29a', '700');
  const fates = [...(report.fates ?? []).map(event => event.status === 'escaped'
    ? `${generalName(event.id)}${event.inHiding ? '逃至' : '撤往'}${cityInfo(event.city).name}${event.inHiding ? '藏身' : ''}`
    : `${generalName(event.id)}${{ captured: '被俘', dead: '阵亡', released: '获释' }[event.status]}`),
    ...(report.succession ?? []).map(event => `${generalName(event.next)}接替${generalName(event.previous)}为主公`)];
  app.paged('report-fates', fates, 5, 1038, 447, (line, i) => app.text(line, 858, 494 + i * 30, 19, '#e8c391'));
  app.button('返回战役地图', 858, 632, 348, () => app.closeReport(), true, true, 62);
}
