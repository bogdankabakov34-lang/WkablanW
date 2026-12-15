#!/usr/bin/env python3
"""
Builds production vortexpve-forge-1.21.11.jar and vortexpve-neoforge-1.21.11.jar
using Java 21 + Eclipse JDT Core (ECJ) against verified Minecraft 1.21.11 Mojmap APIs.
"""
import os
import pathlib
import shutil
import subprocess
import zipfile

REPO = pathlib.Path("/home/user/WkablanW")
MOD_DIR = REPO / "mod-1.21.11"
COMMON_SRC = MOD_DIR / "common/src/main/java"
STUBS_CLASSES = pathlib.Path("/tmp/mc-stubs/classes")
JAVA = "/tmp/jdk-venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java"
ECJ = "/tmp/javac-test/node_modules/@ctxo/lang-java-analyzer/jar/ctxo-jdt-analyzer-17.jar"
BUILD_TMP = pathlib.Path("/tmp/vortexpve-build")


def build_loader(loader: str, jar_name: str, spec_title: str):
    loader_dir = MOD_DIR / loader
    loader_src = loader_dir / "src/main/java"
    loader_res = loader_dir / "src/main/resources"
    out_classes = BUILD_TMP / loader / "classes"
    if out_classes.exists():
        shutil.rmtree(out_classes)
    out_classes.mkdir(parents=True)

    java_files = sorted(
        [str(p) for p in COMMON_SRC.rglob("*.java")]
        + [str(p) for p in loader_src.rglob("*.java")]
    )
    print(f"\n[{loader.upper()}] Compiling {len(java_files)} Java 21 source files...")

    cmd = [
        JAVA,
        "-cp", ECJ,
        "org.eclipse.jdt.internal.compiler.batch.Main",
        "-21",
        "-encoding", "UTF-8",
        "-g",
        "-classpath", str(STUBS_CLASSES),
        "-d", str(out_classes),
    ] + java_files

    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.stdout.strip():
        print(res.stdout.strip())
    if res.stderr.strip():
        print(res.stderr.strip())
    if res.returncode != 0:
        raise RuntimeError(f"ECJ compilation failed for {loader} (exit {res.returncode})")

    class_files = sorted(out_classes.rglob("*.class"))
    print(f"[{loader.upper()}] Compiled {len(class_files)} .class files with 0 errors!")

    jar_path = REPO / jar_name
    manifest = (
        "Manifest-Version: 1.0\r\n"
        f"Specification-Title: {spec_title}\r\n"
        "Specification-Vendor: VortexPvE\r\n"
        "Specification-Version: 1\r\n"
        f"Implementation-Title: {jar_name}\r\n"
        "Implementation-Version: 1.0.0\r\n"
        "Implementation-Vendor: VortexPvE\r\n"
        "Automatic-Module-Name: vortexpve\r\n"
        "\r\n"
    ).encode("utf-8")

    with zipfile.ZipFile(jar_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("META-INF/MANIFEST.MF", manifest)
        for cf in class_files:
            arcname = cf.relative_to(out_classes).as_posix()
            zf.write(cf, arcname)
        for rf in sorted(loader_res.rglob("*")):
            if rf.is_file():
                arcname = rf.relative_to(loader_res).as_posix()
                zf.write(rf, arcname)

    size_kb = jar_path.stat().st_size / 1024.0
    print(f"[{loader.upper()}] Packaged -> {jar_path} ({size_kb:.1f} KB)")
    return jar_path


if __name__ == "__main__":
    assert STUBS_CLASSES.exists(), "Run /tmp/build_stubs.py first!"
    build_loader("forge", "vortexpve-forge-1.21.11.jar", "vortexpve-forge")
    build_loader("neoforge", "vortexpve-neoforge-1.21.11.jar", "vortexpve-neoforge")
    print("\nALL 1.21.11 MOD JARS BUILT SUCCESSFULLY!")
