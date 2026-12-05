"""Shared source selection for app data preparation and verification."""
import argparse
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
def data_directory():
    parser = argparse.ArgumentParser()
    parser.add_argument('--data-dir', type=Path, default=ROOT / 'data',
                        help='Directory containing all six ACLED regional workbooks')
    return parser.parse_args().data_dir.resolve()
