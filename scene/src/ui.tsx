import ReactEcs,{ReactEcsRenderer,UiEntity,Label} from '@dcl/sdk/react-ecs'
import {Color4} from '@dcl/sdk/math'
import {game,state,tap,pause,hide,restore} from './controller'
import {WIDTH,HEIGHT} from './game'
import {viewport,iconPosition,beginIconGesture,endIconGesture,beginWindowGesture,endWindowGesture,toggleMaximize,maximized,WindowEdge} from './window'
const c=(s:string)=>Color4.fromHexString(s+'ff'),white=Color4.White(),black=Color4.Black(),gray=c('#c0c0c0'),navy=c('#000080'),dark=c('#080e24'),mint=c('#bce9df')
const bevel={top:white,left:white,right:c('#404040'),bottom:c('#404040')}
function label(value:string,x:number,y:number,w:number,h=28,size=16,color=white){return <Label value={value} fontSize={size} color={color} textAlign="middle-center" textWrap="nowrap" uiTransform={{positionType:'absolute',position:{left:x,top:y},width:w,height:h,pointerFilter:'none'}}/>}
function button(value:string,x:number,y:number,w:number,h:number,fn:()=>void){return <UiEntity uiTransform={{positionType:'absolute',position:{left:x,top:y},width:w,height:h,borderWidth:2,borderColor:bevel,pointerFilter:'block'}} uiBackground={{color:gray}} uiText={{value,fontSize:14,color:black,textAlign:'middle-center'}} onMouseDown={fn}/>}
function sprite(key:string,src:string,x:number,y:number,w:number,h=w){return <UiEntity key={key} uiTransform={{positionType:'absolute',position:{left:x,top:y},width:w,height:h,pointerFilter:'none'}} uiBackground={{textureMode:'stretch',texture:{src:'images/orbity/'+src+'.png'}}}/>}
const stars=Array.from({length:70},(_,i)=>({x:(i*139+19)%480,y:(i*197+33)%760,r:i%5===0?2:1}))
function UI(){
 const v=viewport(),w=v.panelWidth,h=v.panelHeight
 if(!state.open){const p=iconPosition();return <UiEntity uiTransform={{width:'100%',height:'100%',pointerFilter:'none'}}><UiEntity uiTransform={{positionType:'absolute',position:{left:p.x,top:p.y},width:100,height:94,pointerFilter:'block'}} onMouseDown={()=>beginIconGesture(restore)} onMouseUp={endIconGesture} uiBackground={{color:navy}}>{sprite('icon','rocket48',20,0,60)}{label('Orbity Rocket',0,64,100,24,13)}</UiEntity></UiEntity>}
 const s=Math.max(.05,Math.min((w-20)/WIDTH,(h-108)/HEIGHT)),fw=WIDTH*s,fh=HEIGHT*s,bx=(w-fw)/2,by=40
 const visible=(y:number,r:number)=>y-r>=0&&y+r<=HEIGHT
 const rocketY=game.pos.y-game.camera
 const overlay=game.phase==='ready'||game.phase==='dead'||state.paused
 const heading=((Math.round(game.heading/(Math.PI*2)*64)%64)+64)%64
 return <UiEntity uiTransform={{width:'100%',height:'100%',pointerFilter:'none'}}>
 <UiEntity uiTransform={{positionType:'absolute',position:{left:v.windowX,top:v.windowY},width:w,height:h,borderWidth:2,borderColor:bevel}} uiBackground={{color:gray}}>
 <UiEntity uiTransform={{positionType:'absolute',position:{left:bx,top:by},width:fw,height:fh,pointerFilter:'block'}} uiBackground={{color:dark}} onMouseDown={tap}>
 {stars.map((star,i)=>{const y=((star.y-game.camera*.25)%760+760)%760;return <UiEntity key={'star'+i} uiTransform={{positionType:'absolute',position:{left:star.x*s,top:y*s},width:star.r*s,height:star.r*s,pointerFilter:'none'}} uiBackground={{color:c('#8196bb')}}/>})}
 {game.planets.map(p=>{const y=p.y-game.camera,R=p.r+25;if(!visible(y,R))return null;return <UiEntity key={'p'+p.id} uiTransform={{positionType:'absolute',position:{left:(p.x-R)*s,top:(y-R)*s},width:R*2*s,height:R*2*s,borderWidth:1,borderRadius:R*s,borderColor:c('#2d4560'),pointerFilter:'none'}}>{sprite('art'+p.id,'planet'+p.color,25*s,25*s,p.r*2*s)}</UiEntity>})}
 {game.rocks.map(r=>{const y=r.y-game.camera;return visible(y,r.r)?sprite('a'+r.id,'asteroid',(r.x-r.r)*s,(y-r.r)*s,r.r*2*s):null})}
 {game.trail.filter((_,i)=>i%2===0).map((p,i)=>{const y=p.y-game.camera;return visible(y,3)?<UiEntity key={'trail'+i} uiTransform={{positionType:'absolute',position:{left:p.x*s,top:y*s},width:3*s,height:3*s,pointerFilter:'none'}} uiBackground={{color:Color4.create(.3,.75,.95,.15+i*.07)}}/>:null})}
 {game.phase!=='dead'&&visible(rocketY,22)&&sprite('rocket','rocket'+heading,(game.pos.x-22)*s,(rocketY-22)*s,44*s)}
 {game.phase==='dead'&&game.deathAge<1&&Array.from({length:12},(_,i)=>{const a=i*Math.PI/6,x=game.pos.x+Math.cos(a)*game.deathAge*90,y=rocketY+Math.sin(a)*game.deathAge*90;return x>5&&x<WIDTH-5&&visible(y,5)?<UiEntity key={'fx'+i} uiTransform={{positionType:'absolute',position:{left:x*s,top:y*s},width:5*s,height:5*s,pointerFilter:'none'}} uiBackground={{color:c('#ffb64a')}}/>:null})}
 {label('ORBITY ROCKET',12*s,10*s,240*s,32*s,23*s)}
 {label(game.score+' planets  /  Best '+game.best,250*s,12*s,220*s,28*s,16*s,mint)}
 {overlay&&<UiEntity uiTransform={{positionType:'absolute',position:{left:24*s,top:230*s},width:432*s,height:290*s,borderWidth:1,borderColor:c('#526787'),pointerFilter:'block'}} uiBackground={{color:c('#111d36')}} onMouseDown={()=>{if(state.paused)state.paused=false;else tap()}}>
 {label(state.paused?'PAUSED':game.phase==='dead'?'ROCKET LOST':'ONE TAP. KEEP CLIMBING.',8*s,22*s,416*s,40*s,26*s,mint)}
 {label(game.phase==='dead'?game.reason:'Tap to launch where the nose points.',8*s,88*s,416*s,34*s,20*s)}
 {label(game.phase==='dead'?game.score+' planets reached':'Catch planets. Avoid asteroids.',8*s,132*s,416*s,34*s,20*s)}
 {label(state.paused?'TAP TO RESUME':game.phase==='dead'?'TAP TO RETRY':'TAP TO START',8*s,214*s,416*s,40*s,24*s,mint)}
 </UiEntity>}
 </UiEntity>
 {button(state.paused?'Resume [F]':'Pause [F]',12,h-57,110,32,()=>{if(state.paused)state.paused=false;else pause()})}
 {label('Tap playfield / E to launch',130,h-56,w-145,30,14,black)}
 {label('Best lasts for this session',10,h-24,w-20,18,11,c('#404040'))}
 <UiEntity uiTransform={{positionType:'absolute',position:{left:3,top:3},width:w-10,height:30}} uiBackground={{color:navy}} onMouseDown={()=>beginWindowGesture('move')} onMouseUp={endWindowGesture}/>
 {label('Orbity Rocket',10,5,w-115,26,16)}
 {button('_',w-89,6,24,23,hide)}{button(maximized?'[-]':'[ ]',w-62,6,24,23,toggleMaximize)}{button('X',w-35,6,24,23,hide)}
 {!maximized&&([{e:'n',x:10,y:0,w:w-20,h:5},{e:'s',x:10,y:h-6,w:w-20,h:6},{e:'w',x:0,y:10,w:6,h:h-20},{e:'e',x:w-6,y:10,w:6,h:h-20},{e:'nw',x:0,y:0,w:10,h:10},{e:'ne',x:w-10,y:0,w:10,h:10},{e:'sw',x:0,y:h-10,w:10,h:10},{e:'se',x:w-12,y:h-12,w:12,h:12}]).map(r=><UiEntity key={r.e} uiTransform={{positionType:'absolute',position:{left:r.x,top:r.y},width:r.w,height:r.h}} uiBackground={{color:Color4.create(.75,.75,.75,.01)}} onMouseDown={()=>beginWindowGesture(r.e as WindowEdge)} onMouseUp={endWindowGesture}/>)}
 </UiEntity></UiEntity>
}
export function setupUi(){ReactEcsRenderer.setUiRenderer(UI)}
