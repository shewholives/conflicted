"""Full worksheet import and content-addressed local cache, without editing inputs."""
from pathlib import Path
import hashlib
import json
import pandas as pd
from openpyxl import load_workbook

def read_inputs(root: Path, cache: Path):
    cache.mkdir(parents=True, exist_ok=True)
    paths = sorted(p for p in root.glob('*.xlsx') if not p.name.startswith('~$'))
    if len(paths) != 6:
        raise ValueError(f'Expected six workbooks, found {len(paths)}')
    frames, inventory, manifest = [], [], []
    for path in paths:
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        saved = cache / f'{digest}.pkl'
        sheets, dimensions = pd.read_pickle(saved) if saved.exists() else (None, {})
        if not dimensions or any(d.get('scan_version') != 2 for d in dimensions.values()):
            book = load_workbook(path, read_only=True, data_only=False)
            dimensions = {}
            for sheet in book:
                # Inspect every cell, including formulas and Excel error cells.
                # The supplied files declare A1:A1 despite containing full tables.
                # Reset those bounds so read-only iteration cannot truncate the scan.
                declared_rows, declared_columns = sheet.max_row, sheet.max_column
                sheet.reset_dimensions()
                formulas = errors = nonempty = used_rows = used_columns = 0
                for row_number, row in enumerate(sheet.iter_rows(), start=1):
                    for column_number, cell in enumerate(row, start=1):
                        nonempty += cell.value is not None
                        formulas += cell.data_type == 'f'
                        errors += cell.data_type == 'e'
                        if cell.value is not None:
                            used_rows = max(used_rows, row_number)
                            used_columns = max(used_columns, column_number)
                dimensions[sheet.title] = dict(excel_rows=used_rows,
                    excel_columns=used_columns, declared_rows=declared_rows,
                    declared_columns=declared_columns, state=sheet.sheet_state, scan_version=2,
                    nonempty_cells=nonempty, formula_cells=formulas, error_cells=errors)
            book.close()
            if sheets is None:
                sheets = pd.read_excel(path, sheet_name=None, engine='openpyxl')
            pd.to_pickle((sheets, dimensions), saved)
        for name, df in sheets.items():
            is_data = {'WEEK', 'COUNTRY', 'EVENTS', 'FATALITIES'}.issubset(df.columns)
            inventory.append(dict(file=path.name, worksheet=name, **dimensions[name],
                                  parsed_rows=len(df), parsed_columns=len(df.columns), is_data=is_data))
            if is_data:
                part = df.copy()
                part['_SOURCE_FILE'] = path.name
                part['_SOURCE_SHEET'] = name
                part['_EXCEL_ROW'] = range(2, len(df) + 2)
                frames.append(part)
            print(path.name, name, df.shape, list(df.columns), flush=True)
            print(df.head(2).to_string(index=False), flush=True)
        manifest.append(dict(file=path.name, bytes=path.stat().st_size, sha256=digest))
    if not frames:
        raise ValueError('No data worksheets found')
    return pd.concat(frames, ignore_index=True), pd.DataFrame(inventory), manifest

if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1] / 'data'
    cache = root / '.cache'
    data, inventory, manifest = read_inputs(root, cache)
    data.to_pickle(cache / 'combined.pkl')
    inventory.to_csv(cache / 'inventory.csv', index=False)
    (cache / 'manifest.json').write_text(json.dumps(manifest, indent=2))
