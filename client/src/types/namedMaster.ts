export type NamedMasterEntry = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export type NamedMasterInput = {
  name: string
}

export type NamedMasterApi = {
  list(): Promise<NamedMasterEntry[]>
  create(input: NamedMasterInput): Promise<NamedMasterEntry>
  update(id: string, input: NamedMasterInput): Promise<NamedMasterEntry>
  remove(id: string): Promise<void>
}
