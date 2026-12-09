export class ClientDatabase{
  declare loopar: any;
  constructor(loopar){
    this.loopar = loopar
  }

  async getList(document?, options: Record<string, any> = {}){
    return await this.loopar.call("Db", "getList", { query: { document }, body: { options } })
  }

  async getAll(document?, options: Record<string, any> = {}){
    return await this.loopar.call("Db", "getAll", { query: { document }, body: { options: { ...options, all: true } } })
  }

  async getDoc(document?, name?, data = null, options: Record<string, any> = {}){
    return await this.loopar.call("Db", "getDoc", { query: { document, name }, body: { data, options } })
  }

  /** Always resolves to a number (the server wraps it as `{ count }`). */
  async count(document?, options: Record<string, any> = {}){
    const r = await this.loopar.call("Db", "count", { query: { document }, body: options })
    if (typeof r === "number") return r
    return Number(r?.count ?? 0) || 0
  }
}