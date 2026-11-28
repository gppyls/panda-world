import { type Unit,type Pos,type Command,createGame,apply,reachable,key,at,alive,canTarget,classes,tactics,tacticCost,tacticEffect,tacticsFor,actionRange,attackRangeLabel,inActionRange,type TargetAction,movementAllowance,movementRoute,parseSave,strategyCapacity,strategyRecovery,COLS,ROWS } from './engine';
import { battlefieldInfo, terrainInfo } from './battlefield';
import { attackForecast, damageMarkers, type BattleCue, type DamageMarker } from './battle-feedback';
import { nextAI } from './ai';
import { cityInfo, startCity, type CityId, type Region } from './campaign';
import { CampaignCamera } from './campaign-camera';
import { drawCampaign, drawHome, drawCampaignSlots } from './campaign-view';
import { allPlayerOfficersActed, assignCityCommander, campaignHome, newWorld, campaignOutcome, availableThisMonth, cityGarrison, campaignCommand, deployDefense, expeditionTargets, launchExpedition, newCampaign, officerOrderResult, retreatExpedition, type Campaign } from './campaign-play';
import { drawBattleReport, drawDefense, drawExpedition } from './expedition-view';
import { advanceDay, campaignEconomyOrder, transferRoutes, type EconomyOrder } from './campaign-economy';
import { drawEconomy, drawMonth, economyOfficersPerPage } from './economy-view';
import { beginEnemyTurn, finishEnemyTurn } from './campaign-enemy';
import { generalSkills } from './general-skills';
import { novelGeneral } from './novel-roster';
import { drawRoster } from './roster-view';
import { drawScenarioPicker } from './scenario-view';
import { drawSearch } from './search-view';
import { drawTreasureBook, type TreasureStatus } from './treasure-book-view';
import { type ScenarioId } from './scenarios';
import { equipOfficer } from './campaign-search';
import type { EquipmentCategory, EquipmentId } from './equipment';
import { CampaignSaveError, CampaignStorage, type CampaignSlot } from './campaign-storage';
export type Storage={get:(key:string)=>string|null;set:(key:string,value:string)=>void};
export type Surface={canvas:HTMLCanvasElement;storage:Storage;width:number;height:number;pixelRatio:number;playCue?:(cue:BattleCue)=>void};
const W=1280,H=840,CELL=77,BX=28,BY=116,SW=COLS*CELL,SH=ROWS*CELL,PANEL=972;
const actionColors: Record<TargetAction, readonly [fill: string, border: string]> = {
 attack: ['#f28e4f42','#ffc88e'], fire: ['#e2744c54','#ffaf86'], ambush: ['#7eae635b','#bfe888'],
 rockfall: ['#e4ca775d','#fde197'], flood: ['#50bdd45f','#92e6ff'], inspire: ['#e7c36050','#f6d784'],
};
const SAVE='panda-world.battle.v1',BACKUP=SAVE+'.backup';
type Button={x:number;y:number;w:number;h:number;label:string;enabled:boolean;run:(x:number,y:number)=>void};
type Modal={title:string;body:string;accept:()=>void;route?:Pos[]};
export class GameApp{
 screen: 'home' | 'campaign' | 'battle' | 'expedition' | 'defense' | 'report' | 'economy' | 'month' | 'scenarios' | 'search' | 'roster' | 'treasures' | 'settings' | 'saves' | 'exit' = 'home';
 campaign = newCampaign();
 campaignNotice = '';
 scenarioChoice: ScenarioId = 'yellow';
 lordChoice = '张角';
 searchOfficer = '';
 rosterName = '';
 rosterRegion: Region | null = null;
 treasureId: EquipmentId | null = null;
 treasureCategory: EquipmentCategory | null = null;
 treasureStatus: TreasureStatus = 'all';
 treasureFromArmory = false;

 openRoster() {
  this.screen = 'roster';
  this.draw();
 }

 openTreasureBook(fromArmory = false) {
  this.treasureFromArmory = fromArmory;
  this.screen = 'treasures';
  this.draw();
 }

 closeTreasureBook() {
  if (this.treasureFromArmory) {
   this.screen = 'search';
   this.draw();
  } else this.showCampaign();
 }

 private pages: Record<string, number> = {};

 paged<T>(key: string, list: T[], size: number, x: number, y: number, render: (item: T, index: number) => void) {
  const max = Math.max(0, Math.ceil(list.length / size) - 1);
  const page = Math.min(max, this.pages[key] ?? 0);
  list.slice(page * size, (page + 1) * size).forEach(render);
  if (max === 0) return;
  this.button('‹', x, y, 44, () => { this.pages[key] = page - 1; this.draw(); }, page > 0, false, 30);
  this.text(`${page + 1}/${max + 1}`, x + 69, y + 22, 16, '#b3c8bd', 'normal', 'center');
  this.button('›', x + 96, y, 44, () => { this.pages[key] = page + 1; this.draw(); }, page < max, false, 30);
 }

 hasCampaignProgress() {
  const state = this.campaign;
  return Boolean(state.world || state.month > 1 || (state.day ?? 1) > 1 || state.active || state.report || state.finds ||
   Object.values(state.cities).some(city => city.commander || city.lastReward) ||
   Object.values(state.troops).some(unit => unit.lastActionMonth > 0));
 }

 private saveReturn: 'home' | 'campaign' = 'home';
 inspectedOfficer: string | null = null;

 openCampaignSlots() {
  this.saveReturn = this.screen === 'campaign' ? 'campaign' : 'home';
  this.message = '';
  this.screen = 'saves';
  this.draw();
 }

 closeCampaignSlots() {
  this.message = '';
  this.screen = this.saveReturn;
  this.draw();
 }

 campaignSlot(slot: CampaignSlot) {
  try {
   return { entry: this.campaignStorage.readSlot(slot), unavailable: false };
  } catch {
   return { entry: null, unavailable: true };
  }
 }

 saveCampaignSlot(slot: CampaignSlot) {
  const save = () => {
   try {
    this.campaignStorage.saveSlot(slot, this.campaign);
    this.message = `已存入档案 ${slot}。`;
   } catch {
    this.message = '无法写入本机档案。';
   }
   this.draw();
  };
  const { entry, unavailable } = this.campaignSlot(slot);
  if (entry || unavailable) this.ask(`覆盖档案 ${slot}？`, '此档案原有的进度将被替换。', save);
  else save();
 }

 loadCampaignSlot(slot: CampaignSlot) {
  this.ask(`载入档案 ${slot}？`, '载入后将替换当前的自动存档。', () => {
   try {
    const entry = this.campaignStorage.readSlot(slot);
    if (!entry) throw new Error('此档案为空。');
    this.commitCampaign(entry.campaign);
    this.selectedCity = entry.campaign.active?.from ?? campaignHome(entry.campaign);
    this.pages = {};
    this.resetNavigation();
    this.cityDetailsOpen = false;
    this.screen = 'campaign';
   } catch (error) {
    this.message = error instanceof Error ? error.message : '无法载入档案。';
   }
   this.draw();
  });
 }

 endPlay() {
  this.ask('结束游玩？', '下次可从首页继续已保存的进度。', () => {
   this.resetNavigation();
   this.screen = 'exit';
   this.draw();
  });
 }

 openScenarios() {
  this.screen = 'scenarios';
  this.message = '';
  this.draw();
 }

 startScenario(id?: ScenarioId, lord?: string) {
  const start = () => {
   try {
    this.commitCampaign(id && lord ? newWorld(id, lord) : newCampaign());
    this.selectedCity = campaignHome(this.campaign);
    this.pages = {};
    this.showCampaign();
   } catch (error) {
    this.message = error instanceof Error ? error.message : '无法开始剧本。';
    this.draw();
   }
  };
  if (this.hasCampaignProgress()) {
   this.ask('开始新剧本？', '新剧本将写入当前战役存档位置。', start);
  } else start();
 }

 openArmory(id: CityId) {
  this.selectedCity = id;
  this.searchOfficer = cityGarrison(this.campaign, id).find(unit => availableThisMonth(this.campaign, unit.id))?.id
   ?? cityGarrison(this.campaign, id)[0]?.id ?? '';
  this.message = '';
  this.screen = 'search';
  this.draw();
 }

 equipFromArmory(item: EquipmentId) {
  try {
   const result = equipOfficer(this.campaign, this.selectedCity, this.searchOfficer, item);
   this.commitCampaign(result.next);
   this.message = result.message;
  } catch (error) {
   this.message = error instanceof Error ? error.message : '操作失败。';
  }
  this.draw();
 }

 private markers: DamageMarker[] = [];
 soundEnabled = true;
 private fasterEnemy = false;
 private terrainHints = true;

 openSettings() {
  this.screen = 'settings';
  this.draw();
 }

 private changePreference(key: string, enabled: boolean) {
  try { this.surface.storage.set(key, enabled ? 'on' : 'off'); } catch { /* This session can still use the setting. */ }
  this.draw();
 }

 private drawSettings() {
  this.text('系统设置', 48, 87, 37, '#f0e3c4', '700');
  this.button('返回首页', 1037, 43, 196, () => this.showHome(), true, true, 60);
  this.box(48, 146, 1184, 525, '#1b2d33', 10);
  const options = [
   { name:'音效', detail:'移动、交战和鼓舞的声音', value:this.soundEnabled ? '开启' : '关闭', change:() => this.toggleSound() },
   { name:'敌军行动', detail:'调整电脑出招之间的等待时间', value:this.fasterEnemy ? '快速' : '正常', change:() => {
    this.fasterEnemy = !this.fasterEnemy;
    this.changePreference('panda-world.enemy-fast', this.fasterEnemy);
   } },
   { name:'地形提示', detail:'选中部队或格子时显示地形效果', value:this.terrainHints ? '开启' : '关闭', change:() => {
    this.terrainHints = !this.terrainHints;
    this.changePreference('panda-world.terrain-hints', this.terrainHints);
   } },
  ];
  options.forEach(({ name, detail, value, change }, i) => {
   const y = 176 + i * 156;
   this.box(76, y, 1128, 128, '#24383c', 7);
   this.text(name, 104, y + 50, 30, '#eadcc0', '600');
   this.text(detail, 104, y + 89, 22, '#b8c8bc');
   this.button(value, 952, y + 32, 224, change, true, true, 65);
  });
 }


 private battleFeedback(before: ReturnType<typeof createGame>, command: Command) {
  const after = this.campaignBattle ? this.campaign.active?.battle : this.standaloneState;
  this.markers = after && 'target' in command && command.type !== 'inspire'
   ? damageMarkers(before, after, command.id) : [];
  const cue = command.type === 'move' ? 'move' :
   'target' in command && command.type !== 'inspire' ? 'strike' :
   command.type === 'inspire' ? 'support' : null;
  if (cue && this.soundEnabled) {
   try { this.surface.playCue?.(cue); } catch { /* Audio is optional on this device. */ }
  }
 }

 toggleSound() {
  this.soundEnabled = !this.soundEnabled;
  try { this.surface.storage.set('panda-world.sound', this.soundEnabled ? 'on' : 'off'); } catch {}
  this.draw();
 }

 private selectNextUnit() {
  const ready = this.state.units.filter(unit => unit.side === 'blue' && alive(unit) && !unit.acted);
  if (!ready.length) return;
  const current = ready.findIndex(unit => unit.id === this.selected);
  const next = ready[(current + 1) % ready.length];
  this.selected = next.id;
  this.mode = 'move';
  this.markers = [];
  this.message = `已选中${next.name}，${next.moved ? '可以攻击或施策。' : '点击蓝色格子查看路线。'}`;
  this.draw();
 }

 campaignSaveIssue: CampaignSaveError['kind'] | null = null;
 private campaignStorage: CampaignStorage;
 economyOrder: EconomyOrder | null = null;
 lastTransferOfficer = '';
 monthReportOpen = false;
 lastActionSummary = '';
 private monthReportAfterBattle = false;

 openEconomy(city: CityId) {
  if (this.campaign.active || campaignOutcome(this.campaign) || this.campaign.cities[city]?.side !== 'blue') return;
  const units = cityGarrison(this.campaign, city);
  const ready = units.findIndex(unit => availableThisMonth(this.campaign, unit.id));
  this.economyOrder = {
   kind: 'recruit',
   city,
   general: units[ready]?.id ?? '',
  };
  this.pages['economy-officers'] = Math.floor(Math.max(0, ready) / economyOfficersPerPage);
  this.lastTransferOfficer = '';
  this.screen = 'economy';
  this.message = '';
  this.draw();
 }

 confirmEconomyOrder() {
  const order = this.economyOrder;
  if (!order) return;
  try {
   const { next } = campaignEconomyOrder(this.campaign, order);
   this.commitCampaign(next);
   this.message = '';
   this.lastTransferOfficer = '';
   if (order.kind === 'transfer') {
    this.lastTransferOfficer = order.general;
    const officers = cityGarrison(next, order.city);
    const ready = officers.findIndex(unit => availableThisMonth(next, unit.id));
    this.economyOrder = { ...order, general: officers[ready]?.id ?? '', food: 0, gold: 0 };
    this.pages['economy-officers'] = Math.floor(Math.max(0, ready) / economyOfficersPerPage);
   }
   if (order.kind !== 'reward' && allPlayerOfficersActed(next)) {
    const summary = officerOrderResult(next, order.general, order.city)?.lines[0] ?? '';
    this.finishMonth(summary);
    return;
   }
  } catch (error) {
   this.message = error instanceof Error ? error.message : '指令执行失败。';
  }
  this.draw();
 }

 openMonth() {
  if (this.campaign.active || campaignOutcome(this.campaign)) return;
  this.message = '';
  this.screen = 'month';
  this.draw();
 }

 nextDay() {
  try {
   this.commitCampaign(advanceDay(this.campaign));
   this.message = '已结算一天的钱粮和军饷。';
  } catch (error) {
   this.message = error instanceof Error ? error.message : '日期推进失败。';
  }
  this.draw();
 }

 finishMonth(lastAction = '') {
  if (this.campaign.active || campaignOutcome(this.campaign)) return;
  try {
   this.lastActionSummary = lastAction;
   const previousReport = this.campaign.report;
   const enemy = beginEnemyTurn(this.campaign);
   const { next, rows } = finishEnemyTurn(enemy);
   this.commitCampaign(next);
   this.message = '';
   if (next.active) {
    this.selectedCity = next.active.to;
    this.resumeExpedition();
    return;
   }
   if (enemy.report !== previousReport) {
    this.monthReportAfterBattle = Boolean(rows);
    this.openReport();
    return;
   }
   if (rows) {
    this.showCampaign();
    this.openMonthReport();
    return;
   }
  } catch (error) {
   this.message = error instanceof Error ? error.message : '月份结算失败。';
   if (this.screen === 'campaign') this.campaignNotice = this.message;
  }
  this.draw();
 }

 openMonthReport() {
  if (!this.campaign.lastMonth) return;
  this.pages['monthly-city'] = 0;
  this.pages['monthly-officer'] = 0;
  this.monthReportOpen = true;
  this.draw();
 }

 closeMonthReport() {
  this.monthReportOpen = false;
  this.lastActionSummary = '';
  this.draw();
 }

 expedition: { from: CityId; to: CityId; selected: Map<string, number> } | null = null;
 defenseDraft = new Map<string, number>();
 private campaignBattle = false;
 private standaloneState = createGame();

 get state() {
  return this.campaignBattle ? this.campaign.active!.battle : this.standaloneState;
 }

 reloadCampaign(draw = true) {
  const { campaign, notice } = this.campaignStorage.load();
  this.campaign = campaign;
  this.campaignNotice = notice;
  this.campaignSaveIssue = null;
  const active = campaign.active;
  const report = campaign.report;
  this.monthReportAfterBattle = false;
  this.lastActionSummary = '';
  const location = active ? (active.battle.attacker === 'red' ? active.to : active.from)
   : report && (report.attacker === 'red' || report.outcome === 'victory' ? report.to : report.from);
  this.selectedCity = location ?? campaignHome(this.campaign);
  if (draw) this.showCampaign();
 }

 private commitCampaign(next: Campaign) {
  try {
   this.campaignStorage.write(next);
  } catch (error) {
   if (error instanceof CampaignSaveError) {
    this.campaignSaveIssue = error.kind;
    this.campaignNotice = error.message;
   }
   throw error;
  }
  this.campaign = next;
  this.campaignNotice = '';
  this.campaignSaveIssue = null;
 }

 mapPicker: { kind: 'transfer' | 'expedition'; from: CityId; targets: Set<CityId>; previousOrder?: EconomyOrder | null } | null = null;

 pickTransfer(order: Extract<EconomyOrder, { kind: 'transfer' }>) {
  const previousOrder = this.economyOrder;
  this.economyOrder = order;
  this.openMapPicker('transfer', order.city, [...transferRoutes(this.campaign, order.city).keys()], previousOrder);
 }

 private openMapPicker(kind: 'transfer' | 'expedition', from: CityId, targets: CityId[], previousOrder?: EconomyOrder | null) {
  if (!targets.length) return;
  this.mapPicker = { kind, from, targets: new Set(targets), previousOrder };
  this.selectedCity = from;
  this.cityDetailsOpen = false;
  this.screen = 'campaign';
  this.message = '';
  this.draw();
 }

 closeMapPicker(chosen = false) {
  const picker = this.mapPicker;
  if (!picker) return;
  this.mapPicker = null;
  if (picker.kind === 'transfer' && !chosen) this.economyOrder = picker.previousOrder ?? null;
  this.screen = picker.kind === 'transfer' ? 'economy' : this.expedition ? 'expedition' : 'campaign';
  this.cityDetailsOpen = this.screen === 'campaign';
  this.draw();
 }

 openExpedition(from: CityId) {
  if (this.campaign.active) return;
  this.openMapPicker('expedition', from, expeditionTargets(this.campaign, from));
 }

 confirmExpedition() {
  const { from, to, selected } = this.expedition!;
  try {
   this.commitCampaign(launchExpedition(this.campaign, from, to, [...selected].map(([id, troops]) => ({ id, troops }))));
  } catch (error) {
   this.message = error instanceof Error ? error.message : '出征失败，请重试。';
   this.draw();
   return;
  }
  this.expedition = null;
  if (this.campaign.active) this.resumeExpedition();
  else this.openReport();
 }

 resumeExpedition() {
  const active = this.campaign.active;
  if (!active) return;
  if (active.defense === 'pending') {
   this.defenseDraft = new Map(active.battle.units.filter(unit => unit.side === 'blue').map(unit => [unit.id, unit.troops]));
   this.pages['deployment-units'] = 0;
   this.campaignBattle = false;
   this.screen = 'defense';
   this.modal = null;
   this.message = '';
   this.draw();
   return;
  }
  this.campaignBattle = true;
  this.screen = 'battle';
  this.markers = [];
  this.mode = 'move';
  this.modal = null;
  this.selected = this.state.units.find(unit => unit.side === 'blue' && alive(unit) && !unit.acted)?.id ?? null;
  this.message = this.state.log.at(-1) ?? '';
  this.draw();
  this.queueAI();
 }

 confirmDefense() {
  try {
   this.commitCampaign(deployDefense(this.campaign, [...this.defenseDraft].map(([id, troops]) => ({ id, troops }))));
   this.defenseDraft.clear();
   this.resumeExpedition();
  } catch (error) {
   this.message = error instanceof Error ? error.message : '守城配兵失败，请重试。';
   this.draw();
  }
 }

 openReport() {
  if (!this.campaign.report) return;
  this.campaignBattle = false;
  this.pages['report-losses'] = 0;
  this.pages['report-fates'] = 0;
  this.screen = 'report';
  this.modal = null;
  this.draw();
 }

 closeReport() {
  const report = this.campaign.report!;
  this.selectedCity = report.attacker === 'red' || report.outcome === 'victory' ? report.to : report.from;
  const monthReport = this.monthReportAfterBattle;
  this.monthReportAfterBattle = false;
  this.showCampaign();
  if (monthReport) this.openMonthReport();
 }

 private retreat() {
  try {
   this.commitBattle(retreatExpedition(this.campaign));
   this.openReport();
  } catch (error) {
   this.message = error instanceof Error ? error.message : '撤退失败，请重试。';
   this.draw();
  }
 }

 selectedCity: CityId = startCity;
 cityDetailsOpen = false;

 inspectCity(city: CityId) {
  const picker = this.mapPicker;
  if (picker) {
   if (!picker.targets.has(city)) return;
   if (picker.kind === 'transfer' && this.economyOrder?.kind === 'transfer') {
    this.economyOrder = { ...this.economyOrder, target: city };
   } else if (picker.kind === 'expedition') {
    this.expedition = { from: picker.from, to: city, selected: this.expedition?.selected ?? new Map() };
    this.pages['deployment-units'] = 0;
   }
   this.closeMapPicker(true);
   return;
  }
  this.selectedCity = city;
  this.cityDetailsOpen = true;
  this.draw();
 }

 appointCommander(city: CityId, id: string) {
  try {
   this.commitCampaign(assignCityCommander(this.campaign, city, id));
   this.pages[`popup-roster:${city}`] = 0;
  } catch (error) {
   this.campaignNotice = error instanceof Error ? error.message : '任命失败。';
  }
  this.draw();
 }

 closeCityDetails() {
  this.cityDetailsOpen = false;
  this.draw();
 }
 campaignCamera = new CampaignCamera();
 private pointer: { startX: number; startY: number; dragged: boolean } | null = null;

 pointerStart(x: number, y: number) {
  const canPan = this.screen === 'campaign' && !this.cityDetailsOpen && !this.modal &&
   this.campaignCamera.contains((x - this.offsetX) / this.scaleX, (y - this.offsetY) / this.scale);
  this.pointer = canPan ? { startX: x, startY: y, dragged: false } : null;
 }

 pointerMove(x: number, y: number) {
  const pointer = this.pointer;
  if (!pointer || (!pointer.dragged && Math.hypot(x - pointer.startX, y - pointer.startY) < 7)) return;
  pointer.dragged = true;

 }

 pointerEnd(x: number, y: number) {
  const dragged = this.pointer?.dragged;
  this.pointer = null;
  if (!dragged) this.tap(x, y);
 }

 pointerCancel() {
  this.pointer = null;
 }


 showBattle() {
  this.markers = [];
  this.campaignBattle = false;
  this.selected = this.standaloneState.units.find(unit =>
   unit.side === 'blue' && alive(unit) && !unit.acted)?.id ?? null;
  this.mode = 'move';
  this.message = this.standaloneState.log.at(-1) ?? '';
  this.screen = 'battle';
  this.draw();
  this.queueAI();
 }

 private resetNavigation() {
  this.inspectedOfficer = null;
  this.mapPicker = null;
  if (this.timer) { clearTimeout(this.timer); this.timer = null; }
  this.campaignBattle = false;
  this.modal = null;
  this.expedition = null;
  this.defenseDraft.clear();
  this.monthReportOpen = false;
 }

 showHome() {
  this.resetNavigation();
  this.cityDetailsOpen = false;
  this.screen = 'home';
  this.draw();
 }

 showCampaign(withCity = false) {
  this.resetNavigation();
  this.cityDetailsOpen = withCity;
  this.screen = 'campaign';
  if (!this.campaign.active && !campaignOutcome(this.campaign) && allPlayerOfficersActed(this.campaign)) {
   this.finishMonth();
   return;
  }
  this.draw();
 }

 addHitArea(x: number, y: number, w: number, h: number, run: (x: number, y: number) => void) {
  this.buttons.push({ x, y, w, h, run, enabled: true, label: '' });
 }

 selected:string|null='b1';mode:'move'|TargetAction='move';message='选中蓝方武将，点击高亮格子移动。';buttons:Button[]=[];modal:Modal|null=null;timer:ReturnType<typeof setTimeout>|null=null;saveFailed=false;paused=false;ctx:CanvasRenderingContext2D;scale=1;scaleX=1;offsetX=0;offsetY=0;surface:Surface;
 constructor(surface:Surface){this.surface=surface;this.ctx=surface.canvas.getContext('2d')!;try{this.soundEnabled=surface.storage.get('panda-world.sound')!=='off';this.fasterEnemy=surface.storage.get('panda-world.enemy-fast')==='on';this.terrainHints=surface.storage.get('panda-world.terrain-hints')!=='off';}catch{}this.campaignStorage=new CampaignStorage(surface.storage);this.reloadCampaign(false);let loaded=false;for(const k of [SAVE,BACKUP]){try{const raw=surface.storage.get(k);if(raw){this.standaloneState=parseSave(raw);loaded=true;this.message=k===BACKUP?'主存档不可用，已从备份恢复。':'已恢复上次战斗，继续夺取渡口。';break;}}catch{this.message='存档不可读取，已开启新战斗。';}}if(loaded)this.selected=this.state.units.find(u=>u.side==='blue'&&alive(u)&&!u.acted)?.id??null;this.resize(surface.width,surface.height,surface.pixelRatio);this.queueAI();}
 resize(width:number,height:number,dpr:number){this.surface.pixelRatio=dpr;this.surface.width=width;this.surface.height=height;this.surface.canvas.width=Math.round(width*dpr);this.surface.canvas.height=Math.round(height*dpr);this.scale=width>height ? height/H : Math.min(width/W,height/H);this.scaleX=width>height ? width/W : this.scale;this.offsetX=(width-W*this.scaleX)/2;this.offsetY=(height-H*this.scale)/2;this.draw();}
 save(){try{const old=this.surface.storage.get(SAVE);if(old){try{parseSave(old);this.surface.storage.set(BACKUP,old);}catch{/* Keep previous valid backup. */}}this.surface.storage.set(SAVE,JSON.stringify(this.standaloneState));this.saveFailed=false;}catch{this.saveFailed=true;this.message='本机存储不可用，请保持页面打开以保留当前进度。';}}
 private commitBattle(next: Campaign) {
  const month = this.campaign.month;
  const settled = this.campaign.active?.battle.attacker === 'red' && !next.active ? finishEnemyTurn(next).next : next;
  this.commitCampaign(settled);
  if (settled.month !== month) this.monthReportAfterBattle = true;
 }

 command(c:Command){
  const before = this.state;
  if (this.campaignBattle) {
   try {
    this.commitBattle(campaignCommand(this.campaign, c));
   } catch (error) {
    this.message = error instanceof Error ? error.message : '战役行动失败，请重试。';
    this.draw();
    return;
   }
   this.battleFeedback(before, c);
   if (!this.campaign.active) {
    this.openReport();
    return;
   }
   if (c.type !== 'move') this.mode = 'move';
   this.message = c.type === 'move' && before.side === 'blue'
    ? '请选择攻击、计谋或待机。' : this.state.log.at(-1) ?? '';
   this.draw();
   this.queueAI();
   return;
  }
  try{this.standaloneState=apply(this.standaloneState,c);this.save();this.battleFeedback(before,c);if(c.type!=='move')this.mode='move';if(this.state.winner)this.message=this.state.winner==='blue'?'渡口已定，三军凯旋。':'胜败乃兵家常事，可重新挑战。';else if(c.type==='move')this.message='移动已确认。可攻击、施策或待机结束行动。';else this.message=this.state.log.at(-1)??'';this.draw();this.queueAI();}catch(e){this.message=e instanceof Error?e.message:'操作失败';this.draw();}}
 queueAI(){if(this.screen!=='battle'||(this.campaignBattle&&this.campaignSaveIssue)||this.paused||this.timer||this.modal||this.state.winner||this.state.side!=='red')return;this.timer=setTimeout(()=>{this.timer=null;if(this.state.side==='red'&&!this.state.winner&&!this.modal){const c=nextAI(this.state);this.selected=c.type==='end'?null:c.id;this.command(c);}},this.fasterEnemy?100:400);}
 pause(){this.paused=true;if(this.timer){clearTimeout(this.timer);this.timer=null;}if(this.screen==='battle'&&!this.campaignBattle)this.save();}
 resume(){this.paused=false;this.queueAI();}
 restart(){this.markers=[];if(this.timer){clearTimeout(this.timer);this.timer=null;}this.standaloneState=createGame();this.selected='b1';this.mode='move';this.message='新的渡口战役开始。蓝方先手。';this.save();this.draw();}
 ask(title:string,body:string,accept:()=>void,route?:Pos[]){this.modal={title,body,accept,route};this.draw();}
 tap(x:number,y:number){x=(x-this.offsetX)/this.scaleX;y=(y-this.offsetY)/this.scale;const button=[...this.buttons].reverse().find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h);if(button){if(button.enabled)button.run(x,y);return;}if(this.screen!=='battle'||this.modal||this.state.side!=='blue'||this.state.winner)return;
 const p:Pos={x:Math.floor((x-BX)/CELL),y:Math.floor((y-BY)/CELL)};if(p.x<0||p.y<0||p.x>=COLS||p.y>=ROWS)return;
 const target=at(this.state,p),u=this.state.units.find(v=>v.id===this.selected);
 if (u && target && this.mode !== 'move' && canTarget(this.state, u, target, this.mode)) {
  const action = this.mode;
  if (this.campaignBattle) {
   this.command({type:action,id:u.id,target:target.id});
   return;
  }
  const forecast = action === 'attack' ? attackForecast(this.state, u, target) : null;
  const effect = action === 'attack' ? null : tacticEffect(this.state, u, target, action);
  const body = action === 'attack' ? `预计损失 ${forecast!.damage} 兵。 ${forecast!.reaction}。` :
   action === 'inspire' ? `消耗 1 点 · ${effect!.healing ? `恢复 ${effect!.healing} 兵，` : ''}下一次普攻 +20%。` :
    `消耗 ${tacticCost(u, action)} 点 · ${Math.min(target.troops, effect!.damage)} 兵${effect!.note ? ' · ' + effect!.note : ''} · 无反击`;
  this.ask(`${u.name} → ${target.name}${action === 'attack' ? '' : ' · ' + tactics[action].name}`, body,
   () => this.command({type:action,id:u.id,target:target.id}));
  return;
 }
 if (u && target && this.mode !== 'move' && u.side === 'blue' && target.side === 'red') {
  this.message = this.mode === 'flood' ? '水攻需要河岸或桥上的敌军，并且必须在射程内。' : '该目标不在当前指令的范围内。';
  this.draw();
  return;
 }
 if (target) {
  this.selected = target.id;
  this.mode = 'move';
  this.markers = [];
  this.message = target.side === 'red' ? '已选中敌军，可查看兵力。' :
   target.acted ? '这支部队已结束行动。' : '点蓝色格子预览路线，或选择攻击。';
  this.draw();
  return;
 }
 const route = u && this.mode === 'move' ? movementRoute(this.state, u, p) : [];
 if (u && route.length) {
  if (this.campaignBattle) {
   this.command({type:'move',id:u.id,to:p});
   return;
  }
  const movementCost = reachable(this.state, u).get(key(p))!.cost;
  this.ask('确认移动', `${u.name}移动 ${route.length - 1} 格，消耗 ${movementCost} 点移动力。`,
   () => this.command({type:'move',id:u.id,to:p}), route);
 } else {
  const tile = terrainInfo[this.state.tiles[p.y][p.x]];
  this.message = this.mode === 'move' && this.terrainHints ? `${tile.name} · ${tile.hint}` :
   this.mode === 'move' ? '这里无法抵达。' : '请点击有高亮边框的目标部队。';
  this.draw();
 }
}

 text(str:string,x:number,y:number,size=16,color='#dce5de',weight='normal',align:CanvasTextAlign='left'){const c=this.ctx;c.font=`${weight} ${size}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;c.fillStyle=color;c.textAlign=align;if(this.scaleX===this.scale)c.fillText(str,x,y);else{c.save();c.translate(x,y);const fontScale=Math.min(this.scale,this.scaleX);c.scale(fontScale/this.scaleX,fontScale/this.scale);c.fillText(str,0,0);c.restore();}c.textAlign='left';}
 box(x:number,y:number,w:number,h:number,color:string,r=12){const c=this.ctx;c.fillStyle=color;c.beginPath();c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r);c.lineTo(x+w,y+h-r);c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);c.lineTo(x+r,y+h);c.quadraticCurveTo(x,y+h,x,y+h-r);c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.fill();}
 button(label:string,x:number,y:number,w:number,run:()=>void,enabled=true,accent=false,h=42){this.buttons.push({label,x,y,w,h,run,enabled});this.box(x,y,w,h,enabled?(accent?'#d9b575':'#2b3c41'):'#1e2b30',8);this.text(label,x+w/2,y+h/2+6,this.screen==='battle'||this.screen==='settings'?19:17,enabled?(accent?'#17252c':'#e5e6da'):'#657775','600','center');}
 setMode(mode:typeof this.mode) {
  this.mode=mode;
  this.markers=[];
  const officer = this.state.units.find(unit => unit.id === this.selected);
  const range = officer && mode !== 'move' && mode !== 'attack' ? actionRange(this.state, officer, mode) : null;
  const distance = range ? ` · 射程 ${range[0] === range[1] ? range[0] : range.join('–')} 格` : '';
  this.message=mode==='move' ? '点击高亮地格移动，或点选其他部队。' :
   mode==='attack' ? `普通攻击${officer ? ` · ${attackRangeLabel(officer)}` : ''} · 点击红框敌军。` :
   `${tactics[mode].name}${distance} · ${tactics[mode].hint}`;
  this.draw();
 }
 draw(){const c=this.ctx,dpr=this.surface.pixelRatio;c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#101a20';c.fillRect(0,0,this.surface.width,this.surface.height);c.translate(this.offsetX,this.offsetY);c.scale(this.scaleX,this.scale);c.fillStyle='#142229';c.fillRect(0,0,W,H);this.buttons=[];
 if (this.screen === 'home') { drawHome(this); if (this.modal) this.drawModal(); return; }
 if (this.screen === 'saves') { drawCampaignSlots(this); if (this.modal) this.drawModal(); return; }
 if (this.screen === 'exit') {
  this.text('已结束游玩', 640, 315, 54, '#f3dfb1', '700', 'center');
  this.text('iPhone 上从屏幕底部上滑，可返回手机主屏幕。', 640, 390, 24, '#d2dbbd', 'normal', 'center');
  this.button('返回游戏首页', 503, 456, 274, () => this.showHome(), true, true, 56);
  return;
 }
 if (this.screen === 'settings') { this.drawSettings(); return; }
 if (this.screen === 'campaign') {
  drawCampaign(this);
  if (this.modal) this.drawModal();
  return;
 }
 if (this.screen === 'scenarios') {
  drawScenarioPicker(this);
  if (this.modal) this.drawModal();
  return;
 }
 if (this.screen === 'roster') {
  drawRoster(this);
  return;
 }
 if (this.screen === 'treasures') {
  drawTreasureBook(this);
  return;
 }
 if (this.screen === 'search') {
  drawSearch(this);
  return;
 }
 if (this.screen === 'economy') {
  drawEconomy(this);
  return;
 }
 if (this.screen === 'month') {
  drawMonth(this);
  return;
 }
 if (this.screen === 'expedition') {
  drawExpedition(this);
  return;
 }
 if (this.screen === 'defense') {
  drawDefense(this);
  return;
 }
 if (this.screen === 'report') {
  drawBattleReport(this);
  return;
 }
 if (this.campaignBattle) {
  this.button('暂回地图', 972, 779, 127, () => this.showCampaign(), true, false, 50);
  this.button('返回首页', 1110, 779, 146, () => this.showHome(), true, false, 50);
 } else this.button('返回首页', 972, 779, 284, () => this.showHome(), true, false, 50);
 if (this.campaignBattle && this.campaignSaveIssue === 'unavailable' && this.state.side === 'red') {
  this.button('重试敌军行动', 767, 781, 185, () => {
   this.campaignSaveIssue = null;
   this.queueAI();
   this.draw();
  });
 }
 const city = this.campaignBattle ? this.campaign.active!.to : undefined;
 this.text(city ? cityInfo(city).name : '渡口争夺', 29, 55, 34, '#f0e3c4', '700');
 this.text(city ? battlefieldInfo(city).label : '河岸渡口', 29, 89, 18, '#bacbbb', '600');
 const defense = this.state.attacker === 'red';
 this.text(defense ? '守住据点 20 回合，或击败攻城敌军' : '占领城寨并结束阶段，或击败守军', 220, 88, 17, '#b5c3b6');
 this.button(this.soundEnabled ? '音效开' : '音效关', 535, 39, 82, () => this.toggleSound(), true, false, 44);
 this.box(635, 39, 317, 44, '#22363b', 7);
 this.text(`第 ${this.state.round} / 20 回合 · ${this.state.side==='blue'?'我军行动':'敌军行动'}`, 793, 67, 20,
  this.state.side==='blue'?'#a6d9eb':'#f1a497','700','center');
 this.drawMap();
 this.drawPanel();
 this.box(28, 746, 924, 81, '#203239', 6);
 this.text(this.message, 45, 776, 20, this.saveFailed ? '#efad91' : '#dce4d6');
 this.text(this.terrainHints ? '平地 · 林地 · 山地 · 河流 · 桥梁 · 城防    |    色块：可移动或射程    亮框：可选目标' :
  '色块：可移动或射程    亮框：可选目标', 45, 804, 16, '#a8bdb3');
 if(this.state.winner){this.box(268,315,443,173,'#142229ee',14);this.text(this.state.winner==='blue'?'战斗胜利':'战斗失利',489,378,37,this.state.winner==='blue'?'#eed197':'#edb0a1','700','center');this.text('可从右侧重新开战或返回地图',489,432,19,'#d6ded0','normal','center');}
 if(this.surface.width<this.surface.height){this.text('横屏游玩可获得更好的操作体验',640,18,13,'#e7c992','normal','center');}
 if(this.modal)this.drawModal();
 }
 private drawModal() {
  const m = this.modal!;
  const c = this.ctx;
  this.buttons = [];
  if (m.route) {
   c.fillStyle = '#061015d9';
   c.fillRect(960, 0, 320, H);
   this.box(968, 291, 291, 235, '#25373b');
   this.text(m.title, 988, 339, 26, '#f0e2bf', '700');
   this.text(m.body.slice(0, 15), 988, 376, 17, '#c7d7cb');
   this.text(m.body.slice(15), 988, 404, 17, '#c7d7cb');
   this.button('取消', 982, 447, 118, () => { this.modal = null; this.draw(); }, true, false, 54);
   this.button('确认移动', 1111, 447, 135, () => { this.modal = null; m.accept(); }, true, true, 54);
   return;
  }
  c.fillStyle='#061015c9';c.fillRect(0,0,W,H);this.box(300,291,680,235,'#25373b');this.text(m.title,332,339,27,'#f0e2bf','700');this.text(m.body,332,386,20,'#c7d7cb');this.button('取消',644,447,135,()=>{this.modal=null;this.draw();this.queueAI();});this.button('确认',797,447,150,()=>{this.modal=null;m.accept();this.draw();this.queueAI();},true,true);
 }
 drawMap(){const c=this.ctx,u=this.state.units.find(v=>v.id===this.selected);this.box(BX-2,BY-2,SW+4,SH+4,'#43534c',3);const reach=u&&this.mode==='move'?reachable(this.state,u):new Map();
 for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){const left=BX+x*CELL,top=BY+y*CELL,t=this.state.tiles[y][x];c.fillStyle=({plain:(x+y)%2?'#82916a':'#899771',forest:'#55754d',mountain:'#888279',river:(x+y)%2?'#397788':'#408092',bridge:'#918061',fort:'#ae9b76',rampart:'#a08d70'})[t];c.fillRect(left,top,CELL,CELL);
 c.save();c.translate(left,top);c.scale(CELL/66,CELL/66);{const px=0,py=0;
 // Deterministic tile details; no random render changes.
 if(t==='plain'){c.fillStyle='#92a074';c.fillRect(px+10,py+16,3,5);c.fillRect(px+47,py+43,3,4);}
 if(t==='forest'){for(const [dx,dy] of [[17,29],[42,25],[30,47]]){c.fillStyle='#354c35';c.fillRect(px+dx-2,py+dy,4,10);c.fillStyle='#3b573b';c.beginPath();c.moveTo(px+dx,py+dy-20);c.lineTo(px+dx-13,py+dy+2);c.lineTo(px+dx+13,py+dy+2);c.fill();}}
 if(t==='mountain'){c.fillStyle='#505c54';c.beginPath();c.moveTo(px+6,py+53);c.lineTo(px+30,py+12);c.lineTo(px+58,py+53);c.fill();c.fillStyle='#b5b6a2';c.beginPath();c.moveTo(px+30,py+12);c.lineTo(px+22,py+26);c.lineTo(px+39,py+26);c.fill();}
 if(t==='river'){c.fillStyle='#6697a0';c.fillRect(px+9,py+20,25,2);c.fillRect(px+29,py+46,24,2);}
 if(t==='bridge'){c.fillStyle='#4c5c55';c.fillRect(px,py,66,7);c.fillRect(px,py+59,66,7);c.fillStyle='#b8a17a';for(let k=3;k<66;k+=9)c.fillRect(px+k,py+8,5,50);}
 if(t==='fort'){c.fillStyle='#615f50';c.fillRect(px+9,py+27,48,29);for(let k=9;k<57;k+=16)c.fillRect(px+k,py+19,9,12);c.fillStyle='#313e3b';c.fillRect(px+25,py+38,16,18);c.fillStyle='#e3c48b';c.fillRect(px+33,py+3,3,22);c.fillStyle='#c2634e';c.fillRect(px+36,py+3,17,10);}
 if(t==='rampart'){c.fillStyle='#6b6655';c.fillRect(px,py+5,66,11);for(let k=2;k<66;k+=16)c.fillRect(px+k,py,9,8);c.fillStyle='#c2aa86';c.fillRect(px,py+16,66,3);}
 }c.restore();
 const px=left,py=top;
 c.strokeStyle='#23372e50';c.strokeRect(px+.5,py+.5,CELL,CELL);
 if(reach.has(`${x},${y}`)&&!(u?.x===x&&u?.y===y)&&!u?.acted){c.fillStyle='#55c0dd40';c.fillRect(px+2,py+2,CELL-4,CELL-4);c.strokeStyle='#a9dce39c';c.strokeRect(px+3,py+3,CELL-6,CELL-6);}
 if (u && u.side === 'blue' && this.state.side === 'blue' && !u.acted && this.mode !== 'move' &&
     inActionRange(this.state, u, {x,y}, this.mode)) {
  const [fill, border] = actionColors[this.mode];
  c.fillStyle = fill;
  c.fillRect(px+2, py+2, CELL-4, CELL-4);
  c.strokeStyle = border + '9c';
  c.strokeRect(px+5, py+5, CELL-10, CELL-10);
 }
 const target=at(this.state,{x,y});if(u&&target&&this.mode!=='move'&&canTarget(this.state,u,target,this.mode)){c.strokeStyle=actionColors[this.mode][1];c.lineWidth=3;c.strokeRect(px+3,py+3,CELL-6,CELL-6);c.lineWidth=1;}
 }
 const route = this.modal?.route;
 if (route?.length) {
  c.save();
  c.lineWidth = 7;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#ffe5a0';
  c.beginPath();
  route.forEach((pos, i) => {
   const x = BX + (pos.x + .5) * CELL;
   const y = BY + (pos.y + .5) * CELL;
   if (i === 0) c.moveTo(x, y);
   else c.lineTo(x, y);
  });
  c.stroke();
  const end = route[route.length - 1];
  c.strokeRect(BX + end.x * CELL + 5, BY + end.y * CELL + 5, CELL - 10, CELL - 10);
  c.restore();
 }
 for(const unit of this.state.units.filter(alive))this.drawUnit(unit,unit.id===this.selected);
 for (const marker of this.markers) {
  const x = BX + marker.x * CELL;
  const y = BY + marker.y * CELL;
  this.box(x + 3, y + 1, CELL - 6, 24, '#222525f2', 5);
  this.text(`${marker.counter ? '反击 ' : ''}−${marker.amount}`, x + CELL / 2, y + 19, 15,
   marker.counter ? '#ffe1a1' : '#ffc2a7', '700', 'center');
 }
 for(let x=0;x<COLS;x++)this.text(String(x+1),BX+x*CELL+CELL/2,BY-8,10,'#839b90','normal','center');for(let y=0;y<ROWS;y++)this.text(String(y+1),BX-18,BY+y*CELL+38,11,'#839b90','normal','center');
 }
 drawUnit(u:Unit,selected:boolean){const c=this.ctx,left=BX+u.x*CELL,top=BY+u.y*CELL;const color=u.side==='blue'?'#5aaec8':'#cc7160';c.save();if(u.acted)c.globalAlpha=.6;if(selected){c.strokeStyle='#ffe4a2';c.lineWidth=3;c.strokeRect(left+3,top+3,CELL-6,CELL-6);c.lineWidth=1;}
 const spriteScale=Math.min(this.scale,this.scaleX);
 c.translate(left+CELL/2,top+CELL/2*(1-spriteScale/this.scale));
 c.scale(CELL/66*spriteScale/this.scaleX,CELL/66*spriteScale/this.scale);const x=-33,y=0;
 c.fillStyle='#172b2980';c.beginPath();c.ellipse(x+33,y+43,22,7,0,0,Math.PI*2);c.fill();
 // Original procedural pixel soldiers; no external artwork dependency.
 c.fillStyle='#263839';c.fillRect(x+21,y+18,24,20);c.fillStyle=color;c.fillRect(x+22,y+28,22,18);c.fillStyle='#dbc7a2';c.fillRect(x+26,y+17,14,13);c.fillStyle='#223235';c.fillRect(x+24,y+12,18,7);c.fillStyle=color;c.fillRect(x+29,y+8,8,6);c.fillStyle='#17282d';c.fillRect(x+25,y+43,6,7);c.fillRect(x+36,y+43,6,7);c.fillStyle='#c6cabb';c.fillRect(x+46,y+18,3,26);if(u.classId==='archer'){c.strokeStyle='#e6d19b';c.beginPath();c.arc(x+47,y+29,13,-1.4,1.4);c.stroke();}if(u.classId==='cavalry'){c.fillStyle='#59493b';c.fillRect(x+13,y+35,15,12);c.fillRect(x+10,y+28,9,14);}
 // Distinct silhouettes distinguish the troops on the board.
 if (u.classId === 'infantry') {
  c.fillStyle = '#c6a678';
  c.fillRect(x + 15, y + 29, 15, 17);
  c.fillStyle = color;
  c.fillRect(x + 18, y + 32, 9, 11);
 } else if (u.classId === 'archer') {
  c.fillStyle = '#d9b77e';
  c.fillRect(x + 29, y + 9, 11, 3);
 } else if (u.classId === 'cavalry') {
  c.fillStyle = '#f1d5a5';
  c.fillRect(x + 34, y + 7, 13, 4);
 } else {
  c.fillStyle = '#503c2e';
  c.beginPath();
  c.moveTo(x + 8, y + 36);
  c.lineTo(x + 58, y + 36);
  c.lineTo(x + 49, y + 48);
  c.lineTo(x + 17, y + 48);
  c.fill();
  c.fillStyle = color;
  c.fillRect(x + 12, y + 37, 42, 3);
  c.fillStyle = '#ead5a6';
  c.fillRect(x + 15, y + 27, 2, 12);
  c.fillRect(x + 17, y + 27, 9, 5);
 }
 this.box(x+4,y+49,58,14,'#14252cef',3);c.font='600 14px -apple-system, PingFang SC, sans-serif';c.textAlign='center';c.fillStyle='#f2e4cb';c.fillText(u.name,x+33,y+60);c.textAlign='left';c.fillStyle='#162c2b';c.fillRect(x+5,y+64,56,2);c.fillStyle=color;c.fillRect(x+5,y+64,56*u.troops/u.maxTroops,2);if(u.inspired||u.disrupted){c.font='700 16px sans-serif';c.fillStyle=u.disrupted?'#94dfe3':'#ffe29b';c.fillText(u.disrupted?'↓':'↑',x+5,y+17);}if (u.acted) {
  c.globalAlpha = 1;
  this.box(x + 45, y + 4, 18, 19, '#283936', 3);
  this.text('✓', x + 54, y + 19, 15, '#faf3cb', '700', 'center');
 }c.restore();}
 drawPanel() {
  const x = PANEL, width = 284;
  this.box(x, 24, width, 738, '#1b2d33', 9);
  this.text('军情与指令', x+13, 59, 22, '#e8dcc0', '700');
  const defending = this.state.attacker === 'red';
  this.button(this.campaignBattle ? defending ? '弃守' : '撤退' : '重新开战', x+166, 34, 105, () => {
   if (this.campaignBattle) this.ask(defending ? '放弃防守？' : '撤回出战部队？',
     defending ? '敌军将占领据点，幸存守军尝试撤离。' : '余部返回出发地，已消耗的钱粮与兵力计入战报。', () => this.retreat());
   else this.ask('重新开战？','当前独立战斗进度将被替换。',()=>this.restart());
  }, true, false, 42);
  const blue = this.state.units.filter(unit => unit.side === 'blue' && alive(unit));
  const red = this.state.units.filter(unit => unit.side === 'red' && alive(unit));
  const total = (units: Unit[]) => units.reduce((sum, unit) => sum + unit.troops, 0);
  this.text(`我军 ${total(blue)} 兵`, x+13, 104, 17, '#8acbdc');
  this.text(`敌军 ${total(red)} 兵`, x+270, 104, 17, '#df9e8a', 'normal', 'right');
  const u = this.state.units.find(unit => unit.id === this.selected);
  this.box(x+12, 120, 260, 161, '#253b40', 7);
  if (u) {
   const ground = terrainInfo[this.state.tiles[u.y][u.x]];
   this.text(u.name, x+23, 154, 28, '#eee3c9', '700');
   this.text(`${u.side==='blue'?'我军':'敌军'} · ${classes[u.classId].label}${u.acted?' · 已行动':''}`, x+259, 153, 15,
    u.side==='blue'?'#8dc8d7':'#e2aa99', 'normal','right');
   this.text(`兵力 ${u.troops}/${u.maxTroops} · 计策 ${u.points}/${strategyCapacity(u.intellect)}`, x+23, 187, 18);
   this.text(`武 ${u.force}  统 ${u.command}  智 ${u.intellect}  移动 ${movementAllowance(u)}`, x+23, 218, 16, '#b7c9b9');
   this.text(`普攻 ${attackRangeLabel(u)}${u.classId === 'naval' ? ' · 可走河道' : ''}`, x+23, 243, 16, '#e0d5ba');
   const detail = u.skill ? novelGeneral(u.name)?.signature ?? generalSkills[u.skill].name : '';
   this.text([this.terrainHints ? ground.name : '', detail, u.disrupted ? '迟滞' : ''].filter(Boolean).join(' · '), x+23, 267, 16, '#efcf8c');
  } else this.text('请选择一支部队', x+26, 183, 20, '#b8c8bd');
  const able = !!u && alive(u) && u.side==='blue' && !u.acted && this.state.side==='blue' && !this.state.winner;
  this.button('移动', x+12, 293, 79, () => this.setMode('move'), able&&!u?.moved, this.mode==='move', 49);
  this.button('攻击', x+102, 293, 79, () => this.setMode('attack'), able, this.mode==='attack', 49);
  this.button('待机', x+192, 293, 80, () => this.command({ type:'wait', id:u!.id }), able, false, 49);
  this.text(u ? `战术 · 下轮回复 ${strategyRecovery(u.intellect)} 点` : '战术 · 计策消耗', x+13, 371, 17, '#c5d1c5', '600');
  const actions = u ? tacticsFor(u) : [];
  actions.forEach((action,i) => {
   const usable = !!u && able && u.points >= tacticCost(u, action);
   const label = u ? `${tactics[action].name} · ${tacticCost(u, action)}` : tactics[action].name;
   this.button(label, x+12+(i%2)*133, 384+Math.floor(i/2)*52, 127, () => this.setMode(action), usable, this.mode===action, 47);
  });
  const ready = blue.filter(unit => !unit.acted).length;
  this.text('每轮一次攻击或施策', x+13, 518, 14, '#b7c9b9');
  this.button('下一队', x+145, 488, 127, () => this.selectNextUnit(), ready>0 && this.state.side==='blue' && !this.state.winner, false, 47);
  this.button(this.state.side==='red' ? '敌军行动中…' : `结束阶段 · ${ready} 队待命`, x+12, 551, 260, () => {
   if (ready) this.ask('结束我军阶段？',`还有 ${ready} 支部队未行动，敌军将接手。`,()=>this.command({type:'end'}));
   else this.command({type:'end'});
  }, this.state.side==='blue' && !this.state.winner, true, 56);
  this.text('战场记录', x+13, 642, 18, '#d8c79f', '600');
  const logs = this.state.log.slice(-3);
  logs.forEach((line,i) => this.text(line.length>16 ? line.slice(0,16)+'…' : line, x+13, 674+i*28, 16,
   i===logs.length-1?'#e1e5cf':'#8fa89e'));
 }
}
