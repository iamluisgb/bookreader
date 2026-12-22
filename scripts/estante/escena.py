# Estante hiperrealista. Unidades: cm. Uso: python escena.py salida ancho alto muestras camara luz [dx]
import bpy,json,math,random,sys,os
from mathutils import Vector,noise
out,W,H,S,CAM,LUZ=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5],sys.argv[6]
SAL=float(sys.argv[7]) if len(sys.argv)>7 else 1.9
T=os.path.abspath('tex')+'/'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; col=sc.collection; R=random.Random(4)
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]; return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]+[1]
IM={}
def img(f,data=False):
    k=(f,data)
    if k not in IM:
        i=bpy.data.images.load(T+f,check_existing=False)
        if data:i.colorspace_settings.name='Non-Color'
        IM[k]=i
    return IM[k]
class M:
    def __init__(s,n):
        s.m=bpy.data.materials.new(n); s.m.use_nodes=True; s.t=s.m.node_tree; s.b=next(x for x in s.t.nodes if x.type=='BSDF_PRINCIPLED')
    def n(s,k,**p):
        x=s.t.nodes.new(k)
        for a,v in p.items(): setattr(x,a,v)
        return x
    def l(s,a,b): s.t.links.new(a,b); return b
    def tex(s,f,uv,esc,data=False,ext='REPEAT',mapa=None):
        t=s.n('ShaderNodeTexImage',image=img(f,data),extension=ext)
        if mapa is None:
            u=s.n('ShaderNodeUVMap',uv_map=uv) if uv else None
            mp=s.n('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(esc,)*3 if not isinstance(esc,tuple) else esc
            if u: s.l(u.outputs[0],mp.inputs[0])
            else:
                g=s.n('ShaderNodeTexCoord'); s.l(g.outputs['Object'],mp.inputs[0]); t.projection='BOX'; t.projection_blend=.1
            s.l(mp.outputs[0],t.inputs[0]); s.mp=mp
        return t.outputs[0]
    def mix(s,f,a,b,tipo='MIX'):
        x=s.n('ShaderNodeMix',data_type='RGBA',blend_type=tipo); I=[i for i in x.inputs if i.enabled]
        for i,v in zip(I,(f,a,b)):
            if hasattr(v,'node'): s.l(v,i)
            else: i.default_value=v
        return next(o for o in x.outputs if o.enabled)
    def mat(s,op,a,b=0,c=None,clamp=False):
        x=s.n('ShaderNodeMath',operation=op,use_clamp=clamp)
        for i,v in zip(x.inputs,(a,b,c)):
            if v is None: continue
            if hasattr(v,'node'): s.l(v,i)
            else: i.default_value=v
        return x.outputs[0]
    def rng(s,v,a,b,c=0,d=1):
        x=s.n('ShaderNodeMapRange',interpolation_type='SMOOTHSTEP'); s.l(v,x.inputs[0])
        for i,q in zip((1,2,3,4),(a,b,c,d)): x.inputs[i].default_value=q
        return x.outputs[0]
    def ruido(s,esc,det=4,uv='cm'):
        t=s.n('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=esc; t.inputs['Detail'].default_value=det
        if uv: u=s.n('ShaderNodeUVMap',uv_map=uv); s.l(u.outputs[0],t.inputs['Vector'])
        else: g=s.n('ShaderNodeTexCoord'); s.l(g.outputs['Object'],t.inputs['Vector'])
        return t.outputs[0]
    def nor(s,c,f):
        x=s.n('ShaderNodeNormalMap',uv_map='cm'); x.inputs[0].default_value=f; s.l(c,x.inputs[1]); return x.outputs[0]

def mat_cubierta(b):
    m=M(b['id']); P=m.b.inputs; tipo=b['tipo']; base=lin(b['color'])
    cfg={'tela':('rough_linen',1/8,2.6),'piel':('leather_white',1/9,2.0),'pergamino':('leather_white',1/14,1.0),'papel':('white_plaster_02',1/40,.2)}[tipo]
    d=m.tex(cfg[0]+'_d.jpg','cm',cfg[1]); bw=m.n('ShaderNodeRGBToBW'); m.l(d,bw.inputs[0])
    lum=m.rng(bw.outputs[0],*((.25,.62) if tipo=='tela' else (.35,.8) if tipo!='papel' else (.1,.95)),.55 if tipo!='papel' else .93,1.35 if tipo!='papel' else 1.05)
    v=m.ruido(.35,5); lum=m.mat('MULTIPLY',lum,m.rng(v,.25,.75,.62 if tipo in('piel','pergamino') else .76,.98))
    c=m.mix(1.0,base,m.n('ShaderNodeRGB').outputs[0],'MULTIPLY'); 
    hv=m.n('ShaderNodeHueSaturation'); hv.inputs['Color'].default_value=base; m.l(lum,hv.inputs['Value']); c=hv.outputs[0]
    u=m.n('ShaderNodeUVMap',uv_map='lomo'); sx=m.n('ShaderNodeSeparateXYZ'); m.l(u.outputs[0],sx.inputs[0]); X,Y=sx.outputs[0],sx.outputs[1]
    if b.get('etiqueta'):
        a,z=b['etiqueta']; e=m.mat('MULTIPLY',m.mat('GREATER_THAN',Y,1-z),m.mat('LESS_THAN',Y,1-a)); e=m.mat('MULTIPLY',e,m.mat('LESS_THAN',m.mat('ABSOLUTE',m.mat('SUBTRACT',X,.5)),.47))
        hv2=m.n('ShaderNodeHueSaturation'); hv2.inputs['Color'].default_value=lin('#122a20' if b['rol']=='quijote' else '#1a1412'); m.l(lum,hv2.inputs['Value']); c=m.mix(e,c,hv2.outputs[0])
    # desgaste: cantos del lomo, cabeza y pie
    bx=m.mat('MULTIPLY',m.mat('ABSOLUTE',m.mat('SUBTRACT',X,.5)),2); by=m.mat('MULTIPLY',m.mat('ABSOLUTE',m.mat('SUBTRACT',Y,.5)),2)
    borde=m.mat('MAXIMUM',m.mat('MULTIPLY',m.rng(bx,.80,1.0),m.mat('SUBTRACT',1,m.rng(bx,1.0,1.035))),m.rng(by,.955,1.0)); r2=m.mat('ADD',m.mat('MULTIPLY',m.ruido(.9,12),.6),m.mat('MULTIPLY',m.ruido(6,8),.4))
    des=m.mat('MULTIPLY',m.rng(m.mat('ADD',m.mat('MULTIPLY',borde,.42),r2),.80,1.0),{'tela':.55,'piel':.7,'pergamino':.6,'papel':.5}[tipo])
    claro={'tela':[min(1,x*1.7+.10) for x in base[:3]]+[1],'piel':[.36,.20,.10,1],'pergamino':[.42,.30,.16,1],'papel':[.86,.84,.80,1]}[tipo]
    c=m.mix(des,c,claro)
    if tipo in('piel','pergamino'): # mugre y roces
        c=m.mix(m.mat('MULTIPLY',m.rng(m.ruido(1.1,8),.55,.8),.35),c,[.05,.03,.02,1],'MULTIPLY' if False else 'MIX')
    mk=m.tex('lomo_'+b['id']+'.png','lomo',1.0,True,'CLIP'); mb=m.n('ShaderNodeRGBToBW'); m.l(mk,mb.inputs[0]); mask=mb.outputs[0]
    er=m.rng(m.ruido(5.5,10),.30,.44) if b['tinta']=='oro' else m.rng(m.ruido(7,10),.26,.36)
    mask=m.mat('MULTIPLY',mask,m.mat('MULTIPLY',er,m.mat('SUBTRACT',1,m.mat('MULTIPLY',des,.8))))
    tin={'oro':[.80,.52,.20,1],'blanco':[.86,.85,.80,1],'negro':[.025,.022,.02,1]}[b['tinta']]
    c=m.mix(mask,c,tin); m.l(c,P['Base Color'])
    rg=m.tex(cfg[0]+'_r.jpg','cm',cfg[1],True); rb=m.n('ShaderNodeRGBToBW'); m.l(rg,rb.inputs[0])
    lo,hi={'tela':(.72,.95),'piel':(.30,.58),'pergamino':(.38,.62),'papel':(.30,.42)}[tipo]; ro=m.rng(rb.outputs[0],.2,.9,lo,hi)
    if b['tinta']=='oro': ro=m.mat('ADD',m.mat('MULTIPLY',ro,m.mat('SUBTRACT',1,mask)),m.mat('MULTIPLY',mask,.30)); m.l(mask,P['Metallic'])
    m.l(ro,P['Roughness'])
    if tipo=='tela': P['Sheen Weight'].default_value=.18; P['Sheen Roughness'].default_value=.5
    if tipo=='papel': P['Coat Weight'].default_value=.25; P['Coat Roughness'].default_value=.22
    nn=m.nor(m.tex(cfg[0]+'_n.jpg','cm',cfg[1],True),cfg[2]); bp=m.n('ShaderNodeBump',invert=b['tinta']!='blanco'); bp.inputs['Strength'].default_value=.35 if b['tinta']=='oro' else .06; bp.inputs['Distance'].default_value=.04
    m.l(mask,bp.inputs['Height']); m.l(nn,bp.inputs['Normal']); m.l(bp.outputs[0],P['Normal'])
    return m.m
def mat_pag():
    m=M('paginas'); g=m.n('ShaderNodeTexCoord'); mp=m.n('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(34,.12,.12); m.l(g.outputs['Object'],mp.inputs[0])
    t=m.n('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=1; t.inputs['Detail'].default_value=6; m.l(mp.outputs[0],t.inputs['Vector'])
    f=m.rng(t.outputs[0],.32,.66); oi=m.n('ShaderNodeObjectInfo'); tono=m.mix(oi.outputs['Random'],[.74,.62,.43,1],[.80,.73,.60,1]); osc=m.mix(1,tono,[.62,.52,.40,1],'MULTIPLY')
    m.l(m.mix(f,osc,tono),m.b.inputs['Base Color']); m.b.inputs['Roughness'].default_value=.9
    b=m.n('ShaderNodeBump'); b.inputs['Strength'].default_value=.55; b.inputs['Distance'].default_value=.03; m.l(f,b.inputs['Height']); m.l(b.outputs[0],m.b.inputs['Normal']); return m.m
def mat_cab():
    m=M('cabezada'); g=m.n('ShaderNodeTexCoord'); w=m.n('ShaderNodeTexWave'); w.inputs['Scale'].default_value=1.6; m.l(g.outputs['Object'],w.inputs[0]); m.l(m.mix(m.rng(w.outputs[1],.45,.55),[.55,.08,.06,1],[.78,.70,.52,1]),m.b.inputs['Base Color']); return m.m
PAG,CAB=mat_pag(),mat_cab()
def malla(n,vs,fs,mat,suave=True):
    me=bpy.data.meshes.new(n); me.from_pydata(vs,[],fs); me.materials.append(mat); o=bpy.data.objects.new(n,me); col.objects.link(o)
    if suave: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def caja(n,a,b,mat,bis=.05):
    vs=[(x,y,z) for x in (a[0],b[0]) for y in (a[1],b[1]) for z in (a[2],b[2])]; o=malla(n,vs,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],mat,False)
    if bis: m=o.modifiers.new('b','BEVEL'); m.width=bis; m.segments=4
    return o
def libro(b,x0,semi):
    w,h=b['w'],b['h']; D=b.get('d') or 14.5+R.random()*2.5; blando=b['tipo']=='papel'; pr=[]
    comba=0 if blando else .13*w
    N=40
    for i in range(N+1):
        t=i/N*2-1; x=t*w/2
        if blando: y=.14*max(0,(abs(t)*w/2-(w/2-.16))/.16)**2.2
        else: y=-comba*(1-t*t)+.10*max(0,abs(t)-.86)/.14
        pr.append((x,y,i/N))
    lado=[]
    if not blando: lado=[(w/2-.10,.32),(w/2-.20,.62),(w/2-.18,.90),(w/2-.03,1.25),(w/2,1.7)]
    lado+=[(w/2,D*f) for f in (.25,.5,.75,1)]
    izq=[(-x,y,-.02-.02*i) for i,(x,y) in enumerate(lado)][::-1]; der=[(x,y,1.02+.02*i) for i,(x,y) in enumerate(lado)]
    P=izq+pr+der; s=[0]
    for a,c in zip(P,P[1:]): s.append(s[-1]+math.hypot(a[0]-c[0],a[1]-c[1]))
    Z=260; vs=[];fs=[]
    for j in range(Z+1):
        v=j/Z; z=v*h
        for k,(x,y,u) in enumerate(P):
            d=0
            if 0<=u<=1:
                for f in b.get('bandas',[]): d-=.30*math.exp(-(((1-f)*h-z)/.19)**4)
                bor=min(z,h-z); 
                if not blando: d+=.20*math.exp(-bor/.16)-.05*math.exp(-((bor-.5)/.22)**2)
            q=Vector((x*.35+semi*7,y*.35,z*.16)); n=noise.noise(q)*.055+noise.noise(q*5)*.012
            vs.append((x+n*.6,y+d+n,z+(noise.noise(q*3)*.03 if j in(0,Z) else 0)))
    K=len(P)
    for j in range(Z):
        for k in range(K-1): a=j*K+k; fs.append((a,a+1,a+K+1,a+K))
    m=mat_cubierta(b); o=malla(b['id'],vs,fs,m); me=o.data
    for nom,fn in (('lomo',lambda k,j:(P[k][2],j/Z)),('cm',lambda k,j:(s[k]+semi*3.7,j/Z*h+semi*1.9))):
        uv=me.uv_layers.new(name=nom); uv.data.foreach_set('uv',[c for l in me.loops for c in fn(l.vertex_index%K,l.vertex_index//K)])
    so=o.modifiers.new('s','SOLIDIFY'); so.thickness=.05 if blando else .27; so.offset=-1; so.use_even_offset=True
    be=o.modifiers.new('b','BEVEL'); be.width=.015 if blando else .06; be.segments=3; be.limit_method='ANGLE'; be.angle_limit=math.radians(50)
    ins=.02 if blando else .33; g=.06 if blando else .29
    p=caja('pag',(-w/2+g,.25 if blando else .55,ins),(w/2-g,D-ins,h-ins),PAG,.02); partes=[o,p]
    if not blando:
        for zz in (h-ins+.02,): 
            bpy.ops.mesh.primitive_cylinder_add(radius=.15,depth=w-2*g-.1,location=(0,.52,zz),rotation=(0,math.pi/2,0)); c=bpy.context.object; c.data.materials.append(CAB); partes.append(c)
    e=bpy.data.objects.new('e_'+b['rol'],None); col.objects.link(e)
    for q in partes: q.parent=e
    e.location=(x0+w/2,(R.random()*.5-.1)-(SAL if b['out'] else 0),0); e.rotation_euler=(0,0,math.radians(R.uniform(-.7,.7))); return e
L=json.load(open('libros.json' if os.environ.get('LENG','es')=='es' else f"libros_{os.environ['LENG']}.json"));
for b in L: b.setdefault('rol',b['id']) # 'cajal' es el que sale del estante; 'darwin', el inclinado
tot=sum(b['w'] for b in L); x=-tot/2-1.2; pos={}
for i,b in enumerate(L):
    if b['rol']=='darwin':
        a=math.radians(8.5); e=libro(b,0,i); e.rotation_euler=(0,-a,0); e.location=(x+b['w']/2*math.cos(a)+b['h']*math.sin(a)+.05,.3,b['w']/2*math.sin(a)); 
    else: libro(b,x,i); pos[b['rol']]=x+b['w']/2; x+=b['w']+R.uniform(.02,.10)
# balda y pared
m=M('balda'); d=m.tex('american_walnut_veneer_d.jpg','cm',1); hv=m.n('ShaderNodeHueSaturation'); m.l(d,hv.inputs['Color']); hv.inputs['Value'].default_value=.95; hv.inputs['Saturation'].default_value=1.25; m.l(m.mix(1,hv.outputs[0],[.95,.62,.42,1],'MULTIPLY'),m.b.inputs['Base Color'])
rb=m.n('ShaderNodeRGBToBW'); m.l(m.tex('american_walnut_veneer_r.jpg','cm',1,True),rb.inputs[0]); m.l(m.rng(rb.outputs[0],.2,.8,.26,.5),m.b.inputs['Roughness'])
m.l(m.nor(m.tex('american_walnut_veneer_n.jpg','cm',1,True),.8),m.b.inputs['Normal'])
o=caja('balda',(-150,-3.2,-3.0),(150,20,0),m.m,.12); me=o.data; uv=me.uv_layers.new(name='cm')
for p in me.polygons:
    for li in p.loop_indices:
        v=me.vertices[me.loops[li].vertex_index].co; a=v.y if abs(p.normal.z)>.5 else v.z-3.2; uv.data[li].uv=((a+9)/70,(v.x+31)/70)
m=M('pared'); d=m.tex('white_plaster_02_d.jpg',None,1/110); hb=m.n('ShaderNodeRGBToBW'); m.l(d,hb.inputs[0]); m.l(m.mix(m.rng(hb.outputs[0],.3,.9),[.74,.76,.745,1],[.86,.875,.86,1]),m.b.inputs['Base Color']); m.b.inputs['Roughness'].default_value=.95
t=m.n('ShaderNodeTexImage',image=img('white_plaster_02_h.jpg',True),projection='BOX',projection_blend=.1); m.l(m.mp.outputs[0],t.inputs[0]); hb=m.n('ShaderNodeRGBToBW'); m.l(t.outputs[0],hb.inputs[0]); bb=m.n('ShaderNodeBump'); bb.inputs['Strength'].default_value=.5; bb.inputs['Distance'].default_value=.35; m.l(hb.outputs[0],bb.inputs['Height']); m.l(bb.outputs[0],m.b.inputs['Normal'])
caja('pared',(-300,20,-200),(300,24,260),m.m,0)
# luz
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(T+'lythwood_room.hdr'); mp=nt.nodes.new('ShaderNodeMapping'); tc=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Generated'],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); mp.inputs['Rotation'].default_value=(0,0,math.radians(200))
bg=next(n for n in nt.nodes if n.type=='BACKGROUND'); hs=nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=.35; nt.links.new(e.outputs[0],hs.inputs['Color']); mu=nt.nodes.new('ShaderNodeMix'); mu.data_type='RGBA'; mu.blend_type='MULTIPLY'; I=[i for i in mu.inputs if i.enabled]; I[0].default_value=1; I[2].default_value=(.90,.97,1.06,1); nt.links.new(hs.outputs[0],I[1]); nt.links.new(next(o for o in mu.outputs if o.enabled),bg.inputs[0]); bg.inputs[1].default_value=.62 if LUZ!='sol' else 0
if LUZ!='cielo':
    s=bpy.data.lights.new('sol','SUN'); s.energy=4.6; s.angle=math.radians(.9); s.color=(1,.885,.73); o=bpy.data.objects.new('sol',s); col.objects.link(o)
    dirc=Vector((.80,.52,-.42)).normalized(); o.rotation_euler=dirc.to_track_quat('-Z','Y').to_euler()
    # ventana: travesaños que recortan el sol
    neg=M('negro'); neg.b.inputs['Base Color'].default_value=(.02,.02,.02,1); base=Vector((0,0,16))-dirc*230; q=dirc.to_track_quat('-Z','Y')
    def barra(cx,cy,sx,sy):
        o=caja('v',(-sx,-sy,-.5),(sx,sy,.5),neg.m,0); o.rotation_mode='QUATERNION'; o.rotation_quaternion=q; o.location=base+q@Vector((cx,cy,0)); o.visible_camera=o.visible_diffuse=o.visible_glossy=False
    for cx in (-62,-20,22,64): barra(cx,0,1.7,120)
    for cy in (-34,8,50): barra(0,cy,130,1.7)
    barra(0,-150,200,85); barra(0,130,200,62); barra(-190,0,100,200); barra(190,0,100,200)
# cámara
c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); col.objects.link(o); sc.camera=o; c.sensor_width=36; c.clip_end=2000
if CAM=='ancha': mira=Vector((0,0,23.5)); o.location=(5,-190,37); c.lens=66
elif CAM=='movil': mira=Vector((pos['cajal']-1.2,0,19)); o.location=(pos['cajal']+5,-190,37); c.lens=182
elif CAM=='detalle': mira=Vector((pos['cajal'],0,15)); o.location=(pos['cajal']+8,-80,26); c.lens=120
c.sensor_fit='HORIZONTAL'; o.rotation_euler=(mira-o.location).to_track_quat('-Z','Y').to_euler(); c.dof.use_dof=True; c.dof.focus_distance=(mira-o.location).length-1; c.dof.aperture_fstop=.55 # en cm: equivale a f/5,5
sc.render.engine='CYCLES'; cy=sc.cycles; cy.samples=S; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.02; cy.use_denoising=True; cy.denoiser='OPENIMAGEDENOISE'; cy.max_bounces=7; cy.sample_clamp_indirect=6; cy.device='CPU'
sc.render.resolution_x,sc.render.resolution_y=W,H; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.36
sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.abspath(out); sc.render.use_persistent_data=True
lote=os.environ.get('LOTE')
if not lote: bpy.ops.render.render(write_still=True); sys.exit()
# lote final: cielo, sol y N fotogramas del libro verde saliendo (solo su recorte)
from bpy_extras.object_utils import world_to_camera_view as wv
e=bpy.data.objects['e_cajal']; y0=e.location.y; LIM=float(os.environ.get('LIM','6.5')); N=int(os.environ.get('N','12')); b=next(b for b in L if b['rol']=='cajal')
bpy.context.view_layer.update(); xs=[];ys=[]
for y in (y0,y0-LIM):
    for dx in (-b['w']/2-1.2,b['w']/2+4.2):
        for z in (0,b['h']+.5): q=wv(sc,o,Vector((e.location.x+dx,y-.8,z))); xs.append(q.x); ys.append(q.y)
sc.render.filepath=os.path.abspath(lote+'_sol.png'); bpy.ops.render.render(write_still=True)
sl=bpy.data.lights['sol']; en=sl.energy; sl.energy=0; sc.render.filepath=os.path.abspath(lote+'_cielo.png'); bpy.ops.render.render(write_still=True); sl.energy=en
x0,x1=int((min(xs))*W),int(max(xs)*W)+1; a0,a1=int((min(ys)-.012)*H),int((max(ys)+.012)*H)+1; a0=max(0,a0)
json.dump(dict(x=x0/W,y=1-a1/H,w=(x1-x0)/W,h=(a1-a0)/H),open(lote+'.json','w'))
rr=sc.render; rr.use_border=rr.use_crop_to_border=True; rr.border_min_x,rr.border_max_x,rr.border_min_y,rr.border_max_y=x0/W,x1/W,a0/H,a1/H
for i in range(1,N+1):
    t=i/N; e.location.y=y0-LIM*t*t*(3-2*t); sc.render.filepath=os.path.abspath(f'{lote}_{i:02d}.png'); bpy.ops.render.render(write_still=True)
