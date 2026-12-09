import {inputSystem,InputAction,PointerEventType} from '@dcl/sdk/ecs'
import {Game} from './game'
import {updateWindow,isWindowDragging} from './window'
export const game=new Game()
export const state={open:true,paused:false}
let accumulator=0,run=1
export function tap(){if(!state.open||state.paused||isWindowDragging())return;if(game.phase==='ready'){game.start();return}if(game.phase==='dead'){if(game.deathAge<.5)return;game.reset(++run);game.start();return}game.launch()}
export function pause(){if(game.phase!=='ready'&&game.phase!=='dead')state.paused=!state.paused}
export function hide(){state.open=false;state.paused=true;accumulator=0}
export function restore(){state.open=true}
export function update(dt:number){updateWindow(dt);if(!state.open)return;if(inputSystem.isTriggered(InputAction.IA_PRIMARY,PointerEventType.PET_DOWN))tap();if(inputSystem.isTriggered(InputAction.IA_SECONDARY,PointerEventType.PET_DOWN))pause();if(state.paused||isWindowDragging()){accumulator=0;return}accumulator+=Math.min(dt,.1);while(accumulator>=1/120){game.update(1/120);accumulator-=1/120}}
