"""Compare the Android package's bundled web files with the intended build."""

import argparse
from pathlib import Path
from zipfile import ZipFile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("web_build", type=Path)
    parser.add_argument("packages", nargs="+", type=Path)
    args = parser.parse_args()

    root = args.web_build
    expected = {
        path.relative_to(root).as_posix(): path
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }
    if not {"index.html", "sw.js"}.issubset(expected) or not any(
        name.startswith("assets/") and name.endswith(".js") for name in expected
    ):
        parser.error("The web build is missing its entry page, service worker, or scripts.")

    for package in args.packages:
        prefix = "base/assets/public/" if package.suffix == ".aab" else "assets/public/"
        with ZipFile(package) as archive:
            packaged = set(archive.namelist())
            for name, source in expected.items():
                entry = prefix + name
                if entry not in packaged:
                    raise SystemExit(f"{package.name} is missing {entry}")
                if archive.read(entry) != source.read_bytes():
                    raise SystemExit(f"{package.name} has an outdated {entry}")
        print(f"{package.name} matches {len(expected)} web build files.")


if __name__ == "__main__":
    main()

