from __future__ import annotations

import json
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    arguments: dict[str, str] = field(default_factory=dict)
    # Nest requires user confirmation before executing a proposed write.
    writes: bool = False
    examples: tuple[str, ...] = ()


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, Tool] = {}

    def register(self, *tools: Tool) -> None:
        for tool in tools:
            if tool.name in self._tools:
                raise ValueError(f"Tool already registered: {tool.name}")
            self._tools[tool.name] = tool

    def get(self, name: str) -> Tool | None:
        return self._tools.get(name)

    def all(self) -> list[Tool]:
        return list(self._tools.values())

    def catalog_text(self) -> str:
        lines: list[str] = []
        domain = ""

        for tool in self._tools.values():
            tool_domain = tool.name.split(".", 1)[0]

            if tool_domain != domain:
                domain = tool_domain
                lines.append(f"\nDOMAIN: {domain}")

            suffix = (
                " [changes data, the user confirms before it runs]"
                if tool.writes
                else ""
            )
            lines.append(f"- {tool.name}: {tool.description}{suffix}")

            for argument, spec in tool.arguments.items():
                lines.append(f"    {argument}: {spec}")

            for example in tool.examples:
                lines.append(f"    example: {example}")

        return "\n".join(lines).strip()


registry = ToolRegistry()


def register_tools() -> ToolRegistry:
    from app.lib.tools import career_profile  # noqa: F401

    return registry


def describe_tool_result(name: str, result: object) -> str:
    return f"{name} RESULT:\n{json.dumps(result, default=str)}"
