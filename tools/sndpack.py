# Aufnahmensatz für das Spiel bauen: schneiden, ein-/ausblenden, pegeln, als Mono-MP3 speichern. Schreibt auch die Herkunftsliste.
import sys, os, subprocess, json, wave
import numpy as np
SP=os.environ.get('SND_SRC','./snd')+'/'; P=SP+'npm/game-sound-effects/package/public/sounds/'; R=SP+'raw/'; OUT=SP+'out/'; os.makedirs(OUT,exist_ok=True); TMP=SP+'tmp/'; os.makedirs(TMP,exist_ok=True)
SR=44100
def load(path):
    w=TMP+'in.wav'; subprocess.run(['ffmpeg','-v','error','-y','-i',path,'-ac','1','-ar',str(SR),'-c:a','pcm_s16le',w],check=True)
    f=wave.open(w); return np.frombuffer(f.readframes(f.getnframes()),dtype=np.int16).astype(np.float32)/32768
def segs(x, thr=0.06, gap=0.25, minlen=0.05):
    hop=441; env=np.array([np.abs(x[i:i+hop]).max() for i in range(0,len(x)-hop,hop)]); pk=env.max() or 1; on=env>thr*pk; out=[]; i=0; g=int(gap*100)
    while i<len(on):
        if on[i]:
            j=i; last=i
            while j<len(on) and j-last<=g:
                if on[j]: last=j
                j+=1
            if (last-i+1)/100>=minlen: out.append((i/100,(last+1)/100))
            i=last+1
        else: i+=1
    return out
total=0; prov=[]
def save(name, x, q=5, peak=0.9, fi=0.002, fo=0.04, src=''):
    global total
    x=x.copy(); n=len(x); a=int(fi*SR); b=min(int(fo*SR), n//2)
    if a>0: x[:a]*=np.linspace(0,1,a)
    if b>0: x[-b:]*=np.linspace(1,0,b)
    m=np.abs(x).max() or 1; x=x*(peak/m); w=TMP+'out.wav'
    f=wave.open(w,'w'); f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(x,-1,1)*32767).astype(np.int16).tobytes()); f.close()
    subprocess.run(['ffmpeg','-v','error','-y','-i',w,'-c:a','libmp3lame','-q:a',str(q),'-ac','1',OUT+name+'.mp3'],check=True); total+=n/SR; prov.append((name, src, round(n/SR,2)))
def cut(name, path, a=0, b=None, **kw):
    x=load(path); save(name, x[int(a*SR):(int(b*SR) if b else len(x))], src=os.path.basename(path), **kw)
def loop(name, path, a=0.2, b=None, xf=1.2, **kw):
    x=load(path); x=x[int(a*SR):(int(b*SR) if b else len(x)-int(0.2*SR))]; f=int(xf*SR); n=len(x)-f; y=x[:n].copy(); r=np.linspace(0,1,f); y[:f]=x[:f]*np.sqrt(r)+x[n:]*np.sqrt(1-r)
    save(name, y, fi=0, fo=0, src=os.path.basename(path), **kw)
def cuts(prefix, path, picks, length=None, pre=0.004, thr=0.06, gap=0.25, minlen=0.05, **kw):
    x=load(path); S=segs(x,thr,gap,minlen)
    for k,i in enumerate(picks):
        if i>=len(S): print('  Abschnitt fehlt', prefix, i); continue
        a,b=S[i]; a=max(0,a-pre); b=(a+length) if length else b+0.05; save('%s%d'%(prefix,k+1), x[int(a*SR):int(min(b,len(x)/SR)*SR)], src=os.path.basename(path)+' #%d'%(i+1), **kw)
O=P+'opengameart/'; F=P+'freesound/'; I=P+'impact-sounds/'; G=P+'rpg-audio/'; C=P+'sci-fi-sounds/'
for f in os.listdir(OUT):
    if f.endswith('.mp3'): os.remove(OUT+f)
# --- Schüsse: einzelne Schüsse aus den Aufnahmen schneiden ---
# Echte Schusswaffen aus der „Free Firearm Sound Library“ (CC0): nah aufgenommen als Schuss (gs_), aus mittlerer Entfernung als Nachhall im Freien (gt_)
FA=os.environ.get('FIREARM', SP+'../oga/firearm/Prepared SFX Library')+'/'
def shots(prefix, path, times, length, start=1, **kw):
    x=load(path)
    for k,t in enumerate(times):
        a=int((t-0.06)*SR); b=int((t+0.12)*SR); w=np.abs(x[a:b]); on=a+int(np.argmax(w>0.1*w.max()))-int(0.002*SR)  # Einsatz auf 2 ms genau
        save('%s%d'%(prefix,start+k), x[on:on+int(length*SR)], src=os.path.basename(os.path.dirname(path))+'/'+os.path.basename(path)+' #%d'%(k+1), **kw)
shots('gs_p', FA+'Walther PPQ/X_39P.wav', [1.40, 6.44, 10.66], 0.7, q=2, fi=0, fo=0.25)
shots('gs_m', FA+'Carl Gustav M45/G_31P.wav', [0.30, 3.50, 6.72], 0.6, q=2, fi=0, fo=0.2)
shots('gs_r', FA+'AR-15/D_32P.wav', [0.70, 5.64], 0.8, q=2, fi=0, fo=0.3)
shots('gs_s', FA+'Nova/O_21P.wav', [0.42, 3.46], 0.9, q=2, fi=0, fo=0.3); shots('gs_s', FA+'Model 12/K_22P.wav', [0.84, 7.44], 0.9, start=3, q=2, fi=0, fo=0.3); shots('gs_s', FA+'CD/H_21P.wav', [0.46, 3.06], 0.9, start=5, q=2, fi=0, fo=0.3)
shots('gs_g', FA+'Smith & Wesson 642/V_27P.wav', [0.80, 6.20], 0.8, q=2, fi=0, fo=0.3); shots('gs_h', FA+'1911/A_42P.wav', [0.94, 5.00], 0.8, q=2, fi=0, fo=0.3)
shots('gt_p', FA+'Walther PPQ/X_31P.wav', [1.08, 5.24], 1.7, q=4, fi=0, fo=0.7)
shots('gt_m', FA+'Carl Gustav M45/G_20P.wav', [0.34, 2.24, 5.26], 1.5, q=4, fi=0, fo=0.7)
shots('gt_r', FA+'AR-15/D_24P.wav', [0.54, 3.90], 1.9, q=4, fi=0, fo=0.8)
shots('gt_s', FA+'Nova/O_17P.wav', [0.68, 3.70], 2.0, q=4, fi=0, fo=0.8); shots('gt_s', FA+'Model 12/K_17P.wav', [0.90, 7.04], 2.0, start=3, q=4, fi=0, fo=0.8)
shots('gt_g', FA+'Smith & Wesson 642/V_22P.wav', [0.66, 5.50], 2.0, q=4, fi=0, fo=0.8)
# --- Explosionen ---
cut('ex_1', R+'Explosion_10.ogg', 0.05, 2.4, fo=0.4); cut('ex_2', R+'Explosions-LS100150.ogg', 0.3, 3.3, fo=0.6); cut('ex_3', R+'Explosion-LS100155.ogg', 0.38, 1.5, fo=0.25)
cut('ex_sub', C+'lowFrequency_explosion_000.mp3', fo=0.2)
cut('fw_1', F+'firework-2.mp3', 0, 1.3, fo=0.5); cut('fw_2', F+'firework-1.mp3', 1.34, 2.38, fo=0.3); cut('fw_3', F+'firework-4.mp3', 1.5, 3.0, fo=0.4); cut('fw_4', F+'firework-3.mp3', 0, 0.9, fo=0.3)
cut('crash_1', O+'car_crash-1.mp3', fo=0.2); cut('crash_2', O+'car_crash-2.mp3', fo=0.2)
# --- Zombiestimmen ---
cuts('zg_', R+'Monster_growls.ogg', list(range(21)), pre=0.03, fi=0.01, fo=0.08)
cut('zm_1', R+'Zombie_moan.ogg', 0.12, 1.9, fi=0.01, fo=0.1)
for i in range(1,6): cut('zo_%d'%i, O+'zombie-%d.mp3'%i, fo=0.06); cut('zr_%d'%i, O+'roar-%d.mp3'%i, fo=0.08)
cuts('pg_', R+'Man_grunts_like_pig.ogg', [0,2,3,5,9,10,12,13,16,18], pre=0.02, fi=0.008, fo=0.05)
cut('ga_1', F+'gasp-1.mp3'); cut('ga_2', F+'gasp-2.mp3')
# --- Schritte ---
for i in range(5):
    cut('fs_con%d'%i, I+'footstep_concrete_00%d.mp3'%i, fo=0.02); cut('fs_wood%d'%i, I+'footstep_wood_00%d.mp3'%i, fo=0.02); cut('fs_grass%d'%i, I+'footstep_grass_00%d.mp3'%i, fo=0.02)
for i in range(6): cut('fs_dirt%d'%i, G+'footstep0%d.mp3'%i, fo=0.02)
# --- Einschläge, Körper, Blut ---
for i in range(5): cut('im_metl%d'%i, I+'impactMetal_light_00%d.mp3'%i, fo=0.03); cut('im_mine%d'%i, I+'impactMining_00%d.mp3'%i, fo=0.03); cut('im_pm%d'%i, I+'impactPunch_medium_00%d.mp3'%i, fo=0.03); cut('im_ph%d'%i, I+'impactPunch_heavy_00%d.mp3'%i, fo=0.03)
for i in range(3): cut('im_metm%d'%i, I+'impactMetal_medium_00%d.mp3'%i, fo=0.03); cut('im_meth%d'%i, I+'impactMetal_heavy_00%d.mp3'%i, fo=0.05); cut('im_gll%d'%i, I+'impactGlass_light_00%d.mp3'%i, fo=0.03); cut('im_glh%d'%i, I+'impactGlass_heavy_00%d.mp3'%i, fo=0.05); cut('im_wood%d'%i, I+'impactWood_medium_00%d.mp3'%i, fo=0.03); cut('im_soft%d'%i, I+'impactSoft_heavy_00%d.mp3'%i, fo=0.03); cut('im_tin%d'%i, I+'impactTin_medium_00%d.mp3'%i, fo=0.03)
for i in range(1,6): cut('sq_%d'%i, O+'squish-%d.mp3'%i, fo=0.03); cut('slam_%d'%i, O+'ground_slam-%d.mp3'%i, fo=0.05)
cut('twig_1', O+'twig_snap-1.mp3'); cut('twig_2', O+'twig_snap-2.mp3')
for k,i in enumerate([1,2,4,5]): cut('splash_%d'%(k+1), O+'splash-%d.mp3'%i, fo=0.05)
# --- Waffengriffe ---
cut('rl_rack', O+'reload-1.mp3'); cut('rl_rifle', O+'reload-2.mp3'); cut('rl_clip', O+'reload-3.mp3'); cut('rl_cock', O+'reload-4.mp3'); cut('mclick', G+'metalClick.mp3'); cut('mlatch', G+'metalLatch.mp3')
cut('casing_1', F+'casing-1.mp3', 0, 1.6, fo=0.3); cut('casing_2', F+'casing-2.mp3', 0, 1.6, fo=0.3); cut('casing_3', F+'casing-3.mp3', 0, 1.6, fo=0.3)
for i in range(1,4): cut('knife_d%d'%i, G+'drawKnife%d.mp3'%i)
cut('knife_s1', G+'knifeSlice.mp3'); cut('knife_s2', G+'knifeSlice2.mp3'); cut('swish_1', O+'whoosh-2.mp3'); cut('swish_2', O+'whoosh-5.mp3')
# --- Türen ---
cut('door_o1', G+'doorOpen_1.mp3'); cut('door_o2', G+'doorOpen_2.mp3')
for i in range(1,5): cut('door_c%d'%i, G+'doorClose_%d.mp3'%i)
for i in range(1,4): cut('creak_%d'%i, G+'creak%d.mp3'%i)
# --- Umgebung ---
loop('wind_1', O+'wind-4.mp3', q=6, peak=0.7); loop('wind_2', O+'wind-1.mp3', q=6, peak=0.7, xf=0.8); loop('rain_1', O+'rain-1.mp3', q=6, peak=0.7)
loop('crickets_1', O+'crickets-2.mp3', q=6, peak=0.6); loop('fire_1', O+'campfire-1.mp3', q=6, peak=0.8); cut('thunder_1', O+'thunder-1.mp3', fo=0.5)
cut('drip_2', F+'drip-2.mp3', fo=0.2)
# --- Tiere ---
for k,i in enumerate([1,3,4,5]): cut('bird_%d'%(k+1), O+'bird-%d.mp3'%i, q=6, fi=0.15, fo=0.4)
cut('crow_1', O+'crow-1.mp3'); cut('dog_1', O+'dog-1.mp3', 0, 1.6, fo=0.1); cut('dog_2', O+'dog-2.mp3', 0, 1.6, fo=0.1); cut('dog_3', O+'dog-3.mp3', 0, 1.6, fo=0.1); cut('owl_1', F+'owl-1.mp3', fo=0.3); cut('owl_2', F+'owl-2.mp3', fo=0.3); cut('cat_1', O+'cat-1.mp3'); cut('flap_1', O+'wing_flap-2.mp3')
# --- Spieler ---
# --- Musik: Schlagwerk und Schockakzente ---
for i in range(1,5): cut('sting_%d'%i, O+'sting-%d.mp3'%i, fo=0.5)
for i in range(1,6): cut('drum_%d'%i, O+'drum-%d.mp3'%i, fo=0.05)
json.dump(prov, open(SP+'made.json','w'))
import struct
idx={}; blob=b''
for f in sorted(os.listdir(OUT)):
    if f.endswith('.mp3'): d=open(OUT+f,'rb').read(); idx[f[:-4]]=[len(blob),len(d)]; blob+=d
head=json.dumps(idx,separators=(',',':')).encode()
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','web','assets','snd.pack'),'wb').write(struct.pack('<I',len(head))+head+blob)
print('Paket %.2f MB, Verzeichnis %d Bytes' % ((4+len(head)+len(blob))/1048576, len(head)))
sz=sum(os.path.getsize(OUT+f) for f in os.listdir(OUT)); print('%d Dateien, %.0f s, %.2f MB' % (len(prov), total, sz/1048576))
