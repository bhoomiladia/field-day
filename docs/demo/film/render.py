import asyncio, subprocess, sys, os
from playwright.async_api import async_playwright
FPS=30
async def render_scene(b, name):
    pg=await b.new_page(viewport={"width":1920,"height":1080})
    await pg.goto("http://localhost:8800/film.html"); await pg.wait_for_timeout(600)
    dur=(await pg.evaluate("durations()"))[name]
    n=int(round(dur*FPS)); tmp=f"scenes/{name}.part.mp4"
    ff=subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","image2pipe","-framerate",str(FPS),"-c:v","mjpeg","-i","-","-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-r",str(FPS),"-f","mp4",tmp],stdin=subprocess.PIPE)
    for i in range(n):
        await pg.evaluate(f"render('{name}',{i/FPS})")
        ff.stdin.write(await pg.screenshot(type="jpeg", quality=92))
    ff.stdin.close(); rc=ff.wait()
    if rc==0: os.replace(tmp, f"scenes/{name}.mp4")
    await pg.close(); print(name, n, "frames, rc", rc, flush=True)
async def main(names):
    os.makedirs("scenes", exist_ok=True)
    async with async_playwright() as p:
        b=await p.chromium.launch()
        await asyncio.gather(*[render_scene(b,n) for n in names])
        await b.close()
asyncio.run(main(sys.argv[1:]))
