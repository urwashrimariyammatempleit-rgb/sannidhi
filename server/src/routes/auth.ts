import { Router } from 'express'
import type { Request, Response } from 'express'
import { erpModules, userRoleLabels, userRoles } from '../models/user.js'
import {
  createInitialAdministrator,
  createUser,
  deletePermission,
  deleteUser,
  listPermissions,
  listUsers,
  login,
  needsInitialSetup,
  savePermission,
  updateUser,
} from '../services/userRepository.js'
import { getSessionUser, requireAdmin } from '../middleware/auth.js'
import { loginRateLimiter } from '../middleware/loginRateLimit.js'
import {
  parseLogin,
  parseNewUser,
  parsePermissionInput,
  parseUserUpdate,
} from '../validators/userValidator.js'

function readId(request: Request): string {
  const id = request.params.id
  if (typeof id !== 'string' || id.length === 0) throw new Error('A valid ID is required.')
  return id
}

export const authRouter = Router()

authRouter.get('/status', async (_request, response) => {
  response.json({ needsSetup: await needsInitialSetup() })
})

authRouter.post('/setup', async (request, response) => {
  const input = parseNewUser(request.body)
  response.status(201).json(await createInitialAdministrator(input))
})

authRouter.post('/login', loginRateLimiter, async (request, response) => {
  const { username, password } = parseLogin(request.body)
  response.json(await login(username, password))
})

authRouter.get('/me', (_request, response) => {
  response.json({ user: getSessionUser(response) })
})

authRouter.get('/modules', (_request, response) => {
  response.json({
    modules: erpModules,
    roles: userRoles.map((role) => ({ key: role, label: userRoleLabels[role] })),
  })
})

export const usersRouter = Router()
usersRouter.use(requireAdmin)

usersRouter.get('/', async (_request, response) => {
  response.json({ users: await listUsers() })
})

usersRouter.post('/', async (request, response) => {
  response.status(201).json({ user: await createUser(parseNewUser(request.body)) })
})

usersRouter.patch('/:id', async (request, response) => {
  response.json({ user: await updateUser(readId(request), parseUserUpdate(request.body)) })
})

usersRouter.delete('/:id', async (request: Request, response: Response) => {
  await deleteUser(readId(request), getSessionUser(response).id)
  response.json({ deleted: true })
})

export const userPermissionsRouter = Router()
userPermissionsRouter.use(requireAdmin)

userPermissionsRouter.get('/', async (_request, response) => {
  response.json({ permissions: await listPermissions() })
})

userPermissionsRouter.post('/', async (request, response) => {
  response.json({ permission: await savePermission(parsePermissionInput(request.body)) })
})

userPermissionsRouter.delete('/:userId', async (request, response) => {
  const userId = request.params.userId
  if (typeof userId !== 'string') throw new Error('A valid user ID is required.')
  await deletePermission(userId)
  response.json({ deleted: true })
})
