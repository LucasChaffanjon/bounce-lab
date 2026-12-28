import { W, H, TAU, color } from '../core/utils.js';
import { buildScore } from './rhythm-bounce.js';

export const id = 'wall-melody';
export const name = 'Wall Melody — Rebonds musicaux';
export const description = 'Les balles frappent les parois et les obstacles exactement sur les temps de la partition.';
export const category = 'Musique';
export const scriptedMotion = true;

const AREA = { left: 46, right: W - 46, top: 150, bottom: H - 170 };
const COLORS = ['#68eaff', '#ff91cb', '#b9a0ff', '#ffcc72', '#a5fbb0', '#fa9a7d'];
const DEFAULT = {name:'Murs en harmonie',bpm:110,loop:true,lengthBeats:8,events:[
  {beat:0,note:'C4',voice:0,duration:.5},{beat:1,note:'E4',voice:0,duration:.5},
  {beat:2,note:'G4',voice:0,duration:.5},{beat:3,note:'B4',voice:0,duration:.5},
  {beat:4,note:'G4',voice:0,duration:.5},{beat:5,note:'E4',voice:0,duration:.5},
  {beat:0,note:'C3',voice:1,duration:1},{beat:2,note:'G3',voice:1,duration:1},
  {beat:4,note:'A3',voice:1,duration:1},{beat:6,note:'G3',voice:1,duration:1},
  {beat:0,note:'E5',voice:2,duration:1},{beat:4,note:'D5',voice:2,duration:1},
]};
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const midi = note => {
  const m = /^([A-G])(#|b)?([0-8])$/.exec(note);
  if(!m)return 60;
  return 12*(Number(m[3])+1) + {C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]] + (m[2]==='#'?1:m[2]==='b'?-1:0);
};
function wallFor(index, voice) {
  return ['left','right','top','bottom'][(index+voice*2)%4];
}
function targetFor(event,index,voice,r) {
  // Paramètres optionnels : wall = left/right/top/bottom/obstacle,
  // et x/y pour placer manuellement le point d'impact.
  const wall = ['left','right','top','bottom','obstacle'].includes(event.wall)
    ? event.wall : wallFor(index,voice);
  const p = (midi(event.note)*19+voice*37+index*13)%101/100;
  const pad = r+8;
  const lerp=(a,b,t)=>a+(b-a)*t;
  let x,y;
  if(wall==='left'||wall==='right') {
    x=wall==='left'?AREA.left+r:AREA.right-r;
    y=lerp(AREA.top+pad,AREA.bottom-pad,.14+.72*p);
  } else if(wall==='top'||wall==='bottom') {
    x=lerp(AREA.left+pad,AREA.right-pad,.14+.72*p);
    y=wall==='top'?AREA.top+r:AREA.bottom-r;
  } else {
    x=lerp(AREA.left+70,AREA.right-70,.12+.76*p);
    y=AREA.top+130+(index%3)*130;
  }
  if(Number.isFinite(event.x))x=clamp(event.x,AREA.left+r,AREA.right-r);
  if(Number.isFinite(event.y))y=clamp(event.y,AREA.top+r,AREA.bottom-r);
  // A manual coordinate is snapped to the specified wall, except obstacles.
  if(wall==='left')x=AREA.left+r;
  if(wall==='right')x=AREA.right-r;
  if(wall==='top')y=AREA.top+r;
  if(wall==='bottom')y=AREA.bottom-r;
  return {...event,wall,x,y};
}
function position(voice, beat, length, loop) {
  const events=voice.events;
  if(!events.length)return {x:W/2,y:H/2};
  // For the first event, begin on its target. Each later event is hit exactly
  // on its beat, with constant velocity between successive impact points.
  let a=events[0],b=null;
  for(let i=0;i<events.length;i++) {
    if(events[i].beat<=beat+1e-9) a=events[i];
    else {b=events[i];break;}
  }
  if(!b&&loop)b={...events[0],beat:events[0].beat+length};
  if(!b)return {x:a.x,y:a.y};
  const t=clamp((beat-a.beat)/Math.max(1e-6,b.beat-a.beat),0,1);
  return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
}
export function create(e) {
  const score=buildScore(e.rhythmTrack||DEFAULT);
  const original=Array.isArray(e.rhythmTrack?.events)?e.rhythmTrack.events:DEFAULT.events;
  // buildScore retains a source index, allowing optional wall and x/y to pass through.
  const byVoice=new Map();
  for(const ev of score.events) {
    if(!byVoice.has(ev.voice))byVoice.set(ev.voice,[]);
    byVoice.get(ev.voice).push(ev);
  }
  const voices=[...byVoice.entries()].sort((a,b)=>a[0]-b[0]).map(([key,events],lane)=>{
    const r=Math.min(12,e.settings.ballSize);
    const mapped=events.map((ev,i)=>targetFor({...ev,wall:original[ev.index]?.wall},i,lane,r));
    const first=mapped[0];
    const ball=e.newBall(first.x,first.y,{r,vx:0,vy:0,color:COLORS[lane%COLORS.length]||color(lane)});
    ball.trail=[];
    return {key,lane,ball,events:mapped};
  });
  const ordered=voices.flatMap(v=>v.events.map(event=>({event,voice:v}))).sort((a,b)=>a.event.beat-b.event.beat);
  e.wallMusic={score,voices,ordered,previousBeat:-1e-4,flashes:[],played:0};
}
export function step(e) {
  const m=e.wallMusic;
  if(!m)return;
  const {score}=m;
  const now=e.elapsed*score.bpm/60;
  const cycle=score.loop?Math.floor(now/score.lengthBeats):0;
  const beat=score.loop?now%score.lengthBeats:now;
  const prev=m.previousBeat;
  // Process every event in the half-open timeline interval, even if frames skip beats.
  for(const {event,voice} of m.ordered) {
    const firstCycle=score.loop?Math.max(0,Math.floor((prev-event.beat)/score.lengthBeats)):0;
    const lastCycle=score.loop?cycle:0;
    for(let k=firstCycle;k<=lastCycle;k++) {
      const absolute=event.beat+k*score.lengthBeats;
      if(absolute<=prev+1e-8||absolute>now+1e-8)continue;
      m.played++;e.impactCount++;
      const hitTime=absolute*60/score.bpm;
      m.flashes.push({x:event.x,y:event.y,at:hitTime,color:voice.ball.color,wall:event.wall,note:event.note});
      e.onEvent?.({type:'music-note',note:event.note,duration:event.duration*60/score.bpm,
        beat:event.beat,bpm:score.bpm,voice:event.voice,ball:voice.ball});
    }
  }
  m.previousBeat=now;
  m.flashes=m.flashes.filter(f=>e.elapsed-f.at<.45);
  for(const v of m.voices){
    const b=v.ball;
    const p=position(v,beat,score.lengthBeats,score.loop);
    b.px=b.x;b.py=b.y;b.x=p.x;b.y=p.y;
    if(e.settings.trails){b.trail.push({x:b.x,y:b.y});if(b.trail.length>32)b.trail.shift();}
    else b.trail=[];
  }
}
export function drawBackground(e,c) {
  const m=e.wallMusic;
  if(!m)return;
  c.save();c.font='14px system-ui';c.fillStyle='#a7c0e8';c.textAlign='center';
  c.fillText(`${e.renderLocale === 'en' ? 'TEMPO' : m.score.name} · ${m.score.bpm} BPM`,W/2,108);
  c.restore();
}
export function draw(e,c) {
  const m=e.wallMusic;if(!m)return;
  c.save();
  c.strokeStyle='#69dfff';c.lineWidth=7;c.shadowColor='#40bff2';c.shadowBlur = 14 * e.renderScale;
  c.strokeRect(AREA.left,AREA.top,AREA.right-AREA.left,AREA.bottom-AREA.top);
  c.shadowBlur=0;
  for(const v of m.voices){
    c.save();c.strokeStyle=v.ball.color+'55';c.lineWidth=1.5;c.setLineDash([3,8]);
    c.beginPath();v.events.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.stroke();c.setLineDash([]);
    for(const p of v.events){
      if(p.wall==='obstacle'){
        c.fillStyle='#162a43';c.strokeStyle=v.ball.color;c.lineWidth=3;
        c.beginPath();c.arc(p.x+v.ball.r+19,p.y,19,0,TAU);c.fill();c.stroke();
      }else{
        c.fillStyle=v.ball.color;c.globalAlpha=.22;
        c.beginPath();c.arc(p.x,p.y,15,0,TAU);c.fill();c.globalAlpha=1;
      }
    }
    c.restore();
  }
  for(const f of m.flashes){
    const age=clamp((e.elapsed-f.at)/.45,0,1);
    c.globalAlpha=1-age;c.strokeStyle=f.color;c.lineWidth=3;
    c.beginPath();c.arc(f.x,f.y,13+age*48,0,TAU);c.stroke();
    c.font='bold 14px system-ui';c.textAlign='center';c.fillStyle='#fff';c.fillText(e.renderLocale === 'en' && !/^[A-G][#b]?\d$/.test(f.note) ? '' : f.note,f.x,f.y-24);
  }
  c.restore();
}
export function drawOverlay(e,c) {
  const m=e.wallMusic;if(!m)return;
  const total=m.score.lengthBeats;
  const progress=(e.elapsed*m.score.bpm/60%total)/total;
  c.save();c.fillStyle='#24334e';c.fillRect(48,845,W-96,7);
  c.fillStyle='#6ee8ff';c.fillRect(48,845,(W-96)*progress,7);
  c.textAlign='center';c.fillStyle='#a7c0e8';c.font='14px system-ui';
  c.fillText(`${m.voices.length} ${e.renderLocale === 'en' ? 'BALLS' : 'BALLES'} · ${m.played} NOTES · ${m.score.bpm} BPM`,W/2,827);
  c.restore();
}
