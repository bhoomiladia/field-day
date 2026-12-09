import subprocess, sys, os
D=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0","video_silent.mp4"]).strip())
sfx=[("assets/riser.mp3",10.6,4.4,0.5),("assets/impact-bass-1.mp3",17.4,2.1,0.8)]
sfx+=[("assets/whoosh-cinematic.mp3",b-0.9,1.8,0.45) for b in [25,38,50,66,80]]
sfx+=[("assets/pop.mp3",t,0.7,0.6) for t in [6.5,8.0,9.5,54.3,56.9,60.6,82.3,83.1,83.9]]
inputs=["-i","video_silent.mp4","-i","assets/bed.mp3"]
filt=[f"[1:a]atrim=0:{D},asetpts=PTS-STARTPTS,volume=0.55,afade=t=in:st=0:d=1.5,afade=t=out:st={D-4}:d=4[bed]"]; labels=["[bed]"]
for k,(f,st,tr,g) in enumerate(sfx):
    inputs+=["-i",f]; ms=int(st*1000)
    filt.append(f"[{k+2}:a]atrim=0:{tr},asetpts=PTS-STARTPTS,volume={g},adelay={ms}|{ms}[s{k}]"); labels.append(f"[s{k}]")
# voiceover: a few short lines; the music ducks under them
import json
vo=json.load(open("assets/vo.json")); vlabels=[]
base=len(sfx)+2
for j,(t,fn,dur,text) in enumerate(vo):
    inputs+=["-i","assets/"+fn]; ms=int(t*1000)
    filt.append(f"[{base+j}:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.6,adelay={ms}|{ms}[v{j}]"); vlabels.append(f"[v{j}]")
filt.append("".join(vlabels)+f"amix=inputs={len(vlabels)}:normalize=0,apad[vo]")
filt.append("[vo]asplit=2[vo1][vo2]")
filt.append("".join(labels)+f"amix=inputs={len(labels)}:normalize=0[music]")
filt.append("[music][vo1]sidechaincompress=threshold=0.02:ratio=6:attack=60:release=450[ducked]")
filt.append(f"[ducked][vo2]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,atrim=0:{D}[a]")
r=subprocess.run(["ffmpeg","-y","-loglevel","error"]+inputs+["-filter_complex",";".join(filt),"-map","0:v","-map","[a]","-c:v","copy","-c:a","aac","-b:a","192k","-ar","48000","-movflags","+faststart","field-day-demo.part.mp4"])
if r.returncode==0: os.replace("field-day-demo.part.mp4","field-day-demo.mp4")
print("rc",r.returncode,"dur",D)
