import {engine} from '@dcl/sdk/ecs'
import {setupUi} from './ui'
import {update} from './controller'
export function main(){setupUi();engine.addSystem(update)}
