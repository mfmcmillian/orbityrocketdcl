import { engine, UiCanvasInformation, PrimaryPointerInfo, inputSystem, InputAction, PointerEventType } from '@dcl/sdk/ecs'

type Rect={x:number;y:number;w:number;h:number}
export type WindowEdge='move'|'n'|'s'|'e'|'w'|'ne'|'nw'|'se'|'sw'
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n))
let rect:Rect|null=null, saved:Rect|null=null
let userPlaced=false
export let maximized=false
let gesture:{edge:WindowEdge;px:number;py:number;start:Rect;age:number}|null=null
let lastTitleClick=0,lastTitleX=0,lastTitleY=0
let icon:{x:number;y:number}|null=null
let iconGesture:{px:number;py:number;x:number;y:number;moved:boolean;age:number;restore:()=>void}|null=null
export function iconPosition(){
 const c=canvas()
 if(!icon)icon={x:(c.width-92)/2,y:90}
 icon.x=clamp(icon.x,0,Math.max(0,c.width-92));icon.y=clamp(icon.y,0,Math.max(0,c.height-94))
 return icon
}
export function beginIconGesture(restore:()=>void){
 const p=pointer(),i=iconPosition();if(!p)return
 iconGesture={px:p.x,py:p.y,x:i.x,y:i.y,moved:false,age:0,restore}
}
function moveIcon(){
 if(!iconGesture)return
 const p=pointer();if(!p)return
 const g=iconGesture,dx=p.x-g.px,dy=p.y-g.py
 if(Math.hypot(dx,dy)>6)g.moved=true
 if(g.moved){icon={x:g.x+dx,y:g.y+dy};iconPosition()}
}
export function endIconGesture(){
 if(!iconGesture)return
 moveIcon()
 const g=iconGesture;iconGesture=null
 if(!g.moved)g.restore()
}
function canvas(){
 const c=UiCanvasInformation.getOrNull(engine.RootEntity),a=c?.interactableArea,i=c?.screenInsetArea
 const left=Math.max(a?.left||0,i?.left||0),right=Math.max(a?.right||0,i?.right||0)
 const top=Math.max(a?.top||0,i?.top||0),bottom=Math.max(a?.bottom||0,i?.bottom||0)
 return {width:Math.max(1,(c?.width||1280)-left-right),height:Math.max(1,(c?.height||900)-top-bottom),left,top,pixelRatio:c?.devicePixelRatio||1}
}
function bounds(r:Rect):Rect{const c=canvas();const w=clamp(r.w,Math.min(310,c.width),c.width),h=clamp(r.h,Math.min(420,c.height),c.height);return {w,h,x:clamp(r.x,0,c.width-w),y:clamp(r.y,0,c.height-h)}}
function current(){
 const c=canvas()
 // Follow the real canvas as it initializes; don't retain a position computed
 // from fallback dimensions. Once dragged/resized, respect the player's placement.
 if(!rect||!userPlaced){
  const s=Math.max(.1,Math.min((c.width-40)/510,(c.height-60)/850,1))
  const w=Math.min(c.width,510*s),h=Math.min(c.height,850*s)
  rect=bounds({x:(c.width-w)*.78,y:c.height*.11,w,h})
 }
 rect=bounds(rect)
 return maximized?{x:0,y:0,w:c.width,h:c.height}:rect
}
function pointer(){const p=PrimaryPointerInfo.getOrNull(engine.RootEntity)?.screenCoordinates;if(!p)return null;const c=canvas();return {x:p.x/c.pixelRatio-c.left,y:p.y/c.pixelRatio-c.top}}
export function viewport(){const c=canvas(),r=current();const scale=Math.max(.01,Math.min((r.w-20)/1280,(r.h-230)/685));return {width:c.width,height:c.height,scale,mapWidth:1280*scale,mapHeight:685*scale,panelWidth:r.w,panelHeight:r.h,windowX:r.x,windowY:r.y,left:(r.w-1280*scale)/2,top:106,screenLeft:c.left+r.x,screenTop:c.top+r.y,pixelRatio:c.pixelRatio}}
export function toggleMaximize(){endWindowGesture();const r=current();userPlaced=true;if(maximized){maximized=false;rect=bounds(saved||r)}else{saved={...r};maximized=true}}
export function beginWindowGesture(edge:WindowEdge){
 const p=pointer();if(!p)return
 current();userPlaced=true
 if(edge==='move'){
  const now=Date.now();if(now-lastTitleClick<320&&Math.hypot(p.x-lastTitleX,p.y-lastTitleY)<5){lastTitleClick=0;toggleMaximize();return}
  lastTitleClick=now;lastTitleX=p.x;lastTitleY=p.y
  if(maximized){maximized=false;const old=saved||current();rect=bounds({...old,x:p.x-old.w/2,y:p.y-15})}
 }else if(maximized)return
 gesture={edge,px:p.x,py:p.y,start:{...current()},age:0}
}
export function endWindowGesture(){gesture=null}
export function isWindowDragging(){return gesture!==null}
export function updateWindow(dt:number){
 current()
 iconPosition()
 if(iconGesture){
  iconGesture.age+=dt;moveIcon()
  if(inputSystem.isTriggered(InputAction.IA_POINTER,PointerEventType.PET_UP))endIconGesture()
  else if(iconGesture&&iconGesture.age>.2&&!inputSystem.isPressed(InputAction.IA_POINTER))iconGesture=null
 }
 if(!gesture)return
 gesture.age+=dt
 if(inputSystem.isTriggered(InputAction.IA_POINTER,PointerEventType.PET_UP)||(gesture.age>.2&&!inputSystem.isPressed(InputAction.IA_POINTER))){endWindowGesture();return}
 const p=pointer();if(!p)return
 const g=gesture,dX=p.x-g.px,dY=p.y-g.py,c=canvas(),r=g.start
 if(g.edge==='move'){rect=bounds({...r,x:r.x+dX,y:r.y+dY});return}
 let left=r.x,right=r.x+r.w,top=r.y,bottom=r.y+r.h
 const minW=Math.min(310,c.width),minH=Math.min(420,c.height)
 if(g.edge.includes('w'))left=clamp(r.x+dX,0,right-minW)
 if(g.edge.includes('e'))right=clamp(r.x+r.w+dX,left+minW,c.width)
 if(g.edge.includes('n'))top=clamp(r.y+dY,0,bottom-minH)
 if(g.edge.includes('s'))bottom=clamp(r.y+r.h+dY,top+minH,c.height)
 rect=bounds({x:left,y:top,w:right-left,h:bottom-top})
}

