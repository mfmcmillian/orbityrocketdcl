const fs=require('fs'),ts=require('./scene/node_modules/typescript'),assert=require('node:assert/strict');
const m={exports:{}};new Function('exports','module',ts.transpileModule(fs.readFileSync('./scene/src/game.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(m.exports,m);const {Game,hit}=m.exports;
assert.equal(hit({x:0,y:0},{x:100,y:0},{x:50,y:0},10),.4);assert.equal(hit({x:0,y:0},{x:100,y:0},{x:50,y:30},10),null);
const g=new Game();g.start();g.angle=-.5;g.orbitPosition();const heading=g.heading,from={...g.pos};g.launch();g.update(.01);assert.ok(Math.abs(g.pos.x-from.x-Math.cos(heading)*285*.01)<1e-8);assert.ok(Math.abs(g.pos.y-from.y-Math.sin(heading)*285*.01)<1e-8);
g.reset();g.start();let a=g.planets[0],b=g.planets[1];g.angle=Math.atan2(b.y-a.y,b.x-a.x)-Math.acos((a.r+25)/Math.hypot(b.x-a.x,b.y-a.y));g.orbitPosition();g.launch();for(let i=0;i<400&&g.phase==='flight';i++)g.update(1/120);assert.equal(g.phase,'orbit');assert.equal(g.planet,1);assert.equal(g.score,1);
g.launch();g.phase='flight';g.pos={x:150,y:300};g.camera=0;g.velocity={x:300,y:0};g.rocks=[{id:9,x:180,y:300,r:10}];g.update(.2);assert.equal(g.phase,'dead');assert.equal(g.reason,'Asteroid impact');assert.equal(g.best,1);g.reset();assert.equal(g.best,1);assert.equal(g.score,0);
for(let seed=1;seed<=100;seed++){const x=new Game();x.reset(seed);for(let i=1;i<x.planets.length;i++){const p=x.planets[i],q=x.planets[i-1];assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>p.r+q.r+50);assert.ok(p.x-p.r>0&&p.x+p.r<480)}}
console.log('PASS: exact heading, swept collision, planet capture, score, retry, and 100 generated layouts');

