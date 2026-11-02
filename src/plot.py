import json,sys
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.path import Path
from matplotlib.patches import PathPatch
d=json.load(open(sys.argv[1])); S=d['sheets']
fig,axs=plt.subplots(len(S),1,figsize=(13,6.4*len(S)))
if len(S)==1: axs=[axs]
for ax,s in zip(axs,S):
    for it in s['items']:
        v=[];c=[]
        for poly in it['outers']+it['holes']:
            v+=poly+[poly[0]]; c+=[Path.MOVETO]+[Path.LINETO]*(len(poly)-1)+[Path.CLOSEPOLY]
        ax.add_patch(PathPatch(Path(v,c),fc='#cfe3ff',ec='#114',lw=.5))
    for a,b in s['stroke']['bridges']: ax.plot([a[0],b[0]],[a[1],b[1]],'r',lw=1)
    ax.plot([0,1000,1000,0,0],[0,0,480,480,0],'k',lw=1); ax.set_xlim(-5,1005); ax.set_ylim(485,-5); ax.set_aspect('equal')
plt.tight_layout(); plt.savefig(sys.argv[2],dpi=75)
