import {W,H,TAU,drawRing,reflect} from '../core/utils.js';
export const id='magnet',name='Bol magnétique',description='Une attraction centrale dévie les trajectoires.',category='Expérimental';
export function create(e){e.populate(i=>e.newBall(W/2+e.rand(-125,125),H/2+e.rand(-125,125),{vx:e.rand(-210,210),vy:e.rand(-210,210)}))}
export function preStep(e,dt){for(const b of e.balls){let dx=W/2-b.x,dy=H/2-b.y,d=Math.max(60,Math.hypot(dx,dy));b.vx+=dx/d*170*dt;b.vy+=dy/d*170*dt}}
export function step(e){for(const b of e.balls){let dx=b.x-W/2,dy=b.y-H/2,d=Math.hypot(dx,dy)||1;if(d+b.r>=225){let nx=-dx/d,ny=-dy/d;b.x=W/2+dx/d*(225-b.r-1);b.y=H/2+dy/d*(225-b.r-1);reflect(b,nx,ny,e.settings.elasticity);e.bump(b)}}}
export function draw(e,c){drawRing(c,W/2,H/2,225,'#9e93ff',7);drawRing(c,W/2,H/2,30,'#fd80c6',4);c.fillStyle='#fff';c.font='bold 21px system-ui';c.textAlign='center';c.fillText('+',W/2+1,H/2+7)}
