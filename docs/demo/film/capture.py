import asyncio, base64, json, os, time
from playwright.async_api import async_playwright
OUT="/home/claude/film/raw"
async def main():
    frames=[]; marks={}
    async with async_playwright() as p:
        b=await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--hide-scrollbars"])
        ctx=await b.new_context(viewport={"width":1280,"height":960})
        pg=await ctx.new_page()
        cdp=await ctx.new_cdp_session(pg)
        t0=[None]
        def on_frame(ev):
            ts=time.time()
            if t0[0] is None: t0[0]=ts
            frames.append((ts-t0[0], ev["data"]))
            asyncio.ensure_future(cdp.send("Page.screencastFrameAck",{"sessionId":ev["sessionId"]}))
        cdp.on("Page.screencastFrame", on_frame)
        await pg.goto("http://localhost:3200/app", wait_until="networkidle")
        await pg.mouse.move(1200,900)
        await cdp.send("Page.startScreencast",{"format":"jpeg","quality":92,"maxWidth":1280,"maxHeight":960,"everyNthFrame":1})
        def mark(k): marks[k]=time.time()-(t0[0] or time.time())
        await pg.wait_for_timeout(2500); mark("form")
        await pg.wait_for_timeout(1200)
        chip=pg.get_by_role("button", name="Birthday party")
        box=await chip.bounding_box()
        await pg.mouse.move(box["x"]+box["width"]/2, box["y"]+box["height"]/2, steps=25)
        await pg.wait_for_timeout(400); await chip.click(); mark("filled")
        await pg.wait_for_timeout(2500)
        btn=pg.get_by_role("button", name="Plan my event")
        box=await btn.bounding_box()
        await pg.mouse.move(box["x"]+box["width"]/2, box["y"]+box["height"]/2, steps=30)
        await pg.wait_for_timeout(500)
        # slow the stream so the agent hand-offs are watchable (the offline agents answer instantly)
        await cdp.send("Network.enable")
        await cdp.send("Network.emulateNetworkConditions",{"offline":False,"latency":0,"downloadThroughput":650,"uploadThroughput":-1})
        mark("plan"); await btn.click()
        await pg.wait_for_timeout(1500); mark("room")
        for _ in range(60):
            if await pg.get_by_text("Signed off after").count(): break
            await pg.wait_for_timeout(500)
        mark("signed")
        await cdp.send("Network.emulateNetworkConditions",{"offline":False,"latency":0,"downloadThroughput":-1,"uploadThroughput":-1})
        await pg.wait_for_timeout(2500)
        h=await pg.evaluate("(()=>{const e=[...document.querySelectorAll('h2,h1')].find(x=>/plan$/i.test(x.textContent.trim())&&x.textContent.length<60);return e?e.getBoundingClientRect().top:0})()")
        steps=int(max(0,h-120)/60)
        for _ in range(steps):
            await pg.mouse.wheel(0,60); await pg.wait_for_timeout(60)
        mark("results"); await pg.wait_for_timeout(2500)
        for tab in ["Budget","Checklist","Review log"]:
            t=pg.get_by_role("tab", name=tab) if await pg.get_by_role("tab", name=tab).count() else pg.get_by_text(tab, exact=False).first
            bb=await t.bounding_box()
            await pg.mouse.move(bb["x"]+bb["width"]/2, bb["y"]+bb["height"]/2, steps=20)
            await t.click(); mark("tab_"+tab); await pg.wait_for_timeout(2800)
        mark("end")
        await cdp.send("Page.stopScreencast")
        await b.close()
    os.makedirs(OUT, exist_ok=True)
    idx=[]
    for i,(t,d) in enumerate(frames):
        fn=f"{OUT}/f{i:05d}.jpg"; open(fn,"wb").write(base64.b64decode(d)); idx.append([t,fn])
    json.dump({"frames":idx,"marks":marks}, open(f"{OUT}/index.json","w"))
    print(len(frames), "frames", marks)
asyncio.run(main())
