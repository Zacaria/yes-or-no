import hashlib
import json
import sys

W, H, RULE, BURN = 30, 22, 1, 4
WINDS = {"N": (0, -1), "E": (1, 0), "S": (0, 1), "W": (-1, 0)}


def roll(seed, *keys):
    return int.from_bytes(hashlib.blake2b(":".join(map(str, (seed, *keys))).encode(), digest_size=4).digest()) / 2**32


def forest(seed):
    return [
        "".join(
            "~" if (x - 7) ** 2 / 7 + (y - 16) ** 2 / 3 < 1 else "T" if roll(seed, "tree", x, y) < 0.76 else "."
            for x in range(W)
        )
        for y in range(H)
    ]


def simulate(grid, seed, wind, gestures, cut=None):
    trees = {y * W + x for y in range(H) for x in range(W) if grid[y][x] == "T"}
    removed = {i for i in trees if cut and cut["x0"] <= i % W <= cut["x1"] and cut["y0"] <= i // W <= cut["y1"]}
    available = trees - removed
    burning, burned, fire = {}, set(), []
    wx, wy = WINDS[wind]
    tick, last = 0, max(g["tick"] for g in gestures)
    while tick <= last or burning:
        lit = set()
        for i, age in burning.items():
            x, y = i % W, i // W
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if not (dx or dy):
                        continue
                    nx, ny = x + dx, y + dy
                    if not (0 <= nx < W and 0 <= ny < H):
                        continue
                    j = ny * W + nx
                    along = dx * wx + dy * wy
                    p = 0.34 if along > 0 else 0.07 if along < 0 else 0.17
                    if dx and dy:
                        p *= 0.7
                    if j in available and j not in burned and roll(seed, i, j, age) < p:
                        lit.add(j)
            for k in (3, 4):
                side = int(roll(seed, "side", i, k, age) * 3) - 1
                nx, ny = x + wx * k - wy * side, y + wy * k + wx * side
                if 0 <= nx < W and 0 <= ny < H:
                    j = ny * W + nx
                    if j in available and j not in burned and roll(seed, "ember", i, k, age) < 0.004:
                        lit.add(j)
        for g in gestures:
            if g["tick"] == tick:
                x, y = g["ignite"]
                i = y * W + x
                if i in available and i not in burned:
                    lit.add(i)
        fire.append(sorted(lit))
        burned.update(lit)
        burning = {i: age + 1 for i, age in burning.items() if age + 1 < BURN}
        burning.update({i: 0 for i in lit})
        tick += 1
    return {
        "trees": len(trees),
        "cut": len(removed),
        "burned": len(burned),
        "standing": len(trees) - len(removed) - len(burned),
        "fire": fire,
    }


def validate_scenario(seed, wind, gestures):
    if type(seed) is not int:
        raise ValueError("Invalid seed.")
    if not isinstance(wind, str) or wind not in WINDS:
        raise ValueError("Invalid wind.")
    grid = forest(seed)
    if not isinstance(gestures, list) or not 1 <= len(gestures) <= 20:
        raise ValueError("Invalid gestures.")
    for g in gestures:
        if (
            not isinstance(g, dict)
            or set(g) != {"tick", "ignite"}
            or type(g["tick"]) is not int
            or not 0 <= g["tick"] <= 500
        ):
            raise ValueError("Invalid gesture.")
        pos = g["ignite"]
        if not isinstance(pos, list) or len(pos) != 2 or any(type(v) is not int for v in pos):
            raise ValueError("Invalid ignition.")
        x, y = pos
        if not (0 <= x < W and 0 <= y < H) or grid[y][x] != "T":
            raise ValueError("Ignition must be on a tree.")
    return grid


def compare(seed, wind, gestures, cut):
    grid = validate_scenario(seed, wind, gestures)
    if (
        not isinstance(cut, dict)
        or set(cut) != {"x0", "y0", "x1", "y1"}
        or any(type(v) is not int for v in cut.values())
    ):
        raise ValueError("Invalid cut.")
    x0, y0, x1, y1 = (cut[k] for k in ("x0", "y0", "x1", "y1"))
    if not (0 <= x0 <= x1 < W and 0 <= y0 <= y1 < H) or min(x1 - x0, y1 - y0) > 1:
        raise ValueError("Invalid cut.")
    if any(x0 <= g["ignite"][0] <= x1 and y0 <= g["ignite"][1] <= y1 for g in gestures):
        raise ValueError("Cut covers an ignition.")
    return {
        "rule": RULE,
        "seed": seed,
        "wind": wind,
        "gestures": gestures,
        "forest": grid,
        "cut": cut,
        "worlds": {"whole": simulate(grid, seed, wind, gestures), "cut": simulate(grid, seed, wind, gestures, cut)},
    }


def replay(record):
    if not isinstance(record, dict) or type(record.get("rule")) is not int or record["rule"] != RULE:
        raise ValueError("Invalid rule.")
    try:
        result = compare(record["seed"], record["wind"], record["gestures"], record["cut"])
        if any(
            json.dumps(record[k], sort_keys=True) != json.dumps(result[k], sort_keys=True)
            for k in ("rule", "forest", "worlds")
        ):
            raise ValueError("Replay differs.")
    except (KeyError, TypeError) as exc:
        raise ValueError("Invalid record.") from exc
    return result


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3 or sys.argv[1] != "replay":
            raise ValueError("Usage: python3 worlds.py replay FILE")
        with open(sys.argv[2]) as f:
            record = replay(json.load(f))
        for name, world in record["worlds"].items():
            print(name, *(world[k] for k in ("trees", "cut", "burned", "standing")))
        print("Replay matches.")
    except Exception as exc:  # noqa: BLE001 - command line: one readable line, then exit 1
        print(str(exc).replace("\n", " "), file=sys.stderr)
        sys.exit(1)
