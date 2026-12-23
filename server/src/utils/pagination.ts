import type { Request, Response } from 'express'

export type PaginationOptions = {
  page: number
  pageSize: number
  offset: number
}

export const invalidPaginationMessage =
  'Pagination page and pageSize must be valid positive integers (pageSize max 100).'

export function parsePagination(query: Request['query']): PaginationOptions | null | undefined {
  const pageValue = query.page
  const pageSizeValue = query.pageSize
  if (pageValue === undefined && pageSizeValue === undefined) return undefined

  const pageText = pageValue === undefined ? '1' : pageValue
  const pageSizeText = pageSizeValue === undefined ? '50' : pageSizeValue
  if (
    typeof pageText !== 'string' ||
    typeof pageSizeText !== 'string' ||
    !/^[1-9]\d*$/.test(pageText) ||
    !/^[1-9]\d*$/.test(pageSizeText)
  ) {
    return null
  }

  const page = Number(pageText)
  const pageSize = Number(pageSizeText)
  const offset = (page - 1) * pageSize
  if (
    !Number.isSafeInteger(page) ||
    !Number.isSafeInteger(pageSize) ||
    pageSize > 100 ||
    !Number.isSafeInteger(offset) ||
    offset > 1_000_000
  ) {
    return null
  }
  return { page, pageSize, offset }
}

export function respondWithPagination<T>(
  response: Response,
  key: string,
  records: T[],
  pagination: PaginationOptions | undefined,
): void {
  if (!pagination) {
    response.json({ [key]: records })
    return
  }
  response.json({
    [key]: records.slice(pagination.offset, pagination.offset + pagination.pageSize),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      totalCount: records.length,
      totalPages: Math.ceil(records.length / pagination.pageSize),
    },
  })
}
