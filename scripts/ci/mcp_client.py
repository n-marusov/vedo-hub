"""Минимальный stdio-клиент MCP для eval-скриптов."""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import Any


class McpError(RuntimeError):
    pass


class McpClient:
    """Один долгоживущий процесс на серию запросов."""

    def __init__(self, binary: str | os.PathLike[str], root: Path) -> None:
        self.binary = str(binary)
        self.root = Path(root)
        self.process = subprocess.Popen(
            [self.binary, "--root", str(self.root)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )
        self.counter = 0
        self.request(
            "initialize",
            {
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": {"name": "eval", "version": "0"},
            },
        )
        self.notify("notifications/initialized")

    def notify(self, method: str, params: dict | None = None) -> None:
        message: dict[str, Any] = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            message["params"] = params
        assert self.process.stdin is not None
        self.process.stdin.write(json.dumps(message, ensure_ascii=False) + "\n")
        self.process.stdin.flush()

    def request(self, method: str, params: dict) -> dict:
        self.counter += 1
        message = {"jsonrpc": "2.0", "id": self.counter, "method": method, "params": params}
        assert self.process.stdin is not None and self.process.stdout is not None
        self.process.stdin.write(json.dumps(message, ensure_ascii=False) + "\n")
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise McpError("MCP-сервер закрыл stdout")
        response = json.loads(line)
        if "error" in response:
            raise McpError(f"{method}: {response['error']}")
        return response["result"]

    def call(self, tool: str, arguments: dict) -> dict:
        result = self.request("tools/call", {"name": tool, "arguments": arguments})
        if result.get("isError"):
            error = result.get("structuredContent", {}).get("error", {})
            raise McpError(f"{tool}: {error.get('code')}: {error.get('message')}")
        return result

    def structured(self, tool: str, arguments: dict) -> dict:
        return self.call(tool, arguments)["structuredContent"]

    def close(self) -> None:
        if self.process.stdin:
            self.process.stdin.close()
        self.process.terminate()
        try:
            self.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.process.kill()

    def __enter__(self) -> "McpClient":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()
