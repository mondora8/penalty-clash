import numpy as np,sys
def load(fn):
    L=open(fn).read().split('\n');J=[];st=[];i=0
    while True:
        p=L[i].split();i+=1
        if not p: continue
        if p[0] in('ROOT','JOINT'): J.append(dict(n=p[1],p=st[-1] if st else -1,o=None,c=[],end=None)); cur=len(J)-1
        elif p[0]=='End': cur=-2
        elif p[0]=='{': st.append(cur)
        elif p[0]=='}': st.pop()
        elif p[0]=='OFFSET':
            v=np.array([float(x) for x in p[1:4]])
            if st[-1]==-2: J[st[-2]]['end']=v
            else: J[st[-1]]['o']=v
        elif p[0]=='CHANNELS': J[st[-1]]['c']=p[2:]
        elif p[0]=='MOTION': break
    n=int(L[i].split()[1]); D=np.array([[float(x) for x in l.split()] for l in L[i+2:i+2+n]])
    return J,D
def R(ax,d):
    a=np.radians(d);c,s=np.cos(a),np.sin(a);o=np.zeros_like(a);I=np.ones_like(a)
    m={'X':[[I,o,o],[o,c,-s],[o,s,c]],'Y':[[c,o,s],[o,I,o],[-s,o,c]],'Z':[[c,-s,o],[s,c,o],[o,o,I]]}[ax]
    return np.moveaxis(np.array(m),-1,0)
def fk(J,D):
    n=len(D);W=[];P=[];k=0
    for j in J:
        r=np.tile(np.eye(3),(n,1,1));t=np.tile(j['o'],(n,1)).astype(float)
        for c in j['c']:
            v=D[:,k];k+=1
            if c.endswith('position'): t[:,'XYZ'.index(c[0])]+=v
            else: r=r@R(c[0],v)
        if j['p']<0: W.append(r);P.append(t)
        else: W.append(W[j['p']]@r);P.append(P[j['p']]+np.einsum('nij,nj->ni',W[j['p']],t))
    return np.array(W),np.array(P)
