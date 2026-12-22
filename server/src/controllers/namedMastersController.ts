import type { Request, Response } from 'express'
import type { NamedMasterRepository } from '../services/namedMasterRepository.js'
import { parseNamedMasterInput } from '../validators/namedMasterValidator.js'

function createNamedMasterHandlers(
  repository: NamedMasterRepository,
  masterLabel: string,
  responseKey: string,
) {
  return {
    list: async (_request: Request, response: Response) => {
      response.json({ [responseKey]: await repository.list() })
    },
    create: async (request: Request, response: Response) => {
      const input = parseNamedMasterInput(request.body, masterLabel)
      const entry = await repository.create(input)
      response.status(201).json({ entry })
    },
    update: async (request: Request<{ id: string }>, response: Response) => {
      const input = parseNamedMasterInput(request.body, masterLabel)
      const entry = await repository.update(request.params.id, input)
      response.json({ entry })
    },
    remove: async (request: Request<{ id: string }>, response: Response) => {
      await repository.remove(request.params.id)
      response.json({ deleted: true })
    },
  }
}

export { createNamedMasterHandlers }
