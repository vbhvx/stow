import { registerHandler } from './index'
import { deliverNotification } from '../notifications'
import { fanOut } from '../webhooks'
import { verifyUpload } from '../objects/uploads'

registerHandler('notify', (p) => deliverNotification(p))
registerHandler('event', (p) => fanOut(p.name, p.workspaceId, p.data))
registerHandler('verify_upload', (p) => verifyUpload(p.objectId))
