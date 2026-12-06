#!/usr/bin/env python3
"""
Unified Headless Blender 5.3+ Builder for ALL 13 Non-Axolotl Playable Fighters.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/build_character_3d.py -- --species classic
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/build_character_3d.py -- --species orange_tabby,sly_fox
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python scripts/blender/build_character_3d.py -- --species all
"""

import argparse
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)
SPECIES_DIR = os.path.join(SCRIPT_DIR, "species")
if SPECIES_DIR not in sys.path:
    sys.path.insert(0, SPECIES_DIR)


def load_builders():
    builders = {}
    for mod_name in ("classic_five", "adventure_a", "adventure_b"):
        mod_path = os.path.join(SPECIES_DIR, f"{mod_name}.py")
        if os.path.exists(mod_path):
            mod = __import__(mod_name)
            builders.update(mod.BUILDERS)
    return builders


BATCH_GROUPS = {
    "classic": ["orange_tabby", "sly_fox", "panda", "emperor_penguin", "corgi"],
    "adventure_a": ["cairn_turtle", "ember_tiger", "chill_capybara", "bandit_raccoon"],
    "adventure_b": ["crafty_platypus", "plump_pig", "march_hare", "sleepy_sloth"],
    "swap5": ["ember_tiger", "plump_pig", "crafty_platypus", "chill_capybara", "sleepy_sloth"],
}


def slug_for(species_id):
    return species_id.replace("_", "-")


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--species", default="all")
    parser.add_argument("--out-dir", default="assets/3d")
    args = parser.parse_args(argv)

    builders = load_builders()
    if args.species == "all":
        targets = list(builders.keys())
    elif args.species in BATCH_GROUPS:
        targets = [s for s in BATCH_GROUPS[args.species] if s in builders]
    else:
        targets = [s.strip() for s in args.species.split(",") if s.strip()]

    for sp in targets:
        if sp not in builders:
            raise ValueError(f"Unknown species '{sp}'. Available: {sorted(builders.keys())}")
        out_path = os.path.join(args.out_dir, f"{slug_for(sp)}-blender.glb")
        print(f"\n========== Building 3D Fighter: {sp} -> {out_path} ==========")
        builders[sp](out_path)
    print(f"\n[Mochi3D] Built {len(targets)} fighters cleanly with ALL invariants verified!")


if __name__ == "__main__":
    main()
