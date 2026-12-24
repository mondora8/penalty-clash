"""Retarget CMU mocap (BVH) to rig-independent world-delta rotations, 30 fps.
usage: bake_anim.py <dir with bvh files> <out .bin>"""
import sys,os,json,struct
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from bvh import load,fk
SRC,OUT=sys.argv[1:3]
S=.05644
MAP=[('Hips','Hips'),('Spine','LowerBack'),('Spine1','Spine'),('Spine2','Spine1'),('Neck','Neck1'),('Head','Head')]
for s in('Left','Right'):
    for b in('Shoulder','Arm','ForeArm','Hand','UpLeg','Leg','Foot','ToeBase'): MAP.append((s+b,s+b))
PAR={'Hips':None,'Spine':'Hips','Spine1':'Spine','Spine2':'Spine1','Neck':'Spine2','Head':'Neck'}
for s in('Left','Right'):
    PAR.update({s+'Shoulder':'Spine2',s+'Arm':s+'Shoulder',s+'ForeArm':s+'Arm',s+'Hand':s+'ForeArm',s+'UpLeg':'Hips',s+'Leg':s+'UpLeg',s+'Foot':s+'Leg',s+'ToeBase':s+'Foot'})
NJ=[m[0] for m in MAP]
def m2q(m):
    q=np.zeros((len(m),4))
    for i,a in enumerate(m):
        t=np.trace(a)
        if t>0: s=np.sqrt(t+1)*2;q[i]=[(a[2,1]-a[1,2])/s,(a[0,2]-a[2,0])/s,(a[1,0]-a[0,1])/s,s/4]
        else:
            k=int(np.argmax(np.diag(a)));u,v=(k+1)%3,(k+2)%3;s=np.sqrt(1+a[k,k]-a[u,u]-a[v,v])*2
            r=np.zeros(4);r[k]=s/4;r[u]=(a[u,k]+a[k,u])/s;r[v]=(a[v,k]+a[k,v])/s;r[3]=(a[v,u]-a[u,v])/s;q[i]=r
    for i in range(1,len(q)):
        if q[i]@q[i-1]<0:q[i]*=-1
    return q
def Ry(a): c,s=np.cos(a),np.sin(a);return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def smooth(D,k=5):
    w=np.hanning(k+2)[1:-1];w/=w.sum();P=np.pad(D,((k//2,k//2),(0,0)),mode='edge')
    return np.stack([np.convolve(P[:,c],w,'valid') for c in range(D.shape[1])],1)
def clip(fn,a,b,speed=1.0,yaw='start',loop=None,root='keep',mirror=False):
    J,D=load(f'{SRC}/{fn}.bvh');names=[j['n'] for j in J]
    W0,P0=fk(J,D[:1]); hip0=P0[0,0,1]-min(P0[names.index('LeftToeBase'),0,1],P0[names.index('RightToeBase'),0,1])
    b=min(b,len(D)-1)
    if loop:
        lo,hi=loop; W,P=fk(J,D[a:b]);X=np.concatenate([(P[i]-P[0]) for i in range(len(J))],1);V=np.gradient(X,axis=0)*8
        F=np.concatenate([X,V],1);best=(1e9,)
        for i in range(0,len(F)-lo,2):
            for l in range(lo,min(hi,len(F)-i-1),2):
                e=((F[i]-F[i+l])**2).sum()
                if e<best[0]:best=(e,i,l)
        _,i,l=best;a,b=a+i,a+i+l
    W,P=fk(J,D[a:b+1]);t=np.arange(0,b-a+1,4*speed);idx=t.astype(int);W,P=W[:,idx],P[:,idx]
    T=np.array([W[names.index(s)]@W0[names.index(s),0].T for _,s in MAP])
    root_p=P[0]*S;root_p[:,1]=(P[0][:,1])*S/(hip0*S)   # hip height as a ratio of standing hip height
    toe=np.minimum(P[names.index('LeftToeBase'),:,1],P[names.index('RightToeBase'),:,1])
    foot=(P[names.index('RightToeBase')]*S)
    if yaw=='start':
        f=T[0][0]@np.array([0,0,1.]);ang=np.arctan2(f[0],f[2])
    elif yaw=='mean':
        d=root_p[-1]-root_p[0];ang=np.arctan2(d[0],d[2])
    else: ang=0
    M=Ry(-ang);T=np.einsum('ij,jnkl->inkl'.replace('i','i').replace('jnkl','jnkl'),np.eye(len(T)),T) if 0 else np.array([[M@m@M.T for m in tj] for tj in T])
    if yaw in('start','mean'):  # rotate world: keep T-pose axes aligned with the new heading
        T=np.array([[m@np.eye(3) for m in tj] for tj in T])
        W2=np.array([[M@W[names.index(s),i]@W0[names.index(s),0].T for i in range(len(idx))] for _,s in MAP]);T=W2
    org=root_p[0]*np.array([1,0,1]);root_p=(root_p-org)@M.T
    foot=(foot-org)@M.T
    n=len(idx);sp=0
    if root=='inplace':
        d=root_p[-1]-root_p[0];sp=float(np.hypot(d[0],d[2])/((n-1)/30))
        k=np.linspace(0,1,n)[:,None];root_p=root_p-k*d*np.array([1,0,1])
    L=[]
    for i,(tj,_) in enumerate(MAP):
        p=PAR[tj];m=T[i] if p is None else np.array([T[NJ.index(p)][f].T@T[i][f] for f in range(n)])
        L.append(m2q(m))
    L=np.array(L).transpose(1,0,2)
    if loop:  # hide the seam: ease the tail into the first frame
        k=8
        for f in range(k):
            w=(f+1)/k;i=n-k+f
            q0=L[0]*np.sign((L[0]*L[i]).sum(-1,keepdims=True)+1e-9);q=L[i]*(1-w)+q0*w;L[i]=q/np.linalg.norm(q,axis=-1,keepdims=True)
            root_p[i]=root_p[i]*(1-w)+root_p[0]*w
    return dict(q=L,p=root_p,loop=bool(loop),speed=sp,foot=foot,n=n)
C={
 'idle':clip('77_02',2,420,loop=(240,400),root='inplace'),
 'idle2':clip('139_02',300,760,loop=(260,430),root='inplace'),
 'ready':clip('140_06',900,3400,loop=(240,520),root='inplace'),
 'walk':clip('02_01',4,340,yaw='mean',loop=(110,170),root='inplace'),
 'sadwalk':clip('82_10',220,560,yaw='mean',loop=(120,190),root='inplace'),
 'jog':clip('09_01',2,147,yaw='mean',loop=(70,110),root='inplace'),
 'run':clip('143_01',2,99,yaw='mean',loop=(56,90),root='inplace'),
 'happywalk':clip('142_08',900,2700,yaw='mean',loop=(110,190),root='inplace'),
 'airplane':clip('143_36',100,640,yaw='start'),
 'kickA':clip('10_06',190,560,yaw='none'),
 'kickB':clip('10_05',128,430,yaw='none'),
 'kickC':clip('11_01',206,560,yaw='none'),
 'leap':clip('49_04',2,250,yaw='mean'),
 'skipjump':clip('142_20',170,640,yaw='start'),
 'backflip':clip('87_03',90,246),
 'cartwheel':clip('90_02',290,600),
 'sideflip':clip('90_08',140,300),
 'happy':clip('79_69',90,640),
 'flex':clip('79_94',240,810),
 'overhead':clip('22_16',2,360),
 'dance1':clip('120_05',250,1250,1.15),
 'dance2':clip('111_05',60,900),
 'russian':clip('90_30',200,1100),
 'cry':clip('79_72',30,860),
 'sad':clip('79_71',120,960),
 'upset':clip('79_74',170,860),
 'mope':clip('141_27',2,360,yaw='mean'),
 'getup':clip('140_03',330,900),
 'wave':clip('141_16',20,210),
}
# ball contact time in the kicks = peak foot speed
for k in('kickA','kickB','kickC'):
    f=C[k]['foot'];v=np.linalg.norm(np.gradient(f,axis=0),axis=1);i=int(v.argmax());C[k]['contact']=i;C[k]['footAt']=f[i].round(3).tolist();print(k,'contact frame',i,'/',C[k]['n'],C[k]['footAt'],'start',C[k]['p'][0].round(2))
hdr={'joints':NJ,'parents':[NJ.index(PAR[j]) if PAR[j] else -1 for j in NJ],'clips':{}};buf=b''
for k,c in C.items():
    q=np.round(c['q']*32767).astype('<i2').tobytes();p=c['p'].astype('<f4').tobytes()
    hdr['clips'][k]={'n':c['n'],'q':len(buf),'p':len(buf)+len(q),'loop':c['loop'],'speed':round(c['speed'],3),**({'contact':c['contact'],'footAt':c['footAt']} if 'contact' in c else {})}
    buf+=q+p;print(k,c['n'],'frames',round(c['n']/30,2),'s speed',round(c['speed'],2),'end',c['p'][-1].round(2))
h=json.dumps(hdr,separators=(',',':')).encode();h+=b' '*((4-len(h)%4)%4)
import gzip;raw=struct.pack('<I',len(h))+h+buf;open(OUT,'wb').write(gzip.compress(raw,9,mtime=0));print(len(raw),os.path.getsize(OUT))
