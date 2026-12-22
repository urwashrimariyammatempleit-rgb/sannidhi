import { Router } from 'express'
import {
  createShashwathaSeva,
  deleteShashwathaSeva,
  getShashwathaSevas,
  updateShashwathaSeva,
} from '../controllers/shashwathaSevasController.js'

const shashwathaSevasRouter = Router()

shashwathaSevasRouter.get('/', getShashwathaSevas)
shashwathaSevasRouter.post('/', createShashwathaSeva)
shashwathaSevasRouter.patch('/:id', updateShashwathaSeva)
shashwathaSevasRouter.delete('/:id', deleteShashwathaSeva)

export default shashwathaSevasRouter
