import json
from pathlib import Path

# Modal copies the workspace contract beside the app package.
_root = Path(__file__).resolve().parents[2]
_path = _root / "contract.json"
if not _path.exists():
    _path = _root.parents[1] / "packages/observability/contract.json"
CONTRACT = json.loads(_path.read_text(encoding="utf-8"))


def domain_name(name: str) -> str:
    name = CONTRACT["aliases"].get(name, name)
    return name if name in CONTRACT["domains"] else "application"
