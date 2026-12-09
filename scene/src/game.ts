export type Point={x:number;y:number}
export type Planet=Point&{id:number;r:number;color:number}
export type Rock=Point&{id:number;r:number}
export const WIDTH=480,HEIGHT=760
// Earliest intersection along a swept segment, preventing tunnelling at low FPS.
export function hit(a:Point,b:Point,c:Point,r:number):number|null{
 const dx=b.x-a.x,dy=b.y-a.y,fx=a.x-c.x,fy=a.y-c.y,A=dx*dx+dy*dy,C=fx*fx+fy*fy-r*r
 if(C<=0)return 0;if(A===0)return null
 const B=2*(fx*dx+fy*dy),D=B*B-4*A*C;if(D<0)return null
 const t=(-B-Math.sqrt(D))/(2*A);return t>=0&&t<=1?t:null
}
export class Game{
 planets:Planet[]=[];rocks:Rock[]=[];pos:Point={x:0,y:0};velocity:Point={x:0,y:0}
 phase:'ready'|'orbit'|'flight'|'dead'='ready';planet=0;angle=0;direction=1;heading=0;camera=0;score=0;best=0;age=0;flightAge=0;deathAge=0;reason='';seed=1;visited=new Set<number>();trail:Point[]=[]
 constructor(){this.reset()}
 random(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296}
 reset(seed=1){this.seed=seed;this.planets=[{id:0,x:165,y:620,r:42,color:0}];this.rocks=[];this.planet=0;this.angle=-.7;this.direction=1;this.camera=0;this.score=0;this.age=0;this.deathAge=0;this.flightAge=0;this.visited=new Set([0]);this.trail=[];this.phase='ready';this.reason='';this.extend();this.orbitPosition()}
 start(){if(this.phase==='ready')this.phase='orbit'}
 extend(){while(this.planets[this.planets.length-1].y>this.camera-1000){const p=this.planets[this.planets.length-1],id=p.id+1,r=32+this.random()*15,x=p.x<240?300+this.random()*70:100+this.random()*70,y=p.y-230-this.random()*45;this.planets.push({id,x,y,r,color:id%4});this.rocks.push({id,x:id%2?65+this.random()*40:375+this.random()*35,y:(y+p.y)/2,r:17+this.random()*8})}}
 orbitPosition(){const p=this.planets.find(p=>p.id===this.planet)!;const R=p.r+25;this.pos={x:p.x+Math.cos(this.angle)*R,y:p.y+Math.sin(this.angle)*R};this.heading=this.angle+this.direction*Math.PI/2}
 launch(){if(this.phase!=='orbit')return;this.phase='flight';this.flightAge=0;const speed=285;this.velocity={x:Math.cos(this.heading)*speed,y:Math.sin(this.heading)*speed}}
 die(reason:string){this.phase='dead';this.reason=reason;this.deathAge=0;this.best=Math.max(this.best,this.score)}
 update(dt:number){if(this.phase==='dead'){this.deathAge+=dt;return}if(this.phase==='ready')return;this.age+=dt
 if(this.phase==='orbit'){this.angle+=dt*this.direction*(1.2+Math.min(this.score,20)*.012);this.orbitPosition()}
 else{
 this.flightAge+=dt;const next={x:this.pos.x+this.velocity.x*dt,y:this.pos.y+this.velocity.y*dt};let first=2;let capture:Planet|undefined;let crash=false
 for(const p of this.planets){if(p.id===this.planet)continue;const t=hit(this.pos,next,p,p.r+25);if(t!==null&&t<first){first=t;capture=p;crash=false}}
 for(const rock of this.rocks){const t=hit(this.pos,next,rock,rock.r+8);if(t!==null&&t<=first){first=t;crash=true;capture=undefined}}
 if(first<=1){this.pos={x:this.pos.x+(next.x-this.pos.x)*first,y:this.pos.y+(next.y-this.pos.y)*first};if(crash)this.die('Asteroid impact');else if(capture){const dx=this.pos.x-capture.x,dy=this.pos.y-capture.y;this.angle=Math.atan2(dy,dx);this.direction=dx*this.velocity.y-dy*this.velocity.x>=0?1:-1;this.planet=capture.id;this.phase='orbit';if(!this.visited.has(capture.id)){this.visited.add(capture.id);this.score++;this.best=Math.max(this.best,this.score)}this.orbitPosition()}}
 else this.pos=next
 if(this.phase==='flight'&&(this.pos.x<8||this.pos.x>WIDTH-8||this.pos.y>this.camera+HEIGHT+30||this.flightAge>7))this.die('Lost in space')
 }
 this.camera=Math.min(this.camera,this.pos.y-320);this.extend();this.planets=this.planets.filter(p=>p.id===this.planet||p.y<this.camera+HEIGHT+180);this.rocks=this.rocks.filter(p=>p.y<this.camera+HEIGHT+100)
 this.trail.push({...this.pos});if(this.trail.length>14)this.trail.shift()
 }
}
