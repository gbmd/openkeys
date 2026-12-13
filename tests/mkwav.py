import numpy as np, wave, sys
sr=48000
import os
HARSH=os.environ.get('HARSH')=='1'
def piano(m, dur, amp=0.35):
    f=440*2**((m-69)/12); t=np.arange(int(sr*dur))/sr
    y=np.zeros_like(t)
    # low piano notes (below C3) have a weak fundamental and strong overtones
    amps=[0.12,1,0.85,0.6,0.45,0.3,0.22,0.15] if m<48 else [1,0.6,0.35,0.25,0.15,0.1]
    B=0.0004
    if HARSH and m<50:   # phone mic: almost no fundamental, louder 3rd partial, stretched partials, quieter overall
        amps=[0.0,0.15,1.0,0.8,0.6,0.45,0.3,0.25,0.2,0.15]; B=0.0016; amp*=0.35; f*=2**(-30/1200)
    for k,a in enumerate(amps,1):
        fk=f*k*np.sqrt(1+B*k*k)
        y+=a*np.sin(2*np.pi*fk*t)*np.exp(-t*(1.5+k*0.8))
    y*=np.minimum(1,t/0.004)
    return amp*y/2.5
def chord(ms,dur): return sum(piano(m,dur,0.3) for m in ms)
seq=sys.argv[2]; gap=float(sys.argv[3]) if len(sys.argv)>3 else 0.55
out=[np.zeros(int(sr*1.0))]
for tok in seq.split():
    ms=[int(x) for x in tok.split('+')]
    seg=chord(ms,gap) if len(ms)>1 else piano(ms[0],gap)
    out.append(seg)
out.append(np.zeros(int(sr*1.0)))
y=np.concatenate(out); y+=np.random.randn(len(y))*0.0015
y=np.clip(y,-1,1)
w=wave.open(sys.argv[1],'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
w.writeframes((y*32767).astype(np.int16).tobytes()); w.close()
print(len(y)/sr,'s')
