export async function loadTodos() {
  const res = await fetch("/todos")
  return res.json()
}
