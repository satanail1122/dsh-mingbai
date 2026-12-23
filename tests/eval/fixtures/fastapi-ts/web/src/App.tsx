import { fetchItems } from './api'

export async function onLoad() {
  return fetchItems()
}
