import { W, H, TAU, color } from '../core/utils.js';

export const id = 'rhythm-bounce';
export const name = 'Rhythm Bounce — Parcours musical';
export const description = 'Balles et plateformes synchronisées sur une partition : tempo, accords, trajectoires définies.';
export const category = 'Musique';
export const scriptedMotion = true;

const DEFAULT = {
  id: 'fallback', name: 'Piano néon', bpm: 110, loop: true,
  events: [
    { beat: 0, note: 'E4', voice: 0, duration: 0.75 },
    { beat: 1, note: 'G4', voice: 0, duration: 0.75 },
    { beat: 2, note: 'B4', voice: 0, duration: 0.75 },
    { beat: 3, note: 'D5', voice: 0, duration: 0.75 },
    { beat: 4, note: 'C4', voice: 1, duration: 1 },
    { beat: 4, note: 'E4', voice: 0, duration: 1 },
    { beat: 4, note: 'G4', voice: 2, duration: 1 },
    { beat: 6, note: 'G4', voice: 0, duration: 1 },
    { beat: 7, note: 'E4', voice: 0, duration: 1 },
  ]
};

const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const midi = note => {
  const m = /^([A-G])(#|b)?([0-8])$/.exec(note);
  if (!m) return null;
  const base = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]];
  return (Number(m[3]) + 1)*12 + base + (m[2]==='#'?1:m[2]==='b'?-1:0);
};

export function buildScore(raw) {
  const bpm = clamp(Number(raw?.bpm) || 110, 30, 240);
  const events = (Array.isArray(raw?.events) ? raw.events : [])
    .map((n,index) => ({
      note: String(n.note || '').trim(),
      beat: Number(n.beat), duration: clamp(Number(n.duration) || 0.75,0.12,8),
      voice: Math.floor(Number(n.voice) || 0),
      x: Number(n.x), y: Number(n.y), index
    }))
    .filter(n => midi(n.note) !== null && Number.isFinite(n.beat) && n.beat >= 0 && n.beat <= 2000 && n.voice >= 0 && n.voice < 12)
    .sort((a,b)=>a.beat-b.beat || a.index-b.index);
  const maxBeat = events.reduce((a,e)=>Math.max(a,e.beat+e.duration),0);
  const lengthBeats = Math.max(1, Number(raw?.lengthBeats)||Math.ceil(maxBeat));
  return {name: String(raw?.name||'Partition'),bpm,events,lengthBeats,
    loop:raw?.loop!==false};
}

function platformPosition(event, rank, lane, lanes) {
  // Position fournie dans le JSON : véritable parcours prédéfini.
  if(Number.isFinite(event.x)&&Number.isFinite(event.y)) {
    return {x:clamp(event.x,35,W-35),y:clamp(event.y,135,H-95)};
  }
  const left = 50 + lane*(W-100)/Math.max(1,lanes-1);
  const pitchOffset = ((midi(event.note)-60) % 7)*7;
  const x = clamp(left+pitchOffset-20,35,W-35);
  const y = 220+((rank*86+lane*23)%540);
  return {x,y};
}

export function create(e) {
  const score = buildScore(e.rhythmTrack || DEFAULT);
  e.rhythm = {score, voices:[], eventIndex:0, hitEffects:[], cycle:-1, started:false};
  const groups = new Map();
  score.events.forEach(event => {
    if(!groups.has(event.voice)) groups.set(event.voice,[]);
    groups.get(event.voice).push(event);
  });
  const keys = [...groups.keys()].sort((a,b)=>a-b);
  keys.forEach((key,lane)=>{
    const events=groups.get(key);
    events.forEach((event,i)=>Object.assign(event,platformPosition(event,i,lane,keys.length)));
    // Chaque voix a sa propre balle, même pour les accords simultanés.
    const first=events[0];
    const ball=e.newBall(first.x,first.y-e.settings.ballSize,{r:Math.min(15,e.settings.ballSize),
      vx:0,vy:0,color:color(lane)});
    ball.trail=[];
    e.rhythm.voices.push({key,events,ball,lane});
  });
}

function moveBall(voice, beat, cycle, score) {
  const {ball,events}=voice;
  if(!events.length) return;
  let previous=events[0],next=null;
  // Note virtuelle précédente : la balle démarre sur la première plateforme.
  for(let i=0;i<events.length;i++) {
    if(events[i].beat<=beat+1e-8) previous=events[i];
    else {next=events[i];break;}
  }
  if(!next && score.loop) next={...events[0],beat:score.lengthBeats};
  if(!next) {ball.x=previous.x;ball.y=previous.y-ball.r;return;}
  const span=Math.max(0.001,next.beat-previous.beat);
  const t=clamp((beat-previous.beat)/span,0,1);
  const smooth=t*t*(3-2*t);
  // Arc qui culmine à mi-parcours et atterrit EXACTEMENT sur le beat.
  const leap=66+Math.min(95,span*19);
  ball.x=previous.x+(next.x-previous.x)*smooth;
  ball.y=previous.y+(next.y-previous.y)*smooth-ball.r-Math.sin(Math.PI*t)*leap;
}

export function step(e,dt) {
  const r=e.rhythm;
  if(!r||!r.score.events.length) return;
  const {score}=r;
  const beatTotal=e.elapsed*score.bpm/60;
  const cycle=score.loop?Math.floor(beatTotal/score.lengthBeats):0;
  const beat=score.loop?beatTotal%score.lengthBeats:beatTotal;
  if(cycle!==r.cycle) {r.cycle=cycle;r.eventIndex=0;}
  // Chaque évènement possède un horodatage précis dans la partition.
  // Plusieurs notes au même beat produisent plusieurs sons simultanés.
  while(r.eventIndex<score.events.length && score.events[r.eventIndex].beat<=beat+1e-8) {
    const event=score.events[r.eventIndex++];
    const voice=r.voices.find(v=>v.key===event.voice);
    if(voice){
      r.hitEffects.push({x:event.x,y:event.y,at:e.elapsed,color:voice.ball.color});
      e.impactCount++;
      e.onEvent?.({type:'music-note',note:event.note,duration:event.duration*60/score.bpm,
        beat:event.beat,bpm:score.bpm,voice:event.voice,ball:voice.ball});
    }
  }
  r.hitEffects=r.hitEffects.filter(f=>e.elapsed-f.at<0.4);
  for(const voice of r.voices) {
    const b=voice.ball;
    const oldX=b.x,oldY=b.y;
    moveBall(voice,beat,cycle,score);
    b.px=oldX;b.py=oldY;
    b.vx=0;b.vy=0;
    if(e.settings.trails){
      b.trail.push({x:b.x,y:b.y});
      if(b.trail.length>22)b.trail.shift();
    } else b.trail=[];
  }
}

export function drawBackground(e,c) {
  const r=e.rhythm;if(!r)return;
  c.save();c.textAlign='center';
  c.fillStyle='#afbad6';c.font='15px system-ui';
  c.fillText(`${e.renderLocale === 'en' ? 'TEMPO' : r.score.name} · ${r.score.bpm} BPM`,W/2,108);
  c.restore();
}

export function draw(e,c) {
  const r=e.rhythm;if(!r)return;
  const {score}=r;
  c.save();
  for(const voice of r.voices) {
    const {events,ball}=voice;
    // Tracé du parcours préprogrammé, entièrement visible.
    c.strokeStyle=ball.color+'55';c.lineWidth=2;c.setLineDash([5,9]);
    c.beginPath();
    events.forEach((event,i)=>i?c.lineTo(event.x,event.y):c.moveTo(event.x,event.y));
    c.stroke();c.setLineDash([]);
    for(const event of events){
      const near= Math.abs(e.elapsed*score.bpm/60%score.lengthBeats-event.beat)<0.12;
      c.save();c.shadowColor=ball.color;c.shadowBlur = (near ? 23 : 9) * e.renderScale;
      c.strokeStyle=ball.color;c.lineWidth=near?7:4;
      c.lineCap='round';c.beginPath();
      c.moveTo(event.x-24,event.y+3);c.lineTo(event.x+24,event.y+3);c.stroke();
      c.fillStyle='#e6edff';c.font='12px system-ui';c.textAlign='center';
      c.fillText(e.renderLocale === 'en' && !/^[A-G][#b]?\d$/.test(event.note) ? '' : event.note,event.x,event.y+26);c.restore();
    }
  }
  for(const effect of r.hitEffects){
    const p=(e.elapsed-effect.at)/0.4;
    c.strokeStyle=effect.color;c.globalAlpha=1-p;c.lineWidth=3;
    c.beginPath();c.arc(effect.x,effect.y,10+p*42,0,TAU);c.stroke();
  }
  c.restore();
}

export function drawOverlay(e,c) {
  const r=e.rhythm;if(!r)return;
  const {score}=r;
  const beat=e.elapsed*score.bpm/60;
  const progress=(beat%score.lengthBeats)/score.lengthBeats;
  c.save();
  c.fillStyle='#263252';c.fillRect(47,847,W-94,7);
  c.fillStyle='#70e4ff';c.fillRect(47,847,(W-94)*progress,7);
  c.fillStyle='#aab9d9';c.textAlign='center';c.font='14px system-ui';
  c.fillText(`TEMPO ${score.bpm} BPM · ${r.voices.length} ${e.renderLocale === 'en' ? 'VOICES' : 'VOIX'} · ${score.events.length} NOTES`,W/2,830);
  c.restore();
}
