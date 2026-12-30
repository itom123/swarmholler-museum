from __future__ import annotations

from typing import NamedTuple

import numpy as np


class Wall(NamedTuple):
    id: str
    start: np.ndarray
    heading: float
    width: float
    height: float

    @property
    def along(self) -> np.ndarray:
        turn = np.radians(self.heading)
        return np.array([np.cos(turn), 0.0, np.sin(turn)])

    @property
    def inward(self) -> np.ndarray:
        turn = np.radians(self.heading)
        return np.array([-np.sin(turn), 0.0, np.cos(turn)])

    @property
    def end(self) -> np.ndarray:
        return self.start + self.along * self.width

    def point(self, left: float, up: float, out: float = 0.0) -> np.ndarray:
        return self.start + self.along * left + np.array([0.0, up, 0.0]) + self.inward * out

    def corners(self, left: float, bottom: float, width: float, height: float, turn: float = 0.0, out: float = 0.0) -> np.ndarray:
        angle = np.radians(turn)
        centre = np.array([left + width / 2, bottom + height / 2])
        spin = np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])
        half = np.array([[-width, height], [width, height], [width, -height], [-width, -height]]) / 2
        return np.array([self.point(x, y, out) for x, y in centre + half @ spin.T])


def chain(entries: list[dict], main: str) -> dict[str, Wall]:
    order = [entry["id"] for entry in entries]
    middle = order.index(main)
    placed: dict[str, Wall] = {}
    start, heading = np.zeros(3), 0.0
    for entry in entries[middle:]:
        if entry["id"] != main:
            heading += entry.get("turnDeg", 90)
        wall = Wall(entry["id"], start, heading, entry["widthCm"], entry["heightCm"])
        placed[wall.id] = wall
        start = wall.end
    end, heading = np.zeros(3), 0.0
    for index in range(middle - 1, -1, -1):
        entry = entries[index]
        heading -= entries[index + 1].get("turnDeg", 90)
        wall = Wall(entry["id"], end, heading, entry["widthCm"], entry["heightCm"])
        placed[wall.id] = wall = wall._replace(start=end - wall.along * wall.width)
        end = wall.start
    return {name: placed[name] for name in order}
