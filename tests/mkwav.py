import numpy as np, wave, sys
sr=48000
def piano(m, dur, amp=0.35):
    f=440*2**((m-69)/12); t=np.arange(int(sr*dur))/sr
    y=np.zeros_like(t)
    for k,a in enumerate([1,0.6,0.35,0.25,0.15,0.1],1):
        fk=f*k*np.sqrt(1+0.0004*k*k)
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
