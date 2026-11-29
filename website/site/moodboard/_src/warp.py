# usage: warp.py base.png screen.png out.png x0 y0 x1 y1 x2 y2 x3 y3 radius_frac [shade]
# pastes screen.png (TL,TR,BR,BL corners) onto base with perspective + rounded corners
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
base=Image.open(sys.argv[1]).convert('RGBA'); scr=Image.open(sys.argv[2]).convert('RGBA')
c=[float(v) for v in sys.argv[4:12]]; rf=float(sys.argv[12]); shade=float(sys.argv[13]) if len(sys.argv)>13 else 0
W,H=scr.size; SS=2
mask=Image.new('L',(W,H),0); ImageDraw.Draw(mask).rounded_rectangle([0,0,W-1,H-1],radius=int(rf*W),fill=255)
scr.putalpha(mask)
dst=[(c[0],c[1]),(c[2],c[3]),(c[4],c[5]),(c[6],c[7])]; src=[(0,0),(W,0),(W,H),(0,H)]
A=[];B=[]
for (x,y),(u,v) in zip(dst,src):
    A.append([x,y,1,0,0,0,-u*x,-u*y]);B.append(u)
    A.append([0,0,0,x,y,1,-v*x,-v*y]);B.append(v)
co=np.linalg.solve(np.array(A),np.array(B))
big=base.size[0]*SS,base.size[1]*SS
co2=co.copy(); co2[0]/=SS;co2[1]/=SS;co2[3]/=SS;co2[4]/=SS;co2[6]/=SS;co2[7]/=SS
warped=scr.transform(big,Image.PERSPECTIVE,tuple(co2),Image.BICUBIC).resize(base.size,Image.LANCZOS)
if shade:
    import PIL.ImageEnhance as E
    a=warped.split()[3]; warped=E.Brightness(warped.convert('RGB')).enhance(1-shade).convert('RGBA'); warped.putalpha(a)
base.alpha_composite(warped); base.convert('RGB').save(sys.argv[3])
