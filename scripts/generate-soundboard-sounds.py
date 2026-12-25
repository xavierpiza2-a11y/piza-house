#!/usr/bin/env python3
"""Génère les sons originaux de la soundboard Piza-House.

Aucun échantillon externe : synthèse physique/procédurale déterministe,
donc sons libres de droits pour l'application. Sortie MP3 stéréo 44,1 kHz.
"""
from pathlib import Path
import subprocess, tempfile
import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
OUT = Path(__file__).resolve().parents[1] / "public/audio/soundboard"
rng = np.random.default_rng(20261225)

def t(dur): return np.arange(int(SR*dur))/SR
def stereo(x, pan=0.0):
    x=np.asarray(x,float); a=(pan+1)*np.pi/4
    return np.column_stack((x*np.cos(a),x*np.sin(a)))
def add(buf,x,start=0,pan=0,gain=1):
    i=int(start*SR); y=stereo(x,pan)*gain; n=min(len(y),len(buf)-i)
    if n>0: buf[i:i+n]+=y[:n]
    return buf
def filt(x,kind,lo,hi=None,order=4):
    if kind=='band': sos=butter(order,[lo,hi],btype='bandpass',fs=SR,output='sos')
    else: sos=butter(order,lo,btype=kind,fs=SR,output='sos')
    return sosfilt(sos,x)
def env(n,a=.01,d=.15):
    e=np.ones(n); ai=min(n,int(a*SR)); di=min(n,int(d*SR))
    if ai: e[:ai]=np.linspace(0,1,ai)**1.5
    if di: e[-di:]*=np.linspace(1,0,di)**1.5
    return e
def reverb(x,amount=.18,dur=.55):
    # Petite salle synthétique : réflexions éparses + queue bruitée filtrée.
    y=x.copy(); ir=np.zeros(int(SR*dur))
    for delay,g in [(0.017,.55),(.031,.42),(.053,.31),(.089,.22),(.137,.15),(.211,.09)]:
        ir[int(delay*SR)]=g
    ir += rng.normal(0,.018,len(ir))*np.exp(-np.arange(len(ir))/(SR*.16))
    for c in range(2):
        wet=np.convolve(x[:,c],ir)[:len(x)]
        wet=filt(wet,'low',5200)
        y[:,c]+=amount*wet
    return y
def brass(freq,dur,bright=1.0):
    x=t(dur); vib=1+.003*np.sin(2*np.pi*5.2*x)*np.minimum(1,x*5)
    ph=2*np.pi*freq*np.cumsum(vib)/SR; y=np.zeros_like(x)
    for h in range(1,18):
        amp=(1/h**1.25)*(0.45+0.55*bright*np.exp(-h/9))
        y+=amp*np.sin(h*ph+rng.uniform(0,.15))
    # attaque de cuivre : brillance qui s'ouvre puis se referme
    y*=env(len(x),.035,.12); return filt(y,'low',6500)
def crowd_cheer(dur=2.6,voices=18,gain=.16):
    """Foule de soirée : cris formantiques montants, sifflets et souffle de salle."""
    buf=np.zeros((int(SR*dur),2))
    for v in range(voices):
        start=rng.uniform(0,max(.05,dur*.38)); length=rng.uniform(.55,1.25)
        length=min(length,dur-start-.05)
        if length<.25: continue
        x=t(length); base=rng.uniform(135,330)
        # « ouais » : montée puis redescente, vibrato et formants vocaux.
        f0=base*(1+.38*np.sin(np.pi*np.minimum(1,x/length))**1.4)
        f0*=1+.012*np.sin(2*np.pi*rng.uniform(4.5,6.5)*x)
        ph=2*np.pi*np.cumsum(f0)/SR; voice=np.zeros_like(x)
        for h in range(1,30):
            freq=h*np.mean(f0)
            form=np.exp(-((freq-720)/390)**2)+.72*np.exp(-((freq-1180)/560)**2)+.35*np.exp(-((freq-2450)/760)**2)
            voice+=(form/h**.92)*np.sin(h*ph+rng.uniform(0,.25))
        voice=filt(voice,'band',220,4300,3)*env(len(x),.07,.28)
        breath=filt(rng.normal(0,.16,len(x)),'band',800,5200,2)*env(len(x),.05,.24)
        add(buf,voice+breath,start,rng.uniform(-.9,.9),gain*rng.uniform(.55,1.15))
    # Souffle collectif filtré, jamais un bruit blanc plat.
    room=filt(rng.normal(0,1,len(buf)),'band',350,3600,3)
    room*=env(len(buf),.18,.55)
    buf+=stereo(room)*gain*.24
    return buf

def save(name,x):
    x=np.asarray(x,float); x-=np.mean(x,axis=0)
    # Normalisation par niveau perçu approximatif puis plafond anti-saturation.
    rms=np.sqrt(np.mean(x*x)) or 1
    x=x*(.19/rms)
    peak=np.max(np.abs(x)) or 1
    if peak>.92: x=x/peak*.92
    OUT.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        pcm=(np.clip(x,-1,1)*32767).astype('<i2')
        import wave
        with wave.open(f.name,'wb') as w:
            w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg','-y','-v','error','-i',f.name,'-codec:a','libmp3lame','-b:a','128k',str(OUT/f'{name}.mp3')],check=True)
    print(name, round(len(x)/SR,2),'s')

# Applaudissements : centaines de claquements de mains décalés, stéréo, salle.
def applause():
    buf=np.zeros((int(SR*3.2),2))
    for i in range(430):
        start=rng.beta(1.7,2.2)*2.35; dur=rng.uniform(.035,.09); n=int(dur*SR)
        clap=rng.normal(0,1,n)*np.exp(-np.arange(n)/(n*rng.uniform(.12,.25)))
        clap=filt(clap,'band',rng.uniform(650,1100),rng.uniform(3200,5200),3)
        # double impact palmaire
        if n>500: clap[260:]+=clap[:-260]*.35
        add(buf,clap,start,rng.uniform(-.9,.9),rng.uniform(.13,.42)*(1-start/4.5))
    buf+=crowd_cheer(3.2,22,.13)
    return reverb(buf,.24,.75)
# Rires : plusieurs voix formantiques, syllabes « ha » désynchronisées.
def laugh():
    buf=np.zeros((int(SR*2.6),2))
    for v in range(12):
        base=rng.uniform(150,310); pan=rng.uniform(-.7,.7); offset=rng.uniform(0,.28)
        for j in range(rng.integers(5,9)):
            dur=rng.uniform(.11,.19); x=t(dur); f0=base*(1.12-j*.025)*np.exp(-x*1.8)
            ph=2*np.pi*np.cumsum(f0)/SR; voice=np.zeros_like(x)
            for h in range(1,28):
                form=np.exp(-((h*f0.mean()-750)/420)**2)+.65*np.exp(-((h*f0.mean()-1150)/520)**2)
                voice+=(form/h)*np.sin(h*ph)
            voice=filt(voice,'band',250,3600,3)*env(len(x),.018,.055)
            breath=filt(rng.normal(0,.12,len(x)),'band',900,4200,2)*env(len(x),.01,.07)
            add(buf,voice+breath,offset+j*rng.uniform(.16,.22),pan,rng.uniform(.17,.34))
    buf+=crowd_cheer(2.6,7,.055)
    return reverb(buf,.19,.65)
def buzz():
    dur=.85;x=t(dur);y=np.zeros_like(x)
    for f,a in [(132,1),(264,.75),(396,.5),(528,.32),(660,.2)]: y+=a*np.sign(np.sin(2*np.pi*f*x))*.55+a*np.sin(2*np.pi*f*x)*.45
    y=np.tanh(y*1.8)*env(len(x),.008,.08); return stereo(filt(y,'low',4200))
def airhorn():
    buf=np.zeros((int(SR*1.25),2))
    for s in [0,.28,.56]:
        for f in [370,466.16,587.33]: add(buf,brass(f,.24,1.25),s,rng.uniform(-.12,.12),.42)
    return reverb(buf,.12,.3)
def fanfare(victory=False):
    notes=[(523.25,0,.2),(659.25,.18,.2),(783.99,.36,.24),(1046.5,.58,1.05)] if not victory else [(392,0,.18),(523.25,.16,.18),(659.25,.32,.18),(783.99,.48,.32),(1046.5,.78,1.25)]
    buf=np.zeros((int(SR*(2.25 if victory else 1.9)),2))
    for f,s,d in notes:
        for det in [-4,0,4]: add(buf,brass(f*2**(det/1200),d,1.05),s,det/18,.34)
        add(buf,brass(f/2,d,.65),s,0,.18)
    buf+=crowd_cheer(len(buf)/SR,18 if victory else 11,.11 if victory else .07)
    if victory:
        # Queue d'applaudissements après la dernière note.
        tail=np.zeros_like(buf)
        for i in range(150):
            start=rng.uniform(.72,1.95); dur=rng.uniform(.035,.085); n=int(dur*SR)
            clap=filt(rng.normal(0,1,n)*np.exp(-np.arange(n)/(n*.18)),'band',700,4600,3)
            add(tail,clap,start,rng.uniform(-.9,.9),rng.uniform(.1,.3))
        buf+=tail
    return reverb(buf,.25,.85)
def snare(dur=.16,gain=1):
    n=int(SR*dur); noise=filt(rng.normal(0,1,n),'band',900,7500,3)*np.exp(-np.arange(n)/(n*.22))
    body=np.sin(2*np.pi*185*t(dur))*np.exp(-np.arange(n)/(n*.18))*.7
    return (noise*.8+body)*gain
def drumroll():
    buf=np.zeros((int(SR*2.5),2)); pos=0; interval=.105
    while pos<1.55:
        add(buf,snare(.13,.28+.55*pos/1.55),pos,rng.uniform(-.25,.25),1); pos+=interval; interval*=.94
    add(buf,snare(.28,1.15),1.62,0,1)
    n=int(SR*.85); crash=filt(rng.normal(0,1,n),'high',4200,4)*np.exp(-np.arange(n)/(n*.28))
    add(buf,crash,1.62,0,.55); return reverb(buf,.15)
def boom():
    dur=1.35;x=t(dur); f=115*np.exp(-x*2.5)+28; y=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-x*2.2)
    noise=filt(rng.normal(0,1,len(x)),'low',650,4)*np.exp(-x*3.4)
    return stereo(np.tanh((y+noise*.65)*1.5))
def dramatic():
    buf=np.zeros((int(SR*2.1),2))
    for f in [110,164.81,220,261.63,329.63]:
        x=t(1.75); y=sum((1/h)*np.sin(2*np.pi*f*h*x+rng.uniform(0,1)) for h in range(1,12))
        y*=np.minimum(1,x*2.2)**2*env(len(x),.18,.45); add(buf,filt(y,'low',3800),0,rng.uniform(-.4,.4),.22)
    add(buf,snare(.35,.9),.08,0,.7)
    # Pulsation grave de plateau télé, sans masquer les cordes.
    for start in [.18,.72,1.22]:
        x=t(.34); pulse=np.sin(2*np.pi*(74-18*x)*x)*np.exp(-x*7)
        add(buf,pulse,start,0,.48)
    return reverb(buf,.3,.9)
def bell():
    buf=np.zeros((int(SR*2.2),2))
    for s,g in [(0,1),(.42,.72)]:
        x=t(1.7); y=sum(a*np.sin(2*np.pi*880*r*x)*np.exp(-x*(1.4+i*.55)) for i,(r,a) in enumerate([(1,1),(2.02,.55),(2.74,.38),(3.76,.24),(5.4,.12)]))
        add(buf,y,s,0,g*.55)
    return reverb(buf,.2)
def whistle():
    dur=.9;x=t(dur); trill=1+.025*np.sign(np.sin(2*np.pi*34*x)); y=np.sin(2*np.pi*2350*np.cumsum(trill)/SR)
    y+=filt(rng.normal(0,.35,len(x)),'band',1900,3200,3); return stereo(y*env(len(x),.02,.08)*.55)
def sad():
    buf=np.zeros((int(SR*2.3),2)); notes=[392,370,349.23,311.13]
    for i,f in enumerate(notes):
        dur=.48 if i<3 else .85; x=t(dur); glide=np.linspace(1,.94,len(x)); y=brass(f,dur,.55)
        # léger glissement descendant par rééchantillonnage temporel approximatif
        idx=np.minimum(len(y)-1,(np.arange(len(y))*glide).astype(int)); add(buf,y[idx],i*.42,0,.5)
    return reverb(buf,.18)

for name,fn in [('applause',applause),('laugh',laugh),('buzz',buzz),('airhorn',airhorn),('fanfare',lambda:fanfare()),('drumroll',drumroll),('boom',boom),('dramatic',dramatic),('bell',bell),('victory',lambda:fanfare(True)),('whistle',whistle),('sad',sad)]: save(name,fn())
(OUT/'README.md').write_text('# Sons soundboard Piza-House\n\nEffets originaux générés par `scripts/generate-soundboard-sounds.py`, sans échantillon externe, libres de droits pour Piza-House. Les fichiers `phrase-*.mp3` sont des phrases d’animateur générées par synthèse vocale le 25 décembre 2026, mixées localement avec ces effets par `scripts/mix-soundboard-phrases.py`, sans échantillon externe.\n')
