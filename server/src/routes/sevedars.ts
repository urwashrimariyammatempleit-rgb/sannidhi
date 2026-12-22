import { Router } from 'express'
import { createSevedar, getSevedars, patchSevedar, removeSevedar } from '../controllers/sevedarsController.js'

const sevedarsRouter = Router()

sevedarsRouter.get('/', getSevedars)
sevedarsRouter.post('/', createSevedar)
sevedarsRouter.patch('/:id', patchSevedar)
sevedarsRouter.delete('/:id', removeSevedar)

export default sevedarsRouter
