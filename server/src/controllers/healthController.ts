import type { Request, Response } from 'express'
import { getMysqlPool } from '../config/mysql.js'

export async function getHealth(_request: Request, response: Response) {
  try {
    await getMysqlPool().execute('SELECT 1')
    response.status(200).json({ status: 'ok', database: 'ok' })
  } catch {
    console.error('Health check could not reach MySQL.')
    response.status(503).json({ status: 'unavailable', database: 'unavailable' })
  }
}
