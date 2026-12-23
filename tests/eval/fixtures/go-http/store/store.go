package store

var items []string

func Load() {
	items = []string{}
}

func Snapshot() []string {
	return items
}
