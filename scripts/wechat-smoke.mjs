import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const storage=new Map(),handlers={};
let attackTarget;
const context=new Proxy({strokeRect(x,y,w,h){ if(this.strokeStyle === '#ffd37d' && w === 20 && h === 20) attackTarget = [x+10,y+10]; },createLinearGradient:()=>({addColorStop(){}})}, { get:(obj,k)=>k in obj?obj[k]:(()=>{}),set:(obj,k,v)=>(obj[k]=v,true) });
const canvas={getContext:()=>context};
const sounds = [];
const wx={createInnerAudioContext: () => ({
  src: '', volume: 1, play() { sounds.push(this.src); }, stop() {},
}),createCanvas:()=>canvas,getWindowInfo:()=>({windowWidth:1280,windowHeight:840,pixelRatio:1}),getStorageSync:key=>storage.get(key),setStorageSync:(key,value)=>storage.set(key,value),onTouchStart:fn=>handlers.start=fn,onTouchMove:fn=>handlers.move=fn,onTouchCancel:fn=>handlers.cancel=fn,onTouchEnd:fn=>handlers.tap=fn,onWindowResize:fn=>handlers.resize=fn,onHide:fn=>handlers.hide=fn,onShow:fn=>handlers.show=fn};
vm.runInNewContext(readFileSync('wechat-dist/game.js','utf8'),{wx,console,setTimeout,clearTimeout});
handlers.start({changedTouches:[{clientX:449,clientY:400}]});
handlers.move({changedTouches:[{clientX:520,clientY:400}]});
handlers.tap({changedTouches:[{clientX:520,clientY:400}]});
handlers.tap({changedTouches:[{clientX:300,clientY:484}]});
handlers.tap({changedTouches:[{clientX:220,clientY:308}]});
handlers.tap({changedTouches:[{clientX:1178,clientY:474}]});
let save=JSON.parse(storage.get('panda-world.battle.v1'));
assert.equal(save.units[0].x,2);
assert.deepEqual(sounds, ['audio/move.wav']);
for (const cue of ['move', 'support', 'strike']) {
  assert.equal(readFileSync(`wechat-dist/audio/${cue}.wav`).subarray(0, 4).toString(), 'RIFF');
}assert.equal(save.units[0].moved,true);
handlers.hide();handlers.show();handlers.resize();
assert.equal(canvas.width,1280);assert.equal(canvas.height,840);
console.log('PASS: WeChat bundle boots without browser globals; touch, storage and lifecycle adapters execute. Native device behavior remains unverified.');

// Simulate a process exit precisely while an enemy tactical action is queued.
const script = readFileSync('wechat-dist/game.js', 'utf8');
const tasks = new Map();
let taskId = 0;
function bootCampaign() {
  vm.runInNewContext(script, {
    wx, console,
    setTimeout: fn => { tasks.set(++taskId, fn); return taskId; },
    clearTimeout: id => tasks.delete(id),
  });
}
const touch = (x, y) => handlers.tap({ changedTouches: [{ clientX: x, clientY: y }] });
const campaignKey = 'panda-world.campaign.v1';
const readCampaign = () => JSON.parse(storage.get(campaignKey));
bootCampaign();
touch(300, 303);
touch(334, 781);
touch(450, 498);
assert.ok(attackTarget);
touch(...attackTarget);
touch(310, 257);
touch(1019, 641);
touch(1050, 580);
touch(870, 468);
const pending = readCampaign();
assert.equal(pending.active.battle.side, 'red');
assert.equal(tasks.size, 1);
handlers.hide();
assert.equal(tasks.size, 0);
assert.deepEqual(readCampaign(), pending);
bootCampaign();
touch(300, 303);
touch(1054, 783);
assert.equal(tasks.size, 1);
for (let i = 0; tasks.size && i < 20; i++) {
  const [id, act] = tasks.entries().next().value;
  tasks.delete(id);
  act();
}
const resolved = readCampaign();
assert.equal(tasks.size, 0);
assert.equal(resolved.active.battle.side, 'blue');
assert.equal(resolved.active.battle.round, 2);
assert.equal(resolved.month, pending.month);
assert.equal(resolved.cities.xinye.food, pending.cities.xinye.food);
assert.deepEqual(resolved.troops, pending.troops);
console.log('PASS: relaunch during a queued enemy action resumes the same phase and completes it once.');
