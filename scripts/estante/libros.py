import json
def fil(y,h=5): return f'<i class=f style="top:{y}px;height:{h}px"></i>'
def dob(y): return fil(y,9)+fil(y+17,3)
def orn(y,s=90,c='❦',f="'EB Garamond'"): return f'<div class=h style="top:{y}px;font:600 {s}px/1 {f},FreeSerif">{c}</div>'
def ver(t,top,bot,size,font,H,sp='.02em',W=0): return f'<div class=v style="top:{top}px;bottom:{bot}px"><span data-fit="{W*.86:.0f},{H-top-bot:.0f}" style="font:{size}px/1.02 {font};font-weight:700;letter-spacing:{sp}">{t}</span></div>'
def hor(t,top,size,font,W,sp='.02em'): return f'<div class=h data-fit="{W*.88:.0f},9999" style="top:{top}px;font:{size}px/1.08 {font};font-weight:600;letter-spacing:{sp}">{t}</div>'
G,C,F,P,CZ,O,I="'EB Garamond'","'Cormorant Garamond'","'IM Fell English SC'","'Playfair Display'","'Cinzel'","'Oswald'","'Inter'"
L=[]
def lib(id,w,h,tipo,color,tinta,html,**k): L.append(dict(id=id,w=w,h=h,tipo=tipo,color=color,tinta=tinta,html=html,**k))
def pie(H,t,W,f=F,s=34): return hor(t,H-150,s,f,W)
W,H=340,1950; lib('niebla',3.4,19.5,'tela','#7f8f8c','oro',dob(110)+hor('Unamuno',160,62,F,W)+fil(260,3)+ver('NIEBLA',330,420,190,F,H,'.08em',W)+orn(H-330,120)+dob(H-180),out=0)
W,H=520,2320; lib('fortunata',5.2,23.2,'piel','#5a1916','oro',hor('Fortunata<br>y Jacinta',640,96,F,W)+hor('B. P. Galdós',1130,60,F,W)+orn(300,150)+orn(1480,150)+orn(1850,150)+hor('1887',H-190,50,F,W),bandas=[.09,.25,.41,.57,.73,.89],etiqueta=[.262,.398],out=0)
W,H=420,2400; lib('odisea',4.2,24.0,'tela','#8a3a1c','oro',dob(140)+dob(H-190)+hor('Homero',215,76,CZ,W)+fil(330,3)+ver('La Odisea',420,560,200,CZ,H,'.03em',W)+orn(H-470,150),out=0)
W,H=360,1880; lib('soliloquios',3.6,18.8,'pergamino','#d9c9a0','negro',ver('Soliloquios',180,640,150,F,H,'.03em',W)+fil(1330,4)+ver('Marco Aurelio',1390,150,84,F,H,'.03em',W),out=0)
W,H=480,2350; lib('regenta',4.8,23.5,'tela','#1c3050','oro',dob(140)+dob(H-190)+hor('Clarín',215,74,P,W)+fil(330,3)+ver('La Regenta',420,560,215,P,H,'.01em',W)+orn(H-470,170,'❧'),out=0)
W,H=460,2160; lib('cajal',4.6,21.6,'tela','#1c6b3d','oro',dob(110)+dob(H-150)+hor('Ramón<br>y Cajal',175,72,G,W)+fil(360,3)+ver('Reglas y consejos',420,330,170,G,H,'.0em',W)+orn(H-290,110),out=1.9,cinta=1)
W,H=430,2260; lib('frankenstein',4.3,22.6,'piel','#17171a','oro',hor('Franken<br>stein',620,92,F,W)+hor('M. Shelley',1090,58,F,W)+orn(270,130,'✦')+orn(1430,130,'✦')+orn(1800,130,'✦')+hor('1818',H-190,48,F,W),bandas=[.08,.245,.41,.575,.74,.90],out=0)
W,H=480,2360; lib('pazos',4.8,23.6,'tela','#a8781c','negro',dob(130)+dob(H-180)+hor('Pardo<br>Bazán',190,80,P,W)+fil(400,3)+ver('Los pazos de Ulloa',460,440,170,P,H,'.0em',W)+orn(H-370,130),out=0)
W,H=640,2420; lib('quijote',6.4,24.2,'piel','#6b3a1c','oro',hor('Don<br>Quijote',650,128,F,W)+hor('Cervantes',1190,80,F,W)+orn(300,170)+orn(1540,170)+orn(1930,170)+hor('MDCV',H-200,52,F,W),bandas=[.085,.25,.415,.58,.745,.905],etiqueta=[.262,.403],out=0)
W,H=300,1900; lib('thoreau',3.0,19.0,'tela','#2b4d5e','oro',ver('Civil Disobedience',330,150,120,C,H,'.02em',W)+hor('Thoreau',150,64,C,W)+fil(260,3)+dob(90),out=0)
W,H=500,2240; lib('plutarco',5.0,22.4,'piel','#6a4318','oro',hor('Vidas<br>paralelas',620,92,F,W)+hor('Plutarco',1070,76,F,W)+orn(280,140,'✤')+orn(1420,140,'✤')+orn(1770,140,'✤'),bandas=[.085,.25,.415,.58,.745,.905],out=0)
W,H=320,2060; lib('bodas',3.2,20.6,'tela','#66152a','oro',ver('Bodas de sangre',420,260,150,P,H,'.0em',W)+hor('García<br>Lorca',150,62,P,W)+dob(90)+dob(H-140),out=0)
W,H=560,2380; lib('herodoto',5.6,23.8,'tela','#163a3c','oro',dob(140)+dob(H-190)+hor('Heródoto',220,92,CZ,W)+fil(350,3)+hor('Los<br>nueve<br>libros<br>de la<br>historia',470,112,CZ,W)+orn(1450,210,'❦')+hor('I–IX',H-330,80,CZ,W),out=0)
W,H=450,2200; lib('darwin',4.5,22.0,'tela','#c3c0b2','negro',ver('El origen de las especies',430,300,150,G,H,'.0em',W)+hor('Darwin',190,96,G,W)+dob(110)+fil(330,3)+dob(H-160),out=0)
json.dump(L,open('libros.json','w'),ensure_ascii=False,indent=1)
# --- El mismo estante en inglés: mismas medidas y encuadernaciones, así que el recorte del libro que sale no se mueve.
L=[]
W,H=340,1950; lib('walden',3.4,19.5,'tela','#7f8f8c','oro',dob(110)+hor('Thoreau',160,62,F,W)+fil(260,3)+ver('WALDEN',330,420,190,F,H,'.08em',W)+orn(H-330,120)+dob(H-180),out=0,rol='niebla')
W,H=520,2320; lib('pride',5.2,23.2,'piel','#5a1916','oro',hor('Pride and<br>Prejudice',640,96,F,W)+hor('J. Austen',1130,60,F,W)+orn(300,150)+orn(1480,150)+orn(1850,150)+hor('1813',H-190,50,F,W),bandas=[.09,.25,.41,.57,.73,.89],etiqueta=[.262,.398],out=0,rol='fortunata')
W,H=420,2400; lib('odyssey',4.2,24.0,'tela','#1c5a3a','oro',dob(140)+dob(H-190)+hor('Homer',215,76,CZ,W)+fil(330,3)+ver('The Odyssey',420,560,200,CZ,H,'.03em',W)+orn(H-470,150),out=0,rol='odisea')
W,H=360,1880; lib('meditations',3.6,18.8,'pergamino','#d9c9a0','negro',ver('Meditations',180,640,150,F,H,'.03em',W)+fil(1330,4)+ver('Marcus Aurelius',1390,150,84,F,H,'.03em',W),out=0,rol='soliloquios')
W,H=480,2350; lib('middlemarch',4.8,23.5,'tela','#1c3050','oro',dob(140)+dob(H-190)+hor('George<br>Eliot',195,70,P,W)+fil(370,3)+ver('Middlemarch',440,560,215,P,H,'.01em',W)+orn(H-470,170,'❧'),out=0,rol='regenta')
W,H=460,2160; lib('scarlet',4.6,21.6,'tela','#9a1512','oro',dob(110)+dob(H-150)+hor('Conan<br>Doyle',175,72,G,W)+fil(360,3)+ver('A Study in Scarlet',420,330,170,G,H,'.0em',W)+orn(H-290,110),out=1.9,cinta=1,rol='cajal')
W,H=430,2260; lib('frankenstein_en',4.3,22.6,'piel','#17171a','oro',hor('Franken<br>stein',620,92,F,W)+hor('M. Shelley',1090,58,F,W)+orn(270,130,'✦')+orn(1430,130,'✦')+orn(1800,130,'✦')+hor('1818',H-190,48,F,W),bandas=[.08,.245,.41,.575,.74,.90],out=0,rol='frankenstein')
W,H=480,2360; lib('treasure',4.8,23.6,'tela','#a8781c','negro',dob(130)+dob(H-180)+hor('R. L.<br>Stevenson',190,76,P,W)+fil(400,3)+ver('Treasure Island',460,440,170,P,H,'.0em',W)+orn(H-370,130),out=0,rol='pazos')
W,H=640,2420; lib('moby',6.4,24.2,'piel','#6b3a1c','oro',hor('Moby<br>Dick',650,128,F,W)+hor('Melville',1190,80,F,W)+orn(300,170)+orn(1540,170)+orn(1930,170)+hor('1851',H-200,52,F,W),bandas=[.085,.25,.415,.58,.745,.905],etiqueta=[.262,.403],out=0,rol='quijote')
W,H=300,1900; lib('dracula',3.0,19.0,'tela','#2b4d5e','oro',ver('Dracula',330,150,170,C,H,'.02em',W)+hor('Stoker',150,64,C,W)+fil(260,3)+dob(90),out=0,rol='thoreau')
W,H=500,2240; lib('expectations',5.0,22.4,'piel','#6a4318','oro',hor('Great<br>Expectations',620,92,F,W)+hor('Dickens',1070,76,F,W)+orn(280,140,'✤')+orn(1420,140,'✤')+orn(1770,140,'✤'),bandas=[.085,.25,.415,.58,.745,.905],out=0,rol='plutarco')
W,H=320,2060; lib('dubliners',3.2,20.6,'tela','#66152a','oro',ver('Dubliners',420,260,150,P,H,'.0em',W)+hor('James<br>Joyce',150,62,P,W)+dob(90)+dob(H-140),out=0,rol='bodas')
W,H=560,2380; lib('histories',5.6,23.8,'tela','#163a3c','oro',dob(140)+dob(H-190)+hor('Herodotus',220,92,CZ,W)+fil(350,3)+hor('The<br>Histories',560,112,CZ,W)+orn(1250,210,'❦')+hor('I–IX',H-330,80,CZ,W),out=0,rol='herodoto')
W,H=450,2200; lib('species',4.5,22.0,'tela','#c3c0b2','negro',ver('On the Origin of Species',430,300,150,G,H,'.0em',W)+hor('Darwin',190,96,G,W)+dob(110)+fil(330,3)+dob(H-160),out=0,rol='darwin')
json.dump(L,open('libros_en.json','w'),ensure_ascii=False,indent=1)
