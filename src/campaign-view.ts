import type { GameApp } from './app';
import { battlefieldInfo } from './battlefield';
import { armyName, factionAt, factionRuler } from './campaign-officers';
import { cityInfo, cityIds, type CityId } from './campaign';
import { CampaignCamera, mapFrame } from './campaign-camera';
import { scenarios } from './scenarios';
import { attackRangeLabel, classes, movementAllowance, tactics, tacticsFor } from './engine';
import { campaignHome, campaignNeighbors, factionColor, campaignOutcome, availableThisMonth, cityCommander, cityGarrison, cityRuler, citySoldiers, citySpirit, expeditionTargets, generalName } from './campaign-play';

import { campaignSlots } from './campaign-storage';
import { equipment, equipmentSlotNames, equipmentSlots } from './equipment';
import { generalSkills } from './general-skills';

const sites = cityIds.map(id => {
  const site = cityInfo(id);
  return { id, ...site, alwaysLabel: site.kind === '城池' || site.kind === '军寨' };
});
const overview = new CampaignCamera();
const labelSize = 17;
const cityLabelWidth = (name: string) => name.length * labelSize + 14;
const widestLabel = Math.max(...sites.filter(site => site.alwaysLabel).map(site => cityLabelWidth(site.mapName)));
// Size the longitude columns for the expanded map, leaving room for labels and hit targets.
const columns = Math.max(1, Math.floor(mapFrame.w / (widestLabel + 13)));
const rowCount = 13;
const columnWidth = mapFrame.w / columns;
const rowHeight = (mapFrame.h - 53) / (rowCount - 1);
const grid = Array.from({ length: columns * rowCount }, (_, i) => ({
  x: mapFrame.x + (i % columns + .5) * columnWidth,
  y: mapFrame.y + 20 + Math.floor(i / columns) * rowHeight,
}));
const positions = new Map<CityId, { x: number; y: number }>();
// Cities take precedence over small landmarks. Everything uses the same positions
// for rendering routes and handling taps, so no landmark can sit under a city label.
const placementOrder = [...sites].sort((a, b) =>
  Number(b.alwaysLabel) - Number(a.alwaysLabel) || a.y - b.y || a.x - b.x);
for (const site of placementOrder) {
  const desired = overview.screen(site.x, site.y);
  let nearest = 0;
  const distance = (point: typeof desired) => (point.x - desired.x) ** 2 + (point.y - desired.y) ** 2;
  for (let i = 1; i < grid.length; i++) {
    if (distance(grid[i]) < distance(grid[nearest])) nearest = i;
  }
  const cell = grid.splice(nearest, 1)[0];
  // Follow the geographic position slightly within each cell without letting labels touch.
  positions.set(site.id, {
    x: cell.x + Math.max(-5, Math.min(5, (desired.x - cell.x) * .22)),
    y: cell.y + Math.max(-4, Math.min(4, (desired.y - cell.y) * .22)),
  });
}
export function position(id: CityId) {
  return positions.get(id)!;
}

const yellowRiver = [[75,319],[171,325],[261,301],[302,225],[376,166],[468,180],[517,262],[503,346],[535,421],[617,390],[720,401],[788,370],[859,361],[948,331],[997,312]];
const yangtze = [[86,1110],[200,984],[255,897],[359,841],[459,799],[540,811],[629,812],[722,825],[802,838],[869,787],[957,817],[1046,754],[1103,712],[1172,670],[1235,675]];
const hanRiver = [[370,531],[447,600],[502,635],[557,662],[619,671],[688,699],[766,733],[846,742],[869,787]];

function drawTerrain(c: CanvasRenderingContext2D) {
  c.fillStyle = '#56684e';
  c.fillRect(0, 0, 1310, 1230);
  c.fillStyle = '#708061';
  c.beginPath();
  c.moveTo(0, 348);
  c.lineTo(322, 338);
  c.lineTo(499, 355);
  c.lineTo(630, 280);
  c.lineTo(1140, 290);
  c.lineTo(1290, 1050);
  c.lineTo(460, 1180);
  c.lineTo(356, 855);
  c.lineTo(459, 607);
  c.lineTo(0, 518);
  c.fill();

  c.fillStyle = '#315757';
  c.beginPath();
  c.moveTo(1150, 0);
  c.bezierCurveTo(1190, 173, 963, 161, 947, 254);
  c.bezierCurveTo(1030, 282, 1055, 308, 1123, 345);
  c.bezierCurveTo(1220, 397, 1156, 494, 1220, 569);
  c.bezierCurveTo(1301, 683, 1284, 784, 1265, 870);
  c.bezierCurveTo(1230, 994, 1026, 1080, 910, 1155);
  c.lineTo(696, 1230);
  c.lineTo(1310, 1230);
  c.lineTo(1310, 0);
  c.fill();

  for (let i = 0; i < 240; i++) {
    const x = 18 + (i * 211) % 1189;
    const y = 40 + (i * 131) % 1098;
    c.fillStyle = i % 2 ? '#819070' : '#657b58';
    c.fillRect(x, y, 4 + i % 4, 2);
  }

  for (const [px, py, count] of [[102,164,5],[232,544,8],[290,740,4],[409,460,5],[570,303,5],[530,898,5],[837,1044,5],[1063,930,5]]) {
    for (let i = 0; i < count; i++) {
      const x = px + i * 19, y = py + (i % 3) * 13;
      c.fillStyle = '#425649';
      c.beginPath();
      c.moveTo(x - 15, y + 12);
      c.lineTo(x, y - 14);
      c.lineTo(x + 17, y + 12);
      c.fill();
      c.fillStyle = '#9eaa8a';
      c.beginPath();
      c.moveTo(x - 6, y - 4);
      c.lineTo(x, y - 14);
      c.lineTo(x + 7, y - 3);
      c.fill();
    }
  }

  const river = (points: number[][], width: number, color: string) => {
    c.beginPath();
    points.forEach(([x, y], i) => i === 0 ? c.moveTo(x, y) : c.lineTo(x, y));
    c.lineWidth = width + 5;
    c.strokeStyle = '#365d58';
    c.stroke();
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  };
  c.lineJoin = 'round';
  river(yellowRiver, 16, '#a49971');
  river(yangtze, 22, '#639895');
  river(hanRiver, 10, '#639895');
}

export function drawHome(app: GameApp) {
  const { ctx: c, campaign } = app;
  c.save();
  c.scale(1280 / 1310, 840 / 1230);
  drawTerrain(c);
  c.restore();
  const shade = c.createLinearGradient(0, 0, 1280, 0);
  shade.addColorStop(0, '#102028');
  shade.addColorStop(.51, '#14262be8');
  shade.addColorStop(1, '#14252c70');
  c.fillStyle = shade;
  c.fillRect(0, 0, 1280, 840);
  app.text('三国小战场', 88, 167, 80, '#f3dfb1', '700');
  const world = campaign.world;
  const title = world ? `${scenarios[world.scenario].title} · ${armyName(campaign, world.player)}` : '新野教学';
  const progress = app.hasCampaignProgress();
  app.text(progress ? `${title} · 第 ${campaign.month} 月 ${campaign.day ?? 1} 日` : '从新野起兵，或选择其他剧本与势力。', 92, 223, 24, '#d2dbbd');
  app.button(progress ? '继续战役' : '开始新野教学', 90, 270, 420, () => app.showCampaign(), true, true, 70);
  app.button('选择剧本', 90, 359, 420, () => app.openScenarios(), true, false, 70);
  app.button('独立战斗', 90, 448, 420, () => app.showBattle(), true, false, 70);
  app.button('系统设置', 90, 537, 420, () => app.openSettings(), true, false, 70);
  app.button('存档与载入', 646, 270, 400, () => app.openCampaignSlots(), true, true, 70);
  app.button('结束游玩', 646, 359, 400, () => app.endPlay(), true, false, 70);
  if (app.campaignNotice) app.text(app.campaignNotice, 93, 663, 19, '#ffbc9f');
}

export function drawCampaignSlots(app: GameApp) {
  app.text('存档与载入', 64, 88, 38, '#f0e3c4', '700');
  app.text('三个手动档案 · 当前战役进度会自动保存', 64, 135, 22, '#b8cbbe');
  app.button('返回', 1040, 46, 192, () => app.closeCampaignSlots(), true, false, 54);
  for (const [index, slot] of campaignSlots.entries()) {
    const y = 173 + index * 181;
    const { entry, unavailable } = app.campaignSlot(slot);
    const saved = entry?.campaign;
    const world = saved?.world;
    const title = world ? `${scenarios[world.scenario].title} · ${armyName(saved!, world.player)}` : '新野教学';
    app.box(64, y, 1152, 154, '#21363c');
    app.text(`档案 ${slot}`, 88, y + 48, 23, '#e0c88c', '600');
    app.text(saved ? title : unavailable ? '档案无法读取' : '空档案', 230, y + 51, 24, '#eadfc1', '600');
    if (saved && entry) {
      const time = new Date(entry.savedAt).toLocaleString('zh-CN', { hour12: false });
      app.text(`第 ${saved.month} 月 · 第 ${saved.day ?? 1} 日${saved.active ? ' · 战斗中' : ''}　${time}`, 230, y + 97, 20, '#b8cbbe');
    }
    app.button(entry || unavailable ? '覆盖存档' : '存入当前进度', 790, y + 54, 192, () => app.saveCampaignSlot(slot), true, false, 51);
    app.button('载入档案', 994, y + 54, 192, () => app.loadCampaignSlot(slot), !!entry, true, 51);
  }
  app.text(app.message, 65, 775, 20, '#e5c994');
}

export function drawCampaign(app: GameApp) {
  const { ctx: c, selectedCity, campaignCamera: camera } = app;
  const picker = app.mapPicker;
  const progress = app.campaign.cities[selectedCity];
  const result = campaignOutcome(app.campaign);
  const near = campaignNeighbors(app.campaign, selectedCity);
  const frame = mapFrame;
  const world = app.campaign.world;
  const scenario = world && scenarios[world.scenario];
  const banner = world && armyName(app.campaign, world.player);
  const title = scenario ? `${scenario.title} · ${banner}` : '新野教学';
  if (picker) {
    app.text(`${cityInfo(picker.from).name} · ${picker.kind === 'transfer' ? '选择移动目的地' : '选择进攻目标'}`, 34, 58, 30, '#f0e3c4', '700');
    app.button('返回', 1081, 26, 162, () => app.closeMapPicker(), true, false, 58);
  } else {
    app.text(title, 34, 58, banner && banner.length > 3 ? 28 : 31, '#f0e3c4', '700');
    const date = `第 ${app.campaign.month} 月 · ${app.campaign.day ?? 1} 日`;
    if (result || app.campaign.active) app.text(date, 499, 60, 23, '#d9b575', '600');
    else app.button(date, 499, 26, 172, () => app.openMonth(), true, false, 58);
    if (result) app.text(result === 'victory' ? '战役胜利' : '战役失败', 695, 60, 23, '#f0d29a', '700');
    else app.button('结束本月', 696, 26, 154, () => app.finishMonth(), !app.campaign.active, false, 58);
    if (app.campaign.report) app.button('最近战报', 868, 26, 130, () => app.openReport(), true, false, 58);
    if (app.campaign.lastMonth) app.button('月报', 1006, 26, 65, () => app.openMonthReport(), true, false, 58);
    app.button('返回首页', 1081, 26, 162, () => app.showHome(), true, false, 58);
  }

  c.save();
  c.beginPath();
  c.rect(frame.x, frame.y, frame.w, frame.h);
  c.clip();
  c.fillStyle = '#263d3f';
  c.fillRect(frame.x, frame.y, frame.w, frame.h);
  for (const section of camera.terrainSections) {
    c.save();
    c.beginPath();
    c.rect(section.screenX, frame.y, section.width, frame.h);
    c.clip();
    c.translate(section.screenX, frame.y);
    c.scale(section.scale, camera.scaleY);
    c.translate(-section.worldX, 0);
    drawTerrain(c);
    c.restore();
  }
  const drawnRoads = cityIds.flatMap(from => app.campaign.cities[from] ?
    campaignNeighbors(app.campaign, from).filter(to => app.campaign.cities[to] && from < to)
      .map(to => [from, to] as const) : []);
  for (const [from, to] of drawnRoads.sort(([a, b], [c, d]) =>
    Number(a === selectedCity || b === selectedCity) - Number(c === selectedCity || d === selectedCity))) {
    const a = position(from), b = position(to);
    const linked = selectedCity === from || selectedCity === to;
    const neighbor = app.campaign.cities[selectedCity === from ? to : from];
    const friendly = progress?.side === 'blue' && neighbor?.side === 'blue';
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.strokeStyle = '#25372cd6';
    c.lineWidth = linked ? 6 : 4;
    c.stroke();
    c.strokeStyle = linked ? (friendly ? '#94dfd4' : '#f4d99a') : '#b9ae87ba';
    c.lineWidth = linked ? 3 : 1.8;
    c.stroke();
  }

  for (const [name, x, y] of [['黄河', 552, 373], ['汉水', 469, 604], ['长江', 488, 858], ['东海', 1234, 473], ['秦岭', 350, 489], ['辽东', 1090, 27]] as const) {
    const point = camera.screen(x, y);
    app.text(name, point.x, point.y, 16, '#d0cf9b96', '600', 'center');
  }

  const visible = sites.map(site => ({...site, ...position(site.id)}))
    .filter(site => site.x >= frame.x + 9 && site.x <= frame.x + frame.w - 9 &&
      site.y >= frame.y + 9 && site.y <= frame.y + frame.h - 9);
  const priority = (id: CityId) => Number(id === selectedCity) * 12 + Number(Boolean(app.campaign.cities[id])) * 4 +
    Number(cityInfo(id).kind === '城池') * 2 + Number(near.includes(id));
  visible.sort((a, b) => priority(b.id) - priority(a.id));

  // Markers stay a consistent size on screen. Label boxes yield to higher-priority places.
  const occupied: Array<{ id: CityId; x: number; y: number; w: number }> = visible
    .filter(site => site.alwaysLabel)
    .map(({id, mapName, x, y}) => {
      const w = cityLabelWidth(mapName);
      return { id, x: x - w / 2, y: y + 8, w };
    });
  for (const {id, x, y, mapName, kind, alwaysLabel} of [...visible].sort((a, b) => Number(a.alwaysLabel) - Number(b.alwaysLabel))) {
    const owner = app.campaign.cities[id]?.side;
    const color = owner ? factionColor(app.campaign, id) : kind === '城池' ? '#e4dab2' : '#d7c894';
    const active = id === selectedCity;
    c.save();
    if (kind !== '城池' && !active) c.globalAlpha = owner ? .82 : .38;
    c.fillStyle = '#253934';
    c.fillRect(x - 7, y - 7, 14, 14);
    c.fillStyle = color;
    if (kind === '城池') {
      c.fillRect(x - 6, y - 5, 12, 11);
      c.fillRect(x - 7, y - 7, 14, 4);
      c.fillStyle = '#263b36';
      c.fillRect(x - 2, y + 1, 4, 5);
    } else {
      c.beginPath();
      c.moveTo(x, y - 6);
      c.lineTo(x + 6, y);
      c.lineTo(x, y + 6);
      c.lineTo(x - 6, y);
      c.fill();
    }
    c.restore();
    if (picker?.targets.has(id)) {
      c.strokeStyle = picker.kind === 'transfer' ? '#94dfd4' : '#ffd37d';
      c.lineWidth = 3;
      c.strokeRect(x - 10, y - 10, 20, 20);
    }
    if (active) {
      c.lineWidth = 2;
      c.strokeStyle = '#ffe0a0';
      c.strokeRect(x - 10, y - 10, 20, 20);
    }
    if (alwaysLabel) {
      const label = occupied.find(box => box.id === id)!;
      app.box(label.x, label.y, label.w, 21, active ? '#243c3b' : '#263932ea', 4);
      app.text(mapName, x, label.y + 17, labelSize, active ? '#ffe0a0' : color, '600', 'center');
      continue;
    }
    if (!active && !picker?.targets.has(id)) continue;
    const size = active ? 18 : 15;
    const w = mapName.length * size + 10;
    const h = 21;
    const positions = [
      {x: x - w / 2, y: y + 9},
      {x: x - w / 2, y: y - 30},
      {x: x + 10, y: y - 10},
      {x: x - w - 10, y: y - 10},
    ];
    const spot = positions.find(label =>
      label.x >= frame.x && label.x + w <= frame.x + frame.w &&
      label.y >= frame.y && label.y + h <= frame.y + frame.h &&
      !occupied.some(o => Math.abs(o.y - label.y) < h + 1 && o.x < label.x + w && o.x + o.w > label.x) &&
      !visible.some(other => other.id !== id && (other.alwaysLabel || other.id === selectedCity) &&
        other.x + 7 > label.x && other.x - 7 < label.x + w && other.y + 7 > label.y && other.y - 7 < label.y + h));
    if (spot) {
      occupied.push({id, ...spot, w});
      app.box(spot.x, spot.y, w, h, active ? '#243c3b' : '#263932dc', 4);
      app.text(mapName, spot.x + w / 2, spot.y + 16, size, active ? '#ffe0a0' : color, '600', 'center');
    }
  }
  c.restore();

  app.addHitArea(frame.x, frame.y, frame.w, frame.h, (x, y) => {
    // Pick the closest marker or its immediately adjacent label.
    const picked = visible.reduce<{id: CityId; distance: number} | null>((best, site) => {
      const distance = Math.hypot(x - site.x, y - site.y);
      return distance < (best?.distance ?? 29) ? { id: site.id, distance } : best;
    }, null);
    const label = occupied.find(box => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + 21);
    const id = label?.id ?? picked?.id;
    if (id) app.inspectCity(id);
  });
  if (picker) {
    app.text('点亮框据点选择目标', 34, 790, 20, '#eadfc1');
    return;
  }
  const home = campaignHome(app.campaign);
  app.button('武将志', 26, 757, 112, () => app.openRoster(), true, false, 54);
  app.button('宝物志', 147, 757, 105, () => app.openTreasureBook(), true, false, 54);
  app.button(`查看${cityInfo(home).name}`, 261, 757, 149, () => app.inspectCity(home), true, false, 54);
  if (selectedCity !== home) {
    app.button(`查看${cityInfo(selectedCity).name}`, 429, 757, 135, () => app.inspectCity(selectedCity), true, false, 54);
  }
  if (app.campaignSaveIssue || app.campaignNotice) {
    app.button('读取存档', 571, 757, 132, () => app.reloadCampaign(), true, false, 54);
  }
  if (app.campaign.active) {
    const active = app.campaign.active;
    const action = active.defense === 'pending' ? '守城配兵' : active.battle.attacker === 'red' ? '继续守城' : '继续战斗';
    app.button(`${action} · ${cityInfo(active.to).name}`,
      877, 757, 370, () => app.resumeExpedition(), app.campaignSaveIssue !== 'conflict', true, 54);
  } else if (!result) {
    app.text('点城池查看详情', 1239, 790, 18, '#c2ceba', 'normal', 'right');
  }
  if (app.campaignNotice) app.text(app.campaignNotice, 28, 832, 17, '#ffb79d');
  app.button('存档', 717, 757, 129, () => app.openCampaignSlots(), true, false, 54);
  if (app.cityDetailsOpen) drawCityPopup(app);
  if (app.monthReportOpen) drawMonthReport(app);
}

function drawMonthReport(app: GameApp) {
  const report = app.campaign.lastMonth;
  if (!report) return;
  app.ctx.fillStyle = '#0c171dbb';
  app.ctx.fillRect(0, 0, 1280, 840);
  app.addHitArea(0, 0, 1280, 840, () => {});
  app.box(94, 112, 1092, 608, '#21363c', 12);
  app.text(`第 ${app.campaign.month} 月开始`, 132, 174, 35, '#f0d29a', '700');
  app.text(`第 ${report.month} 月战局回顾${app.lastActionSummary ? ` · ${app.lastActionSummary}` : ''}`, 132, 215, 20, '#bdcfc0');
  app.button('关闭 ×', 1027, 137, 116, () => app.closeMonthReport(), true, true, 50);
  for (const [column, kind] of (['city', 'officer'] as const).entries()) {
    const x = 131 + column * 519;
    const events = report.events.filter(event => event.kind === kind);
    app.box(x, 246, 499, 428, '#293f43', 8);
    app.text(kind === 'city' ? '城池易主' : '武将变动', x + 18, 287, 23, '#efd29a', '600');
    if (!events.length) app.text('本月无变动', x + 18, 352, 20, '#b5c9bb');
    app.paged(`monthly-${kind}`, events, 6, x + 341, 257, (event, i) => {
      const y = 310 + i * 55;
      app.box(x + 14, y, 471, 47, '#314b4c', 5);
      app.text(event.text, x + 24, y + 30, 18, '#e2ebdc');
    });
  }
}

function drawCityPopup(app: GameApp) {
  const { ctx: c, selectedCity: id, campaign } = app;
  const city = cityInfo(id);
  const progress = campaign.cities[id];
  const engaged = campaign.active?.from === id ? campaign.active.battle.units.filter(unit => unit.side === (campaign.active!.battle.attacker ?? 'blue')) : [];
  const garrison = cityGarrison(campaign, id).filter(unit => !engaged.some(member => member.id === unit.id));
  const terrain = battlefieldInfo(id);
  const near = campaignNeighbors(campaign, id);
  const tint = progress ? factionColor(campaign, id) : '#e4cb90';

  c.fillStyle = '#0c171d91';
  c.fillRect(0, 0, 1280, 840);
  app.addHitArea(0, 0, 1280, 840, () => app.closeCityDetails());
  app.box(122, 102, 1036, 554, '#21363c', 12);
  app.addHitArea(122, 102, 1036, 554, () => {});
  app.box(154, 119, 52, 4, tint, 2);
  app.text(city.name, 156, 172, 41, '#f3dfb6', '700');
  app.button('关闭 ×', 1032, 121, 95, () => app.closeCityDetails(), true, false, 47);
  const faction = factionAt(campaign, id);
  const owner = armyName(campaign, faction);
  app.text(`${city.region} · ${city.kind} · ${owner}`, 157, 209, 21, tint, '600');
  app.text(`地势 · ${terrain.label}`, 157, 241, 21, '#e0c88c', '600');
  app.text(progress ? terrain.note : '此地点是当前剧本的地图标记。', 157, 269, 18, '#b8cbbe');
  const soldiers = progress && citySoldiers(campaign, id);
  const ruler = factionRuler(campaign, faction);
  const localRuler = cityRuler(campaign, id);
  const commander = garrison.find(unit => unit.id === cityCommander(campaign, id));
  const canAppoint = progress?.side === 'blue' && !campaign.active && !campaignOutcome(campaign) && !localRuler;
  const resources = [['金钱', progress?.gold], ['粮食', progress?.food], ['驻军', soldiers]] as const;
  resources.forEach(([label, amount], i) => {
    const x = 156 + i * 146;
    app.box(x, 293, 134, 75, '#2b4547', 7);
    app.text(label, x+67, 318, 16, '#c3d0c1', 'normal', 'center');
    app.text(amount === undefined ? '—' : String(amount), x+67, 352, 26, '#efd29a', '700', 'center');
  });
  if (progress?.side !== 'neutral' && progress) {
    const { morale, support } = citySpirit(progress);
    app.text(`士气 ${morale} · 民心 ${support}`, 156, 398, 20, '#ccd7c4');
    app.text(commander ? `主将 ${commander.name}${localRuler ? ' · 主公' : ''}` : '无留守主将', 156, 427, 21, '#e3c486', '600');
    if (ruler && !localRuler) {
      const seat = campaign.troops[ruler]?.city;
      app.text(`主公 ${generalName(ruler)}${seat ? ` · 驻${cityInfo(seat).name}` : ''}`, 156, 453, 17, '#b8cbbe');
    }
  }
  app.text(engaged.length ? '留守武将' : '驻守武将', 617, 205, 22, '#eadfc1', '600');
  if (!garrison.length) app.text('无驻守武将', 617, 260, 21, '#9eb3aa');
  app.paged(`popup-roster:${id}`, garrison, 6, 985, 182, (unit, i) => {
    const y = 224 + i*47;
    const status = unit.side === 'blue' && !availableThisMonth(campaign, unit.id) ? ' · 已行动' : '';
    app.box(617, y, 511, 41, '#2b4547', 6);
    app.addHitArea(617, y, 511, 41, () => { app.inspectedOfficer = unit.id; app.draw(); });
    app.text(unit.name + status, 634, y+28, 20, '#efdcbc', '600');
    const appoint = canAppoint && unit.id !== commander?.id;
    if (unit.id === commander?.id) app.text(localRuler ? '主公 · 主将' : '主将', 800, y + 27, 17, '#e3c486');
    app.text(`${classes[unit.classId].label} · 上限 ${unit.maxTroops}  ›`, appoint ? 994 : 1110, y+28, 17, '#b5c9bb', 'normal', 'right');
    if (appoint) app.button('任命主将', 1004, y+2, 116, () => app.appointCommander(id, unit.id), true, false, 37);
  });
  app.text(`《三国演义》 第 ${city.chapter} 回`, 156, 568, 17, '#d4bc85', '600');
  app.text(city.description, 156, 596, 16, '#b8cbbe');
  app.text('相邻地点', 617, 533, 21, '#eadfc1', '600');
  app.paged(`popup-near:${id}`, near, 6, 985, 510, (neighbor, i) => {
    app.button(cityInfo(neighbor).name, 617+(i%3)*173, 545+Math.floor(i/3)*47, 163,
      () => app.inspectCity(neighbor), true, false, 42);
  });
  const targets = expeditionTargets(campaign, id);
  if (progress?.side === 'blue' && !campaign.active && !campaignOutcome(campaign)) {
    app.button('城池内政', 156, 470, 186, () => app.openEconomy(id), true, false, 56);
    if (targets.length) {
      const canFight = Boolean(soldiers && garrison.some(unit => availableThisMonth(campaign, unit.id)));
      app.button(canFight ? '出征编队' : '无可出征部队', 354, 470, 223, () => app.openExpedition(id), canFight, true, 56);
    }
  }
  const inspected = garrison.find(unit => unit.id === app.inspectedOfficer);
  if (inspected) drawGarrisonOfficer(app, id, inspected);
}

function drawGarrisonOfficer(app: GameApp, city: CityId, officer: ReturnType<typeof cityGarrison>[number]) {
  app.ctx.fillStyle = '#0c171dbb';
  app.ctx.fillRect(0, 0, 1280, 840);
  app.addHitArea(0, 0, 1280, 840, () => {});
  app.box(185, 130, 910, 550, '#21363c', 12);
  app.text(officer.name, 227, 205, 41, '#f3dfb6', '700');
  app.button('返回城池', 908, 153, 148, () => { app.inspectedOfficer = null; app.draw(); }, true, false, 48);
  app.text(`${cityInfo(city).name} · ${classes[officer.classId].label} · ${availableThisMonth(app.campaign, officer.id) ? '可行动' : '已行动'}`, 228, 245, 22, '#d9c28c');
  app.text(`武力 ${officer.force}　统率 ${officer.command}　智力 ${officer.intellect}`, 228, 298, 22);
  app.text(`魅力 ${officer.charm}　忠诚 ${officer.loyalty}　声望 ${officer.renown}`, 228, 340, 22);
  app.text(`带兵上限 ${officer.maxTroops}　城池驻军 ${citySoldiers(app.campaign, city)}`, 228, 382, 22);
  app.text('出战时从城池驻军分配兵力', 228, 414, 17, '#b8cbbe');
  app.text(`移动 ${movementAllowance(officer)}　普攻 ${attackRangeLabel(officer)}`, 228, 460, 20, '#b8cbbe');
  if (officer.skill) app.text(`特技 · ${generalSkills[officer.skill].name}`, 228, 506, 20, '#e0c88c');
  app.text(`计谋 · ${tacticsFor(officer).map(tactic => tactics[tactic].name).join('、')}`, 228, 550, 20);
  app.text('装备', 654, 249, 25, '#e0c88c', '600');
  equipmentSlots.forEach((slot, i) => {
    const id = officer[slot];
    const item = id ? equipment[id] : undefined;
    const y = 263 + i * 83;
    app.box(642, y, 411, 74, '#2b4547', 7);
    app.text(`${equipmentSlotNames[slot]} · ${item?.name ?? '未装备'}`, 659, y + 30, 21, '#eadfc1', '600');
    if (item) app.text(item.effect, 659, y + 55, 16, '#b8cbbe');
  });
}
