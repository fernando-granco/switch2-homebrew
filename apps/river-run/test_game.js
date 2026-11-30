"use strict";
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),assert=require("node:assert/strict");
const read=p=>fs.readFileSync(path.join(__dirname,p),"utf8");
let ms=0,id=0,points=[],previous=[],listener,report,settled=false,lastState;
const tasks=new Map(),labels=[],paint=new Proxy({fillText(s){labels.push(s);if(labels.length>2000)labels.shift();}},{get(t,k){return k in t?t[k]:function(){};}});
const body={children:[],appendChild(n){n.parentNode=body;body.children.push(n);},removeChild(n){body.children.splice(body.children.indexOf(n),1);n.parentNode=null;}};
function element(tag){return {style:{},children:[],appendChild(n){this.children.push(n);},getContext(){return paint;}};}
const ctx=vm.createContext({Date:class extends Date{static now(){return ms;}},document:{body,createElement:element},innerWidth:1280,innerHeight:720,
    read64(){throw Error("No native memory in offline game test");},sdk_base:0n,
    createCivVerifiedNativeTouch(){return {poll(){const ids=points.map(p=>p.id),started=ids.filter(x=>!previous.includes(x)),ended=previous.filter(x=>!ids.includes(x));previous=ids;return {samplingNumber:String(ms),contacts:points,started,moved:[],ended};}};},
    engine:{on(t,fn){listener=fn;},off(t,fn){assert.equal(listener,fn);listener=null;}},
    setInterval(fn,delay){const n=++id;tasks.set(n,{fn,delay});return n;},setTimeout(fn,delay){const n=++id;tasks.set(n,{fn,delay});return n;},
    clearInterval(n){tasks.delete(n);},clearTimeout(n){tasks.delete(n);},log(){return Promise.resolve();},sendCivInputProReport(r){report=r;}});ctx.window=ctx;
vm.runInContext(read("vendor/civswitch-input.js")+"\n"+read("model.js"),ctx);
const step=ctx.RiverRunModel.step;ctx.RiverRunModel.step=function(s,input,dt){step(s,input,dt);lastState=s;};
function tick(){ms+=33;const timer=[...tasks.values()].find(x=>x.delay===33);assert(timer);timer.fn();}
function tap(id,x,y){points=[{id,x,y}];tick();points=[];tick();}
function press(action){listener(action,0,0,0);tick();listener(action,1,0,0);}
(async()=>{
    const pending=vm.runInContext(read("game.js"),ctx);pending.then(()=>{settled=true;});await Promise.resolve();assert.equal(settled,false);
    assert(labels.includes("START FLIGHT"));
    points=[{id:0,x:180,y:360}];tick();tick();assert(lastState);
    const before=lastState.player.x;points=[{id:0,x:260,y:360},{id:1,x:1120,y:610}];tick();assert(lastState.player.x>before);assert(lastState.shots>0);
    press("sys-menu");const distance=lastState.distance;tick();assert.equal(lastState.distance,distance);assert(labels.includes("RESUME FLIGHT"));
    tap(7,160,360);tick();assert(lastState.distance>distance);
    press("cancel");tap(8,160,440);assert(labels.includes("HOW TO FLY"));tap(9,160,580);press("accept");tick();assert(lastState);
    listener("nav-move",2,1,0);const px=lastState.player.x;tick();assert(lastState.player.x>px);
    listener("shell-action-5",0,0,0);tick();await pending;
    assert.equal(report.reason,"Minus exit");assert.equal(report.errors.length,0);assert.equal(report.maxContacts,2);assert(report.touchMenuActivations>=3);assert(report.touchFireFrames>0);
    assert.equal(body.children.length,0);assert.equal(tasks.size,0);assert.equal(listener,null);assert(settled);
    console.log("PASS: touch menu, two-finger steering/fire, controller steering, pause/resume, controls/back, pending lifecycle, report and cleanup");
})().catch(e=>{console.error(e);process.exitCode=1;});
