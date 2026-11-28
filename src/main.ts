import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { BattleCue } from './battle-feedback';
import {GameApp} from './app';
const canvas=document.querySelector<HTMLCanvasElement>('#game')!;
const frame=document.querySelector<HTMLElement>('#game-frame')!;
const storage={get:(key:string)=>localStorage.getItem(key),set:(key:string,value:string)=>localStorage.setItem(key,value)};
const sounds = new Map<BattleCue, HTMLAudioElement>();
function playCue(cue: BattleCue) {
  let sound = sounds.get(cue);
  if (!sound) {
    sound = new Audio(new URL(`audio/${cue}.wav`, document.baseURI).href);
    sound.volume = .65;
    sounds.set(cue, sound);
  }
  sound.currentTime = 0;
  void sound.play().catch(() => { /* Some devices require another user gesture. */ });
}
const app = new GameApp({
  canvas, storage, width: frame.clientWidth, height: frame.clientHeight,
  pixelRatio: Math.min(devicePixelRatio, 2), playCue,
});

function point(event: PointerEvent): [number, number] {
  const rect = canvas.getBoundingClientRect();
  return [event.clientX - rect.left, event.clientY - rect.top];
}

canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  canvas.setPointerCapture(event.pointerId);
  app.pointerStart(...point(event));
});
canvas.addEventListener('pointermove', event => {
  if (event.isPrimary) app.pointerMove(...point(event));
});
canvas.addEventListener('pointerup', event => {
  if (event.isPrimary && event.button === 0) app.pointerEnd(...point(event));
});
canvas.addEventListener('pointercancel', event => {
  if (event.isPrimary) app.pointerCancel();
});
function resize() {
  const width = frame.clientWidth, height = frame.clientHeight;
  if (!width || !height) return;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  app.resize(width, height, Math.min(devicePixelRatio, 2));
  document.getElementById('game-loading')?.setAttribute('hidden', '');
}
new ResizeObserver(resize).observe(frame);
addEventListener('resize', resize);
let nativeActive = true;
let running = true;
function syncActivity() {
  const active = nativeActive && !document.hidden;
  if (active === running) return;
  running = active;
  if (active) {
    resize();
    app.resume();
  } else {
    for (const sound of sounds.values()) sound.pause();
    app.pause();
  }
}

addEventListener('pagehide', () => {
  nativeActive = false;
  syncActivity();
});
document.addEventListener('visibilitychange', syncActivity);
addEventListener('pageshow', () => {
  nativeActive = true;
  syncActivity();
});
if (Capacitor.isNativePlatform()) {
  void App.addListener('appStateChange', ({ isActive }) => {
    nativeActive = isActive;
    syncActivity();
  }).catch(() => { /* Page visibility remains available in the web view. */ });
}
resize();
// Read-only debug snapshot for local QA, excluded from the mini-game entry.
Object.defineProperty(window,'pandaSnapshot',{get:()=>structuredClone(app.state)});

Object.defineProperty(window,'pandaCampaignSnapshot',{get:()=>structuredClone(app.campaign)});
