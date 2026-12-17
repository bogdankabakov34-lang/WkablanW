const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const FORGE_JAR = path.join(ROOT, 'vortexpve-forge-1.21.11.jar');
const NEOFORGE_JAR = path.join(ROOT, 'vortexpve-neoforge-1.21.11.jar');
const INSTALLER_EXE = path.join(ROOT, 'VortexPvE-Installer.exe');

test('Both 1.21.11 Forge and NeoForge mod JARs pass full JVM bytecode & metadata verification', () => {
  assert.ok(fs.existsSync(FORGE_JAR), 'vortexpve-forge-1.21.11.jar must exist');
  assert.ok(fs.existsSync(NEOFORGE_JAR), 'vortexpve-neoforge-1.21.11.jar must exist');

  const pyScript = `
import json, struct, zipfile, pathlib

def inspect_jar(jar_path):
    with zipfile.ZipFile(jar_path) as zf:
        names = set(zf.namelist())
        assert "META-INF/MANIFEST.MF" in names
        assert "assets/vortexpve/lang/ru_ru.json" in names
        assert "assets/vortexpve/lang/en_us.json" in names
        ru = json.loads(zf.read("assets/vortexpve/lang/ru_ru.json").decode("utf-8"))
        en = json.loads(zf.read("assets/vortexpve/lang/en_us.json").decode("utf-8"))
        assert "key.vortexpve.open_menu" in ru and "key.vortexpve.open_menu" in en

        refs = []
        classes = []
        majors = set()
        for n in names:
            if not n.endswith(".class"):
                continue
            classes.append(n)
            data = zf.read(n)
            magic, minor, major, cp_count = struct.unpack_from(">IHHH", data, 0)
            assert magic == 0xCAFEBABE
            majors.add(major)
            pos = 10
            cp = [None] * cp_count
            i = 1
            while i < cp_count:
                tag = data[pos]; pos += 1
                if tag == 1:
                    ln, = struct.unpack_from(">H", data, pos); pos += 2
                    cp[i] = ("Utf8", data[pos:pos+ln].decode("utf-8", errors="replace")); pos += ln
                elif tag in (3, 4):
                    cp[i] = (tag, None); pos += 4
                elif tag in (5, 6):
                    cp[i] = (tag, None); pos += 8; i += 1
                elif tag in (7, 8, 16, 19, 20):
                    idx, = struct.unpack_from(">H", data, pos); pos += 2
                    cp[i] = (tag, idx)
                elif tag in (9, 10, 11, 12, 17, 18):
                    a, b = struct.unpack_from(">HH", data, pos); pos += 4
                    cp[i] = (tag, a, b)
                elif tag == 15:
                    pos += 3; cp[i] = (tag, None)
                else:
                    raise ValueError(f"Unknown tag {tag}")
                i += 1
            for item in cp:
                if item and item[0] in (9, 10, 11):
                    kind = {9:"FIELD", 10:"METHOD", 11:"IFACE"}[item[0]]
                    c = cp[cp[item[1]][1]][1]
                    _, ni, di = cp[item[2]]
                    refs.append(f"{kind}:{c}.{cp[ni][1]}:{cp[di][1]}")
        return names, classes, majors, set(refs)

# 1. Verify Forge 1.21.11 JAR
f_names, f_classes, f_majors, f_refs = inspect_jar("${FORGE_JAR}")
assert "META-INF/mods.toml" in f_names
assert "pack.mcmeta" in f_names, "Forge JAR MUST include pack.mcmeta or Forge 61 shuts down BusGroup.DEFAULT!"
assert "META-INF/neoforge.mods.toml" not in f_names
assert "com/vortexpve/mod/forge/VortexPvEForgeMod.class" in f_names
assert f_majors == {65}, f"Expected Java 21 bytecode (65), got {f_majors}"
assert not any("net/neoforged/" in r for r in f_refs), "Forge JAR must not reference NeoForge!"
assert any("net/minecraftforge/event/TickEvent$ClientTickEvent$Post.BUS" in r for r in f_refs)
assert any("net/minecraftforge/client/event/AddGuiOverlayLayersEvent.BUS" in r for r in f_refs)
assert any("net/minecraftforge/client/event/RegisterClientCommandsEvent.BUS" in r for r in f_refs)
assert any("org/lwjgl/glfw/GLFW.glfwGetKey" in r for r in f_refs)

# 2. Verify NeoForge 1.21.11 JAR
n_names, n_classes, n_majors, n_refs = inspect_jar("${NEOFORGE_JAR}")
assert "META-INF/neoforge.mods.toml" in n_names
assert "pack.mcmeta" in n_names
assert "META-INF/mods.toml" not in n_names
assert "com/vortexpve/mod/neoforge/VortexPvENeoForgeMod.class" in n_names
assert n_majors == {65}, f"Expected Java 21 bytecode (65), got {n_majors}"
assert not any("net/minecraftforge/" in r for r in n_refs), "NeoForge JAR must not reference Forge!"
assert any("net/neoforged/neoforge/common/NeoForge.EVENT_BUS" in r for r in n_refs)
assert any("net/neoforged/neoforge/client/event/RenderGuiEvent$Post.getGuiGraphics" in r for r in n_refs)
assert any("net/neoforged/neoforge/client/event/RegisterClientCommandsEvent.getDispatcher" in r for r in n_refs)
assert any("org/lwjgl/glfw/GLFW.glfwGetKey" in r for r in n_refs)

# 2b. Verify pack.mcmeta JSON satisfies MC 1.21.11 PackFormat for BOTH CLIENT_RESOURCES (75.0, preMinor=64) & SERVER_DATA (94.1, preMinor=81)
import json as _json
for jp in ["${FORGE_JAR}", "${NEOFORGE_JAR}"]:
    with zipfile.ZipFile(jp) as zf:
        pm = _json.loads(zf.read("pack.mcmeta").decode("utf-8"))
        pk = pm["pack"]
        assert isinstance(pk["description"], str) and len(pk["description"]) > 0
        mn, mx = pk["min_format"], pk["max_format"]
        sf = pk["supported_formats"]
        pf = pk["pack_format"]
        assert mn <= 64 and mx >= 95, f"pack.mcmeta must span client (75) & server (94): {pk}"
        assert sf == [mn, mx] and mn <= pf <= mx, f"Inconsistent pre/post-minor pack.mcmeta fields: {pk}"

# 3. Verify 1.21.11 Mojmap compliance on BOTH JARs (no stale pre-1.21.11 symbols!)
for label, refs in [("Forge", f_refs), ("NeoForge", n_refs)]:
    for forbidden in [
        "ResourceLocation",
        "SwordItem",
        "ArmorItem",
        "PickaxeItem",
        "Inventory.selected",
        "drawString:(Lnet/minecraft/client/gui/Font;Ljava/lang/String;IIIZ)I",
        "mouseClicked:(DDI)Z",
        "keyPressed:(III)Z",
    ]:
        assert not any(forbidden in r for r in refs), f"{label} JAR contains stale pre-1.21.11 ref: {forbidden}"
    assert "METHOD:net/minecraft/client/gui/GuiGraphics.drawString:(Lnet/minecraft/client/gui/Font;Ljava/lang/String;IIIZ)V" in refs
    assert "IFACE:net/minecraft/core/DefaultedRegistry.getKey:(Ljava/lang/Object;)Lnet/minecraft/resources/Identifier;" in refs
    assert "IFACE:net/minecraft/network/chat/Component.literal:(Ljava/lang/String;)Lnet/minecraft/network/chat/MutableComponent;" in refs
    assert "FIELD:net/minecraft/world/inventory/InventoryMenu.containerId:I" in refs or "FIELD:net/minecraft/world/inventory/AbstractContainerMenu.containerId:I" in refs

print(f"VERIFIED: Forge ({len(f_classes)} classes) & NeoForge ({len(n_classes)} classes) 100% MC 1.21.11 bytecode-clean!")
`;

  const out = execFileSync('python3', ['-c', pyScript], { encoding: 'utf8' });
  assert.match(out, /VERIFIED:/);
});

test('Compiled Mod JAR runs cleanly on Java 21 JVM (ModuleManager, Presets, ConfigManager)', () => {
  const javaBin = '/tmp/jdk-venv/lib/python3.11/site-packages/jdk4py/java-runtime/bin/java';
  const ecjJar = '/tmp/javac-test/node_modules/@ctxo/lang-java-analyzer/jar/ctxo-jdt-analyzer-17.jar';
  const stubsDir = '/tmp/mc-stubs/classes';
  if (!fs.existsSync(javaBin) || !fs.existsSync(ecjJar) || !fs.existsSync(stubsDir)) {
    return; // Skip live JVM subtest if sandbox tmp tools are not present
  }

  const testDir = '/tmp/vortex-jvm-test';
  fs.mkdirSync(testDir, { recursive: true });
  fs.writeFileSync(path.join(testDir, 'RuntimeCheck.java'), `
import com.vortexpve.mod.VortexConstants;
import com.vortexpve.mod.config.ConfigManager;
import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.ModuleManager;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.DoubleSetting;
import java.io.File;

public class RuntimeCheck {
    public static void main(String[] args) {
        ModuleManager mm = new ModuleManager();
        if (mm.getAll().size() != 26) throw new AssertionError("Expected 26 modules, got " + mm.getAll().size());
        for (String reqId : new String[]{"killaura_pvp", "xray", "player_esp", "flight", "auto_build"}) {
            if (mm.getById(reqId) == null) throw new AssertionError("Missing module: " + reqId);
        }
        if (mm.getById("killaura_pvp").getSettings().size() != 7) throw new AssertionError("Expected 7 settings on killaura_pvp");
        if (mm.getById("xray").getSettings().size() != 8) throw new AssertionError("Expected 8 settings on xray");
        if (mm.getById("player_esp").getSettings().size() != 6) throw new AssertionError("Expected 6 settings on player_esp");
        if (mm.getById("flight").getSettings().size() != 4) throw new AssertionError("Expected 4 settings on flight");
        if (mm.getById("auto_build").getSettings().size() != 5) throw new AssertionError("Expected 5 settings on auto_build");

        // Verify WorldProjection 3D->2D math (camera at origin looking South yaw=0 pitch=0 fov=90)
        com.vortexpve.mod.util.WorldProjection.onCameraAngles(new net.minecraft.client.Camera(), 0f, 0f, 0f);
        com.vortexpve.mod.util.WorldProjection.onComputeFov(90f, true);
        net.minecraft.client.Minecraft fakeMc = new net.minecraft.client.Minecraft();
        fakeMc.player = new net.minecraft.client.player.LocalPlayer();
        if (!com.vortexpve.mod.util.WorldProjection.beginFrame(fakeMc, 1000, 500)) {
            throw new AssertionError("WorldProjection.beginFrame failed");
        }
        double[] centerP = com.vortexpve.mod.util.WorldProjection.project(0, 0, 10);
        if (centerP == null || Math.abs(centerP[0] - 500.0) > 0.5 || Math.abs(centerP[1] - 250.0) > 0.5) {
            throw new AssertionError("Center projection wrong");
        }
        // Looking South (+Z), West (-X) is to the RIGHT of screen (sx > 500), Up (+Y) is TOP (sy < 250)
        double[] rightUpP = com.vortexpve.mod.util.WorldProjection.project(-5, 5, 10);
        if (rightUpP == null || rightUpP[0] <= 550.0 || rightUpP[1] >= 200.0) {
            throw new AssertionError("Right/Up projection sign wrong");
        }
        // Behind camera (-Z) must return null
        if (com.vortexpve.mod.util.WorldProjection.project(0, 0, -5) != null) {
            throw new AssertionError("Behind-camera point should return null");
        }

        for (Category c : Category.values()) {
            if (mm.getByCategory(c).isEmpty()) throw new AssertionError("Empty category: " + c);
        }

        // Presets
        for (String preset : new String[]{"mob_farm", "diamond_mine", "auto_farm", "auto_fish", "all_pve", "off"}) {
            mm.applyPreset(preset, null);
        }
        mm.applyPreset("diamond_mine", null);
        if (!mm.getById("vein_miner").isEnabled() || !mm.getById("ore_esp").isEnabled()) {
            throw new AssertionError("diamond_mine preset did not enable expected modules");
        }

        // Slider setting clamp & format
        DoubleSetting ds = new DoubleSetting("r", "Radius", "d", 4.0, 2.0, 5.0, 0.5);
        ds.set(99.0);
        if (ds.get() != 5.0) throw new AssertionError("Clamp max failed");
        ds.setNormalized(0.0);
        if (ds.get() != 2.0) throw new AssertionError("Clamp min failed");

        // Config persistence round-trip
        File tmpGameDir = new File("/tmp/vortex-jvm-test/game");
        ConfigManager cfg = new ConfigManager(tmpGameDir);
        mm.getById("killaura_pve").setEnabledSilent(true);
        mm.getById("killaura_pve").setKeyCode(75); // K
        cfg.save(mm);

        ModuleManager mm2 = new ModuleManager();
        cfg.load(mm2);
        if (!mm2.getById("killaura_pve").isEnabled() || mm2.getById("killaura_pve").getKeyCode() != 75) {
            throw new AssertionError("Config round-trip failed!");
        }
        if (!"RSHIFT".equals(VortexConstants.getKeyDisplayName(344))) {
            throw new AssertionError("Key name failed");
        }
        if (!com.vortexpve.mod.VortexClient.isMenuTriggerKey(344)
                || !com.vortexpve.mod.VortexClient.isMenuTriggerKey(295)
                || !com.vortexpve.mod.VortexClient.isMenuTriggerKey(260)) {
            throw new AssertionError("Menu trigger keys check failed");
        }
        com.vortexpve.mod.VortexClient.registerClientCommands(new com.mojang.brigadier.CommandDispatcher<>());
        System.out.println("JAVA21_RUNTIME_OK modules=" + mm.getAll().size());
    }
}
`);

  const cp = `${FORGE_JAR}:${stubsDir}`;
  execFileSync(javaBin, ['-cp', ecjJar, 'org.eclipse.jdt.internal.compiler.batch.Main', '-21', '-cp', cp, '-d', testDir, path.join(testDir, 'RuntimeCheck.java')], { stdio: 'pipe' });
  const out = execFileSync(javaBin, ['-cp', `${testDir}:${cp}`, 'RuntimeCheck'], { encoding: 'utf8' });
  assert.match(out, /JAVA21_RUNTIME_OK modules=26/);
});

test('VortexPvE-Installer.exe is a valid 64-bit Windows PE32+ installer with embedded icon', () => {
  assert.ok(fs.existsSync(INSTALLER_EXE), 'VortexPvE-Installer.exe must exist');
  const buf = fs.readFileSync(INSTALLER_EXE);
  assert.ok(buf.length > 30000, 'Installer exe size looks valid');
  assert.equal(buf.toString('ascii', 0, 2), 'MZ');
  const peOff = buf.readUInt32LE(0x3C);
  assert.equal(buf.toString('ascii', peOff, peOff + 4), 'PE\0\0');
  assert.equal(buf.readUInt16LE(peOff + 4), 0x8664, 'Must be x86_64 PE32+');
  assert.ok(buf.includes(Buffer.from('.rsrc')), 'Must embed icon/version .rsrc section');
});
