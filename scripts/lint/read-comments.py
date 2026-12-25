import ast
import io
import json
import sys
import tokenize
from html.parser import HTMLParser
from pathlib import Path


class Comments(HTMLParser):
    def __init__(self):
        super().__init__()
        self.comments = []

    def handle_comment(self, data):
        line, _ = self.getpos()
        self.comments.append((line, line + data.count("\n"), data))


# Check Python comments and ordinary docstrings without treating string literals as comments.
def python_comments(source):
    for token in tokenize.generate_tokens(io.StringIO(source).readline):
        if token.type == tokenize.COMMENT:
            trailing = bool(token.line[: token.start[1]].strip())
            yield token.start[0], token.end[0], token.string[1:], trailing

    scopes = (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)
    for owner in ast.walk(ast.parse(source)):
        if not isinstance(owner, scopes):
            continue
        # FastAPI reads route and schema docstrings into the public API description.
        if isinstance(owner, ast.ClassDef) and owner.bases:
            continue
        if any(
            isinstance(decorator, ast.Call)
            and isinstance(decorator.func, ast.Attribute)
            and decorator.func.attr
            in {"get", "post", "patch", "put", "delete", "api_route"}
            for decorator in getattr(owner, "decorator_list", ())
        ):
            continue
        if (text := ast.get_docstring(owner, clean=False)) is not None:
            doc = owner.body[0]
            yield doc.lineno, doc.end_lineno, text


# Use the appropriate parser for each file type and preserve original line numbers.
def read_comments(file):
    path = Path(file)
    source = path.read_text(encoding="utf-8")
    if path.suffix == ".py":
        return sorted(python_comments(source))
    if path.name == "Dockerfile":
        return [
            (i, i, line.lstrip()[1:])
            for i, line in enumerate(source.splitlines(), 1)
            if line.lstrip().startswith("#")
        ]
    parser = Comments()
    parser.feed(source)
    parser.close()
    return parser.comments


json.dump([(file, read_comments(file)) for file in json.load(sys.stdin)], sys.stdout)
