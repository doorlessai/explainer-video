"""Narration + music + SFX -> out/mix.wav at -14 LUFS. Ducking and foley come from the repo's own audio engine."""
import json, sys, subprocess, numpy as np, re, os
sys.path.insert(0,'../../core/audio')
from mix_master import read_wav_stereo, compute_ducking_envelope
from synth_audio import SR, synth_sfx, write_wav_stereo
js=lambda p: json.loads(subprocess.check_output(['node','--input-type=module','-e',f"import fs from 'fs'; const d=await import('data:text/javascript;base64,'+fs.readFileSync('{p}').toString('base64')); console.log(JSON.stringify(d.default))"]))
REF,NOW,EV=js('clock_ref.js'),js('clock_now.js'),js('events.js'); LEAD=.6
film=lambda v: float(np.interp(v,REF,NOW)+ (v-REF[-1] if v>REF[-1] else 0)+LEAD)
dur=round((NOW[-1]+LEAD+3.6)*30)/30; n=int(dur*SR)
def place(buf,clip,t,g=1.0,fi=.01,fo=.05):
    c=clip.copy()*g; a=int(fi*SR); b=int(fo*SR)
    if a: c[:a]*=np.linspace(0,1,a)[:,None]
    if b: c[-b:]*=np.linspace(1,0,b)[:,None]
    s=int(t*SR); k=min(len(c),n-s)
    if k>0: buf[s:s+k]+=c[:k]
voice=np.zeros((n,2)); place(voice,read_wav_stereo('assets/voice_viraj.mp3'),LEAD); duck=compute_ducking_envelope(voice,n,-7.5)[:,None]
# The music's climax (~1:45) should land on the take-off: start the track part-way so both line up
mus=read_wav_stereo('assets/music.mp3'); music=np.zeros((n,2)); place(music,mus,0,.42,.8,.1)
f=int(2.6*SR); music[-f:]*=np.linspace(1,0,f)[:,None]**1.5
fx=np.zeros((n,2))
for i,(v,name,g) in enumerate(EV): place(fx,synth_sfx(name,seed=100+i*17,pan=0)*g*.55,film(v),1,0,.0)
fly=read_wav_stereo('assets/sfx_flyer.mp3'); jet=read_wav_stereo('assets/sfx_jet.mp3'); nrm=lambda a:a/max(1e-6,np.abs(a).max())
place(fx,nrm(fly),film(18.0),.22,.4,1.2); place(fx,nrm(jet),film(99.2),.42,.6,1.6); place(fx,nrm(jet)[int(3*SR):int(7*SR)],film(7.8),.13,1,1.6)
mix=voice*.95+music*duck+fx*(.55+.45*duck); mix*=min(1,.92/np.abs(mix).max())
os.makedirs('out',exist_ok=True); write_wav_stereo('out/pre.wav',mix)
lim='loudnorm=I=-14:TP=-1.5:LRA=11'
p=subprocess.run(['ffmpeg','-hide_banner','-i','out/pre.wav','-af',lim+':print_format=json','-f','null','-'],capture_output=True,text=True).stderr; j=json.loads(p[p.rindex('{'):])
subprocess.run(['ffmpeg','-v','error','-y','-i','out/pre.wav','-af',f"{lim}:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:offset={j['target_offset']}",'-ar',str(SR),'out/mix.wav'],check=True); os.remove('out/pre.wav')
print('duration',dur,'voice peak',np.abs(voice).max(), 'take-off at',round(film(105),1))
# music loudness profile, to see where its climax sits
r=[round(float(np.sqrt((mus[int(i*SR):int((i+5)*SR)]**2).mean())),3) for i in range(0,120,5)]; print(r)
