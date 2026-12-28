import csv
import json
from pathlib import Path

CSV_PATH = Path("docs/catalogo - Minha Biblioteca.csv")
OUT_PATH = Path("data/catalogo.json")

def clean_str(val):
    return (val or "").strip()

def clean_int(val):
    txt = clean_str(val)
    if not txt:
        return None
    try:
        return int(float(txt))
    except ValueError:
        return None

def main():
    with CSV_PATH.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))

    items = []
    for row in rows[2:]:  # pula "MINHA BIBLIOTECA" e o cabeçalho
        if not row or not clean_str(row[0]) or clean_str(row[0]) == "Autor":
            continue

        def col(idx):
            return clean_str(row[idx]) if idx < len(row) else ""

        stars = col(10)
        items.append({
            "id": len(items) + 1,
            "autor": col(0),
            "titulo": col(1),
            "pais": col(2),
            "editora": col(3),
            "lancamento": clean_int(row[4] if len(row) > 4 else ""),
            "edicao": clean_int(row[5] if len(row) > 5 else ""),
            "paginas": clean_int(row[6] if len(row) > 6 else ""),
            "genero": col(7),
            "formato": col(8),
            "status": col(9),
            "avaliacao": stars.count("★"),
            "avaliacao_estrelas": stars,
            "obs": col(11),
        })

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(
        json.dumps({"total": len(items), "items": items}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Gerado {OUT_PATH} com {len(items)} livros.")

if __name__ == "__main__":
    main()
