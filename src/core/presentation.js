import { winnerText } from "./outcome.js";
import { swarmId } from "./swarm-settings.js";
export function backdrop(e,c) {
  const { background,highlight,accent }=e.presentation.style;
  const gradient=c.createRadialGradient(270,430,10,270,430,565);
  gradient.addColorStop(0,highlight);
  gradient.addColorStop(1,background);
  c.save();
  c.fillStyle=gradient;
  c.fillRect(0,0,540,960);
  if (e.presentation.conclusion.kind==="infection") {
    c.strokeStyle=accent;
    c.translate(270,480);
    for (let i=0;i<60;i++) {
      c.rotate(Math.PI/30);
      c.globalAlpha=i%5 ? 0.18 : 0.55;
      c.beginPath(); c.moveTo(238,0); c.lineTo(i%5 ? 241 : 246,0); c.stroke();
    }
  }
  c.restore();
}

export function presentationHud(e,c) {
  const p=e.presentation, { accent,font,background }=p.style;
  const infection=p.conclusion.kind==="infection";
  const tick=Math.round(e.elapsed*120), end=e.videoOutcome;
  const text=(str,y,size,color="#f7faff",face=font)=>{
    c.font="bold "+size+"px "+face;
    c.fillStyle=color;
    c.fillText(str,254,y,398);
  };
  c.save();
  c.textAlign="center";
  c.textBaseline="middle";
  if (infection) {
    const counts=e.infectionPalette.map((_,i)=>e.balls.filter(b=>b.colorId===i).length);
    const left=counts.filter(Boolean).length;
    text(p.title+"   /   "+e.elapsed.toFixed(1)+"s",91,15,accent,"Arial");
    text(p.hook,132,36);
    let x=74;
    for (const [i,n] of counts.entries()) {
      if (!n) continue;
      const width=360*n/e.balls.length;
      c.fillStyle=e.infectionPalette[i];
      c.beginPath(); c.roundRect(x,167,width-3,8,4); c.fill();
      x+=width;
    }
    const share=Math.round(100*Math.max(...counts)/e.balls.length);
    text(left===1 ? "100% INFECTED" : left+" COLORS LEFT   /   TOP SHARE "+share+"%",201,17,accent,"Arial");
    if (!end) {
      const a=p.annotations.find(a=>tick>=a.tick && tick<a.tick+a.durationTicks);
      if (!e.effect && a && (a.type!=="danger" || counts[a.color]===1)) {
        const age=(tick-a.tick)/120;
        c.globalAlpha=Math.min(1,age*8,(1.6-age)*5);
        text(a.text,769,27+2*Math.sin(age*5),accent);
      }
    }
  } else if (e.mode.id === swarmId) {
    text(p.title,84,25);
    text(e.elapsed.toFixed(1)+"s",116,16,accent,"Arial");
  } else {
    text(p.title,84,25);
    const remaining=e.blocks?.filter(b=>b.hp>0).length;
    text((remaining==null ? e.balls.filter(b=>b.alive).length+" BALLS" : remaining+" BLOCKS LEFT")+
      "   /   "+e.elapsed.toFixed(1)+"s",116,16,accent,"Arial");
  }
  if (end) {
    const age=(tick-end.tick)/120;
    const y=764;
    c.fillStyle=background;
    c.beginPath(); c.roundRect(45,y-32,418,64,22); c.fill();
    c.strokeStyle=end.color ?? accent; c.lineWidth=3; c.stroke();
    for (let i=0;i<18;i++) {
      const phase=(age*0.8+i/18)%1;
      c.globalAlpha=1-phase;
      c.fillStyle=accent;
      c.fillRect(54+i*23,y-38-33*phase,3,5);
    }
    c.globalAlpha=1;
    text(winnerText(end),y,32+3*Math.sin(age*7)*Math.exp(-age*2));
  }
  c.restore();
}
