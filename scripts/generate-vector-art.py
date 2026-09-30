"""Original, deterministic SVG artwork for Hokm. No remote assets or embedded rasters.
Run from the repository root. Product identifiers and the economy are not changed.
"""
from pathlib import Path
import math,re,xml.etree.ElementTree as ET
ROOT=Path('artifacts/hokm-arena/public'); SHOP=ROOT/'shop'; ART=ROOT/'art'
GOLD='#d3b477'; CREAM='#f2e6cc'; TEAL='#438c91'

def rect(x,y,w,h,fill,rx=0,stroke='none',sw=1): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
def path(d,fill='none',stroke=GOLD,sw=2,extra=''): return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'
def circle(x,y,r,fill='none',stroke=GOLD,sw=2,extra=''): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'
def group(body,transform='',extra=''): return f'<g transform="{transform}" {extra}>{body}</g>'
def star(x,y,outer,inner,n=8,color=GOLD,fill='none',sw=2):
 pts=[]
 for i in range(n*2):
  a=math.pi*i/n-math.pi/2;r=outer if i%2==0 else inner;pts.append(f'{x+r*math.cos(a):.2f},{y+r*math.sin(a):.2f}')
 return f'<polygon points="{" ".join(pts)}" fill="{fill}" stroke="{color}" stroke-width="{sw}"/>'
def rosette(x,y,r,color=GOLD,n=12):
 petals=''.join(group(path(f'M0 {-r*.25} C{-r*.27} {-r*.56} {-r*.15} {-r*.86} 0 {-r} C{r*.15} {-r*.86} {r*.27} {-r*.56} 0 {-r*.25}',stroke=color,sw=1.4),f'rotate({i*360/n})') for i in range(n))
 return group(petals+circle(0,0,r*.23,stroke=color)+star(0,0,r*.17,r*.08,8,color),f'translate({x} {y})')
def floral(x,y,scale=1,color=GOLD):
 b=path('M0 50C-12 15-37-8-16-32C4-59 32-35 21-17C9 0-8-3-5-16M0 50C18 25 57 16 36-5C20-24 7-13 17 0',stroke=color)
 b+=path('M-8 28Q-40 19-34 0Q-9 4-8 28M8 35Q40 30 44 13Q18 10 8 35',fill=color,stroke='none')
 b+=rosette(-16,-35,11,color,8)
 return group(b,f'translate({x} {y}) scale({scale})')
def girih(color=GOLD):
 return f'<pattern id="girih" width="128" height="128" patternUnits="userSpaceOnUse">{star(64,64,43,22,8,color,sw=1.2)}{path("M0 0L32 32H96L128 0M0 128L32 96H96L128 128M0 0L32 32V96L0 128M128 0L96 32V96L128 128",stroke=color,sw=1.2)}{star(0,0,17,8,8,color,sw=1)}{star(128,128,17,8,8,color,sw=1)}</pattern>'
def defs(base='#153f42',edge='#071b22',accent=GOLD):
 return f'''<defs><radialGradient id="cloth"><stop stop-color="{base}"/><stop offset="1" stop-color="{edge}"/></radialGradient><linearGradient id="metal" x2=".8" y2="1"><stop stop-color="#f7e4b5"/><stop offset=".35" stop-color="#c49a51"/><stop offset=".62" stop-color="#eed7a0"/><stop offset="1" stop-color="#8f662f"/></linearGradient><linearGradient id="ruby" x2=".7" y2="1"><stop stop-color="#ef8a97"/><stop offset=".5" stop-color="#b62e4d"/><stop offset="1" stop-color="#64182c"/></linearGradient>{girih(accent)}</defs>'''
def svg(body,w,h,title):
 return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-labelledby="art-title"><title id="art-title">{title}</title>{body}</svg>'
def write(name,body,w,h,title,folder=SHOP):
 text=svg(body,w,h,title);ET.fromstring(text);(folder/(name+'.svg')).write_text(text)

def rug(key):
 palettes={
 'default':('#246c68','#103437','#bdc6aa'), 'table-kashan':('#532732','#24121e',GOLD),
 'table-tabriz':('#203b57','#101b30','#cec0a4'),'table-persian-garden':('#234e43','#102b28','#b6c79d'),
 'table-qajar-royal':('#572537','#260f20',GOLD),'table-yalda':('#4b2130','#250e1a','#d4aa8c')}
 base,edge,accent=palettes[key]
 b=defs(base,edge,accent)+rect(0,0,1600,1000,'url(#cloth)')
 b+=rect(0,0,1600,1000,'url(#girih)') .replace('/>',' opacity=".075"/>')
 # Fine guard stripes and a populated floral border, no busy motif behind cards.
 for inset,sw,opacity in [(24,2,.75),(36,1,.45),(100,2,.65),(116,1,.3)]:
  b+=rect(inset,inset,1600-2*inset,1000-2*inset,'none',18,accent,sw).replace('/>',f' opacity="{opacity}"/>')
 for x in range(160,1490,105):
  b+=floral(x,66,.42,accent)+group(floral(x,66,.42,accent),'translate(0 1000) scale(1 -1)')
 for y in range(158,870,104):
  b+=rosette(65,y,17,accent,8)+rosette(1535,y,17,accent,8)
 for x,y,a in [(132,132,0),(1468,132,90),(1468,868,180),(132,868,270)]:
  b+=group(path('M0 115Q60 60 115 0L0 0Z',fill=accent,stroke='none')+floral(28,40,.85,edge),f'translate({x} {y}) rotate({a})','opacity=".22"')
 if key=='table-persian-garden':
  b+=group(path('M800 160V840M150 500H1450',stroke='#85aca0',sw=28)+path('M800 160V840M150 500H1450',stroke='#547e7b',sw=8),'', 'opacity=".1"')
  for x,y in [(260,250),(1340,250),(260,750),(1340,750)]:
   b+=group(path('M0-68Q-38 2 0 60Q38 2 0-68Z',fill=accent,stroke='none'),f'translate({x} {y})','opacity=".18"')
  b+=group(rosette(800,500,110,accent,12)+circle(800,500,80,stroke=accent),'','opacity=".1"')
 elif key=='table-qajar-royal':
  for x in [260,440,1160,1340]:
   b+=group(path('M-45 0V-100Q-45-140 0-170Q45-140 45-100V0',stroke=accent,sw=3)+path('M-25 0V-98Q-25-121 0-140Q25-121 25-98V0',stroke=accent),f'translate({x} 840)','opacity=".14"')
  b+=group(rosette(800,500,125,accent,16),'','opacity=".1"')
 elif key=='table-yalda':
  for x,y in [(190,190),(1410,190),(190,810),(1410,810)]:
   b+=group(path('M-8-17l-6-15 13 6 8-12 9 12 13-6-6 15',stroke=accent)+circle(4,2,23,fill=accent,stroke='none')+circle(0,0,10,fill=edge,stroke='none'),f'translate({x} {y})','opacity=".32"')
  b+=group(rosette(800,500,140,accent,12),'','opacity=".08"')
 else:
  center=star(800,500,185,118,8,accent,sw=2) if key=='table-tabriz' else rosette(800,500,150,accent,16)
  b+=group(center+circle(800,500,205,stroke=accent,sw=1),'','opacity=".12"')
 return b

def back(key):
 base,edge,accent={'back-sheikh-lotfollah':('#265f68','#122a43','#d5c69a'),'back-hafez':('#efe2c1','#bd9b73','#654c48'),'back-kilim':('#8a453e','#472736','#e2b892'),'back-shamseh':('#21344e','#101b2d',GOLD)}[key]
 b=defs(base,edge,accent)+rect(0,0,360,540,'url(#cloth)',20)+rect(12,12,336,516,'none',15,accent,2)+rect(22,22,316,496,'none',10,accent,1)
 b+=rect(30,30,300,480,'url(#girih)',8).replace('/>',' opacity=".18"/>')
 if key=='back-sheikh-lotfollah':
  for radius,op in [(130,.95),(102,.8),(77,.85)]: b+=group(rosette(180,270,radius,accent,16),'',f'opacity="{op}"')
  b+=circle(180,270,37,fill='#24404c',stroke=accent)+star(180,270,28,13,8,accent,sw=1)
 elif key=='back-hafez':
  for x,y,a in [(92,145,-18),(263,381,162),(236,125,35),(110,400,220)]:b+=group(floral(0,0,1.4,accent),f'translate({x} {y}) rotate({a})')
  b+=path('M180 120C125 170 124 222 180 270C236 318 235 370 180 420',stroke=accent,sw=2)+rosette(180,270,56,accent,12)
 elif key=='back-kilim':
  for y in [112,270,428]:
   b+=star(180,y,65,39,4,accent,fill=edge,sw=4)+star(180,y,37,20,4,accent,sw=3)
   for x in [70,290]:b+=star(x,y,19,10,4,accent,sw=2)
 else:
  b+=rosette(180,270,133,accent,24)+star(180,270,100,57,8,accent,sw=2)+star(180,270,43,22,8,accent,fill=edge,sw=2)
 for x,y in [(43,43),(317,43),(43,497),(317,497)]:b+=rosette(x,y,12,accent,8)
 return b

def coin(x,y,r=45):
 return group(circle(0,0,r,'url(#metal)',stroke='#f4d69a',sw=2)+circle(0,0,r*.8,stroke='#976c31',sw=1.5)+star(0,0,r*.46,r*.26,8,'#906226',sw=1.4),f'translate({x} {y})')
def gem(x,y,r=55):
 return group(path(f'M{-r} {-r*.3}L{-r*.45} {-r*.85}H{r*.45}L{r} {-r*.3}L0 {r}Z',fill='url(#ruby)',stroke='#edacb6',sw=1.5)+path(f'M{-r} {-r*.3}H{r}M{-r*.45} {-r*.85}L{-r*.22} {-r*.3}L0 {r}L{r*.22} {-r*.3}L{r*.45} {-r*.85}',stroke='#f3bdc5',sw=1,extra='opacity=".65"'),f'translate({x} {y})')
def stage():
 return defs('#263443','#101d2b')+rect(0,0,640,440,'url(#cloth)',0)+rect(0,0,640,440,'url(#girih)').replace('/>',' opacity=".075"/>')+f'<ellipse cx="320" cy="360" rx="200" ry="18" fill="#000" opacity=".16"/>'
def prefix(body,tag):
 ids=re.findall(r'id="([^"]+)"',body)
 for old in ids:body=body.replace(f'id="{old}"',f'id="{tag}-{old}"').replace(f'url(#{old})',f'url(#{tag}-{old})')
 return body

def bundle(table,card,money):
 b=stage()+f'<svg x="80" y="105" width="445" height="278" viewBox="0 0 1600 1000">{prefix(rug(table),"table")}</svg>'
 b+=f'<svg x="400" y="70" width="130" height="195" viewBox="0 0 360 540">{prefix(back(card),"back")}</svg>'
 b+=(coin(150,315,39)+coin(210,325,43)) if money=='coins' else gem(165,313,48)+gem(236,325,31)
 return b

for key in ['table-kashan','table-tabriz','table-persian-garden','table-qajar-royal','table-yalda']:write(key,rug(key),1600,1000,key)
write('default-table',rug('default'),1600,1000,'Default turquoise woven table',ART)
for key in ['back-sheikh-lotfollah','back-hafez','back-kilim','back-shamseh']:write(key,back(key),360,540,key)
for i,key in enumerate(['coins-5k','coins-12k','coins-30k','coins-80k']):
 b=stage()
 for j in range(2+i):
  x=205+j*50
  for k in range(2+i):b+=group(coin(x,290-k*10,48),'','')
 b+=coin(280,230,55)+coin(350,225,57)
 write(key,b,640,440,key)
for i,key in enumerate(['gems-40','gems-100','gems-220']):
 b=stage()+gem(320,215,86)+gem(214,293,48)+gem(415,286,50)
 for j in range(i): b+=gem(285+j*70,330,30)
 write(key,b,640,440,key)
for key,table,card,money in [('bundle-royal-table','table-tabriz','back-shamseh','coins'),('bundle-golden-night','table-yalda','back-hafez','gems'),('bundle-legend','table-qajar-royal','back-kilim','gems')]:write(key,bundle(table,card,money),640,440,key)
# Fill the existing catalogue's previously empty art slots without inventing products.
for key in ['frame-eslimi','frame-peacock']:
 b=stage()+circle(320,220,112,stroke='url(#metal)',sw=5)+circle(320,220,98,stroke=GOLD,sw=1)
 for i in range(12):
  a=i*math.pi/6;x=320+115*math.cos(a);y=220+115*math.sin(a)
  b+=rosette(x,y,13,GOLD,8) if key=='frame-eslimi' else group(path('M0 0Q-25-43 0-63Q25-43 0 0',fill='#387d79',stroke=GOLD)+circle(0,-36,9,fill='#233956',stroke=GOLD),f'translate({x} {y}) rotate({i*30+90})')
 write(key,b,640,440,key)
write('prop-tea-glass',stage()+path('M264 133H373L355 307Q320 330 285 307Z',fill='#e6d5ac',stroke='#f1e8d4',sw=3)+path('M278 182H358L345 285Q320 304 297 285Z',fill='#713a20',stroke='none')+path('M293 101Q278 73 300 48M322 108Q344 83 327 55',stroke='#d3c9bc',extra='opacity=".5"')+f'<ellipse cx="320" cy="330" rx="86" ry="17" fill="#b99358"/>',640,440,'Tea glass')
write('prop-samovar',stage()+path('M257 152Q231 222 273 287H367Q410 222 383 152Z',fill='url(#metal)',stroke=GOLD)+path('M245 154H395L371 119H269Z',fill='url(#metal)',stroke=GOLD)+circle(320,101,12,'url(#metal)')+path('M268 190Q209 151 213 225Q215 251 265 252M379 208H414V242M287 289L268 333M352 289L371 333',stroke=GOLD,sw=10)+rect(295,286,50,48,'url(#metal)',4)+path('M285 350H380',stroke=GOLD,sw=8),640,440,'Samovar')
for key in ['phrases-friendly','phrases-competitive','chat-tea']:
 b=stage()+path('M173 129H467Q495 129 495 157V269Q495 297 467 297H292L237 339V297H173Q145 297 145 269V157Q145 129 173 129Z',fill='#214848' if key!='phrases-competitive' else '#452a3a',stroke=GOLD,sw=2)
 b+=rosette(320,214,51,GOLD,8) if key=='chat-tea' else ''.join(circle(x,214,10,fill=GOLD,stroke='none') for x in [260,320,380])
 write(key,b,640,440,key)
for key in ['banner-takht','banner-naqsh']:
 b=stage()+rect(90,119,460,212,'#203441',12,GOLD,2)
 if key=='banner-takht':
  for x in [172,270,370,468]:b+=rect(x,180,15,112,'#bfa473')+rect(x-13,166,42,15,'#d6be8e')+path(f'M{x-13} 162q-12-17 4-23m38 23q12-17-4-23',stroke=GOLD,sw=5)
  b+=path('M130 299H514M140 310H504',stroke=GOLD,sw=4)
 else:
  b+=path('M265 307V208Q270 170 320 144Q370 170 375 208V307',fill='#2c626b',stroke=GOLD,sw=2)
  for x in [197,426]:b+=rect(x,181,16,124,'#366972')+path(f'M{x-5} 181h26l-13-25z',fill=GOLD,stroke='none')
  b+=path('M300 303V257Q300 234 320 220Q340 234 340 257V303',stroke=GOLD,sw=2)
 write(key,b,640,440,key)
# Simorgh: feathered Persian bird silhouette, not an unrelated stock icon.
b=stage()+path('M315 260Q245 171 138 148Q174 262 285 278Q190 291 169 357Q286 352 326 286Q373 345 479 357Q457 291 355 278Q468 262 504 148Q397 171 335 260',fill='#bba16d',stroke=GOLD,sw=2)+path('M312 260Q300 210 323 185Q339 176 350 190L369 198L344 203Q330 237 344 267',fill='#d8c397',stroke=GOLD)
for i in range(5):b+=path(f'M{283-i*22} {265-i*10}Q{210-i*12} {225-i*13} {159+i*12} {174+i*8}',stroke='#68523e')+path(f'M{361+i*22} {265-i*10}Q{434+i*12} {225-i*13} {483-i*12} {174+i*8}',stroke='#68523e')
write('effect-simorgh',b,640,440,'Simorgh flight')
# A modest shield portrait, custom illustration for the existing Gordafarid item.
b=stage()+path('M249 291Q320 258 391 291L425 347H215Z',fill='#436876',stroke=GOLD,sw=2)+path('M274 163Q320 128 366 163L358 247Q320 280 282 247Z',fill='#caa787',stroke='none')+path('M263 203V151Q320 89 377 151V203L349 160H291Z',fill='url(#metal)',stroke=GOLD,sw=2)+path('M292 199h12m31 0h12M309 236Q320 242 331 236',stroke='#45352e',sw=3)+path('M320 97L328 143L320 160L312 143Z',fill='#486d78',stroke=GOLD)+path('M218 259L254 245L290 259V303Q255 337 218 303Z',fill='#3c686e',stroke=GOLD,sw=3)+star(254,282,21,11,8,GOLD)
write('avatar-gordafarid',b,640,440,'Gordafarid illustrated portrait')
# Quiet, genuine eight-point tile tracery, replacing diagonal-stripe approximations.
write('girih-weave',defs(accent=GOLD)+rect(0,0,256,256,'url(#girih)'),256,256,'Persian geometric weave',ART)
shell=(ART/'girih-weave.svg').read_text().replace('fill="url(#girih)"','fill="url(#girih)" opacity=".055"')
(ART/'girih-shell.svg').write_text(shell)
print('Generated',len(list(SHOP.glob('*.svg'))),'shop SVGs and',len(list(ART.glob('*.svg'))),'shared background SVGs')
