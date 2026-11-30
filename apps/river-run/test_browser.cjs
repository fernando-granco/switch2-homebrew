// Optional offline visual check; never opens a console connection.
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict"),{pathToFileURL}=require("node:url");
(async()=>{
    const browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{})});
    try{
        const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];page.on("pageerror",e=>errors.push(e.message));
        const shots=path.join(__dirname,"screenshots");fs.mkdirSync(shots,{recursive:true});
        await page.goto(pathToFileURL(path.join(__dirname,"preview.html")).href);
        await page.waitForFunction(()=>engine.count()===1);
        await page.screenshot({path:path.join(shots,"menu.png")});
        await page.mouse.click(160,440,{delay:90});await page.waitForTimeout(120);
        await page.screenshot({path:path.join(shots,"controls.png")});
        await page.mouse.click(160,580,{delay:90});await page.waitForTimeout(100);
        await page.mouse.click(160,360,{delay:90});
        await page.waitForFunction(()=>window.__riverPreview.state&&window.__riverPreview.state.distance>0);
        await page.keyboard.down("KeyD");await page.keyboard.down("Space");await page.waitForTimeout(350);await page.keyboard.up("KeyD");await page.keyboard.up("Space");
        await page.evaluate(()=>window.__riverPreview.setContacts([{id:11,x:240,y:480}]));await page.waitForTimeout(100);
        await page.evaluate(()=>window.__riverPreview.setContacts([{id:11,x:280,y:470},{id:12,x:1130,y:620}]));await page.waitForTimeout(500);
        await page.evaluate(()=>window.__riverPreview.setContacts(null));await page.waitForTimeout(650);
        await page.screenshot({path:path.join(shots,"flight.png")});
        await page.keyboard.press("KeyP");await page.waitForTimeout(120);
        const paused=await page.evaluate(()=>window.__riverPreview.state.distance);await page.waitForTimeout(180);assert.equal(await page.evaluate(()=>window.__riverPreview.state.distance),paused);
        await page.screenshot({path:path.join(shots,"pause.png")});
        await page.keyboard.press("Escape");await page.waitForTimeout(100);await page.keyboard.press("Escape");await page.waitForTimeout(100);
        await page.mouse.click(160,520,{delay:90});await page.waitForFunction(()=>window.__riverPreview.report);
        const report=await page.evaluate(()=>window.__riverPreview.report);assert.equal(report.errors.length,0);assert.equal(report.maxContacts,2);assert(report.shots>0);assert(report.touchMenuActivations>=4);
        assert.equal(await page.evaluate(()=>engine.count()),0);assert.equal(await page.locator("canvas").count(),0);assert.deepEqual(errors,[]);
        fs.writeFileSync(path.join(shots,"desktop-session.json"),JSON.stringify(report,null,2)+"\n");
        console.log("PASS: desktop touch menu/controls/start/exit, controller and two-contact play, pause, screenshots and full cleanup");
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
