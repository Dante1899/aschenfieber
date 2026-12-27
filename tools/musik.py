#!/usr/bin/env python3
# Begleitmusik für Aschenfieber zuschneiden: Ausschnitt wählen, tiefes Dröhnen zähmen, auf einheitliche Lautstärke bringen, als MP3 (32 kHz, Stereo) speichern.
# Quelle: Kevin MacLeod (incompetech.com), Creative Commons Namensnennung 4.0. Aufruf: MUS_SRC=<Ordner mit den Originalen> python3 musik.py <Zielordner>
import os, sys, subprocess, json, numpy as np
SRC=os.environ.get('MUS_SRC', './musik-originale')+'/'; OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','web','assets','mus'); SR=32000
os.makedirs(OUT, exist_ok=True)
#        Name        Datei                           Titel                        von  Dauer  Ziel(eff.)  Filter
TRACKS=[('mu_city',  'Bent_and_Broken.mp3',          'Bent and Broken',             5, 150, 0.10, 'highpass=f=32,bass=g=-6:f=110'),
        ('mu_inside','SCP-x2x_Unseen_Presence.mp3',  'SCP-x2x (Unseen Presence)',  10, 150, 0.10, 'highpass=f=32,bass=g=-3:f=110'),
        ('mu_wild',  'Ossuary_6_-_Air.mp3',          'Ossuary 6 - Air',            25, 150, 0.10, 'highpass=f=32,bass=g=-3:f=110'),
        ('mu_fight', 'Zombie_Chase.mp3',             'Zombie Chase',                4, 136, 0.17, 'highpass=f=32,bass=g=-6:f=110'),
        ('mu_boss',  'Death_and_Axes.mp3',           'Death and Axes',              0, 165, 0.17, 'highpass=f=32'),
        ('mu_menu',  'Zombie_Hoodoo.mp3',            'Zombie Hoodoo',               0,  86, 0.10, 'highpass=f=32')]
made={}
for name, f, title, a, dur, target, flt in TRACKS:
    raw=subprocess.run(['ffmpeg','-v','error','-ss',str(a),'-t',str(dur),'-i',SRC+f,'-af',flt,'-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    x=np.frombuffer(raw,dtype=np.float32).reshape(-1,2).copy(); g=target/np.sqrt(np.mean(x**2)); x*=g
    x=np.tanh(x*1.05)/1.05 if np.abs(x).max()>0.95 else x                       # weiche Begrenzung statt harter Spitzen
    n=int(0.03*SR); r=np.linspace(0,1,n)[:,None]; x[:n]*=r; x[-n:]*=r[::-1]
    p=OUT+'/'+name+'.mp3'
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','80k','-map_metadata','-1',p],input=x.astype(np.float32).tobytes(),check=True)
    made[name]={'titel':title,'ausschnitt':'%d–%d s'%(a,a+dur),'bytes':os.path.getsize(p),'eff':round(float(np.sqrt(np.mean(x**2))),3),'spitze':round(float(np.abs(x).max()),2)}
    print(name, made[name])
print('gesamt %.2f MB' % (sum(m['bytes'] for m in made.values())/1048576))
