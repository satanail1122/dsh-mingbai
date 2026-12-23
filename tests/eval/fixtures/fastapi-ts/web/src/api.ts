export async function fetchItems() {
  const res = await fetch("/api/items")
  return res.json()
}

export async function toggleItem(id: string) {
  await fetch(`/api/items/${id}/toggle`, { method: "POST" })
  return true
}

export async function onLoad() {
  return fetchItems()
}
