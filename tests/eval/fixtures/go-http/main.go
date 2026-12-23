package main

import (
	"net/http"

	"example.com/todo/store"
)

func main() {
	store.Load()
	http.HandleFunc("/todos", listTodos)
}

func listTodos(w http.ResponseWriter, r *http.Request) {
	_ = store.Snapshot()
}
