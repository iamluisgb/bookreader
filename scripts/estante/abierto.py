# Libro abierto de la cabecera. Uso: python abierto.py salida ancho muestras ancha|movil [sol|lote]
# Las páginas salen en blanco: el párrafo es HTML y va encima con la transformación que escribe en salida.json.
# «lote»: foto con sol, foto sin sol y N recortes de la nota de papel cayendo sobre la mesa.
import sys,json; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from base import *
from mathutils import Euler
out,W,S,CAM=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; MODO=sys.argv[5] if len(sys.argv)>5 else 'sol'; N=6
ancha=CAM=='ancha'; H=round(W*(.80 if ancha else 1.84))
mesa(); libro_abierto()
sol,barra=luz()
for cx in (-46,-8,30,68): barra(cx,0,1.3,140)
for cy in (-34,16): barra(0,cy,160,1.3)
if ancha: cam=camara((-11.4,-66,92),(-8.7,-.6,0),71,-2.5)
else: cam=camara((9.2,-44,112),(7.4,-2.7,1),166,-1.0); cam.data.shift_y=.165
ajustes(W,H,S,.45); ORI=(H/W/2+cam.data.shift_y)*100
nw,nh=(11.8,8.6) if ancha else (14.6,8.6); nota=papelito('nota',nw,nh,mat_papel('nota',None,(.52,.84,.55,1)).m,4,.6)
if ancha: fin=(Vector((-7.6,-1.2,ZI+.06)),(0,0,2.6))
else: fin=(Vector((7.4,-PH/2-5.5,.04)),(0,0,1.3))
def pon(t):
    k=1-t; nota.location=fin[0]+Vector((5.5,-3.0,11))*k**1.6; nota.rotation_euler=Euler([math.radians(a+b*k) for a,b in zip(fin[1],(-16,20,-15))]); bpy.context.view_layer.update()
pon(1); R=nota.matrix_world.to_3x3(); esq=lambda x,y:nota.matrix_world@Vector((x*nw/2,y*nh/2,.03))
J=dict(alto=H/W,ori=round(ORI,3),der=plano_css(cam,(0,PH/2,ZD),(1,0,0),(0,-1,0),PW,PH),izq=plano_css(cam,(-PW,PH/2,ZI),(1,0,0),(0,-1,0),PW,PH),nota=plano_css(cam,esq(-1,1),R@Vector((1,0,0)),R@Vector((0,-1,0)),nw,nh),huecos=[])
def hueco():
    # silueta de la nota vista desde la cámara, llevada al plano de la página izquierda (en % de la página)
    c=cam.location; P=[]
    for x,y in ((-1,1),(0,1),(1,1),(1,0),(1,-1),(0,-1),(-1,-1),(-1,0)):
        i=round((y+1)/2*40)*51+round((x+1)/2*50); p=nota.matrix_world@nota.data.vertices[i].co; t=(ZI-c.z)/(p.z-c.z); q=c+(p-c)*t; P.append((round((q.x+PW)/PW*100,2),round((PH/2-q.y)/PH*100,2)))
    return P
xs=[];ys=[]
for i in range(1,N+1):
    pon(i/N); J['huecos'].append(hueco())
    for v in list(nota.data.vertices)[::25]:
        p=nota.matrix_world@v.co; d=Vector((.62,-.50,-.60)); z0=ZI if ancha else 0; g=p+d*((p.z-z0)/.60)
        for q in (p,g): a,b=en_foto(cam,q); xs.append(a); ys.append(b)
x0,x1,y0,y1=[max(0,min(1,v)) for v in (min(xs)-.012,max(xs)+.012,min(ys)-.012,max(ys)+.012)]; x0,x1=int(x0*W)/W,int(x1*W+1)/W; y0,y1=int(y0*H)/H,int(y1*H+1)/H
J['caja']=[x0,y0,x1-x0,y1-y0]; json.dump(J,open(out+'.json','w'),indent=1)
if MODO=='nota': pon(1); render(out+'.png'); sys.exit()
nota.hide_render=True; render(out+'_sol.png')
if MODO=='sol': sys.exit()
e=sol.energy; sol.energy=0; render(out+'_cielo.png'); sol.energy=e; nota.hide_render=False
rr=sc.render; rr.use_border=rr.use_crop_to_border=True; rr.border_min_x,rr.border_max_x,rr.border_min_y,rr.border_max_y=x0,x1,1-y1,1-y0
for i in range(1,N+1): pon(i/N); render(f'{out}_{i:02d}.png')
