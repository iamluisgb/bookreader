# Texturas repetibles de la torre: tela, cuero, papel y madera, en una tira de 4 × 512 px.
# R y G = normal (x, y); B = variación de tono (0,5 = neutro). Todo sale de ruido periódico.
#   <python con numpy> scripts/estante/texturas.py m.png && ffmpeg -i m.png -quality 88 assets/landing/portada/torre/materiales.webp
import sys, struct, zlib, numpy as np
N=512; rng=np.random.default_rng(1885); Y,X=np.mgrid[0:N,0:N]/N
def ruido(fx,fy,p=1.0):
    k=np.fft.fftfreq(N)*N; kx,ky=np.meshgrid(k,k); f=np.sqrt((kx/fx)**2+(ky/fy)**2); a=np.exp(-f**2)*(f+1e-3)**(-p*.5); a[0,0]=0
    r=np.fft.ifft2(np.fft.fft2(rng.normal(size=(N,N)))*a).real; return r/r.std()
def norm(h,fuerza):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*fuerza; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*fuerza; l=np.sqrt(dx*dx+dy*dy+1); return -dx/l,-dy/l
def pack(h,fuerza,tono):
    x,y=norm(h,fuerza); return np.stack([x*.5+.5,y*.5+.5,np.clip(tono,0,1)],-1)
def tela():
    n=56; u=X*n+ruido(6,3)*.10; v=Y*n+ruido(3,6)*.10; par=(np.floor(u)+np.floor(v))%2
    a=np.sin(np.pi*(u%1))**.7; b=np.sin(np.pi*(v%1))**.7; cu=np.sin(np.pi*(v%1)); cv=np.sin(np.pi*(u%1))
    h=np.where(par==0,a*(.45+.55*cu),b*(.45+.55*cv)); hebra=np.where(par==0,np.take(rng.normal(size=n),np.floor(u).astype(int)%n),np.take(rng.normal(size=n),np.floor(v).astype(int)%n))
    return pack(h+hebra*.07,1.1,.5+(h-.55)*.42+hebra*.05+ruido(5,5)*.045)
def cuero():
    n=34; gx,gy=np.floor(X*n),np.floor(Y*n); d1=np.full((N,N),9.); d2=d1.copy(); jx,jy=rng.random((n,n)),rng.random((n,n)); U=X*n+ruido(9,9)*.18; V=Y*n+ruido(9,9)*.18; gx,gy=np.floor(U),np.floor(V)
    for i in range(-2,3):
        for j in range(-2,3):
            cx,cy=gx+i,gy+j; a,b=cy.astype(int)%n,cx.astype(int)%n; d=np.hypot(cx+jx[a,b]-U,cy+jy[a,b]-V); d2=np.where(d<d1,d1,np.minimum(d2,d)); d1=np.minimum(d1,d)
    g=np.clip((d2-d1)*2.6,0,1)**.6; h=g*.8+ruido(60,60)*.05; roce=np.clip(ruido(4,4),-2,2)
    return pack(h,2.2,.5+(g-.75)*.34+roce*.07)
def papel():
    h=ruido(3,150,0)*.5+ruido(80,80)*.12; return pack(h*.35,1.0,.5+ruido(2,170,0)*.09+ruido(5,5)*.03)
def madera():
    # La veta corre a lo largo de X.
    o=ruido(1.6,5)*1.2; an=np.sin((Y*9+o*.55)*2*np.pi); an=np.sign(an)*np.abs(an)**.6; fibra=ruido(3,130,0); poro=np.clip(ruido(9,190,0)-1.5,0,1.5)
    h=an*.10+fibra*.10-poro*.55; return pack(h,1.2,.5+an*.10+fibra*.055-poro*.20+ruido(2,3)*.05)
t=(np.clip(np.concatenate([tela(),cuero(),papel(),madera()],0),0,1)*255).astype('uint8')
trozo=lambda k,d: struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d))
open(sys.argv[1],'wb').write(b'\x89PNG\r\n\x1a\n'+trozo(b'IHDR',struct.pack('>IIBBBBB',N,N*4,8,2,0,0,0))+trozo(b'IDAT',zlib.compress(b''.join(b'\0'+f.tobytes() for f in t),6))+trozo(b'IEND',b''))
