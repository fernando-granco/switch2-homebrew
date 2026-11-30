// The upstream loader's native log buffer is 2048 bytes. Each message below
// is ASCII and less than 1500 bytes including its newline and terminator.
var sendCivInputProReport = async function (report) {
    "use strict";
    var json = JSON.stringify(report).replace(/[^\x20-\x7e]/g, function (char) {
        return "\\u" + ("0000" + char.charCodeAt(0).toString(16)).slice(-4);
    });
    var hash = 2166136261;
    for (var i = 0; i < json.length; i++) {
        hash ^= json.charCodeAt(i);
        hash = (hash + (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24)) >>> 0;
    }
    var size = 1400, chunks = Math.ceil(json.length / size);
    await log("CIV_INPUT_PRO_REPORT_BEGIN:" + JSON.stringify({ chars: json.length, chunks: chunks, fnv1a: ("00000000" + hash.toString(16)).slice(-8) }));
    for (var index = 0; index < chunks; index++) await log("CIV_INPUT_PRO_CHUNK:" + index + ":" + json.slice(index * size, (index + 1) * size));
    await log("CIV_INPUT_PRO_REPORT_END:" + chunks);
};

window.__riverRunConfig={"maxSeconds": 600};
// Local verified-build input bundle. No app, timers or native calls start automatically.
// Derived from accepted SDK code audit, not an address scan or native call.
var createCivNativeContacts = function (options) {
    "use strict";
    var base = options.sdkBase, read = options.read64, audit = options.audit, inventory = options.inventory;
    var name = "_ZN2nn3hid6detail19GetTouchScreenStateILm1EEENS_6ResultEPNS0_16TouchScreenStateIXT_EEE";
    if (typeof base !== "bigint" || typeof read !== "function" || !audit || audit.sdkBase !== "0x" + base.toString(16)) throw Error("Current code audit/SDK base required");
    var sdk = inventory && inventory.modules.filter(function (m) { return m.name === "sdk"; })[0];
    if (!sdk || sdk.base !== audit.sdkBase) throw Error("Current symbol inventory required");
    var block = audit.blocks.filter(function (b) { return b.label === name; })[0];
    if (!block || block.prefixHex.length < 0x8c * 2) throw Error("Audited detail reader code missing");
    var bytes = [];
    for (var i = 0; i < block.prefixHex.length; i += 2) bytes.push(parseInt(block.prefixHex.slice(i, i+2), 16));
    function u32(at) { return (bytes[at] + bytes[at+1]*256 + bytes[at+2]*65536 + bytes[at+3]*16777216) >>> 0; }
    var adrp = u32(0x80), add = u32(0x84), ldar = u32(0x88);
    if (((adrp & 0x9f00001f) >>> 0) !== 0x90000008 || ((add & 0xffc003ff) >>> 0) !== 0x91000108 || ldar !== 0xc8dffd08)
        throw Error("Audited pointer-load instruction pattern differs");
    var pc = base + BigInt(block.relativeOffset) + 0x80n;
    var expected0 = BigInt(adrp) | (BigInt(add) << 32n);
    if (read(pc) !== expected0 || (read(pc+8n) & 0xffffffffn) !== BigInt(ldar)) throw Error("Live reader instructions differ from retained audit");
    var imm = ((adrp >>> 5) & 0x7ffff) * 4 + ((adrp >>> 29) & 3);
    if (imm & 0x100000) imm -= 0x200000;
    var slot = (pc & ~4095n) + BigInt(imm)*4096n + BigInt((add >>> 10) & 4095);
    if (slot < base || slot + 8n > BigInt(sdk.declaredEnd)) throw Error("Derived pointer slot outside SDK extent");
    var ring = read(slot);
    if (typeof ring !== "bigint" || ring < 0x10000n || ring + 0x2c38n > 0x10000000000n || ring % 8n) throw Error("Touch ring pointer is null or implausible; no initialization attempted");
    var previous = Object.create(null), lastSampling = null;
    var stats = { polls: 0, empty: 0, duplicate: 0, inconsistent: 0, retries: 0 };
    function frame() {
        stats.polls++;
        if (read(slot) !== ring) throw Error("Touch ring pointer changed; stopping");
        for (var attempt = 0; attempt < 3; attempt++) {
            var tail = read(ring+16n), available = read(ring+24n);
            if (tail > 16n || available > 17n) throw Error("Unexpected native touch ring header");
            if (available === 0n) { stats.empty++; return null; }
            var entry = ring + 32n + tail*664n;
            var guard = read(entry), sample = read(entry+8n), countWord = read(entry+16n);
            var count = Number(countWord & 0xffffffffn), rows = [], invalid = count > 16;
            if (!invalid) for (var i = 0; i < count; i++) {
                var at = entry + 24n + BigInt(i*40);
                var delta = read(at), attrId = read(at+8n), xy = read(at+16n), diameter = read(at+24n), rotation = read(at+32n);
                rows.push({ id: Number(attrId >> 32n), attributes: Number(attrId & 0xffffffffn),
                    x: Number(xy & 0xffffffffn), y: Number(xy >> 32n),
                    diameterX: Number(diameter & 0xffffffffn), diameterY: Number(diameter >> 32n),
                    rotation: Number(rotation & 0xffffffffn), deltaTime: delta.toString() });
            }
            // The outer write-consistency counter and inner sample number are
            // independent. The audited SDK compares outer-before/outer-after;
            // it never requires outer === inner (observed outer was 2*inner).
            var guardAfter = read(entry), tailAfter = read(ring+16n);
            if (guard !== guardAfter || tail !== tailAfter) {
                stats.retries++; stats.lastInconsistent = { guardBefore: guard.toString(), guardAfter: guardAfter.toString(),
                    sample: sample.toString(), tailBefore: tail.toString(), tailAfter: tailAfter.toString() }; continue;
            }
            if (invalid) throw Error("Stable native contact count exceeds 16");
            if (lastSampling !== null && sample < lastSampling) throw Error("Native sampling number decreased");
            if (sample === lastSampling) { stats.duplicate++; return null; }
            var next = Object.create(null), active = [], started = [], moved = [], ended = [];
            var seen = Object.create(null);
            rows.forEach(function (point) {
                if (seen[point.id]) throw Error("Duplicate native finger ID in stable frame");
                seen[point.id] = true;
                if (point.x > 65535 || point.y > 65535) throw Error("Implausible native touch coordinates");
                if (point.attributes & 2) return; // Public HID End attribute; preserve raw row below.
                next[point.id] = point; active.push(point);
                if (!previous[point.id]) started.push(point.id);
                else if (previous[point.id].x !== point.x || previous[point.id].y !== point.y) moved.push(point.id);
            });
            Object.keys(previous).forEach(function (id) { if (!next[id]) ended.push(Number(id)); });
            previous = next; lastSampling = sample;
            return { samplingNumber: sample.toString(), consistencyCounter: guard.toString(), rawCount: count, rawContacts: rows,
                contacts: active, started: started, moved: moved, ended: ended };
        }
        stats.inconsistent++; return null;
    }
    return { poll: frame, stats: stats, slotRelative: "0x" + (slot-base).toString(16), ringAddress: "0x" + ring.toString(16) };
};

// Local Shell action associations; see README for hardware evidence and limits.
var createCivInputAdapter = function (bus, options) {
    "use strict";
    options = options || {};
    var clock = options.now || Date.now;
    var nativeTouch = options.nativeTouchReader || null;
    if (nativeTouch && typeof nativeTouch.poll !== "function") throw Error("nativeTouchReader.poll required");
    var mapping = {
        accept: "A", cancel: "B", "shell-action-1": "X", "shell-action-2": "Y",
        "shell-action-4": "LStick", "shell-action-3": "RStick", "shell-action-5": "Minus", "sys-menu": "Plus",
        "nav-up": "Up", "nav-down": "Down", "nav-left": "Left", "nav-right": "Right",
        "nav-previous": "L", "nav-next": "R", "nav-shell-previous": "ZL", "nav-shell-next": "ZR"
    };
    var buttons = {}, sticks = { left: { x: 0, y: 0, active: false }, right: { x: 0, y: 0, active: false } };
    var touch = { down: false, x: null, y: null, positionAtMs: null, contactModel: "aggregate-game-gesture" };
    var touchTransitions = [], touchTransitionEvictions = 0;
    if (nativeTouch) {
        touch.contactModel = "native-finger-ids"; touch.valid = false; touch.contacts = [];
        touch.startedIds = []; touch.movedIds = []; touch.endedIds = [];
    }
    var pressed = [], released = [], transitions = [], evictedTransitions = 0;
    var attached = false, total = 0, counts = {}, errors = [], lastEvent = null;
    Object.keys(mapping).forEach(function (key) { buttons[mapping[key]] = false; });
    function copy(value) { return JSON.parse(JSON.stringify(value)); }
    function valid(v) { return typeof v === "number" && isFinite(v); }
    function transition(button, down, ms) {
        if (buttons[button] === down) return;
        buttons[button] = down;
        var edges = down ? pressed : released;
        if (edges.indexOf(button) < 0) edges.push(button);
        if (transitions.length >= 128) { transitions.shift(); evictedTransitions++; }
        transitions.push({ button: button, down: down, ms: ms });
    }
    function onAction(name, status, x, y) {
        if (!attached) return;
        try {
            if (typeof name !== "string" || name.length > 100 || !valid(status)) return;
            var ms = clock(); total++;
            if (Object.prototype.hasOwnProperty.call(counts, name)) counts[name]++;
            else if (Object.keys(counts).length < 128) counts[name] = 1;
            lastEvent = { name: name, status: status, x: valid(x) ? x : null, y: valid(y) ? y : null, ms: ms };
            var button = Object.prototype.hasOwnProperty.call(mapping, name) ? mapping[name] : null;
            if (button && (status === 0 || status === 1)) transition(button, status === 0, ms);
            var stick = name === "nav-move" ? sticks.left : name === "scroll-pan" ? sticks.right : null;
            if (stick) {
                if (status === 1) { stick.x = 0; stick.y = 0; stick.active = false; }
                else if ((status === 0 || status === 2 || status === 3) && valid(x) && valid(y)) {
                    stick.x = x; stick.y = y; stick.active = true;
                }
                stick.updatedAtMs = ms;
            }
            if (!nativeTouch && (name === "touch-touch" || name === "touch-tap" ||
                (name === "touch-pan" && (status === 0 || status === 2 || status === 4)))) {
                if (valid(x) && valid(y)) { touch.x = x; touch.y = y; touch.positionAtMs = ms; }
                if (name !== "touch-tap") touch.down = true;
            }
            if (!nativeTouch && (name === "touch-complete" || (name === "touch-pan" && status === 1))) touch.down = false;
        } catch (e) { if (errors.length < 10) errors.push(String(e && e.message || e).slice(0, 120)); }
    }
    function snapshot() {
        return copy({ attached: attached, source: nativeTouch ? "InputAction+native-touch-ring" : "InputAction", buttons: buttons, sticks: sticks, touch: touch,
            pressed: pressed, released: released, transitions: transitions, evictedTransitions: evictedTransitions,
            eventCount: total, actionCounts: counts, lastEvent: lastEvent, errors: errors,
            connectionState: null, independentTouchContacts: nativeTouch && touch.valid ? touch.contacts : null,
            touchTransitions: touchTransitions, touchTransitionEvictions: touchTransitionEvictions });
    }
    function pollTouch() {
        if (!attached) throw Error("Attach adapter before polling native touch");
        if (!nativeTouch) return null;
        var frame;
        try { frame = nativeTouch.poll(); }
        catch (e) {
            touch.valid = false;
            if (errors.length < 10) errors.push("native touch: " + String(e && e.message || e).slice(0, 100));
            throw e;
        }
        if (!frame) return null; // No new consistent frame: do not manufacture a release.
        touch.valid = true; touch.contacts = copy(frame.contacts); touch.down = frame.contacts.length > 0;
        touch.samplingNumber = frame.samplingNumber; touch.updatedAtMs = clock();
        // Legacy x/y mirrors the first active row; independent consumers use contacts.
        if (frame.contacts.length) { touch.x = frame.contacts[0].x; touch.y = frame.contacts[0].y; touch.positionAtMs = touch.updatedAtMs; }
        [["started", "startedIds"], ["moved", "movedIds"], ["ended", "endedIds"]].forEach(function (pair) {
            frame[pair[0]].forEach(function (id) { if (touch[pair[1]].indexOf(id) < 0) touch[pair[1]].push(id); });
        });
        if (frame.started.length || frame.ended.length) {
            if (touchTransitions.length >= 128) { touchTransitions.shift(); touchTransitionEvictions++; }
            touchTransitions.push({ ms: touch.updatedAtMs, started: copy(frame.started), ended: copy(frame.ended), activeIds: frame.contacts.map(function (p) { return p.id; }) });
        }
        return copy(frame);
    }
    return {
        attach: function () {
            if (attached) return;
            if (!bus || typeof bus.on !== "function" || typeof bus.off !== "function") throw Error("engine.on/off required");
            attached = true;
            try { bus.on("InputAction", onAction); } catch (e) { attached = false; throw e; }
        },
        snapshot: snapshot,
        pollTouch: pollTouch,
        drain: function () {
            var result = snapshot(); pressed = []; released = []; transitions = []; touchTransitions = [];
            if (nativeTouch) { touch.startedIds = []; touch.movedIds = []; touch.endedIds = []; }
            return result;
        },
        detach: function () {
            if (!attached) return;
            bus.off("InputAction", onAction); attached = false;
            // This reset is lifecycle cleanup, not a synthesized physical release event.
            Object.keys(buttons).forEach(function (name) { buttons[name] = false; });
            sticks.left = { x: 0, y: 0, active: false }; sticks.right = { x: 0, y: 0, active: false };
            touch.down = false;
            if (nativeTouch) { touch.valid = false; touch.contacts = []; touch.startedIds = []; touch.movedIds = []; touch.endedIds = []; touchTransitions = []; }
        }
    };
};



window.__switchTouchProfile={"schema":"switch-input-touch-profile/1","declaredEndRelative":"0xc15f68","prefix":{"bytes":128,"fnv1a":"bce9207d"},"block":{"label":"_ZN2nn3hid6detail19GetTouchScreenStateILm1EEENS_6ResultEPNS0_16TouchScreenStateIXT_EEE","relativeOffset":"0x4b2980","bytes":360,"fnv1a":"f473c928"}};
// Hash-only compatibility profile; captures reference bytes in the live SDK.
// The accepted contact reader and input adapter are unchanged.
var createCivVerifiedNativeTouch=function(read64,sdkBase){
 "use strict";
 var profile=window.__switchTouchProfile;
 if(typeof read64!=="function"||typeof sdkBase!=="bigint"||sdkBase<0x10000n||sdkBase>0xffffffffffn||sdkBase%4096n||!profile||profile.schema!=="switch-input-touch-profile/1")throw Error("Touch SDK helpers/profile unavailable");
 function capture(address,p){if(!Number.isInteger(p.bytes)||p.bytes<4||p.bytes>512||address<sdkBase||address+BigInt(Math.ceil(p.bytes/8)*8)>sdkBase+BigInt(profile.declaredEndRelative))throw Error("Invalid touch fingerprint extent");var h=0x811c9dc5,s="";for(var i=0;i<p.bytes;i+=8){var w=read64(address+BigInt(i));if(typeof w!=="bigint"||w<0n||w>0xffffffffffffffffn)throw Error("Invalid touch profile read");for(var j=0;j<8&&i+j<p.bytes;j++){var b=Number(w>>BigInt(j*8)&255n);h^=b;h=Math.imul(h,0x01000193)>>>0;s+=b.toString(16).padStart(2,"0");}}if(h.toString(16).padStart(8,"0")!==p.fnv1a)throw Error("Touch SDK fingerprint changed");return s;}
 capture(sdkBase,profile.prefix);var block={label:profile.block.label,relativeOffset:profile.block.relativeOffset,prefixHex:capture(sdkBase+BigInt(profile.block.relativeOffset),profile.block)},base="0x"+sdkBase.toString(16);
 return createCivNativeContacts({read64:read64,sdkBase:sdkBase,audit:{sdkBase:base,blocks:[block],source:"fresh live hash-profile proof; no symbol inventory"},inventory:{modules:[{name:"sdk",base:base,declaredEnd:"0x"+(sdkBase+BigInt(profile.declaredEndRelative)).toString(16)}],source:"fresh live hash-profile proof; no symbol inventory"}});
};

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

(async function () {
    "use strict";
    var config=window.__riverRunConfig || {}, maxSeconds=Math.max(30,Math.min(1800,Number(config.maxSeconds)||600));
    var report={schema:"civswitch-river-run/1",durationMs:0,reason:null,runs:0,best:0,shots:0,kills:0,hits:0,
        touchMenuActivations:0,touchFireFrames:0,maxContacts:0,buttonsObserved:{},errors:[]};
    var start=Date.now(),root,canvas,ctx,input,timer,deadline,heartbeat,resolveSession,closed=false;
    var W=1280,H=720,view="menu",selected=0,game=RiverRunModel.create(),best=0,debug=false,last=Date.now(),nextMenuMove=0;
    var steerId=null,anchor=null,lastFrame=null;
    var colors={ink:"#0b1924",paper:"#f4f5dd",lime:"#d0ef88",water:"#175476",grass:"#1d6247",shore:"#73a65a"};
    function clamp(v,a,b){return RiverRunModel.clamp(v,a,b);}
    function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
    function text(s,x,y,size,color,align){ctx.font="bold "+size+"px monospace";ctx.textAlign=align||"left";ctx.fillStyle=color||colors.paper;ctx.fillText(s,x,y);}
    function inside(p,r){return p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h;}
    function points(frame){return (frame.independentTouchContacts||[]).map(function(p){return {id:p.id,x:p.x*W/window.innerWidth,y:p.y*H/window.innerHeight};});}
    function tally(){best=Math.max(best,game.score);report.best=best;report.shots+=game.shots;report.kills+=game.kills;report.hits+=game.hits;}
    function switchView(next){view=next;selected=0;nextMenuMove=Date.now()+200;steerId=null;anchor=null;}
    function begin(){if(report.runs)tally();game=RiverRunModel.create(1942+report.runs*31);report.runs++;switchView("play");}
    function close(reason){if(closed)return;closed=true;report.reason=reason;if(resolveSession)resolveSession();}
    function menuItems(){
        if(view==="pause")return [{label:"RESUME FLIGHT",action:function(){switchView("play");}},{label:"MAIN MENU",action:function(){switchView("menu");}},{label:"EXIT TO LOADER",action:function(){close("menu exit");}}];
        if(view==="gameover")return [{label:"TRY AGAIN",action:begin},{label:"MAIN MENU",action:function(){switchView("menu");}},{label:"EXIT TO LOADER",action:function(){close("menu exit");}}];
        if(view==="controls")return [{label:"BACK",action:function(){switchView("menu");}}];
        return [{label:"START FLIGHT",action:begin},{label:"CONTROLS",action:function(){switchView("controls");}},{label:"EXIT TO LOADER",action:function(){close("menu exit");}}];
    }
    function buttonRect(i){return {x:96,y:(view==="controls"?548:330)+i*80,w:376,h:62};}
    function menuInput(frame,pts){
        var items=menuItems(),now=Date.now(),direction=frame.buttons.Down?-1:frame.buttons.Up?1:frame.sticks.left.y;
        if(frame.pressed.indexOf("Down")>=0||(direction < -0.55&&now>=nextMenuMove)){selected=(selected+1)%items.length;nextMenuMove=now+220;}
        if(frame.pressed.indexOf("Up")>=0||(direction > 0.55&&now>=nextMenuMove)){selected=(selected+items.length-1)%items.length;nextMenuMove=now+220;}
        if(frame.pressed.indexOf("B")>=0&&view!=="menu"){switchView(view==="pause"?"play":"menu");return;}
        if(frame.pressed.indexOf("Plus")>=0&&view==="pause"){switchView("play");return;}
        if(frame.pressed.indexOf("A")>=0){items[selected].action();return;}
        for(var j=0;j<pts.length;j++)if(frame.touch.startedIds.indexOf(pts[j].id)>=0){
            for(var i=0;i<items.length;i++)if(inside(pts[j],buttonRect(i))){report.touchMenuActivations++;items[i].action();return;}
        }
    }
    var fireBox={x:1052,y:564,w:172,h:112},pauseBox={x:1110,y:12,w:138,h:40};
    function playInput(frame,pts,dt){
        if(frame.pressed.indexOf("Plus")>=0){switchView("pause");return;}
        if(frame.pressed.indexOf("B")>=0){switchView("menu");return;}
        for(var i=0;i<pts.length;i++)if(frame.touch.startedIds.indexOf(pts[i].id)>=0&&inside(pts[i],pauseBox)){switchView("pause");return;}
        var stick=frame.sticks.left,x=Math.abs(stick.x)>0.15?stick.x:0,y=Math.abs(stick.y)>0.15?-stick.y:0;
        x+=(frame.buttons.Right?1:0)-(frame.buttons.Left?1:0);y+=(frame.buttons.Down?1:0)-(frame.buttons.Up?1:0);
        var steer=pts.filter(function(p){return p.id===steerId;})[0];
        if(!steer){steerId=null;anchor=null;steer=pts.filter(function(p){return p.x<W*0.65&&p.y>80;})[0];if(steer){steerId=steer.id;anchor={x:steer.x,y:steer.y};}}
        if(steer){x+=clamp((steer.x-anchor.x)/75,-1,1);y+=clamp((steer.y-anchor.y)/75,-1,1);}
        var touchFire=pts.some(function(p){return p.id!==steerId&&inside(p,fireBox);});
        if(touchFire)report.touchFireFrames++;
        RiverRunModel.step(game,{x:x,y:y,fire:frame.buttons.A||frame.buttons.ZR||touchFire,
            aim:Math.abs(frame.sticks.right.x)>0.2?frame.sticks.right.x:0,slow:frame.buttons.L,boost:frame.buttons.R},dt);
        best=Math.max(best,game.score);if(game.gameover)switchView("gameover");
    }
    function boat(x,y){
        rect(x-23,y-30,46,58,"#081f2b");rect(x-18,y-25,36,48,"#d4dcc2");rect(x-14,y-21,28,24,"#d5574a");
        rect(x-10,y+8,20,10,"#173849");rect(x-4,y-38,8,16,"#f0bd66");
    }
    function plane(x,y){
        ctx.save();ctx.translate(x,y);
        var flash=game.player.invulnerable>0&&Math.floor(game.time*7)%2===0;
        var color=flash?"#ffffff":"#f3c863";
        rect(-5,-25,10,48,color);rect(-27,-1,54,10,color);rect(-15,18,30,7,color);rect(-3,-16,6,12,"#164969");
        if(view==="play")rect(-3,27,6,8+Math.floor(game.time*20)%5,"#ef7849");
        ctx.restore();
    }
    function world(){
        rect(0,0,W,H,colors.grass);
        ctx.beginPath();
        for(var y=-24;y<=H+24;y+=24){var bank=RiverRunModel.river(game.distance+H-y);if(y===-24)ctx.moveTo(bank.center-bank.width/2-14,y);else ctx.lineTo(bank.center-bank.width/2-14,y);}
        for(var y=H+24;y>=-24;y-=24){var bank=RiverRunModel.river(game.distance+H-y);ctx.lineTo(bank.center+bank.width/2+14,y);}ctx.closePath();ctx.fillStyle=colors.shore;ctx.fill();
        ctx.beginPath();
        for(var y=-24;y<=H+24;y+=24){var bank=RiverRunModel.river(game.distance+H-y);if(y===-24)ctx.moveTo(bank.center-bank.width/2,y);else ctx.lineTo(bank.center-bank.width/2,y);}
        for(var y=H+24;y>=-24;y-=24){var bank=RiverRunModel.river(game.distance+H-y);ctx.lineTo(bank.center+bank.width/2,y);}ctx.closePath();ctx.fillStyle=colors.water;ctx.fill();
        for(var i=0;i<16;i++){
            var row=i*58+(game.distance%58),b=RiverRunModel.river(game.distance+H-row);
            rect(b.center-120+(i%3)*48,row,38,3,"#226889");rect(b.center+105-(i%2)*28,row+20,22,3,"#226889");
            var tx=b.center-b.width/2-74-(i%3)*42,ty=row;
            rect(tx+10,ty+17,8,12,"#143e2f");rect(tx,ty,28,23,"#144b36");rect(tx+5,ty-8,18,18,"#28754c");
            var tx=b.center+b.width/2+48+(i%3)*48;
            rect(tx+10,ty+17,8,12,"#143e2f");rect(tx,ty,28,23,"#144b36");rect(tx+5,ty-8,18,18,"#28754c");
        }
        game.boats.forEach(function(b){boat(b.x,H-(b.z-game.distance));});
        if(!report.runs){boat(925,220);boat(735,430);}
        game.bullets.forEach(function(b){rect(b.x-3,H-(b.z-game.distance)-10,6,18,"#f8ed9e");});
        plane(game.player.x,game.player.y);
    }
    function hud(){
        rect(0,0,W,66,colors.ink);text("RIVER RUN",28,43,25,colors.lime);
        text("SCORE "+String(game.score).padStart(5,"0"),290,43,25);text("BEST "+String(best).padStart(5,"0"),586,43,25,"#a8c8c4");
        text("LIVES "+game.player.lives,865,43,25,"#f3c863");
        rect(pauseBox.x,pauseBox.y,pauseBox.w,pauseBox.h,"#23434c");text("PAUSE",1179,40,19,colors.paper,"center");
        rect(fireBox.x,fireBox.y,fireBox.w,fireBox.h,"#102f40");ctx.strokeStyle=colors.lime;ctx.lineWidth=3;ctx.strokeRect(fireBox.x,fireBox.y,fireBox.w,fireBox.h);
        text("FIRE",1138,628,30,colors.lime,"center");text("A / ZR",1138,657,16,"#b6cbd0","center");
        text("DRAG TO STEER",42,672,18,"#d1e4c3");text("+ PAUSE   B MENU   - EXIT",42,700,16,"#b6d0bc");
        if(anchor){ctx.beginPath();ctx.arc(anchor.x,anchor.y,62,0,Math.PI*2);ctx.strokeStyle="#e5eec2";ctx.lineWidth=2;ctx.stroke();}
        if(debug&&lastFrame){
            rect(32,86,590,96,"#0b1924");var f=lastFrame;
            text("HELD "+Object.keys(f.buttons).filter(function(k){return f.buttons[k];}).join(" "),48,113,16,colors.lime);
            text("L "+f.sticks.left.x.toFixed(2)+","+f.sticks.left.y.toFixed(2)+"   R "+f.sticks.right.x.toFixed(2)+","+f.sticks.right.y.toFixed(2),48,141,16);
            text("FINGERS "+(f.independentTouchContacts||[]).map(function(p){return p.id;}).join(" "),48,168,16);
        }
    }
    function menu(){
        rect(0,0,568,H,"#0b1924");rect(568,0,5,H,colors.lime);
        text("FLIGHT TEST / 01",96,98,20,colors.lime);text("RIVER",90,192,82);text("RUN",90,270,82);
        if(view==="controls"){
            text("HOW TO FLY",96,325,25,colors.lime);
            ["Left stick / D-pad: steer","A or ZR: fire","Right stick: aim shots","L: slow    R: boost","Plus: pause    B: menu","X: input display    Minus: exit","Touch: drag left + hold FIRE"].forEach(function(s,i){text(s,96,360+i*25,17,colors.paper);});
        }else{
            if(view==="pause")text("FLIGHT PAUSED",96,308,20,colors.lime);
            else if(view==="gameover")text("FLIGHT OVER / SCORE "+game.score,96,308,20,"#f3c863");
        }
        menuItems().forEach(function(item,i){var r=buttonRect(i);rect(r.x,r.y,r.w,r.h,i===selected?colors.lime:"#19323b");text(item.label,r.x+22,r.y+40,23,i===selected?colors.ink:colors.paper);});
        text("TAP A BUTTON OR USE D-PAD + A",96,650,15,"#93b3b3");text("SIMPLE RIVER FLIGHT / THREE LIVES",96,678,14,"#93b3b3");
        if(view==="menu"){text("DODGE THE BANKS.",790,612,24);text("CLEAR THE RIVER.",790,646,24,colors.lime);}
    }
    function draw(){world();if(view==="play")hud();else menu();}
    function tick(){
        if(closed)return;
        try{
            var now=Date.now(),dt=clamp((now-last)/1000,0,0.05);last=now;
            input.pollTouch();var f=input.drain();lastFrame=f;var pts=points(f);
            report.maxContacts=Math.max(report.maxContacts,pts.length);
            Object.keys(f.buttons).forEach(function(k){if(f.buttons[k])report.buttonsObserved[k]=true;});
            if(f.pressed.indexOf("Minus")>=0){close("Minus exit");return;}
            if(f.pressed.indexOf("X")>=0)debug=!debug;
            if(view==="play")playInput(f,pts,dt);else menuInput(f,pts);
            draw();
        }catch(e){report.errors.push(String(e&&e.message||e).slice(0,180));close("runtime error");}
    }
    try{
        var nativeTouch=createCivVerifiedNativeTouch(read64,sdk_base);
        input=createCivInputAdapter(engine,{nativeTouchReader:nativeTouch});
        root=document.createElement("div");Object.assign(root.style,{position:"fixed",left:"0",top:"0",right:"0",bottom:"0",zIndex:"2147483010",backgroundColor:colors.ink,pointerEvents:"none"});
        canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;Object.assign(canvas.style,{display:"block",width:"100%",height:"100%"});root.appendChild(canvas);document.body.appendChild(root);
        ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas 2D unavailable in this runtime");
        ctx.imageSmoothingEnabled=false;input.attach();draw();
        await new Promise(function(resolve){resolveSession=resolve;timer=setInterval(tick,33);deadline=setTimeout(function(){close("session time limit");},maxSeconds*1000);
            heartbeat=setInterval(function(){try{var p=log("RIVER_RUN alive mode="+view+" score="+game.score);if(p&&p.catch)p.catch(function(){});}catch(_){}},15000);});
    }catch(e){report.errors.push(String(e&&e.message||e).slice(0,180));report.reason="startup error";}
    finally{
        clearInterval(timer);clearInterval(heartbeat);clearTimeout(deadline);
        if(input){try{input.detach();}catch(e){report.errors.push("cleanup: "+String(e).slice(0,100));}}
        if(root&&root.parentNode)root.parentNode.removeChild(root);
        if(report.runs)tally();report.durationMs=Date.now()-start;
    }
    window.__civRiverRunLastReport=report;
    if(typeof sendCivInputProReport==="function")await sendCivInputProReport(report);
})();
