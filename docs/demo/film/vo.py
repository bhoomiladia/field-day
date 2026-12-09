import soundfile as sf, json
from kokoro_onnx import Kokoro
k=Kokoro("kokoro-v1.0.onnx","voices-v1.0.bin")
LINES=[
 (0.9,"Every event starts with a forecast."),
 (11.3,"And usually, you find out on the day."),
 (17.5,"Meet Field Day."),
 (19.7,"Three AI agents plan your event. One of them tries to break it."),
 (25.9,"Four details. That's all it needs."),
 (38.9,"Chair plans. Analyst builds."),
 (54.2,"No rain plan for a terrace party? Sent back."),
 (60.7,"Fixed, and checked again."),
 (66.9,"Only then is it signed off."),
 (80.9,"Forecast: clear."),
 (89.6,"Field Day. Plans that hold, rain or shine."),
]
out=[]
for i,(t,text) in enumerate(LINES):
    a,sr=k.create(text, voice="af_heart", speed=0.95, lang="en-us")
    fn=f"vo_{i:02d}.wav"; sf.write(fn,a,sr); out.append((t,fn,len(a)/sr,text))
    print(f"{t:6.1f} {len(a)/sr:4.1f}s  {text}")
json.dump(out,open("vo.json","w"))
