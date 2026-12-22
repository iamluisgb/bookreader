const L=require('./navegador.js'),fs=require('fs');
// título, autor, ancho cm, alto cm, estilo
const B=['libros.json','libros_en.json'].flatMap(f=>JSON.parse(fs.readFileSync(f)));
const css=`@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=IM+Fell+English+SC&family=IM+Fell+DW+Pica&family=Playfair+Display:wght@700&family=Libre+Caslon+Text:wght@400;700&family=Cinzel:wght@600&family=Oswald:wght@500;600&family=Inter:wght@700&family=EB+Garamond:wght@600&display=swap');
*{box-sizing:border-box;margin:0}body{background:#000;color:#fff;overflow:hidden}
.s{position:relative;width:100vw;height:100vh}.f{position:absolute;left:0;right:0;background:#fff}
.v{position:absolute;left:0;right:0;display:flex;align-items:center;justify-content:center}.v span{writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap}
.h{position:absolute;left:6%;right:6%;text-align:center}`;
(async()=>{const b=await L.abre();const K=100;
for(const x of B){const W=Math.round(x.w*K),H=Math.round(x.h*K);const p=await b.newPage({viewport:{width:W,height:H}});
await p.setContent(`<style>${css}</style><div class=s>${x.html}</div>`);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
await p.evaluate(()=>{for(const e of document.querySelectorAll('[data-fit]')){let s=parseFloat(getComputedStyle(e).fontSize);const m=e.dataset.fit.split(',').map(Number);while((e.scrollHeight>m[1]||e.scrollWidth>m[0])&&s>8){s-=1;e.style.fontSize=s+'px'}}});
await p.screenshot({path:`tex/lomo_${x.id}.png`});await p.close()}
await b.close()})()
