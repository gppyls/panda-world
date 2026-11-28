import type { GameApp } from './app';
import { cityInfo } from './campaign';
import { dailyEconomy, discordTargets, fieldNames, friendlyNeighbors, goldRewardUsed, quoteEconomyOrder, recruitRange, rewardableTreasures, rewardLabel, settleMonth, spiritOrders, transferLimits, transferRoutes, type EconomyOrder } from './campaign-economy';
import { availableThisMonth, cityCapacity, cityCommander, cityGarrison, citySoldiers, citySpirit, generalName, lowSpiritThreshold, officerOrderResult, type RewardChoice } from './campaign-play';
import { drawOrderResult } from './order-result-view';

import { officerStats, prisonerIds } from './campaign-officers';

export const economyOfficersPerPage = 6;

export function drawEconomy(app: GameApp) {
  const order = app.economyOrder!;
  const city = app.campaign.cities[order.city]!;
  const units = cityGarrison(app.campaign, order.city);
  const commander = cityCommander(app.campaign, order.city);
  const [firstTarget] = friendlyNeighbors(app.campaign, order.city);
  const quote = quoteEconomyOrder(app.campaign, order);
  const prisoners = prisonerIds(app.campaign, order.city);
  const { min, max } = recruitRange(app.campaign, order.city, order.general);
  const { morale, support } = citySpirit(city);
  const daily = dailyEconomy(app.campaign, order.city);

  function edit(next: EconomyOrder) {
    if (next.kind === 'transfer') {
      const limit = transferLimits(app.campaign, next.city, next.general);
      next = { ...next, food: Math.min(next.food, limit.food), gold: Math.min(next.gold, limit.gold) };
    }
    app.economyOrder = next;
    app.lastTransferOfficer = '';
    app.message = '';
    app.draw();
  }

  app.text(`${cityInfo(order.city).name} · 城池内政`, 48, 87, 36, '#f0e3c4', '700');
  app.text(`第 ${app.campaign.month} 月 · ${app.campaign.day ?? 1} 日`, 570, 86, 23, '#d9b575');
  app.button('返回城池', 1040, 44, 192, () => app.showCampaign(true), true, false, 54);
  app.button('军械库', 809, 44, 210, () => app.openArmory(order.city), true, false, 54);
  app.box(48, 144, 550, 602, '#1b2d33', 8);
  app.box(620, 144, 612, 602, '#1b2d33', 8);
  const change = (value: number) => value >= 0 ? `+${value}` : String(value);
  const resources = [
    { label:'金钱', value:city.gold, detail:`每日 ${change(daily.income - daily.wages)}` },
    { label:'粮食', value:city.food, detail:`每日 ${change(daily.harvest - daily.upkeep)}` },
    { label:'民间人口', value:city.population, detail:`农业 ${city.agriculture.level} · 商业 ${city.commerce.level}` },
  ];
  resources.forEach(({ label, value, detail }, i) => {
    const x = 76 + i * 165;
    app.box(x, 169, 155, 90, '#263e40', 6);
    app.text(label, x+12, 193, 16, '#b7cbbd');
    app.text(String(value), x+12, 224, 24, '#edcf97', '700');
    app.text(detail, x+12, 248, 14, '#b7cbbd');
  });
  app.text(`驻军 ${citySoldiers(app.campaign, order.city)} / ${cityCapacity(order.city)}`, 76, 285, 18, '#b5c7b8');
  app.text('选择武将或查看最近结果', 76, 310, 22, '#e8dec1', '600');
  app.paged('economy-officers', units, economyOfficersPerPage, 76, 634, (unit, i) => {
    const available = availableThisMonth(app.campaign, unit.id);
    app.button(`${unit.name}${unit.id === commander ? '（主将）' : ''} · 魅 ${unit.charm} · 忠 ${unit.loyalty} · ${available ? '待命' : '已行动'}`,
      76, 323 + i * 50, 494, () => edit({ ...order, general: unit.id }),
      true, order.general === unit.id, 44);
  });
  if (!units.length) app.text('本城没有驻将', 76, 369, 22, '#a8bdb3');
  app.text(`士气 ${morale}/100 · 民心 ${support}/100`, 76, 694, 21,
    morale < lowSpiritThreshold && support < lowSpiritThreshold ? '#f2bea1' : '#e1c693', '600');
  app.text('每名武将每月可执行一次内政、移动或出征。', 76, 725, 19, '#b5c7b8');

  const base = { city: order.city, general: order.general };
  const spirit = order.kind === 'pacify' || order.kind === 'rally';
  app.button('征兵', 648, 169, 98, () => edit({ ...base, kind: 'recruit' }), true, order.kind === 'recruit', 52);
  app.button('开发', 754, 169, 122, () => edit({ ...base, kind: 'develop', field: 'agriculture' }), true, order.kind === 'develop', 52);
  app.button('移动', 884, 169, 128, () => { if (firstTarget) app.pickTransfer({ ...base, kind: 'transfer', target: firstTarget, food: 0, gold: 0 }); }, Boolean(firstTarget), order.kind === 'transfer', 52);
  app.button(`招降 ${prisoners.length}`, 1020, 169, 88, () => edit({ ...base, kind: 'surrender', prisoner: prisoners[0] ?? '' }), true, order.kind === 'surrender', 52);
  app.button('安民整军', 1116, 169, 84, () => edit({ ...base, kind: 'pacify' }), true, spirit, 52);
  app.button('招募人才', 648, 229, 128, () => edit({ ...base, kind: 'recruitTalent' }), true, order.kind === 'recruitTalent', 40);
  app.button('搜寻宝物', 784, 229, 128, () => edit({ ...base, kind: 'searchTreasure' }), true, order.kind === 'searchTreasure', 40);
  const receipt = city.lastReward;
  const alreadyRewarded = goldRewardUsed(app.campaign, order.city);
  app.button('赏赐武将', 920, 229, 156,
    () => edit({ ...base, kind: 'reward', choice: 'gold' }), true, order.kind === 'reward', 40);

  const rivals = discordTargets(app.campaign, order.city);
  if (app.campaign.world) app.button('离间', 1084, 229, 116,
    () => edit({ ...base, kind: 'discord', target: rivals[0] ?? '' }), rivals.length > 0, order.kind === 'discord', 40);

  if (order.kind === 'recruit') {
    app.text(max ? `预计征到 ${min === max ? min : `${min}–${max}`} 兵` : order.general ? '本城暂不可征兵' : '选一名本城武将负责征兵', 650, 300, 27, '#edcf97', '600');
    app.text('人口、民心、士气，以及武将的智力、统率、魅力和声望影响征兵。', 650, 341, 17, '#b5c7b8');
    const officer = units.find(unit => unit.id === order.general);
    if (officer) app.text(`智力 ${officer.intellect} · 统率 ${officer.command} · 魅力 ${officer.charm} · 声望 ${officer.renown}`, 650, 375, 20, '#edcf97');
    app.text('只消耗武将本月行动；入伍后按日消耗钱粮。', 650, 418, 20, '#b5c7b8');
    app.text(`士气和民心都低于 ${lowSpiritThreshold} 时，可能出现逃兵或死亡。`, 650, 460, 19, '#dbbd92');
  } else if (order.kind === 'surrender') {
    app.text(prisoners.length ? '选择本城俘虏' : '本城没有俘虏', 650, 294, 22);
    app.paged(`prisoners:${order.city}`, prisoners, 5, 1058, 271, (id, i) => {
      const loyalty = officerStats(id, app.campaign.troops[id].loyalty).loyalty;
      app.button(`${generalName(id)} · 忠诚 ${loyalty}`, 648, 307 + i * 39, 552,
        () => edit({ ...order, prisoner: id }), true, order.prisoner === id, 35);
    });
  } else if (order.kind === 'develop') {
    for (const [i, field] of (['agriculture', 'commerce'] as const).entries()) {
      const { level, progress } = city[field];
      const x = 648 + i * 280;
      app.button(`${fieldNames[field]} · ${level} 级`, x, 283, 268,
        () => edit({ ...order, field }), true, order.field === field, 54);
      app.text(level === 5 ? '已满级' : `进度 ${progress}/100`, x + 12, 364, 21, '#b5c7b8');
    }
    app.text('开垦增加收粮，招商增加钱收入，两项都会改善民心。', 650, 426, 18, '#b5c7b8');
    app.text('只消耗武将本月行动。', 650, 460, 20, '#b5c7b8');
  } else if (order.kind === 'pacify' || order.kind === 'rally') {
    for (const [i, kind] of (['pacify', 'rally'] as const).entries()) {
      const x = 648 + i * 280;
      const label = kind === 'pacify' ? `民心 ${support}/100` : `士气 ${morale}/100`;
      app.button(`${spiritOrders[kind]} · ${label}`, x, 283, 268, () => edit({ ...base, kind }), true, order.kind === kind, 54);
    }
    app.text('安民提高民心，整军提振驻军士气。', 650, 376, 20, '#b5c7b8');
    app.text(quote.error || `预计 ${quote.summary}`, 650, 439, 19, quote.error ? '#e9bca2' : '#dbe6d6');
  } else if (order.kind === 'recruitTalent' || order.kind === 'searchTreasure') {
    const talent = order.kind === 'recruitTalent';
    app.text(talent ? '访寻在野人才' : '访寻宝物', 650, 332, 27, '#edcf97', '600');
    app.text(talent ? '加入的武将下月可行动。' : '找到的宝物收入军械库，可分配给武将。', 650, 377, 20, '#b5c7b8');
  } else if (order.kind === 'reward') {
    const officer = units.find(unit => unit.id === order.general);
    app.text(officer ? `赏赐${officer.name} · 忠诚 ${officer.loyalty}/100` : '请选择一名本城武将', 650, 309, 25, '#edcf97', '600');
    const choices: RewardChoice[] = ['gold', ...rewardableTreasures(app.campaign)];
    app.paged(`rewards:${order.city}`, choices, 6, 1058, 278, (choice, i) => {
      const x = 648 + (i % 3) * 185;
      app.button(rewardLabel(choice), x, 328 + Math.floor(i / 3) * 49, 170,
        () => edit({ ...order, choice }), choice !== 'gold' || !alreadyRewarded, choice === order.choice, 43);
    });
    if (choices.length === 1) app.text('军械库暂无可赏赐的宝物。', 650, 404, 19, '#b5c7b8');
    app.text('金钱每城每月一次，宝物随时可赏。', 650, 458, 20, '#b5c7b8');
    app.text(quote.error || quote.summary, 650, 491, 19, quote.error ? '#e9bca2' : '#edcf97');
  } else if (order.kind === 'discord') {
    app.text('选择其他势力的武将 · 主公不可离间', 650, 302, 20, '#eadfc1');
    app.paged(`discord:${order.city}`, rivals, 8, 1058, 275, (id, i) => {
      const troop = app.campaign.troops[id];
      const faction = troop.city && app.campaign.cities[troop.city]?.faction;
      app.button(`${generalName(id)} · ${faction ?? ''}军`, 648 + (i % 2) * 280, 322 + Math.floor(i / 2) * 41, 267,
        () => edit({ ...order, target: id }), true, order.target === id, 37);
    });
  } else {
    const routes = transferRoutes(app.campaign, order.city);
    app.text(`目的地 · ${cityInfo(order.target).name}`, 650, 318, 22);
    app.button('到地图更换目的地', 902, 286, 293, () => app.pickTransfer(order), true, false, 46);
    if (units.some(unit => unit.id === order.general)) {
      const limits = transferLimits(app.campaign, order.city, order.general);
      for (const [i, cargo] of (['food', 'gold'] as const).entries()) {
        const x = 648 + i * 280;
        const amount = order[cargo], limit = limits[cargo];
        const set = (value: number) => edit({ ...order, [cargo]: Math.min(limit, Math.max(0, value)) });
        app.text(`${cargo === 'food' ? '粮食' : '金钱'} ${amount} / ${limit}`, x + 2, 406, 22);
        app.button('−50', x, 422, 82, () => set(amount - 50), amount > 0);
        app.button('+50', x + 89, 422, 82, () => set(amount + 50), amount < limit);
        app.button('装满', x + 178, 422, 82, () => set(limit), amount < limit);
      }
      const route = routes.get(order.target)?.map(id => cityInfo(id).name) ?? [];
      const stops = route.length > 5 ? [...route.slice(0, 2), '…', ...route.slice(-2)] : route;
      const label = stops.length ? `路线（${route.length - 1} 段） ${stops.join(' → ')}` : '请选择可达据点。';
      app.text(label, 650, 492, 18, '#b5c7b8');
    }
  }
  const isReward = order.kind === 'reward';
  const resultOfficer = isReward ? receipt?.general ?? '' : app.lastTransferOfficer || order.general;
  const result = isReward ? receipt && { city: order.city, month: receipt.month, action: '赏赐',
    lines: [`获得${rewardLabel(receipt.choice)}${receipt.after > receipt.before ? `，忠诚 +${receipt.after - receipt.before}（${receipt.before} → ${receipt.after}）` : ''}。`] }
    : officerOrderResult(app.campaign, resultOfficer, order.city);
  if (result && !app.message) drawOrderResult(app, resultOfficer, result, 648, 506, 552);
  else {
    const feedback = app.message || (!spirit && !isReward && (quote.error || (order.kind === 'recruit' ? '' : quote.summary)));
    if (feedback) app.text(feedback, 650, 563, 20, app.message || quote.error ? '#f2bea1' : '#d5e2d0');
  }
  app.button('确认执行', 648, 615, 552, () => app.confirmEconomyOrder(), !quote.error, true, 61);
}

export function drawMonth(app: GameApp) {
  const rows = settleMonth(app.campaign).rows;
  const month = app.campaign.month;
  const day = app.campaign.day ?? 1;
  app.text(`第 ${month} 月 · 第 ${day} 日 · 剩余日结预览`, 48, 87, 36, '#f0e3c4', '700');
  app.button('返回地图', 1040, 44, 192, () => app.showCampaign(), true, false, 54);
  app.box(48, 144, 1184, 546, '#1b2d33');
  const columns = [
    ['据点', 84], ['收入', 280], ['军饷', 432], ['收粮', 582], ['军粮', 730], ['增人口', 878], ['驻军增减', 1030],
  ] as const;
  columns.forEach(([label, x]) => app.text(label, x, 210, 22, '#e8dec1', '600'));
  app.paged('month-cities', rows, 5, 1065, 155, (row, i) => {
    const y = 231 + i * 67;
    app.box(72, y, 1136, 59, '#24383c', 6);
    const values = [cityInfo(row.id).name, `+${row.income}`,
      row.wagesPaid === row.wages ? `−${row.wagesPaid}` : `${row.wagesPaid}/${row.wages}`, `+${row.harvest}`,
      row.paid === row.upkeep ? `−${row.paid}` : `${row.paid}/${row.upkeep}`, `+${row.populationGain}`, row.gained || row.lost ? `+${row.gained} / −${row.lost}` : '—'];
    values.forEach((value, index) => app.text(value, columns[index][1], y + 37, index === 6 ? 19 : 23,
      index === 0 ? row.side === 'blue' ? '#91d8eb' : row.side === 'neutral' ? '#e3dfc7' : '#ffa98b' : '#dce5de'));
  });
  app.text(app.message || '敌军先行动。若遭反攻，守城战结束后结算。', 76, 649, 18, app.message ? '#f2bea1' : '#e1bc90');
  app.button('推进一天', 648, 727, 206, () => app.nextDay(), day < 30, false, 64);
  app.button('结束本月', 883, 727, 349, () => app.finishMonth(), true, true, 64);
}
