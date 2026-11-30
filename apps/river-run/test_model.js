"use strict";
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path"),assert=require("node:assert/strict");
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,"model.js"),"utf8"),ctx);const M=ctx.RiverRunModel;
let s=M.create(1);s.player.invulnerable=0;s.player.x=0;M.step(s,{},1/30);assert.equal(s.player.lives,2);assert(s.player.invulnerable>0);M.step(s,{},1/30);assert.equal(s.player.lives,2);
s=M.create(2);s.boats=[{x:s.player.x,z:720-s.player.y+110}];for(let i=0;i<20;i++)M.step(s,{fire:true},1/30);assert(s.kills>=1);assert(s.score>=100);assert(s.shots>=2);
const slow=M.create(3),normal=M.create(3),fast=M.create(3);M.step(slow,{slow:true},0.05);M.step(normal,{},0.05);M.step(fast,{boost:true},0.05);assert(slow.distance<normal.distance&&normal.distance<fast.distance);
s=M.create(4);for(let i=0;i<18000;i++){s.player.x=M.river(s.distance+720-s.player.y).center;M.step(s,{fire:true},1/30);}assert(s.boats.length<=30);assert(s.bullets.length<=80);assert(Number.isFinite(s.player.x));
s.gameover=true;const distance=s.distance;M.step(s,{x:1,fire:true},0.05);assert.equal(s.distance,distance);
console.log("PASS: bank collision/invulnerability, shots and hits, speed controls, bounded entities and game-over freeze");
