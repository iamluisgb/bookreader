# Escena «capas»: hoja, rotulador, nota con hilos y tarjeta. Cámara fija; cada fotograma es un instante p de 0 a 1.
# Uso: python capas.py salida ancho muestras (base | p1,p2,… | lote:desde:hasta)   (LENG=en: impresos en inglés)
import sys,json,os; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from base import *
from mathutils import Euler,Matrix
out,W,S,QUE=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; H=round(W*.72); N=36; SUF='' if os.environ.get('LENG','es')=='es' else '_'+os.environ['LENG']
tr=lambda p,a,b:paso((p-a)/(b-a)); mz=lambda a,b,t:Vector(a).lerp(Vector(b),t)
mesa(); sol,barra=luz(cielo=.55,sol=4.6)
for cx in (-52,-12,30,70): barra(cx,0,1.3,140)
for cy in (-24,24): barra(0,cy,160,1.3)
PWH,PHH=15,21
# --- hoja impresa, con la marca del rotulador en el propio papel
m=mat_papel('hoja','imp_hoja'+SUF+'.png',(.90,.885,.825,1)); fr=json.load(open('frase'+SUF+'.json')); u=m.n('ShaderNodeUVMap',uv_map='cm'); sx=m.n('ShaderNodeSeparateXYZ'); m.l(u.outputs[0],sx.inputs[0]); X,Y=sx.outputs[0],sx.outputs[1]; ri=m.mat('MULTIPLY',m.mat('SUBTRACT',m.ruido(3,4),.5),.10)
marcas=[];largo=sum(r[2]-r[0] for r in fr)+.5*len(fr); acum=0; masc=None
for r in fr:
    a,b,c,d=r[0]-.15,r[1]+.06,r[2]+.15,r[3]-.02; xf=m.n('ShaderNodeValue'); xf.outputs[0].default_value=0
    q=m.mat('MULTIPLY',m.mat('GREATER_THAN',m.mat('ADD',X,ri),a),m.mat('LESS_THAN',m.mat('ADD',X,ri),xf.outputs[0])); q=m.mat('MULTIPLY',q,m.mat('MULTIPLY',m.mat('GREATER_THAN',m.mat('ADD',Y,ri),b),m.mat('LESS_THAN',m.mat('ADD',Y,ri),d)))
    masc=q if masc is None else m.mat('MAXIMUM',masc,q); marcas.append((xf,a,c,acum/largo,(acum+c-a)/largo,(b+d)/2)); acum+=c-a+.2
tono=m.mix(m.rng(m.ruido(2.2,3),.3,.7),[.13,.90,.27,1],[.20,.97,.34,1]); m.l(m.mix(masc,m.c,m.mix(1,m.c,tono,'MULTIPLY')),m.b.inputs['Base Color'])
def fh(u,v):
    x,y=(u-.5)*PWH,(v-.5)*PHH; e=max(0,u*.6+(1-v)*.6-.86); g=max(0,(1-u)*.55+v*.6-.94)
    return (x,y,.05+3.6*e*e*2.2+2.2*g*g*2+.10*max(0,noise.noise(Vector((x*.09,y*.07,2)))))
hoja=rejilla('hoja',90,120,fh,m.m); so=hoja.modifiers.new('s','SOLIDIFY'); so.thickness=.02; so.offset=-1; uvs(hoja,'pag',lambda p:(p.x/PWH+.5,p.y/PHH+.5)); uvs(hoja,'cm',lambda p:(p.x+PWH/2,PHH/2-p.y))
en_hoja=lambda x,y:Vector((x-PWH/2,PHH/2-y,.12))
# --- nota
NW,NH=12.4,8.4; nota=papelito('nota',NW,NH,mat_papel('nota','imp_nota'+SUF+'.png',(.50,.84,.54,1)).m,4,.55)
# --- tarjeta de cartulina con las esquinas redondas
TW,TH=13,8.7
def tarjeta():
    r=.75; o=[]; 
    for cx,cy,a0 in ((TW/2-r,TH/2-r,0),(-TW/2+r,TH/2-r,90),(-TW/2+r,-TH/2+r,180),(TW/2-r,-TH/2+r,270)): o+=[(cx+r*math.cos(math.radians(a0+k*9)),cy+r*math.sin(math.radians(a0+k*9))) for k in range(11)]
    n=len(o); vs=[(x,y,.035) for x,y in o]+[(x,y,-.035) for x,y in o]; me=malla('tarjeta',vs,[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)],mat_papel('cara','imp_cara'+SUF+'.png',(.95,.945,.93,1)).m,False)
    me.data.materials.append(mat_papel('dorso','imp_dorso'+SUF+'.png',(.95,.945,.93,1)).m); me.data.materials.append(mat_papel('canto',None,(.95,.945,.93,1)).m); me.data.polygons[1].material_index=1
    for p in list(me.data.polygons)[2:]: p.material_index=2
    uv=me.data.uv_layers.new(name='pag')
    for p in me.data.polygons:
        for li in p.loop_indices: v=me.data.vertices[me.data.loops[li].vertex_index].co; uv.data[li].uv=(v.x/TW+.5,(v.y if p.index!=1 else -v.y)/TH+.5)
    b=me.modifiers.new('b','BEVEL'); b.width=.02; b.segments=2; b.limit_method='ANGLE'; return me
carta=tarjeta()
# --- rotulador: cuerpo, cono y punta biselada; el origen es la punta
def rotulador():
    e=bpy.data.objects.new('rot',None); col.objects.link(e)
    def torno(n,perf,mat):
        K=64; vs=[(r*math.cos(2*math.pi*k/K),r*math.sin(2*math.pi*k/K),z) for z,r in perf for k in range(K)]; o=malla(n,vs,[(j*K+k,j*K+(k+1)%K,(j+1)*K+(k+1)%K,(j+1)*K+k) for j in range(len(perf)-1) for k in range(K)]+[tuple(range((len(perf)-1)*K,len(perf)*K))],mat); o.parent=e; return o
    g=M('plastico'); g.b.inputs['Base Color'].default_value=lin('#089140'); g.b.inputs['Roughness'].default_value=.28; g.b.inputs['Coat Weight'].default_value=.25; n=M('negro2'); n.b.inputs['Base Color'].default_value=(.018,.02,.02,1); n.b.inputs['Roughness'].default_value=.42; f=M('fieltro'); f.b.inputs['Base Color'].default_value=(.12,.75,.25,1); f.b.inputs['Roughness'].default_value=.9
    torno('cuerpo',[(3.2,.60),(3.25,.66),(3.4,.69),(13.2,.69),(13.35,.67),(13.42,.60),(13.44,.45)],g.m); torno('cono',[(.75,.27),(.8,.31),(1.6,.36),(1.7,.50),(3.1,.58),(3.2,.60)],n.m); torno('tapon',[(13.4,.5),(13.7,.5),(13.76,.44)],n.m)
    p=malla('punta',[(-.24,-.12,0),(.24,-.12,.18),(.24,.12,.18),(-.24,.12,0),(-.25,-.14,.85),(.25,-.14,.85),(.25,.14,.85),(-.25,.14,.85)],[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],f.m,False); p.parent=e; return e
rot=rotulador()
hm=M('hilo'); hm.b.inputs['Base Color'].default_value=lin('#0b8a3a'); hm.b.inputs['Roughness'].default_value=.6; hilos=[]
def hilo(i,a,b,comba):
    while len(hilos)<=i:
        c=bpy.data.curves.new('hilo','CURVE'); c.dimensions='3D'; c.bevel_depth=.06; c.bevel_resolution=4; c.materials.append(hm.m); sp=c.splines.new('POLY'); sp.points.add(32); o=bpy.data.objects.new('hilo',c); col.objects.link(o); hilos.append(o)
    for k,pt in enumerate(hilos[i].data.splines[0].points):
        t=k/32; q=a.lerp(b,t); q.z-=comba*4*t*(1-t); pt.co=(q.x,q.y,max(.10,q.z),1)
def pose(p):
    # rotulador
    t=tr(p,.05,.15); pos=None
    for xf,a,c,p0,p1,y in marcas:
        xf.outputs[0].default_value=a+(c-a)*max(0,min(1,(t-p0)/max(1e-6,p1-p0)))
        if pos is None or t>=p0: pos=en_hoja(xf.outputs[0].default_value,y)
    fuera=Vector((15,-9,9)); k=1-tr(p,-.02,.05) if p<.1 else tr(p,.155,.26)
    rot.location=pos+fuera*k+Vector((0,0,.8*math.sin(math.pi*min(1,k*3)) if k else 0)); rot.rotation_euler=Euler((math.radians(38),math.radians(38+18*k),math.radians(20*k)),'XYZ')
    for o in rot.children: o.hide_render=k>.985
    # nota: cae sobre la hoja, sube con los hilos y vuelve a bajar
    k=1-tr(p,.17,.31); s=tr(p,.36,.55)*(1-tr(p,.63,.76)); base=Vector((-.4,2.6,.30))
    nota.location=base+Vector((-7,9,13))*k**1.5+Vector((-.4,2.4,6.0))*s; nota.rotation_euler=Euler([math.radians(v) for v in (-22*k+17*s,-18*k-3*s,-2.2+16*k+1.0*s)]); nota.hide_render=k>.97
    bpy.context.view_layer.update()
    h=tr(p,.31,.37)*(1-tr(p,.70,.77)); r=fr[-1]
    for i,(ux,rx) in enumerate(((-.40,.12),(-.10,.88))):
        a=en_hoja(r[0]+(r[2]-r[0])*rx,(r[1]+r[3])/2); b=nota.matrix_world@Vector((ux*NW,-.385*NH,-.06)); hilo(i,a,a.lerp(b,h),.10+.35*(1-s)*h*0); hilos[i].hide_render=h<.02
    # tarjeta: entra de frente, gira y se queda
    k=1-tr(p,.68,.82); g=tr(p,.84,.95); carta.location=Vector((.3,-1.0,5.2))+Vector((13,-7,7))*k**1.4+Vector((0,0,2.6))*math.sin(math.pi*g); carta.rotation_euler=Euler((math.radians(17-10*k+180*g),math.radians(-2+16*k),math.radians(1.5-14*k)),'XYZ'); carta.hide_render=k>.985
    bpy.context.view_layer.update()
cam=camara((-9.3,-62,82),(-9.3,1.6,1.5),95,0); ajustes(W,H,S,.45)
REG=(.50,.0,1.0,1.0) # recorte que cambia (x0,y0,x1,y1 desde arriba)
if QUE=='base':
    for o in (nota,carta,rot,*rot.children): o.hide_render=True
    render(out+'_base.png'); e=sol.energy; sol.energy=0; render(out+'_cielo.png'); sys.exit()
rr=sc.render
if QUE.startswith('lote'):
    _,a,b=QUE.split(':'); rr.use_border=rr.use_crop_to_border=True; rr.border_min_x,rr.border_max_x,rr.border_min_y,rr.border_max_y=REG[0],REG[2],1-REG[3],1-REG[1]
    for i in range(int(a),int(b)+1): pose((i-1)/(N-1)); render(f'{out}_{i:02d}.png')
else:
    for k,p in enumerate(QUE.split(',')): pose(float(p)); render(f'{out}_p{k}.png')
