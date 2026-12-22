# Piezas comunes de las escenas: texturas, materiales y mallas (cm). Lo usan abierto.py y capas.py.
import bpy,os,math
T=os.path.abspath('tex')+'/'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; col=sc.collection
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

def malla(n,vs,fs,mat,suave=True):
    me=bpy.data.meshes.new(n); me.from_pydata(vs,[],fs); me.materials.append(mat); o=bpy.data.objects.new(n,me); col.objects.link(o)
    if suave: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def caja(n,a,b,mat,bis=.05):
    vs=[(x,y,z) for x in (a[0],b[0]) for y in (a[1],b[1]) for z in (a[2],b[2])]; o=malla(n,vs,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],mat,False)
    if bis: m=o.modifiers.new('b','BEVEL'); m.width=bis; m.segments=4
    return o
from mathutils import Vector,noise
def paso(x): x=max(0,min(1,x)); return x*x*(3-2*x)
def uvs(o,n,fn):
    me=o.data; uv=me.uv_layers.get(n) or me.uv_layers.new(name=n)
    uv.data.foreach_set('uv',[c for l in me.loops for c in fn(me.vertices[l.vertex_index].co)])
def rejilla(n,nx,ny,f,mat):
    vs=[f(i/nx,j/ny) for j in range(ny+1) for i in range(nx+1)]; K=nx+1
    return malla(n,vs,[(j*K+i,j*K+i+1,(j+1)*K+i+1,(j+1)*K+i) for j in range(ny) for i in range(nx)],mat)
# --- papel, tela y lino -------------------------------------------------
def mat_papel(n,impreso=None,color=(.90,.885,.825,1)):
    m=M(n); f=m.ruido(26,6,None); g=m.ruido(1.1,3,None)
    c=m.mix(m.rng(f,.3,.7),[color[0]*.965,color[1]*.96,color[2]*.94,1],color); c=m.mix(m.mat('MULTIPLY',m.rng(g,.35,.7),.35),c,[color[0]*.95,color[1]*.93,color[2]*.88,1])
    if impreso: c=m.mix(1,c,m.tex(impreso,'pag',1.0,False,'EXTEND'),'MULTIPLY')
    m.c=c; m.l(c,m.b.inputs['Base Color']); m.b.inputs['Roughness'].default_value=.82; m.b.inputs['Specular IOR Level'].default_value=.3
    b=m.n('ShaderNodeBump'); b.inputs['Strength'].default_value=.10; b.inputs['Distance'].default_value=.01; m.l(f,b.inputs['Height']); m.l(b.outputs[0],m.b.inputs['Normal'])
    return m
def mat_cantos():
    m=M('cantos'); g=m.n('ShaderNodeTexCoord'); mp=m.n('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(.10,.10,42); m.l(g.outputs['Object'],mp.inputs[0])
    t=m.n('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=1; t.inputs['Detail'].default_value=5; m.l(mp.outputs[0],t.inputs['Vector']); f=m.rng(t.outputs[0],.34,.62)
    m.l(m.mix(f,[.50,.43,.32,1],[.83,.79,.69,1]),m.b.inputs['Base Color']); m.b.inputs['Roughness'].default_value=.9
    b=m.n('ShaderNodeBump'); b.inputs['Strength'].default_value=.8; b.inputs['Distance'].default_value=.03; m.l(f,b.inputs['Height']); m.l(b.outputs[0],m.b.inputs['Normal']); return m.m
def mat_tejido(n,color,esc,lo,hi,fn,sheen=.15):
    m=M(n); d=m.tex('rough_linen_d.jpg','cm',esc); bw=m.n('ShaderNodeRGBToBW'); m.l(d,bw.inputs[0]); v=m.rng(bw.outputs[0],.25,.62,lo,hi); v=m.mat('MULTIPLY',v,m.rng(m.ruido(.12,4),.3,.7,.95,1.0))
    hv=m.n('ShaderNodeHueSaturation'); hv.inputs['Color'].default_value=color; m.l(v,hv.inputs['Value']); m.l(hv.outputs[0],m.b.inputs['Base Color'])
    m.b.inputs['Roughness'].default_value=.88; m.b.inputs['Sheen Weight'].default_value=sheen; m.l(m.nor(m.tex('rough_linen_n.jpg','cm',esc,True),fn),m.b.inputs['Normal']); return m.m
def mesa():
    # roble claro en tablas anchas, con su junta y su bisel
    m=M('mesa'); d=m.tex('oak_veneer_01_d.jpg','cm',1); hv=m.n('ShaderNodeHueSaturation'); m.l(d,hv.inputs['Color']); hv.inputs['Saturation'].default_value=.62; hv.inputs['Value'].default_value=1.12
    c=m.mix(.22,hv.outputs[0],[.66,.65,.58,1]); oi=m.n('ShaderNodeObjectInfo'); h2=m.n('ShaderNodeHueSaturation'); m.l(c,h2.inputs['Color']); m.l(m.rng(oi.outputs['Random'],0,1,.92,1.05),h2.inputs['Value']); m.l(h2.outputs[0],m.b.inputs['Base Color'])
    rb=m.n('ShaderNodeRGBToBW'); m.l(m.tex('oak_veneer_01_r.jpg','cm',1,True),rb.inputs[0]); m.l(m.rng(rb.outputs[0],.2,.8,.38,.62),m.b.inputs['Roughness']); m.l(m.nor(m.tex('oak_veneer_01_n.jpg','cm',1,True),1.1),m.b.inputs['Normal'])
    for k in range(-6,7):
        o=caja(f'tabla{k}',(-160,k*17.5+4+.03,-2.5),(160,(k+1)*17.5+4-.03,0),m.m,.07); uvs(o,'cm',lambda p,k=k:((p.y+k*31)/62,(p.x+k*47)/62))
# --- libro abierto ------------------------------------------------------
PW,PH,TAPA,GI,GD=15.0,23.5,.32,.95,1.75     # página, grosor de tapa y de cada bloque
ZI,ZD=TAPA+GI+.03,TAPA+GD+.03                # plano (horizontal) de cada página de arriba
def perfil(x,g): return g-(g-.28)*math.exp(-(max(0,x)/1.05)**1.25)
def libro_abierto(impresa=None,izquierda=None):
    P={}; cant=mat_cantos()
    for lado,g,imp in ((1,GD,impresa),(-1,GI,izquierda)):
        # bloque de hojas: la cara de arriba y los cantos, que se abren un poco hacia abajo
        zz=lambda x,g=g: TAPA+perfil(x,g)-.05; NX,NZ=60,14; vs=[];fs=[]
        def cara(pts):
            b=len(vs); vs.extend(pts); return b
        def tira(sup,inf,n):  # sup, inf: funciones t→(x,y,z)
            b=len(vs); 
            for k in range(NZ+1):
                q=k/NZ
                for i in range(n+1):
                    s,t=sup(i/n),inf(i/n); j=noise.noise(Vector((i*.22+lado*9,k*2.3,n)))*.045*(1 if 0<k<NZ else 0); vs.append((lado*(s[0]+(t[0]-s[0])*q+j*(n==80)),s[1]+(t[1]-s[1])*q+j*(n!=80),s[2]+(t[2]-s[2])*q))
            for k in range(NZ):
                for i in range(n): a=b+k*(n+1)+i; fs.append((a,a+1,a+n+2,a+n+1))
        hh=PH/2-.04; ab=.10+.16*g
        tira(lambda t:(PW-.05,-hh+2*hh*t,zz(PW)),lambda t:(PW-.05+ab,-hh+2*hh*t,TAPA),80)
        tira(lambda t:(PW*t,-hh,zz(PW*t)),lambda t:((PW+ab)*t,-hh-.05,TAPA),60); tira(lambda t:(PW*t,hh,zz(PW*t)),lambda t:((PW+ab)*t,hh+.05,TAPA),60)
        malla(f'bloque{lado}',vs,fs,cant)
        # hojas sueltas arriba: las de debajo asoman; la de arriba levanta apenas la esquina
        for k in range(4):
            alto=TAPA+perfil(0,g)*0; dx,dy=(0,0) if k==3 else (.09*(k-1)+.03,.05*(k%2)-.03)
            def f(u,v,k=k):
                x=PW*u; y=(v-.5)*PH; z=TAPA+perfil(x,g)-.03+.02*k
                e=max(0,(x-11.6)/3.4+(-y-7.4)/4.4-1.0); z+=(.42 if lado>0 else .20)*e*e*(.55+.15*k)+ .05*(3-k)*paso((x-14.2)/.8)*0
                z+=noise.noise(Vector((x*.12,y*.1,k+lado*5)))*.022
                return (lado*(x+dx),y+dy,z)
            m=mat_papel(f'papel{lado}{k}',imp if k==3 else None); o=rejilla(f'hoja{lado}{k}',90,120,f,m.m); uvs(o,'pag',lambda p:((p.x if lado>0 else p.x+PW)/PW,(p.y+PH/2)/PH)); uvs(o,'cm',lambda p:(p.x,p.y)); P[lado]=(o,m)
    t=mat_tejido('tapa',lin('#1c6b3d'),1/7,.6,1.3,2.2,.2)
    for lado in (1,-1):
        a,b=sorted((lado*.75,lado*(PW+.62))); o=caja(f'tapa{lado}',(a,-PH/2-.5,0),(b,PH/2+.5,TAPA-.02),t,.09); uvs(o,'cm',lambda p:(p.x+p.z,p.y+p.z))
    o=caja('lomo',(-.9,-PH/2-.5,.0),(.9,PH/2+.5,.12),t,.05); uvs(o,'cm',lambda p:(p.x,p.y))
    # cinta de registro: baja junto al canal y cae sobre el mantel
    m=M('cinta'); m.b.inputs['Base Color'].default_value=lin('#128a45'); m.b.inputs['Roughness'].default_value=.36; m.b.inputs['Sheen Weight'].default_value=.4
    g=m.n('ShaderNodeTexCoord'); w=m.n('ShaderNodeTexWave'); w.inputs['Scale'].default_value=14; m.l(g.outputs['UV'],w.inputs[0]); b=m.n('ShaderNodeBump'); b.inputs['Strength'].default_value=.12; b.inputs['Distance'].default_value=.01; m.l(w.outputs[1],b.inputs['Height']); m.l(b.outputs[0],m.b.inputs['Normal'])
    pts=[]; y=PH/2
    while y>-PH/2+.05: pts.append((-.62-.5*paso((PH/2-y)/PH),y,TAPA+perfil(.62+.5*paso((PH/2-y)/PH),GI)+.06)); y-=.4
    x0,_,z0=pts[-1]
    for k in range(1,26):
        q=k/25; pts.append((x0+.9*math.sin(q*2.6)*q,-PH/2-.1-4.4*q,max(.07,z0*(1-paso(q*2.6))+.35*math.sin(min(1,q*1.4)*math.pi)*q+.05)))
    def c(u,v): p=pts[min(len(pts)-1,int(v*(len(pts)-1)+.5))]; return (p[0]+(u-.5)*.62,p[1]+(u-.5)*.5*(v>.9)*(1 if v>.985 else 0),p[2]+.02*math.sin(u*math.pi))
    o=rejilla('cinta',6,len(pts)-1,c,m.m); so=o.modifiers.new('s','SOLIDIFY'); so.thickness=.03; uvs(o,'uv',lambda p:(p.x,p.y))
    return P
# --- luz: sala en penumbra + sol por una ventana con travesaños ------------
def luz(dirc=(.62,-.50,-.60),cielo=.55,sol=4.6,centro=(0,0,0),barras=True):
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; e=nt.nodes.new('ShaderNodeTexEnvironment'); e.image=bpy.data.images.load(T+'lythwood_room.hdr'); mp=nt.nodes.new('ShaderNodeMapping'); tc=nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(tc.outputs['Generated'],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); mp.inputs['Rotation'].default_value=(0,0,math.radians(200)); bg=next(n for n in nt.nodes if n.type=='BACKGROUND'); hs=nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=.3; nt.links.new(e.outputs[0],hs.inputs['Color']); nt.links.new(hs.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=cielo
    s=bpy.data.lights.new('sol','SUN'); s.energy=sol; s.angle=math.radians(.75); s.color=(1,.90,.77); o=bpy.data.objects.new('sol',s); col.objects.link(o); d=Vector(dirc).normalized(); q=d.to_track_quat('-Z','Y'); o.rotation_euler=q.to_euler()
    if barras:
        neg=M('negro'); base=Vector(centro)-d*170
        def barra(cx,cy,sx,sy):
            o=caja('v',(-sx,-sy,-.5),(sx,sy,.5),neg.m,0); o.rotation_mode='QUATERNION'; o.rotation_quaternion=q; o.location=base+q@Vector((cx,cy,0)); o.visible_camera=o.visible_diffuse=o.visible_glossy=False
        return s,barra
    return s,None
def camara(pos,mira,lente,giro=0):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); col.objects.link(o); sc.camera=o; c.sensor_width=36; c.sensor_fit='HORIZONTAL'; c.lens=lente; c.clip_end=2000; o.location=pos
    from mathutils import Matrix
    o.rotation_euler=((Vector(mira)-Vector(pos)).to_track_quat('-Z','Y').to_matrix()@Matrix.Rotation(math.radians(giro),3,'Z')).to_euler(); bpy.context.view_layer.update(); return o
def ajustes(W,H,S,expo):
    sc.render.engine='CYCLES'; cy=sc.cycles; cy.samples=S; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.02; cy.use_denoising=True; cy.denoiser='OPENIMAGEDENOISE'; cy.max_bounces=7; cy.sample_clamp_indirect=6; cy.device='CPU'
    sc.render.resolution_x,sc.render.resolution_y=W,H; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - High Contrast'; sc.view_settings.exposure=expo; sc.render.image_settings.file_format='PNG'; sc.render.use_persistent_data=True
def render(f): sc.render.filepath=os.path.abspath(f); bpy.ops.render.render(write_still=True)
def plano_css(cam,p0,ex,ey,w,h):
    """Transformación CSS que coloca un elemento de w×h cm sobre un plano de la escena, con la
    cámara del render: perspective = 100cqw·lente/36 y el origen en el centro de la foto."""
    R=cam.matrix_world.to_3x3().inverted(); a=R@(Vector(p0)-cam.location); f=100*cam.data.lens/36; s=f/-a.z
    X,Y=R@Vector(ex).normalized(),R@Vector(ey).normalized(); N=X.cross(Y); Z=lambda v:(v.x,-v.y,v.z)
    # en CSS el eje y baja: el tercer eje es x×y en ese sistema
    x,y=Vector(Z(X)),Vector(Z(Y)); z=x.cross(y); m=','.join(f'{c:.6f}' for v in (x,y,z) for c in (*v,0))
    return dict(persp=round(f,3),cm=round(s,5),w=round(w*s,4),h=round(h*s,4),transform=f'translate3d({a.x*s:.4f}cqw,{-a.y*s:.4f}cqw,{f+a.z*s:.4f}cqw) matrix3d({m},0,0,0,1)')
def papelito(n,w,h,mat,seed=0,curva=.35):
    """Hoja suelta de w×h con el origen en su centro; las esquinas levantan un poco."""
    def f(u,v):
        x,y=(u-.5)*w,(v-.5)*h; a,b=abs(u-.5)*2,abs(v-.5)*2
        return (x,y,curva*(max(0,u*.7+(1-v)*.7-.95)**2*1.6+max(0,(1-u)*.7+v*.7-1.05)**2)+noise.noise(Vector((x*.12+seed,y*.12,seed)))*.05+.03)
    o=rejilla(n,50,40,f,mat); so=o.modifiers.new('s','SOLIDIFY'); so.thickness=.022; so.offset=-1; uvs(o,'pag',lambda p:(p.x/w+.5,p.y/h+.5)); return o
def en_foto(cam,p):
    from bpy_extras.object_utils import world_to_camera_view as wv
    q=wv(sc,cam,Vector(p)); return q.x,1-q.y
