// Desktop simulation only. Never included in the console payload.
var read64=function(){throw Error("Desktop preview has no native memory");},sdk_base=0n;
var engine=(function(){var callbacks=[];return {on:function(type,fn){callbacks.push(fn);},off:function(type,fn){callbacks=callbacks.filter(function(f){return f!==fn;});},emit:function(name,status,x,y){callbacks.slice().forEach(function(fn){fn(name,status,x||0,y||0);});},count:function(){return callbacks.length;}};})();
var log=function(){return Promise.resolve();};
window.__riverRunConfig={maxSeconds:600};
window.sendCivInputProReport=function(report){window.__riverPreview.report=report;};
window.__riverPreview={points:null,state:null,report:null,setContacts:function(p){this.points=p;},emit:engine.emit};
var previewPointers=new Map(),previewPrevious=[],previewLast=new Map();
createCivVerifiedNativeTouch=function(){return {poll:function(){
    var points=window.__riverPreview.points===null?Array.from(previewPointers.values()):window.__riverPreview.points;
    var ids=points.map(function(p){return p.id;}),started=ids.filter(function(id){return previewPrevious.indexOf(id)<0;}),ended=previewPrevious.filter(function(id){return ids.indexOf(id)<0;});
    var moved=points.filter(function(p){var old=previewLast.get(p.id);return old&&(old.x!==p.x||old.y!==p.y);}).map(function(p){return p.id;});
    previewPrevious=ids;previewLast=new Map(points.map(function(p){return [p.id,{x:p.x,y:p.y}];}));
    return {samplingNumber:String(Date.now()),contacts:points,started:started,moved:moved,ended:ended};
}};};
window.addEventListener("pointerdown",function(e){previewPointers.set(e.pointerId,{id:e.pointerId,x:e.clientX,y:e.clientY});},true);
window.addEventListener("pointermove",function(e){if(previewPointers.has(e.pointerId))previewPointers.set(e.pointerId,{id:e.pointerId,x:e.clientX,y:e.clientY});},true);
["pointerup","pointercancel"].forEach(function(type){window.addEventListener(type,function(e){previewPointers.delete(e.pointerId);},true);});
var previewKeys=Object.create(null),previewMap={ArrowUp:"nav-up",ArrowDown:"nav-down",ArrowLeft:"nav-left",ArrowRight:"nav-right",Enter:"accept",Space:"accept",Escape:"cancel",KeyP:"sys-menu",KeyQ:"shell-action-5",KeyX:"shell-action-1",KeyZ:"nav-shell-next",ShiftLeft:"nav-next",ControlLeft:"nav-previous"};
function previewKey(e,down){
    if(e.repeat)return;previewKeys[e.code]=down;
    if(previewMap[e.code]){e.preventDefault();engine.emit(previewMap[e.code],down?0:1,0,0);}
    if(["KeyW","KeyA","KeyS","KeyD"].indexOf(e.code)>=0){
        e.preventDefault();var x=(previewKeys.KeyD?1:0)-(previewKeys.KeyA?1:0),y=(previewKeys.KeyW?1:0)-(previewKeys.KeyS?1:0);engine.emit("nav-move",x||y?2:1,x,y);
    }
}
window.addEventListener("keydown",function(e){previewKey(e,true);});window.addEventListener("keyup",function(e){previewKey(e,false);});
var previewStep=RiverRunModel.step;RiverRunModel.step=function(state,input,dt){previewStep(state,input,dt);window.__riverPreview.state=state;};
