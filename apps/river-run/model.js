var RiverRunModel = (function () {
    "use strict";
    var W = 1280, H = 720;
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function river(z) { return { center: 640 + 105*Math.sin(z/850) + 52*Math.sin(z/340+0.4), width: 530 + 42*Math.sin(z/700) }; }
    function random(s) { s.seed = (Math.imul(s.seed,1664525)+1013904223)>>>0; return s.seed/4294967296; }
    function create(seed) {
        return { seed: seed || 1942, distance: 0, time: 0, bonus: 0, score: 0, kills: 0, shots: 0, hits: 0,
            player: { x: river(160).center, y: 560, lives: 3, invulnerable: 1.5 },
            boats: [], bullets: [], spawn: 0.6, cooldown: 0, gameover: false };
    }
    function step(s, input, dt) {
        if (s.gameover) return;
        dt = clamp(dt,0,0.05); s.time += dt;
        var speed = input.slow ? 90 : input.boost ? 220 : 145;
        s.distance += speed*dt; s.cooldown = Math.max(0,s.cooldown-dt);
        var x = clamp(input.x || 0,-1,1), y = clamp(input.y || 0,-1,1), length = Math.hypot(x,y);
        if (length>1) { x/=length; y/=length; }
        var p=s.player; p.x=clamp(p.x+x*330*dt,20,W-20); p.y=clamp(p.y+y*260*dt,120,H-90);
        p.invulnerable=Math.max(0,p.invulnerable-dt);
        if (input.fire && s.cooldown===0 && s.bullets.length<80) {
            s.bullets.push({x:p.x,z:s.distance+H-p.y+28,vx:clamp(input.aim || 0,-1,1)*270});
            s.cooldown=0.16; s.shots++;
        }
        s.spawn-=dt;
        if(s.spawn<=0 && s.boats.length<30) {
            var z=s.distance+H+40, banks=river(z);
            s.boats.push({x:banks.center+(random(s)-0.5)*(banks.width-110),z:z});
            s.spawn=0.85+random(s)*0.65;
        }
        s.bullets.forEach(function(b){b.z+=730*dt;b.x+=b.vx*dt;});
        s.bullets.forEach(function(b){
            if(b.dead)return;
            for(var i=0;i<s.boats.length;i++) {
                var boat=s.boats[i];
                if(!boat.dead && Math.abs(b.x-boat.x)<25 && Math.abs(b.z-boat.z)<32) {
                    boat.dead=true;b.dead=true;s.kills++;s.bonus+=100;break;
                }
            }
        });
        var playerZ=s.distance+H-p.y, bank=river(playerZ);
        var crash=Math.abs(p.x-bank.center)+16>bank.width/2;
        s.boats.forEach(function(b){if(!b.dead && Math.abs(p.x-b.x)<35 && Math.abs(playerZ-b.z)<38)crash=true;});
        if(crash && p.invulnerable===0) {
            p.lives--;s.hits++;p.invulnerable=2;p.x=bank.center;
            if(p.lives<=0)s.gameover=true;
        }
        s.bullets=s.bullets.filter(function(b){return !b.dead && b.z<s.distance+H+80 && b.x>-50 && b.x<W+50;});
        s.boats=s.boats.filter(function(b){return !b.dead && b.z>s.distance-70;});
        s.score=Math.floor(s.distance/12)+s.bonus;
    }
    return { create:create, step:step, river:river, clamp:clamp, width:W, height:H };
})();
