"""Display-only source-region metadata; does not change app measurements."""
from pathlib import Path
import json,sys,io,contextlib
APP=Path(__file__).resolve().parents[1]/'app'
sys.path.insert(0,str(APP.parent/'scripts'))
from inspect_inputs import read_inputs
from source import data_directory
DATA = data_directory()
with contextlib.redirect_stdout(io.StringIO()):
    raw,_,_=read_inputs(DATA,DATA/'.cache')
scope=raw.loc[~raw.REGION.isin(['Antarctica','International Waters'])]
regions={}
for country,group in scope.groupby('COUNTRY'):
    files=group._SOURCE_FILE.unique()
    assert len(files)==1,(country,files)
    regions[country]=files[0].split('_aggregated')[0].replace('-',' ')
labels={'Africa':'Africa','Asia Pacific':'Asia–Pacific','Europe Central Asia':'Europe & Central Asia','Latin America the Caribbean':'Latin America & Caribbean','Middle East':'Middle East','US and Canada':'US & Canada'}
regions={k:labels[v] for k,v in regions.items()}
(APP/'assets/regions.js').write_text('window.ACLED_REGIONS='+json.dumps(regions,separators=(',',':'))+';\n')
print('Region labels:',len(regions))
