import json,urllib.request,concurrent.futures as c,os
H={'User-Agent':'texture-fetch'}
def g(u): return urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=60).read()
T=['rough_linen','leather_red_02','leather_white','brown_leather','white_plaster_02','painted_plaster_wall','american_walnut_veneer','oak_veneer_01','book_pattern']
def tex(t):
    f=json.loads(g(f'https://api.polyhaven.com/files/{t}'));o=[t]
    for k,n in (('Diffuse','d'),('nor_gl','n'),('Rough','r'),('Displacement','h')):
        if k in f:
            u=f[k]['2k'].get('jpg') or f[k]['2k']['png']; p=f'tex/{t}_{n}.jpg'; open(p,'wb').write(g(u['url'])); o.append(n)
    return o
def hd(t):
    try:
        f=json.loads(g(f'https://api.polyhaven.com/files/{t}'));open(f'tex/{t}.hdr','wb').write(g(f['hdri']['2k']['hdr']['url']));return t
    except Exception as e: return t,str(e)
with c.ThreadPoolExecutor(8) as x:
    print(list(x.map(tex,T)));print(list(x.map(hd,['lythwood_room','photo_studio_loft_hall','comfy_cafe'])))
