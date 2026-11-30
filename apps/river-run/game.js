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
