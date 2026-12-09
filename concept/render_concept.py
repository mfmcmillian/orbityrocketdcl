from PIL import Image, ImageDraw, ImageFont
import math,random,subprocess,shutil
from pathlib import Path
ROOT=Path(__file__).parent
W,H=720,1080
FPS=30
font=lambda n: ImageFont.truetype('C:/Windows/Fonts/arial.ttf',n)
bold=lambda n: ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf',n)
F=font(21); B=bold(22)
random.seed(8)
stars=[(random.randrange(580),random.randrange(-1500,1000),random.choice([1,1,2])) for _ in range(240)]
planets=[(175,770,49,(55,151,204)),(403,440,57,(183,113,214)),(160,80,62,(69,186,144)),(390,-300,51,(222,148,72))]
def tangent(a,b):
 x,y,r,_=a;dx,dy=b[0]-x,b[1]-y;R=r+32
 theta=math.atan2(dy,dx)+math.acos(R/math.hypot(dx,dy))
 p=(x+R*math.cos(theta),y+R*math.sin(theta))
 v=(b[0]-p[0],b[1]-p[1]);L=math.hypot(*v);u=(v[0]/L,v[1]/L)
 end=(b[0]-u[0]*(b[2]+32),b[1]-u[1]*(b[2]+32))
 return theta,p,end,u
T1=tangent(planets[0],planets[1]);T2=tangent(planets[1],planets[2])
entry2=math.atan2(T1[2][1]-440,T1[2][0]-403)
entry3=math.atan2(T2[2][1]-80,T2[2][0]-160)
# Third launch continues tangentially into an asteroid, demonstrating the failure loop.
endtheta=entry3+(tangent(planets[2],planets[3])[0]-entry3)%(2*math.pi)
start3=(160+94*math.cos(endtheta),80+94*math.sin(endtheta))
u3=(-math.sin(endtheta),math.cos(endtheta))
rock=(start3[0]+u3[0]*230,start3[1]+u3[1]*230)
def orbit(p,theta):return (p[0]+(p[2]+32)*math.cos(theta),p[1]+(p[2]+32)*math.sin(theta)),theta+math.pi/2
def lerp(a,b,k):return (a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k)
def state(t):
 if t<4:return (*orbit(planets[0],T1[0]-(4-t)*1.6),'ORBITING','Tap anywhere to launch',0)
 if t<6:return (lerp(T1[1],T1[2],(t-4)/2),math.atan2(T1[3][1],T1[3][0]),'IN FLIGHT','Straight flight. Find your next orbit.',0)
 if t<9:
  delta=(T2[0]-entry2)%(2*math.pi)
  return (*orbit(planets[1],entry2+delta*(t-6)/3),'ORBIT CAPTURED','You caught a planet! Time your next launch.',1)
 if t<11:return (lerp(T2[1],T2[2],(t-9)/2),math.atan2(T2[3][1],T2[3][0]),'IN FLIGHT','Keep climbing. Avoid the asteroids.',1)
 if t<14:return (*orbit(planets[2],entry3+(endtheta-entry3)*(t-11)/3),'ORBIT CAPTURED','One tap. One chance. Keep going.',2)
 if t<16:return (lerp(start3,rock,(t-14)/2),math.atan2(u3[1],u3[0]),'IN FLIGHT','Watch out for asteroids!',2)
 return (rock,0,'CRASHED','Tap to try again',2)
def center(d,text,y,f=F,fill='white',cx=360):
 d.text((cx,y),text,font=f,fill=fill,anchor='mt')
def bevel(d,box):
 x,y,X,Y=box;d.rectangle(box,fill='#c0c0c0');d.line([(x,Y),(x,y),(X,y)],fill='white',width=3);d.line([(X,y),(X,Y),(x,Y)],fill='#404040',width=3)
def frame(t):
 im=Image.new('RGB',(W,H),'#008080');d=ImageDraw.Draw(im)
 bevel(d,(48,20,672,1046));d.rectangle((56,28,664,64),fill='#000080');d.text((68,34),'Orbity Rocket',font=B,fill='white')
 for x,txt in [(565,'_'),(597,'□'),(629,'×')]:
  bevel(d,(x,32,x+28,59));d.text((x+14,44),txt,font=font(21),fill='black',anchor='mm')
 d.text((67,72),'Game    Sound    Help',font=font(18),fill='black')
 pos,ang,status,caption,score=state(t if t<19 else (t-19))
 cam=min(0,pos[1]-380)
 field=Image.new('RGB',(596,884),'#080e24');g=ImageDraw.Draw(field)
 for x,y,r in stars:
  sy=y-cam
  if 0<sy<884:g.ellipse((x-r,sy-r,x+r,sy+r),fill='#65779e' if r==1 else '#b1ccdf')
 for x,y,r,col in planets:
  sy=y-cam
  if -120<sy<1000:
   g.ellipse((x-r-32,sy-r-32,x+r+32,sy+r+32),outline='#2d4560',width=2)
   g.ellipse((x-r,sy-r,x+r,sy+r),fill=col,outline='#b4e7f4',width=2)
   for dx,dy,rr in [(-.3,-.3,.25),(.3,.2,.18),(-.2,.5,.13)]:
    xx=x+dx*r;yy=sy+dy*r;rad=rr*r
    g.ellipse((xx-rad,yy-rad,xx+rad,yy+rad),fill=tuple(int(c*.72) for c in col))
   g.arc((x-r+5,sy-r+5,x+r-5,sy+r-5),190,270,fill='#d2f1fa',width=3)
 for j,(x,y,r) in enumerate([(80,520,23),(310,240,25),(490,60,20),(rock[0],rock[1],30),(75,-250,21)]):
  sy=y-cam;pts=[(x+math.cos(i*math.pi/4)*(r+(i%3)*3),sy+math.sin(i*math.pi/4)*(r+(i%2)*5)) for i in range(8)]
  g.polygon(pts,fill='#61566e',outline='#ac92a0');g.ellipse((x-10,sy-12,x+2,sy),fill='#3d344c')
 if status!='CRASHED':
  x,y=pos[0],pos[1]-cam
  def tr(a,b):return (x+a*math.cos(ang)-b*math.sin(ang),y+a*math.sin(ang)+b*math.cos(ang))
  fire=25+6*math.sin(t*41)
  g.polygon([tr(-12,-6),tr(-fire,0),tr(-12,6)],fill='#ffb64a')
  g.polygon([tr(18,0),tr(4,-9),tr(-12,-7),tr(-12,7),tr(4,9)],fill='#e6f1f7',outline='#5e91b3')
  g.polygon([tr(-4,-7),tr(-17,-14),tr(-12,0)],fill='#ef626e');g.polygon([tr(-4,7),tr(-17,14),tr(-12,0)],fill='#ef626e')
  g.ellipse((x-4,y-4,x+4,y+4),fill='#49c9f0')
 else:
  elapsed=t-16
  for i in range(16):
   a=i*math.pi/8;rr=min(elapsed,1)*90;xx=pos[0]+math.cos(a)*rr;yy=pos[1]-cam+math.sin(a)*rr
   if elapsed<1.5:g.ellipse((xx-5,yy-5,xx+5,yy+5),fill='#ffbc59')
  if elapsed>.5:
   g.rounded_rectangle((90,300,506,520),radius=12,fill='#111d36',outline='#526787',width=2)
   g.text((298,330),'ROCKET LOST',font=bold(34),fill='#ffb35c',anchor='mt')
   g.text((298,390),'2 planets reached',font=font(25),fill='white',anchor='mt')
   g.rounded_rectangle((148,445,448,495),radius=6,fill='#bce9df');g.text((298,456),'Tap to retry',font=B,fill='#123435',anchor='mt')
 g.text((20,18),'ORBITY ROCKET',font=bold(24),fill='#d9f5ff');g.text((576,22),str(score)+' PLANETS',font=font(18),fill='#9bcbc9',anchor='rt')
 for launch in (4,9,14):
  dt=t-launch
  if -.4<dt<.5:
   r=18+max(0,dt)*90;g.ellipse((298-r,750-r,298+r,750+r),outline='#fff1b8',width=3);g.text((298,805),'TAP!',font=B,fill='#fff1b8',anchor='mt')
 im.paste(field,(62,100));d=ImageDraw.Draw(im)
 d.rectangle((62,986,658,1035),fill='#c0c0c0');center(d,caption,992,font(18),'#111111')
 d.text((70,1020),'CONCEPT ANIMATION',font=font(11),fill='#444444');d.text((650,1020),status,font=font(11),fill='#444444',anchor='rt')
 return im
if __name__=='__main__':
 out=ROOT/'orbity-rocket-concept.mp4'
 ff=shutil.which('ffmpeg')
 pipe=subprocess.Popen([ff,'-y','-loglevel','error','-f','rawvideo','-vcodec','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(out)],stdin=subprocess.PIPE)
 for n in range(21*FPS):pipe.stdin.write(frame(n/FPS).tobytes())
 pipe.stdin.close();pipe.wait()
 if pipe.returncode:raise RuntimeError('Video export failed')
 frame(7).save(ROOT/'preview.png')
 shots=Image.new('RGB',(720*3,1080))
 for i,t in enumerate([2,7,17]):shots.paste(frame(t),(720*i,0))
 shots.resize((1080,540)).save(ROOT/'review.jpg')
 print(out)
