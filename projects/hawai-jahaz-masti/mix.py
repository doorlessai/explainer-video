"""Narration (sped up, comic pauses let in) + music + SFX -> out/mix.wav at -14 LUFS."""
import json, sys, subprocess, numpy as np, os
sys.path.insert(0,'../../core/audio')
from mix_master import read_wav_stereo, compute_ducking_envelope
from synth_audio import SR, synth_sfx, write_wav_stereo
os.makedirs('out',exist_ok=True)
C=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import * as c from './clock.js'; import {readFileSync as r} from 'fs'; const e=(await import('data:text/javascript;base64,'+r('events.js').toString('base64'))).default; console.log(JSON.stringify({dur:c.DUR,lead:c.LEAD,tempo:c.TEMPO,pauses:c.PAUSES,ev:e.map(([v,n,g])=>[c.toFilm(v),n,g]),f:Object.fromEntries([7.6,30.45,53.42,70.2,75.02,66,69.4,83.72,95.24,97,99.95,101.5,49.9].map(v=>[v,c.toFilm(v)]))}))"],cwd=os.path.dirname(os.path.abspath(__file__)) or '.'))
F={float(k):v for k,v in C['f'].items()}; n=int(C['dur']*SR)
def place(buf,clip,t,g=1.0,fi=.01,fo=.05):
    if t<0: clip=clip[int(-t*SR):]; t=0
    c=clip.copy()*g; a=int(fi*SR); b=int(fo*SR)
    if a: c[:a]*=np.linspace(0,1,a)[:,None]
    if b: c[-b:]*=np.linspace(1,0,b)[:,None]
    s=int(t*SR); k=min(len(c),n-s)
    if k>0: buf[s:s+k]+=c[:k]
# voice: pitch-preserving speed-up, light presence and compression, then cut at the pauses
subprocess.run(['ffmpeg','-v','error','-y','-i','assets/voice_viraj.mp3','-af',f"rubberband=tempo={C['tempo']}:formant=preserved:pitchq=quality,highpass=f=75,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120:makeup=2,equalizer=f=3200:t=q:w=1.1:g=2",'-ar',str(SR),'-ac','2','out/v.wav'],check=True)
vo=read_wav_stereo('out/v.wav'); print('voice length',len(vo)/SR,'expected',105.639/C['tempo']); voice=np.zeros((n,2)); p0=0; shift=C['lead']
for p,d in C['pauses']+[[1e9,0]]:
    a=int(p0/C['tempo']*SR); b=min(len(vo),int(p/C['tempo']*SR)); place(voice,vo[a:b],a/SR+shift,1,.004,.004); shift+=d; p0=p
duck=compute_ducking_envelope(voice,n,-7)[:,None]
# music: two bar-matched cuts so the suspense lands on the wing test and the big return on "पास!"
mus=read_wav_stereo('assets/music.mp3'); hop=int(.02*SR); mono=mus.mean(1); fr=np.array([np.log1p(np.abs(np.fft.rfft(mono[i:i+4096]*np.hanning(4096)))[:300].reshape(60,5).sum(1)) for i in range(0,len(mono)-4096,hop)]); fr=(fr-fr.mean(0))/(fr.std(0)+1e-6)
def cut(a0,a1,L0,L1):
    best=None; w=60
    for a in range(int(a0/.02),int(a1/.02),2):
        for L in range(int(L0/.02),int(L1/.02)):
            s=(fr[a-w:a+w]*fr[a+L-w:a+L+w]).mean()
            if best is None or s>best[0]: best=(s,a*.02,L*.02)
    return best
c1=cut(38,60,78-F[83.72]-.7,78-F[83.72]+.7); c2=cut(80,84,(92-F[95.24])-c1[2]-.02,(92-F[95.24])-c1[2]+.02); print('music cuts (match, at, length)',c1,c2)
segs=[(0,c1[1]),(c1[1]+c1[2],c2[1]),(c2[1]+c2[2],len(mus)/SR)]; music=np.zeros((n,2)); t=0; x=.06
for i,(a,b) in enumerate(segs):
    s=mus[max(0,int((a-(x/2 if i else 0))*SR)):int((b+x/2)*SR)]; place(music,s,t-(x/2 if i else 0),.5,x if i else .3,x); t+=b-a
f=int(1.6*SR); music[-f:]*=np.linspace(1,0,f)[:,None]**1.3
fx=np.zeros((n,2)); nrm=lambda a:a/max(1e-6,np.abs(a).max()); load=lambda k:nrm(read_wav_stereo(f'assets/sfx_{k}.mp3'))
for i,(t,name,g) in enumerate(C['ev']): place(fx,synth_sfx(name,seed=100+i*17,pan=0)*g*.6,t,1,0,.0)
fall,spl,spin,cheer,jet=map(load,['fall','splash','spin','cheer','jet'])
place(fx,fall,F[30.45]-2.0,.5,.3,.6); place(fx,spl,F[53.42]-.05,.55,.01,1); place(fx,spin,F[70.2]-.3,.34,.4,1.2); place(fx,fall[int(1.95*SR):],F[75.02],.6,.0,.5)
place(fx,cheer,F[95.24],.42,.05,1.2); place(fx,cheer,F[101.5],.42,.05,1.2); place(fx,cheer[:int(1.6*SR)],F[49.9],.2,.1,.6)
place(fx,jet[int(2.5*SR):int(6*SR)],F[7.6]-.6,.26,.8,1.2); place(fx,jet[int(3*SR):int(5*SR)],F[66]-.6,.3,.4,.4); place(fx,jet[int(3.5*SR):int(5.5*SR)],F[69.4],.3,.1,1.2); place(fx,jet,F[97],.42,.6,1.6)
mix=voice*1.0+music*duck+fx*(.6+.4*duck); mix*=min(1,.92/np.abs(mix).max()); rms=lambda b:round(20*np.log10(np.sqrt((b**2).mean())+1e-9),1); print('rms dB voice/music/fx',rms(voice),rms(music*duck),rms(fx*(.6+.4*duck)))
write_wav_stereo('out/pre.wav',mix); lim='alimiter=limit=.8:attack=3:release=60,loudnorm=I=-14:TP=-1.5:LRA=11'
p=subprocess.run(['ffmpeg','-hide_banner','-i','out/pre.wav','-af',lim+':print_format=json','-f','null','-'],capture_output=True,text=True).stderr; j=json.loads(p[p.rindex('{'):])
subprocess.run(['ffmpeg','-v','error','-y','-i','out/pre.wav','-af',f"{lim}:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:offset={j['target_offset']}",'-ar',str(SR),'out/mix.wav'],check=True); os.remove('out/pre.wav'); print('duration',C['dur'])
