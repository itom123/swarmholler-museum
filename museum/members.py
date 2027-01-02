from __future__ import annotations

import contextlib
import hashlib
import http.client
import ipaddress
import json
import os
import re
import threading
import time
from collections.abc import Callable
from http.cookies import CookieError, SimpleCookie
from typing import NamedTuple

from museum.catalogue import Refused

SERVICE = os.environ.get("MUSEUM_LIBRARY_SERVICE", "127.0.0.1:8750")
API = "/api/v2"
SESSION, CSRF = "babel_session", "babel_csrf"
TOKEN = re.compile(r"[\w-]{20,200}", re.ASCII)
PATIENCE = 20
MOST_BYTES = 4 * 1024 * 1024
TRUSTED_SECONDS = 60
WINDOW_SECONDS = 15 * 60
TRIES_OF_ADDRESS, TRIES_OF_NAME = 10, 30
MOST_LETTERS = 320


class Member(NamedTuple):
    edits: bool


class Answer(NamedTuple):
    status: int
    said: dict
    headers: http.client.HTTPMessage


def network(address: str) -> str:
    found = ipaddress.ip_address(address)
    return str(ipaddress.ip_network((found, 64), strict=False)) if found.version == 6 else str(found)


def given(headers: http.client.HTTPMessage, name: str) -> str:
    for line in headers.get_all("Set-Cookie") or []:
        with contextlib.suppress(CookieError):
            if kept := SimpleCookie(line).get(name):
                return kept.value
    return ""


class Tries:
    def __init__(self, clock: Callable[[], float]) -> None:
        self.clock = clock
        self.lock = threading.Lock()
        self.spent: dict[str, list[float]] = {}

    def spend(self, allowed: dict[str, int]) -> None:
        since = self.clock() - WINDOW_SECONDS
        with self.lock:
            self.spent = {key: recent for key, times in self.spent.items() if (recent := [at for at in times if at > since])}
            if any(len(self.spent.get(key, ())) >= most for key, most in allowed.items()):
                raise Refused(429, "Too many tries. Wait 15 minutes.", "password")
            for key in allowed:
                self.spent.setdefault(key, []).append(self.clock())

    def forget(self, keys: dict[str, int]) -> None:
        with self.lock:
            for key in keys:
                self.spent.pop(key, None)


class Members:
    def __init__(self, service: str = SERVICE, clock: Callable[[], float] = time.monotonic) -> None:
        self.service = service
        self.clock = clock
        self.tries = Tries(clock)
        self.lock = threading.Lock()
        self.known: dict[str, tuple[Member, float]] = {}

    def ask(self, method: str, path: str, visitor: str, cookies: dict[str, str] | None = None, said: dict | None = None) -> Answer:
        headers = {"Accept": "application/json", "User-Agent": "Swarmholler Museum", "CF-Connecting-IP": visitor, "X-Forwarded-Proto": "https"}
        if cookies:
            headers["Cookie"] = "; ".join(f"{name}={value}" for name, value in cookies.items())
        if said is not None:
            headers |= {"Content-Type": "application/json", "X-CSRF-Token": (cookies or {})[CSRF]}
        conn = http.client.HTTPConnection(self.service, timeout=PATIENCE)
        try:
            conn.request(method, API + path, None if said is None else json.dumps(said).encode("utf-8"), headers)
            answer = conn.getresponse()
            body = json.loads(answer.read(MOST_BYTES) or b"{}")
            if answer.status >= 500 or not isinstance(body, dict):
                raise ValueError
            return Answer(answer.status, body, answer.headers)
        except (OSError, http.client.HTTPException, ValueError):
            raise Refused(503, "The library is offline, and it keeps the accounts. Try again later.") from None
        finally:
            conn.close()

    def change(self, path: str, visitor: str, said: dict, **cookies: str) -> Answer:
        csrf = str(self.ask("GET", "/auth/csrf", visitor).said.get("csrf_token") or "")
        if not TOKEN.fullmatch(csrf):
            raise Refused(503, "The library is offline, and it keeps the accounts. Try again later.")
        return self.ask("POST", path, visitor, {CSRF: csrf, **cookies}, said)

    def site_key(self, visitor: str) -> str:
        state = self.ask("GET", "/client-state", visitor).said.get("state")
        return str(state.get("turnstileSiteKey") or "") if isinstance(state, dict) else ""

    def who(self, token: str, visitor: str) -> Member | None:
        if not TOKEN.fullmatch(token):
            return None
        mark, now = hashlib.sha256(token.encode()).hexdigest(), self.clock()
        with self.lock:
            member, until = self.known.get(mark, (None, 0.0))
        if member and now < until:
            return member
        status, said, _ = self.ask("GET", "/me", visitor, {SESSION: token})
        user = said.get("user")
        if status != 200 or not isinstance(user, dict):
            self.forget(mark)
            return None
        member = Member(user.get("role") == "admin")
        with self.lock:
            self.known = {key: kept for key, kept in self.known.items() if now < kept[1]} | {mark: (member, now + TRUSTED_SECONDS)}
        return member

    def forget(self, mark: str) -> None:
        with self.lock:
            self.known.pop(mark, None)

    def enter(self, name: str, password: str, check: str, visitor: str) -> str:
        name = name.strip()
        if not name or len(name) > MOST_LETTERS:
            raise Refused(400, "Enter your email or username.", "name")
        if not password or len(password) > MOST_LETTERS:
            raise Refused(400, "Enter your password.", "password")
        allowed = {f"from {network(visitor)}": TRIES_OF_ADDRESS, f"as {hashlib.sha256(name.casefold().encode()).hexdigest()}": TRIES_OF_NAME}
        self.tries.spend(allowed)
        status, said, headers = self.change("/auth/login", visitor, {"identifier": name, "password": password, "turnstile_token": check})
        if status == 400:
            raise Refused(400, "The Cloudflare check did not finish. Try again.", "password")
        if status == 401:
            raise Refused(403, "That does not match. Try again.", "password")
        token = given(headers, SESSION)
        if status != 200 or not TOKEN.fullmatch(token):
            raise Refused(503, "The library is offline, and it keeps the accounts. Try again later.")
        self.tries.forget(allowed)
        if said.get("libraryAccess") != "granted":
            self.leave(token, visitor)
            raise Refused(403, "This account is not a member of the library yet.", "password")
        return token

    def leave(self, token: str, visitor: str) -> None:
        if not TOKEN.fullmatch(token):
            return
        self.forget(hashlib.sha256(token.encode()).hexdigest())
        with contextlib.suppress(Refused):
            self.change("/auth/logout", visitor, {}, **{SESSION: token})
