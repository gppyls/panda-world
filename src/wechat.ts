import type { BattleCue } from './battle-feedback';
import { GameApp } from './app';
type TouchEvent = {changedTouches:{clientX:number;clientY:number}[]};
type LocalAudio = {src:string;volume:number;play:()=>void;stop:()=>void};
declare const wx:{createInnerAudioContext?:()=>LocalAudio;createCanvas:()=>HTMLCanvasElement;getWindowInfo:()=>{windowWidth:number;windowHeight:number;pixelRatio:number};getStorageSync:(key:string)=>unknown;setStorageSync:(key:string,value:string)=>void;onTouchStart:(cb:(e:TouchEvent)=>void)=>void;onTouchMove:(cb:(e:TouchEvent)=>void)=>void;onTouchEnd:(cb:(e:TouchEvent)=>void)=>void;onTouchCancel:(cb:()=>void)=>void;onWindowResize:(cb:()=>void)=>void;onHide:(cb:()=>void)=>void;onShow:(cb:()=>void)=>void};
const sounds = new Map<BattleCue, LocalAudio>();
function playCue(cue: BattleCue) {
  if (!wx.createInnerAudioContext) return;
  let sound = sounds.get(cue);
  if (sound) sound.stop();
  else {
    sound = wx.createInnerAudioContext();
    sound.src = `audio/${cue}.wav`;
    sound.volume = .65;
    sounds.set(cue, sound);
  }
  sound.play();
}
const canvas=wx.createCanvas(),info=wx.getWindowInfo();
const app=new GameApp({canvas,playCue,width:info.windowWidth,height:info.windowHeight,pixelRatio:Math.min(info.pixelRatio,2),storage:{get:key=>{const value=wx.getStorageSync(key);return typeof value==='string'?value:null;},set:(key,value)=>wx.setStorageSync(key,value)}});
wx.onWindowResize(()=>{const v=wx.getWindowInfo();app.surface.pixelRatio=Math.min(v.pixelRatio,2);app.resize(v.windowWidth,v.windowHeight,Math.min(v.pixelRatio,2));});
wx.onHide(() => { app.pause(); for (const sound of sounds.values()) sound.stop(); });
wx.onShow(()=>app.resume());

wx.onTouchStart(e => { const t = e.changedTouches[0]; if (t) app.pointerStart(t.clientX, t.clientY); });
wx.onTouchMove(e => { const t = e.changedTouches[0]; if (t) app.pointerMove(t.clientX, t.clientY); });
wx.onTouchEnd(e => { const t = e.changedTouches[0]; if (t) app.pointerEnd(t.clientX, t.clientY); });
wx.onTouchCancel(() => app.pointerCancel());
