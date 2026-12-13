# Harder, more realistic piano + phone-mic simulation:
# two/three detuned strings per note (beating), stretched partials, per-partial decay,
# phone-mic high-pass (~120 Hz), room noise + 50 Hz hum, optional global detuning.
import numpy as np, wave, sys, os
sr=48000; rng=np.random.default_rng(int(os.environ.get('SEED','1')))
DETUNE=float(os.environ.get('DETUNE','0'))   # cents, whole piano
def note(m,dur,amp=0.3):
    f0=440*2**((m-69)/12)*2**(DETUNE/1200); t=np.arange(int(sr*dur))/sr; y=np.zeros_like(t)
    B=0.00025*2**((48-m)/12) if m<72 else 0.0002          # bass strings are more inharmonic
    strings=[0,1.2,-0.9] if m>=44 else [0,1.5]
    for k in range(1,16):
        fk=f0*k*np.sqrt(1+B*k*k)
        if fk>5000: break
        a=(1.0/k**0.6)*(0.5 if k==1 and m<48 else 1)
        dec=1.2+0.25*k+(48-min(m,48))*0.01
        for c in strings:
            y+=a*np.sin(2*np.pi*fk*2**(c/1200)*t+rng.uniform(0,6.28))*np.exp(-t*dec)
    y*=np.minimum(1,t/0.003)*amp/len(strings)
    return y
def hpf(y,fc):   # 2nd-order high-pass (phone mic)
    w=np.tan(np.pi*fc/sr); q=0.707; n=1/(1+w/q+w*w)
    b0,b1,b2=n,-2*n,n; a1=2*(w*w-1)*n; a2=(1-w/q+w*w)*n
    out=np.zeros_like(y); x1=x2=y1=y2=0.0
    for i,x in enumerate(y):
        o=b0*x+b1*x1+b2*x2-a1*y1-a2*y2; x2,x1=x1,x; y2,y1=y1,o; out[i]=o
    return out
seq=sys.argv[2].split(); gap=float(sys.argv[3]); lead=float(sys.argv[4]) if len(sys.argv)>4 else 1.0
L=int(sr*(lead+gap*len(seq)+2.5)); y=np.zeros(L)
for i,tok in enumerate(seq):
    s=int(sr*(lead+i*gap)); seg=sum(note(int(x),2.5) for x in tok.split('+'))
    y[s:s+len(seg)]+=seg[:L-s]
y=hpf(y,float(os.environ.get('HPF','130')))
tt=np.arange(L)/sr; y+=0.004*np.sin(2*np.pi*50*tt)+rng.normal(0,0.002,L)
y=np.clip(y,-1,1)
w=wave.open(sys.argv[1],'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((y*32767).astype(np.int16).tobytes()); w.close()
print(len(y)/sr,'s')
