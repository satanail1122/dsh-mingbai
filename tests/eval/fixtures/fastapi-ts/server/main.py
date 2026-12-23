import os
from fastapi import FastAPI

app = FastAPI()


def db_url():
    return os.getenv("ITEMS_DB")


@app.get("/api/items")
def list_items():
    return load_items()


def load_items():
    return []


@app.post("/api/items/{item_id}/toggle")
def toggle_item(item_id: str):
    return mark_done(item_id)


def mark_done(item_id):
    return {"id": item_id}
