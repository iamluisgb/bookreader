// Libro de la cabecera: PNG → WebP y la cámara del render, escrita en portada.css entre «camara:ini» y «camara:fin».
// uso: node libro-a-web.js <carpeta con b_d_*.png y b_m_*.png> <prefijo escritorio> <prefijo móvil>
const L=require('./navegador.js'),fs=require('fs');const [,,dir,pd,pm]=process.argv,R=__dirname+'/../../assets/landing/portada/',N=6;
(async()=>{fs.mkdirSync(R+'libro',{recursive:true});const b=await L.abre(),g=await b.newPage();let peso=0;
const v=async(src,out,q,esc=1)=>{const w=await g.evaluate(async([p,q,e])=>{const i=new Image();i.src='data:image/png;base64,'+p;await i.decode();const c=document.createElement('canvas');c.width=i.width*e;c.height=i.height*e;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/webp',q).split(',')[1]},[fs.readFileSync(`${dir}/${src}`).toString('base64'),q,esc]);const d=Buffer.from(w,'base64');fs.writeFileSync(R+'libro/'+out,d);peso+=d.length;console.log(out,d.length)};
const css=(p)=>{const j=JSON.parse(fs.readFileSync(`${dir}/${p}.json`)),pl=(s,o)=>`${s} { --cm: ${o.cm}cqw; width: ${o.w}cqw; height: ${o.h}cqw; transform: ${o.transform}; }`;const c=j.caja.map(x=>(x*100).toFixed(3)+'%');
return `.foto { aspect-ratio: ${(1/j.alto).toFixed(5)}; --ori: ${j.ori}cqw; } .lente { perspective: ${j.der.persp}cqw; perspective-origin: 50% ${(j.ori/j.alto).toFixed(3)}%; }\n${pl('.pagina.der',j.der)}\n${pl('.pagina.izq',j.izq)}\n${pl('.papelito',j.nota)}\n.caida { left: ${c[0]}; top: ${c[1]}; width: ${c[2]}; height: ${c[3]}; }`};
for(const [p,n] of [[pd,'ancha'],[pm,'movil']]){await v(p+'_sol.png',n+'-sol.webp',.90);await v(p+'_cielo.png',n+'-cielo.webp',.70,.5);for(let i=1;i<=N;i++)await v(`${p}_0${i}.png`,`${n}-0${i}.webp`,.88);console.log(n,peso);peso=0}
const f=R+'portada.css',jd=JSON.parse(fs.readFileSync(`${dir}/${pd}.json`));
fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/(\/\* camara:ini \*\/)[^]*(\/\* camara:fin \*\/)/,(_,a,z)=>`${a}\n${css(pd)}\n@media (max-width: 1080px) {\n${css(pm)}\n}\n${z}`));
fs.writeFileSync(R+'libro/huecos.json',JSON.stringify(jd.huecos.map(h=>h.map(p=>p.map(x=>+x.toFixed(1))))));
await b.close()})()
