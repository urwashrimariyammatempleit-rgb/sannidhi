import { Router } from 'express'
import {
  createChargeRecord,
  createFloor,
  createHallRecord,
  listChargeRecords,
  listFloors,
  listHallRecords,
  removeChargeRecord,
  removeFloor,
  removeHallRecord,
  updateChargeRecord,
  updateFloor,
  updateHallRecord,
} from '../controllers/hallSettingsController.js'

const hallSettingsRouter = Router()

hallSettingsRouter.get('/floors', listFloors)
hallSettingsRouter.post('/floors', createFloor)
hallSettingsRouter.patch('/floors/:id', updateFloor)
hallSettingsRouter.delete('/floors/:id', removeFloor)

hallSettingsRouter.get('/halls', listHallRecords)
hallSettingsRouter.post('/halls', createHallRecord)
hallSettingsRouter.patch('/halls/:id', updateHallRecord)
hallSettingsRouter.delete('/halls/:id', removeHallRecord)

hallSettingsRouter.get('/charges', listChargeRecords)
hallSettingsRouter.post('/charges', createChargeRecord)
hallSettingsRouter.patch('/charges/:id', updateChargeRecord)
hallSettingsRouter.delete('/charges/:id', removeChargeRecord)

export default hallSettingsRouter
